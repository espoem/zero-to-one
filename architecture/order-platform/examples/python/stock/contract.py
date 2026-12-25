"""The events that this service reads and sends. contracts/events.json has examples of all."""

import json
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError


class Message(BaseModel):
    # strict: the text "2" is not the number 2. Unknown fields are ignored, which is the default.
    model_config = ConfigDict(strict=True, frozen=True)


class Item(Message):
    sku: Annotated[str, Field(min_length=1, max_length=50)]
    quantity: Annotated[int, Field(ge=1, le=100)]
    priceCents: Annotated[int, Field(ge=0)]


class Placed(Message):
    type: Literal["order.placed"]
    orderId: UUID
    items: Annotated[tuple[Item, ...], Field(min_length=1)]


class Confirmed(Message):
    type: Literal["order.confirmed"]
    orderId: UUID


class Cancelled(Message):
    type: Literal["order.cancelled"]
    orderId: UUID


type OrderMessage = Placed | Confirmed | Cancelled


class Reserved(Message):
    type: Literal["stock.reserved"] = "stock.reserved"
    orderId: UUID


class Refused(Message):
    type: Literal["stock.refused"] = "stock.refused"
    orderId: UUID
    reason: str


type StockMessage = Reserved | Refused


class WrongRecord(Exception):
    """The record itself is wrong. The next attempt would fail as well."""


KNOWN = {"order.placed", "order.confirmed", "order.cancelled"}
_adapter: TypeAdapter[OrderMessage] = TypeAdapter(
    Annotated[Placed | Confirmed | Cancelled, Field(discriminator="type")]
)


def read_order_message(text: bytes) -> OrderMessage | None:
    """Returns None for a type that this version does not know. Raises WrongRecord."""
    try:
        value = json.loads(text)
        if not isinstance(value, dict) or not isinstance(value.get("type"), str):
            raise WrongRecord("the record has no type")
        # From JSON and not from `value`: a strict UUID may be a text only in JSON.
        return _adapter.validate_json(text) if value["type"] in KNOWN else None
    except (ValueError, RecursionError) as error:
        # ValueError: also UnicodeDecodeError and ValidationError. RecursionError: nested too deeply.
        problem = error.errors()[0]["msg"] if isinstance(error, ValidationError) else error
        raise WrongRecord(f"the record breaks the contract: {problem}") from error
