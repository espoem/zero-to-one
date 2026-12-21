# Module 13 — Probabilistic Data Structures, Caches, and Randomized Algorithms

Modern large-scale systems frequently operate on petabytes of streaming data where deterministic structures require excessive memory. Probabilistic data structures exchange strict determinism for bounded error rates and orders-of-magnitude memory savings. This module explores the mathematical foundations and implementations of Bloom Filters, Count-Min Sketches, HyperLogLog, $O(1)$ LRU/LFU cache topologies, Consistent Hashing algorithms, Reservoir Sampling, Skip Lists, and Network Flow foundations.

---

## 1. Bloom Filters: Zero False Negatives and Error Math

A **Bloom Filter** is a space-efficient probabilistic data structure used to test set membership ($x \in S$).

- **True Negatives**: 100% guarantee. If the filter returns `false`, $x$ is **definitely not** in the set (zero false negatives).
- **False Positives**: Bounded probability $p > 0$. If the filter returns `true`, $x$ is **probably** in the set.

```mermaid
flowchart TD
    subgraph BloomFilter["Bloom Filter Mechanics"]
        Input["Item x"] --> H1["Hash h_1(x) % m"]
        Input --> H2["Hash h_2(x) % m"]
        Input --> HK["Hash h_k(x) % m"]
        H1 --> BitArray["Bit Array of size m (All bits must be 1 for match)"]
        H2 --> BitArray
        HK --> BitArray
    end
```

### Mathematical Derivation of False Positive Rate

For a bit array of size $m$, $n$ inserted items, and $k$ independent uniform hash functions:

1. Probability that a specific bit is _not_ set by a single hash function: $$1 - \frac{1}{m}$$
2. Probability that a bit remains 0 after inserting $n$ elements using $k$ hash functions: $$\left(1 - \frac{1}{m}\right)^{kn} \approx e^{-kn/m}$$
3. Probability that a bit is 1: $$p_{\text{bit}} \approx 1 - e^{-kn/m}$$
4. Probability of a false positive (all $k$ hash probes hit bits that are 1): $$p \approx \left(1 - e^{-kn/m}\right)^k$$

### Optimal Parameters

To minimize false positive probability $p$ for a given $m$ and $n$: $$k_{\text{opt}} = \frac{m}{n} \ln 2 \approx 0.693 \cdot \frac{m}{n}$$ Required bit array size $m$ for desired error rate $p$: $$m = - \frac{n \ln p}{(\ln 2)^2} \approx -1.44 \cdot n \log_2 p$$ For $p = 0.01$ (1% false positive rate), only $\approx 9.6$ bits per element and $k = 7$ hash functions are required!

### Kirsch-Mitzenmacher Optimization

Instead of computing $k$ independent cryptographic hashes, Kirsch and Mitzenmacher (2006) proved that two independent hash functions $h_1(x)$ and $h_2(x)$ simulate $k$ hashes without increasing asymptotic error: $$g_i(x) = \left( h_1(x) + i \cdot h_2(x) \right) \pmod m, \quad \text{for } i = 0, 1, \dots, k-1$$

<!-- algorithm: BLOOM_ADD lib=../examples/lib/probabilistic-and-caches.ts#BloomFilter -->

```text
BLOOM_ADD(B, m, k, x)
1  h1 = HASH1(x); h2 = HASH2(x)
2  for i = 0 to k - 1
3      // invariant: every bit set for prior elements remains 1; indices 0..i-1 for x are now 1
4      idx = ((h1 + i * h2) mod m + m) mod m
5      B[idx] = 1
BLOOM_QUERY(B, m, k, x)
1  h1 = HASH1(x); h2 = HASH2(x)
2  for i = 0 to k - 1
3      // invariant: every earlier probed B[idx] was 1, so a 0 now is a definitive negative while all k bits set means probably present
4      idx = ((h1 + i * h2) mod m + m) mod m
5      if B[idx] == 0  return false
6  return true
```

**Complexity:** $O(k)$ time per `add`/`has` and $m$ bits ($m/8$ bytes) of memory.

**Optimizations:** Kirsch-Mitzenmacher double hashing computes only two hashes instead of $k$ without changing asymptotic false-positive rate, and packing bits into a `Uint8Array` cuts memory $8\times$ versus a boolean array; the trade-off is that standard Bloom filters cannot delete items (clearing a bit introduces false negatives — use a Counting Bloom Filter or Cuckoo Filter for deletion).

**Implementation:** [`probabilistic-and-caches.ts`](../examples/lib/probabilistic-and-caches.ts) (`BloomFilter`). Python: [`BloomFilter`](../examples/python/lib/probabilistic_and_caches.py); Scala: [`BloomFilter`](../examples/scala/lib/ProbabilisticAndCaches.scala).

---

## 2. Count-Min Sketch: Frequency Estimation

The **Count-Min Sketch** estimates the frequencies of events in high-volume data streams using sub-linear space.

```mermaid
flowchart LR
    direction LR
    subgraph CMS["Count-Min Sketch (d x w Matrix)"]
        Row0["Row 0: Hash h_0(x) -> width w"]
        Row1["Row 1: Hash h_1(x) -> width w"]
        RowD["Row d-1: Hash h_{d-1}(x) -> width w"]
    end
    Item["Event x"] --> Row0
    Item --> Row1
    Item --> RowD
```

### Dimensions and Formal Guarantees

For accuracy parameter $\epsilon$ and error probability $\delta$:

- Width $w = \lceil e / \epsilon \rceil \approx \lceil 2.718 / \epsilon \rceil$
- Depth $d = \lceil \ln(1 / \delta) \rceil$
- **Update**: For incoming item $x$, increment `matrix[i][h_i(x)] += 1` for all rows $i = 0 \dots d-1$.
- **Query**: Frequency estimate $\hat{a}_x$ is the minimum value across all $d$ hashed cells: $$\hat{a}_x = \min_{0 \le i < d} \text{matrix}[i][h_i(x)]$$
- **Markov/Chernoff Bound**: $$a_x \le \hat{a}_x \le a_x + \epsilon \|a\|_1 \quad \text{with probability } \ge 1 - \delta$$ The minimum operation guarantees that overestimation from hash collisions is minimized.

---

## 3. HyperLogLog: Cardinality Estimation

**HyperLogLog (HLL)** estimates the number of distinct elements (cardinality) in massive data sets using only $O(\log \log n)$ bits per register.

```mermaid
flowchart TD
    Stream["Input Stream x"] --> Hash["64-bit Uniform Hash h(x)"]
    Hash --> Reg["First b bits select Register j in [0 .. 2^b - 1]"]
    Hash --> Zeroes["Count Leading Zeros p of remaining 64-b bits"]
    Reg --> Max["Register[j] = max(Register[j], p)"]
    Max --> Harmonic["Harmonic Mean across all m = 2^b registers"]
    Harmonic --> Est["Cardinality Estimate with Standard Error 1.04 / sqrt(m)"]
```

### Core Principle: Harmonic Mean

If an event has probability $2^{-k}$, we expect to observe it once every $2^k$ trials. The position of the first `1` bit (leading zeros $+ 1$) in a uniform random hash provides an exponential indicator of cardinality. To prevent outlier distortion from single high-zero hashes, HLL partitions keys across $m = 2^b$ registers and computes the **harmonic mean**: $$E = \alpha_m m^2 \cdot \left( \sum_{j=0}^{m-1} 2^{-M[j]} \right)^{-1}$$ where $\alpha_m$ is a bias-correction constant.

- With $m = 1024$ registers ($1 \text{ KB}$ of memory), HLL achieves standard error $\approx 1.04 / \sqrt{1024} = 3.25\%$ across billions of items!

![Bloom Filter, Count-Min Sketch, and HyperLogLog](../assets/13-bloom-cms-hyperloglog-animated.svg)

_Three-panel probabilistic streaming summary: Bloom Filter $k$-bit probes and collision false-positive overlap (left), Count-Min Sketch $d \times w$ increments with $\min()$ collision rejection (center), and HyperLogLog $\rho$ leading-zero register maximization and harmonic mean estimation (right)._

---

## 4. Cache Eviction Topologies: $O(1)$ LRU and LFU Caches

### 1. LRU (Least Recently Used) Cache

Maintains items ordered by access recency.

- **Data Structure**: Hash Map + Doubly Linked List with dummy `head` and `tail` sentinels.
- **Operations**: `get(key)` moves accessed node to head; `put(key, value)` adds node at head, evicting from tail when capacity is exceeded. Both run in strictly $O(1)$ time.

<!-- algorithm: LRU_CACHE lib=../examples/lib/probabilistic-and-caches.ts#LRUCache -->

```text
LRU_CACHE(C, cap, op, key, val)
1  if op == GET
2      if key not in C.map  return NIL
3      node = C.map[key]; MOVE_TO_HEAD(C.list, node)
4      return node.val
5  // invariant: C.map keys equal C.list nodes in strict MRU-to-LRU order and |C.map| <= cap
6  if key in C.map
7      node = C.map[key]; node.val = val; MOVE_TO_HEAD(C.list, node)
8  else
9      if |C.map| == cap
10         victim = REMOVE_TAIL(C.list); DELETE(C.map, victim.key)
11     node = NODE(key, val); INSERT_HEAD(C.list, node); C.map[key] = node
```

**Complexity:** $\Theta(1)$ worst-case time per `get`/`put` and $\Theta(\text{cap})$ space.

**Optimizations:** Sentinel `head`/`tail` nodes remove empty-list branches on splice and eviction; in JS, native `Map` insertion-order iteration can emulate LRU (`delete` + `set`) with lower object overhead than hand-rolled nodes, though explicit doubly linked lists port cleanly to languages without ordered maps and make eviction explicit.

**Implementation:** [`probabilistic-and-caches.ts`](../examples/lib/probabilistic-and-caches.ts) (`LRUCache`). Python: [`LRUCache`](../examples/python/lib/probabilistic_and_caches.py); Scala: [`LRUCache`](../examples/scala/lib/ProbabilisticAndCaches.scala).

```mermaid
flowchart LR
    direction LR
    Head["Head (Most Recent)"] <--> N1["Node A"] <--> N2["Node B"] <--> N3["Node C"] <--> Tail["Tail (Least Recent)"]
    Map["Hash Map: key -> Node"] -.-> N1
    Map -.-> N2
    Map -.-> N3
```

### 2. LFU (Least Frequently Used) Cache

Maintains items ordered by access frequency; ties broken by LRU.

- **Data Structure**:
  1. `keyMap`: maps `key` $\to$ Node.
  2. `freqMap`: maps `frequency` $\to$ Doubly Linked List of Nodes with that frequency.
  3. `minFreq`: integer pointer tracking the global minimum active frequency.
- **$O(1)$ Frequency Promotion**:
  - When node $N$ with frequency $f$ is accessed: remove $N$ from `freqMap[f]`.
  - If `freqMap[f]` becomes empty and $f == \text{minFreq}$, increment `minFreq = f + 1`.
  - Increment $N.\text{freq}++$ and insert $N$ into `freqMap[f + 1]`.
- **$O(1)$ Eviction**: Evict the tail node of `freqMap[minFreq]`.

![O(1) LRU and LFU Cache Topologies](../assets/13-lru-and-lfu-o1-caches-animated.svg)

_Animated $O(1)$ cache eviction structures: HashMap + Doubly Linked List promoting accessed nodes to `HEAD` and evicting `TAIL` in LRU (left), versus `keyMap` + `freqMap` buckets + `minFreq` pointer promotion and bucket-tail eviction in LFU (right)._

---

## 5. Consistent Hashing Algorithms

In distributed systems, traditional modulo hashing (`hash(key) % N`) reshuffles almost 100% of keys when the node count $N$ changes, triggering catastrophic cache stampedes.

```mermaid
flowchart TD
    subgraph ConsistentHashingTaxonomy["Consistent Hashing Algorithms"]
        Ring["1. Karger Hash Ring: Keys & Nodes mapped to 2^32 ring with virtual nodes"]
        Jump["2. Jump Consistent Hash: O(1) space, O(ln k) time, strictly minimal movement"]
        HRW["3. Rendezvous Hashing (HRW): Highest random weight per node"]
        Ring ~~~ Jump ~~~ HRW
    end
```

### 1. Karger Ring with Virtual Nodes

- Map node identifiers to points on a circular integer space $[0, 2^{32} - 1]$.
- Map keys to points on the same ring; a key belongs to the first node clockwise from its hash.
- **Virtual Nodes (vnodes)**: To prevent non-uniform distribution and load hotspots, each physical node is replicated as $V \approx 100\dots 250$ virtual nodes around the ring.
- When node count changes from $N$ to $N \pm 1$, only $K / N$ keys are relocated on average!

### 2. Jump Consistent Hash (Lamping & Veach, Google 2014)

Computes the target bucket in $O(\ln k)$ time and $O(1)$ memory without storing a ring:

```typescript
export function jumpConsistentHash(key: bigint, numBuckets: number): number {
  let b = -1n;
  let j = 0n;
  while (j < BigInt(numBuckets)) {
    b = j;
    key = (key * 2862933555777941757n + 1n) & 0xffffffffffffffffn;
    j = ((b + 1n) * (1n << 31n)) / ((key >> 33n) + 1n);
  }
  return Number(b);
}
```

---

## 6. Reservoir Sampling and Skip Lists

### Reservoir Sampling (Algorithm R)

Choose $k$ items uniformly at random from a data stream of unknown, massive length $N$:

1. Store the first $k$ items in the reservoir: $R = [s_0, s_1, \dots, s_{k-1}]$.
2. For each subsequent item $s_i$ ($i \ge k$):
   - Pick a random integer $r \in [0, i]$.
   - If $r < k$, replace $R[r] = s_i$.

- **Proof of Uniformity**: At step $N$, the probability that item $i$ is in the reservoir is exactly $k / N$.

<!-- algorithm: RESERVOIR_SAMPLE lib=../examples/lib/probabilistic-and-caches.ts#reservoirSample -->

```text
RESERVOIR_SAMPLE(stream, k)
1  R = first k items of stream
2  for i = k to length(stream) - 1
3      // invariant: R holds k distinct items chosen uniformly from stream[0 : i-1] (each with probability k / i)
4      r = RANDOM_INT(0, i)
5      if r < k
6          R[r] = stream[i]
7  return R
```

**Complexity:** $\Theta(N)$ streaming time in one pass and $\Theta(k)$ auxiliary space.

**Optimizations:** Algorithm L (geometric-skip jumps) replaces $N - k$ per-item RNG draws with $O(k(1 + \log(N/k)))$ RNG calls when sampling small `k` from huge streams; the trade-off is slightly more floating-point math per jump versus Algorithm R's trivial loop.

**Implementation:** [`probabilistic-and-caches.ts`](../examples/lib/probabilistic-and-caches.ts) (`reservoirSample`). Python: [`reservoir_sample`](../examples/python/lib/probabilistic_and_caches.py); Scala: [`reservoirSample`](../examples/scala/lib/ProbabilisticAndCaches.scala).

![Consistent Hashing, Jump Hash, and Reservoir Sampling](../assets/13-consistent-hashing-jump-reservoir-animated.svg)

_Randomized partitioning and stream sampling mechanics: Karger virtual-node ring relocating only $K/N$ keys on node join (left), stateless Jump Consistent Hash leaping buckets in $O(\ln k)$ time (center), and Algorithm R reservoir replacement preserving uniform $k/N$ inclusion probability (right)._

### Skip Lists

A **Skip List** (Pugh, 1990) is a probabilistic alternative to balanced trees (AVL/Red-Black).

- Elements are stored in sorted linked lists across multiple levels $0 \dots L$.
- Level 0 contains all elements.
- Each element is promoted to level $i + 1$ with probability $p = 1/2$.
- Search, insertion, and deletion run in $O(\log n)$ expected time without complex tree rotations!

![Skip List Multi-Level Search](../assets/13-skip-list-multilevel-search-animated.svg)

_Animated Skip List express-lane search for key `42` descending across levels `L3 -> L2 -> L1 -> L0` in $O(\log n)$ expected hops under $p = 1/2$ probabilistic tower promotion._

---

## 7. Network Flow: Ford-Fulkerson, Edmonds-Karp, and Dinic

A **flow network** is a directed graph $G = (V, E)$ where each edge $(u, v)$ has capacity $c(u, v) \ge 0$, a source $s$, and a sink $t$.

- **Capacity Constraint**: $0 \le f(u, v) \le c(u, v)$.
- **Flow Conservation**: $\sum_v f(u, v) = \sum_v f(v, u)$ for all $u \in V \setminus \{s, t\}$.

```mermaid
flowchart LR
    direction LR
    s["Source s"] -->|"f / c"| u["Node u"]
    u -->|"f / c"| t["Sink t"]
```

### The Max-Flow Min-Cut Theorem

The maximum amount of flow passing from source $s$ to sink $t$ equals the minimum capacity among all cuts separating $s$ and $t$.

| Algorithm | Method | Time Complexity |
| --- | --- | --- |
| **Ford-Fulkerson** | Arbitrary augmenting paths via DFS | $O(E \cdot \|f^*\|)$ (can be exponential) |
| **Edmonds-Karp** | Shortest augmenting paths via BFS | $O(V E^2)$ |
| **Dinic's Algorithm** | Layered network BFS + Blocking flow DFS | $O(V^2 E)$ (and $O(E \sqrt{V})$ on unit networks) |

![Edmonds-Karp and Dinic Network Flow](../assets/13-edmonds-karp-and-dinic-flow-animated.svg)

_Residual network flow comparison: Edmonds-Karp BFS shortest augmenting paths with reverse residual cancellation reaching Max-Flow = Min-Cut = `14` (left), versus Dinic's BFS layered level graph and multi-path DFS blocking flow phase (right)._

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Standard Bloom filter saturation collapsing cache hit rates and negative filtering**

- **Naive assumption / failure mode:** Provisioning a fixed Bloom filter bit array `m` for an initial dataset size `n` and continuing to insert keys indefinitely without tracking fill ratio or resizing.
- **Mechanism and observable signal:** Once `n` outgrows design capacity, bit density approaches 100%, so `p = (1 - e^{-kn/m})^k` approaches `1.0`; nearly every negative lookup passes the filter and hits the backing DB/SSTable, causing read amplification spikes while the filter still returns zero false negatives.
- **Production practice and trade-off:** Monitor estimated fill ratio (and empirical false-positive rate via sampling) and rotate into Scalable Bloom Filters (chained filters with geometrically growing `m` and tighter error budgets) or rebuild on compaction, trading modest extra lookup probes for bounded false-positive rates.

**Case 2: Scan pollution thrashing an unprotected LRU cache during batch jobs**

- **Naive assumption / failure mode:** Placing an analytics table scan or one-time backfill directly in front of a hot-set LRU cache without scan resistance or admission filtering.
- **Mechanism and observable signal:** Every single-use key inserts at MRU and pushes frequently accessed working-set entries to LRU for immediate eviction; cache hit ratio collapses abruptly even though total request rate and capacity are unchanged, pushing latency onto the backing store.
- **Production practice and trade-off:** Use frequency-aware admission (W-TinyLFU, 2Q, or SLRU) or bypass the cache for streaming batch reads, trading extra sketch/frequency metadata bytes (Count-Min Sketch + `minFreq` buckets) for resilience against sequential scans.

## Expert and Niche Boundary Cases

- **Bloom filter zero-false-negative invariant broken by deletion or partial bit updates — Trigger:** Clearing bits on delete or setting fewer than `k` bits on insert while `has()` probes all `k` positions. **Observable signal:** An already-added element returns `has(x) === false` (false negative), violating the core contract that negatives are 100% definitive. **Blast radius:** Silent missed keys in LSM SSTable readers, deduplicators, and revocation lists. **Decision/containment rule:** Never clear bits in a standard Bloom filter; keep `add` and `has` bit loops strictly symmetric, and use Counting Bloom or Cuckoo filters when deletion is required. Proof: [`../examples/probabilistic-and-caches.test.ts`](../examples/probabilistic-and-caches.test.ts) › `"Module 13: Probabilistic Data Structures, Caches & Consistent Hashing"` — asserts every added item returns `has(item) === true` across deterministic inputs and 100 random `fast-check` arrays.
- **Consistent hash ring departing-node ghost routing — Trigger:** Removing a physical node from a Karger ring's membership set without deleting all `V` of its virtual-node tokens from the sorted ring array. **Observable signal:** `ring.getNode(key)` continues returning the removed node ID for keys hashing into orphaned vnodes. **Blast radius:** Black-holed cache/shard traffic sent to decommissioned hosts after scale-down events. **Decision/containment rule:** Remove all `V` virtual-node entries atomically with membership updates and verify `getNode` returns `null` when empty or only live members otherwise (bounded check in `examples/tla/13-consistent-hash-ring.tla.ts` checks every key maps only to live members). Proof: [`../examples/probabilistic-and-caches.test.ts`](../examples/probabilistic-and-caches.test.ts) › `"Module 13: Probabilistic Data Structures, Caches & Consistent Hashing"` — removes `node3` and asserts `ring.getNode` no longer returns `node3`.
- **Count-Min Sketch negative updates break the non-underestimation bound — Trigger:** Submitting negative increments (decrements/deletions) into a standard Count-Min Sketch whose query takes `min` across rows. **Observable signal:** Collisions cause uneven row values so subtracting from a shared bucket can drop a counter below the true frequency `a_x`, breaking `estimate(x) >= truth[x]`. **Blast radius:** Under-reported heavy hitters, missed rate-limit abusers, and broken Markov error guarantees. **Decision/containment rule:** Restrict standard CMS strictly to non-negative turnstile/cash-register streams, or switch to Count-Sketch (using median of signed hashes) when deletions are needed. Proof: [`../examples/probabilistic-and-caches.test.ts`](../examples/probabilistic-and-caches.test.ts) › `"Module 13: Probabilistic Data Structures, Caches & Consistent Hashing"` — verifies non-negative increments satisfy `estimate >= actual` for `event_a` (50), `event_b` (20), and `event_c` (5).
- **Jump Consistent Hash arbitrary-node removal limitation — Trigger:** Using `jumpConsistentHash(key, numBuckets)` in a cluster where middle host `node_2` fails rather than shrinking strictly from the highest bucket index `N - 1`. **Observable signal:** Decrementing `numBuckets` from `N` to `N - 1` drops bucket `N - 1` (still healthy) while continuing to route traffic to dead index `2`, unless you compact/re-index buckets (which triggers massive remapping). **Blast radius:** Unroutable shards or full cache cold-start on single-host failure. **Decision/containment rule:** Use Jump Consistent Hash only for numbered immutable shards or append/truncate ranges; use a Karger virtual-node ring or Rendezvous/Maglev hashing when arbitrary hosts join and leave. Proof: non-executable — the test suite checks valid bucket range `[0, numBuckets - 1]` rather than arbitrary middle-node removal; see [§5](#2-jump-consistent-hash-lamping--veach-google-2014).

## Continuity

- **Previous module:** [Module 12: String Algorithms and Pattern Matching](12-string-algorithms-and-pattern-matching.md) completes exact linear string indexing before probabilistic structures and caches.
- **Next module:** [Module 14: Parallel Algorithms, Concurrency Foundations, and Interview Execution](14-parallel-algorithms-concurrency-and-interview-execution.md) examines multicore execution, locks, lock-free structures, and live interview synthesis.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) places Module 13 at stop 13 of the ordered curriculum route (probabilistic sketches, $O(1)$ caches, consistent hashing, and flow).
- **Bounded model checks:** `examples/tla/13-bloom-filter.tla.ts`, `13-consistent-hash-ring.tla.ts`, `13-count-min-sketch.tla.ts`, and `13-lru-cache.tla.ts` bound-check deterministic invariants (paired with seeded-bug mutants under `examples/tla/negative/`).
- **Cross-track ownership:** [data-systems · Module 09 §5: Cache Eviction Policies: LRU, LFU, and Window TinyLFU](../../../architecture/data-systems/modules/09-caching-theory-and-consistency.md#5-cache-eviction-policies-lru-lfu-and-window-tinylfu) owns system-level caching policies; [data-systems · Module 08 §1: Partitioning Strategies: Range, Hash, and Consistent Hashing](../../../architecture/data-systems/modules/08-partitioning-sharding-and-routing.md#1-partitioning-strategies-range-hash-and-consistent-hashing) owns database sharding; [redis · Module 08 §6: Probabilistic structures: Redis realisation](../../../technologies/redis/modules/08-query-engine-json-vectors-and-probabilistic.md#6-probabilistic-structures-redis-realisation) owns Redis Bloom/HLL/CMS commands; [networking · Module 13 §3: Google Maglev Consistent Hashing](../../../architecture/networking/modules/13-load-balancing-cdn-nat.md#3-google-maglev-consistent-hashing) owns L4 load-balancer Maglev lookup tables. This module owns the underlying mathematical bounds and algorithms.

## Interview Drill

<details><summary>1. Why can a standard Bloom Filter never produce false negatives?</summary>

When an item is inserted, all $k$ hash function indices are unconditionally set to 1. If an item was truly inserted, every one of its $k$ hash indices must be 1. Therefore, if any of the $k$ queried bit positions contains a 0, the item could never have been inserted into the filter.
</details>

<details><summary>2. How does an LFU Cache achieve O(1) time complexity for both get and put operations?</summary>

It maintains a map from keys to nodes, and a secondary map from frequencies to doubly linked lists of nodes. A pointer `minFreq` tracks the smallest active frequency. When a node is accessed, it is removed from its current frequency list and added to frequency $+ 1$ in $O(1)$. When evicting, the tail node of `freqMap[minFreq]` is removed in $O(1)$, updating `minFreq` if necessary.
</details>

<details><summary>3. Why are virtual nodes required in Consistent Hash Rings?</summary>

In a standard ring with few physical nodes, random hash placement can leave large gaps on the ring, causing severe load imbalances where one physical node handles a disproportionate volume of keys. Virtual nodes assign dozens or hundreds of distinct ring tokens to each physical server, evenly interleaving their partitions across the ring according to the law of large numbers.
</details>

<details><summary>4. What are the space and time advantages of Jump Consistent Hash over a Karger Hash Ring?</summary>

Jump Consistent Hash requires zero memory ($O(1)$ space) because it does not maintain a ring topology or virtual node lookups in a binary search tree. It calculates the target bucket mathematically in $O(\ln k)$ time with optimal key distribution and minimal reassignment ($1/k$ keys moved when bucket count changes from $k - 1$ to $k$). However, it only supports adding/removing the highest-indexed bucket (no arbitrary node removal).
</details>

<details><summary>5. In Reservoir Sampling, why does each element have an equal probability of k/N of being in the reservoir?</summary>

By induction: For the $N$-th element, it is chosen with probability $k / N$. For any element already in the reservoir, its probability of remaining is: $$\mathbb{P}(\text{kept}) = 1 - \left( \frac{k}{N} \cdot \frac{1}{k} \right) = \frac{N - 1}{N}$$ Multiplying by its induction probability $\frac{k}{N-1}$ yields: $$\frac{k}{N-1} \cdot \frac{N-1}{N} = \frac{k}{N}$$ Thus all elements have identical probability $k / N$.
</details>
