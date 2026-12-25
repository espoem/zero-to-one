"""The paths for documents. They translate between HTTP and the rules."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from apps.shelf.service import Shelf, ShelfIsFull
from apps.shelf.settings import SettingsDep


async def open_shelf(settings: SettingsDep) -> Shelf:
    return Shelf(settings.limits.documents)


type ShelfDep = Annotated[Shelf, Depends(open_shelf, scope="lifespan")]


class Document(BaseModel):
    title: str


class Added(BaseModel):
    position: int


router = APIRouter(prefix="/documents", tags=["documents"])


@router.post("", status_code=201)
async def add(document: Document, shelf: ShelfDep) -> Added:
    try:
        return Added(position=shelf.add(document.title))
    except ShelfIsFull:
        raise HTTPException(409, "The shelf is full") from None


@router.get("")
async def list_all(shelf: ShelfDep) -> list[Document]:
    return [Document(title=title) for title in shelf.titles]
