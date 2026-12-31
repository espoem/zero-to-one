# Module 13: Analytical Modelling, Table Formats, Data Contracts, and dbt

An operational database answers "what is true now". An analytical one answers "what was true then, and how much". This module shows how to shape tables for that question, how to keep history, how files in object storage become a table with transactions, how a team changes such tables without breaking its readers, and how a pipeline fills them run by run.

[Module 02 §5](02-storage-engines-b-trees-and-lsm.md) explains columnar storage, and [Module 12 §1](12-architectural-decision-matrix-and-polyglot-persistence.md#1-workload-classification-oltp-olap-htap-search-and-in-memory) explains when a workload is analytical.

---

## 1. Facts, dimensions, and grain

**Definition.** A **fact table** stores measurements of events. A **dimension table** describes the things that take part in them: customer, product, day. The **grain** is the sentence that says what one row of the fact table is, for example "one line of one order".

Let $G$ be the set of key columns that the grain names. The table is correct if $G \to$ all other columns holds, so no two rows describe the same event.

```mermaid
flowchart LR
    C["dim_customer"] --> F["fct_order_lines<br/>one row per order line"]
    P["dim_product"] --> F
    D["dim_date"] --> F
    F --> R["revenue by city and month"]
```

This shape is a **star schema**. Design it in this order: choose the process, state the grain, then the dimensions, then the measures. Most wrong totals come from a grain that nobody wrote down.

Three kinds of measure behave differently when you add them up:

| Kind | Example | Sum over customers | Sum over days |
| :-- | :-- | :-- | :-- |
| Additive | Amount of an order | Correct | Correct |
| Semi-additive | Balance of an account | Correct | Wrong. Take the last value or an average |
| Non-additive | Margin in percent | Wrong | Wrong. Store both parts and divide after the sum |

Two rules prevent most errors:

- **Never join two fact tables directly.** An order with 3 lines and 2 payments gives 6 rows, so both sums are too high. Aggregate each fact to the same grain first, then join the results.
- **Use the same dimension for all facts.** If sales and support use one `dim_customer`, their results can be compared. This is a **conformed dimension**.

A star repeats values such as the name of the city. That breaks third normal form on purpose: a dimension is written by one job and read by many queries. In a column store, repeated values compress well. A **snowflake schema** normalises the dimensions and pays with more joins. **One big table** joins everything in advance. It reads fast, but a change of a dimension must rewrite the facts.

---

## 2. History of a dimension

A customer moves from Brno to Plzeň. In which city do last year's orders count? The answer is a decision of the business, and it has a name (SCD, slowly changing dimension):

| Type | What happens to the old value | Use it when |
| :-- | :-- | :-- |
| 1 | It is overwritten | The old value was an error, or nobody asks about the past |
| 2 | It stays in its own row with a validity interval | Old facts must keep the value of their day |
| 3 | It moves to a column such as `previous_city` | A report needs exactly one earlier value |

Type 2 needs half-open intervals $[from, to)$. The end of one version equals the start of the next, so each moment has at most one version:

| customer | city  | valid_from | valid_to   |
| :------- | :---- | :--------- | :--------- |
| 1        | Brno  | 2026-01-01 | 2026-01-08 |
| 1        | Plzeň | 2026-01-08 | `NULL`     |

A fact finds its version with `ordered_on >= valid_from AND (ordered_on < valid_to OR valid_to IS NULL)`. With `BETWEEN`, an order on 8 January would match both rows and count twice.

<!-- algorithm: RECORD_CHANGE lib=../examples/lib/dimension-history.ts#recordChange -->

```text
RECORD_CHANGE(history, value, at)
1  // invariant: history is sorted, each version ends where the next one starts
2  later   ← versions of history with valid_from > at
3  earlier ← versions of history with valid_from < at      // a version that starts at `at` is replaced
4  if earlier is not empty and its last version ends after `at` or is open then
5      end that version at `at`
6  if later is empty then end ← open
7  else end ← valid_from of the first version in later
8  return earlier, (value, at, end), later
```

**Optimizations:**

- A binary search finds the position in $O(\log n)$ instead of $O(n)$. Histories of one key are short, so the example does not need it.
- A warehouse applies all changes of a day with one `MERGE`. It reads the table once, but it must first keep only one change per key and time, or the statement fails or picks a row by chance.
- Neighbours with the same value can be joined to save rows. Do this only in the copy for reading. The next paragraph shows why.

**A repeated value is information.** The source reports Brno on day 1 and again on day 5. A program that ignores the second report stores one version. If a late change to Praha for day 3 arrives now, the history says Praha from day 3 on, although the customer was in Brno on day 5. The example keeps every report and merges only for reading. The tests check that the order of arrival never changes the result.

Implementations: [TypeScript](../examples/lib/dimension-history.ts), [Python](../examples/python/lib/dimension_history.py), [Scala](../examples/scala/lib/DimensionHistory.scala). Tests: [TypeScript](../examples/dimension-history.test.ts), [Python](../examples/python/test_dimension_history.py), [Scala](../examples/scala/DimensionHistory.test.scala). The [model](../examples/tla/14-dimension-history.tla.ts) checks that versions have no gap and no overlap.

---

## 3. From files to a table

Analytical data often lies in object storage as Parquet files. A Parquet file is split into **row groups**, and each row group stores its columns separately. The footer of the file holds the smallest and largest value of each column in each row group, so a reader can skip row groups that cannot match.

A folder of Parquet files is not a table yet. It has four problems:

1. **No atomic change.** A job that replaces ten files can stop after five. Readers then see a mix.
2. **No isolation.** A query lists the folder, and a compaction deletes a file before the query opens it.
3. **No schema.** Each file has its own. A renamed column looks like a deleted one and a new one.
4. **Slow planning.** The reader lists all files to find the few that it needs.

### Compression codecs

Parquet compresses the data inside each page, not the file as a whole. A reader can therefore read one row group without the others, whatever the codec. The [list of codecs](https://github.com/apache/parquet-format/blob/master/Compression.md) covers a range between compression ratio and processing cost: a smaller file costs less storage and network, but can cost more CPU.

| Codec | Choice |
| :-- | :-- |
| Snappy | [Aims for speed, not for the smallest output](https://github.com/google/snappy/blob/main/README.md) |
| GZIP, ZSTD | Other points in the range. Measure ratio and time on your own data |
| LZ4 | Deprecated in Parquet. `LZ4_RAW` replaces it |

For a whole file that is compressed, ask whether it is **splittable**: can a second worker start to read in the middle? In Hadoop, a codec that can do this implements [`SplittableCompressionCodec`](https://hadoop.apache.org/docs/stable/api/org/apache/hadoop/io/compress/SplittableCompressionCodec.html), for example bzip2. A container format solves it differently: an [Avro object container file](https://avro.apache.org/docs/1.12.0/specification/#object-container-files) compresses blocks and puts synchronisation markers between them.

---

## 4. Table formats

**Definition.** A **table format** is a set of metadata files that says which data files belong to each version of a table. Data and metadata files never change after they are written. The only change is the pointer to the current version.

```mermaid
flowchart TD
    CAT["Catalog: pointer to the current metadata"] --> M["Table metadata: schemas, partition specs, snapshots"]
    M --> S1["Snapshot 1"]
    M --> S2["Snapshot 2 (current)"]
    S1 --> L1["Manifest A"]
    S2 --> L1
    S2 --> L2["Manifest B"]
    L1 --> D1["data-1.parquet"]
    L2 --> D2["data-2.parquet"]
```

Snapshot 2 uses manifest A again, so a small commit writes little metadata. The picture shows Apache Iceberg. Delta Lake writes numbered JSON files into `_delta_log` instead, and each one lists the files that a commit added and removed.

**Commit.** A writer prepares its files, then asks for one atomic step: "set the pointer to my version if it still points to the version that I read". This is optimistic concurrency.

<!-- algorithm: COMMIT_CHANGE lib=../examples/lib/table-format-commit.ts#commitChange -->

```text
COMMIT_CHANGE(catalog, change, attempts)
1  for attempt ← 1 to attempts do
2      // invariant: nothing of `change` is visible to readers yet
3      base ← LOAD(catalog)
4      if a file that change removes is not in base then return conflict
5      next ← base without the removed files, with the added files, version base.version + 1
6      if SWAP(catalog, base.version, next) then return committed      // atomic compare-and-set
7  return gave-up
```

**Optimizations:**

- The data files are written before line 1, once. A retry repeats only the metadata, so it is fast even for a large change.
- The check in line 4 depends on the operation. An append has nothing to check and can always be repeated. A rewrite must check that its input is still there.
- Waiting for a random time between attempts lowers the number of lost swaps when many writers compete.

What happens without each check? Without the comparison in line 6, the second writer overwrites the first, and an acknowledged append is gone. Without line 4, a compaction brings back the old version of a row that another writer has updated. The [model](../examples/tla/15-table-format-commit.tla.ts) checks both, with a broken copy for each.

Implementations: [TypeScript](../examples/lib/table-format-commit.ts), [Python](../examples/python/lib/table_format_commit.py), [Scala](../examples/scala/lib/TableFormatCommit.scala). Tests: [TypeScript](../examples/table-format-commit.test.ts), [Python](../examples/python/test_table_format_commit.py), [Scala](../examples/scala/TableFormatCommit.test.scala).

[`test_table_formats.py`](../examples/table-formats/test_table_formats.py) shows the same on real tables in a local folder. PyIceberg repeats a lost append by itself and raises `ValidationException` for the overwrite. Delta Lake raises `CommitFailedError`.

### What the versions give you

- **Snapshot reads.** A query keeps the snapshot with which it started.
- **Time travel.** You can read an old snapshot by its id, until it expires.
- **Schema changes without a rewrite.** Iceberg stores a number for each column. A rename changes the name in the metadata and keeps the number, so the old files stay valid.
- **Partitions as metadata.** Iceberg computes the partition from a column, for example `day(ordered_at)`. A query filters on `ordered_at` and needs no knowledge of the folders. The rule can change later, and old files keep the old rule.

### Updates and deletes

|  | Copy on write | Merge on read |
| :-- | :-- | :-- |
| An update of one row | Rewrites the whole data file | Writes a small list of deleted positions and a new file |
| Reads | Fast | Must apply the lists |
| Fits | Few updates, many reads | Frequent small updates |

Both formats can store the deleted positions as a bitmap, the **deletion vector**. Iceberg has it since version 3 of the format.

### Work that never ends

Every commit leaves files behind. Three jobs must run regularly, or the table becomes slow and expensive:

1. **Compaction** joins small files. A stream that commits every minute creates 1,440 files a day for each partition.
2. **Expiry of snapshots** removes old versions. Until then, "deleted" data is still in storage. A request to erase personal data is not done before the expiry.
3. **Removal of orphan files** deletes files of writers that failed. Keep files younger than the longest job, because the job has written its files but not committed them.

---

## 5. Data contracts

**Definition.** A **data contract** is an agreement between the producer and the readers of a dataset: its schema, meaning, quality rules, freshness and owner. It is a file in version control, and a program checks it.

The Open Data Contract Standard (ODCS, 3.2.0) describes such a file in YAML. This is the part that matters most:

```yaml
apiVersion: v3.2.0
kind: DataContract
id: shop.revenue_by_city
version: 1.0.0
status: active
schema:
  - name: revenue_by_city
    description: One row per city, by the city where the customer lived on the day of the order
    properties:
      - name: city
        logicalType: string
        required: true
      - name: revenue
        logicalType: integer
        description: Whole crowns, without tax
```

Where you check the contract decides what it is worth:

| Place | It catches | It misses |
| :-- | :-- | :-- |
| CI of the producer | A change of schema, before the release | Bad values |
| Before the table is published | Wrong types and values in the new data | Nothing that the rules name, but the data is late |
| Monitoring after the release | Late or missing data | Readers have already seen the error |

The rules for compatible changes are those of [Module 10](10-encoding-serialization-and-schema-evolution.md). One difference matters: a change of **meaning** passes every schema check. If `revenue` starts to include tax, the type is the same and all reports are wrong. Publish a new column or a new version of the table, and give readers a date for the change.

---

## 6. dbt: transformations as a tested program

dbt runs `SELECT` statements in the right order and stores the results as tables or views. It does not load data into the warehouse, and it does not run on a schedule by itself. Each file in `models/` is one table. `{{ ref('fct_orders') }}` names another model, and from these references dbt builds a graph.

The project in [`examples/dbt`](../examples/dbt/dbt_project.yml) uses DuckDB, so it needs no server:

```mermaid
flowchart LR
    RC["raw_customers"] --> H["customers_history<br/>snapshot, SCD type 2"]
    RO["raw_orders"] --> F["fct_orders<br/>incremental"]
    H --> R["revenue_by_city<br/>contract"]
    F --> R
```

```bash
cd architecture/data-systems/examples/dbt
mise exec -- uv sync
mise exec -- uv run dbt build --profiles-dir .
```

`dbt build` runs seeds, snapshots, models and tests in the order of the graph. If a test fails, the models after it are skipped, so bad data does not spread.

| Building block | What it does | What to know |
| :-- | :-- | :-- |
| Snapshot | Stores history as SCD type 2 | It sees only the state at each run. Two changes between two runs become one |
| Incremental model | Processes only new rows | It needs a unique key and a window for late rows |
| Data test | Checks the stored data after a build | A query that returns the wrong rows. No rows means success |
| Unit test | Checks the SQL with fixed input rows | Run it in CI, not in production |
| Model contract | Compares names and types before the build | Which constraints the database enforces depends on the platform |

### The incremental model and late rows

```sql
{% if is_incremental() %}
where ordered_on >= (select max(ordered_on) - 3 from {{ this }})
{% endif %}
```

The model reads the last three days again. An order that is ten days late is never read. The test proves it: the order is missing after the normal build and appears after `--full-refresh`. A longer window costs more on each run, so measure how late your rows are and add a regular full build or a test that compares counts with the source.

A snapshot ignores `--full-refresh`, because its history exists nowhere else. For the same reason, back it up and keep it in its own schema.

### dbt v2

> [!NOTE]
> Since version 2, `pip install dbt` installs a free distribution under its own licence. `dbt-oss` is the open-source part under Apache 2.0, without the SQL analysis, `dbt lint` and the editor support. The example uses `dbt-oss` 2.0.15.

---

## 7. ETL, ELT, and where the data lives

Both move data from sources to an analytical store: **E** extracts, **T** transforms, **L** loads. The difference is [where the transformation runs](https://docs.getdbt.com/terms/elt).

|  | ETL | ELT |
| :-- | :-- | :-- |
| Transformation runs | Outside the warehouse, before the load | Inside the warehouse, after the load |
| Raw data in the warehouse | No | Yes |
| A new or fixed rule | Needs the source or a staging copy again | Runs again on the stored raw data |
| Sensitive data | Can be removed or masked before it lands | Lands first, so it needs access rules, retention and erasure |
| Compute | A separate system to run | The warehouse, which you pay for |

A mix is normal: drop or hash personal data before the load, and do the modelling after it. [dbt](#6-dbt-transformations-as-a-tested-program) covers the T of ELT.

| Store | What it is |
| :-- | :-- |
| **Data lake** | Cheap storage with a file interface for raw data in open formats. The reader applies the schema |
| **Data warehouse** | A database for analysis. The schema is applied on write |
| **Lakehouse** | [Low-cost, directly accessible storage that also has warehouse features](https://www.cidrdb.org/cidr2021/papers/cidr2021_paper17.pdf), such as transactions, versions, indexes, caching and query optimisation |
| **Data mart** | Tables that are ready for readers. In dbt, [a mart stands for one business entity, such as an order, at its own grain](https://docs.getdbt.com/best-practices/how-we-structure/4-marts), and projects often group marts by department |

Iceberg and Delta Lake are table formats. A table format is the metadata layer of a lakehouse, not the whole lakehouse. The lakehouse also needs storage, engines, a catalog and access control.

---

## 8. Pipeline runs: intervals, retries, and backfill

A scheduled job processes a slice of time. That slice is the [**data interval**](https://airflow.apache.org/docs/apache-airflow/stable/core-concepts/dag-run.html#data-interval), for example the orders of 8 January, written $[from, to)$. A run belongs to its interval, not to the moment at which it starts. A run for 8 January that starts in March must read and write 8 January. Code that calls `now()` to choose its input breaks this rule. (The term is from Airflow. How Airflow derives the interval depends on the timetable of the DAG.)

The tasks of a run form a **directed acyclic graph**: a task starts after all its upstream tasks. A cycle has no first task, so it is refused before anything runs.

```mermaid
flowchart LR
    S["source rows of the interval"] --> T["tasks in graph order"]
    T --> G["staged output<br/>no reader sees it"]
    G --> A{"audit passes?"}
    A -->|"yes"| P["replace the partition<br/>in one step"]
    A -->|"no"| K["old partition stays"]
```

**Idempotent output.** A run must give the same table if it runs once or five times. An append adds the rows again. Replacing the whole partition of the interval does not. This holds only if the output depends on nothing but the input of the interval and the code version, and if one run at a time writes the partition. Airflow gives [the same advice](https://airflow.apache.org/docs/apache-airflow/stable/best-practices.html): read and write a specific partition.

**Write, audit, publish.** A run writes to a staging place, checks the result there, and only then makes it visible in one atomic step. Readers never see a partition that failed its checks. They see the old one, which may be stale, so monitor freshness too. With Iceberg, the staging place can be an [audit branch](https://iceberg.apache.org/docs/latest/branching/#audit-branch) that `main` is fast-forwarded to after the checks.

<!-- algorithm: RUN_PARTITION lib=../examples/lib/partition-pipeline.ts#executeRun -->

```text
RUN_PARTITION(store, tasks, audit, interval, attempts)
1  order the tasks so that each follows its upstream tasks, or refuse a cycle
2  for attempt ← 1 to attempts do
3      // invariant: readers see the partition as it was before this call
4      rows ← compute all tasks for interval, in this order
5      if a task failed then continue
6      STAGE(store, interval, rows)                // replaces earlier staged rows
7      if audit(rows) then atomically replace the partition with rows and return published
8      return audit-failed                         // the same input would fail again
9  return failed
```

**Optimizations:**

- A retry of one failed task instead of the whole run saves the work of the earlier tasks. It needs their outputs to be stored, and each of them to be idempotent. The example keeps it simple and repeats the run.
- The order in line 1 takes $O(n^2 (d + 1))$ time here for $n$ tasks with $d$ upstream tasks each. A queue of tasks with no waiting upstream (Kahn's algorithm) takes time linear in tasks plus edges and needs a list of downstream tasks. Graphs of a few hundred tasks do not need it.
- Publishing by a change of metadata, not by copying files, keeps the atomic step short for any size.

A **retry** repeats a run that failed, soon after it, for the same interval. A **backfill** creates runs for a range of past intervals, for example after a bug fix or for a new table.

<!-- algorithm: BACKFILL lib=../examples/lib/partition-pipeline.ts#runBackfill -->

```text
BACKFILL(store, tasks, audit, from, to, limit, newest_first)
1  order the tasks so that each follows its upstream tasks, or refuse a cycle
2  queued ← intervals of [from, to), reversed if newest_first
3  running ← empty
4  while queued or running is not empty do
5      // invariant: size of running ≤ limit, and no interval has two active runs
6      while size of running < limit and a queued interval can be claimed do
7          claim it, move it from queued to running
8      if running is empty then return              // the rest is held by other runs
9      i ← any interval of running
10     RUN_PARTITION(store, tasks, audit, i, 3)
11     if an error occurred then release all intervals of running and raise it
12     release i, remove it from running
```

**Optimizations:**

- A higher limit shortens the backfill and takes capacity from the daily runs and from the source.
- Newest first brings back the data that people read now. Oldest first is needed if an interval reads the output of the one before it. Such a chain cannot run in parallel.
- A range can skip intervals that are already correct. This saves work, but needs a reliable record of the code version of each partition.

The picture shows the three rules of this section with small numbers: which day a late run reads, what a repeated run does to the table, and how the dependency between days changes the length of a backfill.

![The run for 8 January is repeated on 10 January and still reads 8 January; a repeated append gives six rows and a replacement three; five independent days take three rounds with a limit of two runs, a chain of days takes five](../assets/13-runs-retries-and-backfill.svg)

Decide these points before a large backfill:

- **Concurrency.** Airflow has [a separate limit for the runs of a backfill, an option to run newest first, and a choice of which existing runs to repeat](https://airflow.apache.org/docs/apache-airflow/stable/core-concepts/backfill.html).
- **Code version.** Today's code on last year's data can fail on an old schema or change numbers that were already reported. Choose the version on purpose, and record it.
- **Late data.** A repeated run of an interval includes rows that arrived after the first run, so its totals can change. Tell the readers.
- **Retention.** A backfill works only while the source still has the input of the interval.

The library simulates the limit in one process. The tests check that any order of finishing gives the same final table, and the [model](../examples/tla/16-partition-pipeline.tla.ts) checks the audit, the replacement and the limit, with a broken copy for each rule.

Implementations: [TypeScript](../examples/lib/partition-pipeline.ts), [Python](../examples/python/lib/partition_pipeline.py), [Scala](../examples/scala/lib/PartitionPipeline.scala). Tests: [TypeScript](../examples/partition-pipeline.test.ts), [Python](../examples/python/test_partition_pipeline.py), [Scala](../examples/scala/PartitionPipeline.test.scala). For the engine that computes a large run, see [Module 11: batch engines](11-stream-processing-and-event-logs.md#batch-engines-micro-batches-and-continuous-processing).

---

## 9. Data quality, observability, and governance

A quality rule is useful only if a program can measure it. The [Open Data Contract Standard](https://bitol-io.github.io/open-data-contract-standard/latest/data-quality/) names seven dimensions to classify rules. The checks below are examples for a table of orders:

| Dimension    | One measurable check                                       |
| :----------- | :--------------------------------------------------------- |
| Accuracy     | The sum of amounts per day equals the total of the ledger  |
| Completeness | The share of rows without `customer_id` is 0               |
| Conformity   | Each `currency` is in the list of allowed codes            |
| Consistency  | Each `customer_id` exists in `dim_customer`                |
| Coverage     | The count of orders per day equals the count in the source |
| Timeliness   | The newest row is less than 2 hours old                    |
| Uniqueness   | No key of the grain appears twice                          |

- **Block or warn.** Block publication if wrong data is worse than late data, for example a duplicate key. Warn if readers can use the data and a person should look, for example a small rise of missing optional values. dbt has [`severity` and thresholds](https://docs.getdbt.com/reference/resource-configs/severity) for this.
- **Profile first.** Before you write a check, measure the real data: row counts, share of nulls, distinct values, smallest and largest value. A guessed threshold alerts every day or never.
- **Freshness and volume.** A check on rows cannot see rows that are missing. Alert when the newest data is too old ([dbt source freshness](https://docs.getdbt.com/docs/deploy/source-freshness)), and when the row count of an interval is far from the usual range.
- **Lineage** is [the record of where data comes from and where it goes](https://docs.getdbt.com/terms/data-lineage). Use it for impact analysis: before you change a column, list what reads it. After a failure, list what has to run again. A job outside the recorded graph is invisible to it.
- **Data catalog.** It holds metadata that helps people find and understand data. [dbt Catalog](https://docs.getdbt.com/docs/explore/explore-projects), for example, lets developers, analysts and consumers discover the resources of a project, with their details, lineage and health signals. It is not the catalog of [§4](#4-table-formats), which holds the pointer to the current version of a table and takes part in each commit.
- **Governance.** Each dataset has a named owner who answers for it, and access rules that say who may read which columns. Without an owner, nobody acts on a warning.

Which check finds which fault, and what happens then:

```mermaid
flowchart TD
    A{"Did the rows of the interval arrive?"} -->|"no: found by freshness and volume"| N["alert the owner<br/>the table keeps the old rows"]
    A -->|"yes"| B{"Do checks on the rows pass?"}
    B -->|"yes"| P["publish"]
    B -->|"no"| C{"Is wrong data worse<br/>than late data?"}
    C -->|"yes, for example a duplicate key"| K["block<br/>the old partition stays"]
    C -->|"no, for example a few more missing optional values"| W["publish and warn"]
    class P,W good
    class N,K bad
    classDef good fill:#f0fdf9,stroke:#0f766e,color:#065f46
    classDef bad fill:#fef2f2,stroke:#dc2626,color:#991b1b
```

Where to check and what to agree on is in [§5](#5-data-contracts). How dbt runs tests is in [§6](#6-dbt-transformations-as-a-tested-program).

---

## Then vs. now

| Topic | Earlier | Now |
| :-- | :-- | :-- |
| Tables on files | Folders of the Hive metastore, one folder per partition | Table formats with snapshots. Iceberg marks the commit by renaming a file as deprecated and removes it in version 4 |
| Deletes in Iceberg | Position and equality delete files (version 2) | Deletion vectors (version 3). Version 4 is not adopted yet |
| dbt | `dbt-core` 1.x in Python, one adapter package for each database | v2 in Rust. Version 1.12 can test a project with `--use-v2-parser`, and v1 is still supported |
| dbt snapshots | `{% snapshot %}` blocks in SQL files | YAML files since 1.9 |
| `invalidate_hard_deletes=true` | Closes the version of a deleted row | `hard_deletes: invalidate`, or `new_record` to add a row that marks the deletion. Both use the time of the snapshot run, because dbt does not know when the row was deleted |

**Migration to dbt v2:** first run version 1.12 without deprecation warnings, because v2 has removed what 1.x only warned about. Then give each version its own copy of the target and the same frozen source, run both, and compare the tables. Do not install `dbt-oss`, `dbt` and `dbt-core` into one environment, because all of them provide the command `dbt`.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Revenue is six times too high for some orders**

- **Naive assumption / failure mode:** Orders, their lines and their payments are joined in one query, and the amount of the order is summed.
- **Mechanism and observable signal:** An order with 3 lines and 2 payments gives 6 rows. The total differs from the ledger for every order where lines × payments is greater than 1.
- **Production practice and trade-off:** Write down the grain, aggregate each fact to it first, and test the uniqueness of the key. The extra step costs a query and makes the join safe.

**Case 2: The history of customers has a hole that nobody can fill**

- **Naive assumption / failure mode:** A team drops the snapshot table and expects `--full-refresh` to build it again.
- **Mechanism and observable signal:** The source stores only the current state. All customers have one version that starts at their last update, and old revenue moves to new cities or disappears.
- **Production practice and trade-off:** Keep snapshots in a schema that only the job can change, and back them up. If every change matters, read the change log of the source instead, which costs more to operate.

**Case 3: Queries become slower every week, although the data hardly grows**

- **Naive assumption / failure mode:** A stream writes to the table every minute, and no job maintains the table.
- **Mechanism and observable signal:** Planning reads thousands of small files. The number of files grows by 1,440 a day, and the time before the first row grows with it.
- **Production practice and trade-off:** Commit less often, compact on a schedule and expire snapshots. Compaction competes with updates of the same files, so run it on partitions that are no longer written.

**Case 4: A repeated run doubles the revenue of one day**

- **Naive assumption / failure mode:** The job appends its result and takes the day from the clock, and the team expects that a second run is harmless.
- **Mechanism and observable signal:** A rerun adds the same rows again, or writes the rows of today while it should repair last Tuesday. Uniqueness checks fail, or the total of one day is twice the ledger.
- **Production practice and trade-off:** Pass the data interval to the run, and replace its partition after an audit. Each rerun then rewrites the whole interval, even for one wrong row.

---

## Expert and Niche Boundary Cases

- **Late change after a repeated value — Trigger:** the loader drops reports that do not change the value. **Observable signal:** a value that ended is still valid after a late change. **Blast radius:** all facts of that key after the late change. **Decision/containment rule:** store every report and merge only for reading. Proof: [`../examples/dimension-history.test.ts`](../examples/dimension-history.test.ts) › `"dropping a change that repeats the value gives a wrong answer after a late change"`, which asserts Praha instead of Brno.
- **Compaction against an update — Trigger:** a compaction reads a file, and another writer replaces it before the commit. **Observable signal:** the commit fails with a conflict. **Blast radius:** the work of the compaction is lost, and the data stays correct. **Decision/containment rule:** let the compaction fail and run it again on new input. Proof: [`../examples/table-format-commit.test.ts`](../examples/table-format-commit.test.ts) › `"a rewrite of a file that another writer replaced is a conflict"`, which asserts `conflict` and the file of the other writer.
- **Commit with an unknown result — Trigger:** the catalog swaps the pointer, and its answer is lost. **Observable signal:** the writer sees a timeout. **Blast radius:** a repeated append stores the rows twice. **Decision/containment rule:** write your own id into the properties of the snapshot at the first attempt. Before a new append, look for this id in the snapshots of the table. Proof: non-executable — the example catalog answers inside one process, so an answer cannot be lost.
- **Erased data in old snapshots — Trigger:** a row with personal data is deleted. **Observable signal:** time travel still returns it. **Blast radius:** every snapshot that has not expired, and every copy. **Decision/containment rule:** within the legal deadline, rewrite the files that still contain the row, expire the snapshots, also those of tags and branches, and remove the old files. A delete that only marks rows leaves the data in the current file. Proof: non-executable — the test shows only that an old snapshot returns the row; expiry depends on the maintenance of the platform.

---

## Continuity

- **Previous module:** [Module 12: Architectural Decision Matrix, Workload Characterization, and Polyglot Persistence](12-architectural-decision-matrix-and-polyglot-persistence.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — Stop 13 of 13, the last stop of the ordered route. It applies the storage, commit and encoding rules of the earlier modules to analytical tables.
- **Cross-track ownership (optional reading):** [distributed-systems · Module 09 §2](../../../architecture/distributed-systems/modules/09-distributed-transactions-and-atomic-commit.md#2-two-phase-commit-2pc-protocol-and-the-blocking-flaw) owns atomic commit across several systems. This module covers the commit of one table.

---

## Interview Drill

<details><summary>1. What is the grain of a fact table, and what goes wrong without it?</summary>

The grain says what one row is. Without it, people join tables of different grain, rows multiply, and sums are too high. State it first, then test that its key is unique. See [§1](#1-facts-dimensions-and-grain).

</details>

<details><summary>2. When do you choose SCD type 1 and when type 2?</summary>

Type 1 overwrites and fits corrections. Type 2 adds a row for each change and fits questions about the past. The choice belongs to the business, because it changes the reported numbers. See [§2](#2-history-of-a-dimension).

</details>

<details><summary>3. Why are the validity intervals half-open?</summary>

The end of one version equals the start of the next, so each moment has at most one version. With closed intervals a fact on the boundary matches two versions and counts twice.

</details>

<details><summary>4. How does a table format give atomic commits on object storage?</summary>

All files are immutable. The writer creates new ones and then publishes them in one atomic step. Iceberg swaps a pointer in the catalog, and Delta Lake creates the next entry of its log. Readers see the old version or the new one, never a mix. See [§4](#4-table-formats).

</details>

<details><summary>5. Two writers commit at the same time. When can the loser simply retry?</summary>

An append can always be repeated on the new version. A rewrite or a delete of certain files must check against the newest version, as part of the commit, that these files are still in the table and that nobody deleted rows from them or added matching rows. If the check fails, it must read the data again.

</details>

<details><summary>6. An incremental model misses rows. How do you find out, and what do you do?</summary>

Compare counts with the source for each day. The usual cause is a row that arrives later than the window. Make the window longer than the largest delay that you accept, with a margin for the time between runs. A unique key prevents duplicates in the overlap. Add an alert for later rows and a regular full build. See [§6](#the-incremental-model-and-late-rows).

</details>

<details><summary>7. What can a schema check not catch?</summary>

A change of meaning, for example a price that now includes tax. Names and types stay the same. The contract must describe the meaning, and a new meaning needs a new column or version. See [§5](#5-data-contracts).

</details>

<details><summary>8. A task of the run for 8 January fails and runs again on 10 January. Which data does it process?</summary>

The data of 8 January. A run belongs to its data interval, so the code takes the interval as input and never derives it from the clock. See [§8](#8-pipeline-runs-intervals-retries-and-backfill).

</details>

<details><summary>9. You fixed a bug and must recompute one year. What do you decide before you start?</summary>

That the output is replaced per partition, how many runs may run at once, the order, which code version runs, whether the source still has the input, and who is told that totals will change. Staged output and an audit keep bad partitions away from readers. See [§8](#8-pipeline-runs-intervals-retries-and-backfill).

</details>

<details><summary>10. All checks on the rows of the published table pass, but the dashboard shows yesterday's numbers. Which checks were missing?</summary>

Checks of freshness and volume. A check on rows says nothing about rows that never arrived, and a failed audit leaves the old partition in place. See [§9](#9-data-quality-observability-and-governance).

</details>
