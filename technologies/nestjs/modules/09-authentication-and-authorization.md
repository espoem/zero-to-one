# Module 09 — Authentication, Authorization and Security

Two questions stand before each request. **Who are you?** is authentication. **May you do this?** is authorization. Most break-ins do not need clever attacks. Somebody forgot one of the two questions on one route.

**After this module you can:**

- store passwords and check them safely;
- choose between a session cookie and tokens;
- renew tokens, and notice when one was stolen;
- write rules that are closed by default;
- protect an API against the usual attacks from browsers and scripts.

**You need:** [Module 06](06-guards-interceptors-filters-and-middleware.md) and [Module 07](07-configuration-logging-and-lifecycle.md).

---

## 1. Passwords

Never store a password. Store a **slow hash** with a random salt:

```typescript
const stored = await this.hasher.hash(password); // $scrypt$ln=17,r=8,p=1$…
const valid = await this.hasher.verify(password, stored); // compares in constant time
```

`PasswordHasher` from `@nestjs/authentication` uses scrypt. One hash needs about 128 MiB of memory. This is on purpose: an attacker with a stolen table can try only a few passwords per second with each processor core. SHA-256 is wrong here, because it is fast.

- **Unknown address:** call `verify(password, undefined)`. It takes the same time as a real check. Otherwise the fast answer tells an attacker which addresses exist. For the same reason, use one message for both errors.
- **Stronger settings later:** `needsRehash()` finds old hashes. Replace them after a successful sign-in; only then do you have the password.
- **Many sign-ins at once** need much memory and all four threads of Node.js. Limit them.

---

## 2. Who are you?

`@nestjs/authentication` installs one global guard. **From then on, every route needs a sign-in.** Open routes get `@Public()`. If somebody forgets a decorator, the route is closed and not open.

The guard asks your **providers** one after the other. Each reads one kind of proof:

```typescript
@Injectable()
export class SessionLogin extends SessionCookieProvider<User> {
  constructor(
    private readonly users: UsersRepository,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this);
  }
  validate(session: SessionRecord) {
    return this.users.findById(session.userId); // null ends the session
  }
}
```

```mermaid
flowchart TD
    R["Request"] --> P{"@Public()?"}
    P -->|"yes"| H["Handler"]
    P -->|"no"| S{"Session cookie valid?"}
    S -->|"yes"| Z{"Rule allows it?"}
    S -->|"no"| T{"Bearer token valid?"}
    T -->|"no"| E1["401"]
    T -->|"yes"| Z
    Z -->|"yes"| H
    Z -->|"no"| E2["403"]
```

In a handler, `@CurrentUser()` gives you the user. In a service, `AuthenticationContext` does. The [complete example](../examples/apps/09-secure-bookings.ts) has both kinds of sign-in.

The package can also handle sign-in with other providers (OpenID Connect), passkeys, links by mail, a second factor and API keys. Use these parts. Do not write them yourself.

---

## 3. Session or token?

|                     | Session cookie            | Access token (JWT)                           |
| ------------------- | ------------------------- | -------------------------------------------- |
| What the client has | A random value            | Signed data about the user                   |
| Check               | Look into the store       | Check the signature                          |
| Sign out            | Works at once             | The token works until it expires             |
| Attack to think of  | Requests from other sites | Theft from the storage of the page           |
| Use it for          | Browsers                  | Mobile applications, scripts, other services |

**For your own web application, take the cookie.** Scripts on the page cannot read it (`HttpOnly`), it travels only over HTTPS (`Secure`), and most requests of other sites do not carry it (`SameSite=Lax`). A token in `localStorage` is open to every script on the page, also to one that an attacker has injected.

**A JWT is signed, not encrypted.** Everybody can read its content. Always check the signature, the issuer (`iss`), the audience (`aud`) and the end (`exp`); `JwtBearerProvider` does it. Do not put roles into it: they stay valid until the token ends, even after you have removed them.

---

## 4. Access and refresh tokens

A token cannot be taken back, so it lives only a short time, for example 15 minutes. To avoid a new sign-in each time, the client also gets a **refresh token**. It is a random value that your database knows, and it buys the next pair.

The refresh token is worth stealing. So **each one works only once**. If an old one comes back, two parties have it: the owner and a thief. You cannot know who is who, so neither can renew any more. An access token that is already out works until it expires.

<!-- algorithm: REFRESH lib=../examples/lib/09-refresh-tokens.ts#refresh -->

```text
REFRESH(family, token)
1   // invariant: each token is accepted at most once; after a reuse, no token is accepted
2   if family is revoked or token is unknown: refuse
3   if token is not the current one
4       revoke the family                  // somebody has a copy
5       refuse
6   family.current = next token          // one transaction with the check, the row is locked
7   return the next token and a new access token
```

**Optimizations:** The database keeps one row per family and only hashes of the tokens, so a check is one lookup, and a stolen table is worthless. The strict rule has a price: a client that loses the answer and repeats its request is signed out. Clients must therefore send only one renewal at a time.

Implementation: [TypeScript](../examples/lib/09-refresh-tokens.ts), [Python](../examples/python/lib/refresh_tokens.py) and [Scala](../examples/scala/lib/RefreshTokens.scala). A [bounded model](../examples/tla/09-refresh-tokens.tla.ts) lets a thief copy the token at any moment.

In Nest, `TokenService.issue()` and `refresh()` do this. The event `refresh-token-reused` tells you about a possible theft.

By default, sessions and tokens are in memory. That is fine for tests. In production, the program does not start until you register a store in a database.

---

## 5. May you do this?

`@nestjs/authorization` puts rules into classes, one class per kind of record:

```typescript
@Policy()
export class BookingPolicy {
  viewAll(user: User | null) {
    return user?.role === 'manager';
  }
  view(user: User, booking: Booking) {
    return booking.ownerId === user.id || user.role === 'manager';
  }
}
```

There are two places for a check:

```typescript
@Get()
@Can(BookingPolicy, 'viewAll')          // needs only the user: on the route
findAll() {}

@Get(':id')
@Can.Anyone()                           // the service checks
findOne(@CurrentUser() user: User, @Param('id', ParseIntPipe) id: number) {
  return this.bookings.findOne(user, id);
}
```

```typescript
if (!booking || !(await this.authorization.can(BookingPolicy, 'view', user, booking))) {
  throw new NotFoundException();
}
```

**The most common hole in APIs** is the missing second check. The user is signed in, changes `/bookings/7` to `/bookings/8` and reads the data of somebody else. A role does not protect against it. Each access to a record must ask whose record it is.

- A route without `@Can()` answers `403`. The start of the program lists all such routes.
- A list needs a filter in the query, not a check for each row.
- `404` for foreign records hides that they exist. `403` is more honest inside of a company.
- **The order of the imports matters:** authentication first. In the other order, a program with rules on routes does not start.

---

## 6. Browsers

**CSRF.** Another site lets the browser of your user send a request to you, and the browser adds the cookie. Browsers say where a request comes from, and Nest can check it:

```typescript
const app = await NestFactory.create(AppModule, new NodeAdapter());
app.useSecurityHeaders();
app.enableCsrfProtection({ trustedOrigins: ['https://admin.example.com'] });
```

Writing requests from other origins get a `403`. `GET` always passes, so **a `GET` must never change anything**.

**CORS** answers a different question: which other sites may **read** your answers? It opens a door; it does not protect you. A foreign `POST` can still run, only its answer stays hidden. So list exact origins, and never combine `origin: true` with `credentials: true`.

**Headers.** `useSecurityHeaders()` sets the usual ones, for example the Content Security Policy. It limits the damage if somebody injects a script.

---

## 7. Limits

Without a limit, a script tries millions of passwords.

```typescript
ThrottlerModule.forRoot([{ ttl: minutes(1), limit: 100 }]);

{ provide: APP_GUARD, useClass: ThrottlerGuard }

@Throttle({ default: { limit: 5, ttl: minutes(15) } })
@Post('token')
```

- **Limit every route that checks a password**, here `session` and `token`. A script takes the open door.
- **Count by address and by account.** An attacker has many addresses, and an office has one for all its people. The code above counts only addresses. For the account, extend `ThrottlerGuard` and return the account name from `getTracker()`.
- **Behind a proxy**, set `trustProxy` in the adapter. Otherwise all users share the address of the proxy, and the first busy minute locks out everybody. Trust only your own proxy; a client can write any address into the header.
- The counters are in the memory of one process. With several processes you need a shared store.

---

## 8. A short check before the release

| Danger | What helps |
| --- | --- |
| Foreign records | A rule with the record, in the service |
| Too many fields in a request | A strict schema ([Module 05](05-validation-and-serialization.md)) |
| Too many fields in an answer | A response type of its own, never the row |
| Injected SQL | Values as parameters, never in the text |
| Requests to internal addresses (SSRF) | Do not fetch addresses from users, or use a list of allowed hosts and do not follow redirects |
| Secrets in the repository | A secret store, and a new secret after each leak |
| Old packages | `npm audit` in the pipeline, and few dependencies |

---

## 9. Then vs now

| Then | Now |
| --- | --- |
| `@nestjs/passport`: a strategy for each kind of sign-in, a guard on each route | `@nestjs/authentication`: closed by default; Passport still works |
| Guards with roles, written by hand | `@nestjs/authorization` with policies |
| Packages for CSRF tokens; `csurf` is no longer maintained | `enableCsrfProtection()`, since 12.1 |
| Helmet | `useSecurityHeaders()`, since 12.1, with the same defaults as Helmet 8 |
| `ttl` of the throttler in seconds | Milliseconds, since version 5 |

A project with Passport does not have to change at once. Register its guard globally, before the authorization module.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: One number changed in the address**

- **Naive assumption / failure mode:** All routes need a sign-in, so the data is safe.
- **Mechanism and observable signal:** A customer changes the ID in the address and sees a foreign invoice; the logs show only normal `200` answers.
- **Production practice and trade-off:** The service checks each record with a policy, and a test tries it with a second user for each route; it is more code, and it cannot be done in one central place.

**Case 2: All customers are locked out at nine**

- **Naive assumption / failure mode:** A limit of 100 requests per minute and address protects the API behind a load balancer.
- **Mechanism and observable signal:** Without `trustProxy`, each request seems to come from the load balancer; when people start to work, everybody gets a `429`.
- **Production practice and trade-off:** Trust the address of the own proxy and count the account as well; a wrong list of proxies lets attackers invent addresses.

## Expert and Niche Boundary Cases

- **Lost answer to a renewal — Trigger:** the client renews its token, loses the connection and sends the old token again. **Observable signal:** `401`, an event about reuse, and the user must sign in. **Blast radius:** this sign-in on this device. **Decision/containment rule:** accept it, keep renewals rare and one at a time in the client. Proof: [`../examples/09-refresh-tokens.test.ts`](../examples/09-refresh-tokens.test.ts) › `"a client that repeats a request after a lost answer is signed out"`.
- **CORS does not stop writes — Trigger:** another site sends a simple `POST`, and CORS allows only your own site. **Observable signal:** the browser hides the answer, but the data has changed. **Blast radius:** each writing route with cookies. **Decision/containment rule:** `enableCsrfProtection()`; CORS is not a protection. Proof: [`../examples/09-security.test.ts`](../examples/09-security.test.ts) › `"a list of allowed origins does not answer other sites"`.
- **Guards in the wrong order — Trigger:** the authorization module is imported first. **Observable signal:** the start fails with a hint; with a guard of your own there is only a log entry, and all users look like guests. **Blast radius:** all routes with rules. **Decision/containment rule:** import authentication first, and keep a test with a signed-in user. Proof: [`../examples/09-security.test.ts`](../examples/09-security.test.ts) › `"the wrong order of the two modules stops the start"`.

## Continuity

- **Previous module:** [Module 08: Persistence, Transactions and the Outbox](08-persistence-transactions-and-outbox.md)
- **Next module:** [Module 10: Queues, Caching and Resilience](10-queues-caching-and-resilience.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 9 of the ordered route.
- **Cross-track ownership:** optional reading: [security-identity · Module 05](../../../architecture/security-identity/modules/05-sessions-cookies-and-browser-security.md) covers sessions and browsers in full. This track explains everything you need for Nest.

---

## Interview Drill

<details><summary>1. What is the difference between `401` and `403`?</summary>

`401`: I do not know who you are. `403`: I know you, and you may not do this. See [§ 2](#2-who-are-you).
</details>

<details><summary>2. Why is SHA-256 wrong for passwords?</summary>

It is fast. An attacker with the table tries billions of passwords. scrypt is slow and needs much memory. See [§ 1](#1-passwords).
</details>

<details><summary>3. Cookie or token for a web application?</summary>

A cookie with `HttpOnly`, `Secure` and `SameSite`. Scripts cannot read it, and you can end the session at once. See [§ 3](#3-session-or-token).
</details>

<details><summary>4. How do you sign out a user with a JWT?</summary>

You end the refresh tokens. The access token works until it expires, so it must be short. See [§ 4](#4-access-and-refresh-tokens).
</details>

<details><summary>5. What happens if a refresh token is stolen?</summary>

Sooner or later both parties use the same token. The second use ends the whole family. See [§ 4](#4-access-and-refresh-tokens).
</details>

<details><summary>6. Where do you check that a booking belongs to the user?</summary>

In the service, after loading it. The guard on the route does not have the record. See [§ 5](#5-may-you-do-this).
</details>

<details><summary>7. Does CORS protect against CSRF?</summary>

No. CORS decides who may read answers. The request can still run. See [§ 6](#6-browsers).
</details>

<details><summary>8. Your limit works on your machine and blocks everybody in production. Why?</summary>

All requests have the address of the proxy. Set `trustProxy` for your own proxy. See [§ 7](#7-limits).
</details>
