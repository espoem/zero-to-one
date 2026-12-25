# Module 02 — Controllers, Routing and Requests

A controller connects HTTP to your code. This module shows how Nest chooses a method for a request, how the method gets its values, and how the returned value becomes an answer. It also covers the parts that surprise people in production: hidden routes, lost answers, limits and streams.

**After this module you can:**

- write routes and predict which one answers;
- read parameters, queries, headers, cookies, bodies and files;
- control the status and headers of an answer;
- stream long answers and stop them when the client leaves;
- run two versions of an API next to each other.

**You need:** [Module 01](01-application-model-and-build.md).

---

## 1. Routes

```typescript
@Controller('rooms')
export class RoomsController {
  @Get() // GET /rooms
  all() {}

  @Get('free') // GET /rooms/free
  free() {}

  @Get(':id') // GET /rooms/blue, with id = 'blue'
  one(@Param('id') id: string) {}

  @Get('files/*path') // GET /rooms/files/2026/plan.pdf, with parts = ['2026', 'plan.pdf']
  file(@Param('path') parts: string[]) {}
}
```

The text in `@Controller()` comes before the text in `@Get()`. There is a decorator for each method: `@Post()`, `@Put()`, `@Patch()`, `@Delete()`, `@Head()`, `@Options()`, `@All()`.

`app.setGlobalPrefix('api', { exclude: ['health'] })` puts `/api` in front of all routes except the listed ones.

**A wildcard gives you decoded text.** The request `/rooms/files/..%2Fsecret` leads to the part `../secret`. If you join it to a folder name, the client reads files outside this folder. Resolve the full path and check that it is still inside.

### Which route answers?

`/rooms/free` fits two of these routes: `free` and `:id`. What happens depends on the adapter:

- **Node adapter and Fastify** take the most specific route. A fixed word wins over a parameter, and a parameter wins over `*`. The order in the class does not matter.
- **Express** takes the first route that fits. If `:id` stands above `free`, nobody ever reaches `free`, and there is no warning.

The first group works with a tree. Each level of the tree is one part of the path:

```mermaid
flowchart TD
    R["/"] --> A["rooms"]
    A --> F["free → free()"]
    A --> I[":id → one()"]
    A --> L["files"]
    L --> W["* → file()"]
    I --> B["bookings → bookings()"]
```

<!-- algorithm: FIND-ROUTE lib=../examples/lib/02-route-tree.ts#RouteTree -->

```text
FIND-ROUTE(node, path, depth)
1   if depth = length of path
2       return node.handler with its own names    // may be empty
3   part = path[depth]
4   // invariant: every route that is more specific than the next try has been excluded
5   if node has a child for the word part
6       found = FIND-ROUTE(that child, path, depth + 1)
7       if found, return found
8   if node has a child for a parameter
9       found = FIND-ROUTE(that child, path, depth + 1)
10      if found, return found, with part as the value of its parameter
11  return node.wildcard                          // may be empty
```

**Optimizations:** The search looks only at routes that share the beginning of the path. With 500 routes this is a handful of steps instead of 500 comparisons. The price is the way back: with `/rooms/free/today` and `/rooms/:id/bookings`, the path `/rooms/free/bookings` first follows `free`, finds nothing, and returns to `:id`. Each route keeps its own names: `:id` and `:room/times` share one step in the tree, but one handler gets `id` and the other one gets `room`.

Implementation: [TypeScript](../examples/lib/02-route-tree.ts), [Python](../examples/python/lib/route_tree.py) and [Scala](../examples/scala/lib/RouteTree.scala). A property test compares it with a search through all patterns.

**If you use Express,** let Nest check the routes at the start (since 12):

```typescript
await NestFactory.create(AppModule, {
  routeConflictPolicy: { duplicate: 'error', shadow: 'error' }, // stop with a message
  routeResolutionStrategy: 'specificity', // or sort the routes
});
```

---

## 2. Values from the request

| Decorator | Gives |
| --- | --- |
| `@Param('id')` | A part of the path |
| `@Query('seats')` | A value after `?` |
| `@Headers('accept')` | A header |
| `@Body()` | The parsed body |
| `@Cookies('theme')`, `@SignedCookies('user')` | A cookie (since 12.1) |
| `@UploadedFile()` | A file from a form |
| `@RawBody()` | The body as bytes |
| `@Ip()`, `@HostParam()` | The address of the client, a part of the host name |
| `@Req()` | The whole request object of the adapter |

**Everything from the path and the query is text.** The type `number` in your method does not convert anything. `seats === 4` is false for `?seats=4`. A pipe converts and checks the value ([Module 05](05-validation-and-serialization.md)):

```typescript
search(@Query('seats', ParseIntPipe) seats: number) {}
```

A name that appears twice gives a list. So `?tag=a` gives a text and `?tag=a&tag=b` gives an array. Code that calls `tag.toLowerCase()` fails when somebody adds a second `tag`.

Nested names like `at[from]=9` stay flat: the key is `at[from]`. If you want objects, pass a parser to the adapter: `new NodeAdapter({ querystringParser: (text) => qs.parse(text) })`.

### The body

Nest reads JSON and simple forms. The table shows what happens at the edges, with the Node adapter:

| Body | Answer |
| --- | --- |
| More than 100 kB | 413 |
| Broken JSON | 400 |
| JSON with the key `__proto__` | 400 |
| A type without a parser, for example `text/plain` | Your method runs, and `@Body()` is `undefined` |

The last line surprises people. The client gets a success, and the data is lost. Validation catches it, because `undefined` does not fit the rules.

Change the limit for one parser: `app.useBodyParser('json', { limit: '1mb' })`. The body stays in memory, so a high limit lets a few clients fill it.

**Signatures need the raw bytes.** Payment services sign the body that they send. If you parse the JSON and write it again, spaces and numbers change, and the signature no longer fits. Start the application with `rawBody: true` and check the signature over `@RawBody()`.

---

## 3. The answer

Return a value, and Nest builds the answer:

| Returned value | Answer |
| --- | --- |
| Object or array | JSON |
| Text, number, boolean | `text/plain` with the Node adapter, `text/html` with Express |
| `undefined` or `null` | Empty body |
| Promise or Observable | Its result, or the last value |
| Generator, `ReadableStream`, `Response` | A stream ([§ 5](#5-streams)) |

The status is 200, and 201 for `POST`. Change it with decorators:

```typescript
@Post('start')
@HttpCode(202)
@Header('Cache-Control', 'no-store')
start() {}
```

For errors, throw an exception: `throw new NotFoundException('Room red does not exist')`. [Module 06](06-guards-interceptors-filters-and-middleware.md) shows how it becomes an answer.

**Do not return user text as HTML.** Express sends a returned text as `text/html`, so a name with `<script>` in it runs in the browser. Return objects, or set the content type.

### The trap of `@Res()`

`@Res()` gives you the response object of the adapter. From this moment **you** are responsible for the answer. Nest ignores the returned value. If you forget to send something, the client waits until its own timeout, and no error appears.

If you only want to set a status or a cookie, use `passthrough`:

```typescript
one(@Res({ passthrough: true }) response: NodeResponse) {
  response.status(203);
  return { id: 'blue' }; // Nest still sends this
}
```

---

## 4. The way of a request

Between the adapter and your method there are more steps. [Module 06](06-guards-interceptors-filters-and-middleware.md) explains each one. This is the order:

```mermaid
flowchart LR
    A["Middleware"] --> B["Guards"] --> C["Interceptors, before"] --> D["Pipes"] --> E["Your method"] --> F["Interceptors, after"] --> G["Answer"]
    A & B & C & D & E & F -.->|"error"| X["Exception filter"] -.-> G
```

Remember two facts for now. Guards run before pipes, so a guard sees values that nobody has checked yet. And the route is chosen before all of them except middleware: a pipe that refuses `free` as an ID does not make Nest try the next route.

**One object serves all requests.** Nest creates each controller once. Do not store data of a request in `this`: while one request waits for the database, another one overwrites it. Use parameters and local variables.

---

## 5. Streams

An export of a million rows does not fit into memory. Return an async generator (since 12.4):

```typescript
@Get('export')
async *export() {
  for await (const booking of this.bookings.readAll()) {
    yield booking; // one line of JSON
  }
}
```

Nest reads the next value only when the client can take it. So a slow client slows down the database query and does not fill your memory. Texts are sent as they are, objects as lines of JSON.

**Errors have two faces.** Nest sends the headers with the first value. An error before it becomes a normal answer, for example 404. After it, the status 200 is already on its way. Nest then breaks the connection, and the client sees an error while reading. A client that ignores this error takes half an export for a whole one. Add a last line with the number of rows, so that it can check.

**When the client leaves,** Nest stops the generator, and its `finally` block runs. Close files and database cursors there. The generator stops only at its next `yield`; if it waits for something for minutes, it stops minutes later. A `ReadableStream` with `cancel()` reacts at once.

**Server-sent events** are for a browser that listens for news. The method returns an Observable:

```typescript
@Sse('updates')
updates(): Observable<MessageEvent> {
  return this.changes.pipe(map((change) => ({ data: change })));
}
```

The browser connects again by itself after a break. It sends the ID of the last event in the header `Last-Event-ID`. By default Nest only counts 1, 2, 3 for each connection, so this number says nothing after a new connection. If clients must not miss anything, set your own `id`, keep the events, and send the newer ones after a new connection ([Module 12](12-openapi-websockets-and-graphql.md#when-the-connection-breaks)).

**Something in between can hold a stream back.** Compression and proxies collect data before they send it. For nginx, set the header `X-Accel-Buffering: no`.

---

## 6. Files, cookies and sessions

**Uploads.** `FileInterceptor` reads a form with a file. Import it from the package of your adapter:

```typescript
@Post('plans')
@UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5_000_000 } }))
upload(
  @UploadedFile(new ParseFilePipe({ validators: [new FileTypeValidator({ fileType: 'application/pdf' })] }))
  file: { originalname: string; size: number; buffer: Buffer },
) {}
```

Always set `fileSize`. By default the file is held in memory, and without a limit one request can take all of it. A file above the limit gives 413. The name of the file comes from the client, so never use it as a path. For large files let the client send them directly to a file store ([Module 10](10-queues-caching-and-resilience.md)).

**Downloads.** `return new StreamableFile(stream, { type: 'application/pdf', disposition: 'attachment; filename="plan.pdf"' })`.

**Cookies.** Reading is a decorator. Writing goes through the adapter, so it works with all of them:

```typescript
this.host.httpAdapter.setCookie(response, 'user', '7', {
  signed: true,
  httpOnly: true,
  secure: true,
  sameSite: 'lax',
  maxAge: 3600, // seconds
});
```

- Only `path` has a default. Set `httpOnly`, `secure` and `sameSite` yourself for anything that matters.
- `maxAge` counts seconds. The method `res.cookie()` of Express counts milliseconds.
- A signature shows changes, but it hides nothing. The user can read the value.
- Read signed cookies only with `@SignedCookies()`. `@Cookies()` also shows a changed value.

**Sessions** keep data on the server and only an ID in the cookie. `express-session` works with Express and the Node adapter, and `@fastify/session` with Fastify. `@fastify/secure-session` is different: it keeps the data itself in the cookie, encrypted. The default store of `express-session` is only for development: it loses all sessions at a restart and is not shared between servers. [Module 09](09-authentication-and-authorization.md) uses sessions for the sign-in.

**Compression.** A proxy in front of the application does this better. If there is none, `app.use(compression())` works with Express and the Node adapter.

---

## 7. Versions of an API

```typescript
app.enableVersioning({ type: VersioningType.URI }); // /v1/rooms, /v2/rooms

@Controller({ path: 'rooms', version: '2' })
export class RoomsV2Controller {}
```

| Type         | The client sends               |
| ------------ | ------------------------------ |
| `URI`        | `/v2/rooms`                    |
| `HEADER`     | A header of your choice        |
| `MEDIA_TYPE` | `Accept: application/json;v=2` |
| `CUSTOM`     | Whatever your function reads   |

A route without a version answers only without one: `/rooms/plan`, not `/v1/rooms/plan`.

**`defaultVersion` is for routes, not for requests.** It gives a version to routes that have none. A request without the header still gets 404 if all routes have a version. If old clients send no header, add `VERSION_NEUTRAL` to the old route: `@Version(['1', VERSION_NEUTRAL])`.

---

## 8. Differences between the adapters

|  | Node adapter | Express | Fastify |
| --- | --- | --- | --- |
| Two routes fit | Most specific | First in the code | Most specific |
| `/ROOMS` for `/rooms` | 404 | Fits | 404 |
| Type of a returned text | `text/plain` | `text/html` | `text/plain` |
| `ETag` and status 304 | Only for files | For all answers | Only with a plugin |
| Parameter above 100 characters | 414 | Fits | 414 |
| Limit of the body | 100 kB | 100 kB | 1 MiB |
| Middleware for Express | Most of it | All | Gets the raw Node.js objects |
| `listen(3000)` without a host | All addresses | All addresses | Only `localhost` |

The last line explains a common failure: a Fastify application works on your computer, but nobody reaches it in a container. Pass `'0.0.0.0'`.

**Behind a proxy** the address of every client is the address of the proxy. Name the proxies that you trust: `new NodeAdapter({ trustProxy: '10.0.0.0/8' })`. Do not write `true` if clients can also reach the application directly, because then they can send any address in the header.

**Keep connections open longer than your proxy does.** Node.js closes an idle connection after 5 seconds. If the proxy uses it in the same moment, its client gets 502. Set `app.getHttpServer().keepAliveTimeout` above the idle time of the proxy.

---

## 9. Then vs now

| Then | Now |
| --- | --- |
| `cookie-parser` or `@fastify/cookie` | Cookies built in since 12.1 |
| `@Res()` and `pipe()` for a stream | Return a generator, `ReadableStream` or `Response` since 12.4 |
| Hidden routes found by chance | `routeConflictPolicy` since 12 |
| `ab*cd` with an unnamed star (Express 4) | `ab{*rest}cd` with a name, since Nest 11 and Express 5 |
| Nested queries by default (Express 4) | Flat keys; set a parser for objects |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The page that waited forever**

- **Naive assumption / failure mode:** A developer adds `@Res() response` to a method to set one cookie and leaves the `return` as it was.
- **Mechanism and observable signal:** With `@Res()` Nest leaves the answer to the method and ignores the returned value; the request stays open until the client or the proxy gives up with 504, and the log of the application is empty.
- **Production practice and trade-off:** Use `@Res({ passthrough: true })` or an interceptor; only a method that really sends its own bytes should take the whole response, and interceptors and serialization can then no longer change the answer.

**Case 2: The export with half the rows**

- **Naive assumption / failure mode:** A nightly job downloads a stream with bookings, checks for status 200 and imports what it has got.
- **Mechanism and observable signal:** The database fails in the middle, after the headers were sent; Nest can only break the connection, and the job ignores the read error, so the import has fewer rows on some days.
- **Production practice and trade-off:** The job treats a broken connection as a failure, and the stream ends with a line that contains the count; the client has to read this line and cannot use the rows before it has seen it.

## Expert and Niche Boundary Cases

- **Hidden route — Trigger:** with Express, `@Get(':id')` stands above `@Get('free')`. **Observable signal:** `/rooms/free` answers with 404 "Room free does not exist". **Blast radius:** every fixed route below a parameter. **Decision/containment rule:** turn on `routeConflictPolicy` or change the adapter. Proof: [`../examples/02-adapters.test.ts`](../examples/02-adapters.test.ts) › `"Nest can report a hidden route at the start, or sort the routes"`.
- **Body without a parser — Trigger:** a client sends JSON with the type `text/plain`. **Observable signal:** status 201, and the stored record is empty. **Blast radius:** all routes without validation. **Decision/containment rule:** validate every body. Proof: [`../examples/02-requests.test.ts`](../examples/02-requests.test.ts) › `"a body is refused if it is too large, broken or dangerous, and ignored if its type is unknown"`.
- **Signature over parsed data — Trigger:** a webhook handler checks the signature of `JSON.stringify(body)`. **Observable signal:** most calls pass, those with `1.0` or extra spaces fail. **Blast radius:** lost payment messages. **Decision/containment rule:** sign and check the raw bytes. Proof: [`../examples/02-requests.test.ts`](../examples/02-requests.test.ts) › `"the raw body has the exact bytes that the sender signed"`.
- **Default version — Trigger:** versions in a header are switched on, with `defaultVersion: '1'` for old clients. **Observable signal:** requests without the header get 404. **Blast radius:** all old clients. **Decision/containment rule:** add `VERSION_NEUTRAL` to the old routes. Proof: [`../examples/02-requests.test.ts`](../examples/02-requests.test.ts) › `"the default version is for routes without a version, not for requests without one"`.

## Continuity

- **Previous module:** [Module 01: Application Model and Build](01-application-model-and-build.md)
- **Next module:** [Module 03: Providers and Scopes](03-providers-and-scopes.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 2 of the ordered route.
- **Cross-track ownership:** optional reading: [nodejs · Module 07](../../nodejs/modules/07-networking-and-http.md) covers the HTTP server of Node.js. This track explains everything you need for Nest.

---

## Interview Drill

<details><summary>1. `/users/me` returns "user me does not exist". What do you check?</summary>

The order of the routes and the adapter. With Express the first route that fits answers, so `:id` above `me` hides it. The Node adapter and Fastify take the most specific route. See [§ 1](#which-route-answers).
</details>

<details><summary>2. A method declares `@Query('page') page: number`. What type has the value?</summary>

Text. Types do not exist at run time, so nothing is converted. Use `ParseIntPipe` or a schema. See [§ 2](#2-values-from-the-request).
</details>

<details><summary>3. What changes when a method takes `@Res()`?</summary>

Nest ignores the returned value, and the method must send the answer itself. `passthrough: true` keeps the normal way. See [§ 3](#the-trap-of-res).
</details>

<details><summary>4. How do you check the signature of a webhook?</summary>

Over the raw bytes: start with `rawBody: true`, read `@RawBody()`, calculate the HMAC and compare in constant time. Parsed and rewritten JSON has other bytes. See [§ 2](#the-body).
</details>

<details><summary>5. How do you return a million rows?</summary>

With an async generator. Nest sends each value when the client can take it, so memory stays flat. Think about errors after the first value and about `finally` when the client leaves. See [§ 5](#5-streams).
</details>

<details><summary>6. Why must a controller not store the current user in `this`?</summary>

There is one controller object for all requests. While one request waits, another one overwrites the field. See [§ 4](#4-the-way-of-a-request).
</details>

<details><summary>7. The application runs in a container, but nobody can reach it. It uses Fastify. Why?</summary>

Fastify listens only on `localhost` by default. Pass `'0.0.0.0'` to `listen()`. See [§ 8](#8-differences-between-the-adapters).
</details>

<details><summary>8. How would you introduce version 2 of a route?</summary>

Turn on versioning, keep version 1 with its own method and add version 2 next to it. Decide where the version stands: the path is easiest to see and to cache. Clients without a version need a neutral route. See [§ 7](#7-versions-of-an-api).
</details>
