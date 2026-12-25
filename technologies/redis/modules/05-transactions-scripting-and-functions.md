# Module 05 — Atomicity: Transactions, Lua Scripts and Functions

A single Redis command is atomic. Real operations rarely fit in one command: "decrement stock if positive and record the order", "release the lock if I still own it", "refill a token bucket and take a token". Redis offers three tools for grouping work: `MULTI/EXEC` transactions, optimistic concurrency with `WATCH`, and server-side code (Lua scripts with `EVAL`, and since 7.0 Functions). This module gives their exact semantics, which differ from SQL transactions in ways that cause real bugs, and the operational risks of running code on the single command thread.

> [!NOTE]
> **How this fits to the word "transaction".** In SQL, a transaction either happens completely or not at all, and isolation levels say what parallel transactions may see of each other. In Redis, `MULTI/EXEC` and scripts run one after the other on one thread, so they never see each other half done. But an error in the middle does **not** undo the commands before it, and whether the result survives a crash depends only on the persistence settings ([module 09](09-persistence-rdb-aof-and-backup.md#5-durability-guarantees-and-data-loss-windows)).

**Executable proofs:** [`examples/ts/05-transactions-and-scripting.test.ts`](../examples/ts/05-transactions-and-scripting.test.ts) runs a `MULTI/WATCH` model ([`lib/multi.ts`](../examples/ts/lib/multi.ts)) and the track's Lua files ([`examples/lua/`](../examples/lua/)) inside an embedded Lua interpreter ([`lib/lua.ts`](../examples/ts/lib/lua.ts)); [`examples/ts/integration/05-transactions-scripting.test.ts`](../examples/ts/integration/05-transactions-scripting.test.ts) runs the same scripts with `EVAL` on a real server.

---

## 1. `MULTI`/`EXEC`: isolation without rollback

### 1.1 Operational semantics

```text
state per connection: queue ← NIL, dirty ← false, watched ← {}

MULTI            → if queue ≠ NIL: error "MULTI calls can not be nested"; queue ← []; reply +OK
<cmd> while queue ≠ NIL:
                   if cmd unknown or wrong arity: dirty ← true; reply error     ▷ queue-time error
                   else queue.append(cmd); reply +QUEUED
EXEC             → if dirty: reply -EXECABORT; reset                            ▷ nothing runs
                   if any watched key changed since WATCH: reply nil (null array); reset
                   else run every queued command back to back, with no other client in between;
                        reply an array with one reply per command (errors included); reset
DISCARD          → drop the queue; reset
reset            → queue ← NIL; dirty ← false; watched ← {}                     ▷ EXEC/DISCARD always UNWATCH
```

Inside the Redis C codebase (`server.h`, `multi.c`), the command queue and transaction flags live directly on the client structure (`client *c`):

- **Command queue (`c->mstate`)**: A `multiState` struct holding a dynamically sized array `multiCmd *commands`, an integer `count`, and accumulated command flags.
- **Queueing vs Dispatch**: When `c->flags & CLIENT_MULTI` is set, incoming commands are not executed immediately. The server parses arguments and verifies command existence and arity against the global command table. If valid, Redis allocates a `multiCmd` slot, references the argument `robj` pointers, and responds with `+QUEUED`.
- **The dirty execution flag (`CLIENT_DIRTY_EXEC`)**: If command lookup fails (unknown command) or argument arity is invalid, Redis sets `c->flags |= CLIENT_DIRTY_EXEC` on the client and replies with an error immediately. When `EXEC` is subsequently called, Redis inspects this flag. If set, execution is aborted unconditionally with `-EXECABORT Transaction discarded because of previous errors.`, dropping all queued operations.
- **The dirty CAS flag (`CLIENT_DIRTY_CAS`)**: When any key watched by this client is modified by a concurrent write, expiry, or eviction, the server sets `c->flags |= CLIENT_DIRTY_CAS`. On `EXEC`, if this flag is present, the queue is cleared without executing any commands and returns a null reply (RESP2 `*-1\r\n`, RESP3 `_\r\n`).
- **Memory impact of large queues**: Queued commands hold live references to argument objects in RAM. An unconstrained pipeline generating millions of queued writes inside `MULTI` fills the memory of the server. `CLIENT LIST` shows it as `multi-mem`; only `maxmemory-clients` limits it.

### 1.2 What you get and what you do not

| Property | `MULTI/EXEC` | SQL transaction |
| --- | --- | --- |
| Isolation | **Serial**: no other command interleaves during `EXEC` | Depends on isolation level |
| Atomicity on runtime error | **No rollback**: `INCR` on a non-integer fails, the commands before _and after_ it are applied | Rolls back |
| Atomicity on queue-time error | Whole transaction discarded (`-EXECABORT`, since 2.6.5) | — |
| Reading inside the transaction | No: queued commands return `QUEUED`; you cannot branch on a value read in the same transaction | Yes |
| Durability | Whatever `appendfsync` gives; `EXEC` is written to the AOF as one `MULTI…EXEC` block, and a truncated block is discarded on load | WAL fsync at commit |

The hermetic test and the integration test both show `SET a; INCR <string>; SET b`: `a` and `b` are set, the middle command returns an error inside the `EXEC` reply. Client libraries differ in how they surface this: `multi().exec()` of `node-redis` rejects with a `MultiErrorReply` when any command failed, which is easily read as "nothing was applied". The other replies are in its fields `replies` and `errorIndexes`. The integration test therefore reads the raw `EXEC` reply with the track's own RESP parser.

Redis's omission of transaction rollback is a deliberate architectural trade-off grounded in three principles:

1. **Memory overhead of undo logs**: Relational databases achieve rollback by recording undo logs (ARIES recovery protocol), retaining previous tuple versions (MVCC), and tracking inverse operations for every mutation (e.g., inverting bit operations, sorted set score deltas, hash field updates, HyperLogLog register merges). In an in-memory data-structure server, maintaining an in-memory undo log would nearly double allocation overhead and introduce significant cache-line bouncing on hot mutation paths.
2. **Absence of runtime concurrency deadlocks**: In SQL databases, transactions execute concurrently across multiple worker threads and must roll back when deadlocks or serializability conflicts are detected dynamically. In Redis, `EXEC` executes serially on the single command thread. Concurrency conflicts _never occur during EXEC_; all isolation conflicts are resolved before execution begins via `WATCH` and `CLIENT_DIRTY_CAS`.
3. **Bug classification**: Redis command failures at runtime (such as `WRONGTYPE Operation against a key holding the wrong kind of value` or incrementing a non-numeric string) are considered software programming errors that must be caught during development and unit testing, rather than recoverable operational conditions.

In practice: **validate before you write**, or move the logic into a script that validates first.

### 1.3 Pipelining a transaction

`MULTI` … `EXEC` costs one round trip per command unless pipelined. Clients send the whole block in one write and read all replies at once. In Cluster all keys in a transaction must hash to the same slot (`-CROSSSLOT` otherwise; [module 11](11-redis-cluster.md#2-hash-tags-and-multi-key-operations)).

---

## 2. `WATCH`: optimistic concurrency (check-and-set)

`WATCH k1 k2 …` marks keys on the connection. If any watched key is **modified** before `EXEC` (by another client, by this client outside the transaction, by expiry, by eviction, by `FLUSHDB`, or by `SWAPDB`), `EXEC` returns a null reply and runs nothing. The pattern is a retry loop:

```text
CAS-DECREMENT(key, amount):
  repeat
     WATCH key
     v ← GET key                                  ▷ normal command, executes immediately
     if v < amount: UNWATCH; return "insufficient"
     MULTI; SET key (v − amount); r ← EXEC
  until r ≠ NIL                                   ▷ NIL = someone changed key; retry
  return "ok"
```

- **Contention**: under heavy write contention on the same key the loop retries repeatedly (livelock-ish); add back-off, or use a script, which never retries.
- **Expiry counts as modification** (since 6.0.9 a key that expires between `WATCH` and `EXEC` aborts the transaction); a key that does not exist at `WATCH` and is created later also aborts.
- **`WATCH` must be on the same connection as `MULTI/EXEC`**. With a pooled client, check out a dedicated connection (for example `client.duplicate()` in `node-redis`).

The hermetic tests model the per-key modification counter that `WATCH` compares; the integration test shows `EXEC` returning nil after another connection's `INCRBY`.

### 2.1 Internal mechanics of `WATCH` and dirty-key tracking

The server implements optimistic concurrency using two cross-referenced C data structures:

- **Database watched registry (`db->watched_keys`)**: Each database (`redisDb`) maintains a hash table mapping watched `robj *key` pointers to a linked list of `client *` pointers monitoring that key.
- **Client watched list (`c->watched_keys`)**: Each client maintains a list of `watchedKey` structures pointing back to the database and keys it watches. This allows $O(K)$ cleanup when a client disconnects or runs `UNWATCH`, `EXEC`, or `DISCARD`.
- **The modification hook (`touchWatchedKey`)**: Whenever any command mutates a key, Redis calls `signalModifiedKey(db, key)`, which invokes `touchWatchedKey(db, key)`. This iterates over the registered clients and sets `c->flags |= CLIENT_DIRTY_CAS`.

Modification events that trigger `touchWatchedKey`:

1. **Direct writes and increments**: Any `SET`, `INCR`, `HSET`, `LPUSH`, or `ZADD` modifying the key.
2. **Key expiration**: Both active expiration (`serverCron` / fast cycle) and lazy passive expiration on access trigger `touchWatchedKey`. Since Redis 6.0.9, an expired key touched before `EXEC` reliably aborts the transaction.
3. **Memory eviction**: When memory reaches `maxmemory` and an eviction policy frees a watched key, `touchWatchedKey` is triggered.
4. **Administrative flush and renames**: `FLUSHDB`, `FLUSHALL`, and `SWAPDB` invalidate the watched keys that exist (for `SWAPDB`, in either database). `RENAME src dst` touches both the source and destination keys.
5. **Non-existent keys**: If a client runs `WATCH missing_key` and a concurrent client subsequently creates `missing_key`, `touchWatchedKey` fires and aborts the waiting transaction.

---

## 3. Lua scripting: `EVAL` and `EVALSHA`

### 3.1 Semantics

`EVAL script numkeys key… arg…` runs a Lua 5.1 script atomically on the command thread. The script receives `KEYS` and `ARGV` arrays and calls commands with `redis.call(...)` or `redis.pcall(...)`.

- **Atomicity**: no other command runs while the script runs. The integration test runs 20 connections × 25 read-modify-write scripts concurrently (`GET`, add one, `SET`) and ends with exactly 500: no lost update, which the same logic done client-side would not guarantee.
- **No rollback** again: if a script writes and then raises an error, the earlier writes stay (`partial_write.lua`, tested hermetically and on the server). Structure scripts as _validate everything, then write_ (`transfer.lua`).
- **Declare every key in `KEYS`**. It is required for Cluster routing (all keys in one slot) and for ACL key checks, and it documents the script's footprint. Accessing undeclared keys works on a standalone server but breaks in Cluster.

#### `redis.call` vs `redis.pcall`

| Behavior | `redis.call(...)` | `redis.pcall(...)` |
| --- | --- | --- |
| On command success | Returns converted Lua representation | Returns converted Lua representation |
| On runtime command error (e.g. `WRONGTYPE`) | Raises Lua runtime error; unwinds call stack; halts script immediately | Traps error; returns Lua table `{err = "ERR ..."}`; script continues |
| On syntax error / wrong arity | Raises Lua runtime error; script terminates | Returns `{err = "ERR ..."}` table |
| On memory limit (`OOM`) | Raises Lua runtime error; script terminates | Returns `{err = "OOM ..."}` table |
| Effect on earlier writes | Writes executed before the call remain committed (**no rollback**) | Script can inspect error and execute compensating logic |

Use `redis.call` when an unexpected error should fail fast. Use `redis.pcall` when handling expected edge cases (e.g., testing if a key is a specific type or handling optional operations) where Lua logic must inspect the error message and proceed gracefully.

### 3.2 Type conversion

| Redis reply → Lua | Lua value → Redis reply |
| --- | --- |
| integer → number | number → integer (**truncated**: return `tostring(x)` for floats) |
| bulk string → string | string → bulk string |
| nil bulk / nil array → `false` | `false` / `nil` → nil |
| array → table | table with array part → array, **stopping at the first `nil`** |
| status → `{ok = "OK"}` | `{ok = "…"}` / `redis.status_reply("…")` → status |
| error → raises (`call`) or `{err = "…"}` (`pcall`) | `{err = "…"}` / `redis.error_reply("…")` → error |
| — | `true` → integer 1 |

The hermetic conversion test checks the four that cause bugs: `false` comes back as nil, `true` as 1, `3.99` as 3, and `{1, 2, nil, 4}` as `[1, 2]`. A missing key read with `redis.call('GET', k)` is `false`, not `nil`, so `if redis.call('GET', k) == nil` is never true.

### 3.3 `EVALSHA` and the script cache

`SCRIPT LOAD src` returns the SHA-1 of the source; `EVALSHA sha …` runs it without resending the body. The cache is **volatile**: it is emptied on restart and by `SCRIPT FLUSH`, it keeps only the last 500 scripts that came with `EVAL` (since 7.4; scripts from `SCRIPT LOAD` stay), and a replica promoted after failover or a newly added Cluster node may not have it. Clients must handle `-NOSCRIPT` by falling back to `EVAL` (or `SCRIPT LOAD` then retry). The integration test shows `NOSCRIPT` before loading and the SHA equal to `sha1(source)`. Most clients implement this fallback (`node-redis` `defineScript`, `ioredis` `defineCommand`).

### 3.4 Determinism, replication and the sandbox

**Then vs now: script replication.** Up to Redis 4, scripts were replicated _verbatim_: replicas and the AOF re-executed the script, so scripts had to be deterministic (no `TIME`, no `SRANDMEMBER` before writes, sorted output from set commands). Redis 3.2 introduced _effects replication_ (`redis.replicate_commands()`), 5.0 made it the default, and **7.0 removed verbatim replication**: the write commands a script performs are propagated wrapped in `MULTI/EXEC`. Consequence: scripts may call `TIME` and random commands freely today; but passing `now` as an argument (as `token_bucket.lua` does) still makes scripts testable and keeps a single clock authority.

The sandbox forbids global variables (creating one raises an error), exposes only safe libraries (`base`, `table`, `string`, `math`, `struct`, `cjson`, `cmsgpack`, `bit`, `os.clock`), and freezes time for expiry checks during execution ([module 03](03-keys-expiry-eviction-and-memory.md#13-time-inside-scripts-and-transactions)).

#### Sandbox isolation and global variable protection

Redis initializes an isolated Lua 5.1 VM instance (`luaCreateInterpreter`). Dangerous standard libraries (`io`, `debug`, and dynamic loading via `package.loadlib`) are expunged from the environment. Of `os`, only `os.clock` is left. Two guards keep scripts from changing the global state for the next call:

- The table of globals is read-only since 7.0. `count = 0` without `local` fails with `Attempt to modify a readonly table`.
- Reading a name that does not exist fails with `Script attempted to access nonexistent global variable 'count'`.

Every variable used within a script must be explicitly declared `local` (e.g. `local count = 0`).

#### PRNG determinism and random seeds

Redis replaces Lua's `math.random` and `math.randomseed` with its own generator. It starts from a fixed value, so after a restart the numbers come in the same order again. Never use it for tokens, passwords or a fair draw. Create such values in the client and pass them in `ARGV`.

### 3.5 Read-only scripts and script flags

- `EVAL_RO`/`EVALSHA_RO` (7.0+) run scripts that must not write; they can be routed to replicas. They do **not** belong to the ACL category `@read`: a user needs `@scripting` or the command itself (`+eval_ro`), plus the commands that the script calls.
- A **shebang** first line declares flags: `#!lua flags=no-writes,allow-stale`. Flags tell the server whether the script may run on a replica, under `maxmemory` pressure (`allow-oom`), or across slots in Cluster (`allow-cross-slot-keys`, discouraged).

---

## 4. Functions (Redis 7.0+)

Functions turn scripts into named, versioned server-side libraries:

```lua
#!lua name=locks
redis.register_function('release_if_owner', function(keys, args)
  if redis.call('GET', keys[1]) == args[1] then return redis.call('DEL', keys[1]) end
  return 0
end)
redis.register_function{function_name = 'peek', callback = function(keys) return redis.call('GET', keys[1]) end,
                        flags = {'no-writes'}}
```

`FUNCTION LOAD [REPLACE] <code>` then `FCALL release_if_owner 1 lock:x token` (or `FCALL_RO` for `no-writes` functions).

|  | `EVAL` scripts | Functions |
| --- | --- | --- |
| Identity | SHA-1 of the source | Library name + function names |
| Persistence | Script cache: lost on restart | **Stored in RDB and AOF**, and replicated to replicas |
| Deployment | Every client ships the source; `NOSCRIPT` handling needed | Deployed once (`FUNCTION LOAD`), like a stored procedure; `FUNCTION DUMP`/`RESTORE` for migration |
| Code sharing | None | Functions in one library share local helpers |
| Cluster | Per node, on demand | Must be loaded on **every** primary (and is then replicated) |

**Migration from `EVAL` to Functions**: wrap each script's body in a `register_function` callback (`KEYS` → `keys`, `ARGV` → `args`), load the library in the deployment pipeline (idempotently with `REPLACE`), switch callers to `FCALL`, and keep the library under version control, with its version in a `version()` function. The library name stays the same: `REPLACE` works by this name, and two libraries cannot register the same function. Pitfall: during a rolling deploy old clients still `EVALSHA` the old scripts; keep both paths until the rollout completes. Valkey supports Functions with the same commands (it forked after 7.0).

The integration test loads a one-function library and calls it (7.0+).

### 4.1 Function flags and execution constraints

When registering functions inside a library, developers declare configuration flags in `redis.register_function`:

- **`no-writes`**: Declares that the function performs only read operations. Enforced strictly at runtime: invoking any write command inside raises `-ERR Write commands are not allowed from read-only scripts.` Functions declaring `no-writes` can be executed on read-only replicas using `FCALL_RO`.
- **`allow-oom`**: Authorizes the function to execute even when Redis exceeds its configured `maxmemory` limit under a `noeviction` policy. Essential for data cleanup, compaction, and key pruning routines that must reclaim memory without being rejected by out-of-memory guards.
- **`allow-stale`**: Permits function execution on replicas that are currently disconnected from their master or in an inconsistent synchronization state.
- **`no-cluster`**: Restricts the function to standalone deployments, preventing unintended invocation in Redis Cluster environments.

### 4.2 Lifecycle management commands

| Command | Purpose | Production Notes |
| --- | --- | --- |
| `FUNCTION LOAD [REPLACE] <code>` | Compiles and registers a new function library | Use `REPLACE` during deployment pipelines to update function definitions atomically. |
| `FUNCTION LIST [LIBRARYNAME name] [WITHCODE]` | Inspects loaded libraries and exported function names | Returns library name, engine, functions with their flags, and with `WITHCODE` the source code. |
| `FUNCTION STATS` | Reports active running function, elapsed duration, and engine metrics | Used to detect running functions during incidents. |
| `FUNCTION DELETE <library-name>` | Unloads a library and removes all its registered functions | Replicated to all replicas and appended to AOF. |
| `FUNCTION DUMP` / `FUNCTION RESTORE` | Exports and imports binary serialized library definitions | Used for offline backups and cross-cluster migration. |

---

## 5. Blocking risk: busy scripts and `SCRIPT KILL`

A script or function runs on the command thread. While it runs, nothing else does. There is no time limit that stops it automatically; after `busy-reply-threshold` (called `lua-time-limit` before 7.0; default 5 000 ms) the server starts answering other clients with:

```text
-BUSY Redis is busy running a script. You can only call SCRIPT KILL or SHUTDOWN NOSAVE.
```

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Running: EVAL / FCALL
    Running --> Done: returns
    Running --> Busy: runtime exceeds busy-reply-threshold
    Busy --> Killed: SCRIPT KILL (no write performed yet)
    Busy --> Unkillable: SCRIPT KILL after a write
    Unkillable --> Done: script finishes by itself
    Unkillable --> [*]: SHUTDOWN NOSAVE (data since last save lost)
    Killed --> [*]
    Done --> [*]
```

- `SCRIPT KILL` (or `FUNCTION KILL`) stops a script **only if it has not written yet**: killing a script after a write would leave a half-applied operation, breaking the atomicity guarantee. Once it has written, the reply is `-UNKILLABLE`, and the only way out is waiting or `SHUTDOWN NOSAVE` (losing everything since the last persistence point).
- The integration test lowers `busy-reply-threshold` to 100 ms on a dedicated server, shows other clients getting `BUSY`, kills a read-only loop, and shows `UNKILLABLE` for a loop that wrote first.
- The pings of Sentinel also get `BUSY`; a long script can trigger a failover ([module 10](10-replication-and-sentinel.md#5-sentinel-quorum-failover-and-configuration-epochs)).

### 5.1 The script timeout hook and cooperative polling

Redis enforces `busy-reply-threshold` (or `lua-time-limit`) by installing a Lua debug execution hook (`lua_sethook`). Every 100 000 Lua VM instructions, the hook evaluates elapsed execution time:

1. **Threshold detection**: When running time exceeds `busy-reply-threshold`, Redis sets the flag `SCRIPT_TIMEDOUT` in the run context of the script.
2. **Cooperative polling (`processEventsWhileBlocked`)**: Rather than halting the Lua interpreter directly, the hook calls `processEventsWhileBlocked()` to process incoming network traffic on the event loop.
3. **Rejection of regular commands**: All standard commands arriving from clients receive `-BUSY Redis is busy running a script. You can only call SCRIPT KILL or SHUTDOWN NOSAVE.`.
4. **The `SCRIPT_WRITE_DIRTY` barrier**:
   - If the script has not performed any write commands (`redis.call` with mutating operations), `SCRIPT KILL` or `FUNCTION KILL` calls `lua_error` to terminate the script, returns an error reply to the script's caller, and restores normal server processing.
   - If the script has executed even a single write mutation, Redis sets the flag `SCRIPT_WRITE_DIRTY` in the run context. Any invocation of `SCRIPT KILL` is rejected with:
     ```text
     -UNKILLABLE Sorry the script already executed write commands against the dataset. You can either wait the script to finish or use SHUTDOWN NOSAVE.
     ```
5. **Why rollback is impossible**: Because Redis does not maintain an undo log, killing a script after a write would leave the keyspace partially modified, corrupting application-level invariants. The replicas and the AOF would receive the same half: the writes that ran are propagated also when a script ends with an error. The only remediation when a runaway write script hangs is issuing `SHUTDOWN NOSAVE`, discarding in-memory modifications and triggering a failover to a replica.

Rules: keep scripts $O(1)$ or $O(\log N)$ in the data they touch; never loop over `KEYS`/`SMEMBERS` of unbounded collections inside a script; pass bounded batches from the client instead.

---

## 6. Choosing the tool

| Need | Use |
| --- | --- |
| One atomic operation that a single command already does | The command (`SET … NX PX`, `INCREX`, `LMOVE`, `ZADD … GT`, `DELEX … IFEQ`, `HSETEX … FNX`) |
| Several writes that must not interleave, no reads needed | Pipelined `MULTI … EXEC` |
| Read, decide, write, with low contention | `WATCH` + `MULTI/EXEC` retry loop |
| Read, decide, write, with contention or complex logic | Lua script or Function |
| Logic shared across services, deployed centrally | Function library |
| Multi-key atomicity across Cluster slots | Not possible: co-locate keys with hash tags, or redesign ([module 11](11-redis-cluster.md#2-hash-tags-and-multi-key-operations)) |

**Then vs now: single-command replacements.** Many classic scripts became commands: compare-and-delete → `DELEX key IFEQ v` (8.4); bounded increment with TTL → `INCREX` (8.8); `GET` + `EXPIRE` → `GETEX` (6.2); set-if-greater on a zset → `ZADD … GT` (6.2); conditional hash writes with TTL → `HSETEX` (8.0). Prefer commands where available (no script cache, visible in `SLOWLOG` and `COMMANDSTATS` by name), but keep script fallbacks if you also run older servers. Valkey 9.2 has all of these.

### 6.1 Worked production atomic patterns

Here are four canonical patterns demonstrating correct atomic logic, edge-case validation, and error handling:

#### Pattern 1: Distributed lock release (Compare-and-Delete)

```lua
-- KEYS[1]: lock key
-- ARGV[1]: expected token (ownership proof)
local current = redis.call('GET', KEYS[1])
if current == ARGV[1] then
  return redis.call('DEL', KEYS[1])
else
  return 0
end
```

#### Pattern 2: Atomic Token Bucket rate limiting

```lua
-- KEYS[1]: bucket key (Hash storing 'tokens' and 'ts')
-- ARGV[1]: capacity (max tokens)
-- ARGV[2]: refill rate (tokens per second)
-- ARGV[3]: current timestamp (seconds, with float millisecond precision)
-- ARGV[4]: requested tokens
local capacity = tonumber(ARGV[1])
local rate = tonumber(ARGV[2])
local now = tonumber(ARGV[3])
local requested = tonumber(ARGV[4])

local data = redis.call('HMGET', KEYS[1], 'tokens', 'ts')
local tokens = tonumber(data[1])
local last_ts = tonumber(data[2])

if not tokens then
  tokens = capacity
  last_ts = now
else
  local delta = math.max(0, now - last_ts)
  tokens = math.min(capacity, tokens + delta * rate)
  last_ts = now
end

local allowed = 0
if tokens >= requested then
  tokens = tokens - requested
  allowed = 1
end
-- Write and expire in both cases, or a first request that is refused leaves a key without a TTL.
redis.call('HSET', KEYS[1], 'tokens', tokens, 'ts', last_ts)
redis.call('EXPIRE', KEYS[1], math.ceil(capacity / rate))
return {allowed, tostring(tokens)}
```

#### Pattern 3: Atomic balance transfer with negative balance protection

```lua
-- KEYS[1]: source account key
-- KEYS[2]: destination account key
-- ARGV[1]: transfer amount
local amount = tonumber(ARGV[1])
if not amount or amount <= 0 or amount % 1 ~= 0 then
  return redis.error_reply("ERR amount must be a positive whole number")
end

local from_balance = tonumber(redis.call('GET', KEYS[1]) or "0")
if from_balance < amount then
  return redis.error_reply("ERR insufficient funds")
end
-- Check the destination too: if INCRBY failed, DECRBY would already be applied.
local to_balance = tonumber(redis.call('GET', KEYS[2]) or "0")
if not to_balance or to_balance % 1 ~= 0 then
  return redis.error_reply("ERR destination is not a whole number")
end

redis.call('DECRBY', KEYS[1], amount)
redis.call('INCRBY', KEYS[2], amount)
return {from_balance - amount, amount}
```

#### Pattern 4: Atomic read-modify-write conditional JSON update

```lua
-- KEYS[1]: document key
-- ARGV[1]: expected status
-- ARGV[2]: new status
-- ARGV[3]: update timestamp
local doc_status = redis.call('JSON.GET', KEYS[1], '$.status')
if not doc_status or doc_status == '[]' then
  return redis.error_reply("Document not found")
end

-- JSON.GET returns an array of matched paths: e.g. '["PENDING"]'
local current_status = cjson.decode(doc_status)[1]
if current_status == ARGV[1] then
  redis.call('JSON.SET', KEYS[1], '$.status', cjson.encode(ARGV[2]))
  redis.call('JSON.SET', KEYS[1], '$.updated_at', cjson.encode(tonumber(ARGV[3])))
  return 1
else
  return 0
end
```

---

## 7. Production failure modes

1. **Silent partial transactions.** A client library that throws when there is an error inside `EXEC` makes developers believe the transaction rolled back. It did not.
2. **Hidden `NOSCRIPT` outages.** After a failover, every `EVALSHA` fails until clients reload scripts; a client without fallback turns a 2-second failover into an outage.
3. **`BUSY` cascade.** An unbounded loop in a script (iterating a collection that grew) blocks the server; health checks fail; Sentinel fails over; the new primary receives the same script from retries.
4. **Undeclared keys in Cluster.** A script building key names from `ARGV` works in development (standalone) and fails in Cluster with `Script attempted to access a non local key`. With plain `EVAL` it even works while both slots lie on one node, and fails after the next resharding.
5. **Float truncation.** A script returning a computed rate `0.75` returns `0`. Return strings.
6. **`WATCH` on a pooled connection.** `WATCH` on one connection and `MULTI` on another: the watch has no effect; the transaction always commits.

---

## Proof map for this module

| Claim | Hermetic | Integration |
| --- | --- | --- |
| Runtime errors in `EXEC` do not roll back | `MULTI/EXEC: a runtime error …` (model) | `MULTI/EXEC on a real server …` (raw RESP) |
| Queue-time errors abort with `EXECABORT` | `negative: an error at queue time …` | `negative: unknown command inside MULTI …` |
| `WATCH` aborts on concurrent modification; `EXEC` unwatches | `WATCH: …` (two tests) | `WATCH: a concurrent write …` |
| Compare-and-delete, transfer, token bucket logic | Lua files in an embedded interpreter | Same files via `EVAL` |
| Scripts are atomic (no lost updates) | — | `scripts are atomic …` (**integration-only**) |
| Scripts do not roll back | `negative: a script that writes and then fails …` | `negative: a script that fails after a write …` |
| Lua ↔ RESP conversions | `Lua -> Redis conversions …`, `redis.call raises …` | — |
| `NOSCRIPT`, SHA-1 identity | — | `EVALSHA: …` (**integration-only**) |
| Functions load/call | — | `Functions (7.0+) …` (**integration-only**) |
| `BUSY`, `SCRIPT KILL`, `UNKILLABLE` | — | `long scripts block everyone …` (**integration-only, dedicated server**) |

The embedded interpreter is Lua 5.3 (fengari) while Redis embeds Lua 5.1; the track's scripts avoid the syntax where they differ, and every script is also executed by the real server in the integration suite.

---

## Key Algorithms in Code

### MULTI/EXEC with WATCH validation

<!-- algorithm: MULTI_EXEC lib=../examples/ts/lib/multi.ts#Connection -->

```text
MULTI_EXEC(connection)
1   if queue is null then error 'EXEC without MULTI'
2   q ← queue; dirty ← dirtyFlag
3   conflict ← any watched key with current version ≠ snapshot
4   reset queue, dirtyFlag and watched keys
5   // invariant: when a queue-time error or WATCH conflict occurred, no queued command is executed
6   if dirty then error EXECABORT
7   if conflict then return nil reply
8   replies ← empty list
9   for each cmd in q do
10      // invariant: runtime errors become error replies for that command and earlier writes remain committed
11      try append DB.EXEC(cmd) to replies catch e append errorReply(e) to replies
12  return replies
```

The invariant holds because both abort conditions are checked before the queue is drained and EXEC always clears the queue and watch set; per-command errors are captured without rolling back earlier commands. Complexity is $O(|q| + |\text{watched}|)$ plus command costs, with no rollback. Implemented in [`../examples/ts/lib/multi.ts`](../examples/ts/lib/multi.ts).

**Optimizations:** queue-time arity/unknown-command validation aborts before any side effect (trade-off: clients must inspect EXECABORT replies), and WATCH gives optimistic check-and-set without holding server locks (trade-off: contention causes retries); pipelining the MULTI/EXEC block reduces RTTs (trade-off: still no server-side branching like Lua).

### Lua script execution bridge

<!-- algorithm: EVAL_SCRIPT lib=../examples/ts/lib/lua.ts#evalScript -->

```text
EVAL_SCRIPT(db, source, keys, args)
1   load script into the Lua state with redis.call and redis.pcall bound to db
2   // invariant: conversions lose information: a null reply becomes false in Lua; returned to Redis, false is null, true is 1, numbers truncate
3   result ← pcall(script, keys, args)
4   if result is a Lua error then return RESP error reply (already-executed writes are not rolled back)
5   // invariant: Lua→Redis conversion truncates numbers to integers and stops an array at the first nil
6   return CONVERT_TO_RESP(result)
```

The invariants hold because the bridge functions perform explicit type conversion at both boundaries and errors raise or return structured error tables without restoring the keyspace. Script execution costs $O(\text{script work})$ of main-thread time and blocks interleaving commands. Implemented in [`../examples/ts/lib/lua.ts`](../examples/ts/lib/lua.ts).

**Optimizations:** `EVALSHA` caches scripts by SHA-1 for smaller requests (trade-off: failover or restart yields `NOSCRIPT` and needs reload fallback); server-side read-decide-write removes round trips and race retries (trade-off: long scripts block every client, so bound loops and avoid unbounded collection scans).

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: `redis.pcall` swallows an error and the script still commits partial writes**

- **Naive assumption / failure mode:** The script wraps every `redis.call` in `redis.pcall`, treats the return value as data, and assumes failure aborts the script atomically.
- **Mechanism and observable signal:** `pcall` returns an error table rather than raising, so execution continues to later writes and the script can return a normal reply despite a failed intermediate command; the signal is a partial state (for example a decremented balance without a credit) while the script reports success.
- **Production practice and trade-off:** Validate arguments before writing, inspect `pcall` error tables and return `redis.error_reply` when any step fails, or use `redis.call` so the error aborts the script; the trade-off is more explicit error handling against the impossibility of rollback after a write.

**Case 2: A `WATCH` retry loop amplifies load when hot keys expire or contend**

- **Naive assumption / failure mode:** A check-and-set loop assumes `EXEC` returning nil is rare and retries immediately with no budget or back-off.
- **Mechanism and observable signal:** Any modification between `WATCH` and `EXEC`, including expiry or eviction of the watched key, makes `EXEC` return nil and nothing runs; on a hot key, competing writers cause repeated nil replies, raising `MULTI`/`EXEC`/`GET` command rates and tail latency without making progress.
- **Production practice and trade-off:** Bound retries with jittered back-off, or replace the loop with an atomic script or single command when contention is high; the trade-off is a blocking script on the single thread versus retry amplification and starvation.

## Expert and Niche Boundary Cases

- **WATCH aborts on concurrent modification and EXEC clears watches — Trigger:** Client A watches key `k`, client B modifies `k` before A issues `EXEC`, or A simply runs `EXEC` without interference. **Observable signal:** With interference `EXEC` returns nil and the queued set is skipped; without interference `EXEC` executes and always unwatches afterwards. **Blast radius:** Missing or pooled-connection watches turn optimistic merges into silently lost updates. **Decision/containment rule:** Issue `WATCH`, `MULTI`, queued commands and `EXEC` on the same checked-out connection and always retry on nil. Proof: [`../examples/ts/05-transactions-and-scripting.test.ts`](../examples/ts/05-transactions-and-scripting.test.ts) › `"WATCH: EXEC returns nil if another client modified the watched key"` — asserts a concurrent write causes `EXEC` to return null without applying the transaction.
- **A script that raises after writing keeps the first write — Trigger:** A Lua script performs a `SET`, then encounters an error (for example invalid data) and returns an error reply. **Observable signal:** The error is returned to the client but the earlier write remains in the keyspace; there is no rollback. **Blast radius:** Retrying a "failed" script can apply writes twice unless callers treat any script error as partial state. **Decision/containment rule:** Perform all validation before the first write and make retries idempotent or use compare-and-set checks inside the script. Proof: [`../examples/ts/05-transactions-and-scripting.test.ts`](../examples/ts/05-transactions-and-scripting.test.ts) › `"negative: a script that writes and then fails keeps its first write (no rollback)"` — asserts the earlier key write survives the error reply.
- **Nested MULTI and WATCH inside MULTI are connection errors — Trigger:** A client enters `MULTI` then sends another `MULTI` or a `WATCH` before `EXEC`. **Observable signal:** Both commands raise `CommandError` rather than queueing, preserving transaction state semantics. **Blast radius:** Client wrappers that retry connection commands inside a transaction can leave the connection in an unexpected transaction or dirty state. **Decision/containment rule:** Keep transaction state in the client connection wrapper and never pipeline `WATCH`/`MULTI` on pooled connections. Proof: [`../examples/ts/05-transactions-and-scripting.test.ts`](../examples/ts/05-transactions-and-scripting.test.ts) › `"negative: nested MULTI and WATCH inside MULTI are errors"` — asserts both illegal commands throw while a transaction is open.

## Continuity

- **Previous module:** [Module 04: Caching Patterns](04-caching-patterns.md)
- **Next module:** [Module 06: Pub/Sub, Streams and List Queues](06-messaging-pubsub-streams-and-queues.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) — ordered route stop 5 (MULTI/EXEC isolation, WATCH, Lua scripts, Functions, blocking risk).
- **More about the theory,** optional reading: [data-systems · Module 05 §4: Concurrency Control Mechanisms](../../../architecture/data-systems/modules/05-transactions-acid-and-isolation-levels.md#4-concurrency-control-mechanisms), about isolation and concurrency-control theory.

---

## Interview Drill

<details><summary>1. Does Redis `MULTI/EXEC` roll back if a command fails?</summary>

No. Queue-time errors (unknown command, wrong arity) abort the whole transaction with `EXECABORT`. Runtime errors (wrong type, not an integer) are returned in the `EXEC` reply for that command, and all other commands, before and after it, are applied. It provides isolation (no interleaving), not all-or-nothing atomicity. See [§ 1.1](#11-operational-semantics).

</details>

<details><summary>2. How do you implement "decrement stock only if it is positive"?</summary>

Simplest: a Lua script (`if tonumber(redis.call('GET', KEYS[1]) or '0') > 0 then return redis.call('DECR', KEYS[1]) end return -1`; without `or '0'` a missing key raises an error). Alternatively `WATCH` + `GET` + `MULTI DECR EXEC` with a retry loop. Not `DECR` then "check and `INCR` back", which exposes negative values to other readers. See [§ 6.1](#61-worked-production-atomic-patterns).

</details>

<details><summary>3. What is the difference between `EVAL` scripts and Functions?</summary>

Scripts are anonymous, cached by SHA-1, lost on restart, and shipped by every client (`NOSCRIPT` fallback needed). Functions (7.0+) are named libraries loaded once with `FUNCTION LOAD`, persisted in RDB/AOF and replicated, called with `FCALL`, and can share code; in Cluster they must be loaded on every primary. See [§ 4](#4-functions-redis-70).

</details>

<details><summary>4. A script has been running for 10 seconds and every client gets `BUSY`. What can you do?</summary>

`SCRIPT KILL` if the script has not written anything yet. If it has, the reply is `UNKILLABLE`: wait for it to finish, or `SHUTDOWN NOSAVE` and lose what is neither saved nor replicated, then fail over. Prevent it by bounding the work scripts do. See [§ 5](#5-blocking-risk-busy-scripts-and-script-kill).

</details>

<details><summary>5. Why must all keys be passed in `KEYS`?</summary>

The server and Cluster clients use `KEYS` to route the script to the node that owns the keys and to check they share a slot; ACL key permissions are checked against them. Scripts that compute key names internally break in Cluster. See [§ 3.1](#31-semantics).

</details>

<details><summary>6. Can a Lua script call `TIME` or `SRANDMEMBER` and then write?</summary>

Yes on modern Redis: since 7.0 only effects replication exists, so replicas receive the resulting writes, not the script. Before 5.0 (verbatim replication by default) it was forbidden because replicas would compute different results. See [§ 3.4](#34-determinism-replication-and-the-sandbox).

</details>

<details><summary>7. When is `WATCH` a bad choice?</summary>

Under high contention on the watched key (constant retries), when the transaction must read many keys (each must be watched), or when you use a connection pool and cannot pin `WATCH` and `EXEC` to one connection. A script avoids all three. See [§ 2](#2-watch-optimistic-concurrency-check-and-set).

</details>
