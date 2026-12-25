# FastAPI Interview: Question Bank (`interview`)

65 original questions. They come from the modules of this track, the official documentation, the source code and tests against version 0.168.4. There is no official exam, so nothing here copies one.

- **Question types:** `single` (one correct answer), `multi` (choose all that apply), `scenario` (a situation from production), `ordering` (put steps in order).
- **Difficulty:** 1 = you use it, 2 = you run it in production, 3 = you know why it behaves like this.

## Domains

| #   | Domain                | Weight | Questions | Status |
| --- | --------------------- | ------ | --------- | ------ |
| D1  | ASGI and requests     | 8%     | 5         | ✅     |
| D2  | Path operations       | 8%     | 5         | ✅     |
| D3  | Models                | 8%     | 5         | ✅     |
| D4  | Dependencies          | 8%     | 5         | ✅     |
| D5  | Async and threads     | 8%     | 5         | ✅     |
| D6  | Persistence           | 8%     | 5         | ✅     |
| D7  | Security              | 8%     | 5         | ✅     |
| D8  | Errors and limits     | 8%     | 5         | ✅     |
| D9  | Streaming             | 8%     | 5         | ✅     |
| D10 | Background work       | 8%     | 5         | ✅     |
| D11 | Structure and OpenAPI | 8%     | 5         | ✅     |
| D12 | Testing               | 8%     | 5         | ✅     |
| D13 | Deployment            | 8%     | 5         | ✅     |
|     | **Total**             | 100%   | **65**    |        |

---

## D1 · ASGI and requests

### Q-FAPI-001 · ASGI and requests · difficulty 1 · single

Which part of a FastAPI service reads HTTP from the network?

- A) Starlette
- B) Uvicorn
- C) FastAPI
- D) Pydantic

<details><summary>Answer</summary>

**B.** Uvicorn is the server. It parses HTTP and calls the application through ASGI.

- Why not A: Starlette gets a `scope` that is already parsed.
- Why not C: FastAPI contains no server.
- Why not D: Pydantic checks data.
- Ref: [modules/01-asgi-and-the-request-path.md](../modules/01-asgi-and-the-request-path.md#2-who-does-what), https://fastapi.tiangolo.com/tutorial/first-steps/

</details>

### Q-FAPI-002 · ASGI and requests · difficulty 2 · scenario

An endpoint streams rows as text. After the first 1,000 rows the database fails. What does the client get?

- A) The server sends everything again
- B) Status 200 and an incomplete body
- C) Status 502
- D) Status 500 and an error page

<details><summary>Answer</summary>

**B.** The status leaves before the first byte of the body. After that the server can only close the connection.

- Why not A: Nobody repeats a request without being asked.
- Why not C: The application server does not change the status later; a proxy has already passed on the 200.
- Why not D: This is possible only before the start of the answer.
- Ref: [modules/01-asgi-and-the-request-path.md](../modules/01-asgi-and-the-request-path.md#4-the-order-of-messages), https://fastapi.tiangolo.com/tutorial/first-steps/

</details>

### Q-FAPI-003 · ASGI and requests · difficulty 2 · single

You call `app.add_middleware(A)` and then `app.add_middleware(B)`. What does a request meet first?

- A) B
- B) The order is not defined
- C) The route
- D) A

<details><summary>Answer</summary>

**A.** The last one added is the outermost layer.

- Why not B: The order is fixed.
- Why not C: The route is inside of both.
- Why not D: A is inside of B.
- Ref: [modules/01-asgi-and-the-request-path.md](../modules/01-asgi-and-the-request-path.md#5-the-way-of-a-request), https://fastapi.tiangolo.com/tutorial/first-steps/

</details>

### Q-FAPI-004 · ASGI and requests · difficulty 3 · scenario

A dependency answers 403 for users without rights. Somebody without rights sends a JSON body of 2 GB, and there is no limit. What happens?

- A) Uvicorn refuses bodies above 1 MB
- B) The body is written to a file
- C) The dependency runs first, so nothing is read
- D) The whole body is read into memory before the dependency runs

<details><summary>Answer</summary>

**D.** FastAPI reads the body and then solves the dependencies. Only a limit for the size protects you.

- Why not A: Uvicorn has no such limit.
- Why not B: This happens only for uploaded files in forms.
- Why not C: This order is a common wrong belief.
- Ref: [modules/01-asgi-and-the-request-path.md](../modules/01-asgi-and-the-request-path.md#5-the-way-of-a-request), https://fastapi.tiangolo.com/tutorial/first-steps/

</details>

### Q-FAPI-005 · ASGI and requests · difficulty 2 · multi

What does FastAPI do while Python imports your file? Choose two.

- A) It builds the checks for the parameters
- B) It opens the database connections
- C) It builds the OpenAPI description
- D) It reads the signature of each path operation

<details><summary>Answer</summary>

**A, D.** Decorators run at the import. This is why a wrong signature stops the start.

- Why not B: It knows nothing about your database.
- Why not C: This happens at the first use.
- Ref: [modules/01-asgi-and-the-request-path.md](../modules/01-asgi-and-the-request-path.md#6-at-the-import-and-at-the-request), https://fastapi.tiangolo.com/tutorial/first-steps/

</details>

## D2 · Path operations

### Q-FAPI-006 · Path operations · difficulty 1 · single

`@app.get("/items/{item_id}")` with `async def read(item_id: int, q: str = "")`. Where does `q` come from?

- A) The body
- B) The query
- C) A header
- D) The path

<details><summary>Answer</summary>

**B.** A simple type whose name is not in the path is a query parameter.

- Why not A: Models and lists come from the body.
- Why not C: Headers need `Header()`.
- Why not D: The path contains only `item_id`.
- Ref: [modules/02-path-operations-and-parameters.md](../modules/02-path-operations-and-parameters.md#1-where-a-value-comes-from), https://fastapi.tiangolo.com/tutorial/path-params/

</details>

### Q-FAPI-007 · Path operations · difficulty 2 · scenario

`async def search(tag: list[str])` is a GET endpoint. The call `?tag=a&tag=b` gives 422 for `body`. What is the correction?

- A) Send the values with a comma
- B) `tag: Annotated[list[str], Query()]`
- C) Use POST
- D) `tag: list[str] | None`

<details><summary>Answer</summary>

**B.** A list without a mark is a JSON body. `Query()` reads all values with this name.

- Why not A: FastAPI does not split text.
- Why not C: The method does not change where the value comes from.
- Why not D: This is still a body.
- Ref: [modules/02-path-operations-and-parameters.md](../modules/02-path-operations-and-parameters.md#1-where-a-value-comes-from), https://fastapi.tiangolo.com/tutorial/path-params/

</details>

### Q-FAPI-008 · Path operations · difficulty 2 · scenario

Two routes: `/reports/{name}` and below it `/reports/summary`. Which answers `/reports/summary`?

- A) The second one, because it is more exact
- B) Both, one after the other
- C) Neither, the start fails
- D) The first one, because it stands before

<details><summary>Answer</summary>

**D.** FastAPI takes the first route that fits, in the order of the code.

- Why not A: Some frameworks work like this, FastAPI does not.
- Why not B: One request has one path operation.
- Why not C: Two routes for one path are allowed.
- Ref: [modules/02-path-operations-and-parameters.md](../modules/02-path-operations-and-parameters.md#4-how-fastapi-finds-the-function), https://fastapi.tiangolo.com/tutorial/path-params/

</details>

### Q-FAPI-009 · Path operations · difficulty 3 · scenario

After an upgrade from 0.136, a tool that lists `app.routes` finds only the pages for the documentation. All endpoints still work. Why?

- A) The routes are loaded at the first request
- B) The tool needs administrator rights
- C) `include_router` now stores the routers in a tree
- D) Routes are private since 0.137

<details><summary>Answer</summary>

**C.** Since 0.137 routers are not copied into one list. The OpenAPI description contains all documented paths.

- Why not A: Routes exist after the import.
- Why not B: There is no such check.
- Why not D: The attribute exists, but its content is an internal detail.
- Ref: [modules/02-path-operations-and-parameters.md](../modules/02-path-operations-and-parameters.md#5-routers), https://fastapi.tiangolo.com/tutorial/path-params/

</details>

### Q-FAPI-010 · Path operations · difficulty 2 · multi

What is true about `UploadFile`? Choose two.

- A) Large files are written to a temporary file
- B) `filename` is checked by FastAPI
- C) The object is not usable after the request
- D) Your function starts before the upload is complete

<details><summary>Answer</summary>

**A, C.** Above 1 MiB the content moves to the disk. FastAPI closes the file at the end of the request.

- Why not B: The name comes from the client and can contain any path.
- Why not D: The form is read completely first.
- Ref: [modules/02-path-operations-and-parameters.md](../modules/02-path-operations-and-parameters.md#7-files), https://fastapi.tiangolo.com/tutorial/path-params/

</details>

## D3 · Models

### Q-FAPI-011 · Models · difficulty 1 · single

A function has the return type `Person` and returns an `Employee`, a subclass with the field `salary`. What does the client get?

- A) Only the fields of `Person`
- B) An empty object
- C) All fields of `Employee`
- D) Status 500

<details><summary>Answer</summary>

**A.** FastAPI writes only the fields of the declared type, also for a subclass.

- Why not B: The fields of `Person` are present.
- Why not C: This happens only without a declared type.
- Why not D: A subclass fits the type.
- Ref: [modules/03-pydantic-models-and-serialization.md](../modules/03-pydantic-models-and-serialization.md#5-what-leaves-the-service), https://fastapi.tiangolo.com/tutorial/response-model/

</details>

### Q-FAPI-012 · Models · difficulty 2 · scenario

A `PATCH` endpoint uses `note: str | None = None` and writes all fields of the model. Users lose their notes. Why?

- A) The database deletes empty texts
- B) Pydantic removes unknown fields
- C) A field that was not sent becomes `None` and is written
- D) `PATCH` always replaces the document

<details><summary>Answer</summary>

**C.** The default hides the difference between "not sent" and `null`. Use `MISSING` or `exclude_unset=True`.

- Why not A: The program has written the empty value.
- Why not B: `note` is a known field.
- Why not D: `PATCH` changes a part; the code decides how.
- Ref: [modules/03-pydantic-models-and-serialization.md](../modules/03-pydantic-models-and-serialization.md#4-partial-changes), https://fastapi.tiangolo.com/tutorial/response-model/

</details>

### Q-FAPI-013 · Models · difficulty 2 · single

Which value does Pydantic refuse for a field of the type `int` in the default mode?

- A) `12.5`
- B) `"12"`
- C) `12.0`
- D) `true`

<details><summary>Answer</summary>

**A.** A value is changed only if nothing gets lost.

- Why not B: Text with a number becomes a number.
- Why not C: Nothing is lost.
- Why not D: `true` becomes 1. Strict mode refuses it.
- Ref: [modules/03-pydantic-models-and-serialization.md](../modules/03-pydantic-models-and-serialization.md#2-what-pydantic-changes-and-what-it-refuses), https://fastapi.tiangolo.com/tutorial/response-model/

</details>

### Q-FAPI-014 · Models · difficulty 2 · scenario

A validator calls `PRICES[code]` and raises `KeyError` for an unknown code. What does the client see?

- A) Status 500
- B) Status 404
- C) Status 422 with the name of the field
- D) Status 400

<details><summary>Answer</summary>

**A.** Only `ValueError` and `AssertionError` become an error of the input. Others are errors of the program.

- Why not B: Nobody has raised an `HTTPException`.
- Why not C: This needs a `ValueError`.
- Why not D: FastAPI does not use 400 here.
- Ref: [modules/03-pydantic-models-and-serialization.md](../modules/03-pydantic-models-and-serialization.md#3-own-rules), https://fastapi.tiangolo.com/tutorial/response-model/

</details>

### Q-FAPI-015 · Models · difficulty 3 · multi

An endpoint returns 100 objects without a declared type. What changes with `-> list[Row]`? Choose two.

- A) The JSON is written faster
- B) Errors of the client get status 400
- C) Fields that `Row` does not have are removed
- D) The query to the database is faster

<details><summary>Answer</summary>

**A, C.** Pydantic checks and writes the data in Rust and keeps only the declared fields.

- Why not B: The type is about the output.
- Why not D: The type has no influence on the database.
- Ref: [modules/03-pydantic-models-and-serialization.md](../modules/03-pydantic-models-and-serialization.md#8-speed), https://fastapi.tiangolo.com/tutorial/response-model/

</details>

## D4 · Dependencies

### Q-FAPI-016 · Dependencies · difficulty 1 · single

Two dependencies of one request both use `Depends(connection)`. How often does FastAPI call `connection`?

- A) Twice
- B) Once
- C) Once per path
- D) Once per process

<details><summary>Answer</summary>

**B.** The value is kept for the request.

- Why not A: This happens with `use_cache=False` or with two scopes.
- Why not C: The value never lives longer than the request.
- Why not D: This is the scope `lifespan`.
- Ref: [modules/04-dependencies-and-resource-lifetime.md](../modules/04-dependencies-and-resource-lifetime.md#2-one-value-per-request), https://fastapi.tiangolo.com/tutorial/dependencies/

</details>

### Q-FAPI-017 · Dependencies · difficulty 2 · scenario

An endpoint with `status_code=201` uses a dependency that commits after `yield` and has the default scope. The database refuses the row. What does the client get?

- A) Status 409
- B) Status 201
- C) No answer
- D) Status 500

<details><summary>Answer</summary>

**B.** The commit runs after the answer. Use `scope="function"`.

- Why not A: Nobody translates the error.
- Why not C: The answer left before the error.
- Why not D: This is the result with `scope="function"`.
- Ref: [modules/04-dependencies-and-resource-lifetime.md](../modules/04-dependencies-and-resource-lifetime.md#4-when-to-commit), https://fastapi.tiangolo.com/tutorial/dependencies/

</details>

### Q-FAPI-018 · Dependencies · difficulty 2 · single

Which scope fits a pool of database connections?

- A) `request`
- B) None, a global variable is required
- C) `lifespan`
- D) `function`

<details><summary>Answer</summary>

**C.** The pool opens at startup, serves all requests and closes at shutdown.

- Why not A: Each request would create a pool.
- Why not B: It works, but tests cannot replace it easily and nothing closes it.
- Why not D: Each request would create a pool.
- Ref: [modules/04-dependencies-and-resource-lifetime.md](../modules/04-dependencies-and-resource-lifetime.md#5-things-for-the-whole-program), https://fastapi.tiangolo.com/tutorial/dependencies/

</details>

### Q-FAPI-019 · Dependencies · difficulty 3 · scenario

An endpoint inserts a row and then returns `JSONResponse({"detail": "exists"}, status_code=409)`. The transaction dependency commits after `yield`. What happens to the row?

- A) It is stored
- B) FastAPI raises an error
- C) It is rolled back because of the status
- D) It depends on the scope

<details><summary>Answer</summary>

**A.** A returned response is a normal result. Only an exception skips the commit.

- Why not B: Returning a response is allowed.
- Why not C: The dependency does not see the status.
- Why not D: Both scopes commit.
- Ref: [modules/04-dependencies-and-resource-lifetime.md](../modules/04-dependencies-and-resource-lifetime.md#4-when-to-commit), https://fastapi.tiangolo.com/tutorial/dependencies/

</details>

### Q-FAPI-020 · Dependencies · difficulty 3 · scenario

A pool has 5 connections. Each request holds one and sometimes needs a second one. Under load, the service stops without an error. What is the best repair?

- A) A longer time limit
- B) A pool of 10
- C) More worker processes
- D) One connection per request

<details><summary>Answer</summary>

**D.** Five requests that hold one and wait for another block each other. With one connection per request this cannot happen.

- Why not A: The requests then wait even longer.
- Why not B: Ten requests can block each other in the same way.
- Why not C: Each process can block in the same way.
- Ref: [modules/04-dependencies-and-resource-lifetime.md](../modules/04-dependencies-and-resource-lifetime.md#6-how-many-at-once), https://fastapi.tiangolo.com/tutorial/dependencies/

</details>

## D5 · Async and threads

### Q-FAPI-021 · Async and threads · difficulty 1 · single

An endpoint uses a synchronous database driver. How do you declare it?

- A) `async def`
- B) It makes no difference
- C) `def`
- D) `async def` with `time.sleep`

<details><summary>Answer</summary>

**C.** FastAPI runs `def` in a thread, so the event loop stays free.

- Why not A: Each query would stop all requests.
- Why not B: It is the difference between one blocked thread of the pool and a blocked event loop.
- Why not D: This blocks the loop on purpose.
- Ref: [modules/05-async-and-sync-boundaries.md](../modules/05-async-and-sync-boundaries.md#2-def-or-async-def), https://fastapi.tiangolo.com/async/

</details>

### Q-FAPI-022 · Async and threads · difficulty 2 · scenario

A partner service becomes slow. At the same moment, `/health` of your service stops answering. Its code only returns `"ok"`. What is the likely cause?

- A) A wrong status in `/health`
- B) A blocking call in an `async def` endpoint
- C) The database is down
- D) Too few worker threads in the partner

<details><summary>Answer</summary>

**B.** The blocking call keeps the event loop busy, and `/health` cannot run.

- Why not A: The path does not answer at all.
- Why not C: `/health` does not use it.
- Why not D: This explains the partner and not your service.
- Ref: [modules/05-async-and-sync-boundaries.md](../modules/05-async-and-sync-boundaries.md#8-finding-a-blocking-call), https://fastapi.tiangolo.com/async/

</details>

### Q-FAPI-023 · Async and threads · difficulty 2 · single

How many `def` functions can one process run at the same time by default?

- A) As many as there are processors
- B) 40
- C) 1000
- D) 1

<details><summary>Answer</summary>

**B.** The thread pool of AnyIO has 40 places.

- Why not A: This number matters for process pools.
- Why not C: The number is much smaller.
- Why not D: This is the number of threads of the event loop.
- Ref: [modules/05-async-and-sync-boundaries.md](../modules/05-async-and-sync-boundaries.md#3-the-thread-pool), https://fastapi.tiangolo.com/async/

</details>

### Q-FAPI-024 · Async and threads · difficulty 3 · scenario

40 threads, 10 connections, all functions are `def`. Under load everything stands still until requests time out. Which change repairs it?

- A) A longer time limit for the pool
- B) 200 threads
- C) `max_concurrency=10` on the connection dependency
- D) `use_cache=False`

<details><summary>Answer</summary>

**C.** Requests then wait for a connection without a thread, and those that have one can continue.

- Why not A: The blockade lasts longer.
- Why not B: More requests take part in the same blockade.
- Why not D: Each request would need even more connections.
- Ref: [modules/05-async-and-sync-boundaries.md](../modules/05-async-and-sync-boundaries.md#3-the-thread-pool), https://fastapi.tiangolo.com/async/

</details>

### Q-FAPI-025 · Async and threads · difficulty 3 · single

`asyncio.timeout(1)` surrounds a call in a thread that needs 60 seconds. What happens after one second?

- A) The thread stops
- B) The process ends
- C) Nothing until the thread is finished
- D) Your code gets a `TimeoutError`, and the thread continues

<details><summary>Answer</summary>

**D.** Python cannot stop a thread from outside. The call keeps its thread busy to the end.

- Why not A: There is no such mechanism.
- Why not B: Only the waiting code gets an exception.
- Why not C: With `asyncio.to_thread`, the waiting code continues at once.
- Ref: [modules/05-async-and-sync-boundaries.md](../modules/05-async-and-sync-boundaries.md#5-several-calls-at-once), https://fastapi.tiangolo.com/async/

</details>

## D6 · Persistence

### Q-FAPI-026 · Persistence · difficulty 1 · single

How long should an `AsyncSession` live?

- A) As long as the program
- B) One day
- C) One request
- D) As long as the user is signed in

<details><summary>Answer</summary>

**C.** A session stands for one transaction. The engine is the object that lives longer.

- Why not A: All requests would share one transaction.
- Why not B: Its objects would become old.
- Why not D: A sign-in lasts much longer than a transaction.
- Ref: [modules/06-sqlalchemy-sessions-and-migrations.md](../modules/06-sqlalchemy-sessions-and-migrations.md#1-engine-session-transaction), https://fastapi.tiangolo.com/tutorial/sql-databases/

</details>

### Q-FAPI-027 · Persistence · difficulty 2 · scenario

An endpoint returns `DocumentWithComments`, and the log shows `MissingGreenlet`. What is the best repair?

- A) A `def` endpoint with the same session
- B) `time.sleep` before the return
- C) A larger pool
- D) `selectinload(Document.comments)` in the query

<details><summary>Answer</summary>

**D.** Pydantic reads the relation, which is not loaded. The query must load it.

- Why not A: An `AsyncSession` still needs `await`.
- Why not B: Time does not load anything.
- Why not C: The number of connections is not the problem.
- Ref: [modules/06-sqlalchemy-sessions-and-migrations.md](../modules/06-sqlalchemy-sessions-and-migrations.md#3-loading-related-rows), https://fastapi.tiangolo.com/tutorial/sql-databases/

</details>

### Q-FAPI-028 · Persistence · difficulty 2 · scenario

Two requests create a user with the same address at the same moment. Both check first that the address is free. What prevents two rows?

- A) `expire_on_commit=False`
- B) The check
- C) A unique constraint
- D) A shorter time between check and insert

<details><summary>Answer</summary>

**C.** Only the database sees both transactions. The second insert fails.

- Why not A: This option is about loaded attributes.
- Why not B: Both checks find nothing.
- Why not D: The gap gets smaller but stays.
- Ref: [modules/06-sqlalchemy-sessions-and-migrations.md](../modules/06-sqlalchemy-sessions-and-migrations.md#4-errors-of-the-database), https://fastapi.tiangolo.com/tutorial/sql-databases/

</details>

### Q-FAPI-029 · Persistence · difficulty 3 · single

8 processes use `pool_size=5` and `max_overflow=10`. How many connections can they open during a rolling deployment that doubles the processes?

- A) 120
- B) 80
- C) 40
- D) 240

<details><summary>Answer</summary>

**D.** 16 processes × 15 connections.

- Why not A: This leaves out the second set of processes.
- Why not B: This leaves out the overflow.
- Why not C: This leaves out the overflow and the second set of processes.
- Ref: [modules/06-sqlalchemy-sessions-and-migrations.md](../modules/06-sqlalchemy-sessions-and-migrations.md#6-the-pool-of-connections), https://fastapi.tiangolo.com/tutorial/sql-databases/

</details>

### Q-FAPI-030 · Persistence · difficulty 3 · ordering

Put the steps of renaming a column without a pause in order: 1 code reads the new column and writes both, 2 add the new column, 3 code uses only the new column, then delete the old one, 4 code writes both and reads the old one, 5 copy old rows.

- A) 2, 5, 4, 1, 3
- B) 2, 1, 5, 4, 3
- C) 4, 2, 5, 1, 3
- D) 2, 4, 5, 1, 3

<details><summary>Answer</summary>

**D.** New rows must be in both columns before the copy starts, and the copy must be complete before anybody reads the new column.

- Why not A: Rows that are written during the copy would be missing.
- Why not B: The code would read empty values.
- Why not C: The code would write into a column that does not exist.
- Ref: [modules/06-sqlalchemy-sessions-and-migrations.md](../modules/06-sqlalchemy-sessions-and-migrations.md#7-migrations-with-alembic), https://fastapi.tiangolo.com/tutorial/sql-databases/

</details>

## D7 · Security

### Q-FAPI-031 · Security · difficulty 1 · single

A request has no token. Which status is right?

- A) 403
- B) 400
- C) 404
- D) 401

<details><summary>Answer</summary>

**D.** The service does not know who is asking. The answer also has a `WWW-Authenticate` header.

- Why not A: 403 is for a known user without the permission.
- Why not B: The form of the request is right.
- Why not C: 404 is for an object that does not exist or should stay secret.
- Ref: [modules/07-authentication-and-scopes.md](../modules/07-authentication-and-scopes.md#1-who-and-what), https://fastapi.tiangolo.com/tutorial/security/

</details>

### Q-FAPI-032 · Security · difficulty 2 · scenario

A user with the scope `invoices:read` changes the number in the address and sees the invoice of another company. What is missing?

- A) A check of the owner in the query
- B) A longer token
- C) HTTPS
- D) The scope `invoices:write`

<details><summary>Answer</summary>

**A.** The scope allows the action. Which objects it covers is a second question.

- Why not B: The token is valid.
- Why not C: Encryption does not limit what the user may see.
- Why not D: The user only reads.
- Ref: [modules/07-authentication-and-scopes.md](../modules/07-authentication-and-scopes.md#6-what-scopes-do-not-protect), https://fastapi.tiangolo.com/tutorial/security/

</details>

### Q-FAPI-033 · Security · difficulty 2 · multi

Which settings make `jwt.decode` safe? Choose two.

- A) `options={"require": ["exp"]}`
- B) The algorithm from the header of the token
- C) `options={"verify_signature": False}`
- D) `algorithms` as a fixed list

<details><summary>Answer</summary>

**A, D.** The list prevents that an attacker chooses the algorithm, and `require` refuses tokens without an end.

- Why not B: An attacker could choose it.
- Why not C: Then everybody can write tokens.
- Ref: [modules/07-authentication-and-scopes.md](../modules/07-authentication-and-scopes.md#4-short-tokens-and-their-renewal), https://fastapi.tiangolo.com/tutorial/security/

</details>

### Q-FAPI-034 · Security · difficulty 2 · scenario

During many sign-ins, all endpoints become slow. The sign-in is an `async def` that calls `passwords.verify`. What do you change first?

- A) A quicker hash such as SHA-256
- B) More refresh tokens
- C) `def` for the sign-in and a limit for checks at the same time
- D) A longer password

<details><summary>Answer</summary>

**C.** The check is calculation and stops the event loop. In a thread it leaves the event loop free, and the limit protects the memory and the thread pool.

- Why not A: A quick hash makes a stolen table easy to use.
- Why not B: They have nothing to do with the password check.
- Why not D: The length does not change the time.
- Ref: [modules/07-authentication-and-scopes.md](../modules/07-authentication-and-scopes.md#3-checking-a-password), https://fastapi.tiangolo.com/tutorial/security/

</details>

### Q-FAPI-035 · Security · difficulty 3 · scenario

A refresh token that was exchanged an hour ago arrives again. What is the right reaction?

- A) Send an access token without scopes
- B) Refuse it and end the session
- C) Exchange it again
- D) Refuse it and keep the session

<details><summary>Answer</summary>

**B.** Somebody has a copy. The thief may already hold the newest token, so the session must end.

- Why not A: The session would stay in the hands of two parties.
- Why not C: The thief would get a new token.
- Why not D: The thief may be the one with the newest token.
- Ref: [modules/07-authentication-and-scopes.md](../modules/07-authentication-and-scopes.md#4-short-tokens-and-their-renewal), https://fastapi.tiangolo.com/tutorial/security/

</details>

## D8 · Errors and limits

### Q-FAPI-036 · Errors and limits · difficulty 1 · single

A client asks for a document that does not exist. What does the endpoint do?

- A) Returns status 200 with an error text
- B) Returns `None`
- C) `raise HTTPException(404)`
- D) Stops the process

<details><summary>Answer</summary>

**C.** The exception becomes the answer 404, and a transaction in a dependency does not commit.

- Why not A: Programs look at the status.
- Why not B: The client gets `null` with status 200.
- Why not D: This would stop all requests.
- Ref: [modules/08-errors-middleware-and-limits.md](../modules/08-errors-middleware-and-limits.md#2-business-errors-know-nothing-about-http), https://fastapi.tiangolo.com/tutorial/handling-errors/

</details>

### Q-FAPI-037 · Errors and limits · difficulty 2 · single

`app.add_middleware(A)` and then `app.add_middleware(B)`. Which one sees the request first?

- A) The one with the shorter name
- B) A
- C) Both at once
- D) B

<details><summary>Answer</summary>

**D.** Each new middleware is put around the others.

- Why not A: The name has no meaning.
- Why not B: A is inside of B.
- Why not C: They are nested.
- Ref: [modules/08-errors-middleware-and-limits.md](../modules/08-errors-middleware-and-limits.md#4-writing-a-middleware), https://fastapi.tiangolo.com/tutorial/handling-errors/

</details>

### Q-FAPI-038 · Errors and limits · difficulty 2 · scenario

A page gets "blocked by CORS policy" only for some input values. `CORSMiddleware` was added with `add_middleware`. What is the likely cause?

- A) The page uses HTTPS
- B) The values are too long
- C) The endpoint raises an unknown exception for these values
- D) The browser is old

<details><summary>Answer</summary>

**C.** The answer 500 is made outside of the middleware and has no CORS headers.

- Why not A: This would affect all values.
- Why not B: A long value gives a 413 or 422.
- Why not D: All browsers behave this way.
- Ref: [modules/08-errors-middleware-and-limits.md](../modules/08-errors-middleware-and-limits.md#5-cors), https://fastapi.tiangolo.com/tutorial/handling-errors/

</details>

### Q-FAPI-039 · Errors and limits · difficulty 3 · single

Which setting lets any page read the data of signed-in users?

- A) `max_age=600`
- B) `allow_methods=["GET"]`
- C) `allow_origins=["*"], allow_credentials=True`
- D) `allow_origins=["https://app.example.com"]`

<details><summary>Answer</summary>

**C.** The middleware answers with the name of the asking page, so the browser accepts the cookies and the answer.

- Why not A: It only says how long the browser remembers the permission.
- Why not B: It limits the methods.
- Why not D: Only one page is allowed.
- Ref: [modules/08-errors-middleware-and-limits.md](../modules/08-errors-middleware-and-limits.md#5-cors), https://fastapi.tiangolo.com/tutorial/handling-errors/

</details>

### Q-FAPI-040 · Errors and limits · difficulty 3 · scenario

A service answers in 40 seconds under load, clients give up after 10, and the processor is fully used. What helps first?

- A) Refusing requests above a tested limit with 503
- B) A larger thread pool
- C) A longer time limit for clients
- D) More details in the errors

<details><summary>Answer</summary>

**A.** The service then works only on requests whose clients still wait.

- Why not B: The processor is already full.
- Why not C: More work would wait in the queue.
- Why not D: They do not reduce the work.
- Ref: [modules/08-errors-middleware-and-limits.md](../modules/08-errors-middleware-and-limits.md#7-limits-for-load), https://fastapi.tiangolo.com/tutorial/handling-errors/

</details>

## D9 · Streaming

### Q-FAPI-041 · Streaming · difficulty 1 · single

A page only shows progress messages from the server. What is the simplest choice?

- A) WebSocket
- B) A separate mail
- C) A new page load each second
- D) Server-sent events

<details><summary>Answer</summary>

**D.** Only the server sends, and browsers connect again by themselves.

- Why not A: It works, but reconnecting and the check of `Origin` need your own code.
- Why not B: It is not live.
- Why not C: It causes many requests and shows old data.
- Ref: [modules/09-streaming-sse-and-websockets.md](../modules/09-streaming-sse-and-websockets.md#1-three-ways-to-send-data-step-by-step), https://fastapi.tiangolo.com/tutorial/server-sent-events/

</details>

### Q-FAPI-042 · Streaming · difficulty 2 · single

What does the browser send when it opens an SSE stream again?

- A) A new password
- B) Nothing special
- C) The header `Last-Event-ID`
- D) All events that it has

<details><summary>Answer</summary>

**C.** The header contains the last `id` that it received.

- Why not A: Sign-in does not change.
- Why not B: This is true only if the events had no id.
- Why not D: It sends only one id.
- Ref: [modules/09-streaming-sse-and-websockets.md](../modules/09-streaming-sse-and-websockets.md#3-continue-after-a-lost-connection), https://fastapi.tiangolo.com/tutorial/server-sent-events/

</details>

### Q-FAPI-043 · Streaming · difficulty 2 · multi

Which statements about WebSockets are true? (Select two.)

- A) The server must check `Origin` itself
- B) The browser API can set an `Authorization` header
- C) A `WebSocketException` before `accept()` gives status 403
- D) CORS protects them

<details><summary>Answer</summary>

**A, C.** The origin check and the refusal happen before the connection is accepted.

- Why not B: The API has no option for headers.
- Why not D: CORS does not apply to them.
- Ref: [modules/09-streaming-sse-and-websockets.md](../modules/09-streaming-sse-and-websockets.md#5-websockets), https://fastapi.tiangolo.com/tutorial/server-sent-events/

</details>

### Q-FAPI-044 · Streaming · difficulty 3 · scenario

In a chat, all messages stop for 30 seconds whenever one user loses the network. What is the cause?

- A) Too many processes
- B) One loop sends to all members with `await`
- C) The database is slow
- D) JSON is too slow

<details><summary>Answer</summary>

**B.** `send` waits for the member whose buffers are full, and the loop does not reach the others.

- Why not A: More processes do not cause a common pause.
- Why not C: The loss of a network does not change the database.
- Why not D: It would not depend on one user.
- Ref: [modules/09-streaming-sse-and-websockets.md](../modules/09-streaming-sse-and-websockets.md#6-slow-clients), https://fastapi.tiangolo.com/tutorial/server-sent-events/

</details>

### Q-FAPI-045 · Streaming · difficulty 3 · ordering

Put the steps for a client that comes back in order: 1) compare its id with the oldest stored event, 2) the client sends `Last-Event-ID`, 3) wait for new events, 4) send the missed events.

- A) 1, 2, 3, 4
- B) 2, 1, 4, 3
- C) 4, 2, 1, 3
- D) 2, 3, 1, 4

<details><summary>Answer</summary>

**B.** The check comes before sending, because the missed events may be gone.

- Why not A: The id is not known yet.
- Why not C: Nothing can be sent before the id is known.
- Why not D: The missed events must come before new ones.
- Ref: [modules/09-streaming-sse-and-websockets.md](../modules/09-streaming-sse-and-websockets.md#3-continue-after-a-lost-connection), https://fastapi.tiangolo.com/tutorial/server-sent-events/

</details>

## D10 · Background work

### Q-FAPI-046 · Background work · difficulty 1 · single

A process is killed while three background tasks wait. What happens to them?

- A) The client gets an error
- B) Another process takes them
- C) They run after the restart
- D) They are lost

<details><summary>Answer</summary>

**D.** They exist only in the memory of the process.

- Why not A: The client already has its answer.
- Why not B: Other processes do not know them.
- Why not C: Nothing stores them.
- Ref: [modules/10-background-work-and-jobs.md](../modules/10-background-work-and-jobs.md#1-tasks-after-the-answer), https://fastapi.tiangolo.com/tutorial/background-tasks/

</details>

### Q-FAPI-047 · Background work · difficulty 2 · single

Which status fits an answer that says "the export has started"?

- A) 201
- B) 202
- C) 200
- D) 204

<details><summary>Answer</summary>

**B.** 202 means that the work was accepted but is not finished.

- Why not A: It means that something was created now.
- Why not C: It would mean that the work is done.
- Why not D: It has no body and means that all is done.
- Ref: [modules/10-background-work-and-jobs.md](../modules/10-background-work-and-jobs.md#3-a-job-in-the-database), https://fastapi.tiangolo.com/tutorial/background-tasks/

</details>

### Q-FAPI-048 · Background work · difficulty 2 · scenario

The service stores an order and then sends a message to a queue. Sometimes orders exist without a message. What fixes this?

- A) A larger queue
- B) A longer time limit for the queue
- C) Sending the message first
- D) A row for the message in the same transaction as the order

<details><summary>Answer</summary>

**D.** Both rows are stored together or not at all. A worker sends the message later.

- Why not A: The size is not the cause.
- Why not B: The process can still stop between the two steps.
- Why not C: Then messages without an order appear.
- Ref: [modules/10-background-work-and-jobs.md](../modules/10-background-work-and-jobs.md#3-a-job-in-the-database), https://fastapi.tiangolo.com/tutorial/background-tasks/

</details>

### Q-FAPI-049 · Background work · difficulty 3 · scenario

A worker is paused for one minute, its lease ends after 30 seconds, and another worker finishes the job. The first one wakes up. What must happen?

- A) Its result is refused, because its attempt number is old
- B) The job starts again
- C) Both results are stored
- D) Its result replaces the other one

<details><summary>Answer</summary>

**A.** Only the worker with the newest number may finish the job.

- Why not B: It is already done.
- Why not C: The job has one result.
- Why not D: An old result would win.
- Ref: [modules/10-background-work-and-jobs.md](../modules/10-background-work-and-jobs.md#4-a-lease-for-each-job), https://fastapi.tiangolo.com/tutorial/background-tasks/

</details>

### Q-FAPI-050 · Background work · difficulty 3 · multi

Which statements about a job table with `SKIP LOCKED` are true? (Select two.)

- A) The transaction should stay open during the work
- B) Workers can take different jobs at the same time
- C) Each effect outside of the database happens exactly once
- D) A job of a dead worker is found when its lease ends

<details><summary>Answer</summary>

**B, D.** `SKIP LOCKED` prevents waiting, and the lease makes the job free again.

- Why not A: It would hold a connection and old row versions.
- Why not C: A worker can die after a mail and before the commit.
- Ref: [modules/10-background-work-and-jobs.md](../modules/10-background-work-and-jobs.md#5-the-worker), https://fastapi.tiangolo.com/tutorial/background-tasks/

</details>

## D11 · Structure and OpenAPI

### Q-FAPI-051 · Structure and OpenAPI · difficulty 1 · single

Where do you put the check that a user is an administrator, if it applies to twenty paths?

- A) Into the documentation
- B) Into the dependencies of their router
- C) Into each function
- D) Into the settings

<details><summary>Answer</summary>

**B.** The router applies it to all its paths, also to new ones.

- Why not A: It would not check anything.
- Why not C: One of them will be forgotten.
- Why not D: They hold values and not checks.
- Ref: [modules/11-structure-settings-and-openapi.md](../modules/11-structure-settings-and-openapi.md#2-routers), https://fastapi.tiangolo.com/tutorial/bigger-applications/

</details>

### Q-FAPI-052 · Structure and OpenAPI · difficulty 2 · single

A variable is set in the environment and in `.env`. Which value is used?

- A) The one in `.env`
- B) The one in the environment
- C) Both, as a list
- D) The default

<details><summary>Answer</summary>

**B.** The environment comes before the file.

- Why not A: The file is only used if the variable is missing.
- Why not C: There is one value.
- Why not D: It is used if no place has a value.
- Ref: [modules/11-structure-settings-and-openapi.md](../modules/11-structure-settings-and-openapi.md#3-settings), https://fastapi.tiangolo.com/tutorial/bigger-applications/

</details>

### Q-FAPI-053 · Structure and OpenAPI · difficulty 2 · multi

Which changes break old clients? (Select two.)

- A) A new required field in the request
- B) A new field in the answer
- C) A new allowed value in the answer
- D) A new optional field in the request

<details><summary>Answer</summary>

**A, C.** Old clients do not send the new field, and they do not know the new value.

- Why not B: Clients ignore unknown fields.
- Why not D: It may be missing.
- Ref: [modules/11-structure-settings-and-openapi.md](../modules/11-structure-settings-and-openapi.md#6-changes-that-break-clients), https://fastapi.tiangolo.com/tutorial/bigger-applications/

</details>

### Q-FAPI-054 · Structure and OpenAPI · difficulty 3 · scenario

An application with a database pool in its lifespan is mounted into another one. The first request fails because the pool does not exist. Why?

- A) The path is wrong
- B) The lifespan of a mounted application is not started
- C) The pool is too small
- D) Mounted applications cannot use a database

<details><summary>Answer</summary>

**B.** Only the lifespan of the outer application runs.

- Why not A: The request reached the application.
- Why not C: It was never opened.
- Why not D: They can, if the outer lifespan opens the pool.
- Ref: [modules/11-structure-settings-and-openapi.md](../modules/11-structure-settings-and-openapi.md#4-applications-inside-of-applications), https://fastapi.tiangolo.com/tutorial/bigger-applications/

</details>

### Q-FAPI-055 · Structure and OpenAPI · difficulty 3 · single

What does the start of a service show if a `SecretStr` with `min_length=16` gets a short value and no other option is set?

- A) An error that contains the value
- B) A warning, and the service starts
- C) An error with stars instead of the value
- D) Nothing

<details><summary>Answer</summary>

**A.** The error of Pydantic shows the input before it became a `SecretStr`.

- Why not B: The settings are not created.
- Why not C: The stars appear only when a valid value is printed.
- Why not D: The check fails.
- Ref: [modules/11-structure-settings-and-openapi.md](../modules/11-structure-settings-and-openapi.md#3-settings), https://fastapi.tiangolo.com/tutorial/bigger-applications/

</details>

## D12 · Testing

### Q-FAPI-056 · Testing · difficulty 1 · single

A test uses `client = TestClient(app)` without `with`. What is missing?

- A) The JSON format
- B) The lifespan
- C) The status codes
- D) The validation

<details><summary>Answer</summary>

**B.** The start and the end of the application run only with `with`.

- Why not A: It works as usual.
- Why not C: They work as usual.
- Why not D: It works as usual.
- Ref: [modules/12-testing-and-observability.md](../modules/12-testing-and-observability.md#1-which-test-answers-which-question), https://fastapi.tiangolo.com/tutorial/testing/

</details>

### Q-FAPI-057 · Testing · difficulty 2 · single

Which test can show that two requests at the same time do not both get the last seat?

- A) A check of the types
- B) Many parallel requests to a real server with a real database
- C) A call of the function
- D) `TestClient` with one request

<details><summary>Answer</summary>

**B.** Only there do transactions really overlap.

- Why not A: Types do not describe time.
- Why not C: It runs alone.
- Why not D: It is one request.
- Ref: [modules/12-testing-and-observability.md](../modules/12-testing-and-observability.md#1-which-test-answers-which-question), https://fastapi.tiangolo.com/tutorial/testing/

</details>

### Q-FAPI-058 · Testing · difficulty 2 · scenario

The database is slow for a minute. All processes of the service are restarted, and the problem lasts for ten minutes. What was wrong?

- A) The ready check has a time limit
- B) The database is too small
- C) The live check asks the database
- D) There are too many logs

<details><summary>Answer</summary>

**C.** A restart does not help the database, and all processes connect again at once.

- Why not A: A time limit is right.
- Why not B: It was slow for only a minute.
- Why not D: They do not cause restarts.
- Ref: [modules/12-testing-and-observability.md](../modules/12-testing-and-observability.md#8-health-checks), https://fastapi.tiangolo.com/tutorial/testing/

</details>

### Q-FAPI-059 · Testing · difficulty 3 · single

Why should a metric not contain the full path `/users/48213`?

- A) The path is secret
- B) Metrics cannot contain numbers
- C) It is too long
- D) Each user would create a new time series

<details><summary>Answer</summary>

**D.** The number of time series would grow with each user.

- Why not A: It is not secret in general.
- Why not B: They can contain text with digits.
- Why not C: The length is not the problem.
- Ref: [modules/12-testing-and-observability.md](../modules/12-testing-and-observability.md#6-traces-and-metrics), https://fastapi.tiangolo.com/tutorial/testing/

</details>

### Q-FAPI-060 · Testing · difficulty 3 · multi

Which statements about percentiles from buckets are true? (Select two.)

- A) Counts of several processes can be added
- B) The estimate is in the right bucket
- C) The average of two percentiles is the common percentile
- D) The result is exact

<details><summary>Answer</summary>

**A, B.** Counts are plain sums, and the place inside of the bucket is a guess. For the last bucket, the estimate is its lower end.

- Why not C: It ignores how many requests each process had.
- Why not D: Only the bucket is certain.
- Ref: [modules/12-testing-and-observability.md](../modules/12-testing-and-observability.md#7-how-long-do-requests-take), https://fastapi.tiangolo.com/tutorial/testing/

</details>

## D13 · Deployment

### Q-FAPI-061 · Deployment · difficulty 1 · single

Why does the Dockerfile copy `uv.lock` before the code?

- A) The layer with the packages is then used again if only the code changes
- B) The code needs it for the start
- C) It makes the image safer
- D) The order has no effect

<details><summary>Answer</summary>

**A.** A changed file invalidates only its own layer and the later ones.

- Why not B: It is only needed for the installation.
- Why not C: It is about time, not about safety.
- Why not D: The order decides which layers are built again.
- Ref: [modules/13-deployment-and-performance.md](../modules/13-deployment-and-performance.md#1-an-image), https://fastapi.tiangolo.com/deployment/concepts/

</details>

### Q-FAPI-062 · Deployment · difficulty 2 · scenario

Six processes use `pool_size=10` and `max_overflow=5`. PostgreSQL allows 100 connections. What can happen during a release with old and new processes?

- A) Up to 180 connections are needed, and some fail
- B) The pools share their connections
- C) PostgreSQL adds connections
- D) Nothing, 90 are enough

<details><summary>Answer</summary>

**A.** Six times 15 is 90, and twice that during the release is 180.

- Why not B: Each process has its own pool.
- Why not C: The limit is fixed until a restart.
- Why not D: This is true only without the second set.
- Ref: [modules/13-deployment-and-performance.md](../modules/13-deployment-and-performance.md#2-how-many-processes), https://fastapi.tiangolo.com/deployment/concepts/

</details>

### Q-FAPI-063 · Deployment · difficulty 2 · single

What does the option `--timeout-lame-duck 5` do?

- A) It stops after five requests
- B) The process still answers for five seconds after the stop signal
- C) It closes idle connections after five seconds
- D) It waits five seconds before the start

<details><summary>Answer</summary>

**B.** In this time, the balancer notices that the process will stop.

- Why not A: It counts seconds.
- Why not C: This is `--timeout-keep-alive`.
- Why not D: It is about the stop.
- Ref: [modules/13-deployment-and-performance.md](../modules/13-deployment-and-performance.md#3-a-stop-that-nobody-notices), https://fastapi.tiangolo.com/deployment/concepts/

</details>

### Q-FAPI-064 · Deployment · difficulty 3 · scenario

A limit per address stops nobody. The log shows a new address for each request of an attacker. The service runs with `--forwarded-allow-ips="*"`. What do you change?

- A) Trust only the network of the proxy
- B) A lower limit
- C) Another algorithm for the limit
- D) More processes

<details><summary>Answer</summary>

**A.** Then the service takes the address that the proxy has added and not the invented one.

- Why not B: Each request looks like a new client.
- Why not C: The key is wrong, not the calculation.
- Why not D: They do not change the address.
- Ref: [modules/13-deployment-and-performance.md](../modules/13-deployment-and-performance.md#4-behind-a-proxy), https://fastapi.tiangolo.com/deployment/concepts/

</details>

### Q-FAPI-065 · Deployment · difficulty 3 · ordering

Put the steps of a good stop in order: 1) close the pools, 2) the ready check says 503, 3) finish the running requests, 4) accept no new connections.

- A) 1, 2, 3, 4
- B) 2, 1, 4, 3
- C) 4, 2, 3, 1
- D) 2, 4, 3, 1

<details><summary>Answer</summary>

**D.** First the balancer must know, then new work stops, then old work ends, and the resources are closed last.

- Why not A: Running requests still need the pools.
- Why not B: The pools are closed too early.
- Why not C: The balancer would send requests to a closed port.
- Ref: [modules/13-deployment-and-performance.md](../modules/13-deployment-and-performance.md#3-a-stop-that-nobody-notices), https://fastapi.tiangolo.com/deployment/concepts/

</details>

## Mock interview (39 questions, 50 minutes)

Interviews have no official format. This one covers all topics. Close all documents and answer first, then compare with the scoring key.

1. [Q-FAPI-004](#q-fapi-004--asgi-and-requests--difficulty-3--scenario) · D1 · Body before dependencies
2. [Q-FAPI-009](#q-fapi-009--path-operations--difficulty-3--scenario) · D2 · Tree of routers
3. [Q-FAPI-015](#q-fapi-015--models--difficulty-3--multi) · D3 · Effect of a return type
4. [Q-FAPI-019](#q-fapi-019--dependencies--difficulty-3--scenario) · D4 · Returned error
5. [Q-FAPI-020](#q-fapi-020--dependencies--difficulty-3--scenario) · D4 · Pool that blocks itself
6. [Q-FAPI-024](#q-fapi-024--async-and-threads--difficulty-3--scenario) · D5 · Threads against connections
7. [Q-FAPI-025](#q-fapi-025--async-and-threads--difficulty-3--single) · D5 · Time limit and threads
8. [Q-FAPI-027](#q-fapi-027--persistence--difficulty-2--scenario) · D6 · Relation that is not loaded
9. [Q-FAPI-028](#q-fapi-028--persistence--difficulty-2--scenario) · D6 · Unique address
10. [Q-FAPI-029](#q-fapi-029--persistence--difficulty-3--single) · D6 · Sum of the pools
11. [Q-FAPI-030](#q-fapi-030--persistence--difficulty-3--ordering) · D6 · Order of a rename
12. [Q-FAPI-032](#q-fapi-032--security--difficulty-2--scenario) · D7 · Invoice of another company
13. [Q-FAPI-033](#q-fapi-033--security--difficulty-2--multi) · D7 · Safe decoding
14. [Q-FAPI-034](#q-fapi-034--security--difficulty-2--scenario) · D7 · Slow sign-in
15. [Q-FAPI-035](#q-fapi-035--security--difficulty-3--scenario) · D7 · Old refresh token
16. [Q-FAPI-037](#q-fapi-037--errors-and-limits--difficulty-2--single) · D8 · Order of middleware
17. [Q-FAPI-038](#q-fapi-038--errors-and-limits--difficulty-2--scenario) · D8 · CORS error for some values
18. [Q-FAPI-039](#q-fapi-039--errors-and-limits--difficulty-3--single) · D8 · Dangerous CORS settings
19. [Q-FAPI-040](#q-fapi-040--errors-and-limits--difficulty-3--scenario) · D8 · Queue that is too long
20. [Q-FAPI-042](#q-fapi-042--streaming--difficulty-2--single) · D9 · Reconnecting
21. [Q-FAPI-043](#q-fapi-043--streaming--difficulty-2--multi) · D9 · WebSocket security
22. [Q-FAPI-044](#q-fapi-044--streaming--difficulty-3--scenario) · D9 · Pause for everybody
23. [Q-FAPI-045](#q-fapi-045--streaming--difficulty-3--ordering) · D9 · Order of resuming
24. [Q-FAPI-047](#q-fapi-047--background-work--difficulty-2--single) · D10 · Status for a started job
25. [Q-FAPI-048](#q-fapi-048--background-work--difficulty-2--scenario) · D10 · Order without a message
26. [Q-FAPI-049](#q-fapi-049--background-work--difficulty-3--scenario) · D10 · Late worker
27. [Q-FAPI-050](#q-fapi-050--background-work--difficulty-3--multi) · D10 · Job table
28. [Q-FAPI-052](#q-fapi-052--structure-and-openapi--difficulty-2--single) · D11 · Two places for a setting
29. [Q-FAPI-053](#q-fapi-053--structure-and-openapi--difficulty-2--multi) · D11 · Breaking changes
30. [Q-FAPI-054](#q-fapi-054--structure-and-openapi--difficulty-3--scenario) · D11 · Pool in a mounted application
31. [Q-FAPI-055](#q-fapi-055--structure-and-openapi--difficulty-3--single) · D11 · Short secret
32. [Q-FAPI-057](#q-fapi-057--testing--difficulty-2--single) · D12 · Last seat
33. [Q-FAPI-058](#q-fapi-058--testing--difficulty-2--scenario) · D12 · Restarts because of the database
34. [Q-FAPI-059](#q-fapi-059--testing--difficulty-3--single) · D12 · Path in a metric
35. [Q-FAPI-060](#q-fapi-060--testing--difficulty-3--multi) · D12 · Buckets
36. [Q-FAPI-062](#q-fapi-062--deployment--difficulty-2--scenario) · D13 · Connections during a release
37. [Q-FAPI-063](#q-fapi-063--deployment--difficulty-2--single) · D13 · Lame duck
38. [Q-FAPI-064](#q-fapi-064--deployment--difficulty-3--scenario) · D13 · New address for each request
39. [Q-FAPI-065](#q-fapi-065--deployment--difficulty-3--ordering) · D13 · Order of a stop

Score one point for each right answer. There is no official passing score. Our own scale: 31 or more is a good sign, below 27 read the modules of the wrong answers again.

## Scoring key

| Question ID | Domain                | Type     | Difficulty | Correct answer | Target module |
| ----------- | --------------------- | -------- | ---------- | -------------- | ------------- |
| Q-FAPI-001  | ASGI and requests     | single   | 1          | B              | Module 01     |
| Q-FAPI-002  | ASGI and requests     | scenario | 2          | B              | Module 01     |
| Q-FAPI-003  | ASGI and requests     | single   | 2          | A              | Module 01     |
| Q-FAPI-004  | ASGI and requests     | scenario | 3          | D              | Module 01     |
| Q-FAPI-005  | ASGI and requests     | multi    | 2          | A, D           | Module 01     |
| Q-FAPI-006  | Path operations       | single   | 1          | B              | Module 02     |
| Q-FAPI-007  | Path operations       | scenario | 2          | B              | Module 02     |
| Q-FAPI-008  | Path operations       | scenario | 2          | D              | Module 02     |
| Q-FAPI-009  | Path operations       | scenario | 3          | C              | Module 02     |
| Q-FAPI-010  | Path operations       | multi    | 2          | A, C           | Module 02     |
| Q-FAPI-011  | Models                | single   | 1          | A              | Module 03     |
| Q-FAPI-012  | Models                | scenario | 2          | C              | Module 03     |
| Q-FAPI-013  | Models                | single   | 2          | A              | Module 03     |
| Q-FAPI-014  | Models                | scenario | 2          | A              | Module 03     |
| Q-FAPI-015  | Models                | multi    | 3          | A, C           | Module 03     |
| Q-FAPI-016  | Dependencies          | single   | 1          | B              | Module 04     |
| Q-FAPI-017  | Dependencies          | scenario | 2          | B              | Module 04     |
| Q-FAPI-018  | Dependencies          | single   | 2          | C              | Module 04     |
| Q-FAPI-019  | Dependencies          | scenario | 3          | A              | Module 04     |
| Q-FAPI-020  | Dependencies          | scenario | 3          | D              | Module 04     |
| Q-FAPI-021  | Async and threads     | single   | 1          | C              | Module 05     |
| Q-FAPI-022  | Async and threads     | scenario | 2          | B              | Module 05     |
| Q-FAPI-023  | Async and threads     | single   | 2          | B              | Module 05     |
| Q-FAPI-024  | Async and threads     | scenario | 3          | C              | Module 05     |
| Q-FAPI-025  | Async and threads     | single   | 3          | D              | Module 05     |
| Q-FAPI-026  | Persistence           | single   | 1          | C              | Module 06     |
| Q-FAPI-027  | Persistence           | scenario | 2          | D              | Module 06     |
| Q-FAPI-028  | Persistence           | scenario | 2          | C              | Module 06     |
| Q-FAPI-029  | Persistence           | single   | 3          | D              | Module 06     |
| Q-FAPI-030  | Persistence           | ordering | 3          | D              | Module 06     |
| Q-FAPI-031  | Security              | single   | 1          | D              | Module 07     |
| Q-FAPI-032  | Security              | scenario | 2          | A              | Module 07     |
| Q-FAPI-033  | Security              | multi    | 2          | A, D           | Module 07     |
| Q-FAPI-034  | Security              | scenario | 2          | C              | Module 07     |
| Q-FAPI-035  | Security              | scenario | 3          | B              | Module 07     |
| Q-FAPI-036  | Errors and limits     | single   | 1          | C              | Module 08     |
| Q-FAPI-037  | Errors and limits     | single   | 2          | D              | Module 08     |
| Q-FAPI-038  | Errors and limits     | scenario | 2          | C              | Module 08     |
| Q-FAPI-039  | Errors and limits     | single   | 3          | C              | Module 08     |
| Q-FAPI-040  | Errors and limits     | scenario | 3          | A              | Module 08     |
| Q-FAPI-041  | Streaming             | single   | 1          | D              | Module 09     |
| Q-FAPI-042  | Streaming             | single   | 2          | C              | Module 09     |
| Q-FAPI-043  | Streaming             | multi    | 2          | A, C           | Module 09     |
| Q-FAPI-044  | Streaming             | scenario | 3          | B              | Module 09     |
| Q-FAPI-045  | Streaming             | ordering | 3          | B              | Module 09     |
| Q-FAPI-046  | Background work       | single   | 1          | D              | Module 10     |
| Q-FAPI-047  | Background work       | single   | 2          | B              | Module 10     |
| Q-FAPI-048  | Background work       | scenario | 2          | D              | Module 10     |
| Q-FAPI-049  | Background work       | scenario | 3          | A              | Module 10     |
| Q-FAPI-050  | Background work       | multi    | 3          | B, D           | Module 10     |
| Q-FAPI-051  | Structure and OpenAPI | single   | 1          | B              | Module 11     |
| Q-FAPI-052  | Structure and OpenAPI | single   | 2          | B              | Module 11     |
| Q-FAPI-053  | Structure and OpenAPI | multi    | 2          | A, C           | Module 11     |
| Q-FAPI-054  | Structure and OpenAPI | scenario | 3          | B              | Module 11     |
| Q-FAPI-055  | Structure and OpenAPI | single   | 3          | A              | Module 11     |
| Q-FAPI-056  | Testing               | single   | 1          | B              | Module 12     |
| Q-FAPI-057  | Testing               | single   | 2          | B              | Module 12     |
| Q-FAPI-058  | Testing               | scenario | 2          | C              | Module 12     |
| Q-FAPI-059  | Testing               | single   | 3          | D              | Module 12     |
| Q-FAPI-060  | Testing               | multi    | 3          | A, B           | Module 12     |
| Q-FAPI-061  | Deployment            | single   | 1          | A              | Module 13     |
| Q-FAPI-062  | Deployment            | scenario | 2          | A              | Module 13     |
| Q-FAPI-063  | Deployment            | single   | 2          | B              | Module 13     |
| Q-FAPI-064  | Deployment            | scenario | 3          | A              | Module 13     |
| Q-FAPI-065  | Deployment            | ordering | 3          | D              | Module 13     |
