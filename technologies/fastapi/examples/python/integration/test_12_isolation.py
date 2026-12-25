"""Proofs for Module 12 on a real PostgreSQL server."""

import asyncio
from collections.abc import AsyncIterator

import httpx2
import pytest
from alembic import command
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine

from apps import jobs, library
from integration.conftest import alembic_config

pytestmark = pytest.mark.integration


def test_a_test_can_undo_everything_even_after_a_commit_and_an_error(database: str) -> None:
    command.upgrade(alembic_config(database), "head")

    async def count(session: AsyncSession) -> int:
        return await session.scalar(select(func.count(library.Document.id))) or 0

    async def main() -> None:
        engine = create_async_engine(database)
        async with engine.connect() as connection, connection.begin() as everything:

            async def open_session() -> AsyncIterator[AsyncSession]:
                # `commit` in the application ends only a savepoint.
                async with (
                    AsyncSession(connection, join_transaction_mode="create_savepoint") as session,
                    session.begin(),
                ):
                    yield session

            library.app.dependency_overrides[library.open_session] = open_session
            transport = httpx2.ASGITransport(library.app)
            async with httpx2.AsyncClient(transport=transport, base_url="http://test") as client:
                for status in (201, 409):  # the second one breaks the unique title
                    answer = await client.post("/documents", json={"title": "a"})
                    assert answer.status_code == status
                assert len((await client.get("/documents")).json()) == 1
            await everything.rollback()
        async with AsyncSession(engine) as session:
            assert await count(session) == 0
        await engine.dispose()

    try:
        asyncio.run(main())
    finally:
        library.app.dependency_overrides.clear()


def test_a_number_that_does_not_fit_into_the_column_is_wrong_input(database: str) -> None:
    async def main() -> list[int]:
        engine = create_async_engine(database)

        async def open_session() -> AsyncIterator[AsyncSession]:
            async with AsyncSession(engine) as session:
                yield session

        jobs.app.dependency_overrides[library.open_session] = open_session
        transport = httpx2.ASGITransport(jobs.app, raise_app_exceptions=False)
        async with httpx2.AsyncClient(transport=transport, base_url="http://test") as client:
            paths = [f"/jobs/{number}" for number in (2**31 - 1, 2**31, 10**30)]
            answers = [(await client.get(path)).status_code for path in paths]
        await engine.dispose()
        return answers

    try:
        assert asyncio.run(main()) == [404, 422, 422]
    finally:
        jobs.app.dependency_overrides.clear()
