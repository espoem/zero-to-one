"""The tables, and everything that changes them.

A document is also its own job: `state`, `attempt` and `free_at` say who may work on it.
"""

from collections.abc import AsyncIterator, Sequence
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Any, Literal
from uuid import UUID, uuid4

from sqlalchemy import DateTime, ForeignKey, Index, LargeBinary, String, func, select, text
from sqlalchemy.dialects.postgresql import JSONB, insert
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from demo.settings import Settings
from lib.job_lease import Lease

CHANNEL = "document_event"

type State = Literal["open", "done", "failed"]
type Factory = async_sessionmaker[AsyncSession]


class Base(DeclarativeBase):
    pass


class Document(Base):
    __tablename__ = "document"
    __table_args__ = (
        Index("ix_document_open", "free_at", postgresql_where=text("state = 'open'")),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True)
    # The same content is stored only once. This also makes a repeated upload harmless.
    sha256: Mapped[bytes] = mapped_column(LargeBinary, unique=True)
    name: Mapped[str]
    content: Mapped[bytes] = mapped_column(LargeBinary, deferred=True, deferred_raiseload=True)
    state: Mapped[State] = mapped_column(String, server_default="open")
    attempt: Mapped[int] = mapped_column(server_default="0")
    earlier_attempts: Mapped[int] = mapped_column(server_default="0")
    free_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    result: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))

    def lease(self) -> Lease:
        return Lease(self.free_at, self.attempt, self.state)

    def store(self, lease: Lease) -> None:
        self.free_at, self.attempt, self.state = lease.free_at, lease.attempt, lease.state


class Event(Base):
    """What happened to a document. The numbers of one document are 1, 2, 3, … without a gap."""

    __tablename__ = "event"

    document_id: Mapped[UUID] = mapped_column(
        ForeignKey("document.id", ondelete="CASCADE"), primary_key=True
    )
    number: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[str]
    data: Mapped[dict[str, Any]] = mapped_column(JSONB)


@asynccontextmanager
async def open_engine(settings: Settings) -> AsyncIterator[AsyncEngine]:
    engine = create_async_engine(
        settings.database_url.get_secret_value(),
        pool_size=settings.pool_size,
        max_overflow=0,
        pool_timeout=3,
        pool_pre_ping=True,
        connect_args={"connect_timeout": 3},
    )
    try:
        yield engine
    finally:
        await engine.dispose()


async def add_event(session: AsyncSession, document_id: UUID, kind: str, **data: Any) -> None:
    """The caller holds the lock of the document, so two events never get the same number."""
    last = select(func.coalesce(func.max(Event.number), 0)).where(Event.document_id == document_id)
    number = (await session.scalar(last) or 0) + 1
    session.add(Event(document_id=document_id, number=number, kind=kind, data=data))
    await session.flush()
    # The signal is sent at the commit. It says only "look again".
    await session.execute(select(func.pg_notify(CHANNEL, str(document_id))))


async def add_document(session: AsyncSession, name: str, content: bytes, sha256: bytes) -> UUID:
    row = insert(Document).values(id=uuid4(), name=name, content=content, sha256=sha256)
    row = row.on_conflict_do_nothing(index_elements=[Document.sha256])
    created: UUID | None = await session.scalar(row.returning(Document.id))
    if created:
        await add_event(session, created, "queued")
        return created
    # A document that has failed gets new attempts when somebody uploads it again.
    query = select(Document).where(Document.sha256 == sha256).with_for_update()
    document = (await session.scalars(query)).one()
    if document.state == "failed":
        # `attempt` never goes back: a late worker could take its old number for the new one.
        document.state, document.earlier_attempts = "open", document.attempt
        await add_event(session, document.id, "queued")
    return document.id


async def events_after(session: AsyncSession, document_id: UUID, seen: int) -> Sequence[Event]:
    query = select(Event).where(Event.document_id == document_id, Event.number > seen)
    return (await session.scalars(query.order_by(Event.number))).all()


async def lock(session: AsyncSession, document_id: UUID) -> tuple[Document, datetime]:
    """The document and the clock of the database. Nobody else can change it until the commit."""
    query = select(Document, func.now()).where(Document.id == document_id).with_for_update()
    document, now = (await session.execute(query)).one()
    return document, now


async def lock_next(session: AsyncSession) -> tuple[Document, datetime] | None:
    query = (
        select(Document, func.now())
        .where(Document.state == "open", Document.free_at <= func.now())
        .order_by(Document.free_at)
        .limit(1)
        .with_for_update(skip_locked=True)
    )
    row = (await session.execute(query)).one_or_none()
    return (row[0], row[1]) if row else None
