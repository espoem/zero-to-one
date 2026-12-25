# Module 08 — Errors, Middleware and Limits

A service is judged by what it does when something goes wrong. Clients need errors that a program can understand. You need errors that you can find in the log. And the service must refuse work before the work breaks it.

**After this module you can:**

- give all errors one format, also those of FastAPI itself;
- keep business errors free of HTTP;
- write a middleware and place it in the right order;
- set up CORS so that it also works for errors;
- limit the size of a body, the speed of a client and the load of the process.

**You need:** [Module 04](04-dependencies-and-resource-lifetime.md).

---

## 1. One format for all errors

By default, FastAPI answers with `{"detail": …}`. The content of `detail` is a text for an `HTTPException` and a list for wrong input. An unknown error is a plain text. So a client needs three ways to read an error.

The standard RFC 9457 has a common format, **Problem Details**:

```json
{
  "type": "https://errors.example.com/not-enough-pages",
  "title": "Conflict",
  "status": 409,
  "detail": "Only 100 pages are left",
  "request_id": "0f8c…"
}
```

`type` is for programs and never changes. `detail` is for people, and you may improve its text at any time. The content type is `application/problem+json`.

You need four handlers:

```python
@app.exception_handler(HTTPException)             # from starlette.exceptions!
@app.exception_handler(RequestValidationError)
@app.exception_handler(DomainError)
@app.exception_handler(Exception)
```

Register the first one for the class of **Starlette**. An unknown path raises this one and not the subclass of FastAPI.

The complete example is [guarded.py](../examples/python/apps/guarded.py).

> [!WARNING]
> The default answer for wrong input repeats the input. If the password is too short, the answer contains the password, and so does every log that stores answers. Leave out the field `input` in your handler.

---

## 2. Business errors know nothing about HTTP

```python
class NotEnoughPages(DomainError):
    code = "not-enough-pages"


STATUS: dict[type[DomainError], int] = {NotEnoughPages: 409}
```

The rule "only 100 pages are left" is also true in a job without any request. So the function raises `NotEnoughPages`, and one handler at the border turns it into a status.

| Situation | Status |
| --- | --- |
| The form of the input is wrong | 422 |
| The state does not allow it | 409 |
| Not signed in, not allowed | 401, 403 ([Module 07](07-authentication-and-scopes.md#1-who-and-what)) |
| Too many requests from one client | 429 with `Retry-After` |
| The service has too much work | 503 with `Retry-After` |
| Another service did not answer in time | 504 |
| A mistake in your program | 500 without details |

---

## 3. The layers around an endpoint

```mermaid
flowchart TD
    A["server errors: 500, handler for Exception"] --> B["size of the body"]
    B --> C["your middleware, last added first"]
    C --> D["handlers for all other exceptions"]
    D --> E["router, dependencies, endpoint"]
```

An exception travels from the bottom to the top. This order explains three surprises:

1. The handler for `Exception` is **outside** of your middleware. Its answer does not pass through it.
2. An `HTTPException` that you raise **in** a middleware is above the handlers. It becomes a 500. Return a response there instead.
3. If the answer has started, no handler can change it. The connection ends in the middle, and the client sees an incomplete body.

FastAPI writes unknown exceptions to the log of the server even if your handler has answered. So log only what is missing there, such as the request id, and not the traceback again.

---

## 4. Writing a middleware

The short form:

```python
@app.middleware("http")
async def measure(request: Request, call_next) -> Response:
    start = time.perf_counter()
    response = await call_next(request)
    response.headers["server-timing"] = f"app;dur={(time.perf_counter() - start) * 1000:.0f}"
    return response
```

It is easy to write but runs the rest of the application in a second task. So it costs more time, and it does not see context variables that an endpoint has set.

The full form is a class with the interface from [Module 01](01-asgi-and-the-request-path.md):

```python
class RequestId:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        ...
        await self.app(scope, receive, send_with_id)


app.add_middleware(RequestId)
```

Use it for everything that runs on each request.

**The one that you add last runs first.** Read the list from the bottom to the top.

**Middleware or dependency?** A middleware sees all requests, also those for unknown paths, but does not know the endpoint. A dependency knows the path, has typed parameters and appears in the documentation. Sign-in and rules for single paths are dependencies. An id, times and load limits are middleware.

---

## 5. CORS

A browser does not let a page read answers of another domain, unless the answer allows it. **CORS** is the set of headers for that permission.

```python
service = CORSMiddleware(
    app, allow_origins=["https://app.example.com"], allow_methods=["GET", "POST"]
)
```

The usual form is `app.add_middleware(CORSMiddleware, …)`. The example wraps the whole application, because of § 3: an error 500 does not pass through your middleware and has no CORS headers. The browser then reports a CORS problem, and people look for the mistake in the wrong place. With the wrapper, the page sees the 500. Start the server with `main:service`.

> [!CAUTION]
> Never use `allow_origins=["*"]` together with `allow_credentials=True`. The documentation forbids it, but the code does not stop you. It answers every page with its own name, and then every page on the internet can read the data of your signed-in users.

CORS does not protect your service. It only tells browsers which pages may read an answer. A program such as `curl` ignores it.

---

## 6. Limits for clients

**Size.** Without a setting, a body may have any size:

```python
app = FastAPI(max_body_size=64 * 1024)

@app.post("/uploads", max_body_size=20 * 1024 * 1024)      # this path allows more
```

FastAPI (since 0.164) counts the bytes while it reads. So it also stops a body without `Content-Length`. The answer is 413. In the proxy in front, set a limit that also lets the largest path through.

**Speed.** One client should not use up the service, and nobody should try a million passwords. This method needs one number per client:

<!-- algorithm: TAKE lib=../examples/lib/08-rate-limit.ts#take -->

```text
TAKE(free, now, interval, burst)
1   start = max(free, now)                       // a quiet time is not saved
2   wait = start - now - (burst - 1) · interval
3   if wait > 0, return (free, wait)             // no, come back after wait
4   // invariant: in each window, at most burst + length / interval requests were allowed
5   return (start + interval, 0)                 // yes
```

`free` is the moment when everything used so far is paid back. Each allowed request moves it by one interval. The request is refused if it lies too far in the future.

**Optimizations:** A list of all times would need memory for each request. One number per client is enough for the same limit and also gives the exact waiting time for `Retry-After`. The price is that you cannot see how many requests a client has made. A refused request changes nothing, so a client that keeps asking does not make its own wait longer.

Implementation: [TypeScript](../examples/lib/08-rate-limit.ts), [Python](../examples/python/lib/rate_limit.py) and [Scala](../examples/scala/lib/RateLimit.scala). The [model](../examples/tla/08-rate-limit.tla.ts) checks all orders of requests and time steps.

In the example, the numbers are in the memory of one process. With four processes, a client gets four times the limit. For an exact limit, keep the number in a shared store and change it in one step.

Choose the key with care. An address is shared by all people of an office. For the sign-in, use two limits: one for the name and one for the address.

---

## 7. Limits for load

If more requests arrive than the service can handle, a queue grows. Soon every client gives up before its answer is ready. The service works at full speed and helps nobody.

It is better to refuse some requests at once:

```python
if self.active >= self.limit:
    answer = problem(Request(scope), 503, "overloaded", headers={"retry-after": "1"})
    return await answer(scope, receive, send)
```

- Leave out the path for the health check. Otherwise the platform restarts a service that is only busy.
- Find the number with a load test: raise the load until the times grow, and take a little less.
- Uvicorn has a similar option, `--limit-concurrency`. It counts open connections, also idle ones ([Module 13](13-deployment-and-performance.md)).

---

## 8. Then vs now

| Before | Now |
| --- | --- |
| A limit for the body only in the proxy, or your own middleware | `max_body_size` for the application, a router or a path (0.164) |
| Limits for forms were fixed | `form_limits` (0.165) |
| A body without a content type was read as JSON | `strict_content_type=True` (0.132) |
| RFC 7807 | RFC 9457 replaces it, with the same fields |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The CORS problem that was none**

- **Naive assumption / failure mode:** The web page reports "blocked by CORS policy", so the team changes the list of allowed pages again and again.
- **Mechanism and observable signal:** The endpoint raises an exception, and the answer 500 is created outside of the CORS middleware; the browser hides the status and shows only the missing header, while the server log shows the real exception.
- **Production practice and trade-off:** Put CORS around the whole application and look at the request in the server log first; the wrapped object is then the one that the server must start, which is easy to forget in a new deployment.

**Case 2: The service that worked for nobody**

- **Naive assumption / failure mode:** During a sale the service accepts every request, because refusing customers seems wrong.
- **Mechanism and observable signal:** The queue reaches 30 seconds, clients give up after 10 and try again; the processor is fully used, the number of successful orders is close to zero, and the load grows by itself.
- **Production practice and trade-off:** Refuse with 503 as soon as the number of active requests passes a tested limit; some customers see an error at once, but the others get their orders through.

## Expert and Niche Boundary Cases

- **Two forms of 413 — Trigger:** the client sends a `Content-Length` that is too large. **Observable signal:** a plain text instead of your format, and no request id. **Blast radius:** clients that expect JSON in each error. **Decision/containment rule:** clients must look at the status first; an own layer outside of the application can change the format. Proof: [`../examples/python/test_08_errors.py`](../examples/python/test_08_errors.py) › `"test_a_body_that_is_too_large_is_refused_with_and_without_a_length"`.
- **Error in a stream — Trigger:** an exception after the first bytes. **Observable signal:** status 200 with an incomplete body, and `response already started` in the log. **Blast radius:** clients that do not check the end of the data. **Decision/containment rule:** send a last line that says "complete". Proof: [`../examples/python/test_08_errors.py`](../examples/python/test_08_errors.py) › `"test_a_failure_after_the_first_bytes_cuts_the_answer"`.
- **Missing user in the access log — Trigger:** the endpoint sets a `ContextVar`, and a function middleware reads it after `call_next`. **Observable signal:** the log always shows the default value. **Blast radius:** all logs of this middleware. **Decision/containment rule:** write to `request.state`, or use the full form. Proof: [`../examples/python/test_08_errors.py`](../examples/python/test_08_errors.py) › `"test_a_function_middleware_does_not_see_context_changes_of_the_endpoint"`.

## Continuity

- **Previous module:** [Module 07: Authentication and Scopes](07-authentication-and-scopes.md)
- **Next module:** [Module 09: Streaming, SSE and WebSockets](09-streaming-sse-and-websockets.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 8 of the ordered route.
- **Cross-track ownership:** optional reading: [system-design · Module 08](../../../architecture/system-design/modules/08-rate-limiting-load-shedding-and-resilience.md) compares methods for limits across several servers.

---

## Interview Drill

<details><summary>1. How do you give all errors of an API the same format?</summary>

With handlers for the `HTTPException` of Starlette, for `RequestValidationError`, for your own errors and for `Exception`. All of them build the same structure. See [§ 1](#1-one-format-for-all-errors).
</details>

<details><summary>2. Why should a business function not raise `HTTPException`?</summary>

It also runs in jobs and tests without HTTP. It raises an error with a business name, and the border turns it into a status. See [§ 2](#2-business-errors-know-nothing-about-http).
</details>

<details><summary>3. In which order do middlewares run?</summary>

The one that was added last runs first. The handling of unknown errors is outside of all of them. See [§ 3](#3-the-layers-around-an-endpoint).
</details>

<details><summary>4. The browser reports a CORS error, but only sometimes. What do you check?</summary>

Whether the endpoint fails at these moments. An answer 500 does not pass the CORS middleware and has no headers. See [§ 5](#5-cors).
</details>

<details><summary>5. Does CORS protect an API?</summary>

No. It tells browsers which pages may read answers. Every other program can still send requests. See [§ 5](#5-cors).
</details>

<details><summary>6. A client sends 5 GB without `Content-Length`. What happens?</summary>

With `max_body_size`, FastAPI counts while it reads and answers 413 at the limit. Without it, FastAPI reads everything. See [§ 6](#6-limits-for-clients).
</details>

<details><summary>7. What is the difference between 429 and 503?</summary>

429 says that this client asks too often. 503 says that the service has too much work, no matter who asks. Both can carry `Retry-After`. See [§ 7](#7-limits-for-load).
</details>

<details><summary>8. Why is it better to refuse requests under heavy load?</summary>

A long queue means that clients give up before their answer is ready. The work is wasted, and repeated requests add more. See [§ 7](#7-limits-for-load).
</details>
