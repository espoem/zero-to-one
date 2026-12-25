"""Proofs for Module 06 that need no server: the behaviour of sessions, with SQLite in memory."""

import asyncio
import gc
from collections.abc import Awaitable, Callable

import pytest
from pydantic import ValidationError
from sqlalchemy import event, select, text, update
from sqlalchemy.exc import (
    IntegrityError,
    InvalidRequestError,
    PendingRollbackError,
    StatementError,
)
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.orm import selectinload
from sqlalchemy.orm.exc import StaleDataError

from apps.library import Base, Comment, Document, DocumentWithComments


def with_session[T](
    work: Callable[[AsyncSession, list[str]], Awaitable[T]], expire_on_commit: bool = False
) -> T:
    """Runs `work` with three documents, two comments each, and a list of all SQL statements."""

    async def main() -> T:
        engine = create_async_engine("sqlite+aiosqlite://")
        statements: list[str] = []
        try:
            async with engine.begin() as connection:
                await connection.run_sync(Base.metadata.create_all)
            async with AsyncSession(engine, expire_on_commit=expire_on_commit) as session:
                for name in "abc":
                    comments = [Comment(text="1"), Comment(text="2")]
                    session.add(Document(title=name, body="", comments=comments))
                await session.commit()
                session.expunge_all()

                @event.listens_for(engine.sync_engine, "before_cursor_execute")
                def remember(*arguments: object) -> None:
                    statements.append(str(arguments[2]))

                return await work(session, statements)
        finally:
            await engine.dispose()

    return asyncio.run(main())


def test_all_comments_arrive_with_one_more_query() -> None:
    async def work(session: AsyncSession, statements: list[str]) -> tuple[int, int]:
        query = select(Document).options(selectinload(Document.comments))
        documents = (await session.scalars(query)).all()
        return sum(len(document.comments) for document in documents), len(statements)

    assert with_session(work) == (6, 2)


def test_a_relation_that_was_not_loaded_is_an_error() -> None:
    async def work(session: AsyncSession, _: list[str]) -> None:
        document = (await session.scalars(select(Document))).first()
        assert document is not None
        with pytest.raises(InvalidRequestError, match="raise_on_sql"):
            print(document.comments)
        with pytest.raises(ValidationError, match="Error extracting attribute"):
            DocumentWithComments.model_validate(document)

    with_session(work)


@pytest.mark.filterwarnings("ignore::pytest.PytestUnraisableExceptionWarning")
def test_after_a_commit_the_attributes_need_a_query_by_default() -> None:
    async def work(session: AsyncSession, _: list[str]) -> str:
        document = (await session.scalars(select(Document))).first()
        assert document is not None
        await session.commit()
        return document.title

    assert with_session(work, expire_on_commit=False) == "a"
    with pytest.raises(StatementError, match="MissingGreenlet"):
        with_session(work, expire_on_commit=True)
    gc.collect()  # the call that could not wait leaves a coroutine behind


def test_a_session_returns_the_object_that_it_already_has() -> None:
    async def work(session: AsyncSession, _: list[str]) -> list[str]:
        query = select(Document).where(Document.title == "a")
        first = (await session.scalars(query)).one()
        await session.execute(text("UPDATE document SET body = 'new' WHERE title = 'a'"))
        old = (await session.scalars(query)).one()
        assert old is first
        seen = [old.body]
        await session.scalars(query.execution_options(populate_existing=True))
        return [*seen, first.body]

    assert with_session(work) == ["", "new"]


def test_after_an_error_the_session_needs_a_rollback() -> None:
    async def work(session: AsyncSession, _: list[str]) -> int:
        session.add(Document(title="a", body="again"))
        with pytest.raises(IntegrityError):
            await session.flush()
        with pytest.raises(PendingRollbackError):
            await session.scalars(select(Document))
        await session.rollback()
        return len((await session.scalars(select(Document))).all())

    assert with_session(work) == 3


def test_after_an_error_in_a_savepoint_the_transaction_continues() -> None:
    async def work(session: AsyncSession, _: list[str]) -> int:
        session.add(Document(title="before", body=""))
        with pytest.raises(IntegrityError):
            async with session.begin_nested():
                session.add(Document(title="a", body="again"))
        return len((await session.scalars(select(Document))).all())

    assert with_session(work) == 4


def test_an_old_version_changes_no_row() -> None:
    async def work(session: AsyncSession, statements: list[str]) -> None:
        document = (await session.scalars(select(Document))).first()
        assert document is not None
        other = update(Document).where(Document.id == document.id).values(version=2)
        await session.execute(other, execution_options={"synchronize_session": False})
        document.body = "mine"
        with pytest.raises(StaleDataError):
            await session.flush()
        assert "WHERE document.id = ? AND document.version = ?" in statements[-1]

    with_session(work)
