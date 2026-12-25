"""Proofs for Module 07: authentication and scopes."""

import asyncio
import secrets
import time
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any

import httpx2
import jwt
import pytest
from fastapi import APIRouter, Depends, FastAPI, Security
from fastapi.security import APIKeyHeader, HTTPBearer, SecurityScopes
from fastapi.testclient import TestClient

from apps import accounts as module
from apps.accounts import AUDIENCE, ISSUER, Accounts, Document, User, app, passwords, signing_key
from support import running

KEY = secrets.token_bytes(32)
ALL = frozenset({"documents:read", "documents:write"})
WORD = secrets.token_urlsafe()


@pytest.fixture
def data() -> Accounts:
    stored = Accounts()
    word = passwords.hash(WORD)
    stored.users = {
        "eva": User(1, word, ALL),
        "adam": User(2, word, frozenset({"documents:read"})),
    }
    stored.documents = {1: Document(1, 1, "Of Eva"), 2: Document(2, 2, "Of Adam")}
    return stored


@pytest.fixture
def client(data: Accounts) -> Iterator[TestClient]:
    app.dependency_overrides = {signing_key: lambda: KEY, Accounts: lambda: data}
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides = {}


def sign_in(client: TestClient, name: str = "eva", scope: str = "") -> dict[str, Any]:
    form = {"username": name, "password": WORD, "scope": scope}
    answer = client.post("/token", data=form)
    assert answer.status_code == 200, answer.text
    body: dict[str, Any] = answer.json()
    return body


def bearer(token: str) -> dict[str, str]:
    return {"authorization": f"Bearer {token}"}


def test_401_means_who_are_you_and_403_means_not_allowed(client: TestClient) -> None:
    nobody = client.delete("/documents/1")
    assert (nobody.status_code, nobody.headers["www-authenticate"]) == (401, "Bearer")

    reader = bearer(sign_in(client, scope="documents:read")["access_token"])
    assert client.get("/documents/1", headers=reader).json()["title"] == "Of Eva"
    denied = client.delete("/documents/1", headers=reader)
    assert denied.status_code == 403
    assert 'error="insufficient_scope"' in denied.headers["www-authenticate"]

    writer = bearer(sign_in(client)["access_token"])
    assert client.delete("/documents/1", headers=writer).status_code == 204


def test_nobody_gets_more_scopes_than_the_account_has(client: TestClient) -> None:
    token = sign_in(client, "adam", "documents:read documents:write")["access_token"]
    assert client.delete("/documents/2", headers=bearer(token)).status_code == 403


def test_a_document_of_another_user_does_not_exist(client: TestClient) -> None:
    token = bearer(sign_in(client)["access_token"])
    other = client.get("/documents/2", headers=token)
    missing = client.get("/documents/99", headers=token)
    assert (other.status_code, other.json()) == (missing.status_code, missing.json())
    assert client.delete("/documents/2", headers=token).status_code == 404


def test_an_unknown_name_costs_as_much_work_as_a_wrong_password(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    checked: list[str] = []

    class Counting:
        def verify(self, _word: str, stored: str) -> bool:
            checked.append(stored)
            return False

    monkeypatch.setattr(module, "passwords", Counting())
    answers = [
        client.post("/token", data={"username": name, "password": "x"}) for name in ("eva", "zoe")
    ]
    assert [answer.status_code for answer in answers] == [401, 401]
    assert answers[0].json() == answers[1].json()
    assert len(checked) == 2


CLAIMS = {"iss": ISSUER, "aud": AUDIENCE, "sub": "1", "scope": "documents:read"}


@pytest.mark.parametrize(
    ("claims", "key", "algorithm", "status"),
    [
        ({}, KEY, "HS256", 200),
        ({"exp": datetime.now(UTC) - timedelta(minutes=1)}, KEY, "HS256", 401),
        ({"exp": None}, KEY, "HS256", 401),
        ({"aud": "another-api"}, KEY, "HS256", 401),
        ({"iss": "https://evil.example"}, KEY, "HS256", 401),
        ({}, secrets.token_bytes(32), "HS256", 401),
        ({}, None, "none", 401),
    ],
    ids=["good", "old", "no end", "other service", "other issuer", "other key", "unsigned"],
)
def test_only_a_token_for_this_service_opens_the_door(
    client: TestClient, claims: dict[str, Any], key: Any, algorithm: str, status: int
) -> None:
    content = CLAIMS | {"exp": datetime.now(UTC) + timedelta(minutes=1)} | claims
    content = {name: value for name, value in content.items() if value is not None}
    token = jwt.encode(content, key, algorithm=algorithm)
    assert client.get("/documents/1", headers=bearer(token)).status_code == status


def renew(client: TestClient, token: str) -> httpx2.Response:
    return client.post("/token/refresh", json={"refresh_token": token})


def test_an_old_refresh_token_ends_the_session(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    first = sign_in(client)["refresh_token"]
    second = renew(client, first).json()["refresh_token"]
    assert renew(client, first).status_code == 200  # the answer may have been lost

    later = time.time() + 60
    monkeypatch.setattr(time, "time", lambda: later)
    assert renew(client, first).status_code == 401
    assert renew(client, second).status_code == 401


def test_a_renewal_does_not_add_scopes(client: TestClient) -> None:
    limited = sign_in(client, scope="documents:read")
    renewed = renew(client, limited["refresh_token"]).json()["access_token"]
    assert client.delete("/documents/1", headers=bearer(renewed)).status_code == 403


def test_two_tabs_can_renew_at_the_same_time(data: Accounts) -> None:
    app.dependency_overrides = {signing_key: lambda: KEY, Accounts: lambda: data}

    async def race(url: str) -> None:
        async with httpx2.AsyncClient(base_url=url) as api:
            form = {"username": "eva", "password": WORD}
            token = (await api.post("/token", data=form)).json()["refresh_token"]
            for _ in range(100):
                answers = await asyncio.gather(
                    *(api.post("/token/refresh", json={"refresh_token": token}) for _ in range(3))
                )
                assert [answer.status_code for answer in answers] == [200, 200, 200]
                token = answers[0].json()["refresh_token"]

    with running(app) as url:
        asyncio.run(race(url))
    app.dependency_overrides = {}


def test_every_path_except_the_sign_in_needs_a_user() -> None:
    open_paths = {
        f"{method.upper()} {path}"
        for path, operations in app.openapi()["paths"].items()
        for method, operation in operations.items()
        if "security" not in operation
    }
    assert open_paths == {"POST /token", "POST /token/refresh"}


def test_scopes_of_all_levels_come_together() -> None:
    async def user(scopes: SecurityScopes) -> list[str]:
        return scopes.scopes

    async def editor(found: Annotated[list[str], Security(user, scopes=["write"])]) -> list[str]:
        return found

    example = FastAPI()

    @example.get("/")
    async def read(found: Annotated[list[str], Security(editor, scopes=["admin"])]) -> list[str]:
        return found

    assert TestClient(example).get("/").json() == ["admin", "write"]


def test_the_router_and_the_path_check_their_scopes_one_after_the_other() -> None:
    calls: list[list[str]] = []

    async def user(scopes: SecurityScopes) -> None:
        calls.append(scopes.scopes)

    router = APIRouter(dependencies=[Security(user, scopes=["read"])])

    @router.get("/")
    async def read(_: Annotated[None, Security(user, scopes=["write"])]) -> None: ...

    example = FastAPI()
    example.include_router(router)
    TestClient(example).get("/")
    assert calls == [["read"], ["write"]]


def test_two_ways_to_sign_in_need_auto_error_false() -> None:
    header = APIKeyHeader(name="X-API-Key", auto_error=False)
    token = HTTPBearer(auto_error=False)
    example = FastAPI()

    @example.get("/")
    async def read(
        key: Annotated[str | None, Depends(header)], credentials: Annotated[Any, Depends(token)]
    ) -> str:
        return "key" if key else "token" if credentials else "nobody"

    test_client = TestClient(example)
    assert test_client.get("/", headers={"X-API-Key": "a"}).json() == "key"
    assert test_client.get("/", headers=bearer("a")).json() == "token"
    assert test_client.get("/").json() == "nobody"
