"""The HTTP program. Any number of copies can run.

uvicorn stock.api:app --port 4471
"""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated, Any
from uuid import UUID

from fastapi import FastAPI, HTTPException, Path, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from pymongo import AsyncMongoClient, timeout
from pymongo.asynchronous.client_session import AsyncClientSession
from pymongo.errors import PyMongoError

from stock.pages import Pages
from stock.settings import settings
from stock.store import SAFE

type Sku = Annotated[str, Path(min_length=1, max_length=50)]
type Database = AsyncMongoClient[dict[str, Any]]


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[dict[str, object]]:
    client: Database = AsyncMongoClient(
        settings.mongodb_url, timeoutMS=settings.mongodb_seconds * 1_000
    )
    pages = await Pages.open(settings.valkey_port, settings.page_seconds)
    yield {"client": client, "pages": pages}
    await pages.close()
    await client.close()


app = FastAPI(title="Stock", lifespan=lifespan)


@app.exception_handler(PyMongoError)
async def try_again(_request: Request, error: Exception) -> JSONResponse:
    print(f"MongoDB: {error}", flush=True)
    return JSONResponse({"detail": "Try again later"}, 503, {"retry-after": "2"})


class ProductPage(BaseModel):
    sku: str
    name: str
    priceCents: int
    # What the page showed at some moment. Only the reservation decides who gets a piece.
    pieces: int


class NewProduct(BaseModel):
    name: Annotated[str, Field(min_length=1, max_length=200)]
    priceCents: Annotated[int, Field(ge=0, le=10_000_000)]


class Delivery(BaseModel):
    pieces: Annotated[int, Field(ge=1, le=100_000)]


@app.get("/products/{sku}", response_model=ProductPage)
async def read_product(sku: Sku, request: Request) -> Response:
    pages: Pages = request.state.pages
    client: Database = request.state.client
    if (kept := await pages.get(sku)) is not None:
        return Response(kept, media_type="application/json", headers={"x-page": "kept"})
    product = await client.stock.products.find_one({"_id": sku})
    if product is None:
        raise HTTPException(404, "No such product")
    page = ProductPage(sku=product.pop("_id"), **product).model_dump_json()
    await pages.keep(sku, page)
    return Response(page, media_type="application/json", headers={"x-page": "new"})


@app.put("/products/{sku}", status_code=204)
async def write_product(sku: Sku, product: NewProduct, request: Request) -> None:
    client: Database = request.state.client
    await client.stock.products.update_one(
        {"_id": sku}, {"$set": product.model_dump(), "$setOnInsert": {"pieces": 0}}, upsert=True
    )
    await request.state.pages.forget(sku)


@app.put("/products/{sku}/deliveries/{delivery_id}", status_code=204)
async def receive_delivery(
    sku: Sku, delivery_id: UUID, delivery: Delivery, request: Request
) -> None:
    """The ID of the delivery makes a repeated request harmless."""
    client: Database = request.state.client

    async def work(session: AsyncClientSession) -> None:
        db = client.stock
        if known := await db.deliveries.find_one({"_id": str(delivery_id)}, session=session):
            if (known["sku"], known["pieces"]) != (sku, delivery.pieces):
                raise HTTPException(409, "This ID belongs to another delivery")
            return
        found = await db.products.update_one(
            {"_id": sku}, {"$inc": {"pieces": delivery.pieces}}, session=session
        )
        if found.matched_count == 0:
            raise HTTPException(404, "No such product")
        await db.deliveries.insert_one(
            {"_id": str(delivery_id), "sku": sku, "pieces": delivery.pieces}, session=session
        )

    with timeout(settings.mongodb_seconds):
        async with client.start_session() as session:
            await session.with_transaction(work, **SAFE)
    await request.state.pages.forget(sku)


@app.get("/health/ready")
async def ready(request: Request) -> str:
    client: Database = request.state.client
    await client.stock.products.find_one({})
    return "ok"
