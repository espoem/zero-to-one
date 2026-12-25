# Module 06 — Pub/Sub, Streams and Queues

Valkey can carry messages between programs in three ways. Pub/Sub forgets a message at once. A list hands it out one time. A stream keeps it until somebody has confirmed the work. This module shows which one fits, and builds a worker that survives crashes and bad messages.

**After this module you can:**

- choose between Pub/Sub, a list and a stream;
- run several workers that share the work and lose nothing;
- take over the work of a dead worker, and put a bad message aside;
- keep a stream short without deleting work that is not done.

**You need:** [Module 05](05-transactions-scripts-and-functions.md).

---

## 1. Three ways

|  | Pub/Sub | List | Stream |
| --- | --- | --- | --- |
| Who gets a message | Everybody who listens now | One reader | One reader of each group |
| Nobody is there | It is gone | It waits | It waits |
| The reader dies | It is gone | It is gone, or see [§ 3](#3-a-queue-with-a-list) | It stays with the group and can be taken over |
| Read old messages again | No | No | Yes |
| Good for | "Reload your settings", chat, live updates | Simple jobs in one program | Jobs that must not be lost, several receivers |

All three live in memory. If the server crashes, messages of the last second or more can be lost, depending on the settings in [Module 09](09-persistence-and-snapshots.md). If no message may ever be lost, or if you want to keep months of them, use a log on disk such as Kafka.

---

## 2. Pub/Sub

```text
SUBSCRIBE news                 in one connection
PUBLISH news "hello"           in another one; the reply is the number of receivers
```

The server passes the message on to all connections that listen at this moment, and keeps nothing. The receiver does not confirm anything. That is **at most once**: a message arrives once or never.

A receiver can miss messages in two ways:

- **Its connection breaks.** The client library connects again on its own, but everything in between is lost.
- **It is too slow.** The messages pile up in the output buffer of the server. When more than 32 MB wait, or more than 8 MB for 60 seconds, the server closes the connection.

So use Pub/Sub as a hint, not as the data itself. "Order 42 has changed" is a good message, because a receiver that missed it finds the right state in the database later.

`PSUBSCRIBE news.*` listens to a pattern. The server compares each message with every pattern, so thousands of patterns are slow.

In a cluster a normal message goes to all nodes. `SPUBLISH` and `SSUBSCRIBE` keep it inside one shard ([Module 11](11-cluster.md)).

---

## 3. A queue with a list

```text
LPUSH jobs a                                add
BRPOP jobs 5                                take, wait up to 5 seconds
```

This is the shortest queue you can build. Its weak point: between taking and finishing, the job exists only in the worker. If the worker dies, the job is lost.

A second list fixes this:

```text
LMOVE jobs working:w1 RIGHT LEFT            take and note in one step; BLMOVE waits
…work…
LREM working:w1 1 a                         done
```

Now somebody has to look for lists of dead workers and move the jobs back. Then you need the time, the number of attempts and so on. A stream has all of that built in.

`BLPOP`, `BLMOVE` and `XREADGROUP … BLOCK` occupy their connection while they wait. Give each waiting worker its own client. On a shared connection every other request would wait with it.

---

## 4. Consumer groups

A stream is a log. Each entry has fields and an ID made from the time in milliseconds and a counter, such as `1798073239889-1`.

```text
XGROUP CREATE orders mail $ MKSTREAM        $ = only new entries, 0 = all
XADD orders * order 42 amount 1990
XREADGROUP GROUP mail w1 COUNT 10 BLOCK 5000 STREAMS orders >
XACK orders mail 1798073239889-1
```

The **group** remembers two things: the last entry that it has handed out, and a list of entries that were handed out but not confirmed. This list is the **pending entries list**, or PEL.

```mermaid
flowchart LR
    A["XADD"] --> S["Stream: 1 2 3 4 5"]
    S -->|"new entries"| G["Group mail<br/>last delivered: 4<br/>pending: 3 (w1), 4 (w2)"]
    G --> W1["Worker w1 has 3"]
    G --> W2["Worker w2 has 4"]
    W1 -->|"XACK 3"| G
    S --> H["Group stats<br/>last delivered: 2"]
```

If w1 dies, entry 3 stays in the list with the name of w1. Nothing happens by itself. Another worker must ask for old entries:

```text
XAUTOCLAIM orders mail w2 60000 0-0 COUNT 10
```

This gives w2 up to ten entries that nobody has touched for 60 seconds. Each time an entry is handed out, its counter goes up. An entry with a high counter is one that nobody can handle.

<!-- algorithm: WORK lib=../examples/lib/06-stream.ts#Stream -->

```text
WORK(stream, group, me)
1  repeat
2      // invariant: every entry is handled, or it is in the stream and
3      //            the group has it as new or as pending
4      for each entry e pending for longer than T do        XAUTOCLAIM
5          make me its owner, attempts[e] ← attempts[e] + 1
6          if attempts[e] > limit then
7              copy e to the dead-letter stream and confirm it, in one transaction
8          else HANDLE(e)
9      for each new entry e do                              XREADGROUP >
10         note me as its owner with attempts[e] = 1
11         HANDLE(e)

HANDLE(e)
1  do the work, and accept that it may have been done before
2  if it succeeded then confirm e                           XACKDEL or XACK
```

**Optimizations:** reading and confirming many entries at once saves round trips; after a crash more entries are repeated. The time _T_ must be longer than the slowest job. If it is too short, a second worker starts a job that the first one still works on. A blocked read makes asking again and again needless.

**At least once.** A worker can finish the work and die before it confirms. Then another one does it again. So the work must be **idempotent**: doing it twice has the same effect as once. Store the ID of the entry together with the effect, or use a key that recognizes the repetition ([Module 07](07-locks-rate-limits-and-idempotency.md)).

The complete worker is [`06-worker.ts`](../examples/lib/06-worker.ts). A [live test](../examples/integration/06-messaging.test.ts) starts it twice, lets a third worker die with ten entries, and adds one entry that always fails. All 39 good entries are handled, and the bad one ends in `jobs:dead`.

The model of the group is in [TypeScript](../examples/lib/06-stream.ts), [Python](../examples/python/lib/stream.py) and [Scala](../examples/scala/lib/ValkeyStream.scala). A [model check](../examples/tla/06-stream.tla.ts) tries all orders of reading, crashing, taking over and confirming.

**Order.** With one worker, entries are handled in order. With several workers, entry 4 can be finished before entry 3. If the order of one customer matters, make several streams and choose one by the customer number, with one worker each.

---

## 5. Keep the stream short

`XACK` does not delete anything. Without cleaning up, a stream grows until the memory is full. There are two ways.

**By length or age.** Simple, but blind:

```text
XADD orders MAXLEN ~ 100000 * order 42
XTRIM orders MINID ~ 1798000000000
```

`~` allows the server to keep a few more, which is much faster. The danger: if the workers stop for some hours, the limit removes entries that nobody has handled. In our live test a limit of 2 and five entries left two.

**By confirmation.** Since 9.2 the server can delete an entry exactly when it is not needed any more:

```text
XACKDEL orders mail ACKED IDS 1 1798073239889-1
```

It confirms, and deletes the entry if **no group** needs it. The reply says what happened: 1 deleted, 2 confirmed but still needed by another group, −1 not pending. `XDELEX … ACKED` does the same without confirming.

Two more modes exist. `KEEPREF`, the default, deletes at once even if other groups have the entry in their list. `DELREF` also removes it from those lists. For work that must not be lost, always write `ACKED`.

A group that nobody uses any more keeps every entry alive with `ACKED`. Remove it with `XGROUP DESTROY`.

---

## 6. What to watch

| Question                              | Command                                            |
| ------------------------------------- | -------------------------------------------------- |
| How many entries wait for this group? | `XINFO GROUPS orders`, field `lag`                 |
| How many are in work?                 | Same command, field `pending`                      |
| Who has them, since when, how often?  | `XPENDING orders mail - + 10`                      |
| How old is the oldest entry?          | `XRANGE orders - + COUNT 1`, the time is in the ID |

Set the alert on the **age** of the oldest entry, not on the number. A thousand entries are nothing if they are one second old.

A consumer that was used once stays in the group. If each start of a worker takes a new name, you collect thousands of names. Use fixed names, or delete the old ones with `XGROUP DELCONSUMER` after their entries are taken over. **Deleting a consumer also deletes its pending entries from the list**, so nobody will get them.

---

## 7. Then vs now

| Then | Now |
| --- | --- |
| `XPENDING`, then `XCLAIM` for each entry | `XAUTOCLAIM` since 6.2 |
| `XACK` and `XDEL`, with a check whether other groups are done | `XACKDEL … ACKED` and `XDELEX` since 9.2 |
| `BRPOPLPUSH` | `BLMOVE` since 6.2 |
| `PUBLISH` to all nodes of a cluster | `SPUBLISH` inside one shard since 7.0 |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The lost refund**

- **Naive assumption / failure mode:** A service sends "refund order 42" over Pub/Sub, and in all tests the payment service receives it.
- **Mechanism and observable signal:** During a release the payment service is away for eight seconds; `PUBLISH` returns 0, nobody looks at the number, and the customer never gets the money.
- **Production practice and trade-off:** Use a stream with a group for work, and Pub/Sub only for hints; the stream needs memory and a worker that confirms.

**Case 2: One bad message stops everything**

- **Naive assumption / failure mode:** A worker repeats a failed entry until it works, because errors "are only temporary".
- **Mechanism and observable signal:** One entry has a broken amount; its counter in `XPENDING` reaches 40,000, the worker spends its time on it, and the age of the oldest entry grows.
- **Production practice and trade-off:** Put an entry aside after a few attempts and raise an alert; somebody must look at the dead letters, or the loss is only better hidden.

**Case 3: The limit that ate the work**

- **Naive assumption / failure mode:** `MAXLEN ~ 10000` keeps a stream small, and normally only 50 entries wait.
- **Mechanism and observable signal:** The workers fail on a Friday evening; on Monday `XAUTOCLAIM` reports entries that are deleted, and 60,000 orders are missing without any error.
- **Production practice and trade-off:** Delete with `ACKED` and limit the memory by an alert on the age; if the workers stay away for days, the memory really fills up.

## Expert and Niche Boundary Cases

- **Two workers, one job — Trigger:** a job takes longer than the idle time of `XAUTOCLAIM`. **Observable signal:** the counter of the entry is 2, and the effect happens twice. **Blast radius:** every slow job, most of all when the system is under load. **Decision/containment rule:** make the idle time several times the slowest job, and make the work idempotent anyway. Proof: [`../examples/06-streams.test.ts`](../examples/06-streams.test.ts) › `"a slow consumer and its successor both handle the entry"`.
- **Pending, but deleted — Trigger:** `MAXLEN` or `XDEL` removes an entry that a worker has not confirmed. **Observable signal:** `XAUTOCLAIM` lists its ID in the third part of the reply and removes it from the list. **Blast radius:** the entry is lost if its worker dies. **Decision/containment rule:** log these IDs as an error, never ignore them. Proof: [`../examples/06-streams.test.ts`](../examples/06-streams.test.ts) › `"trimming removes entries that somebody still has to handle"`.
- **The forgotten group — Trigger:** a group was made for a test and never read. **Observable signal:** `XACKDEL … ACKED` always returns 2, and `XLEN` only grows. **Blast radius:** the memory of the server. **Decision/containment rule:** compare `XINFO GROUPS` with the list of groups you know, and destroy the others. Proof: [`../examples/06-streams.test.ts`](../examples/06-streams.test.ts) › `"an entry is deleted when the last group has confirmed it"`.

## Continuity

- **Previous module:** [Module 05: Transactions, Scripts and Functions](05-transactions-scripts-and-functions.md)
- **Next module:** [Module 07: Locks, Rate Limits and Idempotency](07-locks-rate-limits-and-idempotency.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 6 of the ordered route.
- **Cross-track ownership:** optional reading: [kafka · Module 07](../../kafka/modules/07-share-groups-and-queues.md) shows the same kind of queue on a log that lives on disk.

---

## Interview Drill

<details><summary>1. When is Pub/Sub the right choice?</summary>

When a lost message does no harm: a hint to reload, live updates on a screen. The server keeps nothing, and a receiver that is away or too slow misses messages. See [§ 2](#2-pubsub).
</details>

<details><summary>2. What happens to a job when a worker dies after `BRPOP`? And after `XREADGROUP`?</summary>

After `BRPOP` it is lost, because it left the list. After `XREADGROUP` it is in the pending list of the group, and another worker can take it over with `XAUTOCLAIM`. See [§ 3](#3-a-queue-with-a-list) and [§ 4](#4-consumer-groups).
</details>

<details><summary>3. Why must the work be idempotent, although entries are confirmed?</summary>

A worker can finish and die before the confirmation. Then the entry comes again. Exactly once would need the effect and the confirmation in one step. See [§ 4](#4-consumer-groups).
</details>

<details><summary>4. How do you recognize a message that nobody can handle?</summary>

By its delivery counter. After a few attempts copy it to a second stream and confirm it, both in one transaction, and raise an alert. See [§ 4](#4-consumer-groups).
</details>

<details><summary>5. Compare `MAXLEN` with `XACKDEL … ACKED`.</summary>

`MAXLEN` limits the memory and also deletes entries that are not handled. `ACKED` deletes only what no group needs, and then the memory can grow if a group stops. See [§ 5](#5-keep-the-stream-short).
</details>

<details><summary>6. Two workers read one stream. Are the entries handled in order?</summary>

They are handed out in order, but finished in any order. If the order matters for one customer, give each customer a fixed stream with one worker. See [§ 4](#4-consumer-groups).
</details>

<details><summary>7. Why does each waiting worker need its own client?</summary>

A blocking command holds its connection. On a shared connection all other requests would wait behind it. See [§ 3](#3-a-queue-with-a-list).
</details>
