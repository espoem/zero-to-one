# Brief: technologies/kafka

Standalone track on Apache Kafka 4.4. The syllabus and the isolation rule are in [standalone-tracks.md](standalone-tracks.md); verified versions and exam facts are in [the dossier](../research/standalone-tracks-2026-12.md).

## Working rules

- Clients: `@platformatic/kafka` (primary), `confluent-kafka` for Python, and `kafka-clients` in a small Scala part that checks our code against the official Java client.
- State every default for the client it belongs to. The three clients differ in partitioning, idempotence, `acks` and batching.
- Check claims about the broker in the Kafka 4.4 source or on a live broker. Documentation and old articles are not enough for retention, compaction and replica limits.
- Hermetic tests come first. Start the broker once for all live tests and stop it afterwards.
- Expert proofs name hermetic tests. Live tests are linked from the prose.
- One broker is enough for M01 to M04. M05 adds a three-broker setup.

## State

| Modules | State   |
| ------- | ------- |
| 01–04   | Written |
| 05–14   | Planned |
