# Module 06 — SQLAlchemy Sessions and Migrations

FastAPI has no database layer of its own. Most teams use SQLAlchemy, and Alembic for changes to the tables. This module shows how the two fit into a FastAPI application, which surprises the async version has, and how several processes change one row or one table without damage.

**After this module you can:**

- connect the engine, the session and the transaction to the right scopes;
- load related rows with a fixed number of queries;
- turn a violated constraint into a clear 409;
- protect a row against lost changes with a version;
- run migrations safely while the service is in use.

**You need:** [Module 05](05-async-and-sync-boundaries.md) and basic SQL.

---

## 1. Engine, session, transaction

| Object      | Lives                  | Task                                              |
| ----------- | ---------------------- | ------------------------------------------------- |
| Engine      | As long as the program | Holds the pool of connections                     |
| Session     | One request            | Remembers the objects that you loaded and changed |
| Transaction | One request            | Stores everything or nothing                      |

With the scopes from [Module 04](04-dependencies-and-resource-lifetime.md#3-opening-and-closing), this becomes three dependencies:

```python
async def open_engine(url: Annotated[str, Depends(database_url, scope="lifespan")]) -> AsyncIterator[AsyncEngine]:
    engine = create_async_engine(url, pool_size=5, max_overflow=0, pool_timeout=5)
    yield engine
    await engine.dispose()


async def session_factory(engine: Annotated[AsyncEngine, Depends(open_engine, scope="lifespan")]):
    return async_sessionmaker(engine, expire_on_commit=False)


async def open_session(factory: Annotated[..., Depends(session_factory, scope="lifespan")]) -> AsyncIterator[AsyncSession]:
    async with factory.begin() as session:      # commits at the end, or rolls back
        yield session


type Session = Annotated[AsyncSession, Depends(open_session, scope="function")]
```

The complete file is [library.py](../examples/python/apps/library.py). The address has the form `postgresql+psycopg://user:password@host/database`. The same driver works with `await` and without it, so the application and the migrations can share it.

A session does not take a connection when it opens. It takes one for the first query and returns it at the end of the transaction. So a request with a wrong input costs nothing.

**One session belongs to one task.** Two queries at the same time on one session give an `InvalidRequestError`. If you want to run two queries in a `TaskGroup`, each needs its own session.

---

## 2. Tables as classes

```python
class Document(Base):
    __tablename__ = "document"

    id: Mapped[int] = mapped_column(primary_key=True)
    title: Mapped[str] = mapped_column(unique=True)
    body: Mapped[str]
    version: Mapped[int] = mapped_column()
    comments: Mapped[list[Comment]] = relationship(lazy="raise_on_sql")
```

`Mapped[str]` is a column without `NULL`, `Mapped[str | None]` allows it.

These classes describe the tables. They are not the models of your API. Convert them at the border:

```python
return DocumentOut.model_validate(document)      # needs from_attributes=True
```

SQLModel, by the author of FastAPI, joins both in one class. That saves lines in small programs. In larger ones, the table and the API change for different reasons, and two classes are clearer.

**Give constraints fixed names** with `MetaData(naming_convention=…)`. Without it, the database chooses names, and you need them in migrations and in § 4.

---

## 3. Loading related rows

With a normal session, `document.comments` runs a query at the moment when you read it. That is comfortable and leads to the **N+1 problem**: one query for 100 documents, then 100 queries for their comments.

An async session cannot do this at all, because reading an attribute has no `await`. You get this message:

```text
MissingGreenlet: greenlet_spawn has not been called; can't call await_() here
```

It means: "somebody has read an attribute that is not loaded". Often it was Pydantic while it built the answer.

Say in the query what you need:

```python
query = select(Document).options(selectinload(Document.comments))      # two queries, for any number of rows
```

| Option | Queries | Use it for |
| --- | --- | --- |
| `selectinload` | One more, with `WHERE document_id IN (…)` | Lists of related rows |
| `joinedload` | One, with a `JOIN` | A single related row |
| `lazy="raise_on_sql"` on the relation | None, an error | The default for new code: a forgotten option fails at once with a clear text |

**`expire_on_commit=False`** belongs to every async session. By default, all attributes are thrown away after a commit, and the next access needs a query.

---

## 4. Errors of the database

A constraint is the only safe way to forbid two equal titles. If you ask first and insert then, two requests can both get "it is free".

```python
@app.exception_handler(IntegrityError)
async def conflict(request: Request, error: IntegrityError) -> JSONResponse:
    if getattr(error.orig.diag, "constraint_name", None) == "uq_document_title":
        return JSONResponse({"detail": "This title exists"}, 409)
    raise error
```

Check the name of the constraint. An unknown one is a mistake in your program and must stay a 500.

The error appears at the moment of the `INSERT`, and this is not at `session.add`. The session sends its changes with `flush()`, before a query, or with the commit. Call `await session.flush()` when you need the new `id` or want the error at this place.

**After an error, the transaction is over.** Each further query raises `PendingRollbackError` until you roll back. If you want to continue, put the risky part into a savepoint:

```python
try:
    async with session.begin_nested():         # sends the INSERT at its end
        session.add(Document(title="maybe there", body=""))
except IntegrityError:
    ...                                        # the transaction outside continues
```

---

## 5. Two people change one row

Eva and Adam open the same document. Eva saves. Then Adam saves and overwrites her text without knowing it. This is a **lost update**.

A version number prevents it. The client sends the version that it has seen, and the database compares:

```sql
UPDATE document SET body = …, version = 8 WHERE id = 5 AND version = 7
```

If no row changes, somebody was faster. SQLAlchemy does this for you:

```python
__mapper_args__ = {"version_id_col": version}
```

It raises `StaleDataError`, which the example turns into a 409. You still have to compare the version of the client yourself. SQLAlchemy only knows the one that it has just loaded.

<!-- algorithm: OPTIMISTIC-CHANGE lib=../examples/lib/06-optimistic-save.ts#change -->

```text
OPTIMISTIC-CHANGE(store, apply, attempts)
1   repeat at most attempts times
2       seen = read the row with its version
3       value = apply(seen.value)
4       in one step of the store:
5           if stored.version = seen.version
6               // invariant: value contains every change that was confirmed before
7               stored = (seen.version + 1, value)
8               return stored
9   return conflict
```

**Optimizations:** Nobody holds a lock between reading and writing, so a person can think for an hour about a form. The price is repeated work. With many writers on one row, most attempts fail, and a lock (`SELECT … FOR UPDATE`) or a single `UPDATE … SET count = count + 1` is better. Of all clients that try at once, one always succeeds.

Repeat automatically only if the change can be calculated again, such as "add a tag". If a person wrote the text, show both versions and let the person decide.

Implementation: [TypeScript](../examples/lib/06-optimistic-save.ts), [Python](../examples/python/lib/optimistic_save.py) and [Scala](../examples/scala/lib/OptimisticSave.scala). The [model](../examples/tla/06-optimistic-save.tla.ts) tries all orders of two clients. A [live test](../examples/python/integration/test_06_database.py) lets four requests change one document 100 times.

---

## 6. The pool of connections

| Setting         | Default | Meaning                                               |
| --------------- | ------- | ----------------------------------------------------- |
| `pool_size`     | 5       | Connections that stay open                            |
| `max_overflow`  | 10      | More for a short time                                 |
| `pool_timeout`  | 30 s    | How long a request waits before a `TimeoutError`      |
| `pool_pre_ping` | `False` | Tests a connection before use and replaces a dead one |
| `pool_recycle`  | Never   | Replaces connections after this time                  |

**Calculate the sum:** processes × (`pool_size` + `max_overflow`) must be smaller than `max_connections` of the database, during a deployment even twice. With 4 processes and the defaults, that is 60 connections, and 120 while old and new versions run together.

A default of 30 seconds is long. The client has given up by then. The example uses 5.

After a restart of the database, the pool contains dead connections. Without `pool_pre_ping`, the first requests fail. With it, each transaction pays one more short round trip.

---

## 7. Migrations with Alembic

A **migration** is a file that changes the tables from one version to the next. Alembic stores the current version in a table of your database.

```bash
alembic revision --autogenerate -m "add comments"   # compares the models with a database
alembic upgrade head                                # runs all missing migrations
alembic check                                       # fails if models and migrations differ
```

**Read every generated file.** Alembic sees a renamed column as "drop one, add another", and that deletes data. It does not see changes in triggers or in most custom SQL.

Run migrations as a step of the deployment and not at the start of each process. If several could still start at once, take a lock. The example does this in [env.py](../examples/python/migrations/env.py), and a live test starts three processes together.

**Changes without a pause.** While the new version starts, the old one still runs. So each migration must fit both:

1. Add the new column, which may be empty.
2. Deploy code that writes both columns and still reads the old one.
3. Copy the old rows in small steps.
4. Deploy code that reads the new column and still writes both.
5. Deploy code that uses only the new column.
6. Delete the old column.

**Locks.** Even a quick `ALTER TABLE` waits for running transactions, and all new queries wait behind it. `SET lock_timeout = '2s'` makes the migration give up. Build an index with `CONCURRENTLY`, outside of a transaction:

```python
with op.get_context().autocommit_block():
    op.create_index("ix_comment_document_id", "comment", ["document_id"], postgresql_concurrently=True)
```

---

## 8. Then vs now

| Before | Now |
| --- | --- |
| `session.query(Document).filter(…)` | `select(Document).where(…)` with `session.scalars` |
| `Column(Integer)` | `Mapped[int]` with `mapped_column()` (2.0) |
| `databases` or `asyncpg` next to SQLAlchemy | `AsyncSession` (1.4) |
| `postgresql://` meant `psycopg2` | It means `psycopg` 3 (2.1) |
| Raw SQL did not send pending changes | Every statement of the session sends them first (2.1) |
| `greenlet` was installed by itself | Install `sqlalchemy[asyncio]` (2.1) |

When you go to 2.1, write the driver into the address (`postgresql+psycopg`), so that no default can change it.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The migration that blocked itself**

- **Naive assumption / failure mode:** Every process runs the migrations at startup, protected by `SELECT pg_advisory_lock(…)`, and one of them builds an index with `CONCURRENTLY`.
- **Mechanism and observable signal:** The index waits until all older transactions have ended, and the second process waits for the lock inside such a transaction; PostgreSQL reports `deadlock detected` and leaves an invalid index behind.
- **Production practice and trade-off:** Ask with `pg_try_advisory_lock` in a loop with a pause, so that no transaction stays open; the waiting processes start up to one pause later. The first version of our example had this mistake, and the test with three processes found it.

**Case 2: The list that became slow with success**

- **Naive assumption / failure mode:** A synchronous endpoint returns documents with their comments, and with the ten rows of the test data it takes 15 ms.
- **Mechanism and observable signal:** Each document loads its comments with its own query; with 500 documents the endpoint sends 501 queries, and the database statistics show one short query with a huge number of calls.
- **Production practice and trade-off:** Set `lazy="raise_on_sql"`, use `selectinload` in the query and count the statements in a test; each endpoint then has to say what it loads.

## Expert and Niche Boundary Cases

- **Attributes after a commit — Trigger:** an async session without `expire_on_commit=False`, and the code reads an object after the commit. **Observable signal:** `MissingGreenlet` in a line that only reads a name. **Blast radius:** each endpoint that commits and then uses the object. **Decision/containment rule:** set the option in the session factory. Proof: [`../examples/python/test_06_sessions.py`](../examples/python/test_06_sessions.py) › `"test_after_a_commit_the_attributes_need_a_query_by_default"`.
- **An old object from the session — Trigger:** another transaction or an `UPDATE` as raw SQL changes a row that this session has already loaded. **Observable signal:** a new query returns the old values, although the log shows the `SELECT`. **Blast radius:** this session. **Decision/containment rule:** `populate_existing=True` for this query, or a new session. Proof: [`../examples/python/test_06_sessions.py`](../examples/python/test_06_sessions.py) › `"test_a_session_returns_the_object_that_it_already_has"`.
- **Work after a caught error — Trigger:** the code catches `IntegrityError` and continues with the same session. **Observable signal:** `PendingRollbackError` in the next, correct query. **Blast radius:** the rest of the request, and earlier changes of the transaction are lost. **Decision/containment rule:** a savepoint around the risky statement. Proof: [`../examples/python/test_06_sessions.py`](../examples/python/test_06_sessions.py) › `"test_after_an_error_the_session_needs_a_rollback"`.

## Continuity

- **Previous module:** [Module 05: Async and Sync Boundaries](05-async-and-sync-boundaries.md)
- **Next module:** [Module 07: Authentication and Scopes](07-authentication-and-scopes.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 6 of the ordered route.
- **Cross-track ownership:** optional reading: [postgres · Module 08](../../postgres/modules/08-concurrency-mvcc-and-isolation.md) explains isolation and locks.

---

## Interview Drill

<details><summary>1. What is the difference between an engine and a session?</summary>

The engine lives as long as the program and holds the pool. A session belongs to one request and tracks its objects and its transaction. See [§ 1](#1-engine-session-transaction).
</details>

<details><summary>2. What does `MissingGreenlet` mean?</summary>

The code has read an attribute that is not loaded, and an async session cannot load it without `await`. Load it in the query, for example with `selectinload`. See [§ 3](#3-loading-related-rows).
</details>

<details><summary>3. How do you find and repair an N+1 problem?</summary>

Count the statements of one request. If the number grows with the rows, load the relation with `selectinload` or `joinedload`. See [§ 3](#3-loading-related-rows).
</details>

<details><summary>4. Why is "select, then insert" not enough for unique titles?</summary>

Two requests can both find nothing and then both insert. A unique constraint refuses the second one. See [§ 4](#4-errors-of-the-database).
</details>

<details><summary>5. How does a version column prevent a lost update?</summary>

The `UPDATE` has the condition `version = …`. If somebody else was faster, it changes no row, and the client gets a 409. See [§ 5](#5-two-people-change-one-row).
</details>

<details><summary>6. How large should the pool be?</summary>

All processes together, with overflow and during a deployment, must stay below the limit of the database. Start small and measure the waiting time. See [§ 6](#6-the-pool-of-connections).
</details>

<details><summary>7. How do you rename a column without a pause?</summary>

In several releases: add, write both, copy, read the new one and still write both, use only the new one, delete. See [§ 7](#7-migrations-with-alembic).
</details>

<details><summary>8. May two tasks of a `TaskGroup` share a session?</summary>

No. A session stands for one transaction on one connection. Each task needs its own. See [§ 1](#1-engine-session-transaction).
</details>
