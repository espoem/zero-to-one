"""Tests for BinarySchemaSerializer (BINARY_SCHEMA_DECODE)."""

from typing import Any

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.schema_evolution import BinarySchemaSerializer, FieldDefinition, Schema

SCHEMA_V1 = Schema(
    version=1,
    fields=[
        FieldDefinition(tag=1, name="userId", type="int", required=True),
        FieldDefinition(tag=2, name="username", type="string", required=True),
    ],
)
SCHEMA_V2 = Schema(
    version=2,
    fields=[
        FieldDefinition(tag=1, name="userId", type="int", required=True),
        FieldDefinition(tag=2, name="username", type="string", required=True),
        FieldDefinition(
            tag=3,
            name="email",
            type="string",
            required=False,
            default_value="unknown@example.com",
        ),
    ],
)


def test_backward_and_forward_compatibility() -> None:
    v1_bytes = BinarySchemaSerializer.encode_record({"userId": 101, "username": "alice"}, SCHEMA_V1)
    decoded_v2 = BinarySchemaSerializer.decode_record(v1_bytes, SCHEMA_V2)
    assert decoded_v2 == {
        "userId": 101,
        "username": "alice",
        "email": "unknown@example.com",
    }

    forward_schema = Schema(
        version=2,
        fields=[
            FieldDefinition(tag=1, name="userId", type="int", required=True),
            FieldDefinition(tag=2, name="username", type="string", required=True),
            FieldDefinition(tag=3, name="bio", type="string", required=False),
        ],
    )
    v2_bytes = BinarySchemaSerializer.encode_record(
        {"userId": 202, "username": "bob", "bio": "Distributed systems architect"},
        forward_schema,
    )
    decoded_v1 = BinarySchemaSerializer.decode_record(v2_bytes, SCHEMA_V1)
    assert decoded_v1 == {"userId": 202, "username": "bob"}
    assert "bio" not in decoded_v1


def test_negative_and_malformed_inputs() -> None:
    breaking = Schema(
        version=2,
        fields=[
            FieldDefinition(tag=1, name="userId", type="int", required=True),
            FieldDefinition(tag=2, name="username", type="string", required=True),
            FieldDefinition(tag=4, name="securityToken", type="string", required=True),
        ],
    )
    v1_bytes = BinarySchemaSerializer.encode_record(
        {"userId": 303, "username": "charlie"}, SCHEMA_V1
    )
    try:
        BinarySchemaSerializer.decode_record(v1_bytes, breaking)
    except ValueError as exc:
        assert "Deserialization failed: missing required field securityToken" in str(exc)
        assert "tag 4" in str(exc)
    else:
        raise AssertionError("expected missing required field error")

    try:
        BinarySchemaSerializer.encode_record({"userId": 1}, SCHEMA_V1)
    except ValueError as exc:
        assert "missing required field username" in str(exc)
    else:
        raise AssertionError("expected encode missing required field error")

    for malformed in [b"\x01\x01\x04\x00", b"\x01\x01\x00\x00\x00", b"\x01\x01\x02\x00\x01"]:
        try:
            BinarySchemaSerializer.decode_record(malformed, SCHEMA_V1)
        except ValueError as exc:
            assert "Deserialization failed" in str(exc)
        else:
            raise AssertionError("expected malformed record error")

    optional_default = Schema(
        version=1,
        fields=[
            FieldDefinition(tag=1, name="count", type="int", required=True, default_value=0),
            FieldDefinition(tag=2, name="label", type="string", required=False, default_value=None),
        ],
    )
    encoded = BinarySchemaSerializer.encode_record({"count": -7}, optional_default)
    assert BinarySchemaSerializer.decode_record(encoded, optional_default) == {
        "count": -7,
        "label": None,
    }


@settings(max_examples=80)
@given(
    user_id=st.integers(min_value=-(2**31), max_value=2**31 - 1),
    username=st.text(max_size=30),
    include_email=st.booleans(),
    email=st.text(max_size=40),
)
def test_property_roundtrip_and_default_evolution(
    user_id: int,
    username: str,
    include_email: bool,
    email: str,
) -> None:
    data: dict[str, Any] = {"userId": user_id, "username": username}
    expected_v2: dict[str, Any] = {
        "userId": user_id,
        "username": username,
        "email": email if include_email else "unknown@example.com",
    }
    if include_email:
        data["email"] = email

    encoded = BinarySchemaSerializer.encode_record(data, SCHEMA_V2)
    decoded = BinarySchemaSerializer.decode_record(encoded, SCHEMA_V2)
    assert decoded == expected_v2
    assert BinarySchemaSerializer.decode_record(encoded, SCHEMA_V1) == {
        "userId": user_id,
        "username": username,
    }

    v1_encoded = BinarySchemaSerializer.encode_record(data, SCHEMA_V1)
    decoded_old_data = BinarySchemaSerializer.decode_record(v1_encoded, SCHEMA_V2)
    assert decoded_old_data == {
        "userId": user_id,
        "username": username,
        "email": "unknown@example.com",
    }
