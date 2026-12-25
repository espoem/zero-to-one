"""The NestJS service reads the same examples in examples/contract.test.ts."""

import json
from pathlib import Path

import pytest

from stock.contract import (
    Refused,
    Reserved,
    StockMessage,
    WrongRecord,
    read_order_message,
)

CONTRACT = json.loads((Path(__file__).parents[2] / "contracts" / "events.json").read_text())


def test_reads_every_example_of_the_order_events() -> None:
    for event in CONTRACT["orders"]["accepted"]:
        message = read_order_message(json.dumps(event).encode())
        assert message is not None and message.type == event["type"]


def test_ignores_a_type_that_nobody_knows() -> None:
    for event in CONTRACT["orders"]["ignored"]:
        assert read_order_message(json.dumps(event).encode()) is None


@pytest.mark.parametrize("event", CONTRACT["orders"]["refused"], ids=json.dumps)
def test_refuses_a_broken_event(event: object) -> None:
    with pytest.raises(WrongRecord):
        read_order_message(json.dumps(event).encode())


@pytest.mark.parametrize("text", [b"", b"not JSON", b"\xff\xfe", b"[" * 100_000])
def test_refuses_a_text_that_is_not_json(text: bytes) -> None:
    with pytest.raises(WrongRecord):
        read_order_message(text)


def test_a_deeply_nested_record_is_wrong_and_does_not_stop_the_program() -> None:
    deep = b'{"type": "order.confirmed", "x": ' + b"[" * 100_000 + b"]" * 100_000 + b"}"
    with pytest.raises(WrongRecord):
        read_order_message(deep)


def test_sends_what_the_contract_promises() -> None:
    for event in CONTRACT["stock"]["accepted"]:
        kind: type[StockMessage] = Reserved if event["type"] == "stock.reserved" else Refused
        sent = json.loads(kind.model_validate_json(json.dumps(event)).model_dump_json())
        assert sent == {name: event[name] for name in sent}
        assert {"type", "orderId"} <= sent.keys()
