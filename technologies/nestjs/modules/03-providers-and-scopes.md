# Module 03 — Providers and Scopes

A provider is anything that Nest can pass to a class: a service, a database client, a setting. This module shows how to register providers that are not plain classes, how long their objects live, and how to give data of one request to code that is shared by all requests.

**After this module you can:**

- register values, factories and other names for a provider;
- wait for a database connection before the application starts;
- predict which classes Nest creates again for each request;
- pass the current user or tenant through the application without new objects;
- fetch a provider at run time when a constructor is not enough.

**You need:** [Module 01](01-application-model-and-build.md) and [Module 02](02-controllers-routing-and-requests.md).

---

## 1. Tokens

The container is a table. The key is called **token**. The line `providers: [RoomsService]` is a short form:

```typescript
providers: [{ provide: RoomsService, useClass: RoomsService }];
```

`provide` is the token, and the rest says how to get the object:

| Form | Use it for |
| --- | --- |
| `useClass: SmtpMailer` | Another class behind the same token, for example in tests |
| `useValue: 20` | A constant, or an object that exists already |
| `useFactory: (config) => …`, `inject: [Config]` | An object that needs code to create it |
| `useExisting: RoomsService` | A second name for the same object |

A constructor parameter with a class as its type uses this class as the token. For everything else, name the token:

```typescript
export const MAIL_LIMIT = Symbol('MAIL_LIMIT');

@Injectable()
export class Mailer {
  constructor(
    @Inject(MAIL_LIMIT) private readonly limit: number,
    @Optional() @Inject('SENDER') private readonly sender = 'noreply@example.com',
  ) {}
}
```

Prefer a `Symbol` in its own file to a text. Two packages can both choose the text `'CONFIG'`.

**An abstract class can replace an interface.** It exists at run time, so it is a token and a type at once:

```typescript
export abstract class Mailer {
  abstract send(to: string, text: string): Promise<void>;
}
providers: [{ provide: Mailer, useClass: SmtpMailer }];
```

**The last one wins.** If a module lists two providers with the same token, the second replaces the first, without a warning. Lists that are put together from several parts are a typical source of this.

`useClass` and `useExisting` look alike, but the difference is large. `useClass` creates a **second** object of the class. If this class holds a cache or a connection, you now have two of them. `useExisting` leads to the object that is already there.

---

## 2. Factories that wait

A factory can be `async`. Nest waits for the result before it creates a class that needs it:

```typescript
{
  provide: DATABASE,
  inject: [ConfigService],
  useFactory: async (config: ConfigService) => {
    const pool = new Pool({ connectionString: config.get('DATABASE_URL') });
    await pool.query('select 1'); // fail now, not in the first request
    return pool;
  },
}
```

If the factory fails, the start fails. That is what you want: the platform keeps the old version, and nobody is sent to a server without a database.

Factories that do not need each other run at the same time. The start takes as long as the slowest chain, not as long as the sum.

A factory has no place for cleaning up. Close the pool in a class with a shutdown hook ([Module 07](07-configuration-logging-and-lifecycle.md)).

---

## 3. How long an object lives

| Scope             | One object for              | Default |
| ----------------- | --------------------------- | ------- |
| `Scope.DEFAULT`   | The whole application       | Yes     |
| `Scope.REQUEST`   | Each request                |         |
| `Scope.TRANSIENT` | Each class that asks for it |         |

Shared objects are right for almost everything. Node.js runs your code in one thread, so two requests never execute at the same moment. But they **take turns** at every `await`. That is why data of a request must not stand in a field of a shared object:

```mermaid
sequenceDiagram
    participant A as Request of Ada
    participant C as Shared controller
    participant B as Request of Bob
    A->>C: this.user = "ada"
    A->>A: await database
    B->>C: this.user = "bob"
    A->>C: read this.user
    C-->>A: "bob"
```

**Transient** gives each class its own copy. A logger that knows the name of its owner is the usual example. The object still lives as long as its owner; it is not created again for each call. With `@Inject(INQUIRER)` it receives the owner.

### Request scope climbs up

A class with `Scope.REQUEST` can read the request:

```typescript
@Injectable({ scope: Scope.REQUEST })
export class CurrentUser {
  readonly id: string;
  constructor(@Inject(REQUEST) request: NodeRequest) {
    this.id = String(request.headers['x-user']);
  }
}
```

But now look at a class that uses it. A shared object cannot hold something that lives shorter than itself. So Nest makes every class above it live per request too, up to the controller. You find no trace of it in the code of these classes.

<!-- algorithm: SPREAD-LIFETIMES lib=../examples/lib/03-lifetimes.ts#lifetimes -->

```text
SPREAD-LIFETIMES(classes)                  // shared < per group < per request
1   for each class
2       life[class] = its declared lifetime, or shared
3   changed = all classes with a declared lifetime
4   while changed is not empty
5       // invariant: a class that is not in changed has passed its lifetime to its users
6       class = take one from changed
7       for each user of class without a declared lifetime
8           if life[class] is shorter than life[user]
9               life[user] = life[class]
10              add user to changed
11  return life
```

**Optimizations:** The work starts at the few classes with a declared lifetime and not at all classes. A lifetime can only become shorter, at most twice for each class, so circles in the graph do no harm. The price is a second table with the users of each class.

Implementation: [TypeScript](../examples/lib/03-lifetimes.ts), [Python](../examples/python/lib/lifetimes.py) and [Scala](../examples/scala/lib/Lifetimes.scala). A property test builds random applications and asks Nest for the scope of each provider: the result is the same.

What this costs:

- Every request creates all these objects again. For a few small classes you hardly measure it. If the logger or the database client becomes request-scoped, it is the whole application.
- Hooks like `onModuleInit` do not run in such classes.
- `app.get(Bookings)` throws an error. Use `await app.resolve(Bookings)`.
- Scheduled jobs and other code without a request get `undefined` for `REQUEST`.

---

## 4. Data of a request without new objects

Usually you do not need an object per request. You need one value: the user, the tenant, an ID for the log. Node.js has a tool for it. `AsyncLocalStorage` remembers a value for everything that a function starts, across every `await`:

```typescript
export const requestStorage = new AsyncLocalStorage<{ user: string }>();

app.use((request, _response, next) =>
  requestStorage.run({ user: request.headers['x-user'] }, next),
);

@Injectable()
export class Bookings {
  mine() {
    const user = requestStorage.getStore()?.user; // the right one, also after an await
  }
}
```

`Bookings` stays shared. The same storage works in a job or a message handler, if you call `run` there.

|  | Parameter | `AsyncLocalStorage` | Request scope |
| --- | --- | --- | --- |
| New objects per request | None | None | All classes up to the controller |
| Visible in the code | Yes | No | Hardly |
| Works outside of requests | Yes | Yes, with `run` | Only with extra work |
| Good for | Business data | Log ID, tenant, transaction | Rare cases |

Start with a parameter. `book(user, room)` is easy to read and to test. Take the storage for values that every layer needs and no layer talks about. Handle a missing store: outside of `run`, `getStore()` gives `undefined`. For a tenant, throw an error then; never continue without the filter.

---

## 5. One set of objects per tenant

Some applications give each customer an own database. Creating the client again for each request is too slow, and one shared client is wrong. **Durable providers** are in between: one set of objects for each tenant.

```typescript
@Injectable({ scope: Scope.REQUEST, durable: true })
export class TenantDatabase {}
```

A strategy says which request belongs to which set:

```typescript
ContextIdFactory.apply({
  attach(contextId, request) {
    const tenant = tenantOf(request);
    return {
      resolve: (info) => (info.isTreeDurable ? idFor(tenant) : contextId),
      payload: { tenant }, // this is what @Inject(REQUEST) gives to durable classes
    };
  },
});
```

Two things need care:

- **A durable object keeps what it got first.** If it needs a class with the current user, it holds the user of the first request, for all later ones. Nest does not warn you. Give durable classes only data that is the same for the whole tenant.
- **The sets stay in memory.** Nobody removes the set of a tenant that left. With thousands of tenants, use a shared class that holds a limited table of clients, and `AsyncLocalStorage` for the tenant.

---

## 6. Fetch a provider at run time

`ModuleRef` is the way to the container from inside a class:

| Method                          | Gives                                          |
| ------------------------------- | ---------------------------------------------- |
| `get(Token)`                    | A shared object of the same module             |
| `get(Token, { strict: false })` | A shared object from any module                |
| `resolve(Token, contextId)`     | A request-scoped or transient object           |
| `create(SomeClass)`             | A new object of a class that nobody registered |

Each call of `resolve` without an ID gives a new object. Two objects that belong together need the same ID. For a job without a request, create an ID and register your own "request":

```typescript
const id = ContextIdFactory.create();
this.moduleRef.registerRequestByContextId({ headers: { 'x-user': 'job' } }, id);
const bookings = await this.moduleRef.resolve(Bookings, id);
```

Use `ModuleRef` where the choice is made at run time, for example one handler for each type of message. In normal classes it hides what the class needs.

**Find classes by a decorator.** `DiscoveryService` lists all providers that have a decorator of yours. This is how packages for schedules and queues find their methods. You can build a small registry with it: mark classes with `@Job('nightly')` and collect them at the start.

**Load a module later.** `LazyModuleLoader` loads a module when you need it. It makes the start of a serverless function shorter. In such a module the lifecycle hooks do not run, and controllers do not work. In a normal server it has no advantage.

---

## 7. Then vs now

| Then | Now |
| --- | --- |
| Request scope for the user or tenant | `AsyncLocalStorage`; request scope is the exception |
| Own metadata with `SetMetadata` and a text as key | `DiscoveryService.createDecorator()` and `Reflector.createDecorator()`, with types |
| A subclass with its own constructor took over `@Optional()` from the parent | Since 12 you must repeat `@Optional()` |
| WebSocket gateways could not use request scope | Possible since 12; the object lives as long as the connection |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The invoice of another customer**

- **Naive assumption / failure mode:** A service stores the current user in a field at the start of each method, because the field is needed in many private methods.
- **Mechanism and observable signal:** All requests share the object; at an `await` another request overwrites the field, so under load a few customers see data of others, and no test with single requests finds it.
- **Production practice and trade-off:** Pass the user as a parameter or read it from `AsyncLocalStorage`, and keep a test with two parallel requests; parameters make signatures longer, but the compiler checks them.

**Case 2: The logger that made everything slow**

- **Naive assumption / failure mode:** A team wants the request ID in every log line and gives its logger `Scope.REQUEST`.
- **Mechanism and observable signal:** Every class uses the logger, so all of them are created for each request, including one that builds a large table in its constructor; the CPU load doubles, and `onModuleInit` no longer runs in these classes.
- **Production practice and trade-off:** Keep the logger shared and read the ID from `AsyncLocalStorage`; the value is no longer visible in constructors, so document where it is set.

## Expert and Niche Boundary Cases

- **Durable class with the current user — Trigger:** a class with `durable: true` needs a class that reads the user of the request. **Observable signal:** all users of a tenant see the name of the first one. **Blast radius:** one tenant until the next restart. **Decision/containment rule:** durable classes may hold only data of the tenant. Proof: [`../examples/03-providers.test.ts`](../examples/03-providers.test.ts) › `"a durable class that reads the user keeps the first user of the tenant"`.
- **Two providers, one token — Trigger:** a shared list and a module both register `'LIMIT'`. **Observable signal:** the value of the first registration is ignored, and the log says nothing. **Blast radius:** all users of the token in this module. **Decision/containment rule:** use symbols, one file for each token. Proof: [`../examples/03-providers.test.ts`](../examples/03-providers.test.ts) › `"the last provider for a token wins without a warning"`.
- **Hooks in a lazy module — Trigger:** a module with `onModuleInit` is loaded with `LazyModuleLoader`. **Observable signal:** the service works, but its preparation never ran. **Blast radius:** the services of this module. **Decision/containment rule:** call the preparation yourself after `load()`. Proof: [`../examples/03-providers.test.ts`](../examples/03-providers.test.ts) › `"a module loaded later gets no lifecycle hooks"`.

## Continuity

- **Previous module:** [Module 02: Controllers, Routing and Requests](02-controllers-routing-and-requests.md)
- **Next module:** [Module 04: Modules and Circular Dependencies](04-modules-and-circular-dependencies.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 3 of the ordered route.
- **Cross-track ownership:** optional reading: [nodejs · Module 04](../../nodejs/modules/04-async-control-flow-and-errors.md) covers asynchronous code in Node.js. This track explains everything you need for Nest.

---

## Interview Drill

<details><summary>1. Which scopes does Nest have, and which one do you use?</summary>

One object for the application (default), one for each request, one for each class that asks. Use the default unless you have a reason. See [§ 3](#3-how-long-an-object-lives).
</details>

<details><summary>2. A single class gets request scope. What else changes?</summary>

Every class that needs it, directly or through others, up to the controller. Classes below it stay shared. See [§ 3](#request-scope-climbs-up).
</details>

<details><summary>3. How do you give every log line the ID of the request?</summary>

Set it in a middleware with `AsyncLocalStorage.run` and read it in the logger. The logger stays shared. See [§ 4](#4-data-of-a-request-without-new-objects).
</details>

<details><summary>4. What is the difference between `useClass` and `useExisting`?</summary>

`useClass` creates another object, `useExisting` is a second name for the same object. For a class with a cache or a connection this matters. See [§ 1](#1-tokens).
</details>

<details><summary>5. How do you make sure that the application starts only with a working database?</summary>

An `async` factory that sends a query. Nest waits for it, and an error stops the start. See [§ 2](#2-factories-that-wait).
</details>

<details><summary>6. What are durable providers for, and what is their danger?</summary>

One set of objects for each tenant. They keep what they received first, so data of a user leaks into other requests of the tenant. The sets also stay in memory. See [§ 5](#5-one-set-of-objects-per-tenant).
</details>

<details><summary>7. A nightly job needs a request-scoped service. What do you do?</summary>

Create a context ID, register an object as the request, and call `resolve` with this ID. Better: change the service so that it takes the user as a parameter. See [§ 6](#6-fetch-a-provider-at-run-time).
</details>

<details><summary>8. Node.js has one thread. Why can two requests still disturb each other?</summary>

They take turns at every `await`. A field that one request wrote can be changed by another before the first one reads it again. See [§ 3](#3-how-long-an-object-lives).
</details>
