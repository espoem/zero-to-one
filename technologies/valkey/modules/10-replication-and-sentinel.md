# Module 10 — Replication and Sentinel

A second server with the same data protects you when the first one dies. This module shows how a copy stays up to date, which confirmed writes can still be lost, and how Sentinel replaces a dead primary without a person.

**After this module you can:**

- explain when a replica needs a full copy and when only the missing part;
- say how many confirmed writes a failover can lose, and make the window smaller;
- set up Sentinel so that two halves of a broken network do not both write;
- write a client that finds the new primary.

**You need:** [Module 09](09-persistence-and-snapshots.md). The live tests use the service `sentinel` in `docker-compose.yml`: one primary, two replicas and three Sentinels.

---

## 1. One writes, the others copy

```text
REPLICAOF 10.0.0.1 6379        on the replica
REPLICAOF NO ONE               becomes a primary again and keeps its data
```

The **primary** accepts writes. It sends every change to its **replicas**. A replica answers only reads and refuses writes with `READONLY`.

Replication is **asynchronous**: the primary answers the client first and sends the change to the replicas at almost the same time. It does not wait for them. That keeps it fast, and it has two results:

- A replica can be a little behind. If you write to the primary and read from a replica at once, you may see the old value.
- If the primary dies right after its answer, the write can be lost.

Replicas do not delete expired keys on their own. They wait for the command from the primary, but do not show expired keys to readers.

---

## 2. How a replica catches up

Every primary has a **replication ID**, which names one history of the data, and an **offset**, which counts the bytes it has sent. Two servers with the same ID and the same offset have the same data.

After a lost connection the replica says: "I have ID X up to offset 5,000." The primary keeps the last changes in a **backlog**, 10 MB by default:

<!-- algorithm: CATCH-UP lib=../examples/lib/10-replication.ts#ReplicatedLog -->

```text
CATCH-UP(replica, primary)
1  known ← replica.id = primary.id and replica.offset ≤ primary.offset
2        or replica.id = primary.previousId and replica.offset ≤ primary.previousUntil
3  if known and primary.offset − replica.offset ≤ length of the backlog then
4      send only the changes after replica.offset                 PARTIAL
5  else send a snapshot, and then the changes since its start     FULL
6  replica.id ← primary.id
7  // invariant: now replica.data = primary.data

PROMOTE(replica)
1  previousId ← id; previousUntil ← offset
2  id ← a new random ID
```

**Optimizations:** the backlog turns a copy of all data into some kilobytes after a short break. The old ID saves a full copy for the other replicas after a failover. The price is a fixed piece of memory. Choose it by the longest break you expect: at 5 MB of writes per second and a break of 60 seconds you need 300 MB, not 10.

**Why does a promoted replica need a new ID?** The old primary may still live and accept writes on the other side of a broken network. Then both have different data at the same offset. With the same ID nobody would notice. A [model check](../examples/tla/10-replication.tla.ts) finds exactly this if the ID stays.

The model is in [TypeScript](../examples/lib/10-replication.ts), [Python](../examples/python/lib/replication.py) and [Scala](../examples/scala/lib/Replication.scala).

A **full copy** is expensive: a snapshot on the primary, all data over the network, and the replica throws its old data away. If this happens again and again, the backlog or the output buffer for replicas is too small. Look at `sync_full` in `INFO stats`.

---

## 3. Which writes can be lost?

```mermaid
sequenceDiagram
    participant C as Client
    participant P as Primary
    participant R as Replica
    C->>P: SET order paid
    P-->>C: OK
    Note over P,R: the network breaks before the change arrives
    Note over P: the primary dies
    Note over R: becomes the new primary
    C->>R: GET order
    R-->>C: null
```

Our live test does exactly this: the client gets its `OK`, and after the failover the key is missing. Two tools make the window smaller. Neither closes it.

| Tool | Effect | Cost |
| --- | --- | --- |
| `WAIT 1 100` after an important write | Tells how many replicas have it. **0 does not undo the write** | One round trip to a replica |
| `min-replicas-to-write 1` with `min-replicas-max-lag 10` | The primary refuses writes if no replica has reported in the last 10 seconds | If the replicas are away, you cannot write |

The second one matters when the network splits. A primary that is cut off from all replicas stops accepting writes after ten seconds. Without it, clients on its side go on writing, and all of that is thrown away when the network comes back.

If no confirmed write may ever be lost, asynchronous replication is the wrong tool. Then keep the truth in a database that waits for its copies.

### The empty primary

This mistake deletes all copies at once:

1. The primary runs without persistence.
2. It crashes, and a service manager starts it again within a second.
3. It is empty. The replicas connect and copy the empty state.

Turn on persistence on the primary, or do not let it start again by itself. Sentinel does not help here, because it may not even notice such a short break.

---

## 4. Sentinel

**Sentinel** is a separate process that watches the servers. You need at least three of them, on different machines.

```text
sentinel monitor shop 10.0.0.1 6379 2
sentinel down-after-milliseconds shop 5000
sentinel failover-timeout shop 60000
```

1. A Sentinel gets no answer for 5 seconds. For this Sentinel the primary is **subjectively down**.
2. It asks the others. If two agree, which is the number in the first line, the primary is **objectively down**. This number is the **quorum**.
3. One Sentinel asks for votes and needs the **majority of all** Sentinels. Each one votes only once per round.
4. The winner chooses a replica: first by `replica-priority`, then the one with the most data.
5. This replica becomes the primary, and the others copy from it. If the old primary comes back, it becomes a replica and loses what only it had.

**Quorum and majority are different things.** With five Sentinels and quorum 2, two of them can start the process, but three must agree to carry it out. So a minority that is cut off can never promote anybody.

**Two Sentinels are not enough.** If the machine with the primary and one Sentinel dies, one of two is left. That is not a majority, and nothing happens.

In our live test, with one second for detection, the new primary is ready about 2.5 seconds after the old one was killed.

**Planned work.** Before an update of the primary, let `SENTINEL FAILOVER shop COORDINATED` move the role, since 9.0. The primary pauses its clients and waits until the replica has everything. So nothing is lost.

---

## 5. The client

The address of the primary changes. A client must ask Sentinel for it:

```text
SENTINEL GET-PRIMARY-ADDR-BY-NAME shop        1) 10.0.0.2   2) 6379
```

Then it connects and asks this server with `ROLE` whether it really is a primary. For a short time a Sentinel can still give the old address.

**Check your library before you choose Sentinel.** GLIDE, the library of this track, does not know Sentinel. It takes a list of all servers and finds the primary itself when it connects, and it refuses to connect to a replica alone. Our small [`findPrimary`](../examples/lib/10-sentinel.ts) shows the whole protocol for a client without support.

During a failover every request fails for some seconds. Plan for this: repeat with a growing pause, and repeat only what is safe to do twice ([Module 07](07-locks-rate-limits-and-idempotency.md#5-do-it-once)).

**Containers and NAT.** Sentinel tells others the addresses that it sees itself. Inside a container this is often an address that nobody outside can reach. Set `replica-announce-ip` and `sentinel announce-ip`, or use fixed names with `sentinel resolve-hostnames yes` and `sentinel announce-hostnames yes`.

---

## 6. Reading from replicas

This helps if one server cannot answer all reads. Three rules:

- Read only what may be a little old: a product page yes, the balance after a payment no.
- Set `replica-serve-stale-data no`, if a replica without a primary should rather report an error than give old data.
- Count again whether you really need it. If one server dies, the rest must carry the full load.

More replicas do not make **writing** faster. Each write goes to all of them. For more writes or more data than one server can hold, you need a cluster ([Module 11](11-cluster.md)).

| You need | Choose |
| --- | --- |
| One server is big enough, a pause of a minute is fine | One primary, one replica, a person who switches |
| One server is big enough, it must go on by itself | Sentinel, or the managed service of your cloud |
| More data or more writes than one server can take | Cluster. It has its own failover and needs no Sentinel |

---

## 7. Then vs now

| Then | Now |
| --- | --- |
| `SLAVEOF`, `master` | `REPLICAOF`, `primary`; the replies of `INFO` and `ROLE` still use the old words |
| The primary kept all changes during a full copy | The replica keeps them on a second connection, `dual-channel-replication-enabled yes`, since 8.0 |
| A planned failover with Sentinel was like a crash | `SENTINEL FAILOVER … COORDINATED` since 9.0 |
| A full copy always needed `fork()` | Forkless since 9.2, if it is turned on ([Module 09](09-persistence-and-snapshots.md#without-a-copy-since-92)) |

A replica can be newer than its primary. An older replica works only while no key needs a feature that it does not know ([Module 12](12-operations-security-and-migration.md)). So update the replicas first, then switch, then update the old primary.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The endless full copy**

- **Naive assumption / failure mode:** A team adds a replica to a server with 40 GB and many writes, with default settings.
- **Mechanism and observable signal:** During the copy more changes pile up than the output buffer for replicas allows; the primary closes the connection, the replica starts again, and `sync_full` goes up every few minutes.
- **Production practice and trade-off:** Raise `repl-backlog-size` and the limit for replicas, or turn on the second channel, and add replicas at quiet hours; the memory for this must be free.

**Case 2: Two primaries**

- **Naive assumption / failure mode:** The network between two data centres breaks, and Sentinel promotes a replica on the side with the majority. "So everything is fine."
- **Mechanism and observable signal:** Clients on the other side go on writing to the old primary for 20 minutes; when the network is back, it becomes a replica, and all these orders are gone.
- **Production practice and trade-off:** Set `min-replicas-to-write 1`, so that the lonely primary stops; clients on that side then get errors, which is the honest answer.

**Case 3: The order that was not there**

- **Naive assumption / failure mode:** To spread the load, a shop reads everything from replicas.
- **Mechanism and observable signal:** After "Buy" the next page asks a replica that is 80 ms behind, and shows "no orders"; customers buy a second time.
- **Production practice and trade-off:** After a write read from the primary for some seconds, for this user only; the program must remember who has just written.

## Expert and Niche Boundary Cases

- **More data than the new primary — Trigger:** the old primary comes back with writes that were never sent. **Observable signal:** its offset is higher than the one at which the histories split, and it needs a full copy. **Blast radius:** its additional writes are gone for good. **Decision/containment rule:** if they matter, save its file before it joins. Proof: [`../examples/10-replication.test.ts`](../examples/10-replication.test.ts) › `"a failover loses writes that the replica has not received"`.
- **The other replicas after a failover — Trigger:** three replicas, one becomes primary. **Observable signal:** `sync_partial_ok` goes up on the new primary, not `sync_full`. **Blast radius:** without the second ID, all others would copy everything at the worst moment. **Decision/containment rule:** if you see full copies after a failover, the backlog is too small. Proof: [`../examples/10-replication.test.ts`](../examples/10-replication.test.ts) › `"after a failover the other replicas do not need a full copy"`.
- **A replica that is only frozen — Trigger:** a replica stands still while the connection stays open. **Observable signal:** the primary counts it as connected, and `WAIT` returns 0. **Blast radius:** alerts on the number of connected replicas stay quiet. **Decision/containment rule:** alert on the `lag` of each replica in `INFO replication`. Proof: non-executable — the live test of this module freezes two replicas with a signal and shows it.

## Continuity

- **Previous module:** [Module 09: Persistence and Snapshots](09-persistence-and-snapshots.md)
- **Next module:** [Module 11: Cluster](11-cluster.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 10 of the ordered route.
- **Cross-track ownership:** optional reading: [data-systems · Module 07](../../../architecture/data-systems/modules/07-replication-mechanics-and-consensus.md) compares ways of replication.

---

## Interview Drill

<details><summary>1. The client got `OK`. Can the write still be lost?</summary>

Yes. The primary answers before the replicas have the change. If it dies then, the new primary does not know the write. See [§ 3](#3-which-writes-can-be-lost).
</details>

<details><summary>2. What does `WAIT 1 100` guarantee?</summary>

If it returns 1 or more, a replica has received the write. If it returns 0, the write is still there on the primary, but unprotected. It is not a transaction over two servers. See [§ 3](#3-which-writes-can-be-lost).
</details>

<details><summary>3. When does a replica need a full copy?</summary>

When the primary does not know its history, when it has more data than the history allows, or when the missing part is no longer in the backlog. See [§ 2](#2-how-a-replica-catches-up).
</details>

<details><summary>4. Why does a promoted replica get a new replication ID?</summary>

The old primary may still accept writes. The same ID and offset would then name different data. See [§ 2](#2-how-a-replica-catches-up).
</details>

<details><summary>5. What is the difference between quorum and majority in Sentinel?</summary>

The quorum is how many must agree that the primary is down. The majority of all Sentinels must agree to the failover. So a minority can never promote a server. See [§ 4](#4-sentinel).
</details>

<details><summary>6. A primary without persistence starts again after a crash. What happens to the replicas?</summary>

They copy its empty state and lose everything. Turn on persistence or stop the automatic start. See [§ 3](#the-empty-primary).
</details>

<details><summary>7. How does a client find the new primary?</summary>

It asks a Sentinel for the address, connects, checks with `ROLE`, and repeats this after each broken connection. Not every library can do it. See [§ 5](#5-the-client).
</details>
