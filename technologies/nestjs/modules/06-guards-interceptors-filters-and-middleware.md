# Module 06 — Guards, Interceptors, Filters and Middleware

Some code belongs to many routes: login, logging, error messages, time limits. Nest has a place for each of these. This module shows the order of these places, what each of them can see, and which one to choose.

**After this module you can:**

- draw the way of a request from the first byte to the answer;
- choose between middleware, guard, interceptor, pipe and filter;
- write rules on a route and read them in a guard;
- turn errors of your domain into clear answers;
- avoid the gaps where a guard or a log entry is silently missing.

**You need:** [Module 02](02-controllers-routing-and-requests.md) and [Module 05](05-validation-and-serialization.md).

---

## 1. The way of a request

```mermaid
flowchart TD
    Request["Request"] --> Middleware["Middleware: global, then of modules"]
    Middleware --> Guards["Guards: may this request go on?"]
    Guards --> Before["Interceptors, way in"]
    Before --> Pipes["Pipes: check and convert parameters"]
    Pipes --> Handler["Method of the controller"]
    Handler --> After["Interceptors, way back"]
    After --> Response["Response"]
    Middleware -.->|"error"| Filters["Filter"]
    Guards -.->|"error or refusal"| Filters
    Before -.->|"error"| Filters
    Pipes -.->|"error"| Filters
    Handler -.->|"error"| Filters
    Filters --> Response
```

Guards, interceptors and pipes exist on three levels: **global**, **controller** and **route**. They run in this order. A pipe can also stand at one **parameter**, and then it runs last. On the way back, interceptors run in the opposite order. Filters are the exception: Nest asks the route first, then the controller, then the global ones.

<!-- algorithm: RUN-PIPELINE lib=../examples/lib/06-pipeline.ts#runPipeline -->

```text
RUN-PIPELINE(guards, interceptors, handler, filters, request)
1   ENTER(i) =
2       if i > length(interceptors): return handler(request)
3       return interceptors[i](request, () => ENTER(i + 1))    // the interceptor decides about the call
4   try
5       for each guard, from global to route
6           // invariant: all guards before this one have allowed the request
7           if guard refuses request: throw Forbidden
8       return ENTER(1)
9   catch error
10      for each filter, from route to global
11          if filter fits error: return its answer
12      throw error                                      // Nest has a last filter for this
```

**Optimizations:** The first guard that refuses ends the work, so put the cheap ones first. An interceptor that does not call the next step answers without the handler; a cache works like this. The price of the nesting: each interceptor costs a few function calls for every request, also where it does nothing.

Implementation: [TypeScript](../examples/lib/06-pipeline.ts), [Python](../examples/python/lib/pipeline.py) and [Scala](../examples/scala/lib/Pipeline.scala). A property test builds random combinations and compares the order with that of Nest.

Two details that surprise people:

- **Parameter pipes start with the last parameter.** For `find(@Query('from') …, @Query('to') …)`, all global pipes run first, `to` before `from`, then those of the controller, and so on. Never let a pipe depend on another parameter.
- **A refused request reaches no interceptor.** If you count requests in an interceptor, you never see a `401` or `403`.

---

## 2. Which one?

| Task | Take | Why |
| --- | --- | --- |
| Request ID, `AsyncLocalStorage`, cookies, compression | Middleware | It runs first, also for unknown paths |
| Who is this, and may they do it? | Guard | It knows the route and its rules |
| Check and convert a value | Pipe | It sees one parameter |
| Measure, change the answer, cache, time limit | Interceptor | It sees both ways |
| Turn an error into an answer | Filter | It gets every error |
| The current user as a parameter | Own parameter decorator | It keeps the method short |

**A middleware does not know which method will run.** It sees only the path. That is why it is a bad place for access rules: a new route has a new path, and nobody updates the list.

### Middleware of a module

```typescript
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequestIdMiddleware).forRoutes('{*path}');
  }
}
```

Since version 11, wildcards need a name: `'cats/*rest'`. The braces make them optional. With the Node adapter, `forRoutes('cats')` also covers `/cats/42`; with Fastify it does not. Name a controller class instead of a path where you can.

---

## 3. Guards read rules

Write the rule on the route and let one global guard read it:

```typescript
export const Roles = Reflector.createDecorator<string[]>();
export const Public = Reflector.createDecorator<void, boolean>({ transform: () => true });

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const places = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride(Public, places)) return true;
    const needed = this.reflector.getAllAndOverride(Roles, places);
    if (!needed) return false; // a route without a rule is closed
    const { user } = context.switchToHttp().getRequest();
    if (!user) throw new UnauthorizedException();
    return needed.some((role) => user.roles.includes(role));
  }
}

@Module({ providers: [{ provide: APP_GUARD, useClass: RolesGuard }] })
export class AppModule {}
```

- `getAllAndOverride` takes the rule of the method, or else that of the class. `getAllAndMerge` joins both lists.
- **Closed is the default.** Somebody will forget the decorator. Then the answer is `403`, and not the data of all customers.
- `APP_GUARD` allows injection. `app.useGlobalGuards(new RolesGuard(…))` does not, and it forgets connected microservices.
- Returning `false` gives `403`. For a missing login, throw `UnauthorizedException`, which gives `401`.

`applyDecorators(Roles(['admin']), UseInterceptors(Audit))` puts several decorators into one name.

A guard checks the role. Whether this booking belongs to this user is a question for the service, because it needs the data ([Module 09](09-authentication-and-authorization.md)).

---

## 4. Interceptors see both ways

`next.handle()` gives an RxJS stream with the result. You need only a few operators:

```typescript
intercept(context: ExecutionContext, next: CallHandler) {
  const start = performance.now();
  return next.handle().pipe(
    finalize(() => this.metrics.record(context.getHandler().name, performance.now() - start)),
  );
}
```

| Operator | Use |
| --- | --- |
| `map(data => …)` | Change the result |
| `tap({ next, error })` | Look at the result or the error |
| `finalize(() => …)` | Always at the end, also after an error or a lost connection |
| `catchError(error => …)` | Replace an error |
| `timeout(ms)` | A `TimeoutError` after this time. Turn it into a `408` with `catchError`, or the client gets a `500` |
| `of(value)` instead of `next.handle()` | Answer without the method |

**A time limit does not stop the work.** The client gets `408`, but the query goes on, and the booking may be saved a moment later. Give the time limit to the thing that works: a `statement_timeout` for the database, an `AbortSignal` for `fetch`.

For streams and SSE, the operators run for every element.

---

## 5. Filters answer errors

Without a filter, Nest turns an `HttpException` into its status and text. Everything else becomes `500 Internal server error`, with the details only in the log. That is a good default.

You need a filter to translate errors of your domain. Then services stay free of HTTP:

```typescript
export class RoomTaken extends Error {}

@Catch(RoomTaken)
export class RoomTakenFilter extends BaseExceptionFilter {
  override catch(cause: RoomTaken, host: ArgumentsHost) {
    super.catch(
      new ConflictException('The room is taken', { errorCode: 'ROOM_TAKEN', cause }),
      host,
    );
  }
}
// register with { provide: APP_FILTER, useClass: RoomTakenFilter }
```

`errorCode` appears in the answer, and programs can rely on it. The text is for people and may change. `cause` stays on the server.

Four rules:

1. **One filter handles an error.** There is no second one after it.
2. **The filter registered last is asked first.** So the filter for everything, `@Catch()`, stands first in the list, and the special ones follow.
3. **Errors in a middleware and unknown paths reach only global filters.** The route is not known yet.
4. **A filter sees only errors of the request.** An error in a `setTimeout` or a forgotten promise ends the process.

---

## 6. One class for several protocols

The same guard can protect HTTP routes, messages and GraphQL. `context.getType()` says what is running, and `switchToHttp()`, `switchToRpc()` and `switchToWs()` give the arguments. A guard that calls `switchToHttp()` for a message gets something that is not a request. If you use a global guard in an application with several protocols, ask for the type first, and close the door for unknown ones.

---

## 7. Then vs now

| Then | Now |
| --- | --- |
| `SetMetadata('roles', …)` with a text as key and no types | `Reflector.createDecorator<string[]>()`, since 10 |
| `forRoutes('*')`, `forRoutes('cats/(.*)')` | Named wildcards `'{*path}'`, `'cats/*rest'`, since 11 with Express 5 |
| Clients compared the text of an error | `errorCode` in the options of the exception, since 12 |

When you upgrade from 10, read every path in `forRoutes` and `exclude`. A pattern that no longer fits switches the middleware off without an error.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: No failed logins in the statistics**

- **Naive assumption / failure mode:** A team measures all requests with a global interceptor and builds an alarm on the share of errors.
- **Mechanism and observable signal:** Guards run before interceptors, so an attack with wrong passwords does not appear at all; the access log of the proxy shows thousands of `401`, and the dashboard is quiet.
- **Production practice and trade-off:** Count in a middleware when the response ends, and use interceptors only for the time of a method; the middleware does not know the name of the route pattern, so it needs an extra step to group the paths.

**Case 2: The open route**

- **Naive assumption / failure mode:** Each controller gets `@UseGuards(RolesGuard)`, and a review makes sure that nobody forgets it.
- **Mechanism and observable signal:** A new controller for exports has no guard; everything works, and tests with a logged-in user pass. A stranger finds the path half a year later.
- **Production practice and trade-off:** Register the guard with `APP_GUARD`, refuse routes without a rule, and mark open ones with `@Public()`; health checks and callbacks of partners then need the mark too.

## Expert and Niche Boundary Cases

- **Order of two filters — Trigger:** `@UseFilters(HttpFilter, EverythingFilter)`. **Observable signal:** every error gets the general answer, and the special filter never runs. **Blast radius:** all routes with this list. **Decision/containment rule:** the most general filter stands first. Proof: [`../examples/06-request-pipeline.test.ts`](../examples/06-request-pipeline.test.ts) › `"the filter that is registered last is asked first"`.
- **Work after the time limit — Trigger:** an interceptor ends a slow booking with `timeout`. **Observable signal:** the client sees `408`, repeats the request, and two bookings exist. **Blast radius:** every write that is slower than the limit. **Decision/containment rule:** stop the work itself, and make writes repeatable with a key. Proof: [`../examples/06-request-pipeline.test.ts`](../examples/06-request-pipeline.test.ts) › `"a timeout answers the client but does not stop the work"`.
- **Error before the route — Trigger:** a middleware throws, and the filter with your error format is bound to the controller. **Observable signal:** clients get the standard format in this one case. **Blast radius:** all errors of middleware and all unknown paths. **Decision/containment rule:** bind the format globally. Proof: [`../examples/06-request-pipeline.test.ts`](../examples/06-request-pipeline.test.ts) › `"an error in a middleware reaches only global filters"`.

## Continuity

- **Previous module:** [Module 05: Validation and Serialization](05-validation-and-serialization.md)
- **Next module:** [Module 07: Configuration, Logging and Lifecycle](07-configuration-logging-and-lifecycle.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 6 of the ordered route.
- **Cross-track ownership:** optional reading: [security-identity · Module 10](../../../architecture/security-identity/modules/10-authorization-models.md) compares models for access rules. This track explains everything you need for Nest.

---

## Interview Drill

<details><summary>1. In which order do guard, pipe, interceptor and middleware run?</summary>

Middleware, guard, interceptor, pipe, method, and then the interceptors backwards. See [§ 1](#1-the-way-of-a-request).
</details>

<details><summary>2. Why should access rules not be in a middleware?</summary>

It knows only the path and not the method that will run, so it cannot read decorators. See [§ 2](#2-which-one).
</details>

<details><summary>3. How do you make sure that nobody forgets the guard?</summary>

Register it with `APP_GUARD`, refuse routes without a rule and mark open ones. See [§ 3](#3-guards-read-rules).
</details>

<details><summary>4. Your interceptor measures all requests, but no `401` appears. Why?</summary>

The guard refuses before any interceptor runs. Measure in a middleware. See [§ 1](#1-the-way-of-a-request).
</details>

<details><summary>5. What is the difference between `useGlobalGuards` and `APP_GUARD`?</summary>

`APP_GUARD` is a provider, so the guard can inject services. `useGlobalGuards` takes a finished object. See [§ 3](#3-guards-read-rules).
</details>

<details><summary>6. Two filters fit the same error. Which one runs?</summary>

Only one. The route comes before the controller and the controller before global; on one level, the last registered is asked first. See [§ 5](#5-filters-answer-errors).
</details>

<details><summary>7. A service must report "room taken". What does it throw?</summary>

An error of the domain, not an `HttpException`. A filter translates it to `409` with an `errorCode`. See [§ 5](#5-filters-answer-errors).
</details>

<details><summary>8. You add a time limit of 5 seconds with an interceptor. What is still missing?</summary>

The work goes on after the answer. Give the limit to the database or the HTTP call too. See [§ 4](#4-interceptors-see-both-ways).
</details>
