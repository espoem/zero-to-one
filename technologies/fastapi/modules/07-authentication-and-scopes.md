# Module 07 — Authentication and Scopes

A protected service answers two questions for each request: who is this, and may this person do it? FastAPI has building blocks for both, but no finished sign-in. This module shows how the blocks fit together and where the usual holes are.

**After this module you can:**

- protect a whole router so that no path is forgotten;
- check a password without giving away which names exist;
- create and check short access tokens;
- renew them with refresh tokens that show a theft;
- use scopes, and know what scopes do not protect.

**You need:** [Module 05](05-async-and-sync-boundaries.md).

---

## 1. Who and what

| Question         | Name           | Failure                                          |
| ---------------- | -------------- | ------------------------------------------------ |
| Who are you?     | Authentication | **401**, with a `WWW-Authenticate` header        |
| May you do this? | Authorization  | **403**, or 404 if the object should stay secret |

FastAPI has classes that read the proof from the request and describe it in the documentation:

| Class | Reads |
| --- | --- |
| `OAuth2PasswordBearer`, `HTTPBearer` | `Authorization: Bearer …` |
| `APIKeyHeader`, `APIKeyCookie` | A header or a cookie that you name |
| `HTTPBasic` | `Authorization: Basic …` |
| `OpenIdConnect`, `OAuth2AuthorizationCodeBearer` | The same header, and they describe an external sign-in |

> [!WARNING]
> These classes only **read**. `Depends(HTTPBearer())` accepts every text as a token. You must check it.

---

## 2. Protect the router

```python
documents = APIRouter(
    prefix="/documents",
    dependencies=[Security(current_user, scopes=["documents:read"])],
)
```

Now each path in this router needs a user, also the one that somebody adds next year. An endpoint that needs the id asks for it again. FastAPI does not repeat the check if the scopes are the same.

A test guards the rest. It reads the OpenAPI description and lists all documented HTTP paths without a security rule:

```python
assert open_paths == {"POST /token", "POST /token/refresh"}
```

---

## 3. Checking a password

```python
passwords = PasswordHash.recommended()       # Argon2id
NOBODY = passwords.hash(secrets.token_urlsafe())


@app.post("/token", dependencies=[Depends(hashing, scope="function", max_concurrency=4)])
def sign_in(form: Annotated[OAuth2PasswordRequestForm, Depends()], …) -> Tokens:
    user = accounts.users.get(form.username)
    correct = passwords.verify(form.password, user.password_hash if user else NOBODY)
    if user is None or not correct:
        raise HTTPException(401, "Wrong name or password", {"WWW-Authenticate": "Bearer"})
```

Four decisions are in these lines:

- **A slow hash.** Argon2id is made to be slow and to need memory, so that a stolen table is hard to use. Never store a password or a quick hash such as SHA-256.
- **`def`, not `async def`.** One check takes about 30 ms of calculation. In the event loop, it would stop everybody.
- **The same work for an unknown name.** Without `NOBODY`, an unknown name gets a much quicker answer, and an attacker can collect the names that exist.
- **A limit.** Each check needs 64 MB. With 40 threads, 40 sign-ins at once need 2.5 GB.

You also need a limit per name and address against guessing ([Module 08](08-errors-middleware-and-limits.md)).

The complete example is [accounts.py](../examples/python/apps/accounts.py).

---

## 4. Short tokens and their renewal

An **access token** is a signed text. The service can check it without a query:

```python
claims = jwt.decode(
    token,
    key,
    algorithms=["HS256"],                          # never take the algorithm from the token
    issuer=ISSUER,
    audience=AUDIENCE,                             # a token for another service is wrong here
    options={"require": ["exp", "sub", "scope"]},  # otherwise a token without an end is valid forever
)
```

Everybody can read its content. It is signed and not encrypted.

Its weakness: you cannot take it back. If you block a user, the token works until `exp`. So let it live for a few minutes and give the client a second token for the renewal.

A **refresh token** is a long random text. The service stores only its SHA-256 hash. A quick hash is fine here, because nobody can guess 32 random bytes. Each token works once and is exchanged for the next one. If an old token comes back, two parties have it: the user and a thief. The service cannot know who is who, so it ends the session.

<!-- algorithm: REFRESH lib=../examples/lib/07-refresh-session.ts#refresh -->

```text
REFRESH(session, used, now, grace)
1   if session is revoked, return refused
2   if used = session.newest
3       session.newest = used + 1
4       session.replacedAt = now
5       return used + 1
6   if used = session.newest - 1 and now - session.replacedAt ≤ grace
7       return session.newest                  // the answer got lost, or two tabs asked at once
8   // invariant: used is neither the newest token nor the one before it within grace
9   revoke session
10  return refused
```

**Optimizations:** The session stores one number instead of a list of all used tokens. The grace time avoids that a lost answer signs the user out. The price is a short window in which a thief can use the last token too. Both then hold the newest token, and the theft shows up when the second of them exchanges it after the grace time.

Implementation: [TypeScript](../examples/lib/07-refresh-session.ts), [Python](../examples/python/lib/refresh_session.py) and [Scala](../examples/scala/lib/RefreshSession.scala). The [model](../examples/tla/07-refresh-session.tla.ts) lets a thief copy the token at any moment.

With a table, reading and writing the session must be one transaction with `SELECT … FOR UPDATE`. In the example it is enough that no `await` stands between them.

---

## 5. Scopes

A **scope** is a permission in the token. An endpoint says what it needs:

```python
user_id: Annotated[int, Security(current_user, scopes=["documents:write"])]
```

`Security` is `Depends` with a list of scopes. The function `current_user` receives the scopes of the path and of **all dependencies in between** in a parameter of the type `SecurityScopes`. The rule of a router is a call of its own with the scopes of the router, so a request must pass both:

```python
async def current_user(scopes: SecurityScopes, token: …, key: Key) -> int:
    ...
    if missing := set(scopes.scopes) - set(claims["scope"].split()):
        raise HTTPException(403, …, {"WWW-Authenticate": 'Bearer error="insufficient_scope" …'})
```

**A client may ask for any scope.** Give it only those that the account has: `user.scopes & frozenset(form.scopes)`. The renewal must keep this smaller set. The first version of our example forgot that, and a token for reading became one for writing after ten minutes.

---

## 6. What scopes do not protect

`documents:read` says that Eva may read documents. It does not say which ones. Without a second check, she changes the number in the address and reads those of Adam. This is the most common hole in APIs.

```python
document = accounts.documents.get(document_id)
if document is None or document.owner_id != user_id:
    raise HTTPException(404, "No such document")
```

Answer 404 in both cases, so that nobody learns which numbers exist. In SQL, put the owner into the query: `WHERE id = :id AND owner_id = :user`. Then nobody can forget the comparison.

---

## 7. Browsers, services and external sign-in

**Browser on your own domain.** Keep the token in a cookie with `HttpOnly`, `Secure` and `SameSite=Lax`. A script cannot read it. But the browser now sends it by itself, also if another page starts the request. `SameSite` stops most of these requests. Never change data in a `GET`. FastAPI also ignores JSON without the right content type, which stops simple forms of other pages.

**Another service.** Use an API key: random, stored as a hash, one for each client, so that you can block one. Compare secrets with `secrets.compare_digest` and not with `==`.

**Sign-in with a company account or a provider.** Do not build this yourself. The provider signs the tokens with its private key, and you check them with its public key:

```python
keys = jwt.PyJWKClient("https://login.example.com/.well-known/jwks.json")
key = await run_in_threadpool(keys.get_signing_key_from_jwt, token)     # may download, so not in the loop
claims = jwt.decode(token, key, algorithms=["RS256"], issuer=…, audience=…, options={"require": ["exp", "sub"]})
```

The browser should use the flow with a code and PKCE. The example in § 3 uses the password form of OAuth 2.0, because the documentation page of FastAPI supports it. OAuth 2.1 no longer contains it, nor the implicit flow. Use the password form only between your own page and your own service.

---

## 8. Then vs now

| Before                                    | Now                         |
| ----------------------------------------- | --------------------------- |
| `passlib` with bcrypt                     | `pwdlib` with Argon2id      |
| `python-jose`                             | `PyJWT`                     |
| `HTTPBearer` answered 403 without a token | 401 (0.122)                 |
| The security classes worked only for HTTP | Also for WebSockets (0.144) |

If clients of your API react to the 403, tell them before you upgrade over 0.122.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The invoice with the next number**

- **Naive assumption / failure mode:** Each path has a valid sign-in and the right scope, so the team considers the API safe.
- **Mechanism and observable signal:** A customer changes `/invoices/1041` to `/invoices/1042` and sees the invoice of a stranger; the log shows only normal requests with status 200.
- **Production practice and trade-off:** Put the owner into each query and test every path with the token of another user; this costs one more test per path and finds the hole before a customer does.

**Case 2: The sign-in page that took the service down**

- **Naive assumption / failure mode:** The sign-in is an `async def`, and Argon2 has its recommended settings.
- **Mechanism and observable signal:** After a mailing, 50 people per second sign in; each check stops the event loop for 30 ms, so all paths need seconds, and a version with `def` and without a limit is stopped by the platform because of its memory.
- **Production practice and trade-off:** Run the check in a thread and allow only a few at once; people then wait a little at the sign-in, and everybody else notices nothing.

## Expert and Niche Boundary Cases

- **A token without an end — Trigger:** a token has no `exp`, and `decode` has no `require`. **Observable signal:** none; the token works after years. **Blast radius:** the account that it names. **Decision/containment rule:** `options={"require": ["exp"]}` in every call. Proof: [`../examples/python/test_07_accounts.py`](../examples/python/test_07_accounts.py) › `"test_only_a_token_for_this_service_opens_the_door"`.
- **Two tabs renew at once — Trigger:** a page is open twice, and both tabs exchange the same refresh token. **Observable signal:** without a grace time, users are signed out for no visible reason. **Blast radius:** all users with several tabs. **Decision/containment rule:** accept the last token for a few more seconds. Proof: [`../examples/python/test_07_accounts.py`](../examples/python/test_07_accounts.py) › `"test_two_tabs_can_renew_at_the_same_time"`.
- **Permissions that grow — Trigger:** the client signs in with few scopes, and the renewal uses those of the account. **Observable signal:** the new access token contains more scopes than the first. **Blast radius:** every client that was limited on purpose. **Decision/containment rule:** store the scopes with the session. Proof: [`../examples/python/test_07_accounts.py`](../examples/python/test_07_accounts.py) › `"test_a_renewal_does_not_add_scopes"`.
- **Two ways to sign in — Trigger:** a path accepts a key or a token, and both classes have their default settings. **Observable signal:** 401 for a client with a correct key, because the token is missing. **Blast radius:** this path. **Decision/containment rule:** `auto_error=False` on both, and your own check that one of them is present. Proof: [`../examples/python/test_07_accounts.py`](../examples/python/test_07_accounts.py) › `"test_two_ways_to_sign_in_need_auto_error_false"`.

## Continuity

- **Previous module:** [Module 06: SQLAlchemy Sessions and Migrations](06-sqlalchemy-sessions-and-migrations.md)
- **Next module:** [Module 08: Errors, Middleware and Limits](08-errors-middleware-and-limits.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 7 of the ordered route.
- **Cross-track ownership:** optional reading: [security-identity · Module 06](../../../architecture/security-identity/modules/06-oauth-2-1-core.md) explains the OAuth flows.

---

## Interview Drill

<details><summary>1. When do you answer 401 and when 403?</summary>

401 if the service does not know who is asking, together with `WWW-Authenticate`. 403 if it knows the person, but the permission is missing. See [§ 1](#1-who-and-what).
</details>

<details><summary>2. What does `Depends(HTTPBearer())` check?</summary>

Only that the header is present and has the right form. The token itself can be anything. See [§ 1](#1-who-and-what).
</details>

<details><summary>3. Why do you check a password hash for a user who does not exist?</summary>

So that the answer takes the same time. Otherwise an attacker can find out which names exist. See [§ 3](#3-checking-a-password).
</details>

<details><summary>4. Which parts of a JWT do you check?</summary>

The signature with a fixed list of algorithms, the end, the issuer and the audience, and that all these fields are present. See [§ 4](#4-short-tokens-and-their-renewal).
</details>

<details><summary>5. How do you block a user who has a valid access token?</summary>

You end the session, so that no renewal works. The access token stays valid until its end, so it must be short. If that is not enough, each request needs a look into the database. See [§ 4](#4-short-tokens-and-their-renewal).
</details>

<details><summary>6. An old refresh token arrives. What do you do?</summary>

Outside of the grace time, end the whole session. Two parties have the token, and the service cannot tell which one is the user. See [§ 4](#4-short-tokens-and-their-renewal).
</details>

<details><summary>7. A user has the scope `documents:read`. May they read document 42?</summary>

The scope alone does not decide this. The query must also check that document 42 belongs to the user or is shared with them. See [§ 6](#6-what-scopes-do-not-protect).
</details>

<details><summary>8. How do you make sure that no endpoint is forgotten?</summary>

Put the check on the router, and test the OpenAPI description for paths without a security rule. See [§ 2](#2-protect-the-router).
</details>
