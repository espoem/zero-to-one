# Module 09 — Kafka Connect and Change Data Capture

Much of the data in Kafka comes from a database, and much of it goes to another one. You could write a producer and a consumer for each case. Kafka Connect is a ready-made program for this work: you send it a configuration, and it runs the copying, keeps the positions and restarts the work when a machine fails.

**After this module you can:**

- explain what a worker, a connector and a task do;
- start, watch, stop and repair a connector with the REST interface;
- decide what happens to a record that cannot be processed;
- copy a PostgreSQL table to Kafka with change data capture;
- send events from an outbox table;
- say when a record may arrive twice.

**You need:** [Module 04](04-consumers-groups-offsets-and-rebalancing.md), [Module 06](06-transactions-and-exactly-once-processing.md) and basic SQL. The examples use Kafka Connect 4.4 with Debezium 3.8 and PostgreSQL 18. Kafka Connect is part of Apache Kafka; Debezium is a separate open-source project that provides connectors.

---

## 1. Workers, connectors and tasks

```mermaid
flowchart LR
    A[("PostgreSQL")] --> S["Source task"]
    subgraph W["Kafka Connect workers"]
        S
        K["Sink task"]
    end
    S --> T["Kafka topic"]
    T --> K
    K --> B[("Other database")]
```

- A **worker** is a Java process. Several workers with the same `group.id` form a Connect cluster and share the work.
- A **connector** is a configuration with a name. A **source connector** copies data into Kafka, a **sink connector** copies data out of Kafka.
- A **task** does the copying. The connector divides the work into at most `tasks.max` tasks, and each task runs in its own thread on one of the workers.
- A **plugin** is the Java code of a connector. Install it on every worker in a directory named in `plugin.path`.

How far you can scale depends on the kind of connector. The tasks of a sink share the partitions of the topic like the members of a consumer group, so more tasks than partitions are useless. Debezium for PostgreSQL always uses one task, because one task reads the log of the database in order.

A cluster in **distributed mode** needs no local files for its state. It keeps its state in three compacted topics:

| Topic                  | Content                                | Partitions            |
| ---------------------- | -------------------------------------- | --------------------- |
| `config.storage.topic` | Configurations of connectors and tasks | Exactly 1             |
| `offset.storage.topic` | Positions of the **source** connectors | Many, 25 by default   |
| `status.storage.topic` | States of connectors and tasks         | Several, 5 by default |

A sink connector stores its positions as normal consumer offsets in the group `connect-<name>`. The tools from [Module 04](04-consumers-groups-offsets-and-rebalancing.md) show its lag. **Standalone mode** is one process with a local offset file. It suits a laptop or an agent on one machine, but nothing takes over when it stops.

**When a worker disappears,** its tasks do not move at once. Connect waits for `scheduled.rebalance.max.delay.ms`, five minutes by default, because most workers come back after a restart. During this time these tasks do not run. A shorter delay repairs a crash sooner, but a slow restart then moves the tasks twice.

---

## 2. The path of a record

```mermaid
flowchart LR
    X[("Source system")] --> P["Source connector"] --> T1["Transformations"] --> C1["Converter"] --> K["Kafka: bytes"]
    K --> C2["Converter"] --> T2["Transformations"] --> S["Sink connector"] --> Y[("Target system")]
```

Inside Connect, a record is a structure with typed fields. The parts around it can be exchanged:

- A **converter** translates between that structure and the bytes in Kafka. JSON, Avro and Protobuf converters exist. You can combine any connector with any converter, as long as the connector gets the types it needs.
- A **single message transformation** changes one record: it renames a field, removes a password, chooses another topic. It sees only this one record. For joins and sums you need a stream processor, for example Kafka Streams.

**The converter must fit the bytes in the topic.** This is one of the first errors most people meet. A sink with the Avro converter fails on a JSON topic with "Unknown magic byte". The converter describes the format in Kafka, not the format of the target system.

The JSON converter has a trap of its own. A sink for a relational database needs the type of each field. Plain JSON does not contain it. With `value.converter.schemas.enable=true` each message carries its schema, which is often larger than the data:

```json
{
  "schema": {
    "type": "struct",
    "fields": [{ "field": "id", "type": "string", "optional": false }]
  },
  "payload": { "id": "o-1" }
}
```

**Settings of a converter need the converter.** The worker has a default converter, and a connector may replace it. If the connector sets only `value.converter.schemas.enable` and not `value.converter`, Connect ignores the setting without a warning and uses the converter of the worker. Our first test failed for this reason.

For topics of any size use Avro or Protobuf with a schema registry ([Module 08](08-schemas-avro-protobuf-and-json-schema.md)).

---

## 3. Working with the REST interface

Start a worker, PostgreSQL and Kafka:

```sh
docker compose --profile connect up -d --wait
curl http://localhost:8083/connector-plugins
```

Create a connector. The table `orders` with the columns `id` and `state` must exist in the target, because this sink does not create tables by default. `PUT` on the configuration creates or updates, so a pipeline can send the same file again and again:

```sh
curl -X PUT http://localhost:8083/connectors/orders-sink/config \
  -H 'content-type: application/json' \
  -d '{
    "connector.class": "io.debezium.connector.jdbc.JdbcSinkConnector",
    "topics": "orders",
    "connection.url": "jdbc:postgresql://postgres/shop",
    "connection.username": "postgres",
    "connection.password": "postgres",
    "insert.mode": "upsert",
    "primary.key.mode": "record_value",
    "primary.key.fields": "id",
    "value.converter": "org.apache.kafka.connect.json.JsonConverter",
    "value.converter.schemas.enable": "true"
  }'
```

| Task | Request |
| --- | --- |
| Is it healthy? | `GET /connectors/orders-sink/status` |
| Restart what has failed | `POST /connectors/orders-sink/restart?includeTasks=true&onlyFailed=true` |
| Interrupt, keep connections open | `PUT …/pause`, then `PUT …/resume` |
| Interrupt and release everything | `PUT …/stop`, then `PUT …/resume` |
| Show positions | `GET …/offsets` |
| Delete positions | `DELETE …/offsets`, only after `stop` |
| Change positions | `PATCH …/offsets`, only after `stop`; the body has the form that `GET …/offsets` returns |

**A connector can be `RUNNING` while its work has stopped.** The connector and each task have their own state. When a task fails, the connector stays `RUNNING`, and Connect does not start the task again. Monitor the states of the tasks:

```json
{
  "connector": { "state": "RUNNING" },
  "tasks": [{ "id": 0, "state": "FAILED", "trace": "…Tolerance exceeded in error handler…" }]
}
```

**Protect this interface.** It has no login by default. Whoever reaches it can read passwords from configurations and make a worker run code. Allow access only from trusted machines. Keep passwords out of configurations: a **configuration provider** loads them from a file when the connector starts. Register it in the configuration of the worker:

```properties
config.providers=file
config.providers.file.class=org.apache.kafka.common.config.provider.FileConfigProvider
connector.client.config.override.policy=Allowlist
connector.client.config.override.allowlist=isolation.level,auto.offset.reset
```

The connector then contains only a reference such as `${file:/secrets/db.properties:password}`. The last two lines limit which client settings a connector may change. Kafka recommends this since version 4.2.

---

## 4. Records that cannot be processed

By default one bad record stops the task. The setting `errors.tolerance` decides:

| Setting | A record with an error | Good for |
| --- | --- | --- |
| `none` (default) | The task fails and stays there | Data where every record counts and somebody reacts |
| `all` without further settings | The record is skipped; only a metric counts it | Almost nothing |
| `all` with a dead-letter topic | The record goes to that topic, the task goes on | Sinks with an occasional bad record |

```json
{
  "errors.tolerance": "all",
  "errors.deadletterqueue.topic.name": "orders-sink-dead",
  "errors.deadletterqueue.topic.replication.factor": "1",
  "errors.deadletterqueue.context.headers.enable": "true",
  "errors.log.enable": "true"
}
```

Connect creates the topic if it is missing, with three replicas by default. A cluster with one broker needs the value 1. With the context headers each dead record says where it came from and what went wrong, for example `__connect.errors.offset` and `__connect.errors.exception.message`. Watch the number of records in this topic. Otherwise you have only moved the problem.

Three limits:

- Only sink connectors have a dead-letter topic.
- The framework sees errors in converters and transformations. If the target database refuses a record, the connector itself must report it to the framework. Not every connector does, so check its documentation.
- A target that is down is not a bad record. With `all` and a careless connector, an outage can send thousands of good records to the dead-letter topic.

---

## 5. The first copy of a table

There are two ways to get rows out of a database.

|  | Query: "all rows changed since…" | Log: change data capture |
| --- | --- | --- |
| Reads | The table, with `updated_at > ?` | The transaction log of the database |
| Deleted rows | Not seen | Seen |
| Two changes between two queries | Only the last one is seen | Both are seen |
| Load on the database | A query every few seconds | Low, but the log is kept until it is read |
| Needs | A column with the time of change | Special rights and settings |

**Change data capture (CDC)** reads the log of changes that the database also uses to feed its replicas. Debezium does this for PostgreSQL, MySQL, MongoDB and others. PostgreSQL needs the setting `wal_level=logical` for it. For each row it sends one event:

```json
{
  "op": "u",
  "before": null,
  "after": { "id": "o-1", "state": "paid" },
  "source": { "table": "orders", "lsn": 24064704, "txId": 584, "snapshot": "false" }
}
```

- `op` is `c` for create, `u` for update, `d` for delete and `r` for a row from the first copy.
- `lsn` is the position in the log of PostgreSQL. It grows with each later change of the same row.
- The key of the record is the primary key of the table. All changes of one row are therefore in one partition, in order, as long as its key does not change. A table without a primary key gives records without a key.
- After a delete, Debezium sends a second record with the same key and the value `null`. This tombstone lets [log compaction](02-storage-segments-indexes-retention-and-compaction.md) remove the row from the topic.
- `before` is empty for this update, because PostgreSQL by default writes only the primary key of the old row to the log, and only when it is needed. `ALTER TABLE orders REPLICA IDENTITY FULL` changes that and makes the log larger.

The log does not reach back to the first row, so the connector copies the table first. This is the **snapshot**. By default it runs in one go before the first change is sent. A table with a billion rows can take many hours, and until then no change arrives.

**An incremental snapshot** runs beside the changes. It reads the table in chunks, 1,024 rows by default. The difficulty is a row that changes while its chunk is read: the old value from the chunk must not arrive after the new value from the log. Debezium marks the time of reading in the log. For this it needs a small **signal table** in the database, because each row it writes there also appears in the log. It writes a **low watermark**, reads the chunk, and writes a **high watermark**. When the reader of the log reaches the high watermark, it knows every row that changed in between:

```mermaid
sequenceDiagram
    participant D as Debezium
    participant P as PostgreSQL
    participant K as Kafka
    D->>P: write low watermark
    D->>P: read chunk: o-1 open, o-2 open
    Note over P: another program sets o-1 to paid
    D->>P: write high watermark
    P-->>D: log: low
    P-->>D: log: o-1 paid
    D->>K: o-1 paid
    P-->>D: log: high
    Note over D: o-1 has changed, drop it from the chunk
    D->>K: o-2 open
```

<!-- algorithm: READ-WITH-WATERMARKS lib=../examples/lib/09-chunk-window.ts#ChunkWindow -->

```text
READ-WITH-WATERMARKS(log, chunk)
1   changed = NIL
2   for each entry e of log do
3       // invariant: before e is handled, each row sent so far has the value that the table had just before e
4       if e is the low watermark then
5           changed = empty set
6       else if e is a change of the row with key k then
7           send e
8           if changed ≠ NIL then add k to changed
9       else if e is the high watermark then
10          for each row r of chunk do
11              if the key of r is not in changed then send r as a snapshot row
12          changed = NIL
```

**Optimizations:** the chunk is read with a normal `SELECT`, which does not block other writers; the price is that rows changed in the meantime are read for nothing. A larger chunk needs fewer watermarks but more memory, and more of its rows are dropped.

The [implementation](../examples/lib/09-chunk-window.ts) (ports: [Python](../examples/python/lib/chunk_window.py), [Scala](../examples/scala/lib/ChunkWindow.scala)) has the same steps. The [TLA-ts specification](../examples/tla/09-chunk-window.tla.ts) tries two updates or deletions at every possible moment and checks that no row in the copy is older than the log and that no row is missing after the chunk. One faulty twin sends the whole chunk and brings an old value back. Another drops the whole chunk and loses rows.

You start an incremental snapshot with another row in the signal table, or with a message in a signal topic. Use it for a table that you add later or a topic that you have to build again.

---

## 6. Delivery guarantees

A source task sends records and stores its position a little later. If the worker crashes in between, the next task starts from the stored position and sends the last records again. A sink does the same in the other direction. The basic guarantee is therefore **at least once**. A clean stop repeats nothing.

**Source: exactly once into Kafka.** Connect can write the records and the position in one Kafka transaction ([Module 06](06-transactions-and-exactly-once-processing.md)). It also locks out an old task that is still running somewhere. You need all of these:

1. distributed mode and `exactly.once.source.support=enabled` on every worker;
2. a connector that supports it, checked with `exactly.once.support=required` in its configuration;
3. consumers with `isolation.level=read_committed`. Sinks of Connect need it too: set `consumer.isolation.level=read_committed` on the worker.

An existing cluster goes there with two rolling restarts, first with `preparing`, then with `enabled`. Debezium 3.8 for PostgreSQL reports that it supports this mode, and our live test runs with `required`.

**Sink: make repetition harmless.** Kafka transactions do not include your database. An insert that runs twice gives two rows, or an error if the table has a primary key. An **upsert** by primary key changes the existing row and gives the same result each time. That is why the sink above has `insert.mode=upsert`.

An upsert alone still has a weakness: during a repetition the target goes back to old values for a moment and then forward again. The Debezium sink works like this. If somebody must never see old values, you need your own consumer that compares positions:

<!-- algorithm: APPLY-CHANGE lib=../examples/lib/09-table-copy.ts#TableCopy -->

```text
APPLY-CHANGE(copy, event)
1   known = copy[event.key]
2   // invariant: known holds the change with the highest position that has arrived for this key
3   if known exists and event.lsn ≤ known.lsn then return "skipped"
4   row = event.after, or DELETED if it is null
5   for each column c of row that is "unavailable" do
6       if known has no value for c then error "old value not known"
7       row[c] = known.row[c]
8   copy[event.key] = (lsn: event.lsn, row: row)
9   return "applied"
```

**Optimizations:** the position is stored with the row, so the check needs no extra read in a database that can do a conditional upsert; the price is one more column. A deleted row must also keep its position, or an old event would bring it back; remove these markers once no repetition can reach that far. Tombstones carry no position and are ignored.

Lines 5 to 7 are special to PostgreSQL. When a row is larger than about 2 kB, PostgreSQL compresses its large values or stores them outside the row. If an update does not touch such an outside value, the log does not contain it, and Debezium sends the text `__debezium_unavailable_value` instead. For types other than text the placeholder looks different. Keep the old value in that case. A plain upsert overwrites the document with this text.

The [implementation](../examples/lib/09-table-copy.ts) has ports to [Python](../examples/python/lib/table_copy.py) and [Scala](../examples/scala/lib/TableCopy.scala). The [TLA-ts specification](../examples/tla/09-table-copy.tla.ts) repeats events from any position.

---

## 7. Events from an outbox table

Change events of a table show the inside of your service: column names, internal states, every technical update. Other teams then depend on your table, and you cannot change it any more. An **outbox** separates the two. The service writes its data and one event row in the same database transaction, and Connect sends only the event rows:

```sql
CREATE TABLE outbox (
  id uuid PRIMARY KEY,
  aggregatetype text NOT NULL,
  aggregateid text NOT NULL,
  type text NOT NULL,
  payload jsonb
);

BEGIN;
UPDATE orders SET state = 'paid' WHERE id = 'o-2';
INSERT INTO outbox (id, aggregatetype, aggregateid, type, payload)
VALUES ('6f0c3f0e-5a0b-4a53-9d3e-0d1f6f1b7c11', 'order', 'o-2', 'OrderPaid', '{"total": 40}');
DELETE FROM outbox WHERE id = '6f0c3f0e-5a0b-4a53-9d3e-0d1f6f1b7c11';
COMMIT;
```

Debezium has a transformation for this, the **outbox event router**. These are the special settings; the address, the login, `topic.prefix` and a `slot.name` of its own come on top. `pgoutput` is the log format built into PostgreSQL; the default of Debezium is another one that you would have to install.

```json
{
  "connector.class": "io.debezium.connector.postgresql.PostgresConnector",
  "plugin.name": "pgoutput",
  "table.include.list": "public.outbox",
  "transforms": "outbox",
  "transforms.outbox.type": "io.debezium.transforms.outbox.EventRouter",
  "transforms.outbox.table.expand.json.payload": "true",
  "transforms.outbox.table.fields.additional.placement": "type:header:eventType"
}
```

| Column | Becomes |
| --- | --- |
| `aggregatetype` | Part of the topic name: `outbox.event.order` |
| `aggregateid` | Key of the record, so the events of one order stay in order |
| `payload` | Value of the record; with `expand.json.payload` as a JSON object and not as text inside a text |
| `type` | Header `eventType`, because of the last setting |
| `id` | Header `id`, with which consumers recognize a repetition |

**The table can stay empty.** The connector reads the log and not the table. The insert is in the log even if the same transaction deletes the row again. The example above does that, and the router ignores the deletion. Without the deletion, the outbox grows until somebody writes a cleaning job.

If the transaction is rolled back, no event is sent. That is the whole point: a producer in the service could not promise it.

---

## 8. Do not fill the disk of the database

PostgreSQL keeps its log until every **replication slot** has read it. Debezium has one slot. The database keeps its promise even if the connector is stopped, broken or deleted. The log then grows until the disk is full, and the database stops.

This makes a source connector a risk for the system it reads:

- **Watch the slot, not only the connector.** This query shows how much log each slot holds back:

  ```sql
  SELECT slot_name, active, wal_status,
         pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)) AS held
  FROM pg_replication_slots;
  ```

- **Delete the slot when you delete the connector:** `SELECT pg_drop_replication_slot('orders');`. Connect does not do it.
- **Set a limit in PostgreSQL.** With `max_slot_wal_keep_size` the database gives up the slot instead of the disk. The connector then fails. To repair it, drop the slot, stop the connector, delete its offsets and resume it; it copies the tables again. The [live test](../examples/integration/09-connect.test.ts) goes through a lost slot and this repair. Choose which of the two you prefer before it happens. PostgreSQL 18 also has `idle_replication_slot_timeout` for slots that nobody uses.
- **Quiet tables need a heartbeat.** If the watched tables rarely change and others change a lot, Debezium has nothing to confirm, and the log grows although everything runs. Set `heartbeat.interval.ms` in the connector. Also set `heartbeat.action.query`, which writes to a small table, if the busy tables are in another database of the same server or your publication lists only some tables. The small table must be in the publication.

### Then vs now

| Then | Now |
| --- | --- |
| Every change of the work stopped all tasks of the Connect cluster (before Kafka 2.3) | Only the tasks that move are stopped |
| Source connectors at least once | Exactly once is possible since Kafka 3.3 |
| Changing positions meant writing to the offset topic by hand | `PUT …/stop` since 3.5, then `PATCH` or `DELETE` on `…/offsets` since 3.6 |
| A slot existed only on the primary; after a failover changes could be missing | PostgreSQL 17 can copy the slot to a standby; this needs `slot.failover=true` in the connector and settings on both servers |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Everything is green, but no data arrives**

- **Naive assumption / failure mode:** The monitoring asks for the state of a sink connector and gets `RUNNING`.
- **Mechanism and observable signal:** The only task met a bad record and is `FAILED`; the lag of the group `connect-<name>` grows while the connector stays `RUNNING`.
- **Production practice and trade-off:** Alert on the state of each task and on lag; for a source, watch the log held back by its slot. A script or operator that restarts failed tasks helps with short outages but repeats forever when the cause is a bad record.

**Case 2: The test connector that stopped the shop**

- **Naive assumption / failure mode:** A developer tries Debezium on the production database, deletes the connector and believes that everything is gone.
- **Mechanism and observable signal:** The slot remains with `active = f`, `restart_lsn` does not move, and days later the database reports a full disk.
- **Production practice and trade-off:** Alert on the log held back by each slot and set `max_slot_wal_keep_size`; the limit saves the database at the price of a new snapshot.

**Case 3: The target has fewer rows than the source**

- **Naive assumption / failure mode:** `errors.tolerance=all` was set to make the sink stable.
- **Mechanism and observable signal:** Records with an error are skipped without a log entry, all tasks are `RUNNING`, there is no lag, and only the metric `total-records-skipped` or a comparison of row counts shows the gap.
- **Production practice and trade-off:** Use `all` only together with a dead-letter topic and an alert on it; somebody must then repair these records and send them again, and by then newer values of the same key may already be in the target.

## Expert and Niche Boundary Cases

- **A large value is replaced by a placeholder — Trigger:** an update of a PostgreSQL row does not touch its large column. **Observable signal:** the text `__debezium_unavailable_value` appears in the target. **Blast radius:** each such update destroys one document in the copy. **Decision/containment rule:** let your consumer keep the old value, which the plain Debezium sink does not do, or set `REPLICA IDENTITY FULL` for this table and accept a larger log. Proof: [`../examples/09-connect.test.ts`](../examples/09-connect.test.ts) › `"an unchanged large value keeps its old content"` — the note survives, and an unknown old value raises an error.
- **A deleted row comes back — Trigger:** a worker crashes after a delete, and the task repeats the events before it. **Observable signal:** for a moment the target contains a row that the source no longer has. **Blast radius:** readers of the target act on it, for example by sending an e-mail. **Decision/containment rule:** keep the log position (`lsn`, not the Kafka offset) of deleted rows in the target and skip older events. Proof: [`../examples/09-connect.test.ts`](../examples/09-connect.test.ts) › `"a repeated old event does not bring a deleted row back"` — the old creation is refused.
- **A deletion during an incremental snapshot — Trigger:** a row is deleted after its chunk was read and before the high watermark. **Observable signal:** none in a correct implementation; a faulty one creates a row that is never deleted. **Blast radius:** permanent, because no later event exists for this row. **Decision/containment rule:** in your own snapshot programs, send the changes between the watermarks as usual and remove their keys from the chunk, deletions too. Proof: [`../examples/09-connect.test.ts`](../examples/09-connect.test.ts) › `"a row that is deleted while its chunk is read does not come back"` — the copy is empty at the end.
- **The connector remembers its position under its name — Trigger:** you delete a connector and its slot, then create it again with the same name. **Observable signal:** the task fails with "no longer available on the server", because the stored offset points to a part of the log that is gone. **Blast radius:** no changes arrive until somebody acts; the changes in between are not in the topic. **Decision/containment rule:** stop the connector, delete its offsets and resume it, which copies the table again; rows deleted in the meantime stay in the target. Proof: non-executable — it needs a live database.

## Continuity

- **Previous module:** [Module 08: Schemas](08-schemas-avro-protobuf-and-json-schema.md)
- **Next module:** [Module 10: Kafka Streams](10-kafka-streams.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 9 of the ordered route.
- **Cross-track ownership:** optional reading: [data-systems · Module 07](../../../architecture/data-systems/modules/07-replication-mechanics-and-consensus.md) owns the general theory of replication logs and change data capture. Connect, its guarantees and the event router belong to this track.

---

## Interview Drill

<details><summary>1. What is the difference between a connector and a task?</summary>

The connector is the configured job and divides the work. The tasks copy the data, each in its own thread on some worker. They have separate states, so a connector can be `RUNNING` with a failed task. See [§ 1](#1-workers-connectors-and-tasks) and [§ 3](#3-working-with-the-rest-interface).
</details>

<details><summary>2. A sink is too slow. Does a higher tasks.max help?</summary>

Only up to the number of partitions of its topics. Further tasks have nothing to read. First check whether the target database is the limit. For the Debezium source for PostgreSQL the setting has no effect, because one task reads the log. See [§ 1](#1-workers-connectors-and-tasks).
</details>

<details><summary>3. When do you use a transformation and when a stream processor?</summary>

A transformation sees one record: rename, mask, route. As soon as you need a second record, such as a join, a sum or a window, use a stream processor. The same holds for splitting one record into several and for slow lookups in other systems. See [§ 2](#2-the-path-of-a-record).
</details>

<details><summary>4. What does errors.tolerance=all do without a dead-letter topic?</summary>

It skips records with an error in a converter or transformation, and those that the connector reports. The task stays `RUNNING` and logs nothing unless you switch on `errors.log.enable`. Only the metric `total-records-skipped` shows the gap. An error that the connector throws itself still stops the task. See [§ 4](#4-records-that-cannot-be-processed).
</details>

<details><summary>5. Why read the log instead of asking for changed rows?</summary>

A query misses deleted rows and all but the last of several changes, and it loads the table again and again. The log contains every committed change in order. The price is more rights, more settings and a slot that holds back the log. See [§ 5](#5-the-first-copy-of-a-table).
</details>

<details><summary>6. How can a snapshot run while the table changes?</summary>

The normal first snapshot reads a consistent state of the table in one transaction, and the changes follow afterwards. An incremental snapshot runs beside the changes and uses watermarks: the connector marks the log before and after it reads a chunk. Rows that were changed or deleted between the marks are dropped from the chunk, because the log already delivers the newer state. See [§ 5](#5-the-first-copy-of-a-table).
</details>

<details><summary>7. Is Kafka Connect exactly once?</summary>

By default it is at least once. A source can write exactly once into Kafka, if every worker enables it, the connector supports it and consumers read only committed records. For a sink it depends on the connector: it makes repetition harmless with an upsert, or it stores the Kafka offsets in the target in the same transaction as the data. See [§ 6](#6-delivery-guarantees).
</details>

<details><summary>8. Why an outbox instead of change events of the business table?</summary>

The events form a stable contract and do not expose your columns. One business action that changes several tables gives one event. Both ways are safe against a rollback; a producer in the service that writes to the database and to Kafka is not. See [§ 7](#7-events-from-an-outbox-table).
</details>

<details><summary>9. The connector was deleted a week ago and the disk of the database is filling up. Why?</summary>

Its replication slot still exists, and PostgreSQL keeps the log for it. Drop the slot. For the future, monitor the log held back by each slot and set `max_slot_wal_keep_size`. PostgreSQL 18 can also give up a slot that nobody has used for some time (`idle_replication_slot_timeout`). In both cases a connector that was stopped for too long needs a new snapshot. See [§ 8](#8-do-not-fill-the-disk-of-the-database).
</details>
