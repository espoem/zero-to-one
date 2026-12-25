"""One pool for the program, one connection for a request, one transaction for a function."""

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.responses import StreamingResponse


class CommitError(Exception):
    """The database refuses the changes."""


class Connection:
    """A small stand-in for a database connection. Module 06 uses a real one."""

    def __init__(self, stored: list[str]) -> None:
        self._stored = stored
        self._new: list[str] = []

    def insert(self, title: str) -> None:
        self._new.append(title)

    def titles(self) -> list[str]:
        return list(self._stored)

    async def commit(self) -> None:
        if len(set(self._stored + self._new)) < len(self._stored + self._new):
            raise CommitError("This title exists")
        self._stored += self._new


class Pool:
    def __init__(self, size: int) -> None:
        self._free = asyncio.Semaphore(size)
        self._stored: list[str] = []
        self.in_use = 0
        self.closed = False

    @asynccontextmanager
    async def connection(self) -> AsyncIterator[Connection]:
        async with self._free:
            self.in_use += 1
            try:
                yield Connection(self._stored)
            finally:
                self.in_use -= 1


async def open_pool() -> AsyncIterator[Pool]:
    pool = Pool(size=5)
    try:
        yield pool
    finally:
        pool.closed = True


type PoolDep = Annotated[Pool, Depends(open_pool, scope="lifespan")]


async def transaction(pool: PoolDep) -> AsyncIterator[Connection]:
    """Commits before the response leaves, so the client hears about an error."""
    async with pool.connection() as connection:
        yield connection
        await connection.commit()  # an exception in the endpoint skips this line


type Transaction = Annotated[Connection, Depends(transaction, scope="function")]


class RequireRole:
    """A dependency with a setting: `Depends(RequireRole("editor"))`."""

    def __init__(self, role: str) -> None:
        self.role = role

    def __call__(self, x_role: Annotated[str, Header()] = "guest") -> str:
        if x_role != self.role:
            raise HTTPException(403, f"Needs the role {self.role}")
        return x_role


app = FastAPI()


@app.post("/documents", status_code=201, dependencies=[Depends(RequireRole("editor"))])
async def create(title: str, connection: Transaction) -> str:
    connection.insert(title)
    if title == "forbidden":
        raise HTTPException(409, "This title is reserved")
    return title


@app.get("/documents")
async def titles(connection: Transaction) -> list[str]:
    return connection.titles()


@app.get("/export")
async def export(connection: Transaction, pool: PoolDep) -> StreamingResponse:
    """The connection is back in the pool before the first line leaves."""
    lines = connection.titles()

    async def content() -> AsyncIterator[str]:
        for line in lines:
            yield f"{line} ({pool.in_use} connections in use)\n"

    return StreamingResponse(content(), media_type="text/plain")
