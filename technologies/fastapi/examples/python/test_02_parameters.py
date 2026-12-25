"""Proofs for Module 02: path operations and parameters."""

from typing import Annotated, Any

from fastapi import APIRouter, BackgroundTasks, Body, FastAPI, Form, Header, Query, UploadFile
from fastapi.testclient import TestClient
from pydantic import BaseModel

from apps.parameters import app

client = TestClient(app)


def places(response: Any) -> list[list[str | int]]:
    """Where the errors of an answer with status 422 are."""
    assert response.status_code == 422, response.text
    return [error["loc"] for error in response.json()["detail"]]


def test_the_name_decides_where_a_value_comes_from() -> None:
    example = FastAPI()

    class Item(BaseModel):
        name: str

    @example.put("/items/{item_id}")
    async def update(item_id: int, item: Item, notify: bool = False) -> list[Any]:
        return [item_id, item.name, notify]

    answer = TestClient(example).put("/items/7?notify=yes", json={"name": "lamp"})
    assert answer.json() == [7, "lamp", True]


def test_a_fixed_path_must_stand_before_the_parameter() -> None:
    assert client.get("/documents/latest").json() == "the newest document"
    wrong = FastAPI()

    @wrong.get("/documents/{document_id}")
    async def read(document_id: int) -> int:
        return document_id

    @wrong.get("/documents/latest")
    async def latest() -> str:
        return "the newest document"

    assert places(TestClient(wrong).get("/documents/latest")) == [["path", "document_id"]]


def test_a_path_parameter_stops_at_a_slash_unless_it_says_path() -> None:
    assert client.get("/documents/1/files/2026/may/a.pdf").json() == "2026/may/a.pdf"
    assert client.get("/documents/1/2").status_code == 404


def test_a_wrong_method_is_405_and_names_the_right_one() -> None:
    answer = client.delete("/documents/1")
    assert (answer.status_code, answer.headers["allow"]) == (405, "GET")


def test_a_slash_at_the_end_is_answered_with_a_redirect() -> None:
    answer = client.get("/documents/?limit=5", follow_redirects=False)
    assert answer.status_code == 307
    assert answer.headers["location"] == "http://testserver/documents?limit=5"


def test_a_model_for_the_query_refuses_unknown_names() -> None:
    found = client.get("/documents?kind=invoice&since=2026-05-01&tag=a&tag=b").json()
    assert found["tag"] == ["a", "b"]
    assert (found["kind"], found["since"], found["limit"]) == ("invoice", "2026-05-01", 20)
    assert places(client.get("/documents?limt=5")) == [["query", "limt"]]
    assert places(client.get("/documents?limit=1000&kind=photo")) == [
        ["query", "kind"],
        ["query", "limit"],
    ]


def test_forbid_also_refuses_the_parameters_beside_the_model() -> None:
    example = FastAPI()

    class Page(BaseModel, extra="forbid"):
        limit: int = 20

    @example.get("/")
    async def read(page: Annotated[Page, Query()], q: str = "") -> str:
        return q

    assert places(TestClient(example).get("/?q=lamp")) == [["query", "q"]]


def test_forbid_for_headers_refuses_every_client() -> None:
    example = FastAPI()

    class Team(BaseModel, extra="forbid"):
        x_team: str

    @example.get("/")
    async def read(team: Annotated[Team, Header()]) -> str:
        return team.x_team

    answer = TestClient(example).get("/", headers={"X-Team": "red"})
    assert ["header", "host"] in places(answer)


def test_a_list_without_query_is_a_body() -> None:
    example = FastAPI()

    @example.get("/")
    async def read(tag: list[str]) -> list[str]:
        return tag

    assert places(TestClient(example).get("/?tag=a")) == [["body"]]


def test_none_as_a_type_does_not_make_a_parameter_optional() -> None:
    example = FastAPI()

    @example.get("/")
    async def read(q: str | None, page: int | None = None) -> None: ...

    assert places(TestClient(example).get("/")) == [["query", "q"]]


def test_null_in_a_body_is_not_the_default() -> None:
    example = FastAPI()

    @example.post("/")
    async def create(count: Annotated[int, Body(embed=True)] = 3) -> int:
        return count

    test_client = TestClient(example)
    assert test_client.post("/", json={}).json() == 3
    assert places(test_client.post("/", json={"count": None})) == [["body", "count"]]


def test_headers_change_the_underscore_and_can_repeat() -> None:
    headers = [("User-Agent", "curl"), ("X-Team", "red"), ("X-Team", "blue")]
    answer = client.get("/whoami", headers=headers + [("Cookie", "session=abc")]).json()
    assert answer == {"agent": "curl", "teams": ["red", "blue"], "session": "abc"}
    assert client.get("/whoami", headers=[("x_team", "red")]).json()["teams"] is None


def test_a_form_with_a_file() -> None:
    answer = client.post(
        "/documents",
        data={"title": "Contract", "signed": "on"},
        files={"file": ("a.pdf", b"x" * 200_000)},
    )
    assert answer.status_code == 201
    assert answer.json() == {"title": "Contract", "name": "a.pdf", "size": 200_000, "signed": True}


def test_an_empty_field_and_an_unselected_file_count_as_missing() -> None:
    boundary = "b"
    body = (
        '--b\r\nContent-Disposition: form-data; name="title"\r\n\r\n\r\n'
        '--b\r\nContent-Disposition: form-data; name="file"; filename=""\r\n\r\n\r\n--b--\r\n'
    )
    headers = {"content-type": f"multipart/form-data; boundary={boundary}"}
    answer = client.post("/documents", content=body, headers=headers)
    assert places(answer) == [["body", "title"], ["body", "file"]]
    assert {error["type"] for error in answer.json()["detail"]} == {"missing"}


def test_an_unchecked_box_uses_the_default() -> None:
    example = FastAPI()

    @example.post("/")
    async def save(news: Annotated[bool, Form()] = True, name: Annotated[str, Form()] = "") -> bool:
        return news

    assert TestClient(example).post("/", data={"name": "Eva"}).json() is True


def test_the_file_name_comes_from_the_client() -> None:
    answer = client.post(
        "/documents", data={"title": "x"}, files={"file": ("../../etc/passwd", b"")}
    )
    assert answer.json()["name"] == "../../etc/passwd"


def test_a_small_upload_stays_in_memory_and_a_large_one_goes_to_a_file() -> None:
    example = FastAPI()

    @example.post("/")
    async def upload(file: UploadFile) -> bool:
        return bool(getattr(file.file, "_rolled"))

    test_client = TestClient(example)
    assert test_client.post("/", files={"file": b"x" * 1024 * 1024}).json() is False
    assert test_client.post("/", files={"file": b"x" * (1024 * 1024 + 1)}).json() is True


def test_the_file_is_open_in_a_background_task_and_closed_after_the_request() -> None:
    example = FastAPI()
    seen: list[UploadFile] = []
    sizes: list[int] = []

    async def later(file: UploadFile) -> None:
        sizes.append(len(await file.read()))
        seen.append(file)

    @example.post("/")
    async def upload(file: UploadFile, tasks: BackgroundTasks) -> None:
        tasks.add_task(later, file)

    TestClient(example).post("/", files={"file": b"12345"})
    assert sizes == [5]
    assert seen[0].file.closed


def test_a_type_in_the_path_is_a_part_of_the_search() -> None:
    example = FastAPI()

    @example.get("/documents/{document_id:int}")
    async def read(document_id: int) -> int:
        return document_id

    @example.get("/documents/latest")
    async def latest() -> str:
        return "the newest document"

    test_client = TestClient(example)
    assert test_client.get("/documents/7").json() == 7
    assert test_client.get("/documents/latest").json() == "the newest document"


def test_a_route_added_after_include_router_exists() -> None:
    example = FastAPI()
    late = APIRouter()
    example.include_router(late, prefix="/late")

    @late.get("/route")
    async def read() -> str:
        return "here"

    assert TestClient(example).get("/late/route").json() == "here"
    assert not any(getattr(route, "path", "") == "/late/route" for route in example.routes)


def test_two_functions_with_the_same_name_need_no_different_paths() -> None:
    names = [
        operation["operationId"]
        for path in app.openapi()["paths"].values()
        for operation in path.values()
    ]
    assert len(names) == len(set(names))
    assert "read_documents__document_id__get" in names


def test_static_files_come_after_the_routes(tmp_path: Any) -> None:
    (tmp_path / "index.html").write_text("<h1>app</h1>")
    (tmp_path / "app.js").write_text("start()")
    example = FastAPI()
    example.frontend("/", directory=tmp_path)

    @example.get("/api/ping")
    async def ping() -> str:
        return "pong"

    test_client = TestClient(example)
    assert test_client.get("/api/ping").json() == "pong"
    assert test_client.get("/app.js").text == "start()"
    page = {"accept": "text/html"}
    assert test_client.get("/settings/profile", headers=page).text == "<h1>app</h1>"
    assert test_client.get("/missing.js").status_code == 404
