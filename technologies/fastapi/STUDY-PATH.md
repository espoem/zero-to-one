# FastAPI Study Path

Navigation for [the FastAPI track](README.md). Read the modules in order the first time. Each module says what you need before it.

## Ordered Route

```mermaid
flowchart TD
    M01["01 ASGI and the Request Path"] --> M02["02 Path Operations and Parameters"]
    M02["02 Path Operations and Parameters"] --> M03["03 Pydantic Models and Serialization"]
    M03["03 Pydantic Models and Serialization"] --> M04["04 Dependencies and Resource Lifetime"]
    M04["04 Dependencies and Resource Lifetime"] --> M05["05 Async and Sync Boundaries"]
    M05["05 Async and Sync Boundaries"] --> M06["06 SQLAlchemy Sessions and Migrations"]
    M06["06 SQLAlchemy Sessions and Migrations"] --> M07["07 Authentication and Scopes"]
    M07["07 Authentication and Scopes"] --> M08["08 Errors, Middleware and Limits"]
    M08["08 Errors, Middleware and Limits"] --> M09["09 Streaming, SSE and WebSockets"]
    M09["09 Streaming, SSE and WebSockets"] --> M10["10 Background Work and Jobs"]
    M10["10 Background Work and Jobs"] --> M11["11 Structure, Settings and OpenAPI"]
    M11["11 Structure, Settings and OpenAPI"] --> M12["12 Testing and Observability"]
    M12["12 Testing and Observability"] --> M13["13 Deployment and Performance"]
```

| Stop | Module | You are ready to go on when you can |
| --: | --- | --- |
| 1 | [01 ASGI and the Request Path](modules/01-asgi-and-the-request-path.md) | say what a client sees if your code fails before and after the first byte |
| 2 | [02 Path Operations and Parameters](modules/02-path-operations-and-parameters.md) | predict for each parameter where FastAPI looks and what happens if the value is missing |
| 3 | [03 Pydantic Models and Serialization](modules/03-pydantic-models-and-serialization.md) | explain how a missing field, `null` and a default differ, and why each endpoint needs an output type |
| 4 | [04 Dependencies and Resource Lifetime](modules/04-dependencies-and-resource-lifetime.md) | say when the code after `yield` runs for each scope, and why a commit belongs before the answer |
| 5 | [05 Async and Sync Boundaries](modules/05-async-and-sync-boundaries.md) | say for each function whether it runs in the loop, a thread or a process, and what a blocking call stops |
| 6 | [06 SQLAlchemy Sessions and Migrations](modules/06-sqlalchemy-sessions-and-migrations.md) | explain `MissingGreenlet`, prevent a lost update and rename a column without a pause |
| 7 | [07 Authentication and Scopes](modules/07-authentication-and-scopes.md) | list what you check in a token and explain why a scope does not protect a single document |
| 8 | [08 Errors, Middleware and Limits](modules/08-errors-middleware-and-limits.md) | say which layer answers for each error, and why a full service should refuse requests |
| 9 | [09 Streaming, SSE and WebSockets](modules/09-streaming-sse-and-websockets.md) | explain what a client gets after a lost connection, and what happens to a slow one |
| 10 | [10 Background Work and Jobs](modules/10-background-work-and-jobs.md) | explain what happens to a job if its worker dies, hangs or comes back late |
| 11 | [11 Structure, Settings and OpenAPI](modules/11-structure-settings-and-openapi.md) | say which changes of a request and of an answer break old clients, and why |
| 12 | [12 Testing and Observability](modules/12-testing-and-observability.md) | say which test can show a race, and why the live check does not ask the database |
| 13 | [13 Deployment and Performance](modules/13-deployment-and-performance.md) | describe each step between the stop signal and the end of the process |

After stop 13 run the [demo project](examples/python/demo/README.md), break one of its rules and see which check fails. Then try the [mock interview](exams/interview.md#mock-interview-39-questions-50-minutes). **Practice after each stop.** Run the tests of the module, change one rule in the library file and see which test fails:

```bash
(cd examples/python && mise exec -- uv run pytest -q test_01_application_model.py)
(cd examples/python && mise exec -- uv run pytest -q test_02_parameters.py)
(cd examples/python && mise exec -- uv run pytest -q test_03_models.py)
(cd examples/python && mise exec -- uv run pytest -q test_04_dependencies.py)
(cd examples/python && mise exec -- uv run pytest -q test_05_boundaries.py)
(cd examples/python && mise exec -- uv run pytest -q test_06_sessions.py)
(cd examples/python && mise exec -- uv run pytest -q test_07_accounts.py)
(cd examples/python && mise exec -- uv run pytest -q test_08_errors.py)
(cd examples/python && mise exec -- uv run pytest -q test_09_live.py)
(cd examples/python && mise exec -- uv run pytest -q test_10_background.py)
(cd examples/python && mise exec -- uv run pytest -q test_11_structure.py)
(cd examples/python && mise exec -- uv run pytest -q test_12_observability.py)
(cd examples/python && mise exec -- uv run pytest -q test_13_deployment.py)
```

## Mastery Ladder

| Module | Fundamental | Advanced | Expert / niche edge | Study case focus |
| :-- | :-- | :-- | :-- | :-- |
| [01](modules/01-asgi-and-the-request-path.md) | Path operation, `fastapi dev`, who does what | `scope`, `receive`, `send` and the layers of an application | [Failure after the start, order of middleware, wrong types](modules/01-asgi-and-the-request-path.md#expert-and-niche-boundary-cases) | [Half a report, a database at the import](modules/01-asgi-and-the-request-path.md#study-cases-common-failure-modes-vs-production-practice) |
| [02](modules/02-path-operations-and-parameters.md) | Path, query, body, default values | Models for parameters, order of routes, tree of routers | [`forbid` beside a parameter, headers with underscores, boxes in forms](modules/02-path-operations-and-parameters.md#expert-and-niche-boundary-cases) | [Ignored filter, uploads without a limit](modules/02-path-operations-and-parameters.md#study-cases-common-failure-modes-vs-production-practice) |
| [03](modules/03-pydantic-models-and-serialization.md) | Model, field, limits, validators | Union with a discriminator, partial changes, output models | [Wrong exception in a validator, strict body, times without a zone](modules/03-pydantic-models-and-serialization.md#expert-and-niche-boundary-cases) | [Salary in the answer, note that deleted itself](modules/03-pydantic-models-and-serialization.md#study-cases-common-failure-modes-vs-production-practice) |
| [04](modules/04-dependencies-and-resource-lifetime.md) | `Depends`, dependencies with `yield`, one value per request | Scopes, lifespan dependencies, `max_concurrency`, overrides | [Mixed scopes, a request that waits for itself, work for wrong input](modules/04-dependencies-and-resource-lifetime.md#expert-and-niche-boundary-cases) | [Orders that were confirmed and never stored, slow downloads that hold connections](modules/04-dependencies-and-resource-lifetime.md#study-cases-common-failure-modes-vs-production-practice) |
| [05](modules/05-async-and-sync-boundaries.md) | `def` or `async def`, the rule for blocking libraries | Thread pool, limits, `TaskGroup`, process pool | [Context variables across threads, time limits that do not stop a thread, work for nobody](modules/05-async-and-sync-boundaries.md#expert-and-niche-boundary-cases) | [Slow partner that stops the service, more threads that made it worse](modules/05-async-and-sync-boundaries.md#study-cases-common-failure-modes-vs-production-practice) |
| [06](modules/06-sqlalchemy-sessions-and-migrations.md) | Tables as classes, one session per request, `select` | Loading options, savepoints, version column, pool settings, Alembic | [Attributes after a commit, old objects in a session, work after a caught error](modules/06-sqlalchemy-sessions-and-migrations.md#expert-and-niche-boundary-cases) | [Migration that blocked itself, list that became slow with success](modules/06-sqlalchemy-sessions-and-migrations.md#study-cases-common-failure-modes-vs-production-practice) |
| [07](modules/07-authentication-and-scopes.md) | 401 and 403, reading a token, password hashes | Claims of a JWT, `Security` and `SecurityScopes`, refresh tokens | [Tokens without an end, two tabs, permissions that grow](modules/07-authentication-and-scopes.md#expert-and-niche-boundary-cases) | [Invoice with the next number, sign-in page that took the service down](modules/07-authentication-and-scopes.md#study-cases-common-failure-modes-vs-production-practice) |
| [08](modules/08-errors-middleware-and-limits.md) | `HTTPException`, exception handlers, status codes | Problem Details, plain ASGI middleware, CORS, `max_body_size` | [Two forms of 413, errors in a stream, context in a function middleware](modules/08-errors-middleware-and-limits.md#expert-and-niche-boundary-cases) | [CORS problem that was none, service that worked for nobody](modules/08-errors-middleware-and-limits.md#study-cases-common-failure-modes-vs-production-practice) |
| [09](modules/09-streaming-sse-and-websockets.md) | `yield` in an endpoint, `EventSourceResponse`, `accept()` | `Last-Event-ID`, cancellation, queues with a limit, origin check | [Errors after status 200, ids after a restart, six connections per domain](modules/09-streaming-sse-and-websockets.md#expert-and-niche-boundary-cases) | [News that nobody missed, one phone in a tunnel](modules/09-streaming-sse-and-websockets.md#study-cases-common-failure-modes-vs-production-practice) |
| [10](modules/10-background-work-and-jobs.md) | `BackgroundTasks`, status 202 | A job in the same transaction, `SKIP LOCKED`, pauses after errors, idempotency key | [Lease with an attempt number, effects outside of the database, stop of a worker](modules/10-background-work-and-jobs.md#expert-and-niche-boundary-cases) | [Invoices that nobody got, export that ran twice](modules/10-background-work-and-jobs.md#study-cases-common-failure-modes-vs-production-practice) |
| [11](modules/11-structure-settings-and-openapi.md) | `APIRouter`, `BaseSettings`, `create_app()` | Rules without the framework, `operationId`, webhooks, `app.frontend()` | [Order of setting sources, secrets in errors, inner application without a start](modules/11-structure-settings-and-openapi.md#expert-and-niche-boundary-cases) | [New state that stopped the shops, service that used the test database](modules/11-structure-settings-and-openapi.md#study-cases-common-failure-modes-vs-production-practice) |
| [12](modules/12-testing-and-observability.md) | `TestClient`, `dependency_overrides`, health checks | Outer transaction with savepoints, Hypothesis, request id in logs, spans | [Streams in `ASGITransport`, percentiles from buckets, names of metrics](modules/12-testing-and-observability.md#expert-and-niche-boundary-cases) | [Restart that made it worse, number that was too large](modules/12-testing-and-observability.md#study-cases-common-failure-modes-vs-production-practice) |
| [13](modules/13-deployment-and-performance.md) | Dockerfile, `fastapi run`, `--workers` | Number of connections, time limits for the stop, trusted proxies, `--root-path` | [Streams at the stop, invented addresses, exit code 3](modules/13-deployment-and-performance.md#expert-and-niche-boundary-cases) | [Errors at each release, more processes and less speed](modules/13-deployment-and-performance.md#study-cases-common-failure-modes-vs-production-practice) |

## Job-to-be-Done Routes

- **I must decide whether to use FastAPI.** [Module 01, § 8](modules/01-asgi-and-the-request-path.md#8-when-to-use-fastapi).
- **Clients get status 200 and half of the data.** [Module 01, § 4](modules/01-asgi-and-the-request-path.md#4-the-order-of-messages).
- **My middleware runs in the wrong order.** [Module 01, § 5](modules/01-asgi-and-the-request-path.md#5-the-way-of-a-request).
- **The start fails with "Invalid args for response field".** [Module 01, § 6](modules/01-asgi-and-the-request-path.md#6-at-the-import-and-at-the-request).
- **A request for a fixed path gives 422.** [Module 02, § 4](modules/02-path-operations-and-parameters.md#4-how-fastapi-finds-the-function).
- **A value is `None` although the client sends it.** [Module 02, § 1](modules/02-path-operations-and-parameters.md#1-where-a-value-comes-from).
- **I must accept files.** [Module 02, § 7](modules/02-path-operations-and-parameters.md#7-files).
- **The application has become one large file.** [Module 02, § 5](modules/02-path-operations-and-parameters.md#5-routers).
- **A field that should be secret appears in an answer.** [Module 03, § 5](modules/03-pydantic-models-and-serialization.md#5-what-leaves-the-service).
- **I must write a `PATCH` endpoint.** [Module 03, § 4](modules/03-pydantic-models-and-serialization.md#4-partial-changes).
- **Amounts of money are wrong by a cent.** [Module 03, § 6](modules/03-pydantic-models-and-serialization.md#6-types-that-cause-trouble-in-json).
- **Large answers are slow.** [Module 03, § 8](modules/03-pydantic-models-and-serialization.md#8-speed).
- **A client got a 201, but the row is missing.** [Module 04, § 4](modules/04-dependencies-and-resource-lifetime.md#4-when-to-commit).
- **Where do I create the connection pool?** [Module 04, § 5](modules/04-dependencies-and-resource-lifetime.md#5-things-for-the-whole-program).
- **Requests hang although the server has nothing to do.** [Module 04, § 6](modules/04-dependencies-and-resource-lifetime.md#6-how-many-at-once).
- **I must replace the database in a test.** [Module 04, § 7](modules/04-dependencies-and-resource-lifetime.md#7-replacing-a-dependency-in-tests).
- **All endpoints become slow at once.** [Module 05, § 8](modules/05-async-and-sync-boundaries.md#8-finding-a-blocking-call).
- **Should this endpoint be `def` or `async def`?** [Module 05, § 2](modules/05-async-and-sync-boundaries.md#2-def-or-async-def).
- **Requests wait for a connection although the database is idle.** [Module 05, § 3](modules/05-async-and-sync-boundaries.md#3-the-thread-pool).
- **An endpoint calculates for a long time.** [Module 05, § 6](modules/05-async-and-sync-boundaries.md#6-heavy-work).
- **I see `MissingGreenlet`.** [Module 06, § 3](modules/06-sqlalchemy-sessions-and-migrations.md#3-loading-related-rows).
- **Two users overwrite each other.** [Module 06, § 5](modules/06-sqlalchemy-sessions-and-migrations.md#5-two-people-change-one-row).
- **Requests end with `QueuePool limit … reached`.** [Module 06, § 6](modules/06-sqlalchemy-sessions-and-migrations.md#6-the-pool-of-connections).
- **I must change a table while the service runs.** [Module 06, § 7](modules/06-sqlalchemy-sessions-and-migrations.md#7-migrations-with-alembic).
- **I must protect all paths of a router.** [Module 07, § 2](modules/07-authentication-and-scopes.md#2-protect-the-router).
- **Users are signed out for no visible reason.** [Module 07, § 4](modules/07-authentication-and-scopes.md#4-short-tokens-and-their-renewal).
- **A user can see data of another user.** [Module 07, § 6](modules/07-authentication-and-scopes.md#6-what-scopes-do-not-protect).
- **We sign in with a company account.** [Module 07, § 7](modules/07-authentication-and-scopes.md#7-browsers-services-and-external-sign-in).
- **I want one error format for the whole API.** [Module 08, § 1](modules/08-errors-middleware-and-limits.md#1-one-format-for-all-errors).
- **The browser reports a CORS error.** [Module 08, § 5](modules/08-errors-middleware-and-limits.md#5-cors).
- **Somebody sends very large bodies or too many requests.** [Module 08, § 6](modules/08-errors-middleware-and-limits.md#6-limits-for-clients).
- **The service becomes slow for everybody under load.** [Module 08, § 7](modules/08-errors-middleware-and-limits.md#7-limits-for-load).
- **I must choose between SSE and WebSockets.** [Module 09, § 1](modules/09-streaming-sse-and-websockets.md#1-three-ways-to-send-data-step-by-step).
- **Clients miss events after a lost connection.** [Module 09, § 3](modules/09-streaming-sse-and-websockets.md#3-continue-after-a-lost-connection).
- **I need to secure a WebSocket.** [Module 09, § 5](modules/09-streaming-sse-and-websockets.md#5-websockets).
- **One slow client delays all others.** [Module 09, § 6](modules/09-streaming-sse-and-websockets.md#6-slow-clients).
- **Work must happen after the answer and must not get lost.** [Module 10, § 3](modules/10-background-work-and-jobs.md#3-a-job-in-the-database).
- **A worker died, and its job hangs.** [Module 10, § 4](modules/10-background-work-and-jobs.md#4-a-lease-for-each-job).
- **A client sends the same request twice.** [Module 10, § 3](modules/10-background-work-and-jobs.md#3-a-job-in-the-database).
- **I must choose a tool for background work.** [Module 10, § 6](modules/10-background-work-and-jobs.md#6-which-tool).
- **My service has too many paths for one file.** [Module 11, § 1](modules/11-structure-settings-and-openapi.md#1-files-by-topic).
- **I must manage settings and secrets.** [Module 11, § 3](modules/11-structure-settings-and-openapi.md#3-settings).
- **I want to generate a client.** [Module 11, § 5](modules/11-structure-settings-and-openapi.md#5-the-contract-for-clients).
- **I must change the API without breaking clients.** [Module 11, § 6](modules/11-structure-settings-and-openapi.md#6-changes-that-break-clients).
- **I must decide how to test a path.** [Module 12, § 1](modules/12-testing-and-observability.md#1-which-test-answers-which-question).
- **My tests disturb each other in the database.** [Module 12, § 3](modules/12-testing-and-observability.md#3-a-clean-database-for-each-test).
- **I cannot find the log lines of one request.** [Module 12, § 5](modules/12-testing-and-observability.md#5-logs).
- **I need health checks for the platform.** [Module 12, § 8](modules/12-testing-and-observability.md#8-health-checks).
- **I must build an image.** [Module 13, § 1](modules/13-deployment-and-performance.md#1-an-image).
- **Each release causes some failed requests.** [Module 13, § 3](modules/13-deployment-and-performance.md#3-a-stop-that-nobody-notices).
- **Client addresses or links are wrong behind a proxy.** [Module 13, § 4](modules/13-deployment-and-performance.md#4-behind-a-proxy).
- **The service is slow.** [Module 13, § 5](modules/13-deployment-and-performance.md#5-what-makes-it-slow).
- **I must update an old version.** [Module 13, § 6](modules/13-deployment-and-performance.md#6-version-history).

## Ownership Boundaries

This track owns the behaviour of FastAPI and of the parts it is built on: ASGI, Starlette, Pydantic models, dependencies, sessions with SQLAlchemy, sign-in, streaming, background work and deployment. General theory is optional reading: [python](../../languages/python/README.md) for the language, [security-identity](../../architecture/security-identity/README.md) for tokens and sessions, and [distributed-systems](../../architecture/distributed-systems/README.md) for delivery guarantees.

## Navigation Hygiene

- Links inside the track use relative paths and section anchors.
- A link that leaves the track is marked as optional reading.
- New modules get a row in the ladder, a stop in the route and links from their neighbours in the same change.
