# Module 10: Data Encoding, Binary Serialization, and Schema Evolution

Whenever data is communicated across a process boundary—written to persistent disk files, streamed over a network socket, or broadcast through a message broker—it must be converted from in-memory objects (pointers, classes, hash tables) into a contiguous stream of bytes. This process is **serialization** (or **encoding**). Because distributed systems consist of independent services deployed at different times by different teams, schemas inevitably evolve. Maintaining compatibility across heterogeneous service versions is a paramount engineering discipline.

---

## 1. Encoding Formats: Textual versus Binary

```mermaid
graph TD
    subgraph Serialization Paradigms
        Textual["Textual Formats: JSON, XML, CSV (Verbose, Ambiguous Types, High CPU)"]
        BinaryTagged["Binary Tagged: Protocol Buffers, Thrift (Compact, Field Numbers, Fast)"]
        BinarySchema["Binary Pure: Apache Avro (Tagless, Schema Registry, Minimal Overhead)"]
    end
```

### 1. Textual Formats (JSON, XML, CSV)

- **Strengths**: Human-readable; ubiquitous tool support; zero compile-time schema generation.
- **Architectural Weaknesses**:
  - **Extreme Inefficiency**: Repeating attribute names (e.g. `{"user_id": 42, "user_id": 43}`) consumes up to $80\%$ of network payload bytes.
  - **Type Ambiguity**: JSON cannot distinguish between integers and floating-point numbers (treating all numbers as IEEE 754 double-precision floats, leading to precision loss for 64-bit integers like Twitter IDs or database primary keys); no native binary byte string support (requiring $33\%$ Base64 bloat).
  - **High CPU Parsing Overhead**: Tokenizing ASCII text, parsing floating-point strings, and escaping characters consumes significant CPU cycles compared to binary memory offsets.

### 2. Binary Tagged Formats (Protocol Buffers, Thrift)

- Developed by Google (Protobuf) and Facebook (Thrift).
- Instead of transmitting field names as strings, schema definitions assign a compact numeric **Field Tag (Field Number)** to each attribute:
  ```protobuf
  message UserProfile {
    int64 user_id = 1;
    string email = 2;
    bool is_verified = 3;
  }
  ```
- On the wire, each attribute is encoded as a **Tag Header** combining the field number and a **Wire Type** (e.g. Varint, 64-bit, Length-delimited), followed immediately by the payload bytes.
- Field names never appear on the wire, drastically reducing payload size and accelerating deserialization.

### 3. Pure Binary Tagless Formats (Apache Avro)

- Developed for Apache Hadoop and enterprise event streaming (Kafka).
- **Tagless Invariant**: Avro records contain **neither field names NOR field numbers**! An encoded integer `42` is represented solely by its variable-length byte value.
- To parse an Avro byte stream, the consumer must possess the exact **Writer's Schema** used to encode the data. The engine aligns the raw byte sequence against the schema fields in sequential order. This achieves the theoretical maximum binary compression for structured records.

---

## 2. Low-Level Binary Mechanics: Varints and ZigZag Encoding

Standard fixed-width integer representations allocate 4 bytes for `int32` and 8 bytes for `int64`. Storing small numbers (e.g. integer `5`) in an `int64` wastes 7 bytes of zeros.

```mermaid
graph LR
    subgraph VarintBytePacking["Varint Byte Packing (Value: 300 = 0x012C)"]
        Byte1["Byte 1: [MSB=1] [0101100] (Lower 7 bits: 44)"]
        Byte2["Byte 2: [MSB=0] [0000010] (Upper 7 bits: 2)"]
        Byte1 --> Byte2
    end
```

### Variable-Length Quantity (Varint / Base 128)

- Splits an integer into 7-bit chunks.
- The Most Significant Bit (MSB) of each byte acts as a **continuation bit**:
  - `MSB = 1`: More bytes follow.
  - `MSB = 0`: This is the final byte of the integer.
- The value `1` encodes in a single byte: `00000001`.
- The value `300` ($256 + 44$) encodes in two bytes: `10101100 00000010`.

### ZigZag Encoding for Negative Numbers

Under standard two's complement, small negative numbers (e.g. `-1`) have all their upper bits set to $1$ (`0xFFFFFFFFFFFFFFFF`), requiring 10 full bytes under a standard varint!

To solve this, binary serializers apply **ZigZag encoding**, which maps signed integers onto unsigned integers by interleaving positive and negative numbers:

$$\text{ZigZag}(n) = (n \ll 1) \oplus (n \gg 63)$$

| Signed Integer $n$ | ZigZag Encoded Bit Representation | Unsigned Decimal |
| :----------------: | :-------------------------------: | :--------------: |
|        `0`         |                `0`                |       `0`        |
|        `-1`        |                `1`                |       `1`        |
|        `1`         |                `2`                |       `2`        |
|        `-2`        |                `3`                |       `3`        |
|        `2`         |                `4`                |       `4`        |

A negative number with small absolute magnitude (e.g. `-1`) becomes a small unsigned integer (`1`), encoding in a single varint byte.

![Binary Wire Encoding: ZigZag Interleaving and LEB128 7-Bit Varint Packing](../assets/10-varint-leb128-and-zigzag-animated.svg)

_Step-by-step mechanics:_ (1) ZigZag maps signed integers to unsigned integers (`0->0, -1->1, 1->2, -2->3`) via $(n \ll 1) \oplus (n \gg 63)$, eliminating 10-byte two's-complement negative varints. (2) Unsigned integers (such as `300` from `+150`) are split into 7-bit groups ordered least-significant chunk first (LEB128). (3) Each intermediate byte sets `MSB = 1` (`0xAC`), while the final byte sets `MSB = 0` (`0x02`) as a self-delimiting terminator. (4) The receiver reassembles `(44 | (2 << 7)) = 300` and applies `UnZigZag` to recover `+150` in 2 wire bytes instead of 8.

---

## 3. Schema Evolution Rules: Backward, Forward, and Full Compatibility

In distributed microservices, rolling updates mean that old code and new code run concurrently in production. Schemas must evolve without crashing running services.

```mermaid
graph TD
    subgraph The Compatibility Matrix
        Backward["Backward Compatible: New Code Reads Old Data"]
        Forward["Forward Compatible: Old Code Reads New Data"]
        Full["Full Compatibility: Both Backward & Forward Compatible"]
    end
```

### Formal Compatibility Definitions

1. **Backward Compatibility**:
   - Code compiled with schema version $V_2$ (new) can successfully deserialize data written by an older producer running schema version $V_1$ (old).
   - _Requirement_: Any field added in $V_2$ must be **optional** or specify an explicit **default value**. If $V_2$ added a required field with no default, parsing $V_1$ payloads would fail.
2. **Forward Compatibility**:
   - Code compiled with schema version $V_1$ (old) can successfully deserialize data written by a newer producer running schema version $V_2$ (new).
   - _Requirement_: Old code must ignore unrecognized fields. In Protobuf and Thrift, parser decoders silently skip unknown field tags, preserving them in an internal unknown-fields buffer so they are not stripped during round-trip serialization.
3. **Full Compatibility**:
   - The evolution satisfies both Backward and Forward compatibility simultaneously. Older services can read data from newer services, and newer services can read data from older services.

### Safe versus Breaking Schema Evolution Operations

| Schema Modification | Backward Compatible? | Forward Compatible? | Operational Consequence |
| :-- | :-: | :-: | :-- |
| **Add optional field with default** | Yes | Yes | Fully safe. New readers apply default; old readers ignore. |
| **Add required field (no default)** | **NO** | Yes | **Breaking Change!** New readers crash when reading old messages. |
| **Remove optional field** | Yes | Yes | Safe, provided the field number / tag is permanently reserved. |
| **Remove required field** | Yes | **NO** | **Breaking Change!** Old readers crash when new producers omit field. |
| **Rename field (Protobuf)** | Yes | Yes | Fully safe. Protobuf binds by field number, ignoring names. |
| **Rename field (Avro)** | **NO** (without alias) | **NO** | Breaks unless declared with schema `aliases: ["old_name"]`. |
| **Change field number/tag** | **NO** | **NO** | **Catastrophic Failure!** Data fields map to completely wrong types. |

<!-- algorithm: BINARY_SCHEMA_DECODE lib=../examples/lib/schema-evolution.ts#BinarySchemaSerializer -->

```text
BINARY_SCHEMA_DECODE(bytes, readerSchema)
1  parsed <- empty map; offset <- 0
2  while offset < length(bytes)
3      // invariant: offset always aligns on a 4-byte [tag, type, len] header boundary
4      tag <- bytes[offset]; typeCode <- bytes[offset + 1]; len <- uint16(bytes, offset + 2)
5      offset <- offset + 4
6      parsed[tag] <- decodeValue(typeCode, bytes[offset .. offset + len - 1])
7      offset <- offset + len
8  result <- empty record
9  for each field in readerSchema.fields
10     if field.tag in parsed then result[field.name] <- parsed[field.tag]
11     else if field.defaultValue != NIL then result[field.name] <- field.defaultValue
12     else if field.required then error "missing required field"
13 return result
```

**Complexity:** $O(B + F)$ time and $O(F)$ map space for $B$ wire bytes and $F$ reader schema fields. Tag-based framing lets older readers skip unrecognized future tags without knowing their schema definitions (forward compatibility), while default fallback handles absent optional tags from older writers (backward compatibility).

**Optimizations:** Production Protobuf/FlatBuffers runtimes replace fixed 4-byte headers with LEB128 varint tags (1 byte for tags 1–15), generate field-offset switch decoders without hash maps, and reserve tag numbers permanently to prevent wire-type collisions across versions, trading build-time codegen for near-zero deserialization allocation. See [`../examples/lib/schema-evolution.ts`](../examples/lib/schema-evolution.ts).

Runnable implementations: TypeScript [`BinarySchemaSerializer`](../examples/lib/schema-evolution.ts), Python [`BinarySchemaSerializer`](../examples/python/lib/schema_evolution.py), Scala [`BinarySchemaSerializer`](../examples/scala/lib/SchemaEvolution.scala).

---

## 4. Enterprise Event Streaming and the Schema Registry

In high-throughput event streaming systems like Apache Kafka, sending an Avro JSON schema (often 1KB–5KB of schema text) with every 50-byte event payload would multiply network and storage costs by $50\times$.

```mermaid
sequenceDiagram
    autonumber
    participant Producer as Kafka Producer
    participant Registry as Confluent Schema Registry
    participant Kafka as Kafka Broker (Topic)
    participant Consumer as Kafka Consumer

    Producer->>Registry: 1. Register Schema V1 (Returns Schema ID: 42)
    Note over Producer: Cache Schema ID 42 locally in RAM
    Producer->>Kafka: 2. Produce Payload: [Magic Byte 0] [Schema ID 42 (4 bytes)] [Raw Avro Bytes (12 bytes)]
    Kafka-->>Consumer: 3. Deliver Raw Message (17 bytes total!)
    Consumer->>Registry: 4. Query Schema for ID 42 (Cached after first fetch)
    Consumer->>Consumer: 5. Decode payload using retrieved Schema V1!
```

### The Schema Registry Wire Protocol (Confluent Standard)

- Payloads are prefixed with a 5-byte header:
  - Byte 0: **Magic Byte** (always `0x00`).
  - Bytes 1–4: **Schema ID** (32-bit big-endian integer assigned by the registry).
  - Bytes 5+: Raw, tagless Avro or Protobuf binary payload.
- The Schema Registry enforces compatibility rules at registration time: if a developer attempts to commit an incompatible schema breaking backward compatibility, the registry rejects the registration HTTP call, preventing incompatible payloads from entering the event pipeline.

---

## 5. Then vs Now: Serialization and Wire Protocols

| Dimension | Classical Era (1990–2000s) | Web 2.0 Era (2010s) | Modern Cloud-Native (2020s–Present) |
| :-- | :-- | :-- | :-- |
| **Primary RPC Format** | Heavy XML (SOAP, WSDL) or language-specific binary (Java RMI) | Unchecked JSON over HTTP/1.1 REST | Strict Protobuf contracts over HTTP/2 gRPC |
| **Data Lake Encoding** | Uncompressed CSV / TSV text files | Row-based JSON lines | Binary columnar with embedded schemas (Apache Parquet, ORC) |
| **Event Bus Payloads** | Untyped strings or opaque binary blobs | Loose JSON schemas validated in code | Schema Registry enforced Avro/Protobuf with strict compatibility gates |
| **Schema Invariance** | Rigid database-only schemas; distributed brittle updates | "Schema-less" wild west leading to runtime crashes | Rigorous Schema Evolution contracts with compile-time type generation |

---

## 6. Production Failure Modes and Anti-Patterns

### 1. Recycling Deprecated Field Tags in Protocol Buffers

- **Symptom**: Downstream microservices parse user records and observe corrupt, nonsensical data (e.g. an account balance parsed as an IP address string).
- **Root Cause**: A developer deleted an old field (`optional int32 age = 4`) and later created a new field reusing the same tag (`optional string ip_address = 4`). When older messages stored in backups or Kafka topics were replayed, the old `age` integers were deserialized into the new `ip_address` string field.
- **Mitigation**: Never delete a field tag without marking it permanently reserved: `reserved 4; reserved "age";`.

### 2. The JSON Integer Precision Truncation Anomaly

- **Symptom**: High-value database IDs (e.g. Snowflake IDs: `178945612345678912`) generated by backend databases are mysteriously altered when passed through frontend JavaScript clients (becoming `178945612345678900`).
- **Root Cause**: JavaScript parses all JSON numbers as IEEE 754 double-precision floats, which can safely represent exact integers only up to $2^{53} - 1$ (`9,007,199,254,740,991`). Integers exceeding this threshold suffer silent least-significant-bit truncation.
- **Mitigation**: Serialize 64-bit integers as strings in JSON payloads (`"178945612345678912"`).

### 3. Schema Registry Network Outage Halting Event Pipelines

- **Symptom**: Kafka producers and consumers crash simultaneously, throwing fatal serialization errors when the Schema Registry instance undergoes maintenance.
- **Root Cause**: Client applications were configured without local schema caching, querying the Schema Registry synchronously for every batch.
- **Mitigation**: Configure long in-memory schema caches in client SDKs and deploy multi-node Schema Registry clusters with persistent backing storage.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Renaming an Avro field without declaring aliases**

- **Naive assumption / failure mode:** Renaming `user_id` to `account_id` in an Apache Avro schema assumes field compatibility behaves like Protocol Buffers because both are binary formats.
- **Mechanism and observable signal:** Avro encodes zero numeric tags on the wire and resolves fields strictly by name (or `aliases`); consumers reading older writer schemas fail resolution or fall back to defaults silently instead of copying the old value.
- **Production practice and trade-off:** Declare `aliases: ["user_id"]` on renamed Avro fields (or use expand-and-contract double-field rollout) and gate CI with Schema Registry compatibility checks, trading temporary schema verbosity for zero breaking deploys.

**Case 2: Intermediate older-schema proxy stripping unknown future tags**

- **Naive assumption / failure mode:** Deploying a service mesh adapter or transformation microservice compiled with schema `V1` that parses and re-serializes Protobuf messages assumes forward compatibility preserves fields added by `V2` producers automatically.
- **Mechanism and observable signal:** If the decoder drops unrecognized field tags rather than preserving an `unknown_fields` byte buffer, downstream `V2` consumers silently receive zeroed/default values for newly added attributes even though producers populated them.
- **Production practice and trade-off:** Keep passthrough relays schema-agnostic at the raw byte level or verify the serializer preserves `unknown_fields` during round-trip decode/encode tests, trading strict payload sanitization for lossless rolling upgrades.

## Expert and Niche Boundary Cases

- **Backward compatibility fills defaults for absent tags in historical payloads — Trigger:** Decoding a `V1` binary payload (`userId`, `username`) using a `V2` reader schema that adds optional `email` with `defaultValue: 'unknown@example.com'`. **Observable signal:** Deserialization succeeds and populates `email` with `'unknown@example.com'` while preserving `userId = 101` and `username = 'alice'`. **Blast radius:** Omitting a default on an added field fails replay jobs scanning historical logs or compacted topics. **Decision/containment rule:** Require explicit defaults or optionality for every newly added field under `BACKWARD`/`FULL` compatibility rules. Proof: [`../examples/schema-evolution.test.ts`](../examples/schema-evolution.test.ts) › `"demonstrates Backward Compatibility: new reader schema reads old serialized data"` — asserts decoding `V1` bytes with `V2` returns `userId: 101`, `username: 'alice'`, and default `email: 'unknown@example.com'`.
- **Forward compatibility skips unrecognized tags from newer writers — Trigger:** Decoding a `V2` payload carrying tag `3` (`bio`) using a `V1` reader schema knowing only tags `1` and `2`. **Observable signal:** Header length framing advances past tag `3` cleanly without throwing, returning `userId: 202`, `username: 'bob'`, and `bio: undefined`. **Blast radius:** Non-self-delimiting wire formats (without length prefixes or wire types) cannot skip unknown fields and crash older consumers during canary rollouts. **Decision/containment rule:** Always self-delimit field frames with length/wire-type metadata and test older-reader decoders against newer-writer fixtures before deployment. Proof: [`../examples/schema-evolution.test.ts`](../examples/schema-evolution.test.ts) › `"demonstrates Forward Compatibility: old reader schema reads new serialized data"` — asserts `V1` decoding of `V2` bytes succeeds with `userId: 202`, `username: 'bob'`, and `bio === undefined`.
- **Adding a required field without default breaks historical deserialization — Trigger:** Decoding `V1` bytes under a `V2` schema declaring tag `4` (`securityToken`) with `required: true` and no `defaultValue`. **Observable signal:** Decoder throws `Deserialization failed: missing required field securityToken (tag 4)`. **Blast radius:** Instant consumer crash-loops and poison-pill queue blockades across every older message retained in Kafka or storage. **Decision/containment rule:** Enforce `BACKWARD` or `FULL` compatibility checks inside CI and Schema Registry gates before publishing schema changes. Proof: [`../examples/schema-evolution.test.ts`](../examples/schema-evolution.test.ts) › `"negative test: adding a required field with no default breaks backward compatibility"` — asserts decoding `V1` bytes against `breakingSchemaV2` throws `/Deserialization failed: missing required field securityToken/`.

## Continuity

- **Previous module:** [Module 09: Caching Topologies, Consistency Invalidation, and Stampede Mitigation](09-caching-theory-and-consistency.md)
- **Next module:** [Module 11: Stream Processing, Event Logs, and Stream-Table Duality](11-stream-processing-and-event-logs.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — Stop 10 of 12 on the ordered route; connects wire-level encoding and schema compatibility to event streams.
- **Cross-track ownership:** [sqlite · Module 04 §5: The record format and varints](../../../technologies/sqlite/modules/04-file-format-and-b-trees.md#5-the-record-format-and-varints) owns SQLite's on-disk varint record encoding; this track owns general wire encodings (Protobuf/Avro) and schema compatibility rules.
- **Cross-track ownership:** [system-design · Module 11 §7.2: Expand-and-Contract Schema Migration Sequence](../../../architecture/system-design/modules/11-reliability-slos-observability-and-dr.md#72-expand-and-contract-schema-migration-sequence) owns multi-phase relational DDL rollout sequencing.

---

## Interview Drill

<details><summary>1. Contrast Protocol Buffers and Apache Avro in terms of wire overhead and schema dependency during deserialization.</summary>

- **Protocol Buffers**:
  - _Wire Format_: Uses **tagged binary encoding**. Each field is prefixed with a tag header combining the field number and wire type. Field names are omitted, but field numbers are transmitted with every attribute.
  - _Schema Dependency_: Can be parsed partially without the schema file; an engine without the schema can still navigate the byte stream, skip unrecognized field tags, and extract raw bytes based on wire types.
- **Apache Avro**:
  - _Wire Format_: Uses **pure tagless binary encoding**. Neither field names NOR field numbers appear on the wire. Data consists solely of raw contiguous values.
  - _Schema Dependency_: **Absolute**. A consumer cannot decode even a single byte of an Avro message without access to the exact schema used to write it. The engine relies on the schema to know which fields appear in what order and what their data types are. This makes Avro payloads significantly smaller than Protobuf.

</details>

<details><summary>2. How does ZigZag encoding prevent small negative integers from consuming 10 bytes under variable-length quantity (Varint) encoding?</summary>

In standard two's complement binary representation, negative integers have their high-order bits set to $1$ (e.g., `-1` is `0xFFFFFFFFFFFFFFFF` in 64-bit). Under standard Varint encoding, the continuation bit (MSB) must be set for every 7-bit chunk that contains non-zero bits, causing `-1` to consume a full 10 bytes of space.

ZigZag encoding solves this by mathematically interleaving positive and negative numbers into unsigned values:

$$\text{ZigZag}(n) = (n \ll 1) \oplus (n \gg 63)$$

- `0` becomes `0`
- `-1` becomes `1`
- `1` becomes `2`
- `-2` becomes `3`

A small negative number like `-1` maps to the tiny unsigned integer `1`, which encodes in a **single Varint byte** (`00000001`), completely eliminating the 10-byte penalty for signed negative values.
</details>

<details><summary>3. Explain the difference between Backward Compatibility and Forward Compatibility in schema evolution.</summary>

- **Backward Compatibility**: A newer code version (reading with a new schema) can successfully read and deserialize data produced by an older code version (written with an old schema).
  - _Rule_: Any newly added field must have a default value or be optional; otherwise, the new code will fail when reading historical records where the field is missing.
- **Forward Compatibility**: An older code version (reading with an old schema) can successfully read and deserialize data produced by a newer code version (written with a new schema).
  - _Rule_: The older code must gracefully ignore any newly added fields present in the payload without throwing parsing errors.

</details>

<details><summary>4. Why does adding a required field without a default value break backward compatibility?</summary>

If a service updates its schema to add a new field marked as `required` with no default value:

1. When the new service reads historical data stored in the database or messages produced by older services, the payload will not contain this new field.
2. Because the field is declared `required` and has no default value, the deserialization engine cannot populate the field.
3. The parser throws a validation exception (e.g. `MissingRequiredFieldException`), causing the application to fail.

Therefore, adding a required field with no default is a **breaking backward-incompatible change**.
</details>

<details><summary>5. What is the purpose of Confluent Schema Registry in Kafka architectures, and what is the structure of its 5-byte message prefix?</summary>

Sending full JSON or Avro schemas with every message would bloat small event payloads by $10\times$ to $50\times$.

The Schema Registry centralizes schema storage. When producing, the serializer registers the schema, retrieves a unique 32-bit Schema ID, and prepends a **5-byte header** to the payload:

- **Byte 0**: Magic Byte (`0x00`).
- **Bytes 1–4**: 32-bit big-endian Schema ID.
- **Bytes 5+**: Raw, compact tagless Avro/Protobuf bytes.

The consumer inspects the 4-byte ID, queries the Schema Registry once to retrieve and cache the schema, and subsequently decodes all messages using that cached schema. This combines extreme binary compaction with strict centralized schema governance.
</details>

<details><summary>6. Why must a developer never delete a field tag in Protocol Buffers without marking it as `reserved`?</summary>

In Protocol Buffers, data fields are identified on the wire strictly by their numeric **Field Tag (Field Number)**, never by their string name.

If a developer deletes `optional string old_token = 5;` from a `.proto` file without reserving tag 5:

1. Months later, another developer might define `optional int64 user_balance = 5;`.
2. When the application reads historical records from backups or delayed event queues where tag 5 contains string tokens, the new code attempts to parse those bytes as an integer.
3. This leads to silent, catastrophic data corruption or unrecoverable deserialization exceptions.

Marking `reserved 5; reserved "old_token";` ensures the compiler permanently forbids reusing that tag number or field name in future revisions.
</details>
