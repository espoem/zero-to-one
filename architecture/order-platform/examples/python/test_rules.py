from hypothesis import given
from hypothesis import strategies as st

from stock.contract import Item
from stock.rules import Product, refusal

LAMP = Item(sku="lamp", quantity=2, priceCents=100)


def test_the_three_reasons() -> None:
    assert refusal([LAMP], {}) == "lamp is unknown"
    assert refusal([LAMP], {"lamp": Product(101, 9)}) == "lamp has a new price"
    assert refusal([LAMP], {"lamp": Product(100, 1)}) == "lamp is out of stock"
    assert refusal([LAMP], {"lamp": Product(100, 2)}) is None


SKUS = st.sampled_from(["lamp", "desk", "chair"])


@given(
    items=st.lists(
        st.builds(
            Item, sku=SKUS, quantity=st.integers(1, 3), priceCents=st.sampled_from([100, 200])
        ),
        min_size=1,
    ),
    shelf=st.dictionaries(SKUS, st.builds(Product, st.sampled_from([100, 200]), st.integers(0, 4))),
)
def test_an_accepted_order_never_takes_more_than_the_shelf_has(
    items: list[Item], shelf: dict[str, Product]
) -> None:
    fits = all(
        item.sku in shelf
        and shelf[item.sku].price_cents == item.priceCents
        and shelf[item.sku].pieces >= sum(i.quantity for i in items if i.sku == item.sku)
        for item in items
    )
    assert (refusal(items, shelf) is None) == fits
