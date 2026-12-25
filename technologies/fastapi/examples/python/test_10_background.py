"""Proofs for Module 10: work after the answer, inside of the web process."""

import asyncio
import threading
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated

import httpx2
import pytest
from fastapi import BackgroundTasks, Depends, FastAPI
from fastapi.testclient import TestClient

from support import running


def test_the_client_has_its_answer_before_the_background_task_ends() -> None:
    release = threading.Event()
    log: list[str] = []
    example = FastAPI()

    @example.post("/")
    async def create(background: BackgroundTasks) -> str:
        background.add_task(work)
        return "created"

    def work() -> None:
        release.wait(5)
        log.append("done")

    with running(example) as url:
        assert httpx2.post(url).json() == "created"
        assert log == []
        release.set()
    assert log == ["done"]  # a normal stop waits for the task


def test_a_failed_background_task_stops_the_next_one_and_the_client_sees_success() -> None:
    log: list[str] = []
    example = FastAPI()

    @example.post("/")
    async def create(background: BackgroundTasks) -> None:
        background.add_task(fail)
        background.add_task(log.append, "second")

    async def fail() -> None:
        raise ConnectionError("the mail server is away")

    answer = TestClient(example, raise_server_exceptions=False).post("/")
    assert answer.status_code == 200
    assert log == []


def test_a_function_scope_is_closed_before_the_background_task_runs() -> None:
    log: list[str] = []
    example = FastAPI()

    async def session() -> AsyncIterator[str]:
        yield "session"
        log.append("session closed")

    @example.post("/")
    async def create(
        background: BackgroundTasks, _: Annotated[str, Depends(session, scope="function")]
    ) -> None:
        background.add_task(log.append, "task")

    TestClient(example).post("/")
    assert log == ["session closed", "task"]


def test_a_stop_with_a_time_limit_ends_the_background_task() -> None:
    log: list[str] = []
    example = FastAPI()

    @example.post("/")
    async def create(background: BackgroundTasks) -> None:
        background.add_task(work)

    async def work() -> None:
        log.append("begin")
        await asyncio.sleep(30)
        log.append("end")

    start = time.monotonic()
    with running(example, timeout_graceful_shutdown=1) as url:
        httpx2.post(url)
    assert time.monotonic() - start < 10
    assert log == ["begin"]


def test_an_error_in_a_task_group_ends_all_its_tasks() -> None:
    """So the loop of a worker must catch the errors of single jobs."""
    log: list[str] = []

    @asynccontextmanager
    async def workers() -> AsyncIterator[None]:
        async with asyncio.TaskGroup() as group:
            group.create_task(good())
            group.create_task(bad())
            yield

    async def good() -> None:
        try:
            await asyncio.sleep(30)
        finally:
            log.append("good was cancelled")

    async def bad() -> None:
        raise ValueError("one bad job")

    async def main() -> None:
        async with workers():
            await asyncio.sleep(30)

    with pytest.raises(ExceptionGroup):
        asyncio.run(main())
    assert log == ["good was cancelled"]


def test_the_server_goes_on_when_a_task_of_the_lifespan_has_failed() -> None:
    log: list[str] = []

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        try:
            async with asyncio.TaskGroup() as group:
                group.create_task(bad())
                yield
        finally:
            log.append("the lifespan has ended")

    async def bad() -> None:
        await asyncio.sleep(0.05)
        raise ValueError("one bad job")

    example = FastAPI(lifespan=lifespan)

    @example.get("/")
    async def read() -> str:
        return "ok"

    with running(example) as url:
        deadline = time.monotonic() + 5
        while not log:
            assert time.monotonic() < deadline
            time.sleep(0.01)
        assert httpx2.get(url).json() == "ok"
