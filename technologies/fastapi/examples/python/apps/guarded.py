"""One format for all errors, a request id, and limits for size, speed and load."""

import logging
import time
from collections import OrderedDict
from collections.abc import Callable
from http import HTTPStatus
from typing import Annotated, Any
from uuid import uuid4

from fastapi import Depends, FastAPI, Header, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from starlette.datastructures import MutableHeaders
from starlette.exceptions import HTTPException
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from lib.rate_limit import Rate, take

log = logging.getLogger(__name__)


class DomainError(Exception):
    """An error with a name that clients can rely on. It knows nothing about HTTP."""

    code = "error"


class NotEnoughPages(DomainError):
    code = "not-enough-pages"


STATUS: dict[type[DomainError], int] = {NotEnoughPages: 409}


def problem(request: Request, status: int, code: str, **more: Any) -> JSONResponse:
    """The format of RFC 9457."""
    headers = more.pop("headers", None)
    content = {
        "type": f"https://errors.example.com/{code}",
        "title": HTTPStatus(status).phrase,
        "status": status,
        "request_id": request.scope.get("state", {}).get("request_id"),
        **more,
    }
    return JSONResponse(content, status, headers, media_type="application/problem+json")


class RequestId:
    """Gives each request an id. A plain ASGI middleware: no copies, streams pass through."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        request_id = uuid4().hex
        scope.setdefault("state", {})["request_id"] = request_id

        async def send_with_id(message: Message) -> None:
            if message["type"] == "http.response.start":
                MutableHeaders(scope=message)["x-request-id"] = request_id
            await send(message)

        await self.app(scope, receive, send_with_id)


class LoadLimit:
    """Refuses requests at once when too many are in work. Waiting would help nobody."""

    def __init__(self, app: ASGIApp, limit: int) -> None:
        self.app = app
        self.limit = limit
        self.active = 0

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or scope["path"] == "/health":
            return await self.app(scope, receive, send)
        if self.active >= self.limit:
            answer = problem(Request(scope), 503, "overloaded", headers={"retry-after": "1"})
            return await answer(scope, receive, send)
        self.active += 1
        try:
            await self.app(scope, receive, send)
        finally:
            self.active -= 1


class RateLimit:
    """A dependency with a limit per client. It remembers the last 10 000 clients."""

    def __init__(self, rate: Rate, clock: Callable[[], float] = time.monotonic) -> None:
        self.rate = rate
        self.clock = clock
        self.free: OrderedDict[str, float] = OrderedDict()

    async def __call__(self, x_api_key: Annotated[str, Header()]) -> None:
        free, wait = take(self.free.pop(x_api_key, 0), self.clock(), self.rate)
        self.free[x_api_key] = free
        if len(self.free) > 10_000:
            self.free.popitem(last=False)
        if wait:
            raise HTTPException(429, "Too many requests", {"retry-after": str(int(wait) + 1)})


app = FastAPI(max_body_size=64 * 1024)
app.add_middleware(LoadLimit, limit=100)
app.add_middleware(RequestId)  # added last, so it is the outermost of the two


@app.exception_handler(HTTPException)
async def http_error(request: Request, error: HTTPException) -> JSONResponse:
    code = HTTPStatus(error.status_code).phrase.lower().replace(" ", "-")
    return problem(request, error.status_code, code, detail=error.detail, headers=error.headers)


@app.exception_handler(RequestValidationError)
async def wrong_input(request: Request, error: RequestValidationError) -> JSONResponse:
    # Without `input`: it would send a password back and write it into logs.
    errors = [{"at": e["loc"], "code": e["type"], "text": e["msg"]} for e in error.errors()]
    return problem(request, 422, "wrong-input", errors=errors)


@app.exception_handler(DomainError)
async def domain_error(request: Request, error: DomainError) -> JSONResponse:
    return problem(request, STATUS.get(type(error), 400), error.code, detail=str(error))


@app.exception_handler(Exception)
async def unknown_error(request: Request, error: Exception) -> JSONResponse:
    request_id = request.scope.get("state", {}).get("request_id")
    # Without the traceback: the server writes it, because the error goes on to it.
    log.error("Request %s failed with %s", request_id, type(error).__name__)
    return problem(request, 500, "internal")


class Print(BaseModel):
    pages: int = Field(ge=1)
    password: str = Field(min_length=12)


@app.get("/health")
async def health() -> str:
    return "ok"


@app.post("/print", dependencies=[Depends(RateLimit(Rate(interval=1, burst=5)))])
async def print_pages(order: Print) -> str:
    if order.pages > 100:
        raise NotEnoughPages("Only 100 pages are left")
    if order.pages == 13:
        raise ZeroDivisionError("a mistake in the program")
    return "printed"


# The server runs this object, so that also errors 500 and 413 get the CORS headers.
service = CORSMiddleware(
    app, allow_origins=["https://app.example.com"], allow_methods=["GET", "POST"]
)
