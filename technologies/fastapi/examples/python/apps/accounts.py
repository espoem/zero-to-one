"""Sign-in with a password, short access tokens, refresh tokens and scopes."""

import hashlib
import os
import secrets
import time
from collections.abc import AsyncIterator
from dataclasses import dataclass, replace
from datetime import UTC, datetime, timedelta
from itertools import count
from typing import Annotated, Any

import jwt
from fastapi import APIRouter, Body, Depends, FastAPI, HTTPException, Security
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm, SecurityScopes
from pwdlib import PasswordHash
from pydantic import BaseModel

from lib.refresh_session import Session, refresh

ISSUER = "https://accounts.example.com"
AUDIENCE = "documents-api"
SCOPES = {"documents:read": "Read your documents", "documents:write": "Change your documents"}

passwords = PasswordHash.recommended()
NOBODY = passwords.hash(secrets.token_urlsafe())


@dataclass(frozen=True)
class User:
    id: int
    password_hash: str
    scopes: frozenset[str]


@dataclass(frozen=True)
class Document:
    id: int
    owner_id: int
    title: str


@dataclass(frozen=True)
class SignIn:
    user: User
    scopes: frozenset[str]
    session: Session


class Accounts:
    """The stored data. A real service uses tables."""

    def __init__(self) -> None:
        self.numbers = count(1)
        self.users: dict[str, User] = {}
        self.documents: dict[int, Document] = {}
        self.sign_ins: dict[int, SignIn] = {}
        self.refresh_tokens: dict[str, tuple[int, int]] = {}  # hash -> (sign-in, number)

    def new_refresh_token(self, sign_in_id: int, number: int) -> str:
        token = secrets.token_urlsafe(32)
        self.refresh_tokens[fingerprint(token)] = (sign_in_id, number)
        return token


def fingerprint(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def signing_key() -> bytes:
    """The same key in all processes, at least 32 random bytes."""
    return bytes.fromhex(os.environ["SIGNING_KEY"])


type Key = Annotated[bytes, Depends(signing_key, scope="lifespan")]
type AccountsDep = Annotated[Accounts, Depends(Accounts, scope="lifespan")]


class Tokens(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int = 600


def access_token(user: User, scopes: frozenset[str], key: bytes) -> str:
    now = datetime.now(UTC)
    claims = {
        "iss": ISSUER,
        "aud": AUDIENCE,
        "sub": str(user.id),
        "exp": now + timedelta(minutes=10),
        "scope": " ".join(sorted(scopes)),
    }
    return jwt.encode(claims, key, algorithm="HS256")


def unauthorized(scopes: SecurityScopes) -> HTTPException:
    header = f'Bearer scope="{scopes.scope_str}"' if scopes.scopes else "Bearer"
    return HTTPException(401, "Not signed in", {"WWW-Authenticate": header})


bearer = OAuth2PasswordBearer("token", scopes=SCOPES)


async def current_user(
    scopes: SecurityScopes, token: Annotated[str, Depends(bearer)], key: Key
) -> int:
    """The id of the user. Every path and router says with `Security` which scopes it needs."""
    try:
        claims: dict[str, Any] = jwt.decode(
            token,
            key,
            algorithms=["HS256"],
            issuer=ISSUER,
            audience=AUDIENCE,
            options={"require": ["exp", "sub", "scope"]},
        )
    except jwt.InvalidTokenError:
        raise unauthorized(scopes) from None
    if missing := set(scopes.scopes) - set(claims["scope"].split()):
        header = f'Bearer error="insufficient_scope", scope="{scopes.scope_str}"'
        raise HTTPException(
            403, f"Missing: {', '.join(sorted(missing))}", {"WWW-Authenticate": header}
        )
    return int(claims["sub"])


async def hashing() -> AsyncIterator[None]:
    """A place for one password check. Each needs 64 MB of memory."""
    yield


app = FastAPI()


@app.post("/token", dependencies=[Depends(hashing, scope="function", max_concurrency=4)])
def sign_in(
    form: Annotated[OAuth2PasswordRequestForm, Depends()], accounts: AccountsDep, key: Key
) -> Tokens:
    """`def`, because a password check keeps a processor busy for about 30 ms."""
    user = accounts.users.get(form.username)
    # An unknown name takes as long as a wrong password.
    correct = passwords.verify(form.password, user.password_hash if user else NOBODY)
    if user is None or not correct:
        raise HTTPException(401, "Wrong name or password", {"WWW-Authenticate": "Bearer"})
    scopes = user.scopes & frozenset(form.scopes or user.scopes)
    sign_in_id = next(accounts.numbers)
    accounts.sign_ins[sign_in_id] = SignIn(user, scopes, Session(time.time()))
    return Tokens(
        access_token=access_token(user, scopes, key),
        refresh_token=accounts.new_refresh_token(sign_in_id, 1),
    )


@app.post("/token/refresh")
async def renew(
    refresh_token: Annotated[str, Body(embed=True)], accounts: AccountsDep, key: Key
) -> Tokens:
    """No `await` between reading and writing the session, so two requests cannot mix."""
    sign_in_id, number = accounts.refresh_tokens.get(fingerprint(refresh_token), (0, 0))
    known = accounts.sign_ins.get(sign_in_id)
    if known is None:
        raise HTTPException(401, "Sign in again")
    session, following = refresh(known.session, number, time.time(), grace=10)
    accounts.sign_ins[sign_in_id] = replace(known, session=session)
    if following is None:
        raise HTTPException(401, "Sign in again")
    return Tokens(
        access_token=access_token(known.user, known.scopes, key),
        refresh_token=accounts.new_refresh_token(sign_in_id, following),
    )


# The router demands a user. No path in it can forget the check.
documents = APIRouter(
    prefix="/documents", dependencies=[Security(current_user, scopes=["documents:read"])]
)


@documents.get("/{document_id}")
async def read(
    document_id: int, user_id: Annotated[int, Security(current_user)], accounts: AccountsDep
) -> Document:
    document = accounts.documents.get(document_id)
    if document is None or document.owner_id != user_id:
        raise HTTPException(404, "No such document")
    return document


@documents.delete("/{document_id}", status_code=204)
async def remove(
    document_id: int,
    user_id: Annotated[int, Security(current_user, scopes=["documents:write"])],
    accounts: AccountsDep,
) -> None:
    await read(document_id, user_id, accounts)
    del accounts.documents[document_id]


app.include_router(documents)
