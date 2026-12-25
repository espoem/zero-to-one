# Module 12 — Testing and Observability

Tests show before the release that the service works. Logs, metrics and traces show the same after the release. Both need the same skill: ask a question that can have the answer "no".

**After this module you can:**

- choose the right kind of test for a question;
- test with a real database and still start each test with a clean one;
- find forgotten cases with random input;
- write logs that belong to a request;
- read response times correctly, and offer health checks that do not make a failure worse.

**You need:** [Module 04](04-dependencies-and-resource-lifetime.md) and [Module 06](06-sqlalchemy-sessions-and-migrations.md).

---

## 1. Which test answers which question?

| Tool | Shows | Does not show |
| --- | --- | --- |
| Direct call of a function | the rules | anything about HTTP |
| `TestClient(app)` | validation, status, format, dependencies | several processes, a real network |
| `AsyncClient` with `ASGITransport(app)` | the same, inside of an `async` test | the lifespan, streams part by part |
| Uvicorn on a free port | streams, a client that leaves, limits, stop | the real database |
| A real PostgreSQL | constraints, locks, races, migrations | nothing important, but it is slower |

Use the first row that can answer your question. Most tests are in the first two rows. A race needs the last two: 100 rounds with four requests at the same moment, and a check of all status codes.

**`with` matters.** Only `with TestClient(app) as client:` runs the lifespan.

**Two traps with `ASGITransport`:** It does not run the lifespan. And it collects the whole answer before it gives you the first part. So a test with an endless stream never ends.

---

## 2. Replacing dependencies

```python
app.dependency_overrides[load_settings] = lambda: Settings(admin_token=SecretStr(TOKEN))
```

- Replace things at the border: settings, the clock, the client for another service. Do not replace your own rules.
- Lifespan dependencies are looked up at the start. So set the override **before** `with TestClient(app)`.
- Remove overrides after the test, or build a new application for each test with `create_app()`.

A replaced service proves only that your code works with your idea of this service. Add one test that asks the real one, for example each night.

---

## 3. A clean database for each test

Creating a database for each test is slow. This method is quick: everything runs in one outer transaction that is rolled back at the end.

```python
async with engine.connect() as connection, connection.begin() as everything:

    async def open_session() -> AsyncIterator[AsyncSession]:
        async with (
            AsyncSession(connection, join_transaction_mode="create_savepoint") as session,
            session.begin(),
        ):
            yield session

    library.app.dependency_overrides[library.open_session] = open_session
    ...
    await everything.rollback()
```

The commit of the application ends only a savepoint. An error rolls back to this savepoint, and the test can go on.

This does not work for races, because all requests share one connection. For these tests, use a separate database.

Do not use SQLite as a replacement for PostgreSQL. It has other types, other locks and other error messages.

---

## 4. Random input

You test the cases that you think of. The error is in the others. Hypothesis creates input and looks for the smallest one that breaks a rule:

```python
@given(st.integers())
def never_an_error_500(people: int) -> None:
    assert client.get(f"/share/{people}").status_code < 500
```

For `/share/{people}`, it finds `people=0` at once, a division by zero.

The rule "no input causes a 500" is simple and strong. It also found an error in the examples of this course: the path `/jobs/99999999999` gave a 500, because the number did not fit into the column. The type now contains the limit:

```python
type RowId = Annotated[int, Field(ge=1, le=2**31 - 1)]
```

The tool Schemathesis does this for a complete API. It reads the OpenAPI description.

---

## 5. Logs

```json
{
  "time": "2026-12-24T10:15:00+0000",
  "level": "INFO",
  "text": "Sharing",
  "request_id": "7c9e…",
  "people": 4
}
```

- **One line of JSON** for each event. Then a program can search for `people > 100`.
- **A request id in each line.** The example [observed.py](../examples/python/apps/observed.py) puts it into a `ContextVar`. The formatter reads it, so the code that logs does not have to know it. This also works in `def` endpoints, because the thread gets a copy of the context.
- **Data in fields, not in the text.** `log.info("Sharing", extra=…)` has always the same text, so you can count it.
- **No personal data and no secrets.** The body of a request does not belong into a log.

Uvicorn sets up its own loggers. If you start it with `uvicorn.run(app, log_config=None)`, its lines use your format too.

---

## 6. Traces and metrics

FastAPI has OpenTelemetry built in. It sends nothing until you tell it where:

```text
FASTAPI_OTEL_AUTO_CONFIGURE=true
OTEL_SERVICE_NAME=shelf
OTEL_EXPORTER_OTLP_ENDPOINT=https://collector.example.com
```

**A trace** follows one request through all services. Each step is a **span** with a start and an end:

```mermaid
flowchart TD
    A["GET /share/{people}: 42 ms"] --> B["dependencies: 3 ms"]
    A --> C["endpoint: 38 ms"]
    A --> D["serialization: 1 ms"]
    B ~~~ C ~~~ D
```

The header `traceparent` connects the services. FastAPI continues a trace that comes in. Your HTTP client must send the header on, which needs its own instrumentation.

**A metric** is a number over time, for example `http.server.request.duration`. Its label `http.route` contains the path with the placeholder, `/share/{people}`. If it contained the real number, each new number would create a new time series, and the monitoring would run out of memory.

Three questions are enough for the start: How many requests? How many errors? How long do they take?

Leave out the health checks with `exclude`. Otherwise they are most of your data and make the times look good.

> [!CAUTION]
> The log of an unknown exception contains its text and the stack. Both can include personal data. Filter them before they leave your service, or set `"logs": False`.

---

## 7. How long do requests take?

The average hides the bad cases. If 99 requests take 10 ms and one takes 5 seconds, the average is 60 ms, and nobody had this time. A **percentile** is better: "95 % of all requests take at most 80 ms".

Storing each time would need too much memory. So a metric counts requests in **buckets**: up to 5 ms, up to 10 ms, up to 25 ms, and so on. The percentile is then estimated:

<!-- algorithm: QUANTILE lib=../examples/lib/12-quantile.ts#quantile -->

```text
QUANTILE(bounds, counts, percent)
1   if sum(counts) = 0, return nothing
2   rank = max(1, ceil(percent · sum(counts) / 100))  // we look for the value with this number
3   before = 0, low = 0
4   for each bucket with the end high and the number count
5       // invariant: exactly before values are at most low
6       if before + count ≥ rank
7           return low + (high - low) · (rank - before) / count
8       before = before + count, low = high
9   return low                                        // the last bucket has no end
```

**Optimizations:** The memory is fixed, no matter how many requests there are, and one request changes one number. Counts of several processes can be added. The price is the exactness: the result is in the right bucket, but the place inside of it is a guess. For the last bucket, the result is only its lower end. Choose the bounds so that your goal is one of them.

Implementation: [TypeScript](../examples/lib/12-quantile.ts), [Python](../examples/python/lib/quantile.py) and [Scala](../examples/scala/lib/Quantile.scala).

**Never take the average of percentiles.** In the test, one process answers 990 quick requests and another one 10 slow ones. The average of both percentiles says more than 50 ms. The true value for all requests is below 5 ms. Add the buckets first and then calculate.

---

## 8. Health checks

| Check           | Question                    | If "no"                        |
| --------------- | --------------------------- | ------------------------------ |
| `/health/live`  | Is the process stuck?       | The platform restarts it       |
| `/health/ready` | Can it answer requests now? | The platform sends no requests |

**The database does not belong into the first check.** If the database is away for a minute, a restart does not help. But the platform would restart all processes at once, and then all of them connect at the same moment.

Think also about the second check. If all processes say "not ready" because of one shared service, nobody answers at all, not even the paths that do not need this service. Check only what every request needs.

Give the check a time limit. A check that hangs is not an answer.

---

## 9. Then vs now

| Before | Now |
| --- | --- |
| The package `opentelemetry-instrumentation-fastapi` | Built in (0.142), with export on request (0.143) |
| `TestClient` is based on `httpx` or `requests` | `httpx2` with current versions of Starlette |
| `@app.on_event` in tests with `with TestClient` | The same `with` for the lifespan |
| `pytest-asyncio` | The plugin of AnyIO is already installed: `@pytest.mark.anyio` |

Do not use both ways of tracing together. Each request would then have two spans.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The restart that made it worse**

- **Naive assumption / failure mode:** The live check also asks the database, because a service without a database is useless.
- **Mechanism and observable signal:** The database is slow for a minute, all checks fail and the platform restarts all processes; they open their connections at the same moment, so the database becomes slower and the restarts go on.
- **Production practice and trade-off:** The live check only answers "ok", and the ready check asks the database with a time limit; a process that really hangs in the database code is then found later.

**Case 2: The number that was too large**

- **Naive assumption / failure mode:** The type `int` in the path is enough, because all tests with letters and negative numbers pass.
- **Mechanism and observable signal:** Python has numbers of any size but the column has 32 bits, so a request with 20 digits causes an error of the database and a 500; the alarm for errors rings whenever a robot tries addresses.
- **Production practice and trade-off:** Put the limit of the column into the type and test with random input; the limit must change together with the column.

## Expert and Niche Boundary Cases

- **Endless test — Trigger:** a test reads an endless stream with `ASGITransport`. **Observable signal:** the test hangs before the first line. **Blast radius:** the whole test run. **Decision/containment rule:** test streams with a real server. Proof: [`../examples/python/test_12_observability.py`](../examples/python/test_12_observability.py) › `"test_the_asgi_transport_collects_a_stream_and_a_server_does_not"`.
- **Not ready but alive — Trigger:** the database hangs and does not answer. **Observable signal:** 503 for the ready check after one second, 200 for the live check. **Blast radius:** no requests for this process, but no restart. **Decision/containment rule:** a time limit in each check. Proof: [`../examples/python/test_12_observability.py`](../examples/python/test_12_observability.py) › `"test_a_missing_database_makes_the_process_not_ready_but_alive"`.
- **Forgotten zero — Trigger:** a number that no example contains. **Observable signal:** status 500 and the smallest failing input in the test report. **Blast radius:** this path. **Decision/containment rule:** one test with random input for each path. Proof: [`../examples/python/test_12_observability.py`](../examples/python/test_12_observability.py) › `"test_random_input_finds_the_forgotten_case"`.

## Continuity

- **Previous module:** [Module 11: Structure, Settings and OpenAPI](11-structure-settings-and-openapi.md)
- **Next module:** [Module 13: Deployment and Performance](13-deployment-and-performance.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 12 of the ordered route.
- **Cross-track ownership:** optional reading: [python · Module 11](../../../languages/python/modules/11-testing-pytest-and-hypothesis.md) explains pytest and Hypothesis; [system-design · Module 11](../../../architecture/system-design/modules/11-reliability-slos-observability-and-dr.md) treats goals for reliability.

---

## Interview Drill

<details><summary>1. When is `TestClient` not enough?</summary>

For races, for clients that leave, for limits of the server and for the stop. These need a real server, and races also need a real database. See [§ 1](#1-which-test-answers-which-question).
</details>

<details><summary>2. How do you get a clean database for each test?</summary>

With an outer transaction that is rolled back. The commits of the application end only savepoints. See [§ 3](#3-a-clean-database-for-each-test).
</details>

<details><summary>3. Why not test with SQLite?</summary>

Types, locks and errors differ. A test can pass there and fail in production. See [§ 3](#3-a-clean-database-for-each-test).
</details>

<details><summary>4. How does the request id get into each log line?</summary>

A middleware sets a `ContextVar`, and the formatter reads it. The code that logs does not pass it. See [§ 5](#5-logs).
</details>

<details><summary>5. Why does a metric use `/share/{people}` and not the real path?</summary>

Each different path would be a new time series. Their number would grow without a limit. See [§ 6](#6-traces-and-metrics).
</details>

<details><summary>6. Two processes have a 95th percentile of 10 ms and 100 ms. What is the common one?</summary>

It cannot be calculated from these two numbers. You must add the buckets and then calculate. See [§ 7](#7-how-long-do-requests-take).
</details>

<details><summary>7. What is the difference between live and ready?</summary>

"Not live" leads to a restart, "not ready" only stops new requests. So shared services belong at most into the second one. See [§ 8](#8-health-checks).
</details>

<details><summary>8. What does a test with random input check if you do not know the right answer?</summary>

A rule that holds for every input, for example "never a 500" or "read returns what was written". See [§ 4](#4-random-input).
</details>
