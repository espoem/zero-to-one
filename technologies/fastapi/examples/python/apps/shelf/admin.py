"""Paths for administrators. The whole router has one lock."""

from hmac import compare_digest
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from fastapi.security import APIKeyHeader

from apps.shelf.documents import ShelfDep
from apps.shelf.settings import SettingsDep

token_header = APIKeyHeader(name="x-admin-token")


async def only_admin(token: Annotated[str, Depends(token_header)], settings: SettingsDep) -> None:
    if not compare_digest(token.encode(), settings.admin_token.get_secret_value().encode()):
        raise HTTPException(403, "Wrong token")


router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(only_admin)])


@router.delete("/documents", status_code=204)
async def clear(shelf: ShelfDep) -> None:
    shelf.titles.clear()
