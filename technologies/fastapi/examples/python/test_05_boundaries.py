"""Proofs for Module 05: async and sync boundaries."""

import asyncio
import threading
import time
from collections.abc import AsyncIterator, Awaitable, Callable, Iterator
from contextvars import ContextVar
from typing import Annotated, Any

import anyio.to_thread
import httpx2
import pytest
from fastapi import Depends, FastAPI
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import PlainTextResponse
from fastapi.testclient import TestClient

from apps.boundaries import app, fingerprint
from support import running


def together(example: FastAPI, paths: list[str], threads: int = 40) -> None:
    """Sends all requests at the same time to an application with a small thread pool."""

    async def main() -> None:
        anyio.to_thread.current_default_thread_limiter().total_tokens = threads
        transport = httpx2.ASGITransport(example)
        async with (
            httpx2.AsyncClient(transport=transport, base_url="http://test") as client,
            asyncio.TaskGroup() as group,
        ):
            for path in paths:
                group.create_task(client.get(path))

    asyncio.run(main())


def most_at_once(endpoint: Callable[[Callable[[int], None]], Any], requests: int) -> int:
    """Counts how many calls of an endpoint overlap."""
    active, highest = 0, 0
    lock = threading.Lock()

    def count(change: int) -> None:
        nonlocal active, highest
        with lock:
            active += change
            highest = max(highest, active)

    example = FastAPI()
    example.get("/")(endpoint(count))
    together(example, ["/"] * requests, threads=4)
    return highest


def test_a_blocking_call_in_async_def_stops_all_requests() -> None:
    def endpoint(count: Callable[[int], None]) -> Callable[[], Awaitable[None]]:
        async def read() -> None:
            count(1)
            time.sleep(0.005)
            count(-1)

        return read

    assert most_at_once(endpoint, 10) == 1


def test_def_runs_in_threads_up_to_the_limit_of_the_pool() -> None:
    def endpoint(count: Callable[[int], None]) -> Callable[[], None]:
        def read() -> None:
            count(1)
            time.sleep(0.02)
            count(-1)

        return read

    assert most_at_once(endpoint, 10) == 4


def test_waiting_with_await_needs_no_threads() -> None:
    def endpoint(count: Callable[[int], None]) -> Callable[[], Awaitable[None]]:
        async def read() -> None:
            count(1)
            await asyncio.sleep(0.02)
            count(-1)

        return read

    assert most_at_once(endpoint, 200) == 200


def test_the_default_pool_has_40_threads() -> None:
    async def tokens() -> float:
        return anyio.to_thread.current_default_thread_limiter().total_tokens

    assert asyncio.run(tokens()) == 40


@pytest.mark.parametrize(("max_concurrency", "blocked"), [(None, True), (1, False)])
def test_threads_that_wait_for_a_connection_block_the_one_that_has_it(
    max_concurrency: int | None, blocked: bool
) -> None:
    connections = threading.Semaphore(1)
    failed = []

    def connection() -> Iterator[None]:
        if not connections.acquire(timeout=0.2):
            failed.append("no connection")
            raise TimeoutError
        yield
        connections.release()

    example = FastAPI()
    limited = Depends(connection, scope="function", max_concurrency=max_concurrency)

    @example.get("/")
    def read(_: Annotated[None, limited]) -> str:
        return "done"

    @example.exception_handler(TimeoutError)
    async def no_connection(_request: Any, _error: Any) -> PlainTextResponse:
        return PlainTextResponse("busy", 503)

    together(example, ["/"] * 3, threads=1)
    assert bool(failed) is blocked


user: ContextVar[str] = ContextVar("user", default="nobody")


def test_a_context_variable_from_a_thread_does_not_reach_the_endpoint() -> None:
    def set_in_thread() -> None:
        user.set("Eva")

    async def set_in_loop() -> None:
        user.set("Eva")

    example = FastAPI()

    @example.get("/thread", dependencies=[Depends(set_in_thread)])
    async def after_thread() -> str:
        return user.get()

    @example.get("/loop", dependencies=[Depends(set_in_loop)])
    def after_loop() -> str:
        return user.get()

    client = TestClient(example)
    assert client.get("/thread").json() == "nobody"
    assert client.get("/loop").json() == "Eva"


def test_a_sync_generator_cannot_reset_its_context_variable() -> None:
    def with_user() -> Iterator[None]:
        token = user.set("Eva")
        yield
        user.reset(token)

    example = FastAPI(dependencies=[Depends(with_user)])

    @example.get("/")
    async def read() -> None: ...

    with pytest.raises(ValueError, match="different Context"):
        TestClient(example).get("/")


def test_a_time_limit_does_not_stop_a_thread() -> None:
    finished = threading.Event()

    def slow() -> None:
        time.sleep(0.05)
        finished.set()

    async def main() -> bool:
        with pytest.raises(TimeoutError):
            async with asyncio.timeout(0.01):
                await asyncio.to_thread(slow)
        return finished.is_set()

    assert asyncio.run(main()) is False
    assert finished.wait(1)


def test_abandoned_threads_do_not_count_for_the_limit() -> None:
    release = threading.Event()
    running_now: list[int] = []

    def slow() -> None:
        running_now.append(1)
        release.wait(5)

    async def main() -> None:
        anyio.to_thread.current_default_thread_limiter().total_tokens = 1
        for _ in range(3):
            with pytest.raises(TimeoutError):
                async with asyncio.timeout(0.05):
                    await run_in_threadpool(slow)
        assert len(running_now) == 3
        release.set()

    asyncio.run(main())


def test_move_on_after_waits_for_the_thread() -> None:
    finished = threading.Event()

    def slow() -> None:
        time.sleep(0.05)
        finished.set()

    async def main() -> bool:
        with anyio.move_on_after(0.01):
            await run_in_threadpool(slow)
        return finished.is_set()

    assert asyncio.run(main()) is True


def test_the_endpoint_continues_after_the_client_is_gone() -> None:
    started, finished = threading.Event(), threading.Event()
    example = FastAPI()

    @example.get("/")
    async def read() -> None:
        started.set()
        await asyncio.sleep(0.2)
        finished.set()

    with running(example) as url:
        with pytest.raises(httpx2.ReadTimeout):
            httpx2.get(url, timeout=0.05)
        assert started.is_set()
        assert not finished.is_set()
        assert finished.wait(2)


def test_one_failed_task_cancels_the_others() -> None:
    log: list[str] = []

    async def slow() -> None:
        try:
            await asyncio.sleep(10)
        except asyncio.CancelledError:
            log.append("cancelled")
            raise

    async def broken() -> None:
        await asyncio.sleep(0)
        raise ConnectionError("no answer")

    async def main() -> None:
        async with asyncio.TaskGroup() as group:
            group.create_task(slow())
            group.create_task(broken())

    with pytest.raises(ExceptionGroup) as caught:
        asyncio.run(main())
    assert log == ["cancelled"]
    assert caught.group_contains(ConnectionError)


def test_each_kind_of_work_has_its_place() -> None:
    with TestClient(app) as client:
        size = client.get("/size?name=boundaries.py").json()
        assert client.get("/mixed?name=boundaries.py").json() == size
        assert client.get("/fingerprint?text=a").json() == fingerprint("a")
        assert client.get("/summary").json() == [5, ["Good"]]


def test_a_sync_generator_in_a_dependency_opens_and_closes_in_threads() -> None:
    names: list[str] = []

    def sync_dependency() -> Iterator[None]:
        names.append(threading.current_thread().name)
        yield
        names.append(threading.current_thread().name)

    async def async_dependency() -> AsyncIterator[None]:
        names.append(threading.current_thread().name)
        yield

    example = FastAPI(dependencies=[Depends(sync_dependency), Depends(async_dependency)])

    @example.get("/")
    async def read() -> str:
        return threading.current_thread().name

    loop = TestClient(example).get("/").json()
    assert names[1] == loop
    assert loop not in (names[0], names[2])
