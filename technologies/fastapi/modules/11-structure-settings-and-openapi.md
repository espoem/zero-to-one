# Module 11 — Structure, Settings and OpenAPI

One file is enough for ten paths. For a hundred, you need an order that new people understand. This module also treats the two borders of a service: the settings that come in from the platform, and the contract with the clients.

**After this module you can:**

- divide a service into files by topic;
- keep the rules free of the framework;
- read and check settings at the start, and keep secrets out of logs;
- describe the API so well that clients can be generated;
- find changes that break clients before they are released.

**You need:** [Module 02](02-path-operations-and-parameters.md) and [Module 04](04-dependencies-and-resource-lifetime.md).

---

## 1. Files by topic

```text
shelf/
├── main.py         puts the parts together
├── settings.py     all settings
├── documents.py    paths and models for documents
├── admin.py        paths for administrators
└── service.py      the rules, without FastAPI
```

The complete example is in [apps/shelf](../examples/python/apps/shelf/main.py).

**By topic, not by kind.** Folders such as `models/`, `routers/` and `schemas/` spread one topic over many places. If a topic grows, make it a folder with its own files.

**Dependencies point inwards:**

```mermaid
flowchart LR
    M["main.py"] --> R["paths: documents.py, admin.py"]
    R --> S["rules: service.py"]
    R --> C["settings.py"]
```

The rules raise `ShelfIsFull`. The path turns it into a 409. So a job or a script can use the same rules. A test in the example checks that `service.py` imports nothing from FastAPI.

Do not start with more layers than you need. An interface with only one implementation, or a class that only passes calls on, makes the code longer and not better.

---

## 2. Routers

```python
router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(only_admin)])
```

A router collects paths with the same prefix, the same tag and the same locks. If the lock belongs to the router, nobody can forget it for a new path.

A function `create_app()` builds the application. Tests can then create a fresh one for each case, and importing a file has no side effects.

> [!NOTE]
> Since 0.137, an included router stays its own object. Paths that you add later also work. But `app.routes` is no longer a simple list, so older code that walks over it finds fewer paths. Use `app.openapi()` to get a list of all documented paths. WebSockets, mounted applications and paths with `include_in_schema=False` are not in it.

---

## 3. Settings

```python
class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="SHELF_",
        env_nested_delimiter="__",
        env_file=".env",
        hide_input_in_errors=True,
    )

    admin_token: SecretStr = Field(min_length=16)
    limits: Limits = Limits()
```

The value comes from the first place that has one:

1. an argument in the code, for example in a test;
2. an environment variable, for example `SHELF_LIMITS__DOCUMENTS=50`;
3. the file `.env`, for your own machine only;
4. a file in `secrets_dir`, if you set this option, for secrets that the platform provides as files;
5. the default.

**Check at the start.** The example loads the settings with a dependency of the scope `lifespan`. If one is missing, the process does not start. The old version stays in use, and nobody sees an error. Without this check, the first request that needs the setting fails.

**Secrets.** `SecretStr` hides the value when it is printed. That is not enough: if the value is wrong, the error of Pydantic contains it. `hide_input_in_errors=True` prevents this. Never put `.env` into the repository or into an image.

**Spelling.** An unknown name in `.env` is an error, also a name for another program. An unknown name in the environment is ignored, because the environment has many other variables. So a wrong name gives you the default without a warning. A nested model ignores unknown names in both places, unless it has `extra="forbid"`. Leave out defaults for everything that must differ between test and production.

---

## 4. Applications inside of applications

`app.mount("/inner", inner)` puts a complete application under a path. It has its own documentation, and it lives alone:

| From the outer application          | Does the inner one use it? |
| ----------------------------------- | -------------------------- |
| Middleware                          | yes                        |
| Limit for the size of a body        | yes                        |
| Exception handlers                  | no                         |
| `dependency_overrides`              | no                         |
| Lifespan: is the inner one started? | no                         |

The last row is a trap: the resources of the inner application are never opened. Open them in the outer lifespan.

So use a mount only for a separate contract, for example for a public and an internal API. For everything else, a router is the right tool. An old Flask or Django application can also be mounted, with the package `a2wsgi`.

**A built web page** has its own function:

```python
app.frontend("/", directory="dist")
```

Paths of the API win. An unknown path gets `index.html` if the browser asks for a page. A missing script still gives a 404.

---

## 5. The contract for clients

FastAPI describes the API at `/openapi.json` in the format OpenAPI. Tools can make a client from it, for example a TypeScript library with all types. The quality depends on you:

- **Names.** The generated function is called like the `operationId`. The default is long, for example `add_documents_post`. The example uses the tag and the name of the function: `documents-add`. The names must be unique, and changing one renames a function in each client.
- **Answers.** Describe errors too, with `responses={409: {"model": Problem}}`. Otherwise the client does not know them.
- **Input and output.** One model can have two descriptions, because a field with a default may be missing in the input but is always there in the output ([Module 03](03-pydantic-models-and-serialization.md)).

**Webhooks** are requests that your service sends to its clients. `app.webhooks.post("document-added")` only describes them, so that the receiver knows the form. Sending them is a job for a worker ([Module 10](10-background-work-and-jobs.md)). **Callbacks** are similar but belong to one path that received the address.

If the documentation should not be public, use `FastAPI(openapi_url=None)`. This hides the description but protects nothing.

---

## 6. Changes that break clients

You cannot update all clients at the same moment as the service. So each new version must understand old clients. The direction matters:

| Change                | In the request                     | In the answer                     |
| --------------------- | ---------------------------------- | --------------------------------- |
| New optional field    | safe                               | safe                              |
| New required field    | **breaks**                         | safe                              |
| Field removed         | safe, if you ignore unknown fields | **breaks** if it was always there |
| New allowed value     | safe                               | **breaks**                        |
| Allowed value removed | **breaks**                         | safe                              |

You do not have to learn this table. It follows from one question: does the reader understand everything that the writer can send?

<!-- algorithm: PROBLEMS lib=../examples/lib/11-contract.ts#problems -->

```text
PROBLEMS(writer, reader)
1   found = []
2   for each field f of reader
3       if f is required in reader but not always sent by writer
4           add "f can be missing"
5       for each value v that writer can send for f and reader does not know
6           add "f can be v"
7       // invariant: found is empty if and only if reader understands all fields up to f
8   return found
```

For a request, the writer is the old client and the reader is the new service. For an answer, it is the other way round.

**Optimizations:** A direct check would create all possible messages, and their number grows with each field by a factor. Looking at each field alone takes one step per field and value. That is allowed because the fields do not depend on each other. Rules between fields, such as "either `a` or `b`", are not covered.

Implementation: [TypeScript](../examples/lib/11-contract.ts), [Python](../examples/python/lib/contract.py) and [Scala](../examples/scala/lib/Contract.scala). The tests compare it with the direct check.

[contract_check.py](../examples/python/apps/contract_check.py) uses it on two OpenAPI files. Save the file of the released version in the repository, and run the check for each change. For real projects, a ready tool such as `oasdiff` knows many more rules.

**If a break is needed**, add a new path or field next to the old one. Mark the old one with `deprecated=True`, count who still uses it, and remove it when nobody does. A complete second version such as `/v2` is the most expensive way, because you maintain both.

---

## 7. Then vs now

| Before | Now |
| --- | --- |
| `include_router` copied all paths | The router stays its own object (0.137) |
| `StaticFiles` with your own code for unknown paths | `app.frontend()` (0.138) |
| `from pydantic import BaseSettings` | The package `pydantic-settings` |
| `FastAPI(openapi_prefix=…)` | Removed (0.145); see the path prefix in [Module 13](13-deployment-and-performance.md) |
| `fastapi.middleware.wsgi` | The package `a2wsgi` |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The new state that stopped the shops**

- **Naive assumption / failure mode:** A new state `"lost"` is added to the answer, because adding something seems harmless.
- **Mechanism and observable signal:** Generated clients have a fixed list of states and raise an error for the new one; the service sees only status 200, while the shops cannot show any list that contains such an order.
- **Production practice and trade-off:** Compare the contract with the released one for each change, and tell clients from the beginning that the list can grow; the client then needs a branch for unknown values.

**Case 2: The service that used the test database**

- **Naive assumption / failure mode:** The address of the database has a default for developers, so that everybody can start quickly.
- **Mechanism and observable signal:** The variable is misspelled in production, so the default is used without a warning; the service starts, the health check is green, but the data is missing.
- **Production practice and trade-off:** Give no default to values that differ between environments, and check them at the start; each developer then needs a `.env` file, for which the repository contains an example.

## Expert and Niche Boundary Cases

- **Misspelled variable — Trigger:** `SHELF_LIMITZ__DOCUMENTS` is set in the environment. **Observable signal:** none, the default is used; the same line in `.env` is an error. **Blast radius:** the whole service with a wrong setting. **Decision/containment rule:** no defaults for important values, and log the settings without secrets at the start. Proof: [`../examples/python/test_11_structure.py`](../examples/python/test_11_structure.py) › `"test_a_misspelled_name_is_found_in_the_file_but_not_in_the_environment"`.
- **Secret in the log — Trigger:** a secret has the wrong form. **Observable signal:** without `hide_input_in_errors`, the error at the start contains it. **Blast radius:** everybody who can read the logs. **Decision/containment rule:** set the option in every settings class. Proof: [`../examples/python/test_11_structure.py`](../examples/python/test_11_structure.py) › `"test_a_wrong_secret_does_not_appear_in_the_error"`.
- **Inner application without a start — Trigger:** a mounted application has a lifespan. **Observable signal:** its resources do not exist at the first request. **Blast radius:** all its paths that need them. **Decision/containment rule:** open them in the outer lifespan, or use a router. Proof: [`../examples/python/test_11_structure.py`](../examples/python/test_11_structure.py) › `"test_a_mounted_application_lives_alone"`.

## Continuity

- **Previous module:** [Module 10: Background Work and Jobs](10-background-work-and-jobs.md)
- **Next module:** [Module 12: Testing and Observability](12-testing-and-observability.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 11 of the ordered route.
- **Cross-track ownership:** optional reading: [data-systems · Module 10](../../../architecture/data-systems/modules/10-encoding-serialization-and-schema-evolution.md) treats changes of formats in general.

---

## Interview Drill

<details><summary>1. How do you organise a service with a hundred paths?</summary>

By topic: each topic has its paths, models and rules together. The rules do not import the framework. See [§ 1](#1-files-by-topic).
</details>

<details><summary>2. How do you protect all paths for administrators?</summary>

With a dependency on their router. A new path in this router is then protected without extra work. See [§ 2](#2-routers).
</details>

<details><summary>3. When should a wrong setting be noticed?</summary>

At the start, before the process gets requests. The platform then keeps the old version. See [§ 3](#3-settings).
</details>

<details><summary>4. Is `SecretStr` enough to keep a secret out of logs?</summary>

No. The error for a wrong value contains the input. `hide_input_in_errors=True` is needed too. See [§ 3](#3-settings).
</details>

<details><summary>5. What is the difference between a mounted application and a router?</summary>

A mounted application has its own documentation, handlers and overrides, and its lifespan is not started. A router is part of the application. See [§ 4](#4-applications-inside-of-applications).
</details>

<details><summary>6. Does a new required field break clients?</summary>

In a request, yes: old clients do not send it. In an answer, no: old clients ignore it. See [§ 6](#6-changes-that-break-clients).
</details>

<details><summary>7. How do you remove a field from an answer?</summary>

Add the new field, mark the old one as deprecated, wait until no client uses it, and then remove it. See [§ 6](#6-changes-that-break-clients).
</details>

<details><summary>8. Why change the default `operationId`?</summary>

Generated clients use it as the name of a function. A short name is easier to read, and it does not change if the path changes. See [§ 5](#5-the-contract-for-clients).
</details>
