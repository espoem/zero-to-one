# Module 05 — Transactions, Scripts and Functions

One command is always safe: no other client can come in between. Trouble starts when your program needs two commands that belong together. Valkey has three tools for that: transactions, scripts and functions. This module shows what each of them guarantees, and what none of them does.

**After this module you can:**

- say why `EXEC` is not a transaction in the sense of a relational database;
- protect a decision with `WATCH`, `EXEC IFEQ` or a script, and choose between them;
- write a function that is safe to call twice;
- avoid the script that stops the whole server.

**You need:** [Module 03](03-expiry-eviction-and-memory.md). The example with a lease in [Module 04](04-caching.md) helps.

---

## 1. `MULTI` and `EXEC`

```text
MULTI
INCR orders           QUEUED
LPUSH queue order:1   QUEUED
EXEC                  1) 1   2) 1
```

After `MULTI` the server only collects the commands. `EXEC` runs all of them, and nobody else can run a command in between.

**What you get:** other clients see either nothing or everything. If your connection breaks before `EXEC`, nothing happens.

**What you do not get:** a rollback. There are two kinds of errors:

| Error | Example | Result |
| --- | --- | --- |
| While collecting | Unknown command, wrong number of arguments, memory full | `EXEC` refuses everything with `EXECABORT` |
| While running | `INCR` on a text | This command fails, **the others take effect** |

The second case surprises people who know SQL. There is no `ROLLBACK`, and `DISCARD` only throws away commands that did not run yet. So check the types and the input before, not after.

You also cannot use the result of the first command in the second one. All commands are fixed before the first one runs.

---

## 2. Read, decide, write

Most real tasks look like this: read the stock, decide whether there is enough, write the new stock. Between reading and writing, another client can change the stock. Then two clients sell the same last piece.

### `WATCH`

```text
WATCH stock
GET stock              1
MULTI
SET stock 0
EXEC                   null if anybody changed "stock" since WATCH
```

The server remembers for this connection which keys it watches. Each change of such a key marks the connection. `EXEC` then does nothing and returns null, and your program starts again. This is **optimistic locking**: nobody waits, but the loser has to repeat.

<!-- algorithm: EXEC lib=../examples/lib/05-transaction-store.ts#Transaction -->

```text
EXEC(watched, commands, conditions)
1  // watched holds for each key the number of changes at the time of WATCH
2  for each (key, seen) in watched do
3      if changes[key] ≠ seen then forget all watched keys, return NULL
4  for each condition do
5      if it does not hold now then forget all watched keys, return NULL
6  for each command do
7      // invariant: no other client has run a command since line 2
8      run it and note its reply, also if the reply is an error
9  forget all watched keys
10 return the replies
```

**Optimizations:** the server does not count changes. It keeps a list of watching clients for each watched key and marks them when the key changes. So `EXEC` only looks at one mark, and keys without watchers cost nothing. The price: the mark is also set if the value ends up the same, so you sometimes repeat without need. Under heavy competition most attempts fail; then use a script.

The model is in [TypeScript](../examples/lib/05-transaction-store.ts), [Python](../examples/python/lib/transaction_store.py) and [Scala](../examples/scala/lib/TransactionStore.scala). A [model check](../examples/tla/05-transaction-store.tla.ts) tries all orders of two buyers and one piece.

> [!WARNING]
> `WATCH` belongs to a connection. Modern clients such as GLIDE send the commands of all requests over one shared connection. If two requests use `WATCH` there, the `EXEC` of one request ends the watching of the other. Take a connection of your own: `client.scopedConnection` or a `ClientPool` in GLIDE.

### Conditions of `EXEC`

Since 9.2, `EXEC` can compare for itself. No `WATCH`, no connection of your own state, one round trip less:

```text
GET version:42                          7
MULTI
SET version:42 8
HSET order:42 state paid
EXEC IFEQ version:42 7                  null if the version is not 7 any more
```

`IFEQ` and `IFNE` compare a string, `NX` and `XX` ask whether a key exists. All conditions must hold.

There is one difference: `IFEQ` looks at the value now. If the state went from `open` to `closed` and back to `open`, `IFEQ` does not notice, and `WATCH` does. With a version that only grows, this cannot happen.

---

## 3. Scripts

A script is a small Lua program that runs inside the server. It can read, decide and write, and nobody comes in between:

```text
EVAL "
  local left = tonumber(redis.call('GET', KEYS[1]) or '0')
  if left < tonumber(ARGV[1]) then return -1 end
  return redis.call('DECRBY', KEYS[1], ARGV[1])
" 1 stock:42 2
```

- `KEYS` holds the names of the keys, `ARGV` all other values. The number after the script says how many keys follow. **Name every key there.** A cluster uses this list to find the right server.
- Never build the text of the script from your values. That is an injection risk, and each variant fills the script cache.
- `redis.call` stops the script when a command fails, `redis.pcall` returns the error to the script. `server.call` is the Valkey name of the same function.

**`EVALSHA`** sends only the hash of the script. If the server does not know it, it answers `NOSCRIPT`, and the client sends the text. This cache is empty after a restart and can lose scripts, so your program must always be able to send the text again. GLIDE's `Script` class does this.

**No rollback here either.** If a script fails in the middle, the writes before that stay. Check everything first, then write.

**Replicas** do not run the script. They get the single writes that it made. So a script may use the time or random numbers.

---

## 4. Functions

A script belongs to the program. A **function** belongs to the server: you load it once under a name, it is saved with the data, and it goes to the replicas.

This library holds back stock for a customer who has not paid yet. The full file is [`stock.lua`](../examples/functions/stock.lua):

```lua
#!lua name=stock

local function reserve(keys, args)
  local id, amount, seconds = args[1], tonumber(args[2]), tonumber(args[3])
  local left = tonumber(server.call('GET', keys[1]) or '0')
  local member = amount .. ':' .. id
  -- A repeated call with the same ID takes nothing again.
  if server.call('ZSCORE', keys[2], member) then return left end
  if left < amount then return -1 end
  local now = tonumber(server.call('TIME')[1])
  server.call('ZADD', keys[2], now + seconds, member)
  return server.call('DECRBY', keys[1], amount)
end

server.register_function('stock_reserve', reserve)
```

```bash
cat stock.lua | valkey-cli -x FUNCTION LOAD REPLACE
valkey-cli FCALL stock_reserve 2 stock:42 reserved:42 order-7 2 600
```

Look at the third step. A client whose request timed out does not know if it worked, and calls again. The function recognizes the ID and takes nothing twice. **Every function that takes or gives something needs such an ID.**

A function that only reads gets the flag `no-writes`. Then replicas may run it with `FCALL_RO`.

|           | Script               | Function                                          |
| --------- | -------------------- | ------------------------------------------------- |
| Lives in  | The program          | The server, saved and replicated                  |
| Called by | Text or hash         | Name                                              |
| Change    | With the program     | `FUNCTION LOAD REPLACE`, for all programs at once |
| Good for  | Logic of one service | Logic that several services share                 |

During a release, old and new versions of your program run side by side. A script moves with its program. A function changes for both at the same moment, so a new version must accept the old arguments, or it needs a new name.

---

## 5. Do not stop the server

A script runs on the main thread. While it runs, everyone waits. After `busy-reply-threshold`, five seconds by default, the server answers other clients with `BUSY`, but it does not stop the script.

- `SCRIPT KILL` or `FUNCTION KILL` ends it, but **only if it has not written anything yet**.
- After a write, only `SHUTDOWN NOSAVE` remains, and that loses the data since the last save.

So keep the work of a script small and with a fixed limit. The function `stock_release_expired` in our library frees at most 100 reservations per call. The caller repeats until it returns 0.

---

## 6. Which one?

| Task | Tool |
| --- | --- |
| Change one value depending on its present value | One command: `SET … IFEQ`, `DELIFEQ`, `INCRBY`, `ZADD … GT` |
| Several writes together, no decision | `MULTI` … `EXEC` |
| Several writes, only if a version is unchanged | `EXEC IFEQ` |
| A decision that needs several keys or some arithmetic | Script or function |
| A decision that needs another system, such as a database | None of them. Use an ID that makes a repetition harmless, or an outbox |

Look for a single command first. It is faster, and there is nothing to maintain.

In a cluster all keys of a transaction, script or function must be in the same hash slot. The same server is not enough. Names with the same part in braces, such as `stock:{42}` and `reserved:{42}`, guarantee that ([Module 11](11-cluster.md)).

---

## 7. Then vs now

| Then | Now |
| --- | --- |
| `WATCH` for every check of a version | `EXEC IFEQ`, `IFNE`, `NX`, `XX` since 9.2 |
| Three lines of Lua to compare and set or delete | `SET … IFEQ` since 8.1, `DELIFEQ` since 9.0 |
| Scripts were sent to replicas as text and had to give the same result everywhere | Only their writes are sent, since version 7 |
| `redis.call` | `server.call`; the old name still works |
| `SCRIPT LOAD` at the start of each program | Functions for shared logic, or a client that handles `NOSCRIPT` |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Half a transaction**

- **Naive assumption / failure mode:** A program books an order with `MULTI`, `DECRBY stock`, `LPUSH orders`, `EXEC` and expects all or nothing.
- **Mechanism and observable signal:** After a release `orders` is a stream, so `LPUSH` fails with `WRONGTYPE`; the stock goes down, but no order appears, and the program ignored the error inside the list of replies.
- **Production practice and trade-off:** Check each reply of `EXEC`, and use a function that tests the types before the first write; the function is one more thing to release.

**Case 2: The shared connection**

- **Naive assumption / failure mode:** A web server uses `WATCH` with one global client, and all tests with a single user pass.
- **Mechanism and observable signal:** Under load the commands of many requests mix on one connection; `EXEC` of one request ends the watch of another one, and now and then a piece is sold twice.
- **Production practice and trade-off:** Replace it with `EXEC IFEQ` or a script, or take a connection of your own; own connections cost memory on the server.

**Case 3: The cleanup that stopped the shop**

- **Naive assumption / failure mode:** A script deletes all old carts in one loop. In the test there were 200.
- **Mechanism and observable signal:** In production there are two million; all clients get `BUSY`, and `SCRIPT KILL` answers `UNKILLABLE` because the script has already deleted something.
- **Production practice and trade-off:** Handle a fixed number per call and repeat from outside; the cleanup is no longer one step, so readers can see a state in between.

## Expert and Niche Boundary Cases

- **There and back again — Trigger:** a value changes and returns to its old value between reading and `EXEC`. **Observable signal:** `EXEC IFEQ` runs, while `WATCH` would have cancelled. **Blast radius:** a decision is based on an old state that only looks like the present one. **Decision/containment rule:** compare a version that only grows, not a state. Proof: [`../examples/05-transactions.test.ts`](../examples/05-transactions.test.ts) › `"IFEQ does not see a change that was undone, WATCH does"`.
- **An error among the replies — Trigger:** one command of a transaction fails while it runs. **Observable signal:** `EXEC` itself succeeds, and one element of its reply is an error. **Blast radius:** the other changes stay. **Decision/containment rule:** look at every element; in GLIDE pass `raiseOnError = true`, but remember that the writes happened anyway. Proof: [`../examples/05-transactions.test.ts`](../examples/05-transactions.test.ts) › `"a failed command does not undo the others"`.
- **The watched key expires — Trigger:** a watched key has an expiry time that ends before `EXEC`. **Observable signal:** `EXEC` returns null although no client changed the key. **Blast radius:** one repetition. **Decision/containment rule:** treat null as "read again", never as an error. Proof: non-executable — it needs the clock of a server; the documentation of `WATCH` names expiry and eviction as changes.

## Continuity

- **Previous module:** [Module 04: Caching](04-caching.md)
- **Next module:** [Module 06: Pub/Sub, Streams and Queues](06-pubsub-streams-and-queues.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 5 of the ordered route.
- **Cross-track ownership:** optional reading: [data-systems · Module 05](../../../architecture/data-systems/modules/05-transactions-acid-and-isolation-levels.md) explains isolation levels of databases.

---

## Interview Drill

<details><summary>1. What does `EXEC` guarantee, and what is missing compared with SQL?</summary>

All commands run without another client in between. There is no rollback: if one command fails while running, the others stay. And you cannot use a result inside the same transaction. See [§ 1](#1-multi-and-exec).
</details>

<details><summary>2. How does `WATCH` work, and what does null from `EXEC` mean?</summary>

The server marks the connection when a watched key changes. `EXEC` then does nothing and returns null. The program reads again and repeats. See [§ 2](#watch).
</details>

<details><summary>3. Why is `WATCH` dangerous with a client that shares one connection?</summary>

Watching belongs to the connection. An `EXEC` of another request on the same connection ends it. Use an own connection, `EXEC IFEQ` or a script. See [§ 2](#watch).
</details>

<details><summary>4. A script fails in its third command. What is the state of the data?</summary>

The writes of the first two commands stay. So a script should check everything before the first write. See [§ 3](#3-scripts).
</details>

<details><summary>5. When do you choose a function instead of a script?</summary>

When several services share the logic, or when it should be saved and replicated with the data. A script is simpler when only one program needs it, because it is released together with this program. See [§ 4](#4-functions).
</details>

<details><summary>6. A script runs for a minute. What do the other clients see, and how do you end it?</summary>

First they wait. After five seconds they get `BUSY`. `SCRIPT KILL` ends the script if it has not written anything. After a write only `SHUTDOWN NOSAVE` is left. See [§ 5](#5-do-not-stop-the-server).
</details>

<details><summary>7. A client calls a function and gets a timeout. May it call again?</summary>

Only if the function recognizes the repetition, for example by an ID that it stores together with its effect. See [§ 4](#4-functions).
</details>
