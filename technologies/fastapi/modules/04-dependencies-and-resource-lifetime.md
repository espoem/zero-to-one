# Module 04 — Dependencies and Resource Lifetime

An endpoint needs things that it does not create itself: a database connection, the current user, the settings. In FastAPI it names them in its parameters, and FastAPI provides them. This module shows how that works, how long each thing lives, and why a change can get lost although the client got a 201.

**After this module you can:**

- write a dependency and use it in one path, a router or the whole application;
- choose between the scopes `function`, `request` and `lifespan`;
- commit a transaction at the right moment;
- limit how many requests use a resource at once;
- replace a dependency in a test.

**You need:** [Module 03](03-pydantic-models-and-serialization.md).

---

## 1. A function that provides a value

A **dependency** is a function whose result FastAPI passes to your endpoint:

```python
async def page(offset: int = 0, limit: Annotated[int, Query(le=100)] = 20) -> tuple[int, int]:
    return offset, limit


type Page = Annotated[tuple[int, int], Depends(page)]


@app.get("/documents")
async def list_documents(page: Page) -> list[Document]: ...
```

The parameters of a dependency work like those of an endpoint. They can read the path, the query, headers and the body, and they can ask for other dependencies. All of them appear in the documentation.

Three places for a dependency:

| Place                                             | Use                                        |
| ------------------------------------------------- | ------------------------------------------ |
| A parameter                                       | The endpoint needs the value               |
| `dependencies=[Depends(…)]` of a path or a router | Only the check matters, for example a role |
| `FastAPI(dependencies=[…])`                       | Every path                                 |

**A dependency with a setting** is an object that can be called:

```python
class RequireRole:
    def __init__(self, role: str) -> None:
        self.role = role

    def __call__(self, x_role: Annotated[str, Header()] = "guest") -> str:
        if x_role != self.role:
            raise HTTPException(403, f"Needs the role {self.role}")
        return x_role


@app.post("/documents", dependencies=[Depends(RequireRole("editor"))])
```

The header keeps the example small. A client can write anything into it. [Module 07](07-authentication-and-scopes.md) shows real sign-in.

---

## 2. One value per request

If two dependencies of one request need the same third one, FastAPI calls it once and shares the result. So the check of the user and the endpoint work with the same database connection.

```mermaid
flowchart TD
    E["create_document"] --> U["current_user"]
    E --> C["connection"]
    U --> C
    C --> P["pool (lifespan)"]
```

`use_cache=False` gives each place its own value.

> [!WARNING]
> The scope is part of the key. `Depends(connection)` and `Depends(connection, scope="function")` in one request create **two** connections, and with them two transactions. Define the type once, such as `Transaction` below, and use only this name.

---

## 3. Opening and closing

A dependency with `yield` has a part before and a part after. If the endpoint fails, its exception appears at the `yield`, so put the closing into `finally` or `async with`. Then it always runs. The question is when. The **scope** decides:

| Scope | Opens | Closes | Use it for |
| --- | --- | --- | --- |
| `function` | Before the endpoint | After the endpoint, **before** the answer leaves | Transactions, connections |
| `request` (default) | Before the endpoint | After the answer and its background tasks | Things that a stream still needs |
| `lifespan` | At startup | At shutdown | Pools, HTTP clients, models |

```mermaid
sequenceDiagram
    participant L as lifespan
    participant R as request
    participant F as function
    participant E as endpoint
    participant C as client
    L->>L: open (startup)
    R->>R: open
    F->>F: open
    E->>E: run
    F->>F: close
    E->>C: answer
    E->>E: background tasks
    R->>R: close
    L->>L: close (shutdown)
```

A dependency can use only others that live at least as long. A `lifespan` dependency can use only `lifespan` ones. FastAPI checks this when you add the path.

The rule behind all of this is short. Open what is needed first, then the thing itself. Close in reverse order.

<!-- algorithm: WITH-DEPENDENCIES lib=../examples/lib/04-dependency-scope.ts#withDependencies -->

```text
WITH-DEPENDENCIES(providers, wanted, use)
1   opened = empty stack, cache = empty map
2   SOLVE(name):
3       if name is in cache, return cache[name]
4       values = SOLVE(need) for each need of providers[name]
5       // invariant: everything that name needs is in the stack below it
6       open the resource with values and push it on opened
7       cache[name] = its value, return it
8   result = use(SOLVE(name) for each name in wanted)
9   in every case, also after an error:
10      while opened is not empty
11          // invariant: nothing that is still open needs a closed resource
12          pop a resource and close it
13  return result
```

**Optimizations:** The cache makes sure that a shared resource is opened once, so the work grows with the number of dependencies and not with the number of ways to reach them. The price is that all users of one request share the state of this resource. FastAPI finds the dependencies of a function when you add the path and not for each request.

Implementation: [TypeScript](../examples/lib/04-dependency-scope.ts), [Python](../examples/python/lib/dependency_scope.py) and [Scala](../examples/scala/lib/DependencyScope.scala). All three use what the language offers for this: `DisposableStack`, `ExitStack` and `Using.Manager`. These also close the remaining resources when one of them fails to close.

---

## 4. When to commit

This looks right and is wrong:

```python
async def transaction(pool: PoolDep) -> AsyncIterator[Connection]:
    async with pool.connection() as connection:
        yield connection
        await connection.commit()

Depends(transaction)                     # the default scope is "request"
```

The commit runs after the answer. If the database refuses it, the client already has its 201. The error is only in the log.

One word repairs it:

```python
type Transaction = Annotated[Connection, Depends(transaction, scope="function")]
```

Now the commit runs before the answer, and a failed commit gives a 500. The complete example is [resources.py](../examples/python/apps/resources.py).

What happens in the other cases:

| The endpoint | The transaction |
| --- | --- |
| Returns a value | Commits |
| Raises any exception, also `HTTPException` | The exception appears at `yield`, the commit is skipped |
| Returns `JSONResponse(…, status_code=409)` | **Commits.** For Python, this is a normal result |

So report errors with `raise` and not with `return`.

**If you catch an exception in a dependency, raise it again.** Otherwise FastAPI has neither an answer nor a reason. It raises a `FastAPIError` with a general text, and your log does not contain the real cause.

---

## 5. Things for the whole program

A pool of connections or an HTTP client is expensive to create and can serve many requests. Since 0.166, a dependency can live as long as the program:

```python
async def open_pool() -> AsyncIterator[Pool]:
    pool = Pool(size=5)
    try:
        yield pool
    finally:
        await pool.close()


type PoolDep = Annotated[Pool, Depends(open_pool, scope="lifespan")]
```

FastAPI finds all such dependencies in your paths and opens them at startup. If one fails, the program does not start. This is what you want: the platform keeps the old version running.

For work at startup that no path needs, use `FastAPI(dependencies=[Depends(warm_up, scope="lifespan")])`.

Know these three limits:

- **Each worker process has its own.** Four processes with a pool of 10 can open 40 connections.
- **A mounted application does not start its own.** `app.mount("/inner", inner)` runs only the startup of the outer one. Use `include_router`, or start the inner one yourself.
- **No startup without a lifespan in tests.** Write `with TestClient(app) as client:`. Without `with` you get a `DependencyScopeError`.

---

## 6. How many at once

```python
Depends(transaction, scope="function", max_concurrency=5)
```

With `max_concurrency` (since 0.163), the sixth request waits until one of the five is finished. Waiting requests do not use a thread. This protects a resource that has no pool of its own, such as a slow external service.

Three details:

- The limit belongs to **this one** `Depends(…)` object. Put it into a named type. Writing it twice gives two limits.
- It counts per process.
- There is no time limit for the wait. Under a long overload the queue grows, and the clients give up first. [Module 08](08-errors-middleware-and-limits.md) shows how to refuse early.

A request that needs two places of the same limit can wait for itself forever. The same is true for a pool: with 5 connections and 5 requests that each hold one and want a second, nothing moves. **One connection per request** prevents this.

---

## 7. Replacing a dependency in tests

```python
app.dependency_overrides[open_pool] = lambda: small_pool
try:
    with TestClient(app) as client: ...
finally:
    app.dependency_overrides.clear()
```

The key is the original function. The replacement can have its own parameters and dependencies. It works for all paths that use the function, at any depth. [Module 12](12-testing-and-observability.md) builds on this.

The dictionary belongs to the application, so a forgotten entry changes the next test. That is why the example clears it in `finally`.

---

## 8. Dependency or normal function?

Use a dependency for things that come from the request or need opening and closing. Use a normal function for everything else.

A sign of too much: the business rule itself is in dependencies, and nobody can call it from a job or a test without HTTP. Give the endpoint a connection and a user, and let it call `publish_document(connection, user, id)`.

---

## 9. Then vs now

| Version | What changed |
| --- | --- |
| 0.95 | `Annotated[T, Depends(f)]` instead of `x: T = Depends(f)` |
| 0.106 | The part after `yield` ran before the answer. Background tasks could no longer use the resource |
| 0.118 | Back to "after the answer", so that streams can use the resource |
| 0.121 | `scope="function"` and `scope="request"` |
| 0.163 | `max_concurrency` |
| 0.166 | `scope="lifespan"` |

A commit after `yield` therefore changed its moment twice. In a program that comes from a version between 0.106 and 0.117, look for this place first and add `scope="function"`.

`@app.on_event("startup")` is deprecated. `FastAPI(lifespan=…)` still works and is useful if a library gives you such a function. For your own code, lifespan dependencies are simpler, because the endpoint receives the resource as a typed parameter.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Orders that were confirmed and never stored**

- **Naive assumption / failure mode:** The session dependency commits after `yield`, and the team believes that an answer means a stored order.
- **Mechanism and observable signal:** With the default scope the commit runs after the answer; when a constraint refuses the row, the client has a 201, the table has no row, and the log has an exception for a request with status 201.
- **Production practice and trade-off:** Use `scope="function"` for the transaction and test it with a commit that fails; the resource is then closed before a stream starts, so a stream must open its own.

**Case 2: Ten slow downloads stop the service**

- **Naive assumption / failure mode:** The export endpoint gets a connection with the default scope and returns a `StreamingResponse`.
- **Mechanism and observable signal:** The connection stays with the request until the last byte is out; ten clients on slow networks hold all ten connections, and every other request waits although the database has nothing to do.
- **Production practice and trade-off:** Read the data first and give the connection back, as `/export` in the example does; for large data, read in pages with a short connection for each page, and accept that the pages may show different moments.

## Expert and Niche Boundary Cases

- **Two scopes, two transactions — Trigger:** one request uses the same dependency with and without `scope="function"`. **Observable signal:** a row that was just written is missing in the next query of the same request. **Blast radius:** this request; under load also the pool, because each request needs two connections. **Decision/containment rule:** one named type per resource. Proof: [`../examples/python/test_04_dependencies.py`](../examples/python/test_04_dependencies.py) › `"test_one_request_gets_one_value_unless_the_scopes_differ"`.
- **Work for a wrong input — Trigger:** the query contains a wrong value, and the path has a dependency that opens a connection. **Observable signal:** the endpoint does not run, but the pool shows activity for each 422. **Blast radius:** a client with wrong requests can use up the pool. **Decision/containment rule:** open a connection at its first use, as SQLAlchemy sessions do, or check the input in a dependency that runs earlier and raises. Proof: [`../examples/python/test_04_dependencies.py`](../examples/python/test_04_dependencies.py) › `"test_dependencies_run_even_if_the_input_is_wrong"`.
- **A request that waits for itself — Trigger:** one request needs two places of a limit that has only one left. **Observable signal:** requests without an answer, no load and no error. **Blast radius:** all requests that need this limit. **Decision/containment rule:** one place per request, and a time limit around the wait. Proof: [`../examples/python/test_04_dependencies.py`](../examples/python/test_04_dependencies.py) › `"test_a_request_that_needs_two_places_of_one_waits_forever"`.
- **An error response that stores data — Trigger:** the endpoint returns a `JSONResponse` with status 409 after a write. **Observable signal:** the client sees an error, and the row exists. **Blast radius:** each endpoint with this pattern; clients repeat the request and create more rows. **Decision/containment rule:** `raise HTTPException`. Proof: [`../examples/python/test_04_dependencies.py`](../examples/python/test_04_dependencies.py) › `"test_a_returned_error_response_still_commits"`.

## Continuity

- **Previous module:** [Module 03: Pydantic Models and Serialization](03-pydantic-models-and-serialization.md)
- **Next module:** [Module 05: Async and Sync Boundaries](05-async-and-sync-boundaries.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 4 of the ordered route.
- **Cross-track ownership:** optional reading: [python · Module 05](../../../languages/python/modules/05-iteration-generators-and-context-managers.md) explains generators and context managers.

---

## Interview Drill

<details><summary>1. What is a dependency in FastAPI?</summary>

A function whose result FastAPI passes to the endpoint. It can read the request and ask for other dependencies. See [§ 1](#1-a-function-that-provides-a-value).
</details>

<details><summary>2. Two dependencies of one request use the same session function. How many sessions are there?</summary>

One, because FastAPI keeps the value for the request. With `use_cache=False` or with different scopes there are two. See [§ 2](#2-one-value-per-request).
</details>

<details><summary>3. When does the code after `yield` run?</summary>

With the scope `request`, the default, after the answer and its background tasks. With `function`, before the answer. With `lifespan`, at shutdown. See [§ 3](#3-opening-and-closing).
</details>

<details><summary>4. Why is a commit after `yield` dangerous with the default scope?</summary>

The client already has its answer. A failed commit reaches only the log. See [§ 4](#4-when-to-commit).
</details>

<details><summary>5. An endpoint returns a `JSONResponse` with status 409. Does the transaction roll back?</summary>

No. Only an exception skips the commit. A returned response is a normal result. See [§ 4](#4-when-to-commit).
</details>

<details><summary>6. Where do you create a pool of database connections?</summary>

In a dependency with `scope="lifespan"`. It opens at startup, and each worker process has its own. See [§ 5](#5-things-for-the-whole-program).
</details>

<details><summary>7. How do you replace the database in a test?</summary>

With `app.dependency_overrides[original] = replacement`, and you clear the dictionary afterwards. See [§ 7](#7-replacing-a-dependency-in-tests).
</details>

<details><summary>8. A pool has 5 connections, and the service hangs without load. What do you suspect?</summary>

Requests that hold one connection and wait for a second. When 5 of them do this at once, none can continue. See [§ 6](#6-how-many-at-once).
</details>
