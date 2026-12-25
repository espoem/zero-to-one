"""Proofs for Module 11: structure, settings and the contract."""

import ast
from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Any, Literal

import pytest
from fastapi import APIRouter, Depends, FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel, SecretStr, ValidationError

from apps.contract_check import compare
from apps.shelf import service
from apps.shelf.main import create_app
from apps.shelf.settings import Limits, Settings, load_settings

TOKEN = "a long admin token"


@pytest.fixture
def client() -> Iterator[TestClient]:
    app = create_app()
    app.dependency_overrides[load_settings] = lambda: Settings(
        admin_token=SecretStr(TOKEN), limits=Limits(documents=2)
    )
    with TestClient(app) as client:
        yield client


def test_the_service_works_with_settings_from_the_test(client: TestClient) -> None:
    for expected in (201, 201, 409):
        assert client.post("/documents", json={"title": "a"}).status_code == expected
    assert client.delete("/admin/documents").status_code == 401
    wrong = client.delete("/admin/documents", headers={"x-admin-token": "no"})
    assert wrong.status_code == 403
    done = client.delete("/admin/documents", headers={"x-admin-token": TOKEN})
    assert done.status_code == 204
    assert client.get("/documents").json() == []


def test_the_rules_do_not_know_the_framework() -> None:
    tree = ast.parse(Path(service.__file__).read_text())
    imports = [node for node in ast.walk(tree) if isinstance(node, ast.Import | ast.ImportFrom)]
    names = {getattr(node, "module", None) or node.names[0].name for node in imports}
    assert names == {"dataclasses"}


@pytest.fixture
def place(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.chdir(tmp_path)
    return tmp_path


def test_a_variable_wins_over_the_file(place: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    (place / ".env").write_text(f"SHELF_ADMIN_TOKEN={TOKEN}\nSHELF_LIMITS__DOCUMENTS=5\n")
    assert Settings().limits.documents == 5
    monkeypatch.setenv("SHELF_LIMITS__DOCUMENTS", "7")
    assert Settings().limits.documents == 7
    assert TOKEN not in repr(Settings())


def test_a_missing_setting_stops_the_start(place: Path) -> None:
    with pytest.raises(ValidationError, match="admin_token"), TestClient(create_app()):
        pass


def test_a_wrong_secret_does_not_appear_in_the_error(
    place: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("SHELF_ADMIN_TOKEN", "tooshort")
    with pytest.raises(ValidationError) as caught:
        Settings()
    assert "admin_token" in str(caught.value)
    assert "tooshort" not in str(caught.value)


def test_a_misspelled_name_is_found_in_the_file_but_not_in_the_environment(
    place: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("SHELF_ADMIN_TOKEN", TOKEN)
    monkeypatch.setenv("SHELF_LIMITZ__DOCUMENTS", "7")
    assert Settings().limits.documents == 1000
    (place / ".env").write_text("SHELF_LIMITZ__DOCUMENTS=7\n")
    with pytest.raises(ValidationError, match="Extra inputs are not permitted"):
        Settings()


def test_a_misspelled_name_in_a_nested_model_is_an_error_in_both_places(
    place: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("SHELF_ADMIN_TOKEN", TOKEN)
    (place / ".env").write_text("SHELF_LIMITS__DOCUMENTZ=7\n")
    with pytest.raises(ValidationError, match="Extra inputs are not permitted"):
        Settings()
    (place / ".env").unlink()
    monkeypatch.setenv("SHELF_LIMITS__DOCUMENTZ", "7")
    with pytest.raises(ValidationError, match="Extra inputs are not permitted"):
        Settings()


def test_the_names_for_clients_are_short_and_the_webhook_is_described(client: TestClient) -> None:
    api = client.get("/openapi.json").json()
    ids = [
        operation["operationId"] for path in api["paths"].values() for operation in path.values()
    ]
    assert ids == ["documents-list_all", "documents-add", "admin-clear"]
    assert list(api["webhooks"]) == ["document-added"]


def test_a_path_that_is_added_after_the_router_was_included_works() -> None:
    router = APIRouter()
    app = FastAPI()
    app.include_router(router, prefix="/api")

    @router.get("/late")
    async def late() -> str:
        return "here"

    assert TestClient(app).get("/api/late").json() == "here"


def test_a_mounted_application_lives_alone() -> None:
    log: list[str] = []

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        log.append("start of the inner application")
        yield

    def who() -> str:
        return "real"

    inner = FastAPI(lifespan=lifespan)

    @inner.get("/who")
    async def read(name: Annotated[str, Depends(who)]) -> str:
        return name

    outer = FastAPI()
    outer.mount("/inner", inner)
    outer.dependency_overrides[who] = lambda: "replaced"
    with TestClient(outer) as client:
        assert client.get("/inner/who").json() == "real"
        assert client.get("/openapi.json").json()["paths"] == {}
        assert list(client.get("/inner/openapi.json").json()["paths"]) == ["/who"]
    assert log == []


def test_a_page_and_the_api_share_one_address(tmp_path: Path) -> None:
    (tmp_path / "index.html").write_text("<h1>Shelf</h1>")
    app = create_app()
    app.frontend("/", directory=tmp_path)
    app.dependency_overrides[load_settings] = lambda: Settings(admin_token=SecretStr(TOKEN))
    with TestClient(app) as client:
        assert client.get("/documents").json() == []
        page = client.get("/some/page", headers={"accept": "text/html"})
        assert page.text == "<h1>Shelf</h1>"
        assert client.get("/missing.js").status_code == 404


def api_with(request: type[BaseModel], answer: type[BaseModel]) -> dict[str, Any]:
    app = FastAPI()

    @app.post("/documents", response_model=answer)
    async def add(document: request) -> Any: ...  # type: ignore[valid-type]

    return app.openapi()


def test_the_check_finds_changes_that_break_clients() -> None:
    class Old(BaseModel):
        title: str
        state: Literal["new", "done"]

    class MoreFields(Old):
        tag: str

    class MoreStates(BaseModel):
        title: str
        state: Literal["new", "done", "lost"]

    old = api_with(Old, Old)
    assert compare(old, old) == []
    assert compare(old, api_with(Old, MoreFields)) == []
    assert compare(old, api_with(MoreStates, Old)) == []
    assert compare(old, api_with(MoreFields, Old)) == [
        "POST /documents: in the request, tag can be missing"
    ]
    assert compare(old, api_with(Old, MoreStates)) == [
        "POST /documents: in the answer, state can be lost"
    ]
    assert compare(old, FastAPI().openapi()) == ["POST /documents: is gone"]
