# Module 12 — Verification, Deterministic Simulation, and Fault Injection

Distributed systems are notoriously difficult to verify. Subtle race conditions, asymmetric network partitions, disk write delays, and process pauses create a combinatorial state space so vast ($> 10^{20}$ possible interleavings) that traditional unit and integration testing covers less than $0.000001\%$ of potential execution paths. A bug that manifests once every billion requests will crash a cluster processing $100,000$ operations per second multiple times a day. This module explores modern testing paradigms: **Deterministic Simulation Testing (DST)** as pioneered by FoundationDB and TigerBeetle, Kyle Kingsbury's **Jepsen Testing Methodology**, formal specification with **TLA+ / PlusCal**, and **Chaos Engineering**.

---

## 1. The Fallacy of Traditional Distributed Testing

Traditional tests rely on real operating system threads, real sockets, and `sleep()` timers:

```mermaid
flowchart TD
    subgraph TraditionalFlaws["Why Real-Time Testing Fails in Distributed Systems"]
        direction TD
        Flaw1["1. Non-Deterministic Schedulers:\nOperating system thread context switches are non-repeatable.\nA test that fails cannot be reproduced in a debugger!"]
        Flaw2["2. Wall-Clock Slowness:\nTesting network timeouts and failovers requires waiting for real seconds (10s of seconds per test)."]
        Flaw3["3. Coarse Fault Injection:\nCrude scripts (iptables drop, kill -9) miss microscopic edge cases\n(e.g. packet delayed by exactly 4.2 milliseconds during leader transition)."]
    end
```

---

## 2. Deterministic Simulation Testing (DST)

Pioneered by Will Wilson at **FoundationDB** and refined by Joran Dirk Greef at **TigerBeetle (VOPR)**, **Deterministic Simulation Testing (DST)** replaces the real operating system with a synthetic, virtualized, single-threaded execution harness.

```mermaid
flowchart TD
    subgraph DST_Harness["Deterministic Simulation Architecture"]
        direction TD
        PRNG["Seeded Pseudo-Random Generator (PRNG)\n(e.g. xoshiro128**)"]
        PRNG --> Engine["Virtual Simulation Engine (Single-Threaded Event Loop)"]
        Engine --> VClock["Virtual Clock (Advances instantly; no real-time sleeping!)"]
        Engine --> VNet["Virtual Network (Simulates drops, reorders, delays, partitions)"]
        Engine --> VDisk["Virtual Disk (Simulates IO latencies, torn writes, bit rot, syncs)"]
        Engine --> Nodes["N Distributed Server Nodes (Running Real State Machine Code!)"]
    end
```

### The Invariant Audit Loop

1. The simulation executes millions of steps in fractions of a second (simulating days of cluster operation in 2 seconds).
2. The virtual network and disk randomly inject faults:
   - Partitions clusters into asymmetric splits.
   - Corrupts disk blocks.
   - Reorders, duplicates, and delays packets.
   - Pauses and crashes nodes, restarting them from simulated non-volatile storage.
3. **Continuous Safety Invariant Check**: After **every single event**, the test asserts global invariants:
   - _Election Safety_: At most one leader in any term.
   - _Linearizability_: State machine history is legal.
   - _Log Matching_: Replicas do not hold contradictory entries.
4. **Byte-for-Byte Replayability**: If an invariant is violated at step $4,921$, the test runner prints the initial random seed (e.g. `seed: 0x4a9b21f`). Re-running the simulation with that exact seed reproduces the bug **identically down to the exact CPU instruction**, allowing developers to step through with a debugger!

![Deterministic Simulation Testing (DST) Event Loop and Invariant Audit Animation](../assets/12-deterministic-simulation-testing-animated.svg)

_Step-by-step mechanics:_ (1) A seeded PRNG (`0x4a9b21f`) drives a single-threaded priority-queue event loop controlling Virtual Clock, Virtual Network, and Virtual Disk. (2) The simulator injects asymmetric partitions, clock jumps, and torn disk writes across real state-machine code while evaluating Election Safety, Log Matching, and Linearizability after every single step. (3) Any invariant violation (e.g. at step `4,921`) replays identically from the printed seed in a debugger.

---

## 3. Jepsen: Black-Box Verification and Fault Injection

Created by Kyle Kingsbury (@aphyr), **Jepsen** is an open-source testing framework that subjects distributed databases (PostgreSQL, MongoDB, Cassandra, etcd, Kafka, CockroachDB) to adversarial conditions to verify their consistency claims.

```mermaid
flowchart TD
    subgraph JepsenArchitecture["Jepsen Test Lifecycle"]
        direction TD
        Gen["1. Client Generators:\nConcurrently fire reads, writes, and transactions across cluster nodes."]
        Nemesis["2. The Nemesis (Fault Injector):\nDynamically cuts network cables (iptables partitions),\nsynchronizes clock jumps (chrony), pauses processes (SIGSTOP/SIGCONT),\nand power-cycles nodes."]
        History["3. History Recording:\nRecords a strict timeline of invocations and responses for every request."]
        Checkers["4. Mathematical Verification Checkers:\n- Knossos / Porcupine: Checks Linearizability\n- Elle: Checks Transactional Isolation (Cycles G0, G1, G2)"]

        Gen --> History
        Nemesis -.->|"Disrupts cluster"| Gen
        History --> Checkers
        Checkers --> Verdict["Output: PASS or VIOLATION WITH CONCRETE COUNTEREXAMPLE!"]
    end
```

Jepsen famously discovered critical data-loss bugs in dozens of industry databases that claimed "linearizability" or "strict serializability", proving that informal reasoning about distributed edge cases is almost always flawed.

---

## 4. Formal Methods: TLA+ and PlusCal

Invented by Leslie Lamport, **TLA+ (Temporal Logic of Actions)** is a formal specification language based on mathematical set theory and first-order logic.

```mermaid
flowchart TD
    subgraph TLAModel["TLA+ Specification Structure"]
        Init["Init Predicate: Defines all valid starting states of the cluster"]
        Next["Next Action: Disjunction of all possible state transitions\n(e.g. Next == SendVote \\/ ReceiveVote \\/ Timeout \\/ Crash)"]
        Spec["Spec == Init /\\ [][Next]_vars /\\ Liveness"]
        ModelChecker["TLC Model Checker:\nExhaustively generates every reachable state\nacross the entire state graph!"]

        Init --> Spec
        Next --> Spec
        Spec --> ModelChecker
    end
```

### Industrial Impact at Amazon Web Services (AWS)

In 2015, Chris Newcombe et al. published _"How Amazon Web Services Uses Formal Methods"_, documenting how AWS uses TLA+ to verify core services like **Amazon S3**, **DynamoDB**, and **EBS**:

- TLA+ discovered subtle, multi-year bugs in S3 fault-tolerant replication that had evaded code reviews and years of testing.
- It gave engineers mathematical proof that performance optimizations did not compromise data durability.
- Engineers write models in **PlusCal** (a C-like pseudo-code syntax), which compiles automatically into pure TLA+ for model checking with **TLC**.

Exhaustive model checking faces the **state space explosion** problem: reachable states grow exponentially with nodes, messages in flight, and values considered ($O(V^N)$), quickly exhausting memory. Engineers manage it with bounded model instances (for example 3 nodes and 2 client values), **symmetry reduction** (treating permutations of identical node IDs as equivalent states), and the small-scope hypothesis; a green TLC run is therefore a bounded check, not a proof for all inputs.

---

## 5. Chaos Engineering: Resilience in Production

While DST and TLA+ operate before code ships, **Chaos Engineering** tests resilience in live production environments. Pioneered by Netflix with **Chaos Monkey** and standardized by CNCF tools like **Chaos Mesh**:

- **Principle**: Introduce controlled, randomized failures directly in production (terminating pods, introducing latency, degrading DNS) during working hours to verify that self-healing systems (Kubernetes, Envoy, Circuit Breakers) handle failures gracefully without customer-facing downtime.

---

<!-- algorithm: DST_EVENT_LOOP lib=../examples/lib/dst.ts#DeterministicNetworkSim -->

```text
DST_EVENT_LOOP(seed, dropProbability, workload)
1  rng <- DeterministicRNG(seed); currentTime <- 0; queue <- []; trace <- []
2  for each (from, to, payload) in workload
3      if rng.next() < dropProbability then continue
4      delay <- rng.nextInt(1, 50)
5      insert (currentTime + delay, from, to, payload) into queue sorted by timeMs
6  while queue is not empty
7      // invariant: currentTime is monotonically non-decreasing across dequeued events, and every state transition depends solely on seed and workload
8      evt <- remove front of queue
9      currentTime <- evt.timeMs
10     append formatted evt to trace
11     ASSERT_SAFETY_INVARIANTS()
12 return trace
```

Eliminating wall-clock timers, OS thread scheduling, and unseeded randomness makes the entire trace a pure mathematical function of `(seed, workload)`: any invariant violation discovered during step $k$ replays identically from the printed seed. Sorting with an array takes $O(E \log E)$ per enqueue (total $O(E^2 \log E)$); swapping to a binary min-heap reduces scheduling to $O(E \log E)$ total with $O(E)$ queue space.

**Optimizations:** Using a binary min-heap priority queue with deterministic tie-breaking on `(timeMs, seqId)` drops event-insert cost from $O(E \log E)$ to $O(\log E)$ while preserving strict reproducibility across equal timestamps. Checkpointing simulator memory every $M$ ticks allows binary-searching back to a failing step without replaying the entire prefix from tick $0$, trading snapshot RAM for faster root-cause debugging.

Runnable implementations: TypeScript [`DeterministicNetworkSim`](../examples/lib/dst.ts), Python [`DeterministicNetworkSim`](../examples/python/lib/dst.py), Scala [`DeterministicNetworkSim`](../examples/scala/lib/Dst.scala).

Shared deterministic seed helper: TypeScript [`Prng`](../examples/lib/prng.ts) (test [`prng.test.ts`](../examples/prng.test.ts)), Python [`Prng`](../examples/python/lib/prng.py) (test [`test_prng.py`](../examples/python/test_prng.py)), Scala [`Prng`](../examples/scala/lib/Prng.scala) (test [`Prng.test.scala`](../examples/scala/Prng.test.scala)); all three produce the same seed-42 sequence.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Hidden Non-Determinism Breaks Seed Replay**

- **Naive assumption / failure mode:** A team builds a single-threaded simulator using a seeded PRNG for packet drops, assuming re-running a failing seed will always reproduce the exact crash.
- **Mechanism and observable signal:** One library helper iterates over an insertion-order-sensitive object, calls `Date.now()` for a metric tag, or falls back to `Math.random()` for jitter; re-running the failing seed passes locally (`trace1 !== trace2`), leaving a non-reproducible CI flake despite running inside "DST".
- **Production practice and trade-off:** Ban ambient time/randomness/filesystem APIs inside simulated modules (lint rules + injected clock/PRNG interfaces) and assert byte-for-byte trace equality across double-runs of random seeds in CI; this adds minor DI plumbing in exchange for guaranteed replayability.

**Case 2: Fault-Injector Blind Spot Misses Torn Disk Writes**

- **Naive assumption / failure mode:** A deterministic simulator tests Raft and WAL recovery under packet drops, reordering, and clean process restarts, assuming storage `write()` is atomic.
- **Mechanism and observable signal:** In production power loss, SSDs persist half of a multi-sector WAL page or reorder un-synced writes across reboot; the service fails to start or silently truncates committed entries despite millions of green DST network-only seeds.
- **Production practice and trade-off:** Model a virtual disk buffer separating un-`fsync`'d writes from durable sectors, randomly dropping, reordering, or corrupting un-synced tails on crash injection (as in FoundationDB and TigerBeetle VOPR); this expands test complexity and runtime but catches durability bugs before shipping.

## Expert and Niche Boundary Cases

- **Identical seed reproduces packet-drop trace byte-for-byte — Trigger:** Two `DeterministicNetworkSim` instances run with `seed = 0xdeadbeef` and `dropProbability = 0.3` over 20 queued messages. **Observable signal:** `sim1.deliveredTrace` deeply equals `sim2.deliveredTrace` across every timestamp, drop decision, and ordering. **Blast radius:** Any accidental ambient clock or unseeded RNG read destroys replayability when investigating rare consensus failures. **Decision/containment rule:** Pass all clocks, PRNGs, and event queues explicitly into simulated state machines and verify repeatability in CI. Proof: [`../examples/dst.test.ts`](../examples/dst.test.ts) › `"Identical seed reproduces byte-for-byte execution trace under simulated packet drops"` — asserts `assert.deepEqual(sim1.deliveredTrace, sim2.deliveredTrace)` with non-empty trace output.
- **TLA-ts / TLC bounded pass misses bugs beyond enumerated domains — Trigger:** A bounded spec restricts Raft terms to `1..2`, nodes to `3`, and queue steps to `5` to keep state space finite and fast. **Observable signal:** Model checking exits `0` with zero violations inside those bounds, yet a protocol bug requiring a 4th node, 5-node Figure 8 overlap, or longer message sequence remains undetected. **Blast radius:** Teams misread a green bounded model check as a universal correctness proof across unbounded production inputs. **Decision/containment rule:** State `// Bounds:` and `// Unmodeled:` explicitly on every spec, pair bounded checks with randomized DST/Jepsen runs at larger scales, and verify every invariant with a seeded-bug negative mutant. Proof: non-executable — the local suite verifies PRNG determinism rather than running TLC state-space bounds; see [§4](#4-formal-methods-tla-and-pluscal).
- **Liveness checking without fairness fails via stuttering cycles — Trigger:** A TLC liveness formula such as `<>LeaderElected` runs without weak fairness (`WF_vars(Next)`). **Observable signal:** The model checker immediately outputs a trivial finite-prefix counterexample where no node ever steps again (stuttering), falsely reporting a liveness bug. **Blast radius:** Engineers either disable liveness properties completely or misdiagnose fair-scheduling assumptions. **Decision/containment rule:** Separate safety invariants (`[]Inv`, no fairness needed) from temporal liveness properties (`<>P`, requiring explicit `WF`/`SF` fairness assumptions matching partial synchrony). Proof: non-executable — temporal fairness checking requires TLA+/TLC rather than the single-threaded network simulator; see [§4](#4-formal-methods-tla-and-pluscal).

## Continuity

- **Previous module:** [Module 11: CRDTs & Strong Eventual Consistency](11-conflict-free-replicated-data-types-crdts.md) supplies another protocol class verified with property tests and convergence checks.
- **Next module:** [Module 13: Byzantine Fault Tolerance & Open Systems](13-byzantine-fault-tolerance-and-open-systems.md) expands the fault model from benign crash-recovery to adversarial Byzantine nodes.
- **Study path:** Stop 6 of 6 (Verification, BFT & Capstone) in [STUDY-PATH.md](../STUDY-PATH.md#1-ordered-route-six-stops-from-impossibility-to-global-consensus).
- **Cross-track ownership:** [data-systems · Module 06 §2: The Write-Ahead Logging (WAL) Protocol](../../data-systems/modules/06-durability-wal-and-crash-recovery.md#2-the-write-ahead-logging-wal-protocol) owns storage WAL durability formats; this track owns Deterministic Simulation Testing, Jepsen methodology, and formal TLA+/TLA-ts specification theory (per `.agents/OWNERSHIP.md`).
- **Cross-track ownership:** [system-design · Module 16 §4: Conflict Resolution, Failure Detection, and Anti-Entropy Repair](../../system-design/modules/16-distributed-key-value-store.md#4-conflict-resolution-failure-detection-and-anti-entropy-repair) applies fault testing context to KV design; this track owns DST harness architecture and model-checking bounds.

## Interview Drill

<details><summary>1. Why is single-threaded Deterministic Simulation Testing superior to multi-threaded integration testing for distributed algorithms?</summary>

Multi-threaded testing depends on the host operating system's thread scheduler, which is inherently non-deterministic. When a multi-threaded test catches an elusive race condition, re-running it almost never reproduces the failure, turning debugging into guesswork. In contrast, a deterministic simulator runs in a single thread driven by a seeded pseudo-random number generator (PRNG). Every network delay, packet drop, disk write latency, and context switch is a deterministic function of the seed. If a bug is caught on step 10,000, passing the same seed reproduces the identical failure byte-for-byte in a debugger every single time.
</details>

<details><summary>2. How does Kyle Kingsbury's Jepsen test for linearizability violations?</summary>

Jepsen client processes concurrently execute read and write operations against the cluster while a "Nemesis" injects network partitions and node crashes. Jepsen records every operation's invocation timestamp, return timestamp, and result. After the run, a linearizability checker (such as Porcupine or Knossos) parses the recorded history using the Wing-Gong algorithm, searching for a legal sequential execution order that respects the real-time precedence of all operations. If no valid linearization exists, Jepsen outputs the exact minimal sequence of operations that broke linearizability.
</details>

<details><summary>3. In TLA+, what is the difference between an Invariant and a Temporal Property?</summary>

- **Invariant (Safety Property)**: A state predicate that must evaluate to `TRUE` in every single reachable state of the system (e.g. `TypeOK`, `NoTwoLeadersInSameTerm`). It can be violated in a single step and is checked by evaluating the state table.
- **Temporal Property (Liveness Property)**: A formula in temporal logic asserting behavior across sequences of states over time (e.g. $\Box \Diamond \text{LeaderElected}$, meaning "it is always true that eventually a leader will be elected"). It cannot be violated in a finite state and is checked by searching for cycles (strongly connected components) in the state graph.

</details>

<details><summary>4. What are the limitations of TLA+ model checking, and how do engineers manage state space explosion?</summary>

TLC exhaustively enumerates all reachable states. As the number of nodes, buffer sizes, or message queues increases, the number of states explodes exponentially ($O(k^N)$), quickly exhausting physical memory. Engineers manage this by:

1. Model symmetry reduction (treating identical node IDs as symmetric equivalents).
2. Constraining model parameters to small constants (e.g. testing with 3 nodes, 2 client values, and message queues capped at 2 packets). Research shows that almost all concurrency and consensus bugs manifest in configurations with $\le 3$ nodes.

</details>

<details><summary>5. How does TigerBeetle's VOPR verify storage durability under power cuts?</summary>

TigerBeetle's VOPR (Viewstamped Operation Replicator) runs real consensus engine code on top of a simulated virtual disk. The simulator randomly terminates nodes without warning, resets volatile memory, and inspects the virtual disk to ensure that all data written before the crash was either properly flushed via simulated `fsync` or detected as torn/incomplete by recovery checksums, guaranteeing that crash-recovery never introduces amnesia or corrupts state machine state.
</details>
