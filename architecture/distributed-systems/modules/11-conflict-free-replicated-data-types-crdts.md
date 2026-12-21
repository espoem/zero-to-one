# Module 11 — Conflict-Free Replicated Data Types (CRDTs) and Local-First Architecture

Consensus algorithms (Raft, Paxos) enforce linearizability by routing updates through a single leader or majority quorum. While optimal for banking ledgers and cluster metadata, this model is fundamentally incompatible with mobile devices, disconnected laptops, offline collaborative tools, and edge computing where nodes must operate without constant internet connectivity. **Conflict-Free Replicated Data Types (CRDTs)** achieve **Strong Eventual Consistency (SEC)** without any synchronous consensus, enabling replicas to accept concurrent mutations offline and mathematically converge to the identical state when reconnected. This module explores **State-based (CvRDT)** and **Operation-based (CmRDT)** models, the join-semilattice axioms, canonical implementations (**G-Counter**, **PN-Counter**, **OR-Set**, **Sequence CRDTs**), tombstone garbage collection, and the **Local-First software architecture**.

---

## 1. Strong Eventual Consistency (SEC) and the Semilattice Axioms

Formally defined by Marc Shapiro et al. at INRIA in 2011, a system provides **Strong Eventual Consistency (SEC)** if:

1. **Eventual Delivery**: Any update executed at one replica is eventually delivered to all replicas.
2. **Strong Convergence**: Any two replicas that have delivered the same set of updates have the **exact same internal state**, regardless of the order in which updates were received.

```mermaid
flowchart TD
    subgraph ConvergenceComparison["Convergence Under Network Partitions"]
        direction LR
        Consensus["Consensus (CP):\nBlocks writes during partition\nto preserve Linearizability."]
        EventualConsistency["Eventual Consistency (AP):\nAccepts writes, but requires complex manual conflict resolution\nor data loss (Last-Write-Wins)."]
        SEC["Strong Eventual Consistency (CRDTs):\nAccepts writes locally without locks;\nMathematically converges to identical state with ZERO conflicts!"]
    end
```

---

## 2. State-Based CRDTs (CvRDT) and Join-Semilattices

In a **State-Based CRDT (CvRDT)**, replicas synchronize by periodically sending their complete state across the network and merging it into peer states.

### The Join-Semilattice Mathematical Foundation

A CvRDT is governed by a **join-semilattice** $(S, \sqcup, \le)$:

- $S$ is a set of valid states partially ordered by $\le$.
- $\sqcup$ is a binary merge operator computing the **Least Upper Bound (LUB)** of any two states.

```mermaid
flowchart TD
    subgraph SemilatticeAxioms["The Three Join-Semilattice Axioms"]
        direction TD
        Commutative["1. Commutative: x join y = y join x\n(Message arrival order does not matter!)"]
        Associative["2. Associative: (x join y) join z = x join (y join z)\n(Packet batching / grouping does not matter!)"]
        Idempotent["3. Idempotent: x join x = x\n(Duplicate message delivery does not matter!)"]
    end
```

Because the merge operator is **Commutative, Associative, and Idempotent**, states can be transmitted over unreliable networks in arbitrary order, duplicated, delayed, or batched, and replicas will still converge deterministically!

---

## 3. Canonical CRDT Implementations

### 1. Grow-Only Counter (G-Counter)

A distributed counter that only supports increments.

- State: An integer array $V[1 \dots N]$ where $V[i]$ records increments performed by node $i$.
- **Increment**: Node $i$ sets $V[i] = V[i] + 1$.
- **Read**: $\text{value} = \sum_{j=1}^N V[j]$.
- **Merge**: Computes element-wise maximum: $$\text{merge}(V_A, V_B) = [\max(V_A[1], V_B[1]), \ \max(V_A[2], V_B[2]), \ \dots, \ \max(V_A[N], V_B[N])]$$

```typescript
export class GCounter {
  readonly counts: Map<string, number> = new Map();

  constructor(readonly nodeId: string) {}

  increment(delta = 1): void {
    const cur = this.counts.get(this.nodeId) ?? 0;
    this.counts.set(this.nodeId, cur + delta);
  }

  value(): number {
    let total = 0;
    for (const val of this.counts.values()) total += val;
    return total;
  }

  merge(other: GCounter): void {
    for (const [node, val] of other.counts.entries()) {
      const cur = this.counts.get(node) ?? 0;
      this.counts.set(node, Math.max(cur, val));
    }
  }
}
```

---

### 2. Positive-Negative Counter (PN-Counter)

Supports both increments and decrements by composing two G-Counters:

- $P$: Tracks all positive increments.
- $N$: Tracks all negative decrements.
- **Value**: $\text{value} = P.\text{value}() - N.\text{value}()$.
- **Merge**: $\text{merge}(P_A, P_B)$ and $\text{merge}(N_A, N_B)$ independently.

---

### 3. Observed-Remove Set (OR-Set)

In distributed sets, deleting an element while another replica concurrently re-adds it produces subtle race conditions. The **OR-Set (Add-Wins Set)** resolves this cleanly:

- When adding element $e$, the node generates a globally unique identifier (e.g. UUIDv4 / tag): $(e, \text{tag})$.
- When deleting element $e$, the node removes **only the specific tags for $e$ that it has currently observed**.
- If Node $A$ deletes $e$ while Node $B$ concurrently adds $e$ with a new tag $tag_{\text{new}}$, the new tag survives the merge. **Adds win over concurrent deletes**.

```mermaid
flowchart TD
    subgraph ORSetMechanics["OR-Set (Observed-Remove Set)"]
        direction TD
        Add["Node 1 adds 'apple' -> tag: (apple, uuid_1)"]
        Del["Node 2 observes (apple, uuid_1) and deletes it -> Adds uuid_1 to Tombstone Set"]
        ConcAdd["Node 3 concurrently adds 'apple' -> tag: (apple, uuid_2)"]
        Merge["Merged State: Current = { (apple, uuid_2) }, Tombstones = { uuid_1 }\nElement 'apple' is PRESENT!"]
        Add --> Del
        Add --> ConcAdd
        Del --> Merge
        ConcAdd --> Merge
    end
```

---

## 4. Collaborative Text and Sequence CRDTs

Collaborative text editors (Google Docs, Figma, Notion) require ordering characters in a string. Naive array index tracking fails because concurrent typing shifts indices: if Node $A$ inserts at index 2 and Node $B$ inserts at index 2, merging them creates jumbled words.

```mermaid
flowchart LR
    direction LR
    subgraph TextCRDT["Sequence CRDT Identifiers"]
        C1["Char 'C'\nID: 0.2"]
        A1["Char 'A'\nID: 0.5"]
        T1["Char 'T'\nID: 0.8"]
        C1 --> A1 --> T1
        Insert["Concurrent insert between 'C' and 'A' assigns fractional ID:\nNode 1 inserts 'O' at ID: 0.35\nNode 2 inserts 'R' at ID: 0.42\nTotal order preserved!"]
    end
```

### Modern Sequence CRDT Architectures

- **RGA (Replicated Growable Array)**: Links each character directly to its preceding neighbor rather than a numeric index.
- **YATA / Yjs**: Treats characters as an ordered directed graph, resolving concurrent insertions between identical boundaries using client ID tie-breakers.
- **Automerge (Fugue)**: Uses maximal tree models to eliminate character interleaving anomalies ("flickering" text).

---

## 5. Tombstone Garbage Collection and Causal Stability

When elements are deleted in CRDT sets or sequences, they cannot be deleted from memory immediately because a late-arriving message from a partitioned peer could resurrect them. Instead, they are replaced by **Tombstones**.

- **The Tombstone Bloat Problem**: In long-lived documents, deleted text leaves thousands of tombstone records in memory, consuming megabytes of RAM; production sequence CRDTs (Yjs, Automerge) also run-length encode adjacent tombstones to compress the metadata before garbage collection.
- **Causal Stability Solution**: A tombstone $(e, \text{tag})$ can be permanently expunged from memory if and only if **all active replicas in the cluster have acknowledged observing the delete operation**. This is determined using vector clocks: once a delete's version vector is causally dominated by all nodes, the tombstone is safely purged.

![CRDTs Animation: G-Counter/PN-Counter Max Join, OR-Set Add-Wins, Sequence CRDTs, and Tombstone GC](../assets/11-crdts-counters-orset-sequence-animated.svg)

_Step-by-step mechanics:_ (1) G-Counters and PN-Counters merge state via commutative, associative, idempotent element-wise $\max$ over per-replica slots. (2) Add-Wins OR-Sets tag every insert with a unique UUID so deleting observed `uuid_1` leaves a concurrent `uuid_2` insert intact. (3) Sequence CRDTs (RGA, Yjs, Fugue) use immutable position identifiers to prevent concurrent interleaving, while causal-stability GC purges tombstones once every active replica's version vector dominates the delete.

---

## 6. The Local-First Software Movement

Articulated by Martin Kleppmann, Adam Wiggins, Peter van Hardenberg, and Mark McGranaghan in 2019 (_"Local-First Software: You own your data, in spite of the cloud"_), Local-First architecture replaces centralized SaaS with client-sovereign computing:

```mermaid
flowchart TD
    subgraph LocalFirstPrinciples["Seven Ideals of Local-First Architecture"]
        direction TD
        P1["1. No Spinners: All reads and writes hit local disk (SQLite / IndexedDB) in 0ms."]
        P2["2. Multi-Device: Transparent cross-device synchronization via CRDTs."]
        P3["3. Network Optional: The application works completely offline indefinitely."]
        P4["4. Seamless Collaboration: Real-time peer-to-peer or server-assisted sync."]
        P5["5. Longevity: Data files survive even if the cloud vendor shuts down."]
        P6["6. Security: User data is end-to-end encrypted before leaving the device."]
        P7["7. User Sovereignty: Users control their data rather than being locked into vendor silos."]
    end
```

---

<!-- algorithm: OR_SET_MERGE lib=../examples/lib/crdts.ts#ORSet -->

```text
OR_SET_MERGE(self, other)
1  // invariant: every (elem, tag) in self.addSet union other.addSet survives iff tag is not in self.tombstoneSet union other.tombstoneSet
2  for each (elem, tags) in other.addSet
3      if elem not in self.addSet then self.addSet[elem] <- empty set
4      for each t in tags
5          add t to self.addSet[elem]
6  for each t in other.tombstoneSet
7      add t to self.tombstoneSet
8  return self
```

Because set union is commutative, associative, and idempotent, merging `(addSet, tombstoneSet)` in any delivery order or with arbitrary duplicate deliveries converges to the exact same pair of sets; an element remains present if and only if at least one of its tags was added without being observed and tombstoned by a concurrent remove (Add-Wins semantics). Time complexity is $O(\sum |tags_e| + |T|)$ over `other`'s elements and tombstones; space complexity is $O(\text{total tags ever added})$ until causal-stability GC removes dominated tombstones.

**Optimizations:** Replacing explicit UUID tombstone sets with compact dotted version vectors (causal contexts) reduces metadata from $O(\text{all removes})$ to $O(N)$ per replica in the steady state, trading slightly subtler delta-state serialization. Shipping only delta-mutators ($\delta$-CRDTs) avoids resending the entire `addSet` on every sync tick.

Runnable implementations: TypeScript [`ORSet`](../examples/lib/crdts.ts), Python [`ORSet`](../examples/python/lib/crdts.py), Scala [`ORSet`](../examples/scala/lib/Crdts.scala).

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Premature Tombstone Eviction Resurrects Deleted Items**

- **Naive assumption / failure mode:** A team sets a fixed 7-day TTL on OR-Set tombstones to reclaim memory, assuming offline devices always sync within a week.
- **Mechanism and observable signal:** A laptop reconnects after 10 days carrying the old `(item, tag_1)` in its `addSet`; because `tag_1` was already evicted from the server's `tombstoneSet`, the merge resurrects the deleted item silently (`reappeared_deleted_items` customer reports with zero error logs).
- **Production practice and trade-off:** Evict tombstones only via causal stability (once every known replica's version vector dominates the delete), or archive/reset replicas that remain offline beyond the max epoch window requiring a fresh state snapshot; this prevents ghost resurrections at the cost of extra memory or re-sync overhead for long-offline peers.

**Case 2: Global Uniqueness Constraint Violated by Concurrent CRDT Adds**

- **Naive assumption / failure mode:** A multi-region app stores usernames or seat reservations inside an OR-Set or LWW-Map CRDT to stay available offline.
- **Mechanism and observable signal:** Two disconnected regions concurrently assign the same username to different users (`add('alice', tag_1)` and `add('alice', tag_2)`); both operations succeed locally, and merging preserves both entries or silently drops one user's claim, violating a domain invariant that cannot be merged without coordination.
- **Production practice and trade-off:** Reserve CRDTs strictly for conflict-tolerant monotonic/commutative domains (carts, collaborative docs, presence sets) and route global uniqueness invariants through consensus/strong consistency (CP); accept offline unavailability on operations requiring mutual exclusion.

## Expert and Niche Boundary Cases

- **OR-Set Add-Wins preserves element under concurrent remove and re-add — Trigger:** Replica 1 observes `('apple', 'tag_1')` and calls `remove('apple')` concurrently with Replica 2 calling `add('apple', 'tag_2')`. **Observable signal:** After bidirectional `merge`, `s1.has('apple')` and `s2.has('apple')` both return `true` because `'tag_2'` is absent from `tombstoneSet`. **Blast radius:** Treating a single tombstoned tag as deleting the whole key (a common remove-wins bug) silently drops concurrent inserts across offline peers. **Decision/containment rule:** Store globally unique tags per add and check existence by verifying at least one untombstoned tag remains. Proof: [`../examples/crdts.test.ts`](../examples/crdts.test.ts) › `"OR-Set guarantees Add-Wins semantics during concurrent add/remove"` — asserts both `s1.has('apple')` and `s2.has('apple')` are `true` after concurrent remove/add and mutual merge (companion bounded spec `11-crdt-or-set.tla.ts` verifies convergence; its negative mutant implements the faulty remove-wins check).
- **G-Counter merge satisfies commutativity and associativity across arbitrary increments — Trigger:** Three replicas apply arbitrary non-negative increments in `[0, 100]` and merge in permuted orders and groupings (`merge(a, b)` vs `merge(b, a)` and `merge(merge(a, b), c)` vs `merge(a, merge(b, c))`). **Observable signal:** Every pairwise and grouped merge produces identical counter sums across 100 fast-check runs. **Blast radius:** Allowing negative decrements directly on a G-Counter breaks monotonicity and silently resurrects pre-decrement totals during `max` merges. **Decision/containment rule:** Enforce strictly non-negative deltas on G-Counters and compose two G-Counters (`P`, `N`) for signed PN-Counters. Proof: [`../examples/crdts.test.ts`](../examples/crdts.test.ts) › `"Property test: G-Counter merge is commutative and associative"` — property-tests 100 generated triples `(v1, v2, v3)` with seed `42` asserting equal merged values for commutativity and associativity.
- **Character interleaving anomaly in naive sequence CRDTs — Trigger:** Two users concurrently insert multi-character words (`"hello"` and `"world"`) at the exact same gap between two existing characters in a naive fractional-index CRDT. **Observable signal:** Merged document text interleaves characters (`"hweolrllod"`) even though convergence holds identically on all replicas. **Blast radius:** Convergence is formally satisfied yet user-visible text becomes garbled during simultaneous typing. **Decision/containment rule:** Use maximal-non-interleaving tree CRDTs (such as Fugue or YATA with left/right origin tracking) instead of raw fractional floats. Proof: non-executable — the CRDT suite covers G-Counter and OR-Set without implementing a sequence/text CRDT; see [§4](#4-collaborative-text-and-sequence-crdts).

## Continuity

- **Previous module:** [Module 10: Messaging, Distributed Logs & Partitioning](10-messaging-logs-and-delivery-semantics.md) represents the totally ordered server-side log alternative to coordination-free CRDTs.
- **Next module:** [Module 12: Verification, DST & Fault Injection](12-verification-testing-and-fault-injection.md) introduces the deterministic simulation, Jepsen, and formal model-checking methods that prove protocols correct.
- **Study path:** Stop 5 of 6 (Transactions, Logs & CRDTs) in [STUDY-PATH.md](../STUDY-PATH.md#1-ordered-route-six-stops-from-impossibility-to-global-consensus).
- **Cross-track ownership:** [data-systems · Module 07 §1: Replication Architectures: Single-Leader, Multi-Leader, and Leaderless](../../data-systems/modules/07-replication-mechanics-and-consensus.md#1-replication-architectures-single-leader-multi-leader-and-leaderless) owns database multi-leader replication mechanics; this track owns CRDT join-semilattice theory and SEC proofs.
- **Cross-track ownership:** [system-design · Module 16 §4: Conflict Resolution, Failure Detection, and Anti-Entropy Repair](../../system-design/modules/16-distributed-key-value-store.md#4-conflict-resolution-failure-detection-and-anti-entropy-repair) composes vector clocks and anti-entropy in KV design; this track owns formal CRDT convergence.

## Interview Drill

<details><summary>1. What are the three mathematical properties a state merge function must satisfy to guarantee Strong Eventual Consistency?</summary>

The merge operator $\sqcup$ must form a join-semilattice, satisfying:

1. **Commutativity**: $x \sqcup y = y \sqcup x$ (the order in which messages arrive across the network does not alter the result).
2. **Associativity**: $(x \sqcup y) \sqcup z = x \sqcup (y \sqcup z)$ (how messages are partitioned or batched in transit does not matter).
3. **Idempotence**: $x \sqcup x = x$ (duplicate network packet delivery does not corrupt state).

</details>

<details><summary>2. Why can a G-Counter not support decrement operations?</summary>

A G-Counter relies on the monotonic growth property of join-semilattices: merging two counters takes the maximum value seen for each node index ($\max(V_A[i], V_B[i])$). If decrements were permitted, a smaller value would be interpreted as an older state during merge, causing the larger (pre-decrement) value to win and resurrecting the subtracted count. Supporting decrements requires a PN-Counter, which maintains two separate G-Counters for additions and subtractions.
</details>

<details><summary>3. In an Observed-Remove Set (OR-Set), how does the system resolve concurrent add and delete operations for the same element?</summary>

The OR-Set assigns a unique tag (e.g. UUID) to every add operation. When an element is deleted, the delete operation records and neutralizes only the specific tags that were observed at that replica at the time of deletion. If another node concurrently adds the same element, it generates a fresh, distinct tag. When the two replicas merge, the fresh tag was not included in the delete's tombstone list, so the element remains present in the set. **Adds win over concurrent deletes**.
</details>

<details><summary>4. What is the difference between a State-based CRDT (CvRDT) and an Operation-based CRDT (CmRDT)?</summary>

- **State-based (CvRDT)**: Replicas transmit their entire state (or delta-state) to peers. Merging requires only standard unreliable transport (packets can be dropped, duplicated, or reordered) because the merge operator is commutative, associative, and idempotent. However, state payloads can be large.
- **Operation-based (CmRDT)**: Replicas transmit small operation deltas (e.g. `addChar(x)`). Payloads are tiny, but the underlying network transport must guarantee **reliable, exactly-once, causal delivery**, which requires maintaining version vectors and retransmission buffers.

</details>

<details><summary>5. How does a Local-First application differ fundamentally from a traditional cloud-hosted Single Page Application (SPA)?</summary>

In a traditional cloud SPA, the client is a dumb terminal: clicking "Save" sends an HTTP request over the network while displaying a loading spinner. If the user is offline, the app is unusable; if the cloud server shuts down, the user loses their data. In a Local-First application, the primary source of truth resides on the local device (e.g. SQLite or IndexedDB). All reads and writes execute against local storage instantaneously with zero network latency. A background sync engine uses CRDTs to replicate data opportunistically when connectivity is available, guaranteeing that the application remains fully functional offline.
</details>
