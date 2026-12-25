# Module 04 — Caching

A cache keeps a copy of data near the program that needs it. The copy is fast, and it can be wrong. This module is about both sides: how to fill a cache, how to remove old values, and what happens when many requests miss at the same moment.

**After this module you can:**

- choose between cache-aside, write-through and write-behind;
- close the gap in which an old value gets into the cache and stays there;
- protect a database when a popular key expires;
- use a cache inside your program that the server keeps up to date;
- find the keys that get most of the traffic.

**You need:** [Module 03](03-expiry-eviction-and-memory.md).

---

## 1. Is a cache worth it?

A cache helps if the same data is read often and the original is slow. Two numbers decide: the share of reads that find the value, called the **hit ratio** _h_, and the two times.

With 1 ms for the cache and 50 ms for the database, the mean time is 1 + (1 − _h_) × 50 ms:

| Hit ratio | Mean time | Load on the database |
| --------: | --------: | -------------------: |
|       0 % |     51 ms |                100 % |
|      80 % |     11 ms |                 20 % |
|      95 % |    3.5 ms |                  5 % |
|      99 % |    1.5 ms |                  1 % |

Look at the last column. Going from 99 % to 95 % looks harmless, but the database gets five times as many queries. **If your database cannot carry the full load without the cache, the cache is not an extra any more.** Then an empty cache after a restart is an outage. Plan for it: limit the number of parallel loads, and test a start with an empty cache.

The server counts `keyspace_hits` and `keyspace_misses` in `INFO stats`.

---

## 2. Four ways to fill it

| Pattern | Read | Write | Good for | Price |
| --- | --- | --- | --- | --- |
| **Cache-aside** | The program asks the cache, then the database, then stores the value | Database first, then remove the key | Most programs | The first read is slow. There is a gap for old values, see [§ 3](#3-old-values-and-the-lease) |
| **Read-through** | A library or proxy does the same for the program | As above | Many programs with the same rules | One more part to run |
| **Write-through** | Always from the cache | Database and cache in one step | Data that is read right after the write | Fills the cache with data that nobody reads |
| **Write-behind** | Always from the cache | Cache now, database later | Counters, positions, very many writes | A crash loses the writes that are not in the database yet |

Start with cache-aside. It fails gently: if the cache is gone, reads are slow but correct.

**Remove the key after a write, do not update it.** Two writers can change the database in the order A, B and the cache in the order B, A. Then the cache keeps A. If both only remove the key, the order does not matter.

**Do it in the right order.** First commit the change in the database, then remove the key. The other way round, a reader can come in between, find nothing, read the old value from the database and store it again.

---

## 3. Old values and the lease

Even in the right order there is a gap:

```mermaid
sequenceDiagram
    participant R as Reader
    participant C as Cache
    participant D as Database
    participant W as Writer
    R->>C: GET price
    C-->>R: nothing
    R->>D: read price
    D-->>R: 10
    W->>D: change price to 12
    W->>C: DEL price
    R->>C: SET price 10
    Note over C: 10 stays until it expires
```

It needs a slow reader and a write at the wrong moment. With enough traffic it happens every day.

The solution is a **lease**. A reader that finds nothing puts a ticket under the key. It may store its value only while its own ticket is still there. The writer removes the key and with it the ticket.

The lease solves a second problem at the same time. When a popular key expires, hundreds of requests miss together, and all of them ask the database. This is a **cache stampede**. With a lease only the first one loads, and the others wait a few milliseconds.

<!-- algorithm: READ-WITH-LEASE lib=../examples/lib/04-leased-cache.ts#LeasedCache -->

```text
READ-WITH-LEASE(cache, key)
1  repeat
2      // invariant: when no change waits for its removal, the cache holds the
3      //            present value, a lease, or nothing
4      entry ← cache[key]
5      if entry is a value then return it
6      if entry is missing then
7          t ← a new, unique lease
8          if storing t under key succeeds because key is still missing then
9              v ← value from the database
10             replace t by v, but only if cache[key] is still t
11             return v
12     wait a moment
```

Valkey does each step in one command:

```text
SET price lease:7f3a NX PX 5000          line 8: only if missing; ends by itself if the reader dies
SET price value:10 IFEQ lease:7f3a EX 60     line 10: only if the lease is still there
DELIFEQ price lease:7f3a                 if the load failed: let the next one try
```

`IFEQ` exists since 8.1 and `DELIFEQ` since 9.0. Before that, a short script did the comparison ([Module 05](05-transactions-scripts-and-functions.md)).

**Optimizations:** the waiting readers can return the old value instead, if you keep a copy with a longer lifetime; then nobody waits, but the answer is a little old. The lease time must be longer than the slowest load. If it is too short, a second reader loads as well. That costs work, but the result stays correct, because the late reader has lost its lease.

The state machine is in [TypeScript](../examples/lib/04-leased-cache.ts), [Python](../examples/python/lib/leased_cache.py) and [Scala](../examples/scala/lib/LeasedCache.scala), and the version for a server in [`04-cache-aside.ts`](../examples/lib/04-cache-aside.ts). A [model check](../examples/tla/04-leased-cache.tla.ts) tries all orders of two readers and two changes. In a live test 100 parallel readers caused one load.

**What remains:** a writer can die after the commit and before it removes the key. Then the old value stays until it expires. So every key needs an expiry time, even with perfect code. If minutes of old data are too many, read the changes from the log of the database, or write the removal into an outbox table in the same transaction.

---

## 4. Refresh before it expires

A lease lets readers wait. For a value that is read all the time you can avoid the wait: one reader loads it again **before** it expires, while the others still get the present copy.

Who does it? Each reader throws a die. The nearer the end, the higher the chance:

<!-- algorithm: REFRESH-EARLY lib=../examples/lib/04-early-refresh.ts#refreshEarly -->

```text
REFRESH-EARLY(now, expiry, d, beta)
1  // d is the time that the last load took
2  r ← random number, 0 < r ≤ 1
3  lead ← −d × beta × ln(r)
4  // invariant: lead ≥ 0, so an expired value is always refreshed
5  return now + lead ≥ expiry
```

With _s_ seconds left, a reader refreshes with the probability e^(−_s_ / (_d_ × _beta_)). For _beta_ = 1 and a load of 2 seconds that is 0.7 % at 10 seconds before the end and 37 % at 2 seconds. A key with few readers just expires; a popular one is refreshed in time. The method comes from [Vattani, Chierichetti and Lowenstein (2015)](https://www.vldb.org/pvldb/vol8/p886-vattani.pdf).

**Optimizations:** the readers need no agreement with each other and no further key, only the expiry time and _d_ stored next to the value. A `beta` above 1 refreshes earlier and loads more often. Two readers can still refresh at the same time; put a lease around the load if that is too expensive.

The code is in [TypeScript](../examples/lib/04-early-refresh.ts), [Python](../examples/python/lib/early_refresh.py) and [Scala](../examples/scala/lib/EarlyRefresh.scala).

---

## 5. Three more ways to overload a database

**Many keys expire together.** You fill the cache at the start of the day with 100,000 products and one hour each. An hour later all of them are gone. Add a random part to the time: `EX 3600` plus 0 to 360.

**Keys that never exist.** Someone asks for products with invented numbers. The cache never has them, so every request reaches the database. Store "does not exist" too, with a short time such as 30 seconds. If there are very many different invented keys, that only fills the memory; then ask a Bloom filter first ([Module 08](08-json-bloom-filters-and-search.md)).

**One key for everybody.** The start page or the product of the day is read a hundred thousand times per second. One key lives on one server, and more servers do not help. Keep it in the program itself, as the next section shows.

---

## 6. A cache inside your program

A read from the memory of your own process needs no network. But who tells the process that the value has changed? Valkey does. This is **server-assisted client-side caching**:

```mermaid
sequenceDiagram
    participant P as Program with a local cache
    participant S as Server
    participant O as Other client
    P->>S: CLIENT TRACKING ON
    P->>S: GET user:1
    S-->>P: Ada
    Note over S: remembers that P has user:1
    O->>S: SET user:1 Bob
    S-->>P: invalidate user:1
    Note over P: drops its copy
```

There are two modes:

| Mode | The server remembers | The client gets messages for |
| --- | --- | --- |
| Default | Which client has read which keys, up to `tracking-table-max-keys` | Its own keys, once per read |
| Broadcast (`BCAST PREFIX user:`) | Only the prefixes | Every changed key with this prefix |

The default mode sends **one** message, and then forgets the key until the client reads it again. In our live test two changes caused one message. The broadcast mode needs no memory for keys on the server, but sends more messages.

GLIDE has this built in:

```ts
const client = await GlideClient.createClient({
  addresses: [{ host: 'localhost', port: 6379 }],
  protocol: ProtocolVersion.RESP3,
  clientSideCache: new ClientSideCache({
    maxCacheKb: 10_240,
    entryTtlMs: 60_000,
    serverAssisted: true,
  }),
});
```

Without `serverAssisted: true` it is a cache that only knows a lifetime and gets no messages. With it, GLIDE uses the broadcast mode for all keys, so it also hears about keys that it does not hold.

**The rules:**

- The copy is a little old, for the time that a message needs. Never use it for a decision about money or stock.
- If the connection breaks, messages are lost. The client must drop its whole cache. Set a lifetime in any case.
- Cache only what is read often and changes rarely. A key that changes all the time causes more messages than it saves reads.

---

## 7. Find the hot keys

A few keys often get most of the traffic. Since 9.2 the server can name them:

```text
CONFIG SET hotkeys-top-k 10
CONFIG SET hotkeys-sampling-percentage 100      only for a short test
HOTKEYS GET
1) "key" "home"       "db" 0  "qps" 68014
2) "key" "product:7"  "db" 0  "qps" 3401
3) "key" "missing"    "db" 0  "qps" 3401
```

These numbers come from our live test. The third key does not exist: the report counts requests for missing keys too. That makes it a good tool to see a stampede or a wrong key name.

The report shows the last **completed** window of `hotkeys-window-seconds`, one second by default. By default 1 % of the accesses are sampled, so rare keys can be absent. In a cluster ask each node.

Earlier versions have `valkey-cli --hotkeys`, which reads the LFU counters of all keys. It works only with an LFU policy.

---

## 8. Then vs now

| Then | Now |
| --- | --- |
| `GET`, then `SET` in a script to compare a value | `SET … IFEQ` since 8.1, `SET … IFNE` since 9.2 |
| Lua script to delete only your own lease | `DELIFEQ` since 9.0 |
| `valkey-cli --hotkeys`, only with LFU | `HOTKEYS GET` since 9.2, with any policy |
| Several `SET` commands with the same time | `MSETEX` since 9.1 |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The price that was wrong for a day**

- **Naive assumption / failure mode:** A shop removes the key after every price change, uses no lease, and lets keys live for 24 hours.
- **Mechanism and observable signal:** A slow reader stored the old price just after the removal; the database shows 12, the page shows 10, and `OBJECT IDLETIME` says that the key is in use.
- **Production practice and trade-off:** Store with a lease and shorten the lifetime to minutes; each miss needs one more command, and the database gets more reads.

**Case 2: Midnight brings the database down**

- **Naive assumption / failure mode:** A nightly job writes 200,000 keys with `EX 86400`, so everything is fresh for one day.
- **Mechanism and observable signal:** One day later all keys expire within the same minute; the share of `keyspace_misses` in all reads jumps from 1 % to 90 %, and the connections of the database are used up.
- **Production practice and trade-off:** Spread the lifetime by 10 to 20 %, and limit the parallel loads per process; some values are then a few hours older than others.

**Case 3: More servers, same bottleneck**

- **Naive assumption / failure mode:** A cluster grows from three to six shards, because one of them is at its limit.
- **Mechanism and observable signal:** One key gets half of all requests and stays on one shard; the load of the other shards is low, and `HOTKEYS GET` on the busy one shows a single name far ahead.
- **Production practice and trade-off:** Keep this key in the programs with client-side caching, or store several copies under different names and read a random one; copies need a change in several places.

## Expert and Niche Boundary Cases

- **The late reader — Trigger:** a load takes longer than its lease, and another reader has stored a newer value. **Observable signal:** the first reader's `SET … IFEQ` returns null. **Blast radius:** none for the data; the database had two loads. **Decision/containment rule:** ignore the failed store and return the loaded value; make the lease longer if it happens often. Proof: [`../examples/04-caching.test.ts`](../examples/04-caching.test.ts) › `"a slow reader with a lost lease does not overwrite the value of the next one"`.
- **Read before, used after — Trigger:** a reader has the old value in hand when a change commits. **Observable signal:** this one request still answers with the old value, although the cache is right. **Blast radius:** one answer. **Decision/containment rule:** accept it for display; check the value in the database transaction when money depends on it. Proof: [`../examples/04-caching.test.ts`](../examples/04-caching.test.ts) › `"a value that was read before a change is not stored after it"`.
- **The message before the answer — Trigger:** a program uses one connection for data and another one for invalidation messages, as RESP2 needs. **Observable signal:** the message "user:1 changed" arrives before the old value of `user:1`, and the old value stays in the local cache. **Blast radius:** this process shows old data until the lifetime ends. **Decision/containment rule:** use RESP3 with one connection, or mark the key before the request and store only if the mark is still there. It is the lease again. Proof: non-executable — the order of two connections cannot be forced in a hermetic test.
- **An early refresh for nobody — Trigger:** early refresh with a load time of seconds and a short lifetime. **Observable signal:** a value with 10 seconds of life and 5 seconds of loading is loaded again almost all the time. **Blast radius:** more load on the database than without a cache of this kind. **Decision/containment rule:** the lifetime should be at least ten times the load time. Proof: [`../examples/04-caching.test.ts`](../examples/04-caching.test.ts) › `"an expired value is always refreshed, and a refresh is rarer the more time is left"`.

## Continuity

- **Previous module:** [Module 03: Expiry, Eviction and Memory](03-expiry-eviction-and-memory.md)
- **Next module:** [Module 05: Transactions, Scripts and Functions](05-transactions-scripts-and-functions.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 4 of the ordered route.
- **Cross-track ownership:** optional reading: [redis · Module 04](../../redis/modules/04-caching-patterns.md) shows the same patterns for Redis Open Source.

---

## Interview Drill

<details><summary>1. Why remove the key after a write instead of updating it?</summary>

Two writers can reach the database and the cache in different orders, and the cache keeps the older value. Removals give the same result in any order. See [§ 2](#2-four-ways-to-fill-it).
</details>

<details><summary>2. Commit first, then remove the key. Can an old value still get into the cache?</summary>

Yes. A reader that read the database before the commit can store its value after the removal. A lease prevents it, because the removal also deletes the lease. See [§ 3](#3-old-values-and-the-lease).
</details>

<details><summary>3. What is a cache stampede, and how do you prevent it?</summary>

A popular key expires, and all its readers load the value at once. Let one reader load while the others wait, or refresh the value early with a random choice. See [§ 3](#3-old-values-and-the-lease) and [§ 4](#4-refresh-before-it-expires).
</details>

<details><summary>4. The hit ratio falls from 99 % to 95 %. Is that bad?</summary>

For the mean time hardly. For the database it is five times the load. Whether it can carry this decides if you have a problem. See [§ 1](#1-is-a-cache-worth-it).
</details>

<details><summary>5. How does a client learn that its local copy is old?</summary>

With `CLIENT TRACKING` the server remembers which keys the client read, or which prefixes it wants, and sends a message when a key changes. If the connection breaks, the client has to drop its copies. See [§ 6](#6-a-cache-inside-your-program).
</details>

<details><summary>6. One key gets half of the traffic of a cluster. What helps?</summary>

Not more shards, because a key lives on one shard. Keep the value in the programs, or store copies under several names. `HOTKEYS GET` finds the key. See [§ 5](#5-three-more-ways-to-overload-a-database) and [§ 7](#7-find-the-hot-keys).
</details>

<details><summary>7. When would you use write-behind, and what do you risk?</summary>

For very many small writes, such as counters or positions. The cache takes them at once and writes them to the database later. A crash loses what was not written yet. See [§ 2](#2-four-ways-to-fill-it).
</details>
