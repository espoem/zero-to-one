# Review: technologies/fastapi

State: done. Opus passed; the second gate was the Ember 1.1 council (one model family), which replaces Antigravity Neon.

Everything here is written by Opus: the quota of the cheap models was used up on 2026-12-24. Facts come from the official documentation (Markdown sources of the pinned versions), the source code of FastAPI 0.168.4, Starlette 1.11.2, Uvicorn 0.58.0, Pydantic 2.14.4, SQLAlchemy 2.1.10 and Alembic 1.20.1, and tests with the pinned packages, not from memory.

## Syllabus map

Every chapter of the official documentation (2026-12-24) has a module or a reason why it is left out.

| Chapters | Module |
| --- | --- |
| first-steps, fastapi-cli, deployment/versions | 01 |
| path, query, header and cookie parameters and their models, form data and models, files, path operation configuration, static files, frontend | 02 |
| body, fields, nested models, updates, extra data types, extra models, response model, status code, encoder, custom response, response directly, dataclasses, json-base64-bytes, migrate from Pydantic 1 | 03 |
| dependencies, advanced-dependencies, lifespan | 04 |
| async | 05 |
| sql-databases | 06 |
| security, scopes, HTTP basic, authentication error status code, response cookies | 07 |
| handling errors, middleware, CORS, request body limits, strict content type, custom request and route | 08 |
| stream JSON lines, stream data, server-sent events, websockets | 09 |
| background tasks | 10 |
| bigger applications, settings, metadata, OpenAPI callbacks and webhooks, additional responses, generate clients, sub-applications, WSGI, extending OpenAPI, conditional OpenAPI, separate schemas, docs pages | 11 |
| testing, async tests, testing dependencies, lifespan, websockets and databases, debugging, opentelemetry | 12 |
| deployment (concepts, HTTPS, workers, Docker), behind a proxy, benchmarks, release notes | 13 |
| GraphQL, templates, FastAPI Cloud, editor support, AI development, project generation | Out of scope: third-party layers, hosted services or tools around the framework |

## Triage of model checks

- **Module 01.** `01-response-protocol`: modelled, three invariants, three seeded bugs.
- **Module 02.** `02-route-tree`: tla: not applicable — a pure search in a tree; property tests compare it with a flat list and with FastAPI itself.
- **Module 03.** `03-merge-patch`: tla: not applicable — a pure function on a document; a property test checks that a patch leads to the wanted document.
- **Module 04.** `04-dependency-scope`: tla: not applicable — one call without concurrency; a property test over random graphs with a broken resource checks the order of opening and closing.
- **Module 05.** `05-limiter`: modeled, 1 positive spec and 3 negative specs.
- **Module 06.** `06-optimistic-save`: modeled, 1 positive spec and 2 negative specs. Added the development dependency `aiosqlite` 0.22.1 for tests of sessions without a server.
- **Module 07.** `07-refresh-session`: modeled, 1 positive spec and 2 negative specs.
- **Module 08.** `08-rate-limit`: modeled, 1 positive spec and 2 negative specs.
- **Module 09.** `09-event-feed`: modeled, 1 positive spec and 2 negative specs.
- **Module 10.** `10-job-lease`: modeled, 1 positive spec and 3 negative specs.
- **Module 11.** tla: not applicable — `11-contract` compares two descriptions and has no state.
- **Module 12.** tla: not applicable — `12-quantile` is a calculation without a state.
- **Module 13.** `13-drain-gate`: modeled, 1 positive spec and 3 negative specs.

## Decisions

- One driver for the database: psycopg 3. It works with asynchronous sessions and with Alembic.
- The applications and their tests are written in Python. TypeScript and Scala hold only the algorithms.

- The demo uses only PostgreSQL: documents, jobs, events and signals (`LISTEN`). Uploads are limited to 1 MiB, so the content can stay in the database.

## Checks of the demo

`npm run demo:e2e` runs ten checks against real processes. Four seeded bugs show that they can fail: without the check of the attempt number, `a_worker_comes_back_late` fails; when the stream ignores the last event id, `an_api_process_dies_during_a_stream` fails; when a stopping process does not wake its streams, `a_quiet_stop` fails; when a second upload sets the attempt number back, `a_document_that_kills_its_workers` fails. The first version of the test missed the first and the third bug, so both checks were made stricter.

## Ember council and Claude review

Second reader: `Ember 1.1 council (single model family)`, 32 parts. Its findings after sorting: 104 real and 31 unsure. Claude Opus read all modules, the bank, the Python examples, the libraries in all three languages, the models, the cheatsheet, the glossary and the demo, and checked each finding in the installed packages, the release notes or with a run. **Confirmed: 41 real and 2 unsure. Rejected: 63 real and 29 unsure.** The FastAPI version is newer than the council's knowledge, so many claims about versions were wrong.

| Part | Finding | Resolution |
| --- | --- | --- |
| 01 | "An exception always gives a 500" ignores `HTTPException` | Fixed: unexpected exceptions |
| 02 | A header or cookie model with `forbid` | Fixed: `forbid` refuses every client, because `Host` and others are unknown. New test |
| 02, 11 | The OpenAPI description does not list all routes | Fixed: hidden paths, WebSockets and mounts are named |
| 03 | Binary data, `assert` in validators, limits of strict fields | Fixed: one setting for each direction, new test; other wording exact |
| 04 | Code after `yield` runs only with `finally` | Fixed |
| 05 | `anyio.move_on_after`, `is_disconnected()` without `await`, tool for waiting threads, blast radius of a time limit | Fixed. Two new tests |
| 06 | The savepoint example did not catch the `IntegrityError` | Fixed with `try` around the savepoint, whose end sends the `INSERT`. New test |
| 07 | Refresh token after a theft, invariant of REFRESH, scopes of a router, required claims with RS256 | Fixed. New test for the scopes |
| 08 | One proxy limit for paths with different limits | Fixed: the largest path decides |
| 09 | End of a stream that waits at its `yield`, used ticket after reconnecting, order of numbers from a sequence, example that did not fit | Fixed. New test: only a dependency closes at once |
| 10 | A failed task ends the lifespan but not the server; order of events in Case 2 | Fixed. New test |
| 11 | Misspelled names inside of a nested model were ignored; `secrets_dir` must be set | Fixed in the text and in `Limits` with `extra="forbid"`. New test |
| 12 | QUANTILE without values, name of a metric | Fixed. The code was right |
| 13 | Formula for connections, factor during a release, own `Server` with `--workers` | Fixed |
| Demo | Meaning of `oldest_seconds`, first `curl` before the start, two uploads that were not at once, no cleanup after a failed `up` | Fixed. `demo:e2e` must run again |
| Bank | Q17 without its status, Q21, Q30 deleted a column that was still written, Q34, Q41 | Fixed. The right answers stay the same |
| 01, 02, 03, 05, 06, 09, 11, 12, 13 | Claims about versions, options and defaults: 0.129, 0.133, 0.160, `response_model`, `file.size`, `MISSING`, `true` for `int`, `Decimal` and NaN, smart unions, `def` exception handlers, `.diag` in psycopg 3, SQLAlchemy 2.1, WebSocket closing without a code, ping after quiet time, `openapi_prefix`, `app.frontend()`, telemetry settings, `--http zttp --http2`, networks in `--forwarded-allow-ips`, exit code 3, `uvloop`, release dates | Rejected: right in the installed source, the release notes or a test of the track |
| 02, Bank | A bare list is a query parameter; `true` is refused for `int`; a short `SecretStr` is hidden in the error; a subclass shows its extra fields | Rejected: tests of the track and runs show the opposite |
| 04 | A lifespan dependency opens at its first use | Rejected: it opens at startup (tests of Module 04) |
| 07 | `jwt.decode` does not accept a `PyJWK` | Rejected: it does (source of PyJWT 2.15.1) |
| 10, Bank | The attempt check can race with the write | Rejected: the check runs while the row is locked |
| 13 | `uv sync` before the code fails | Rejected: `package = false` is set |
| 13 | STOP does not store the state | Rejected: the function returns the new value, as in all libraries of the track |
| Demo | Uploads without a length pass the limit; a reopened document lets a late worker in | Rejected: `demo:e2e` checks both |
| all | More conditions for a short sentence, other wording, cases that the text names nearby; two harmless gaps in the test proxy of the demo | Rejected: no error for the reader |

Findings of Claude that the council did not have:

- **A stopping process ended `EventSource` for good.** The stream told the browser to come back after 0.5 to 3 seconds, while the old process still answered 503. The HTML standard says that a browser does not try again after such a status. `deployed.py` and the demo now send a `retry` time that is longer than the lame duck time; the test checks it, and Modules 09 and 13 explain it.
- The standard 422 answer repeats the input. With NaN it cannot be written and becomes a 500. New boundary case and test in Module 03.
- `asyncio.timeout` around `run_in_threadpool` gives the place in the pool back too early, so more threads run than the limit allows. New test in Module 05.
- The bulk `UPDATE` in the boundary case of Module 06 was a bad example, because the ORM updates the loaded objects too. It is now raw SQL.
- The example of Module 08 wrote each traceback twice. The handler now logs only the request id and the type of the error. New test.
- PROBLEMS in Module 11 had its loop invariant outside of the loop.

Not read in full: the Scala and TypeScript tests and the seeded bugs of the models. They were only run.

Live run on 2026-12-25 after the last code change: the demo passed and the integration tests passed 20 of 20, nothing skipped. `verdict: pass`.

Earlier verdict of Claude Opus on 2026-12-24: pass, if `demo:e2e` passes again. `demo/api.py` and `demo/e2e.py` changed and were not run live. Python, TypeScript, Scala and model checks without containers pass.

## Instagram source 122 · 2026-12-26

M13 §2: which state has to leave the process, and four decisions for a shared cache. Text only, no new code.
