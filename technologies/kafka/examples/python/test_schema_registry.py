from dataclasses import replace

import pytest

from lib.avro_codec import Field, RecordSchema, can_read
from lib.schema_registry import SchemaRegistry, frame, unframe


def _order(*fields: Field) -> RecordSchema:
    return RecordSchema(name="Order", fields=fields)


_id = Field(name="id", type="string")
_currency = Field(name="currency", type="string")
_v1 = _order(_id)
_v2 = _order(_id, replace(_currency, default="EUR"))
_v3 = _order(_id, _currency)


def test_backward_compares_only_with_the_latest_version() -> None:
    plain = SchemaRegistry("BACKWARD")
    for schema in (_v1, _v2, _v3):
        plain.register("orders-value", schema)
    assert not can_read(_v3, _v1)

    transitive = SchemaRegistry("BACKWARD_TRANSITIVE")
    transitive.register("orders-value", _v1)
    transitive.register("orders-value", _v2)
    with pytest.raises(ValueError, match="incompatible schema"):
        transitive.register("orders-value", _v3)


def test_forward_accepts_a_new_required_field_and_backward_refuses_it() -> None:
    forward = SchemaRegistry("FORWARD")
    forward.register("orders-value", _v1)
    forward.register("orders-value", _v3)
    backward = SchemaRegistry("BACKWARD")
    backward.register("orders-value", _v1)
    with pytest.raises(ValueError, match="incompatible schema"):
        backward.register("orders-value", _v3)


def test_the_same_schema_has_one_id_in_all_subjects() -> None:
    registry = SchemaRegistry()
    assert registry.register("orders-value", _v1) == registry.register("archive-value", _v1)
    assert registry.register("orders-value", _v2) != registry.register("orders-value", _v1)
    assert len(registry.versions("orders-value")) == 2


def test_a_message_without_the_schema_prefix_is_refused() -> None:
    assert unframe(frame(258, b"x")) == (258, b"x")
    assert frame(258, b"") == bytes.fromhex("0000000102")
    with pytest.raises(ValueError, match="no schema ID"):
        unframe(b'{"id":"o-1"}')
