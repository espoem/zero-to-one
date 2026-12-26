# Module 13 — Deployment and Performance

A service has to start, work behind a proxy, use its machine well and stop without cutting anybody. This module follows one process through its life. The last section lists what has changed in FastAPI over the years.

**After this module you can:**

- build a small image and choose the number of processes;
- calculate how many database connections you need;
- stop a process without failed requests, also with open streams;
- get the right client address and the right links behind a proxy;
- find out what makes a service slow before you change something.

**You need:** [Module 05](05-async-and-sync-boundaries.md), [Module 09](09-streaming-sse-and-websockets.md) and [Module 12](12-testing-and-observability.md).

---

## 1. An image

```dockerfile
FROM ghcr.io/astral-sh/uv:0.13.9 AS uv

FROM python:3.15.3-slim
COPY --from=uv /uv /usr/local/bin/uv
WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy

COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-cache

COPY lib lib
COPY apps apps

USER nobody
CMD [".venv/bin/python", "-m", "apps.deployed", "--host", "0.0.0.0", "--port", "8000"]
```

The complete file is [Dockerfile](../examples/python/Dockerfile). Each part has a reason:

- **Exact versions.** `uv.lock` and `--frozen` give the same packages in each build. FastAPI is still at version 0.x, and a new middle number may break something.
- **Packages before code.** The code changes often, the packages do not. So most builds use the finished layer.
- **`USER nobody`.** An attacker who gets into the process is not root.
- **`CMD` as a list.** With a plain text, a shell starts first. It may keep the stop signal for itself, and then the platform kills the process after its time limit.
- **`.dockerignore`.** It keeps `.env` and the local packages out of the image.

For a normal service, `fastapi run` or `uvicorn main:app` is enough. The example uses its own start for [§ 3](#3-a-stop-that-nobody-notices). `fastapi dev` is for your machine only: it reloads the code and is slower.

---

## 2. How many processes?

One process uses about one processor core for Python code, however many requests it has. More cores need more processes.

| Where                            | Setting                                       |
| -------------------------------- | --------------------------------------------- |
| Kubernetes or a similar platform | One process per container, several containers |
| One machine without a platform   | `uvicorn main:app --workers 4`                |

Start with one process per core and measure. If your endpoints wait a lot, fewer are enough.

**Each process has everything for itself:** memory, pools, caches, limits. This has consequences:

- A cache in memory has different content in each process.
- A limit in memory counts each process separately ([Module 08](08-errors-middleware-and-limits.md)).
- A loop in the lifespan runs once per process ([Module 10](10-background-work-and-jobs.md)).

**What has to leave the process?** With several processes or machines, the next request of a client can reach any of them:

| State | Where it belongs | If it stays in the process |
| :-- | :-- | :-- |
| Sign-in | A signed token or a session in the database ([Module 07](07-authentication-and-scopes.md)) | The client is signed out at random |
| Exact limits | A shared store such as Redis, changed in one step | Each process allows the full limit |
| Results that are expensive to compute | A shared cache with an expiry time | Each process computes them again, and after a change some processes still show the old result |
| Messages for open streams | A channel that all processes read ([Module 09](09-streaming-sse-and-websockets.md)) | Only the clients of one process get them |
| Uploaded files | Object storage | The next request does not find the file |
| Jobs | A table or a queue ([Module 10](10-background-work-and-jobs.md)) | A stop loses them |

A small cache in memory is still useful for data that seldom changes and may be a little old, for example the public keys of a sign-in service.

**A shared cache** adds a second copy of your data, so decide four things first:

- **The key** contains everything that changes the answer: the parameters, and also the user or tenant if the answer depends on them. A missing user id shows one person the data of another.
- **The expiry time** is the longest time that an old value may be shown. Always set one, even if you delete keys yourself.
- **Deleting** a key comes after the commit. Before it, another request can read the old row and store it again. A small gap remains, so keep the expiry time short.
- **A failure of the cache** should make the service slower and not stop it: use a short timeout and read from the database. Check that the database can carry this load.

Try an index and a better query first. They need no second copy.

**Connections.** The database needs a place for all of them:

```text
connections = processes · (pool_size + max_overflow) + job workers + migrations + people
```

Eight processes with the defaults of SQLAlchemy, 5 and 10, can open 120 connections. PostgreSQL allows 100 by default. During a release, old and new processes run together, so for a moment there can be up to twice as many.

---

## 3. A stop that nobody notices

Each release stops processes. This is the order for a good stop:

```mermaid
sequenceDiagram
    participant P as Platform
    participant S as Process
    participant C as Clients
    P->>S: SIGTERM
    S->>P: /health/ready answers 503
    S-->>C: streams end with "bye"
    Note over S: it still serves requests for some seconds
    S->>S: no new connections
    S->>S: the last requests end
    S->>S: end of the lifespan, pools are closed
```

- `--timeout-lame-duck 5`: the process still answers for five seconds. A load balancer needs this time to notice the change. Without it, some requests reach a closed port.
- `--timeout-graceful-shutdown 20`: after that time, the rest is cut. By default there is no limit, and one open stream keeps the process alive until the platform kills it.
- The platform must wait longer than both numbers together. Kubernetes waits 30 seconds by default.

**Streams need extra code.** The lifespan ends only after the last connection has closed. So a stream that waits for the end of the lifespan waits forever. The example takes the signal directly from the server:

```python
class Server(uvicorn.Server):
    def handle_exit(self, sig: int, frame: FrameType | None) -> None:
        asyncio.get_running_loop().call_soon_threadsafe(self.streams.stop)
        super().handle_exit(sig, frame)
```

`uvicorn --workers` uses its own `Server` class. So start this one with one process per container.

All streams then send a last event and end. The browser connects again after the time in `retry`. This time is longer than the lame duck time. Otherwise the browser may reach the old process, get a 503 and stop for good ([Module 09](09-streaming-sse-and-websockets.md#3-continue-after-a-lost-connection)). The rest of the time is random, so that not all clients come back at the same moment. The complete example is [deployed.py](../examples/python/apps/deployed.py).

A gate counts the streams:

<!-- algorithm: STOP lib=../examples/lib/13-drain-gate.ts#stop -->

```text
STOP(gate)
1   if gate is not open, return gate             // a second signal changes nothing
2   if gate.active = 0, return closed
3   return draining                              // the last LEAVE will close it
4   // invariant: closed means that nothing is running and nothing new can begin
```

`ENTER` refuses new work if the gate is not open. `LEAVE` closes the gate if it is draining and the last work has ended.

**Optimizations:** One number and one state are enough, and no list of streams is needed. Nobody has to ask again and again whether all work is done. The price is that each `ENTER` needs exactly one `LEAVE`, also after an error. A dependency with `yield` and `finally` guarantees that.

Implementation: [TypeScript](../examples/lib/13-drain-gate.ts), [Python](../examples/python/lib/drain_gate.py) and [Scala](../examples/scala/lib/DrainGate.scala). The [model](../examples/tla/13-drain-gate.tla.ts) lets the signal come at any moment.

---

## 4. Behind a proxy

A proxy takes care of HTTPS and passes requests on. The service then sees the address of the proxy and plain HTTP. The proxy adds the real values in headers: `X-Forwarded-For` and `X-Forwarded-Proto`.

Every client can send these headers too. So Uvicorn believes them only if the request comes from an address in `--forwarded-allow-ips`. The default is the same machine.

| Setting | Result for a client that sends `X-Forwarded-For: 6.6.6.6` |
| --- | --- |
| The address of the proxy is missing | The address of the proxy. All clients look the same, and links start with `http://`. |
| The address or network of the proxy | The real address of the client |
| `*` | **6.6.6.6**, the invented address |

With `*`, Uvicorn takes the first address of the list. If your proxy only adds to the list, the first one comes from the client. Then every limit per address is useless. Give the network of the proxy, or let the proxy replace the header.

**A prefix.** If the proxy removes `/shelf` from the path, start the server with `--root-path /shelf`. Then links and the documentation contain the prefix. The argument `FastAPI(root_path=…)` is deprecated since 0.146.

**Other settings of the proxy:** a size limit for bodies that fits `max_body_size`, no buffer for streams, and a time limit for idle connections that is longer than 15 seconds because of the pings.

---

## 5. What makes it slow?

Measure first. The order of the usual reasons is:

1. **The database.** Too many queries for one request ([Module 06](06-sqlalchemy-sessions-and-migrations.md#3-loading-related-rows)), a missing index, a full pool.
2. **A blocked event loop.** One `async def` with blocking code stops all requests of the process ([Module 05](05-async-and-sync-boundaries.md)).
3. **Large answers.** Creating and checking 10,000 objects takes time. Send pages.
4. **Python code.** Only now does it make sense to look at single functions.

The trace shows which part of a request takes the time ([Module 12](12-testing-and-observability.md)). For the fourth reason, use a profiler.

**A load test** answers "how many requests can one process handle?":

- Use data and a mix of requests like in production.
- Send requests at a fixed rate. A tool that waits for each answer before it sends the next request slows down together with the service and hides the problem.
- Raise the rate step by step. Look at the 95th percentile and not at the average.
- Run the tool on another machine.

**Things that cost nothing:** a return type, because Pydantic then writes the JSON in Rust (0.130); `uvloop` and `httptools`, which `fastapi[standard]` installs; compression in the proxy and not in Python.

A different framework helps only if the framework is the slow part. In most services, it takes a small part of a request.

---

## 6. Version history

FastAPI uses 0.x numbers. A new middle number may contain breaking changes, the last number only fixes. So fix the middle number, read the release notes, and update often in small steps.

| Version      | Date             | Change that matters in practice                         |
| ------------ | ---------------- | ------------------------------------------------------- |
| 0.95         | 2023-03          | `Annotated` for parameters and dependencies             |
| 0.100        | 2023-07          | Pydantic v2                                             |
| 0.106        | 2023-12          | Dependencies with `yield` close before the answer       |
| 0.111        | 2024-05          | The command `fastapi`                                   |
| 0.115        | 2024-09          | Pydantic models for query, header and cookie parameters |
| 0.118        | 2025-09          | Dependencies with `yield` close after the answer again  |
| 0.121        | 2025-11          | `scope="function"` and `scope="request"`                |
| 0.122        | 2025-11          | Security classes answer 401 instead of 403              |
| 0.126, 0.128 | 2025-12          | Pydantic v1 is no longer supported                      |
| 0.130        | 2026-02          | JSON is written by Pydantic in Rust                     |
| 0.132        | 2026-02          | A JSON body needs a JSON content type                   |
| 0.134, 0.135 | 2026-02, 2026-03 | Streams with `yield`, server-sent events                |
| 0.137        | 2026-06          | Included routers stay their own objects                 |
| 0.142        | 2026-09          | OpenTelemetry is built in                               |
| 0.144        | 2026-10          | Security classes work for WebSockets                    |
| 0.146        | 2026-10          | `FastAPI(root_path=…)` is deprecated                    |
| 0.164        | 2026-11          | `max_body_size`                                         |
| 0.166        | 2026-12          | Dependencies with `scope="lifespan"`                    |

**From an old version to today:**

1. Write tests for the paths that matter, and save `openapi.json`.
2. Update to 0.125, the last version before Pydantic v1 was dropped. Move the models to Pydantic v2 there.
3. Go on in steps. After each one, compare `openapi.json` ([Module 11](11-structure-settings-and-openapi.md#6-changes-that-break-clients)).
4. Look for clients that expect a 403 without a token or send JSON without a content type.

---

## 7. Then vs now

| Before | Now |
| --- | --- |
| Gunicorn with `uvicorn.workers.UvicornWorker` | `uvicorn --workers`, or one process per container; the module `uvicorn.workers` is deprecated |
| The image `tiangolo/uvicorn-gunicorn-fastapi` | Your own short Dockerfile |
| `ORJSONResponse` for speed | A return type; the class is deprecated since 0.131 |
| `sleep 5` before the stop | `--timeout-lame-duck 5` |
| HTTP/2 only in the proxy | Also in Uvicorn with `--http zttp --http2`, still experimental |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Errors at each release**

- **Naive assumption / failure mode:** The platform starts new processes before it stops the old ones, so a release cannot lose requests.
- **Mechanism and observable signal:** The old process closes its port at once, but the balancer sends requests to it for some more seconds; each release shows a short peak of 502 in the balancer and nothing in the log of the service.
- **Production practice and trade-off:** Answer 503 to the ready check and serve requests for some more seconds; each release takes a bit longer.

**Case 2: More processes, less speed**

- **Naive assumption / failure mode:** The service is slow, so the number of processes is raised from 4 to 16.
- **Mechanism and observable signal:** Each process has a pool of 15 connections, so the limit of the database is reached; the log shows "too many clients", and all other services with the same database fail too.
- **Production practice and trade-off:** Calculate the connections first, make the pools smaller or put a pooler such as PgBouncer in front; a pooler has its own rules, for example for prepared statements.

## Expert and Niche Boundary Cases

- **Invented address — Trigger:** `--forwarded-allow-ips="*"` behind a proxy that adds to the header. **Observable signal:** addresses in the log that change with each request of one client. **Blast radius:** all limits and blocks per address. **Decision/containment rule:** name the network of the proxy. Proof: [`../examples/python/test_13_deployment.py`](../examples/python/test_13_deployment.py) › `"test_only_a_trusted_neighbour_may_tell_the_address_of_the_client"`.
- **Stream without an end — Trigger:** a stop while a stream waits for events. **Observable signal:** the process ends only at the time limit, and the client gets a protocol error. **Blast radius:** all streams, and slow releases. **Decision/containment rule:** tell the streams about the signal. Proof: [`../examples/python/test_13_deployment.py`](../examples/python/test_13_deployment.py) › `"test_a_stream_that_does_not_listen_is_cut_at_the_time_limit"`.
- **Failed start — Trigger:** the database is missing at the start. **Observable signal:** exit code 3. **Blast radius:** only the new version, if the platform waits for the ready check. **Decision/containment rule:** fail early, and let the platform try again with growing pauses. Proof: [`../examples/python/test_13_deployment.py`](../examples/python/test_13_deployment.py) › `"test_a_failed_start_ends_the_process_with_an_error"`.

## Continuity

- **Previous module:** [Module 12: Testing and Observability](12-testing-and-observability.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 13 of the ordered route.
- **Cross-track ownership:** optional reading: [kubernetes · Module 04](../../kubernetes/modules/04-pods-and-workloads.md) explains how the platform starts, checks and stops a container.

---

## Interview Drill

<details><summary>1. How many processes do you start?</summary>

One per core as a start, or one per container with several containers. Then measure. Check the number of database connections first. See [§ 2](#2-how-many-processes).
</details>

<details><summary>2. What happens to a cache in memory if you start four processes?</summary>

Each has its own. They use four times the memory and can have different values. See [§ 2](#2-how-many-processes).
</details>

<details><summary>3. Describe a stop without failed requests.</summary>

The ready check says 503, the process still serves for some seconds, then it accepts nothing new, finishes its work and closes its resources. See [§ 3](#3-a-stop-that-nobody-notices).
</details>

<details><summary>4. Why can a stream not wait for the end of the lifespan?</summary>

The lifespan ends only after all connections are closed, and the stream is one of them. See [§ 3](#3-a-stop-that-nobody-notices).
</details>

<details><summary>5. Why is `--forwarded-allow-ips="*"` dangerous?</summary>

The service then believes an address that the client has invented. Limits per address no longer work. See [§ 4](#4-behind-a-proxy).
</details>

<details><summary>6. A service is slow. What do you do first?</summary>

Look at a trace to see where the time goes. Usually it is the database or a blocked event loop. See [§ 5](#5-what-makes-it-slow).
</details>

<details><summary>7. Why should a load test send requests at a fixed rate?</summary>

A tool that waits for each answer sends less when the service is slow. So it hides the queue that real users would see. See [§ 5](#5-what-makes-it-slow).
</details>

<details><summary>8. How do you update FastAPI safely?</summary>

Fix the middle number, read the notes, update in small steps and compare `openapi.json` after each. See [§ 6](#6-version-history).
</details>
