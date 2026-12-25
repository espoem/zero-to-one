# NestJS 12

Learn NestJS from the first controller to a deployed application with a worker. The track stands on its own: it explains every idea it uses, and links to other tracks are optional reading.

Verified against NestJS 12.7.6, Node.js 26.15.1, TypeScript 7.1.2, Python 3.15.3 and Scala 3.10.1 on 2026-12-24.

## Prerequisites

- You can read TypeScript with classes and `async`/`await`, and you can use a terminal.
- You know what an HTTP request and a status code are.
- For the live examples: Docker or Podman, or a local PostgreSQL.

You do not need to know Express or another framework.

## Syllabus

| # | Module | What you learn |
| --: | --- | --- |
| 01 | [Application Model and Build](modules/01-application-model-and-build.md) | Controllers, providers and modules, the start of an application, the build with TypeScript 7.1 |
| 02 | [Controllers, Routing and Requests](modules/02-controllers-routing-and-requests.md) | Routes, request values, answers, streams, files, cookies, versions and the three adapters |
| 03 | [Providers and Scopes](modules/03-providers-and-scopes.md) | Tokens, factories, scopes, `AsyncLocalStorage`, durable providers and `ModuleRef` |
| 04 | [Modules and Circular Dependencies](modules/04-modules-and-circular-dependencies.md) | Exports and imports, dynamic modules, the search for a provider, circles between files, modules and services |
| 05 | [Validation and Serialization](modules/05-validation-and-serialization.md) | Schemas, classes with decorators, conversion of texts, response shapes |
| 06 | [Guards, Interceptors, Filters and Middleware](modules/06-guards-interceptors-filters-and-middleware.md) | The order of all steps, guards with rules on the route, interceptors, filters |
| 07 | [Configuration, Logging and Lifecycle](modules/07-configuration-logging-and-lifecycle.md) | Settings with a schema, JSON logs, events in memory, hooks, a clean shutdown |
| 08 | [Persistence, Transactions and Outbox](modules/08-persistence-transactions-and-outbox.md) | Drizzle, repositories, transactions, double bookings, outbox and inbox, CQRS, migrations |
| 09 | [Authentication and Authorization](modules/09-authentication-and-authorization.md) | Passwords, sessions, tokens, policies, CSRF, CORS, headers, limits |
| 10 | [Queues, Caching and Resilience](modules/10-queues-caching-and-resilience.md) | Queues, idempotency keys, timeouts, retries, circuit breakers, caches, scheduled jobs, files |
| 11 | [Microservices and Transports](modules/11-microservices-and-transports.md) | Requests, events, transports, errors between services, hybrid applications, sagas |
| 12 | [OpenAPI, WebSockets and GraphQL](modules/12-openapi-websockets-and-graphql.md) | REST with OpenAPI, Server-Sent Events, WebSockets, GraphQL, loaders |
| 13 | [Testing, Observability and Deployment](modules/13-testing-observability-and-deployment.md) | tests, health checks, metrics and traces, releases, containers, the move to version 12 |

The order, checkpoints and shorter routes are in [STUDY-PATH.md](STUDY-PATH.md). Terms are in [GLOSSARY.md](GLOSSARY.md) and commands in [CHEATSHEET.md](CHEATSHEET.md).

## Certifications & Exams

The NestJS team sells courses, but we found no certification with an exam (checked on 2026-12-24). The recognised substitute is the technical interview. Each module ends with an interview drill. [exams/README.md](exams/README.md) maps the interview topics to the modules, and [exams/interview.md](exams/interview.md) contains the questions.

## Demo project

[Booking rooms](examples/demo/README.md) puts the parts together: an API with sign-in and rights, a constraint against double bookings, an outbox and a worker. One command starts it, kills the worker in the middle of its work, stops a process during requests, takes the database away, checks the results and removes everything:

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
mise exec -- npm test             # builds first; no server needed
mise exec -- npm run typecheck
```

Nest programs need a compile step, so the TypeScript tests run from `dist/`. `npm run build` deletes the folder and writes it again.

| Path                                  | Content                                 |
| ------------------------------------- | --------------------------------------- |
| `examples/lib/`                       | Algorithms in TypeScript, without Nest  |
| `examples/apps/`                      | Small Nest applications                 |
| `examples/*.test.ts`                  | Tests without a server                  |
| `examples/python/`, `examples/scala/` | The same algorithms in Python and Scala |
| `examples/tla/`                       | Bounded model checks                    |
