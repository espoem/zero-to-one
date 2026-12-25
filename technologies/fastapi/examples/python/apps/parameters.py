"""Parameters of all kinds: path, query, header, cookie, form and file."""

from datetime import date
from enum import StrEnum
from typing import Annotated, Literal

from fastapi import (
    APIRouter,
    Cookie,
    FastAPI,
    File,
    Form,
    Header,
    HTTPException,
    Path,
    Query,
    UploadFile,
)
from pydantic import BaseModel, ConfigDict, Field


class Kind(StrEnum):
    INVOICE = "invoice"
    CONTRACT = "contract"


class Filter(BaseModel):
    """A group of query parameters. Unknown names are an error, so a typo is not silent."""

    model_config = ConfigDict(extra="forbid")

    kind: Kind | None = None
    since: date | None = None
    tag: list[str] = []
    order: Literal["newest", "oldest"] = "newest"
    limit: int = Field(20, ge=1, le=100)


router = APIRouter(prefix="/documents", tags=["documents"])


@router.get("")
async def search(filter: Annotated[Filter, Query()]) -> Filter:
    return filter


@router.get("/latest")
async def latest() -> str:
    return "the newest document"


@router.get("/{document_id}")
async def read(document_id: Annotated[int, Path(ge=1)]) -> int:
    return document_id


@router.get("/{document_id}/files/{file_path:path}")
async def read_file(document_id: int, file_path: str) -> str:
    return file_path


@router.post("", status_code=201)
async def upload(
    title: Annotated[str, Form(min_length=1)],
    file: UploadFile,
    signed: Annotated[bool, Form()] = False,
) -> dict[str, str | int | bool | None]:
    size = 0
    while chunk := await file.read(64 * 1024):
        size += len(chunk)
    return {"title": title, "name": file.filename, "size": size, "signed": signed}


app = FastAPI()
app.include_router(router)


@app.get("/whoami")
async def whoami(
    user_agent: Annotated[str | None, Header()] = None,
    x_team: Annotated[list[str] | None, Header()] = None,
    session: Annotated[str | None, Cookie()] = None,
) -> dict[str, str | list[str] | None]:
    return {"agent": user_agent, "teams": x_team, "session": session}


@app.post("/thumbnail")
async def thumbnail(image: Annotated[bytes, File()]) -> int:
    if not image.startswith(b"\x89PNG"):
        raise HTTPException(415, "Only PNG images")
    return len(image)
