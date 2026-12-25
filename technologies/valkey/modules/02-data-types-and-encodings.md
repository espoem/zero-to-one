# Module 02 — Data Types and Encodings

A key in Valkey does not hold just text. It holds a list, a set, a ranking or a tree, and the server can change one part of it without sending the rest to you. This module shows which type fits which task, what each one costs, and how the server stores it.

**After this module you can:**

- choose a type from the questions that your program asks;
- predict when a small collection turns into a large one, and what that costs;
- explain how a sorted set finds the rank of a member in a million;
- use a path hash to find the nearest entry of a tree.

**You need:** [Module 01](01-model-protocol-and-first-server.md) and a running server for the live parts.

---

## 1. Choose by the question

Do not start with the type. Start with the question your program asks most often.

| Question | Type | Main commands |
| --- | --- | --- |
| What is the value of this key? | String | `SET`, `GET`, `INCR` |
| What is the e-mail address of user 42? | Hash | `HSET`, `HGET`, `HGETALL` |
| Which job is next? | List | `LPUSH`, `RPOP`, `BLPOP` |
| Has this user voted already? | Set | `SADD`, `SISMEMBER` |
| Who is in the top ten? On which place is Ada? | Sorted set | `ZADD`, `ZRANGE`, `ZRANK` |
| Which rule applies to `/shop/shoes/red`? | Path hash (since 9.2) | `PHSET`, `PHPREFIXES` |
| What happened, in which order, and who has handled it? | Stream | `XADD`, `XREADGROUP` ([Module 06](06-pubsub-streams-and-queues.md)) |
| About how many different visitors? | HyperLogLog | `PFADD`, `PFCOUNT` |
| Which of 80 million users were here today? | Bitmap | `SETBIT`, `BITCOUNT` |
| What is within 2 km? | Geo index | `GEOADD`, `GEOSEARCH` |

HyperLogLog and bitmap are special uses of a string, and a geo index is a sorted set.

---

## 2. Strings

A string holds bytes: text, a number, JSON, a picture. The limit is 512 MB, but large values are a bad idea, because the main thread has to copy them.

```text
SET price:42 1990 EX 60        write, and expire in 60 seconds
SET lock:42 token NX PX 5000   only if the key does not exist
SET state paid IFEQ open       only if the value is "open" now (since 8.1)
INCRBY stock:42 -3             a number, changed by the server
MSET a 1 b 2                   several keys in one step
```

`SET` replaces everything, also a value of another type and an old expiry time. `KEEPTTL` keeps the expiry time.

**Numbers are text with a promise.** `INCR` works if the text is a whole number within 64 bits. Then the server changes it itself, and parallel clients lose nothing. Do not read the number, add one in your program and write it back.

**JSON in a string** is fine if you always read and write the whole object. To change one field, two programs would read the same old object, and the second one would overwrite the change of the first. Use a hash, or the JSON type from [Module 08](08-json-bloom-filters-and-search.md).

---

## 3. Hashes, lists and sets

**A hash** is a small record: fields with values.

```text
HSET user:42 name Ada city London
HGET user:42 city              "London"
HINCRBY user:42 logins 1       change one field
```

One hash needs much less memory than one key per field. In our measurement 10,000 users with five short fields took 267 bytes per user as strings and 143 bytes as a hash. Every key brings its own entry in the main table; the fields of a small hash lie side by side. Since 9.0 a single field can expire ([Module 03](03-expiry-eviction-and-memory.md)).

**A list** is a chain with two ends. Adding and taking at an end is fast, whatever the length. An access in the middle has to walk. `BLPOP` waits until there is something, so a worker does not have to ask again and again. The element is gone after that, even if the worker dies. [Module 06](06-pubsub-streams-and-queues.md) shows safer queues.

**A set** holds each member once and has no order. `SADD` returns how many members were new, which makes it a simple test for "the first time". `SINTER` and `SUNION` combine sets. They cost as much as the sets are large, so use `SINTERCARD … LIMIT 100` if you only need to know whether there are at least 100 common members.

---

## 4. Sorted sets

Every member has a number, its score. The members are always sorted by score, and members with the same score by their bytes:

```text
ZADD board 1500 ada 1200 bob 1500 cyd
ZRANGE board 0 -1 REV WITHSCORES     cyd 1500, ada 1500, bob 1200
ZRANK board bob                      0
ZRANGE board 1300 +inf BYSCORE       ada, cyd
```

The score can be points, a price or a time. With a time as the score, a sorted set becomes a list of appointments: "everything that is due" is one `ZRANGE … BYSCORE`.

**Two traps.**

- "Sorted by bytes" is not the order of people. `player:10` comes before `player:9`, and `Z` before `a`. If the order of equal scores matters, put it into the score or give the numbers leading zeros.
- A score is a 64-bit floating-point number. Whole numbers are exact only up to 2⁵³. An ID with 18 digits as the score gets rounded without any warning.

### How the server finds a rank

A large sorted set has two structures. A hash table finds the score of a member. A tree keeps the order. Up to 9.1 this was a skip list; 9.2 uses a **B+ tree**, and `OBJECT ENCODING` says `btree`.

A leaf of the tree holds up to 61 members in order. An inner node holds up to 61 children, and for each child it knows how many members are below it. These counts answer "on which place is Ada?" without walking over all members before her:

```mermaid
flowchart TD
    R["Root: left 120, middle 95, right 110"] --> A["120 members"]
    R --> B["95 members: 40, 55"]
    R --> C["110 members"]
    B --> D["40 members"]
    B --> E["55 members: Ada is number 7 here"]
    E --> F["Rank of Ada = 120 + 40 + 7 = 167"]
```

<!-- algorithm: RANK-OF lib=../examples/lib/02-ranked-tree.ts#RankedTree -->

```text
RANK-OF(root, x)
1  node ← root, before ← 0
2  while node is an inner node do
3      // invariant: before members lie to the left of node, and x can only be below node
4      i ← the last child whose lowest member is not greater than x, or the first child
5      before ← before + the sizes of children 1 to i − 1
6      node ← child i
7  p ← position of the first member in node that is not smaller than x, found by halving
8  if the member at p is x then return before + p
9  return MISSING
```

An insert walks the same way down, puts the member into the leaf and adds one to each count on the way back. A full leaf is cut in half, and its parent gets one more child. So all leaves stay on the same level, and a million members need only four levels.

**Optimizations:** many members per node mean few steps, and the entries of a node lie together in memory, so one access brings several of them into the processor's cache. A skip list needs an own piece of memory with several pointers for each member; the tree shares its pointers among up to 61 members, which saves memory. The price is work inside a node: an insert moves up to 60 entries. The server also writes the score as eight bytes that sort like the number. Then one comparison of bytes covers score and member. When many members are deleted, leaves become sparse; the server packs them together, while our teaching version only removes empty ones.

The code is in [TypeScript](../examples/lib/02-ranked-tree.ts), [Python](../examples/python/lib/ranked_tree.py) and [Scala](../examples/scala/lib/RankedTree.scala). A property test compares it with a sorted array after random inserts and deletes, and a live test compares it with `ZRANGE` and `ZRANK`.

---

## 5. Path hashes

Some data is a tree: folders, web addresses, categories, phone prefixes. The typical question is: **which stored entry is nearest above this path?** A rule for `/shop` also applies to `/shop/shoes`, unless `/shop/shoes` has its own.

With ordinary keys you would ask for `/shop/shoes/red`, then `/shop/shoes`, then `/shop`. A path hash, new in 9.2, answers in one step:

```text
PHMSET routes app FIELDS 1 backend main app/api FIELDS 1 backend api
PHPREFIXES routes app/api/v1 COUNT 1 FIELDS 1 backend
1) 1) "app/api"
   2) 1) "api"
```

One key holds many paths, and each path has its own fields and values, like a small hash.

| Task                                  | Command                    |
| ------------------------------------- | -------------------------- |
| Read exactly this path                | `PHGET`, `PHGETALL`        |
| All stored paths above, nearest first | `PHPREFIXES`               |
| Everything below a path               | `PHPATHSCAN … PREFIX app/` |
| Delete a path with everything below   | `PHPATHDEL … WITHSUBPATHS` |

The server keeps the paths in a radix tree: a tree in which paths with the same beginning share the nodes for that beginning. To find all prefixes, it walks down once:

<!-- algorithm: PATH-PREFIXES lib=../examples/lib/02-path-tree.ts#PathTree -->

```text
PATH-PREFIXES(root, query)
1  node ← root, found ← empty list
2  for length ← 0 to number of bytes in query do
3      // invariant: node is reached by the first length bytes of query,
4      //            and found holds every shorter stored prefix, longest first
5      if node has a value then put (first length bytes, value) in front of found
6      if length = number of bytes in query then return found
7      node ← child of node for the next byte of query
8      if there is no such child then return found
```

**Optimizations:** the number of steps depends on the length of the query, not on the number of stored paths. Our version has one node per byte. The server joins chains without branches into one node, which saves memory and accesses, but an insert may then have to split a node. For only the longest match, keep one result instead of a list.

The code is in [TypeScript](../examples/lib/02-path-tree.ts), [Python](../examples/python/lib/path_tree.py) and [Scala](../examples/scala/lib/PathTree.scala).

> [!WARNING]
> A prefix is compared byte by byte. The server does not know that `/` separates parts. `app` is a prefix of `app/api`, but also of `apple`. Store the paths with a slash at the end, `app/` and `app/api/`, and ask in the same form.

An expiry time belongs to the whole key, not to one path. In a cluster all paths of one key live on one server.

---

## 6. Counting and marking

**HyperLogLog** answers "about how many different ones?" It never stores the members. It hashes each one and remembers, in 16,384 small counters, the rarest pattern it has seen. The result needs at most about 12 KB, for a thousand or a billion visitors, and has a standard error of 0.81 %. You cannot ask whether one visitor was there, and you cannot remove one.

**A bitmap** is a string in which you set single bits. With numbered users, `SETBIT seen:2026-12-24 <number> 1` costs one bit per user. `BITCOUNT` counts, and `BITOP AND` finds the users who came on both days. The string reaches up to the highest number that you set. One user with the number 80,000,000 costs 10 MB, even if nobody else is in it. For few users with large numbers, a set is smaller.

**A geo index** turns longitude and latitude into one number, so that near places often have near numbers, and stores it as the score of a sorted set. `GEOSEARCH` then reads a few ranges and checks the real distance. Since 9.0 it also accepts a polygon.

---

## 7. How it is stored

Each type has a packed form for small collections and an indexed form for large ones. `OBJECT ENCODING key` shows it:

| Type | Packed | Limit | Large |
| --- | --- | --- | --- |
| Hash | `listpack` | 512 fields, each part up to 64 bytes | `hashtable` |
| Sorted set | `listpack` | 128 members, up to 64 bytes | `btree` |
| Set of whole numbers | `intset` | 512 members | `listpack` or `hashtable` |
| Other set | `listpack` | 128 members, up to 64 bytes | `hashtable` |
| List | `listpack` | about 8 KB | `quicklist`, a chain of listpacks |
| String | `int`, `embstr` | whole number; short text | `raw` |

A **listpack** is one piece of memory with all entries in a row. There are no pointers, so it is small. To find a field, the server reads from the start. With 20 fields that is faster than an index; with 20,000 it would not be.

The conversion happens during a write, when one limit is exceeded. **For hashes, sets and sorted sets it is not undone.** Only a list goes back to `listpack` when it has become small again. A [live test](../examples/integration/02-data-types.test.ts) removes 129 of 130 members and still finds `btree`. One field with 65 bytes converts the whole hash.

The limits are settings, for example `hash-max-listpack-entries`. A higher limit saves memory and makes each access slower. Change it only after a measurement. `MEMORY USAGE key` shows the size of one key.

---

## 8. Then vs now

| Then | Now |
| --- | --- |
| `ziplist` in articles and settings | `listpack` since version 7. The old setting names still work |
| A sorted set is a skip list | A B+ tree since 9.2. `OBJECT ENCODING` says `btree`, so scripts that look for `skiplist` find nothing |
| `ZRANGEBYSCORE`, `ZREVRANGE`, `ZRANGEBYLEX` | `ZRANGE` with `BYSCORE`, `REV` and `BYLEX` |
| An empty answer from `ZRANGE` can mean "no key" or "nothing in this range" | Since 9.2 `ZRANGE … XX` returns null if the key is missing. `SISMEMBER … XX` returns −1 |
| `GETSET`, `SETEX`, `SETNX`, `HMSET` | `SET` with `GET`, `EX` or `NX`, and `HSET` |
| `ZRANGEBYSCORE z ( +inf` with a forgotten number was read as 0 | Since 9.2 a bare `(` is an error |

**Pitfall during an upgrade:** servers of an older version do not know path hashes. Do not use the new type before all replicas run 9.2 and going back is no longer planned.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: One long description makes the bill double**

- **Naive assumption / failure mode:** Millions of products are stored as small hashes. A new release adds the field `description` with 200 characters.
- **Mechanism and observable signal:** One value over 64 bytes converts the whole hash; `OBJECT ENCODING` changes from `listpack` to `hashtable`, and `used_memory` grows much more than the texts themselves explain.
- **Production practice and trade-off:** Put long texts into their own keys, or raise `hash-max-listpack-value` after a measurement; an own key needs a second read, and a higher limit makes each access to a field slower.

**Case 2: The ranking that nobody can explain**

- **Naive assumption / failure mode:** A game stores points as the score and expects that, with equal points, the player who was first stays in front.
- **Mechanism and observable signal:** Equal scores are ordered by the bytes of the name, and with `REV` in the opposite order; "ada" stands before "Zoe", and after a rename a player changes place without playing.
- **Production practice and trade-off:** Build the score from points and time, for example points × 2³¹ + (last second − current second); this leaves only 22 bits for the points before the number is no longer exact.

## Expert and Niche Boundary Cases

- **Numbers in names sort like words — Trigger:** members such as `player:9` and `player:10` have the same score. **Observable signal:** 10 stands before 9. **Blast radius:** pages of results are in an unexpected order; nothing is lost. **Decision/containment rule:** use a fixed number of digits, or put the order into the score. Proof: [`../examples/02-data-types.test.ts`](../examples/02-data-types.test.ts) › `"equal scores are ordered by the bytes of the member"`.
- **A neighbour inherits a rule — Trigger:** a path hash stores `app`, and a request asks for `apple`. **Observable signal:** the rule of `app` is applied to a path that has nothing to do with it. **Blast radius:** wrong routing or, if the entries are rights, access for the wrong people. **Decision/containment rule:** end each stored path and each query with the separator. Proof: [`../examples/02-data-types.test.ts`](../examples/02-data-types.test.ts) › `"a prefix is compared by bytes, not by path segments"`.
- **One bit, ten megabytes — Trigger:** `SETBIT` with a number that comes from outside, for example an ID with ten digits. **Observable signal:** one short command makes the server reserve and clear a large piece of memory, up to 512 MB. **Blast radius:** all clients wait, and other keys can be evicted. **Decision/containment rule:** give users small numbers of their own, and check the range before the call. Proof: non-executable — it needs a server; our live test of this module measures 10,000,001 bytes for bit 80,000,000.

## Continuity

- **Previous module:** [Module 01: Model, Protocol and First Server](01-model-protocol-and-first-server.md)
- **Next module:** [Module 03: Expiry, Eviction and Memory](03-expiry-eviction-and-memory.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 2 of the ordered route.
- **Cross-track ownership:** optional reading: [redis · Module 02](../../redis/modules/02-core-data-types-encodings-and-complexity.md) covers the types of Redis Open Source, which has some others. This track explains everything you need for Valkey.

---

## Interview Drill

<details><summary>1. When do you use a hash and when JSON in a string?</summary>

A hash if programs read or change single fields: the server changes one field, and parallel changes to other fields are safe. A string with JSON if the object is always read and written as a whole or has nested parts. See [§ 2](#2-strings).
</details>

<details><summary>2. How does a sorted set answer `ZRANK` quickly for a million members?</summary>

It has a tree whose inner nodes know how many members are below each child. The search goes down once and adds the counts of the children on the left. That is O(log n). A sorted list without counts would have to walk. See [§ 4](#how-the-server-finds-a-rank).
</details>

<details><summary>3. What is a listpack, and what makes the server give it up?</summary>

One piece of memory with all entries in a row, without pointers. The server converts it when a write exceeds the number of entries or the size of one entry. Hashes, sets and sorted sets do not convert back when they shrink; a list does when it is small again. See [§ 7](#7-how-it-is-stored).
</details>

<details><summary>4. You need the number of different visitors per day. Compare set, bitmap and HyperLogLog.</summary>

A set is exact and can list the visitors, but it stores every ID. A bitmap is exact and needs one bit per possible user, which is good for dense, small numbers. A HyperLogLog needs about 12 KB, has an error of about 0.81 % and cannot tell who was there. See [§ 6](#6-counting-and-marking).
</details>

<details><summary>5. Why can a large integer ID as a score cause wrong results?</summary>

The score is a 64-bit floating-point number and represents whole numbers exactly only up to 2⁵³. Larger ones are rounded, so two different IDs can get the same score. See [§ 4](#4-sorted-sets).
</details>

<details><summary>6. What does a path hash do that a hash cannot?</summary>

It finds all stored paths that are a prefix of a query, and everything below a path, in one command. A hash finds only exact field names. The comparison works on bytes, so the separator must be part of the stored path. See [§ 5](#5-path-hashes).
</details>

<details><summary>7. A list is used as a queue with `BLPOP`. Which guarantee is missing?</summary>

The element leaves the list before the worker has done anything. If the worker dies, the job is lost. A stream with a consumer group keeps it until it is confirmed. See [§ 3](#3-hashes-lists-and-sets).
</details>
