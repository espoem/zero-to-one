"""Proofs for Module 10 on a real PostgreSQL server."""

import asyncio
from collections import Counter
from collections.abc import AsyncIterator, Awaitable, Callable, Iterator
from contextlib import asynccontextmanager
from datetime import timedelta
from typing import Any

import httpx2
import pytest
from alembic import command
from sqlalchemy import insert, select, text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from apps.jobs import Job, JobOut, Worker, app
from apps.library import Document, database_url
from integration.conftest import alembic_config
from support import running

pytestmark = pytest.mark.integration

type Factory = async_sessionmaker[AsyncSession]
MOMENT = timedelta(milliseconds=1)


@pytest.fixture(scope="module")
def migrated(database: str) -> str:
    command.upgrade(alembic_config(database), "head")
    return database


@asynccontextmanager
async def queue(url: str, jobs: int) -> AsyncIterator[Factory]:
    """A database with one document and this number of jobs."""
    engine = create_async_engine(url, pool_size=10)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    try:
        async with factory.begin() as session:
            await session.execute(text("TRUNCATE document, comment, job"))
            document = Document(title="a", body="text")
            session.add(document)
            await session.flush()
            if jobs:
                rows = [{"key": str(n), "document_id": document.id} for n in range(jobs)]
                await session.execute(insert(Job), rows)
        yield factory
    finally:
        await engine.dispose()


async def all_jobs(factory: Factory) -> list[Job]:
    async with factory() as session:
        return list(await session.scalars(select(Job).order_by(Job.id)))


@pytest.fixture
def url(migrated: str) -> Iterator[str]:
    app.dependency_overrides[database_url] = lambda: migrated
    with running(app) as address:
        yield address
    app.dependency_overrides.clear()


def test_a_repeated_request_starts_only_one_job(url: str, migrated: str) -> None:
    async def main() -> None:
        async with queue(migrated, 0) as factory, httpx2.AsyncClient(base_url=url) as api:
            async with factory() as session:
                document = (await session.scalars(select(Document.id))).one()

            async def send(key: str, document_id: int) -> Any:
                headers = {"idempotency-key": key}
                body = {"document_id": document_id}
                return await api.post("/exports", json=body, headers=headers)

            for number in range(100):
                answers = await asyncio.gather(*(send(str(number), document) for _ in range(4)))
                assert [answer.status_code for answer in answers] == [202] * 4
                assert len({answer.headers["location"] for answer in answers}) == 1
            assert len(await all_jobs(factory)) == 100
            job = await api.get(answers[0].headers["location"])
            assert (job.status_code, job.json()["state"]) == (200, "open")
            assert (await send("new", 999_999)).status_code == 404

    asyncio.run(main())


def test_four_workers_do_each_job_once(migrated: str) -> None:
    done: Counter[int] = Counter()

    async def work(job: JobOut) -> str:
        await asyncio.sleep(0)
        done[job.id] += 1
        return f"result {job.id}"

    async def main() -> None:
        async with queue(migrated, 300) as factory:

            async def drain() -> int:
                count = 0
                while await Worker(factory, work).run_next():
                    count += 1
                return count

            counts = await asyncio.gather(*(drain() for _ in range(4)))
            assert sum(counts) == 300
            assert min(counts) > 0
            jobs = await all_jobs(factory)
            assert {(job.state, job.attempt, done[job.id]) for job in jobs} == {("done", 1, 1)}
            assert all(job.result == f"result {job.id}" for job in jobs)

    asyncio.run(main())


def test_the_result_of_a_late_worker_is_refused(migrated: str) -> None:
    async def main() -> None:
        async with queue(migrated, 1) as factory:
            began, release = asyncio.Event(), asyncio.Event()

            async def slow(_: JobOut) -> str:
                began.set()
                await release.wait()
                return "old"

            async def quick(_: JobOut) -> str:
                return "new"

            late = asyncio.create_task(Worker(factory, slow).run_next())
            await began.wait()
            # The process of the first worker stands still for longer than its lease.
            async with factory.begin() as session:
                await session.execute(text("UPDATE job SET free_at = now()"))
            assert await Worker(factory, quick).run_next()
            release.set()
            assert await late
            [job] = await all_jobs(factory)
            assert (job.state, job.attempt, job.result) == ("done", 2, "new")

    asyncio.run(main())


async def fail(_: JobOut) -> str:
    raise ConnectionError("the other service is away")


async def hang(_: JobOut) -> str:
    await asyncio.sleep(60)
    return "never"


@pytest.mark.parametrize("work", [fail, hang])
def test_a_job_that_never_works_ends_as_failed(
    migrated: str, work: Callable[[JobOut], Awaitable[str]]
) -> None:
    async def main() -> None:
        async with queue(migrated, 1) as factory:
            worker = Worker(factory, work, lease=50 * MOMENT, pause=MOMENT)
            for _ in range(4):
                assert await worker.run_next()
                await asyncio.sleep(0.02)
            assert not await worker.run_next()
            [job] = await all_jobs(factory)
            assert (job.state, job.attempt, job.result) == ("failed", 3, None)

    asyncio.run(main())


def test_a_worker_that_must_stop_finishes_its_job_and_takes_no_other(migrated: str) -> None:
    async def main() -> None:
        async with queue(migrated, 2) as factory:
            stop = asyncio.Event()

            async def work(_: JobOut) -> str:
                stop.set()
                await asyncio.sleep(0.05)
                return "done"

            await asyncio.wait_for(Worker(factory, work).run(stop), 5)
            assert sorted(job.state for job in await all_jobs(factory)) == ["done", "open"]

    asyncio.run(main())


def test_no_connection_is_used_during_the_work(migrated: str) -> None:
    async def main() -> None:
        async with queue(migrated, 1) as factory:

            async def work(_: JobOut) -> str:
                async with factory() as session:
                    query = "SELECT count(*) FROM pg_stat_activity WHERE state LIKE 'idle in%'"
                    return str(
                        await session.scalar(text(query + " AND datname = current_database()"))
                    )

            await Worker(factory, work).run_next()
            assert [job.result for job in await all_jobs(factory)] == ["0"]

    asyncio.run(main())
