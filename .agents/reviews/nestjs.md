# Review: technologies/nestjs

State: done. Opus passed; the second gate was Antigravity Neon for 13 parts and the Ember 1.1 council (one model family) for the others.

Everything here is written by Opus. Facts come from the official documentation (Markdown sources of docs.nestjs.com), the source code of version 12.7.6 and tests with the pinned packages, not from memory.

## Syllabus map

Every chapter of the official documentation (2026-12-24) has a module or a reason why it is left out.

| Chapters | Module |
| --- | --- |
| introduction, first-steps, cli, recipes/swc, application-context, faq/versions | 01 |
| controllers, http/performance, versioning, cookies, sessions, uploads, compression, streaming, server-sent events, faq/global-prefix, raw-body, keep-alive, multiple servers, recipes/router-module, serve-static | 02 |
| components, dependency-injection, async-components, provider-scopes, module-reference, lazy loading, discovery-service, recipes/async-local-storage | 03 |
| modules, dynamic-modules, circular-dependency, faq/errors, recipes/repl | 04 |
| pipes, validation, serialization | 05 |
| middlewares, guards, interceptors, exception-filters, custom-decorators, execution-context, request-lifecycle | 06 |
| configuration, logger, events, lifecycle-events | 07 |
| data/overview, drizzle, typeorm, prisma, sequelize, mikroorm, mongo, reliability/outbox, recipes/cqrs | 08 |
| authentication, authorization, encryption-hashing, helmet, cors, csrf, rate-limiting, recipes/passport | 09 |
| queues, task-scheduling, caching, http-client, resilience, idempotency, locks, workflows, http/webhooks, file-storage | 10 |
| microservices, faq/hybrid-application | 11 |
| openapi, websockets, graphql | 12 |
| unit-testing, terminus, observability, deployment, migration, serverless | 13 |
| ai, mcp, mail, i18n, mvc, devtools, enterprise, migrating, tutorials, recipes for Next.js, Supabase, nest-commander and socket activation, Cloudflare Workers | Out of scope: integrations outside the core of the framework, or paid services |

## Triage of model checks

- **Module 01.** `01-creation-order`: tla: not applicable — a pure function from a graph to a list; property tests check the order.
- **Module 02.** `02-route-tree`: tla: not applicable — a pure lookup in a tree; a property test compares it with a search through all patterns.
- **Module 03.** `03-lifetimes`: tla: not applicable — a pure function on a graph; property tests compare it with a search and with Nest itself.
- **Module 04.** `04-module-lookup`: tla: not applicable — a pure search in a graph; property tests compare it with a walk over all paths and with Nest itself.
- **Module 05.** `05-check-shape`: tla: not applicable — a pure function on a tree; a property test compares it with Zod.
- **Module 06.** `06-pipeline`: tla: not applicable — one request goes through a fixed list of steps without shared state; a property test compares the order with Nest itself.
- **Module 07.** `07-shutdown`: modelled, two invariants, two seeded bugs.
- **Module 08.** `08-outbox`: modelled, three invariants, three seeded bugs. `apps/08-migrate.ts`: tla: not applicable — the lock of the database makes the runs sequential; an integration test starts three at once.
- **Module 09.** `09-refresh-tokens`: modelled, two invariants, two seeded bugs.
- **Module 10.** `10-circuit-breaker`: modelled, three invariants, three seeded bugs. `10-guarded-cache`: modelled, two invariants, two seeded bugs. `apps/10-queue.ts`: tla: not applicable — the states of the jobs belong to BullMQ; an integration test runs it on PostgreSQL.
- **Module 11.** `11-calls`: modelled, two invariants, three seeded bugs. `11-frames`: tla: not applicable — a pure function over text; a property test cuts the stream at any place.
- **Module 12.** `12-event-feed`: modelled, two invariants, three seeded bugs. `12-loader`: tla: not applicable — it needs promises, which TLA-ts does not run; property tests count the loads and compare each row.
- **Module 13.** `13-rollout`: modelled, three invariants, three seeded bugs.
- **Known advisory.** `@apollo/server` 5.5.5 pins `@graphql-tools/utils` below 12.0.2, and 12.0.1 has GHSA-c4qx-w738-7hr3 in `mergeIncrementalResult`. No installed package calls this function (searched on 2026-12-24). `@nestjs/apollo` 14.3.0 does not accept version 6 of the server yet.

## Neon findings

Round 1, 2026-12-24. Neon read 13 of 33 parts, then its quota ended for four days. The other parts (07, 08 part 2, 09 to 13, the demo and the question bank) have no verdict yet.

| Part | Finding | Resolution |
| --- | --- | --- |
| 01 | `cd bookings` was missing before `npx nest` | Fixed |
| 01 | A tool that only removes types cannot start a Nest application at all | Fixed: the case now names a tool that translates decorators without metadata |
| 01 | `import type` gives `Object` and not `Function` | Rejected: TypeScript 7.1.2 writes `Function`, measured |
| 02 | `@fastify/secure-session` keeps the data in the cookie | Fixed |
| 02 | Fastify answers a parameter that is too long with 404 | Rejected: 414, documented in the chapter "HTTP adapters" and in the source of both adapters |
| 06 | A pipe can also stand at a parameter; the pseudocode called the next step too early | Fixed |
| 08 | Renaming a column needs one more release | Fixed |

Found by our own tests, not by Neon: bookings of one room at the same moment ended with a deadlock. Module 08 and the demo now lock the room first.

Round 2, 2026-12-24: the Ember 1.1 council (single model family) read the 26 parts that had no verdict of Neon or had changed since; 104 runs complete. It marked 118 findings as real and 43 as unsure. Most of the wrong ones come from knowledge about older versions of Nest. They were checked in the source of the installed packages and on npm.

| Part | Finding | Resolution |
| --- | --- | --- |
| 01 | A server in the foreground stops the next command; "finds every error of this kind"; one more sentence about tools that only remove types | Fixed |
| 02 | An own event ID alone does not bring back missed events; interceptors still run with `@Res()` | Fixed |
| 06 | The guard answered a missing login with 403, and the text below asks for 401 | Fixed |
| 08, bank | A new `NOT NULL` column without a default: with rows in the table, already the migration fails | Fixed; the test uses an empty table, and the text now says so |
| 08 | The inbox needs a unique key against two copies at the same moment; the short answer left out `NULL` in the old column | Fixed |
| 09 | The throttler of the example counts only addresses; access tokens live on after a theft; the check and the change of a refresh token belong into one transaction | Fixed |
| 11 | RabbitMQ needs `queueOptions.durable` and persistent messages | Fixed |
| 12 | `EventSource` gives up after a `401`; a wrong GraphQL query gives `400`; `bufferedAmount` belongs to `ws` | Fixed |
| 13 | `COPY . .` needs a `.dockerignore`; `extra` must be at least 1 | Fixed |
| Demo | Settings accepted zero and negative numbers; an unclear message | Fixed |
| All | `nest upgrade`, `errorCode`, `NEST_LOG_LEVEL`, `enableCsrfProtection()`, `routeConflictPolicy`, `gracefulShutdown`, `setOnDispatchHook()`, gRPC exceptions, `@nestjs/workflows`, `webhooks`, `locks`, `storage` do not exist | Rejected: they are in the installed packages or on npm |
| 01, 06, 10 | The process ends with `SIGABRT`; a refusing guard does not stop the next one; the first filter wins; `wrap()` does not join equal requests; a second `ScheduleModule.forRoot()` does nothing | Rejected: `exceptions-zone.js`, `guards-consumer.js`, `router-exception-filters.js`, `cache-manager` and `schedule.module.js` show the opposite |
| 02 | A waiting generator stops at once | Rejected: measured, it runs to the next `yield` |

### Rule for later rounds

A finding needs a source: a page of the documentation, a line of the source code or a test.

## Claude review

2026-12-24, second reader (Claude). Read in full: README, all modules, glossary, cheatsheet, study path, question bank, demo, examples and tests in TypeScript, the Python tests, the Python and Scala libraries, and the positive models. The mutants, the negative models and most Scala tests were run but not read. Claims about NestJS were checked in the installed packages (12.7.6) or with a run.

| Place | Finding | Resolution |
| --- | --- | --- |
| 13 § 4 | `COPY . .   # .dockerignore: …` does not build: a `#` inside a line is an argument (Dockerfile reference, "Format") | Fixed: the comment has its own line |
| 02 § 1, `RouteTree` in all three languages | `/rooms/:id` and `/rooms/:room/times` shared one name, so the second handler got `id` and not `room`. The Node adapter gives `room` (measured) | Fixed: each route keeps its own names. New test in each language |
| 09, `09-secure-bookings.ts` | Only `/auth/token` had the limit for password attempts; `/auth/session` checks the same passwords with the general limit of 100 per minute | Fixed: both routes have the limit, the test checks both, and § 7 names the rule |
| Demo | A room or booking ID above 2,147,483,647 and the year 0 pass the check, and PostgreSQL refuses them (`22003`, `22008`, measured with PGlite), so the client gets a 500 | Fixed: 400, with new lines in the end-to-end test |
| Demo README | In an interactive zsh (macOS), `sleep 3 # until…` is an error, and the next command runs too early | Fixed: no comments behind commands |
| 12 § 3, drill, expert case, Q-NEST-058 | "The browser sends the cookies" for every page: `Lax` and `Strict` cookies do not go with background requests from other sites, but they do from other subdomains of the same site | Fixed in all four places |
| 09 § 1 | scrypt allows "a few passwords per second and machine" | Fixed: with each processor core |
| 02 § 3 | Express sends `text/html` also for numbers and booleans (`response.send(String(body))`) | Fixed |
| Glossary | Server-Sent Events stood there twice | Fixed |
| 03 § 7, 08 § 8 | `@Optional()` in a subclass; `@EntityRepository` in TypeORM 1.0 | Correct: `injector.js` reads own metadata, and `typeorm@1.1.4` has no such export |

### Open

- `npm run demo:e2e` must run again: `demo/bookings.ts` and `demo/e2e.test.ts` changed.

Checks on 2026-12-25: TypeScript 160, Python 42 and all Scala tests pass, 8 positive and 21 negative models pass, type check, lint and format are clean. No live test was run in that round.

Live run on 2026-12-25 after the last code change: demo 11 of 11 and integration tests 7 of 7, nothing skipped. `verdict: pass`.
