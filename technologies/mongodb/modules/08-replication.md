# Module 08 — Replication

A replica set is a group of servers with the same data. One of them takes the writes. If it fails, the others choose a new one within seconds. This module explains how they agree, which writes can be lost, and what a program must do during the change.

**After this module you can:**

- plan a replica set and say how many failures it survives;
- explain when a write is safe, and prove it;
- read from other servers without surprises;
- calculate how long a server may be away;
- see and explain a rollback.

**You need:** [Module 07](07-transactions-and-guarantees.md), sections 4 and 5.

---

## 1. The members

```mermaid
flowchart LR
    A["Program with a driver"] -->|"all writes"| P["Primary"]
    A -.->|"some reads, if you want"| S1["Secondary"]
    P -->|"log of changes"| S1
    P -->|"log of changes"| S2["Secondary"]
    S1 <-.->|"heartbeat every 2 s"| S2
```

| Member     | Has data     | Votes      | Becomes primary | Use                       |
| ---------- | ------------ | ---------- | --------------- | ------------------------- |
| Primary    | Yes          | Yes        | –               | Takes all writes          |
| Secondary  | Yes          | Yes        | Yes             | Copies the changes        |
| Priority 0 | Yes          | Yes        | No              | A server far away         |
| Hidden     | Yes          | Possible   | No              | Backups, reports          |
| Delayed    | Yes, but old | Better not | No              | Help after a wrong delete |
| Arbiter    | No           | Yes        | No              | An additional vote only   |

**Three members with data are the standard.** A set needs more than half of its votes to choose a primary.

| Votes | Needed | May fail |
| ----- | ------ | -------- |
| 3     | 2      | 1        |
| 4     | 3      | 1        |
| 5     | 3      | 2        |

The fourth member does not make the set safer. At most 7 members can vote, and at most 50 can exist.

**Two buildings are not enough.** If the building with two of three members fails, the last member cannot become primary. Use three places. The third one can be small.

**Avoid arbiters.** With two data servers and an arbiter, one failure leaves only one copy, and `majority` writes wait.

---

## 2. The log

The primary writes every change into the **oplog**, the collection `local.oplog.rs`. The other members copy the entries and apply them in order.

An entry contains the result and not the command. `$inc: { n: 2 }` is stored as "`n` is 7". So an entry can be applied twice without damage. An `updateMany` over a million documents creates a million changes in the log.

**The log has a fixed size**: by default 5 % of the free disk, at least 990 MB and at most 50 GB. The oldest entries are removed. The time between the oldest and the newest entry is the **oplog window**.

```javascript
rs.printReplicationInfo();
// log length start to end: '172800secs (48hrs)'
```

A member that was away longer than the window cannot continue. It must copy all data again (**initial sync**). For large data this takes hours or days. So the window must be longer than your longest repair, including a weekend.

Change the size while the server runs with `replSetResizeOplog`. With `minRetentionHours` you can also require a time; the log then grows beyond its size if needed.

---

## 3. Elections

Each member sends a heartbeat every 2 seconds. If a secondary has not heard from a primary for 10 seconds, it asks for votes. A new primary normally exists after about 12 seconds. With a planned change (`rs.stepDown()`) it takes much less.

Each election has a number, the **term**. Two rules make the election safe:

1. A member votes only once in a term.
2. A member votes only for a candidate whose log is at least as new as its own.

<!-- algorithm: ELECT lib=../examples/lib/08-replica-set.ts#ReplicaSet -->

```text
ELECT(candidate, reachable)
1   next = candidate.term + 1
2   votes = 1                                   // its own
3   for each member in reachable
4       // invariant: a member votes at most once in a term
5       if member.term < next and member.log is not newer than candidate.log
6           member.term = next
7           votes = votes + 1
8   candidate.term = next
9   if votes > number of all members / 2
10      candidate becomes primary

CONFIRMED(primary)
1   for index = LENGTH(primary.log) downto 1
2       holders = members with the term of the primary that have its write at index
3       // invariant: a write that was confirmed once is on more than half of the members
4       if primary.log[index] is from its own term and |holders| > number of members / 2
5           return index                        // everything up to here is safe
6   return 0
```

**Optimizations:** A real member first asks "would you vote for me?" without raising the term, so a member with a bad connection does not disturb a healthy primary. A new primary first copies missing writes from the others. Members can copy from any member that is further, not only from the primary; this saves traffic between buildings, and the data arrives a little later.

**Why a confirmed write survives.** It is on more than half of the members. A new primary needs the votes of more than half. So at least one voter has the write, and it refuses a candidate without it.

Implementation: [TypeScript](../examples/lib/08-replica-set.ts), [Python](../examples/python/lib/replica_set.py) and [Scala](../examples/scala/lib/ReplicaSet.scala). A [model](../examples/tla/08-replica-set.tla.ts) tries all orders with three members, three terms and two writes: confirmed writes stay, and no term has two primaries. The general theory is in the optional reading below.

**Priority.** A member with a higher priority takes over when it is ready. In the test set the first member has priority 2, so it becomes primary again after each failure. In production this means a second short break. Give all members the same priority unless you have a reason.

---

## 4. Writes that disappear

A write with `w: 1` can be confirmed although only the primary has it. If this primary fails, the others go on without the write. When the old primary returns, it finds that its log is different. It removes its own additional writes. This is a **rollback**.

```mermaid
sequenceDiagram
    participant A as Member A
    participant B as Member B
    participant C as Member C
    Note over A: primary, term 1
    A->>A: write X with w 1, answer: ok
    Note over A: crash
    B->>C: vote for me, term 2
    C-->>B: yes
    B->>C: write Y
    Note over A: returns
    B->>A: the log of term 2
    Note over A: removes X, takes Y
```

The removed documents are stored as files in the `rollback` directory of the member. Nobody reads them unless you look. The [live test](../examples/integration/08-replication.test.ts) kills a primary and finds the lost document there.

**With `w: 'majority'` this does not happen** to a confirmed write.

A secondary confirms a `majority` write as soon as the entry is safely in its log (since 8.0). It may apply it a moment later. So a read from a secondary directly after a confirmed write can still show the old value. A causally consistent session waits for it ([Module 07](07-transactions-and-guarantees.md#6-read-your-own-writes)).

---

## 5. Read from other members

| Read preference      | Reads from                            |
| -------------------- | ------------------------------------- |
| `primary` (default)  | Only the primary                      |
| `primaryPreferred`   | The primary, otherwise a secondary    |
| `secondary`          | Only secondaries                      |
| `secondaryPreferred` | A secondary, otherwise the primary    |
| `nearest`            | Any member with a short response time |

**Good reasons:** reports that must not disturb the shop; users in another part of the world; reading during an election.

**A bad reason:** "the primary is slow". Every member must apply all writes, so secondaries are busy too. And if you need both secondaries for the load, you cannot lose one of them.

**Old data.** A secondary is usually some milliseconds behind, but it can be minutes. `maxStalenessSeconds` excludes members that are too far behind. The smallest allowed value is 90 seconds.

**Tags** select members by a role: `{ use: 'reports' }` in the configuration of the member, and the same tag in the read preference.

---

## 6. What the program must do

The driver knows all members. Give it several addresses and the name of the set:

```text
mongodb://db1.example.com,db2.example.com,db3.example.com/?replicaSet=rs0
```

During an election

- the driver repeats a single write once by itself ([Module 02](02-reading-and-writing.md#5-when-the-connection-breaks));
- it waits up to 30 seconds for a new primary (`serverSelectionTimeoutMS`);
- `updateMany` and `deleteMany` are not repeated. Your program must do this.

**Test it.** Run `rs.stepDown()` in your test system while the program works. In the live test a program increases a counter during the change. In the end the number is exactly right.

---

## 7. When a secondary falls behind

```javascript
rs.printSecondaryReplicationInfo(); // how far each member is behind
```

| Cause                                     | Sign                                            |
| ----------------------------------------- | ----------------------------------------------- |
| Slow disk or small cache on the secondary | Log lines `applied op: … took … ms`             |
| A large `updateMany` or `deleteMany`      | The delay grows during the job                  |
| Slow network                              | The other members in the same place are current |
| An index is missing only there            | One collection is slow                          |

**Flow control** slows down the writes of the primary if the majority falls behind. Then writes are slow although the primary itself is not busy. The cause is on another server.

Divide large changes into parts of some thousand documents, with `w: 'majority'` for each part. The secondaries then set the speed.

---

## 8. Change the set

Add or remove one voting member at a time with `rs.reconfig()`. A new member first copies all data. Give it no vote until it is ready.

**Maintenance without a break:** stop a secondary, work on it, start it, wait until it is current. Repeat this with the next one. At the end use `rs.stepDown()` and work on the old primary.

`rs.reconfig(…, { force: true })` is for the case that the majority is lost forever. It can undo confirmed writes. If the other members come back, there may be two versions of the data.

---

## 9. Then vs now

| Then | Now |
| --- | --- |
| Default `w: 1`; a failure could remove confirmed writes | Default `w: 'majority'` since 5.0 |
| `majority` waited until the members had applied the write | It waits until the write is in their logs, since 8.0 |
| Several arbiters possible | One at most by default, since 5.3 |
| A long rollback limited to 300 MB | No size limit by default since 4.0; a limit of 24 hours |
| The phase of an initial sync only in the server log | In `replSetGetStatus.initialSyncStatus.phase` since 9.0 |

**Pitfall when you mix both.** Since 8.0 a `majority` write is confirmed earlier. Programs that read from a secondary directly after the write see old data more often. This was never guaranteed without a session, but it often worked.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The weekend that needed a full copy**

- **Naive assumption / failure mode:** A secondary fails on Friday evening; two members are left, so the repair can wait until Monday.
- **Mechanism and observable signal:** A nightly job writes much, and the oplog window is only 30 hours; on Monday the member reports that it is too stale, and copying 4 TB takes two days.
- **Production practice and trade-off:** Measure the window at the busiest time, require 72 hours with `minRetentionHours`, and warn when it is shorter; the log then needs more disk.

**Case 2: Orders that nobody can find**

- **Naive assumption / failure mode:** The connection string has contained `w=1` for years, because it is fast and there was never a problem.
- **Mechanism and observable signal:** After a hardware failure 40 customers have a confirmation mail for orders that do not exist; there are files in the `rollback` directory.
- **Production practice and trade-off:** Use `majority` for everything that you promise to a customer; each write waits some milliseconds for a second server.

## Expert and Niche Boundary Cases

- **Two primaries for a moment — Trigger:** the primary loses the connection to the others but not to some clients. **Observable signal:** two members say that they are primary; writes with `w: 1` succeed on both. **Blast radius:** all writes on the old one are undone later. **Decision/containment rule:** `majority` writes can succeed on one side only. Proof: [`../examples/08-replica-set.test.ts`](../examples/08-replica-set.test.ts) › `"an old primary accepts writes for a while but cannot confirm them"`.
- **Old writes need a new one — Trigger:** a primary takes over with writes of an earlier term that were not confirmed. **Observable signal:** they are on most members and still not confirmed. **Blast radius:** `majority` reads show old data for a moment. **Decision/containment rule:** the server writes an empty entry at the start of each term; you do not have to do anything, but you see it in the log. Proof: [`../examples/08-replica-set.test.ts`](../examples/08-replica-set.test.ts) › `"a new primary confirms old writes only together with a new one"`.
- **Even number of members — Trigger:** a fourth member is added "for more safety". **Observable signal:** two failures still stop all writes. **Blast radius:** the set costs more and survives the same. **Decision/containment rule:** add two, or give the fourth no vote. Proof: [`../examples/08-replica-set.test.ts`](../examples/08-replica-set.test.ts) › `"half of the members are not enough"`.
- **Delayed member with a vote — Trigger:** a member with a delay of one hour can vote, and another member fails. **Observable signal:** `majority` writes wait up to one hour, and the cache fills. **Blast radius:** the whole set. **Decision/containment rule:** delayed members are hidden, with priority 0 and without a vote. Proof: non-executable — the effect needs a long delay; the manual describes it for delayed members.

## Continuity

- **Previous module:** [Module 07: Transactions and Guarantees](07-transactions-and-guarantees.md)
- **Next module:** [Module 09: Sharding](09-sharding.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 8 of the ordered route.
- **Cross-track ownership:** optional reading: [data-systems · Module 07](../../../architecture/data-systems/modules/07-replication-mechanics-and-consensus.md) explains replication and consensus in general.

---

## Interview Drill

<details><summary>1. How many failures do three, four and five members survive?</summary>

One, one and two. The set needs more than half of the votes. See [§ 1](#1-the-members).
</details>

<details><summary>2. Why does a confirmed <code>majority</code> write survive a failure?</summary>

It is on more than half of the members, and a new primary needs votes from more than half. At least one voter has the write and refuses a candidate without it. See [§ 3](#3-elections).
</details>

<details><summary>3. What is a rollback?</summary>

A returning primary removes writes that no majority had. They are stored in files, and the program does not hear about it. See [§ 4](#4-writes-that-disappear).
</details>

<details><summary>4. What happens when a member was away longer than the oplog window?</summary>

It cannot continue, because entries are missing. It must copy all data again. See [§ 2](#2-the-log).
</details>

<details><summary>5. Why is the result and not the command stored in the oplog?</summary>

So that an entry can be applied twice. "Set to 7" can be repeated, "add 2" cannot. See [§ 2](#2-the-log).
</details>

<details><summary>6. When do you read from a secondary?</summary>

For reports, for users far away, or to stay readable during an election, if old data is acceptable. It is not a way to get more capacity. See [§ 5](#5-read-from-other-members).
</details>

<details><summary>7. What must a program do during an election?</summary>

Little for single writes: the driver waits and repeats once. The program itself must repeat `updateMany` and handle errors after 30 seconds. See [§ 6](#6-what-the-program-must-do).
</details>

<details><summary>8. Writes are slow, but the primary has nothing to do. What do you check?</summary>

The delay of the secondaries. Flow control slows down the primary if the majority falls behind, and `majority` writes wait as soon as a majority is not possible without a slow member. See [§ 7](#7-when-a-secondary-falls-behind).
</details>
