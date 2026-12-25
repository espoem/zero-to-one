# FastAPI Glossary

Terms of the [FastAPI track](README.md) in English with Czech equivalents. Czech teams often use the English word; where that is usual, the table gives both. The track repeats the general terms its reader needs.

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Access token** | **Přístupový token (_access token_)** | A short-lived proof that a client may call the API. | [RFC 6749](https://datatracker.ietf.org/doc/html/rfc6749) |
| **Alias** | **Alias** | A second name of a field for JSON, for example `dueDate` for `due_date`. | [Pydantic: Alias](https://docs.pydantic.dev/latest/concepts/alias/) |
| **ASGI** | **ASGI** | The interface between a Python server and an asynchronous application: one function with `scope`, `receive` and `send`. | [ASGI specification](https://asgi.readthedocs.io/en/latest/specs/main.html) |
| **ASGI server** | **ASGI server** | The program that speaks HTTP and calls the application, for example Uvicorn. | [Uvicorn](https://uvicorn.dev/) |
| **Audience** | **Příjemce tokenu (_audience_)** | The service for which a token was made. | [RFC 7519](https://datatracker.ietf.org/doc/html/rfc7519) |
| **Back pressure** | **Zpětný tlak (_back pressure_)** | The effect that a slow receiver makes the sender wait. | [FastAPI: WebSockets](https://fastapi.tiangolo.com/advanced/websockets/) |
| **Background task** | **Úloha na pozadí (_background task_)** | Work that the same process does after it has sent the answer. | [FastAPI: Background Tasks](https://fastapi.tiangolo.com/tutorial/background-tasks/) |
| **Blocking call** | **Blokující volání** | A call that keeps its thread busy until the result is there. | [FastAPI: Concurrency and async / await](https://fastapi.tiangolo.com/async/) |
| **Burst** | **Shluk požadavků (_burst_)** | The number of requests that a client may send at once after a quiet time. | [RFC 6585](https://datatracker.ietf.org/doc/html/rfc6585) |
| **Context variable** | **Kontextová proměnná** | A variable with its own value for each request or task. | [Python: contextvars](https://docs.python.org/3/library/contextvars.html) |
| **Contract** | **Smlouva API (_contract_)** | The description of requests and answers that clients rely on. | [OpenAPI Specification](https://spec.openapis.org/oas/latest.html) |
| **CORS** | **CORS** | Headers with which a server allows pages of other domains to read its answers. | [FastAPI: CORS](https://fastapi.tiangolo.com/tutorial/cors/) |
| **Dependency** | **Závislost (_dependency_)** | A function whose result FastAPI passes to an endpoint. | [FastAPI: Dependencies](https://fastapi.tiangolo.com/tutorial/dependencies/) |
| **Dependency override** | **Nahrazení závislosti (_dependency override_)** | An entry that makes an application use another function in place of a dependency, mostly in tests. | [FastAPI: Testing dependencies](https://fastapi.tiangolo.com/advanced/testing-dependencies/) |
| **Discriminator** | **Rozlišovací pole (_discriminator_)** | A field whose fixed value says which model of a union is meant. | [Pydantic: Unions](https://docs.pydantic.dev/latest/concepts/unions/) |
| **Engine** | **Engine** | The SQLAlchemy object that holds the pool of connections to a database. | [SQLAlchemy: Engine](https://docs.sqlalchemy.org/en/21/core/engines.html) |
| **Event loop** | **Smyčka událostí** | The loop that runs all async functions of a process in one thread. | [Python: Event loop](https://docs.python.org/3/library/asyncio-eventloop.html) |
| **Form data** | **Data formuláře** | The format in which HTML forms send their fields. It is not JSON. | [FastAPI: Form data](https://fastapi.tiangolo.com/tutorial/request-forms/) |
| **Forwarded headers** | **Hlavičky proxy (_forwarded headers_)** | Headers in which a proxy tells the address and scheme of the client. | [FastAPI: Behind a Proxy](https://fastapi.tiangolo.com/advanced/behind-a-proxy/) |
| **Graceful shutdown** | **Řízené ukončení (_graceful shutdown_)** | A stop that finishes the running work first. | [Uvicorn: Server Behavior](https://www.uvicorn.org/server-behavior/) |
| **Idempotency key** | **Idempotentní klíč (_idempotency key_)** | A value from the client that lets the service recognise a repeated request. | [IETF draft: Idempotency-Key](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/) |
| **JSON Lines** | **JSON Lines** | A format with one JSON value per line. | [FastAPI: Stream JSON Lines](https://fastapi.tiangolo.com/tutorial/stream-json-lines/) |
| **JSON Merge Patch** | **JSON Merge Patch** | A standard for partial changes: named fields change, `null` removes, the others stay. | [RFC 7396](https://datatracker.ietf.org/doc/html/rfc7396) |
| **Lame duck** | **Doběh před ukončením (_lame duck_)** | The time in which a stopping server still answers but sends clients away. | [Uvicorn: Server Behavior](https://www.uvicorn.org/server-behavior/) |
| **Lease** | **Dočasný nárok (_lease_)** | The right to work on something for a limited time. | [Gray, Cheriton 1989](https://doi.org/10.1145/74850.74870) |
| **Lifespan** | **Životní cyklus aplikace (_lifespan_)** | The time from the startup of an application to its shutdown. | [FastAPI: Lifespan](https://fastapi.tiangolo.com/advanced/lifespan/) |
| **Liveness check** | **Kontrola živosti (_liveness check_)** | A check whose failure leads to a restart of the process. | [Kubernetes: Probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/) |
| **Load shedding** | **Odmítání zátěže (_load shedding_)** | Refusing some requests at once so that the others succeed. | [Google SRE: Overload](https://sre.google/sre-book/handling-overload/) |
| **Lost update** | **Ztracená aktualizace (_lost update_)** | A change that somebody overwrites without having seen it. | [PostgreSQL: Isolation](https://www.postgresql.org/docs/19/transaction-iso.html) |
| **Middleware** | **Middleware** | A layer around the application that sees each request and each answer. | [FastAPI: Middleware](https://fastapi.tiangolo.com/tutorial/middleware/) |
| **Migration** | **Migrace** | A file that changes the tables from one version to the next. | [Alembic: Tutorial](https://alembic.sqlalchemy.org/en/latest/tutorial.html) |
| **Mount** | **Připojení aplikace (_mount_)** | Putting a complete application under a path of another one. | [FastAPI: Sub Applications](https://fastapi.tiangolo.com/advanced/sub-applications/) |
| **N+1 problem** | **Problém N+1** | One query for a list and one more for each row of it. | [SQLAlchemy: Loading](https://docs.sqlalchemy.org/en/21/orm/queryguide/relationships.html) |
| **OpenAPI** | **OpenAPI** | A standard for the description of HTTP APIs. FastAPI writes it from your type hints. | [FastAPI: First steps](https://fastapi.tiangolo.com/tutorial/first-steps/) |
| **Operation ID** | **Identifikátor operace (_operation ID_)** | The unique name of a path and method in OpenAPI. | [FastAPI: Generating SDKs](https://fastapi.tiangolo.com/advanced/generate-clients/) |
| **Optimistic locking** | **Optimistické zamykání** | Compares a version when it writes and holds no lock before. | [SQLAlchemy: Versioning](https://docs.sqlalchemy.org/en/21/orm/versioning.html) |
| **Origin** | **Původ (_origin_)** | The scheme, host and port of the page that sends a request. | [RFC 6454](https://datatracker.ietf.org/doc/html/rfc6454) |
| **Outbox** | **Outbox** | A table in the own database from which messages for other systems are copied. | [Transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html) |
| **Password hash** | **Hash hesla** | A value from which the password cannot be calculated. It is slow on purpose. | [FastAPI: OAuth2 with password and JWT](https://fastapi.tiangolo.com/tutorial/security/oauth2-jwt/) |
| **Path operation** | **Operace cesty (_path operation_)** | A function that answers one HTTP method on one path. | [FastAPI: First steps](https://fastapi.tiangolo.com/tutorial/first-steps/) |
| **Path parameter** | **Parametr cesty** | A part of the path in braces that becomes an argument. | [FastAPI: Path parameters](https://fastapi.tiangolo.com/tutorial/path-params/) |
| **Percentile** | **Percentil** | The value below which a given part of all values lie. | [OpenTelemetry: Metrics](https://opentelemetry.io/docs/concepts/signals/metrics/) |
| **Problem Details** | **Problem Details** | A standard JSON format for errors of an HTTP API. | [RFC 9457](https://datatracker.ietf.org/doc/html/rfc9457) |
| **Property-based test** | **Test vlastností (_property-based test_)** | A test that checks a rule with many generated inputs. | [Hypothesis](https://hypothesis.readthedocs.io/) |
| **Pydantic model** | **Model Pydantic** | A class that checks its data when an object is created. | [Pydantic: Models](https://docs.pydantic.dev/latest/concepts/models/) |
| **Query parameter** | **Parametr dotazu (_query_)** | A value after the question mark in the address. | [FastAPI: Query parameters](https://fastapi.tiangolo.com/tutorial/query-params/) |
| **Rate limit** | **Omezení četnosti (_rate limit_)** | The highest number of requests that a client may send in a period. | [RFC 6585](https://datatracker.ietf.org/doc/html/rfc6585) |
| **Readiness check** | **Kontrola připravenosti (_readiness check_)** | A check whose failure stops new requests for the process. | [Kubernetes: Probes](https://kubernetes.io/docs/concepts/configuration/liveness-readiness-startup-probes/) |
| **Refresh token** | **Obnovovací token (_refresh token_)** | A long-lived secret that a client exchanges for a new access token. | [RFC 9700](https://datatracker.ietf.org/doc/html/rfc9700) |
| **Response model** | **Model odpovědi** | The type that says which fields an answer has. All others are removed. | [FastAPI: Response model](https://fastapi.tiangolo.com/tutorial/response-model/) |
| **Root path** | **Kořenová cesta (_root path_)** | The prefix that a proxy has removed from the path. | [FastAPI: Behind a Proxy](https://fastapi.tiangolo.com/advanced/behind-a-proxy/) |
| **Router** | **Router** | A group of paths with a common prefix, tags and dependencies. | [FastAPI: Bigger Applications](https://fastapi.tiangolo.com/tutorial/bigger-applications/) |
| **Savepoint** | **Bod návratu (_savepoint_)** | A mark inside a transaction to which it can go back. | [PostgreSQL: SAVEPOINT](https://www.postgresql.org/docs/19/sql-savepoint.html) |
| **Scope** | **Scope (kontext spojení)** | The dictionary that describes a connection: type, method, path, headers. | [ASGI specification](https://asgi.readthedocs.io/en/latest/specs/www.html) |
| **Scope of a dependency** | **Rozsah platnosti závislosti (_scope_)** | Decides when a dependency closes: after the function, after the request or at shutdown. | [FastAPI: Early exit and scope](https://fastapi.tiangolo.com/tutorial/dependencies/dependencies-with-yield/) |
| **Scope of a token** | **Oprávnění tokenu (_scope_)** | A permission that a token contains. | [FastAPI: OAuth2 scopes](https://fastapi.tiangolo.com/advanced/security/oauth2-scopes/) |
| **Serialization** | **Serializace** | Writing an object as JSON or another format. | [Pydantic: Serialization](https://docs.pydantic.dev/latest/concepts/serialization/) |
| **Server-sent events (SSE)** | **Události ze serveru (_server-sent events_)** | A stream of text events in a normal HTTP answer, supported by browsers. | [FastAPI: Server-Sent Events](https://fastapi.tiangolo.com/tutorial/server-sent-events/) |
| **Session** | **Relace (_session_)** | The SQLAlchemy object that tracks loaded and changed objects in one transaction. | [SQLAlchemy: Session](https://docs.sqlalchemy.org/en/21/orm/session_basics.html) |
| **Skip locked** | **`SKIP LOCKED`** | An option of a query that passes over rows locked by others. | [PostgreSQL: SELECT](https://www.postgresql.org/docs/current/sql-select.html) |
| **Span** | **Úsek (_span_)** | One timed step of a trace. | [FastAPI: OpenTelemetry](https://fastapi.tiangolo.com/advanced/opentelemetry/) |
| **Spooled file** | **Odkládaný soubor (_spooled file_)** | A file that stays in memory up to a size and then moves to the disk. `UploadFile` uses it. | [FastAPI: Request files](https://fastapi.tiangolo.com/tutorial/request-files/) |
| **Starlette** | **Starlette** | The web framework under FastAPI: routes, requests, responses, middleware and WebSockets. | [Starlette](https://starlette.dev/) |
| **Strict mode** | **Striktní režim** | Pydantic refuses values of another type and does not change them. | [Pydantic: Strict mode](https://docs.pydantic.dev/latest/concepts/strict_mode/) |
| **Task group** | **Skupina úloh (_task group_)** | Runs several tasks at once and cancels the others if one fails. | [Python: Task groups](https://docs.python.org/3/library/asyncio-task.html#task-groups) |
| **Thread pool** | **Fond vláken (_thread pool_)** | A fixed number of threads that run blocking functions one after another. | [Starlette: Thread pool](https://starlette.dev/threadpool/) |
| **Trace** | **Trasa (_trace_)** | All steps of one request, also across services. | [FastAPI: OpenTelemetry](https://fastapi.tiangolo.com/advanced/opentelemetry/) |
| **Validator** | **Validátor** | A function that checks or changes a value of a model. | [Pydantic: Validators](https://docs.pydantic.dev/latest/concepts/validators/) |
| **Webhook** | **Webhook** | A request that a service sends to an address that the client has registered. | [FastAPI: OpenAPI Webhooks](https://fastapi.tiangolo.com/advanced/openapi-webhooks/) |
| **WebSocket** | **WebSocket** | A connection on which both sides can send messages at any time. | [RFC 6455](https://datatracker.ietf.org/doc/html/rfc6455) |
