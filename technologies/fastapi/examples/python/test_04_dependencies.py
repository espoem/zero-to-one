"""Proofs for Module 04: dependencies and the lifetime of resources."""

from collections.abc import AsyncIterator, Iterator
from typing import Annotated, Any

import anyio
import httpx2
import pytest
from fastapi import BackgroundTasks, Depends, FastAPI, HTTPException, params
from fastapi.exceptions import DependencyScopeError, FastAPIError
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.testclient import TestClient

from apps.resources import Pool, app, open_pool

EDITOR = {"x-role": "editor"}


@pytest.fixture
def client() -> Iterator[TestClient]:
    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client


def tracked(log: list[str], name: str, scope: Any = None) -> params.Depends:
    async def dependency() -> AsyncIterator[str]:
        log.append(f"open {name}")
        try:
            yield name
        finally:
            log.append(f"close {name}")

    result: params.Depends = Depends(dependency, scope=scope)
    return result


def test_the_three_scopes_close_at_three_moments() -> None:
    log: list[str] = []
    example = FastAPI()

    @example.get("/")
    async def read(
        tasks: BackgroundTasks,
        _pool: Annotated[str, tracked(log, "lifespan", "lifespan")],
        _request: Annotated[str, tracked(log, "request")],
        _function: Annotated[str, tracked(log, "function", "function")],
    ) -> StreamingResponse:
        async def content() -> AsyncIterator[bytes]:
            log.append("send the answer")
            yield b"x"

        tasks.add_task(log.append, "background task")
        return StreamingResponse(content(), background=tasks)

    with TestClient(example) as test_client:
        test_client.get("/")
        log.append("shutdown")
    assert log == [
        "open lifespan",
        "open request",
        "open function",
        "close function",
        "send the answer",
        "background task",
        "close request",
        "shutdown",
        "close lifespan",
    ]


def test_a_failed_commit_reaches_the_client(client: TestClient) -> None:
    assert client.post("/documents?title=a", headers=EDITOR).status_code == 201
    assert client.post("/documents?title=a", headers=EDITOR).status_code == 500
    assert client.get("/documents").json() == ["a"]


def test_a_commit_after_the_response_fails_in_silence() -> None:
    example = FastAPI()

    async def transaction() -> AsyncIterator[None]:
        yield
        raise RuntimeError("the commit has failed")

    @example.post("/", status_code=201)
    async def create(_: Annotated[None, Depends(transaction)]) -> str:
        return "stored"

    answer = TestClient(example, raise_server_exceptions=False).post("/")
    assert (answer.status_code, answer.json()) == (201, "stored")
    with pytest.raises(RuntimeError, match="commit has failed"):
        TestClient(example).post("/")


def test_an_exception_in_the_endpoint_stores_nothing(client: TestClient) -> None:
    assert client.post("/documents?title=forbidden", headers=EDITOR).status_code == 409
    assert client.get("/documents").json() == []


def test_a_returned_error_response_still_commits() -> None:
    committed: list[bool] = []
    example = FastAPI()

    async def transaction() -> AsyncIterator[None]:
        yield
        committed.append(True)

    @example.get("/returned")
    async def returned(_: Annotated[None, Depends(transaction)]) -> JSONResponse:
        return JSONResponse({"detail": "No"}, status_code=409)

    @example.get("/raised")
    async def raised(_: Annotated[None, Depends(transaction)]) -> None:
        raise HTTPException(409, "No")

    test_client = TestClient(example)
    assert test_client.get("/raised").status_code == 409
    assert committed == []
    assert test_client.get("/returned").status_code == 409
    assert committed == [True]


def test_a_stream_does_not_hold_the_connection(client: TestClient) -> None:
    client.post("/documents?title=a", headers=EDITOR)
    assert client.get("/export").text == "a (0 connections in use)\n"


def test_a_dependency_with_a_setting_guards_a_path(client: TestClient) -> None:
    assert client.post("/documents?title=a").status_code == 403
    assert client.get("/documents").json() == []


def counted(created: list[object]) -> Any:
    async def dependency() -> AsyncIterator[object]:
        created.append(object())
        yield created[-1]

    return dependency


def test_one_request_gets_one_value_unless_the_scopes_differ() -> None:
    created: list[object] = []
    dependency = counted(created)
    example = FastAPI()

    @example.get("/same")
    async def same(
        a: Annotated[Any, Depends(dependency)], b: Annotated[Any, Depends(dependency)]
    ) -> bool:
        return a is b

    @example.get("/mixed")
    async def mixed(
        a: Annotated[Any, Depends(dependency)],
        b: Annotated[Any, Depends(dependency, scope="function")],
    ) -> bool:
        return a is b

    test_client = TestClient(example)
    assert test_client.get("/same").json() is True
    assert len(created) == 1
    assert test_client.get("/mixed").json() is False
    assert len(created) == 3


def test_dependencies_run_even_if_the_input_is_wrong() -> None:
    log: list[str] = []
    example = FastAPI()

    @example.get("/")
    async def read(page: int, _: Annotated[str, tracked(log, "connection")]) -> None:
        log.append("endpoint")

    assert TestClient(example).get("/?page=x").status_code == 422
    assert log == ["open connection", "close connection"]


def test_a_dependency_that_hides_an_exception_loses_the_reason() -> None:
    async def hiding() -> AsyncIterator[None]:
        try:
            yield
        except ValueError:
            pass

    example = FastAPI(dependencies=[Depends(hiding)])

    @example.get("/")
    async def read() -> None:
        raise ValueError("the real reason")

    with pytest.raises(FastAPIError) as caught:
        TestClient(example).get("/")
    assert "the real reason" not in str(caught.value)


def test_lifespan_dependencies_need_a_started_application() -> None:
    with pytest.raises(DependencyScopeError, match="was not initialized"):
        TestClient(app).get("/documents")

    outer = FastAPI()
    outer.mount("/inner", app)
    with TestClient(outer) as test_client, pytest.raises(DependencyScopeError):
        test_client.get("/inner/documents")


def test_a_lifespan_dependency_cannot_use_a_shorter_one() -> None:
    async def settings() -> str:
        return "url"

    async def pool(_: Annotated[str, Depends(settings)]) -> None: ...

    example = FastAPI()
    with pytest.raises(DependencyScopeError, match='scope="lifespan"'):
        example.get("/", dependencies=[Depends(pool, scope="lifespan")])(settings)


def test_a_test_replaces_a_dependency() -> None:
    small = Pool(size=1)
    app.dependency_overrides[open_pool] = lambda: small
    try:
        with TestClient(app) as test_client:
            test_client.post("/documents?title=a", headers=EDITOR)
        with TestClient(app) as test_client:
            assert test_client.get("/documents").json() == ["a"]
    finally:
        app.dependency_overrides.clear()


async def most_at_once(example: FastAPI, requests: int, active: list[int]) -> int:
    transport = httpx2.ASGITransport(example)
    async with (
        httpx2.AsyncClient(transport=transport, base_url="http://test") as test_client,
        anyio.create_task_group() as group,
    ):
        for _ in range(requests):
            group.start_soon(test_client.get, "/")
    return max(active)


def test_a_limit_lets_other_requests_wait() -> None:
    active: list[int] = []
    running = 0

    async def report() -> AsyncIterator[None]:
        nonlocal running
        running += 1
        active.append(running)
        await anyio.sleep(0.001)
        yield
        running -= 1

    example = FastAPI()

    @example.get("/")
    async def read(_: Annotated[None, Depends(report, max_concurrency=3)]) -> None: ...

    assert anyio.run(most_at_once, example, 20, active) == 3
    assert len(active) == 20


def test_a_request_that_needs_two_places_of_one_waits_forever() -> None:
    async def report() -> AsyncIterator[None]:
        yield

    slot = Depends(report, max_concurrency=1, use_cache=False)
    example = FastAPI()

    @example.get("/")
    async def read(_a: Annotated[None, slot], _b: Annotated[None, slot]) -> None: ...

    async def call() -> bool:
        with anyio.move_on_after(0.2) as limit:
            await most_at_once(example, 1, [0])
        return limit.cancelled_caught

    assert anyio.run(call)
