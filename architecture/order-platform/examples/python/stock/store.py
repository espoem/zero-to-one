"""The shelf in MongoDB. Every function is one transaction and may run again at any time."""

from typing import Any, Literal
from uuid import UUID

from pymongo import MongoClient, ReturnDocument, timeout
from pymongo.client_session import ClientSession
from pymongo.read_concern import ReadConcern
from pymongo.write_concern import WriteConcern

from stock.contract import Placed, Refused, Reserved, StockMessage, WrongRecord
from stock.rules import Product, refusal
from stock.settings import settings

type Document = dict[str, Any]
type Client = MongoClient[Document]

# Without "majority", a new primary could forget a reservation that Kafka already knows.
SAFE: dict[str, Any] = {
    "read_concern": ReadConcern("snapshot"),
    "write_concern": WriteConcern("majority"),
}


def reserve(client: Client, order: Placed) -> StockMessage:
    """Takes all items from the shelf or none. A repeated call returns the first result."""
    order_id = str(order.orderId)

    def work(session: ClientSession) -> Document:
        db = client.stock
        if known := db.reservations.find_one({"_id": order_id}, session=session):
            return known
        skus = [item.sku for item in order.items]
        shelf = {
            p["_id"]: Product(p["priceCents"], p["pieces"])
            for p in db.products.find({"_id": {"$in": skus}}, session=session)
        }
        reason = refusal(order.items, shelf)
        if reason is None:
            for item in order.items:
                # All reads of the transaction see one moment. If another order takes pieces of
                # the same product now, one of the two stops with a write conflict and runs again.
                db.products.update_one(
                    {"_id": item.sku}, {"$inc": {"pieces": -item.quantity}}, session=session
                )
        reservation = {
            "_id": order_id,
            "state": "held" if reason is None else "refused",
            "reason": reason,
            "items": [{"sku": item.sku, "quantity": item.quantity} for item in order.items],
        }
        db.reservations.insert_one(reservation, session=session)
        return reservation

    with timeout(settings.mongodb_seconds), client.start_session() as session:
        reservation = session.with_transaction(work, **SAFE)
    if reservation["reason"] is None:
        return Reserved(orderId=order.orderId)
    return Refused(orderId=order.orderId, reason=reservation["reason"])


def finish(client: Client, order_id: UUID, end: Literal["sold", "returned"]) -> list[str]:
    """Closes a reservation. Returns the products whose number of pieces changed."""

    def work(session: ClientSession) -> list[str]:
        db = client.stock
        reservation = db.reservations.find_one_and_update(
            {"_id": str(order_id), "state": "held"},
            {"$set": {"state": end}},
            session=session,
            return_document=ReturnDocument.AFTER,
        )
        if reservation is None:
            if db.reservations.find_one({"_id": str(order_id), "state": end}, session=session):
                return []
            raise WrongRecord(f"no pieces of the order wait to be {end}")
        if end == "sold":
            return []
        for item in reservation["items"]:
            db.products.update_one(
                {"_id": item["sku"]}, {"$inc": {"pieces": item["quantity"]}}, session=session
            )
        return [item["sku"] for item in reservation["items"]]

    with timeout(settings.mongodb_seconds), client.start_session() as session:
        return session.with_transaction(work, **SAFE)
