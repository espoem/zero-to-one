# Module 01 — ASGI and the Request Path

FastAPI is a framework for HTTP APIs in Python. You write functions with type hints, and it turns them into checked and documented endpoints. This module shows a complete small application, the interface between it and the server, and the way of a request from the socket to your function and back.

**After this module you can:**

- start an application in development and in production mode;
- say which part does what: Uvicorn, Starlette, Pydantic and FastAPI;
- write an application without a framework and explain `scope`, `receive` and `send`;
- say which layers a request passes, and in which order;
- explain why some failures become an error 500 and others a cut answer.

**You need:** Python functions, classes and type hints. You do not need another web framework.

---

## 1. A complete application

```python
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field


class NewDocument(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    pages: int = Field(ge=1)


class Document(NewDocument):
    id: int


app = FastAPI(title="Documents")
documents: dict[int, Document] = {1: Document(id=1, title="Contract", pages=12)}


@app.get("/documents/{document_id}")
async def read_document(document_id: int) -> Document:
    if document_id not in documents:
        raise HTTPException(404, f"Document {document_id} does not exist")
    return documents[document_id]


@app.post("/documents", status_code=201)
async def create_document(new: NewDocument) -> Document:
    document = Document(id=len(documents) + 1, **new.model_dump())
    documents[document.id] = document
    return document
```

The complete file is [documents.py](../examples/python/apps/documents.py). A function with `@app.get` or `@app.post` is called a **path operation**. The type hints do most of the work:

| You write | FastAPI does |
| --- | --- |
| `document_id: int`, with the same name in the path | Takes the text from the path and makes a number of it |
| `new: NewDocument` | Reads the JSON body and checks each field |
| `-> Document` | Checks what you return and writes it as JSON |
| All of it | Describes the endpoint at `/openapi.json` and shows it at `/docs` |

A wrong request never reaches your function. The client gets status 422 and a list of all mistakes, each with its place:

```json
{ "detail": [{ "type": "string_too_short", "loc": ["body", "title"], "msg": "…" }] }
```

**Start it.** Install FastAPI with its standard tools, then use its command:

```bash
uv add "fastapi[standard]"
uv run fastapi dev main.py    # development
uv run fastapi run main.py    # production
```

|                        | `fastapi dev`                       | `fastapi run`                |
| ---------------------- | ----------------------------------- | ---------------------------- |
| Restart after a change | Yes                                 | No                           |
| Address                | `127.0.0.1`, only this computer     | `0.0.0.0`, the whole network |
| `FASTAPI_ENV`          | Set to `development` if it is empty | Not changed                  |

Without a file, both look for `main.py`, `app.py` or `api.py` with an object called `app` or `api`. For a larger project, name it once in `pyproject.toml`:

```toml
[tool.fastapi]
entrypoint = "documents.main:app"
```

---

## 2. Who does what

```mermaid
flowchart LR
    C["Client"] -->|"HTTP"| U["Uvicorn"]
    U -->|"ASGI"| S["Starlette"]
    S --> F["FastAPI"]
    F --> P["Pydantic"]
    F --> Y["Your function"]
```

| Part | Job |
| --- | --- |
| **Uvicorn** | The server: connections, HTTP, processes |
| **Starlette** | A small web framework: routes, requests, responses, middleware, WebSockets, test client |
| **FastAPI** | Reads your type hints, collects the arguments, runs dependencies, writes the description of the API |
| **Pydantic** | Checks data and turns it into objects and JSON |

The class `FastAPI` inherits from the class `Starlette`. So everything from Starlette also works in FastAPI, and an answer that you miss in the FastAPI documentation is often in that of Starlette.

FastAPI contains no server. You can run the same application with another one, for example Hypercorn or Granian. They all understand one interface: ASGI.

---

## 3. ASGI: the interface to the server

**ASGI** means _Asynchronous Server Gateway Interface_. An application is one asynchronous function with three arguments:

```python
async def app(scope, receive, send): ...
```

| Argument  | Content                                                                      |
| --------- | ---------------------------------------------------------------------------- |
| `scope`   | A dictionary with everything known at the start: type, method, path, headers |
| `receive` | A function that waits for the next message from the client                   |
| `send`    | A function that gives a message to the server                                |

The server calls this function once for each request. For a WebSocket it calls it once for the whole connection, and once more in the life of the process, with the type `lifespan`, for the start and the end ([Module 04](04-dependencies-and-resource-lifetime.md)).

Here is an application without a framework. It counts the bytes of the body ([complete file](../examples/python/apps/raw_asgi.py)):

```python
async def app(scope, receive, send):
    if scope["type"] != "http":
        raise RuntimeError(f"cannot handle {scope['type']}")
    size = 0
    while True:
        message = await receive()
        if message["type"] == "http.disconnect":
            return
        size += len(message.get("body", b""))
        if not message.get("more_body", False):
            break
    answer = f"{size} bytes\n".encode()
    headers = [(b"content-type", b"text/plain"), (b"content-length", b"%d" % len(answer))]
    await send({"type": "http.response.start", "status": 200, "headers": headers})
    await send({"type": "http.response.body", "body": answer})
```

Three things follow from this interface:

- **The body comes in pieces.** Your function can start before the upload is complete, or answer without reading it.
- **Headers are bytes**, and one name can occur more than once. The ASGI server writes the names in lower case.
- **Every layer has the same form.** A middleware is an application that calls another application. This is why middleware for Starlette works in FastAPI and in other ASGI frameworks.

**Its predecessor is WSGI**, the interface of Flask and older Django. There, one thread is busy with one request until the answer is complete. That does not fit WebSockets or thousands of slow connections. [Module 05](05-async-and-sync-boundaries.md) explains what `async` changes.

---

## 4. The order of messages

A response has a strict order: one start with status and headers, then the body in one or more pieces. The last piece has no `more_body`. The server checks it:

<!-- algorithm: ACCEPT lib=../examples/lib/01-response-protocol.ts#accept -->

```text
ACCEPT(state, message)
1   if state.phase is "complete", fail
2   if state.phase is "waiting"
3       if message is not a start, fail
4       return phase "started" with left = the promised length, if there is one
5   if message is not a body, fail
6   left = state.left - size of message            // only with a promised length
7   if left < 0, fail
8   // invariant: sent bytes + left = promised length
9   if more is coming, return phase "started" with left
10  if left > 0, fail
11  return phase "complete"
```

**Optimizations:** The server keeps one number instead of the body, so a file of 10 GB needs no more memory than a short text. The price is that a mistake in the length shows only when the first bytes have left.

Implementation: [TypeScript](../examples/lib/01-response-protocol.ts), [Python](../examples/python/lib/response_protocol.py) and [Scala](../examples/scala/lib/ResponseProtocol.scala).

**The moment of the start decides what the client sees after a failure.**

| Your code fails | The server can still | The client sees |
| --- | --- | --- |
| Before the start | Send another answer | Status 500 |
| After the start | Only close the connection | Status 200 and a body that ends too early |
| After the last piece | Nothing | A correct answer; the error is only in your log |

A normal path operation returns an object, and FastAPI builds the complete answer before it sends the start. So an unexpected exception in your function always gives a 500. This changes when you stream a file or a list: then the status is already out ([Module 09](09-streaming-sse-and-websockets.md)).

The third row matters too: an error in a background task never reaches the client ([Module 10](10-background-work-and-jobs.md)).

---

## 5. The way of a request

FastAPI builds its layers once, at the first message from the server:

```mermaid
flowchart TD
    A["ServerErrorMiddleware: unexpected errors become a 500"] --> B["Limit for the body, if you set one"]
    B --> C["Your middleware, the last one added is the first"]
    C --> D["ExceptionMiddleware: HTTPException becomes its status"]
    D --> E["Router: find the path operation"]
    E --> F["Read the body"]
    F --> G["Run the dependencies and check all values"]
    G --> H["Your function"]
    H --> I["Check the result and write the JSON"]
```

The answer goes back through the same layers in the opposite order. Four consequences:

- **Your middleware sees each request, also one without a route.** It does not yet know which path operation will run.
- **Your middleware sees a finished 404 or 422**, because the layer inside of it has already turned the exception into an answer.
- **An unexpected exception goes through your middleware** to the outermost layer. Code after `call_next` does not run unless you use `try` and `finally`.
- **The body is read before the dependencies run.** A dependency that refuses a user cannot save you from a large upload. Set a limit for the size ([Module 08](08-errors-middleware-and-limits.md)).

---

## 6. At the import and at the request

FastAPI does as much as possible while Python loads your file:

| When | What |
| --- | --- |
| At the import | Each decorator reads the signature, decides where each value comes from, and builds the checks |
| At the first message | The layers of middleware are built |
| At the first visit to `/docs` | The OpenAPI description is built, and again only if you have added routes |
| At each request | Values are collected and checked, dependencies and your function run |

So a wrong signature stops the start and not the first user:

```python
@app.get("/")
async def read(connection: Connection): ...
# FastAPIError: Invalid args for response field! Hint: check that … is a valid Pydantic field type.
```

`Connection` is not a type that Pydantic can read from a request. Usually `Depends` is missing here ([Module 04](04-dependencies-and-resource-lifetime.md)).

It also means that importing the file must not need a database. Tests, tools and the command line import it. Open connections in the lifespan function and not at the top of the file.

---

## 7. The server

Uvicorn chooses the fastest parts that it finds. `fastapi[standard]` installs them:

| Job          | Fast part                 | Without it               |
| ------------ | ------------------------- | ------------------------ |
| Event loop   | `uvloop` (not on Windows) | `asyncio` from Python    |
| Reading HTTP | `httptools`               | `h11`, written in Python |

Things that Uvicorn does for you:

- **It waits for slow clients.** `send` returns only when there is room in the buffer. So a loop that sends a large file does not fill the memory.
- **It stops reading when you do not read.** An upload that nobody receives stays on the side of the client.
- **It ends in order.** After `SIGTERM` it takes no new connections, waits for the running requests and then runs your cleanup.
- **It keeps connections open** for 5 seconds between requests.

After the answer, `receive` gives `http.disconnect`. This tells streaming code that nobody listens any more.

Uvicorn is one process with one event loop. More processes, proxies and limits are in [Module 13](13-deployment-and-performance.md).

---

## 8. When to use FastAPI

FastAPI fits HTTP APIs with typed data, services that wait for databases and other services, and teams that want a description of the API without extra work.

Take something else when you need an admin area, forms and a user model from the first day: Django brings them. For a script with two routes and no data to check, Starlette alone is smaller. FastAPI has no opinion about your database, your folders or your sign-in. You choose them, and the later modules show one good way for each.

---

## 9. Then vs now

| Then | Now |
| --- | --- |
| `uvicorn main:app --reload` | `fastapi dev`; the old command still works |
| `pip install fastapi uvicorn` | `uv add "fastapi[standard]"` with a lock file |
| `response_model=Document` in the decorator | The return type `-> Document`; the argument remains for special cases |
| Python 3.9 and 3.10 | 3.11 or later (3.9 ended with 0.129, 3.10 with 0.162.6) |
| Starlette 0.x | Starlette 1.x is allowed since 0.133 |

**The version number starts with 0.** A new middle number can break your code, a new last number should not. Pin the exact version in a lock file, let your tests run, then move on. Do not pin Starlette yourself: FastAPI says which version it needs.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The report that was only half there**

- **Naive assumption / failure mode:** A team streams a large report and trusts the status code to tell whether it worked.
- **Mechanism and observable signal:** The status 200 left before the database failed in the middle, so the server could only close the connection; clients that do not check the end save half a file, and the access log shows a success.
- **Production practice and trade-off:** Send `content-length` when you know it, or a last line that says "complete", and count errors from the application log; the client has to check this line, which is one more rule in your contract.

**Case 2: The program that needed a database to print its description**

- **Naive assumption / failure mode:** Somebody opens the database connection at the top of `main.py`, because the application needs it anyway.
- **Mechanism and observable signal:** Every import now connects: the tests, the job that writes `openapi.json`, and each worker process; the build fails with a connection error although it needs no data.
- **Production practice and trade-off:** Open connections in the lifespan function, which runs only when a server starts; the code becomes a little longer, and the import stays quick and without effects.

## Expert and Niche Boundary Cases

- **Failure after the start — Trigger:** the application raises an exception after `http.response.start`. **Observable signal:** the client gets status 200 and then an error about an incomplete body. **Blast radius:** all streamed answers. **Decision/containment rule:** do everything that can fail before the first byte, and mark the end of the data. Proof: [`../examples/python/test_01_application_model.py`](../examples/python/test_01_application_model.py) › `"test_a_failure_after_the_start_cuts_an_answer_with_status_200"`.
- **Middleware in the opposite order — Trigger:** you add a second middleware that must run inside of the first. **Observable signal:** it runs outside; for example, the log has no user name yet. **Blast radius:** each request. **Decision/containment rule:** the last one added is the outermost, so add the outermost at the end. Proof: [`../examples/python/test_01_application_model.py`](../examples/python/test_01_application_model.py) › `"test_middleware_runs_around_the_route_and_the_last_one_added_is_the_first"`.
- **A type that cannot come from a request — Trigger:** a parameter has the type of a database session or another plain class. **Observable signal:** `FastAPIError: Invalid args for response field` at the import. **Blast radius:** the application does not start. **Decision/containment rule:** get such objects from a dependency. Proof: [`../examples/python/test_01_application_model.py`](../examples/python/test_01_application_model.py) › `"test_a_wrong_signature_fails_when_the_file_is_loaded"`.

## Continuity

- **Next module:** [Module 02: Path Operations and Parameters](02-path-operations-and-parameters.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 1 of the ordered route.
- **Cross-track ownership:** optional reading: [python · Module 15](../../../languages/python/modules/15-fastapi-and-pydantic-services.md) is a short introduction to the same subject from the side of the language.

---

## Interview Drill

<details><summary>1. What is the difference between FastAPI, Starlette and Uvicorn?</summary>

Uvicorn is the server and speaks HTTP. Starlette is a small web framework with routes and middleware. FastAPI inherits from it and adds checked parameters, dependencies and OpenAPI. See [§ 2](#2-who-does-what).
</details>

<details><summary>2. What is ASGI?</summary>

The interface between a Python server and an asynchronous application: one function with `scope`, `receive` and `send`. Because all sides use it, you can change the server or add a middleware from another project. See [§ 3](#3-asgi-the-interface-to-the-server).
</details>

<details><summary>3. A streamed answer fails in the middle. Which status does the client see?</summary>

200. The status is the first thing that leaves. The server can only close the connection, and the client sees a body that ends too early. See [§ 4](#4-the-order-of-messages).

</details>

<details><summary>4. In which order do two middlewares run?</summary>

The last one added runs first on the way in and last on the way out. See [§ 5](#5-the-way-of-a-request).
</details>

<details><summary>5. A dependency refuses users without rights. Does it also protect you from large uploads?</summary>

No. FastAPI reads the body before the dependencies run. You need a limit for the size, in the server in front or in the application. See [§ 5](#5-the-way-of-a-request).
</details>

<details><summary>6. When does FastAPI find a mistake in the signature of a function?</summary>

While Python loads the file, because the decorator analyses the signature. The process does not start. See [§ 6](#6-at-the-import-and-at-the-request).
</details>

<details><summary>7. What do `fastapi dev` and `fastapi run` do differently?</summary>

`dev` restarts after changes, listens only on your own computer and sets `FASTAPI_ENV` to `development`. `run` does not restart and listens on all addresses. See [§ 1](#1-a-complete-application).
</details>

<details><summary>8. How do you handle the version numbers of FastAPI?</summary>

They start with 0, so a new middle number can contain breaking changes. Pin the version, read the notes and run your tests before each step. See [§ 9](#9-then-vs-now).
</details>
