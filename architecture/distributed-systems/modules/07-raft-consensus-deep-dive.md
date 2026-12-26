# Module 07 — The Raft Consensus Algorithm: Rigorous Mechanics and Production Pitfalls

Designed by Diego Ongaro and John Ousterhout at Stanford University in 2014 (_"In Search of an Understandable Consensus Algorithm"_), **Raft** is a consensus algorithm that achieves complete operational equivalence with Multi-Paxos while decomposing consensus into distinct, cleanly separated subproblems: **Leader Election**, **Log Replication**, **Safety Enforcements**, and **Membership Reconfiguration**. Raft is the foundational consensus engine powering the modern cloud infrastructure stack, including **etcd** (Kubernetes), **HashiCorp Consul**, **CockroachDB**, **TiKV**, and **Apache Kafka KRaft**. This module details Raft's state machine, RPC definitions, the five core safety properties, the critical **Figure 8 commit rule**, persistence requirements, and production failure modes.

---

## 1. Raft Roles and State Transition Machine

At any point in time, a Raft server exists in exactly one of three distinct roles:

```mermaid
stateDiagram-v2
    [*] --> Follower
    Follower --> Candidate: Election Timeout expires (No heartbeat from leader)
    Candidate --> Candidate: Split Vote / Timeout expires (Start new election term)
    Candidate --> Leader: Receives votes from a majority of servers
    Candidate --> Follower: Discovers higher term or new legitimate leader
    Leader --> Follower: Discovers server with higher term
```

### The Role Contract

1. **Follower**: Passive. Only responds to incoming RPCs from Candidates and Leaders. If it receives no communication within its randomized election timeout, it assumes the leader is dead and transitions to Candidate.
2. **Candidate**: Increments `currentTerm`, votes for itself, and broadcasts `RequestVote` RPCs to all peers.
3. **Leader**: Handles all client read/write requests, coordinates log replication, sends periodic heartbeats (`AppendEntries` with empty payload) to maintain authority, and advances the system's `commitIndex`.

---

## 2. Raft RPC Specifications

Raft coordinates nodes using exactly two primary Remote Procedure Calls:

### 1. `RequestVote` RPC

Invoked by Candidates during elections:

```typescript
export interface RequestVoteArgs {
  term: number; // Candidate's term
  candidateId: string; // Candidate requesting vote
  lastLogIndex: number; // Index of candidate's last log entry
  lastLogTerm: number; // Term of candidate's last log entry
}

export interface RequestVoteReply {
  term: number; // currentTerm, for candidate to update itself
  voteGranted: boolean; // True means candidate received vote
}
```

#### Receiver Implementation Rules

1. **Term Check**: If `args.term < currentTerm`, return `false`. If `args.term > currentTerm`, update `currentTerm = args.term` and convert to Follower.
2. **Voting Restriction**: Grant vote if and only if:
   - `votedFor` is `null` or matches `args.candidateId`, **AND**
   - Candidate's log is **at least as up-to-date as receiver's log**: $$(lastLogTerm > myLastTerm) \lor (lastLogTerm == myLastTerm \land lastLogIndex \ge myLastIndex)$$

---

### 2. `AppendEntries` RPC

Invoked by Leaders for log replication and heartbeats:

```typescript
export interface LogEntry<T> {
  term: number;
  index: number;
  command: T;
}

export interface AppendEntriesArgs<T> {
  term: number; // Leader's term
  leaderId: string; // So follower can redirect clients
  prevLogIndex: number; // Index of log entry immediately preceding new ones
  prevLogTerm: number; // Term of prevLogIndex entry
  entries: LogEntry<T>[]; // Log entries to store (empty for heartbeat)
  leaderCommit: number; // Leader's commitIndex
}

export interface AppendEntriesReply {
  term: number; // currentTerm, for leader to update itself
  success: boolean; // True if follower contained entry matching prevLogIndex and prevLogTerm
  matchIndex?: number; // Optimization: highest matching index on follower
}
```

#### How far a follower commits

A follower advances `commitIndex` to the smaller of `leaderCommit` and the index of the **last new entry**, which is `prevLogIndex` plus the number of entries in the message. The value never goes back, also when an old message arrives late. The end of its own log is the wrong limit: entries after the last new one were not compared with the leader and may come from an old term. A heartbeat with `prevLogIndex = 1` and `leaderCommit = 2` would then commit a stale entry at index 2. A candidate that gets a message from the leader of its own term becomes a follower.

#### Log Matching Invariant

If two distinct logs contain an entry with the identical index and term, then:

- They store the identical command at that index.
- The logs are **identical in all entries up through that index**!

---

## 3. The Five Core Raft Safety Properties

Ongaro and Ousterhout mathematically proved that Raft guarantees five immutable safety properties under all network delays, partitions, packet duplicates, and reorderings:

```mermaid
flowchart TD
    subgraph RaftSafetyProperties["The Five Core Safety Properties of Raft"]
        direction TD
        P1["1. Election Safety:\nAt most one leader can be elected in a given term."]
        P2["2. Leader Append-Only:\nA leader never overwrites or truncates its own entries; it only appends."]
        P3["3. Log Matching:\nIf two logs contain an entry with same index and term,\nthey are identical in all entries from 1 up to that index."]
        P4["4. Leader Completeness:\nIf a log entry is committed in a given term, that entry will be present\nin the logs of the leaders for all higher-numbered terms."]
        P5["5. State Machine Safety:\nIf a server has applied an entry at index i to its state machine,\nno other server will ever apply a different entry for index i."]
    end
```

---

## 4. The Critical Figure 8 Commit Rule

One of the most subtle edge cases in distributed consensus is documented in **Figure 8** of the Raft paper:

> [!CAUTION]
> **A Raft leader CANNOT commit a log entry from an earlier term simply because it is replicated on a majority of nodes!**

```mermaid
sequenceDiagram
    autonumber
    Note over S1,S5: Scenario: Term 2 entry replicated on S1, S2 (Term 2 crashes)
    Note over S1,S5: In Term 4, S1 becomes leader. S1 replicates Term 2 entry to S3 (Now on S1, S2, S3 = Majority!)
    Note over S1: DANGER: S1 must NOT mark Term 2 entry as committed!
    Note over S1: If S1 crashes, S5 can be elected leader in Term 5 (with votes from S2, S3, S4)
    Note over S5: S5 would OVERWRITE the Term 2 entry on S1, S2, S3!
```

### The Correct Commit Rule

To prevent committed entries from being silently overwritten:

- A leader counts replica confirmations **only for entries originating in its CURRENT term**.
- Once an entry from the leader's current term is confirmed by a majority, it marks that entry as committed.
- By the **Log Matching Property**, committing the current-term entry **indirectly commits all preceding entries from earlier terms**.

---

## 5. Persistence Requirements: The Fsync Mandate

To survive power cuts and crash-restarts without violating Election Safety, a Raft node **must synchronously write three variables to non-volatile storage (`fsync`)** before replying to any RPC:

1. `currentTerm`: The latest term the server has observed.
2. `votedFor`: The candidate identifier that received this server's vote in `currentTerm`.
3. `log[]`: All log entries (index, term, command).

### The Crash-Restart Amnesia Catastrophe

If a server acknowledges a vote and crashes, but reboots without persisting `votedFor`:

- The server wakes up in the same term with `votedFor = null`.
- Another candidate requests a vote in the same term.
- The server grants a **second vote** in the identical term!
- Result: **Two leaders are elected in the same term**, causing divergent, split-brain log commits.

---

## 6. Pre-Vote and Check-Quorum Extensions

### 1. The Pre-Vote Protocol

When a network partition isolates a follower, the isolated node's election timer expires repeatedly. It increments its term ($term = 10 \to 11 \to \dots \to 50$). When the partition heals, the partitioned node reconnects and broadcasts an RPC with $term = 50$, forcing the healthy cluster leader to step down!

- **Solution (Pre-Vote)**: Before incrementing its term, a candidate executes a tentative **Pre-Vote** phase. Peers only grant pre-votes if they have not received heartbeats from a valid leader. The partitioned node cannot obtain a pre-vote majority and cannot disrupt the cluster.

### 2. Check-Quorum

If a leader is partitioned from the majority, it might not receive followers' messages, but followers cannot depose it until their election timers fire.

- **Solution**: The leader periodically checks if it received positive acknowledgments from a majority within an election timeout window. If it has not, it **voluntarily steps down to Follower**, preventing stale reads.

![Raft Election, Figure 8 Commit Rule, and Pre-Vote / Check-Quorum Animation](../assets/07-raft-election-figure8-prevote-animated.svg)

_Step-by-step mechanics:_ (1) `RequestVote` enforces log completeness and requires durable `fsync` of `currentTerm`, `votedFor`, and `log[]` before replying. (2) In Figure 8, committing an earlier-term entry merely by majority count allows a future leader `S5` (with a Term 3 entry) to overwrite it; only committing a current-term entry (Term 4) indirectly commits prior entries via Log Matching. (3) `Pre-Vote` prevents partitioned followers from inflating cluster terms, while `Check-Quorum` forces isolated leaders to step down.

---

<!-- algorithm: RAFT_REQUEST_VOTE lib=../examples/lib/raft.ts#RaftServer -->

```text
RAFT_REQUEST_VOTE(server, candidateId, candTerm, candLastIdx, candLastTerm)
1  // invariant: for each term t, server sets votedFor to at most one candidateId (persisted via fsync before reply)
2  if candTerm > server.currentTerm
3      server.currentTerm <- candTerm; server.state <- FOLLOWER; server.votedFor <- null
4  if candTerm < server.currentTerm then return false
5  myLast <- server.log[length(server.log) - 1]
6  upToDate <- (candLastTerm > myLast.term) or (candLastTerm = myLast.term and candLastIdx >= myLast.index)
7  if (server.votedFor = null or server.votedFor = candidateId) and upToDate
8      server.votedFor <- candidateId
9      PERSIST(server.currentTerm, server.votedFor, server.log)
10     return true
11 return false
```

Because each server grants at most one vote per term (persisted durably before replying) and any two majorities overlap, at most one candidate can win a majority in any term (Election Safety). The `upToDate` comparison guarantees that any candidate missing a committed entry is rejected by the overlapping voter holding that entry (Leader Completeness). Time and space complexity per RPC are $O(1)$ plus durable WAL sync latency for `currentTerm` and `votedFor`.

**Optimizations:** Batching disk writes with group commit amortizes `fsync` cost across concurrent `AppendEntries` and metadata updates without relaxing durability before reply. Adding a non-persisted `Pre-Vote` round avoids unnecessary term bumps and `fsync` traffic from partitioned followers, trading one extra RTT on genuine leader elections.

Runnable implementations: TypeScript [`RaftServer`](../examples/lib/raft.ts), Python [`RaftServer`](../examples/python/lib/raft.py), Scala [`RaftServer`](../examples/scala/lib/Raft.scala).

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Buffered Page-Cache Writes Causing Double-Voting on Power Loss**

- **Naive assumption / failure mode:** A Raft implementation persists `votedFor` and `currentTerm` with a plain `write()` syscall without `fsync()`, assuming OS kernel buffering is durable enough across process restarts.
- **Mechanism and observable signal:** After voting for Candidate A in term `T` and replying `voteGranted = true`, the node crashes before the dirty page hits disk; upon reboot it reloads `votedFor = null` in term `T`, votes for Candidate B, and enables two leaders in term `T` (observable as conflicting log entries at the same index and term across replicas).
- **Production practice and trade-off:** Always `fsync()` `currentTerm`, `votedFor`, and appended `log[]` entries (and the parent directory on file creation) before transmitting RPC replies; this sacrifices raw single-RPC latency (mitigated by group commit and NVMe WAL) to guarantee Election Safety across power loss.

**Case 2: Single-Server Reconfiguration Without Joint Consensus Under Partition**

- **Naive assumption / failure mode:** Operators swap a Raft group directly from `{N1, N2, N3}` to `{N1, N2, N4}` by pushing the new list without stepping through joint consensus $C_{\text{old,new}}$ or single-server delta checks.
- **Mechanism and observable signal:** While `N1` switches to `C_new` and `N3` remains on `C_old`, a partition isolating `{N1, N4}` from `{N2, N3}` gives both sides independent $2/3$ majorities in their respective configurations, electing two leaders in the same term and diverging committed state.
- **Production practice and trade-off:** Use two-phase Joint Consensus ($C_{\text{old,new}}$) or Ongaro's single-server-at-a-time rule with non-voting Learner catch-up before promoting a node to voter; this temporarily pauses commits if either configuration loses majority during transition, avoiding irrevocable split-brain.

## Expert and Niche Boundary Cases

- **Higher-term stale candidate rejected despite term advancement — Trigger:** A partitioned node increments `currentTerm` repeatedly to `3` with stale log `(index=2, term=1)` and sends `RequestVote` to a healthy node with `(index=5, term=2)`. **Observable signal:** Receiver updates its term and steps down if Pre-Vote is disabled, yet returns `voteGranted = false` because `candidateLastTerm (1) < myLastTerm (2)`. **Blast radius:** Without Pre-Vote, healthy leadership is needlessly disrupted (availability blip) even though Leader Completeness remains intact. **Decision/containment rule:** Enable Pre-Vote so partitioned followers never bump cluster terms unless a majority confirms leader timeout, and keep the strict `(lastLogTerm, lastLogIndex)` restriction. Proof: [`../examples/raft.test.ts`](../examples/raft.test.ts) › `"Voting restriction prevents stale nodes from winning elections"` — asserts a term-3 candidate with log `(index=2, term=1)` is rejected by a node holding `(index=5, term=2)`.
- **Election Safety blocks split-vote candidate in the same term — Trigger:** Two candidates (`0` and `2`) compete for votes from `0` and `1` in term `1` after node `0` has already won node `1`'s vote and become leader. **Observable signal:** Both `0` and `1` return `false` to candidate `2`'s `RequestVote` in term `1`, keeping `leaders.length === 1`. **Blast radius:** Any omission of the `votedFor` check permits two concurrent leaders in the same term and splits the log. **Decision/containment rule:** Enforce one durable vote per term and randomize election timeouts to resolve split votes swiftly. Proof: [`../examples/raft.test.ts`](../examples/raft.test.ts) › `"Election Safety: At most one leader can be elected in a given term"` — asserts both `0` and `1` reject node `2` in term `1` leaving exactly 1 leader (companion bounded spec `07-raft-election-safety.tla.ts` checks 3-node Election Safety across terms `1..2`).
- **Figure 8 prior-term majority overwrite after leader crash — Trigger:** Leader `S1` replicates an entry from earlier term `2` onto a majority `{S1, S2, S3}` in term `4`, marks it committed by replica count alone, and crashes before replicating a term-4 entry. **Observable signal:** Candidate `S5` (holding term `3` at that index) wins votes from `{S2, S3, S4}` and overwrites the allegedly committed term-2 entry. **Blast radius:** Irrevocable loss of acknowledged writes and State Machine Safety violation. **Decision/containment rule:** Commit prior-term entries exclusively indirectly by replicating and committing an entry from `currentTerm` (such as a no-op entry immediately upon election). Proof: non-executable — the local Raft unit harness tests Election Safety, Log Matching, and voting restrictions without simulating the 5-node Figure 8 crash sequence; see [§4](#4-the-critical-figure-8-commit-rule).

## Continuity

- **Previous module:** [Module 06: Consensus Foundations, Paxos & ZAB](06-consensus-foundations-and-paxos.md) introduces the general Paxos and ZAB equivalence foundations behind Raft.
- **Next module:** [Module 08: Distributed Coordination & Locks](08-distributed-coordination-and-locks.md) builds lease, fencing, barrier, and fair lock-queue primitives on top of Raft/ZAB engines like etcd and ZooKeeper.
- **Study path:** Stop 4 of 6 (Consensus & Coordination) in [STUDY-PATH.md](../STUDY-PATH.md#1-ordered-route-six-stops-from-impossibility-to-global-consensus).
- **Cross-track ownership:** [system-design · Module 18 §3: Producer Flow, Replication, ISR, and KIP-101 Leader Epoch Safety](../../system-design/modules/18-distributed-message-queue.md#3-producer-flow-replication-isr-and-kip-101-leader-epoch-safety) covers Kafka broker epoch mechanics; this track owns Raft's core Election Safety, Log Matching, Figure 8, and Pre-Vote invariants.
- **Cross-track ownership:** [system-design · Module 24 §5: Multi-Raft Sharded Event Sourcing, Push-Based Reverse Proxy CQRS, and End-to-End Lifecycle](../../system-design/modules/24-digital-wallet.md#5-multi-raft-sharded-event-sourcing-push-based-reverse-proxy-cqrs-and-end-to-end-lifecycle) applies Multi-Raft to ledgers; this track owns single-group Raft correctness and persistence rules.

## Interview Drill

<details><summary>1. In Raft, why must election timeouts be randomized (e.g. between 150ms and 300ms)?</summary>

If all nodes shared a deterministic timeout (e.g. exactly 200ms), when the leader crashes, all followers would become candidates simultaneously. They would vote for themselves and broadcast `RequestVote` RPCs at the identical millisecond, resulting in a **Split Vote** where no candidate obtains a majority. Randomizing timeouts across a range ensures that one follower's timer will fire substantially earlier than the others, allowing it to collect votes and establish leadership before peers begin competing.
</details>

<details><summary>2. Why does the RequestVote RPC reject a candidate whose log is shorter or has an older term than the receiver's log?</summary>

This enforces the **Leader Completeness** safety property: any server that wins an election must already contain all committed log entries from all previous terms. Because committing an entry requires a majority quorum, and electing a leader requires a majority quorum, the two quorums must overlap by at least one node. The voting restriction ensures that this overlapping node will vote NO if the candidate's log lacks the committed entry.
</details>

<details><summary>3. Why can a Raft leader never commit an entry from an earlier term by counting replicas?</summary>

As shown in Figure 8 of the Raft paper, an entry from a previous term that reaches a majority might still be overwritten by a future leader if the current leader crashes before committing an entry from its own term. The leader cannot distinguish whether the older entry was genuinely committed or merely replicated before an uncommitted leader crashed. Only when a leader commits an entry from its _current_ term can it be mathematically certain that no future leader could possibly be elected without that entry.
</details>

<details><summary>4. What happens if a Raft follower receives an AppendEntries request with prevLogIndex and prevLogTerm that do not match its local log?</summary>

The follower rejects the request (`success: false`). This triggers the leader's recovery mechanism: the leader decrements `nextIndex` for that follower and re-sends `AppendEntries` with an earlier `prevLogIndex`. This process repeats until a matching index is located. Once a match is found, the follower overwrites any conflicting subsequent entries and appends the leader's new entries, restoring the **Log Matching Invariant**.
</details>

<details><summary>5. How does the Pre-Vote extension prevent an isolated node from disrupting a healthy cluster upon reconnection?</summary>

An isolated node that cannot communicate with the leader repeatedly times out and increments its `currentTerm`. Without Pre-Vote, reconnecting this node forces all healthy nodes (including the leader) to update their term and step down. With Pre-Vote, the isolated node enters a non-disruptive trial phase without incrementing its actual term. Because the healthy majority is receiving heartbeats from the legitimate leader, they reject the pre-vote. The partitioned node remains blocked from advancing its term, protecting the active leader from disruption.
</details>
