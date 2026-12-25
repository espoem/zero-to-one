# Module 05 — Semi-Structured Data, JSONB & Full-Text Search

Welcome to **Module 05** of the PostgreSQL curriculum. This module provides an in-depth, production-tested examination of semi-structured document storage, SQL/JSON standard operations, Generalized Inverted Index (GIN) mechanics, and full-text document retrieval in PostgreSQL 19. We dissect the binary layout of `jsonb`, evaluate JSONPath query engines, transform documents with SQL/JSON `JSON_TABLE`, benchmark `jsonb_ops` versus `jsonb_path_ops`, construct linguistic search pipelines using `tsvector` and `tsquery`, execute fuzzy similarity matching with `pg_trgm`, and define the architectural boundary for when to graduate to Elasticsearch.

---

## 1. Core Terminology & Concept Definitions

- **`json` vs `jsonb`**: `json` stores exact textual strings (preserving whitespace and duplicate keys), requiring on-the-fly parsing on every query. `jsonb` parses JSON into a decomposed binary format at write time, deduplicating keys, sorting them, and storing index offsets for $O(\log K)$ key lookups.
- **JSONPath**: An expression language standardized in SQL:2016 for navigating and filtering complex JSON hierarchies using path projections (`$.user.orders[*].total`).
- **`JSON_TABLE`**: A SQL/JSON standard table function introduced in PostgreSQL 17 that transforms nested JSON document arrays into relational columns with explicit SQL data types.
- **Generalized Inverted Index (GIN)**: An index structure designed for composite and multi-valued data types (JSONB, arrays, text search vectors) where index entries map individual components (lexemes or key-value pairs) to an internal posting list of matching heap tuple IDs (`ItemPointer`).
- **`tsvector`**: A sorted array of distinct normalized lexemes (words stripped of suffixes and punctuation) accompanied by integer arrays indicating their physical word positions within the original document.
- **`tsquery`**: A structured full-text search query consisting of lexemes combined with boolean operators (`&` AND, `|` OR, `!` NOT, `<->` phrase distance).
- **Trigram (`pg_trgm`)**: A contiguous sequence of three characters extracted from a string, utilized to compute string similarity scores and accelerate arbitrary substring searches (`ILIKE '%pattern%'`).

---

## 2. JSON vs. JSONB: Binary Internal Mechanics

PostgreSQL's `jsonb` is not a simple string. It is a hierarchical binary format:

```mermaid
flowchart TD
    subgraph JSONBLayout["Binary Memory Layout of a JSONB Document"]
        Header["4-Byte Container Header<br/>• Number of elements / pairs (28 bits)<br/>• Container type flags (Scalar, Array, Object)"]
        JEntryArray["Array of 4-Byte JEntry Descriptors<br/>• JEntry 0: Type (String, Numeric, Bool, Null) + Byte Offset<br/>• JEntry 1: Type + Byte Offset<br/>• JEntry N: ..."]
        KeyData["Continuous Variable Data Area<br/>• Sorted Key 1 ('name')<br/>• Sorted Key 2 ('address')<br/>• Value Payload 1 ('Acme Corp')<br/>• Value Payload 2 ('123 Market St')"]

        Header --- JEntryArray --- KeyData
    end
```

### Why `jsonb` Dominates Modern Development

1. **Deduplication**: If an input payload contains `{"status": "open", "status": "closed"}`, `jsonb` retains only the last value (`"closed"`).
2. **Key Ordering**: Keys are sorted by length first and then by their bytes (`id`, `name`, `address`), allowing binary search lookups ($O(\log K)$) across keys rather than full string scans.
3. **No Whitespace**: Extraneous spaces, tabs, and indentation are discarded, optimizing cache footprint.

### Primary Query Operators

```sql
CREATE TABLE client_payloads (
    id SERIAL PRIMARY KEY,
    attributes JSONB NOT NULL
);

INSERT INTO client_payloads (attributes) VALUES (
    '{"org": "FinTech", "tier": "gold", "tags": ["pci", "soc2"], "metrics": {"rps": 5000}}'
);

-- Extract as JSONB (->):
SELECT attributes -> 'metrics' FROM client_payloads;
-- Output: {"rps": 5000} (jsonb)

-- Extract as TEXT (->>):
SELECT attributes ->> 'tier' FROM client_payloads;
-- Output: gold (text)

-- Subscripting Syntax:
SELECT attributes['metrics']['rps'] FROM client_payloads;
-- Output: 5000

-- Containment Operator (@>):
SELECT * FROM client_payloads WHERE attributes @> '{"tier": "gold"}';

-- Key Existence Operators (?, ?|, ?&):
SELECT * FROM client_payloads WHERE attributes ? 'org'; -- Has key 'org'
SELECT * FROM client_payloads WHERE attributes -> 'tags' ?| ARRAY['pci', 'hipaa']; -- Has ANY
SELECT * FROM client_payloads WHERE attributes -> 'tags' ?& ARRAY['pci', 'soc2'];  -- Has ALL
```

---

## 3. SQL/JSON Standard Functions & JSONPath

PostgreSQL has supported the SQL/JSON path language since version 12, constructors such as `JSON_OBJECT` and the `IS JSON` test since 16, and `JSON_TABLE`, `JSON_QUERY`, `JSON_VALUE` and `JSON_EXISTS` since 17.

### JSONPath Expressions

JSONPath provides structured filtering within queries:

```sql
-- Find items with unit price > 100:
SELECT jsonb_path_query(
    '{"items": [{"name": "A", "price": 45}, {"name": "B", "price": 150}]}',
    '$.items[*] ? (@.price > 100)'
);
-- Returns: {"name": "B", "price": 150}
```

### Relational Projection via `JSON_TABLE`

`JSON_TABLE` unpacks hierarchical JSON arrays into a normalized relational table without needing legacy `jsonb_to_recordset` hacks:

```sql
SELECT j.*
FROM client_payloads p,
JSON_TABLE(
    p.attributes,
    '$' COLUMNS (
        org_name TEXT PATH '$.org',
        tier_level TEXT PATH '$.tier',
        peak_rps INT PATH '$.metrics.rps'
    )
) AS j;
```

---

## 4. GIN Indexing for JSONB: `jsonb_ops` vs. `jsonb_path_ops`

A standard B-tree index cannot index the internal components of a JSONB document. PostgreSQL requires a **Generalized Inverted Index (GIN)**:

```mermaid
flowchart LR
    Doc["JSONB: {'tier': 'gold', 'region': 'us'}"]

    subgraph GINIndex["GIN index with jsonb_path_ops"]
        Key1["hash(tier, gold)"] --> Posting1["Heap Tuples: [Page 1, Off 2], [Page 4, Off 5]"]
        Key2["hash(region, us)"] --> Posting2["Heap Tuples: [Page 1, Off 2], [Page 9, Off 1]"]
    end

    Doc --> GINIndex
```

### Operator Class Comparison

```sql
-- 1. Default GIN (jsonb_ops):
CREATE INDEX idx_payload_default ON client_payloads USING gin (attributes);

-- 2. Path-Optimized GIN (jsonb_path_ops):
CREATE INDEX idx_payload_path ON client_payloads USING gin (attributes jsonb_path_ops);
```

| Dimension | Default `jsonb_ops` | Path-Optimized `jsonb_path_ops` |
| :-- | :-- | :-- |
| **Indexed Entries** | One entry for each key and one for each value, without their path | One entry for each value: a 32-bit hash of the value and the keys that lead to it |
| **Supported Operators** | `@>`, `@?`, `@@`, `?`, `?\|`, `?&` | **Only `@>`, `@?` and `@@`** |
| **Index Size** | Larger | Usually much smaller |
| **Query Speed** | Fast for containment and key existence | Usually faster, because a hit already includes the path. Slow for structures without a value, such as `{"a": {}}` |

> [!TIP]
> If your application only asks for values (`attributes @> '{"key": "value"}'` or a JSONPath with `@?`), use `jsonb_path_ops`.

---

## 5. Full-Text Search: `tsvector`, `tsquery` & Relevance Ranking

PostgreSQL contains a built-in search engine capable of morphological linguistic analysis across multiple languages.

```mermaid
flowchart TD
    Raw["Raw Text: 'The quick brown foxes were jumping over dogs'"]

    subgraph FTSPipeline["Full-Text Search Engine Pipeline"]
        Tokenize["1. Tokenizer: Split into words and punctuation"]
        Dictionary["2. Dictionary & Stop Words: Discard 'the', 'were', 'over'"]
        Stemming["3. Snowball Stemmer: 'foxes' -> 'fox', 'jumping' -> 'jump', 'dogs' -> 'dog'"]
        Emit["4. Emit tsvector with word positions: 'brown':3 'dog':8 'fox':4 'jump':6 'quick':2"]
    end

    Raw --> Tokenize --> Dictionary --> Stemming --> Emit
```

### Document Vectorization and Querying

```sql
CREATE TABLE knowledge_base (
    id SERIAL PRIMARY KEY,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    search_vector TSVECTOR GENERATED ALWAYS AS (
        setweight(to_tsvector('english', title), 'A') ||
        setweight(to_tsvector('english', body), 'B')
    ) STORED
);

CREATE INDEX idx_kb_search ON knowledge_base USING gin (search_vector);

-- Search using tsquery:
SELECT
    title,
    ts_rank(search_vector, query) AS rank_score
FROM knowledge_base,
to_tsquery('english', 'fox & jumping') query
WHERE search_vector @@ query
ORDER BY rank_score DESC;
```

### Phrase Searching (`<->`)

The `<->` operator enforces word distance:

```sql
-- Search for 'database' followed immediately by 'systems':
SELECT to_tsvector('english', 'Relational database systems') @@
       to_tsquery('english', 'database <-> systems');
-- Evaluates to TRUE
```

---

## 6. Fuzzy Substring Matching with `pg_trgm`

Standard B-tree indexes cannot satisfy arbitrary wildcard queries (`WHERE name ILIKE '%substring%'`) because the prefix is unknown. The `pg_trgm` extension solves this by decomposing strings into 3-character slices:

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- The string 'cat' generates trigrams: '  c', ' ca', 'cat', 'at '
SELECT show_trgm('cat');

CREATE TABLE products (id SERIAL PRIMARY KEY, name TEXT NOT NULL);
INSERT INTO products (name) VALUES ('Apple MacBook Pro 16'), ('Sony Bravia OLED TV');

-- Create a Trigram GIN index:
CREATE INDEX idx_products_name_trgm ON products USING gin (name gin_trgm_ops);

-- Accelerates leading-wildcard queries:
EXPLAIN ANALYZE
SELECT * FROM products WHERE name ILIKE '%macbook%';
```

---

## 7. Architectural Seam: PostgreSQL FTS vs. Elasticsearch

PostgreSQL FTS and trigrams cover the search of many web applications without a second data store. However, specialized search engines become necessary at specific scale thresholds.

```mermaid
flowchart TD
    Query["Search Requirements Evaluation"] --> Scale{"Index no longer fits in RAM?"}
    Scale -->|Yes| ES["Graduate to Elasticsearch / OpenSearch"]
    Scale -->|No| Typo{"Complex multi-lingual morphology or typo-tolerant ranking?"}
    Typo -->|Yes| ES
    Typo -->|No| DualWrite{"Need cross-shard distributed inverted index?"}
    DualWrite -->|Yes| ES
    DualWrite -->|No| PG["Keep in PostgreSQL FTS + pg_trgm<br/>(Guarantees ACID, Zero Dual-Write Lag)"]
```

> [!NOTE]
> For distributed Lucene architectures, BM25 scoring engines, cross-cluster replication, and high-volume tokenization pipelines, there is optional reading: [technologies/elasticsearch](../../elasticsearch/README.md).

---

## 8. Then vs. Now: Semi-Structured Data & Search

| Capability | PostgreSQL $\le$ 14 | PostgreSQL 15–17 | PostgreSQL 18 | PostgreSQL 19 |
| :-- | :-- | :-- | :-- | :-- |
| **SQL/JSON** | Path language since 12 | Constructors since 16; `JSON_TABLE` and query functions since 17 | Same | More string methods in paths (`lower()`, `replace()`, `split_part()` and others) |
| **`json_array()` over an empty query** | Not available | Returns `NULL` (since 16) | Returns `NULL` | Returns `[]` |
| **`jsonb` subscripts** | Since 14 (`data['a']['b']`) | Same | Same | Same |
| **GIN index build** | Serial | Serial | Can use parallel workers | Same |
| **Text search stemmers** | Older Snowball rules | Same | Same | Several languages updated, including English and German: rebuild stored `tsvector` columns after an upgrade |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: GIN `fastupdate` pending-list spikes causing sudden tail-latency cliffs on write-heavy `jsonb` tables**

- **Naive assumption / failure mode:** Operators assume a GIN index spreads insert costs evenly like a B-tree and keep `fastupdate = on` with large `gin_pending_list_limit` (default 4 MB).
- **Mechanism and observable signal:** Incoming inserts accumulate in the unordered GIN pending list until a single unfortunate writer crosses `gin_pending_list_limit` and triggers a synchronous flush across posting lists; `EXPLAIN (ANALYZE, BUFFERS)` shows one `INSERT` or `UPDATE` taking seconds with heavy `shared dirtied`/`written` counts, while `SELECT` queries degrade while scanning the oversized pending list.
- **Production practice and trade-off:** Lower `gin_pending_list_limit` or schedule frequent autovacuum sweeps on high-churn tables (or disable `fastupdate` for read-latency-critical workloads); disabling `fastupdate` trades lower peak write throughput for predictable tail latency on both writes and searches.

**Case 2: `to_tsvector` language mismatch returning zero matches after changing query configs**

- **Naive assumption / failure mode:** Teams generate a stored `tsvector` column using `'english'` stemming and later query it with `to_tsquery('simple', ...)` or user-facing multi-lingual input without matching regconfig dictionaries.
- **Mechanism and observable signal:** `'running'` stems to `'run'` under `'english'` while `'simple'` emits `'running'`; the `@@` operator returns `false` silently with zero errors because lexeme tokens never collide, and query logs show empty result sets for obviously matching titles.
- **Production practice and trade-off:** Persist the exact regconfig column alongside the text (or use separate per-language generated vectors) and always pair indexing and querying dictionaries; multi-language indexes trade extra storage and GIN write overhead for correct morphological recall.

## Expert and Niche Boundary Cases

- **`jsonb` silently drops duplicate object keys keeping only the last value — Trigger:** Upstream APIs serialize duplicate JSON object keys (for example `{"status":"open","status":"closed"}`) into a `jsonb` column. **Observable signal:** Unlike `json`, which preserves raw text, `jsonb` collapses the duplicate pair to `{"status": "closed"}` with no error or warning. **Blast radius:** Webhook signature verification and audit-payload replay break if downstream logic hashes stored `jsonb` instead of raw `json`/`text`. **Decision/containment rule:** Store raw immutable wire payloads as `text`/`json` when byte-exact verification or duplicate detection is required, and project `jsonb` alongside for indexing. Proof: [`../examples/05-jsonb-fts.test.ts`](../examples/05-jsonb-fts.test.ts) › `"jsonb deduplicates repeated object keys keeping the last value while json preserves raw text"` — asserts `jsonb` retains `closed` while `json::text` preserves both `open` and `closed`.
- **`jsonb_path_ops` GIN index cannot accelerate `?` key-existence predicates — Trigger:** A team switches an existing `jsonb_ops` index to `jsonb_path_ops` to shrink index size while application queries still run `WHERE body ? 'tier'`. **Observable signal:** `EXPLAIN` omits `idx_docs_path` and falls back to sequential or alternative scans even with `enable_seqscan = off`. **Blast radius:** Sudden full-table scans and CPU saturation on deployments that drop `jsonb_ops` prematurely. **Decision/containment rule:** Audit `pg_stat_statements` for `?`, `?|`, and `?&` operators before migrating to `jsonb_path_ops`, or pair `@>` containment indexes with explicit expression indexes for required key checks. Proof: [`../examples/05-jsonb-fts.test.ts`](../examples/05-jsonb-fts.test.ts) › `"jsonb_path_ops GIN index cannot satisfy key-existence operator ? without fallback"` — asserts `EXPLAIN` skips `idx_docs_path` for `body ? 'tier'` and uses it for `body @> '{"tier":"gold"}'::jsonb`.
- **Phrase operator `<->` is order-sensitive and adjacency-strict — Trigger:** A user searches `database <-> systems` against text containing `systems database` or separated words. **Observable signal:** `@@` evaluates `false` for reversed order even though both lexemes appear in the `tsvector` positional array. **Blast radius:** Missed recall on free-text search boxes that feed raw user terms into `to_tsquery` with `<->`. **Decision/containment rule:** Use `websearch_to_tsquery` for user-supplied queries, and reserve `<->` / `<N>` for controlled phrase templates. Proof: [`../examples/05-jsonb-fts.test.ts`](../examples/05-jsonb-fts.test.ts) › `"tsquery phrase operator <-> enforces adjacency and rejects reversed word order"` — asserts forward phrase evaluates `true` and reversed word order evaluates `false`.
- **`JSON_TABLE` SQL/JSON projection boundary on nested arrays — Trigger:** Path expressions reference a parent scalar (`$.org`) inside an inner array row pattern (`$.items[*]`) without declaring `NESTED PATH`. **Observable signal:** In strict/lax evaluation, missing relative attributes under each array element evaluate to `NULL` rather than throwing a syntax error, while matching relative paths project typed rows cleanly. **Blast radius:** Silent `NULL` columns in ETL pipelines unpacking hierarchical JSON payloads into relational tables. **Decision/containment rule:** Wrap inner arrays in `NESTED PATH` (or pass parent attributes explicitly) and assert non-null columns via constraints or validation tests. Proof: [`../examples/05-jsonb-fts.test.ts`](../examples/05-jsonb-fts.test.ts) › `"JSON_TABLE projects nested JSON arrays into typed relational rows"` — asserts that `org` is `NULL` for both items with the row path `$.items[*]` and `Acme` with `NESTED PATH`.

## Continuity

- **Previous module:** [Module 04: Advanced SQL, CTEs, Window Functions & Analytics](04-advanced-sql-ctes-and-window-functions.md)
- **Next module:** [Module 06: Indexing Strategies, Access Methods & Physical Storage](06-indexing-in-depth.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) — Ordered route stop 5 (JSONB binary layout, GIN opclasses, FTS, `pg_trgm`).
- **More about the theory,** optional reading: [data-systems · Module 03 §2: Inverted Indexes and Text Retrieval: TF-IDF and BM25](../../../architecture/data-systems/modules/03-indexing-theory-and-vector-search.md#2-inverted-indexes-and-text-retrieval-tf-idf-and-bm25), about inverted-index and BM25 theory. This track adds PostgreSQL's `jsonb`, `tsvector`/`tsquery`, GIN opclasses, and `pg_trgm`.
- **More about the theory,** optional reading: [elasticsearch · Module 12 §5: Elasticsearch or PostgreSQL Full-Text Search?](../../elasticsearch/modules/12-lucene-internals-relevance-and-ecosystem.md#5-elasticsearch-or-postgresql-full-text-search), about the Lucene/Elasticsearch graduation seam. This track summarizes when ACID FTS stays inside PostgreSQL.

---

## Interview Drill

<details><summary>1. Explain the architectural and performance differences between `json` and `jsonb` data types in PostgreSQL.</summary>

`json` stores an exact copy of the input text, preserving formatting, whitespace, and duplicate keys. Every query inspecting a `json` column must parse the text from scratch, resulting in $O(N)$ CPU parsing overhead per read. In contrast, `jsonb` parses the document at write time into an internal decomposed binary format. Keys are sorted, whitespace is discarded, and duplicate keys are removed. `jsonb` supports binary search key lookup ($O(\log K)$) and GIN indexing, making it vastly superior for querying, filtering, and indexing.

More in [2. JSON vs. JSONB: Binary Internal Mechanics](#2-json-vs-jsonb-binary-internal-mechanics).

</details>

<details><summary>2. When should you use `jsonb_path_ops` instead of the default `jsonb_ops` in a GIN index?</summary>

`jsonb_ops` (the default) creates one index entry for every key and one for every value in the document. It supports containment (`@>`), JSONPath (`@?`, `@@`) and the key-existence operators (`?`, `?|`, `?&`). `jsonb_path_ops` computes a single 32-bit hash for each leaf path-value combination (e.g., hash of `$.address.zip = 94107`). It supports `@>`, `@?` and `@@` but no key-existence test. The index is usually much smaller and its hits are more specific. Use it when queries never use `?`, `?|` or `?&`.

More in [4. GIN Indexing for JSONB: `jsonb_ops` vs. `jsonb_path_ops`](#4-gin-indexing-for-jsonb-jsonb_ops-vs-jsonb_path_ops).

</details>

<details><summary>3. Why can't a standard B-tree index accelerate `WHERE description ILIKE '%engine%'`, and how does `pg_trgm` solve this?</summary>

A B-tree index sorts keys lexicographically from left to right. When a search query specifies a leading wildcard (`%engine%`), the prefix is unknown, preventing the B-tree from seeking to a specific starting position in the leaf pages; the engine must fall back to a full sequential table scan. The `pg_trgm` extension breaks strings into 3-character slices (trigrams). A GIN index on trigrams (`USING gin (description gin_trgm_ops)`) maps individual trigrams to the rows containing them. During a wildcard query, PostgreSQL extracts trigrams from the search pattern and looks each of them up in the index. It combines the posting lists into candidate rows and rechecks those against the pattern.

More in [6. Fuzzy Substring Matching with `pg_trgm`](#6-fuzzy-substring-matching-with-pg_trgm).

</details>

<details><summary>4. What is the function of the SQL/JSON standard `JSON_TABLE` function?</summary>

`JSON_TABLE` is a SQL:2016 standard function that maps complex, nested JSON data into a virtual relational table directly within a SQL query. It takes a JSON document and a path expression identifying array rows, and allows you to declare explicit SQL column names and types for each extracted attribute using `COLUMNS (name type PATH '...')`. This eliminates the need for procedural unpacking or complex JSON array unnesting.

More in [3. SQL/JSON Standard Functions & JSONPath](#3-sqljson-standard-functions--jsonpath).

</details>

<details><summary>5. At what architectural threshold should an engineering team graduate from PostgreSQL Full-Text Search to a dedicated engine like Elasticsearch?</summary>

Graduate to Elasticsearch/OpenSearch when:

1. Search volume or index size exceeds PostgreSQL's RAM, causing search queries to starve the transactional OLTP buffer pool.
2. The system requires more language analysis than PostgreSQL offers. PostgreSQL has Snowball stemmers, Ispell and Hunspell dictionaries (with basic splitting of compound words) and phonetic matching in `fuzzystrmatch`.
3. You require complex BM25 scoring with term frequency/inverse document frequency (TF/IDF) tuned across distributed shards.
4. You require multi-cluster distributed sharding and horizontal scaling for billions of log records or documents. Keep search in PostgreSQL when ACID transactional consistency and zero dual-write lag between the primary data and the search index are paramount.

More in [7. Architectural Seam: PostgreSQL FTS vs. Elasticsearch](#7-architectural-seam-postgresql-fts-vs-elasticsearch).

</details>
