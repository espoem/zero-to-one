# Module 09 — Streaming, SSE and WebSockets

A normal answer is complete before it is sent. A stream sends each part as soon as it is ready. This helps with large exports, with progress messages and with live data. It also brings new questions: what happens when the connection breaks, when the client is slow, or when the page is closed?

**After this module you can:**

- choose between JSON Lines, server-sent events and WebSockets;
- let a client continue after a lost connection without gaps;
- free all resources when a client leaves;
- keep one slow client from hurting the others;
- check who opens a WebSocket.

**You need:** [Module 05](05-async-and-sync-boundaries.md) and [Module 08](08-errors-middleware-and-limits.md).

---

## 1. Three ways to send data step by step

|  | JSON Lines | Server-sent events (SSE) | WebSocket |
| --- | --- | --- | --- |
| Direction | server to client | server to client | both |
| Protocol | normal HTTP answer | normal HTTP answer | own protocol after an HTTP request |
| Reconnects by itself | no | yes, in browsers | no |
| Typical use | export, data for programs | news, progress, text from a language model | chat, games, common editing |

Start with the simplest one that does the job. Many "live" pages only receive. They need SSE, and the few messages from the client can be normal `POST` requests.

---

## 2. Streams with `yield`

An endpoint with `yield` and a type sends one JSON value per line:

```python
@app.get("/export")
async def export() -> AsyncIterable[Message]:
    for number in range(3):
        yield Message(text=f"line {number}")
```

With `response_class=EventSourceResponse`, the values become server-sent events. One event looks like this:

```text
id: 17
data: {"text":"hello"}

```

An empty line ends an event. For the fields `id`, `event` and `retry`, yield a `ServerSentEvent`. A browser ignores an event that has no `data`.

FastAPI also does three things that people often forget: it sends a comment (`: ping`) after 15 quiet seconds, it forbids caching, and it asks Nginx not to collect the answer in a buffer.

**Errors.** The status 200 is sent before the first value. A later exception can only cut the connection. A client must therefore know whether the data is complete. End an export with a line that says so, for example with the number of rows.

**The end.** When the client leaves, a generator that waits at an `await` gets a `CancelledError` there, and its `finally` runs at once. Never catch this exception without raising it again. But a generator that waits at its `yield`, because the client reads slowly, is only dropped. Its `finally` runs when Python removes the object, and that can be later. So open a resource for the whole stream in a dependency with the scope `request`. FastAPI closes it at once in both cases.

**The database.** A stream can live for hours. Do not hold a session for that time, or a few open pages use up the pool ([Module 06](06-sqlalchemy-sessions-and-migrations.md)). Open a short session for each step, and close it before the `yield`.

---

## 3. Continue after a lost connection

Connections break all the time: a phone changes its network, or a new version of the service starts. A browser then connects again and sends the last `id` in the header `Last-Event-ID`. The server must do its part:

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as Service
    B->>S: GET /messages
    S-->>B: id 1, id 2
    Note over B,S: the connection breaks, event 3 happens
    B->>S: GET /messages, Last-Event-ID: 2
    S-->>B: id 3
```

A browser does this only after a lost connection. After an answer with another status than 200, for example a 503, `EventSource` stops for good. The page must then open a new one itself.

The service keeps the last events. The difficult part is the client that was away for too long:

<!-- algorithm: AFTER lib=../examples/lib/09-event-feed.ts#after -->

```text
AFTER(feed, seen)
1   oldest = feed.newest - length(feed.events) + 1
2   if seen < oldest - 1, return RELOAD          // some missed events are gone
3   if seen > feed.newest, return RELOAD         // this id cannot be from here
4   // invariant: events seen + 1 … newest are all in the feed
5   return the events with an id above seen
```

`RELOAD` tells the client: load the current state with a normal request and continue from there. Without line 2, the client would miss events and nobody would notice.

**Optimizations:** The ids have no gaps, so the position in the list follows from the id, and no search is needed. The list has a fixed size, so memory has a limit. The price is the case `RELOAD`, which each client must support.

Implementation: [TypeScript](../examples/lib/09-event-feed.ts), [Python](../examples/python/lib/event_feed.py) and [Scala](../examples/scala/lib/EventFeed.scala). The [model](../examples/tla/09-event-feed.tla.ts) lets answers get lost at any moment and checks that the client has no gap.

> [!IMPORTANT]
> This feed lives in the memory of one process. After a restart, it counts from 1 again, and an old id can look valid by chance. With several processes, each has its own feed. For real data, take the events and their ids from the database.

---

## 4. Many readers of one feed

A simple design gives each reader a queue. Then a slow reader has a long queue. The example [live.py](../examples/python/apps/live.py) stores the events once, and a reader is only a number, its position:

```python
while True:
    async with self._changed:
        await self._changed.wait_for(lambda: self.feed.newest != seen)
        events = self.feed.after(seen)
    ...
    for seen, message in events:
        yield ServerSentEvent(id=str(seen), data=message)
```

- The reader waits without using a thread. A test runs 200 readers in one process.
- A slow reader does not need more memory. If it falls too far behind, it gets `reload`.
- The lock is free while `yield` waits for the network. Otherwise one slow client would stop all writers.

---

## 5. WebSockets

A WebSocket starts as an HTTP request. After `accept()`, both sides may send at any time.

```python
@app.websocket("/channel", dependencies=[Depends(allowed_origin)])
async def talk(websocket: WebSocket, channel: ChannelDep) -> None:
    await websocket.accept()
    ...
```

Dependencies work as usual. Errors do not:

| When                                   | What the client sees                     |
| -------------------------------------- | ---------------------------------------- |
| `WebSocketException` before `accept()` | HTTP status 403                          |
| `WebSocketException` after `accept()`  | closing with your code, for example 1008 |
| Another exception after `accept()`     | a connection that breaks without a code  |

**Check the origin.** CORS does not apply to WebSockets. A foreign page can open a connection to your service, and the browser adds the cookies of the user. So compare the header `Origin` with a list before `accept()`.

**Sign-in.** The browser API cannot set an `Authorization` header, neither for WebSockets nor for `EventSource`. Use a cookie together with the origin check. Or give out a ticket with a normal request: it is valid once and for a few seconds. `EventSource` connects again with the same address and the used ticket, so the page must then open a new one with a new ticket. A long-lived token in the address ends up in logs.

**Rights change.** A connection may stay open for days. Close it when the token expires, and check rights again for important messages.

**Input.** Each message is input from outside. Check it with a Pydantic model as you would check a body. Uvicorn limits one message to 16 MiB (`--ws-max-size`). Most services need far less.

---

## 6. Slow clients

A client on a bad network reads slowly. When the network buffers are full, `send` waits. This is a problem if one loop sends to everybody:

```python
for member in members:
    await member.send_text(text)      # one slow member stops all others
```

In the example, each member has a short queue and its own task:

```mermaid
flowchart LR
    M["message"] --> C["channel"]
    C --> Q1["queue of Eva"] --> E["Eva"]
    C --> Q2["queue of Adam, full"]
    Q2 -->|"thrown out"| X["connects again later"]
```

`put_nowait` never waits. If the queue is full, the member is removed. There are three possible answers to a full queue:

1. **Close the connection.** The client connects again and loads the state. This is right if no message may be missing.
2. **Drop old messages.** This is right for values where only the newest counts, for example a position.
3. **Wait.** This is right only if there is a single receiver.

A removed member may still hang in `send`. Uvicorn sends a ping every 20 seconds and closes the connection if no answer comes within another 20.

---

## 7. More than one process

A message that arrives at process A must also reach the clients of process B. So the processes need a common place:

- The event is written to the database, in the same transaction as the change. A number from a sequence is not enough: event 8 can be committed before event 7, and a reader at position 8 never sees 7. The [demo](../examples/python/demo/database.py) gives out the numbers while it holds a lock.
- Each process hears about it, for example with `LISTEN` and `NOTIFY` in PostgreSQL or with a message broker.
- The signal says only "there is something new". The process then reads all events after its position. So a lost signal does no harm if the process also looks by itself from time to time.

Open streams also delay a shutdown. [Module 13](13-deployment-and-performance.md) shows how to end them.

---

## 8. Then vs now

| Before                                       | Now                         |
| -------------------------------------------- | --------------------------- |
| `StreamingResponse` with your own JSON text  | `yield` with a type (0.134) |
| The package `sse-starlette`                  | `fastapi.sse` (0.135)       |
| Security classes did not work for WebSockets | They do (0.144)             |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The news that nobody missed**

- **Naive assumption / failure mode:** The browser connects again by itself, so the team thinks that lost connections are solved and sends only new events.
- **Mechanism and observable signal:** Events between the break and the new connection are never sent; users see different data until they load the page again, and no log shows an error.
- **Production practice and trade-off:** Give each event an id, keep the last ones and answer `Last-Event-ID`; the service needs storage, and the client needs code for the case that it was away too long.

**Case 2: One phone in a tunnel**

- **Naive assumption / failure mode:** A chat sends each message in a loop over all connections with `await`.
- **Mechanism and observable signal:** The buffers of one phone are full, so `send` waits and all members after it get nothing; the delay is the same for everybody and ends when this phone disappears.
- **Production practice and trade-off:** Use a queue with a limit and a task for each connection; a slow member is closed and must load the state again, which some users will notice.

## Expert and Niche Boundary Cases

- **Id from before a gap — Trigger:** a client returns with an id that is older than the stored events. **Observable signal:** an event `reload` instead of data. **Blast radius:** this client only. **Decision/containment rule:** keep events longer than the usual break of a client, and test the reload. Proof: [`../examples/python/test_09_live.py`](../examples/python/test_09_live.py) › `"test_a_client_that_was_away_too_long_must_reload"`.
- **Success that failed — Trigger:** an exception after the first line of a stream. **Observable signal:** status 200, then a protocol error in the client. **Blast radius:** clients that save the incomplete data as complete. **Decision/containment rule:** send a last line with the number of rows. Proof: [`../examples/python/test_09_live.py`](../examples/python/test_09_live.py) › `"test_an_error_in_a_stream_looks_like_an_early_end"`.
- **Foreign page with cookies — Trigger:** a page of another domain opens a WebSocket. **Observable signal:** connections with an unknown `Origin`. **Blast radius:** everything that the signed-in user may do in this channel. **Decision/containment rule:** check the origin before `accept()`. Proof: [`../examples/python/test_09_live.py`](../examples/python/test_09_live.py) › `"test_a_page_of_another_domain_cannot_connect"`.
- **Six tabs — Trigger:** a user opens a seventh tab with an SSE stream over HTTP/1.1. **Observable signal:** the page loads forever, and the server sees no request. **Blast radius:** all tabs of this user for this domain. **Decision/containment rule:** use HTTP/2 in the proxy in front. Proof: non-executable — the limit of connections per domain is part of the browser.

## Continuity

- **Previous module:** [Module 08: Errors, Middleware and Limits](08-errors-middleware-and-limits.md)
- **Next module:** [Module 10: Background Work and Jobs](10-background-work-and-jobs.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 9 of the ordered route.
- **Cross-track ownership:** optional reading: [networking · Module 12](../../../architecture/networking/modules/12-realtime-and-rpc.md) explains the protocols behind SSE and WebSockets.

---

## Interview Drill

<details><summary>1. When do you use SSE and when WebSockets?</summary>

SSE if only the server sends. It is normal HTTP, and browsers connect again by themselves. WebSockets if both sides send often. See [§ 1](#1-three-ways-to-send-data-step-by-step).
</details>

<details><summary>2. How does a client continue after a lost connection?</summary>

It sends the id of the last event. The server sends everything after it, or tells the client to load the whole state. See [§ 3](#3-continue-after-a-lost-connection).
</details>

<details><summary>3. An exception happens in the middle of a stream. What does the client see?</summary>

Status 200 and a body that ends too early. So the stream needs a mark for its end. See [§ 2](#2-streams-with-yield).
</details>

<details><summary>4. How does the server notice that a page was closed?</summary>

A generator that waits at an `await` is cancelled there. One that waits at its `yield` ends later. So a dependency with the scope `request` should free the resources. See [§ 2](#2-streams-with-yield).
</details>

<details><summary>5. Why is a loop with `await send` over all connections a problem?</summary>

`send` waits when the buffers of a client are full. Then all others wait too. Each connection needs its own queue with a limit. See [§ 6](#6-slow-clients).
</details>

<details><summary>6. Does CORS protect a WebSocket?</summary>

No. The server must check `Origin` itself before it accepts the connection. See [§ 5](#5-websockets).
</details>

<details><summary>7. How do you sign in to a WebSocket from a browser?</summary>

With a cookie and an origin check, or with a short ticket for one use. The browser API cannot send an `Authorization` header. See [§ 5](#5-websockets).
</details>

<details><summary>8. How do messages reach clients of another process?</summary>

They are stored in a common place, and each process gets a signal and reads the new ones. See [§ 7](#7-more-than-one-process).
</details>
