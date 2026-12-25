# Module 03 — Expiry, Eviction and Memory

Memory is the one resource that Valkey cannot do without. Keys leave it in two ways. **Expiry** removes a key because its time is over; you decide that for each key. **Eviction** removes a key because the memory is full; the server decides which one. This module explains both, and why the memory of the process does not shrink when you delete data.

**After this module you can:**

- set and keep expiry times without losing them by accident;
- say when an expired key really leaves the memory;
- choose an eviction policy and test it with your own pattern of access;
- tell a full server from a fragmented one.

**You need:** [Module 02](02-data-types-and-encodings.md).

---

## 1. Expiry times

```text
SET code:42 9137 EX 300        expires in 300 seconds
EXPIRE code:42 600 GT          only if that makes its life longer
TTL code:42                    seconds left; -1 never expires, -2 does not exist
PERSIST code:42                remove the expiry time
```

The server stores the **moment** of expiry in milliseconds, not the time that is left. The time goes on while the server is off. If someone sets the clock of the machine forward, keys expire too early.

**Which commands keep the time?** Commands that change a value keep it: `INCR`, `HSET`, `LPUSH`. Commands that replace the value remove it. This is the most frequent mistake:

```text
SET session:7 "{…}" EX 1800
SET session:7 "{… changed …}"            now it never expires
SET session:7 "{… changed …}" KEEPTTL    correct
```

A cache in which `TTL` returns −1 for some keys has such a line somewhere.

**`GT` and `LT`** compare with the present expiry time. A key without one counts as endless, so `GT` never changes it.

### Expiry of a single field

Since 9.0 a field of a hash can have its own time. One session can live for a day, and the code inside it for five minutes:

```text
HSETEX session:7 EX 300 FIELDS 1 code 9137
HTTL session:7 FIELDS 1 code
HGETEX session:7 PERSIST FIELDS 1 code
```

`HSET` on such a field removes its time, like `SET` does for a key. `HLEN` can still count fields that are expired but not removed yet.

---

## 2. When an expired key leaves the memory

Two mechanisms work together:

1. **On access.** Before the server uses a key, it compares the time. An expired key is never returned.
2. **In the background.** Many keys are never read again. A cycle looks for them, ten times per second.

The cycle must not stop the clients for long, so it works in small rounds. It looks at about 20 keys that have an expiry time. If more than 10 % of them were expired, it does another round, because there is probably more to find. If not, it stops. It may use at most 25 % of the time of the main thread.

<!-- algorithm: EXPIRE-CYCLE lib=../examples/lib/03-expiry-cycle.ts#ExpiringKeys -->

```text
EXPIRE-CYCLE(table, cursor, now)
1  repeat
2      // invariant: every key that this cycle removed was expired
3      seen ← 0, removed ← 0
4      while seen < 20 and the end of the table is not reached do
5          if there is a key at cursor then
6              seen ← seen + 1
7              if its expiry time < now then remove it, removed ← removed + 1
8          cursor ← next place in the table
9  until removed ≤ 10 % of seen, or the end is reached, or the time is over
10 return cursor, so that the next cycle goes on there
```

**Optimizations:** the cursor continues where the last cycle stopped, so no part of the table is forgotten; a random choice would leave some keys for a long time. The effort follows the need: with few expired keys a cycle costs almost nothing. The price is that up to about 10 % of the keys with an expiry time can be expired and still use memory. `active-expire-effort` from 1 to 10 lowers this share and costs processor time.

The code is in [TypeScript](../examples/lib/03-expiry-cycle.ts), [Python](../examples/python/lib/expiry_cycle.py) and [Scala](../examples/scala/lib/ExpiryCycle.scala).

**What this means for you:** `DBSIZE` can count keys that nobody can read any more. If a million keys expire in the same second, the server is busy with them for a while, and each deletion also goes to the replicas. Spread the times with a random part, for example 3600 seconds plus up to 360.

Replicas do not remove expired keys on their own. They wait for the deletion from the primary, but they do not return an expired key to a client.

---

## 3. When the memory is full

`maxmemory` sets the limit. The default is 0, which means no limit; then the operating system ends the process when the memory of the machine runs out. **Set a limit in every production system.**

Before each command that can need memory, the server compares its use with the limit. If it is above, `maxmemory-policy` decides:

| Policy | Which keys may go | Which one goes first |
| --- | --- | --- |
| `noeviction` (default) | None. Writes fail with `OOM`, reads and deletes work | — |
| `allkeys-lru` | All | Not used for the longest time |
| `allkeys-lfu` | All | Used least often |
| `allkeys-random` | All | A random one |
| `volatile-lru`, `volatile-lfu`, `volatile-random` | Only keys with an expiry time | As above |
| `volatile-ttl` | Only keys with an expiry time | The one that expires first |

**How to choose:**

- The server holds only a cache: `allkeys-lru`, or `allkeys-lfu` if some keys stay popular for a long time.
- The server holds data that must not disappear: `noeviction`, and an alert before the limit.
- Both on one server: `volatile-…` protects the keys without an expiry time. Two servers are better. If the permanent keys fill the memory, a volatile policy finds nothing to remove and all writes fail.

> [!IMPORTANT]
> Locks, queues and counters are not a cache. Under an `allkeys-…` policy a lock can disappear while its owner works. Keep them on a server with `noeviction`.

---

## 4. How the server chooses

An exact list of all keys by last use would need two more pointers per key and a change at every read. The server does something cheaper. It takes 5 random keys and removes the one that was not used for the longest time.

Five random keys alone would be a coarse choice. So the server also remembers the best candidates of earlier rounds in a **pool** of 16 places:

<!-- algorithm: EVICT-ONE lib=../examples/lib/03-sampled-cache.ts#SampledCache -->

```text
EVICT-ONE(keys, pool)
1  while there are keys do
2      // invariant: pool is sorted by score and holds the best candidates seen so far
3      for each of 5 random keys k do
4          score ← seconds since the last use of k          (LRU)
5                  or 255 − frequency counter of k          (LFU)
6          if pool has a free place or score > lowest score in pool then
7              insert k by its score, and drop the lowest entry if pool was full
8      while pool is not empty do
9          k ← remove the entry with the highest score
10         if k still exists then delete k, return k
11 return NOTHING
```

**Optimizations:** the last use needs only 24 bits inside the entry of the key, and a read changes just these bits. The pool makes up for the small sample: in our simulation, with five samples more than 80 % of the evicted keys came from the older half, with ten samples more than 90 %. `maxmemory-samples 10` comes nearer to the exact order and costs more time for each eviction. The price of the pool is that its scores grow old, see [the boundary cases](#expert-and-niche-boundary-cases).

The code is in [TypeScript](../examples/lib/03-sampled-cache.ts), [Python](../examples/python/lib/sampled_cache.py) and [Scala](../examples/scala/lib/SampledCache.scala).

### LRU or LFU

**LRU** asks when a key was used last. **LFU** asks how often it is used. They differ when something reads or writes many keys once, such as an export at night. For LRU all these keys are fresh, and the popular ones have to go. A [live test](../examples/integration/03-expiry-eviction.test.ts) reads ten keys 2,000 times and then writes 10,000 keys once. With LRU none of the ten is left. With LFU all ten are.

The counter for LFU has only 8 bits. To count millions with 255 steps, it does not grow with every access:

- A new key starts at 5, so that it is not the first one to go.
- An access adds one with the probability 1 / (10 × (counter − 5) + 1). The higher the counter, the rarer the step.
- Each minute without access takes one off. So yesterday's favourite makes room.

The documentation calls the counter logarithmic. By this formula it grows with the square root: after _n_ accesses it is near 5 + √(_n_ / 5). That gives 19 after 1,000 accesses and 146 after 100,000, close to the 18 and 142 in the table of the documentation.

---

## 5. Freeing large values

Removing a set with ten million members means freeing ten million pieces of memory. If the main thread did that, all clients would wait. The server removes the key at once, which is cheap, and another thread frees the memory.

Since Valkey 8.0 this is the default for `DEL`, for eviction and for expiry. `UNLINK` always worked this way. In older versions `DEL` of a large key stops the server.

---

## 6. Where the memory goes

`INFO memory` shows three numbers that people often mix up:

| Field | Meaning |
| --- | --- |
| `used_memory` | What the server asked for: data, buffers, scripts. `maxmemory` compares this number, without the buffers for replicas and the append-only file |
| `used_memory_rss` | What the process really holds, as the operating system sees it |
| `mem_fragmentation_ratio` | The second divided by the first |

The memory comes from the operating system in pages. A page can go back only when everything in it is free. In a live test we wrote 40,000 values and deleted seven of every eight. The server used 6.7 MB after that, but the process still held 56 MB: a ratio of 8.4. This is **fragmentation**.

- **It is harmless** if you will write new data soon. The free places are used again.
- **It is a problem** if the process comes near the limit of its container. The container is stopped, although `used_memory` looks fine.
- **The remedy** is `activedefrag yes`. The server then moves values together and gives pages back, step by step. It costs processor time; turn it on when you need it.

With an almost empty server the ratio is large and means nothing. Look at the difference in bytes.

**Leave a reserve.** Set `maxmemory` to 60–75 % of the memory of the machine or container. The rest is for fragmentation, buffers of clients and replicas, and the pages that are copied during a snapshot ([Module 09](09-persistence-and-snapshots.md)).

**Clients need memory too.** A client that reads slowly while large replies wait for it can fill the server. `maxmemory-clients 5%` closes the largest connections when all clients together need more than that.

`MEMORY USAGE key` shows one key, `valkey-cli --bigkeys` and `--memkeys` look for large ones, and `MEMORY DOCTOR` writes a short diagnosis.

---

## 7. Then vs now

| Then | Now |
| --- | --- |
| `DEL` of a large key blocks; use `UNLINK` | Since 8.0 `DEL`, eviction and expiry free memory in another thread by default |
| Only whole keys expire. Fields with own times need own keys | `HEXPIRE`, `HSETEX`, `HGETEX` since 9.0 |
| Expired fields are not visible in the statistics | `INFO stats` has `expired_fields` |
| Scripts in the cache are limited by their number, 500 | `maxmemory-scripts` also limits their memory |

**Pitfall during an upgrade:** a backup with fields that have an expiry time cannot be loaded by a server older than 9.0.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The cache that only grows**

- **Naive assumption / failure mode:** Every session is written with `EX 1800`, so the team expects old sessions to disappear.
- **Mechanism and observable signal:** A second place in the code updates the session with a plain `SET`, which removes the expiry time; the number of keys grows every day, and `TTL` returns −1 for many of them.
- **Production practice and trade-off:** Use `KEEPTTL` or set the time again at each write, and compare `keys` with `expires` in `INFO keyspace`; setting it again makes active sessions live longer, which may or may not be wanted.

**Case 2: The night export makes the morning slow**

- **Naive assumption / failure mode:** An export reads all products through the cache at 3 a.m., when nobody is awake.
- **Mechanism and observable signal:** With `allkeys-lru` the export makes every rare product fresh and pushes the popular ones out; in the morning `keyspace_misses` jumps, and the database gets the load.
- **Production practice and trade-off:** Let such jobs read around the cache, or use `allkeys-lfu`; LFU reacts more slowly when a new product suddenly becomes popular.

**Case 3: Enough memory, but the container is stopped**

- **Naive assumption / failure mode:** `maxmemory` equals the memory limit of the container, because the server "never uses more than that".
- **Mechanism and observable signal:** Fragmentation and copied pages are not part of `used_memory`, and the limit ignores the buffers for replicas; the container ends with exit code 137 although `used_memory` was not above the limit.
- **Production practice and trade-off:** Leave 25–40 % of the container free and set an alert on `used_memory_rss`; you pay for memory that is empty most of the time.

## Expert and Niche Boundary Cases

- **Just read, already gone — Trigger:** a key enters the pool as a good candidate, and then somebody reads it. **Observable signal:** the next eviction removes it, although other keys were not used for longer. **Blast radius:** one surprising miss; more often with few keys and many evictions. **Decision/containment rule:** accept it in a cache; never rely on eviction order for data that you need. Proof: [`../examples/03-expiry-eviction.test.ts`](../examples/03-expiry-eviction.test.ts) › `"a key in the pool can be evicted although it was just read"`.
- **Counters that mean nothing — Trigger:** the policy changes from LRU to LFU while the server runs. **Observable signal:** `OBJECT FREQ` shows arbitrary numbers for old keys; in our tests 0 and 1 instead of 5 or more. **Blast radius:** for some minutes the server evicts popular keys. **Decision/containment rule:** both policies share the same 24 bits, so switch when there is little traffic, and expect more misses for a while. Proof: non-executable — it needs a server; the live test of this module prints the counter after a switch.
- **A stopped cycle — Trigger:** all keys of a large import expire in the same second. **Observable signal:** `expired_time_cap_reached_count` grows, and answers get slower. **Blast radius:** up to a quarter of the time of the main thread until the keys are gone. **Decision/containment rule:** add a random part to the expiry time. Proof: [`../examples/03-expiry-eviction.test.ts`](../examples/03-expiry-eviction.test.ts) › `"the cycle stops early if few keys are expired, and works on if many are"`.
- **The replica that needs more — Trigger:** a replica has less memory than its primary, or many clients read from it. **Observable signal:** the replica exceeds its own `maxmemory`, because `replica-ignore-maxmemory` is on by default. **Blast radius:** the replica is stopped by the operating system, and there is no copy during that time. **Decision/containment rule:** give replicas the same memory as the primary, plus their client buffers. Proof: non-executable — it depends on the memory of the machine.

## Continuity

- **Previous module:** [Module 02: Data Types and Encodings](02-data-types-and-encodings.md)
- **Next module:** [Module 04: Caching](04-caching.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 3 of the ordered route.
- **Cross-track ownership:** optional reading: [redis · Module 03](../../redis/modules/03-keys-expiry-eviction-and-memory.md) describes the same area for Redis Open Source, which has additional policies.

---

## Interview Drill

<details><summary>1. A key expired one minute ago. Is it still in memory?</summary>

Possibly. A read never returns it, and removes it. If nobody reads it, the background cycle has to find it, and this can take a while when many keys are expired. See [§ 2](#2-when-an-expired-key-leaves-the-memory).
</details>

<details><summary>2. Which writes remove an expiry time?</summary>

Those that replace the value, above all `SET` without `KEEPTTL`. Commands that change the value, such as `INCR` or `HSET`, keep the time of the key. See [§ 1](#1-expiry-times).
</details>

<details><summary>3. Why does the server not keep an exact LRU list?</summary>

It would need two pointers for each key and a change of the list at each read. A sample of five keys together with a pool of earlier candidates needs 24 bits per key and gives almost the same order. See [§ 4](#4-how-the-server-chooses).
</details>

<details><summary>4. When is LFU better than LRU?</summary>

When some keys stay popular for a long time and other jobs touch many keys once. LRU takes the many fresh keys for useful ones. LFU keeps those with many accesses. See [§ 4](#lru-or-lfu).
</details>

<details><summary>5. The policy is `volatile-lru`, and writes fail with `OOM`. Why?</summary>

There is no key left with an expiry time, so nothing may be evicted. Then a volatile policy behaves like `noeviction`. See [§ 3](#3-when-the-memory-is-full).
</details>

<details><summary>6. `used_memory` is 2 GB and `used_memory_rss` is 6 GB. What happened, and what do you do?</summary>

Much data was deleted, and its pages are still partly used. This is fragmentation. If the data will come back, do nothing. If the process is near its limit, turn on active defragmentation. See [§ 6](#6-where-the-memory-goes).
</details>

<details><summary>7. Why should `maxmemory` be lower than the memory of the machine?</summary>

Fragmentation, buffers for replicas and pages that are copied during a snapshot are extra. Client buffers count, but large replies can grow faster than the server can evict. Without a reserve the operating system stops the process. See [§ 6](#6-where-the-memory-goes).
</details>
