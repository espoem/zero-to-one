"""Proofs for Module 01: ASGI and the request path."""

from typing import Any

import anyio
import httpx2
import pytest
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import FastAPIError
from fastapi.testclient import TestClient
from starlette.applications import Starlette
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from apps import documents, raw_asgi
from support import running


def call(app: ASGIApp, method: str, path: str, body: bytes = b"") -> list[Message]:
    """Plays the server: calls `app` once and returns the messages that it sends."""
    sent: list[Message] = []
    scope = {
        "type": "http",
        "method": method,
        "path": path,
        "query_string": b"",
        "headers": [(b"content-type", b"application/json")],
    }

    async def receive() -> Message:
        return {"type": "http.request", "body": body, "more_body": False}

    async def send(message: Message) -> None:
        sent.append(message)

    async def main() -> None:
        await app(scope, receive, send)

    anyio.run(main)
    return sent


def test_an_application_is_a_function_with_three_arguments() -> None:
    start, body = call(raw_asgi.app, "PUT", "/files/7", b"12345")
    assert (start["type"], start["status"]) == ("http.response.start", 200)
    assert body == {"type": "http.response.body", "body": b"PUT /files/7 with 5 bytes\n"}


def test_a_fastapi_application_is_the_same_kind_of_function() -> None:
    assert isinstance(documents.app, Starlette)
    start, body = call(documents.app, "GET", "/documents/1")
    assert start["status"] == 200
    assert (b"content-type", b"application/json") in start["headers"]
    assert body["body"] == b'{"title":"Contract","pages":12,"id":1}'


def test_a_real_server_runs_both_applications() -> None:
    with running(raw_asgi.app) as url:
        assert httpx2.post(f"{url}/x", content=b"abc").text == "POST /x with 3 bytes\n"
    with running(documents.app) as url:
        assert httpx2.get(f"{url}/documents/1").json()["title"] == "Contract"
        assert httpx2.get(f"{url}/documents/99").status_code == 404
        wrong = httpx2.post(f"{url}/documents", json={"title": "", "pages": 0})
        assert wrong.status_code == 422
        assert [error["loc"] for error in wrong.json()["detail"]] == [
            ["body", "title"],
            ["body", "pages"],
        ]


async def body_first(scope: Scope, receive: Receive, send: Send) -> None:
    await send({"type": "http.response.body", "body": b"hello"})


async def fail_in_the_middle(scope: Scope, receive: Receive, send: Send) -> None:
    await send({"type": "http.response.start", "status": 200, "headers": []})
    await send({"type": "http.response.body", "body": b"first half", "more_body": True})
    raise RuntimeError("the database is gone")


async def promise_too_much(scope: Scope, receive: Receive, send: Send) -> None:
    headers = [(b"content-length", b"100")]
    await send({"type": "http.response.start", "status": 200, "headers": headers})
    await send({"type": "http.response.body", "body": b"short"})


def test_a_failure_before_the_start_becomes_an_error_500() -> None:
    with running(body_first) as url:
        assert httpx2.get(url).status_code == 500


@pytest.mark.parametrize("app", [fail_in_the_middle, promise_too_much])
def test_a_failure_after_the_start_cuts_an_answer_with_status_200(app: ASGIApp) -> None:
    with running(app) as url, httpx2.stream("GET", url) as response:
        assert response.status_code == 200
        with pytest.raises(httpx2.RemoteProtocolError):
            response.read()


def test_a_wrong_signature_fails_when_the_file_is_loaded() -> None:
    app = FastAPI()

    class Connection:
        pass

    with pytest.raises(FastAPIError, match="Invalid args for response field"):

        @app.get("/")
        async def read(connection: Connection) -> None: ...


def test_middleware_runs_around_the_route_and_the_last_one_added_is_the_first() -> None:
    app = FastAPI()
    order: list[str] = []

    def note(name: str) -> Any:
        async def middleware(request: Request, call_next: Any) -> Any:
            order.append(f"{name} in")
            response = await call_next(request)
            order.append(f"{name} out")
            return response

        return middleware

    app.middleware("http")(note("first added"))
    app.middleware("http")(note("last added"))

    @app.get("/")
    async def read() -> None:
        order.append("function")

    TestClient(app).get("/")
    assert order == [
        "last added in",
        "first added in",
        "function",
        "first added out",
        "last added out",
    ]


def test_the_body_is_read_before_a_dependency_can_refuse_the_user() -> None:
    app = FastAPI()
    received = 0

    def refuse() -> None:
        raise HTTPException(403)

    @app.post("/", dependencies=[Depends(refuse)])
    async def create(document: dict[str, str]) -> None: ...

    async def count(scope: Scope, receive: Receive, send: Send) -> None:
        async def counted() -> Message:
            nonlocal received
            message = await receive()
            received += len(message["body"])
            return message

        await app(scope, counted, send)

    body = b'{"text": "' + b"x" * 1_000_000 + b'"}'
    answer = TestClient(count).post("/", content=body, headers={"content-type": "application/json"})
    assert answer.status_code == 403
    assert received == len(body)


def test_after_the_answer_receive_says_that_the_client_is_gone() -> None:
    received: list[str] = []

    async def curious(scope: Scope, receive: Receive, send: Send) -> None:
        await send({"type": "http.response.start", "status": 204, "headers": []})
        await send({"type": "http.response.body"})
        received.append((await receive())["type"])

    with running(curious) as url:
        assert httpx2.get(url).status_code == 204
    assert received == ["http.disconnect"]


def test_the_schema_is_kept_until_a_route_is_added() -> None:
    app = FastAPI()
    assert app.openapi_schema is None
    schema = TestClient(app).get("/openapi.json").json()
    assert schema["openapi"] == "3.1.0"
    assert app.openapi() is app.openapi()

    @app.get("/late")
    async def late() -> None: ...

    assert TestClient(app).get("/late").status_code == 200
    assert "/late" in TestClient(app).get("/openapi.json").json()["paths"]
