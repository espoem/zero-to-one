# Module 02 — Path Operations and Parameters

A path operation connects a method and a path with a function. Its parameters say what the request must contain. This module shows where FastAPI looks for each value, how it finds the right function, and what happens with forms and files.

**After this module you can:**

- say for each parameter whether it comes from the path, the query, the body, a header or a form;
- put routes into an order that works;
- divide an application into routers;
- receive files without filling the memory;
- explain why a value is `None`, the default or an error.

**You need:** [Module 01](01-asgi-and-the-request-path.md).

---

## 1. Where a value comes from

```python
@app.put("/items/{item_id}")
async def update(item_id: int, item: Item, notify: bool = False): ...
```

You do not say where the three values are. FastAPI follows these rules:

| The parameter                                                        | Comes from               |
| -------------------------------------------------------------------- | ------------------------ |
| Has the same name as a part of the path                              | The path                 |
| Is a number, text, date, `bool` or another simple type               | The query: `?notify=yes` |
| Is a Pydantic model, a `dict` or a `list`                            | The JSON body            |
| Has the type `UploadFile`                                            | An uploaded file         |
| Has the type `Request`, `Response`, `WebSocket` or `BackgroundTasks` | FastAPI itself           |

For everything else, say it with `Annotated`:

```python
from typing import Annotated
from fastapi import Body, Cookie, Form, Header, Path, Query

document_id: Annotated[int, Path(ge=1)]
tag: Annotated[list[str], Query()] = []
user_agent: Annotated[str | None, Header()] = None
session: Annotated[str | None, Cookie()] = None
title: Annotated[str, Form(min_length=1)]
```

**A list is a body.** This is the most frequent surprise. `tag: list[str]` without `Query()` waits for a JSON body, and `?tag=a&tag=b` is not used.

**`Annotated` is the current way.** Older code writes `q: str = Query(default=None)`. There, the default value of the function is an object of FastAPI, and a direct call in a test gets this object. With `Annotated` the function stays a normal function.

---

## 2. Required, optional and default

| Declaration             | Without a value | `null` in a JSON body |
| ----------------------- | --------------- | --------------------- |
| `q: str`                | Error 422       | Error 422             |
| `q: str \| None`        | Error 422       | `None`                |
| `q: str = "a"`          | `"a"`           | Error 422             |
| `q: str \| None = None` | `None`          | `None`                |

The type says which values are allowed. Only the `=` makes a parameter optional. The last column has worked like this since 0.151; before, `null` gave the default.

**Limits belong to the type.** `Query(ge=1, le=100)`, `min_length`, `pattern` and the other limits of Pydantic work for all kinds of parameters. A limit for the number of rows is not a detail: without `le`, one client can ask for a million.

**Fixed choices** are a `Literal["newest", "oldest"]` or a `StrEnum`. The client gets a list of the allowed values in the error, and the documentation shows them.

Values from the path, the query, headers and forms are text. Pydantic changes them: `"7"` becomes `7`, and `yes`, `on`, `1` and `true` become `True`. In a JSON body the types already exist, and [Module 03](03-pydantic-models-and-serialization.md) shows how strict you can be there.

---

## 3. A group of parameters

Many query parameters become a model:

```python
class Filter(BaseModel):
    model_config = ConfigDict(extra="forbid")

    kind: Kind | None = None
    since: date | None = None
    tag: list[str] = []
    order: Literal["newest", "oldest"] = "newest"
    limit: int = Field(20, ge=1, le=100)


@router.get("")
async def search(filter: Annotated[Filter, Query()]) -> Filter:
    return filter
```

`extra="forbid"` turns a typo into an error. Without it, `?limt=5` is ignored, and the client wonders about 20 rows. Models also work for `Header()`, `Cookie()` and `Form()`. Do not use `forbid` for headers: each client sends some that you did not declare, such as `Host` and `Accept`, so every request gives 422. Cookies of other tools on the same domain have the same effect.

> [!WARNING]
> Since 0.160, `forbid` looks at all parameters of the same kind. A second parameter `q` beside the model, or one in a dependency, is then refused too. Put all of them into the model.

**Headers** have two rules of their own. `user_agent` reads `User-Agent`, because Python names cannot contain a hyphen. A header that really contains an underscore is not used, since proxies treat such names differently. And a header can occur more than once: use `list[str]` to get all of them.

---

## 4. How FastAPI finds the function

It asks the routes in the order of your code and takes the first one that fits. So this is wrong:

```python
@app.get("/documents/{document_id}")   # also fits /documents/latest
async def read(document_id: int): ...

@app.get("/documents/latest")          # never reached
async def latest(): ...
```

A request for `/documents/latest` gives status 422, because `latest` is not a number. Fixed paths go first. The type `int` does not help: FastAPI has already chosen the function when it checks the value.

If you want the check to be a part of the search, write it into the path: `{document_id:int}` fits only digits. `{file_path:path}` fits the rest of the path with all slashes.

Routers form a tree. The search goes through it from top to bottom:

<!-- algorithm: FIND-ROUTE lib=../examples/lib/02-route-tree.ts#findRoute -->

```text
FIND-ROUTE(router, method, path)
1   if router.prefix does not fit the start of path, return nothing
2   rest = path without the prefix
3   partial = nothing
4   for each child of router, in the order of the code
5       // invariant: no child before this one fits both path and method
6       if child is a router
7           found = FIND-ROUTE(child, method, rest)
8           if found is a full match, return found
9           if partial is nothing, partial = found
10      else if child.path fits rest
11          if child.method = method, return (child, 200)
12          if partial is nothing, partial = (child, 405)
13  return partial
```

**Optimizations:** A prefix that does not fit saves all routes below it, so an application with 30 routers of 10 routes compares about 40 paths and not 300. The price is a rule to remember: the order of the routers counts as well as the order inside of them.

Implementation: [TypeScript](../examples/lib/02-route-tree.ts), [Python](../examples/python/lib/route_tree.py) and [Scala](../examples/scala/lib/RouteTree.scala). A property test compares it with FastAPI itself.

The result explains three answers that you see often:

| Status | Meaning |
| --- | --- |
| 404 | No path fits |
| 405 | A path fits, but not with this method; the header `Allow` names the methods of the first one that fits |
| 307 | The path fits with a slash more or less at the end; the client must repeat the request there |

**The redirect can hurt.** Behind a proxy it can point to `http` or to an internal name ([Module 13](13-deployment-and-performance.md)). Use one form everywhere, usually without a slash, and set `redirect_slashes=False` if you prefer a clear 404.

---

## 5. Routers

One file for each subject keeps an application readable:

```python
# documents.py
router = APIRouter(prefix="/documents", tags=["documents"])

@router.get("/{document_id}")
async def read(document_id: Annotated[int, Path(ge=1)]) -> int: ...

# main.py
app = FastAPI()
app.include_router(router)
app.include_router(admin.router, prefix="/admin", dependencies=[Depends(require_admin)])
```

`include_router` can add a prefix, tags, dependencies and answers for the documentation. So the same router can appear twice, for example under `/v1` and `/v2`.

**The routers stay connected.** Since 0.137 `include_router` does not copy the routes. It stores the router itself. Two consequences:

- A route that you add after `include_router` also works.
- `app.routes` is a tree and not a list of all routes. Code that walked through it, for example to print all paths, misses most of them. Use `app.openapi()["paths"]` for the documented HTTP paths or `iter_route_contexts()` for all routes, also WebSockets and paths with `include_in_schema=False`.

**Details of an operation** stand in the decorator: `status_code=201`, `summary`, `deprecated=True`, `responses={404: …}` or `include_in_schema=False`. The text of the function below its name becomes the description. Each operation has an `operationId`, made of the function name, the path and the method. Client generators use it as the name of a function, so [Module 11](11-structure-settings-and-openapi.md) shows how to make it shorter.

---

## 6. Forms

An HTML form does not send JSON. Use `Form()` for each field, or a model with `Annotated[Login, Form()]`. This needs the package `python-multipart`, which `fastapi[standard]` contains.

Browsers have habits that a JSON client does not have:

| The browser sends | FastAPI understands |
| --- | --- |
| An empty text field as `""` | A missing value: the default, or an error if the field is required |
| Nothing for a box without a tick | The default of the field |
| `on` for a box with a tick | `True` |
| An empty name for a file that nobody chose | A missing file |

The second row needs care: declare a box as `= False`. With `= True` it can never be switched off, because "no tick" and "field not sent" look the same.

> [!NOTE]
> These rules changed several times between 0.147 and 0.162. If you use forms, read your version in the release notes and test an empty field, a missing box and a missing file.

One request has one body. You cannot mix form fields with a JSON model. Send the JSON as a file or as a second request.

---

## 7. Files

```python
@router.post("", status_code=201)
async def upload(title: Annotated[str, Form(min_length=1)], file: UploadFile):
    size = 0
    while chunk := await file.read(64 * 1024):
        size += len(chunk)
    return {"title": title, "name": file.filename, "size": size}
```

| Type | Content |
| --- | --- |
| `UploadFile` | A file object: in memory up to 1 MiB, above it in a temporary file on the disk |
| `Annotated[bytes, File()]` | Everything in memory, for small files only |

**Your function starts when the upload is complete.** `UploadFile` saves memory, not time. A slow client keeps the connection for minutes, and a large file fills the disk of the container before your first line runs. Set limits ([Module 08](08-errors-middleware-and-limits.md)). For a body that you want to read while it arrives, take the `Request` and use `request.stream()` ([Module 09](09-streaming-sse-and-websockets.md)).

**Trust nothing that the client says about the file:**

- `file.filename` can be `../../etc/passwd`. Never build a path from it. Create your own name and store the original one as text.
- `file.content_type` is a claim. Look at the first bytes if the type matters.
- `file.size` is measured by the server and is correct.

The temporary file disappears after the request. A `BackgroundTasks` function of the same request can still read it. A worker or a task that you start yourself cannot: store the file first.

**For very large files**, let the client send them directly to an object store with a signed address. Your application then handles only the name and the rights.

---

## 8. Serving a web page

`app.frontend("/", directory="dist")` (0.138) serves the output of a build tool such as Vite. Your path operations always go first. For an unknown path, a browser gets `index.html`, so the router in the page can handle it; a missing script stays a 404.

`app.mount("/static", StaticFiles(directory="static"))` is the simpler tool for a folder with images. Files from a CDN or a proxy are faster than both.

---

## 9. Then vs now

| Then | Now |
| --- | --- |
| `q: str = Query(None)` | `q: Annotated[str \| None, Query()] = None` (0.95) |
| One parameter for each query value | A model with `Query()`, `Header()` or `Cookie()` (0.115) and `Form()` (0.113) |
| `Query(example=…, custom=…)` | `examples=[…]` and `json_schema_extra={…}`; unknown names are an error since 0.155 |
| `include_router` copied all routes | The router stays a part of a tree (0.137) |
| `null` gave the default | `null` is a value and is checked (0.151) |
| `StaticFiles` and an own route for `index.html` | `app.frontend()` (0.138) |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The filter that nobody noticed**

- **Naive assumption / failure mode:** A partner calls the search with `?custommer=17`, and the API answers with status 200, so both sides think that the filter works.
- **Mechanism and observable signal:** Unknown query parameters are ignored by default, so the partner gets the documents of all customers; the only signal is a number of rows that is too high.
- **Production practice and trade-off:** Put the parameters into a model with `extra="forbid"`, so that a typo gives 422; the price is that a new parameter must exist on the server before clients may send it.

**Case 2: The upload that stopped the service**

- **Naive assumption / failure mode:** A team uses `UploadFile`, reads that it does not fill the memory, and sets no limit.
- **Mechanism and observable signal:** Everything above 1 MiB goes to the temporary folder of the container before the function starts; ten large uploads fill the disk, and all requests with files fail with status 400.
- **Production practice and trade-off:** Limit the size in the proxy and in the application, and send large files directly to an object store; the client then needs two requests in place of one.

## Expert and Niche Boundary Cases

- **Forbid beside a parameter — Trigger:** a model with `extra="forbid"` stands beside a single query parameter. **Observable signal:** 422 with `extra_forbidden` for a name that the function declares. **Blast radius:** the endpoint, after an upgrade to 0.160 or later. **Decision/containment rule:** keep all query parameters of an endpoint in one model, also those of dependencies. Proof: [`../examples/python/test_02_parameters.py`](../examples/python/test_02_parameters.py) › `"test_forbid_also_refuses_the_parameters_beside_the_model"`.
- **An underscore in a header — Trigger:** a client sends `x_team` and not `X-Team`. **Observable signal:** the value is `None`, without an error. **Blast radius:** this client only. **Decision/containment rule:** use hyphens in the names of headers; a proxy may drop the others as well. Proof: [`../examples/python/test_02_parameters.py`](../examples/python/test_02_parameters.py) › `"test_headers_change_the_underscore_and_can_repeat"`.
- **Walking through the routes — Trigger:** a tool reads `app.routes` to list paths or to change them. **Observable signal:** it finds only the routes that belong to the application itself. **Blast radius:** checks for rights, metrics and documentation that depend on the list. **Decision/containment rule:** read the paths from the OpenAPI description. Proof: [`../examples/python/test_02_parameters.py`](../examples/python/test_02_parameters.py) › `"test_a_route_added_after_include_router_exists"`.
- **A box that cannot be switched off — Trigger:** a form field has the type `bool` and the default `True`. **Observable signal:** the setting returns to `True` each time the form is saved. **Blast radius:** this setting for all users. **Decision/containment rule:** boxes always have the default `False`. Proof: [`../examples/python/test_02_parameters.py`](../examples/python/test_02_parameters.py) › `"test_an_unchecked_box_uses_the_default"`.

## Continuity

- **Previous module:** [Module 01: ASGI and the Request Path](01-asgi-and-the-request-path.md)
- **Next module:** [Module 03: Pydantic Models and Serialization](03-pydantic-models-and-serialization.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 2 of the ordered route.
- **Cross-track ownership:** optional reading: [system-design · Module 04](../../../architecture/system-design/modules/04-api-design-data-modeling-and-id-generation.md) covers the design of paths, pages and versions.

---

## Interview Drill

<details><summary>1. How does FastAPI decide whether a parameter comes from the path, the query or the body?</summary>

A name that stands in the path comes from the path. Simple types come from the query, models and lists from the body. `Annotated` with `Query()`, `Header()` and others overrules this. See [§ 1](#1-where-a-value-comes-from).
</details>

<details><summary>2. Is `q: str | None` optional?</summary>

No. The type allows `None` as a value, but the parameter is required. Only a default, such as `= None`, makes it optional. See [§ 2](#2-required-optional-and-default).
</details>

<details><summary>3. `/documents/latest` answers with 422. Why?</summary>

A route with `{document_id}` stands before it and takes the request. The first route that fits wins. Move the fixed path up. See [§ 4](#4-how-fastapi-finds-the-function).
</details>

<details><summary>4. When do you get 405 and when 404?</summary>

405 if a path fits but no route with this path has the method. 404 if no path fits. See [§ 4](#4-how-fastapi-finds-the-function).
</details>

<details><summary>5. What is the difference between `UploadFile` and `bytes`?</summary>

`bytes` holds the whole file in memory. `UploadFile` keeps up to 1 MiB there and writes the rest to a temporary file. Both start your function only after the complete upload. See [§ 7](#7-files).
</details>

<details><summary>6. How do you make sure that a typo in a query parameter is noticed?</summary>

With a model for the query and `extra="forbid"`. Then an unknown name gives 422. See [§ 3](#3-a-group-of-parameters).
</details>

<details><summary>7. How do you list all routes of an application?</summary>

From the OpenAPI description. Since 0.137 `app.routes` is a tree with routers inside. See [§ 5](#5-routers).
</details>

<details><summary>8. Which information about an uploaded file can you trust?</summary>

Only the content and its size. The name and the type come from the client. Never use the name in a path. See [§ 7](#7-files).
</details>
