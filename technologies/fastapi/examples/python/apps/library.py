"""Documents in PostgreSQL: one engine, one session per request, changes with a version."""

from collections.abc import AsyncIterator
from datetime import datetime
from typing import Annotated, Any

from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import DateTime, ForeignKey, MetaData, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import (
    DeclarativeBase,
    Mapped,
    mapped_column,
    relationship,
    selectinload,
)
from sqlalchemy.orm.exc import StaleDataError


class Base(DeclarativeBase):
    # Fixed names for constraints. Migrations and error handling need them.
    metadata = MetaData(
        naming_convention={
            "ix": "ix_%(column_0_label)s",
            "uq": "uq_%(table_name)s_%(column_0_name)s",
            "ck": "ck_%(table_name)s_%(constraint_name)s",
            "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
            "pk": "pk_%(table_name)s",
        }
    )


class Document(Base):
    __tablename__ = "document"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(unique=True)
    body: Mapped[str]
    version: Mapped[int] = mapped_column()
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    comments: Mapped[list[Comment]] = relationship(lazy="raise_on_sql", order_by=lambda: Comment.id)

    # Each UPDATE gets `WHERE version = …` and raises the number by one.
    __mapper_args__ = {"version_id_col": version}


class Comment(Base):
    __tablename__ = "comment"

    id: Mapped[int] = mapped_column(primary_key=True)
    document_id: Mapped[int] = mapped_column(
        ForeignKey("document.id", ondelete="CASCADE"), index=True
    )
    text: Mapped[str]


# A larger number does not fit into the column, and the database would raise an error.
type RowId = Annotated[int, Field(ge=1, le=2**31 - 1)]


class CommentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    text: str


class DocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    body: str
    version: int


class DocumentWithComments(DocumentOut):
    comments: list[CommentOut]


class NewDocument(BaseModel):
    title: str
    body: str = ""
    comments: list[str] = []


class Change(BaseModel):
    body: str
    version: int


def database_url() -> str:
    raise RuntimeError("Set the address with app.dependency_overrides or replace this function")


async def open_engine(
    url: Annotated[str, Depends(database_url, scope="lifespan")],
) -> AsyncIterator[AsyncEngine]:
    engine = create_async_engine(url, pool_size=5, max_overflow=0, pool_timeout=5)
    yield engine
    await engine.dispose()


async def session_factory(
    engine: Annotated[AsyncEngine, Depends(open_engine, scope="lifespan")],
) -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(engine, expire_on_commit=False)


async def open_session(
    factory: Annotated[
        async_sessionmaker[AsyncSession], Depends(session_factory, scope="lifespan")
    ],
) -> AsyncIterator[AsyncSession]:
    async with factory.begin() as session:  # commits at the end, or rolls back
        yield session


type Session = Annotated[AsyncSession, Depends(open_session, scope="function")]

app = FastAPI()


@app.exception_handler(IntegrityError)
async def conflict(_request: Request, error: IntegrityError) -> JSONResponse:
    diagnosis: Any = getattr(error.orig, "diag", None)
    if getattr(diagnosis, "constraint_name", None) == "uq_document_title":
        return JSONResponse({"detail": "This title exists"}, 409)
    raise error


@app.exception_handler(StaleDataError)
async def stale(_request: Request, _error: StaleDataError) -> JSONResponse:
    return JSONResponse({"detail": "Somebody else has changed the document"}, 409)


@app.post("/documents", status_code=201)
async def create(new: NewDocument, session: Session) -> DocumentOut:
    comments = [Comment(text=text) for text in new.comments]
    document = Document(title=new.title, body=new.body, comments=comments)
    session.add(document)
    await session.flush()  # sends the INSERT, so that the id is known
    return DocumentOut.model_validate(document)


@app.get("/documents")
async def list_documents(session: Session) -> list[DocumentWithComments]:
    query = select(Document).options(selectinload(Document.comments)).order_by(Document.id)
    return [DocumentWithComments.model_validate(row) for row in await session.scalars(query)]


@app.put("/documents/{document_id}")
async def change(document_id: RowId, change: Change, session: Session) -> DocumentOut:
    document = await session.get(Document, document_id)
    if document is None:
        raise HTTPException(404, "No such document")
    if document.version != change.version:
        raise HTTPException(409, "Somebody else has changed the document")
    document.body = change.body
    await session.flush()
    return DocumentOut.model_validate(document)
