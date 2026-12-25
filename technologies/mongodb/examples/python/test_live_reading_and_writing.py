"""The asynchronous API of PyMongo against a real server."""

import asyncio
import os
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Any

import pymongo
import pytest
from pymongo import AsyncMongoClient, InsertOne, UpdateOne
from pymongo.errors import DuplicateKeyError, PyMongoError, ServerSelectionTimeoutError

pytestmark = pytest.mark.integration
URI = os.environ.get("MONGODB_URI", "mongodb://127.0.0.1:27017,127.0.0.1:27018/?replicaSet=rs0")
type Client = AsyncMongoClient[dict[str, Any]]


@asynccontextmanager
async def connect() -> AsyncIterator[Client]:
    """Opens a client and skips the test when no server answers."""
    client: Client = AsyncMongoClient(URI, serverSelectionTimeoutMS=2000)
    try:
        await client.drop_database("module02py")
    except ServerSelectionTimeoutError:
        pytest.skip("no MongoDB server answers; start one with `docker compose up -d --wait`")
    try:
        yield client
    finally:
        await client.drop_database("module02py")
        await client.close()


def run(work: Callable[[Client], Awaitable[None]]) -> None:
    """Runs one asynchronous test with a client of its own."""

    async def main() -> None:
        async with connect() as client:
            await work(client)

    asyncio.run(main())


def test_insert_find_and_update() -> None:
    async def work(client: Client) -> None:
        books = client["module02py"]["books"]
        await books.insert_many([{"_id": n, "pages": n * 100} for n in range(1, 6)])
        with pytest.raises(DuplicateKeyError):
            await books.insert_one({"_id": 1})
        long_books = [
            book["_id"] async for book in books.find({"pages": {"$gte": 300}}).sort("_id")
        ]
        assert long_books == [3, 4, 5]
        await asyncio.gather(
            *(books.update_one({"_id": 1}, {"$inc": {"loans": 1}}) for _ in range(20))
        )
        assert await books.find_one({"_id": 1}) == {"_id": 1, "pages": 100, "loans": 20}

    run(work)


def test_one_bulk_write_reaches_several_collections() -> None:
    async def work(client: Client) -> None:
        result = await client.bulk_write(
            [
                InsertOne({"_id": 1}, namespace="module02py.orders"),
                UpdateOne(
                    {"_id": "a"}, {"$inc": {"n": -1}}, upsert=True, namespace="module02py.stock"
                ),
            ]
        )
        assert (result.inserted_count, result.upserted_count) == (1, 1)

    run(work)


def test_one_timeout_covers_all_operations_in_a_block() -> None:
    async def work(client: Client) -> None:
        numbers = client["module02py"]["numbers"]
        await numbers.insert_many([{"n": n} for n in range(100)])
        with pytest.raises(PyMongoError) as caught, pymongo.timeout(0.2):
            await numbers.find({"$where": "sleep(20) || true"}).to_list()
        assert caught.value.timeout

    run(work)
