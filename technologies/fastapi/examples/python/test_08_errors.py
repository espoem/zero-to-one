"""Proofs for Module 08: errors, middleware and limits."""

import asyncio
from collections.abc import Iterator
from contextvars import ContextVar
from typing import Any

import httpx2
import pytest
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from fastapi.testclient import TestClient
from starlette.exceptions import HTTPException as StarletteHTTPException

from apps.guarded import LoadLimit, Print, RateLimit, app, service
from lib.rate_limit import Rate

ORDER = {"pages": 5, "password": "a long password"}
PAGE = {"origin": "https://app.example.com"}


@pytest.fixture
def client() -> TestClient:
    return TestClient(service, raise_server_exceptions=False)


@pytest.fixture
def key(request: pytest.FixtureRequest) -> dict[str, str]:
    return {"x-api-key": request.node.name}


def test_all_errors_have_the_same_form(client: TestClient, key: dict[str, str]) -> None:
    answers = {
        "not-found": client.get("/nothing"),
        "method-not-allowed": client.get("/print"),
        "wrong-input": client.post("/print", json={}, headers=key),
        "not-enough-pages": client.post("/print", json=ORDER | {"pages": 500}, headers=key),
        "internal": client.post("/print", json=ORDER | {"pages": 13}, headers=key),
    }
    assert [answer.status_code for answer in answers.values()] == [404, 405, 422, 409, 500]
    for code, answer in answers.items():
        body = answer.json()
        assert answer.headers["content-type"] == "application/problem+json"
        assert body["type"] == f"https://errors.example.com/{code}"
        assert body["request_id"]
        assert "mistake in the program" not in answer.text


def test_the_handler_leaves_the_traceback_to_the_server(
    client: TestClient, key: dict[str, str], caplog: pytest.LogCaptureFixture
) -> None:
    answer = client.post("/print", json=ORDER | {"pages": 13}, headers=key)
    [record] = [r for r in caplog.records if r.getMessage().startswith("Request")]
    assert answer.json()["request_id"] in record.getMessage()
    assert "ZeroDivisionError" in record.getMessage()
    assert not record.exc_info  # otherwise the log would contain it twice


def test_the_default_answer_sends_the_wrong_password_back(
    client: TestClient, key: dict[str, str]
) -> None:
    example = FastAPI()

    @example.post("/")
    async def create(_: Print) -> None: ...

    wrong = ORDER | {"password": "secret"}
    assert "secret" in TestClient(example).post("/", json=wrong).text
    answer = client.post("/print", json=wrong, headers=key)
    assert answer.status_code == 422
    assert "secret" not in answer.text


def test_an_unknown_error_has_no_cors_headers_unless_cors_is_outside(
    client: TestClient, key: dict[str, str]
) -> None:
    inside = FastAPI()
    inside.add_middleware(CORSMiddleware, allow_origins=[PAGE["origin"]])

    @inside.get("/")
    async def read() -> None:
        raise ZeroDivisionError

    answer = TestClient(inside, raise_server_exceptions=False).get("/", headers=PAGE)
    assert answer.status_code == 500
    assert "access-control-allow-origin" not in answer.headers

    outside = client.post("/print", json=ORDER | {"pages": 13}, headers=key | PAGE)
    assert outside.status_code == 500
    assert outside.headers["access-control-allow-origin"] == PAGE["origin"]


def test_every_page_may_read_answers_if_the_star_meets_cookies() -> None:
    example = FastAPI()
    example.add_middleware(CORSMiddleware, allow_origins=["*"], allow_credentials=True)
    evil = {"origin": "https://evil.example", "cookie": "session=1"}
    headers = TestClient(example).get("/openapi.json", headers=evil).headers
    assert headers["access-control-allow-origin"] == "https://evil.example"
    assert headers["access-control-allow-credentials"] == "true"


def chunks(size: int) -> Iterator[bytes]:
    for _ in range(size // 1024):
        yield b"x" * 1024


def test_a_body_that_is_too_large_is_refused_with_and_without_a_length(client: TestClient) -> None:
    headers = {"content-type": "application/json", "x-api-key": "size"}
    known = client.post("/print", content=b"x" * 65 * 1024, headers=headers)
    unknown = client.post("/print", content=chunks(65 * 1024), headers=headers)
    assert "content-length" not in unknown.request.headers
    assert [known.status_code, unknown.status_code] == [413, 413]
    # With a length, the outermost layer answers. No handler of the application is asked.
    assert known.headers["content-type"] == "text/plain; charset=utf-8"
    assert unknown.headers["content-type"] == "application/problem+json"


def test_an_http_exception_in_a_middleware_becomes_an_error_500() -> None:
    example = FastAPI()

    @example.middleware("http")
    async def guard(_request: Request, _call_next: Any) -> Any:
        raise HTTPException(401)

    client = TestClient(example, raise_server_exceptions=False)
    assert client.get("/").status_code == 500


def test_the_middleware_that_was_added_last_runs_first() -> None:
    log: list[str] = []
    example = FastAPI()

    def named(name: str) -> Any:
        async def middleware(request: Request, call_next: Any) -> Any:
            log.append(name)
            return await call_next(request)

        return middleware

    example.middleware("http")(named("first"))
    example.middleware("http")(named("second"))
    TestClient(example).get("/")
    assert log == ["second", "first"]


def test_a_function_middleware_does_not_see_context_changes_of_the_endpoint() -> None:
    user: ContextVar[str] = ContextVar("user", default="nobody")
    seen: list[str] = []
    example = FastAPI()

    @example.middleware("http")
    async def remember(request: Request, call_next: Any) -> Any:
        response = await call_next(request)
        seen.append(user.get())
        return response

    @example.get("/")
    async def read() -> None:
        user.set("Eva")

    TestClient(example).get("/")
    assert seen == ["nobody"]


def test_a_failure_after_the_first_bytes_cuts_the_answer() -> None:
    example = FastAPI()
    handled: list[Exception] = []

    @example.exception_handler(ValueError)
    async def handler(_request: Request, error: ValueError) -> None:
        handled.append(error)

    @example.get("/")
    async def read() -> StreamingResponse:
        async def content() -> Any:
            yield b"first line\n"
            raise ValueError("too late")

        return StreamingResponse(content())

    with pytest.raises(RuntimeError, match="response already started"):
        TestClient(example).get("/")
    assert handled == []


def test_the_limit_tells_the_client_when_to_come_back() -> None:
    now = 100.0
    limit = RateLimit(Rate(interval=10, burst=2), clock=lambda: now)

    async def ask(client: str) -> int:
        try:
            await limit(client)
        except StarletteHTTPException as error:
            return int((error.headers or {})["retry-after"])
        return 0

    async def main() -> list[int]:
        return [await ask(client) for client in ("a", "a", "a", "b")]

    assert asyncio.run(main()) == [0, 0, 11, 0]
    now += 11
    assert asyncio.run(ask("a")) == 0


def test_a_full_service_refuses_at_once_but_stays_healthy() -> None:
    example = FastAPI()
    release = asyncio.Event()

    @example.get("/work")
    async def work() -> None:
        await release.wait()

    @example.get("/health")
    async def health() -> None: ...

    async def main() -> tuple[list[int], int]:
        transport = httpx2.ASGITransport(LoadLimit(example, limit=3))
        async with httpx2.AsyncClient(transport=transport, base_url="http://test") as client:
            work = [asyncio.create_task(client.get("/work")) for _ in range(5)]
            _, waiting = await asyncio.wait(work, timeout=0.1)
            healthy = (await client.get("/health")).status_code
            assert len(waiting) == 3
            release.set()
            return sorted([(await task).status_code for task in work]), healthy

    assert asyncio.run(main()) == ([200, 200, 200, 503, 503], 200)


def test_the_request_id_is_in_the_header_and_in_the_error() -> None:
    answer = TestClient(app).get("/nothing")
    assert answer.headers["x-request-id"] == answer.json()["request_id"]
