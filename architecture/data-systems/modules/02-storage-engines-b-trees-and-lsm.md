# Module 02: Storage Engines: Slotted Pages, B-Trees, and LSM-Trees

At the lowest architectural tier of a database system sits the **storage engine**—the component responsible for persisting, indexing, and retrieving records from physical non-volatile storage media (HDDs, NVMe SSDs, and persistent memory). Storage engine design is fundamentally shaped by hardware trade-offs: sequential disk I/O provides orders-of-magnitude higher bandwidth than random I/O, flash memory requires coarse-grained block erasures before rewriting, and memory hierarchies exhibit sharp latency cliffs from L1 cache (1 ns) to DRAM (100 ns) to NVMe flash (10–100 μs).

---

## 1. Physical Page Organization: The Slotted-Page Architecture

Modern page-based storage engines divide disk files into fixed-size blocks called **pages** (typically 4KB in operating systems, 8KB in PostgreSQL, or 16KB in MySQL InnoDB). Because relational and document records contain variable-length attributes (e.g. `VARCHAR`, `TEXT`, `JSONB`), pages cannot simply store fixed-size array slots. Instead, database engines utilize the canonical **slotted-page architecture**.

```mermaid
graph TD
    subgraph SlottedPageAnatomy["Slotted Page Anatomy (8KB Page)"]
        Header["Page Header: LSN, Checksum, Lower/Upper Offsets, Special Pointer"]
        ItemPointers["Item Pointer Array (Line Pointers: Offset, Flags, Length) --->"]
        FreeSpace["Unallocated Free Space Gap"]
        TupleHeap["<--- Physical Tuples Heap (Grows Downward from End of Page)"]
        SpecialSpace["Special Space (Index metadata / B-tree sibling links)"]
    end
    Header --> ItemPointers
    ItemPointers --> FreeSpace
    FreeSpace --> TupleHeap
    TupleHeap --> SpecialSpace
```

### Mechanical Layout of a Slotted Page

1. **Page Header**: Located at byte offset 0. Stores metadata including:
   - `page_lsn`: 64-bit Log Sequence Number tracking the last Write-Ahead Log record modifying this page.
   - `checksum`: Integrity validation preventing silent storage corruption.
   - `lower_offset`: Byte offset pointing to the end of the item pointer array (grows _downward_ toward page end).
   - `upper_offset`: Byte offset pointing to the start of the most recently written tuple (grows _upward_ toward page beginning).
   - `special_offset`: Offset identifying index-specific auxiliary space (e.g., B-tree sibling links).
2. **Item Pointer Array (Line Pointers)**: An array of compact 32-bit pointers:
   - Each entry contains a byte offset into the page, status flags (unused, used, redirect, dead), and byte length of the tuple.
   - The array index forms the tuple's internal identifier (Tuple ID or `ctid = (block_number, item_offset)`).
   - **Indirection invariant**: Secondary indexes store pointers to the item slot index, _never_ the raw byte offset of the physical tuple. This allows the storage engine to defragment, shift, and compact physical tuples within the page without breaking external index pointers.
3. **Physical Tuple Heap**: Tuples are appended from the byte end of the page upward. Each tuple contains a tuple header (`t_xmin`, `t_xmax`, null bitmap) followed by packed attribute data.
4. **Defragmentation and Compaction**: When a tuple is deleted, its item pointer is marked unused or dead, but physical bytes remain until `VACUUM` or an in-page compaction routine shifts active tuples toward the upper page boundary, resetting the contiguous `lower` and `upper` free space gap.

<!-- algorithm: SLOTTED_PAGE_COMPACT lib=../examples/lib/slotted-page.ts#SlottedPage -->

```text
SLOTTED_PAGE_COMPACT(page)
1  active <- empty list
2  for i <- 0 to page.itemCount - 1
3      // invariant: active holds every live (slotIndex, bytes) in slots [0, i)
4      data <- GET(page, i)
5      if data != NIL
6          append (i, data) to active
7  upper <- PAGE_SIZE
8  for each (slotIndex, data) in active
9      // invariant: active tuples already placed occupy [upper, PAGE_SIZE) contiguously without overlap
10     upper <- upper - length(data)
11     copy data into page.buffer[upper .. upper + length(data) - 1]
12     page.slots[slotIndex] <- (upper, length(data))
13 page.upperOffset <- upper
```

**Complexity:** $O(S + B)$ time and $O(B)$ temporary space (or $O(S \log S)$ time with $O(S)$ auxiliary space when sorted by current offset for in-place shifting), where $S$ is the slot count and $B$ is the live tuple payload byte total inside the page. The loop invariants guarantee zero lost live tuples and unchanged external slot indices because every slot pointer is rewritten to its tuple's new upper-heap offset.

**Optimizations:** Production engines avoid full-page compaction on every delete by triggering compaction lazily only when `upperOffset - lowerOffset` cannot satisfy an incoming insert while total reclaimable dead bytes suffice (PostgreSQL `PageRepairFragmentation`), keeping per-delete latency $O(1)$ at the trade-off of transient internal page fragmentation. See [`../examples/lib/slotted-page.ts`](../examples/lib/slotted-page.ts).

Runnable implementations: TypeScript [`SlottedPage`](../examples/lib/slotted-page.ts), Python [`SlottedPage`](../examples/python/lib/slotted_page.py), Scala [`SlottedPage`](../examples/scala/lib/SlottedPage.scala).

---

## 2. In-Place Update Engines: B-Trees, B+Trees, and B-Link Trees

The B-Tree family (invented by Bayer and McCreight in 1970) represents the dominant indexing structure for general-purpose relational database management systems.

```mermaid
graph TD
    subgraph BTreeHierarchy["Balanced B+Tree Hierarchy (Fanout B = 4)"]
        Root["Root Node: [Key 20, Key 50]"]
        Internal1["Internal: [Key 10]"]
        Internal2["Internal: [Key 30, Key 40]"]
        Internal3["Internal: [Key 60, Key 80]"]

        Leaf1["Leaf Node 1: [Keys 5, 8]"]
        Leaf2["Leaf Node 2: [Keys 10, 15]"]
        Leaf3["Leaf Node 3: [Keys 20, 25]"]
        Leaf4["Leaf Node 4: [Keys 30, 35]"]
        Leaf5["Leaf Node 5: [Keys 40, 45]"]
        Leaf6["Leaf Node 6: [Keys 50, 55]"]
        Leaf7["Leaf Node 7: [Keys 60, 70]"]
        Leaf8["Leaf Node 8: [Keys 80, 95]"]

        Root -->|"< 20"| Internal1
        Root -->|"20 <= K < 50"| Internal2
        Root -->|">= 50"| Internal3

        Internal1 --> Leaf1
        Internal1 --> Leaf2
        Internal2 --> Leaf3
        Internal2 --> Leaf4
        Internal2 --> Leaf5
        Internal3 --> Leaf6
        Internal3 --> Leaf7
        Internal3 --> Leaf8

        Leaf1 -.->|"Right Sibling Link"| Leaf2
        Leaf2 -.-> Leaf3
        Leaf3 -.-> Leaf4
        Leaf4 -.-> Leaf5
        Leaf5 -.-> Leaf6
        Leaf6 -.-> Leaf7
        Leaf7 -.-> Leaf8
    end
```

### B-Tree versus B+Tree Architectural Differences

In a standard B-Tree, both internal nodes and leaf nodes store search keys alongside associated data records or row pointers. In contrast, modern database storage engines universally adopt the **B+Tree** variant:

- **Internal Nodes**: Act strictly as a routing directory. They store search keys and child page pointers, storing zero tuple data. This maximizes node **fanout** ($B$), allowing an 8KB internal page to store hundreds of keys and reducing total tree height $h \approx \lceil \log_B(N) \rceil$.
- **Leaf Nodes**: Contain all actual data records or heap tuple pointers.
- **Doubly-Linked Leaf Chains**: Leaf pages contain forward (and often backward) sibling pointers, enabling sequential range scans ($O(K)$ disk reads for $K$ rows) without traversing back up through parent nodes.

### Concurrency and the Lehman-Yao B-Link Tree Algorithm

Standard B+Tree implementations face severe concurrency bottlenecks during node splits: when an inserting thread splits a full node, it must acquire exclusive locks up the tree hierarchy to install the new divider key in parent nodes, blocking concurrent readers and writers across large tree subtrees.

The **Lehman-Yao B-Link Tree** (1981) resolves this via two structural additions:

1. **High-Key Invariant**: Every node contains a "high key" attribute representing the maximum key value permitted in its subtree.
2. **Right-Sibling Link Pointer**: Every internal node (not just leaf nodes) contains an explicit right-sibling pointer to the next node at the same horizontal level.

```mermaid
sequenceDiagram
    autonumber
    participant Reader as Concurrent Reader Thread
    participant NodeA as Left Node (Splitting)
    participant NodeB as New Right Sibling Node

    Note over NodeA, NodeB: Split in progress (Node B created, link established)
    NodeA->>NodeB: Move upper half of keys to Node B
    NodeA->>NodeA: Update right-sibling pointer -> Node B
    Note over NodeA: Parent node does NOT yet point to Node B!

    Reader->>NodeA: Search for Key = 45 (Read Lock Node A)
    NodeA->>Reader: Key 45 > High Key 30 of Node A!
    Reader->>NodeB: Follow Right-Sibling Link -> Node B (Read Lock B)
    NodeB->>Reader: Key 45 found!
```

Under Lehman-Yao semantics:

- Page splits are decomposed into two atomic steps: first, the new right-sibling node is written and linked horizontally from the splitting node; second, the parent pointer is installed.
- If a concurrent reader traverses a node before the parent link is established, it compares its search key against the node's high key. If the search key exceeds the high key, the reader simply navigates across the horizontal right-sibling pointer to find the key in the new sibling.
- **Result**: Readers execute with zero read-locks or minimal optimistic page latches, never stalling behind long parent node splits.

<!-- algorithm: BPLUS_TREE_INSERT lib=../examples/lib/bplus-tree.ts#BPlusTree -->

```text
BPLUS_TREE_INSERT(node, key, value, order)
1  if node.isLeaf
2      insert or overwrite (key, value) at sorted index idx in node
3      if length(node.keys) < order
4          return NIL
5      mid <- floor(length(node.keys) / 2)
6      rightLeaf <- split node.keys[mid..] and node.values[mid..] into new leaf
7      rightLeaf.next <- node.next
8      node.next <- rightLeaf
9      return (rightLeaf.keys[0], rightLeaf)
10 idx <- smallest index with key < node.keys[idx], else length(node.keys)
11 childSplit <- BPLUS_TREE_INSERT(node.children[idx], key, value, order)
12 if childSplit = NIL
13     return NIL
14 insert childSplit.promotedKey and childSplit.newNode into node at idx
15 if length(node.children) <= order
16     return NIL
17 mid <- floor(length(node.keys) / 2)
18 promotedKey <- node.keys[mid]
19 // invariant: every key in left < promotedKey <= every key in right
20 rightInternal <- move keys[mid+1..] and children[mid+1..] out of node; drop node.keys[mid]
21 return (promotedKey, rightInternal)
```

**Complexity:** $O(\log_B N)$ tree descent plus at most $O(\log_B N)$ node splits up to the root, where $B$ is the node order and $N$ is total stored keys; space overhead is bounded by the balanced tree height and internal routing keys. Leaf splits copy `rightLeaf.keys[0]` upward while preserving it in the leaf chain so sequential `rangeScan` remains lossless, whereas internal splits promote and remove `node.keys[mid]` to keep routing ranges disjoint.

**Optimizations:** High-concurrency storage engines replace full-path exclusive write latches with Lehman-Yao B-link high keys and horizontal right links (or suffix truncation on internal separator keys) to reduce lock hold scope and increase page fanout, trading extra sibling-hop recovery logic during concurrent splits for much higher read/write throughput. See [`../examples/lib/bplus-tree.ts`](../examples/lib/bplus-tree.ts).

Runnable implementations: TypeScript [`BPlusTree`](../examples/lib/bplus-tree.ts), Python [`BPlusTree`](../examples/python/lib/bplus_tree.py), Scala [`BPlusTree`](../examples/scala/lib/BPlusTree.scala).

![Slotted Page Indirection and Lehman-Yao B-Link Concurrent Split](../assets/02-a-slotted-page-and-blink-split-animated.svg)

_Step-by-step mechanics:_ On an in-page tuple relocation, only the slot offset updates while external `ctid` pointers remain stable; during a Lehman-Yao B-Link split, a reader arriving via a stale parent compares `k=18` against `High Key = 12` on Node A and hops lock-freely across `right_link` to sibling Node B.

---

## 3. Append-Only Storage Engines: Log-Structured Merge-Trees (LSM)

While B+Trees excel at low-latency point lookups and range scans, they perform **in-place updates**: modifying a single row requires reading an 8KB page from disk, modifying bytes in memory, and writing the entire 8KB page back to disk. On modern solid-state media, this causes severe random write amplification and poor ingest throughput.

The **Log-Structured Merge-Tree (LSM-Tree)**, introduced by O'Neil, Cheng, Gawlick, and O'Neil in 1996, transforms random disk writes into high-throughput sequential appends.

```mermaid
graph TD
    subgraph LSM-Tree Architecture
        Write["Client INSERT / UPDATE / DELETE"] --> WAL["Write-Ahead Log (Sequential Append on Disk)"]
        Write --> Memtable["Memtable (In-Memory Concurrent SkipList)"]

        Memtable -->|"Flush (Threshold Exceeded)"| L0["Level 0 SSTables (Uncompacted, Key Ranges Overlap)"]

        subgraph On-Disk Leveled Compaction
            L0 -->|"Major Compaction"| L1["Level 1 SSTables (Disjoint Key Ranges, Size ~10MB)"]
            L1 -->|"Leveled Compaction"| L2["Level 2 SSTables (Disjoint Key Ranges, Size ~100MB)"]
            L2 -->|"Leveled Compaction"| L3["Level 3 SSTables (Disjoint Key Ranges, Size ~1GB)"]
        end
    end
```

### Core Components of an LSM-Tree

1. **Write-Ahead Log (WAL)**: Every write operation is sequentially appended to an on-disk WAL before memory state is modified, providing crash-recovery durability.
2. **Memtable**: An in-memory, sorted data structure (typically a lock-free SkipList or Red-Black Tree) buffering recent writes. Writes in the memtable execute in $O(\log N)$ time with zero disk seek overhead.
3. **Immutable Memtable & Flushing**: When the active memtable reaches its byte limit (e.g., 64MB), it is converted into a read-only immutable memtable, and a fresh active memtable is allocated. A background worker flushes the immutable memtable to disk as a sorted, immutable **Sorted String Table (SSTable)**.
4. **SSTable File Layout**:
   - **Data Blocks**: Chunks of sorted key-value pairs compressed with Snappy, LZ4, or Zstandard.
   - **Index Block**: Stored at the end of the SSTable file, mapping the last key of each data block to its file byte offset.
   - **Bloom Filter Block**: A probabilistic bit array allowing point lookups to determine with $100\%$ accuracy if a key is _absent_ from the SSTable, skipping expensive disk block reads.

### Compaction Strategies: Leveled versus Size-Tiered

Because SSTables are immutable, updating or deleting a key appends a new version or a deletion tombstone to the active memtable. Over time, multiple SSTables accumulate duplicate keys and dead tombstones. Storage engines employ background **compaction** to merge SSTables, discard obsolete versions, and reclaim disk space:

```mermaid
graph LR
    subgraph STCS["Size-Tiered Compaction Strategy (STCS)"]
        A1["SSTable 1 (10MB)"] & A2["SSTable 2 (10MB)"] & A3["SSTable 3 (10MB)"] & A4["SSTable 4 (10MB)"] --> Merge1["Merge & Sort"]
        Merge1 --> Out1["Compacted SSTable (40MB)"]
    end
```

```mermaid
graph TD
    subgraph LCS["Leveled Compaction Strategy (LCS)"]
        L0_1["L0: Key 10-80"] & L0_2["L0: Key 20-95 (Overlapping)"] --> CompL0["Compact into L1"]
        CompL0 --> L1_1["L1: Key 0-25"]
        CompL0 --> L1_2["L1: Key 26-50"]
        CompL0 --> L1_3["L1: Key 51-75"]
        CompL0 --> L1_4["L1: Key 76-100 (Disjoint)"]
    end
```

- **Size-Tiered Compaction (STCS)**:
  - Groups SSTables into size tiers. When $N$ SSTables of similar size accumulate, they are merged into a single larger SSTable.
  - _Trade-off_: Lowest write amplification; high space amplification (can require $50\%$ free disk headroom for major compactions).
- **Leveled Compaction (LCS)**:
  - Organizes disk files into numbered levels ($L_0, L_1, L_2, \dots$) where level $L_{i+1}$ has $10\times$ the capacity of $L_i$.
  - In levels $L_1$ and higher, SSTables have strictly **disjoint, non-overlapping key ranges**.
  - A point lookup queries at most one SSTable per level.
  - _Trade-off_: Excellent read latency and minimal space amplification ($\sim 10\%$ overhead); higher write amplification factor.

<!-- algorithm: LSM_COMPACT lib=../examples/lib/mini-lsm.ts#MiniLSM -->

```text
LSM_COMPACT(sstables)
1  if length(sstables) < 2
2      return
3  merged <- empty map
4  for i <- length(sstables) - 1 downto 0
5      // invariant: merged reflects the newest write or tombstone across sstables[i..last]
6      for each (key, value) in sstables[i].entries
7          merged[key] <- value
8  out <- empty sorted list; filter <- new BloomFilter()
9  for each (key, value) in keys of merged sorted ascending
10     // invariant: out contains only live keys in strictly ascending order
11     if value != NIL
12         append (key, value) to out
13         filter.add(key)
14 sstables <- [(out, filter)]
```

**Complexity:** $O(K \log K)$ time and $O(K)$ space for the map-and-sort model across $K$ total SSTable entries (production streaming $k$-way heap merge achieves $O(K \log F)$ time and $O(F)$ memory for $F$ input SSTables). Iterating oldest-to-newest guarantees newer updates and tombstones always shadow older entries before dead tombstones are purged at the bottommost compaction scope.

**Optimizations:** Production LSM engines restrict tombstone deletion strictly to major/bottommost-level compactions and stream SSTable blocks via a min-heap rather than materializing all keys in RAM, trading extra I/O bookkeeping and temporary tombstone retention for bounded memory usage and zero deleted-key resurrection. See [`../examples/lib/mini-lsm.ts`](../examples/lib/mini-lsm.ts).

Runnable implementations: TypeScript [`MiniLSM`](../examples/lib/mini-lsm.ts), Python [`MiniLSM`](../examples/python/lib/mini_lsm.py), Scala [`MiniLSM`](../examples/scala/lib/MiniLsm.scala).

![LSM-Tree Write Path and Compaction Strategies](../assets/02-b-lsm-write-path-and-compaction-animated.svg)

_Step-by-step mechanics:_ Incoming mutations append sequentially to the on-disk WAL and insert into the in-memory SkipList Memtable before freezing into an Immutable Memtable and flushing as an L0 SSTable; background Leveled Compaction (LCS) merges overlapping L0 runs into disjoint L1 files for low space amplification (`~1.1×`), whereas Size-Tiered Compaction (STCS) merges equal-size SSTables for lower write amplification (`4–10`).

---

## 4. The Fundamental Amplification Trilemma (RUM Conjecture)

Every database storage engine navigates the **RUM Conjecture** (Read, Update, Memory/Space), which states that optimizing two of these three amplification dimensions inevitably degrades the third:

$$\text{Write Amplification Factor (WAF)} = \frac{\text{Bytes Written to Physical Storage}}{\text{Bytes Written by User Application}}$$

$$\text{Space Amplification Factor (SAF)} = \frac{\text{Physical Disk Space Consumed}}{\text{Size of Useful Uncompressed Live Data}}$$

$$\text{Read Amplification Factor (RAF)} = \frac{\text{Bytes Read from Physical Storage}}{\text{Bytes Returned to User Query}}$$

```mermaid
graph TD
    subgraph RUM Trade-off Space
        BTree["B+Tree Engines: Low Read Amp, Low Space Amp, High Write Amp (WAF 20-100)"]
        LSM["LSM Engines: Low Write Amp (WAF 5-20), Low Space Amp, High Read Amp"]
        AppendHash["Bitcask / Append-Only: Minimal Write Amp, Massive Space Amp, In-Memory Index"]
    end
```

### Empirical Storage Engine Trade-off Matrix

| Storage Engine Architecture | Read Amplification | Write Amplification | Space Amplification | Representative Engines | Primary Workload Fit |
| :-- | :-- | :-- | :-- | :-- | :-- |
| **B+Tree / Slotted Page** | Low ($O(\log_B N)$ page reads) | Very High (modifying 50-byte record rewrites full 8KB/16KB page: WAF 30–100+) | Moderate ($1.33\times$ due to $67\%$ average B-tree page fillfactor) | PostgreSQL heap, MySQL InnoDB, SQLite | Balanced OLTP, low-latency point reads, range scans. |
| **LSM-Tree (Leveled Compaction)** | Moderate-High (must consult Bloom filters and SSTables across levels) | Moderate (WAF 10–30 during iterative level compactions) | Low ($1.1\times$ to $1.2\times$ disk space overhead) | RocksDB, Cassandra, ScyllaDB, CockroachDB | Heavy write ingest, time-series, append-dominated event logging. |
| **LSM-Tree (Size-Tiered Compaction)** | High (reads check multiple SSTables per tier) | Low (WAF 4–10) | High ($1.5\times$ to $2.0\times$ disk space headroom required) | Cassandra default, RocksDB Universal | Massive bulk data ingestion with deferred read requirements. |
| **Log-Structured Hash (Bitcask)** | Low ($1$ disk seek per lookup) | Minimal (sequential write append) | Very High (uncompacted tombstones and duplicate keys until full merge) | Bitcask (Riak), early Redis append-only files | High-throughput key-value lookups where entire key set fits in RAM. |

---

## 5. Column-Oriented Storage Engines: Vectorized Execution and Compression

While row-oriented engines store all attributes of tuple $i$ contiguously, column-oriented engines (e.g. Parquet, ClickHouse, Amazon Redshift) partition relations vertically, storing all values of attribute $A$ contiguously across pages.

```mermaid
graph TD
    subgraph RowOriented["Row-Oriented Layout (OLTP)"]
        R1["Page 1: [ID: 1, Age: 25, Country: US, Balance: 1000]"]
        R2["Page 2: [ID: 2, Age: 42, Country: CZ, Balance: 4500]"]
    end
    subgraph ColumnOriented["Column-Oriented Layout (OLAP)"]
        C1["Column 'ID': [1, 2, ...]"]
        C2["Column 'Age': [25, 42, ...]"]
        C3["Column 'Country': ['US', 'CZ', ...]"]
        C4["Column 'Balance': [1000, 4500, ...]"]
    end
```

### Columnar Encoding and Compression Algorithms

Because adjacent values in a single column belong to the identical domain, they exhibit high correlation, enabling extreme lossless compression:

1. **Run-Length Encoding (RLE)**: Compresses consecutive duplicate values into `(value, count)` pairs. A sorted table with 1,000,000 rows where `country = 'US'` compresses to a single 8-byte entry: `('US', 1000000)`.
2. **Dictionary Encoding**: Replaces variable-length strings with compact 1-byte or 2-byte integer IDs, storing a small per-block dictionary.
3. **Bit-Packing and Frame of Reference (FoR)**: Stores integer offsets relative to a minimum baseline value rather than full 64-bit integers.
4. **Vectorized SIMD Processing**: Modern CPUs evaluate vectorized predicates (e.g. `age > 30`) using AVX-512 vector instructions over contiguous column arrays, processing 16 integer records per single CPU clock cycle.

![Columnar Compression Pipeline with Dictionary and Run-Length Encoding](../assets/02-c-columnar-rle-dict-compression-animated.svg)

_Step-by-step mechanics:_ Contiguous `"Country"` strings are mapped via a per-block dictionary to compact 1-byte integer codes, collapsed into `(code, count)` RLE pairs across sorted runs, and scanned directly with zero-decode AVX-512 SIMD predicates.

---

## 6. Then vs Now: Structural Storage Evolution

| Dimension | Classical Paradigm (1980–2000s) | Transitional Period (2010s) | Modern State-of-the-Art (2020s–Present) |
| :-- | :-- | :-- | :-- |
| **Media Assumption** | Rotating magnetic spinning platters (HDDs with 10ms seek times) | SATA/NVMe SSDs treated like fast magnetic disks | ZNS (Zoned Namespaces) and direct NVMe kernel bypass (`io_uring`) |
| **Write Optimization** | Complex double-write buffers and in-place B-tree updates | Basic LSM-Trees with heavy write-stall spikes | Adaptive LSM compactions, partitioned memory buffers, and tiered hybrid engines |
| **Concurrency Control** | Coarse page-level read/write latches up the tree | Fine-grained latch crabbing / Lehman-Yao B-link | Lock-free Bw-Trees, epoch-based reclamation, and optimistic reader protocols |
| **Analytical Formats** | Proprietary database column store formats | Hadoop ORC / Parquet files in data lakes | Unified open columnar table formats with ACID metadata (Apache Iceberg, Delta Lake) |

---

## 7. Production Failure Modes and Anti-Patterns

### 1. LSM Compaction Stalls (Write Stalls)

- **Symptom**: Client write throughput suddenly drops to near zero; p99 latency spikes by three orders of magnitude.
- **Root Cause**: The client write rate exceeds the background I/O bandwidth available for SSTable compaction. When uncompacted $L_0$ SSTables exceed high-water thresholds (e.g. 20 files in RocksDB), the engine throttles or completely pauses client ingestion to prevent read amplification from degrading to catastrophic levels.
- **Mitigation**: Provision dedicated I/O bandwidth for background compactions; tune thread limits (`max_background_compactions`); switch from Leveled to Dynamic or Universal Compaction during ingest bursts.

### 2. High Random B-Tree Page Splits Under Monotonic Keys

- **Symptom**: B+Tree index storage size balloons by $50\%$; cache hit rates degrade rapidly.
- **Root Cause**: While sequential ascending keys (e.g. auto-increment IDs) split leaf pages cleanly at the rightmost edge with $100\%$ fillfactor, random key inserts (e.g. standard random `uuidv4`) cause page splits in the middle of existing leaves, leaving both split pages only $50\%$ full.
- **Mitigation**: Adopt time-ordered monotonic identifiers like `uuidv7` or configure custom fillfactors (`WITH (fillfactor = 70)`).

### 3. Space Amplification Exhaustion During Major Compaction

- **Symptom**: Database disks run out of space during low-traffic maintenance windows, causing server crashes.
- **Root Cause**: In Size-Tiered LSM compaction, merging several large SSTables into a single file requires keeping the old SSTables on disk simultaneously until the new compacted file is fully written and fsynced, consuming up to $100\%$ extra temporary disk space.
- **Mitigation**: Maintain at least $50\%$ free disk headroom or transition to Leveled Compaction where compactions operate incrementally on small 64MB SSTable chunks.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Tombstone drop resurrecting deleted keys across partial LSM compaction**

- **Naive assumption / failure mode:** Compacting two newer upper-level SSTables discards `null` deletion tombstones immediately to save disk space, assuming no older value exists below.
- **Mechanism and observable signal:** An older surviving SSTable at a deeper level still contains the pre-delete key; point lookups stop seeing the tombstone and resurrect previously deleted records, surfacing as unexplained reappearing entities in client audits despite successful delete ACKs.
- **Production practice and trade-off:** Retain tombstones in non-bottommost levels and drop them only when compaction spans every overlapping older SSTable (bottommost level), trading temporary space amplification and slower range-scan skipping for permanent deletion correctness.

**Case 2: Page-level deletion fragmentation blocking inserts despite free bytes**

- **Naive assumption / failure mode:** Monitoring total deleted bytes inside a slotted page predicts that deleting a 200-byte tuple immediately frees 200 contiguous bytes for the next variable-length insert.
- **Mechanism and observable signal:** Marking the slot pointer as deleted leaves a hole inside the tuple heap while `upperOffset - lowerOffset` stays unchanged; subsequent inserts spill onto newly allocated pages, inflating relation file size and reducing buffer-pool density while page-level free-space counters lag until defragmentation runs.
- **Production practice and trade-off:** Run lazy in-page compaction (shifting live tuples toward `PAGE_SIZE` while preserving slot IDs) only when an insert misses the contiguous gap yet dead space suffices, trading occasional CPU byte copies for high page fillfactor without invalidating external secondary index `ctid` pointers.

## Expert and Niche Boundary Cases

- **Deferred contiguous space reclamation in slotted pages — Trigger:** Deleting a middle variable-length tuple marks its line pointer dead without moving surviving heap tuples. **Observable signal:** `freeSpace` stays equal to its pre-delete value until `compact()` runs, then jumps by the exact deleted payload size while slot indices `0` and `2` remain unchanged. **Blast radius:** Premature page allocations and index/table bloat under update-heavy variable-length workloads. **Decision/containment rule:** Trigger in-page compaction when `freeSpace < needed` and dead tuple bytes exceed the deficit; never rewrite external slot indices. Proof: [`../examples/slotted-page.test.ts`](../examples/slotted-page.test.ts) › `"preserves slot index indirection and consolidates free space upon compaction"` — asserts `page.freeSpace === freeBeforeDelete` after delete, `freeBeforeDelete + 200` after `compact()`, and intact lookups for slots `0` and `2`.
- **B+Tree leaf split copies separator instead of pushing it out — Trigger:** Inserting keys beyond node `order` splits a leaf node and links the right sibling before propagating the separator key upward. **Observable signal:** A buggy split that drops the promoted key from the leaf or omits `leaf.next` breaks sorted `rangeScan` equality against point lookups. **Blast radius:** Silent missing rows in range queries while point lookups still succeed (or vice versa). **Decision/containment rule:** Keep every data key in leaf nodes, copy `rightLeaf.keys[0]` into the parent, and verify full leaf-chain order under randomized inserts. Proof: [`../examples/bplus-tree.test.ts`](../examples/bplus-tree.test.ts) › `"property-based: arbitrary randomized insertions maintain sorted order and lookup consistency"` — asserts point lookups and complete `rangeScan(-1000, 1000)` match the sorted reference map across randomized inserts triggering splits.
- **Major LSM compaction oldest-to-newest merge and tombstone purge — Trigger:** Compacting multiple SSTables containing an overwritten key or deletion tombstone followed by a live sibling key. **Observable signal:** After `compact()`, SSTable count drops to `1` with dead tombstones removed and only surviving keys sorted ascending; reversing merge order resurrects stale values. **Blast radius:** Silent lost deletes or reverted updates after background compaction finishes. **Decision/containment rule:** Merge SSTables strictly oldest-to-newest and purge tombstones only when no older overlapping SSTable exists. Proof: [`../examples/mini-lsm.test.ts`](../examples/mini-lsm.test.ts) › `"purges dead tombstones and merges files during compaction"` — asserts `sstables.length === 1` and compacted entries equal `[{ key: 'a', value: 'apple' }, { key: 'c', value: 'cherry' }]` after deleting `'b'`.
- **Bloom filters cannot accelerate LSM range scans — Trigger:** Issuing `SCAN [k1, k2]` against an LSM-tree equipped with standard exact-key Bloom filters. **Observable signal:** Every SSTable overlapping the requested key interval must be opened and searched regardless of Bloom bit density, causing sudden read amplification spikes on wide scans. **Blast radius:** Tail-latency regressions on analytical scans sharing storage with OLTP ingest. **Decision/containment rule:** Pair exact Bloom filters with SSTable min/max key fences or prefix Bloom filters for bounded prefix scans, and route wide scans to columnar tiers. Proof: non-executable — `MiniLSM` in `../examples/` exposes point lookups (`get`) without a range-scan method; see [Core Components of an LSM-Tree](#core-components-of-an-lsm-tree).

## Continuity

- **Previous module:** [Module 01: Data Models and Query Languages](01-data-models-and-query-languages.md)
- **Next module:** [Module 03: Indexing Theory, Inverted Indexes, and Vector Search](03-indexing-theory-and-vector-search.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — Stop 2 of 12 on the ordered route; translates logical relations into disk page, B+Tree, and LSM storage layouts.
- **Cross-track ownership:** [postgres · Module 06 §2: B-Tree Internals: The Lehman-Yao Concurrency Architecture](../../../technologies/postgres/modules/06-indexing-in-depth.md#2-b-tree-internals-the-lehman-yao-concurrency-architecture) owns PostgreSQL's `nbtree` realisation; this track owns general B-link, slotted-page, and LSM engine theory.
- **Cross-track ownership:** [sqlite · Module 04 §3: Anatomy of a B-tree page](../../../technologies/sqlite/modules/04-file-format-and-b-trees.md#3-anatomy-of-a-b-tree-page) owns SQLite's single-file page format; [dsa · Module 13 §1: Bloom Filters: Zero False Negatives and Error Math](../../../algorithms/dsa/modules/13-probabilistic-data-structures-and-randomized-algorithms.md#1-bloom-filters-zero-false-negatives-and-error-math) owns Bloom filter false-positive math.

---

## Interview Drill

<details><summary>1. Explain how the slotted-page architecture enables physical record updates without invalidating secondary index entries.</summary>

Secondary indexes in a slotted-page engine do not store the physical byte offset of a record on disk; instead, they store a logical Tuple ID (`ctid`) consisting of `(page_number, item_slot_index)`.

Inside the page, the item pointer array at the top of the block maps `item_slot_index` to the physical byte offset of the tuple at the bottom of the block. If an update lengthens or shortens the tuple, or if the page is defragmented to reclaim dead space, the engine can move the tuple anywhere within that 8KB page and simply update the 32-bit item pointer entry. Because the `item_slot_index` remains unchanged, every external secondary index continues to point to the correct tuple without requiring index updates.
</details>

<details><summary>2. How does the Lehman-Yao B-link tree achieve high-concurrency read operations during concurrent node splits?</summary>

In standard B+trees, splitting a node requires locking the parent and holding locks up the path to install the new divider key.

The Lehman-Yao B-link tree solves this by adding a **high-key** and a **right-sibling pointer** to every node in the tree. When a node splits, its upper half of keys is moved to a new sibling node, and the original node's right-sibling pointer is linked to the new node. A reader traversing the tree compares its target search key against the node's high-key. If the search key is greater than the high key, the reader immediately navigates across the horizontal right-sibling pointer to the new node. This allows page splits to occur bottom-up in two independent half-actions without holding parent locks, permitting readers to execute completely unblocked.
</details>

<details><summary>3. Why do LSM-trees offer significantly higher write throughput than B+trees on solid-state drives?</summary>

B+trees use an in-place update model: updating a 50-byte record requires reading an entire 8KB or 16KB page, modifying it in cache, and later writing the full 8KB block back to disk (causing a Write Amplification Factor of 50 to 100+). Furthermore, writes occur at random physical offsets across disk files.

LSM-trees convert all write operations into sequential appends. Writes are immediately appended to an in-memory memtable and an on-disk sequential log. Disk writes occur in large, sequential batches when immutable memtables are flushed as contiguous Sorted String Tables (SSTables). Sequential writes maximize NVMe flash controller parallelism, avoid flash memory erase-cycle thrashing, and achieve much lower initial write amplification.
</details>

<details><summary>4. What is the purpose of Bloom filters in an LSM storage engine, and what query types benefit from them?</summary>

Because LSM-trees store data across multiple SSTable files, reading a key might require checking every SSTable on disk to locate the latest version. A Bloom filter is an in-memory probabilistic bit array associated with each SSTable file that tests set membership.

Bloom filters have zero false negatives: if the filter reports a key is absent, it is guaranteed not to exist in that SSTable, allowing the engine to skip reading the SSTable from disk entirely. Point lookups (`GET key`) benefit dramatically from Bloom filters. However, **range scans (`SCAN key1 TO key2`) cannot use Bloom filters**, because Bloom filters hash exact discrete keys and cannot test whether keys within an arbitrary continuous interval exist in the file.
</details>

<details><summary>5. Formulate the Write Amplification Factor (WAF) and explain why it matters for SSD hardware longevity.</summary>

The Write Amplification Factor is defined as:

$$\text{WAF} = \frac{\text{Bytes Written to Physical Storage Media}}{\text{Bytes Issued by User Application}}$$

On SSDs, flash memory cannot be overwritten in place; it must be erased in large blocks (typically 2MB–8MB) before individual 4KB pages can be programmed. High database WAF (caused by repeated page rewrites in B+trees or aggressive compactions in LSM-trees) exhausts the finite Program/Erase (P/E) endurance cycles of NAND flash cells (typically 1,000–3,000 cycles for TLC/QLC flash), causing premature physical drive failure and hardware write throttling.
</details>

<details><summary>6. Why are column-oriented storage engines vastly superior to row-oriented engines for analytical aggregation queries?</summary>

Analytical aggregation queries (e.g. `SELECT country, SUM(revenue) FROM sales GROUP BY country`) access a small subset of columns across billions of rows.

In a row-oriented database, the engine must read every entire tuple from disk into memory, loading unused columns (customer names, descriptions, addresses) and saturating disk and memory bandwidth. In a column-oriented engine, only the contiguous blocks for `country` and `revenue` are read from disk, reducing I/O volume by $90\%+$. Furthermore, contiguous column arrays compress exceptionally well (RLE, dictionary encoding) and allow CPUs to process multiple rows per cycle via SIMD vector execution.
</details>
