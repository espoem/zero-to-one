# Module 07: D1 SQL and Hyperdrive

Modern edge architectures require both distributed serverless relational databases and accelerated connectivity to existing legacy centralized databases. Cloudflare provides two complementary technologies: **Cloudflare D1** (a globally distributed serverless SQL database built on SQLite) and **Cloudflare Hyperdrive** (a global connection pooling and query acceleration engine that connects edge Workers to regional PostgreSQL and MySQL clusters).

---

## 1. Cloudflare D1 Architecture: Distributed Serverless SQLite

Cloudflare D1 is a serverless relational database engine designed for high-concurrency read workloads with global distribution.

```mermaid
flowchart TD
    subgraph WritePath ["Single-Primary Transactional Write Path"]
        WriteWorker["Worker (Write Mutation)"] -->|"Writes Routed via Backbone"| PrimaryD1[("Primary D1 Leader (Single Writer)")]
        PrimaryD1 -->|"Commit Log / WAL"| Replicas["Replication Stream"]
    end

    subgraph ReadPath ["Distributed Edge Read Path"]
        Replicas -.->|"Asynchronous WAL Propagation"| EdgeReplicaA[("Edge Replica (London)")]
        Replicas -.->|"Asynchronous WAL Propagation"| EdgeReplicaB[("Edge Replica (Tokyo)")]
        ReadWorkerA["Worker (London)"] --> EdgeReplicaA
        ReadWorkerB["Worker (Tokyo)"] --> EdgeReplicaB
    end
```

### Core Architecture Components

1. **Single-Primary Leader**: All write operations (`INSERT`, `UPDATE`, `DELETE`, schema migrations) route synchronously to a designated primary database cluster. This ensures atomic write serialization and eliminates distributed split-brain conflicts.
2. **Edge Read Replicas**: Write-Ahead Logs (WAL) are streamed asynchronously across Cloudflare's global edge network. Local read replicas in major data centers answer read queries (`SELECT`) with single-digit millisecond latency.
3. **Database Size Constraints**: Standard D1 databases support schemas up to **10 GB** (500 MB on the free tier), optimized for low-latency relational application data.

---

## 2. Replication Lag and the Sessions API

Because read replicas receive WAL frames asynchronously, an application reading from an edge replica immediately after writing to the primary might observe stale state. D1 solves this with the **Sessions API**.

```mermaid
sequenceDiagram
    autonumber
    participant Client
    participant Worker as Edge Worker Isolate
    participant Replica as D1 Edge Replica
    participant Primary as D1 Primary Leader

    Client->>Worker: POST /profile (Update Name)
    Worker->>Primary: INSERT / UPDATE Statement
    Primary-->>Worker: Commit Success + Bookmark Token ("bm_seq_1082")
    Worker-->>Client: 200 OK (Set-Cookie: session_bm=bm_seq_1082)

    Note over Client: Subsequent Request
    Client->>Worker: GET /profile (Cookie: session_bm=bm_seq_1082)
    Worker->>Replica: withSession("bm_seq_1082").prepare("SELECT ...")

    alt Replica is at or ahead of Version 1082
        Replica-->>Worker: Return Fresh Data
    else Replica is Lagging Behind Version 1082
        Note over Replica: Replica detected as stale!
        Replica->>Primary: Forward Query to Primary Leader
        Primary-->>Worker: Return Fresh Data
    end
    Worker-->>Client: Return Profile Response
```

### The Sessions API Implementation

```typescript
export interface Env {
  DB: D1Database;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    // Extract client session bookmark if present
    const cookieHeader = request.headers.get('Cookie') ?? '';
    const bookmarkMatch = cookieHeader.match(/d1_bm=([^;]+)/);
    const clientBookmark = bookmarkMatch ? bookmarkMatch[1] : undefined;

    // Initialize session-consistent database handle
    const sessionDb = clientBookmark ? env.DB.withSession(clientBookmark) : env.DB;

    if (request.method === 'POST' && url.pathname === '/orders') {
      const order = await request.json<{ id: string; item: string; price: number }>();

      // Execute write on primary
      const result = await sessionDb
        .prepare(
          "INSERT INTO orders (id, item, price, created_at) VALUES (?, ?, ?, datetime('now'))",
        )
        .bind(order.id, order.item, order.price)
        .run();

      // Retrieve bookmark representing the write commit point
      const newBookmark = sessionDb.getBookmark();

      return new Response(JSON.stringify({ success: true, meta: result.meta }), {
        headers: {
          'Content-Type': 'application/json',
          'Set-Cookie': `d1_bm=${newBookmark}; Path=/; HttpOnly; SameSite=Lax`,
        },
      });
    }

    if (request.method === 'GET' && url.pathname === '/orders') {
      // Guaranteed to read at or ahead of clientBookmark (read-your-writes consistency)
      const { results } = await sessionDb
        .prepare('SELECT id, item, price, created_at FROM orders ORDER BY created_at DESC LIMIT 50')
        .all();

      return Response.json(results);
    }

    return new Response('Not Found', { status: 404 });
  },
};
```

---

## 3. Batch Transactions and Prepared Statements

D1 executes multiple statements in a single network round-trip via `db.batch()`:

```typescript
export async function executeAtomicTransfer(
  db: D1Database,
  sourceAccount: string,
  destAccount: string,
  amount: number,
): Promise<D1Result[]> {
  // All statements inside batch() execute within a single transaction
  // If any query fails, the entire batch automatically rolls back
  const statements = [
    db
      .prepare('UPDATE accounts SET balance = balance - ? WHERE id = ?')
      .bind(amount, sourceAccount),
    db.prepare('UPDATE accounts SET balance = balance + ? WHERE id = ?').bind(amount, destAccount),
    db
      .prepare('INSERT INTO transfer_audit (from_acc, to_acc, amount) VALUES (?, ?, ?)')
      .bind(sourceAccount, destAccount, amount),
  ];

  return await db.batch(statements);
}
```

---

## 4. D1 Time Travel and Disaster Recovery

D1 incorporates continuous automated snapshotting and Write-Ahead Log archiving known as **Time Travel**.

- **Point-in-Time Recovery (PITR)**: Restores a D1 database to any designated historical minute within the **30-day retention window**.
- **Undelete Window**: Databases deleted via the CLI or dashboard are preserved in an undelete grace period for **7 days** (as of October 2026 platform standards), after which storage blocks are shredded.
- **CLI Commands**:
  ```bash
  # Restore database to a historical timestamp
  wrangler d1 time-travel restore prod-db --timestamp="2026-11-01T12:00:00Z"
  ```

---

## 5. Cloudflare Hyperdrive: Central Database Acceleration

While D1 solves distributed relational requirements at the edge, organizations frequently operate large legacy relational databases hosted in regional clouds (AWS RDS PostgreSQL, Google Cloud SQL, Supabase, Neon).

### The Edge-to-Origin Database Bottleneck

Connecting to a central database directly from edge Workers exhibits severe architectural failure modes:

1. **Connection Storms**: Serverless edge scaling spins up thousands of concurrent isolates across hundreds of PoPs, overwhelming regional database connection limits (`max_connections`).
2. **Handshake Overhead**: Negotiating TCP and TLS handshakes across cross-continental links adds 150 ms to 300 ms of latency before a single SQL statement executes.

```mermaid
flowchart TD
    subgraph WithoutHyperdrive ["Unaccelerated Direct Connection"]
        WorkerA["Worker in Singapore"] -->|"TCP SYN + TLS (180ms)"| RDS["AWS RDS (us-east-1)"]
        WorkerB["Worker in London"] -->|"TCP SYN + TLS (80ms)"| RDS
        WorkerC["Worker in Frankfurt"] -->|"TCP SYN + TLS (90ms)"| RDS
        RDS -.->|"Exhausts max_connections"| DBFailure["Database Connection Pool Crash"]
    end

    subgraph WithHyperdrive ["Accelerated via Hyperdrive"]
        WorkerSG["Worker in Singapore"] -->|"Sub-millisecond"| HyperSG["Hyperdrive PoP Node"]
        HyperSG -->|"Pre-warmed Pooled Connection"| RDS2["AWS RDS (us-east-1)"]
        HyperSG -.->|"Edge Query Cache"| FastRead["Cached SELECT (< 1ms)"]
    end
```

### Hyperdrive Architectural Mechanics

- **Global Connection Pooling**: Hyperdrive maintains pre-warmed, authenticated connection pools from Cloudflare edge PoPs directly to the origin database.
- **Protocol-Aware Query Caching**: Hyperdrive understands PostgreSQL and MySQL wire protocols. It automatically caches read queries that do not modify state (when appropriate), returning cached rows directly from the nearest PoP.
- **Worker Driver Integration**: Workers use standard libraries (like `postgres.js` or `pg`) connecting through the connection string generated by `env.HYPERDRIVE.connectionString`.

```typescript
import postgres from 'postgres';

export interface Env {
  HYPERDRIVE: Hyperdrive;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    // Hyperdrive provides a pre-configured connection string with edge pooling
    const sql = postgres(env.HYPERDRIVE.connectionString, {
      max: 5, // Local pool limit per isolate
      idle_timeout: 30,
    });

    // Queries execute over persistent, pre-established connections
    const users = await sql`
      SELECT id, name, email FROM users WHERE active = true ORDER BY created_at DESC LIMIT 20
    `;

    return Response.json(users);
  },
};
```

---

## 6. Then vs Now: Edge Relational Architectures

| Dimension | Then (Early Serverless SQL 2021) | Now (D1 & Hyperdrive 2026) | Why It Changed |
| --- | --- | --- | --- |
| Edge Relational | External HTTP-to-SQL proxies (Prisma Data Platform, PlanetScale HTTP) | Native Serverless SQLite (D1) and Native Wire Pooling (Hyperdrive) | External HTTP gateways added unnecessary middle-tier latency, egress cost, and vendor lock-in. |
| Consistency Model | Blind asynchronous read replicas with stale reads | Sessions API with cryptographic bookmarks | Applications broke when users updated state and immediately saw old data on page reload. |
| Connection Handling | Exhausted origin `max_connections` instantly | Distributed global pooling across edge PoPs | Allowed scaling edge compute to millions of requests without destroying backend relational databases. |
| Disaster Recovery | Manual SQL dump backups | D1 Time Travel with 30-day point-in-time recovery | Automated continuous WAL archiving enables instant restoration from accidental data corruption. |

---

## 7. Production Gotchas and Edge Failure Modes

1. **Transaction Timeouts on Long Migrations**: Executing massive schema migrations (e.g., adding a non-nullable indexed column on a 5-million-row table) within D1 can exceed Worker subrequest timeouts. Run large migrations in bounded batches using `wrangler d1 migrations apply`.
2. **Hyperdrive Session State Contamination**: If an application sets connection-specific session state (e.g., `SET timezone = 'UTC'` or `SET search_path`), connection pooling reuse across requests can contaminate subsequent queries. Ensure queries use explicit parameterization.
3. **Database Size Ceiling (10 GB)**: D1 is not designed for petabyte data warehousing. Designing tables with large embedded image blobs will quickly hit the 10 GB limit. Blobs belong in R2, with references stored in D1.

---

## 8. Architectural Case Study: Resilient E-Commerce Checkout with D1 and Hyperdrive

The following pattern illustrates an edge checkout architecture using D1 for rapid edge session caching and Hyperdrive for centralized inventory deduction on a regional PostgreSQL cluster.

```typescript
import postgres from 'postgres';

export interface Env {
  LOCAL_DB: D1Database;
  CENTRAL_PG: Hyperdrive;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === 'POST' && url.pathname === '/checkout') {
      const { cartId, userId, amount } = await request.json<{
        cartId: string;
        userId: string;
        amount: number;
      }>();

      // 1. Validate cart locally in edge D1 database (sub-millisecond read)
      const cart = await env.LOCAL_DB.prepare('SELECT * FROM carts WHERE id = ?')
        .bind(cartId)
        .first();
      if (!cart) {
        return new Response('Cart Not Found', { status: 404 });
      }

      // 2. Commit transaction to central PostgreSQL via Hyperdrive
      const sql = postgres(env.CENTRAL_PG.connectionString);
      try {
        const orderResult = await sql.begin(async (tx) => {
          // Atomic inventory deduction
          const [inventory] = await tx`
            UPDATE inventory SET stock = stock - 1 WHERE item_id = ${cart.item_id} AND stock > 0 RETURNING stock
          `;
          if (!inventory) {
            throw new Error('Out of Stock');
          }

          // Create permanent order record
          const [order] = await tx`
            INSERT INTO orders (user_id, amount, status) VALUES (${userId}, ${amount}, 'confirmed') RETURNING id
          `;
          return order;
        });

        // 3. Update edge D1 session asynchronously
        ctx.waitUntil(
          env.LOCAL_DB.prepare("UPDATE carts SET status = 'completed' WHERE id = ?")
            .bind(cartId)
            .run(),
        );

        return Response.json({ status: 'success', orderId: orderResult.id });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'Checkout Failed';
        return new Response(JSON.stringify({ error: msg }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    }

    return new Response('Not Found', { status: 404 });
  },
};
```

---

## 9. Executable Model: Bookmark-Consistent Session Read

<!-- algorithm: D1_SESSION_READ lib=../examples/lib/edge-models.ts#D1DatabaseWithSessions -->

```text
D1_SESSION_READ(database, replica, id, bookmark)
1   targetVersion = 0
2   if bookmark exists then targetVersion = parse sequence from bookmark
3   // invariant: a replica serves the read only when replica.currentVersion >= targetVersion
4   if replica.currentVersion >= targetVersion
5       return (replica.read(id), REPLICA)
6   return (database.primaryData.get(id), PRIMARY)
```

The version comparison on line 4 enforces read-your-writes: a replica at or ahead of the bookmark answers locally, while any lagging replica causes the session read to fall back to the primary rather than returning stale rows. Implemented in [`../examples/lib/edge-models.ts`](../examples/lib/edge-models.ts) (`D1DatabaseWithSessions`) and bounded-checked in `../examples/tla/07-d1-session-bookmark.tla.ts` (bounds: one key, five write/read/sync actions). Complexity is O(1) for the bookmark check plus the replica or primary lookup.

**Optimizations:** falling back to the primary only for lagging sessions preserves low-latency replica reads for caught-up clients (trade-off: lagging sessions add primary read load); combining writes in `db.batch()` saves network round trips but requires SQL-level guards for business invariants.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Checkout commits to PostgreSQL but the D1 cart status update is lost**

- **Naive assumption / failure mode:** `ctx.waitUntil()` updating the D1 cart row after the central PostgreSQL transaction is assumed to always complete and to prevent duplicate checkouts.
- **Mechanism and observable signal:** the order commits in PostgreSQL, then the isolate is evicted or the asynchronous D1 update fails; the cart stays active and a retry submits the same cart again, producing two order rows with different IDs while the cart still appears open.
- **Production practice and trade-off:** write an idempotency key and order record inside the same PostgreSQL transaction, then update the edge cart through a durable outbox or queue consumer; the trade-off is added queue latency and state to guarantee exactly-once effects.

**Case 2: An atomic batch deducts from an account without a balance guard**

- **Naive assumption / failure mode:** wrapping two `UPDATE` statements and an audit insert in `db.batch()` guarantees the transfer cannot violate the balance invariant.
- **Mechanism and observable signal:** the batch is atomic but each `UPDATE accounts SET balance = balance - ? WHERE id = ?` succeeds even when the source balance is smaller than the amount, so the whole batch commits and leaves a negative balance and a matching audit row.
- **Production practice and trade-off:** add `AND balance >= ?` to the debit statement and check the affected-row count before committing or compensating; the trade-off is extra conditional logic and retry handling in exchange for an enforced invariant.

**Case 3: Time Travel restores an older schema under newer Worker code**

- **Naive assumption / failure mode:** restoring a D1 database to an earlier timestamp is a complete rollback of the checkout incident.
- **Mechanism and observable signal:** the restored database lacks a column or table introduced by the newer Worker version, so queries fail with missing-column errors while the incident is still active and operators are rolling back only one side of the system.
- **Production practice and trade-off:** pair a Time Travel restore with the compatible Worker version or use expand-and-contract migrations so old and new schemas coexist; the trade-off is slower cleanup of obsolete columns for a safer recovery path.

## Expert and Niche Boundary Cases

- **Bookmark reads fall back to the primary while the replica lags — Trigger:** a client writes to the primary and immediately reads with the returned bookmark from a lagging edge replica. **Observable signal:** the unbookmarked read sees `undefined` from the replica, the bookmarked read returns the fresh value with `source: "primary"`, and after `syncFromPrimary` the same bookmarked read returns `source: "replica"` with the fresh value. **Blast radius:** without bookmark propagation, clients reload into stale or missing data right after their own write. **Decision/containment rule:** propagate the bookmark from write responses to subsequent reads in the same session and keep replicas within the session tolerance. Proof: [`../examples/04-d1-hyperdrive.test.ts`](../examples/04-d1-hyperdrive.test.ts) › `"prevents stale reads by falling back to primary when replica lags behind bookmark"` — asserts the unbookmarked replica read misses, the bookmarked read routes to the primary with fresh data, and the synced replica serves the fresh data locally.
- **Single-primary writes serialize all write traffic — Trigger:** high write volume from many PoPs reaches the primary D1 leader concurrently while edge replicas absorb reads. **Observable signal:** write latency and error rates rise with primary queue depth while read latency stays low on replicas. **Blast radius:** write-heavy tenants on a shared database slow each other; replicas cannot absorb the write load. **Decision/containment rule:** batch writes, shard tenants across databases, or route central transactional writes to Hyperdrive-backed regional engines. Proof: non-executable — the hermetic model implements bookmark routing only and has no SQL execution engine or write-contention timing; see [§1 Cloudflare D1 Architecture: Distributed Serverless SQLite](#1-cloudflare-d1-architecture-distributed-serverless-sqlite).
- **Time Travel recovery is bounded by retention and undelete windows — Trigger:** an operator discovers corruption after the retention period or deletes a database and waits past the undelete grace period. **Observable signal:** the requested historical timestamp is no longer restorable and deleted storage has passed its undelete window. **Blast radius:** permanent loss of rows after the bounded recovery window. **Decision/containment rule:** export logical backups or replicate critical tables outside D1 in addition to relying on Time Travel. Proof: non-executable — the suite has no D1 control-plane snapshot store or restoration API; see [§4 D1 Time Travel and Disaster Recovery](#4-d1-time-travel-and-disaster-recovery).

## Continuity

- **Previous module:** [Module 06: Durable Objects and Actor Model](06-durable-objects-and-actor-model.md) covers per-actor embedded SQLite and strong single-object consistency; D1 adds a shared single-primary database with distributed read replicas.
- **Next module:** [Module 08: R2 Object Storage and S3 Compatibility](08-r2-object-storage-and-s3-compatibility.md) handles large binary objects that should not live inside D1's 10 GB relational envelope.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — Module 07 is route stop 7 of 12.
- **Cross-track ownership:** [data-systems · Module 07 §3: Replication Lag Anomalies](../../../architecture/data-systems/modules/07-replication-mechanics-and-consensus.md#3-replication-lag-anomalies) owns read-your-writes and replication-lag anomaly definitions; this track adds D1 Sessions API bookmarks and primary fallback behavior.
- **Cross-track ownership:** [sqlite · Module 11 §5.1: Cloudflare D1: Globally distributed read replicas with session tokens](../../../technologies/sqlite/modules/11-edge-and-distributed-sqlite.md#51-cloudflare-d1-globally-distributed-read-replicas-with-session-tokens) covers D1's place in embedded SQLite replication; this track adds D1 batching, Time Travel, and Hyperdrive pooling mechanics.

---

## Interview Drill

<details><summary>1. How does Cloudflare D1 maintain high write integrity while providing low-latency edge reads?</summary>

D1 uses a single-primary architecture combined with distributed edge read replicas. All write mutations (`INSERT`, `UPDATE`, `DELETE`) route through Cloudflare's private backbone to a single authoritative primary database cluster, eliminating multi-master write conflicts. The primary commits the changes to a Write-Ahead Log (WAL) and streams them asynchronously to read replicas in edge data centers worldwide. Read queries (`SELECT`) execute against local replicas with sub-millisecond latency.

</details>

<details><summary>2. Explain how the D1 Sessions API solves read-after-write replication lag.</summary>

In an eventually consistent read-replica topology, a client that writes data to the primary might immediately issue a subsequent read that lands on an edge replica that has not yet applied the latest WAL update. The D1 Sessions API addresses this by generating a cryptographic bookmark token representing the write sequence number. On subsequent queries within that session (`env.DB.withSession(bookmark)`), D1 checks the replica's applied sequence. If the replica is up-to-date, it answers locally; if it is lagging, D1 transparently routes the query to the primary or waits for the replica to catch up, guaranteeing sequential consistency.

</details>

<details><summary>3. What specific problems does Cloudflare Hyperdrive solve when connecting serverless edge Workers to regional PostgreSQL databases?</summary>

Hyperdrive solves two major problems: connection exhaustion and latency. First, serverless workers scale to thousands of concurrent isolates across 300+ data centers, which quickly exhausts the `max_connections` limit of regional databases. Hyperdrive maintains pooled, authenticated connections from edge PoPs, multiplexing requests safely. Second, opening fresh TCP/TLS connections from cross-continental edges incurs multiple round-trip handshakes (150–300 ms). Hyperdrive keeps pre-established connections warm and caches repetitive read queries at the edge.

</details>

<details><summary>4. What guarantees does `db.batch()` provide in D1, and how does it optimize network performance?</summary>

`db.batch()` executes an array of prepared SQL statements within a single atomic transaction over a single network request round-trip. If any statement in the batch fails or violates a constraint, the underlying SQLite engine rolls back all prior statements in the batch, guaranteeing atomicity. Furthermore, by packaging multiple queries into one message, it eliminates sequential network latency round-trips between the Worker and the database engine.

</details>

<details><summary>5. What is D1 Time Travel, and what is the platform undelete retention window?</summary>

D1 Time Travel is an automated point-in-time recovery mechanism that continually archives transaction logs. It allows an administrator to inspect or restore a database to any specific minute within a 30-day retention window to recover from bad deployments, data corruption, or malicious operations. Furthermore, if a D1 database is deleted, Cloudflare preserves the underlying storage in an undelete grace period for 7 days before permanent deletion.

</details>
