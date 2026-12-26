# Module 13 — Byzantine Fault Tolerance, Sybil Resistance, and Open Systems

Crash-Fault-Tolerant (CFT) consensus algorithms like Raft and Multi-Paxos operate under the **benign failure assumption**: nodes may crash, restart, or experience network partitions, but they never lie, forge cryptographic signatures, or intentionally send contradictory state updates to different peers. This assumption holds within a single corporate datacenter where all machines share a unified trust boundary. However, in adversarial environments, multi-tenant clouds, cross-organizational supply chains, and public open networks, nodes may be compromised or actively malicious. This module explores the **Byzantine Fault Model**, the formal mathematical derivation of the **$3f + 1$ Bound**, **Practical Byzantine Fault Tolerance (PBFT)**, **Sybil Resistance**, **Nakamoto Consensus**, and **SUNDR Fork Consistency**.

---

## 1. The Byzantine Fault Model

Formulated by Leslie Lamport, Robert Shostak, and Marshall Pease in 1982 (_"The Byzantine Generals Problem"_), the **Byzantine failure model** represents the most adversarial failure assumption in computer science:

```mermaid
flowchart TD
    subgraph ByzantineFailures["Byzantine / Arbitrary Failure Modes"]
        direction TD
        B1["1. Equivocation: Sending conflicting messages to different peers\n(Telling Node A 'Vote YES', telling Node B 'Vote NO')"]
        B2["2. State Forgery: Fabricating transaction history or spoofing identities"]
        B3["3. Selective Dropping: Dropping messages for specific subnets while answering others"]
        B4["4. Collusion: Multiple compromised nodes actively coordinating to subvert consensus"]
    end
```

---

## 2. The $3f + 1$ Quorum Bound: Mathematical Derivation

In Crash-Fault-Tolerant systems (Raft/Paxos), surviving $f$ failures requires $2f + 1$ nodes (a simple majority). In Byzantine systems, surviving $f$ arbitrary failures mathematically requires at least:

$$N \ge 3f + 1 \quad \text{total nodes}$$

```mermaid
flowchart TD
    subgraph Derivation["Mathematical Derivation of the 3f + 1 Bound"]
        direction TD
        Total["Total Nodes: N"] --> Crash["f nodes can crash and remain silent (f silent nodes)"]
        Crash --> Quorum["System must make progress using only N - f responses!"]
        Quorum --> Traitors["Within those N - f responses, f nodes might be Byzantine liars!"]
        Traitors --> Remaining["Honest, non-silent nodes remaining in quorum: (N - f) - f = N - 2f"]
        Remaining --> Majority["For honest nodes to strictly outvote traitors:\n(N - 2f) > f  ==>  N > 3f  ==>  N >= 3f + 1!"]
    end
```

### The Formal Proof

1. Suppose a system of $N$ nodes contains at most $f$ Byzantine traitors.
2. Because $f$ nodes might crash or be disconnected, the protocol **must be able to make forward progress (liveness) after receiving responses from only $N - f$ nodes**.
3. Now consider the worst-case scenario: the $f$ missing nodes were actually completely honest nodes that were merely delayed by network latency, and the $N - f$ nodes that responded include all $f$ Byzantine traitors.
4. The number of honest nodes among the respondents is $(N - f) - f = N - 2f$.
5. To guarantee that the honest nodes can reach agreement and outvote the $f$ traitors (safety), the count of honest respondents must strictly exceed the count of traitors: $$N - 2f > f \implies N > 3f \implies N \ge 3f + 1$$ Thus, to tolerate 1 Byzantine traitor ($f = 1$), a system must contain at least $3(1) + 1 = 4$ nodes.

---

## 3. Practical Byzantine Fault Tolerance (PBFT)

Prior to 1999, Byzantine consensus protocols were theoretical constructs with exponential time complexity. Miguel Castro and Barbara Liskov published **PBFT (Practical Byzantine Fault Tolerance)**, providing the first polynomial-time state machine replication protocol for Byzantine networks:

```mermaid
sequenceDiagram
    autonumber
    participant C as Client
    participant P as Primary (Leader)
    participant B1 as Backup 1
    participant B2 as Backup 2
    participant B3 as Backup 3 (Traitor)

    C->>P: Request(op)
    Note over P: 1. PRE-PREPARE Phase
    P->>B1: Pre-Prepare(view, seq, digest(op))
    P->>B2: Pre-Prepare(view, seq, digest(op))
    P->>B3: Pre-Prepare(view, seq, digest(op))

    Note over B1,B3: 2. PREPARE Phase (All-to-All Broadcast)
    B1->>P: Prepare
    B1->>B2: Prepare
    B2->>B1: Prepare
    Note over B1: Collects 2f matching Prepares -> Node is PREPARED!

    Note over B1,B3: 3. COMMIT Phase (All-to-All Broadcast)
    B1->>P: Commit
    B1->>B2: Commit
    B2->>B1: Commit
    Note over B1: Collects 2f + 1 matching Commits -> Executes op!

    B1-->>C: Reply(result)
    B2-->>C: Reply(result)
    Note over C: Client accepts result after receiving f + 1 identical replies!
```

### PBFT Protocol Flow

1. **Pre-Prepare**: Primary assigns sequence number $seq$ to the client request and broadcasts `Pre-Prepare` with a cryptographic digest of the message.
2. **Prepare**: Each backup validates the signature and broadcasts `Prepare` to all peers. Each node waits for $2f$ valid `Prepare` messages of different backups that match the `Pre-Prepare`. Once collected, the node is **Prepared**.
3. **Commit**: Replicas broadcast `Commit` to all peers. Once a node collects $2f + 1$ valid `Commit` messages, it executes the operation against its local state machine.
4. **Client Verification**: The client waits for $f + 1$ identical cryptographic replies from distinct servers. Since at most $f$ can be traitors, receiving $f + 1$ identical replies guarantees that at least one honest node computed that result!

---

## 4. Open Systems and the Sybil Attack

In closed enterprise clusters, node identities are bound to PKI certificates issued by an internal Certificate Authority (CA). In permissionless, open networks (the public Internet), anyone can participate. In 2002, John Douceur published _"The Sybil Attack"_:

> An adversary in a peer-to-peer network can create millions of virtual pseudonymous identities on a single computer, trivializing $3f + 1$ quorum voting by overwhelming the network with fake majority votes.

```mermaid
flowchart TD
    Adversary["Adversary (1 Laptop)"] --> ID1["Fake Identity 1"]
    Adversary --> ID2["Fake Identity 2"]
    Adversary --> ID3["Fake Identity 3"]
    Adversary --> IDN["Fake Identity 10,000"]
    ID1 --> Cluster["Consensus Quorum: 99.9% controlled by 1 attacker!\n(Sybil Attack Success)"]
    ID2 --> Cluster
    ID3 --> Cluster
    IDN --> Cluster
```

---

## 5. Nakamoto Consensus: Proof-of-Work and Longest-Chain Rule

In 2008, Satoshi Nakamoto introduced **Bitcoin**, solving the Sybil attack and Byzantine consensus at global scale by tying voting power to **scarce thermodynamic resources (computational energy)** rather than IP addresses or node counts.

```mermaid
flowchart LR
    direction LR
    subgraph BlockchainDAG["Nakamoto Longest-Chain Rule"]
        B0["Genesis"] --> B1["Block 1"]
        B1 --> B2["Block 2"]
        B2 --> B3A["Block 3A (Fork A: Work = 100)"]
        B2 --> B3B["Block 3B (Fork B: Work = 250)"]
        B3B --> B4["Block 4 (Work = 350)"]
        B4 --> Honest["Canonical Chain: Fork B wins!\n(Follow the branch with greatest cumulative Proof of Work)"]
    end
```

### Key Innovations of Nakamoto Consensus

1. **Proof-of-Work (PoW)**: Generating a valid block header requires finding a cryptographic nonce such that: $$\text{SHA256}(\text{SHA256}(\text{block-header})) < \text{Target}$$ This transforms voting power from "one identity, one vote" to **"one CPU cycle, one vote"**, defeating Sybil attacks.
2. **The Longest-Chain Rule**: Replicas treat the valid chain with the highest cumulative Proof-of-Work as the ground truth. Transient forks caused by network propagation delays resolve naturally as miners converge on the longest branch.
3. **Probabilistic Finality**: Unlike PBFT (which provides instant deterministic finality once $2f + 1$ commits are collected), Nakamoto consensus provides **probabilistic finality**: as subsequent blocks are appended, the probability $P$ of an attacker re-writing history decays exponentially: $$P \approx \sum_{k=0}^\infty \frac{\lambda^k e^{-\lambda}}{k!} \left( \frac{q}{p} \right)^{\max(z - k, 0)}$$ Waiting 6 block confirmations makes the probability of reversal practically zero.

![PBFT (3f+1) and Nakamoto Proof-of-Work Consensus Animation](../assets/13-pbft-and-nakamoto-consensus-animated.svg)

_Step-by-step mechanics:_ (1) In permissioned PBFT ($N = 3f+1 = 4$), Primary `P` broadcasts `Pre-Prepare(v, seq, digest)`, replicas exchange all-to-all `Prepare` messages ($2f$ quorum) and `Commit` messages ($2f+1$ quorum), and the client accepts after $f+1$ matching replies. (2) In permissionless Nakamoto consensus, thermodynamic Proof-of-Work ties voting weight to computation (`1 CPU cycle = 1 vote`) to defeat Sybil attacks, resolving transient forks via the heaviest cumulative PoW chain.

---

## 6. SUNDR and Fork Consistency

When building cloud storage where the storage server itself is untrusted or potentially compromised, can clients achieve strong consistency? In 2004, Jinyuan Li et al. proved with **SUNDR (Secure Untrusted Data Repository)** that linearizability is impossible without direct inter-client communication. Instead, SUNDR provides **Fork Consistency**:

- The untrusted server can partition clients into separate historical forks (lying about peer writes).
- However, the server cannot alter past history, and **once it forks a client's view, it can never reconcile them without being immediately detected via cryptographic verification graphs**.

---

## 7. CFT vs. BFT: Architectural Trade-Off Matrix

| Dimension | Crash-Fault-Tolerant (CFT: Raft / Paxos) | Byzantine-Fault-Tolerant (BFT: PBFT) |
| --- | --- | --- |
| **Fault Model** | Nodes crash, drop packets, or restart cleanly. | Nodes cheat, lie, forge signatures, collude. |
| **Quorum Threshold** | $2f + 1$ (Majority: $51\%$) | $3f + 1$ (Supermajority: $67\%$) |
| **Message Complexity** | $O(N)$ steady state (Leader broadcasts to followers). | $O(N^2)$ steady state (All-to-all prepare & commit phases). |
| **Cryptography** | Simple integer comparison, no digital signatures. | Heavy asymmetric or HMAC signature generation and verification. |
| **Throughput** | $> 100,000$ transactions/second. | $\approx 1,000 - 10,000$ transactions/second. |
| **Deployment Fit** | Private cloud, VPCs, Kubernetes, internal databases. | Cross-organization consortia, public ledgers, zero-trust bridges. |

---

<!-- algorithm: PBFT_COMMIT_CHECK lib=../examples/lib/byzantine-pbft.ts#PbftNode -->

```text
PBFT_COMMIT_CHECK(node, phase, fromNode, view, digest)
1  // invariant: node.accepted never changes after it is set, and each node has at most one vote in each phase
2  if phase = PRE-PREPARE and node.accepted = NIL then node.accepted <- (view, digest)
3  if phase = PREPARE and fromNode has no prepare vote then node.prepareVotes[fromNode] <- digest
4  if phase = COMMIT and fromNode has no commit vote then node.commitVotes[fromNode] <- digest
5  if node.accepted = NIL then return NOT-PREPARED
6  primary <- node.accepted.view mod N
7  prepares <- number of nodes other than primary whose prepare vote = node.accepted.digest
8  commits <- number of nodes whose commit vote = node.accepted.digest
9  if prepares < 2 * f then return NOT-PREPARED
10 if commits < 2 * f + 1 then return PREPARED
11 return COMMITTED
```

A node is prepared when it has the `Pre-Prepare` and $2f$ matching `Prepare` messages of **backups**. The `Pre-Prepare` is the vote of the primary, so a `Prepare` of the primary does not count. Together these are $2f + 1$ different nodes. With $N = 3f + 1$, any two quorums of size $2f + 1$ intersect in at least $f + 1$ replicas, so at least one honest replica is in both, and an honest replica accepts one digest for each `(view, seq)`. A primary that sends two digests can therefore not make two honest replicas prepared for different ones. If a node counted a `Prepare` of the primary, the primary would have two votes. With $N = 4$ the primary could then prepare replica 1 for `d1` and replica 2 for `d2`. The model `13-pbft-equivocation.tla.ts` checks this case. A node is committed only when it is also prepared. Votes can arrive before the `Pre-Prepare`, so the node keeps them. Cluster-wide message complexity per round is $O(N^2)$ across all-to-all Prepare and Commit broadcasts. A check counts the votes in $O(N)$ time, and the votes of one sequence number take $O(N)$ space.

**Optimizations:** A counter for each phase makes the check $O(1)$, at the cost of a recount when votes arrived before the `Pre-Prepare`. Replacing all-to-all broadcasts with threshold BLS/aggregate signatures routed through the leader (HotStuff) collapses per-round message complexity from $O(N^2)$ to $O(N)$ at the cost of extra round latency (3-phase pipelining) and cryptographic pairing overhead. Checkpointing and garbage-collecting vote sets every $K$ sequence numbers bounds memory from $O(\text{history} \cdot N)$ to $O(K \cdot N)$.

Runnable implementations: TypeScript [`PbftNode`](../examples/lib/byzantine-pbft.ts), Python [`PbftNode`](../examples/python/lib/byzantine_pbft.py), Scala [`PbftNode`](../examples/scala/lib/ByzantinePbft.scala).

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Equivocating Vote Accepted Twice via Unverified Sender Identity**

- **Naive assumption / failure mode:** A BFT prototype counts incoming `Prepare` and `Commit` votes in a plain integer counter instead of deduplicating by authenticated sender ID.
- **Mechanism and observable signal:** A single malicious replica replays its own `Prepare` message twice (or spoofs another node's ID without MAC/signature checks), crossing the `2f` threshold with only `1` distinct voter and letting an equivocating primary finalize conflicting blocks across peers (`commit_count >= 2f+1` while unique valid signers `< 2f+1`).
- **Production practice and trade-off:** Authenticate every consensus message with verified asymmetric signatures or MAC vectors and record votes strictly in a per-`(view, seq, digest)` set indexed by unique replica ID; this adds signature verification CPU cost per message while preserving the $3f+1$ intersection proof.

**Case 2: Network Eclipse Isolates Honest Miners Into a Minority Fork**

- **Naive assumption / failure mode:** Engineers assume Nakamoto Proof-of-Work resists attacks as long as honest global hash power exceeds 50%, ignoring peer-discovery topology.
- **Mechanism and observable signal:** An adversary monopolizes all inbound and outbound TCP connections of a victim node (eclipse attack), feeding it an attacker-mined stale chain while isolating it from the true heaviest-work tip (observable as stale peer head timestamps, low peer ASN diversity, and sudden deep reorgs when the eclipse breaks).
- **Production practice and trade-off:** Enforce outbound peer bucketing across distinct Autonomous Systems / subnets, anchor persistent trusted peers, and alert on anomalous block-arrival rate drops; this adds small peering configuration overhead while preventing localized split-brain views below 51% global hash power.

## Expert and Niche Boundary Cases

- **2f + 1 cluster fails Byzantine safety while 3f + 1 holds — Trigger:** Deploying $N = 3$ for $f = 1$ (or $N = 5$ for $f = 2$) under mixed crash and Byzantine faults. **Observable signal:** `canTolerateByzantine(3, 1)` and `canTolerateByzantine(5, 2)` both return `false` because honest respondents `N - 2f` fail to strictly exceed `f` traitors. **Blast radius:** A single silent node plus a single equivocating node leaves honest replicas unable to outvote the liar, breaking Agreement or liveness. **Decision/containment rule:** Provision strictly $N \ge 3f + 1$ authenticated voting replicas for BFT, or stay on CFT ($2f + 1$) inside a single trusted administrative boundary. Proof: [`../examples/byzantine-pbft.test.ts`](../examples/byzantine-pbft.test.ts) › `"Mathematical 3f + 1 bound: 2f + 1 fails, 3f + 1 succeeds for Byzantine tolerance"` — asserts `canTolerateByzantine(3, 1) === false`, `(4, 1) === true`, `(5, 2) === false`, and `(7, 2) === true`.
- **PBFT requires distinct 2f prepares and 2f + 1 commits — Trigger:** Replica `1` receives 1 matching prepare (`< 2f`), then a 2nd distinct matching prepare (`= 2f`), then 2 commits (`< 2f+1`), then a 3rd distinct commit (`= 2f+1`) in an $N=4, f=1$ cluster. **Observable signal:** `prepared` flips `true` strictly on the 2nd distinct matching prepare and `committed` flips `true` strictly on the 3rd distinct matching commit. **Blast radius:** Weakening either threshold to `f` or `2f` breaks quorum intersection with Byzantine equivocators. **Decision/containment rule:** Keep the exact `2f` Prepare and `2f + 1` Commit thresholds keyed on distinct authenticated replica IDs. Proof: [`../examples/byzantine-pbft.test.ts`](../examples/byzantine-pbft.test.ts) › `"PBFT reaches Prepared state on 2f prepares and Committed on 2f + 1 commits"` — asserts exact `prepared`/`committed` state transitions at counts 1→2 and 2→3 (companion bounded spec `13-pbft-node.tla.ts` checks all sender/digest combinations, and its negative mutant sets the threshold to `f`).
- **View-change liveness stall under continuous Byzantine primary slowdown — Trigger:** A malicious primary stays just fast enough to stay below view-change timeouts while censoring specific client transactions or withholding `Pre-Prepare` from a subset of backups. **Observable signal:** Overall block/commit heartbeat continues, yet targeted client requests expire repeatedly without triggering a view change. **Blast radius:** Selective censorship and client-specific starvation with no crash alert. **Decision/containment rule:** Let clients broadcast unfulfilled requests directly to all replicas after timeout so honest backups escalate view changes with escalating timeouts. Proof: non-executable — the local PBFT simulator models single-view `Pre-Prepare`/`Prepare`/`Commit` without view-change timers; see [§3](#3-practical-byzantine-fault-tolerance-pbft).

## Continuity

- **Previous module:** [Module 12: Verification, DST & Fault Injection](12-verification-testing-and-fault-injection.md) covers simulation and formal verification tooling needed to audit adversarial protocols.
- **Next module:** [Module 14: Real-World Systems, Sharding & Capstone](14-distributed-systems-in-practice-and-capstone.md) brings together replication, consensus, clocks, and sharding in production architectures and the Multi-Raft capstone.
- **Study path:** Stop 6 of 6 (Verification, BFT & Capstone) in [STUDY-PATH.md](../STUDY-PATH.md#1-ordered-route-six-stops-from-impossibility-to-global-consensus).
- **Cross-track ownership:** [security-identity · Module 02 §6: Asymmetric Primitives: Signatures & Key Exchange](../../security-identity/modules/02-crypto-primitives-for-engineers.md#6-asymmetric-primitives-signatures--key-exchange) owns digital signature and hashing primitives; this track owns the $3f+1$ bound, PBFT, Sybil defense, and Nakamoto consensus theory.
- **Cross-track ownership:** [security-identity · Module 01 §2: Trust Boundaries & Data Flow Diagrams (DFDs)](../../security-identity/modules/01-threat-modeling-and-security-principles.md#2-trust-boundaries--data-flow-diagrams-dfds) owns threat-modeling boundary analysis; this track maps single-vs-multi-trust-boundary choices to CFT vs BFT.

## Interview Drill

<details><summary>1. Why can a Crash-Fault-Tolerant system survive with 2f + 1 nodes, while a Byzantine system strictly requires 3f + 1 nodes?</summary>

In a CFT system, a failed node simply halts: it never sends contradictory or malicious messages. If $f$ nodes crash in a cluster of $2f + 1$, the remaining $f + 1$ nodes form an absolute majority of the original cluster. In a BFT system, $f$ nodes might crash (silent), while another $f$ nodes might be active traitors lying to peers. To make progress, the system must act upon receiving $N - f$ messages. If $N = 2f + 1$, only $(2f + 1) - f = f + 1$ messages arrive; of these, $f$ could be from traitors and only 1 from an honest node, making consensus impossible. For honest nodes to strictly outvote traitors ($(N - 2f) > f$), $N$ must be at least $3f + 1$.
</details>

<details><summary>2. How does Proof-of-Work solve John Douceur's Sybil Attack in open permissionless networks?</summary>

In an open network where anyone can create accounts or IP addresses for free, an attacker can generate millions of fake identities to win majority voting. Proof-of-Work ties voting power to the laws of thermodynamics: creating a block requires consuming real-world electrical energy and compute power to solve a cryptographic hash puzzle. An attacker cannot multiply their voting power simply by spawning virtual identities; they must acquire more physical hash power than the rest of the honest network combined ($> 50\%$).
</details>

<details><summary>3. What is the difference between deterministic finality in PBFT and probabilistic finality in Nakamoto Consensus?</summary>

- **PBFT (Deterministic Finality)**: Once a transaction completes the Commit phase ($2f + 1$ signed commits received), it is permanently finalized. It can never be rolled back or reordered under any circumstances.
- **Nakamoto Consensus (Probabilistic Finality)**: A block appended to the chain is never 100% final in a strict mathematical sense. There is always a theoretical possibility that an attacker could compute a longer private chain and broadcast it. However, with every subsequent block appended to the chain, the probability of an attacker overtaking the honest chain decays exponentially towards zero.

</details>

<details><summary>4. Why does PBFT have poor scalability when cluster node count N grows to hundreds or thousands of nodes?</summary>

PBFT requires two all-to-all broadcast phases during every transaction: the Prepare phase and the Commit phase. In an all-to-all broadcast, every node transmits messages to every other node, generating $O(N^2)$ network messages per consensus round. While $O(N^2)$ is fast for $N = 4$ or $N = 7$ nodes, for $N = 1,000$ nodes, a single transaction generates over $1,000,000$ network messages, saturating network switches and collapsing throughput.
</details>

<details><summary>5. Under what conditions should an engineering team choose Raft over a BFT protocol like PBFT?</summary>

Raft should be chosen whenever all nodes reside within a **single administrative trust boundary** (such as internal corporate datacenters, AWS VPCs, or Kubernetes clusters). Because internal nodes are managed by the same organization and protected by network firewalls, the risk of nodes sending deliberately forged, malicious, or contradictory messages is virtually zero. Raft provides orders of magnitude higher throughput and lower latency ($O(N)$ message complexity, $2f+1$ nodes, zero cryptographic signature verification overhead) compared to BFT protocols.
</details>
