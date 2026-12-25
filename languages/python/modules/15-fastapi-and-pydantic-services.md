# Module 15: FastAPI, Pydantic & ASGI Service Architecture

FastAPI is a thin composition layer over three independent contracts: **ASGI** defines how the server invokes an application, **Starlette** supplies routing, middleware, requests, responses, WebSockets, and the test client, and **Pydantic v2** validates and serialises data at the API boundary. This module teaches the framework-specific mechanics that none of those dependencies owns on its own: declaration-order routing, dependency lifetime through `yield`, egress filtering through `response_model`, the sync/async execution boundary, and the limits of background tasks.

> [!NOTE]
> **Cross-Track Ownership.** Python's type system, data model, asyncio, testing, and packaging are owned by [`languages/python` Modules 03, 06, 09, 10, 11, and 13](../README.md). HTTP semantics, TLS, and gRPC belong to [`architecture/networking`](../../../architecture/networking/README.md). Authentication, authorization, CSRF, SSRF, and OWASP controls belong to [`architecture/security-identity`](../../../architecture/security-identity/README.md), while API contract design, idempotency, and pagination belong to [`architecture/system-design` Module 04](../../../architecture/system-design/modules/04-api-design-data-modeling-and-id-generation.md). The full treatment of FastAPI, Starlette and Pydantic services belongs to the standalone track [`technologies/fastapi`](../../../technologies/fastapi/README.md). This module is a short introduction for readers of the Python track.

> Verified against FastAPI `0.168.3`, Starlette `1.11.2`, Pydantic `2.14.4`, httpx2 `2.18.1`, python-multipart `0.0.37`, Uvicorn `0.58.0`, Python `3.15.3`, and uv `0.13.6` on 2026-12-20. Executable proofs live in [`examples/test_15_fastapi_and_pydantic_services.py`](../examples/test_15_fastapi_and_pydantic_services.py).

---

## 1. System Boundary and the ASGI Request Path

An ASGI 3.0 application is an async callable with the signature `async def app(scope, receive, send) -> None`. The server owns sockets and protocol parsing; FastAPI owns validation, dependency resolution, and handler dispatch; your code owns business logic and side effects. Keep that boundary explicit: a route handler should not terminate TLS, manage worker processes, or rely on an in-process list as durable state.

```mermaid
flowchart TD
  Life["Process lifespan: startup runs once before the first request, shutdown runs after the last"] -.-> Server
  Client["Client"] --> Server["ASGI server: Uvicorn"]
  Server --> Outer["Outermost user middleware (registered last)"]
  Outer --> Inner["Inner middleware (registered earlier)"]
  Inner --> Router["Starlette router: first matching route wins"]
  Router --> Resolve["Resolve dependency DAG + validate inputs: yield setup enters even when validation later fails"]
  Resolve --> Valid{"Input validation passes?"}
  Valid -->|"No"| E422["422 response: handler skipped#59; yield dependencies still close"]
  Valid -->|"Yes"| Handler["Path operation: async def on event loop or def in threadpool"]
  Handler --> Egress["response_model projection unless a Response object is returned directly"]
  Egress --> Out["Response sent outward through middleware, server, client"]
  Out --> After["BackgroundTasks run after response / streaming body exhausted"]
  After --> Teardown["yield dependency finally teardown"]
  E422 --> Teardown
  Teardown --> Done["Request scope closes"]
```

The numbered request path is:

1. The ASGI server decodes the HTTP request into an ASGI `scope` and `receive` channel and invokes the application.
2. Middleware wraps the application in reverse registration order: the last registered middleware is outermost and sees the request first and the response last (for example, CORS is often registered last so it wraps auth/logging middleware). The single-middleware test in §7 does not depend on relative order.
3. Starlette matches routes in declaration order. A path match is not a fall-through to a later route when validation of a matched path parameter fails.
4. FastAPI resolves the dependency graph and validates path, query, header, cookie, and body inputs into typed models in the same request-phase step. `yield` dependencies are entered during dependency resolution; if body validation then fails with `422`, the handler is skipped but already-opened `yield` dependencies still run their teardown. A dependency can therefore open a database session even for a malformed request.
5. The handler returns a value. Unless the handler returns a `Response` instance directly, a declared `response_model` validates and filters the value through that model before serialisation. A direct `Response` bypasses `response_model` and is sent exactly as constructed.
6. After the handler materialises the response, it is handed to the server and sent outward through middleware (for streaming responses the body is exhausted as part of sending). `BackgroundTasks` then run (for non-streaming responses), and `yield` dependency teardown runs last; the pinned order is handler -> response handed to server -> background tasks/stream exhaustion -> `yield` teardown. Process-scoped `lifespan` resources live outside individual requests and are not resolved by the per-request dependency DAG.

### 1.1 Cognitively Chunked Reading Path

Read this module in seven short passes; each pass answers one question and leaves one verification command you can run immediately.

Run from `languages/python/` with `mise exec -- uv run pytest examples/test_15_fastapi_and_pydantic_services.py -q`; individual passes can use `-k <test-name>`.

| Pass | Question | Section | Proof command / check |
| :-: | :-- | :-- | :-- |
| 1 | Where does a request enter and leave? | §1 | `mise exec -- uv run pytest examples/test_15_fastapi_and_pydantic_services.py -q` |
| 2 | How does Pydantic enforce input and output shapes? | §2 | `mise exec -- uv run pytest examples/test_15_fastapi_and_pydantic_services.py -k response_model` |
| 3 | Which route wins, and when does validation stop fall-through? | §3 | `mise exec -- uv run pytest examples/test_15_fastapi_and_pydantic_services.py -k route_precedence` |
| 4 | When do dependencies open and close resources? | §4 | `mise exec -- uv run pytest examples/test_15_fastapi_and_pydantic_services.py -k yield_dependency` |
| 5 | When does code run on the event loop versus a worker thread? | §5 | `mise exec -- uv run pytest examples/test_15_fastapi_and_pydantic_services.py -k sync_and_async` |
| 6 | Where do middleware, CORS, uploads, streams, WebSockets, and background tasks fit? | §6 | `mise exec -- uv run pytest examples/test_15_fastapi_and_pydantic_services.py -k "middleware or cors or upload or stream or websocket or background"` |
| 7 | How do typed tests and static checks close the loop? | §7 | `mise exec -- uv run pytest examples/test_15_fastapi_and_pydantic_services.py -q && mise exec -- uv run mypy examples/test_15_fastapi_and_pydantic_services.py` |

### 1.2 Formal Terms Used in This Module

- **Application boundary**: the pair `(ASGI application, OpenAPI contract)` that defines accepted inputs, observable outputs, status codes, and side effects.
- **Validation totality**: for every raw input `x`, either `x` validates into a typed model satisfying every declared `Field` constraint and the handler runs, or the framework rejects `x` with HTTP `422` and the handler does not run. Rejection does not undo dependency setup: already-resolved `yield` dependencies still execute teardown.
- **Egress projection**: for a handler return value `v` that is not a `Response` instance and a declared `response_model=M`, the serialised response contains only fields declared by `M`: `keys(serialize(v)) ⊆ fields(M)`. Returning a `Response` object directly bypasses projection.
- **Dependency DAG**: the directed acyclic graph of dependencies resolved before a request handler; each dependency key is cached per request unless `use_cache=False`.
- **Lifecycle bracket**: setup code before a `yield` dependency runs during dependency resolution before the handler, and teardown code in `finally` runs after the response body/background work completes, including when the handler raises or validation returns `422`.

---

## 2. Pydantic v2 as an Input and Output Contract

Pydantic models are runtime validation boundaries, not documentation decorations. Declare constraints with `Field`, configuration with `model_config = ConfigDict(...)`, and custom checks with `@field_validator`; never mix the removed v1 `Config` inner class or `@validator` style into new code.

```python
from typing import Any

from fastapi import FastAPI
from pydantic import BaseModel, ConfigDict, Field, field_validator


class UserIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=20)
    age: int = Field(ge=0, le=120)
    password: str = Field(min_length=8)

    @field_validator("name")
    @classmethod
    def name_is_letters(cls, value: str) -> str:
        if not value.isalpha():
            raise ValueError("name must contain letters only")
        return value


class UserOut(BaseModel):
    id: int
    name: str
    age: int


app = FastAPI()


@app.post("/users", response_model=UserOut, status_code=201)
def create_user(payload: UserIn) -> dict[str, Any]:
    # The response_model below projects this dict to UserOut, dropping password.
    return {"id": 1, "name": payload.name, "age": payload.age, "password": payload.password}
```

### 2.1 Invariant I1: Egress Filter Totality

For every handler return value `v` that is not a `Response` instance and declared `response_model=M`, the response serialises only declared fields of `M`. The framework catches accidental over-posting such as returning a full ORM object that includes `password_hash` or internal flags. The proof is constructive: FastAPI passes the return value through `M` validation and serialisation before emitting JSON, so any field not declared by `M` is excluded from the output schema. **Exception:** returning a `Response` object directly (for example `JSONResponse({"password": ...})`) bypasses `response_model` and validation entirely; the test suite proves both the filtered path and this bypass. The negative tests also prove that a handler without `response_model` that returns the same dict leaks `password`, and that `password` is absent from the `UserOut` OpenAPI schema.

<!-- algorithm: PROJECT_RESPONSE lib=../examples/lib/asgi_boundary.py#project_response -->

```text
PROJECT_RESPONSE(handler_value, response_model)
1  if handler_value is a Response instance
2      // invariant: a directly constructed Response bypasses egress projection unchanged
3      return handler_value
4  if response_model declares fields M
5      // invariant: every key in the serialized mapping is a member of M
6      return {key: value for key, value in handler_value if key ∈ M}
7  // invariant: without response_model no projection is applied; caller owns shape
8  return copy(handler_value)
```

**Complexity:** $O(K)$ time and $O(K)$ space for $K$ returned mapping keys, or $O(1)$ for a direct `Response` bypass.

**Optimizations:** Projection is a single field-mask pass over the serialized mapping; returning a direct `Response` skips validation entirely; the trade-off is that bypassing the model improves streaming/latency but places the full egress-field safety burden on the handler. The pure helper lives in [examples/lib/asgi_boundary.py](../examples/lib/asgi_boundary.py).

### 2.2 Invariant I2: Validation Precedes Handler

For every request body `x`, if `x` violates a declared constraint, the handler does not execute. The test suite exercises single-fault invalid payloads (empty name, non-letter name, negative age, over-limit age, short password) and asserts both HTTP `422` and a zero handler counter; a separate test records that `yield` dependencies still open and close on `422`. Use `response_model` on every public route unless you intentionally return a raw `Response` or stream bytes, and never return a hand-built `Response` with unprojected internal fields.

### 2.3 TypeScript Client Boundary

A typed client should model the same egress contract, not a database row. This small TypeScript snippet is **illustrative and unchecked in this Python track** (no TypeScript toolchain is pinned here); it mirrors `UserOut` and shows the boundary check, while in production you generate the client from `/openapi.json` or verify it in a TypeScript track.

```ts
export type UserOut = {
  id: number;
  name: string;
  age: number;
};

export function parseUserOut(raw: unknown): UserOut {
  if (typeof raw !== 'object' || raw === null) throw new Error('not an object');
  const value = raw as Record<string, unknown>;
  if (
    typeof value.id !== 'number' ||
    typeof value.name !== 'string' ||
    typeof value.age !== 'number'
  ) {
    throw new Error('response does not match UserOut');
  }
  return { id: value.id, name: value.name, age: value.age };
}
```

---

## 3. Routing, Precedence, and Status Codes

Starlette checks routes in declaration order. Declare the specific route before the parameterised route, and remember that a matched path parameter is validated rather than skipped: if `/items/{item_id}` is declared first with `item_id: int`, a request to `/items/special` matches that route and fails integer validation with `422`; it never falls through to a later `/items/special` route.

```mermaid
flowchart TD
  subgraph Good["Correct order: literal route declared first"]
    GReq["GET /items/special"] --> G1["Matches /items/special first"] --> GH["Special handler returns 200"]
  end
  subgraph Buggy["Buggy order: parameterised route declared first"]
    BReq["GET /items/special"] --> B1["Matches /items/{item_id} first"] --> B2{"Does 'special' parse as int?"} -->|"No"| B422["422 validation error, no fall-through to later route"]
  end
```

Use `APIRouter` with a prefix and tags for module boundaries, declare explicit `status_code` values (`201` for creation, `204` for deletion, `202` for accepted asynchronous work), and return an RFC 9457-style error body through exception handlers rather than ad hoc dictionaries. The canonical HTTP semantics of safe and idempotent methods are owned by `architecture/networking`; this module only wires the framework realisation.

```python
from fastapi import APIRouter, status
from pydantic import BaseModel, ConfigDict, Field

router = APIRouter(prefix="/v1/orders", tags=["orders"])


class OrderIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    sku: str = Field(min_length=1)
    quantity: int = Field(ge=1)


@router.post("", status_code=status.HTTP_201_CREATED)
def create_order(payload: OrderIn) -> dict[str, object]:
    return {
        "id": "ord_123",
        "status": "pending",
        "sku": payload.sku,
        "quantity": payload.quantity,
    }
```

### 3.1 Pseudocode for Route Resolution

<!-- algorithm: RESOLVE_ROUTE lib=../examples/lib/asgi_boundary.py#resolve_route -->

```text
RESOLVE_ROUTE(routes, request)
1  path_matched ← false
2  for route in routes in declaration order
3      if route.pattern shape does not match request.path
4          continue
5      path_matched ← true
6      if route.method ≠ request.method
7          continue
8      // invariant: once a path shape matches, conversion failure returns 422 and never falls through to a later route
9      try
10         path_params ← convert every {name} segment with its declared converter
11     except (TypeError, ValueError)
12         return 422
13     return 200, route.handler, path_params
14 return 405 if path_matched else 404
```

**Complexity:** $O(R \cdot S)$ segment comparisons for $R$ routes and path depth $S$; matching is linear in declaration order and allocation-free until a route shape matches.

**Optimizations:** Checking shape before converters avoids work on unrelated routes, and returning immediately on validation failure preserves declaration-order semantics instead of backtracking; the trade-off is that a broad parameterised route declared before a literal route shadows it and converts a valid-looking path into a 422. The pure matcher lives in [examples/lib/asgi_boundary.py](../examples/lib/asgi_boundary.py).

---

## 4. Dependency Injection and Resource Lifetime

Use `Annotated[T, Depends(dependency)]` for typed dependencies. A generator dependency with `yield` is a lifecycle bracket: setup before `yield` runs during dependency resolution before the handler, and teardown in `finally` runs after the response body/background work completes, including when the handler raises an exception and when validation fails with `422`. In the pinned stack the deterministic order is handler -> `BackgroundTasks` / streaming exhaustion -> `yield` teardown; a database session injected by `yield` is therefore still open inside a background task and closed only afterward. Two parameters sharing the same dependency within one request receive the same object unless one uses `use_cache=False`. Override dependencies with `app.dependency_overrides` in tests and clear the override map in a `finally` block so tests stay isolated.

```python
from collections.abc import Iterator
from typing import Annotated, Any

from fastapi import Depends, FastAPI

app = FastAPI()
state = {"opens": 0, "closes": 0}


class Session:
    def __init__(self, ident: int) -> None:
        self.ident = ident


def get_session() -> Iterator[Session]:
    state["opens"] += 1
    session = Session(state["opens"])
    try:
        yield session
    finally:
        state["closes"] += 1


@app.get("/cached")
def cached(
    first: Annotated[Session, Depends(get_session)],
    second: Annotated[Session, Depends(get_session)],
) -> dict[str, Any]:
    return {"same_object": first is second}
```

### 4.1 Invariant I3: Dependency Lifecycle Bracket

For every request using a yield dependency `D`, if setup completes, teardown runs exactly once after the response is produced and after background tasks/streaming exhaust, and after the request `opens(D) == closes(D)` — including when validation returns `422` or the handler raises. If two consumers depend on `D` in the same request and `use_cache=True`, they receive the same object. The suite asserts identical object identity for cached resolution, distinct objects for `use_cache=False`, balanced counters after success, HTTP error, `422`, and a background-task request, and the deterministic order handler -> background task -> teardown. Teardown is request-scoped cleanup; code that must outlive it belongs in a durable queue outside the request lifetime.

```mermaid
sequenceDiagram
    participant App as ASGI application lifespan
    participant Req as Request scope
    participant Dep as Yield dependency
    participant H as Handler
    Note over App: Startup once before first request
    App->>Req: enter request 1
    Req->>Dep: setup before yield (also on routes that later return 422)
    alt Handler succeeds
        Dep->>H: inject value
        H-->>Dep: response value produced
        Dep->>Dep: BackgroundTasks run after response / stream exhausted
    else Handler raises or validation fails
        Note over H,Dep: handler skipped on 422#59; exception propagates on handler failure
    end
    Dep->>Dep: finally teardown once
    Dep-->>Req: closes = opens
    Req-->>App: request 1 complete
    App->>Req: enter request 2 (same lifespan)
    Note over App: Shutdown once after last request
```

### 4.2 Application Lifespan

Use the `lifespan` async context manager for resources shared across requests (connection pools, an HTTP client, an ML model). The lifespan starts when the test client enters `with TestClient(app) as client:` and stops when the block exits. Do not use the removed `@app.on_event("startup")` / `@app.on_event("shutdown")` pattern in new code.

---

## 5. Sync and Async Execution Boundaries

The event loop is single-threaded per process. An `async def` handler runs on that loop: it must await non-blocking I/O, otherwise a blocking call stalls every concurrent request on that worker. A plain `def` handler is run by Starlette in a worker thread, which is the right default when the handler calls a synchronous database driver or CPU-light blocking library. The test suite proves the boundary by asserting `asyncio.get_running_loop()` succeeds inside `async def` and fails inside `def`.

| Endpoint style | Runs on | Best for | Failure mode |
| :-- | :-- | :-- | :-- |
| `async def` | Event loop | `await`-based drivers, async HTTP clients, streaming | A blocking call freezes all concurrent requests on the loop |
| `def` | Worker threadpool | Synchronous ORM/driver, local file I/O, blocking SDK | Pool exhaustion; the default thread limit is shared with sync dependencies |
| Blocking call inside async route | Event loop if called directly | Never as a shortcut | Use `await asyncio.to_thread(blocking_fn, ...)` or an async library |

```mermaid
sequenceDiagram
    participant Client
    participant EL as Event loop
    participant Workers as AnyIO worker threadpool (bounded)
    participant DB as Database
    Note over Client,DB: Case 1 — async def awaits non-blocking I/O
    Client->>EL: GET /async-report
    EL->>DB: await async_query()
    Note over EL: Event loop stays free for other requests
    DB-->>EL: rows
    EL-->>Client: 200 OK
    Note over Client,DB: Case 2 — def runs in the bounded worker threadpool
    Client->>EL: GET /sync-report
    EL->>Workers: dispatch def handler
    Workers->>DB: blocking_query()
    Note over EL: Event loop stays free while the worker blocks
    DB-->>Workers: rows
    Workers-->>EL: result
    EL-->>Client: 200 OK
    Note over Client,DB: Case 3 — anti-pattern, blocking call inside async def
    Client->>EL: GET /blocking-async
    EL->>EL: synchronous DB call blocks the event loop
    Note over EL: All concurrent requests on this worker freeze
    EL-->>Client: delayed response
```

### 5.1 Invariant I4: No Blocking Work on the Event Loop

For every `async def` handler, all operations that can block for unbounded time (synchronous disk, CPU-heavy loops, blocking network calls) are either moved to `await asyncio.to_thread(...)`, replaced by an async client, or explicitly accepted as bounded CPU work. The deterministic test checks the thread boundary rather than flaky wall-clock timings; production diagnosis uses event-loop lag or latency metrics from the observability track.

---

## 6. Middleware, Security, Uploads, and Background Work

### 6.1 Middleware Onion and CORS

Middleware runs around every request and response. Register request-ID or logging middleware near the outside, and keep authentication and authorization in dependencies so route-level policy stays visible beside the handler. CORS theory and browser cookie rules belong to `architecture/security-identity`; two implementation rules are load-bearing here: never combine `allow_origins=["*"]` with `allow_credentials=True` — on the pinned Starlette `1.11.2` the middleware reflects an arbitrary request `Origin` (for example `https://evil.example`) with `Access-Control-Allow-Credentials: true`, so browsers accept credentialed cross-origin reads from any site instead of rejecting them — and do not trust `X-Forwarded-*` headers unless a trusted reverse proxy overwrites them and the server is configured for proxy headers. Configure an explicit origin allowlist and test the headers.

### 6.2 Authentication and Authorization Wiring

FastAPI should only wire a verified identity into typed dependencies. Password hashing, OAuth 2.1/PKCE, OIDC token validation, JWT algorithms, and RBAC/ABAC decisions are owned by `architecture/security-identity`; use its ASGI proof as the reference for production auth rather than the older `passlib`/`python-jose` snippets common in tutorials. That proof pins FastAPI `0.165.0`; this module is verified against `0.168.3`, so check its version-specific CORS and routing details when porting snippets upward. A dependency such as `get_current_user` returns a verified principal; a second dependency enforces resource-scoped authorization and raises `403` when the principal lacks permission. Authentication answers "who are you"; authorization answers "may this principal perform this action on this resource?".

### 6.3 Uploads, Streaming, and WebSockets

- **Uploads**: `UploadFile` requires `python-multipart` to be installed (pinned here at `0.0.37`; importing/defining an upload route otherwise raises at decoration time). It is a `SpooledTemporaryFile`; small uploads stay in memory and larger ones roll to a disk-backed temporary file, with synchronous writes running in a threadpool. Do not call `await file.read()` on an unbounded upload; stream in chunks with `await file.read(size)`, enforce a maximum size, and validate content type and content before storage.
- **Streaming responses**: `StreamingResponse` keeps the connection open after the normal request/response phase, so your own timeout, cancellation, and backpressure policy are mandatory.
- **WebSockets**: authenticate and check origin during the handshake, bound per-connection queues, and handle slow consumers explicitly. Durable jobs belong in a queue or workflow engine, not in a long-lived in-process WebSocket connection.

### 6.4 BackgroundTasks Are Best-Effort Only

`BackgroundTasks.add_task(...)` runs after the response in the same worker process and **before** `yield` dependency teardown on the pinned stack, so an injected session is still open while the task runs; it is still lost on crash or restart, has no retry, and has no durable acknowledgement. Use it only for best-effort side effects such as emitting a log or warming a cache; use a durable queue or workflow when the work must survive failure. This is a system boundary, not a performance detail.

```mermaid
sequenceDiagram
    participant C as Client
    participant A as FastAPI app
    participant T as Same-process background task
    C->>A: POST /orders
    A->>A: resolve deps, validate, run handler
    A-->>C: 201 Created response handed to server
    A->>T: run after response, before yield teardown (best effort)
    T-->>A: background task completes
    A->>A: yield dependency finally teardown
    Note over A,T: Same worker process — crash or restart loses work#59; no retry or durability guarantee
```

---

## 7. Testing, OpenAPI, and Deployment Realisation

Test the ASGI app hermetically with `TestClient`. Use `with TestClient(app) as client:` when the app has a lifespan, override external dependencies through `dependency_overrides`, and clear the override map in `finally`. The companion suite combines deterministic assertions with Hypothesis property tests for validation totality and egress projection.

```python
from fastapi.testclient import TestClient
from fastapi import FastAPI, Depends
from typing import Annotated


def get_tenant() -> str:
    return "prod-tenant"


app = FastAPI()


@app.get("/tenant")
def tenant(value: Annotated[str, Depends(get_tenant)]) -> dict[str, str]:
    return {"tenant": value}


def test_override() -> None:
    client = TestClient(app)
    app.dependency_overrides[get_tenant] = lambda: "test-tenant"
    try:
        assert client.get("/tenant").json() == {"tenant": "test-tenant"}
    finally:
        app.dependency_overrides.clear()
```

FastAPI derives the OpenAPI document from route metadata, Pydantic schemas, and `response_model`. Treat `/openapi.json` as a testable contract: assert that sensitive fields are absent from public schemas, then generate or check the TypeScript client against the same schema. For deployment, keep the packaging and signal-handling rules in `Module 13` and let `architecture/system-design` own scaling, queues, and observability; this module only fixes the ASGI boundary: one Uvicorn process per worker (Uvicorn `0.58.0` is pinned), an explicit proxy trust policy, and health endpoints that do not execute expensive dependency graphs.

---

## 8. Failure Modes and Counterexamples

| Mistake | Symptom | Correct boundary |
| :-- | :-- | :-- |
| No `response_model` on an entity route | `password`, internal flags, or future columns leak | Declare an egress model and assert its OpenAPI schema |
| Returning a hand-built `Response` on a projected route | `response_model` is bypassed and extra fields leak | Return data matching the model, or project explicitly before constructing `Response` |
| `async def` around a blocking DB driver | One slow query stalls every request on the worker | Use a `def` handler, async driver, or `asyncio.to_thread` |
| Yield dependency without `try/finally` | Connection leaks when the handler raises or returns `422` | Always release in `finally` |
| Generic route declared before a literal route | Literal path is shadowed or returns `422` | Declare specific routes first |
| `allow_origins=["*"]` with credentials | Starlette reflects any `Origin` with credentials allowed; browser accepts any-origin credentialed reads | Explicit origin allowlist plus CORS header test |
| Defining an `UploadFile` route without `python-multipart` | `RuntimeError` at route decoration | Pin `python-multipart` and test the upload |
| `BackgroundTasks` for payments or email | Lost work after restart | Durable queue or workflow with idempotent consumer |
| `await file.read()` on upload | Memory spike or disk exhaustion | Chunked stream with size and type limits |
| Overrides not cleared after a test | Later tests see a fake dependency | `try/finally` around the override map |

---

## 9. Then vs Now (FastAPI 0.165–0.168, Starlette 1.x, Pydantic v1 → v2)

| Topic | Older practice | Current practice in this track | Applies to / verified range | Why it changed |
| :-- | :-- | :-- | :-- | :-- |
| Model configuration | Inner `class Config` | `model_config = ConfigDict(...)` | Pydantic 1.x → 2.14.4 | Pydantic v2 unifies configuration and validation behaviour |
| Custom validators | `@validator` | `@field_validator` with explicit mode | Pydantic 1.x → 2.14.4 | v2 validator hooks distinguish pre/post validation |
| Serialisation | `.dict()` / `.json()` | `.model_dump()` / `.model_dump_json()` | Pydantic 1.x → 2.14.4 | Clear separation of Python and JSON modes |
| Typing syntax | `Optional[T]` / `List[T]` imports | PEP 604 `T \| None`, built-in generics, `Annotated` | Python 3.10+ / 3.15.3 | Python 3.10+ and 3.15 baseline |
| Lifecycle hooks | `@app.on_event("startup")` / `"shutdown"` | `lifespan` async context manager | FastAPI 0.93+ → 0.168.3 | One teardown path, testable with `with TestClient(app)` |
| Dependency declaration | Default argument `dep=Depends(...)` | `Annotated[T, Depends(...)]` | FastAPI 0.95+ → 0.168.3 | Keeps type hints readable and avoids default-argument conflicts |
| Auth ingredients in tutorials | `passlib` + `python-jose` + wildcard CORS | Project-owned `security-identity` proofs with current cryptography/JWT rules | Security-identity proof pins FastAPI 0.165.0; this module 0.168.3 | Legacy examples lag current maintenance and security guidance |
| Deployment | "Gunicorn + UvicornWorker" copied from old posts | Verify the current Uvicorn/FastAPI deployment guide for your chosen process manager | Uvicorn 0.58.0; FastAPI 0.168.3 | Worker recipes change across releases; treat deployment topology as versioned documentation |

### 9.1 Version History Relevant to This Module

| Component | Verified pin / range | Notes for migration |
| :-- | :-- | :-- |
| FastAPI | `0.165.0` (security-identity proof) → `0.168.3` (this module) | Routing, dependency lifetime, `TestClient`, and CORS behaviour must be re-tested when moving between these pins; the suite pins `0.168.3`. |
| Starlette | `1.11.2` | CORS wildcard-with-credentials reflects arbitrary origins; custom `Response` bypasses `response_model` through FastAPI, not Starlette. |
| Pydantic | `1.x` legacy → `2.14.4` | v1 `Config`/`@validator`/`.dict()` are replaced by v2 `ConfigDict`/`@field_validator`/`.model_dump()`. |
| python-multipart | `0.0.37` | Required to define `UploadFile`/form routes; omission fails at decoration time. |
| Uvicorn | `0.58.0` | ASGI server used by the deployment boundary; process-manager recipes are versioned documentation, not frozen facts. |

The table records only pins verified in this repository's lockfile and proofs; consult each project's release notes before moving beyond these versions.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Pydantic lax coercion accepts wrong JSON types**

- **Naive assumption / failure mode:** A request model declaring `age: int` is assumed to reject non-integer JSON values such as `"36"` or `true`, leaving business logic the same type it named.
- **Mechanism and observable signal:** Pydantic v2's default lax mode coerces numeric strings and booleans into integers, so `"36"` becomes `36` and `true` becomes `1`; the observable signal is a request that passes validation with a value the client did not send in the declared JSON type and later corrupts arithmetic or authorization checks.
- **Production practice and trade-off:** Use strict validation (`ConfigDict(strict=True)` or strict field types) at JSON API boundaries, and opt into lax coercion only for trusted form or query inputs; the trade-off is rejecting clients that relied on implicit string-to-number coercion.

**Case 2: `TestClient` without its context manager skips lifespan**

- **Naive assumption / failure mode:** A test constructs `TestClient(app)` and sends requests, assuming the application's `lifespan` startup and shutdown events run as they would under Uvicorn.
- **Mechanism and observable signal:** Lifespan runs only when the test client enters its context manager; without `with TestClient(app) as client:`, startup pools and state are never initialized and shutdown cleanup never runs; the observable signal is empty startup event lists, missing pooled resources, or tests that pass only because a dependency was never exercised.
- **Production practice and trade-off:** Always use the context-manager form for apps with lifespan state and assert startup/shutdown event ordering explicitly; the trade-off is slightly more verbose test code in exchange for tests that exercise the real lifecycle.

**Case 3: Middleware order hides CORS headers on auth failures**

- **Naive assumption / failure mode:** Adding CORS middleware before an authentication middleware is assumed to always attach CORS headers, regardless of which layer rejects the request.
- **Mechanism and observable signal:** Middleware registered later wraps earlier middleware, so if authentication is added after CORS it becomes outermost and can return a 401 before CORS observes the response; the observable signal is a browser reporting a CORS error instead of the real 401 status because the error response lacks `Access-Control-Allow-Origin`.
- **Production practice and trade-off:** Register CORS last so it is outermost and test headers on both success and rejection responses, or handle CORS headers in one consistently ordered edge layer; the trade-off is explicit ordering knowledge coupling middleware configuration to request flow.

## Expert and Niche Boundary Cases

- **`UploadFile.filename` is attacker-controlled — Trigger:** A handler builds a storage path directly from `file.filename` before saving an uploaded file. **Observable signal:** A filename containing `..` segments or absolute path components writes outside the intended upload directory when resolved naively. **Blast radius:** Arbitrary file overwrite or disclosure on the server filesystem. **Decision/containment rule:** Never use client filenames as paths; generate server-side identifiers and keep only a sanitized display name in metadata, validating content type and size separately. Proof: non-executable — the pytest suite uploads a fixed `note.txt` filename (`test_upload_file_requires_multipart_and_streams_in_chunks`) but has no traversal or absolute-path `UploadFile.filename` storage test; see [§6.3](#63-uploads-streaming-and-websockets).
- **Background task failure after the response is committed — Trigger:** A `BackgroundTasks` callable raises an exception after the handler has produced the response. **Observable signal:** The client may already receive or observe the successful status, while the failure appears as a server log, a raised exception in a test client with re-raise enabled, or an unhandled task error rather than a changed HTTP status. **Blast radius:** Side effects that callers assume succeeded because the HTTP response was 2xx. **Decision/containment rule:** Wrap best-effort background work in its own error handling and telemetry, and move work that must be acknowledged or retried to a durable queue with idempotent consumers. Proof: non-executable — the pytest suite verifies successful `BackgroundTasks` execution ordering (`test_yield_dependency_ordering_background_and_streaming`) but has no post-response background failure test; see [§6.4](#64-backgroundtasks-are-best-effort-only).
- **Custom error bodies drift from the generated OpenAPI schema — Trigger:** An exception handler returns an RFC 9457-style error envelope while route declarations leave FastAPI's default validation error schema documented. **Observable signal:** `/openapi.json` still describes the default validation-error shape for 422 responses, so generated clients parse error fields that the handler never emits. **Blast radius:** Client error handling and contract tests that trust the published schema instead of probing responses. **Decision/containment rule:** Declare custom error response models on routes or customize the OpenAPI schema and assert the published contract in tests. Proof: non-executable — the pytest suite checks `response_model` OpenAPI property filtering (`test_response_model_is_a_total_egress_filter_and_validation_precedes_handler`) but has no custom error-handler schema drift test; see [§3](#3-routing-precedence-and-status-codes).

## Continuity

- **Previous module:** [Module 14: Then vs Now, Version History & Capstone](14-then-vs-now-version-history-and-capstone.md) synthesized runtime and concurrency evolution; this module applies those foundations to a typed ASGI service boundary.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — this is stop 15 of 15 on the ordered route, covering the ASGI request path, Pydantic contracts, routing, dependency lifetimes, sync/async boundaries, middleware, tests, and version migration.
- **Cross-track ownership:** [architecture/networking · Module 10 §1: Specification Architecture: Semantics vs. Wire Framing](../../../architecture/networking/modules/10-http-1-1-and-http-2.md#1-specification-architecture-semantics-vs-wire-framing) owns HTTP semantics and wire framing; [architecture/security-identity · Module 05 §5: Cross-Origin Resource Sharing (CORS) Demystified](../../../architecture/security-identity/modules/05-sessions-cookies-and-browser-security.md#5-cross-origin-resource-sharing-cors-demystified) owns CORS and browser security theory; [architecture/system-design · Module 04 §1.3: API Error Contracts and Retry Semantics](../../../architecture/system-design/modules/04-api-design-data-modeling-and-id-generation.md#13-api-error-contracts-and-retry-semantics) owns API contract and error-envelope design.

---

## Interview Drill

<details><summary>1. Why does `response_model` matter for security even if you already have a Pydantic input model?</summary>

Input validation protects the request boundary; `response_model` protects the egress boundary. A handler can accidentally return an ORM row or dict containing `password_hash`, internal flags, or future columns. With `response_model`, FastAPI validates and filters a returned data value through the declared model, so only declared fields are serialisable. The exception is returning a `Response` instance directly (`JSONResponse`, `StreamingResponse`, ...): FastAPI trusts it and bypasses projection, as the suite proves. The tests also show that removing `response_model` leaks `password`, while `password` is absent from the `UserOut` OpenAPI schema.

</details>

<details><summary>2. Why can a `GET /items/special` request return `422` instead of reaching the special handler?</summary>

Starlette resolves routes in declaration order and does not backtrack after a path pattern matches. If `/items/{item_id}` with `item_id: int` is declared first, `/items/special` matches that pattern, then validation of `item_id` fails because `"special"` is not an integer, producing `422`. Declare literal routes before parameterised routes and test both positive and negative paths.

</details>

<details><summary>3. What is the lifetime guarantee of a `yield` dependency, and why is `try/finally` mandatory?</summary>

Setup before `yield` runs during dependency resolution before the handler, including on requests that later fail body validation with `422`; the handler is skipped on `422`, but already-opened `yield` dependencies still close. On success, the pinned order is handler -> `BackgroundTasks` / streaming body exhaustion -> `yield` teardown. Without `try/finally`, an exception in the handler can bypass cleanup and leak a connection or lock. With `finally`, teardown runs exactly once on success, handler failure, and `422`. In one request, two parameters reusing the same dependency receive the same object when `use_cache=True`; `use_cache=False` creates distinct objects.

</details>

<details><summary>4. Should every FastAPI endpoint be `async def`? Justify the answer with the execution model.</summary>

No. `async def` endpoints run on the single event loop and must never perform blocking work, otherwise all concurrent requests on that worker stall. Plain `def` endpoints are executed in a worker threadpool, which is appropriate for synchronous database drivers or blocking SDKs. Use `async def` with async clients and `await asyncio.to_thread(...)` for unavoidable blocking calls; the test proves the loop/thread boundary by checking whether `asyncio.get_running_loop()` exists inside each handler.

</details>

<details><summary>5. What is the difference between an API gateway and application-level FastAPI middleware or dependencies?</summary>

An API gateway is an edge component that routes traffic, terminates TLS, enforces coarse rate limits, and authenticates requests before they reach services. FastAPI middleware wraps every request inside one service for cross-cutting concerns such as request IDs, logging, or security headers; dependencies express per-route identity and authorization policy. Authentication and authorization decisions must still be enforced at the service boundary because gateways can be misconfigured or bypassed, and authorization is resource-scoped.

</details>

<details><summary>6. When is `BackgroundTasks` safe, and when must you use a queue?</summary>

`BackgroundTasks` runs only after the response in the same process and has no durability, retry, or acknowledgement guarantee. It is safe only for best-effort side effects such as emitting a metric or warming a cache. For payments, email delivery, report generation, or anything that must survive process crashes, enqueue a durable job and make the consumer idempotent; the system-design queue/outbox modules own that contract.

</details>

<details><summary>7. How do you test an app with a lifespan and external dependencies without network calls?</summary>

Enter `with TestClient(app) as client:` so the lifespan starts before the first request and shuts down when the block exits. Override external dependencies using `app.dependency_overrides`, clear the override map in a `finally` block, and assert the startup/shutdown event sequence. For async clients, inject a mock transport or a fake session; the test suite's lifespan test asserts `startup` is visible inside the app and `shutdown` runs after the context exits.

</details>

<details><summary>8. Why is `allow_origins=["*"]` with `allow_credentials=True` a broken CORS configuration?</summary>

On the pinned Starlette `1.11.2`, `CORSMiddleware` with `allow_origins=["*"]` and `allow_credentials=True` does **not** emit `*`; it reflects the request `Origin` (for example `https://evil.example`) with `Access-Control-Allow-Credentials: true`, so browsers accept credentialed reads from any site. That is worse than a rejection. Configure an explicit origin allowlist, assert the `Access-Control-Allow-Origin` header in a `TestClient` test, keep `SameSite` and CSRF defenses aligned with the cookie policy, and remember that CORS is a browser read restriction, not server-side authorization.

</details>
