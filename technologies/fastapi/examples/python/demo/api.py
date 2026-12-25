"""The HTTP program. Any number of copies can run.

python -m demo.api --port 8000
"""

import argparse
import asyncio
from collections.abc import AsyncIterable, AsyncIterator
from hashlib import sha256
from typing import Annotated, Any
from uuid import UUID

import uvicorn
from fastapi import (
    Depends,
    FastAPI,
    Header,
    HTTPException,
    Path,
    Request,
    Response,
    UploadFile,
)
from fastapi.responses import JSONResponse
from fastapi.sse import EventSourceResponse, ServerSentEvent
from pydantic import BaseModel, ConfigDict
from sqlalchemy import func, select, text
from sqlalchemy.exc import InterfaceError, OperationalError
from sqlalchemy.exc import TimeoutError as PoolTimeout
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from apps.deployed import Server, come_back
from demo.database import Document, Factory, State, add_document, events_after, open_engine
from demo.feed import Feed
from demo.settings import Settings

FINAL = {"done", "failed"}
CHECK_ANYWAY = 5  # seconds; a signal of the database can get lost

feed = Feed()


def load_settings() -> Settings:
    return Settings()


type SettingsDep = Annotated[Settings, Depends(load_settings, scope="lifespan")]


async def open_factory(settings: SettingsDep) -> AsyncIterator[Factory]:
    url = settings.database_url.get_secret_value().replace("+psycopg", "", 1)
    async with open_engine(settings) as engine:
        listener = asyncio.create_task(feed.listen(url))
        yield async_sessionmaker(engine, expire_on_commit=False)
        listener.cancel()


type FactoryDep = Annotated[Factory, Depends(open_factory, scope="lifespan")]


async def open_session(factory: FactoryDep) -> AsyncIterator[AsyncSession]:
    async with factory.begin() as session:
        yield session


type Session = Annotated[AsyncSession, Depends(open_session, scope="function")]


class DocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    name: str
    state: State
    attempt: int
    result: dict[str, Any] | None


class Accepted(BaseModel):
    id: UUID


class Queue(BaseModel):
    open: int
    done: int
    failed: int
    oldest_seconds: float


app = FastAPI(title="Documents", max_body_size=1024 * 1024)


@app.exception_handler(OperationalError)
@app.exception_handler(InterfaceError)
@app.exception_handler(PoolTimeout)
@app.exception_handler(TimeoutError)
async def database_is_away(_request: Request, _error: Exception) -> JSONResponse:
    return JSONResponse({"detail": "Try again later"}, 503, {"retry-after": "2"})


async def read_text(file: UploadFile) -> bytes:
    content = await file.read()
    try:
        content.decode()
    except UnicodeDecodeError:
        raise HTTPException(422, "The file is not UTF-8 text") from None
    if b"\0" in content:  # valid UTF-8, but PostgreSQL cannot store it in a text or JSON value
        raise HTTPException(422, "The file contains a zero byte")
    return content


@app.post("/documents", status_code=202)
async def upload(
    file: UploadFile,
    content: Annotated[bytes, Depends(read_text)],
    session: Session,
    request: Request,
    response: Response,
) -> Accepted:
    name = (file.filename or "document").replace("\0", "")
    document_id = await add_document(session, name, content, sha256(content).digest())
    response.headers["location"] = str(request.url_for("read_document", document_id=document_id))
    return Accepted(id=document_id)


async def find(document_id: Annotated[UUID, Path()], session: Session) -> Document:
    document = await session.get(Document, document_id)
    if document is None:
        raise HTTPException(404, "No such document")
    return document


@app.get("/documents/{document_id}")
async def read_document(document: Annotated[Document, Depends(find)]) -> DocumentOut:
    return DocumentOut.model_validate(document)


async def first_number(
    document: Annotated[Document, Depends(find)],
    session: Session,
    last_event_id: Annotated[int, Header(ge=0, le=2**31 - 1)] = 0,
) -> int:
    """204 tells the browser that the stream is over and that it must not connect again."""
    if document.state in FINAL and not await events_after(session, document.id, last_event_id):
        raise HTTPException(204)
    return last_event_id


@app.get(
    "/documents/{document_id}/events",
    response_class=EventSourceResponse,
    dependencies=[Depends(feed.place, scope="request")],
)
async def follow(
    document_id: UUID,
    factory: FactoryDep,
    settings: SettingsDep,
    seen: Annotated[int, Depends(first_number)],
) -> AsyncIterable[ServerSentEvent]:
    with feed.watch(document_id) as changed:
        while not feed.stopping.is_set():
            changed.clear()  # before reading, so that no signal gets lost
            async with factory() as session:
                events = await events_after(session, document_id, seen)
            for event in events:
                yield ServerSentEvent(id=str(event.number), event=event.kind, data=event.data)
                seen = event.number
            if events and events[-1].kind in FINAL:
                return
            try:
                await asyncio.wait_for(changed.wait(), CHECK_ANYWAY)
            except TimeoutError:
                continue
    yield ServerSentEvent(
        comment="this process stops, please connect again", retry=come_back(settings.lame_duck)
    )


@app.get("/queue")
async def queue(session: Session) -> Queue:
    """For an alarm: how many documents wait, and how long the oldest one."""
    rows = await session.execute(
        select(Document.state, func.count(), func.min(Document.free_at)).group_by(Document.state)
    )
    counts = {state: (count, oldest) for state, count, oldest in rows}
    now = (await session.execute(select(func.now()))).scalar_one()
    waiting, oldest = counts.get("open", (0, now))
    return Queue(
        open=waiting,
        done=counts.get("done", (0, now))[0],
        failed=counts.get("failed", (0, now))[0],
        oldest_seconds=max(0, (now - oldest).total_seconds()),
    )


@app.get("/health/live")
async def live() -> str:
    return "ok"


@app.get("/health/ready")
async def ready(factory: FactoryDep) -> str:
    if feed.stopping.is_set():
        raise HTTPException(503, "Stopping")
    async with asyncio.timeout(2), factory() as session:
        await session.execute(text("SELECT 1"))
    return "ok"


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    arguments = parser.parse_args()
    config = uvicorn.Config(
        app,
        host=arguments.host,
        port=arguments.port,
        access_log=False,
        timeout_lame_duck=Settings().lame_duck,
        timeout_graceful_shutdown=20,
    )
    Server(config, feed).run()
