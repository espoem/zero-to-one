import io
from dataclasses import replace
from typing import Any, cast

from fastavro import schemaless_reader, schemaless_writer
from hypothesis import given, settings
from hypothesis import strategies as st

from lib.avro_codec import (
    EnumSchema,
    Field,
    RecordSchema,
    Schema,
    Value,
    can_read,
    decode,
    encode,
)


def _order(*fields: Field) -> RecordSchema:
    return RecordSchema(name="Order", fields=fields)


_id = Field(name="id", type="string")
_currency = Field(name="currency", type="string")
_v1 = _order(_id)
_v2 = _order(_id, replace(_currency, default="EUR"))
_v3 = _order(_id, _currency)


def test_a_new_reader_fills_a_missing_field_with_its_default() -> None:
    old = encode(_v1, {"id": "o-1"})
    assert decode(old, _v1, _v2) == {"id": "o-1", "currency": "EUR"}


def test_an_old_reader_skips_a_field_it_does_not_know() -> None:
    written = _order(_currency, _id)
    data = encode(written, {"currency": "CZK", "id": "o-1"})
    assert decode(data, written, _v1) == {"id": "o-1"}


def test_decoding_with_the_wrong_writer_schema_returns_wrong_data_without_an_error() -> None:
    written = _order(Field(name="net", type="long"), Field(name="tax", type="long"))
    guessed = _order(Field(name="tax", type="long"), Field(name="net", type="long"))
    data = encode(written, {"net": 100, "tax": 21})
    assert decode(data, guessed) == {"tax": 100, "net": 21}


def test_a_new_enum_symbol_breaks_old_readers_unless_their_enum_has_a_default() -> None:
    def status(symbols: list[str], fallback: str | None = None) -> Schema:
        return EnumSchema(name="Status", symbols=tuple(symbols), default=fallback)

    next_schema = status(["PAID", "REFUNDED"])
    assert not can_read(status(["PAID"]), next_schema)
    tolerant = status(["UNKNOWN", "PAID"], "UNKNOWN")
    assert decode(encode(next_schema, "REFUNDED"), next_schema, tolerant) == "UNKNOWN"


_primitive: st.SearchStrategy[Schema] = cast(
    st.SearchStrategy[Schema],
    st.sampled_from(["boolean", "int", "long", "double", "string"]),
)
_symbols: st.SearchStrategy[list[str]] = st.lists(
    st.sampled_from(["A", "B", "C"]), min_size=1, max_size=3, unique=True
)


def _enumeration(name: str) -> st.SearchStrategy[Schema]:
    def with_symbols(symbols: list[str]) -> st.SearchStrategy[Schema]:
        def build(fallback: str | None) -> Schema:
            return EnumSchema(name=name, symbols=tuple(symbols), default=fallback)

        return st.one_of(st.just(None), st.sampled_from(symbols)).map(build)

    return _symbols.flatmap(with_symbols)


def _field_type(name: str) -> st.SearchStrategy[Schema]:
    def nullable(primitive: Schema) -> Schema:
        return ("null", primitive)

    return st.one_of(
        _primitive,
        _enumeration(f"{name}_type"),
        _primitive.map(nullable),
    )


def _value_of(schema: Schema) -> st.SearchStrategy[Value]:
    if isinstance(schema, tuple):
        return st.one_of([_value_of(branch) for branch in schema])
    if isinstance(schema, RecordSchema):
        return cast(
            st.SearchStrategy[Value],
            st.fixed_dictionaries({field.name: _value_of(field.type) for field in schema.fields}),
        )
    if isinstance(schema, EnumSchema):
        return cast(st.SearchStrategy[Value], st.sampled_from(schema.symbols))
    if schema == "boolean":
        return cast(st.SearchStrategy[Value], st.booleans())
    if schema == "int":
        return cast(
            st.SearchStrategy[Value],
            st.integers(min_value=-(2**31), max_value=2**31 - 1),
        )
    if schema == "long":
        return cast(
            st.SearchStrategy[Value],
            st.integers(min_value=-(2**63), max_value=2**63 - 1),
        )
    if schema == "double":
        return cast(st.SearchStrategy[Value], st.floats(allow_nan=False))
    if schema == "string":
        return cast(st.SearchStrategy[Value], st.text())
    return cast(st.SearchStrategy[Value], st.none())


def _field(name: str) -> st.SearchStrategy[Field]:
    def with_type(typ: Schema) -> st.SearchStrategy[Field]:
        first = typ[0] if isinstance(typ, tuple) else typ

        def with_default(value: Value) -> Field:
            return Field(name=name, type=typ, default=value)

        return st.one_of(
            st.just(Field(name=name, type=typ)),
            _value_of(first).map(with_default),
        )

    return _field_type(name).flatmap(with_type)


_record_schema: st.SearchStrategy[RecordSchema] = st.tuples(
    st.one_of(st.none(), _field("a")),
    st.one_of(st.none(), _field("b")),
    st.one_of(st.none(), _field("c")),
).map(
    lambda fields: RecordSchema(
        name="Order",
        fields=tuple(field for field in fields if field is not None),
    )
)


def _record_and_value() -> st.SearchStrategy[tuple[RecordSchema, Value]]:
    def with_value(schema: RecordSchema) -> st.SearchStrategy[tuple[RecordSchema, Value]]:
        return st.tuples(st.just(schema), _value_of(schema))

    return _record_schema.flatmap(with_value)


def _writer_reader_value() -> st.SearchStrategy[tuple[RecordSchema, RecordSchema, Value]]:
    def with_reader(
        writer: RecordSchema,
    ) -> st.SearchStrategy[tuple[RecordSchema, RecordSchema, Value]]:
        def with_value(
            reader: RecordSchema,
        ) -> st.SearchStrategy[tuple[RecordSchema, RecordSchema, Value]]:
            return _value_of(writer).map(lambda value: (writer, reader, value))

        return _record_schema.flatmap(with_value)

    return _record_schema.flatmap(with_reader)


def _official(schema: Schema) -> Any:
    if isinstance(schema, tuple):
        return [_official(branch) for branch in schema]
    if isinstance(schema, RecordSchema):
        fields: list[dict[str, Any]] = []
        for field in schema.fields:
            entry: dict[str, Any] = {"name": field.name, "type": _official(field.type)}
            if field.has_default:
                entry["default"] = field.default
            fields.append(entry)
        return {"type": "record", "name": schema.name, "fields": fields}
    if isinstance(schema, EnumSchema):
        result: dict[str, Any] = {
            "type": "enum",
            "name": schema.name,
            "symbols": list(schema.symbols),
        }
        if schema.default is not None:
            result["default"] = schema.default
        return result
    return schema


def _fastavro_encode(schema: Schema, value: Value) -> bytes:
    buffer = io.BytesIO()
    schemaless_writer(buffer, _official(schema), value)
    return buffer.getvalue()


def _fastavro_decode(data: bytes, writer: Schema, reader: Schema) -> Value:
    result = schemaless_reader(io.BytesIO(data), _official(writer), _official(reader))
    return cast(Value, result)


@given(_record_and_value())
def test_our_encoding_has_the_same_bytes_as_the_fastavro_library(
    pair: tuple[RecordSchema, Value],
) -> None:
    schema, value = pair
    data = encode(schema, value)
    assert data == _fastavro_encode(schema, value)
    assert decode(data, schema) == value


@given(_writer_reader_value())
@settings(max_examples=1000, deadline=None)
def test_the_compatibility_check_and_the_resolved_values_agree_with_fastavro(
    triple: tuple[RecordSchema, RecordSchema, Value],
) -> None:
    writer, reader, value = triple
    if not can_read(reader, writer):
        return
    data = encode(writer, value)
    assert decode(data, writer, reader) == _fastavro_decode(data, writer, reader)
