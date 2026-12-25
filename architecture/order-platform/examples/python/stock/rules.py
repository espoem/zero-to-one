"""Whether an order gets its pieces. Pure: no database and no Kafka."""

from collections import Counter
from collections.abc import Iterable, Mapping
from dataclasses import dataclass

from stock.contract import Item


@dataclass(frozen=True)
class Product:
    price_cents: int
    pieces: int


def refusal(items: Iterable[Item], shelf: Mapping[str, Product]) -> str | None:
    """Returns the reason to refuse the whole order, or None if every item is there."""
    wanted: Counter[str] = Counter()
    for item in items:
        product = shelf.get(item.sku)
        if product is None:
            return f"{item.sku} is unknown"
        if product.price_cents != item.priceCents:
            return f"{item.sku} has a new price"
        wanted[item.sku] += item.quantity  # the same product may stand in two lines
        if product.pieces < wanted[item.sku]:
            return f"{item.sku} is out of stock"
    return None
