# Module 04 — Modules and Circular Dependencies

A module is a border. What stands behind it is private, and what it exports is its public face. This module explains how Nest searches through these borders, how to build modules with options, and what to do when two parts need each other.

**After this module you can:**

- say which provider a class receives, and why another one is "not available";
- avoid second copies of a service;
- write a module that others configure, also with values that arrive later;
- find and remove a circle between files, modules or services;
- check the structure of the application in a test.

**You need:** [Module 01](01-application-model-and-build.md) and [Module 03](03-providers-and-scopes.md).

---

## 1. Private and public

```typescript
@Module({
  imports: [RoomsModule], // I use what these modules export
  providers: [BookingsService, BookingsRepository],
  controllers: [BookingsController],
  exports: [BookingsService], // others may use this, but not the repository
})
export class BookingsModule {}
```

Four rules cover almost every question:

1. A provider is visible in its own module.
2. Another module sees it only if it is **exported** and the module is **imported**.
3. An import is not passed on. If `BookingsModule` should pass on `RoomsModule`, it lists the module in `exports` too.
4. A module exists **once**, no matter how many others import it. Its services are shared.

A small module with few exports is easy to change. Export the service, not the repository. Then nobody else depends on your tables.

### How the search works

Nest first looks into the module itself, then into the imports in their order, and behind them into the modules that they pass on. Global modules come last.

<!-- algorithm: FIND-OWNER lib=../examples/lib/04-module-lookup.ts#findOwner -->

```text
FIND-OWNER(start, token)
1   if start has a provider for token
2       return start
3   waiting = imports of start             // a stack, first import on top
4   seen = {}
5   while waiting is not empty
6       // invariant: no module in seen exports a provider for token
7       module = take the top of waiting
8       if module is in seen: continue
9       add module to seen
10      if module has a provider for token and exports it
11          return module
12      put the imports that module also exports on top of waiting
13  return nothing
```

**Optimizations:** The set `seen` visits each module once, so the search ends even if modules import each other. The search stops at the first hit. The price: a second provider for the same token stays hidden, and nobody tells you.

Implementation: [TypeScript](../examples/lib/04-module-lookup.ts), [Python](../examples/python/lib/module_lookup.py) and [Scala](../examples/scala/lib/ModuleLookup.scala). A property test builds random applications and compares the result with the provider that Nest injects.

### "Nest can't resolve dependencies"

```text
Nest can't resolve dependencies of the BookingsService (?, MailService).
Please make sure that the argument RoomsService at index [0] is available in the BookingsModule module.
```

Read it like this: the question mark shows the position, then come the token and the module where Nest searched. Check in this order:

1. Is `RoomsService` in the `exports` of its module?
2. Is this module in the `imports` of `BookingsModule`?
3. Does the message have no name for the argument? Then the type does not exist at run time: an interface, an `import type`, or a circle between files ([§ 4](#4-circles)).

**Do not fix it by adding the class to your own `providers`.** The error goes away, but now there are two objects. If the service holds a cache, a counter or a connection, both have their own.

### Global modules

`@Global()` makes the exports of a module visible everywhere. Use it for a few technical things: configuration, logging, the database client. For business modules it hides who needs whom.

---

## 2. Modules with options

Some modules need values from their user. A static method returns a **dynamic module**, which is the same description as an object:

```typescript
@Module({ providers: [IdGenerator], exports: [IdGenerator] })
export class IdsModule {
  static register(prefix: string): DynamicModule {
    return { module: IdsModule, providers: [{ provide: PREFIX, useValue: prefix }] };
  }
}

@Module({ imports: [IdsModule.register('room')] })
export class RoomsModule {}
```

The returned lists are added to those of the decorator.

The names of the methods are a convention:

| Name           | Meaning                                              |
| -------------- | ---------------------------------------------------- |
| `register()`   | Options only for the module that calls it            |
| `forRoot()`    | Options for the whole application, called once       |
| `forFeature()` | Adds something for one module, on top of `forRoot()` |
| `…Async()`     | The same, but the options come from a factory        |

**Each call creates a new module.** Two calls of `register('room')` give two modules with two generators, even though the options are equal. To share one, put the result in a constant, or import it in one module that exports it again. With the option `moduleIdGeneratorAlgorithm: 'deep-hash'`, Nest compares the content instead of the object.

And the other way round: if **one** module imports `register('room')` and `register('booking')`, both offer the same token `IdGenerator`. The first import wins, and the second has no effect.

### Let the builder write it

The asynchronous form has many options. `ConfigurableModuleBuilder` writes it for you:

```typescript
export const { ConfigurableModuleClass, MODULE_OPTIONS_TOKEN } = new ConfigurableModuleBuilder<{
  prefix: string;
}>()
  .setClassMethodName('forRoot')
  .setExtras({ isGlobal: false }, (definition, extras) => ({
    ...definition,
    global: extras.isGlobal,
  }))
  .build();

@Module({ providers: [IdGenerator], exports: [IdGenerator] })
export class IdsModule extends ConfigurableModuleClass {}

IdsModule.forRootAsync({
  isGlobal: true,
  inject: [ConfigService],
  useFactory: (config: ConfigService) => ({ prefix: config.getOrThrow('ID_PREFIX') }),
});
```

The generator receives the options with `@Inject(MODULE_OPTIONS_TOKEN)`. Extras like `isGlobal` change the module and are not part of the options.

---

## 3. Cut an application into modules

Cut by subject, not by layer. `RoomsModule` and `BookingsModule` are good. `ServicesModule` and `RepositoriesModule` are not, because each change then touches all of them.

```mermaid
flowchart TD
    App["AppModule"] --> Bookings["BookingsModule"]
    App --> Billing["BillingModule"]
    Billing --> Bookings
    Bookings --> Rooms["RoomsModule"]
    Bookings --> Database["DatabaseModule (global)"]
```

Rules that keep it healthy:

- Arrows go one way. If Billing needs Bookings, then Bookings knows nothing about Billing.
- A module reads and writes only its own tables. It asks others through their exported service.
- If something must happen in Billing after a booking, Bookings announces it, and Billing listens. For work that must not be lost, use the outbox ([Module 08](08-persistence-transactions-and-outbox.md)).

An application like this is a **modular monolith**: one process, clear borders. If a part must run alone later, its border is already there.

**Test the structure.** Nest can give you its graph. With `preview: true` it does not even create your services:

```typescript
const context = await NestFactory.createApplicationContext(AppModule, {
  snapshot: true,
  preview: true,
});
const { nodes, edges } = context.get(SerializedGraph).toJSON();
// check: no edge of type 'module-to-module' from Bookings to Billing
```

**Look around in a running application.** `await repl(AppModule)` starts a console. `debug()` lists the modules, `get(BookingsService)` gives you the object, and you can call its methods.

---

## 4. Circles

There are three kinds, and they look alike.

| Circle between | What you see | First aid |
| --- | --- | --- |
| Files | `ReferenceError: Cannot access 'X' before initialization` | Move the shared constant or type to a third file |
| Modules | `The module at index [0] of the X "imports" array is undefined`, or the error above | `forwardRef(() => XModule)` on both sides |
| Services | `A circular dependency has been detected` or an argument without a name | `@Inject(forwardRef(() => X))` on both sides |

### ES modules are strict

With ES modules, two files with services that need each other fail **before Nest runs**, even with `forwardRef`:

```typescript
import { BookingsService } from './bookings.service.js';

@Injectable()
export class RoomsService {
  constructor(@Inject(forwardRef(() => BookingsService)) readonly bookings: BookingsService) {}
} //                                                               ^ this is the problem
```

`forwardRef` waits, but the compiler also writes the **type** of the parameter into the file, as a value. This value is needed at once, while the other file is still loading. Take the type from a type import, and only the function touches the value:

```typescript
import * as other from './bookings.service.js';
import type { BookingsService } from './bookings.service.js';

@Injectable()
export class RoomsService {
  constructor(
    @Inject(forwardRef(() => other.BookingsService)) readonly bookings: BookingsService,
  ) {}
}
```

A file `index.ts` that exports everything of a folder (_barrel file_) often builds such circles without anybody noticing. Import from the file itself inside of a folder.

### What `forwardRef` costs

To break the circle, Nest must give one class the other before it is ready. So it gives away an empty object first, and later copies the fields onto it. Therefore:

- Fields with `#` do not work: `TypeError: Cannot read private member`.
- `this` inside of the constructor is a different object. A listener that you register there works on the wrong one.
- You cannot rely on the order of the constructors.

### Better: remove the circle

1. **A third service.** Rooms and Bookings both need the calendar? Then the calendar is its own service.
2. **Turn an arrow round.** Rooms must react to bookings? Bookings sends an event, Rooms listens.
3. **Ask later.** One side calls `moduleRef.get(X, { strict: false })` when it needs the other. The circle stays, but the objects are real.

---

## 5. Then vs now

| Then | Now |
| --- | --- |
| Projects compiled to CommonJS; a circle between files gave `undefined`, and Nest reported it | New projects of 12 use ES modules; the same circle stops the program with a `ReferenceError` |
| Equal dynamic modules were found by a hash of their content | Since 11 they are compared by reference; `'deep-hash'` brings the old way back |
| Dynamic modules with `forRootAsync` written by hand | `ConfigurableModuleBuilder`, since 9 |

When you upgrade from 10, look for dynamic modules that are created twice with the same options. They were one module before.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Two caches**

- **Naive assumption / failure mode:** A developer sees "can't resolve dependencies", adds `RoomsService` to the providers of the bookings module, and the error is gone.
- **Mechanism and observable signal:** The class is now created twice, each with its own cache; a price that changes in one place stays old in the other until the next restart.
- **Production practice and trade-off:** Export the service from its module and import this module; a test compares both objects, or checks that no class name appears twice in the graph.

**Case 2: The import that broke the start**

- **Naive assumption / failure mode:** After the move to ES modules, somebody adds a constant to `bookings.module.ts` and imports it in a service of the same module.
- **Mechanism and observable signal:** The module file imports the service, and the service imports the module file; the program ends with a `ReferenceError` that names no Nest class at all.
- **Production practice and trade-off:** Put tokens and constants in their own file without imports, and let the linter report circles; it is one more small file for each module.

## Expert and Niche Boundary Cases

- **Private fields and `forwardRef` — Trigger:** a class with a `#` field takes part in a circle. **Observable signal:** the start works, and the first call throws a `TypeError`. **Blast radius:** all methods that use the field. **Decision/containment rule:** remove the circle or use the keyword `private`. Proof: [`../examples/04-modules.test.ts`](../examples/04-modules.test.ts) › `"a class with forwardRef is not the object of its constructor"`.
- **Same options, two modules — Trigger:** two modules call `register()` with equal options. **Observable signal:** twice the connections, or a cache that is empty in one of them. **Blast radius:** memory and connections of the process. **Decision/containment rule:** call it once and share the result. Proof: [`../examples/04-modules.test.ts`](../examples/04-modules.test.ts) › `"each call of register makes a new module"`.
- **Global and imported token — Trigger:** a module imports a provider with the same token as a global one. **Observable signal:** this module uses another value than the rest. **Blast radius:** the module and those it exports to. **Decision/containment rule:** use this on purpose for overrides, and write it down. Proof: [`../examples/04-modules.test.ts`](../examples/04-modules.test.ts) › `"an imported module wins against a global one"`.
- **Circle between files — Trigger:** two service files import each other as values. **Observable signal:** `ReferenceError` before the first log line of Nest. **Blast radius:** the whole start. **Decision/containment rule:** type import plus `forwardRef`, or a third file. Proof: [`../examples/04-modules.test.ts`](../examples/04-modules.test.ts) › `"two files that import each other fail before Nest starts"`.

## Continuity

- **Previous module:** [Module 03: Providers and Scopes](03-providers-and-scopes.md)
- **Next module:** [Module 05: Validation and Serialization](05-validation-and-serialization.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 4 of the ordered route.
- **Cross-track ownership:** optional reading: [javascript · Module 08](../../../languages/javascript/modules/08-modules.md) covers ES modules and their loading order. This track explains everything you need for Nest.

---

## Interview Drill

<details><summary>1. What does `exports` do in a module?</summary>

It names the providers and imported modules that others may use after they import this module. Everything else is private. See [§ 1](#1-private-and-public).
</details>

<details><summary>2. "Nest can't resolve dependencies." How do you proceed?</summary>

Read the position, the token and the module. Check the exports of the owner, then the imports of the user. If the name is missing, the type does not exist at run time. See [§ 1](#nest-cant-resolve-dependencies).
</details>

<details><summary>3. Why is it wrong to add the missing service to your own providers?</summary>

It creates a second object with its own state. See [§ 1](#nest-cant-resolve-dependencies).
</details>

<details><summary>4. What is the difference between `forRoot`, `register` and `forFeature`?</summary>

It is a convention: options for the whole application, for the calling module, and an addition for one module on top of the root options. See [§ 2](#2-modules-with-options).
</details>

<details><summary>5. Two modules import the same dynamic module with the same options. How many objects of its service exist?</summary>

Two, because Nest compares the module objects. Share one constant, export it again, or use `deep-hash`. See [§ 2](#2-modules-with-options).
</details>

<details><summary>6. `forwardRef` is on both sides, and the program still ends with a `ReferenceError`. Why?</summary>

The compiler writes the parameter type into the file as a value, and with ES modules the class does not exist yet. Import the type with `import type`. See [§ 4](#es-modules-are-strict).
</details>

<details><summary>7. How do you remove a circle between two services?</summary>

Move the shared part to a third service, or replace one call by an event. `ModuleRef` is the last resort before `forwardRef`. See [§ 4](#better-remove-the-circle).
</details>

<details><summary>8. How do you keep the borders between modules over years?</summary>

Few exports, arrows in one direction, own tables, and a test that reads the module graph. See [§ 3](#3-cut-an-application-into-modules).
</details>
