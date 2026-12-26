# Module 06: Durable Objects and Actor Model

While stateless functions and eventually consistent stores excel at horizontal scale and read caching, distributed architectures frequently require coordinated state, transactional guarantees, and real-time synchronization. Cloudflare Durable Objects implements the **Actor Model** at the network edge. Each Durable Object is a globally unique, single-threaded stateful actor backed by strongly consistent, transactional SQLite storage.

---

## 1. The Actor Model: Global Uniqueness and Single-Threaded Isolation

The core guarantee of Durable Objects is **global uniqueness**: for any given 256-bit Durable Object ID, exactly one instance of that object executes in memory across Cloudflare's entire global network at any point in time.

```mermaid
flowchart TD
    Client1["Client in New York"] -->|"Anycast Ingress (EWR)"| WorkerEWR["Worker (New York)"]
    Client2["Client in London"] -->|"Anycast Ingress (LHR)"| WorkerLHR["Worker (London)"]
    Client3["Client in Tokyo"] -->|"Anycast Ingress (NRT)"| WorkerNRT["Worker (Tokyo)"]

    subgraph FrankfurtDC ["Frankfurt Data Center (FRA)"]
        ActorInstance["Single-Threaded Durable Object (ChatRoom ID: xyz)"]
        ActorInstance --> SQLiteStorage[("Embedded Transactional SQLite")]
    end

    WorkerEWR -->|"Internal Edge RPC Backbone"| ActorInstance
    WorkerLHR -->|"Internal Edge RPC Backbone"| ActorInstance
    WorkerNRT -->|"Internal Edge RPC Backbone"| ActorInstance
```

### Actor Lifecycle and Placement

1. **Deriving an ID**: Durable Object IDs are deterministic strings derived from names (`idFromName("room-42")`) or unique cryptographically generated IDs (`newUniqueId()`).
2. **Global Coordination**: When a Worker invokes an actor stub (`env.CHAT_ROOM.get(id).fetch()`), Cloudflare's internal control plane routes the request directly to the data center hosting that specific actor instance.
3. **Automatic Instantiation**: If the actor is not currently in memory, `workerd` automatically spins up a new V8 isolate at the optimal data center, initializes its state, and delivers the invocation.
4. **Eviction**: If an actor remains idle with no incoming requests or active WebSockets, it is evicted from memory to free host resources. The underlying SQLite database remains durably persisted on disk.

---

## 2. Concurrency Control: Input Gates and Output Gates

Durable Objects provide strong consistency without manual distributed locking via **Input Gates** and **Output Gates**.

```mermaid
sequenceDiagram
    autonumber
    participant Ingress as Incoming Requests
    participant InputGate as DO Input Gate
    participant DOThread as DO JavaScript Thread
    participant Storage as SQLite Storage Engine

    Note over InputGate: Request 1 Arrives
    InputGate->>DOThread: Dispatch Method (Sync Compute)
    Note over DOThread: Synchronous code runs without interruption
    Note over InputGate: Request 2 Arrives -> HELD at Gate

    DOThread->>Storage: sql.exec("UPDATE ...") (Staged)
    DOThread->>Storage: Await Storage Commit
    Note over InputGate: Storage is pipelined#59; Gate remains closed!
    Storage-->>DOThread: Storage Committed
    DOThread-->>Ingress: Return Response 1

    Note over InputGate: Gate Opens -> Request 2 Dispatched
    InputGate->>DOThread: Dispatch Method (Request 2)
```

### The Input Gate Rule

- While an actor executes synchronous JavaScript code or waits for local storage operations (`this.ctx.storage.sql` or `get`/`put`), the **Input Gate is locked**. Incoming calls are queued in memory, guaranteeing serial execution.

### The Interleaving Gotcha (External Async I/O)

- **CRITICAL**: If an actor method awaits an **external asynchronous operation** (such as an external `fetch()` subrequest or an unconstrained promise), the **Input Gate opens**.
- While waiting for the external network response, queued incoming requests can execute on the actor thread, interleaving with the active method.
- **Rule**: Never assume internal state remains unchanged across an external `await fetch()`. State must be re-validated after an external await.

---

## 3. Storage Engine: Embedded SQLite and Transactional Rollback

Modern Durable Objects are backed by an embedded, highly optimized **SQLite** engine rather than legacy key-value stores.

```typescript
import { DurableObject } from 'cloudflare:workers';

export class BankAccount extends DurableObject {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // Initialize schema on first instantiation
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS ledger (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        account_id TEXT NOT NULL,
        amount INTEGER NOT NULL,
        created_at TEXT DEFAULT (datetime('now'))
      )
    `);
  }

  async transfer(
    fromId: string,
    toId: string,
    amount: number,
  ): Promise<{ success: boolean; error?: string }> {
    // Synchronous transaction execution with automatic rollback
    try {
      const result = this.ctx.storage.transactionSync(() => {
        // 1. Calculate current balance
        const balanceCursor = this.ctx.storage.sql.exec(
          'SELECT COALESCE(SUM(amount), 0) as balance FROM ledger WHERE account_id = ?',
          fromId,
        );
        const currentBalance = balanceCursor.toArray()[0]?.balance as number;

        if (currentBalance < amount) {
          throw new Error('Insufficient Funds');
        }

        // 2. Perform double-entry transfer
        this.ctx.storage.sql.exec(
          'INSERT INTO ledger (account_id, amount) VALUES (?, ?)',
          fromId,
          -amount,
        );
        this.ctx.storage.sql.exec(
          'INSERT INTO ledger (account_id, amount) VALUES (?, ?)',
          toId,
          amount,
        );

        return true;
      });

      return { success: result };
    } catch (err: unknown) {
      // Any uncaught error inside transactionSync rolls back all mutations atomically
      const msg = err instanceof Error ? err.message : 'Transaction failed';
      return { success: false, error: msg };
    }
  }
}
```

---

## 4. Scheduled Alarms and Lifecycle Management

Durable Objects can schedule guaranteed background tasks via the **Alarms API**.

```typescript
export class CacheCleaner extends DurableObject {
  async purgeExpiredSessions(): Promise<void> {
    this.ctx.storage.sql.exec("DELETE FROM sessions WHERE expires_at < datetime('now')");

    // Schedule next maintenance run 1 hour in the future
    const nextRun = Date.now() + 60 * 60 * 1000;
    await this.ctx.storage.setAlarm(nextRun);
  }

  // Invoked automatically by Cloudflare edge infrastructure at the scheduled time
  async alarm(): Promise<void> {
    console.log('Durable Object Alarm Fired: Executing Maintenance');
    await this.purgeExpiredSessions();
  }
}
```

### Alarm Semantics

- **Persistence Across Eviction**: If the actor is evicted from memory, Cloudflare's edge alarm scheduler remembers the scheduled timestamp and instantiates the actor to invoke `alarm()`.
- **Single Alarm per Object**: Calling `setAlarm()` overwrites any existing alarm for that instance.
- **Retry Semantics**: If an alarm handler throws an unhandled error, the runtime automatically retries with exponential backoff.

---

## 5. WebSocket Hibernation API: Massive Real-Time Scalability

Managing thousands of persistent WebSockets in serverless environments traditionally wastes memory because idle connections force the server to maintain an active process. The **WebSocket Hibernation API** solves this.

```mermaid
flowchart LR
    subgraph ActiveState ["Client Connected & Active"]
        ClientA["Browser WebSocket"] <--> DO_Active["Durable Object (In Memory)"]
    end

    subgraph HibernatingState ["Idle Period (Zero Memory Cost)"]
        ClientB["Browser WebSocket"] <--> EdgeProxy["Edge L7 Proxy (Holds TCP Socket)"]
        DO_Evicted["Durable Object (Evicted from RAM)"]
    end

    subgraph WakeupState ["Incoming Message Arrives"]
        ClientB -->|"WebSocket Frame"| EdgeProxy
        EdgeProxy -->|"Instantiate & Deliver"| DO_Restored["Durable Object Restored (webSocketMessage)"]
    end
```

### Implementation Pattern

```typescript
export class ChatRoom extends DurableObject {
  async fetch(request: Request): Promise<Response> {
    const webSocketPair = new WebSocketPair();
    const [client, server] = Object.values(webSocketPair);

    // Register WebSocket with the Hibernation API
    this.ctx.acceptWebSocket(server, ['general-chat']);

    // Set auto-hibernating connection metadata
    server.serializeAttachment({ userId: 'user_42', joinedAt: Date.now() });

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    // Invoked automatically when a client sends a message, waking the DO if hibernated
    const attachment = ws.deserializeAttachment() as { userId: string };

    // Broadcast to all active sockets in this room
    for (const socket of this.ctx.getWebSockets()) {
      socket.send(JSON.stringify({ user: attachment.userId, text: message }));
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    ws.close(code, 'Durable Object Closed Connection');
  }
}
```

---

## 6. Location Hints, Jurisdictions, and Sharding Topologies

### Jurisdictional Restrictions (Compliance)

For strict regulatory compliance (such as EU GDPR or FedRAMP), Durable Objects can be restricted to specific geographical regions:

```typescript
// Guarantees that the actor instance and SQLite storage remain physically inside the EU
const id = env.BANKING_DO.newUniqueId({ jurisdiction: 'eu' });
const stub = env.BANKING_DO.get(id);
```

### High-Throughput Sharding Patterns

Because an individual Durable Object executes on a single thread in a single data center, its throughput ceiling is approximately **1,000 to 2,000 requests per second**. Applications exceeding this throughput must shard state:

- **Tenant Sharding**: Shard by customer ID (`env.DO.idFromName(tenantId)`).
- **Time/Bucket Sharding**: Shard metrics or counters across $N$ sub-actors:
  ```typescript
  const bucketIndex = Math.floor(Math.random() * 16);
  const bucketId = env.COUNTER_DO.idFromName(`counter:clicks:${bucketIndex}`);
  await env.COUNTER_DO.get(bucketId).increment();
  ```
  A reader aggregates all 16 buckets when retrieving the total.

---

## 7. Then vs Now: Durable Objects Architecture

| Dimension | Then (KV Storage Backend 2021) | Now (SQLite Backend 2026) | Why It Changed |
| --- | --- | --- | --- |
| Storage Engine | Key-Value RocksDB storage | Embedded SQLite engine per Object | KV lacked relational indexing, joins, and complex transactions; SQLite offers ANSI SQL and transactions. |
| Transaction API | Asynchronous `ctx.storage.transaction(async (tx) => ...)` | Synchronous `ctx.storage.transactionSync(() => ...)` | Async transactions allowed accidental interleaving and deadlock vulnerabilities; sync transactions guarantee atomicity. |
| WebSockets | Kept isolate warm in RAM continuously | WebSocket Hibernation API | Idle WebSockets drained memory budgets and drove up compute billing; hibernation yields zero RAM cost while idle. |
| Point-in-Time Recovery | Manual backup scripts | Native Point-in-Time Recovery (PITR) | Native transactional rollback protects against logical bugs and data corruption. |

---

## 8. Production Gotchas and Edge Failure Modes

1. **The Global Singleton Bottleneck**: Funneling all application traffic through a single global Durable Object (e.g., named `"global-limiter"`) creates an architectural choke point that serializes all global traffic on a single CPU core.
2. **Declarative Migration Data Loss**: Modifying or removing `migrations` in `wrangler.jsonc` without following safe version migration procedures will signal to Cloudflare that the storage class is deleted, permanently destroying customer data.
3. **Storage Quota Exceeded**: Individual Durable Object SQLite databases have a standard maximum size of **10 GB**. Storing multi-gigabyte files or video streams inside SQLite will exhaust storage limits; large blobs must be offloaded to R2.

---

## 9. Executable Models: Transaction Rollback and Alarm Lifecycle

### 9.1 SQLite Transaction Rollback

<!-- algorithm: DO_SQLITE_TRANSACTION lib=../examples/lib/edge-models.ts#DurableObjectActor -->

```text
DO_SQLITE_TRANSACTION(actor, operation)
1   stagedChanges = empty map
2   // invariant: operation reads observe its own staged writes while actor.storage holds only committed state
3   tx.get(k) = stagedChanges.get(k) if present else actor.storage.get(k)
4   tx.put(k, v) = stagedChanges.set(k, v)
5   result = await operation(tx)
6   // an error leaves the procedure here and drops stagedChanges
7   for each (k, v) in stagedChanges: actor.storage.set(k, v)
8   return result
```

The staged writes stay separate from the committed map, so a throwing operation has nothing to undo. A rollback must not restore a copy of the whole storage: while the operation waits for external I/O, another request can commit, and the copy would remove its change. This applies to an asynchronous operation. The model stages the writes like the `txn` object of `ctx.storage.transaction()` in the key-value storage backend. `ctx.storage.transactionSync()` from [§3](#3-storage-engine-embedded-sqlite-and-transactional-rollback) takes a synchronous callback, so no other request can run in between. In the SQLite backend, the `txn` object no longer decides which writes belong to the transaction, because every storage operation during an asynchronous transaction is part of it. Do not wait for external I/O inside such a transaction. Implemented in [`../examples/lib/edge-models.ts`](../examples/lib/edge-models.ts) (`DurableObjectActor.sqlTransaction`) and bounded-checked in `../examples/tla/06-durable-object-transaction.tla.ts` (bounds: two keys, two balance values, 4 transactions). The model does not detect two transactions that change the same key. Complexity is O(s) time and space for s staged writes.

**Optimizations:** Staging makes a rollback free, because it only drops the staged map. The trade-off is that each read must look into the staged map first. SQLite uses its rollback journal or WAL instead, so commit and rollback are proportional to the changed pages.

### 9.2 Scheduled Alarm Lifecycle

<!-- algorithm: DO_ALARM_LIFECYCLE lib=../examples/lib/edge-models.ts#DurableObjectActor -->

```text
DO_ALARM_LIFECYCLE(actor, nowMs, alarmHandler)
1   // invariant: an alarm fires only when nowMs >= actor.alarmTimestamp and the pending timestamp is cleared before the handler runs
2   if actor.alarmTimestamp != null and nowMs >= actor.alarmTimestamp
3       dueAt = actor.alarmTimestamp
4       actor.alarmTimestamp = null
5       await alarmHandler()
6       if alarmHandler threw and actor.alarmTimestamp = null then actor.alarmTimestamp = dueAt and rethrow
7       return true
8   return false
```

The alarm is cleared before the handler runs, so the handler can set the next one. When the handler throws, the alarm stays and the platform runs it again; the model leaves out the backoff. A call before the due time is a no-op. Bounded-checked in `../examples/tla/06-durable-object-alarm.tla.ts` (bounds: three timestamps, 4 set, run or failed-run actions). Complexity is O(1) per alarm check.

**Optimizations:** a single stored timestamp per object avoids per-timer heap structures because only the earliest pending alarm matters (trade-off: calling `setAlarm()` overwrites the previous alarm rather than queuing multiple timers).

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Changing shard count halves a bucketed counter after deployment**

- **Naive assumption / failure mode:** a counter spread across 16 Durable Object buckets can be widened to 32 buckets by deploying new code that hashes into 32 names.
- **Mechanism and observable signal:** old increments remain in the 16 existing bucket actors while readers start summing 32 buckets, including 16 empty names; total counts visibly drop by roughly half at deploy time and never reconcile on their own.
- **Production practice and trade-off:** keep the bucket count fixed for the lifetime of the counter, or run a versioned migration that dual-reads old buckets while backfilling; the trade-off is slower capacity growth versus losing historical counts or violating counter monotonicity.

**Case 2: An alarm handler that mutates then throws is retried**

- **Naive assumption / failure mode:** an alarm handler runs once at the scheduled time, so a failure after a partial update is harmless.
- **Mechanism and observable signal:** a throwing `alarm()` is retried with exponential backoff, so the pre-throw mutation repeats on each attempt; logs show repeated alarm invocations and duplicate rows, notifications, or audit events.
- **Production practice and trade-off:** wrap mutations in `transactionSync()` and make side effects idempotent or keyed by a scheduled run ID, then explicitly catch and reschedule; the trade-off is storing deduplication markers in exchange for at-least-once safety.

**Case 3: Instance fields disappear across WebSocket hibernation**

- **Naive assumption / failure mode:** state saved on a `ChatRoom` instance or a plain `Map` remains available after connections hibernate.
- **Mechanism and observable signal:** hibernation evicts the V8 isolate while the edge proxy keeps sockets open; on wake, `webSocketMessage()` runs in a fresh isolate with default instance fields, so per-connection identity is missing and broadcasts fall back to anonymous or wrong users.
- **Production practice and trade-off:** persist per-connection state through `serializeAttachment()` and rehydrate authoritative room state from SQLite, accepting a larger attachment payload per socket in exchange for correct wakes.

## Expert and Niche Boundary Cases

- **Throwing transactions roll back atomically — Trigger:** a `transactionSync` or SQL transaction throws after staging one or more mutations. **Observable signal:** the rejection propagates to the caller while every staged key remains at its pre-transaction value. **Blast radius:** without rollback, partial transfers or multi-row invariant breaks become durable; with rollback, earlier committed rows stay intact. **Decision/containment rule:** validate business invariants inside the synchronous transaction and let exceptions abort the whole unit of work. Proof: [`../examples/03-durable-objects.test.ts`](../examples/03-durable-objects.test.ts) › `"guarantees atomic transactional commits and rollback on SQLite failure"` — asserts Alice's balance remains 100 after a mid-transaction throw and both seeded balances stay unchanged.
- **Alarms fire only when due and clear on firing — Trigger:** an alarm is scheduled for a future timestamp and checked before and after that time. **Observable signal:** the pre-due call returns `false` without invoking the handler, the due call returns `true` and invokes it, and the pending alarm reads `null` afterwards. **Blast radius:** early firing runs maintenance prematurely; failing to clear causes immediate re-fire loops. **Decision/containment rule:** schedule the next run inside the handler and tolerate retries for throwing handlers. Proof: [`../examples/03-durable-objects.test.ts`](../examples/03-durable-objects.test.ts) › `"manages scheduled alarms lifecycle deterministically"` — asserts the alarm does not fire one second early, fires at or after the timestamp, and is cleared after firing.
- **External I/O opens the input gate and allows interleaving — Trigger:** one actor method awaits an outbound `fetch()` while another queued request arrives. **Observable signal:** the second method starts while the first is still active, recorded as overlapping `active=2` entries in the actor call log. **Blast radius:** stale in-memory assumptions across the external await can overwrite concurrent state updates. **Decision/containment rule:** re-read and revalidate state after any external await or move external work out of the critical section. Proof: [`../examples/03-durable-objects.test.ts`](../examples/03-durable-objects.test.ts) › `"demonstrates input gate opening and interleaving during external async I/O"` — asserts `opB` starts while `opA` is awaiting external I/O with active count 2.

## Continuity

- **Previous module:** [Module 05: Workers KV and Eventual Consistency](05-workers-kv-and-eventual-consistency.md) explains the eventually consistent store whose atomicity gaps Durable Objects close.
- **Next module:** [Module 07: D1 SQL and Hyperdrive](07-d1-sql-and-hyperdrive.md) moves from per-actor SQLite to a globally replicated serverless relational database and Hyperdrive pooling.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — Module 06 is route stop 6 of 12.
- **Cross-track ownership:** [distributed-systems · Module 04 §1: Linearizability: Formal Herlihy-Wing Definition](../../../architecture/distributed-systems/modules/04-consistency-models-and-linearizability.md#1-linearizability-formal-herlihy-wing-definition) owns linearizability and consistency-model definitions; this track adds single-threaded actor placement and input/output gate behavior.
- **Cross-track ownership:** [sqlite · Module 11 §5.2: Cloudflare Durable Objects: Private in-isolate actor SQLite](../../../technologies/sqlite/modules/11-edge-and-distributed-sqlite.md#52-cloudflare-durable-objects-private-in-isolate-actor-sqlite) covers SQLite-on-edge replication context; this track adds Durable Object transactional rollback, alarms, and hibernation semantics.

---

## Interview Drill

<details><summary>1. How do Input Gates in Durable Objects provide transactional safety, and what happens when an actor performs an external `fetch()`?</summary>

Input Gates automatically synchronize incoming requests. While an actor executes synchronous JavaScript or interacts with its local storage engine, the input gate locks, holding all other incoming requests in memory so mutations occur serially without race conditions. However, when an actor awaits an external asynchronous operation (such as calling `fetch("https://api.example.com")`), the Input Gate deliberately unlocks to prevent deadlocks. During that external network await, other queued requests can execute and modify state. Therefore, developers must re-verify state invariants after any external asynchronous call.

</details>

<details><summary>2. Explain the operational mechanics and cost benefits of the WebSocket Hibernation API.</summary>

In standard WebSocket architectures, keeping an idle connection open requires keeping the server process and its memory allocation active. In a serverless platform, this incurs continuous memory duration charges. The WebSocket Hibernation API decouples the TCP/WebSocket connection from the V8 isolate. Cloudflare's edge proxy maintains the open client connection at the network edge while allowing the Durable Object's V8 isolate to be completely evicted from memory. When the client sends a message, `workerd` instantiates the actor, invokes `webSocketMessage()`, and returns to sleep, reducing memory costs to zero during idle periods.

</details>

<details><summary>3. Why did Cloudflare transition the Durable Objects storage engine from Key-Value to embedded SQLite?</summary>

The original Key-Value storage engine required serializing and deserializing large JSON blobs for any complex data mutation, lacked secondary indexing, and could not perform efficient joins or aggregations. Replacing it with embedded SQLite provides a full relational database engine inside every actor instance. Developers gain atomic ACID transactions (`transactionSync()`), secondary indices, relational queries, constraint validation, and Point-in-Time Recovery (PITR), while executing at native in-memory speeds.

</details>

<details><summary>4. What architectural strategies should be employed when a stateful workflow exceeds the throughput capacity of a single Durable Object?</summary>

Because an individual Durable Object runs on a single CPU core in a single data center, it caps out at roughly 1,000–2,000 operations per second. To scale beyond this, state must be sharded across multiple actors. For counting or analytics, traffic can be striped across $N$ partitioned buckets (e.g., 16 bucket actors) and aggregated during reads. For multi-tenant systems, actors should be partitioned by tenant ID, room ID, or user ID rather than using a single global coordinator.

</details>

<details><summary>5. What are Jurisdictional Restrictions in Durable Objects, and what compliance requirement do they solve?</summary>

Jurisdictional Restrictions enforce data residency laws (such as GDPR in the EU or FedRAMP in the US). By declaring a jurisdiction when generating an ID (`newUniqueId({ jurisdiction: "eu" })`), Cloudflare guarantees that both the in-memory execution isolate and the underlying persisted SQLite storage remain exclusively within data centers physically situated inside that geopolitical boundary, ensuring compliance with data sovereignty regulations.

</details>
