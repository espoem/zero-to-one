"""Deterministic proofs for Module 15: FastAPI/Pydantic boundary and lifecycle invariants."""

import asyncio
import string
from collections.abc import AsyncIterator, Awaitable, Callable, Iterator
from contextlib import asynccontextmanager
from typing import Annotated, Any

import pytest
from fastapi import (
    BackgroundTasks,
    Depends,
    FastAPI,
    File,
    HTTPException,
    Request,
    Response,
    UploadFile,
    WebSocket,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.testclient import TestClient
from hypothesis import given, settings
from hypothesis import strategies as st
from lib.asgi_boundary import RawResponse, Route, project_response, resolve_route
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator


class UserIn(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=20)
    age: int = Field(ge=0, le=120)
    password: str = Field(min_length=8)

    @field_validator("name")
    @classmethod
    def name_is_letters(cls, value: str) -> str:
        if not value.isalpha():
            raise ValueError("name must contain letters only")
        return value


class UserOut(BaseModel):
    id: int
    name: str
    age: int


def test_response_model_is_a_total_egress_filter_and_validation_precedes_handler() -> None:
    app = FastAPI()
    calls: list[dict[str, Any]] = []

    @app.post("/users", response_model=UserOut, status_code=201)
    def create_user(payload: UserIn) -> dict[str, Any]:
        calls.append(payload.model_dump())
        return {
            "id": len(calls),
            "name": payload.name,
            "age": payload.age,
            "password": payload.password,
        }

    client = TestClient(app)
    response = client.post("/users", json={"name": "Ada", "age": 36, "password": "correct-horse"})
    assert response.status_code == 201
    assert response.json() == {"id": 1, "name": "Ada", "age": 36}
    assert "password" not in response.json()
    assert calls == [{"name": "Ada", "age": 36, "password": "correct-horse"}]

    schema = client.get("/openapi.json").json()["components"]["schemas"]["UserOut"]
    assert set(schema["properties"]) == {"id", "name", "age"}
    assert "password" not in schema["properties"]


@settings(max_examples=30, deadline=None)
@given(
    name=st.text(alphabet=string.ascii_letters, min_size=1, max_size=20),
    age=st.integers(min_value=0, max_value=120),
)
def test_valid_generated_payloads_round_trip_without_extra_fields(name: str, age: int) -> None:
    app = FastAPI()
    seen: list[str] = []

    @app.post("/users", response_model=UserOut)
    def create_user(payload: UserIn) -> dict[str, Any]:
        seen.append(payload.name)
        return {"id": 1, "name": payload.name, "age": payload.age, "role": "admin"}

    client = TestClient(app)
    response = client.post("/users", json={"name": name, "age": age, "password": "long-enough"})
    assert response.status_code == 200
    body = response.json()
    assert body == {"id": 1, "name": name, "age": age}
    assert "role" not in body
    assert seen == [name]


@pytest.mark.parametrize(
    "invalid_fields",
    [
        {"name": ""},
        {"name": "Ada1"},
        {"age": -1},
        {"age": 121},
        {"password": "short"},
    ],
)
def test_single_fault_invalid_payloads_return_422_and_never_call_handler(
    invalid_fields: dict[str, Any],
) -> None:
    app = FastAPI()
    called = 0

    @app.post("/users", response_model=UserOut, status_code=201)
    def create_user(payload: UserIn) -> dict[str, Any]:
        nonlocal called
        called += 1
        return {"id": 1, "name": payload.name, "age": payload.age}

    payload: dict[str, Any] = {"name": "Ada", "age": 36, "password": "long-enough"}
    payload.update(invalid_fields)
    response = TestClient(app).post("/users", json=payload)
    assert response.status_code == 422
    assert called == 0


def test_response_model_bypass_and_missing_model_negative_cases() -> None:
    app = FastAPI()

    class OnlyId(BaseModel):
        id: int

    @app.get("/raw")
    def raw() -> dict[str, Any]:
        return {"id": 1, "password": "secret"}

    @app.get("/direct", response_model=OnlyId)
    def direct() -> JSONResponse:
        return JSONResponse({"id": 1, "password": "secret"})

    client = TestClient(app)
    assert client.get("/raw").json() == {"id": 1, "password": "secret"}
    assert client.get("/direct").json() == {"id": 1, "password": "secret"}


def test_pydantic_v2_validator_rejects_non_letters_and_preserves_error_contract() -> None:
    with pytest.raises(ValidationError) as exc_info:
        UserIn(name="Ada1", age=36, password="long-enough")
    errors = exc_info.value.errors()
    assert errors[0]["loc"] == ("name",)
    assert errors[0]["type"] == "value_error"


class Session:
    def __init__(self, ident: int) -> None:
        self.ident = ident


def test_yield_dependency_runs_once_closes_in_finally_and_caches_per_request() -> None:
    app = FastAPI()
    state = {"opens": 0, "closes": 0}

    def get_session() -> Iterator[Session]:
        state["opens"] += 1
        session = Session(state["opens"])
        try:
            yield session
        finally:
            state["closes"] += 1

    @app.get("/cached")
    def cached(
        first: Annotated[Session, Depends(get_session)],
        second: Annotated[Session, Depends(get_session)],
    ) -> dict[str, Any]:
        return {"same": first is second, "opens": state["opens"]}

    @app.get("/uncached")
    def uncached(
        first: Annotated[Session, Depends(get_session, use_cache=False)],
        second: Annotated[Session, Depends(get_session, use_cache=False)],
    ) -> dict[str, Any]:
        return {"same": first is second, "opens": state["opens"]}

    @app.get("/boom")
    def boom(session: Annotated[Session, Depends(get_session)]) -> dict[str, Any]:
        raise HTTPException(status_code=503, detail="simulated failure")

    @app.post("/invalid")
    def invalid(
        payload: UserIn, session: Annotated[Session, Depends(get_session)]
    ) -> dict[str, str]:
        return {"name": payload.name}

    client = TestClient(app, raise_server_exceptions=False)
    assert client.get("/cached").json() == {"same": True, "opens": 1}
    assert state == {"opens": 1, "closes": 1}
    assert client.get("/uncached").json() == {"same": False, "opens": 3}
    assert state == {"opens": 3, "closes": 3}
    assert client.get("/boom").status_code == 503
    assert state == {"opens": 4, "closes": 4}
    assert client.post("/invalid", json={"name": "", "age": -1, "password": "x"}).status_code == 422
    assert state == {"opens": 5, "closes": 5}


def test_dependency_overrides_swap_test_double_without_mutating_production_graph() -> None:
    app = FastAPI()

    def get_tenant() -> str:
        return "prod-tenant"

    @app.get("/tenant")
    def tenant(value: Annotated[str, Depends(get_tenant)]) -> dict[str, str]:
        return {"tenant": value}

    client = TestClient(app)
    assert client.get("/tenant").json() == {"tenant": "prod-tenant"}
    app.dependency_overrides[get_tenant] = lambda: "test-tenant"
    try:
        assert client.get("/tenant").json() == {"tenant": "test-tenant"}
    finally:
        app.dependency_overrides.clear()
    assert client.get("/tenant").json() == {"tenant": "prod-tenant"}


def test_route_precedence_is_first_match_and_type_validation_does_not_fall_through() -> None:
    good = FastAPI()

    @good.get("/items/special")
    def special_good() -> dict[str, bool]:
        return {"special": True}

    @good.get("/items/{item_id}")
    def item_good(item_id: int) -> dict[str, int]:
        return {"item_id": item_id}

    client = TestClient(good)
    assert client.get("/items/special").json() == {"special": True}
    assert client.get("/items/abc").status_code == 422

    reversed_order = FastAPI()

    @reversed_order.get("/items/{item_id}")
    def item_first(item_id: int) -> dict[str, int]:
        return {"item_id": item_id}

    @reversed_order.get("/items/special")
    def special_shadowed() -> dict[str, bool]:
        return {"special": True}

    shadow_client = TestClient(reversed_order)
    assert shadow_client.get("/items/special").status_code == 422


def test_sync_and_async_endpoints_execute_on_different_boundaries() -> None:
    app = FastAPI()

    def in_running_loop() -> bool:
        try:
            asyncio.get_running_loop()
        except RuntimeError:
            return False
        return True

    @app.get("/async")
    async def async_route() -> dict[str, bool]:
        return {"running_loop": in_running_loop()}

    @app.get("/sync")
    def sync_route() -> dict[str, bool]:
        return {"running_loop": in_running_loop()}

    client = TestClient(app)
    assert client.get("/async").json() == {"running_loop": True}
    assert client.get("/sync").json() == {"running_loop": False}


def test_lifespan_runs_startup_before_requests_and_shutdown_after_exit() -> None:
    events: list[str] = []

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        events.append("startup")
        try:
            yield
        finally:
            events.append("shutdown")

    app = FastAPI(lifespan=lifespan)

    @app.get("/state")
    def state() -> dict[str, list[str]]:
        return {"events": list(events)}

    with TestClient(app) as client:
        assert client.get("/state").json() == {"events": ["startup"]}
    assert events == ["startup", "shutdown"]


def test_middleware_wraps_handler_and_can_annotate_response() -> None:
    app = FastAPI()
    trace: list[str] = []

    @app.middleware("http")
    async def add_trace_header(
        request: Request, call_next: Callable[[Request], Awaitable[Response]]
    ) -> Response:
        trace.append("before:" + request.url.path)
        response: Response = await call_next(request)
        response.headers["x-trace"] = "m15"
        trace.append("after:" + request.url.path)
        return response

    @app.get("/ok")
    async def ok() -> dict[str, bool]:
        trace.append("handler:/ok")
        return {"ok": True}

    response = TestClient(app).get("/ok")
    assert response.status_code == 200
    assert response.headers["x-trace"] == "m15"
    assert trace == ["before:/ok", "handler:/ok", "after:/ok"]


def test_yield_dependency_ordering_background_and_streaming() -> None:
    app = FastAPI()
    events: list[str] = []

    def dep() -> Iterator[str]:
        events.append("dep-open")
        try:
            yield "session"
        finally:
            events.append("dep-close")

    @app.post("/bg")
    def bg(session: Annotated[str, Depends(dep)], tasks: BackgroundTasks) -> dict[str, str]:
        events.append("handler")
        tasks.add_task(events.append, "bg-task")
        return {"session": session}

    @app.get("/stream")
    def stream(session: Annotated[str, Depends(dep)]) -> StreamingResponse:
        events.append("handler")

        def body() -> Iterator[bytes]:
            events.append("stream-start")
            yield b"chunk"
            events.append("stream-end")

        return StreamingResponse(body())

    client = TestClient(app)
    assert client.post("/bg").status_code == 200
    assert events == ["dep-open", "handler", "bg-task", "dep-close"]
    events.clear()
    assert client.get("/stream").content == b"chunk"
    assert events == ["dep-open", "handler", "stream-start", "stream-end", "dep-close"]


def test_cors_wildcard_with_credentials_reflects_origin_and_allowlist_blocks() -> None:
    wildcard = FastAPI()
    wildcard.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @wildcard.get("/")
    def root_wildcard() -> dict[str, bool]:
        return {"ok": True}

    response = TestClient(wildcard).get("/", headers={"Origin": "https://evil.example"})
    assert response.headers["access-control-allow-origin"] == "https://evil.example"
    assert response.headers["access-control-allow-credentials"] == "true"

    allowlisted = FastAPI()
    allowlisted.add_middleware(
        CORSMiddleware,
        allow_origins=["https://good.example"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @allowlisted.get("/")
    def root_allowlisted() -> dict[str, bool]:
        return {"ok": True}

    client = TestClient(allowlisted)
    blocked = client.get("/", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in blocked.headers
    allowed = client.get("/", headers={"Origin": "https://good.example"})
    assert allowed.headers["access-control-allow-origin"] == "https://good.example"
    assert allowed.headers["access-control-allow-credentials"] == "true"


def test_upload_file_requires_multipart_and_streams_in_chunks() -> None:
    app = FastAPI()

    @app.post("/upload")
    async def upload(file: Annotated[UploadFile, File()]) -> dict[str, Any]:
        chunks: list[bytes] = []
        while chunk := await file.read(3):
            chunks.append(chunk)
        return {
            "filename": file.filename,
            "content_type": file.content_type,
            "content": b"".join(chunks).decode(),
            "chunks": len(chunks),
        }

    response = TestClient(app).post(
        "/upload", files={"file": ("note.txt", b"hello world", "text/plain")}
    )
    assert response.status_code == 200
    assert response.json() == {
        "filename": "note.txt",
        "content_type": "text/plain",
        "content": "hello world",
        "chunks": 4,
    }


def test_websocket_round_trip() -> None:
    app = FastAPI()

    @app.websocket("/ws")
    async def echo(websocket: WebSocket) -> None:
        await websocket.accept()
        text = await websocket.receive_text()
        await websocket.send_text(f"echo:{text}")
        await websocket.close()

    with TestClient(app).websocket_connect("/ws") as client:
        client.send_text("hi")
        assert client.receive_text() == "echo:hi"


def test_route_resolution_and_egress_projection_library_boundaries() -> None:
    """Pure boundary model proves no 422 fall-through and direct-Response bypass."""
    routes = [
        Route("GET", ("items", "{item_id}"), {"item_id": int}, "item_detail"),
        Route("GET", ("items", "special"), {}, "item_special"),
    ]
    assert resolve_route(routes, "GET", "/items/special").status == 422
    routed = resolve_route(routes, "GET", "/items/42")
    assert routed.status == 200
    assert routed.handler == "item_detail"
    assert routed.params == {"item_id": 42}
    assert resolve_route(routes, "GET", "/missing").status == 404
    assert resolve_route(routes, "POST", "/items/special").status == 405

    payload: dict[str, Any] = {"id": 1, "name": "Ada", "password": "secret"}
    assert project_response(payload, frozenset({"id", "name"})) == {"id": 1, "name": "Ada"}
    raw = RawResponse(payload)
    assert project_response(raw, frozenset({"id", "name"})) is raw
    assert project_response(payload, None) == payload
