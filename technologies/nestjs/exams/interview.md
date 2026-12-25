# NestJS Interview: Question Bank (`interview`)

65 original questions. They come from the modules of this track, the official documentation, the source code and tests against version 12.7.6. There is no official exam, so nothing here copies one.

- **Question types:** `single` (one correct answer), `multi` (choose all that apply), `scenario` (a situation from production), `ordering` (put steps in order).
- **Difficulty:** 1 = you use it, 2 = you run it in production, 3 = you know why it behaves like this.

## Domains

| #   | Domain                      | Weight | Questions | Status |
| --- | --------------------------- | ------ | --------- | ------ |
| D1  | Application model           | 8%     | 5         | ✅     |
| D2  | Controllers and routing     | 8%     | 5         | ✅     |
| D3  | Dependency injection        | 8%     | 5         | ✅     |
| D4  | Modules                     | 8%     | 5         | ✅     |
| D5  | Validation                  | 8%     | 5         | ✅     |
| D6  | Request pipeline            | 8%     | 5         | ✅     |
| D7  | Configuration and lifecycle | 8%     | 5         | ✅     |
| D8  | Persistence                 | 8%     | 5         | ✅     |
| D9  | Security                    | 8%     | 5         | ✅     |
| D10 | Background work             | 8%     | 5         | ✅     |
| D11 | Microservices               | 8%     | 5         | ✅     |
| D12 | API styles                  | 8%     | 5         | ✅     |
| D13 | Testing and operations      | 8%     | 5         | ✅     |
|     | **Total** (rounded)         | 100%   | **65**    |        |

---

## D1 · Application model

### Q-NEST-001 · Application model · difficulty 1 · single

Which class receives an HTTP request in Nest?

- A) A controller
- B) A module
- C) A provider
- D) The container

<details><summary>Answer</summary>

**A.** A method of a controller is called for each request that fits its route.

- Why not B: A module only lists what belongs together.
- Why not C: A provider does the work behind the controller.
- Why not D: The container creates the objects; it does not handle requests.
- Ref: [modules/01-application-model-and-build.md](../modules/01-application-model-and-build.md#1-the-parts), https://docs.nestjs.com/first-steps

</details>

### Q-NEST-002 · Application model · difficulty 2 · scenario

A service has `constructor(private clock: Clock) {}`, and `Clock` is an interface. What happens at the start?

- A) Nest creates an empty object
- B) The start fails, because only `Object` is stored as the type
- C) Nest searches for a class that implements `Clock`
- D) The compiler reports an error

<details><summary>Answer</summary>

**B.** An interface does not exist at run time. The container cannot find a provider for `Object`.

- Why not A: Nest never invents an object.
- Why not C: JavaScript does not know which class implements an interface.
- Why not D: The code is valid TypeScript.
- Ref: [modules/01-application-model-and-build.md](../modules/01-application-model-and-build.md#4-how-nest-knows-what-a-constructor-needs), https://docs.nestjs.com/first-steps

</details>

### Q-NEST-003 · Application model · difficulty 3 · scenario

After a change of the build tool the application starts, but every request fails with `Cannot read properties of undefined (reading 'one')`. What is the likely cause?

- A) The controller is not listed in a module
- B) The new tool does not store the types of constructors
- C) The service is created too late
- D) The port is already in use

<details><summary>Answer</summary>

**B.** Without the list, a class looks as if it needs nothing. Nest calls the constructor without arguments.

- Why not A: Then the route would not exist, and the answer would be 404.
- Why not C: Dependencies are created before the classes that need them.
- Why not D: Then the start would fail.
- Ref: [modules/01-application-model-and-build.md](../modules/01-application-model-and-build.md#4-how-nest-knows-what-a-constructor-needs), https://docs.nestjs.com/first-steps

</details>

### Q-NEST-004 · Application model · difficulty 2 · multi

Which statements about Nest 12 are true? Choose two.

- A) A CommonJS program can still use it
- B) Express is no longer supported
- C) It runs on every version of Node.js 20
- D) Its packages are ES modules

<details><summary>Answer</summary>

**A, D.** The packages are ES modules, and current Node.js versions can load them with `require()`.

- Why not B: Express is still the default if you pass no adapter.
- Why not C: It needs 20.19 or later.
- Ref: [modules/01-application-model-and-build.md](../modules/01-application-model-and-build.md#6-es-modules), https://docs.nestjs.com/first-steps

</details>

### Q-NEST-005 · Application model · difficulty 2 · scenario

A nightly script uses `NestFactory.createApplicationContext()`. It finishes its work, but the process does not end. What is missing?

- A) `context.init()`
- B) `app.listen()`
- C) `abortOnError: false`
- D) `context.close()`

<details><summary>Answer</summary>

**D.** `close()` runs the shutdown hooks, which close database connections. Open connections keep the process alive.

- Why not A: The method has already done it.
- Why not B: A script needs no port.
- Why not C: This option is about errors at the start.
- Ref: [modules/01-application-model-and-build.md](../modules/01-application-model-and-build.md#7-programs-without-a-server), https://docs.nestjs.com/first-steps

</details>

## D2 · Controllers and routing

### Q-NEST-006 · Controllers and routing · difficulty 2 · scenario

A controller has `@Get(':id')` and below it `@Get('free')`. The application moves from Express to the Node adapter. What changes for `GET /rooms/free`?

- A) Nothing, both take the first route
- B) Both methods run
- C) The start fails with a conflict
- D) Now the method for `free` answers

<details><summary>Answer</summary>

**D.** The Node adapter takes the most specific route. Express takes the first one that fits.

- Why not A: Only Express uses the order in the code.
- Why not B: One request always has one method.
- Why not C: Conflicts are reported only if you turn the check on.
- Ref: [modules/02-controllers-routing-and-requests.md](../modules/02-controllers-routing-and-requests.md#which-route-answers), https://docs.nestjs.com/controllers

</details>

### Q-NEST-007 · Controllers and routing · difficulty 1 · single

Which status has the answer to a successful `POST` by default?

- A) 204
- B) 200
- C) 201
- D) 202

<details><summary>Answer</summary>

**C.** Nest uses 201 for `POST` and 200 for all other methods. `@HttpCode()` changes it.

- Why not A: An empty result does not change the status.
- Why not B: This is the default of the other methods.
- Why not D: You have to set it yourself.
- Ref: [modules/02-controllers-routing-and-requests.md](../modules/02-controllers-routing-and-requests.md#3-the-answer), https://docs.nestjs.com/controllers

</details>

### Q-NEST-008 · Controllers and routing · difficulty 2 · scenario

After a change, one route never answers, and the log is empty. The method now has the parameter `@Res() res` and ends with `return result`. What is the reason?

- A) The result cannot be written as JSON
- B) The response object must be the first parameter
- C) A guard blocks the request
- D) With `@Res()` Nest ignores the returned value

<details><summary>Answer</summary>

**D.** The method took over the answer and never sent one. `passthrough: true` or removing `@Res()` repairs it.

- Why not A: That would give status 500 and a log entry.
- Why not B: The position does not matter.
- Why not C: A guard would answer with 403.
- Ref: [modules/02-controllers-routing-and-requests.md](../modules/02-controllers-routing-and-requests.md#the-trap-of-res), https://docs.nestjs.com/controllers

</details>

### Q-NEST-009 · Controllers and routing · difficulty 3 · scenario

An export streams rows from a generator. After 10,000 rows the database fails. What does the client get?

- A) A second answer with the error
- B) Status 200 and a normal end
- C) Status 500 with an error message
- D) Status 200 and a connection that breaks

<details><summary>Answer</summary>

**D.** The headers were sent with the first row. Nest breaks the connection, so the client can notice the error.

- Why not A: One request has only one answer.
- Why not B: A normal end would hide the error.
- Why not C: The status is already on its way.
- Ref: [modules/02-controllers-routing-and-requests.md](../modules/02-controllers-routing-and-requests.md#5-streams), https://docs.nestjs.com/controllers

</details>

### Q-NEST-010 · Controllers and routing · difficulty 2 · multi

Which statements about cookies in Nest 12 are true? Choose two.

- A) `httpOnly` is on by default
- B) A signed value cannot be read by the user
- C) `@SignedCookies()` returns nothing for a changed value
- D) `maxAge` counts seconds

<details><summary>Answer</summary>

**C, D.** The signature shows changes. The new cookie methods count seconds, as the standard does.

- Why not A: Only `path` has a default value.
- Why not B: The value is readable; only changes are detected.
- Ref: [modules/02-controllers-routing-and-requests.md](../modules/02-controllers-routing-and-requests.md#6-files-cookies-and-sessions), https://docs.nestjs.com/controllers

</details>

## D3 · Dependency injection

### Q-NEST-011 · Dependency injection · difficulty 2 · scenario

`CurrentUser` has request scope. `Bookings` needs `CurrentUser` and `Repository`, and `BookingsController` needs `Bookings`. Which classes does Nest create for each request?

- A) Only `CurrentUser`
- B) All four
- C) `CurrentUser`, `Bookings` and `BookingsController`
- D) `CurrentUser` and `Repository`

<details><summary>Answer</summary>

**C.** The scope climbs up to everything that needs the class. `Repository` lies below and stays shared.

- Why not A: A shared `Bookings` could not hold a user that changes.
- Why not B: `Repository` does not need the user.
- Why not D: `Repository` stays shared, and the classes above `CurrentUser` do not.
- Ref: [modules/03-providers-and-scopes.md](../modules/03-providers-and-scopes.md#request-scope-climbs-up), https://docs.nestjs.com/fundamentals/injection-scopes

</details>

### Q-NEST-012 · Dependency injection · difficulty 3 · scenario

Under load, a few users see the name of another user. The service writes `this.user = user`, waits for the database and then reads `this.user`. What is the cause?

- A) The cache has no lifetime
- B) Two threads write the field at the same time
- C) The database returns wrong rows
- D) The requests share one object and take turns at `await`

<details><summary>Answer</summary>

**D.** While the first request waits, the second one overwrites the field.

- Why not A: No cache is involved.
- Why not B: Node.js runs this code in one thread.
- Why not C: The rows are right; the field is wrong.
- Ref: [modules/03-providers-and-scopes.md](../modules/03-providers-and-scopes.md#3-how-long-an-object-lives), https://docs.nestjs.com/fundamentals/injection-scopes

</details>

### Q-NEST-013 · Dependency injection · difficulty 2 · single

Every log line needs the ID of the request. Which solution keeps the logger shared?

- A) `Scope.REQUEST` for the logger
- B) `AsyncLocalStorage` with `run` in a middleware
- C) A field in the logger that a middleware sets
- D) `Scope.TRANSIENT` for the logger

<details><summary>Answer</summary>

**B.** The storage keeps the value for everything that the request starts.

- Why not A: Then every class that logs is created for each request.
- Why not C: Parallel requests overwrite the field.
- Why not D: A transient object lives as long as its owner and knows no request.
- Ref: [modules/03-providers-and-scopes.md](../modules/03-providers-and-scopes.md#4-data-of-a-request-without-new-objects), https://docs.nestjs.com/fundamentals/injection-scopes

</details>

### Q-NEST-014 · Dependency injection · difficulty 2 · single

`{ provide: 'STORE', useClass: Cache }` stands next to `Cache` in the same module. How many objects of `Cache` exist?

- A) One for each request
- B) One
- C) Two
- D) None until the first use

<details><summary>Answer</summary>

**C.** `useClass` creates its own object. `useExisting` would lead to the first one.

- Why not A: Neither of them has request scope.
- Why not B: That would be `useExisting`.
- Why not D: Shared objects are created at the start.
- Ref: [modules/03-providers-and-scopes.md](../modules/03-providers-and-scopes.md#1-tokens), https://docs.nestjs.com/fundamentals/injection-scopes

</details>

### Q-NEST-015 · Dependency injection · difficulty 2 · multi

Which statements about request-scoped providers are true? Choose two.

- A) A scheduled job gets `undefined` for `REQUEST`
- B) `app.get()` returns a new object for each call
- C) `onModuleInit` does not run in them
- D) They make the start of the application slower

<details><summary>Answer</summary>

**A, C.** Lifecycle hooks belong to shared objects, and code without a request has no request to give.

- Why not B: `get()` throws an error; `resolve()` creates objects.
- Why not D: They cost time in each request, not at the start.
- Ref: [modules/03-providers-and-scopes.md](../modules/03-providers-and-scopes.md#request-scope-climbs-up), https://docs.nestjs.com/fundamentals/injection-scopes

</details>

## D4 · Modules

### Q-NEST-016 · Modules · difficulty 1 · single

`BookingsModule` imports `RoomsModule`. Nest says that `RoomsService` is not available in `BookingsModule`. What is the most likely cause?

- A) `RoomsModule` does not export `RoomsService`
- B) `BookingsModule` must list `RoomsService` in its providers
- C) The order of the imports is wrong
- D) `RoomsModule` is not global

<details><summary>Answer</summary>

**A.** A provider is private until its module exports it.

- Why not B: That would create a second object.
- Why not C: The order matters only if two imports offer the same token.
- Why not D: An import is enough; global is not needed.
- Ref: [modules/04-modules-and-circular-dependencies.md](../modules/04-modules-and-circular-dependencies.md#1-private-and-public), https://docs.nestjs.com/modules

</details>

### Q-NEST-017 · Modules · difficulty 2 · scenario

`RoomsService` keeps prices in memory. After a price change, the rooms page shows the new price and the bookings page the old one. Both run in the same process. What do you look for?

- A) A missing `await` in the update
- B) A request-scoped controller
- C) `RoomsService` in the providers of two modules
- D) A wrong cache header

<details><summary>Answer</summary>

**C.** Each module that lists the class creates its own object with its own memory.

- Why not A: Then both pages would show the same old price for a short time.
- Why not B: It would still receive the one shared service.
- Why not D: The two pages do not share a header, and the price is held in the process.
- Ref: [modules/04-modules-and-circular-dependencies.md](../modules/04-modules-and-circular-dependencies.md#nest-cant-resolve-dependencies), https://docs.nestjs.com/modules

</details>

### Q-NEST-018 · Modules · difficulty 3 · single

Two service files import each other. Both parameters use `forwardRef`. The project uses ES modules and ends with a `ReferenceError`. What is the smallest correct fix?

- A) `import type` for the parameter type, and the value only inside of `forwardRef`
- B) `@Global()` on both modules
- C) `Scope.REQUEST` for one of them
- D) `moduleIdGeneratorAlgorithm: 'deep-hash'`

<details><summary>Answer</summary>

**A.** The compiler writes the parameter type into the file as a value. A type import prevents it.

- Why not B: The error happens before Nest sees any module.
- Why not C: The scope plays no role while files are loaded.
- Why not D: This option compares dynamic modules.
- Ref: [modules/04-modules-and-circular-dependencies.md](../modules/04-modules-and-circular-dependencies.md#es-modules-are-strict), https://docs.nestjs.com/modules

</details>

### Q-NEST-019 · Modules · difficulty 2 · single

Two modules import `CacheModule.register({ ttl: 60 })`, each with its own call. What happens in version 12 with default settings?

- A) The start fails because of a duplicate
- B) Nest creates two modules with two caches
- C) The second call changes the first
- D) Nest finds out that they are equal and shares one

<details><summary>Answer</summary>

**B.** Since version 11 Nest compares dynamic modules by reference.

- Why not A: Duplicates are allowed.
- Why not C: The modules are independent.
- Why not D: That needs the option `deep-hash`.
- Ref: [modules/04-modules-and-circular-dependencies.md](../modules/04-modules-and-circular-dependencies.md#2-modules-with-options), https://docs.nestjs.com/modules

</details>

### Q-NEST-020 · Modules · difficulty 3 · multi

Billing must create an invoice after each booking. Which designs keep the arrow in one direction, from Billing to Bookings? Choose two.

- A) `BookingsService` calls `BillingService` with `forwardRef`
- B) Bookings writes a message to an outbox, and Billing handles it
- C) Bookings publishes an event, and Billing listens
- D) `BillingModule` becomes global, and Bookings injects its service

<details><summary>Answer</summary>

**B, C.** In both cases Bookings does not know who listens.

- Why not A: This is a circle.
- Why not D: The import disappears from the code, but Bookings still depends on Billing.
- Ref: [modules/04-modules-and-circular-dependencies.md](../modules/04-modules-and-circular-dependencies.md#3-cut-an-application-into-modules), https://docs.nestjs.com/modules

</details>

## D5 · Validation

### Q-NEST-021 · Validation · difficulty 1 · single

A method has the parameter `@Body() booking: CreateBooking`. No pipe is registered. A client sends `{ "title": 5 }`, but `title` is a `string` in the class. What happens?

- A) Status `400`
- B) Status `500`
- C) The method runs with the number `5`
- D) Nest converts the number to a text

<details><summary>Answer</summary>

**C.** Types do not exist at run time. Without a pipe nobody checks.

- Why not A: This needs a validation pipe.
- Why not B: Nothing fails in Nest itself.
- Why not D: Nest converts nothing without a pipe.
- Ref: [modules/05-validation-and-serialization.md](../modules/05-validation-and-serialization.md#1-types-are-gone-at-run-time), https://docs.nestjs.com/application/validation

</details>

### Q-NEST-022 · Validation · difficulty 2 · scenario

A query has `onlyFree=false`. The code uses `z.coerce.boolean()`, and users always see only free rooms. What is the right fix?

- A) `z.stringbool()`
- B) `ValidationPipe` with `enableImplicitConversion`
- C) `z.boolean()`
- D) `z.coerce.boolean().default(false)`

<details><summary>Answer</summary>

**A.** `coerce` uses the rules of JavaScript, where each text that is not empty is true. `stringbool` reads the word.

- Why not B: It has the same problem.
- Why not C: It refuses every text, so each request gets a `400`.
- Why not D: The default helps only if the value is missing.
- Ref: [modules/05-validation-and-serialization.md](../modules/05-validation-and-serialization.md#4-convert-texts), https://docs.nestjs.com/application/validation

</details>

### Q-NEST-023 · Validation · difficulty 2 · multi

A project uses `new ValidationPipe({ whitelist: true })`. Which parameters are NOT fully checked? Choose two.

- A) `@Body() booking: CreateBooking`
- B) `@Query() query: ListQuery`, where `ListQuery` is a class with decorators
- C) `@Body() bookings: CreateBooking[]`
- D) A class with `@ValidateNested()` on an inner object, but without `@Type`

<details><summary>Answer</summary>

**C, D.** The type of the list items and of the inner object does not exist at run time.

- Why not A: This is the normal case.
- Why not B: A query object with a class is checked like a body.
- Ref: [modules/05-validation-and-serialization.md](../modules/05-validation-and-serialization.md#3-check-with-a-class), https://docs.nestjs.com/application/validation

</details>

### Q-NEST-024 · Validation · difficulty 2 · scenario

`User` has `@Exclude()` on `passwordHash`, and `ClassSerializerInterceptor` is global. After a change to a faster query, the hash appears in the response. Why?

- A) The interceptor must be registered on each route
- B) The new query returns plain rows and not objects of `User`
- C) The response is cached
- D) `@Exclude()` works only with `transform: true`

<details><summary>Answer</summary>

**B.** The interceptor reads the decorators from the class of the object. A plain row has none.

- Why not A: A global interceptor covers all routes.
- Why not C: A cache would show the old response, without the hash.
- Why not D: This option belongs to the validation of input.
- Ref: [modules/05-validation-and-serialization.md](../modules/05-validation-and-serialization.md#6-control-what-leaves), https://docs.nestjs.com/application/validation

</details>

### Q-NEST-025 · Validation · difficulty 2 · single

Where does the check "the room is still free at this time" belong?

- A) In a pipe that asks the database
- B) In the schema, with an asynchronous `refine`
- C) In a constraint of the database that the insert must pass
- D) In the service, with a query before the insert

<details><summary>Answer</summary>

**C.** Only the database can decide at the moment of the insert.

- Why not A: The same problem, earlier in the request.
- Why not B: The answer can be old when the insert runs.
- Why not D: Two requests can both see a free room.
- Ref: [modules/05-validation-and-serialization.md](../modules/05-validation-and-serialization.md#5-the-check-is-not-the-rule), https://docs.nestjs.com/application/validation

</details>

## D6 · Request pipeline

### Q-NEST-026 · Request pipeline · difficulty 1 · ordering

Put these steps into the order in which Nest runs them for a successful request: 1 pipe, 2 guard, 3 middleware, 4 interceptor before the method.

- A) 2, 3, 1, 4
- B) 3, 4, 2, 1
- C) 3, 2, 1, 4
- D) 3, 2, 4, 1

<details><summary>Answer</summary>

**D.** Middleware comes first, then guards, then interceptors, and the pipes run directly before the method.

- Why not A: Middleware runs before guards.
- Why not B: Interceptors run after guards.
- Why not C: Interceptors start before the pipes.
- Ref: [modules/06-guards-interceptors-filters-and-middleware.md](../modules/06-guards-interceptors-filters-and-middleware.md#1-the-way-of-a-request), https://docs.nestjs.com/request-lifecycle

</details>

### Q-NEST-027 · Request pipeline · difficulty 2 · scenario

A dashboard uses a global interceptor to count requests by status. During an attack with wrong tokens it shows nothing unusual. Why?

- A) Interceptors do not run for `POST`
- B) The interceptor needs `APP_INTERCEPTOR`
- C) RxJS drops errors
- D) The guard refuses the requests before any interceptor runs

<details><summary>Answer</summary>

**D.** Guards come first, so the interceptor never sees a refused request.

- Why not A: Interceptors run for every method.
- Why not B: The registration changes injection, not the order.
- Why not C: Errors go through the stream, but here the stream does not exist.
- Ref: [modules/06-guards-interceptors-filters-and-middleware.md](../modules/06-guards-interceptors-filters-and-middleware.md#1-the-way-of-a-request), https://docs.nestjs.com/request-lifecycle

</details>

### Q-NEST-028 · Request pipeline · difficulty 2 · single

A route has `@UseFilters(HttpFilter, EverythingFilter)`. `EverythingFilter` has `@Catch()`. The method throws a `ConflictException`. Who answers?

- A) `EverythingFilter`
- B) Both, in this order
- C) The built-in filter
- D) `HttpFilter`

<details><summary>Answer</summary>

**A.** On one level Nest asks the filter that is registered last first, and it fits every error.

- Why not B: Only one filter handles an error.
- Why not C: It answers only if no other filter fits.
- Why not D: It stands first, so it is asked last.
- Ref: [modules/06-guards-interceptors-filters-and-middleware.md](../modules/06-guards-interceptors-filters-and-middleware.md#5-filters-answer-errors), https://docs.nestjs.com/request-lifecycle

</details>

### Q-NEST-029 · Request pipeline · difficulty 2 · single

What does the global guard do best with a route that has no rule at all?

- A) Refuse it
- B) Ask the controller
- C) Let the request pass and write a warning
- D) Return `undefined`

<details><summary>Answer</summary>

**A.** A forgotten rule must lead to a closed route.

- Why not B: The controller has no rule either.
- Why not C: Nobody reads the warning in time, and the data is open.
- Why not D: It works like a refusal, but nobody understands the intention.
- Ref: [modules/06-guards-interceptors-filters-and-middleware.md](../modules/06-guards-interceptors-filters-and-middleware.md#3-guards-read-rules), https://docs.nestjs.com/request-lifecycle

</details>

### Q-NEST-030 · Request pipeline · difficulty 3 · scenario

An interceptor with `timeout(3000)` protects the route that creates bookings. Some customers get the status `408` and still find a booking later. What is the best improvement?

- A) A `statement_timeout` in the database and a key that makes repeated requests harmless
- B) A filter for `TimeoutError` that deletes the booking
- C) `finalize` instead of `timeout`
- D) A longer time limit

<details><summary>Answer</summary>

**A.** The limit must stop the work itself. The key protects against the repeated request of the client.

- Why not B: The booking may be saved after the filter has run.
- Why not C: `finalize` limits nothing.
- Why not D: It makes the problem rarer, not smaller.
- Ref: [modules/06-guards-interceptors-filters-and-middleware.md](../modules/06-guards-interceptors-filters-and-middleware.md#4-interceptors-see-both-ways), https://docs.nestjs.com/request-lifecycle

</details>

## D7 · Configuration and lifecycle

### Q-NEST-031 · Configuration and lifecycle · difficulty 2 · scenario

During each release, a few requests fail with `500` and the log says "the pool is closed". `enableShutdownHooks()` is set. What is the cause?

- A) The platform sends `SIGKILL` at once
- B) The new version has a wrong password
- C) The readiness check is too slow
- D) The pool closes in `onModuleDestroy`, while requests are still running

<details><summary>Answer</summary>

**D.** `onModuleDestroy` runs before the port closes. Connections belong into `onApplicationShutdown`.

- Why not A: Then there would be no log entry and no `500`, but a broken connection.
- Why not B: The error would stay after the release.
- Why not C: It leads to refused connections, not to a closed pool.
- Ref: [modules/07-configuration-logging-and-lifecycle.md](../modules/07-configuration-logging-and-lifecycle.md#5-stop-without-losing-requests), https://docs.nestjs.com/fundamentals/lifecycle-events

</details>

### Q-NEST-032 · Configuration and lifecycle · difficulty 2 · single

Why should a server wait a few seconds between "not ready" and closing its port?

- A) Some routers still send requests until they see the change
- B) The garbage collector needs time
- C) Node.js cannot close a port at once
- D) The logs must be written

<details><summary>Answer</summary>

**A.** The signal and the update of the routers happen at the same time.

- Why not B: It has nothing to do with connections.
- Why not C: It can, and this is the problem.
- Why not D: Logs go to the standard output at once.
- Ref: [modules/07-configuration-logging-and-lifecycle.md](../modules/07-configuration-logging-and-lifecycle.md#5-stop-without-losing-requests), https://docs.nestjs.com/fundamentals/lifecycle-events

</details>

### Q-NEST-033 · Configuration and lifecycle · difficulty 1 · single

What happens after `SIGTERM` if the application never called `enableShutdownHooks()`?

- A) The process ends at once, without hooks
- B) All hooks run, but in a different order
- C) Nest waits 30 seconds
- D) Nest ignores the signal

<details><summary>Answer</summary>

**A.** Without a listener for the signal, Node.js ends the process.

- Why not B: No hook runs.
- Why not C: This is the time that Kubernetes gives, not Nest.
- Why not D: The default action of the signal is the end of the process.
- Ref: [modules/07-configuration-logging-and-lifecycle.md](../modules/07-configuration-logging-and-lifecycle.md#4-hooks), https://docs.nestjs.com/fundamentals/lifecycle-events

</details>

### Q-NEST-034 · Configuration and lifecycle · difficulty 2 · scenario

After a booking, the service emits `booking.created` with `@nestjs/event-emitter`, and a listener sends a mail. Some customers get no mail, and the API reports no error. Which explanation fits?

- A) Errors of the listener are only logged, and events are lost when the process ends
- B) `emit` waits too long
- C) The event name must be a symbol
- D) The listener needs `async: true`

<details><summary>Answer</summary>

**A.** An event in memory is a function call without an answer. For mails you need an outbox or a queue.

- Why not B: `emit` does not wait at all.
- Why not C: A text works as well.
- Why not D: It changes when the listener runs, not what happens after an error.
- Ref: [modules/07-configuration-logging-and-lifecycle.md](../modules/07-configuration-logging-and-lifecycle.md#3-events-in-memory), https://docs.nestjs.com/fundamentals/lifecycle-events

</details>

### Q-NEST-035 · Configuration and lifecycle · difficulty 2 · multi

Which statements about settings are true? Choose two.

- A) No code outside of the settings module should read `process.env`
- B) `config.get()` with a wrong name throws an error
- C) Files from the option `load` are checked by `validationSchema`
- D) A schema should check them before the first request

<details><summary>Answer</summary>

**A, D.** One strict place gives typed values and stops a bad release early.

- Why not B: It gives `undefined`; `getOrThrow` throws.
- Why not C: The schema covers only environment variables.
- Ref: [modules/07-configuration-logging-and-lifecycle.md](../modules/07-configuration-logging-and-lifecycle.md#1-settings), https://docs.nestjs.com/fundamentals/lifecycle-events

</details>

## D8 · Persistence

### Q-NEST-036 · Persistence · difficulty 2 · scenario

The service saves an order, commits and then publishes an event to a broker. Once a week an order has no event. What fixes it?

- A) Repeat the publishing three times
- B) Write the event into an outbox table in the same transaction
- C) Publish before the commit
- D) Use a faster broker

<details><summary>Answer</summary>

**B.** The process can die between two systems. One transaction in one system has no such gap.

- Why not A: A dead process does not repeat anything.
- Why not C: Then there are events for orders that were rolled back.
- Why not D: The gap becomes smaller, but it stays.
- Ref: [modules/08-persistence-transactions-and-outbox.md](../modules/08-persistence-transactions-and-outbox.md#5-the-outbox), https://docs.nestjs.com/reliability/outbox

</details>

### Q-NEST-037 · Persistence · difficulty 2 · single

Two requests check that a room is free and then both book it. Which solution is reliable?

- A) A `Map` with the rooms in the service
- B) A second check after the insert, without a transaction
- C) An `EXCLUDE` rule in the database
- D) A transaction around check and insert, with the default level

<details><summary>Answer</summary>

**C.** Only the database sees both writes, across all processes.

- Why not A: A second process has its own map.
- Why not B: Both can see each other and both delete, so both bookings are lost.
- Why not D: With `READ COMMITTED`, both transactions read "free".
- Ref: [modules/08-persistence-transactions-and-outbox.md](../modules/08-persistence-transactions-and-outbox.md#4-two-requests-at-the-same-time), https://docs.nestjs.com/reliability/outbox

</details>

### Q-NEST-038 · Persistence · difficulty 3 · scenario

Under load, all requests hang. The database has no work, and all connections of the pool are "idle in transaction". What is the likely cause?

- A) An index is missing
- B) The pool is too large
- C) The messages are too big
- D) Code inside of a transaction queries the pool and waits for another connection

<details><summary>Answer</summary>

**D.** Each transaction holds a connection and waits for one more. Nobody can finish.

- Why not A: Then the database would be busy.
- Why not B: A larger pool hides the problem for a while.
- Why not C: It has nothing to do with waiting transactions.
- Ref: [modules/08-persistence-transactions-and-outbox.md](../modules/08-persistence-transactions-and-outbox.md#3-transactions), https://docs.nestjs.com/reliability/outbox

</details>

### Q-NEST-039 · Persistence · difficulty 2 · multi

Which statements about `@nestjs/outbox` are true? Choose two.

- A) `processInTransaction()` writes the inbox entry together with the effect
- B) `add()` works without a transaction in production
- C) A message can be delivered more than once
- D) A dead letter is deleted after an hour

<details><summary>Answer</summary>

**A, C.** Delivery is at least once; the inbox in the same transaction makes the effect happen once.

- Why not B: It throws an `OutboxTransactionRequiredError`.
- Why not D: It waits for a person.
- Ref: [modules/08-persistence-transactions-and-outbox.md](../modules/08-persistence-transactions-and-outbox.md#5-the-outbox), https://docs.nestjs.com/reliability/outbox

</details>

### Q-NEST-040 · Persistence · difficulty 2 · single

A release adds a column `source text NOT NULL` without a default to a table that is still empty. What happens during the release?

- A) Nothing, the old version ignores the column
- B) Inserts of the old version fail
- C) Reads of the old version fail
- D) PostgreSQL fills in an empty text

<details><summary>Answer</summary>

**B.** The old code does not send a value for the new column. If the table had rows, already the migration would fail.

- Why not A: It is true for reading, not for inserting.
- Why not C: It selects only the columns that it knows.
- Why not D: There is no default unless you declare one.
- Ref: [modules/08-persistence-transactions-and-outbox.md](../modules/08-persistence-transactions-and-outbox.md#7-change-tables), https://docs.nestjs.com/reliability/outbox

</details>

## D9 · Security

### Q-NEST-041 · Security · difficulty 1 · single

A signed-in user calls a route that only managers may use. What is the right answer?

- A) `403`
- B) `400`
- C) `500`
- D) `401`

<details><summary>Answer</summary>

**A.** The server knows the user, and the user lacks the right.

- Why not B: The request itself is correct.
- Why not C: Nothing is broken.
- Why not D: It means that the server does not know who calls.
- Ref: [modules/09-authentication-and-authorization.md](../modules/09-authentication-and-authorization.md#5-may-you-do-this), https://docs.nestjs.com/security/authentication

</details>

### Q-NEST-042 · Security · difficulty 2 · scenario

`GET /invoices/:id` needs a sign-in. A customer changes the ID and reads a foreign invoice. What is missing?

- A) A shorter lifetime of the token
- B) HTTPS
- C) A check in the service that the invoice belongs to the user
- D) A longer password

<details><summary>Answer</summary>

**C.** Sign-in answers only who somebody is. Each record needs its own check.

- Why not A: The hole exists also in the first minute.
- Why not B: It protects the transport.
- Why not D: The customer is signed in correctly.
- Ref: [modules/09-authentication-and-authorization.md](../modules/09-authentication-and-authorization.md#5-may-you-do-this), https://docs.nestjs.com/security/authentication

</details>

### Q-NEST-043 · Security · difficulty 2 · single

Why should a refresh token work only once?

- A) Browsers delete it after one use
- B) A second use shows that somebody else has a copy
- C) The database is faster then
- D) The access token needs it as a key

<details><summary>Answer</summary>

**B.** After the second use, the whole family ends, for the owner and for the thief.

- Why not A: Browsers do not know what it is.
- Why not C: It needs one more write.
- Why not D: The access token has its own signature.
- Ref: [modules/09-authentication-and-authorization.md](../modules/09-authentication-and-authorization.md#4-access-and-refresh-tokens), https://docs.nestjs.com/security/authentication

</details>

### Q-NEST-044 · Security · difficulty 2 · multi

Which statements about browsers are true? Choose two.

- A) `HttpOnly` keeps scripts from reading the cookie
- B) CORS stops foreign `POST` requests from running
- C) `origin: true` with `credentials: true` is a safe default
- D) `enableCsrfProtection()` lets all `GET` requests pass

<details><summary>Answer</summary>

**A, D.** The cookie is hidden from scripts, and `GET` must not change data because it always passes.

- Why not B: CORS hides the answer; a simple request still runs.
- Why not C: Any site can then read answers for a signed-in user.
- Ref: [modules/09-authentication-and-authorization.md](../modules/09-authentication-and-authorization.md#6-browsers), https://docs.nestjs.com/security/authentication

</details>

### Q-NEST-045 · Security · difficulty 2 · scenario

A limit of 100 requests per minute and address works in tests. In production, behind a load balancer, everybody gets `429`. Why?

- A) The application sees only the address of the load balancer
- B) The limit is per process
- C) The clock of the server is wrong
- D) HTTPS counts twice

<details><summary>Answer</summary>

**A.** Set `trustProxy` for your own proxy, so that the real address is used.

- Why not B: This allows more requests, not fewer.
- Why not C: The counter needs only differences of time.
- Why not D: One request counts once.
- Ref: [modules/09-authentication-and-authorization.md](../modules/09-authentication-and-authorization.md#7-limits), https://docs.nestjs.com/security/authentication

</details>

## D10 · Background work

### Q-NEST-046 · Background work · difficulty 2 · single

A worker sends a mail and dies before it marks the job as done. What happens?

- A) The mail is taken back
- B) Another worker does the job again
- C) The queue stops
- D) The job is lost

<details><summary>Answer</summary>

**B.** The queue does not know about the mail. So a job must be safe to repeat.

- Why not A: Nobody can take back a mail.
- Why not C: Other jobs continue.
- Why not D: The job is still in the queue.
- Ref: [modules/10-queues-caching-and-resilience.md](../modules/10-queues-caching-and-resilience.md#1-work-after-the-answer), https://docs.nestjs.com/reliability/resilience

</details>

### Q-NEST-047 · Background work · difficulty 2 · scenario

A client repeats a payment with the same idempotency key while the first request still runs. What does `@nestjs/idempotency` answer?

- A) `201` with an empty body
- B) It runs the payment a second time
- C) `422`
- D) `409` with `Retry-After`

<details><summary>Answer</summary>

**D.** The result is not known yet, so the client should ask again a little later.

- Why not A: There is no result yet.
- Why not B: The key prevents this.
- Why not C: This is the answer for the same key with other content.
- Ref: [modules/10-queues-caching-and-resilience.md](../modules/10-queues-caching-and-resilience.md#2-requests-that-come-twice), https://docs.nestjs.com/reliability/resilience

</details>

### Q-NEST-048 · Background work · difficulty 2 · multi

Which rules help when another service is slow? Choose two.

- A) Repeat each call until it works
- B) Pass the `AbortSignal` of the timeout to the call
- C) Stop calling after many failures, and probe after a pause
- D) Raise the timeout until no error appears

<details><summary>Answer</summary>

**B, C.** The signal ends the work, and the breaker gives the service time.

- Why not A: More calls make the trouble bigger.
- Why not D: More requests then wait at the same time.
- Ref: [modules/10-queues-caching-and-resilience.md](../modules/10-queues-caching-and-resilience.md#3-when-another-service-is-down), https://docs.nestjs.com/reliability/resilience

</details>

### Q-NEST-049 · Background work · difficulty 2 · scenario

`GET /me` has a `CacheInterceptor`. Users see the profiles of others. Why?

- A) The key is only the address, and it is the same for all users
- B) The interceptor runs before the guard
- C) The lifetime is too short
- D) The cache is too small

<details><summary>Answer</summary>

**A.** Cache personal data in the service, with the user in the key.

- Why not B: Guards run first, but the key still has no user.
- Why not C: A shorter lifetime makes it rarer, not right.
- Why not D: A small cache forgets entries; it does not mix them.
- Ref: [modules/10-queues-caching-and-resilience.md](../modules/10-queues-caching-and-resilience.md#4-caching), https://docs.nestjs.com/reliability/resilience

</details>

### Q-NEST-050 · Background work · difficulty 3 · single

The holder of a lock pauses for a minute, the lock expires, and somebody else gets it. What stops the late write of the first holder?

- A) A second lock
- B) `waitForCompletion: true`
- C) A longer lifetime of the lock
- D) A fencing token that the database checks

<details><summary>Answer</summary>

**D.** Each lock has a higher number, and the database refuses lower numbers.

- Why not A: It can expire in the same way.
- Why not B: It works only inside of one process.
- Why not C: A pause can always be longer.
- Ref: [modules/10-queues-caching-and-resilience.md](../modules/10-queues-caching-and-resilience.md#5-scheduled-jobs), https://docs.nestjs.com/reliability/resilience

</details>

## D11 · Microservices

### Q-NEST-051 · Microservices · difficulty 1 · single

A service calls `client.send('pay', data);` and does nothing with the result. What happens?

- A) The message is sent twice
- B) The program does not start
- C) The payment runs, and the result is ignored
- D) Nothing is sent

<details><summary>Answer</summary>

**D.** `send` returns a cold Observable. It starts with the first subscriber.

- Why not A: Without a subscriber, it is not sent at all.
- Why not B: TypeScript and Nest accept it.
- Why not C: This is how `emit` works.
- Ref: [modules/11-microservices-and-transports.md](../modules/11-microservices-and-transports.md#2-requests-and-events), https://docs.nestjs.com/microservices/basics

</details>

### Q-NEST-052 · Microservices · difficulty 2 · scenario

A RabbitMQ consumer in Nest uses the default options. It crashes while it handles a message. What happens to the message?

- A) It is lost
- B) It waits for the restart
- C) It goes to a queue for failed messages
- D) The broker sends it to another consumer

<details><summary>Answer</summary>

**A.** `noAck` is `true` by default, so the broker forgets the message when it is sent.

- Why not B: The broker no longer has it.
- Why not C: You must configure this yourself.
- Why not D: This needs `noAck: false`.
- Ref: [modules/11-microservices-and-transports.md](../modules/11-microservices-and-transports.md#4-which-transport), https://docs.nestjs.com/microservices/basics

</details>

### Q-NEST-053 · Microservices · difficulty 2 · multi

Which transports of Nest can keep an event while the receiver is down? Choose two.

- A) RabbitMQ
- B) TCP
- C) Redis
- D) Kafka

<details><summary>Answer</summary>

**A, D.** A durable queue keeps it until it is confirmed, and a Kafka log keeps it for a set time.

- Why not B: Without a receiver, there is no connection.
- Why not C: The Redis transport uses Pub/Sub, which has no memory.
- Ref: [modules/11-microservices-and-transports.md](../modules/11-microservices-and-transports.md#4-which-transport), https://docs.nestjs.com/microservices/basics

</details>

### Q-NEST-054 · Microservices · difficulty 2 · scenario

An HTTP application with a global `ValidationPipe` also calls `connectMicroservice(options)`. Wrong events reach the database. Why?

- A) Global pipes do not apply to a connected microservice by default
- B) RabbitMQ changes the data
- C) The pipe runs after the handler
- D) Events cannot be validated

<details><summary>Answer</summary>

**A.** Set `inheritAppConfig: true`, or bind the pipe to the controller.

- Why not B: A transport does not change the content.
- Why not C: Pipes always run before the handler.
- Why not D: Pipes work for messages too.
- Ref: [modules/11-microservices-and-transports.md](../modules/11-microservices-and-transports.md#6-http-and-messages-in-one-application), https://docs.nestjs.com/microservices/basics

</details>

### Q-NEST-055 · Microservices · difficulty 2 · single

A call to another service ends with "Connection closed". What do you know?

- A) The other side answered with an error
- B) Neither; the request or the answer may be lost
- C) The work was done
- D) The work was not done

<details><summary>Answer</summary>

**B.** So the request must be safe to repeat, for example with an idempotency key.

- Why not A: Then you would have the error. Perhaps it was sent and got lost on the way.
- Why not C: The request may never have arrived.
- Why not D: The other side may have finished before.
- Ref: [modules/11-microservices-and-transports.md](../modules/11-microservices-and-transports.md#3-one-connection-many-calls), https://docs.nestjs.com/microservices/basics

</details>

## D12 · API styles

### Q-NEST-056 · API styles · difficulty 1 · single

A page should show new bookings as soon as they arrive. The browser sends nothing. What is the simplest solution?

- A) Server-Sent Events
- B) A GraphQL mutation
- C) WebSockets with socket.io
- D) A message broker in the browser

<details><summary>Answer</summary>

**A.** It is a normal HTTP response, and the browser connects again by itself.

- Why not B: A mutation changes data; it does not push.
- Why not C: It works, but it needs an adapter and a client for something that goes in one direction.
- Why not D: Browsers should not talk to a broker.
- Ref: [modules/12-openapi-websockets-and-graphql.md](../modules/12-openapi-websockets-and-graphql.md#1-which-style), https://docs.nestjs.com/openapi/introduction

</details>

### Q-NEST-057 · API styles · difficulty 2 · scenario

A GraphQL query for 50 bookings with their rooms sends 51 SQL queries. What do you do?

- A) Use a loader that collects the room IDs
- B) Raise the number of database connections
- C) Cache the whole answer in the proxy
- D) Add an index

<details><summary>Answer</summary>

**A.** The loader asks once for all rooms of this request.

- Why not B: More queries then run at once.
- Why not C: GraphQL requests are `POST` requests to one address.
- Why not D: Each query gets faster, but there are still 51.
- Ref: [modules/12-openapi-websockets-and-graphql.md](../modules/12-openapi-websockets-and-graphql.md#one-query-and-not-fifty-one), https://docs.nestjs.com/openapi/introduction

</details>

### Q-NEST-058 · API styles · difficulty 2 · multi

Which statements about WebSockets in Nest are true? Choose two.

- A) The gateway must check the origin at the handshake
- B) Each process knows only its own sockets
- C) CORS keeps foreign pages from connecting
- D) `handleConnection` finishes before the first message is handled

<details><summary>Answer</summary>

**A, B.** Any page can open a socket. Its handshake carries cookies with `SameSite=None`, and from another subdomain of your site also `Lax` and `Strict` ones. A broker is needed to reach the other processes.

- Why not C: CORS does not apply to WebSockets.
- Why not D: Nest does not wait for an async `handleConnection`.
- Ref: [modules/12-openapi-websockets-and-graphql.md](../modules/12-openapi-websockets-and-graphql.md#3-websockets), https://docs.nestjs.com/openapi/introduction

</details>

### Q-NEST-059 · API styles · difficulty 3 · scenario

After each release, some live pages miss events. The server counts the events from 1 after its start. What is wrong?

- A) The browser does not send the last ID
- B) Old IDs seem valid in the new run
- C) The feed is too long
- D) SSE cannot continue after a restart

<details><summary>Answer</summary>

**B.** Put a number for the run into the ID, and tell clients of an old run to reload.

- Why not A: `EventSource` sends it.
- Why not C: A longer feed does not create gaps.
- Why not D: It can, with the right IDs.
- Ref: [modules/12-openapi-websockets-and-graphql.md](../modules/12-openapi-websockets-and-graphql.md#when-the-connection-breaks), https://docs.nestjs.com/openapi/introduction

</details>

### Q-NEST-060 · API styles · difficulty 2 · single

You put `@UseGuards(AdminGuard)` on a `@ResolveField()`. What happens with the default settings?

- A) The guard does not run
- B) The program does not start
- C) Nobody gets the field
- D) Only administrators get the field

<details><summary>Answer</summary>

**A.** Nest runs guards only for queries and mutations unless `fieldResolverEnhancers` says something else.

- Why not B: There is not even a warning.
- Why not C: The guard is not asked at all.
- Why not D: This is what you wanted, but it needs a setting.
- Ref: [modules/12-openapi-websockets-and-graphql.md](../modules/12-openapi-websockets-and-graphql.md#what-else-is-different), https://docs.nestjs.com/openapi/introduction

</details>

## D13 · Testing and operations

### Q-NEST-061 · Testing and operations · difficulty 1 · single

The database is down for two minutes. What should the live check answer?

- A) `503`, because the application cannot work
- B) Nothing
- C) `500`
- D) `200`, because the process itself is fine

<details><summary>Answer</summary>

**D.** A restart does not repair the database. The ready check answers `503` and stops the traffic.

- Why not A: The platform would kill all processes.
- Why not B: No answer counts as a failure, so the platform kills the process.
- Why not C: It also counts as a failure.
- Ref: [modules/13-testing-observability-and-deployment.md](../modules/13-testing-observability-and-deployment.md#2-health-checks), https://docs.nestjs.com/deployment

</details>

### Q-NEST-062 · Testing and operations · difficulty 2 · scenario

A test replaces `PaymentsModule.forRoot()` with a fake module by calling `forRoot()` again. The test is green, but the payment provider shows a payment. Why?

- A) The test did not call `app.init()`
- B) The fake module was too slow
- C) `overrideModule()` works only with global modules
- D) Nest compares the objects, and the second call made another one

<details><summary>Answer</summary>

**D.** Save the object once and use it in the application and in the test. A replacement that finds nothing gives no error.

- Why not A: Without it, no request would have worked.
- Why not B: Time plays no role.
- Why not C: It works with each module.
- Ref: [modules/13-testing-observability-and-deployment.md](../modules/13-testing-observability-and-deployment.md#a-replacement-that-does-nothing), https://docs.nestjs.com/deployment

</details>

### Q-NEST-063 · Testing and operations · difficulty 2 · single

Which label is good for a metric of the request time?

- A) The ID of the request
- B) The name of the route
- C) The full address
- D) The ID of the user

<details><summary>Answer</summary>

**B.** There are few routes, so there are few time series.

- Why not A: Each request becomes a series. It belongs in logs and traces.
- Why not C: `/rooms/1` and `/rooms/2` become two series.
- Why not D: Each user becomes a series.
- Ref: [modules/13-testing-observability-and-deployment.md](../modules/13-testing-observability-and-deployment.md#3-see-what-happens), https://docs.nestjs.com/deployment

</details>

### Q-NEST-064 · Testing and operations · difficulty 3 · multi

Which steps are needed for a release without lost requests? Choose two.

- A) Each process runs the migrations at its start
- B) The process stays open for a few seconds after `SIGTERM`
- C) All old processes stop before the new ones start
- D) The ready check really tests what the requests need

<details><summary>Answer</summary>

**B, D.** The check stops a broken version, and the delay gives the routers time to notice.

- Why not A: Several processes then run the migrations against each other.
- Why not C: Between the two versions, nobody answers.
- Ref: [modules/13-testing-observability-and-deployment.md](../modules/13-testing-observability-and-deployment.md#4-a-release-without-a-break), https://docs.nestjs.com/deployment

</details>

### Q-NEST-065 · Testing and operations · difficulty 2 · scenario

Your container runs `npm start`. In each release, some requests fail, and the shutdown hooks write no log line. What do you check first?

- A) The number of processes
- B) Whether `node` gets the signal
- C) The size of the image
- D) The version of npm

<details><summary>Answer</summary>

**B.** Start `node` directly, and call `enableShutdownHooks()`.

- Why not A: More processes do not make the hooks run.
- Why not C: The size changes only the time of the start.
- Why not D: The problem is that npm stands between the platform and your program.
- Ref: [modules/13-testing-observability-and-deployment.md](../modules/13-testing-observability-and-deployment.md#the-container), https://docs.nestjs.com/deployment

</details>

## Mock interview (39 questions, 50 minutes)

Interviews have no official format. This one covers all topics. Close all documents and answer first, then compare with the scoring key.

1. [Q-NEST-003](#q-nest-003--application-model--difficulty-3--scenario) · D1 · Undefined dependency
2. [Q-NEST-009](#q-nest-009--controllers-and-routing--difficulty-3--scenario) · D2 · Error in a stream
3. [Q-NEST-012](#q-nest-012--dependency-injection--difficulty-3--scenario) · D3 · Field in a shared object
4. [Q-NEST-018](#q-nest-018--modules--difficulty-3--single) · D4 · Circle between files
5. [Q-NEST-020](#q-nest-020--modules--difficulty-3--multi) · D4 · Direction of dependencies
6. [Q-NEST-027](#q-nest-027--request-pipeline--difficulty-2--scenario) · D6 · Refused requests
7. [Q-NEST-028](#q-nest-028--request-pipeline--difficulty-2--single) · D6 · Order of filters
8. [Q-NEST-029](#q-nest-029--request-pipeline--difficulty-2--single) · D6 · Closed by default
9. [Q-NEST-030](#q-nest-030--request-pipeline--difficulty-3--scenario) · D6 · Time limit
10. [Q-NEST-031](#q-nest-031--configuration-and-lifecycle--difficulty-2--scenario) · D7 · Pool closed too early
11. [Q-NEST-032](#q-nest-032--configuration-and-lifecycle--difficulty-2--single) · D7 · Delay for routers
12. [Q-NEST-034](#q-nest-034--configuration-and-lifecycle--difficulty-2--scenario) · D7 · Events in memory
13. [Q-NEST-035](#q-nest-035--configuration-and-lifecycle--difficulty-2--multi) · D7 · Settings
14. [Q-NEST-036](#q-nest-036--persistence--difficulty-2--scenario) · D8 · Lost messages
15. [Q-NEST-037](#q-nest-037--persistence--difficulty-2--single) · D8 · Double booking
16. [Q-NEST-038](#q-nest-038--persistence--difficulty-3--scenario) · D8 · Pool that waits for itself
17. [Q-NEST-039](#q-nest-039--persistence--difficulty-2--multi) · D8 · Outbox and inbox
18. [Q-NEST-040](#q-nest-040--persistence--difficulty-2--single) · D8 · Changes during a release
19. [Q-NEST-042](#q-nest-042--security--difficulty-2--scenario) · D9 · Foreign records
20. [Q-NEST-043](#q-nest-043--security--difficulty-2--single) · D9 · Refresh tokens
21. [Q-NEST-044](#q-nest-044--security--difficulty-2--multi) · D9 · CSRF and CORS
22. [Q-NEST-045](#q-nest-045--security--difficulty-2--scenario) · D9 · Limits behind a proxy
23. [Q-NEST-046](#q-nest-046--background-work--difficulty-2--single) · D10 · Jobs that run twice
24. [Q-NEST-047](#q-nest-047--background-work--difficulty-2--scenario) · D10 · Idempotency keys
25. [Q-NEST-048](#q-nest-048--background-work--difficulty-2--multi) · D10 · Timeouts and circuit breakers
26. [Q-NEST-049](#q-nest-049--background-work--difficulty-2--scenario) · D10 · Keys of a cache
27. [Q-NEST-050](#q-nest-050--background-work--difficulty-3--single) · D10 · Fencing tokens
28. [Q-NEST-052](#q-nest-052--microservices--difficulty-2--scenario) · D11 · Acknowledgements in RabbitMQ
29. [Q-NEST-053](#q-nest-053--microservices--difficulty-2--multi) · D11 · Transports
30. [Q-NEST-054](#q-nest-054--microservices--difficulty-2--scenario) · D11 · Hybrid applications
31. [Q-NEST-055](#q-nest-055--microservices--difficulty-2--single) · D11 · Lost connections
32. [Q-NEST-057](#q-nest-057--api-styles--difficulty-2--scenario) · D12 · The N+1 problem
33. [Q-NEST-058](#q-nest-058--api-styles--difficulty-2--multi) · D12 · WebSocket security
34. [Q-NEST-059](#q-nest-059--api-styles--difficulty-3--scenario) · D12 · Resuming a feed
35. [Q-NEST-060](#q-nest-060--api-styles--difficulty-2--single) · D12 · Guards in GraphQL
36. [Q-NEST-062](#q-nest-062--testing-and-operations--difficulty-2--scenario) · D13 · Overrides in tests
37. [Q-NEST-063](#q-nest-063--testing-and-operations--difficulty-2--single) · D13 · Metrics
38. [Q-NEST-064](#q-nest-064--testing-and-operations--difficulty-3--multi) · D13 · Releases
39. [Q-NEST-065](#q-nest-065--testing-and-operations--difficulty-2--scenario) · D13 · Signals in containers

Score one point for each right answer. There is no official passing score. Our own scale: 31 or more is a good sign, below 27 read the modules of the wrong answers again.

## Scoring key

| Question ID | Domain | Type | Difficulty | Correct answer | Target module |
| --- | --- | --- | --- | --- | --- |
| Q-NEST-001 | Application model | single | 1 | A | Module 01 |
| Q-NEST-002 | Application model | scenario | 2 | B | Module 01 |
| Q-NEST-003 | Application model | scenario | 3 | B | Module 01 |
| Q-NEST-004 | Application model | multi | 2 | A, D | Module 01 |
| Q-NEST-005 | Application model | scenario | 2 | D | Module 01 |
| Q-NEST-006 | Controllers and routing | scenario | 2 | D | Module 02 |
| Q-NEST-007 | Controllers and routing | single | 1 | C | Module 02 |
| Q-NEST-008 | Controllers and routing | scenario | 2 | D | Module 02 |
| Q-NEST-009 | Controllers and routing | scenario | 3 | D | Module 02 |
| Q-NEST-010 | Controllers and routing | multi | 2 | C, D | Module 02 |
| Q-NEST-011 | Dependency injection | scenario | 2 | C | Module 03 |
| Q-NEST-012 | Dependency injection | scenario | 3 | D | Module 03 |
| Q-NEST-013 | Dependency injection | single | 2 | B | Module 03 |
| Q-NEST-014 | Dependency injection | single | 2 | C | Module 03 |
| Q-NEST-015 | Dependency injection | multi | 2 | A, C | Module 03 |
| Q-NEST-016 | Modules | single | 1 | A | Module 04 |
| Q-NEST-017 | Modules | scenario | 2 | C | Module 04 |
| Q-NEST-018 | Modules | single | 3 | A | Module 04 |
| Q-NEST-019 | Modules | single | 2 | B | Module 04 |
| Q-NEST-020 | Modules | multi | 3 | B, C | Module 04 |
| Q-NEST-021 | Validation | single | 1 | C | Module 05 |
| Q-NEST-022 | Validation | scenario | 2 | A | Module 05 |
| Q-NEST-023 | Validation | multi | 2 | C, D | Module 05 |
| Q-NEST-024 | Validation | scenario | 2 | B | Module 05 |
| Q-NEST-025 | Validation | single | 2 | C | Module 05 |
| Q-NEST-026 | Request pipeline | ordering | 1 | D | Module 06 |
| Q-NEST-027 | Request pipeline | scenario | 2 | D | Module 06 |
| Q-NEST-028 | Request pipeline | single | 2 | A | Module 06 |
| Q-NEST-029 | Request pipeline | single | 2 | A | Module 06 |
| Q-NEST-030 | Request pipeline | scenario | 3 | A | Module 06 |
| Q-NEST-031 | Configuration and lifecycle | scenario | 2 | D | Module 07 |
| Q-NEST-032 | Configuration and lifecycle | single | 2 | A | Module 07 |
| Q-NEST-033 | Configuration and lifecycle | single | 1 | A | Module 07 |
| Q-NEST-034 | Configuration and lifecycle | scenario | 2 | A | Module 07 |
| Q-NEST-035 | Configuration and lifecycle | multi | 2 | A, D | Module 07 |
| Q-NEST-036 | Persistence | scenario | 2 | B | Module 08 |
| Q-NEST-037 | Persistence | single | 2 | C | Module 08 |
| Q-NEST-038 | Persistence | scenario | 3 | D | Module 08 |
| Q-NEST-039 | Persistence | multi | 2 | A, C | Module 08 |
| Q-NEST-040 | Persistence | single | 2 | B | Module 08 |
| Q-NEST-041 | Security | single | 1 | A | Module 09 |
| Q-NEST-042 | Security | scenario | 2 | C | Module 09 |
| Q-NEST-043 | Security | single | 2 | B | Module 09 |
| Q-NEST-044 | Security | multi | 2 | A, D | Module 09 |
| Q-NEST-045 | Security | scenario | 2 | A | Module 09 |
| Q-NEST-046 | Background work | single | 2 | B | Module 10 |
| Q-NEST-047 | Background work | scenario | 2 | D | Module 10 |
| Q-NEST-048 | Background work | multi | 2 | B, C | Module 10 |
| Q-NEST-049 | Background work | scenario | 2 | A | Module 10 |
| Q-NEST-050 | Background work | single | 3 | D | Module 10 |
| Q-NEST-051 | Microservices | single | 1 | D | Module 11 |
| Q-NEST-052 | Microservices | scenario | 2 | A | Module 11 |
| Q-NEST-053 | Microservices | multi | 2 | A, D | Module 11 |
| Q-NEST-054 | Microservices | scenario | 2 | A | Module 11 |
| Q-NEST-055 | Microservices | single | 2 | B | Module 11 |
| Q-NEST-056 | API styles | single | 1 | A | Module 12 |
| Q-NEST-057 | API styles | scenario | 2 | A | Module 12 |
| Q-NEST-058 | API styles | multi | 2 | A, B | Module 12 |
| Q-NEST-059 | API styles | scenario | 3 | B | Module 12 |
| Q-NEST-060 | API styles | single | 2 | A | Module 12 |
| Q-NEST-061 | Testing and operations | single | 1 | D | Module 13 |
| Q-NEST-062 | Testing and operations | scenario | 2 | D | Module 13 |
| Q-NEST-063 | Testing and operations | single | 2 | B | Module 13 |
| Q-NEST-064 | Testing and operations | multi | 3 | B, D | Module 13 |
| Q-NEST-065 | Testing and operations | scenario | 2 | B | Module 13 |
