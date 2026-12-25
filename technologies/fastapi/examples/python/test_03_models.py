"""Proofs for Module 03: Pydantic models and serialization."""

import json
from datetime import datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

import pytest
from fastapi import FastAPI, Request, Response
from fastapi.exceptions import RequestValidationError, ResponseValidationError
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient
from pydantic import BaseModel, ConfigDict, TypeAdapter, ValidationError, field_validator
from pydantic_core import PydanticSerializationError

from apps.models import InvoiceChange, app

client = TestClient(app)
NEW = {
    "title": "Server",
    "amount": "1200.50",
    "issuedAt": "2026-05-01T10:00:00Z",
    "dueDate": "2026-05-15T10:00:00Z",
}


def errors(response: Any) -> list[tuple[str, list[str | int]]]:
    assert response.status_code == 422, response.text
    return [(error["type"], error["loc"]) for error in response.json()["detail"]]


def test_the_answer_contains_only_the_fields_of_the_output_model() -> None:
    answer = client.post("/invoices", json=NEW | {"note": "urgent"})
    assert answer.status_code == 201
    body = answer.json()
    assert body.pop("id") > 0
    assert body == {
        "title": "Server",
        "amount": "1200.50",
        "dueDate": "2026-05-15T10:00:00Z",
        "note": "urgent",
        "overdue": True,
    }


def test_all_mistakes_come_back_together() -> None:
    wrong = NEW | {"title": "", "amount": -1, "dueDate": "2026-05-15T10:00", "colour": "red"}
    assert errors(client.post("/invoices", json=wrong)) == [
        ("string_too_short", ["body", "title"]),
        ("greater_than_equal", ["body", "amount"]),
        ("timezone_aware", ["body", "dueDate"]),
        ("extra_forbidden", ["body", "colour"]),
    ]


def test_a_rule_over_two_fields_runs_only_if_all_fields_are_right() -> None:
    late = NEW | {"dueDate": "2026-04-01T10:00:00Z"}
    assert errors(client.post("/invoices", json=late)) == [("value_error", ["body"])]
    both = errors(client.post("/invoices", json=late | {"title": ""}))
    assert both == [("string_too_short", ["body", "title"])]


def test_the_discriminator_gives_errors_for_one_type_only() -> None:
    payment = {"kind": "card", "lastDigits": "12"}
    assert errors(client.post("/invoices", json=NEW | {"payment": payment})) == [
        ("string_pattern_mismatch", ["body", "payment", "card", "lastDigits"])
    ]


def test_a_missing_field_stays_and_null_deletes() -> None:
    invoice = client.post("/invoices", json=NEW | {"note": "urgent"}).json()
    url = f"/invoices/{invoice['id']}"
    assert client.patch(url, json={"title": "Two servers"}).json()["note"] == "urgent"
    assert client.patch(url, json={"note": None}).json()["note"] is None
    assert errors(client.patch(url, json={"title": None}))[0][1][:2] == ["body", "title"]
    assert InvoiceChange(title="x").model_dump() == {"title": "x"}


def serve(function: Any, handlers: Any = None, **options: Any) -> TestClient:
    example = FastAPI(exception_handlers=handlers)
    example.add_api_route("/", function, **options)
    return TestClient(example)


class Loose(BaseModel):
    count: int = 0
    active: bool = False
    name: str = ""


class Strict(Loose):
    model_config = ConfigDict(strict=True)


def test_python_types_are_changed_unless_the_model_is_strict() -> None:
    assert Loose(count="12", active="yes") == Loose(count=12, active=True)
    assert Loose(count=True).count == 1
    with pytest.raises(ValidationError, match="fractional part"):
        Loose(count=12.5)
    with pytest.raises(ValidationError, match="valid string"):
        Loose(name=5)
    with pytest.raises(ValidationError) as caught:
        Strict(count="12", active="yes")  # type: ignore[arg-type]
    assert caught.value.error_count() == 2


def test_a_strict_model_refuses_a_date_in_the_body() -> None:
    class Meeting(BaseModel):
        model_config = ConfigDict(strict=True)
        start: datetime
        room: UUID

    async def create(meeting: Meeting) -> None: ...

    body = {"start": "2026-05-01T10:00:00Z", "room": str(UUID(int=1))}
    assert Meeting.model_validate_json(json.dumps(body)).room == UUID(int=1)
    answer = serve(create, methods=["POST"]).post("/", json=body)
    assert errors(answer) == [
        ("datetime_type", ["body", "start"]),
        ("is_instance_of", ["body", "room"]),
    ]


def test_a_type_without_a_time_zone_accepts_both_kinds() -> None:
    dates = TypeAdapter(datetime)
    first = dates.validate_python("2026-05-01T10:00")
    second = dates.validate_python("2026-05-01T10:00Z")
    with pytest.raises(TypeError, match="offset-naive and offset-aware"):
        assert first < second


class Person(BaseModel):
    name: str


class Employee(Person):
    salary: int


def test_the_return_type_removes_the_fields_of_a_subclass() -> None:
    async def read() -> Person:
        return Employee(name="Eva", salary=5000)

    assert serve(read).get("/").json() == {"name": "Eva"}


def test_without_a_return_type_everything_leaves() -> None:
    async def read():  # type: ignore[no-untyped-def]
        return Employee(name="Eva", salary=5000)

    assert serve(read).get("/").json() == {"name": "Eva", "salary": 5000}


def test_an_own_response_is_not_checked() -> None:
    async def read() -> Response:
        return Response(Employee(name="Eva", salary=5000).model_dump_json())

    assert serve(read, response_model=None).get("/").json()["salary"] == 5000


def test_a_wrong_result_is_an_error_of_the_server() -> None:
    async def read() -> Any:
        return {"nam": "Eva"}

    broken = serve(read, response_model=Person)
    with pytest.raises(ResponseValidationError):
        broken.get("/")
    quiet = TestClient(broken.app, raise_server_exceptions=False).get("/")
    assert (quiet.status_code, quiet.text) == (500, "Internal Server Error")


def test_another_exception_in_a_validator_is_an_error_500() -> None:
    class Order(BaseModel):
        price: int

        @field_validator("price")
        @classmethod
        def known(cls, value: int) -> int:
            return {1: 10}[value]

    async def create(order: Order) -> int:
        return order.price

    test_client = TestClient(serve(create, methods=["POST"]).app, raise_server_exceptions=False)
    assert test_client.post("/", json={"price": 1}).json() == 10
    assert test_client.post("/", json={"price": 2}).status_code == 500


def test_numbers_that_json_or_javascript_cannot_hold() -> None:
    class Values(BaseModel):
        ratio: float
        price: Decimal
        big: int

    async def read() -> Values:
        return Values(ratio=float("nan"), price=Decimal("0.10"), big=2**53 + 1)

    text = serve(read).get("/").text
    assert json.loads(text) == {"ratio": None, "price": "0.10", "big": 9007199254740993}
    assert float(2**53 + 1) == float(2**53)  # a JavaScript number is such a float


def test_nan_in_a_request_passes_a_limit_for_the_type_only() -> None:
    class Offer(BaseModel):
        price: float

    async def create(offer: Offer) -> bool:
        return offer.price != offer.price

    answer = serve(create, methods=["POST"]).post(
        "/", content='{"price": NaN}', headers={"content-type": "application/json"}
    )
    assert answer.json() is True


def test_the_standard_error_answer_cannot_contain_nan() -> None:
    class Offer(BaseModel):
        price: Decimal

    async def create(offer: Offer) -> None: ...

    json_type = {"content-type": "application/json"}
    standard = TestClient(serve(create, methods=["POST"]).app, raise_server_exceptions=False)
    assert standard.post("/", content='{"price": NaN}', headers=json_type).status_code == 500

    def without_input(request: Request, error: Exception) -> JSONResponse:
        assert isinstance(error, RequestValidationError)
        return JSONResponse([each["type"] for each in error.errors()], 422)

    own = serve(create, methods=["POST"], handlers={RequestValidationError: without_input})
    answer = own.post("/", content='{"price": NaN}', headers=json_type)
    assert (answer.status_code, answer.json()) == (422, ["finite_number"])


def test_binary_data_needs_one_setting_for_each_direction() -> None:
    class Key(BaseModel):
        model_config = ConfigDict(val_json_bytes="base64")
        value: bytes

    assert Key.model_validate_json('{"value": "//4="}').value == b"\xff\xfe"
    with pytest.raises(PydanticSerializationError, match="invalid utf-8"):
        Key(value=b"\xff\xfe").model_dump_json()

    class Both(Key):
        model_config = ConfigDict(ser_json_bytes="base64")

    text = Both(value=b"\xff\xfe").model_dump_json()
    assert Both.model_validate_json(text).value == b"\xff\xfe"


def schemas(model: type[BaseModel]) -> dict[str, Any]:
    async def create(value: Any) -> Any:
        return value

    create.__annotations__ = {"value": model, "return": model}
    result = serve(create, methods=["POST"]).get("/openapi.json").json()["components"]["schemas"]
    return {name: schema for name, schema in result.items() if "Validation" not in name}


def test_a_model_has_two_descriptions_only_if_input_and_output_differ() -> None:
    class Note(BaseModel):
        text: str
        colour: str = "yellow"

    class Price(BaseModel):
        amount: Decimal

    assert list(schemas(Note)) == ["Note"]
    assert schemas(Note)["Note"]["required"] == ["text"]
    prices = schemas(Price)
    assert sorted(prices) == ["Price-Input", "Price-Output"]
    assert "anyOf" in prices["Price-Input"]["properties"]["amount"]
    assert prices["Price-Output"]["properties"]["amount"]["type"] == "string"


def test_a_setting_marks_fields_with_a_default_as_always_present() -> None:
    class Note(BaseModel):
        model_config = ConfigDict(json_schema_serialization_defaults_required=True)
        text: str
        colour: str = "yellow"

    assert schemas(Note)["Note-Input"]["required"] == ["text"]
    assert schemas(Note)["Note-Output"]["required"] == ["text", "colour"]


def test_defaults_are_copied_for_each_object() -> None:
    class Basket(BaseModel):
        items: list[str] = []

    first = Basket()
    first.items.append("lamp")
    assert Basket().items == []
