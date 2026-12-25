# Module 08 — Schemas: Avro, Protobuf and JSON Schema

Kafka stores bytes. It does not know whether a record contains an order, a picture or a typing error. Producers and consumers must agree on the form of the data, and that agreement must survive years of changes. A schema writes it down, and a registry checks every change.

**After this module you can:**

- explain why old and new data live in one topic at the same time;
- predict whether a change breaks old readers, new readers or both;
- choose a compatibility rule and the right order for a rollout;
- read the five bytes in front of a message;
- choose between Avro, Protobuf and JSON Schema.

**You need:** [Module 03](03-producers-partitioning-batching-and-idempotence.md) and [Module 04](04-consumers-groups-offsets-and-rebalancing.md). The registry is a separate program and not part of Apache Kafka. We use Karapace 6.2, an open-source registry with the same REST interface as Confluent Schema Registry.

---

## 1. Two versions at once

A database table has one structure at a time. A topic does not. It holds records from last year, and it will soon hold records from a producer that nobody has written yet. During each rollout, old and new programs run together.

```mermaid
flowchart LR
    P1["Producer, version 1"] --> T["Topic: records of versions 1 and 2"]
    P2["Producer, version 2"] --> T
    T --> C1["Consumer, version 1"]
    T --> C2["Consumer, version 2"]
```

Two questions decide whether a change is safe:

- **Backward:** can the new reader read old data? You need this to read a topic from its start.
- **Forward:** can an old reader read new data? You need this when producers are updated first.

Plain JSON without a schema leaves both to luck. The producer renames `amount` to `total`, every test of the producer passes, and a team you have never met gets `undefined`.

---

## 2. How Avro reads old data

An Avro schema is a JSON document:

```json
{
  "type": "record",
  "name": "Order",
  "fields": [
    { "name": "id", "type": "string" },
    { "name": "currency", "type": "string", "default": "EUR" }
  ]
}
```

Two more kinds of type matter here. An **enum** is a list of allowed words, its _symbols_. A **union** is a list of alternatives, its _branches_; `["null", "string"]` means null or text.

The encoded record contains only the values, in the order of the schema, and for a union the number of the branch. There are no field names and no type names in it. That makes it small. It also means that nobody can read it without the exact schema that wrote it, the **writer schema**.

The consumer has its own schema, the **reader schema**. Avro compares the two and translates:

| Situation | Result |
| --- | --- |
| Field in both, types fit | Value is taken over; some types may be widened, for example `int` to `long` or `double` |
| Field in both, types do not fit | Error |
| Field only in the writer schema | Read and dropped |
| Field only in the reader schema, with a default | Default is used |
| Field only in the reader schema, without a default | Error |
| Enum symbol the reader does not know | Default of the enum, otherwise an error |

Whether two schemas fit can be checked without any data. This version covers records, enums, unions and primitive types; it leaves out arrays, maps, namespaces and aliases:

<!-- algorithm: CAN-READ lib=../examples/lib/08-avro.ts#canRead -->

```text
CAN-READ(reader, writer)
1   if writer is a union then return true if CAN-READ(reader, b) for every branch b of writer
2   if reader is a union then return true if CAN-READ(b, writer) for some branch b of reader
3   if reader or writer is a primitive type then
4       return reader = writer or writer can be widened to reader
5   if kind or name of reader and writer differ then return false
6   if reader is an enum then
7       return reader has a default or knows all symbols of writer
8   for each field f of reader do
9       // invariant: every earlier field of reader gets a value from any record of writer
10      if writer has a field w with the name of f then
11          if not CAN-READ(type of f, type of w) then return false
12      else if f has no default then return false
13  return true
```

**Optimizations:** clients calculate the translation once for each pair of schemas and keep it, so the comparison costs nothing per record; the price is memory for each writer version in the topic. Our version compares the schemas on each call and looks up fields by name in a list, which is short but slow for wide records.

The [implementation](../examples/lib/08-avro.ts) (ports: [Python](../examples/python/lib/avro_codec.py), [Scala](../examples/scala/lib/AvroCodec.scala)) follows it line by line. Property tests compare the bytes and the translated values with the libraries `avsc` and `fastavro`.

**Two traps with nullable fields.** `["null", "string"]` allows null, but it is not optional: without `"default": null` a new reader fails on old records. And up to Avro 1.11, and in `avsc`, the default must fit the _first_ branch, so put `null` first.

---

## 3. The registry and the five bytes

Sending the schema with each record would cost more than the record. Instead, the producer stores the schema in a **schema registry** and sends its number:

```text
byte 0      bytes 1-4        from byte 5
0           schema ID        encoded value
(magic      (big-endian)
byte)
```

```mermaid
sequenceDiagram
    participant P as Producer
    participant R as Registry
    participant K as Kafka
    participant C as Consumer
    P->>R: register schema for orders-value
    R-->>P: ID 7
    P->>K: 0, 7, encoded value
    K-->>C: 0, 7, encoded value
    C->>R: which schema is 7?
    R-->>C: writer schema
    Note over C: Avro: translate to its own reader schema and keep schema 7 in memory
```

- The first byte, the **magic byte**, is the version of this format.
- Protobuf adds a few bytes after the ID. A `.proto` file may define several messages, and they say which one follows.
- The broker is not involved. It accepts any bytes, also a record without this prefix.
- Clients keep the schemas in memory. A short outage of the registry stops only programs that meet a schema for the first time, for example right after their start.
- Several registry nodes can run together, but only the elected primary writes. With Karapace 6.2.4, a write that arrived before the election got no answer at all in our measurement. Set a timeout in every client, and wait for `/master_available` after a start.
- The registry stores everything in the compacted Kafka topic `_schemas`. That topic is part of your backup: without it nobody can read the Avro data in any topic.
- Newer Confluent clients can put a schema GUID in a record header and leave the value without a prefix, if the registry supports it. This helps when old consumers read JSON without a registry and must keep working.

A **subject** is the name under which versions of a schema are collected. By default it is the topic name plus `-value` or `-key`. All records of a topic then share one line of versions. This is the `TopicNameStrategy`. If one topic carries several event types, choose `RecordNameStrategy` or `TopicRecordNameStrategy`, which use the name of the record.

---

## 4. Compatibility rules

Each subject has a rule. The registry refuses a new version that breaks it, with HTTP status 409.

| Rule | New schema is compared with | Guarantee | Update first |
| --- | --- | --- | --- |
| `BACKWARD` (default) | latest version | New readers read data of the latest version | consumers |
| `FORWARD` | latest version | Readers of the latest version read new data | producers |
| `FULL` | latest version | Both | any order |
| `…_TRANSITIVE` | **all** versions | The same for every version | as above |
| `NONE` | nothing | None | – |

What does that allow in Avro?

| Change                           | Backward | Forward |
| -------------------------------- | :------: | :-----: |
| Add a field with a default       |    ✔     |    ✔    |
| Remove a field with a default    |    ✔     |    ✔    |
| Add a field without a default    |    ✘     |    ✔    |
| Remove a field without a default |    ✔     |    ✘    |
| Widen a type, `int` to `long`    |    ✔     |    ✘    |
| Rename a field without a default |    ✘     |    ✘    |

**Renaming is dangerous even when it is accepted.** For the registry a renamed field is one removed and one added field. If both have defaults, the check passes, and readers get the default instead of the real value. Avro can map the old name with `aliases` in the reader schema, but not every library and registry supports them.

**The default rule has a gap.** Look at three versions of an order:

1. `id`
2. `id`, `currency` with the default `EUR`
3. `id`, `currency` without a default

Version 3 can read version 2, and version 2 can read version 1. So `BACKWARD` accepts all of them. But version 3 cannot read version 1, and those records are still in the topic. A consumer that starts from the beginning fails at its first record. Kafka keeps old data, so `BACKWARD_TRANSITIVE` or `FULL_TRANSITIVE` is the safer choice for topics that are read again.

```sh
curl -X PUT http://localhost:8081/config/orders-value \
  -H 'content-type: application/vnd.schemaregistry.v1+json' \
  -d '{"compatibility": "FULL_TRANSITIVE"}'
```

Our [registry](../examples/lib/08-schema-registry.ts) (ports: [Python](../examples/python/lib/schema_registry.py), [Scala](../examples/scala/lib/SchemaRegistry.scala)) shows the gap in a test, and the [live test](../examples/integration/08-schemas.test.ts) shows it with Karapace. The [TLA-ts specification](../examples/tla/08-schema-registry.tla.ts) tries every order of the three schemas under `BACKWARD_TRANSITIVE` and checks that the newest one reads all accepted ones.

**Some changes need a new topic:** a type that does not fit, or a new meaning such as cents instead of euros. The registry refuses the first and cannot notice the second. Write to both topics for a while, move the consumers, then stop the old one.

---

## 5. In code

```sh
docker compose --profile schemas up -d --wait
npm run test:integration
docker compose --profile schemas down -v
```

With `confluent-kafka`, the Python client from Confluent (install it with the extras `avro` and `schemaregistry`):

```python
registry = SchemaRegistryClient({"url": "http://localhost:8081"})
serialize = AvroSerializer(registry, ORDER_V2, conf={"auto.register.schemas": False})
deserialize = AvroDeserializer(registry, ORDER_V2)

context = SerializationContext("orders", MessageField.VALUE)
producer.produce("orders", key="o-1", value=serialize({"id": "o-1", "currency": "CZK"}, context))

# in the consumer
order = deserialize(message.value(), context)
```

**Turn off `auto.register.schemas` in production.** It is on by default. A producer from a developer's branch can otherwise create a new version simply by sending a record. Register schemas in the build pipeline, where the compatibility check stops the change before it is deployed.

In TypeScript, `@confluentinc/schemaregistry` offers the same. It also brings the libraries of several cloud providers, which it needs to encrypt fields. The live test uses the small variant with `avsc` and `fetch`:

```ts
const { schemaId, payload } = unframe(message.value);
const resolver = await resolverFor(schemaId); // reader.createResolver(writer), kept in a Map
const order = reader.fromBuffer(payload, resolver);
```

The resolver is created once for each writer schema, not for each record.

**A tombstone has no schema.** Its value is `null`, without the five bytes. Handle it before you decode.

---

## 6. Avro, Protobuf or JSON Schema

|  | Avro | Protobuf | JSON Schema |
| --- | --- | --- | --- |
| Encoded data | Binary, values only | Binary, field numbers and values | JSON text |
| Reader needs the writer schema | Yes | No | No |
| Old and new fields are matched by | name | number | name |
| Missing field | Default of the reader schema | Zero value or "not set" | Simply missing |
| Code generation | Optional | Usual | Not needed |
| Strong when | Data goes to analytics, schemas change often | You also use gRPC, many languages | People and browsers read the data |

**Protobuf** identifies a field by its number. Renaming is therefore harmless for the bytes. Using an old number again is a disaster: old records are read with the new meaning, without an error. Reserve the numbers of removed fields. Reserve the names too, because the JSON form of Protobuf uses them:

```proto
syntax = "proto3";

message Order {
  reserved 2;
  reserved "coupon";
  string id = 1;
  string currency = 3;
}
```

Confluent recommends `BACKWARD_TRANSITIVE` for Protobuf. A new message type in the file is not forward compatible, so `FULL` would refuse it.

**JSON Schema** describes what is allowed, not how to translate. That leads to a surprise. An object is _open_ by default: it may contain fields that the schema does not mention. Adding an optional `note` of type string is then **not** backward compatible, because an old record may already contain a `note` that is a number. With `"additionalProperties": false` the object is _closed_, and the same change is allowed. The live test shows both.

| Change in JSON Schema    | Open: backward / forward | Closed: backward / forward |
| ------------------------ | :----------------------: | :------------------------: |
| Add an optional field    |          ✘ / ✔           |           ✔ / ✘            |
| Remove an optional field |          ✔ / ✘           |           ✘ / ✔            |

Neither of the two allows both directions, so `FULL` forbids these changes for open and for closed objects. Confluent Schema Registry also has a `LENIENT` policy with weaker checks.

### Then vs now

| Then | Now |
| --- | --- |
| JSON without a schema, agreement in a wiki | Schema in the repository, checked in the pipeline |
| Registry for Avro only | Avro, Protobuf and JSON Schema |
| Schema ID only in front of the value | Optionally a GUID in a header, since Confluent Platform 8.1.1 |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The replay fails on the oldest records**

- **Naive assumption / failure mode:** The registry has accepted every version, so a new service can read the topic from its start.
- **Mechanism and observable signal:** The rule is `BACKWARD`, a default was removed in the third version, and the consumer stops at offset 0 with a schema resolution error while live consumers work.
- **Production practice and trade-off:** Use `BACKWARD_TRANSITIVE` or `FULL_TRANSITIVE` for topics that are replayed; fields then keep their defaults for as long as the old version is registered, even after the last old record is gone.

**Case 2: The producer goes first**

- **Naive assumption / failure mode:** Under `BACKWARD`, the team that owns the producer deploys a schema without the field `discount`, because the registry has accepted it.
- **Mechanism and observable signal:** `discount` had no default, so consumers with the old schema cannot fill it; they fail right after the deployment, and their lag grows.
- **Production practice and trade-off:** Update the consumers first, or use `FULL`; that forbids some changes, but teams no longer have to coordinate the order.

**Case 3: A test program changes production**

- **Naive assumption / failure mode:** A producer keeps the default `auto.register.schemas=true` and runs once against the shared registry.
- **Mechanism and observable signal:** The registry contains a new latest version that is not in any repository, and the next correct change is compared with it and refused with 409.
- **Production practice and trade-off:** Give only the pipeline the right to register and turn automatic registration off; a new schema then needs a reviewed change before the first record.

## Expert and Niche Boundary Cases

- **The wrong writer schema gives plausible data — Trigger:** a program decodes Avro with its own schema and ignores the schema ID. **Observable signal:** none; two fields of the same type have changed places. **Blast radius:** wrong amounts in every record of the other version. **Decision/containment rule:** always load the writer schema by its ID. Proof: [`../examples/08-schemas.test.ts`](../examples/08-schemas.test.ts) › `"decoding with the wrong writer schema returns wrong data without an error"` — net and tax are exchanged.
- **A new enum symbol — Trigger:** a producer adds `REFUNDED` to an enum. **Observable signal:** old consumers fail only when the first refund arrives, perhaps weeks later. **Blast radius:** the partition stops at that record. **Decision/containment rule:** give every enum type a default such as `UNKNOWN`, which must be one of its symbols, from its first version; a default on the field does not help. Proof: [`../examples/08-schemas.test.ts`](../examples/08-schemas.test.ts) › `"a new enum symbol breaks old readers unless their enum has a default"` — the reader with a default gets `UNKNOWN`.
- **Large numbers in JavaScript — Trigger:** a Node program writes a `long` below −2⁵² with `avsc` 5.7.9. JavaScript still holds this number exactly, but the encoding doubles it. **Observable signal:** none; −4503599627370497 is written as a different number. **Blast radius:** large negative values are silently wrong. **Decision/containment rule:** use a custom `long` type with `BigInt`, or a string. Proof: [`../examples/08-schemas.test.ts`](../examples/08-schemas.test.ts) › `"avsc writes a large negative long as a different number"` — our decoder reads another value from the bytes of the library.
- **Records without a prefix — Trigger:** a script writes plain JSON into an Avro topic. **Observable signal:** consumers report an unknown magic byte. **Blast radius:** each consumer group stops at this record. **Decision/containment rule:** treat it as a record that always fails and send it to a dead-letter topic. Proof: [`../examples/08-schemas.test.ts`](../examples/08-schemas.test.ts) › `"a message without the schema prefix is refused"` — plain JSON raises an error instead of being decoded.

## Continuity

- **Previous module:** [Module 07: Share Groups and Queues](07-share-groups-and-queues.md)
- **Next module:** [Module 09: Kafka Connect and Change Data Capture](09-kafka-connect-and-change-data-capture.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 8 of the ordered route.
- **Cross-track ownership:** optional reading: [data-systems · Module 10](../../../architecture/data-systems/modules/10-encoding-serialization-and-schema-evolution.md#3-pure-binary-tagless-formats-apache-avro) owns the general theory of encodings. The registry and the message prefix belong to this track.

---

## Interview Drill

<details><summary>1. What do backward and forward compatible mean?</summary>

Backward: a reader with the new schema can read old data. Forward: a reader with the old schema can read new data. Name the reader and the data, then the two words are hard to confuse. See [§ 1](#1-two-versions-at-once).
</details>

<details><summary>2. Under BACKWARD, whom do you update first?</summary>

The consumers. The rule guarantees that the new schema reads old data. It says nothing about old consumers and new data. See [§ 4](#4-compatibility-rules).
</details>

<details><summary>3. All versions passed the check. Can a new consumer read the entire topic?</summary>

Only under `BACKWARD_TRANSITIVE` or `FULL_TRANSITIVE`. `BACKWARD` compares with the latest version only, so the newest schema may not read the first one. See [§ 4](#4-compatibility-rules).
</details>

<details><summary>4. Why does an Avro reader need the writer schema?</summary>

The bytes contain only values in the order of the writer schema. Without that schema the reader does not know where a field ends or what it is. See [§ 2](#2-how-avro-reads-old-data).
</details>

<details><summary>5. What happens if the registry is down?</summary>

Programs that already know the schemas go on, because they keep them in memory. A program that starts, or meets a new schema ID, fails or waits. The records in Kafka are not affected. See [§ 3](#3-the-registry-and-the-five-bytes).
</details>

<details><summary>6. How do you make an incompatible change?</summary>

With a new topic: write to both, move the consumers, remove the old topic. Switching the rule to `NONE` only hides the problem, because old records stay in the topic. See [§ 4](#4-compatibility-rules).
</details>

<details><summary>7. Is a new optional field always compatible?</summary>

In Avro with a default and in Protobuf, yes, in both directions. In an open JSON Schema it is not backward compatible, because old data may already contain a field with this name and another type. In a closed one it is not forward compatible, because old readers refuse the unknown field. See [§ 6](#6-avro-protobuf-or-json-schema).
</details>

<details><summary>8. Why must a Protobuf field number never be used again?</summary>

The number identifies the field in the bytes. Old records with that number would be read as the new field, often without an error. Reserve the number and the name. See [§ 6](#6-avro-protobuf-or-json-schema).
</details>
