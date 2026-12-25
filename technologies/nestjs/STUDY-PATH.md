# NestJS Study Path

Navigation for [the NestJS track](README.md). Read the modules in order the first time. Each module says what you need before it.

## Ordered Route

```mermaid
flowchart TD
    M01["01 Application Model and Build"] --> M02["02 Controllers, Routing and Requests"]
    M02["02 Controllers, Routing and Requests"] --> M03["03 Providers and Scopes"]
    M03["03 Providers and Scopes"] --> M04["04 Modules and Circular Dependencies"]
    M04["04 Modules and Circular Dependencies"] --> M05["05 Validation and Serialization"]
    M05["05 Validation and Serialization"] --> M06["06 Guards, Interceptors, Filters and Middleware"]
    M06["06 Guards, Interceptors, Filters and Middleware"] --> M07["07 Configuration, Logging and Lifecycle"]
    M07["07 Configuration, Logging and Lifecycle"] --> M08["08 Persistence, Transactions and Outbox"]
    M08["08 Persistence, Transactions and Outbox"] --> M09["09 Authentication and Authorization"]
    M09["09 Authentication and Authorization"] --> M10["10 Queues, Caching and Resilience"]
    M10["10 Queues, Caching and Resilience"] --> M11["11 Microservices and Transports"]
    M11["11 Microservices and Transports"] --> M12["12 OpenAPI, WebSockets and GraphQL"]
    M12["12 OpenAPI, WebSockets and GraphQL"] --> M13["13 Testing, Observability and Deployment"]
```

| Stop | Module | You are ready to go on when you can |
| --: | --- | --- |
| 1 | [01 Application Model and Build](modules/01-application-model-and-build.md) | explain how Nest finds what a constructor needs, and what breaks if the build does not store types |
| 2 | [02 Controllers, Routing and Requests](modules/02-controllers-routing-and-requests.md) | predict which route answers on each adapter and what a client sees when a stream breaks |
| 3 | [03 Providers and Scopes](modules/03-providers-and-scopes.md) | say which classes Nest creates again for each request, and give a request ID to a shared logger |
| 4 | [04 Modules and Circular Dependencies](modules/04-modules-and-circular-dependencies.md) | explain a "can't resolve dependencies" error and remove a circle without `forwardRef` |
| 5 | [05 Validation and Serialization](modules/05-validation-and-serialization.md) | protect a route against extra fields, `NaN`, and the text `false`, and keep new columns private |
| 6 | [06 Guards, Interceptors, Filters and Middleware](modules/06-guards-interceptors-filters-and-middleware.md) | draw the way of a request and explain why a refused login is missing in your statistics |
| 7 | [07 Configuration, Logging and Lifecycle](modules/07-configuration-logging-and-lifecycle.md) | stop a server under load without a single failed request |
| 8 | [08 Persistence, Transactions and Outbox](modules/08-persistence-transactions-and-outbox.md) | kill a process at any moment and still have each booking and each message exactly once |
| 9 | [09 Authentication and Authorization](modules/09-authentication-and-authorization.md) | show with tests that a user cannot reach the data of another user |
| 10 | [10 Queues, Caching and Resilience](modules/10-queues-caching-and-resilience.md) | show with tests what your application does when another service is slow |
| 11 | [11 Microservices and Transports](modules/11-microservices-and-transports.md) | say for each message what happens when the receiver is down |
| 12 | [12 OpenAPI, WebSockets and GraphQL](modules/12-openapi-websockets-and-graphql.md) | build a live view that shows the right data after a lost connection |
| 13 | [13 Testing, Observability and Deployment](modules/13-testing-observability-and-deployment.md) | release a new version while people use the old one |

After stop 13 run the [demo project](examples/demo/README.md), break one of its rules and see which test fails. Then try the [mock interview](exams/interview.md#mock-interview-39-questions-50-minutes). **Practice after each stop.** Run the tests of the module, change one rule in the library file and see which test fails:

```bash
mise exec -- npm run build && mise exec -- node --test "dist/01-*.test.js"
mise exec -- npm run build && mise exec -- node --test "dist/02-*.test.js"
mise exec -- npm run build && mise exec -- node --test "dist/03-*.test.js"
mise exec -- npm run build && mise exec -- node --test "dist/04-*.test.js"
mise exec -- npm run build && mise exec -- node --test "dist/05-*.test.js"
mise exec -- npm run build && mise exec -- node --test "dist/06-*.test.js"
mise exec -- npm run build && mise exec -- node --test "dist/07-*.test.js"
mise exec -- npm run build && mise exec -- node --test "dist/08-*.test.js"
mise exec -- npm run build && mise exec -- node --test "dist/09-*.test.js"
mise exec -- npm run build && mise exec -- node --test "dist/10-*.test.js"
mise exec -- npm run build && mise exec -- node --test "dist/11-*.test.js"
mise exec -- npm run build && mise exec -- node --test "dist/12-*.test.js"
mise exec -- npm run build && mise exec -- node --test "dist/13-*.test.js"
```

## Mastery Ladder

| Module | Fundamental | Advanced | Expert / niche edge | Study case focus |
| :-- | :-- | :-- | :-- | :-- |
| [01](modules/01-application-model-and-build.md) | Controller, provider, module | Scan, creation order, metadata from the compiler | [Interface as a type, missing metadata, errors at the start](modules/01-application-model-and-build.md#expert-and-niche-boundary-cases) | [Undefined service, old files in `dist`](modules/01-application-model-and-build.md#study-cases-common-failure-modes-vs-production-practice) |
| [02](modules/02-controllers-routing-and-requests.md) | `@Get`, `@Param`, `@Body`, status codes | Route tree, streams with back pressure, versions | [Hidden routes, bodies without a parser, raw signatures](modules/02-controllers-routing-and-requests.md#expert-and-niche-boundary-cases) | [Lost answers with `@Res()`, half an export](modules/02-controllers-routing-and-requests.md#study-cases-common-failure-modes-vs-production-practice) |
| [03](modules/03-providers-and-scopes.md) | Class, value, factory, alias | Request scope climbs up, `AsyncLocalStorage`, `ModuleRef` | [Durable classes, two providers for one token, lazy modules](modules/03-providers-and-scopes.md#expert-and-niche-boundary-cases) | [Data of another user, a slow logger](modules/03-providers-and-scopes.md#study-cases-common-failure-modes-vs-production-practice) |
| [04](modules/04-modules-and-circular-dependencies.md) | `imports`, `exports`, shared modules | Dynamic modules, the builder, the module graph in a test | [Objects behind `forwardRef`, equal modules twice, global and imported tokens](modules/04-modules-and-circular-dependencies.md#expert-and-niche-boundary-cases) | [Two caches, a circle after the move to ES modules](modules/04-modules-and-circular-dependencies.md#study-cases-common-failure-modes-vs-production-practice) |
| [05](modules/05-validation-and-serialization.md) | A schema for a body, `ParseIntPipe` | Both validation pipes, own error format, response schemas | [Gaps of class validation, rules of conversion, rows without a class](modules/05-validation-and-serialization.md#expert-and-niche-boundary-cases) | [Prices set by clients, a flag that is always on](modules/05-validation-and-serialization.md#study-cases-common-failure-modes-vs-production-practice) |
| [06](modules/06-guards-interceptors-filters-and-middleware.md) | One guard, one interceptor, one filter | Rules on routes, closed by default, errors of the domain | [Order of filters and parameter pipes, errors before the route](modules/06-guards-interceptors-filters-and-middleware.md#expert-and-niche-boundary-cases) | [No alarm for failed logins, an open route](modules/06-guards-interceptors-filters-and-middleware.md#study-cases-common-failure-modes-vs-production-practice) |
| [07](modules/07-configuration-logging-and-lifecycle.md) | Settings from one place, a logger for each class | `@nestjs/config`, fields and masks in logs, all hooks | [The delay for routers, events before their listeners](modules/07-configuration-logging-and-lifecycle.md#expert-and-niche-boundary-cases) | [Errors in every release, a setting missing for a week](modules/07-configuration-logging-and-lifecycle.md#study-cases-common-failure-modes-vs-production-practice) |
| [08](modules/08-persistence-transactions-and-outbox.md) | A repository, a transaction | A transaction across repositories, rules in the database, `@nestjs/outbox` | [Leases and tokens, migrations during a release](modules/08-persistence-transactions-and-outbox.md#expert-and-niche-boundary-cases) | [Two teams in one room, a pool that waits for itself](modules/08-persistence-transactions-and-outbox.md#study-cases-common-failure-modes-vs-production-practice) |
| [09](modules/09-authentication-and-authorization.md) | A global guard, `@Public()`, a user in the handler | Sessions and tokens, policies, CSRF, limits | [Reuse of refresh tokens, the order of guards, proxies](modules/09-authentication-and-authorization.md#expert-and-niche-boundary-cases) | [A foreign invoice, all customers locked out](modules/09-authentication-and-authorization.md#study-cases-common-failure-modes-vs-production-practice) |
| [10](modules/10-queues-caching-and-resilience.md) | A queue with a worker, a cache with a lifetime | Idempotency keys, timeouts, retries, breakers | [Late answers, versions in a cache, fencing tokens](modules/10-queues-caching-and-resilience.md#expert-and-niche-boundary-cases) | [A slow partner, an old price](modules/10-queues-caching-and-resilience.md#study-cases-common-failure-modes-vs-production-practice) |
| [11](modules/11-microservices-and-transports.md) | `send`, `emit`, a client and a service over TCP | Transports and their guarantees, errors, contracts | [Frames, late answers, half letters, lost connections](modules/11-microservices-and-transports.md#expert-and-niche-boundary-cases) | [Mails that nobody misses, a door without a check](modules/11-microservices-and-transports.md#study-cases-common-failure-modes-vs-production-practice) |
| [12](modules/12-openapi-websockets-and-graphql.md) | A document from the code, one live route | Gateways, resolvers, loaders | [Restarts of the server, foreign origins, guards on fields](modules/12-openapi-websockets-and-graphql.md#expert-and-niche-boundary-cases) | [A wrong table, a slow field](modules/12-openapi-websockets-and-graphql.md#study-cases-common-failure-modes-vs-production-practice) |
| [13](modules/13-testing-observability-and-deployment.md) | Tests with one fake, two health checks | Metrics per route, traces, containers | [Two versions at once, versions that never get ready](modules/13-testing-observability-and-deployment.md#expert-and-niche-boundary-cases) | [A database outage, a broken release](modules/13-testing-observability-and-deployment.md#study-cases-common-failure-modes-vs-production-practice) |

## Job-to-be-Done Routes

- **I must decide whether to use Nest.** [Module 01, § 8](modules/01-application-model-and-build.md#8-when-to-use-nest).
- **The start fails with "can't resolve dependencies".** [Module 01, § 4](modules/01-application-model-and-build.md#4-how-nest-knows-what-a-constructor-needs).
- **I want TypeScript 7.1 in a Nest project.** [Module 01, § 5](modules/01-application-model-and-build.md#5-build-with-typescript-71).
- **A script needs the services of my application.** [Module 01, § 7](modules/01-application-model-and-build.md#7-programs-without-a-server).
- **A route is never called.** [Module 02](modules/02-controllers-routing-and-requests.md#which-route-answers).
- **A request hangs without an error.** [Module 02](modules/02-controllers-routing-and-requests.md#the-trap-of-res).
- **I need to send a large export.** [Module 02, § 5](modules/02-controllers-routing-and-requests.md#5-streams).
- **Which adapter behaves how?** [Module 02, § 8](modules/02-controllers-routing-and-requests.md#8-differences-between-the-adapters).
- **I need the current user in a service.** [Module 03, § 4](modules/03-providers-and-scopes.md#4-data-of-a-request-without-new-objects).
- **The start must wait for the database.** [Module 03, § 2](modules/03-providers-and-scopes.md#2-factories-that-wait).
- **Each customer has its own database.** [Module 03, § 5](modules/03-providers-and-scopes.md#5-one-set-of-objects-per-tenant).
- **I must choose a class at run time.** [Module 03, § 6](modules/03-providers-and-scopes.md#6-fetch-a-provider-at-run-time).
- **Nest can't resolve a dependency.** [Module 04](modules/04-modules-and-circular-dependencies.md#nest-cant-resolve-dependencies).
- **My module needs options from its user.** [Module 04, § 2](modules/04-modules-and-circular-dependencies.md#2-modules-with-options).
- **Two services need each other.** [Module 04, § 4](modules/04-modules-and-circular-dependencies.md#4-circles).
- **I want to cut a large application into parts.** [Module 04, § 3](modules/04-modules-and-circular-dependencies.md#3-cut-an-application-into-modules).
- **A route must refuse wrong data.** [Module 05, § 2](modules/05-validation-and-serialization.md#2-check-with-a-schema).
- **The project uses class-validator.** [Module 05, § 3](modules/05-validation-and-serialization.md#3-check-with-a-class).
- **Query texts must become numbers and flags.** [Module 05, § 4](modules/05-validation-and-serialization.md#4-convert-texts).
- **A password must never leave the API.** [Module 05, § 6](modules/05-validation-and-serialization.md#6-control-what-leaves).
- **I do not know where my code belongs.** [Module 06, § 2](modules/06-guards-interceptors-filters-and-middleware.md#2-which-one).
- **Only admins may use a route.** [Module 06, § 3](modules/06-guards-interceptors-filters-and-middleware.md#3-guards-read-rules).
- **Clients need clear error codes.** [Module 06, § 5](modules/06-guards-interceptors-filters-and-middleware.md#5-filters-answer-errors).
- **I want to measure or limit the time of requests.** [Module 06, § 4](modules/06-guards-interceptors-filters-and-middleware.md#4-interceptors-see-both-ways).
- **Settings must be checked at the start.** [Module 07, § 1](modules/07-configuration-logging-and-lifecycle.md#1-settings).
- **I need logs that I can search.** [Module 07, § 2](modules/07-configuration-logging-and-lifecycle.md#2-logs).
- **Requests fail during a release.** [Module 07, § 5](modules/07-configuration-logging-and-lifecycle.md#5-stop-without-losing-requests).
- **Code must run at the start or at the end.** [Module 07, § 4](modules/07-configuration-logging-and-lifecycle.md#4-hooks).
- **Two users must not book the same thing.** [Module 08, § 4](modules/08-persistence-transactions-and-outbox.md#4-two-requests-at-the-same-time).
- **A message must not get lost.** [Module 08, § 5](modules/08-persistence-transactions-and-outbox.md#5-the-outbox).
- **Several repositories need one transaction.** [Module 08, § 3](modules/08-persistence-transactions-and-outbox.md#3-transactions).
- **I must change a table while the service runs.** [Module 08, § 7](modules/08-persistence-transactions-and-outbox.md#7-change-tables).
- **Users must sign in.** [Module 09, § 2](modules/09-authentication-and-authorization.md#2-who-are-you).
- **I must choose between a cookie and a JWT.** [Module 09, § 3](modules/09-authentication-and-authorization.md#3-session-or-token).
- **Users may see only their own data.** [Module 09, § 5](modules/09-authentication-and-authorization.md#5-may-you-do-this).
- **Somebody guesses passwords.** [Module 09, § 7](modules/09-authentication-and-authorization.md#7-limits).
- **A request takes too long because of a mail.** [Module 10, § 1](modules/10-queues-caching-and-resilience.md#1-work-after-the-answer).
- **Customers pay twice.** [Module 10, § 2](modules/10-queues-caching-and-resilience.md#2-requests-that-come-twice).
- **Another service is often down.** [Module 10, § 3](modules/10-queues-caching-and-resilience.md#3-when-another-service-is-down).
- **The cache shows old data.** [Module 10](modules/10-queues-caching-and-resilience.md#delete-at-the-right-moment).
- **A nightly job runs several times.** [Module 10, § 5](modules/10-queues-caching-and-resilience.md#5-scheduled-jobs).
- **I must decide whether to split the application.** [Module 11, § 1](modules/11-microservices-and-transports.md#1-do-you-need-a-second-service).
- **Events get lost.** [Module 11, § 4](modules/11-microservices-and-transports.md#4-which-transport).
- **The caller gets only "Internal server error".** [Module 11, § 5](modules/11-microservices-and-transports.md#5-errors-checks-and-context).
- **Messages are not validated.** [Module 11, § 6](modules/11-microservices-and-transports.md#6-http-and-messages-in-one-application).
- **A booking spans several services.** [Module 11, § 7](modules/11-microservices-and-transports.md#7-one-process-many-services).
- **I must choose a style for an API.** [Module 12, § 1](modules/12-openapi-websockets-and-graphql.md#1-which-style).
- **Clients need a document of the API.** [Module 12, § 2](modules/12-openapi-websockets-and-graphql.md#2-openapi).
- **Users must see changes at once.** [Module 12, § 4](modules/12-openapi-websockets-and-graphql.md#4-server-sent-events).
- **A GraphQL page is slow.** [Module 12](modules/12-openapi-websockets-and-graphql.md#one-query-and-not-fifty-one).
- **My test calls the real service.** [Module 13](modules/13-testing-observability-and-deployment.md#a-replacement-that-does-nothing).
- **The platform restarts my processes again and again.** [Module 13, § 2](modules/13-testing-observability-and-deployment.md#2-health-checks).
- **I must find out why a route is slow.** [Module 13, § 3](modules/13-testing-observability-and-deployment.md#3-see-what-happens).
- **A release loses requests.** [Module 13, § 4](modules/13-testing-observability-and-deployment.md#4-a-release-without-a-break).
- **I must move to NestJS 12.** [Module 13](modules/13-testing-observability-and-deployment.md#from-11-to-12).

## Ownership Boundaries

This track owns the behaviour of NestJS: modules, dependency injection, the way of a request, validation, persistence, authentication, background work, transports and deployment. General theory is optional reading: [security-identity](../../architecture/security-identity/README.md) for tokens and sessions, and [distributed-systems](../../architecture/distributed-systems/README.md) for messages and delivery guarantees.

## Navigation Hygiene

- Links inside the track use relative paths and section anchors.
- A link that leaves the track is marked as optional reading.
- New modules get a row in the ladder, a stop in the route and links from their neighbours in the same change.
