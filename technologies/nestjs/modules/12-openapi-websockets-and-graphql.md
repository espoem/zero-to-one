# Module 12 — OpenAPI, WebSockets and GraphQL

An API is a promise to other people. This module shows how to write the promise down, how to send data without a question, and how to let clients choose their fields.

**After this module you can:**

- choose between REST, events from the server, WebSockets and GraphQL;
- create a document of your API from the code that checks it;
- build a live view that survives a lost connection;
- write a GraphQL API without hundreds of queries.

**You need:** [Module 05](05-validation-and-serialization.md) and [Module 09](09-authentication-and-authorization.md).

---

## 1. Which style?

| You want | Take |
| --- | --- |
| Normal requests, caching, other companies as clients | REST with OpenAPI |
| News from the server to the browser | Server-Sent Events (SSE) |
| Messages in both directions, many per second | WebSockets |
| Many different screens, each with other fields | GraphQL |
| Calls between your own services | [Module 11](11-microservices-and-transports.md) |

**Start with REST.** Every tool knows it. For live updates, try SSE before WebSockets: it is a normal HTTP response that does not end, so your guards, your logs and your proxy already work with it. GraphQL is worth its price when many clients need different data. For one client, it is more work.

---

## 2. OpenAPI

OpenAPI is a file that describes an HTTP API. Tools make pages, tests and typed clients from it. `@nestjs/swagger` writes the file from your code:

```typescript
const config = new DocumentBuilder().setTitle('Bookings').setVersion('1').build();
SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, config));
```

The page is at `/docs`, and the file is at `/docs-json`.

**One schema for two jobs.** A schema with Zod checks the request and appears in the document:

```typescript
const bookingInput = z.object({ room: z.string().min(1), seats: z.int().positive().optional() });

@Post()
@ApiCreatedResponse({ type: Booking })
create(@Body({ schema: bookingInput }) body: z.infer<typeof bookingInput>) {}
```

This works without more settings since Zod 4.2. With classes, each property needs `@ApiProperty()`.

- **What has no decorator is missing**, and nobody warns you. TypeScript types do not exist at runtime. The Nest CLI has a plugin that adds the decorators; it does not run if you build with plain `tsc`.
- **Answers need a decorator too**, for example `@ApiOkResponse({ type: Booking })`.
- **Guards do not protect the document.** `/docs-json` lists all routes, also the internal ones. Turn it off in production, or put it behind your proxy.
- **Compare the file in your pipeline.** Save it in the repository. A change in the API then appears as a change in the review, and a tool can find breaking ones.

---

## 3. WebSockets

A WebSocket is an open connection. Both sides can send at any time. In Nest, a **gateway** handles the messages:

```typescript
@WebSocketGateway({ path: '/live', verifyClient: ({ origin }) => allowed.has(origin) })
export class LiveGateway {
  @SubscribeMessage('join')
  join(@MessageBody() room: string, @ConnectedSocket() socket: WebSocket) {
    return { event: 'joined', data: room };
  }
}

app.useWebSocketAdapter(new WsAdapter(app)); // messages look like {"event":"join","data":"oak"}
```

A gateway is a provider, not a controller. There are two adapters: `ws` speaks the plain protocol of the browser; `socket.io` adds groups and reconnection, and it needs its own client.

- **Any website can open a socket to you.** CORS does not apply. The browser also sends cookies with `SameSite=None` to you from any page, and cookies with `Lax` or `Strict` from other subdomains of your site. Without a check of the origin, such a page talks to your server as your user.
- **Check the sign-in at the handshake**, and the rights at each message. A connection can live for hours, and rights change.
- **`handleConnection` is not a gate.** Nest does not wait for it before it handles messages.
- **An unknown event gets no answer.** A spelling mistake in the client looks like a slow server.
- **Errors:** throw a `WsException`. Others arrive as "Internal server error".
- **Several processes:** each one knows only its own sockets. To reach everybody, send the message through Redis or another broker.
- **Slow clients:** the messages for them wait in your memory. With `ws`, watch `socket.bufferedAmount`, and close the worst ones.

---

## 4. Server-Sent Events

```typescript
@Sse('bookings/live')
live(@Headers('last-event-id') last = '0-0'): Observable<MessageEvent> {
  return this.feed.since(last); // { id: '7-42', data: … }
}
```

In the browser, `new EventSource('/bookings/live')` is enough. It connects again by itself when the connection breaks. After an answer like `401` it gives up, and your page must act. `EventSource` cannot send headers of your own, so sign in with a cookie. With HTTP/1.1, a browser opens only six connections to one site, and each tab takes one. HTTP/2 does not have this limit.

### When the connection breaks

A phone loses its connection in every tunnel. What happened in the meantime? The browser sends the ID of the last event that it has seen. The server keeps the last events and sends the missing ones:

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as Server
    S-->>B: event 7-41
    Note over B,S: the connection breaks
    Note over S: events 7-42 and 7-43
    B->>S: Last-Event-ID: 7-41
    S-->>B: 7-42, 7-43, and then the new ones
```

If the feed does not know the old events any more, it must say so. Then the client loads everything again. A client with a gap that it does not know about is the worst case.

<!-- algorithm: RESUME lib=../examples/lib/12-event-feed.ts#resume -->

```text
RESUME(feed, run, seen)
1   // invariant: the client gets all missing events, or it learns that it must reload
2   if run ≠ feed.run: return reload           // the server has started again
3   oldest = feed.lastId - number of kept events + 1
4   if seen + 1 < oldest: return reload        // some events are gone
5   return all kept events with id > seen
```

**Optimizations:** The feed keeps a fixed number of events, so its memory does not grow with the number of clients or with time. A longer feed saves reloads; a shorter one saves memory. The number of the run costs a few characters in each ID, and it finds the case that everybody forgets: after a restart, the IDs begin at 1 again, and "I have seen event 2" means something else.

**If you set no ID, Nest counts for each connection from 1.** Such IDs are useless after a break.

Implementation: [TypeScript](../examples/lib/12-event-feed.ts), [Python](../examples/python/lib/event_feed.py) and [Scala](../examples/scala/lib/EventFeed.scala). A [bounded model](../examples/tla/12-event-feed.tla.ts) lets the connection break and the server restart at any moment. The same algorithm helps with WebSockets, but there you write the client part yourself.

---

## 5. GraphQL

The client writes which fields it wants. There is one address, `POST /graphql`, and a schema with types:

```typescript
@ObjectType()
export class Booking {
  @Field(() => Int) id!: number;
  @Field(() => Room) room!: Room;
  roomId!: number; // no @Field: clients do not see it
}

@Resolver(() => Booking)
export class BookingsResolver {
  @Query(() => [Booking])
  bookings() {}

  @ResolveField(() => Room) // runs once for each booking
  room(@Parent() booking: Booking) {
    return this.rooms.load(booking.roomId);
  }
}

GraphQLModule.forRoot<ApolloDriverConfig>({ driver: ApolloDriver, autoSchemaFile: true });
```

### One query and not fifty-one

A list of 50 bookings with their rooms calls `room` 50 times. If each call asks the database, you get 51 queries. This is the **N+1 problem**. A **loader** collects the keys and asks once:

<!-- algorithm: LOAD lib=../examples/lib/12-loader.ts#createLoader -->

```text
LOAD(key)
1   // invariant: each key is at most once in a batch, and each caller gets the row of its key
2   if the batch is empty: schedule RUN for the end of this moment
3   if the batch has no entry for key: add one
4   return the promise of the entry
5   RUN: take the batch and start an empty one
6        rows = load all keys with one query
7        for each entry: give it rows[key], or nothing
8        after an error: give the error to each entry
```

**Optimizations:** Fifty queries become one, and equal keys are asked only once. The price is a very short wait. The rows come back as a map. The usual package `dataloader` wants an array in the order of the keys instead; if you return the rows as the database sorts them, bookings get wrong rooms, and there is no error.

**Create a loader for each request** (`Scope.REQUEST`). A shared one with a cache keeps old rows, and it can show them to a user who may not see them.

Implementation: [TypeScript](../examples/lib/12-loader.ts), [Python](../examples/python/lib/loader.py) and [Scala](../examples/scala/lib/Loader.scala).

### What else is different

- **Errors of a resolver come with the status `200`.** The answer has a list `errors`. Only a query that is wrong by itself gives `400`. Your monitoring must look into it.
- **Guards run only for queries and mutations, not for nested fields.** A guard on a `@ResolveField` does nothing unless you set `fieldResolverEnhancers: ['guards']`.
- **A small query can be very expensive:** bookings, their rooms, their bookings, and so on. Limit the depth or the cost, and give every list a maximum size.
- **Caches in the network do not help**, because everything is a `POST` to one address.
- **Never remove a field at once.** Mark it with `deprecationReason`, and count who still asks for it.

---

## 6. Then vs now

| Then | Now |
| --- | --- |
| A schema for the check and `@ApiProperty()` for the document | One schema with Zod does both, since NestJS 12 |
| GraphQL Playground | GraphiQL, since `@nestjs/graphql` 14 |
| `subscriptions-transport-ws` | `graphql-ws`; the old one was removed in version 14 |
| Gateways without `Scope.REQUEST` | A request-scoped provider lives as long as the connection, since NestJS 12 |

`@nestjs/apollo` 14 needs `@apollo/server` 5. Version 6 is already in the registry, and `npm install @apollo/server` takes it. Pin version 5.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: A table that is sometimes wrong**

- **Naive assumption / failure mode:** The browser connects again by itself, so the live table is always right.
- **Mechanism and observable signal:** Events during the break are lost; some users see a free room that is taken, and after a reload everything is right.
- **Production practice and trade-off:** IDs with the number of the run, a feed of the last events and a clear "reload"; the server needs memory for the feed, and all processes must share it.

**Case 2: A new field and a slow database**

- **Naive assumption / failure mode:** One more field in a GraphQL type costs nothing.
- **Mechanism and observable signal:** Its resolver asks the database once per row; the page with 50 rows sends 51 queries, and the database shows the same short query thousands of times.
- **Production practice and trade-off:** A loader for each relation and a test that counts the queries; the code has one more layer.

## Expert and Niche Boundary Cases

- **The server restarts, the client stays — Trigger:** the IDs of the events begin at 1 after a release. **Observable signal:** clients miss the first events after the release, and nothing fails. **Blast radius:** all open pages. **Decision/containment rule:** put a number for the run into the ID, and answer unknown runs with "reload". Proof: [`../examples/12-event-feed.test.ts`](../examples/12-event-feed.test.ts) › `"after a restart of the server, old IDs mean nothing"`.
- **A socket from a foreign page — Trigger:** a user opens a bad website, and the session cookie has `SameSite=None`, or the bad page is on another subdomain of your site. **Observable signal:** connections with a foreign `Origin` header; nothing else. **Blast radius:** everything that this user can do through the socket. **Decision/containment rule:** check the origin at the handshake. Proof: [`../examples/12-api-styles.test.ts`](../examples/12-api-styles.test.ts) › `"a socket opens for every website until the gateway checks the origin"`.
- **A guard that never runs — Trigger:** somebody protects a nested GraphQL field with `@UseGuards`. **Observable signal:** none; the field returns its value to everybody. **Blast radius:** each type that contains the field. **Decision/containment rule:** check rights in the service, or set `fieldResolverEnhancers` and measure it. Proof: [`../examples/12-api-styles.test.ts`](../examples/12-api-styles.test.ts) › `"a guard on a nested field does nothing by default"`.
- **A public list of internal routes — Trigger:** a global guard protects the application, and the document is on. **Observable signal:** `/docs-json` answers with `200` without a sign-in. **Blast radius:** no data, but a map for attackers. **Decision/containment rule:** no document in production, or a check in the proxy. Proof: [`../examples/12-api-styles.test.ts`](../examples/12-api-styles.test.ts) › `"one schema checks the request and describes it, and guards do not hide the document"`.

## Continuity

- **Previous module:** [Module 11: Microservices and Transports](11-microservices-and-transports.md)
- **Next module:** [Module 13: Testing, Observability and Deployment](13-testing-observability-and-deployment.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 12 of the ordered route.
- **Cross-track ownership:** optional reading: [networking · Module 12](../../../architecture/networking/modules/12-realtime-and-rpc.md) covers the protocols, and [system-design · Module 04](../../../architecture/system-design/modules/04-api-design-data-modeling-and-id-generation.md) covers the design of APIs. This track explains everything you need for Nest.

---

## Interview Drill

<details><summary>1. SSE or WebSockets for live prices?</summary>

SSE. Data goes only from the server to the browser, it is normal HTTP, and the browser connects again by itself. See [§ 1](#1-which-style).
</details>

<details><summary>2. Your OpenAPI document does not show a property. Why?</summary>

It has no decorator, and TypeScript types do not exist at runtime. See [§ 2](#2-openapi).
</details>

<details><summary>3. Why must a gateway check the origin?</summary>

CORS does not apply to WebSockets. With a cookie that has `SameSite=None`, a foreign page could act as your user. `Lax` and `Strict` stop other sites, but not other subdomains of your own site. See [§ 3](#3-websockets).
</details>

<details><summary>4. A client was offline for a minute. How does it get the missing events?</summary>

It sends the last ID. The server sends the newer events from its feed, or it tells the client to reload. See [§ 4](#when-the-connection-breaks).
</details>

<details><summary>5. What is the N+1 problem?</summary>

One query for a list and one more for each row. A loader collects the keys and asks once. See [§ 5](#one-query-and-not-fifty-one).
</details>

<details><summary>6. Why does a loader belong to one request?</summary>

Its cache would keep old rows and could show them to the wrong user. See [§ 5](#one-query-and-not-fifty-one).
</details>

<details><summary>7. Your GraphQL API has errors, but the monitoring shows only `200`. Why?</summary>

GraphQL puts errors into the body. The monitoring must read the list `errors`. See [§ 5](#what-else-is-different).
</details>

<details><summary>8. How do you send a message to all users with three processes?</summary>

Through a broker such as Redis. Each process sends it to its own sockets. See [§ 3](#3-websockets).
</details>
