"""Proofs for Module 06 on a real PostgreSQL server."""

import asyncio
import subprocess
import sys
from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager

import httpx2
import psycopg
import pytest
from alembic import command
from sqlalchemy import create_engine, select, text
from sqlalchemy.exc import (
    IntegrityError,
    InvalidRequestError,
    OperationalError,
    TimeoutError,
)
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, create_async_engine

from apps.library import Document, app, database_url
from integration.conftest import alembic_config
from support import running

pytestmark = pytest.mark.integration


@pytest.fixture(scope="module")
def migrated(database: str) -> str:
    command.upgrade(alembic_config(database), "head")
    return database


@pytest.fixture
def url(migrated: str) -> Iterator[str]:
    """The address of a running service with an empty database."""
    app.dependency_overrides[database_url] = lambda: migrated
    with running(app) as address:
        yield address
    app.dependency_overrides.clear()
    engine = create_engine(migrated)
    with engine.begin() as connection:
        connection.execute(text("TRUNCATE document CASCADE"))
    engine.dispose()


@asynccontextmanager
async def engine_for(url: str, **options: object) -> AsyncIterator[AsyncEngine]:
    engine = create_async_engine(url, **options)
    try:
        yield engine
    finally:
        await engine.dispose()


def test_a_document_with_comments_makes_the_round_trip(url: str) -> None:
    created = httpx2.post(f"{url}/documents", json={"title": "a", "comments": ["x", "y"]})
    assert created.status_code == 201
    [document] = httpx2.get(f"{url}/documents").json()
    assert document["comments"] == [{"text": "x"}, {"text": "y"}]
    assert document["version"] == 1


def test_of_two_equal_titles_at_the_same_time_only_one_is_stored(url: str) -> None:
    async def race() -> None:
        async with httpx2.AsyncClient(base_url=url) as api:
            for i in range(100):
                answers = await asyncio.gather(
                    *(api.post("/documents", json={"title": f"t{i}"}) for _ in range(4))
                )
                assert sorted(a.status_code for a in answers) == [201, 409, 409, 409]

    asyncio.run(race())


def test_no_change_gets_lost(url: str) -> None:
    async def race() -> None:
        async with httpx2.AsyncClient(base_url=url) as api:
            created = await api.post("/documents", json={"title": "race"})
            path = f"/documents/{created.json()['id']}"
            for version in range(1, 101):
                answers = await asyncio.gather(
                    *(
                        api.put(path, json={"body": f"{version}-{i}", "version": version})
                        for i in range(4)
                    )
                )
                assert sorted(a.status_code for a in answers) == [200, 409, 409, 409]
                [winner] = [a.json() for a in answers if a.status_code == 200]
                [stored] = (await api.get("/documents")).json()
                assert (stored["body"], stored["version"]) == (winner["body"], version + 1)

    asyncio.run(race())


def test_an_error_ends_the_transaction_unless_a_savepoint_holds_it(migrated: str) -> None:
    async def main() -> list[str]:
        async with engine_for(migrated) as engine, AsyncSession(engine) as session:
            session.add(Document(title="s1", body=""))
            await session.flush()
            with pytest.raises(IntegrityError):
                async with session.begin_nested():
                    session.add(Document(title="s1", body="again"))
            session.add(Document(title="s2", body=""))
            await session.flush()
            titles = list(await session.scalars(select(Document.title).order_by(Document.title)))
            await session.rollback()
            return titles

    assert asyncio.run(main()) == ["s1", "s2"]


def test_one_session_cannot_serve_two_tasks(migrated: str) -> None:
    async def main() -> None:
        async with engine_for(migrated) as engine, AsyncSession(engine) as session:
            await asyncio.gather(
                *(session.execute(text("SELECT pg_sleep(0.05)")) for _ in range(2))
            )

    with pytest.raises(InvalidRequestError, match="already in progress"):
        asyncio.run(main())


def test_a_full_pool_ends_the_wait_with_an_error(migrated: str) -> None:
    async def main() -> None:
        async with (
            engine_for(migrated, pool_size=1, max_overflow=0, pool_timeout=0.1) as engine,
            engine.connect(),
        ):
            await engine.connect()

    with pytest.raises(TimeoutError, match="QueuePool limit of size 1 overflow 0 reached"):
        asyncio.run(main())


@pytest.mark.parametrize("pre_ping", [False, True])
def test_a_ping_replaces_a_connection_that_the_server_has_closed(
    migrated: str, pre_ping: bool
) -> None:
    async def main() -> int:
        async with engine_for(migrated, pool_pre_ping=pre_ping) as engine:
            async with engine.connect() as connection:
                pid = await connection.scalar(text("SELECT pg_backend_pid()"))
            with psycopg.connect(migrated.replace("+psycopg", ""), autocommit=True) as admin:
                admin.execute("SELECT pg_terminate_backend(%s, 5000)", (pid,))
            async with engine.connect() as connection:
                return int(await connection.scalar(text("SELECT 1")) or 0)

    if pre_ping:
        assert asyncio.run(main()) == 1
    else:
        with pytest.raises(OperationalError):
            asyncio.run(main())


def test_the_models_and_the_migrations_describe_the_same_tables(migrated: str) -> None:
    command.check(alembic_config(migrated))


def test_a_waiting_lock_and_an_index_without_locks_block_each_other(migrated: str) -> None:
    async def main() -> None:
        async with (
            engine_for(migrated, isolation_level="AUTOCOMMIT") as engine,
            engine.connect() as first,
            engine.connect() as second,
        ):
            await first.execute(text("SELECT pg_advisory_lock(1)"))
            async with asyncio.TaskGroup() as group:
                group.create_task(second.execute(text("SELECT pg_advisory_lock(1)")))
                await asyncio.sleep(0.1)
                index = text("CREATE INDEX CONCURRENTLY body ON document (body)")
                group.create_task(first.execute(index))

    with pytest.raises(ExceptionGroup) as caught:
        asyncio.run(main())
    assert "deadlock detected" in str(caught.value.exceptions[0])


def test_the_migrations_can_go_back_and_run_in_three_processes(database: str) -> None:
    command.upgrade(alembic_config(database), "head")
    command.downgrade(alembic_config(database), "base")
    # Alembic keeps its state in global variables, so this needs real processes.
    program = (
        "import sys; from alembic import command;"
        "from integration.conftest import alembic_config;"
        "command.upgrade(alembic_config(sys.argv[1]), 'head')"
    )
    processes = [
        subprocess.Popen([sys.executable, "-c", program, database], stderr=subprocess.PIPE)
        for _ in range(3)
    ]
    outputs = [process.communicate(timeout=30)[1].decode() for process in processes]
    assert [process.returncode for process in processes] == [0, 0, 0], outputs
    command.check(alembic_config(database))
