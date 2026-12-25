# FastAPI Cheatsheet

FastAPI 0.168. A version in brackets says since when.

## Start and request path

| Task | Command or code |
| --- | --- |
| Install | `uv add "fastapi[standard]"` |
| Development | `fastapi dev main.py` |
| Production | `fastapi run main.py` |
| Name the application once | `[tool.fastapi]` with `entrypoint = "package.main:app"` in `pyproject.toml` |
| Description and pages | `/openapi.json`, `/docs`, `/redoc` |
| ASGI application | `async def app(scope, receive, send)` |
| Order of layers | Errors → body limit → your middleware → `HTTPException` → route → body → dependencies → function |
| Two middlewares | The last one added is the outermost |

## Parameters and routes

| Task | Code |
| --- | --- |
| Path | `item_id: Annotated[int, Path(ge=1)]` |
| Query, more than one value | `tag: Annotated[list[str], Query()] = []` |
| Query as a model without unknown names | `filter: Annotated[Filter, Query()]` with `extra="forbid"` |
| Header, cookie | `Annotated[str \| None, Header()] = None`, `Cookie()` |
| Form field, box | `Annotated[str, Form()]`, `Annotated[bool, Form()] = False` |
| File | `file: UploadFile`, then `await file.read(size)` |
| Rest of the path | `{file_path:path}` |
| Only digits | `{item_id:int}` |
| Group of routes | `APIRouter(prefix="/documents", tags=["documents"])`, `app.include_router(router)` |
| Folder with a web page | `app.frontend("/", directory="dist")` (0.138) |

## Models

| Task | Code |
| --- | --- |
| camelCase outside | `ConfigDict(alias_generator=to_camel, validate_by_name=True)` |
| Unknown fields are errors | `ConfigDict(extra="forbid")` |
| Read database objects | `ConfigDict(from_attributes=True)` |
| Limit | `Annotated[str, Field(min_length=1, max_length=200)]` |
| Rule over fields | `@model_validator(mode="after")`, raise `ValueError` |
| Union | `Annotated[A \| B, Field(discriminator="kind")]` |
| Field not sent | `note: str \| None \| MISSING = MISSING` (Pydantic 2.14), or `model_dump(exclude_unset=True)` |
| Output | Return type, or `response_model=InvoiceOut` |
| Money, time | `Decimal`, `AwareDatetime` |
| List without a model | `TypeAdapter(list[Row])`, once at the top of the file |

## Dependencies

| Task | Code |
| --- | --- |
| Name a dependency | `type Page = Annotated[tuple[int, int], Depends(page)]` |
| Only a check | `dependencies=[Depends(RequireRole("editor"))]` |
| Transaction | `Depends(transaction, scope="function")`: commits before the answer |
| Resource for a stream | The default scope: closes after the answer |
| Pool | `Depends(open_pool, scope="lifespan")` |
| At most five at once | `Depends(f, max_concurrency=5)` in one named type |
| New value at each place | `Depends(f, use_cache=False)` |
| Replace in a test | `app.dependency_overrides[f] = g`, then `.clear()` |
| Start the lifespan in a test | `with TestClient(app) as client:` |

## Async and sync

| Situation                        | Choice                                              |
| -------------------------------- | --------------------------------------------------- |
| Library with `await`             | `async def`                                         |
| Blocking library                 | `def`                                               |
| One blocking call in `async def` | `await run_in_threadpool(f, x)`                     |
| Heavy calculation                | `ProcessPoolExecutor` with `run_in_executor`        |
| Two calls at once                | `asyncio.TaskGroup`                                 |
| Time limit                       | `async with asyncio.timeout(1):`                    |
| Threads per process              | 40, `current_default_thread_limiter().total_tokens` |
| Set a context variable           | Only in `async def` dependencies                    |
| Find a blocking call             | `PYTHONASYNCIODEBUG=1`, `py-spy dump --pid …`       |

## Database

| Task | Code |
| --- | --- |
| Session factory | `async_sessionmaker(engine, expire_on_commit=False)` |
| Transaction | `async with factory.begin() as session:` |
| One row by key | `await session.get(Document, id)` |
| List with related rows | `select(Document).options(selectinload(Document.comments))` |
| Get the new `id` | `session.add(x)`, `await session.flush()` |
| Allow one statement to fail | `async with session.begin_nested():` |
| Version check | `__mapper_args__ = {"version_id_col": version}`, catch `StaleDataError` |
| Unique violation | `IntegrityError`, `error.orig.diag.constraint_name` |
| New migration | `alembic revision --autogenerate -m "…"`, then read it |
| Compare models and tables | `alembic check` |

## Security

| Task | Code |
| --- | --- |
| Read a bearer token | `Depends(OAuth2PasswordBearer("token", scopes=…))` |
| Protect a router | `APIRouter(dependencies=[Security(current_user, scopes=["documents:read"])])` |
| Required scopes of the path and its dependencies | A parameter of the type `SecurityScopes` |
| Hash a password | `PasswordHash.recommended().hash(word)` in a `def` function |
| Check a token | `jwt.decode(token, key, algorithms=["HS256"], issuer=…, audience=…, options={"require": ["exp"]})` |
| Several ways to sign in | `auto_error=False` on each class |
| Compare secrets | `secrets.compare_digest(a, b)` |
| Data of one user | `WHERE id = :id AND owner_id = :user`, otherwise 404 |

## Errors and limits

| Task                    | Code                                                              |
| ----------------------- | ----------------------------------------------------------------- |
| Handler for HTTP errors | `@app.exception_handler(starlette.exceptions.HTTPException)`      |
| Handler for wrong input | `@app.exception_handler(RequestValidationError)`, without `input` |
| Handler for the rest    | `@app.exception_handler(Exception)`                               |
| Middleware              | `app.add_middleware(RequestId)`: last added runs first            |
| CORS for all answers    | `service = CORSMiddleware(app, allow_origins=[…])`                |
| Size of a body          | `FastAPI(max_body_size=65536)`, also for a router or a path       |
| Forms                   | `form_limits` with `max_fields`, `max_files`, `max_part_size`     |
| Too many requests       | 429 with `Retry-After`                                            |
| Too much load           | 503 with `Retry-After`, not for `/health`                         |

## Streams

| Task               | Code                                                         |
| ------------------ | ------------------------------------------------------------ |
| JSON Lines         | `async def export() -> AsyncIterable[Item]: yield item`      |
| Server-sent events | `response_class=EventSourceResponse` and `yield`             |
| Event with an id   | `yield ServerSentEvent(id="17", data=item)`                  |
| Continue           | `last_event_id: Annotated[int \| None, Header()] = None`     |
| Bytes              | `response_class=StreamingResponse` and `yield`               |
| WebSocket          | `@app.websocket("/x")`, `await websocket.accept()`           |
| Refuse a WebSocket | `raise WebSocketException(1008, "reason")` before `accept()` |
| Read until the end | `async for text in websocket.iter_text()`                    |

## Background work

| Task                           | Code                                                           |
| ------------------------------ | -------------------------------------------------------------- |
| After the answer, may get lost | `background.add_task(function, argument)`                      |
| As long as the process         | `asyncio.TaskGroup` in the lifespan                            |
| Must not get lost              | A row in a job table, in the same transaction                  |
| Answer for a started job       | `status_code=202` and the header `Location`                    |
| The same request once          | `insert(Job).on_conflict_do_nothing(index_elements=[Job.key])` |
| Next job                       | `select(Job).limit(1).with_for_update(skip_locked=True)`       |
| Dead worker                    | `free_at` as the end of a lease, `attempt` as the pass         |

## Structure and settings

| Task | Code |
| --- | --- |
| Group of paths | `APIRouter(prefix="/admin", tags=["admin"], dependencies=[…])` |
| Settings | `class Settings(BaseSettings)` with `SettingsConfigDict(env_prefix="SHELF_")` |
| Nested settings | `env_nested_delimiter="__"` |
| Secret | `SecretStr` and `hide_input_in_errors=True` |
| Check at the start | `Depends(load_settings, scope="lifespan")` |
| Short names for clients | `FastAPI(generate_unique_id_function=…)` |
| Describe a webhook | `@app.webhooks.post("name")` |
| Web page | `app.frontend("/", directory="dist")` |
| Old path | `@router.get("/old", deprecated=True)` |

## Tests and observability

| Task | Code |
| --- | --- |
| Test with lifespan | `with TestClient(app) as client:` |
| Do not raise server errors | `TestClient(app, raise_server_exceptions=False)` |
| Replace a dependency | `app.dependency_overrides[original] = replacement` |
| Async test | `AsyncClient(transport=ASGITransport(app), base_url="http://test")` |
| Undo all changes | `AsyncSession(connection, join_transaction_mode="create_savepoint")` |
| Random input | `@given(st.integers())` |
| Send telemetry | `FASTAPI_OTEL_AUTO_CONFIGURE=true` and `OTEL_EXPORTER_OTLP_ENDPOINT` |
| Leave out paths | `FastAPI(telemetry={"exclude": function})` |

## Deployment

| Task                            | Code                                                          |
| ------------------------------- | ------------------------------------------------------------- |
| Start                           | `fastapi run main.py --port 8000`                             |
| Several processes               | `uvicorn main:app --workers 4`                                |
| Quiet stop                      | `--timeout-lame-duck 5 --timeout-graceful-shutdown 20`        |
| Trust a proxy                   | `--forwarded-allow-ips 10.0.0.0/8`                            |
| Removed prefix                  | `--root-path /shelf`                                          |
| Limit                           | `--limit-concurrency 200` (counts idle connections too)       |
| New process after many requests | `--limit-max-requests 10000 --limit-max-requests-jitter 1000` |
| Connections                     | processes · (`pool_size` + `max_overflow`)                    |
