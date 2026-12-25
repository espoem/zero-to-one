# Module 07 — Locks, Rate Limits and Idempotency

Many servers share one Valkey, so it is a good place to agree on something: who does the work, who has asked too often, and which request was already done. This module builds all three. It also shows where a lock in Valkey is not enough.

**After this module you can:**

- take, extend and release a lock without touching the lock of somebody else;
- protect data against a holder that was asleep;
- choose between a fixed window and GCRA for limiting requests;
- make a payment request safe to repeat, and say which gap remains.

**You need:** [Module 05](05-transactions-scripts-and-functions.md).

---

## 1. A lock

```text
SET lock:report 8f3a… NX PX 30000        OK: you have it. null: somebody else has it
…work…
DELIFEQ lock:report 8f3a…                1: released. 0: it was not yours any more
```

Three details make this correct:

- **`NX`** sets the key only if it is missing. Of twenty clients exactly one wins.
- **`PX`** gives it an end. If the holder dies, the lock frees itself.
- **A value of your own.** Your lock can expire while you work, and somebody else can take it. A plain `DEL` would then delete the lock of the other client. `DELIFEQ` deletes only if the value is still yours.

If the work takes longer, extend the lock before it ends:

```text
SET lock:report 8f3a… IFEQ 8f3a… PX 30000     null: you have lost it, stop working
```

A client that did not get the lock should try again after a random pause. Otherwise all of them come back at the same moment.

---

## 2. The holder that sleeps

A lock with an end has a gap that no command can close:

```mermaid
sequenceDiagram
    participant A as Client A
    participant V as Valkey
    participant B as Client B
    participant D as Data
    A->>V: take the lock (30 s)
    V-->>A: token 1
    Note over A: stands still for 40 s
    Note over V: the lock has expired
    B->>V: take the lock
    V-->>B: token 2
    B->>D: write with token 2
    A->>D: write with token 1
    D-->>A: refused, 1 is lower than 2
```

Client A stood still, for example because of garbage collection or a paused virtual machine. It does not know that time has passed. Checking the lock before writing does not help, because A can also stand still between the check and the write.

The answer is a **fencing token**: a number that grows with every lock. The **data** remembers the highest number and refuses lower ones.

<!-- algorithm: FENCED-WRITE lib=../examples/lib/07-fenced-lock.ts#FencedResource -->

```text
FENCED-WRITE(token, value)
1  // invariant: highest is the largest token that has ever written
2  if token < highest then return REFUSED
3  highest ← token
4  store value
5  return OK
```

**Optimizations:** the check and the write are one condition in the database, `UPDATE … WHERE token <= $1`, so there is no extra round trip and no second lock. It costs one column per protected row. The data must take part: a mail server or a foreign API that knows no token cannot be protected this way.

The function `lock_acquire` in [`coordination.lua`](../examples/functions/coordination.lua) takes the lock and returns the next token in one step. The model exists in [TypeScript](../examples/lib/07-fenced-lock.ts), [Python](../examples/python/lib/fenced_lock.py) and [Scala](../examples/scala/lib/FencedLock.scala). A [model check](../examples/tla/07-fenced-lock.tla.ts) lets both clients sleep at any moment.

---

## 3. How safe is a lock in Valkey?

Ask first what happens if two clients work at the same time.

| Purpose | If it fails | Good enough |
| --- | --- | --- |
| **Save work:** build a report once | It is built twice | One key with `NX` and `PX` |
| **Keep data correct:** change an account | Money is wrong | A lock is only a help. The database must check: a token, a unique key, or its own transaction |

Two more events can give the lock to two clients:

- **Failover.** Replication is asynchronous. If the primary dies right after `SET`, the new primary may not know the lock ([Module 10](10-replication-and-sentinel.md)). The counter of the tokens can also go back.
- **A clock that jumps.** Expiry uses the clock of the server. If somebody moves it forward, locks end early.

**Redlock** asks several independent servers, usually five, and needs a majority. A single failed server then does no harm. It does not solve the sleeping holder, and it needs clocks that run at about the same speed. If the data must be correct, you need a token either way. So for most teams Redlock costs five servers and leaves the main gap open. If you need a lock that survives failures by design, use a system with consensus such as etcd or ZooKeeper, and keep the token.

---

## 4. Rate limits

### Fixed window

Since 9.2 one command is enough:

```text
INCREX limit:ada EX 60 ENX UBOUND 100
```

It adds 1, but not above 100. `ENX` sets the end only for a new key, so later requests do not move the window. The reply holds the value and what was added:

- `[37, 1]`: allowed;
- `[100, 0]`: refused.

The weak point is the border between two windows. With a limit of 10 per minute, somebody can send 9 requests in the last second of one window and 10 in the first second of the next. That is 19 within about one second. For a daily quota this does not matter. For protecting a slow service it does.

### GCRA

The generic cell rate algorithm spreads requests evenly and still allows a short burst. It stores one number per caller: the time at which the caller would have "paid off" all requests so far.

<!-- algorithm: GCRA lib=../examples/lib/07-rate-limits.ts#Gcra -->

```text
GCRA(caller, interval, burst, now)
1  // arrival[caller] = 0 for a new caller
2  next ← max(arrival[caller], now) + interval
3  allowedAt ← next − interval · burst
4  // invariant: in any time span d, at most burst + ⌊d / interval⌋ requests are allowed
5  if now < allowedAt then
6      return REFUSED, wait allowedAt − now
7  arrival[caller] ← next, forget it when next has passed
8  return ALLOWED
```

**Optimizations:** one number replaces a list of all request times, so the memory per caller is fixed. An idle caller needs no memory at all, because the key expires. The reply contains the exact time to wait, so a good client does not have to guess. The price: reading, deciding and writing need a script or function, which costs more than one `INCREX`.

With `interval` 200 ms and `burst` 3, three requests pass at once, then one every 200 ms. The function `gcra_request` uses the clock of the server. If each web server used its own clock, a clock that is two seconds ahead would refuse or allow the wrong requests.

Both limiters exist in [TypeScript](../examples/lib/07-rate-limits.ts), [Python](../examples/python/lib/rate_limits.py) and [Scala](../examples/scala/lib/RateLimits.scala). A property test checks the invariant in line 4.

### Which one, and what if Valkey is away?

|               | Fixed window          | GCRA                       |
| ------------- | --------------------- | -------------------------- |
| Meaning       | "1,000 per day"       | "5 per second, 20 at once" |
| At the border | Up to twice the limit | No jump                    |
| Tool          | One command           | Function                   |

Answer a refused request with status 429 and the header `Retry-After`. Decide before the first failure what happens when Valkey does not answer. Letting everybody through keeps the shop open. Refusing everybody protects a login page. Both can be right, but not by accident.

---

## 5. Do it once

A customer clicks "Pay", the connection breaks, and the app sends the request again. Was the money taken? The server cannot know unless both requests carry the same **idempotency key**, which the app creates once per click.

```mermaid
flowchart TD
    R["Request with key k"] --> S{"SET k in-work NX GET PX 30000"}
    S -->|"null: k is new"| W["Do the work"]
    W --> D["SET k answer IFEQ in-work EX 86400"]
    D --> A["Send the answer"]
    S -->|"in work"| C["409: try again later"]
    S -->|"has an answer"| O["Send the stored answer"]
    S -->|"other content"| E["422: key used for something else"]
```

The code is [`07-once.ts`](../examples/lib/07-once.ts). Note four decisions:

- **`NX GET`** claims the key, or returns what is there, in one step.
- **"In work" has a short end.** If the server dies, the key becomes free after 30 seconds.
- **`IFEQ`** stores the answer only if the claim is still ours.
- **A fingerprint** of the content is stored too. The same key with another amount is a bug in the client, and it must not get the old answer.

**The gap that remains.** The server takes the money, and the answer is never stored, because the server dies or the write to Valkey fails. After 30 seconds a repetition takes the money again. The code also frees the key at once when the work throws. A timeout of the payment provider does not say that no money was taken. Valkey and the payment are two systems, and no command covers both. Two ways to close the gap:

- Pass the key on to the payment provider, if it accepts one. Most do.
- If the effect is in your own database, store the key **there**, in the same transaction, with a unique index. Then Valkey is only a fast first check.

---

## 6. Then vs now

| Then | Now |
| --- | --- |
| `SETNX`, then `EXPIRE`; a crash in between left a lock for ever | `SET … NX PX` in one step, since 2.6.12 |
| Lua to compare and delete | `DELIFEQ` since 9.0, or `DELEX … IFEQ` since 9.2 |
| Lua to compare and extend | `SET … IFEQ … PX` since 8.1 |
| `INCR` and `EXPIRE` in a script for a rate limit | `INCREX … ENX UBOUND` since 9.2 |

A program that must also run on older servers keeps the Lua versions. Both kinds can share the same keys, because only the commands differ, not the data.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The lock that freed the wrong lock**

- **Naive assumption / failure mode:** A job takes a lock for 10 seconds and ends with `DEL lock`. It normally needs two seconds.
- **Mechanism and observable signal:** One day the database is slow and the job needs 12 seconds; it deletes the lock of the second job, a third one starts while the second still runs, and the logs show two jobs at once again and again.
- **Production practice and trade-off:** Use a value of your own with `DELIFEQ`, extend while working, and stop when extending fails; the job needs a second task that watches the time.

**Case 2: The limiter that locked out everybody**

- **Naive assumption / failure mode:** A script sends `INCR` and then `EXPIRE` as two commands.
- **Mechanism and observable signal:** The process is killed between them; the key has no end, `TTL` shows −1, and this customer gets 429 for ever.
- **Production practice and trade-off:** Use `INCREX … EX … ENX`, which sets both or nothing; it needs server version 9.2.

**Case 3: Paid twice**

- **Naive assumption / failure mode:** Each request to `/pay` creates its own idempotency key on the server.
- **Mechanism and observable signal:** The repeated request gets a new key, so nothing is recognized; the bank statement shows two payments with two keys within three seconds.
- **Production practice and trade-off:** The app creates the key when the page opens and sends the same key with each attempt; it has to keep the key until it knows the result.

## Expert and Niche Boundary Cases

- **The late writer — Trigger:** a holder stands still longer than its lock lives, then writes. **Observable signal:** a token that is lower than the stored one; without tokens only wrong data. **Blast radius:** the work of the present holder is overwritten. **Decision/containment rule:** the data refuses lower tokens; checking the lock before writing is not enough. Proof: [`../examples/07-coordination.test.ts`](../examples/07-coordination.test.ts) › `"a holder that was asleep cannot overwrite its successor"`.
- **Two windows, one second — Trigger:** a client sends its requests around the border of a fixed window. **Observable signal:** almost twice the limit in one second, while each window looks fine. **Blast radius:** the service behind the limiter. **Decision/containment rule:** use GCRA where the load at one moment matters. Proof: [`../examples/07-coordination.test.ts`](../examples/07-coordination.test.ts) › `"a fixed window lets twice the limit through at its border"`.
- **Tokens go backwards — Trigger:** a failover loses the last writes, and the counter of the tokens with them. **Observable signal:** a new holder gets a token that was already used, and the data refuses or mixes writes. **Blast radius:** the protected data, until the counter has caught up. **Decision/containment rule:** if the data must be right, take the token from the database that holds the data. Proof: non-executable — it needs a failover at the right moment; Module 10 shows how writes are lost.

## Continuity

- **Previous module:** [Module 06: Pub/Sub, Streams and Queues](06-pubsub-streams-and-queues.md)
- **Next module:** [Module 08: JSON, Bloom Filters and Search](08-json-bloom-filters-and-search.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 7 of the ordered route.
- **Cross-track ownership:** optional reading: [distributed-systems · Module 03](../../../architecture/distributed-systems/modules/03-time-clocks-and-ordering.md#6-distributed-leases-gc-pauses-and-fencing-tokens) explains clocks and leases in general.

---

## Interview Drill

<details><summary>1. Why does a lock need a value of its own?</summary>

The lock can expire and go to somebody else while you still work. With `DELIFEQ` you delete it only if it is still yours. See [§ 1](#1-a-lock).
</details>

<details><summary>2. You check that you still hold the lock and then write. Is that safe?</summary>

No. The process can stand still between the check and the write. The data itself must refuse an old token. See [§ 2](#2-the-holder-that-sleeps).
</details>

<details><summary>3. When is a lock in Valkey good enough?</summary>

When a double run only wastes work. If data becomes wrong, the database must check with a token, a unique key or its own transaction. See [§ 3](#3-how-safe-is-a-lock-in-valkey).
</details>

<details><summary>4. What does Redlock add, and what does it not solve?</summary>

It survives the loss of single servers, because a majority must agree. It does not solve the holder that stands still, and it depends on clocks that run at about the same speed. See [§ 3](#3-how-safe-is-a-lock-in-valkey).
</details>

<details><summary>5. Compare a fixed window with GCRA.</summary>

The window is one command and easy to explain, but lets almost twice the limit through at its border. GCRA has no jump, tells the time to wait, and needs a function. See [§ 4](#4-rate-limits).
</details>

<details><summary>6. How do you make a payment request safe to repeat?</summary>

The client sends the same key with every attempt. The server claims it with `NX GET`, does the work and stores the answer. The key also goes to the provider or into the same database transaction. See [§ 5](#5-do-it-once).
</details>

<details><summary>7. Valkey is down. What does your rate limiter do?</summary>

That is a decision for each route, made in advance: let requests through to stay open, or refuse them to protect something like a login. See [§ 4](#which-one-and-what-if-valkey-is-away).
</details>
