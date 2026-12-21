# Module 03 — Hashing, Hash Tables & Collision Resolution

The dictionary problem addresses maintaining a dynamic set of key-value pairs supporting $O(1)$ average-time `insert`, `search`, and `delete`. While balanced binary search trees achieve $O(\log n)$ worst-case bounds by comparing keys, hash tables bypass the comparison lower bound by calculating memory addresses directly from keys via hash functions.

---

## 1. Mathematical Principles of Hash Functions

A hash function $h: \mathcal{U} \to \{0, 1, \dots, m - 1\}$ maps an enormous universe of possible keys $\mathcal{U}$ into a finite table of $m$ slots.

```mermaid
flowchart LR
    direction LR
    subgraph Universe["Universe of Keys (U)"]
        K1["Key: 'alice'"]
        K2["Key: 'bob'"]
        K3["Key: 'charlie'"]
        K4["Key: 'david'"]
    end

    HashFunc["Hash Function h(k)"]

    subgraph Table["Bucket Array T[0 ... m-1]"]
        B0["T[0]: Empty"]
        B1["T[1]: ('alice', 100)"]
        B2["T[2]: ('bob', 200) & ('david', 400) -> COLLISION"]
        B3["T[3]: ('charlie', 300)"]
    end

    Universe --> HashFunc
    HashFunc --> Table
```

### The Pigeonhole Principle & Collisions

Because $|\mathcal{U}| \gg m$, the **Pigeonhole Principle** guarantees that collisions ($\exists k_1 \neq k_2$ such that $h(k_1) = h(k_2)$) are mathematically inevitable. A secure and efficient hash table requires:

1. **Uniformity (Simple Uniform Hashing Assumption)**: Any given key is equally likely to hash into any of the $m$ slots, independently of where any other key has hashed.
2. **Avalanche Effect**: Flipping a single bit in the key should flip each output bit with 50% probability, preventing correlated clustering.
3. **Deterministic Evaluation**: $h(k)$ must evaluate in $O(\text{key-length})$ time and return identical outputs for identical keys.

---

## 2. Collision Resolution: Chaining vs Open Addressing

When two keys hash to the identical bucket index $h(k)$, the table must resolve the collision.

```mermaid
flowchart TD
    subgraph Strategies["Collision Resolution Strategies"]
        SC["1. Separate Chaining: Buckets hold linked lists or small arrays"]
        OA["2. Open Addressing: All elements reside in table array slots"]
    end

    subgraph OpenAddressing["Open Addressing Probing Sequences"]
        LP["Linear Probing: h(k, i) = (h'(k) + i) mod m"]
        QP["Quadratic Probing: h(k, i) = (h'(k) + c1*i + c2*i^2) mod m"]
        DH["Double Hashing: h(k, i) = (h'(k) + i * h''(k)) mod m"]
        RH["Robin Hood Hashing: Steal from the rich (swap if DIB_probe > DIB_curr)"]
    end

    OA --> LP
    OA --> QP
    OA --> DH
    OA --> RH
```

### 1. Separate Chaining

Each slot $T[j]$ contains a pointer to a linked list (or dynamic array) of all entries hashing to $j$.

- **Load Factor**: $\alpha = \frac{n}{m}$ where $n$ is the number of stored keys and $m$ is the number of buckets. In separate chaining, $\alpha$ can exceed $1.0$.
- **Expected Search Time**: Under simple uniform hashing, an unsuccessful search takes $\Theta(1 + \alpha)$ time. A successful search takes $\Theta(1 + \alpha / 2)$ time.
- **Worst-Case**: If all $n$ keys hash to the same bucket, lookup degrades to $O(n)$. (Modern Java `HashMap` mitigates this by converting chains longer than 8 elements into balanced Red-Black trees, bounding worst-case lookup to $O(\log n)$).

### 2. Open Addressing

All key-value pairs are stored directly in the table array itself ($m \ge n \implies \alpha \le 1$). If slot $h(k)$ is occupied, the table systematically probes alternate slots until an empty cell is found.

#### A. Linear Probing: $h(k, i) = (h'(k) + i) \pmod m$

- Advantage: Exceptional CPU cache locality because consecutive array slots are probed sequentially.
- **Primary Clustering Pitfall**: As the table fills, contiguous occupied blocks grow longer. Any key hashing into a cluster increases the cluster size, leading to severe performance degradation as $\alpha \to 1$.

#### B. Quadratic Probing: $h(k, i) = (h'(k) + c_1 i + c_2 i^2) \pmod m$

- Eliminates primary clustering by jumping quadratically, but creates **Secondary Clustering** (keys with the same initial hash follow the identical probe path).

#### C. Double Hashing: $h(k, i) = (h_1(k) + i \cdot h_2(k)) \pmod m$

- The step size depends on a second hash function $h_2(k)$ (which must be relatively prime to $m$, guaranteed if $m$ is prime and $1 \le h_2(k) < m$).
- Produces $\Theta(m^2)$ distinct probe sequences, closely approximating ideal uniform hashing.

![Hash Table Collision Resolution: Separate Chaining vs Open Addressing Probing](../assets/03-hashing-chaining-vs-open-addressing-animated.svg)

_Animated lookup and insertion paths contrasting Separate Chaining ($\Theta(1 + \alpha)$) against Open Addressing probes: Linear Probing (primary clustering and tombstone necessity), Quadratic Probing (secondary clustering), and Double Hashing ($\Theta(m^2)$ distinct probe sequences)._

#### D. Robin Hood Hashing

Robin Hood hashing is an open addressing variant that minimizes the variance of probe sequence lengths:

- Each slot stores its **Distance to Initial Bucket (DIB)**: $\text{DIB} = (\text{curr-slot} - h(k) + m) \pmod m$.
- During insertion, if the incoming element has a larger DIB than the element currently occupying the slot ($\text{DIB}_{\text{new}} > \text{DIB}_{\text{existing}}$), the incoming element **steals the slot** ("robs the rich to give to the poor"), and the displaced element continues probing.
- **Result**: Guarantees very low maximum probe lengths, making search failures exit early as soon as $\text{DIB}_{\text{probe}} < \text{DIB}_{\text{slot}}$.

<!-- algorithm: ROBIN_HOOD_HASH_TABLE lib=../examples/lib/hashing-and-hash-tables.ts#RobinHoodHashTable -->

```text
ROBIN_HOOD_HASH_TABLE(T, k, v)
1  if T.size >= T.cap * 0.75
2      REHASH(T, 2 * T.cap)
3  slot = HASH(k) mod T.cap
4  curKey = k; curVal = v; curDib = 0
5  // invariant: every occupant displaced ahead of its home bucket has DIB >= curDib when left behind
6  while T[slot] != NIL
7      if T[slot].key == curKey
8          T[slot].val = curVal
9          return
10     if T[slot].dib < curDib
11         SWAP((curKey, curVal, curDib), T[slot])
12     slot = (slot + 1) mod T.cap
13     curDib = curDib + 1
14 T[slot] = (curKey, curVal, curDib)
15 T.size = T.size + 1
```

**Complexity:** $O(1)$ expected insert/lookup/delete at bounded load factor $\alpha \le 0.75$, $O(n)$ worst case on resize or hash collision flood, and $O(m)$ table space.

**Optimizations:** Swapping on `T[slot].dib < curDib` caps probe-length variance so lookups stop early once `probeDib > T[slot].dib`; backward-shift deletion eliminates tombstones at the cost of shifting subsequent displaced entries until an empty slot or `dib == 0` is reached.

**Implementation:** [`hashing-and-hash-tables.ts`](../examples/lib/hashing-and-hash-tables.ts) (`RobinHoodHashTable`). Python: [`RobinHoodHashTable`](../examples/python/lib/hashing_and_hash_tables.py); Scala: [`RobinHoodHashTable`](../examples/scala/lib/HashingAndHashTables.scala).

![Robin Hood Hashing: Distance-to-Initial-Bucket (DIB) Swap & Early-Exit Lookup](../assets/03-robin-hood-hashing-animated.svg)

Animated Robin Hood hashing trace showing $\text{DIB}$ calculation, stealing slot 4 from a lower-$\text{DIB}$ occupant during insertion, and early-exit termination of an unsuccessful search once $\text{DIB}_{\text{probe}} > \text{DIB}_{\text{slot}}$.

---

## 3. Universal Hashing & Hash Flooding (DoS) Defenses

If an adversary knows an application's hash function $h(k)$, they can generate $n$ distinct keys that all produce the identical hash ($h(k_1) = h(k_2) = \dots = h(k_n)$). Inserting these keys into an HTTP request body degrades a web server's hash table from $O(1)$ to $O(n^2)$, consuming 100% CPU and causing a Denial of Service (**Hash Flooding DoS**).

### Universal Hashing

A collection of hash functions $\mathcal{H}$ from $\mathcal{U} \to \{0, \dots, m-1\}$ is **universal** if for any distinct pair of keys $x \neq y$: $$\Pr_{h \in \mathcal{H}}[h(x) = h(y)] \le \frac{1}{m}$$

#### Carter-Wegman Universal Construction

Choose a prime $p > |\mathcal{U}|$. Define: $$h_{a,b}(k) = ((a \cdot k + b) \bmod p) \bmod m, \quad a \in \{1, 2, \dots, p-1\}, \ b \in \{0, 1, \dots, p-1\}$$ Selecting $a$ and $b$ uniformly at random at application startup guarantees that no static malicious input can force worst-case behavior across server restarts. In production web engines, algorithms like **SipHash-1-3 / SipHash-2-4** provide cryptographically keyed universal hashing.

---

## 4. JavaScript `Map` & `Set` Internals

JavaScript's native `Map` and `Set` specifications (ECMA-262) have explicit semantics that distinguish them from standard C++ `std::unordered_map`:

1. **`SameValueZero` Equality**:
   - `NaN === NaN` is treated as **true** (unlike IEEE 754 float comparison where `NaN !== NaN`).
   - `+0` and `-0` are considered identical keys.
2. **Deterministic Insertion-Order Iteration**:
   - Iterating over `map.keys()` or `map.entries()` is strictly guaranteed to yield keys in their exact insertion order.
   - V8 achieves this using a **Deterministic Hash Table**: an array of bucket headers pointing into an index in a secondary contiguous entry store. Deletions mark entries with a tombstone; rehash operations compact the entry store while preserving original insertion order.
3. **Object Key Identity**:
   - Objects used as Map keys are compared by **heap pointer reference**, never by deep structural equality (`{ id: 1 } !== { id: 1 }`).

---

## 5. The Rabin-Karp Rolling Hash Algorithm

The **Rabin-Karp** string matching algorithm treats a string $S$ as a base-$B$ polynomial evaluated modulo a large prime $M$: $$H(S[0 \dots k-1]) = \left( \sum_{i=0}^{k-1} S[i] \cdot B^{k - 1 - i} \right) \pmod M$$

```mermaid
flowchart LR
    subgraph Window1["Window 1: 'abc'"]
        W1["H('abc') = (a*B^2 + b*B + c) mod M"]
    end
    subgraph Shift["Rolling Transition in O(1)"]
        S["Subtract high term: - a*B^2\nMultiply base: * B\nAdd incoming char: + d"]
    end
    subgraph Window2["Window 2: 'bcd'"]
        W2["H('bcd') = (b*B^2 + c*B + d) mod M"]
    end

    Window1 --> Shift --> Window2
```

### The $O(1)$ Rolling Update Formula

When sliding a window of length $k$ from $S[i \dots i+k-1]$ to $S[i+1 \dots i+k]$: $$H_{\text{new}} = \left( \left( H_{\text{old}} - S[i] \cdot B^{k-1} \right) \cdot B + S[i+k] \right) \pmod M$$ By precomputing $B^{k-1} \pmod M$, rolling the hash window takes $O(1)$ arithmetic operations, enabling average-case $O(n + m)$ substring search.

<!-- algorithm: RABIN_KARP_SEARCH lib=../examples/lib/hashing-and-hash-tables.ts#rabinKarpSearch -->

```text
RABIN_KARP_SEARCH(T, P, B, M)
1  n = length(T); m = length(P)
2  if m == 0 or m > n  return []
3  hPow = B^(m - 1) mod M
4  pHash = 0; wHash = 0; matches = []
5  for j = 0 to m - 1
6      pHash = (pHash * B + P[j]) mod M
7      wHash = (wHash * B + T[j]) mod M
8  for i = 0 to n - m
9      // invariant: wHash equals the polynomial hash of T[i : i + m - 1] mod M
10     if wHash == pHash and T[i : i + m - 1] == P
11         APPEND(matches, i)
12     if i < n - m
13         wHash = ((wHash - T[i] * hPow) * B + T[i + m]) mod M
14         if wHash < 0  wHash = wHash + M
15 return matches
```

**Complexity:** $O(n + m)$ expected time, $O(n \cdot m)$ worst case under adversarial collisions, and $O(1)$ auxiliary space excluding output.

**Optimizations:** Precomputing `hPow = B^(m - 1) mod M` updates the window hash in $O(1)$, and choosing a Mersenne prime $M_{31} = 2^{31} - 1$ or double hashing lowers collision rates; exact character verification after hash equality remains mandatory to prevent spurious matches (Las Vegas correctness).

**Implementation:** [`hashing-and-hash-tables.ts`](../examples/lib/hashing-and-hash-tables.ts) (`rabinKarpSearch`). Python: [`rabin_karp_search`](../examples/python/lib/hashing_and_hash_tables.py); Scala: [`rabinKarpSearch`](../examples/scala/lib/HashingAndHashTables.scala).

![Carter-Wegman Universal Hashing & Rabin-Karp O(1) Rolling Hash (M_31)](../assets/03-universal-and-rabin-karp-rolling-hash-animated.svg)

Animated overview of Carter-Wegman universal hashing against Hash-Flooding DoS paired with Rabin-Karp's $O(1)$ sliding-window update and division-free Mersenne prime $M_{31} = 2^{31} - 1$ reduction.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Public HTTP parameters exposing unkeyed hash tables to HashDoS amplification**

- **Naive assumption / failure mode:** Using a fixed deterministic string hash (such as unkeyed FNV-1a or polynomial rolling hash) for externally supplied JSON keys or query parameters.
- **Mechanism and observable signal:** An attacker sends crafted keys sharing the same bucket modulo $m$, turning $n$ insertions into $\Theta(n^2)$ chain/probe walks; CPU pins at 100% on a single event-loop thread while request queue depth and p99 latency spike on modest payload byte counts.
- **Production practice and trade-off:** Key the hash function with a per-process CSPRNG secret (SipHash-1-3/2-4 or Carter-Wegman random coefficients) and cap parameter/key counts at ingress, trading a few extra CPU cycles per short-key hash for collision resistance against static adversaries.

**Case 2: Missing backward-shift deletion silently hiding displaced Robin Hood entries**

- **Naive assumption / failure mode:** Deleting an entry in a Robin Hood open-addressing table by setting `table[slot] = undefined` instead of shifting displaced neighbors backward (or placing a tombstone).
- **Mechanism and observable signal:** Because lookup exits early on empty slots or when `probeDib > entry.dib`, clearing a slot breaks the probe chain for every key displaced past it; `has(k)` and `get(k)` suddenly return `false`/`undefined` for keys that were never deleted while `size` still counts them.
- **Production practice and trade-off:** Perform backward-shift deletion until hitting an empty slot or `dib === 0` (keeping probe chains tombstone-free and preserving early-exit lookup), trading $O(\text{cluster})$ writes on delete for steady lookup speed without tombstone accumulation.

## Expert and Niche Boundary Cases

- **Backward-shift deletion chain integrity across resize boundaries — Trigger:** Interleaving `set`, overwrite, `delete`, and automatic load-factor resize in a Robin Hood table when keys collide and steal slots. **Observable signal:** Lookup misses live entries or `size` drifts away from reachable keys after a deleted slot leaves a gap or stale DIB. **Blast radius:** Silent cache/dictionary data loss and violated `has(k)` / `get(k)` consistency. **Decision/containment rule:** Backward-shift occupants with `dib > 0` left by one slot on every delete and recompute DIBs cleanly from zero during rehash. Proof: [`../examples/hashing-and-hash-tables.test.ts`](../examples/hashing-and-hash-tables.test.ts) › `"Robin Hood hash table correctly sets, retrieves, and backward-shift deletes keys"` — inserts four keys, overwrites `banana`, deletes `banana`, and asserts `apple`, `cherry`, and `date` remain retrievable while `banana` is absent.
- **Negative modulo remainder in rolling-hash updates — Trigger:** Subtracting the outgoing high-order term `T[i] * B^(m-1) mod M` in JavaScript without adding `M` back when the difference goes negative. **Observable signal:** Negative `wHash` diverges from the freshly computed `pHash` (`0 <= pHash < M`), silently missing valid matches even when substrings are identical. **Blast radius:** False negatives across Rabin-Karp substring search and content-defined chunking boundaries. **Decision/containment rule:** Normalize with `((x % M) + M) % M` (or add `M` when `< 0`) and cross-check randomized strings against a naive `indexOf` oracle. Proof: [`../examples/hashing-and-hash-tables.test.ts`](../examples/hashing-and-hash-tables.test.ts) › `"property test: Rabin-Karp matches naive string search across arbitrary strings"` — compares `rabinKarpSearch` against `String.prototype.indexOf` across 150 arbitrary string pairs including Unicode code units.
- **Structural object-key lookup in JavaScript `Map` — Trigger:** Storing `{ id: 1 }` as a `Map` key and querying `map.get({ id: 1 })` expecting value equality rather than reference identity. **Observable signal:** `map.has` returns `false` and repeated inserts grow `map.size` monotonically with visually identical keys. **Blast radius:** Unbounded cache growth, 0% hit ratios, and memory leaks on composite-key caches. **Decision/containment rule:** Encode composite keys as canonical primitives (strings or packed integers) before inserting into `Map`/`Set`. Proof: non-executable — the executable test suite covers `RobinHoodHashTable` and `rabinKarpSearch` rather than JS `Map` reference identity; see [§4](#4-javascript-map--set-internals).

## Continuity

- **Previous module:** [Module 02: Linear Data Structures & Memory Layout](02-linear-structures-and-memory-layout.md) covers contiguous backing stores, cache lines, and bitwise operations underpinning open-addressing probes.
- **Next module:** [Module 04: Sorting, Selection & Search Invariants](04-sorting-selection-and-search-invariants.md) transitions from $O(1)$ expected hashing to $\Omega(n \log n)$ comparison bounds, hybrid sorts, and monotone binary search.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) places Module 03 at stop 3 of the ordered curriculum route (associative lookup and rolling hashes).
- **Bounded model check:** `examples/tla/03-robin-hood-hash-table.tla.ts` checks `RobinHoodHashTable` (`lookupMatchesModel`) with initial capacity 2, 3 keys, and 4 operations (paired with `negative/03-robin-hood-hash-table-violates-invariant.tla.ts`).
- **Cross-track ownership:** [javascript · Module 13 §7: A quick reference of other language-level traps](../../../languages/javascript/modules/13-correctness-security-pitfalls.md#7-a-quick-reference-of-other-language-level-traps) covers JS `Map`/`Set` and object-key language traps; this track owns hashing theory, Robin Hood probing, and rolling hashes.

## Interview Drill

<details><summary>1. In open addressing, why cannot an element simply be deleted by clearing the slot to null?</summary>

In open addressing, if slot $i$ is cleared to `null`, any subsequent search for a key that collided with the deleted element and probed past slot $i$ will terminate prematurely upon seeing `null`, falsely concluding that the key is not in the table. To fix this, deletion must write a special sentinel marker called a **Tombstone** (or `DELETED` flag).

- Search operations treat tombstones as occupied cells and continue probing.
- Insert operations treat tombstones as reusable empty cells.
- Rehashing compacts the table and removes all tombstones.

</details>

<details><summary>2. Why is the prime number 2^31 - 1 (Mersenne prime M31) widely favored in rolling hash implementations?</summary>

$2^{31} - 1$ ($2,147,483,647$) is a prime number that allows fast modular reduction without slow hardware integer division: Because $2^{31} \equiv 1 \pmod{2^{31} - 1}$, any 62-bit integer $X$ can be reduced modulo $2^{31} - 1$ using bit shifts and addition: $$X = (X \gg 31) + (X \ \& \ (2^{31} - 1))$$ If the result $\ge 2^{31} - 1$, subtract $2^{31} - 1$ once. This replaces expensive 64-bit division instructions with fast bitwise operations.
</details>

<details><summary>3. What is Robin Hood hashing, and how does it improve lookup performance over standard linear probing?</summary>

Robin Hood hashing is an open addressing collision resolution technique where elements track their Distance to Initial Bucket (DIB). During insertion, if the incoming element has a larger DIB than the current occupant of a slot, the incoming element takes the slot and displaces the occupant to probe further. This equalizes probe lengths across all elements and dramatically reduces the variance of probe sequences. Crucially, it enables unsuccessful searches to terminate early: as soon as the search probe's current distance exceeds the stored element's DIB, the search halts and returns "not found" without scanning the rest of the cluster.
</details>

<details><summary>4. Why does JavaScript's Map use SameValueZero equality instead of strict ===?</summary>

Under strict equality `===`, `NaN === NaN` evaluates to `false`. If a hash map used `===`, a key stored as `NaN` could never be retrieved (`map.get(NaN)` would return `undefined`). `SameValueZero` specifies that `NaN` is identical to `NaN`, allowing `map.set(NaN, "value")` and `map.get(NaN)` to work intuitively, while treating `+0` and `-0` as identical keys (unlike `SameValue` / `Object.is()`, which distinguishes `+0` from `-0`).
</details>

<details><summary>5. What is the difference between primary clustering and secondary clustering?</summary>

- **Primary Clustering** occurs in Linear Probing: long contiguous blocks of occupied slots form. Any key whose initial hash lands anywhere within the block or immediately adjacent to it will extend the block by 1, accelerating cluster growth and degrading performance to $O(n)$.
- **Secondary Clustering** occurs in Quadratic Probing: while keys do not form contiguous physical blocks, any two keys that share the same initial hash ($h(k_1) = h(k_2)$) will trace the exact same probe sequence through the table. Double hashing eliminates secondary clustering by using a second hash function to determine step size.

</details>
