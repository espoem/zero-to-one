# Module 01 — System Models, Network Realities, and Impossibility Theorems

A distributed system is an interconnected collection of independent computational nodes communicating via messages over a network, coordinating actions to appear as a single coherent system. Unlike centralized architectures where memory, clock ticks, and CPU registers share a single physical board, distributed systems must operate across partial network partitions, unpredictable message latencies, clock skews, and node failures. This module establishes the formal taxonomy of distributed system models, the foundational Eight Fallacies of Distributed Computing, and the seminal impossibility proofs governing the domain: the **Two Generals Problem**, the **FLP Theorem**, and the formal **CAP / PACELC Theorems**.

---

## 1. The Eight Fallacies of Distributed Computing

In 1994, L. Peter Deutsch and James Gosling at Sun Microsystems formulated the canonical assumptions that engineers erroneously make when transitioning from single-node to networked architectures:

```mermaid
flowchart TD
    subgraph Fallacies["The Eight Fallacies of Distributed Computing"]
        direction TD
        F1["1. The network is reliable."]
        F2["2. Latency is zero."]
        F3["3. Bandwidth is infinite."]
        F4["4. The network is secure."]
        F5["5. Topology doesn't change."]
        F6["6. There is one administrator."]
        F7["7. Transport cost is zero."]
        F8["8. The network is homogeneous."]
    end
```

Every production outage in large-scale systems traces back to one of these false premises. Networks drop packets, fiber cables are cut, packet queues cause unbounded tail latencies, middleboxes rewrite headers, and node configurations diverge across autonomous administration domains.

---

## 2. Formal Classification of System Models

A distributed algorithm cannot be proven correct in a vacuum; it must be defined against an explicit **System Model** encompassing node behavior, timing assumptions, and network characteristics.

```mermaid
flowchart TD
    subgraph Dimensions["Distributed System Model Dimensions"]
        Fail["Node Failure Model\n(Crash-Stop, Crash-Recovery, Byzantine)"]
        Time["Timing Model\n(Synchronous, Asynchronous, Partially Synchronous)"]
        Net["Network Model\n(Reliable, Fair-Loss, Arbitrary Omission)"]
    end
```

### 1. Node Failure Hierarchy

Failure models characterize how nodes deviate from their specified algorithm:

```mermaid
flowchart LR
    direction LR
    CS["Crash-Stop\n(Node halts permanently)"] --> CR["Crash-Recovery\n(Node halts, restarts with persistent state)"]
    CR --> OM["Omission\n(Node fails to send or receive messages)"]
    OM --> BYZ["Byzantine / Arbitrary\n(Node acts maliciously, corrupts data, sends contradictory messages)"]
```

| Failure Model | Formal Definition | Operational Reality |
| --- | --- | --- |
| **Crash-Stop (Fail-Stop)** | A node operates correctly until it halts. Once halted, it remains silent forever. | Server hardware power failure with permanent decommissioning. |
| **Crash-Recovery (Fail-Recovery)** | A node may halt unexpectedly, losing volatile RAM, but can later recover using non-volatile storage (disk/WAL). | Linux kernel panic, OOM killer termination, VM reboot. |
| **Omission Failures** | A node fails to transmit messages into the network or fails to read incoming packets from its socket buffers. | Garbage collection (GC) stop-the-world pauses, OS buffer saturation. |
| **Byzantine (Arbitrary)** | A node may arbitrarily deviate from the protocol: send conflicting votes, lie about its state, forge messages, or collude with adversaries. | Compromised nodes, malicious software, bit-flip hardware memory corruption. |

---

### 2. Network Timing Models

Timing models determine what assumptions an algorithm may legally make about execution speeds and message travel delays:

```mermaid
flowchart TD
    subgraph TimingModels["Network & Processing Timing Models"]
        Sync["Synchronous Model:\n- Message delay <= Delta (known upper bound)\n- Drift between node clocks <= Epsilon\n- Processor step time in [min, max]\n(Unrealistic over WANs)"]
        Async["Asynchronous Model:\n- Message delays are finite but UNBOUNDED\n- Processing times are finite but UNBOUNDED\n- No shared or synchronized clocks\n(Safe, but restricts consensus)"]
        PartSync["Partially Synchronous Model (DLS 1988):\n- System operates asynchronously until unknown Global Stabilization Time (GST)\n- After GST, message delay <= Delta\n(Industry standard: Raft, Paxos, Spanner)"]
    end
    Sync --> PartSync
    PartSync --> Async
```

1. **Synchronous**: There exists a known strict upper bound $\Delta$ such that every message sent at time $t$ arrives by $t + \Delta$. If no reply arrives within $2\Delta$, the sender knows with mathematical certainty that the remote node has crashed. While common inside real-time embedded systems or a single mainframe backplane, it is nonexistent across commodity IP networks.
2. **Asynchronous**: Message delays and CPU processing speeds are arbitrary and unbounded (though finite). A process cannot distinguish between a node that has crashed and a node that is merely slow, hung in garbage collection, or experiencing network congestion. **No timeouts can be safely used to infer node death.**
3. **Partially Synchronous (Dwork, Lynch, Stockmeyer 1988)**: The system behaves asynchronously for arbitrary intervals (packets may be delayed indefinitely), but there exists an unknown **Global Stabilization Time (GST)** after which the network becomes synchronous with bounded delay $\Delta$. Practical consensus protocols (Raft, Paxos) rely on partial synchrony: **safety is guaranteed even during asynchronous periods, while liveness is guaranteed after GST**.

---

## 3. The Two Generals Problem: Consensus over Unreliable Channels

The **Two Generals Problem** (Gray, 1978) proves the impossibility of coordinating a deterministic joint action between two processes communicating over an unreliable channel.

```mermaid
sequenceDiagram
    autonumber
    participant G1 as General 1 (Leader)
    participant Net as Lossy Network
    participant G2 as General 2 (Follower)

    G1->>Net: "Attack at dawn?"
    Note over Net: Message dropped or delivered?
    Net->>G2: "Attack at dawn?"
    G2->>Net: "Agreed! Attack at dawn."
    Note over Net: Did G1 receive the ACK?
    Net--xG1: ACK Lost in transit
    Note over G1: G1 cannot attack (G2 might not know)
    Note over G2: G2 cannot attack (G1 might not have received ACK)
```

### Formal Proof Sketch via Contradiction

1. Suppose there exists a minimum-length message exchange sequence $M = \langle m_1, m_2, \dots, m_k \rangle$ that guarantees both generals attack simultaneously with 100% confidence.
2. Consider the final message $m_k$ sent from General $A$ to General $B$.
3. Since the communication channel is unreliable, $m_k$ could be intercepted and lost.
4. If $m_k$ is lost, General $B$ does not receive it. However, because $M$ was assumed to guarantee agreement, General $A$ must still execute the attack.
5. But General $B$ cannot distinguish whether $m_k$ was lost or if the protocol was simply never completed. If General $B$ attacks without $m_k$, then message $m_k$ was unnecessary!
6. This contradicts the minimality of $M$. By induction, removing all messages down to $m_1$ shows that no finite sequence of acknowledgments can ever establish common knowledge over a lossy link.

---

## 4. The FLP Impossibility Theorem

In 1985, Fischer, Lynch, and Paterson published their landmark paper (_"Impossibility of Distributed Consensus with One Faulty Process"_), winning the Dijkstra Prize.

> **Theorem (FLP 1985):** In an asynchronous network model, no deterministic consensus protocol can guarantee both safety and liveness in the presence of even a single unannounced crash-stop failure.

```mermaid
flowchart TD
    subgraph FLP_Framework["The FLP Dilemma in Asynchronous Systems"]
        direction TD
        AsynNet["Asynchronous Network\n(Unbounded message delays, no synchronized clocks)"]
        FailNode["1 Fail-Stop Crash\n(Single node stops silently)"]
        AsynNet --> Conflict
        FailNode --> Conflict
        Conflict{"Deterministic Consensus Protocol"}
        Conflict -->|"Guarantees Safety"| SacLiveness["Must Sacrifice Liveness\n(Can hang or loop indefinitely during network turbulence)"]
        Conflict -->|"Guarantees Liveness"| SacSafety["Must Sacrifice Safety\n(Can produce split-brain / divergent states)"]
    end
```

### The Mechanism of Bivalent Configurations

- A system configuration is **univalent** if all possible future executions inevitably decide the same value (0-valent or 1-valent).
- A configuration is **bivalent** if both 0 and 1 remain reachable depending on which message is scheduled next.
- Initial configurations are necessarily bivalent.
- FLP proves that starting from any bivalent state, there always exists an adversarial message delivery sequence that delays the arrival of a packet from a single slow/crashed node such that the system transitions from one bivalent state to another bivalent state forever.
- **Practical Implication**: Modern consensus systems (Raft, Paxos) do not violate FLP. Instead, they abandon pure asynchrony, assuming **partial synchrony** with randomized timers (Raft) to escape bivalent cycles in practice.

---

## 5. CAP Theorem: Formal Gilbert-Lynch Statement and PACELC

Formulated by Eric Brewer in 2000 and formally proven by Seth Gilbert and Nancy Lynch in 2002, the **CAP Theorem** defines the fundamental trade-off of partitioned systems.

```mermaid
flowchart TD
    CAP["CAP Theorem (Gilbert & Lynch 2002)"]
    CAP --> C["C: Consistency (Linearizability / Strong Consistency)"]
    CAP --> A["A: Availability (Every non-failing node returns a non-error response)"]
    CAP --> P["P: Partition Tolerance (System operates despite arbitrary dropped messages)"]

    P --> Branch{"Network Partition Occurs?"}
    Branch -->|"Yes: Must Choose CP or AP"| Choice
    Choice --> CP["CP System:\nSacrifice Availability to prevent stale/divergent reads\n(e.g. etcd, ZooKeeper, Raft)"]
    Choice --> AP["AP System:\nSacrifice Consistency to maintain availability\n(e.g. DynamoDB, Cassandra)"]
```

### Precise Definitions (Gilbert & Lynch)

- **Consistency ($C$)**: Equivalent strictly to **Linearizability**. Every read operation must return the value of the most recent write, or throw an error. The system behaves as if there is only a single copy of data in the universe.
- **Availability ($A$)**: Every non-failing node must return a successful, non-error response to every request it receives.
- **Partition Tolerance ($P$)**: The network is permitted to lose arbitrary messages between nodes for arbitrary durations.

> [!IMPORTANT]
> **"CA" is not a valid architectural choice in distributed systems.** Networks are physical entities that _will_ partition. Therefore, a distributed system must choose how to behave _when_ a partition occurs: either reject requests on minority partitions (CP) or serve stale/divergent data (AP).

### The PACELC Theorem (Daniel Abadi, 2012)

CAP only describes system behavior _during an active network partition_. In production systems, partitions are rare exceptions; normal operation dominates $>99.9\%$ of the time. The **PACELC Theorem** extends CAP to normal conditions:

$$\text{If } \mathbf{P} \text{ (Partition)}, \quad \text{choose between } \mathbf{A} \text{ and } \mathbf{C}; \quad \text{Else } (\mathbf{E}), \quad \text{choose between } \mathbf{L} \text{ (Latency) and } \mathbf{C} \text{ (Consistency)}.$$

```mermaid
flowchart LR
    direction LR
    PACELC["PACELC Taxonomy"] --> PC_EC["PC/EC: Spanner, CockroachDB\n(Strong consistency always, high write latency)"]
    PACELC --> PA_EL["PA/EL: DynamoDB, Cassandra\n(Available on partition, low latency normally)"]
    PACELC --> PC_EL["PC/EL: PNUTS (Abadi 2012)\n(Consistent on partition, low latency otherwise)"]
    PACELC --> PA_EC["PA/EC: MongoDB (Abadi 2012, default configuration)\n(Available on partition, consistent otherwise)"]
```

---

## 6. Safety vs. Liveness: Lamport's Dual Axioms

Leslie Lamport proved that every distributed specification decomposes into two orthogonal property classes:

```mermaid
flowchart TD
    subgraph LamportDuality["Lamport's Axiomatic Classification"]
        Safety["Safety Property:\n'Nothing bad happens'\n- Can be violated in FINITE time\n- Irrevocable: once violated, cannot be undone\n- Examples: No two leaders in same term, linearizable history"]
        Liveness["Liveness Property:\n'Something good eventually happens'\n- Cannot be violated in finite time\n- Always extendable to satisfy the property\n- Examples: Election terminates, request returns a response"]
    end
```

| Dimension | Safety Property | Liveness Property |
| --- | --- | --- |
| **Informal Meaning** | "A bad thing never happens." | "A good thing eventually happens." |
| **Violation Horizon** | Finite sequence of steps $t_0 \dots t_k$. | Infinite execution trace (cannot be disproven at step $k$). |
| **Recovery** | Irrevocable. A committed split-brain write cannot be un-written. | Remediable. At any finite point, the system can still make progress. |
| **Model Checking** | Checked via state invariants ($G(P)$) in TLA+ / TLC. | Checked via temporal logic formulas ($\Diamond P$ or $\Box \Diamond P$). |

---

## 7. Common Knowledge: The Epistemic Form of Two Generals

The sketch in §3 argues by minimality. The sharper statement, due to Halpern and Moses (_Knowledge and Common Knowledge in a Distributed Environment_, PODC 1984 / JACM 1990), is epistemic: coordinated action needs **common knowledge**, and a lossy channel can never create it.

### Definitions

Fix a set of **worlds** $W$ (global executions up to some point) and, for each process $p$, an **indistinguishability relation** $w \sim_p w'$ meaning $p$ has the same local view in both. For a fact $\varphi \subseteq W$:

- $K_p\varphi = \{w : \forall w' \sim_p w,\ w' \in \varphi\}$ ($p$ knows $\varphi$).
- $E\varphi = \bigcap_p K_p\varphi$ (everybody knows). $E^{k+1}\varphi = E(E^k\varphi)$.
- $C\varphi = \bigcap_{k \ge 1} E^k\varphi$, equivalently the greatest fixpoint $X = \varphi \cap E X$ (common knowledge).

Coordinated attack is solvable only if the generals can act on a fact that is in $C\varphi$ at the moment they act. This is why no finite handshake, TCP's included, can give both sides certainty that the other side has acted: each extra message buys one more level of $E^k$, never $C$.

### Theorem (no common knowledge over a lossy chain)

Model an alternating chain $m_1$ (G1 to G2), $m_2$ (G2 to G1), $m_3, \dots$ in which $m_{k+1}$ is sent only after $m_k$ is delivered. Let world $w_d$ be "exactly $d$ messages were delivered", and let $\varphi$ be "$m_1$ was delivered" ($d \ge 1$). A process's view is the pair (messages it sent, messages it received).

1. The sender of $m_{d+1}$ sent it in $w_d$ (and it was lost), so G1's view in $w_0$ and $w_1$ is identical: sent $m_1$, received nothing. G1's indistinguishability classes are $\{0,1\},\{2,3\},\{4,5\},\dots$.
2. G2's view first changes at $w_1$ (it received $m_1$) and again at $w_3$, so its classes are $\{0\},\{1,2\},\{3,4\},\dots$.
3. Induction: $w_d \in E^{k}\varphi$ iff $d \ge k + 1$. Each extra delivered message buys exactly **one more level** of "everybody knows that everybody knows...".
4. The two relations interleave: $w_0 \sim_{G1} w_1$, $w_1 \sim_{G2} w_2$, $w_2 \sim_{G1} w_3$, and so on. Following alternating edges connects every world to $w_0 \notin \varphi$, so no world can sit inside a set closed under $E$ that excludes $w_0$. Hence $C\varphi = \emptyset$ in every world, whatever the chain length.

The executable version computes $E^k$ levels and the greatest fixpoint on a 13-world chain: [examples/flp-bounds.test.ts](../examples/flp-bounds.test.ts). It asserts that world $d$ satisfies exactly $E^{d-1}\varphi$ and that $C\varphi$ is empty everywhere.

### What engineers do instead

Because $C$ is unreachable, real protocols replace "act simultaneously" by **asymmetric commitment**: one side decides unilaterally and the other side's obligation is made idempotent and retryable. Two-phase commit's coordinator log (Module 09), TCP's connection teardown with `TIME_WAIT`, and "at-least-once plus idempotent receiver" (Module 10) are all ways to live without common knowledge.

---

## 8. The FLP Proof Structure

The module's §4 states the theorem. This section gives the proof skeleton so that you can reconstruct it on a whiteboard.

### Model (FLP 1985, §2)

- $N \ge 2$ deterministic processes, each an automaton with a one-bit input register $x_p$, a write-once output register $y_p \in \{b, 0, 1\}$ ($b$ = undecided), and a transition function.
- A **message buffer** holds sent-but-undelivered messages $(p, m)$. The only primitive is `receive(p)`, which returns either some message addressed to $p$ or the **null message $\emptyset$**. The buffer may delay any message arbitrarily but must deliver every message to a non-faulty process eventually.
- A **configuration** $C$ is (all process states, buffer). An **event** $e = (p, m)$ applied to $C$ gives $e(C)$. A **schedule** is a finite or infinite sequence of events; a run is _admissible_ if at most one process takes only finitely many steps and every message to a live process is eventually delivered.
- **Partial correctness**: no reachable configuration has two different decision values, and both 0 and 1 are decision values of some reachable configuration (the second clause rules out the trivial "always decide 0").
- $C$ is **$v$-valent** if every configuration reachable from $C$ with a decision has decision value $v$; **bivalent** if both values remain reachable.

### Lemma 1 (commutativity)

If schedules $\sigma_1,\sigma_2$ apply to $C$ and involve disjoint sets of processes, then $\sigma_1\sigma_2(C) = \sigma_2\sigma_1(C)$. Disjoint processes touch disjoint states and only _add_ to the buffer. This lemma is why delivery order between independent processes is irrelevant, and it is the only place where "asynchronous" is used mechanically.

### Lemma 2 (a bivalent initial configuration exists)

Order the $2^N$ input vectors so that adjacent vectors $C_i, C_{i+1}$ differ in a single process's input. Validity forces the all-0 vector to be 0-valent and the all-1 vector to be 1-valent, so some adjacent pair $C_i$ (0-valent) and $C_{i+1}$ (1-valent) exists. They differ only in process $p$'s input. Consider an admissible run from $C_i$ in which $p$ takes **no steps** (it is the one allowed fault) and the others decide. The same schedule applies from $C_{i+1}$ because $p$ never acts, and the others cannot tell the two apart, so they decide the same value in both. That value is both 0 (from $C_i$ being 0-valent) and 1 (from $C_{i+1}$ being 1-valent): contradiction unless one of the two is bivalent.

### Lemma 3 (a bivalent configuration stays bivalent across any pending event)

Let $C$ be bivalent and $e = (p, m)$ an event applicable to $C$. Let $\mathcal{C}$ be the set of configurations reachable from $C$ **without** applying $e$, and $\mathcal{D} = \{e(C') : C' \in \mathcal{C}\}$. Claim: $\mathcal{D}$ contains a bivalent configuration.

Suppose not, so every member of $\mathcal{D}$ is univalent.

1. $\mathcal{D}$ contains both a 0-valent and a 1-valent configuration. Take a decided configuration $E_i$ reachable from $C$ with value $i$. Either $e$ was not used on the way (then $E_i \in \mathcal{C}$ and $e(E_i) \in \mathcal{D}$ is a descendant of an $i$-valent configuration, hence $i$-valent), or $e$ was used and the configuration just after it lies in $\mathcal{D}$ and reaches $E_i$, hence is $i$-valent.
2. Because $\mathcal{C}$ is connected by single events from $C$, there are neighbours $C_0, C_1 = e'(C_0)$ in $\mathcal{C}$ with $e(C_0)$ $i$-valent and $e(C_1)$ $(1-i)$-valent, where $e' = (p', m')$.
3. Case $p' \neq p$. Events of different processes commute (Lemma 1): $e'(e(C_0)) = e(e'(C_0)) = e(C_1)$. So the $i$-valent $e(C_0)$ has a $(1-i)$-valent successor: contradiction.
4. Case $p' = p$. Let the system run from $C_0$ with $p$ taking **no steps** (the single permitted fault) until some configuration $A$ is decided, using a schedule $\sigma$ that does not involve $p$. By Lemma 1, $\sigma$ also applies to $e(C_0)$ and to $e(e'(C_0))$, and $e(A)$ and $e(e'(A))$ are reachable from them. $A$ is already decided with a single value $d$, and decisions are irrevocable, so $e(A)$ and $e(e'(A))$ both carry value $d$. But one descends from an $i$-valent and the other from a $(1-i)$-valent configuration: contradiction.

### Assembling the theorem

Start in a bivalent initial configuration (Lemma 2). Keep a queue of processes in round-robin order, and always apply the **earliest pending event** of the process at the head of the queue (null message if none). By Lemma 3 this keeps the configuration bivalent forever. The run is admissible (every process steps infinitely often, every message is eventually delivered) and nobody ever decides.

```mermaid
flowchart TD
    A["Input vectors form a chain C0 ... C2^N-1"] --> B["Lemma 2: some adjacent pair differs in one process p\nand p can be silenced, so one of them is bivalent"]
    B --> C["Bivalent configuration C"]
    C --> D["Take the earliest pending event e of the next process in round-robin"]
    D --> E["Lemma 3: reach a bivalent e(C') without skipping e"]
    E --> C
    E -. "repeat forever" .-> F["Admissible infinite run with no decision"]
```

### What FLP does and does not say

- It does **not** say consensus is impossible in practice. It says no _deterministic_ protocol has a _guaranteed_ termination bound against an adversarial scheduler in the _asynchronous_ model with **one** crash. The bad run exists, but it requires an adversary that is smarter than any real network.
- It does **not** need Byzantine faults, lossy links, or more than one crash.
- The impossibility is about **termination only**. Safety (agreement, validity) can always be preserved by waiting.

### Exhaustive illustration on two tiny protocols

Three processes broadcast their input bit; the explorer enumerates every delivery order (the adversary is the scheduler) and records reachable decisions:

| Protocol | Rule | Safe (agreement) | Live under 1 initial crash |
| --- | --- | --- | --- |
| wait-all-majority | decide majority once all 3 values arrived | yes, over every schedule | **no**: survivors wait forever |
| wait-two-min | decide `min` of the first 2 values seen | **no**: input $(0,1,1)$ lets p0 decide 0 and p1 decide 1 | yes |

Under wait-two-min the input $(0,1,1)$ is **bivalent** (both 0 and 1 are reachable decisions) while $(0,0,0)$ and $(1,1,1)$ are univalent, exactly the structure Lemma 2 predicts. The test asserts both rows, for all 8 inputs and each possible crashed process: [examples/flp-bounds.test.ts](../examples/flp-bounds.test.ts).

---

## 9. Circumventing FLP

| Route | Assumption you add | Representative algorithm | Cost |
| --- | --- | --- | --- |
| Synchrony | Known bound $\Delta$ on delay and step time | Flood-set (crash), Dolev-Strong (authenticated Byzantine) | $f+1$ rounds, wrong if the bound is violated |
| Partial synchrony | Unknown GST after which bounds hold (Dwork-Lynch-Stockmeyer 1988) | Paxos, Raft, PBFT | Liveness only after GST; safety always |
| Failure detectors | Oracle of class $\Diamond S$ and $f < n/2$ (Chandra-Toueg 1996) | Rotating-coordinator consensus | Detector must be eventually accurate |
| Randomization | Local coins, termination with probability 1 | Ben-Or (1983), Rabin (1983) | Possibly many rounds; no worst-case bound |
| Weaker problem | Drop agreement or drop determinism | Eventual consistency, CRDTs (Module 11) | No single decided value |

Chandra and Toueg showed that $\Diamond S$ (eventually every crashed process is permanently suspected by all, and eventually some correct process is never suspected) suffices for consensus when a majority is correct, and Chandra, Hadzilacos and Toueg (1996) proved $\Diamond W$ (equivalent to $\Diamond S$) is the _weakest_ detector that does. Raft's randomized election timeout is a practical $\Omega$ (eventual leader) detector. Failure detector engineering is Module 02.

![FloodSet and Ben-Or Consensus Animation: Synchronous f+1 Rounds vs. Asynchronous Randomized Coin Flips](../assets/01-floodset-and-benor-consensus-animated.svg)

_Step-by-step mechanics:_ (1) In synchronous FloodSet ($f=2$), partial crashes in rounds $1$ and $2$ leave survivors split (`p2` knows `{0,1}`, `p3` knows `{1}`), so only the crash-free round $f+1=3$ guarantees agreement on $\min(W)=0$. (2) In asynchronous Ben-Or ($n=5 > 2f$), split Phase R reports yield $\bot$, triggering local coin flips until Phase R reaches a strict majority and Phase P sees $\ge f+1$ matching proposals to decide with probability $1$.

### 9.1 Synchronous crash consensus needs $f+1$ rounds

In a synchronous system with crash faults, flooding solves consensus, and no algorithm can do it in fewer than $f+1$ rounds (Fischer-Lynch 1982 prove the bound for Byzantine faults, Dolev-Strong 1983 treat authenticated agreement, and Aguilera-Toueg 1999 give a short bivalency argument for the crash case).

<!-- algorithm: FLOODSET lib=../examples/lib/flp-bounds.ts#floodSetAgrees -->

```text
FLOODSET(inputs, f, rounds)
1  for each process p in 0..n-1
2      W[p] <- { inputs[p] }
3  for r <- 1 to rounds
4      // invariant: if r <= f + 1 and some round r* <= r had zero crashes, then for all live p, q: W[p] = W[q]
5      snapshot <- copy(W)
6      for each live process p
7          send snapshot[p] to all live q != p (partial delivery only if p crashes in round r)
8          for each delivered message (p -> q)
9              W[q] <- W[q] union snapshot[p]
10 decide min(W[p]) for every surviving process p
11 return (all surviving decisions equal)
```

Because at most $f$ processes can crash across $f+1$ synchronous rounds, the pigeonhole principle guarantees at least one crash-free round $r^{\ast}$; after $r^{\ast}$ every live process holds the identical set $W[p]$, and subsequent rounds only preserve equality, so $\min(W[p])$ agrees across all survivors. Time complexity is $O(R \cdot n^2 \cdot |V|)$ where $R = f + 1$ and $|V|$ is the input domain size; space complexity is $O(n \cdot |V|)$.

**Optimizations:** Deduplicating values with a fixed bitmask (for binary consensus) reduces set union and message payload from $O(|V|)$ to $O(1)$ bitwise OR, trading off support for arbitrary value domains. Early stopping terminates a process once it completes a round in which no new value appears in its $W[p]$ set, lowering benign-case latency from $f+1$ rounds to $2$ rounds at the cost of tracking per-round failure counts.

Runnable implementations: TypeScript [`floodSetAgrees`](../examples/lib/flp-bounds.ts), Python [`flood_set_agrees`](../examples/python/lib/flp_bounds.py), Scala [`floodSetAgrees`](../examples/scala/lib/FlpBounds.scala).

The counterexample for $f$ rounds is a **chain of partial crashes**: with $f=2$, p0 holds the only 0, crashes in round 1 after telling only p1; p1 crashes in round 2 after telling only p2. After 2 rounds p2 knows 0 and p3 does not, so they decide differently. A third round lets p2 relay.

```typescript
const chain: Crash[] = [
  { proc: 0, round: 1, reaches: 0b0010 }, // p0 tells only p1, then crashes
  { proc: 1, round: 2, reaches: 0b0100 }, // p1 tells only p2, then crashes
];
floodSetAgrees([0, 1, 1, 1], 2, chain); // false: p2 decides 0, p3 decides 1
floodSetAgrees([0, 1, 1, 1], 3, chain); // true
```

The test exhaustively enumerates every crash pattern (which process, which round, which subset of recipients) and every input vector for $n=4$: $f=1$ with one round admits a violation, with two rounds never; $f=2$ with three rounds never. This is a bounded model check, not a proof for all $n$, but it is the same pigeonhole argument made executable.

### 9.2 Ben-Or randomized consensus

Binary consensus with $n > 2f$ crash faults, asynchronous, termination with probability 1.

<!-- algorithm: BENOR lib=../examples/lib/flp-bounds.ts#benOr -->

```text
BENOR(inputs, f, crashed)
1  x <- copy(inputs); decided <- empty map; alive <- {0..n-1} \ crashed
2  for round <- 1, 2, ...
3      // invariant: if any process decides v in round r, then no process can propose 1-v in round r and every live process adopts v before round r+1
4      for each p in alive                                  // Phase R
5          got <- receive any n - f reports from alive
6          proposal[p] <- v if count(v in got) > n/2 else bottom
7      for each p in alive                                  // Phase P
8          got <- receive any n - f proposals from alive
9          if count(v in got) >= f + 1 for v != bottom
10             decided[p] <- first_or(decided[p], v); x[p] <- v
11         else if count(v in got) >= 1 for v != bottom
12             x[p] <- v
13         else
14             x[p] <- uniform_random_bit()
15     if every p in alive is in decided then return (decided, round)
```

Any two distinct strict majorities ($> n/2$) must intersect, so Phase R yields at most one non-$\bot$ proposal value $v$ per round; once any process sees $f+1$ proposals for $v$, every other sample of size $n-f$ intersects that set because $(n-f)+(f+1) > n$, locking all live processes onto $v$ for the next round. Per-round time complexity is $O(n^2)$ messages (in the broadcast model) with $O(n)$ space per process, and expected rounds are $O(2^n)$ with local coins under an adversarial scheduler.

**Optimizations:** Replacing independent local coins with a threshold-signature common coin (Rabin 1983) collapses expected termination from exponential $O(2^n)$ rounds to $O(1)$ expected rounds, at the cost of a trusted dealer or distributed key generation setup and cryptographic verification per round.

Runnable implementations: TypeScript [`benOr`](../examples/lib/flp-bounds.ts), Python [`ben_or`](../examples/python/lib/flp_bounds.py), Scala [`benOr`](../examples/scala/lib/FlpBounds.scala).

**Agreement.** Since $n-f > n/2$, two different non-⊥ proposals cannot exist in the same round (each needs more than $n/2$ matching reports, two such sets intersect). If a process decides $v$ in round $r$, it saw $f+1$ proposals for $v$; any other process's $(n-f)$-sized sample intersects those $f+1$ (because $(n-f)+(f+1) > n$), so everybody sets $x \leftarrow v$. In round $r+1$ all $n-f$ reports are $v$, everyone proposes $v$ and decides. **Validity**: unanimous input $v$ makes every report $v$, so round 1 decides.

**Termination.** If no process has an adoptable proposal, all flip independent coins; with probability at least $2^{-n}$ all coins agree and the next round decides. The adversarial-scheduler expected round count is exponential in $n$ for $f = \Theta(n)$ with local coins; a shared **common coin** (Rabin 1983) makes it constant, which is how modern randomized BFT (HoneyBadgerBFT, Module 13) obtains asynchronous liveness.

The simulator runs $n=5$, $f=2$, two processes crashed from the start, a seeded adversary that shows each process a random $(n-f)$-sized sample, over 300 seeds. It asserts that every live process decides, all decisions agree, unanimous inputs decide in one round, and that split inputs need more than one round on at least one seed.

---

## 10. CAP: The Gilbert-Lynch Proof and What It Does Not Say

### Model

Gilbert and Lynch work in the **asynchronous network model** with an **atomic (linearizable) read/write register** as the service. _Available_ means every request received by a non-failing node eventually gets a response, _with no bound on the delay_. _Partition-tolerant_ means the network may drop any messages.

### Proof (Theorem 1 of Gilbert-Lynch 2002)

Assume a service that is atomic, available and partition-tolerant. Split the nodes into non-empty $G_1, G_2$ with all messages between them lost. Let a client write $v_1$ to a node in $G_1$; by availability it returns. Then a client reads from a node in $G_2$; by availability it returns. Since no message crossed the cut, the $G_2$ node cannot have learned $v_1$ and so returns the old value $v_0$. The write completed before the read began, so the read violates atomicity. Contradiction. $\blacksquare$

### Refinements that matter for engineering

1. **Availability is stronger than "uptime".** It requires _every_ non-failing node (including a minority-side node) to answer. A Raft cluster is not "available" in this sense on the minority side, which is why Raft is CP.
2. **Consistency means linearizability**, nothing weaker. Systems that give up linearizability for causal consistency (Module 04) can remain available during partitions (Mahajan, Alvisi, Dahlin 2011 show causal consistency is the strongest model achievable under an always-available, partition-tolerant regime).
3. **Latency is invisible to CAP.** A "partition" with infinite delay and a very slow network with finite delay are indistinguishable, which is why Abadi's PACELC adds the latency/consistency trade-off for the no-partition case.
4. **Kleppmann's critique (2015)** argues that the CAP definitions are too narrow to classify real systems (a system that is linearizable for writes but serves stale reads from followers is neither CP nor AP in the formal sense) and recommends talking in terms of **specific consistency models and specific fault models** instead of CAP labels. DDIA 2e (ch. 10, "The Cost of Linearizability") follows this advice.

### Then vs now

| Period | Dominant framing | What changed |
| --- | --- | --- |
| 2000-2009 | "Pick two of C, A, P" (Brewer keynote, PODC 2000) | Used to justify abandoning ACID for BASE |
| 2002 | Gilbert-Lynch proof | Fixed definitions; showed the trade is only _during_ a partition |
| 2012 | Brewer, "CAP Twelve Years Later"; Abadi's PACELC | Partitions are rare; the everyday trade is latency vs consistency; recovery after a partition is the real design problem |
| 2015-now | Kleppmann critique; Jepsen's consistency map; Spanner and CockroachDB | Name the exact consistency model and failure assumptions; "CP" systems achieve high availability through replication and fast leader failover |

> [!NOTE]
> Correction to the PACELC placement in §5: Abadi's 2012 paper classifies **MongoDB as PA/EC** and **PNUTS as PC/EL**. The "PC/EL" entry above has been relabelled accordingly. Classification of a product depends on its configuration (write concern, read preference), so treat these labels as defaults, not properties.

---

## 11. Safety and Liveness: The Alpern-Schneider Decomposition

Section 6 gave the intuition. The formal statement (Alpern and Schneider, _Defining Liveness_, 1985) treats a **property** $P$ as a set of infinite state sequences (behaviours).

- $P$ is a **safety property** iff for every behaviour $\sigma \notin P$ there is a finite prefix $\sigma[0..i]$ such that **no** extension of that prefix is in $P$ (a "bad thing" happened at step $i$ and cannot be undone).
- $P$ is a **liveness property** iff **every** finite prefix can be extended to a behaviour in $P$ (nothing finite can refute it).
- **Theorem:** every property is the intersection of a safety property and a liveness property. The safety part is the topological closure of $P$.

Consequences for verification practice:

| Question | Safety | Liveness |
| --- | --- | --- |
| Counterexample shape | finite trace to a bad state | lasso: finite prefix plus a cycle that never makes progress |
| TLC mechanism | invariant `[]Inv` checked on reachable states | temporal formula with fairness assumptions, e.g. `WF_vars(Next)` |
| Simulator mechanism | assert after every step (see Module 07's `checkInvariants`) | run until a step budget; "no progress" is evidence, not proof |
| Needs fairness? | no | yes: without weak/strong fairness a stuttering behaviour trivially violates any liveness property |

This is also the formal reason Raft's guarantees split as they do. Election Safety, Log Matching and State Machine Safety are safety properties and are asserted on every simulator step. "A leader is eventually elected" is a liveness property: it holds only under partial synchrony, and a simulator can only report that it held within a budget for the seeds tried.

---

## 12. Course Map: Where This Module Sits

| Source | Material | This module |
| --- | --- | --- |
| MIT 6.5840 (Spring 2026 schedule) lecture 1 (Introduction), lecture 4 (Paxos) | Fault tolerance goals, why consensus is hard | §2 system models, §8-9 impossibility and its escapes |
| MIT 6.5840 lectures 6-7 (Raft), lecture 8 (Linearizability) | Safety properties that labs check | §11 safety/liveness; used in [Module 07](07-raft-consensus-deep-dive.md) |
| DDIA 2e ch. 9, "Faults and Partial Failures", "System Model and Reality" | Partial failure, crash-recovery model, safety vs liveness | §2, §11 |
| DDIA 2e ch. 9, "Knowledge, Truth, and Lies", "The Majority Rules" | Truth defined by quorum; Byzantine | §7 common knowledge; [Module 13](13-byzantine-fault-tolerance-and-open-systems.md) |
| DDIA 2e ch. 10, "The Cost of Linearizability", "Consensus" | CAP, FLP, equivalence of consensus problems | §8-10 |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Asymmetric Control-Plane Partition Declared Healthy**

- **Naive assumption / failure mode:** Operators assume a partition is always a clean symmetric cut dividing a 5-node cluster into `{A,B,C}` and `{D,E}`, so a node reachable from the load balancer must belong to the healthy majority.
- **Mechanism and observable signal:** An asymmetric switch ACL or BGP leak lets ingress reach isolated node `A` while blocking `A`↔`{B,C,D,E}`, so ingress health checks keep routing writes to `A`; a CP store returns quorum-unavailable errors or times out on `A` while `{B,C,D,E}` commits normally, creating a sharp per-node 5xx divergence and rising `no_quorum` error counters.
- **Production practice and trade-off:** Gate ingress routing on quorum-backed readiness probes (or redirect writes to the majority leader) and enforce strict CP rejection on isolated partitions; this preserves linearizability at the cost of draining ingress traffic from affected AZs until full mesh connectivity recovers.

**Case 2: Mixing AP Reads with CP Writes During Failover**

- **Naive assumption / failure mode:** A team configures a CP consensus store for writes but falls back to serving local cache/follower reads whenever the leader is unreachable, assuming "availability on reads" leaves CAP intact.
- **Mechanism and observable signal:** During a partition that isolates a stale replica, clients writing through the majority side receive `200 OK`, then immediately read from the isolated replica and observe pre-write state (`version` regresses across consecutive client requests), violating the linearizable read-after-write condition from the Gilbert-Lynch proof.
- **Production practice and trade-off:** Classify endpoints explicitly into CP-read (fail closed when quorum/lease cannot be confirmed) versus bounded-staleness read (return `stale=true` metadata and last-synced timestamp), accepting higher minority-side read error rates on invariants that cannot tolerate stale reads.

## Expert and Niche Boundary Cases

- **Even-sized cluster split symmetry — Trigger:** A 2-node or 4-node CP store experiences a 50/50 partition (`1|1` or `2|2`), where neither side satisfies $\lfloor N/2 \rfloor + 1$. **Observable signal:** Write availability drops to 0% on both sides simultaneously despite zero crashed nodes, and election attempts loop without a majority. **Blast radius:** Total cluster write and leader-election outage until the partition heals or an operator reconfigures membership. **Decision/containment rule:** Provision odd voting sets ($N = 2f+1$) or add a non-data tie-breaker witness in an independent failure domain; note that adding a 4th voting node lowers availability relative to 3 nodes. Proof: [`../examples/system-models.test.ts`](../examples/system-models.test.ts) › `"CAP Theorem: CP mode rejects minority partition writes to preserve consistency"` — verifies that minority partition size below `floor(N/2)+1` rejects CP writes (bounded companion spec `01-cap-partitioned-kv.tla.ts` checks 3-node CP majority agreement under all 2-partition splits).
- **Partial-crash chain defeats f-round synchronous consensus — Trigger:** In a synchronous $f$-fault model run for only $f$ rounds, each faulty process crashes in round $r$ after delivering its state to a single downstream survivor ($p_0 \to p_1 \to p_2$). **Observable signal:** Surviving processes end round $f$ with strictly different $W[p]$ sets and output conflicting decisions even though the network obeyed the delay bound $\Delta$. **Blast radius:** Immediate Agreement safety violation across non-faulty nodes before the protocol returns. **Decision/containment rule:** Enforce at least $f + 1$ synchronous rounds (or fall back to partial synchrony with explicit quorum intersection) so at least one round is crash-free. Proof: [`../examples/flp-bounds.test.ts`](../examples/flp-bounds.test.ts) › `"f = 2, n = 4: two rounds fail (chain of partial crashes), three rounds hold"` — asserts `floodSetAgrees([0, 1, 1, 1], 2, chain)` is `false` while `3` rounds is `true`, and exhaustively validates all 3-round crash patterns for $n=4, f=2$.
- **Indistinguishability chain prevents common knowledge at arbitrary depth — Trigger:** A protocol attempts to synchronize two peers over a lossy link by appending more confirmation hops (`ACK`, `ACK-ACK`, ...). **Observable signal:** Each extra delivered message increments the mutual-knowledge depth $E^{d-1}\varphi$ by 1, while the greatest fixpoint $C\varphi$ remains empty in every world $w_d$. **Blast radius:** Any correctness rule assuming simultaneous bilateral commitment can suffer one-sided execution whenever the final message drops. **Decision/containment rule:** Replace simultaneous attack with asymmetric commitment (one side commits durably, the other executes an idempotent retryable follow-up). Proof: [`../examples/flp-bounds.test.ts`](../examples/flp-bounds.test.ts) › `"common knowledge holds in no world (the chain connects every world to d = 0)"` — asserts the greatest fixpoint `commonKnowledge` is empty across all worlds $d = 0..12$.

## Continuity

- **Next module:** [Module 02: Networks, RPC & Failure Detection](02-networks-rpc-and-failure-detection.md) builds the concrete RPC retry, deduplication, and $\Phi$-accrual failure-detection mechanics operating inside the timing models defined here.
- **Study path:** Stop 1 of 6 (Foundations & Impossibility) in [STUDY-PATH.md](../STUDY-PATH.md#1-ordered-route-six-stops-from-impossibility-to-global-consensus).
- **Cross-track ownership:** [data-systems · Module 07 §5: Distributed Consensus: Paxos, Raft, and Distributed Lock Warnings](../../data-systems/modules/07-replication-mechanics-and-consensus.md#5-distributed-consensus-paxos-raft-and-distributed-lock-warnings) consumes these impossibility bounds for storage replication; this track owns the formal FLP, CAP/PACELC, and Two Generals proofs.
- **Cross-track ownership:** [networking · Module 01 §4: Latency Economics & The Four Delay Components](../../networking/modules/01-layers-and-packets.md#4-latency-economics--the-four-delay-components) owns physical wire propagation and queuing delay mechanics; this track models delays abstractly as $\Delta$ bounds and partial synchrony.

## Interview Drill

<details><summary>1. Why is the Two Generals Problem fundamentally different from the Byzantine Generals Problem?</summary>

In the Two Generals Problem, the communication channel is unreliable (packets are lost or delayed), but the processes themselves are completely honest and trustworthy (crash-stop). In the Byzantine Generals Problem, the communication network is assumed to be reliable, but the processes themselves may be traitors, sending contradictory messages or intentionally sabotaging agreement.
</details>

<details><summary>2. Does the Raft or Paxos consensus protocol violate the FLP Impossibility Theorem?</summary>

No. The FLP theorem applies strictly to **deterministic** consensus protocols running in a **purely asynchronous** network model. Raft and Paxos circumvent FLP by introducing two non-asynchronous assumptions:

1. **Partial Synchrony**: They rely on timeouts to detect leader crashes and assume that after Global Stabilization Time (GST), packet delays are bounded.
2. **Randomization**: Raft uses randomized election timeouts to break symmetric voting ties, ensuring that adversarial bivalent cycles terminate with probability 1.

</details>

<details><summary>3. Why is calling a database 'CA' considered an architectural misnomer?</summary>

In any distributed architecture, network partitions ($P$) are a physical inevitability of IP networks (fiber cuts, switch reboots, routing misconfigurations). You cannot choose "no partitions". When a partition occurs, the system is physically partitioned; it must therefore either:

- Halt or return an error on the partitioned nodes (sacrificing Availability for Consistency, CP), or
- Allow both sides of the partition to accept writes independently (sacrificing Consistency for Availability, AP). Systems marketed as "CA" (e.g. single-node PostgreSQL) are simply centralized non-distributed systems.

</details>

<details><summary>4. What does the PACELC theorem tell us about Cassandra versus Google Spanner during normal operation?</summary>

Under normal operation (no network partition, the **Else** branch):

- **Cassandra (PA/EL)**: Chooses **Latency ($L$)** over Consistency ($C$). It uses asynchronous replication and non-strict quorums to acknowledge writes rapidly without waiting for cross-region coordination.
- **Google Spanner (PC/EC)**: Chooses **Consistency ($C$)** over Latency ($L$). It executes Paxos roundtrips and commit-wait delays using TrueTime to guarantee strict serializability, deliberately accepting higher roundtrip latency to maintain consistency.

</details>

<details><summary>5. How can a model checker determine whether an invariant failure is a safety violation or a liveness violation?</summary>

- A **Safety violation** is proven by a finite execution trace ending in a specific bad state (e.g., two nodes simultaneously believing they are the leader in term 5). It requires only inspecting the state table.
- A **Liveness violation** cannot be proven by any finite prefix. It manifests as a cycle (an infinite loop or deadlock) where the system transitions indefinitely through valid states without ever reaching the desired goal state (e.g., an infinite election split-vote loop).

</details>

<details><summary>6. After three messages are delivered on the two-generals chain, which level of mutual knowledge do the generals have, and why can they still not both attack safely?</summary>

Delivered messages $m_1..m_d$ yield exactly $E^{d-1}\varphi$ for $\varphi$ = "$m_1$ was sent and delivered". Each additional delivery adds one level of "everybody knows that everybody knows...", but attacking simultaneously requires $C\varphi = \bigcap_k E^k\varphi$. Because the sender of the last message cannot distinguish "it arrived" from "it was lost", the indistinguishability graph connects every world to the one where nothing was delivered, so $C\varphi$ is empty at every finite depth. Practical protocols avoid needing it by making one side's action unilateral and retryable.
</details>

<details><summary>7. Why does a synchronous crash-tolerant consensus protocol need f + 1 rounds, and what does the worst-case adversary do?</summary>

Among $f+1$ rounds at most $f$ contain a crash, so at least one round is crash-free, and in that round every live process gets the same information, after which flooding yields identical value sets. With only $f$ rounds the adversary crashes one process per round, each time after informing only the _next_ process in a chain, so the minority value reaches one live process in the last round and nobody else. Those two processes decide differently. The executable check enumerates all such patterns for $n=4$.
</details>
