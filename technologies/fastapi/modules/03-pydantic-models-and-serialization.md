# Module 03 — Pydantic Models and Serialization

A Pydantic model is a class that checks its data. FastAPI uses models in both directions: for what a client sends and for what it gets back. This module shows how to write them, how partial changes work, and how secret fields leave a service by accident.

**After this module you can:**

- write separate models for input, changes and output;
- predict which values Pydantic changes and which it refuses;
- tell a missing field from `null`;
- keep internal fields out of an answer;
- choose types for money, dates and large numbers.

**You need:** [Module 02](02-path-operations-and-parameters.md).

---

## 1. A model for each direction

The complete file is [models.py](../examples/python/apps/models.py). It handles invoices:

```python
class NewInvoice(ApiModel):            # what a client sends
    title: Title
    amount: Money
    issued_at: AwareDatetime
    due_date: AwareDatetime
    note: str | None = None


class InvoiceOut(ApiModel):            # what a client gets
    id: int
    title: str
    amount: Decimal
    due_date: AwareDatetime
    note: str | None


@app.post("/invoices", status_code=201, response_model=InvoiceOut)
async def create(new: NewInvoice) -> Invoice: ...
```

Why not one model for everything? The client must not choose the `id`. The table has columns that nobody outside should see. And the table will change at another time than the API.

**Rules for the whole API** belong to one base class:

```python
class ApiModel(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,   # dueDate in JSON, due_date in Python
        validate_by_name=True,      # Python code may use due_date
        extra="forbid",             # unknown fields are errors
        from_attributes=True,       # can read objects from a database library
    )
```

**Rules for a value** belong to a named type, so that you write them once:

```python
type Title = Annotated[str, Field(min_length=1, max_length=200), AfterValidator(no_control_characters)]
type Money = Annotated[Decimal, Field(ge=0, max_digits=12, decimal_places=2)]
```

---

## 2. What Pydantic changes and what it refuses

By default, Pydantic helps: it changes a value if nothing gets lost.

| Input                | Type       | Result                  |
| -------------------- | ---------- | ----------------------- |
| `"12"`               | `int`      | `12`                    |
| `12.0`               | `int`      | `12`                    |
| `12.5`               | `int`      | Error                   |
| `true`               | `int`      | `1`                     |
| `5`                  | `str`      | Error                   |
| `"yes"`, `"on"`, `1` | `bool`     | `True`                  |
| `1700000000`         | `datetime` | A date in the year 2023 |

This is right for query parameters, which are always text. For JSON you may want less help. `Field(strict=True)` refuses `"12"` for a number.

> [!WARNING]
> Do not make a whole body strict with `ConfigDict(strict=True)`. FastAPI turns the JSON into Python objects first and gives those to Pydantic. A date is then a text, and a strict model refuses it, although `model_validate_json` with the same data works. Use `strict` for single fields of the types `int`, `float` and `bool`.

**Several possible types.** For `int | str`, Pydantic takes the type that fits best: `"1"` stays text. For several models it counts the fields that fit. Do not rely on this. Give each model a field that says what it is:

```python
class BankTransfer(ApiModel):
    kind: Literal["transfer"]
    account: str

class CardPayment(ApiModel):
    kind: Literal["card"]
    last_digits: str = Field(pattern=r"^\d{4}$")

type Payment = Annotated[BankTransfer | CardPayment, Field(discriminator="kind")]
```

With a **discriminator**, the client gets the errors of the chosen model. Without it, the list contains the errors of all of them.

---

## 3. Own rules

| Tool                                   | Use it for                                    |
| -------------------------------------- | --------------------------------------------- |
| `Field(ge=…, max_length=…, pattern=…)` | Limits. They also appear in the documentation |
| `AfterValidator(function)`             | One value, after its type is right            |
| `BeforeValidator(function)`            | Raw input that needs a repair first           |
| `@model_validator(mode="after")`       | A rule over several fields                    |

```python
@model_validator(mode="after")
def due_after_issue(self) -> Self:
    if self.due_date < self.issued_at:
        raise ValueError("dueDate must not be before issuedAt")
    return self
```

Raise `ValueError`. FastAPI turns it into status 422, and a failed `assert` too. Another exception, for example a `KeyError`, is an error of your program and gives a 500.

A rule for the whole model runs only if all fields are right. So a client may get a second error after it has corrected the first ones.

**No database in a validator.** Validators are normal functions, so a query in them blocks all requests of the process ([Module 05](05-async-and-sync-boundaries.md)). "This customer exists" is a question for your service and not for the format of the data.

---

## 4. Partial changes

A `PATCH` request sends only the fields that change. Three situations must stay different:

| The client sends   | Meaning   |
| ------------------ | --------- |
| Nothing for `note` | Leave it  |
| `"note": null`     | Delete it |
| `"note": "paid"`   | Change it |

With `note: str | None = None`, the first two look the same. Pydantic 2.14 has a value for "not sent":

```python
class InvoiceChange(ApiModel):
    title: Title | MISSING = MISSING
    note: str | None | MISSING = MISSING


for name, value in change.model_dump().items():   # contains only what the client sent
    setattr(invoice, name, value)
```

The type now says everything: `title` can be left out but not deleted, `note` can be both. In older versions, use `None` as the default and `model_dump(exclude_unset=True)`. Then you must refuse `null` for the title yourself.

For documents with several levels, the standard **JSON Merge Patch** (RFC 7396) describes the same idea:

<!-- algorithm: MERGE-PATCH lib=../examples/lib/03-merge-patch.ts#mergePatch -->

```text
MERGE-PATCH(target, patch)
1   if patch is not an object, return patch
2   if target is not an object, target = empty object
3   result = copy of target
4   for each (name, value) in patch
5       // invariant: fields that patch does not name are as in target
6       if value is null, remove name from result
7       else result[name] = MERGE-PATCH(result[name], value)
8   return result
```

**Optimizations:** The function visits only the fields of the patch, so a small change to a large document is quick. The price is that it copies each object on the way. Two things cannot be said: "store `null`" and "change the third item of a list". A list is always replaced as a whole.

Implementation: [TypeScript](../examples/lib/03-merge-patch.ts), [Python](../examples/python/lib/merge_patch.py) and [Scala](../examples/scala/lib/MergePatch.scala). The same patch can arrive twice without harm. Two different patches at the same moment can still overwrite each other. [Module 06](06-sqlalchemy-sessions-and-migrations.md) shows a version column against that.

---

## 5. What leaves the service

FastAPI sends only the fields of the declared type. This is the most important line of an endpoint:

```python
@app.get("/people/{id}")
async def read(id: int) -> Person:
    return Employee(name="Eva", salary=5000)     # the client sees only the name
```

| You declare                            | What the client gets              |
| -------------------------------------- | --------------------------------- |
| `-> Person` or `response_model=Person` | The fields of `Person`, checked   |
| Nothing                                | Every field of the object         |
| You return a `Response` yourself       | Exactly your content, not checked |

Use `response_model` when the function returns another class, for example an object of the database, and your type checker complains about the return type.

A result that does not fit the model is your mistake, not that of the client. FastAPI raises `ResponseValidationError` and answers with a 500. This is good: a missing field shows up in your log and not in the program of a customer.

**A list of fields to hide is weaker than a model.** `response_model_exclude={"salary"}` forgets the next secret column. A model names what may leave.

**Computed fields** are part of the output only:

```python
@computed_field
@property
def overdue(self) -> bool:
    return self.due_date < datetime.now(UTC)
```

---

## 6. Types that cause trouble in JSON

| Value | Problem | Choice |
| --- | --- | --- |
| Money | `0.1 + 0.2` is not `0.3` in a `float` | `Decimal`. It leaves as text: `"1200.50"` |
| Dates | A time without a zone cannot be compared with one that has a zone | `AwareDatetime` refuses times without a zone |
| Large numbers | JavaScript loses digits above 2^53 | Send such an `id` as text |
| `NaN` | Python reads it from JSON although the standard forbids it; Pydantic writes `null` | `Field(allow_inf_nan=False)`, and an error answer without `input` |
| Binary data | JSON has only text | A file, or for small values `val_json_bytes="base64"` for input and `ser_json_bytes="base64"` for output |

---

## 7. Two descriptions of one model

If input and output of a model differ, the OpenAPI description contains it twice. A `Decimal` may come in as a number or a text and always leaves as a text, so you find `Price-Input` and `Price-Output`. Without such a difference there is one entry.

A field with a default is optional in both. In the output it is always present, but the description does not say so. A generated TypeScript client then asks for `undefined` checks that nobody needs. One line changes it:

```python
model_config = ConfigDict(json_schema_serialization_defaults_required=True)
```

Separate models for input and output make all of this easier to read.

---

## 8. Speed

A measurement with 100 rows, time in the application without network (Apple M-series, Python 3.15.3; your numbers will differ):

| Way                                              |   Time |
| ------------------------------------------------ | -----: |
| `-> list[Row]`, returns models                   |  41 µs |
| `response_model=list[Row]`, returns dictionaries |  78 µs |
| The same with `response_class=JSONResponse`      | 117 µs |
| No type, returns models                          | 500 µs |

So the declared type is safer and also twelve times faster. With a type, Pydantic writes the JSON in Rust (since 0.130). Without one, FastAPI walks through the objects in Python.

`ORJSONResponse` was the old advice for speed. It is deprecated since 0.131 and no longer helps.

For data outside of an endpoint, create a `TypeAdapter(list[Row])` once at the top of the file. Creating it in a function builds all checks again for each call.

---

## 9. Then vs now

| Pydantic 1 | Pydantic 2 |
| --- | --- |
| `class Config:` | `model_config = ConfigDict(…)` |
| `.dict()`, `.json()`, `.parse_obj()` | `.model_dump()`, `.model_dump_json()`, `.model_validate()` |
| `@validator`, `@root_validator` | `@field_validator`, `@model_validator` |
| `orm_mode` | `from_attributes` |
| `str \| None` was optional | Only a default makes a field optional |
| `5` became `"5"` | An error |

The last two rows change behaviour without a warning. FastAPI has worked only with Pydantic 2 since 0.128. The tool `bump-pydantic` changes most names. Compare the answers of the old and the new version with recorded requests before you switch.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The salary in the answer**

- **Naive assumption / failure mode:** An endpoint returns the object from the database without a return type, because the page needs most of the fields anyway.
- **Mechanism and observable signal:** Without a declared type, FastAPI writes every attribute; months later somebody adds the column `salary`, and it appears in the answer although no line of the endpoint has changed.
- **Production practice and trade-off:** Declare an output model for each endpoint and check in a test that no endpoint is without one; a new public field then needs one more line, which is the moment to think about it.

**Case 2: The note that deleted itself**

- **Naive assumption / failure mode:** A form for changes uses the model `note: str | None = None`, and the code writes all fields to the database.
- **Mechanism and observable signal:** A client that sends only the title gets `None` for the note, and the note is gone; users report lost texts, and the log shows only successful requests.
- **Production practice and trade-off:** Use `MISSING` or `exclude_unset=True` and write only the fields that were sent; the client then has to know the difference between a missing field and `null`.

## Expert and Niche Boundary Cases

- **Wrong exception in a validator — Trigger:** a validator looks up a value and raises `KeyError`. **Observable signal:** status 500 for a wrong input. **Blast radius:** alarms of the service, and clients that repeat the request because a 500 looks temporary. **Decision/containment rule:** raise `ValueError` for each input that you refuse. Proof: [`../examples/python/test_03_models.py`](../examples/python/test_03_models.py) › `"test_another_exception_in_a_validator_is_an_error_500"`.
- **Times with and without a zone — Trigger:** a field has the type `datetime`, and two clients send different forms. **Observable signal:** `TypeError: can't compare offset-naive and offset-aware datetimes` far from the input. **Blast radius:** sorting and comparison of all rows. **Decision/containment rule:** `AwareDatetime` in every model. Proof: [`../examples/python/test_03_models.py`](../examples/python/test_03_models.py) › `"test_a_type_without_a_time_zone_accepts_both_kinds"`.
- **`NaN` from outside — Trigger:** a client sends `{"price": NaN}`, which Python accepts. **Observable signal:** sums become `NaN`, and answers contain `null`. **Blast radius:** each calculation with this row. **Decision/containment rule:** `allow_inf_nan=False` for `float`, or `Decimal`, which refuses it. The standard error answer repeats the input, cannot write `NaN` and becomes a 500, so use an own handler without `input` ([Module 08](08-errors-middleware-and-limits.md)). Proof: [`../examples/python/test_03_models.py`](../examples/python/test_03_models.py) › `"test_nan_in_a_request_passes_a_limit_for_the_type_only"`.
- **A strict body — Trigger:** a model with `strict=True` contains a date, a `UUID` or a `Decimal`. **Observable signal:** 422 with `datetime_type` for a correct value, while a direct test with `model_validate_json` passes. **Blast radius:** every request to this endpoint. **Decision/containment rule:** strict numbers and flags, and no strict models. Proof: [`../examples/python/test_03_models.py`](../examples/python/test_03_models.py) › `"test_a_strict_model_refuses_a_date_in_the_body"`.

## Continuity

- **Previous module:** [Module 02: Path Operations and Parameters](02-path-operations-and-parameters.md)
- **Next module:** [Module 04: Dependencies and Resource Lifetime](04-dependencies-and-resource-lifetime.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 3 of the ordered route.
- **Cross-track ownership:** optional reading: [python · Module 06](../../../languages/python/modules/06-type-system-and-annotations.md) explains type hints and `Annotated`.

---

## Interview Drill

<details><summary>1. Why do you need different models for input and output?</summary>

The client must not set fields such as the `id`, and it must not see internal ones. The two also change at different times. See [§ 1](#1-a-model-for-each-direction).
</details>

<details><summary>2. A `PATCH` request does not contain `note`. How do you tell this from `null`?</summary>

With `MISSING` as the default (Pydantic 2.14), or with `model_dump(exclude_unset=True)`, which contains only the fields that were sent. See [§ 4](#4-partial-changes).
</details>

<details><summary>3. What does the return type of a path operation do?</summary>

It checks the result, removes all other fields, describes the answer in OpenAPI and makes the JSON faster. See [§ 5](#5-what-leaves-the-service).
</details>

<details><summary>4. The function returns something that does not fit the model. Which status does the client get?</summary>

500. The mistake is on the server. The details are in the log and not in the answer. See [§ 5](#5-what-leaves-the-service).

</details>

<details><summary>5. What is a discriminator?</summary>

A field with a fixed value that says which model of a union is meant. Pydantic checks only this model, so the errors are short and clear. See [§ 2](#2-what-pydantic-changes-and-what-it-refuses).
</details>

<details><summary>6. How do you send money in JSON?</summary>

As a `Decimal`, which Pydantic writes as text. A `float` cannot hold most amounts exactly. See [§ 6](#6-types-that-cause-trouble-in-json).
</details>

<details><summary>7. Should a validator check whether a customer exists in the database?</summary>

No. A validator is synchronous and blocks the event loop, and the answer can change a moment later. Check it in the service. See [§ 3](#3-own-rules).
</details>

<details><summary>8. An endpoint that returns many rows is slow. What do you look at first?</summary>

Whether it declares a return type. Without one, FastAPI converts each object in Python, which was twelve times slower in our measurement. See [§ 8](#8-speed).
</details>
