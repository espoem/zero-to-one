# Module 09 — Distributed Transactions, Atomic Commit, and Sagas

In a centralized relational database, ACID transactions are enforced using local write-ahead logging (WAL) and two-phase locking (2PL). In a distributed architecture where data is partitioned across multiple independent nodes or microservices, achieving atomicity and isolation requires coordinating commits across independent storage engines without introducing single points of failure or indefinite deadlocks. This module examines the **Atomic Commit Problem**, **Two-Phase Commit (2PC)** and its inherent blocking flaw, **Three-Phase Commit (3PC)**, **Google Percolator**, **Google Spanner**, the **Sagas Pattern**, the **Transactional Outbox**, and Atul Adya's formal **Transaction Anomaly Taxonomy ($G_0, G_1, G_2$)**.

---

## 1. The Atomic Commit Problem

The **Atomic Commit Problem** requires that either all participating nodes commit a transaction or all abort it, ensuring no partial updates occur across nodes:

```mermaid
flowchart TD
    subgraph AtomicCommitAxioms["Atomic Commit Requirements"]
        direction TD
        SafetyCommit["1. Uniform Agreement:\nNo two participants decide different outcomes (all commit, or all abort)."]
        ValidityCommit["2. Validity:\nIf all participants vote YES and no failure occurs, the decision MUST be COMMIT."]
        NonTrivialityCommit["3. Non-Triviality:\nIf any participant votes NO, the decision MUST be ABORT."]
        TerminationCommit["4. Liveness / Termination:\nAll correct participants eventually reach a permanent decision."]
    end
```

---

## 2. Two-Phase Commit (2PC): Protocol and the Blocking Flaw

Introduced by Jim Gray in 1978, **Two-Phase Commit (2PC)** is the classic protocol for coordinating atomic commit across multiple participants:

```mermaid
sequenceDiagram
    autonumber
    participant Coord as Coordinator
    participant P1 as Participant 1
    participant P2 as Participant 2

    Note over Coord,P2: PHASE 1: PREPARE (Voting Phase)
    Coord->>P1: PREPARE
    Coord->>P2: PREPARE
    Note over P1: Writes changes & locks to WAL
    P1-->>Coord: VOTE_COMMIT
    Note over P2: Writes changes & locks to WAL
    P2-->>Coord: VOTE_COMMIT

    Note over Coord: All voted COMMIT! Coordinator logs COMMIT to WAL

    Note over Coord,P2: PHASE 2: COMMIT (Execution Phase)
    Coord->>P1: GLOBAL_COMMIT
    Coord->>P2: GLOBAL_COMMIT
    Note over P1: Commits, releases locks
    P1-->>Coord: ACK
    Note over P2: Commits, releases locks
    P2-->>Coord: ACK
    Note over Coord: Coordinator deletes transaction state
```

### The Blocking Flaw of 2PC

2PC is a **blocking protocol**:

```mermaid
sequenceDiagram
    autonumber
    participant Coord as Coordinator
    participant P1 as Participant 1
    participant P2 as Participant 2

    Coord->>P1: PREPARE
    Coord->>P2: PREPARE
    P1-->>Coord: VOTE_COMMIT (P1 is now PREPARED and holding locks)
    P2-->>Coord: VOTE_COMMIT (P2 is now PREPARED and holding locks)

    Note over Coord: Coordinator logs COMMIT to disk... and CRASHES!
    Note over P1,P2: Both P1 and P2 are stuck in PREPARED state!
    Note over P1,P2: P1 and P2 CANNOT abort (coordinator may have decided COMMIT)
    Note over P1,P2: P1 and P2 CANNOT commit (coordinator may have timed out and decided ABORT)
    Note over P1,P2: SYSTEM BLOCKS INDEFINITELY HOLDING EXCLUSIVE LOCKS!
```

If the coordinator crashes while participants are in the `PREPARED` state, participants cannot unilaterally decide to abort (the coordinator might have sent `COMMIT` to another participant) nor can they decide to commit (a participant might have voted `ABORT`). **They must wait indefinitely holding database row locks**, causing cascading lock starvation across the entire enterprise.

---

## 3. Three-Phase Commit (3PC) and Why It Is Unused

Dale Skeen (1981) proposed **Three-Phase Commit (3PC)** to make atomic commit non-blocking by introducing a `PRE_COMMIT` phase:

1. `CAN_COMMIT?` (Vote)
2. `PRE_COMMIT` (All voted yes; prepare to commit)
3. `DO_COMMIT` (Commit)

### Why 3PC Fails in Production

3PC assumes a **crash-stop model with synchronous networks**. Under **network partitions**, 3PC fails catastrophically: if a partition separates participants, the nodes on one side of the partition may time out and decide `ABORT`, while nodes on the other side advance to `PRE_COMMIT` and decide `COMMIT`. **3PC produces split-brain data corruption under network partitions**, making it completely unsuitable for real-world IP networks.

---

## 4. Modern Distributed Transactions: Percolator and Spanner

### 1. Google Percolator (Peng & Dabek, 2010)

Percolator provides Distributed Snapshot Isolation over Bigtable without a centralized coordinator:

- Uses a **Timestamp Oracle (TSO)** for read and commit timestamps.
- Eliminates 2PC coordinator failure by designating one cell as the **Primary Lock**. All other participating cells create **Secondary Locks** that store a pointer pointing back to the Primary Lock.
- **Roll-forward / Roll-back Recovery**: If a client crashes mid-commit, another transaction attempting to read the locked data checks the status of the Primary Lock:
  - If the Primary Lock was committed, the reader rolls the secondary lock forward!
  - If the Primary Lock was aborted or missing, the reader cleans up and rolls back!

```mermaid
flowchart TD
    subgraph PercolatorLocks["Percolator Primary-Secondary Lock Architecture"]
        PrimaryCell["Primary Lock Cell:\n(lock: 'primary', data: 'val1', status: COMMITTED)"]
        Secondary1["Secondary Cell 1:\n(lock: '-> points to PrimaryCell')"]
        Secondary2["Secondary Cell 2:\n(lock: '-> points to PrimaryCell')"]
        Secondary1 -.->|"Resolves lock status by querying"| PrimaryCell
        Secondary2 -.->|"Resolves lock status by querying"| PrimaryCell
    end
```

### 2. Google Spanner (Corbett et al., 2012)

Google Spanner marries **Paxos groups** with **Two-Phase Commit**:

- Data is sharded across thousands of Paxos replication groups.
- A 2PC transaction is coordinated not between single fragile machines, but between **Paxos leader nodes**.
- If a coordinator leader crashes, its Paxos group immediately elects a new leader that resumes the 2PC commit without blocking!
- Uses **TrueTime commit-wait** to enforce global Strict Serializability.

---

## 5. The Sagas Pattern: Long-Running Distributed Workflows

When transactions span multiple autonomous microservices (Order Service $\to$ Payment Service $\to$ Inventory Service), holding 2PC database locks across services for seconds is disastrous for throughput. The **Sagas Pattern** (Garcia-Molina & Salem, 1987) decomposes a distributed transaction into a sequence of local transactions:

$$T_1, T_2, \dots, T_n$$

Every forward transaction $T_i$ is paired with an idempotent **Compensating Transaction** $C_i$ that semantically undoes its changes:

$$C_1, C_2, \dots, C_{n-1}$$

```mermaid
sequenceDiagram
    autonumber
    participant O as Order Service
    participant P as Payment Service
    participant I as Inventory Service

    O->>O: 1. Create Order (T1: PENDING)
    O->>P: 2. Process Payment (T2)
    P->>P: 3. Payment Succeeded ($100 charged)
    P->>I: 4. Reserve Inventory (T3)
    Note over I: Out of stock! T3 FAILS!
    I-->>P: 5. Inventory Failed
    P->>P: 6. Compensating Txn (C2: Refund $100)
    P-->>O: 7. Payment Refunded
    O->>O: 8. Compensating Txn (C1: Order CANCELLED)
```

### Orchestration vs. Choreography

- **Choreography**: Services publish events (e.g. `PaymentProcessed`) and listen to peer events. Simple for small workflows, but hard to trace, test, and debug as service count grows.
- **Orchestration**: A centralized **Saga Orchestrator** (e.g. Temporal, AWS Step Functions) explicitly coordinates steps, state transitions, timeouts, and compensatory rollbacks. Highly recommended for enterprise workflows.

![Atomic Commit Protocols: 2PC, 3PC, Percolator, Spanner, and Sagas Animation](../assets/09-2pc-3pc-percolator-spanner-saga-animated.svg)

_Step-by-step mechanics:_ (1) Classic 2PC blocks lock-holding participants if the coordinator crashes after `VOTE_COMMIT`, while 3PC's `PRE_COMMIT` splits into conflicting `ABORT`/`COMMIT` decisions under network partitions. (2) Percolator eliminates the single coordinator using primary/secondary lock pointers with TSO roll-forward/roll-back, and Spanner runs 2PC between fault-tolerant Paxos group leaders. (3) Long-running microservice Sagas execute local transactions $T_1 \to T_2 \to T_3$ and trigger idempotent compensating transactions $C_2 \to C_1$ on failure.

---

## 6. The Dual-Write Problem and the Transactional Outbox

A classic microservice anti-pattern is executing a local database write and then publishing an event to a message broker (e.g. Apache Kafka):

```mermaid
flowchart TD
    Client["Client Request"] --> Step1["1. DB.commit() (Order created)"]
    Step1 --> Crash{"Server Crashes or Network Drops!"}
    Crash -.-> Step2["2. Kafka.publish() NEVER EXECUTES!"]
    Step2 --> Discrepancy["Database contains Order, but Event never sent!\n(Catastrophic State Inconsistency)"]
```

### The Transactional Outbox Pattern

Atomicity across database and messaging is achieved using a local database **Outbox Table**:

```mermaid
flowchart TD
    subgraph LocalACID["Single Local ACID Transaction"]
        T1["Write Business Data to 'orders' table"]
        T2["Write Event Payload to 'outbox' table"]
        T1 --- T2
    end
    LocalACID --> Poller["CDC Relay / Debezium / Background Poller"]
    Poller --> Kafka["Publish to Apache Kafka / RabbitMQ"]
    Kafka --> Ack["Mark Outbox Record as PROCESSED"]
```

Because updating `orders` and inserting into `outbox` occur within the **same local ACID database transaction**, either both succeed or both roll back. A reliable background process (or Change Data Capture via Debezium) streams outbox records to Kafka with at-least-once delivery guarantees.

---

## 7. Atul Adya's Transaction Anomaly Taxonomy ($G_0, G_1, G_2$)

In his 1999 MIT doctoral thesis, Atul Adya established the formal mathematical graph dependency taxonomy for transactional anomalies, now used by Jepsen and **Elle**:

```mermaid
flowchart TD
    subgraph AdyaTaxonomy["Adya Anomaly Taxonomy"]
        G0["G0: Dirty Write\nTransaction T2 overwrites a value written by active T1 before T1 commits."]
        G1["G1: Aborted / Dirty Read\nTransaction T2 reads data written by T1, and T1 subsequently aborts."]
        G2["G2: Anti-Dependency Cycles (Write Skew)\nA cycle of read-write dependency edges (T1 -rw-> T2 -rw-> T1)\nviolating Serializability."]
    end
```

---

<!-- algorithm: TWO_PHASE_COMMIT lib=../examples/lib/transactions.ts#TwoPhaseParticipant -->

```text
TWO_PHASE_COMMIT(participants, resources)
1  votes <- []
2  for each (p, r) in zip(participants, resources)           // Phase 1: Prepare
3      // invariant: every participant that voted YES holds its exclusive lock on r and sits in PREPARED
4      ok <- p.PREPARE(r)
5      append ok to votes
6  if all values in votes are true                           // Phase 2: Decision
7      for each p in participants
8          p.COMMIT()                                        // releases lock
9      return COMMITTED
10 else
11     for each p in participants
12         p.ABORT()                                         // releases lock
13     return ABORTED
```

Because Phase 2 executes `COMMIT` only when every participant durably entered `PREPARED` holding its lock, no conflicting transaction can touch those resources during the decision window, and uniform broadcast guarantees every participant reaches the identical final state (or blocks safely holding locks if the coordinator crashes before Phase 2 completes). Time complexity is $O(P)$ messages per round across $P$ participants ($2$ RTTs); space complexity is $O(P)$ coordinator log state.

**Optimizations:** Presumed-abort (Mohan et al. 1986) avoids forcing abort records to disk and forgets aborted transactions immediately after Phase 2, cutting WAL `fsync` overhead on rollback-heavy workloads while preserving recovery correctness (any missing coordinator record defaults to `ABORT`). Co-locating 2PC coordinators on Paxos/Raft leaders (Spanner) removes single-coordinator blocking at the cost of intra-group replication latency.

Runnable implementations: TypeScript [`TwoPhaseParticipant`](../examples/lib/transactions.ts), Python [`TwoPhaseParticipant`](../examples/python/lib/transactions.py), Scala [`TwoPhaseParticipant`](../examples/scala/lib/Transactions.scala).

<!-- algorithm: SAGA_EXECUTE lib=../examples/lib/transactions.ts#SagaOrchestrator -->

```text
SAGA_EXECUTE(state, steps)
1  executed <- empty stack
2  for each step in steps
3      // invariant: executed contains exactly the prefix of steps whose forward effects are currently applied to state, in execution order
4      ok <- step.forward(state)
5      if ok
6          push step onto executed
7      else
8          while executed is not empty
9              compStep <- pop(executed)
10             compStep.compensate(state)
11         return (success = false, rolledBack = true)
12 return (success = true, rolledBack = false)
```

Pushing each succeeded forward step onto a LIFO stack ensures compensations run in strict reverse order ($C_k, C_{k-1}, \dots, C_1$), unwinding dependent state mutations without holding cross-service locks across steps. Time complexity is $O(S)$ steps (at most $2S - 1$ forward + compensating calls for $S$ steps); space complexity is $O(S)$ for the executed-step stack.

**Optimizations:** Checkpointing the executed-step log in a durable workflow engine (e.g., Temporal) prevents losing compensation state on orchestrator crash, trading durable write latency per step for recoverable execution. Running independent forward steps in parallel cuts total wall-clock latency while requiring DAG-ordered compensation dependencies on failure.

Runnable implementations: TypeScript [`SagaOrchestrator`](../examples/lib/transactions.ts), Python [`SagaOrchestrator`](../examples/python/lib/transactions.py), Scala [`SagaOrchestrator`](../examples/scala/lib/Transactions.scala).

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Non-Idempotent Saga Compensation Retries Double-Refund Customers**

- **Naive assumption / failure mode:** A Saga orchestrator assumes backward compensation steps (`RefundPayment`) always succeed on the first RPC call, issuing unkeyed retries when a payment gateway times out.
- **Mechanism and observable signal:** The payment provider processed the first refund but dropped the reply packet; an unkeyed retry issues a second refund for the same order, causing ledger imbalances (`sum(refunds) > sum(charges)`) and negative settlement reconciliation alerts hours later.
- **Production practice and trade-off:** Persist an idempotency key derived from `(sagaId, stepName, 'compensate')` for every forward and compensating call and route dead-lettered compensations to manual review; this adds durable step-state tracking while guaranteeing at-most-once financial side effects.

**Case 2: Outbox Relay Publishes Unordered Duplicates After Restart**

- **Naive assumption / failure mode:** A team adopts the Transactional Outbox pattern with a polling relay and assumes downstream Kafka consumers see each event exactly once in commit order.
- **Mechanism and observable signal:** The relay crashes after publishing outbox row `42` to Kafka and before marking row `42` as `PROCESSED` in PostgreSQL; upon restart it republishes row `42`, surfacing duplicate `order_created` events (`consumer_dedupe_hits` spikes) and risking out-of-order state regressions if multiple pollers race concurrently.
- **Production practice and trade-off:** Use log-based CDC (single-reader WAL tailing via Debezium) keyed by aggregate ID, paired with idempotent downstream consumers tracking monotonic event version numbers; this avoids polling load and out-of-order multi-poller races at the cost of operating CDC connector state.

## Expert and Niche Boundary Cases

- **Coordinator crash leaves PREPARED participants holding exclusive locks — Trigger:** Both participants vote `YES` (`PREPARED`) and acquire locks on `row_100` and `row_200`, and the coordinator dies before sending `GLOBAL_COMMIT` or `ABORT`. **Observable signal:** Both participants remain pinned in `state === 'PREPARED'` with non-null `heldLock`, blocking any concurrent transaction touching those rows. **Blast radius:** Cascading connection-pool exhaustion and lock timeouts across all unrelated traffic colliding with the locked keys. **Decision/containment rule:** Replicate the 2PC coordinator state machine on Paxos/Raft (Spanner pattern) or use Percolator primary-lock resolution so peers can finish or roll back without waiting for a single host. Proof: [`../examples/transactions.test.ts`](../examples/transactions.test.ts) › `"2PC blocks participants with locks held if coordinator crashes during PREPARED"` — asserts both participants remain in `'PREPARED'` holding `'row_100'` and `'row_200'` (companion bounded spec `09-two-phase-commit.tla.ts` checks lock retention and uniform outcome across both votes).
- **Saga reverse compensation unwinds committed prefix on mid-workflow failure — Trigger:** Step 1 (`CreateOrder`) and Step 2 (`ChargePayment`) succeed, and Step 3 (`ReserveInventory`) returns `false` (out of stock). **Observable signal:** Order and payment briefly appear committed to external observers (missing Isolation) before reverting to `orderCreated === false` and `paymentCharged === 0`. **Blast radius:** Intermediate uncommitted business states remain visible during the rollback window, allowing concurrent workflows to act on phantom reservations unless guarded by semantic states (`PENDING`). **Decision/containment rule:** Model intermediate states explicitly (e.g., `PENDING` / `RESERVED`) and run pivot/non-compensatable steps last or via forward recovery. Proof: [`../examples/transactions.test.ts`](../examples/transactions.test.ts) › `"Saga Orchestrator rolls back already committed steps when later step fails"` — asserts `res.rolledBack === true`, `orderCreated === false`, and `paymentCharged === 0`.
- **3PC split-brain commit under network partition — Trigger:** A network partition isolates participants after some receive `PRE_COMMIT` while others time out waiting in `CAN_COMMIT`. **Observable signal:** The `PRE_COMMIT` subset advances to `DO_COMMIT` while the timed-out subset unilaterally aborts, producing divergent final states across participants. **Blast radius:** Irrevocable violation of Uniform Agreement in atomic commit. **Decision/containment rule:** Never deploy classic 3PC over asynchronous or partition-prone IP networks; use consensus-backed 2PC (Paxos/Raft coordinator) instead. Proof: non-executable — the local transaction suite implements 2PC and Sagas rather than 3PC network partition simulation; see [§3](#3-three-phase-commit-3pc-and-why-it-is-unused).

## Continuity

- **Previous module:** [Module 08: Distributed Coordination & Locks](08-distributed-coordination-and-locks.md) supplies consensus-backed locks and fencing used by transaction coordinators and lease managers.
- **Next module:** [Module 10: Messaging, Distributed Logs & Partitioning](10-messaging-logs-and-delivery-semantics.md) covers the append-only commit logs and transactional brokers fed by the Transactional Outbox.
- **Study path:** Stop 5 of 6 (Transactions, Logs & CRDTs) in [STUDY-PATH.md](../STUDY-PATH.md#1-ordered-route-six-stops-from-impossibility-to-global-consensus).
- **Cross-track ownership:** [data-systems · Module 05 §2: The Concurrency Anomaly Hierarchy: Berenson and Adya Frameworks](../../data-systems/modules/05-transactions-acid-and-isolation-levels.md#2-the-concurrency-anomaly-hierarchy-berenson-and-adya-frameworks) owns database isolation anomalies ($G_0, G_1, G_2$); this track owns cross-node atomic commit (2PC/3PC/Percolator/Spanner) and formal Saga/Outbox correctness.
- **Cross-track ownership:** [system-design · Module 24 §2: Distributed Transaction Evolution: Sharded Redis, 2PC, Try-Confirm/Cancel (TC/C), and Saga](../../system-design/modules/24-digital-wallet.md#2-distributed-transaction-evolution-sharded-redis-2pc-try-confirmcancel-tcc-and-saga) composes TC/C and Sagas in a wallet architecture; this track owns the underlying atomic-commit proofs.

## Interview Drill

<details><summary>1. Why is Two-Phase Commit considered an anti-pattern across microservice boundaries?</summary>

2PC requires all participating services to acquire exclusive row-level database locks during Phase 1 (`PREPARE`) and hold them until Phase 2 (`COMMIT`). In a microservices architecture, network latency between services and third-party dependencies would hold database locks for hundreds of milliseconds or seconds, collapsing database throughput. Furthermore, if the coordinator crashes, all services are blocked indefinitely holding locks, violating service autonomy and fault isolation.
</details>

<details><summary>2. How does the Transactional Outbox pattern prevent the Dual-Write anomaly?</summary>

The Dual-Write anomaly occurs when an application updates a database and sends an event to a message queue in two uncoordinated steps; a crash between the two creates data drift. The Transactional Outbox writes the outgoing event into an `outbox` table in the _same_ database transaction as the business entity. Because both records are committed in a single local ACID transaction, the event is guaranteed to be persisted if and only if the business data is saved. A separate Change Data Capture (CDC) process reliably tails the outbox table and streams events to Kafka.
</details>

<details><summary>3. What is the fundamental difference between forward recovery and backward recovery in a Saga?</summary>

- **Backward Recovery**: When a step fails, the saga executes compensating transactions in reverse order ($C_k, C_{k-1}, \dots$) to undo already committed local transactions and return the system to an abort state.
- **Forward Recovery**: Used when a step cannot be undone (e.g. money transferred or email sent). The saga retries the failed step continuously (with idempotency) until it succeeds, guaranteeing that the workflow eventually terminates in a successful state.

</details>

<details><summary>4. How does Google Percolator resolve abandoned secondary locks after a client crash?</summary>

Every transaction in Percolator designates one cell as the **Primary Lock** and sets all other cells as **Secondary Locks** that point to the Primary. If a client crashes, another transaction attempting to access a locked cell follows the backpointer to inspect the Primary Lock. If the Primary Lock is marked `COMMITTED`, the reader knows the transaction succeeded and rolls the secondary lock forward. If the Primary Lock has rolled back or expired, the reader cleans up the lock, guaranteeing recovery without a dedicated coordinator.
</details>

<details><summary>5. What is the G2 anomaly in Adya's taxonomy, and what isolation level is required to prevent it?</summary>

$G_2$ represents anti-dependency cycles (also known as **Write Skew**), where transaction $T_1$ reads a state that transaction $T_2$ overwrites, and $T_2$ reads a state that $T_1$ overwrites ($T_1 \xrightarrow{rw} T_2 \xrightarrow{rw} T_1$). Snapshot Isolation allows $G_2$ because neither transaction modifies a row that the other modified. Preventing $G_2$ requires **Serializability** (or Strict Serializability), which tracks read-write anti-dependencies and aborts one of the conflicting transactions.
</details>
