# Module 08: Managed Databases

Relational and non-relational database services are the stateful core of modern cloud architectures. Moving from self-managed databases on virtual machines to managed cloud databases (such as Amazon RDS, Aurora, Cloud Spanner, and DynamoDB) offloads replication, backups, and failovers to the provider. However, engineers must understand replication mechanics, RPO/RTO trade-offs, global distributed consistency, and serverless connection pooling to avoid production outages.

## 1. High Availability: Synchronous Standbys vs. Asynchronous Read Replicas

Cloud relational database services (e.g., Amazon RDS Multi-AZ, Azure Flexible Server HA, Cloud SQL HA) offer two distinct replication topologies:

| Dimension | Multi-AZ Synchronous Standby | Asynchronous Read Replica |
| :-- | :-- | :-- |
| **Commit Protocol** | Synchronous physical block replication: client write is not acknowledged until written to both primary and standby storage | Asynchronous logical/WAL streaming replication: primary acknowledges write immediately; changes stream to replica in background |
| **Data Loss on Failover (RPO)** | **RPO = 0**: Zero data loss guaranteed | **RPO > 0**: Data committed during the replication lag window ($\Delta t$) is lost |
| **Serving Read Traffic** | Passive standby; cannot serve read queries | Active replica; serves read-only queries to offload primary |
| **Failover Automation** | Fully automated failover via DNS flip and storage re-attach ($30 - 60\text{ s}$) | Manual or automated promotion; promoting replica breaks replication stream |

```mermaid
flowchart TD
    subgraph PrimaryAZ["Availability Zone A (Primary)"]
        Client["Application Client"] -->|"1. Write Transaction"| PrimDB["Primary DB Node"]
        PrimDB -->|"2. Sync Block Replication"| StandbyStorage
    end
    subgraph StandbyAZ["Availability Zone B (Synchronous Standby)"]
        StandbyStorage["Standby Storage Volume"] -->|"3. Commit Ack"| PrimDB
        StandbyDB["Standby DB Node (Passive)"]
    end
    PrimDB -->|"4. Success Ack"| Client
    PrimDB -.->|"Async WAL Stream (Lag > 0)"| ReadReplica["Read Replica (Active Reads)"]
```

## 2. Recovery Metrics: RPO and RTO Mathematical Derivations

The resilience of a stateful system is quantified by two operational metrics:

```mermaid
timeline
    title Incident Recovery Timeline
    T0 : Last Recoverable Commit (T - RPO)
    T1 : Crash / Disaster Event (T = 0)
    T2 : Detection & Health Check Expiry
    T3 : Standby Node Promotion
    T4 : DNS TTL Expiry & Full Service Restoration (T + RTO)
```

1. **Recovery Point Objective (RPO)**: The maximum acceptable data loss measured backward in time from the moment of catastrophic hardware failure.
   - For Multi-AZ synchronous standby: $\text{RPO} = 0\text{ seconds}$.
   - For asynchronous read replica: $\text{RPO} = \text{ReplicationLag}(\Delta t)$.
   - For snapshot-based backups: $\text{RPO} = \text{TimeSinceLastSnapshot}$.
2. **Recovery Time Objective (RTO)**: The maximum acceptable duration of time to restore service functionality after an outage occurs.
   - Total Client Outage Time: $\text{RTO} = T_{\text{detection}} + T_{\text{promotion}} + T_{\text{DNS TTL}}$.

## 3. Globally Distributed SQL: Spanner, Aurora DSQL, and Cosmos DB

When relational workloads require global multi-region write scalability with strict serializable consistency, traditional single-primary replication breaks down due to the speed of light: a synchronous roundtrip between Virginia and Frankfurt takes $\approx 80 - 100\text{ ms}$.

### Google Cloud Spanner and TrueTime

Google Cloud Spanner solved global external consistency without distributed locking deadlocks by inventing **TrueTime**:

- TrueTime uses synchronized atomic clocks and GPS receivers in every Google datacenter to bound clock uncertainty to $\epsilon \approx 1 - 7\text{ ms}$.
- When Spanner assigns a commit timestamp $t$, it deliberately pauses execution for $2\epsilon$ ("commit wait") before releasing the write lock.
- **Guarantee**: If transaction $T_2$ begins after transaction $T_1$ commits anywhere on Earth, $T_2$ is guaranteed to receive a timestamp strictly greater than $T_1$ ($t_2 > t_1$), guaranteeing external consistency without a central global sequencer.

## 4. NoSQL Key Design and the Hot Partition Trap

Managed NoSQL document and key-value stores (e.g., Amazon DynamoDB, Google Cloud Firestore, Azure Cosmos DB) achieve horizontal scalability by partitioning data across storage nodes using a **Partition Key** (Hash Key).

```mermaid
flowchart TD
    subgraph Bad["Anti-Pattern: Hot Partition"]
        ReqBad["Writes: Status = 'ACTIVE'"] --> P1["Partition 1: 100% of Write IOPS (Throttled!)"]
        P2["Partition 2: 0% Idle"]
        P3["Partition 3: 0% Idle"]
    end
    subgraph Good["Best Practice: High Cardinality Key"]
        ReqGood["Writes: TenantId + UUID"] --> G1["Partition 1: 33% IOPS"]
        ReqGood --> G2["Partition 2: 33% IOPS"]
        ReqGood --> G3["Partition 3: 33% IOPS"]
    end
```

### The Hot Partition Anti-Pattern

If a developer selects a low-cardinality attribute (e.g., `Status: 'ACTIVE'` or `Date: '2026-11-07'`) as the partition key, all write operations map to the exact same physical storage partition. While the table has 50,000 provisioned write capacity units across the fleet, the single physical partition is capped at 1,000 WCU, resulting in HTTP 400 `ProvisionedThroughputExceededException` errors while 98% of the database capacity sits idle.

- **Remedy**: Use high-cardinality partition keys (e.g., `userId`, `deviceId`, or synthetic composite keys like `deviceId_hashSuffix`).

## 5. Connection Pooling for Serverless Workloads

Traditional relational database engines (PostgreSQL and MySQL) allocate dedicated memory and process threads per client connection (often 5–10 MB of RAM per connection). A standard database instance typically caps `max_connections` at 100–200.

### The Serverless Connection Exhaustion Failure

When serverless FaaS functions (AWS Lambda, Cloud Run) scale out in response to a traffic burst, 1,000 concurrent function invocations simultaneously open 1,000 direct database connections, immediately crashing the database with connection exhaustion errors.

```mermaid
flowchart LR
    subgraph Crash["Anti-Pattern: Direct Lambda Connections"]
        L1["1,000 Concurrent Lambdas"] -->|"1,000 Direct Connections"| DB["Postgres: max_connections=150 (CRASH)"]
    end
    subgraph Fixed["Modern Pattern: Managed Connection Pooler"]
        L2["1,000 Concurrent Lambdas"] -->|"Multiplexed Over HTTP/TCP"| Proxy["RDS Proxy / Hyperdrive / PgBouncer"]
        Proxy -->|"Maintains 50 Persistent Connections"| SafeDB["Postgres: Stable & Healthy"]
    end
```

- **Solution**: Deploy a managed connection proxy (Amazon RDS Proxy, Cloudflare Hyperdrive, or PgBouncer). The proxy maintains a small pool of 50 persistent connections to the database and efficiently multiplexes thousands of ephemeral serverless queries over that shared pool.

## 6. Executable Proofs

The zero RPO vs. async lag data loss calculation, failover timeline equations, and connection pooler necessity invariants are verified in our test suite:

| Assertion / Invariant | Implementation Mechanism | Test File Reference |
| :-- | :-- | :-- |
| **Zero RPO Synchronous Standby** | Proves Multi-AZ synchronous standby eliminates data loss compared to async replicas | [`../examples/08-managed-databases-and-rpo-rto.test.ts`](../examples/08-managed-databases-and-rpo-rto.test.ts) |
| **Serverless Connection Barrier** | Proves direct FaaS concurrency exhausts database `max_connections` without a pooler | [`../examples/08-managed-databases-and-rpo-rto.test.ts`](../examples/08-managed-databases-and-rpo-rto.test.ts) |

## 7. Then vs. Now: Database Paradigm Shift

- **Then**: Self-managed PostgreSQL running on a single EC2 instance; manual replication scripts; nightly tape dumps; direct client database connections.
- **Now**: Multi-AZ Aurora/Spanner clusters with automated storage auto-repair; zero-RPO synchronous standby failover; managed serverless connection proxies (RDS Proxy).

## 8. Provider Mapping Matrix

| Concept | AWS | Google Cloud | Microsoft Azure | Cloudflare |
| :-- | :-- | :-- | :-- | :-- |
| **Managed Relational** | Amazon RDS, Aurora | Cloud SQL, AlloyDB | Azure SQL DB, PostgreSQL Flexible | D1 (SQLite) |
| **Globally Distributed SQL** | Amazon Aurora DSQL | Google Cloud Spanner | Azure Cosmos DB (PostgreSQL) | D1 with global read replicas |
| **Managed NoSQL** | Amazon DynamoDB | Cloud Firestore, Bigtable | Azure Cosmos DB (NoSQL API) | Cloudflare KV, Durable Objects |
| **Connection Pooler** | Amazon RDS Proxy | Built-in AlloyDB Pooler | Azure Database PgBouncer | Cloudflare Hyperdrive |
| **In-Memory Cache** | ElastiCache (Valkey/Redis) | Memorystore for Valkey | Azure Managed Redis | Cache API, KV |

## 9. Algorithm: Database Failover RPO and RTO Simulation

<!-- algorithm: SIMULATE_DATABASE_FAILOVER lib=../examples/lib/cloud-models.ts#DatabaseRecoverySimulator -->

```text
SIMULATE_DATABASE_FAILOVER(config)
1  if config.mode = SYNCHRONOUS_STANDBY then
2      rpoSeconds := 0
3  else
4      rpoSeconds := config.replicationLagSeconds
5  end if
6  // invariant: RPO is zero exactly when commit acknowledgement waited for the standby; RTO always includes detection plus promotion
7  rtoSeconds := config.detectionTimeSeconds + config.promotionTimeSeconds
8  totalClientOutageSeconds := rtoSeconds + config.dnsTtlSeconds
9  return {rpoSeconds, rtoSeconds, totalClientOutageSeconds}
```

**Optimizations:** The simulation separates server-side recovery time from client-observed outage by adding DNS TTL explicitly, which exposes where caching dominates the user-visible RTO; the trade-off is that connection-pool backoff, retry amplification, and replication catch-up are omitted. **Complexity:** $O(1)$ time and $O(1)$ space.

Implementation: [`examples/lib/cloud-models.ts`](../examples/lib/cloud-models.ts).

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Hot partition throttling while table capacity sits idle**

- **Naive assumption / failure mode:** A partition key with a single active value such as `Status = 'ACTIVE'` is assumed to spread writes because the table has thousands of provisioned write capacity units in total.
- **Mechanism and observable signal:** A single physical partition caps write throughput independently of the aggregate table capacity, so requests for that key receive `ProvisionedThroughputExceededException` while other partitions remain idle; the signal is throttling concentrated on one key value with low overall utilization.
- **Production practice and trade-off:** Use high-cardinality keys such as tenant ID plus entity ID, or add synthetic write-sharding suffixes and aggregate reads; the trade-off is multi-item read fan-out and more complex query patterns.

**Case 2: Serverless burst exhausting database connection slots**

- **Naive assumption / failure mode:** Lambda concurrency is assumed to safely scale the database tier because each invocation uses a short-lived connection.
- **Mechanism and observable signal:** Relational engines allocate dedicated memory per connection and enforce a `max_connections` ceiling; hundreds of concurrent cold functions each opening a connection exhaust the slots, producing connection-refused or reserved-slot errors while CPU and IO remain modest.
- **Production practice and trade-off:** Put a managed connection pooler in front of the database to multiplex ephemeral client connections over a fixed persistent pool; the trade-off is an extra network hop, pool sizing policy, and transaction-mode restrictions on session state.

**Case 3: Client outage extending past database promotion because of DNS TTL**

- **Naive assumption / failure mode:** Recovery time is estimated as the failover promotion time alone, ignoring how long application clients keep using the old primary endpoint.
- **Mechanism and observable signal:** Clients continue resolving and holding the old primary address until DNS TTL and connection pools expire, so end-to-end outage is promotion time plus client cache time; the signal is successful standbys promotion with continued client errors after the new primary is healthy.
- **Production practice and trade-off:** Measure and budget end-to-end outage including DNS TTL and pool drain, and set TTLs deliberately against resolver behavior; the trade-off is shorter TTLs add more DNS query load and still cannot beat client-side caches without connection-level retry logic.

## Expert and Niche Boundary Cases

- **Synchronous standby versus asynchronous replica RPO/RTO — Trigger:** The same failover scenario runs against a synchronous Multi-AZ standby and an asynchronous cross-region read replica with replication lag. **Observable signal:** The synchronous standby yields RPO 0 seconds, RTO 55 seconds, and 60 seconds of client outage including DNS TTL, while the asynchronous replica yields RPO 45 seconds, RTO 180 seconds, and 240 seconds of client outage. **Blast radius:** Promoting an asynchronous replica for an HA event loses committed transactions during replication lag; quoting only promotion time understates user-visible outage. **Decision/containment rule:** Use synchronous replication for RPO 0 HA within a region and treat asynchronous replicas as read scaling or DR with explicit RPO, adding DNS TTL to the stated RTO. Proof: [`../examples/08-managed-databases-and-rpo-rto.test.ts`](../examples/08-managed-databases-and-rpo-rto.test.ts) › `"achieves zero RPO with synchronous standby vs non-zero RPO with async read replica failover"` — asserts 0/55/60 for synchronous standby and 45/180/240 for the asynchronous replica.
- **Connection-limit barrier without a pooler — Trigger:** A serverless deployment scales to 800 concurrent functions against a database limited to 150 connections without a proxy. **Observable signal:** The direct-connection check returns false because the concurrency exceeds the connection ceiling. **Blast radius:** A traffic burst drives the database into connection exhaustion and collateral failures for other clients. **Decision/containment rule:** Require a connection pooler with bounded persistent connections before exposing relational databases to elastic function fleets. Proof: [`../examples/08-managed-databases-and-rpo-rto.test.ts`](../examples/08-managed-databases-and-rpo-rto.test.ts) › `"demonstrates connection pooling necessity for serverless FaaS workloads"` — asserts 800 concurrent Lambda instances cannot be handled by 150 direct database connections.
- **TrueTime commit-wait uncertainty bound — Trigger:** A globally distributed SQL transaction commits while clock uncertainty across regions is nonzero. **Observable signal:** Commit is held for the uncertainty interval before becoming visible, so later transactions receive strictly higher timestamps. **Blast radius:** Skipping the wait or assuming unsynchronized wall clocks breaks external consistency and allows reordered transactions. **Decision/containment rule:** Bound clock uncertainty with synchronized clocks and wait out the uncertainty before releasing commit timestamps. Proof: non-executable — clock uncertainty and commit-wait timing are provider-internal and not simulated by the deterministic suite in `../examples/`; see [Google Cloud Spanner and TrueTime](#google-cloud-spanner-and-truetime).

## Continuity

- **Previous module:** [Module 07: Storage Classes and Data Durability](07-storage-classes-and-durability.md)
- **Next module:** [Module 09: Messaging and Event-Driven Integration](09-messaging-and-event-driven-integration.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — Stop 8 of 14 on the ordered route: covers stateful database failover and consistency before decoupled messaging.
- **Cross-track ownership:** [data-systems · Module 07 §1: Replication Architectures: Single-Leader, Multi-Leader, and Leaderless](../../../architecture/data-systems/modules/07-replication-mechanics-and-consensus.md#1-replication-architectures-single-leader-multi-leader-and-leaderless) owns replication topologies and quorum theory; this track adds managed Multi-AZ standbys and read-replica RPO/RTO composition.
- **Cross-track ownership:** [data-systems · Module 07 §3: Replication Lag Anomalies](../../../architecture/data-systems/modules/07-replication-mechanics-and-consensus.md#3-replication-lag-anomalies) owns replication lag anomalies; this track adds managed failover timelines and DNS TTL effects on client outage.
- **Cross-track ownership:** [distributed-systems · Module 03 §5: Google Spanner's TrueTime and Commit-Wait](../../../architecture/distributed-systems/modules/03-time-clocks-and-ordering.md#5-google-spanners-truetime-and-commit-wait) owns TrueTime and commit-wait theory; this track adds managed globally distributed SQL service framing.

---

## Interview Drill

<details><summary>1. Why does an Amazon RDS Multi-AZ synchronous standby deployment achieve an RPO of 0, while an asynchronous read replica does not?</summary>

In an RDS Multi-AZ synchronous standby deployment, write transactions use synchronous physical block-level replication: when the primary writes a page, the write is replicated across private low-latency links to the standby storage in AZ-b before the transaction is acknowledged as committed to the client. If AZ-a fails catastrophically, the standby storage contains 100% of committed transactions (RPO = 0). An asynchronous read replica relies on asynchronous WAL streaming: writes are acknowledged on the primary immediately, creating a replication lag window ($\Delta t$). If the primary crashes, transactions in transit are lost (RPO > 0).
</details>

<details><summary>2. How does Google Cloud Spanner achieve external serializable consistency across global regions without distributed deadlocks?</summary>

Spanner utilizes the TrueTime API, which leverages GPS receivers and atomic clocks in Google datacenters to bound clock uncertainty to $\epsilon \approx 1 - 7\text{ ms}$. When a transaction writes, Spanner assigns a commit timestamp $t$ and pauses execution for $2\epsilon$ ("commit wait") before releasing locks and acknowledging to the client. This guarantees that any subsequent transaction anywhere on Earth receives a timestamp strictly greater than $t$, ensuring monotonic global order without central coordinators.
</details>

<details><summary>3. What is a "hot partition" in DynamoDB, and what architectural pattern prevents it?</summary>

A hot partition occurs when write or read traffic is disproportionately concentrated on a single partition key value (e.g., partitioning by a static status string or current date). Because physical storage partitions are capped at 1,000 write capacity units (WCU) and 3,000 read capacity units (RCU), the single physical partition throttles with `ProvisionedThroughputExceededException`, even if the overall table has vast unused capacity. The pattern to prevent this is choosing high-cardinality keys (e.g., UUIDs) or applying synthetic "write sharding" (appending random suffix digits `_0` through `_9` to the key).
</details>

<details><summary>4. Why do serverless architectures (like AWS Lambda) require connection proxies when communicating with relational databases?</summary>

Relational databases allocate dedicated process/thread memory per connection ($\approx 5 - 10\text{ MB}$ per connection in PostgreSQL) and enforce a strict ceiling on `max_connections` (typically 100–200). When serverless Lambda functions scale outward to handle incoming bursts, 1,000 concurrent Lambda instances open 1,000 separate database connections, instantly exhausting database connection limits and crashing the server. Connection proxies (like RDS Proxy or Hyperdrive) maintain a stable pool of persistent connections and multiplex thousands of ephemeral serverless requests over that pool.
</details>

<details><summary>5. What components determine the Recovery Time Objective (RTO) during an automated database failover?</summary>

Total RTO is determined by: (1) Fault detection time—the duration required for health checks to confirm primary unresponsiveness (typically 15–30 seconds); (2) Promotion time—the duration required to promote the standby instance and mount storage (typically 20–30 seconds); (3) Client propagation latency—the time required for client DNS caches and connection pools to flush and resolve the database endpoint to the new primary IP (governed by DNS TTL).
</details>
