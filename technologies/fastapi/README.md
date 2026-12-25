# FastAPI 0.168

Learn FastAPI from the first path operation to a deployed service with a database and a worker. The track stands on its own: it explains every idea it uses, and links to other tracks are optional reading.

Verified against FastAPI 0.168.4, Starlette 1.11.2, Pydantic 2.14.4, Uvicorn 0.58.0, SQLAlchemy 2.1.10, Python 3.15.3, TypeScript 7.1.2 and Scala 3.10.1 on 2026-12-24.

## Prerequisites

- You can read Python with type hints and classes, and you can use a terminal.
- You know what an HTTP request and a status code are.
- For the live examples: Docker or Podman, or a local PostgreSQL.

You do not need to know Flask, Django or another framework. `async` and `await` are explained in [Module 05](modules/05-async-and-sync-boundaries.md).

## Syllabus

| # | Module | What you learn |
| --: | --- | --- |
| 01 | [ASGI and the Request Path](modules/01-asgi-and-the-request-path.md) | A first application, the interface between server and application, and the layers that a request passes |
| 02 | [Path Operations and Parameters](modules/02-path-operations-and-parameters.md) | Where each value of a request comes from, the search for a route, routers, forms and files |
| 03 | [Pydantic Models and Serialization](modules/03-pydantic-models-and-serialization.md) | Models for input, changes and output, own rules, partial changes, types for money and dates |
| 04 | [Dependencies and Resource Lifetime](modules/04-dependencies-and-resource-lifetime.md) | Dependencies, their scopes, the moment of the commit, shared pools, limits, replacing them in tests |
| 05 | [Async and Sync Boundaries](modules/05-async-and-sync-boundaries.md) | The event loop, `def` and `async def`, the thread pool, calls at once, heavy work, context variables |
| 06 | [SQLAlchemy Sessions and Migrations](modules/06-sqlalchemy-sessions-and-migrations.md) | Engine, session and transaction, related rows, constraint errors, versions, the pool, migrations |
| 07 | [Authentication and Scopes](modules/07-authentication-and-scopes.md) | Password check, access tokens, refresh tokens, scopes, ownership of data, external sign-in |
| 08 | [Errors, Middleware and Limits](modules/08-errors-middleware-and-limits.md) | One error format, business errors, order of the layers, middleware, CORS, limits for size, speed and load |
| 09 | [Streaming, SSE and WebSockets](modules/09-streaming-sse-and-websockets.md) | JSON Lines, server-sent events, resuming, WebSockets, origin check, slow clients |
| 10 | [Background Work and Jobs](modules/10-background-work-and-jobs.md) | `BackgroundTasks` and their limits, jobs in PostgreSQL, leases, attempts, idempotency keys |
| 11 | [Structure, Settings and OpenAPI](modules/11-structure-settings-and-openapi.md) | Files by topic, routers, settings and secrets, mounted applications, OpenAPI for clients, safe changes |
| 12 | [Testing and Observability](modules/12-testing-and-observability.md) | Kinds of tests, overrides, clean database, random input, JSON logs, OpenTelemetry, percentiles, health checks |
| 13 | [Deployment and Performance](modules/13-deployment-and-performance.md) | Image, processes, connections, stop with open streams, proxy headers, load tests, version history |

The order, checkpoints and shorter routes are in [STUDY-PATH.md](STUDY-PATH.md). Terms are in [GLOSSARY.md](GLOSSARY.md) and commands in [CHEATSHEET.md](CHEATSHEET.md).

## Certifications & Exams

We found no certification with an exam for FastAPI (checked on 2026-12-24). The recognised substitute is the technical interview. Each module ends with an interview drill. [exams/README.md](exams/README.md) maps the interview topics to the modules, and [exams/interview.md](exams/interview.md) contains the questions.

## Demo project

[Reading documents](examples/python/demo/README.md) puts the parts together: uploads, workers with a lease, live progress and a quiet stop. It needs only PostgreSQL. One command starts two API processes and several workers, kills some of them in the middle of their work, takes the database away, checks the results and removes everything:

```bash
mise exec -- npm run demo:e2e
```

The tests with a real PostgreSQL run in the same way:

```bash
docker compose up -d --wait
mise exec -- npm run test:integration
docker compose down -v
```

## Running the examples

```bash
mise install
mise exec -- npm ci
(cd examples/python && mise exec -- uv sync)
mise exec -- npm test             # no server needed
mise exec -- npm run typecheck
```

The applications are written in Python. The algorithms behind them also exist in TypeScript and Scala.

| Path | Content |
| --- | --- |
| `examples/python/apps/` | Small FastAPI applications |
| `examples/python/test_*.py` | Tests without a database |
| `examples/python/lib/`, `examples/lib/`, `examples/scala/` | Algorithms in Python, TypeScript and Scala |
| `examples/tla/` | Bounded model checks |
