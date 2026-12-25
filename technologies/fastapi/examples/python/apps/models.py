"""Models for input, for changes and for output."""

from datetime import UTC, datetime
from decimal import Decimal
from typing import Annotated, Literal, Self

from fastapi import FastAPI, HTTPException
from pydantic import (
    MISSING,
    AfterValidator,
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    computed_field,
    model_validator,
)
from pydantic.alias_generators import to_camel


class ApiModel(BaseModel):
    """Common rules of the API: `dueDate` outside, `due_date` inside, unknown names are errors."""

    model_config = ConfigDict(
        alias_generator=to_camel,
        validate_by_name=True,
        extra="forbid",
        from_attributes=True,
    )


def no_control_characters(text: str) -> str:
    if not text.isprintable():
        raise ValueError("must not contain control characters")
    return text


type Title = Annotated[
    str, Field(min_length=1, max_length=200), AfterValidator(no_control_characters)
]
type Money = Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=2)]


class BankTransfer(ApiModel):
    kind: Literal["transfer"]
    account: str


class CardPayment(ApiModel):
    kind: Literal["card"]
    last_digits: str = Field(pattern=r"^\d{4}$")


type Payment = Annotated[BankTransfer | CardPayment, Field(discriminator="kind")]


class NewInvoice(ApiModel):
    title: Title
    amount: Money
    issued_at: AwareDatetime
    due_date: AwareDatetime
    note: str | None = None
    payment: Payment | None = None

    @model_validator(mode="after")
    def due_after_issue(self) -> Self:
        if self.due_date < self.issued_at:
            raise ValueError("dueDate must not be before issuedAt")
        return self


class InvoiceChange(ApiModel):
    """Fields that the client does not send stay `MISSING`."""

    title: Title | MISSING = MISSING
    note: str | None | MISSING = MISSING


class Invoice:
    """What the database gives us. It has more than a client may see."""

    def __init__(self, id: int, new: NewInvoice) -> None:
        self.id = id
        self.title = new.title
        self.amount = new.amount
        self.due_date = new.due_date
        self.note = new.note
        self.internal_margin = Decimal("0.31")


class InvoiceOut(ApiModel):
    id: int
    title: str
    amount: Decimal
    due_date: AwareDatetime
    note: str | None

    @computed_field  # type: ignore[prop-decorator]
    @property
    def overdue(self) -> bool:
        return self.due_date < datetime.now(UTC)


app = FastAPI()
invoices: dict[int, Invoice] = {}


@app.post("/invoices", status_code=201, response_model=InvoiceOut)
async def create(new: NewInvoice) -> Invoice:
    invoice = Invoice(len(invoices) + 1, new)
    invoices[invoice.id] = invoice
    return invoice


@app.patch("/invoices/{invoice_id}", response_model=InvoiceOut)
async def change(invoice_id: int, change: InvoiceChange) -> Invoice:
    invoice = invoices.get(invoice_id)
    if invoice is None:
        raise HTTPException(404, "No such invoice")
    for name, value in change.model_dump().items():
        setattr(invoice, name, value)
    return invoice
