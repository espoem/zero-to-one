# Distributed Systems: From Impossibility Proofs to Global Consensus

A mathematically grounded, production-verified curriculum in distributed systems, replication protocols, consensus foundations, and fault-tolerant architecture. Every theoretical theorem is anchored in primary academic literature (Lamport, Fischer-Lynch-Paterson, Herlihy-Wing, Ongaro-Ousterhout, Gray, Shapiro, Corbett) and accompanied by deterministic, executable implementations in the primary trio: TypeScript 7.1.2 (Node.js 26 + `fast-check`), Python 3.15.3 via `uv` (Hypothesis), and Scala 3.10.1 (MUnit + `munit-scalacheck`).

> Verified against Node 26.12.1, TypeScript 7.1.2, Python 3.15.3, uv 0.13.9, Hypothesis 6.177.1, OpenJDK 25.0.5 LTS, Scala 3.10.1, MUnit 1.3.6, munit-scalacheck 1.3.1 on 2026-12-21

---

## 1. Syllabus & Curriculum Structure

The curriculum is structured as a continuous progressive narrative spanning 14 in-depth modules:

```mermaid
flowchart TD
    subgraph Part1["1. Foundations, Networks & Time"]
        M01["01. System Models & Impossibility"]
        M02["02. Networks, RPC & Failure Detectors"]
        M03["03. Time, Physical Clocks & Ordering"]
        M04["04. Consistency Models & Linearizability"]
        M01 --> M02 --> M03 --> M04
    end

    subgraph Part2["2. Replication & Consensus"]
        M05["05. Replication Protocols & Quorums"]
        M06["06. Consensus Foundations & Paxos"]
        M07["07. Raft Consensus Deep Dive"]
        M08["08. Distributed Coordination & Locks"]
        M04 --> M05 --> M06 --> M07 --> M08
    end

    subgraph Part3["3. Transactions, Storage & Open Systems"]
        M09["09. Distributed Transactions & Atomic Commit"]
        M10["10. Messaging, Distributed Logs & Partitioning"]
        M11["11. CRDTs & Strong Eventual Consistency"]
        M12["12. Verification, DST & Fault Injection"]
        M13["13. Byzantine Fault Tolerance & Open Systems"]
        M14["14. Real-World Systems, Sharding & Capstone"]
        M08 --> M09 --> M10 --> M11 --> M12 --> M13 --> M14
    end
```

### Module Directory

1. [Module 01: System Models & Impossibility Proofs](modules/01-system-models-and-impossibility.md): Deutsch 8 fallacies, failure hierarchy (Crash-Stop to Byzantine), timing models (synchronous, asynchronous, partially synchronous), Two Generals impossibility proof, FLP bivalence proof, Gilbert-Lynch CAP, Abadi PACELC, Safety vs Liveness.
2. [Module 02: Networks, RPC & Failure Detection](modules/02-networks-rpc-and-failure-detection.md): RPC 5 failure points, at-most-once deduplication tables, Full Jitter vs Decorrelated Jitter, Metastable failures & retry amplification storms, $\Phi$-accrual failure detector normal tail math, Gray failures, SWIM gossip protocol.
3. [Module 03: Time, Physical Clocks & Ordering](modules/03-time-clocks-and-ordering.md): Physical clock skew & drift, LWW silent overwrite anomaly, Lamport happens-before ($\to$), Vector Clocks causal comparison, Hybrid Logical Clocks (HLC), Spanner TrueTime commit-wait $2\epsilon$, GC pause trap & fencing tokens.
4. [Module 04: Consistency Models & Linearizability](modules/04-consistency-models-and-linearizability.md): Herlihy-Wing real-time precedence, Jepsen consistency hierarchy, session guarantees (RYW, MR, MW, WFR), serializability vs linearizability, Wing-Gong (WGL) linearizability checking algorithm, P-compositionality.
5. [Module 05: Replication Protocols & Quorums](modules/05-replication-protocols-and-quorums.md): Primary-backup synchronous vs asynchronous, Chain Replication & CRAQ, naive $R+W>N$ linearizability violation, ABD register read-repair protocol, State Machine Replication (SMR) principle, ReadIndex, Lease reads, Follower reads.
6. [Module 06: Consensus Foundations, Paxos & ZAB](modules/06-consensus-foundations-and-paxos.md): Agreement/Validity/Integrity/Termination, Single-Decree Paxos Phase 1a/1b & 2a/2b, dueling proposers livelock, Multi-Paxos 1 RTT steady state, Flexible Paxos $Q_1 \cap Q_2 \neq \emptyset$ asymmetric quorums, EPaxos, ZAB epoch + counter.
7. [Module 07: Raft Consensus Deep Dive](modules/07-raft-consensus-deep-dive.md): Raft state machine transitions, RequestVote & AppendEntries RPCs, 5 safety properties, Figure 8 commit rule for prior terms, fsync persistence of `currentTerm`/`votedFor`/`log[]`, Pre-Vote phase, Check-Quorum mechanism.
8. [Module 08: Distributed Coordination & Locks](modules/08-distributed-coordination-and-locks.md): Distributed locks vs leases, Kleppmann's Redlock critique, storage-enforced fencing tokens, etcd revisions & micro-transactions, ZooKeeper ephemeral sequential nodes & fair lock queues avoiding thundering herds, distributed barriers.
9. [Module 09: Distributed Transactions & Atomic Commit](modules/09-distributed-transactions-and-atomic-commit.md): Atomic commit, 2PC prepare/commit and blocking coordinator failure, 3PC network partition failure, Google Percolator primary/secondary locks, Spanner Paxos + 2PC, Calvin deterministic scheduling, Sagas orchestration/choreography, Transactional Outbox.
10. [Module 10: Messaging, Distributed Logs & Partitioning](modules/10-messaging-logs-and-delivery-semantics.md): Log as source of truth, Kafka partitions, ISR, High Watermark vs LEO, `acks=all` + `min.insync.replicas >= 2`, Idempotent Producer PID + seqNum, Transactional EOS, KIP-848 cooperative rebalances, Kafka 4.2 Share Groups KIP-932, partition count resize trap.
11. [Module 11: CRDTs & Strong Eventual Consistency](modules/11-conflict-free-replicated-data-types-crdts.md): Strong Eventual Consistency (SEC), join-semilattice commutativity/associativity/idempotence, G-Counter, PN-Counter, OR-Set add-wins, sequence CRDTs, tombstone causal stability GC, Local-First 7 ideals.
12. [Module 12: Verification, DST & Fault Injection](modules/12-verification-testing-and-fault-injection.md): Deterministic Simulation Testing (DST FoundationDB/TigerBeetle VOPR), Jepsen generators/nemeses/checkers, TLA+ formal specifications & TLC model checking, AWS formal methods, Chaos Engineering.
13. [Module 13: Byzantine Fault Tolerance & Open Systems](modules/13-byzantine-fault-tolerance-and-open-systems.md): Byzantine failure model, $3f + 1$ mathematical proof, PBFT 3-phase pre-prepare/prepare/commit, Sybil attack defenses, Nakamoto Proof-of-Work & longest-chain rule, SUNDR fork consistency, CFT vs BFT trade-off matrix.
14. [Module 14: Real-World Systems, Sharding & Capstone](modules/14-distributed-systems-in-practice-and-capstone.md): GFS 64MB chunks & record appends, MapReduce fault tolerance, Dynamo vector clocks & sloppy quorums, Spanner architecture, AWS Aurora 6-way quorum log streaming, Memcached leases, Capstone Multi-Raft Sharded Key-Value Store with Linearizable Handoff.

### Prerequisites

- Solid understanding of data structures, network communication (TCP/UDP, sockets), and concurrency primitives (threads, mutexes, condition variables).
- Ability to read and execute TypeScript code with Node.js 26.
- Familiarity with basic probability and propositional logic.

### Out of Scope

- **Database Engine Page Layouts**: Slotted page internals, B+ Tree page splits on disk, and table vacuuming are owned by `architecture/data-systems` and `technologies/postgres`.
- **Physical Network Routing & Hardware Protocols**: BGP routing convergence, TCP congestion control math (CUBIC/BBR), and physical optics are owned by `architecture/networking`.
- **Operating System Kernel Mechanics**: Linux cgroups, eBPF probes, and physical memory paging are owned by `technologies/containers` (container primitives) and `technologies/observability` (kernel/eBPF observability).

---

## 2. Certifications & Exams

This track covers foundational graduate and undergraduate distributed systems curricula and industry technical interview loops:

| Examination / Program | Vendor / Institution | Target Level / Format | Syllabus Reference |
| --- | --- | --- | --- |
| **MIT 6.5840 (formerly 6.824)** | MIT EECS / CSAIL (Morris, Kaashoek) | Graduate / Upper Undergraduate (Consensus, Paxos, Raft, Fault Tolerance, Sharded KV) | [MIT 6.5840 Distributed Systems](https://pdos.csail.mit.edu/6.824/) |
| **Cambridge CST Part II Distributed Systems** | University of Cambridge Computer Laboratory (Kleppmann) | Undergraduate Tripos Part II (System models, time, replication, consistency, CRDTs) | [Cambridge CST Part II Distributed Systems](https://www.cl.cam.ac.uk/teaching/current/DistSys/) |
| **Principal/Staff Distributed Systems Loop** | Industry Standard (Google Cloud, AWS, Confluent, Cloudflare, Meta) | Staff/Principal System Design & Protocol Correctness Loop | [Distributed Systems Question Bank & Mock Exam](exams/interview.md) |

- **Coverage Matrix**: Complete objective breakdown and weightings in [`exams/README.md`](exams/README.md).
- **Question Bank & Mock Examination**: 76 scenario-based questions and a 90-minute timed mock exam in [`exams/interview.md`](exams/interview.md).

---

## 3. Fast Reference & Terminology

- **Study Path & Mastery Ladder**: Six-stop ordered route, per-module Mastery Ladder, job routes, and ownership boundaries in [`STUDY-PATH.md`](STUDY-PATH.md).
- **Bilingual Index**: English ↔ Czech terminology mapping in [`GLOSSARY.md`](GLOSSARY.md).
- **Operational Cheat Sheet**: Quick lookup of theorems, formulas, quorum intersections, Raft safety invariants, and gotchas in [`CHEATSHEET.md`](CHEATSHEET.md).

---

## 4. Running Tests & Verification

All examples and proofs are hermetic and run without external daemons. The TypeScript baseline lives in [`examples/lib/`](examples/lib/), the Python implementations in [`examples/python/`](examples/python/) (Python 3.15.3 via `uv` + Hypothesis), and the Scala 3 implementations in [`examples/scala/`](examples/scala/) (Scala 3.10.1 + MUnit + `munit-scalacheck`):

```bash
# Install pinned toolchain and run TypeScript, Python, Scala, and TLA-ts suites
mise install
mise exec -- npm test

# Run one language at a time
mise exec -- npm run test:ts
mise exec -- npm run test:py
mise exec -- npm run test:scala
mise exec -- npm run test:tla

# Run strict static type checking (TypeScript, Python mypy, Scala compile)
mise exec -- npm run typecheck

# Verify all Mermaid diagrams
node ../../tools/mermaid-check/check.mjs .
```

Lint and format checks run against the shared root configs plus per-language tools: `npm run lint` and `npm run fmt:check` (`npm run fmt` applies the formatting).
