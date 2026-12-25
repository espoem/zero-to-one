"""Jobs in a table of PostgreSQL: an endpoint that adds them, and workers that do them."""

import asyncio
import logging
import random
from collections.abc import Awaitable, Callable
from contextlib import suppress
from datetime import datetime, timedelta
from typing import Annotated, Literal

from fastapi import FastAPI, Header, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict
from sqlalchemy import DateTime, ForeignKey, Index, String, func, select, text
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker
from sqlalchemy.orm import Mapped, mapped_column

from apps.library import Base, Document, RowId, Session
from lib.job_lease import Lease, claim, finish, postpone

log = logging.getLogger(__name__)

type State = Literal["open", "done", "failed"]


class Job(Base):
    __tablename__ = "job"
    # Workers look only for open jobs. The index stays small, however many are done.
    __table_args__ = (Index("ix_job_open", "free_at", postgresql_where=text("state = 'open'")),)

    id: Mapped[int] = mapped_column(primary_key=True)
    key: Mapped[str] = mapped_column(unique=True)
    document_id: Mapped[int] = mapped_column(ForeignKey("document.id", ondelete="CASCADE"))
    state: Mapped[State] = mapped_column(String, server_default="open")
    attempt: Mapped[int] = mapped_column(server_default="0")
    free_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    result: Mapped[str | None]

    def lease(self) -> Lease:
        return Lease(self.free_at, self.attempt, self.state)

    def store(self, lease: Lease) -> None:
        self.free_at, self.attempt, self.state = lease.free_at, lease.attempt, lease.state


class JobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    document_id: int
    state: State
    result: str | None


class NewExport(BaseModel):
    document_id: RowId


app = FastAPI()


@app.post("/exports", status_code=202)
async def start_export(
    new: NewExport,
    session: Session,
    request: Request,
    response: Response,
    idempotency_key: Annotated[str, Header(max_length=100)],
) -> JobOut:
    if await session.get(Document, new.document_id) is None:
        raise HTTPException(404, "No such document")
    # The same key again means that the client did not see the first answer.
    row = insert(Job).values(key=idempotency_key, document_id=new.document_id)
    await session.execute(row.on_conflict_do_nothing(index_elements=[Job.key]))
    job = (await session.scalars(select(Job).where(Job.key == idempotency_key))).one()
    if job.document_id != new.document_id:
        raise HTTPException(422, "This key belongs to another export")
    response.headers["location"] = str(request.url_for("read_job", job_id=job.id))
    return JobOut.model_validate(job)


@app.get("/jobs/{job_id}")
async def read_job(job_id: RowId, session: Session) -> JobOut:
    job = await session.get(Job, job_id)
    if job is None:
        raise HTTPException(404, "No such job")
    return JobOut.model_validate(job)


class Worker:
    """Does one job after the other. Any number of them can run at the same time."""

    def __init__(
        self,
        factory: async_sessionmaker[AsyncSession],
        work: Callable[[JobOut], Awaitable[str]],
        lease: timedelta = timedelta(seconds=30),
        attempts: int = 3,
        pause: timedelta = timedelta(seconds=5),
    ) -> None:
        self.factory = factory
        self.work = work
        self.lease = lease
        self.attempts = attempts
        self.pause = pause

    async def run_next(self) -> bool:
        """Does the next job. `False` means that there was none."""
        # Three steps. No transaction is open during the work.
        async with self.factory.begin() as session:
            query = (
                select(Job, func.now())
                .where(Job.state == "open", Job.free_at <= func.now())
                .order_by(Job.free_at)
                .limit(1)
                .with_for_update(skip_locked=True)
            )
            row = (await session.execute(query)).one_or_none()
            if row is None:
                return False
            job, now = row
            taken = claim(job.lease(), now, self.lease, self.attempts)
            if taken is None:
                return False
            job.store(taken)
            order = JobOut.model_validate(job)
        if taken.state == "failed":
            log.error("Job %s has failed", order.id)
            return True

        try:
            async with asyncio.timeout(self.lease.total_seconds()):
                result = await self.work(order)
        except Exception:
            log.warning("Attempt %s of job %s failed", taken.attempt, order.id, exc_info=True)
            result = None

        async with self.factory.begin() as session:
            query = select(Job, func.now()).where(Job.id == order.id).with_for_update()
            job, now = (await session.execute(query)).one()
            if result is None:
                pause = self.pause * 2 ** (taken.attempt - 1) * random.uniform(0.5, 1)
                after = postpone(job.lease(), taken.attempt, now + pause)
            else:
                after = finish(job.lease(), taken.attempt)
            if after is None:
                log.warning("Job %s has another worker now", order.id)
            else:
                job.store(after)
                job.result = result
        return True

    async def run(self, stop: asyncio.Event) -> None:
        """Works until `stop`. A job that has begun is finished first."""
        while not stop.is_set():
            try:
                found = await self.run_next()
            except Exception:  # for example, the database is away
                log.exception("The worker could not get or store a job")
                found = False
            if not found:
                with suppress(TimeoutError):
                    await asyncio.wait_for(stop.wait(), random.uniform(0.5, 1))
