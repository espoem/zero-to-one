# Module 11 — Cluster

One server has a limit: its memory, and one main thread. A cluster splits the keys over several servers. This module shows how a client finds the right server, which commands stop working, how slots move without a break, and what happens when a server dies.

**After this module you can:**

- calculate the slot of a key and choose key names that belong together;
- say which parts of your program must change before you use a cluster;
- move slots while clients write, and check that nothing was lost;
- recognize a hot slot, and know why more servers do not help against it.

**You need:** [Module 10](10-replication-and-sentinel.md). The live tests use the service `cluster` in `docker-compose.yml`: three primaries and three replicas.

---

## 1. Slots

A cluster has **16,384 slots**. Each key belongs to one slot, and each slot belongs to one primary.

```mermaid
flowchart LR
    K["Key user:42"] --> H["CRC16 mod 16384 = slot"]
    H --> A["Primary A<br/>slots 0 to 5460"]
    H --> B["Primary B<br/>slots 5461 to 10922"]
    H --> C["Primary C<br/>slots 10923 to 16383"]
    A --- RA["Replica of A"]
    B --- RB["Replica of B"]
    C --- RC["Replica of C"]
```

The step over slots has a purpose. If a server is added, only some slots move to it. The slot of a key never changes.

<!-- algorithm: KEY-SLOT lib=../examples/lib/11-key-slot.ts#keySlot -->

```text
KEY-SLOT(key)
1  if key has a "{" and a later "}", and the next "}" is not directly behind the first "{" then
2      key ← the text between the first "{" and the next "}"
3  crc ← 0
4  for each byte b of key do
5      // invariant: crc is the remainder for all bytes before b and has 16 bits
6      crc ← crc xor (b shifted left by 8)
7      repeat 8 times: shift crc left by 1; if a 1 fell out then crc ← crc xor 0x1021
8  return crc mod 16384
```

**Optimizations:** real servers and clients use a table with 256 entries and handle one whole byte per step. The number of slots is a power of two, so the last step only keeps 14 bits. With 16,384 slots, the map of all slots of a server fits into 2 KB, which matters because servers send it to each other all the time. The price: more than about 1,000 primaries make no sense.

The function exists in [TypeScript](../examples/lib/11-key-slot.ts), [Python](../examples/python/lib/key_slot.py) and [Scala](../examples/scala/lib/KeySlot.scala). A live test compares it with `CLUSTER KEYSLOT`.

---

## 2. Keys that belong together

A command with several keys works only if all of them are in one slot. Otherwise the server answers `CROSSSLOT`. This also holds for transactions, scripts and functions.

The part in braces decides about the slot, so you can choose:

```text
{user:42}:cart        same slot
{user:42}:profile     same slot
MGET {user:42}:cart {user:42}:profile
```

This is called a **hash tag**. Choose the smallest group that really needs common commands, usually one user or one order. A tag such as `{shop}` puts everything into one slot, and then the cluster is only one server with a more difficult operation.

**What changes in your program:**

| Before | In a cluster |
| --- | --- |
| `MGET` over any keys | The client splits it by slots. That is not one atomic step any more |
| `MULTI`, scripts | Only within one slot |
| `SCAN` | Shows one server. Use `CLUSTERSCAN` since 9.1, or the scan of your client library |
| Several databases | Since 9.0 with `cluster-databases`, 1 by default |
| `PUBLISH` | Goes to all servers. `SPUBLISH` stays in one shard |
| `FLUSHALL`, `CONFIG SET` | Must be sent to each server |

---

## 3. How a client finds the server

Any server can answer, but only with its own slots:

```text
GET foo
MOVED 12182 10.0.0.3:6379
```

A **cluster client** loads the map of all slots at the start and calculates the slot itself. So it normally asks the right server at once. `MOVED` tells it that the map is old, and it loads a new one. In the terminal `valkey-cli -c` follows such answers.

A client that does not know clusters shows `MOVED` as an error to your user. Test your library before you move.

---

## 4. Moving slots

To add a server you join it to the cluster and give it slots. Since 9.0 one command moves a whole range:

```text
CLUSTER MIGRATESLOTS SLOTSRANGE 0 99 NODE <id of the target>     at the source
CLUSTER GETSLOTMIGRATIONS                                        state
```

<!-- algorithm: MOVE-SLOT lib=../examples/lib/11-slot-routing.ts#SlotServers -->

```text
MOVE-SLOT(slot, source, target)
1  copy ← a snapshot of the slot; changes ← empty
2  while the copy is on its way do
3      // invariant: copy + changes = all confirmed writes of the slot
4      the source serves all requests, and adds each write to changes
5  send changes to the target until only few are left
6  the source pauses writes for a moment and sends the rest
7  the target becomes the owner; the source deletes the slot and answers MOVED
```

**Optimizations:** the whole range goes in one stream, so there is no round trip for each key. The pause at the end is short, because only the last changes are left. If anything fails before line 7, the source still has everything and simply goes on. The price: the source starts a second process for the copy, which needs memory like a snapshot ([Module 09](09-persistence-and-snapshots.md#with-a-copy-of-the-process)).

Our live test moves a slot while ten clients raise a counter as fast as they can. More than 5,000 confirmed increments later the counter is exactly right. The model is in [TypeScript](../examples/lib/11-slot-routing.ts), [Python](../examples/python/lib/slot_routing.py) and [Scala](../examples/scala/lib/SlotRouting.scala), and a [model check](../examples/tla/11-slot-routing.tla.ts) tries all orders of writing and moving.

**The older way** moves key by key with `CLUSTER SETSLOT` and `MIGRATE`. During this time a slot is on two servers. Clients get `ASK` answers, commands with several keys fail with `TRYAGAIN`, and a very large key blocks both servers. `valkey-cli --cluster reshard` and `rebalance` can use the new way with `--cluster-use-atomic-slot-migration`.

---

## 5. When a server dies

The servers watch each other over a second port, normally the first one plus 10,000. Open it in your firewall, or the cluster cannot form.

1. A server does not answer for `cluster-node-timeout`, 15 seconds by default.
2. When the majority of primaries agree, it is marked as failed.
3. Its replica asks the primaries for votes. With a majority it takes over the slots.

In our live test with a timeout of 2 seconds, the replica has taken over after about 3 seconds.

**Three primaries are the minimum**, because two have no majority after a loss. The replica of a primary must be on another machine.

**What can be lost?** The same as in Module 10: replication is asynchronous. A primary that is cut off from the majority stops accepting writes after `cluster-node-timeout`. So up to 15 seconds of writes on the wrong side can disappear.

**All or part?** By default the whole cluster refuses requests as soon as a single slot has no server, `cluster-require-full-coverage yes`. For a cache, `no` is often better: then only the keys of this slot fail.

---

## 6. Hot slots and hot keys

A cluster spreads **keys**, not **load**. If one product gets half of all requests, one server gets them all. Adding servers changes nothing.

```text
valkey-cli --cluster info 10.0.0.1:6379          keys and slots of each server
CLUSTER SLOT-STATS ORDERBY CPU-USEC LIMIT 5      the busiest slots, needs cluster-slot-stats-enabled
```

What helps:

- A copy of the hot key in the memory of your program for a second ([Module 04](04-caching.md)).
- Several copies `product:7:a`, `product:7:b`, and each reader picks one. Every change must write all of them.
- For a counter: several parts, `{0}:count` to `{9}:count`. Writers pick one, a reader adds them up.
- Reading from replicas, if the data may be a little old.

A single key cannot be split. A sorted set with 50 million members lives on one server for ever, until you cut it into several keys yourself.

---

## 7. Do you need a cluster?

| Your limit                       | First step                             |
| -------------------------------- | -------------------------------------- |
| Memory below some tens of GB     | A larger server                        |
| CPU of the main thread           | Slow commands, pipelines, `io-threads` |
| Many reads                       | Replicas, client-side cache            |
| Writes or data beyond one server | Cluster                                |

A cluster costs at least six processes, and every developer has to think about slots. But the names of the keys are hard to change later. So put `{…}` into the names from the first day, even with one server. That costs nothing.

---

## 8. Then vs now

| Then | Now |
| --- | --- |
| Slots moved key by key, with `ASK` and `TRYAGAIN` | `CLUSTER MIGRATESLOTS` since 9.0, in one step for the client |
| Only database 0 | `cluster-databases` since 9.0 |
| `SCAN` on each server, and keys missed or doubled while slots move | `CLUSTERSCAN` since 9.1 |
| Finding a hot slot by guessing | `CLUSTER SLOT-STATS` since 8.0 |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: One tag for everything**

- **Naive assumption / failure mode:** A team gets `CROSSSLOT` errors after the move and solves them by writing `{app}` in front of every key.
- **Mechanism and observable signal:** One of three servers holds all data and is at 100 % CPU, the two others are idle.
- **Production practice and trade-off:** Use one tag per customer or order, and rewrite the few commands that need more; reports over all customers then ask every server.

**Case 2: The client without a map**

- **Naive assumption / failure mode:** The program connects to one address of the cluster, and the first tests pass.
- **Mechanism and observable signal:** About two of three requests fail with `MOVED`; in the test there were only two keys, and both happened to be on this server.
- **Production practice and trade-off:** Use a cluster client with several start addresses, and test with some hundred keys; the client opens connections to every server.

**Case 3: Bigger, but not faster**

- **Naive assumption / failure mode:** On the day of a big sale the cluster is slow, so the team doubles the servers in the evening.
- **Mechanism and observable signal:** One server stays at 100 %; `CLUSTER SLOT-STATS` shows a single slot, the one with the key of the main offer.
- **Production practice and trade-off:** Keep this key in the memory of each web server for a second; for this second, customers may see an old price.

## Expert and Niche Boundary Cases

- **Writes during a move — Trigger:** a client writes to a slot while its copy is on the way. **Observable signal:** the client sees nothing, then one `MOVED`. **Blast radius:** none, if the changes since the copy are sent before the handover. **Decision/containment rule:** never build your own move out of `DUMP` and `RESTORE` on a live system. Proof: [`../examples/11-cluster.test.ts`](../examples/11-cluster.test.ts) › `"no confirmed write is lost or doubled while slots move"`.
- **Empty braces — Trigger:** key names are built from user input, such as `{}` followed by a name. **Observable signal:** keys that should be together are in different slots. **Blast radius:** `CROSSSLOT` for single users only. **Decision/containment rule:** an empty tag counts as no tag, so make sure that the part in braces is never empty. Proof: [`../examples/11-cluster.test.ts`](../examples/11-cluster.test.ts) › `"keys with the same tag share a slot, and an empty tag does not count"`.
- **A replica that never had the data — Trigger:** a primary dies before its new replica has finished the first copy. **Observable signal:** `cluster_state` was `ok`, but no replica takes over; its log says `Currently unable to failover`. **Blast radius:** the slots stay down until the primary is back. **Decision/containment rule:** after adding a replica, wait for `state=online` in `INFO replication`, not only for a healthy cluster. Proof: non-executable — it depends on the moment of the crash; the live test of this module waits for the replica for exactly this reason.

## Continuity

- **Previous module:** [Module 10: Replication and Sentinel](10-replication-and-sentinel.md)
- **Next module:** [Module 12: Operations, Security and Migration](12-operations-security-and-migration.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 11 of the ordered route.
- **Cross-track ownership:** optional reading: [data-systems · Module 08](../../../architecture/data-systems/modules/08-partitioning-sharding-and-routing.md) compares ways to split data.

---

## Interview Drill

<details><summary>1. How does a client find the server for a key?</summary>

It calculates CRC16 of the key, modulo 16,384, and looks into its map of slots. If the map is old, the server answers `MOVED`, and the client updates the map. See [§ 1](#1-slots) and [§ 3](#3-how-a-client-finds-the-server).
</details>

<details><summary>2. Why slots, and not directly the hash modulo the number of servers?</summary>

With a new server almost every key would move. With slots only the slots that the new server gets have to move. See [§ 1](#1-slots).
</details>

<details><summary>3. What is a hash tag, and what is its danger?</summary>

The part in braces decides about the slot, so keys with the same tag are together. If the group is too large, one server gets all the load. See [§ 2](#2-keys-that-belong-together).
</details>

<details><summary>4. Which features of a single server do you lose?</summary>

Commands, transactions and scripts over keys of several slots, and one `SCAN` over everything. See [§ 2](#2-keys-that-belong-together).
</details>

<details><summary>5. How can a slot move without losing writes?</summary>

The old owner serves it during the copy and collects all changes. At the end it pauses writes for a moment, sends the rest and hands the slot over in one step. See [§ 4](#4-moving-slots).
</details>

<details><summary>6. One server of the cluster is at 100 %, the others are idle. What do you check?</summary>

Whether a single key or tag gets the load. More servers do not help then; a local copy or several copies of the key do. See [§ 6](#6-hot-slots-and-hot-keys).
</details>

<details><summary>7. Can a cluster lose confirmed writes?</summary>

Yes. Replication is asynchronous, and a primary that is cut off accepts writes until its timeout has passed. See [§ 5](#5-when-a-server-dies).
</details>
