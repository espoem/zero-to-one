# Module 09 — Sharding

Sharding divides one collection over several groups of servers. It helps when one server is too small, and it makes everything else harder. This module shows how to choose the key that decides about success, and what happens while data moves.

**After this module you can:**

- say when you need sharding and when you do not;
- choose a shard key and test it with real queries;
- predict which shards a query must ask;
- change a bad key while the system runs;
- explain why no document is lost or doubled during a move.

**You need:** [Module 04](04-indexes.md) and [Module 08](08-replication.md).

---

## 1. Do you need it?

First try the cheaper ways: a missing index, a better document model, old data in an archive, a larger server. A server with 256 GB of memory is less work than three shards.

Sharding is right if

- the data that you use every day does not fit into the memory of the largest reasonable server;
- one primary cannot take the writes;
- copies and backups of one server take too long;
- data must stay in a certain country.

Secondaries do not solve these problems, because each of them stores everything and applies all writes.

---

## 2. The parts

```mermaid
flowchart TD
    P["Program"] --> R["mongos: router, stores nothing"]
    R -->|"which shard has it?"| C[("Config servers: map of the chunks")]
    R --> A[("Shard A: replica set")]
    R --> B[("Shard B: replica set")]
```

Each shard is a complete replica set. The program connects only to `mongos` and uses the same commands as before. Since 8.0 a shard can also hold the configuration (**config shard**), so a small cluster needs one replica set less.

Collections without a shard key stay on one shard, the **primary shard** of the database. This is normal. Shard only the large collections. Since 8.0 you can place a small collection with `moveCollection` on another shard.

---

## 3. The map

The values of the shard key are divided into ranges, the **chunks**. Each chunk belongs to one shard.

<!-- algorithm: ROUTE lib=../examples/lib/09-chunk-map.ts#ChunkMap -->

```text
ROUTE(chunks, min, max)
1   first = FIND-CHUNK(chunks, min)
2   last = FIND-CHUNK(chunks, max)
3   return the different shards of chunks[first..last]

FIND-CHUNK(chunks, key)
1   low = 1
2   high = LENGTH(chunks)
3   while low < high
4       // invariant: chunks[low].from ≤ key, and every chunk after high starts after key
5       middle = ⌈(low + high) / 2⌉
6       if chunks[middle].from ≤ key
7           low = middle
8       else
9           high = middle - 1
10  return low
```

**Optimizations:** The router keeps the map in memory, so a query needs no question to the config servers. Finding a chunk among 100,000 takes 17 comparisons. The map has a version. If it is old, the shard refuses the request, and the router loads the new one.

Implementation: [TypeScript](../examples/lib/09-chunk-map.ts), [Python](../examples/python/lib/chunk_map.py) and [Scala](../examples/scala/lib/ChunkMap.scala).

| Query with the key `{ customer: 1, _id: 1 }` | Asks                                              |
| -------------------------------------------- | ------------------------------------------------- |
| `{ customer: 7 }`                            | One shard, or a few if the customer is very large |
| `{ customer: 7, _id: 5 }`                    | One shard                                         |
| `{ _id: 5 }`                                 | All shards                                        |
| `{ state: 'open' }`                          | All shards                                        |

A question to all shards is as slow as the slowest shard, and every shard has the work. With ten shards such queries use ten times the resources. For a large report this is good, because all shards work at the same time. For the most frequent query it is not.

---

## 4. Choose the key

A good key has four properties.

| Property | Bad example | What happens |
| --- | --- | --- |
| Many different values | `country` | At most as many chunks as countries |
| No value is very frequent | `customer`, if one customer has half of the data | A chunk that cannot be divided (**jumbo**) |
| It does not only grow | `createdAt`, `_id` with ObjectId | All new documents go to the last chunk, so to one shard |
| It is part of the frequent queries | A random number | Every query asks all shards |

**Two fields are often the answer.** `{ customer: 1, _id: 1 }` keeps the orders of a customer together, and a large customer can still be divided.

**A hashed key** `{ _id: 'hashed' }` distributes growing values evenly. The price: a range query asks all shards. In the live test 200 growing numbers go to one shard, and with a hash to both.

**Test before you decide** (since 7.0):

```javascript
db.orders.configureQueryAnalyzer({ mode: 'full', samplesPerSecond: 5 }); // some days
db.orders.analyzeShardKey({ customer: 1, _id: 1 });
// keyCharacteristics: different values, most frequent values, growing or not
// readWriteDistribution: how many queries ask one shard, several, or all
```

**Unique indexes.** The server can check uniqueness only inside one shard. So a unique index must begin with the complete shard key. A collection of users with the key `{ country: 1, _id: 1 }` cannot promise a unique e-mail address. Use a second small collection with the address as `_id`, and write both in a transaction.

---

## 5. Chunks move

The **balancer** compares the amount of data. If the difference between two shards is at least three times the chunk size (3 × 128 MB = 384 MB), it moves a chunk. It compares bytes, not the load. A shard with little data can have all the traffic.

<!-- algorithm: MOVE-CHUNK lib=../examples/lib/09-chunk-move.ts#ShardedCollection -->

```text
MOVE-CHUNK(chunk, source, target)
1   copy all documents of chunk from source to target
2   while source got new writes in the meantime
3       // invariant: source owns the chunk and answers all requests
4       copy these writes to target
5   source stops writes to chunk for a moment
6   copy the last writes to target
7   map.owner[chunk] = target
8   map.version = map.version + 1
9   source refuses requests with an older version
10  later: delete the documents of chunk from source
```

**Optimizations:** Only steps 5 to 9 stop writes, for a short time. Step 10 waits until running queries have ended, and the next move does not wait for it. Until then the source stores documents that it does not own: **orphans**. Each shard leaves them out of its answers.

Implementation: [TypeScript](../examples/lib/09-chunk-move.ts), [Python](../examples/python/lib/chunk_move.py) and [Scala](../examples/scala/lib/ShardedCollection.scala). A [model](../examples/tla/09-chunk-move.tla.ts) tries all orders of inserts, moves and cleanups within small limits: a read finds every document exactly once.

**What you can see of this:** `estimatedDocumentCount()` counts orphans too. In the live test it says 150, and `countDocuments()` says 100. The stage `$shardedDataDistribution` shows both numbers for each shard.

Moves need disk and network. Limit the balancer to the night with a time window if they disturb. Do not turn it off for months.

---

## 6. Change the key

|             | Refine                             | Reshard                                   |
| ----------- | ---------------------------------- | ----------------------------------------- |
| Does        | Adds a field at the end of the key | Any new key; copies all data              |
| Use         | A customer has become too large    | The key was wrong                         |
| Data moves  | Only later, through the balancer   | Everything, at once                       |
| Needs       | An index with the new key          | Free disk, CPU below 80 %, I/O below 50 % |
| Writes stop | No                                 | Up to about 2 seconds at the end          |

For resharding, each shard needs free space of `(data + indexes) × 2 / number of shards`. An operation takes at least 5 minutes. While it runs, you cannot create indexes on this collection.

**After you add a shard**, the balancer moves chunk after chunk, which can take days. Since 8.0 it is faster to reshard with the **same** key and `forceRedistribution: true`. For a new collection use `sh.shardAndDistributeCollection()`.

You can go back: `unshardCollection` puts everything on one shard again (since 8.0).

---

## 7. Keep data in a place

A **zone** connects a range of the key with shards:

```javascript
sh.addShardToZone('shard-frankfurt', 'EU');
sh.updateZoneKeyRange(
  'shop.users',
  { region: 'EU', _id: MinKey },
  { region: 'EU', _id: MaxKey },
  'EU',
);
```

The key must begin with the field that decides the place. Define the zones before you shard the empty collection; then no data must move. Zones are also useful to put old data on cheaper servers.

---

## 8. What is different for the program

- `updateOne` without the shard key works, but it must search on all shards.
- A change of the shard key value moves the document. It happens in a transaction, and it costs more than a normal update.
- `skip` with a large number is even slower: each shard must send all skipped results to the router.
- A transaction over several shards costs more. Choose the key so that things that change together have the same value ([Module 07](07-transactions-and-guarantees.md#7-limits-in-production)).
- `$lookup` is fast if it can stay on one shard.
- A backup must show all shards at one common moment ([Module 13](13-operations-backup-and-versions.md)).

---

## 9. Then vs now

| Then | Now |
| --- | --- |
| The key could never change | Refine since 4.4, reshard since 5.0 |
| The value of the key in a document could not change | Allowed since 4.2, except for `_id` |
| Three additional config servers in every cluster | A shard can hold the configuration since 8.0 |
| Choose the key by experience | `analyzeShardKey` since 7.0 |
| The balancer counted chunks, 64 MB each | It compares bytes, 128 MB for each chunk, since 6.0 |
| Collections without a key stay on the primary shard | `moveCollection` since 8.0 |

**Pitfall when you mix both.** Old instructions say: "divide the chunks by hand before you load data". For a hashed key and an empty collection the server does this itself. Divisions by hand only make the map larger.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Four shards, one of them works**

- **Naive assumption / failure mode:** Events are sharded by `{ createdAt: 1 }`, because all reports ask for a period.
- **Mechanism and observable signal:** All new events go to the last chunk; one shard has 95 % CPU, and the other three have 5 %, while the balancer moves data all the time.
- **Production practice and trade-off:** Reshard with `{ device: 1, createdAt: 1 }`; writes go to all shards and the history of a device stays together, but a report over all devices asks every shard.

**Case 2: The customer that did not fit**

- **Naive assumption / failure mode:** `{ tenant: 1 }` is the perfect key, because every query contains the tenant.
- **Mechanism and observable signal:** One tenant grows to 900 GB; `sh.status()` shows a jumbo chunk, and its shard fills up while others have free space.
- **Production practice and trade-off:** Refine the key to `{ tenant: 1, _id: 1 }`; the chunk can now be divided, and queries of the large tenant ask several shards.

## Expert and Niche Boundary Cases

- **Growing key — Trigger:** the first field of the key is a time, a counter or an ObjectId. **Observable signal:** one shard has all inserts. **Blast radius:** the cluster writes as slowly as one server. **Decision/containment rule:** hash the field or put another field in front. Proof: [`../examples/09-chunk-map.test.ts`](../examples/09-chunk-map.test.ts) › `"growing keys all go to the last chunk"`.
- **A chunk with one value — Trigger:** one value of the key has more data than a chunk. **Observable signal:** the chunk has the mark `jumbo` and does not move. **Blast radius:** one shard fills up. **Decision/containment rule:** refine the key; dividing by hand cannot work. Proof: [`../examples/09-chunk-map.test.ts`](../examples/09-chunk-map.test.ts) › `"a chunk with one key cannot be divided"`.
- **Orphans in the count — Trigger:** a monitoring program uses `estimatedDocumentCount()`. **Observable signal:** the number is larger than the real one after moves, and falls later. **Blast radius:** wrong alarms, wrong bills. **Decision/containment rule:** use `countDocuments()` where the number matters. Proof: [`../examples/09-chunk-move.test.ts`](../examples/09-chunk-move.test.ts) › `"after a move the old shard still stores documents that it does not own"`.
- **Direct connection to a shard — Trigger:** a script connects to a shard and not to `mongos`. **Observable signal:** it sees orphans and only a part of the data; since 8.0 most commands are refused. **Blast radius:** a write there can be invisible for everybody else. **Decision/containment rule:** programs know only the address of `mongos`. Proof: non-executable — the refusal depends on users and roles, which the test cluster does not have.

## Continuity

- **Previous module:** [Module 08: Replication](08-replication.md)
- **Next module:** [Module 10: Change Streams and Time Series](10-change-streams-and-time-series.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 9 of the ordered route.
- **Cross-track ownership:** optional reading: [data-systems · Module 08](../../../architecture/data-systems/modules/08-partitioning-sharding-and-routing.md) compares ways to divide data in general.

---

## Interview Drill

<details><summary>1. What do you try before sharding?</summary>

Indexes, a better model, an archive for old data, a larger server. Sharding makes queries, transactions and backups harder. See [§ 1](#1-do-you-need-it).
</details>

<details><summary>2. What makes a good shard key?</summary>

Many values, no very frequent value, no value that only grows, and it is part of the frequent queries. See [§ 4](#4-choose-the-key).
</details>

<details><summary>3. When does a query ask all shards?</summary>

If it does not contain the first field of the key, or if it asks for a range of a hashed key. See [§ 3](#3-the-map).
</details>

<details><summary>4. Why is a time a bad first field?</summary>

New values are always the largest. They all go to the last chunk, so to one shard. See [§ 4](#4-choose-the-key).
</details>

<details><summary>5. Why does a query not find a document twice during a move?</summary>

Only one shard owns a chunk at a time. The other one leaves out documents that it does not own. The version of the map makes sure that the router asks the right one. See [§ 5](#5-chunks-move).
</details>

<details><summary>6. How do you change a bad shard key?</summary>

Refine it if one more field is enough. Otherwise reshard; this copies everything and needs free disk. See [§ 6](#6-change-the-key).
</details>

<details><summary>7. How do you keep e-mail addresses unique in a sharded collection?</summary>

A unique index must begin with the shard key. If the address is not the key, use a second collection with the address as `_id` and write both in a transaction. See [§ 4](#4-choose-the-key).
</details>

<details><summary>8. The data is distributed evenly, but one shard is overloaded. Why?</summary>

The balancer compares bytes, not the load. Probably the active data is on one shard. Look at the key and at the most frequent queries. See [§ 5](#5-chunks-move).
</details>
