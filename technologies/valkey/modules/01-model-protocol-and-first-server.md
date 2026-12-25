# Module 01 — Model, Protocol and First Server

Valkey is a server that keeps data structures in memory and lets many programs work on them. This module builds the mental model, starts a real server and shows what travels over the connection.

**After this module you can:**

- explain keys, values, databases and the main thread that runs all commands;
- start a Valkey 9.2 server and look around with `valkey-cli`;
- read the protocol, and say why an error in a pipeline does not stop the rest;
- explain why one slow command makes everybody wait.

**You need:** a terminal, basic TypeScript or Python, and a container runtime for the live parts. No earlier knowledge of Valkey or Redis.

---

## 1. The problem Valkey solves

A shop shows the price of a product on every page. The database can answer, but it reads from disk structures, checks many conditions and serves the same question thousands of times. The answer changes once a day.

Valkey keeps such answers in memory. A program asks for `price:42` and gets the value back, usually in less than a millisecond on a local network. Other tasks fit as well, because many programs share the same server:

- a counter that several servers increase at the same time;
- a login session that every web server can read;
- a list of jobs, from which each worker takes the next one;
- a ranking that is always sorted.

```mermaid
flowchart LR
    Web1["Web server 1"] -->|"GET price:42"| V["Valkey: data in memory"]
    Web2["Web server 2"] -->|"INCR visits"| V
    Worker["Worker"] -->|"take next job"| V
    Web1 -->|"only if the value is missing"| DB[("Database")]
```

Memory has a price. It is smaller and more expensive than disk, and it is empty after a restart. Valkey can write its data to disk ([Module 09](09-persistence-and-snapshots.md)), but a crash can still lose the last writes. So the first question for every key is: **what happens if it is gone?** For a cached price the answer is "we ask the database again". For an order it must not be "we lose it".

---

## 2. The model

**Key.** A name for a value, for example `user:42:name`. The colon has no meaning for the server; it is a habit that makes names readable. A key can be up to 512 MB long, but short keys save memory and comparisons.

**Value.** A key holds one value, and the value has a type: string, list, set, hash, sorted set, stream and a few more. [Module 02](02-data-types-and-encodings.md) covers them. Most data commands belong to one type. Commands such as `DEL`, `TTL` and `TYPE` work on every key. A list command on a string fails with `WRONGTYPE` and changes nothing.

**Missing is normal.** You do not create a key before you use it. `INCR visits` on a missing key starts at 0 and returns 1. A list, set or hash disappears by itself when its last element is removed.

**Expiry.** A key can have an end time. After it, the key is gone ([Module 03](03-expiry-eviction-and-memory.md)).

**Database.** One server has 16 numbered databases by default, 0 to 15. They separate names, and since 9.1 also rights ([Module 12](12-operations-security-and-migration.md)). They do not separate load: all of them share the same memory and the same thread. Most systems use only database 0 and put a prefix into the key.

**One main thread runs the commands.** It takes one command, finishes it completely and takes the next. This gives you a strong promise without any lock: **no other client sees a half-finished command.** Five programs that run `INCR` at the same time never lose a step. A [live test](../examples/integration/01-first-server.test.ts) counts 1,000 steps from five clients.

The same fact has a cost: while one command runs, everybody else waits. [Section 6](#6-one-slow-command-stops-everybody) shows what this means.

---

## 3. Start a server

The track has a Compose file with one server. It listens on port 6379 and writes nothing to disk:

```bash
docker compose up -d --wait
docker exec -it zto-valkey valkey-cli
```

`valkey-cli` is the command-line client. Try these lines:

```text
127.0.0.1:6379> SET greeting "hello"
OK
127.0.0.1:6379> GET greeting
"hello"
127.0.0.1:6379> GET nothing
(nil)
127.0.0.1:6379> INCR visits
(integer) 1
127.0.0.1:6379> LPUSH greeting x
(error) WRONGTYPE Operation against a key holding the wrong kind of value
127.0.0.1:6379> TYPE greeting
string
```

Useful commands for looking around:

| Command | Answer |
| --- | --- |
| `INFO server` | Version, uptime, process. `INFO memory` and other sections exist |
| `DBSIZE` | How many keys the database has |
| `SCAN 0 MATCH user:* COUNT 100` | Some keys and a cursor. Repeat with the cursor until it is 0 |
| `TYPE key`, `TTL key` | The type of a value, and the seconds until it expires |
| `CLIENT LIST` | Who is connected |
| `CONFIG GET maxmemory*` | Settings, also with patterns |
| `COMMAND DOCS set` | The description of a command, from the server itself |

> [!WARNING]
> `KEYS *` lists every key in one step. On a server with millions of keys all other clients wait until it is finished. Use `SCAN`.

When you are done, stop the server with `docker compose down -v`.

### From a program

Valkey's own client library is called GLIDE. It exists for Node.js, Python, Java, Go and other languages, and all of them share one core written in Rust. This track uses it for TypeScript:

```ts
import { GlideClient } from '@valkey/valkey-glide';

const client = await GlideClient.createClient({
  addresses: [{ host: 'localhost', port: 6379 }],
});
await client.set('greeting', 'hello');
console.log(await client.get('greeting')); // hello
client.close();
```

One client uses one connection and sends all requests over it. Create it once when the program starts and share it. Two situations need an own connection: commands that wait, such as `BLPOP`, and `WATCH`, which belongs to the connection ([Module 05](05-transactions-scripts-and-functions.md)).

---

## 4. What travels over the connection

The protocol is called RESP. You need it to read an error, to understand pipelines and to find out what a client library really sends. It is simple enough to write a client in an hour.

**A request** is an array of strings. `*3` says "three parts", `$3` says "the next part has three bytes". Every line ends with the two bytes CR and LF:

```text
*3
$3
SET
$4
city
$7
Žilina
```

`Žilina` has six characters but seven bytes. The length always counts bytes. A client that counts characters works until the first name with an accent.

**A reply** starts with one character that gives its type:

| First character | Type | Example | Meaning |
| --- | --- | --- | --- |
| `+` | Simple string | `+OK` | Short text without line breaks |
| `-` | Error | `-ERR unknown command` | The command failed; the connection still works |
| `:` | Integer | `:1000` | 64-bit number |
| `$` | Bulk string | `$5` and `hello` on the next line | Any bytes, also binary data |
| `*` | Array | `*2` and two replies | Can contain errors and other arrays |
| `_` | Null | `_` | Missing. The older form is `$-1` |
| `%` | Map | `%1`, key, value | RESP3 only |
| `~`, `,`, `#` | Set, decimal number, true or false | `#t` | RESP3 only |
| `>` | Push | `>3` and three replies | RESP3 only; a message without a request |

Null and the empty string are different. `GET nothing` gives null, a key that holds an empty text gives `$0`.

**RESP2 and RESP3.** A connection starts with RESP2. The command `HELLO 3` switches it. RESP2 has no map, so `HGETALL` returns a flat list: name, value, name, value. RESP3 returns a map. The larger gain is the push type: with it, invalidation messages for a local cache can arrive on the same connection as normal replies ([Module 04](04-caching.md)).

### Reading replies

TCP delivers a stream of bytes, not messages. A reply can arrive in five pieces, and one piece can hold three replies. So the reader must know at every moment whether a reply is complete.

<!-- algorithm: PARSE-REPLY lib=../examples/lib/01-resp.ts#parseReply -->

```text
PARSE-REPLY(bytes, start)
1  end ← position of the next CR LF at or after start
2  if there is none then return INCOMPLETE
3  type ← bytes[start], line ← bytes[start+1 .. end−1], next ← end + 2
4  if type is a simple type then return (value of line, next)
5  if type is a bulk string then
6      n ← number in line
7      if n = −1 then return (NULL, next)
8      if fewer than n + 2 bytes follow next then return INCOMPLETE
9      return (the n bytes at next, next + n + 2)
10 count ← number in line
11 if count = −1 then return (NULL, next)
12 if type is a map then count ← 2 · count        // the line counts pairs
13 values ← empty list
14 while values has fewer than count items do
15     // invariant: values holds every complete item before next
16     item ← PARSE-REPLY(bytes, next)
17     if item = INCOMPLETE then return INCOMPLETE
18     append item.value to values, next ← item.next
19 return (values as pairs if type is a map, otherwise values, next)
```

**Optimizations:** lengths in front of the data let the reader skip a value of a megabyte without looking at each byte (line 8); searching for an end mark would need O(n) comparisons and a way to escape the mark. Our version starts again from the beginning of a reply when bytes are missing. That is simple, but an array of n items that arrives in n pieces costs O(n²). Real clients remember their position inside the array and pay with more state.

The code is in [TypeScript](../examples/lib/01-resp.ts), [Python](../examples/python/lib/resp.py) and [Scala](../examples/scala/lib/Resp.scala). A property test cuts random replies into random pieces and expects the same result. A live test uses this code, without any library, to talk to a real server.

---

## 5. Pipelines

A client normally sends a command, waits for the reply and sends the next one. If the network needs 1 ms for the way there and back, one connection cannot do more than 1,000 commands per second in this way, however fast the server is.

A **pipeline** sends many commands without waiting and then reads all replies:

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Server
    Note over C,S: One by one: three round trips
    C->>S: SET a 1
    S-->>C: OK
    C->>S: SET b 2
    S-->>C: OK
    C->>S: SET c 3
    S-->>C: OK
    Note over C,S: Pipeline: one round trip
    C->>S: SET a 1, SET b 2, SET c 3
    S-->>C: OK, OK, OK
```

With GLIDE, a non-atomic batch is a pipeline:

```ts
const pipeline = new Batch(false).set('a', '1').lpush('a', ['x']).set('b', '2');
const replies = await client.exec(pipeline, false);
```

The second command fails, because `a` holds a string. The first and the third still run. **A pipeline is a way to send commands, not a unit.** Other clients can run commands between yours, and nobody undoes the first command when the second fails. If you need commands that run together, use a transaction or a script ([Module 05](05-transactions-scripts-and-functions.md)).

- Check every reply. The second argument of `exec`, `raiseOnError`, decides whether the first error is thrown or stays in the list.
- Limit the size. The server keeps all replies of a pipeline in memory until the client reads them. A few hundred to a few thousand commands per batch are enough to make the network time unimportant.
- GLIDE already sends requests from parallel calls over one connection without waiting. `Promise.all` over 100 `get` calls therefore needs about one round trip, not 100.

---

## 6. One slow command stops everybody

The main thread runs one command at a time. The work of a command depends on what it touches:

| Command                                  | Work              | With 1,000,000 elements     |
| ---------------------------------------- | ----------------- | --------------------------- |
| `GET`, `HGET`, `INCR`                    | O(1)              | No difference               |
| `ZADD`, `ZRANK`                          | O(log n)          | About 20 steps              |
| `LRANGE key 0 -1`, `HGETALL`, `SMEMBERS` | O(n)              | Everything is read and sent |
| `KEYS *`                                 | O(number of keys) | Everybody waits             |

The documentation of every command names its complexity. Read it as "how long do the others wait?"

The option `io-threads` changes less than its name suggests. With it, other threads read from the sockets, parse and write the replies. That helps when the network is the limit. The commands themselves still run one after the other.

**The client has a clock too.** GLIDE gives up after 250 ms by default (`requestTimeout`). The server does not know that. In a [live test](../examples/integration/01-first-server.test.ts) the server is busy for 0.6 seconds, and a `SET` fails in the client with `TimeoutError`. Later the value is there. The request was already on its way, and the server ran it when its turn came.

So a timeout means "I do not know", not "it did not happen". Repeating a `SET` is harmless. Repeating an `INCR` can count twice. [Module 07](07-locks-rate-limits-and-idempotency.md) shows how to make a repeated request safe.

---

## 7. When to use Valkey

| Situation | Better choice |
| --- | --- |
| The same answer is read often and changes rarely | Valkey as a cache |
| Counters, limits, sessions, rankings, short-lived locks shared by many servers | Valkey |
| Data that must never be lost, with rules between tables | A relational database; Valkey can stand in front of it |
| Data that is much larger than the memory you want to pay | A database on disk |
| Questions such as "all orders over 100 euros by city" | A database. Valkey needs an index that you maintain, or the search module ([Module 08](08-json-bloom-filters-and-search.md)) |
| One program on one machine needs a cache | A map inside the program. It is faster than any network |

---

## 8. Then vs now

Valkey started in March 2024 as a copy of Redis 7.2.4, after Redis changed its licence. Valkey keeps the BSD licence and belongs to the Linux Foundation. Both projects have developed separately since then.

| Then | Now |
| --- | --- |
| One project, Redis up to 7.2 | Two projects. Commands and files of Redis 7.4 and later are not a promise for Valkey, and the other way round |
| A program reads `redis_version` from `INFO` | This field stays at `7.2.4` for old programs. Read `server_name` and `valkey_version` |
| I/O threads only for writing, `io-threads-do-reads` for reading | Since 8.0 the I/O threads also read and parse, and the old switch has no effect |
| 16 databases on one server, only database 0 in a cluster | Since 9.0 a cluster can have several databases ([Module 11](11-cluster.md)) |
| A client library that was written for Redis | Works with Valkey through the same protocol, but does not know the new commands. GLIDE has methods for many of them; `customCommand` sends any command |

**Pitfall when you mix both.** Articles about "Redis 8" describe commands that Valkey does not have, or has with another name or other arguments. Look a command up in `COMMAND DOCS` of your own server. [Module 12](12-operations-security-and-migration.md) has the version history and the way to migrate.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The support page that stops the shop**

- **Naive assumption / failure mode:** An internal page counts the active sessions with `KEYS session:*`. It worked in the test system with 200 keys.
- **Mechanism and observable signal:** With 20 million keys one call keeps the main thread busy for seconds; all clients report timeouts at the same moment, and `COMMANDLOG GET 10 SLOW` shows the `KEYS` call.
- **Production practice and trade-off:** Use `SCAN` with small steps or keep a counter; `SCAN` can return a key twice and needs many round trips, but no single step blocks the others.

**Case 2: The voucher that was used twice**

- **Naive assumption / failure mode:** A service increases `voucher:used` and repeats the request after a timeout, because "it failed".
- **Mechanism and observable signal:** The server had received the first request and ran it after a slow command; the counter shows 2, and the client log shows one timeout and one success.
- **Production practice and trade-off:** Treat a timeout as an unknown result, repeat only commands that can run twice without harm, and give the others an ID that the server checks; the ID needs memory for as long as repeats are possible.

## Expert and Niche Boundary Cases

- **Half a character — Trigger:** a client counts characters instead of bytes for the length of a string. **Observable signal:** everything works with English text; with the first `ž` the declared length is too short, so the server stores a cut value or answers `Protocol error` and closes the connection. **Blast radius:** the value, and every request on this connection. **Decision/containment rule:** count bytes when you write and when you read, and open a new connection after a protocol error. Proof: [`../examples/01-resp.test.ts`](../examples/01-resp.test.ts) › `"the length of a bulk string counts bytes, not characters"`.
- **An error inside a result — Trigger:** a pipeline or transaction returns an array in which one item is an error. **Observable signal:** the call succeeds, and a value is an error object that nobody looks at. **Blast radius:** one lost write that no log shows. **Decision/containment rule:** check each item, or let the client throw. Proof: [`../examples/01-resp.test.ts`](../examples/01-resp.test.ts) › `"an error inside an array does not end the array"`.
- **Missing or empty — Trigger:** code treats null and the empty string alike, for example with `if (!value)`. **Observable signal:** an empty value is loaded from the database again on every request. **Blast radius:** the cache never helps for these keys. **Decision/containment rule:** compare with null, and store an explicit mark for "looked up, does not exist". Proof: [`../examples/01-resp.test.ts`](../examples/01-resp.test.ts) › `"a missing value and an empty value are different"`.
- **A web page talks to Valkey — Trigger:** a browser or a server that forwards requests sends HTTP to port 6379. **Observable signal:** the log warns of a possible security attack, because a line starts with `POST` or `Host:`, and the server closes the connection. **Blast radius:** none in this case, but a server without a password in an open network belongs to whoever finds it. **Decision/containment rule:** never open the port to other networks, and set a password also inside your own. Proof: non-executable — the check is in the server; [Module 12](12-operations-security-and-migration.md) covers access.

## Continuity

- **Next module:** [Module 02: Data Types and Encodings](02-data-types-and-encodings.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 1 of the ordered route.
- **Cross-track ownership:** optional reading: [redis · Module 01](../../redis/modules/01-model-architecture-and-protocol.md#4-resp-the-wire-protocol) covers the same start for Redis Open Source. This track explains everything you need for Valkey.

---

## Interview Drill

<details><summary>1. Valkey runs commands on one thread. Why is it still fast?</summary>

The data is in memory, most commands do very little work, and there is no time lost on locks. For small commands the network and the system calls cost more than the command itself, which is why pipelines and I/O threads help. See [§ 6](#6-one-slow-command-stops-everybody).
</details>

<details><summary>2. Two clients run `INCR` on the same key at the same time. What can go wrong?</summary>

Nothing. The main thread finishes one command before it starts the next. A read in the program followed by a write is different: two clients can read the same old value. See [§ 2](#2-the-model).
</details>

<details><summary>3. What is the difference between a pipeline and a transaction?</summary>

A pipeline saves round trips. The commands are still separate: others can run between them, and an error in one does not affect the rest. A transaction runs its commands together without others in between. See [§ 5](#5-pipelines).
</details>

<details><summary>4. A client reports a timeout for a write. Was the value written?</summary>

You do not know. The client stopped waiting, but the server does not learn about it and may run the command later. Read the value, or design the write so that it can be repeated. See [§ 6](#6-one-slow-command-stops-everybody).
</details>

<details><summary>5. Why is `KEYS` dangerous in production, and what do you use instead?</summary>

It looks at every key in one step, and nobody else is served during that time. `SCAN` does the same work in small steps with a cursor. It may return a key more than once, and it guarantees only keys that exist during the whole scan. See [§ 3](#3-start-a-server).
</details>

<details><summary>6. What does RESP3 add to RESP2?</summary>

More types, such as maps, sets, decimal numbers and booleans, and push messages. Push messages let the server send something without a request on the same connection, which client-side caching uses. The client switches with `HELLO 3`. See [§ 4](#4-what-travels-over-the-connection).
</details>

<details><summary>7. A monitoring tool says that your Valkey 9.2 server is "Redis 7.2.4". Is the server wrong?</summary>

No. The field `redis_version` stays at 7.2.4, so that old programs keep working. The real values are in `server_name` and `valkey_version`. See [§ 8](#8-then-vs-now).
</details>

<details><summary>8. When would you advise against Valkey?</summary>

When losing the last seconds of writes is not acceptable and nothing else stores them, when the data is far larger than the memory, when you need free queries over many fields, or when one program alone needs a cache. See [§ 7](#7-when-to-use-valkey).
</details>
