# CCAAK: Confluent Certified Administrator for Apache Kafka

60 original practice questions and a mock exam. The [official exam guide](https://assets.confluent.io/m/725871503f2ffd29/original/20250414-DS-Certified_Administrator_Apache_Kafka.pdf) is dated 2025-04-14 and was checked on 2026-12-23. The domains and weights below come from it.

Answer a question first, then open the answer. It says why the right option is right and why each other option is wrong. The first link goes to the section of this track that teaches the fact, the second one to the Apache Kafka documentation.

- **Version.** The questions describe Apache Kafka 4.4. The guide names no version. A few difficulty 3 questions use features that are newer than the guide, such as eligible leader replicas, and say so by naming the version.
- **Types.** The real exam uses multiple choice, multiple response, matching and build lists. Here `single` and `scenario` have one answer, `multi` has two, and `ordering` asks for the right sequence.
- **Difficulty.** 1 asks for a fact, 2 asks you to apply it, 3 needs two steps of thinking and is meant to be harder than the exam.
- **Origin.** Every question was written from this track and the public documentation. None of them comes from a real exam.

| Domain                                | Weight | Questions | Numbers | Difficulty 3 |
| ------------------------------------- | -----: | --------: | ------- | -----------: |
| D1 Apache Kafka Fundamentals          |   15 % |         9 | 001–009 |            1 |
| D2 Apache Kafka Security              |   15 % |         9 | 010–018 |            2 |
| D3 Deployment Architecture            |   12 % |         7 | 019–025 |            2 |
| D4 Kafka Connect                      |   12 % |         7 | 026–032 |            1 |
| D5 Apache Kafka Cluster Configuration |   22 % |        13 | 033–045 |            3 |
| D6 Observability                      |   10 % |         6 | 046–051 |            2 |
| D7 Troubleshooting                    |   15 % |         9 | 052–060 |            3 |

---

## Domain 1: Apache Kafka Fundamentals

### Q-CCAAK-001 · D1 Apache Kafka Fundamentals · difficulty 1 · single

How does reading records from a Kafka 4.4 topic differ from consuming messages from a traditional message queue?

- A) The broker deletes each record after one consumer acknowledges it.
- B) Each consumer group tracks its own offset, and reading keeps records.
- C) All consumer groups share one offset per partition for load balancing.
- D) Kafka reuses deleted offsets so new records start again from zero.

<details><summary>Answer</summary>

**B.** A fetch in Kafka does not mutate the log, so records remain until a retention rule removes them. Each consumer group stores its own offset per partition, allowing multiple groups to read independently and replay older data.

- Why not A: That describes a traditional queue; Kafka keeps records until retention deletes them.
- Why not C: Different consumer groups each maintain independent offsets and receive every record.
- Why not D: Kafka never reuses an offset in a partition, even after retention deletes older records.
- Ref: [modules/01-event-log-first-cluster-and-tools.md](../modules/01-event-log-first-cluster-and-tools.md#2-the-vocabulary), https://kafka.apache.org/44/design/design/

</details>

### Q-CCAAK-002 · D1 Apache Kafka Fundamentals · difficulty 2 · scenario

An administrator starts a single-node Kafka 4.4 broker in a container with host port `9092` mapped to the broker. A producer on the host reaches `localhost:9092` for metadata, then times out trying to reach `kafka:9092`. What is the most likely cause?

- A) The container exposes only the controller port instead of the broker port.
- B) The broker advertises `kafka:9092`, which the host cannot resolve.
- C) Kafka 4.4 blocks plaintext host connections unless `acks=all` is configured.
- D) The producer needs `auto.offset.reset=earliest` before contacting the broker.

<details><summary>Answer</summary>

**B.** Clients connect in two steps: first they query the bootstrap address for metadata, and then they connect to the advertised address returned by the broker. When the broker advertises a container-only hostname like `kafka:9092`, host clients fail in step two until a separate host listener advertises `localhost:9092`.

- Why not A: The initial metadata request to `localhost:9092` succeeded, so the broker listener is reachable.
- Why not C: The `acks` setting controls replication durability, not whether a client can resolve a listener hostname.
- Why not D: `auto.offset.reset` is a consumer setting and does not affect producer metadata or connections.
- Ref: [modules/01-event-log-first-cluster-and-tools.md](../modules/01-event-log-first-cluster-and-tools.md#4-start-a-cluster), https://kafka.apache.org/44/security/listener-configuration/

</details>

### Q-CCAAK-003 · D1 Apache Kafka Fundamentals · difficulty 2 · multi

An administrator is planning an upgrade to Kafka 4.4 for an older cluster and its Java clients. Which two requirements apply to Kafka 4.4? Select **TWO**.

- A) The `--zookeeper` flag remains supported for `kafka-topics.sh` metadata edits.
- B) Brokers and command-line tools require Java 17.
- C) ZooKeeper mode can remain enabled until Kafka 5.0.
- D) Java client applications must be upgraded to Java 17 before connecting.
- E) Brokers refuse clients using protocol versions older than Kafka 2.1.

<details><summary>Answer</summary>

**B, E.** Kafka 4.4 brokers and tools require Java 17, while client applications still run on Java 11. Brokers since 4.0 also reject protocol versions older than Kafka 2.1 and no longer support ZooKeeper mode.

- Why not A: Tutorials using `--zookeeper` target older releases because KRaft replaced ZooKeeper.
- Why not C: ZooKeeper mode was removed in Kafka 4.0, so clusters must move to KRaft on 3.9 first.
- Why not D: Kafka 4.4 brokers and tools need Java 17, but Java clients require only Java 11.
- Ref: [modules/01-event-log-first-cluster-and-tools.md](../modules/01-event-log-first-cluster-and-tools.md#9-then-vs-now), https://kafka.apache.org/44/getting-started/upgrade/

</details>

### Q-CCAAK-004 · D1 Apache Kafka Fundamentals · difficulty 3 · scenario

A Java consumer group running against Kafka 4.4 has `auto.offset.reset=latest` and stays stopped longer than the topic's retention period while new records keep arriving. After restarting, `kafka-consumer-groups.sh` shows `LAG` equal to `0`, yet the consumer processed none of the retained records written during the outage. Why did this happen?

- A) The broker paused fetches automatically until an administrator runs `--reset-offsets`.
- B) Retention deleted the group's next offset, so the client reset to the log end.
- C) The broker compacted every unread record because the group fell behind retention.
- D) The group was removed because its `group.id` exceeded the session timeout.

<details><summary>Answer</summary>

**B.** When retention raises the log start offset past the group's next offset, the broker returns offset out of range. Because the Java client uses `auto.offset.reset=latest`, it jumps to the log end offset, skipping even the records still retained and reporting zero lag.

- Why not A: With `auto.offset.reset=latest`, the client jumps to the log end automatically instead of stopping for manual intervention.
- Why not C: Retention advances the log start offset by deleting old segments and does not depend on consumer lag.
- Why not D: Session expiry triggers rebalancing for an active member, not deletion of the topic's committed history or records.
- Ref: [modules/01-event-log-first-cluster-and-tools.md](../modules/01-event-log-first-cluster-and-tools.md#6-a-first-program), https://kafka.apache.org/44/configuration/consumer-configs/

</details>

### Q-CCAAK-005 · D1 Apache Kafka Fundamentals · difficulty 1 · single

An administrator inspects an almost empty active partition directory on a Kafka 4.4 broker and sees a 126-byte `.log` file next to 10 MiB `.index` and `.timeindex` files. Why are the index files so large?

- A) The `.index` file keeps a full 10 MiB entry cache for every consumer group offset.
- B) The broker copies all previous segments' indexes into the active segment.
- C) Kafka stores uncompressed record keys inside both index files before flushing.
- D) Kafka pre-allocates `segment.index.bytes` as sparse files and trims them on close.

<details><summary>Answer</summary>

**D.** For the active segment, Kafka reserves the full `segment.index.bytes` size (10 MiB by default) for the index files and truncates them to their actual size when the segment closes. Because they are sparse files, they consume little real disk space.

- Why not A: Consumer group offsets are stored in `__consumer_offsets`, not inside partition `.index` files.
- Why not B: Each segment has its own pair of index files scoped to that segment's records.
- Why not C: The offset and timestamp indexes store offsets, timestamps, and byte positions, not record keys.
- Ref: [modules/02-storage-segments-indexes-retention-and-compaction.md](../modules/02-storage-segments-indexes-retention-and-compaction.md#1-what-is-on-disk), https://kafka.apache.org/44/configuration/topic-configs/

</details>

### Q-CCAAK-006 · D1 Apache Kafka Fundamentals · difficulty 2 · ordering

In what order does a Kafka 4.4 broker locate a requested offset inside a partition on disk?

- A) Pick the segment by base offset → binary search the sparse index → scan the `.log` file
- B) Binary search the sparse index → scan the `.log` file → pick the segment by base offset
- C) Scan the `.log` file → pick the segment by base offset → binary search the sparse index
- D) Pick the segment by base offset → scan the `.log` file → binary search the sparse index

<details><summary>Answer</summary>

**A.** First, the broker selects the segment with the largest base offset not above the target offset. Next, it binary searches that segment's sparse `.index` file for the last entry not above the target, and finally scans the `.log` file from that byte position until it reaches the offset.

- Why not B: The broker must first choose which segment owns the target offset before it knows which index file to search.
- Why not C: Scanning a `.log` file before picking a segment and searching its index would defeat the purpose of the sparse index.
- Why not D: The broker uses the sparse index first to jump near the target offset instead of scanning the whole `.log` file.
- Ref: [modules/02-storage-segments-indexes-retention-and-compaction.md](../modules/02-storage-segments-indexes-retention-and-compaction.md#4-finding-an-offset-the-sparse-index), https://kafka.apache.org/44/design/design/

</details>

### Q-CCAAK-007 · D1 Apache Kafka Fundamentals · difficulty 1 · single

How many dedicated KRaft controllers are needed in a Kafka 4.4 cluster quorum to survive two simultaneous controller failures?

- A) 4 controllers
- B) 6 controllers
- C) 5 controllers
- D) 3 controllers

<details><summary>Answer</summary>

**C.** The KRaft metadata log commits changes when a majority of controllers stores them. Five controllers keep a majority of three alive after two simultaneous failures, whereas four controllers still tolerate only one.

- Why not A: Four controllers still require three for a majority, so they survive only one failure like three controllers.
- Why not B: An even number adds cost without increasing fault tolerance; five controllers already tolerate two failures.
- Why not D: Three controllers only maintain a majority of two, so losing two controllers stops quorum.
- Ref: [modules/05-replication-in-sync-replicas-and-kraft.md](../modules/05-replication-in-sync-replicas-and-kraft.md#4-the-controllers-and-kraft), https://kafka.apache.org/44/operations/basic-kafka-operations/

</details>

### Q-CCAAK-008 · D1 Apache Kafka Fundamentals · difficulty 2 · scenario

A Kafka 4.4 topic has replication factor 3 and `min.insync.replicas=2`. All 3 replicas are currently in sync, and a producer writes a record with `acks=all`. One follower stalls but has not reached `replica.lag.time.max.ms` (30 seconds). What happens to the write?

- A) It fails right away with `NOT_ENOUGH_REPLICAS` until the follower catches up.
- B) The leader removes the follower after `broker.session.timeout.ms` of 9 seconds.
- C) It waits for all 3 in-sync replicas until the follower catches up or leaves ISR.
- D) It succeeds immediately because the leader and one healthy follower have it.

<details><summary>Answer</summary>

**C.** Because `acks=all` waits for all current in-sync replicas and all 3 are still in the ISR, the leader waits for the stalled follower. Only after the follower either catches up or exceeds `replica.lag.time.max.ms` and leaves the ISR does the high watermark advance.

- Why not A: `NOT_ENOUGH_REPLICAS` occurs only after the ISR shrinks below `min.insync.replicas`, which is 2 here.
- Why not B: `broker.session.timeout.ms` detects a dead broker without heartbeats; slow replication uses `replica.lag.time.max.ms`.
- Why not D: `acks=all` waits for every current member of the ISR, not just `min.insync.replicas` of them.
- Ref: [modules/05-replication-in-sync-replicas-and-kraft.md](../modules/05-replication-in-sync-replicas-and-kraft.md#2-when-a-record-is-committed), https://kafka.apache.org/44/configuration/broker-configs/

</details>

### Q-CCAAK-009 · D1 Apache Kafka Fundamentals · difficulty 2 · single

Which `kafka-topics.sh` command option lists partitions on a Kafka 4.4 cluster where `acks=all` writes are failing right now because the ISR is smaller than `min.insync.replicas`?

- A) `--describe --replication`
- B) `--describe --under-replicated-partitions`
- C) `--describe --unavailable-partitions`
- D) `--describe --under-min-isr-partitions`

<details><summary>Answer</summary>

**D.** Use `kafka-topics.sh --describe --under-min-isr-partitions` with `--bootstrap-server` to find partitions whose ISR has fallen below `min.insync.replicas`. Those partitions reject `acks=all` writes immediately.

- Why not A: The `--replication` flag belongs to `kafka-metadata-quorum.sh describe` for checking controller lag.
- Why not B: This lists any partition whose ISR is smaller than its replica list, even when `acks=all` writes still succeed.
- Why not C: This lists offline partitions that have no leader, not live leaders below `min.insync.replicas`.
- Ref: [modules/05-replication-in-sync-replicas-and-kraft.md](../modules/05-replication-in-sync-replicas-and-kraft.md#6-operating-a-replicated-cluster), https://kafka.apache.org/44/operations/monitoring/

</details>

## Domain 2: Apache Kafka Security

### Q-CCAAK-010 · D2 Apache Kafka Security · difficulty 1 · single

On a Kafka 4.4 broker configured with `listeners=USERS://:9094,SERVICES://:9095`, you need to set a TLS option that applies only to the `SERVICES` listener. Which property prefix must you use?

- A) `listener.name.services.`
- B) `listeners.services.ssl.`
- C) `listener.name.SERVICES.`
- D) `security.protocol.services.`

<details><summary>Answer</summary>

**A.** Kafka applies settings prefixed with `listener.name.<name>.` to one listener only. The listener name in that prefix must be written in lower case, so `SERVICES` becomes `services`.

- Why not B: Per-listener overrides use the `listener.name.<name>.` prefix rather than `listeners.<name>.`.
- Why not C: Listener names in per-listener override prefixes must be written in lower case.
- Why not D: `security.protocol` does not support per-listener scoping via a listener name suffix.
- Ref: [modules/11-security.md](../modules/11-security.md#1-the-three-checks), https://kafka.apache.org/44/security/listener-configuration/

</details>

### Q-CCAAK-011 · D2 Apache Kafka Security · difficulty 1 · single

A Kafka 4.4 cluster enables `SSL` on every listener with TLS 1.3 and `ssl.client.auth=required`. Where are records still readable without encryption by Kafka itself?

- A) Between brokers and controllers
- B) On the broker disks
- C) Between brokers replicating partitions
- D) Between brokers and consumers

<details><summary>Answer</summary>

**B.** TLS protects data only in transit across the network. Kafka has no encryption of its own for records stored on broker disks, so you need encrypted disks or field-level encryption in the producer.

- Why not A: Traffic on a controller listener configured with `SSL` is encrypted in transit by TLS.
- Why not C: Replication traffic travels over the secured inter-broker listener and is encrypted by TLS.
- Why not D: TLS encrypts record traffic between brokers and consumers on `SSL` listeners.
- Ref: [modules/11-security.md](../modules/11-security.md#2-tls), https://kafka.apache.org/44/security/encryption-and-authentication-using-ssl/

</details>

### Q-CCAAK-012 · D2 Apache Kafka Security · difficulty 2 · scenario

A Kafka 4.4 broker uses `SSL` with `ssl.client.auth=required` on both `SERVICES` and `CONTROLLER` listeners. Clients connect to the `SERVICES` port and produce successfully, but the broker cannot reach other brokers or controllers. Its certificate has a trusted CA signature and valid SANs, and its extended key usage lists only `serverAuth`. What is the cause?

- A) PEM keystores require `PKCS#12` conversion before inter-broker TLS can work.
- B) The certificate lacks the `clientAuth` usage required when the broker calls peers.
- C) The broker truststore must hold the broker private key before the certificate.
- D) The `CONTROLLER` listener must use `SASL_PLAINTEXT` when brokers call controllers.

<details><summary>Answer</summary>

**B.** A broker both accepts connections from clients and initiates connections to other brokers and controllers. If the certificate restricts its allowed uses, it must include both `serverAuth` and `clientAuth`.

- Why not A: Since Kafka 2.7, both keystores and truststores support plain PEM files without conversion.
- Why not C: A truststore holds trusted CA certificates, while the keystore holds the private key and certificate.
- Why not D: `CONTROLLER` supports `SSL` with mutual TLS; switching to `SASL_PLAINTEXT` removes encryption.
- Ref: [modules/11-security.md](../modules/11-security.md#2-tls), https://kafka.apache.org/44/security/encryption-and-authentication-using-ssl/

</details>

### Q-CCAAK-013 · D2 Apache Kafka Security · difficulty 2 · scenario

A Node.js client connects over `SSL` to a Kafka 4.4 broker on port 9095 using an IP address instead of a DNS name. The connection fails with `ERR_TLS_CERT_ALTNAME_INVALID`. Which action safely resolves the error?

- A) Connect to the `SERVICES` port without encryption so name checking is skipped.
- B) Set `ssl.endpoint.identification.algorithm=` to empty on the broker listener.
- C) Set `rejectUnauthorized: false` in the Node.js TLS configuration.
- D) Add the IP address to the certificate SAN field and reload the keystore.

<details><summary>Answer</summary>

**D.** `ERR_TLS_CERT_ALTNAME_INVALID` means the bootstrap or advertised address called by the client is missing from the certificate's subject alternative name (SAN) field. Adding the missing name to the certificate and reloading preserves full TLS verification.

- Why not A: A client speaking without TLS to an `SSL` listener fails with `Broker requires TLS`.
- Why not B: This setting belongs to the side that opens the connection, so on a broker listener it changes nothing for this client.
- Why not C: Disabling `rejectUnauthorized` turns off both host name and CA verification, allowing interception.
- Ref: [modules/11-security.md](../modules/11-security.md#2-tls), https://kafka.apache.org/44/security/encryption-and-authentication-using-ssl/

</details>

### Q-CCAAK-014 · D2 Apache Kafka Security · difficulty 2 · multi

An administrator configures `OAUTHBEARER` on a Kafka 4.4 broker that already sets `OAuthBearerValidatorCallbackHandler` and `listener.name.users.oauthbearer.sasl.oauthbearer.jwks.endpoint.url=https://idp.example.com/keys`. Which two additional settings are required so the broker starts and allows that key URL? Select **TWO**.

- A) Configure the same `delegation.token.secret.key` on every broker and controller.
- B) Set `sasl.oauthbearer.expected.audience` and `sasl.oauthbearer.expected.issuer` for the listener.
- C) Add `sasl.oauthbearer.allowed.urls=https://idp.example.com/keys` to `server.properties`.
- D) Pass `-Dorg.apache.kafka.sasl.oauthbearer.allowed.urls=https://idp.example.com/keys` in `KAFKA_OPTS`.
- E) Set `ssl.client.auth=required` on the `USERS` listener to validate JWT signatures.

<details><summary>Answer</summary>

**B, D.** Since Kafka 4.0, the exact key URL must be listed in the `org.apache.kafka.sasl.oauthbearer.allowed.urls` Java system property. Since Kafka 4.4, a broker configured with a key URL will not start unless both `sasl.oauthbearer.expected.audience` and `sasl.oauthbearer.expected.issuer` are set.

- Why not A: `delegation.token.secret.key` is used for SCRAM delegation tokens, not `OAUTHBEARER` provider keys.
- Why not C: Allowed key URLs must be passed as a Java system property, not as a broker configuration setting.
- Why not E: Client certificates are for mutual TLS and do not validate `OAUTHBEARER` token signatures.
- Ref: [modules/11-security.md](../modules/11-security.md#tokens-oauthbearer), https://kafka.apache.org/44/security/authentication-using-sasl/

</details>

### Q-CCAAK-015 · D2 Apache Kafka Security · difficulty 2 · multi

A Java application using Kafka 4.4 runs a transactional producer that also commits consumer offsets on a cluster with `StandardAuthorizer` enabled. Which two ACL grants are needed in addition to `Write` on the output topic? Select **TWO**.

- A) `Write` on the transactional ID resource.
- B) `ClusterAction` on the cluster resource.
- C) `Create` on the cluster resource.
- D) `Read` on the consumer group and on the input topics.
- E) `IdempotentWrite` on the cluster resource.

<details><summary>Answer</summary>

**A, D.** A transactional producer needs `Write` on its output topic and `Write` on its transactional ID. When it also commits consumer offsets inside the transaction, it needs `Read` on the consumer group and on the input topics.

- Why not B: `ClusterAction` belongs to brokers and must not be granted to client applications.
- Why not C: `Create` on the cluster allows creating topics with any name and is not required for transactions.
- Why not E: `IdempotentWrite` on the cluster has not been required since Kafka 2.8.
- Ref: [modules/11-security.md](../modules/11-security.md#the-smallest-set-of-rights), https://kafka.apache.org/44/security/authorization-and-acls/

</details>

### Q-CCAAK-016 · D2 Apache Kafka Security · difficulty 2 · ordering

An administrator migrates broker client and inter-broker traffic on a running Kafka 4.4 cluster from `PLAINTEXT` to a secured listener without an outage. What is the correct order of steps?

- A) Add a secured listener beside the open one → Switch `inter.broker.listener.name` to the secured listener → Close the open listener → Move clients to the secured listener
- B) Switch `inter.broker.listener.name` to the secured listener → Add a secured listener beside the open one → Move clients to the secured listener → Close the open listener
- C) Move clients to the secured listener → Add a secured listener beside the open one → Close the open listener → Switch `inter.broker.listener.name` to the secured listener
- D) Add a secured listener beside the open one → Move clients to the secured listener → Switch `inter.broker.listener.name` to the secured listener → Close the open listener

<details><summary>Answer</summary>

**D.** Both listeners run in parallel while clients migrate one team at a time, then inter-broker traffic switches over. Before closing the open listener, verify with its `connection-count` metric that nothing still uses it.

- Why not A: Closing the open listener before moving clients disconnects every client still using it.
- Why not B: The broker cannot switch inter-broker traffic to a secured listener before that listener is added.
- Why not C: Clients cannot move to a secured listener before it exists, and brokers still need the open listener until switched.
- Ref: [modules/11-security.md](../modules/11-security.md#6-securing-a-running-cluster), https://kafka.apache.org/44/security/incorporating-security-features-in-a-running-cluster/

</details>

### Q-CCAAK-017 · D2 Apache Kafka Security · difficulty 3 · scenario

On a Kafka 4.4 cluster with `StandardAuthorizer` enabled, `User:analyst` is not a super user and has only two ACLs: a prefixed `Allow` for `Read` on `finance.` and an exact `Deny` for `Read` on `finance.salaries`. What happens when `User:analyst` tries to read records from `finance.salaries` and describe that topic?

- A) Both `Read` and `Describe` are allowed by the prefix rule.
- B) Both `Read` and `Describe` are denied by the exact rule.
- C) `Read` is denied, while `Describe` is allowed.
- D) `Read` is allowed only if the prefixed rule matches more characters.

<details><summary>Answer</summary>

**C.** Any fitting `Deny` beats every `Allow` for the same operation, so `Read` on `finance.salaries` is refused. However, an `Allow` for `Read` implies `Describe`, whereas a `Deny` for `Read` does not, so `Describe` stays allowed.

- Why not A: One matching `Deny` always beats any matching `Allow`, regardless of rule order or specificity.
- Why not B: A `Deny` for `Read` does not imply a `Deny` for `Describe`, so the implied `Describe` from the `Allow` remains.
- Why not D: Kafka does not rank ACLs by specificity; any matching `Deny` overrides every `Allow`.
- Ref: [modules/11-security.md](../modules/11-security.md#5-what-may-you-do), https://kafka.apache.org/44/security/authorization-and-acls/

</details>

### Q-CCAAK-018 · D2 Apache Kafka Security · difficulty 3 · scenario

An operator sets a broker keystore password dynamically with `kafka-configs.sh` on a Kafka 4.4 cluster and notices the output masks the password value. They assume the secret is encrypted in Kafka storage because older guides mention `password.encoder.secret`. What is true in Kafka 4.4, and what should they do instead?

- A) The password is encrypted in the metadata log automatically; keep using `kafka-configs.sh` and rotate `password.encoder.secret` yearly.
- B) The password stays only in controller memory; replicate it to brokers with `super.users` permissions.
- C) The password is stored in readable text in the metadata log and `password.encoder.secret` is removed; use restricted config files, a configuration provider, or passwordless PEM files.
- D) The password is encrypted with the delegation token secret; share `delegation.token.secret.key` to protect it.

<details><summary>Answer</summary>

**C.** Although `kafka-configs.sh` hides the password in its output, the value is written as readable text into the metadata log on every controller and broker. Because Kafka 4 removed `password.encoder.secret`, keep broker passwords in restricted files, fetch them with a configuration provider, or use passwordless PEM files.

- Why not A: Kafka 4 no longer has `password.encoder.secret`, and dynamic broker passwords go into the metadata log as readable text.
- Why not B: Dynamic settings are persisted in the metadata log on all controllers and brokers, not kept only in memory.
- Why not D: `delegation.token.secret.key` signs SCRAM delegation tokens and does not encrypt dynamic broker settings.
- Ref: [modules/11-security.md](../modules/11-security.md#7-secrets-in-settings), https://kafka.apache.org/44/configuration/configuration-providers/

</details>

## Domain 3: Deployment Architecture

### Q-CCAAK-019 · D3 Deployment Architecture · difficulty 1 · single

Why does the Kafka documentation advise against `process.roles=broker,controller` for critical clusters?

- A) Such a server cannot be the leader of any partition of a topic.
- B) The combined form works only while ZooKeeper stores the metadata.
- C) A combined server keeps its metadata in memory and loses it at a restart.
- D) Controllers and brokers could not be restarted or scaled separately.

<details><summary>Answer</summary>

**D.** The combined form suits development. In a critical cluster, work on the brokers would also touch the controllers, so the two roles run on separate servers.

- Why not A: A server with both roles is a full broker and leads partitions.
- Why not B: `process.roles` belongs to KRaft, and Kafka 4 has no ZooKeeper mode.
- Why not C: Every controller stores the metadata log on disk, whatever other role it has.
- Ref: [modules/05-replication-in-sync-replicas-and-kraft.md](../modules/05-replication-in-sync-replicas-and-kraft.md#4-the-controllers-and-kraft), https://kafka.apache.org/44/operations/kraft/

</details>

### Q-CCAAK-020 · D3 Deployment Architecture · difficulty 1 · single

An administrator configures tiered storage on a Kafka 4.4 cluster with `remote.log.storage.system.enable=true`. Which topic configuration does the broker reject when combined with `remote.storage.enable=true`?

- A) A topic configured with `remote.copy.lag.ms` set greater than zero.
- B) A topic configured with `local.retention.ms` shorter than `retention.ms`.
- C) A topic configured with replication factor 3 and `min.insync.replicas=2`.
- D) A topic configured with `cleanup.policy=compact`.

<details><summary>Answer</summary>

**D.** Compacted topics are not supported with tiered storage. The broker refuses the combination when `remote.storage.enable=true` is enabled on a compacted topic.

- Why not A: Kafka 4.4 supports delaying remote segment copies with `remote.copy.lag.ms`.
- Why not B: Setting a shorter local retention is required to free local disk space after segments are copied.
- Why not C: Tiered storage supports replicated topics and copies closed segments from the partition leader.
- Ref: [modules/13-tiered-storage-replication-and-capacity.md](../modules/13-tiered-storage-replication-and-capacity.md#what-to-know-before-you-use-it), https://kafka.apache.org/44/operations/tiered-storage/

</details>

### Q-CCAAK-021 · D3 Deployment Architecture · difficulty 2 · scenario

On a Kafka 4.4 cluster with `remote.log.storage.system.enable=true` and a working `RemoteStorageManager` plug-in, an administrator sets `remote.storage.enable=true` on a topic with a 7-day `retention.ms`, leaving `local.retention.ms` and `local.retention.bytes` unset. Remote data grows in the bucket, yet local disks stay full. What is the cause?

- A) An open transaction on every partition is holding the last stable offset inside older segments.
- B) The default `remote.copy.lag.ms` keeps every closed segment on local disk for 7 days before upload.
- C) Both local retention settings default to `-2`, keeping local copies for the full retention time.
- D) Consumers fetching from the topic reset the local segment deletion timer on each read request.

<details><summary>Answer</summary>

**C.** When neither `local.retention.ms` nor `local.retention.bytes` is set, both default to `-2`, matching the total retention. Every closed segment is copied to the remote store while remaining on local disk for the entire 7 days.

- Why not A: Remote objects are already growing in the bucket, which shows segment copying is progressing.
- Why not B: The default value of `remote.copy.lag.ms` is `0`, which copies closed segments right away.
- Why not D: Local deletion depends on local retention limits and a complete remote copy, not on consumer reads.
- Ref: [modules/13-tiered-storage-replication-and-capacity.md](../modules/13-tiered-storage-replication-and-capacity.md#switching-it-on), https://kafka.apache.org/44/operations/tiered-storage/

</details>

### Q-CCAAK-022 · D3 Deployment Architecture · difficulty 2 · scenario

A Kafka 4.4 cluster spans three availability zones with `broker.rack` set on every broker. Zones A and B have 4 brokers each, while zone C has 1 broker. After creating a topic with replication factor 3, the single broker in zone C fills its disk and saturates its network. Why?

- A) Kafka places every partition leader in the availability zone with the fewest active brokers.
- B) The KRaft controller stores extra metadata log copies on zone C to balance rack count.
- C) Replica placement picks racks first, giving the single broker as many replicas as a 4-broker zone.
- D) Rack-aware fetching sends cross-zone consumer traffic to zone C before checking larger zones.

<details><summary>Answer</summary>

**C.** Because `broker.rack` takes priority during placement, Kafka spreads each partition's replicas across all three zones. A zone with one broker receives as many replicas as a zone with four, so that single broker carries four times the load.

- Why not A: Kafka spreads replicas across racks first and does not force all leaders into the smallest zone.
- Why not B: Every broker keeps one copy of the metadata, whatever its zone. Zone C is overloaded because it receives a full zone's share of the partition replicas.
- Why not D: `RackAwareReplicaSelector` matches a consumer's `client.rack` to brokers sharing the same `broker.rack`.
- Ref: [modules/13-tiered-storage-replication-and-capacity.md](../modules/13-tiered-storage-replication-and-capacity.md#3-zones-one-cluster-in-several-buildings), https://kafka.apache.org/44/operations/datacenters/

</details>

### Q-CCAAK-023 · D3 Deployment Architecture · difficulty 2 · scenario

A topic will receive 30 MB/s on average after compression, with a peak of 90 MB/s. It has replication factor 3 and must keep records for 4 days on local disks. How much disk space do the records need in the whole cluster, without any reserve?

- A) About 8 TB
- B) About 10 TB
- C) About 31 TB
- D) About 93 TB

<details><summary>Answer</summary>

**C.** Space is the average speed times the time times the replicas: 30 MB/s × 345,600 s × 3 = 31,104,000 MB. Add a reserve for growth and failures afterwards.

- Why not A: That is three replicas for one day, not for four.
- Why not B: That is one copy of the data; three replicas need three times as much.
- Why not D: That uses the peak, but disks fill with the average speed.
- Ref: [modules/13-tiered-storage-replication-and-capacity.md](../modules/13-tiered-storage-replication-and-capacity.md#5-how-many-brokers), https://kafka.apache.org/44/operations/hardware-and-os/

</details>

### Q-CCAAK-024 · D3 Deployment Architecture · difficulty 3 · scenario

A Kafka 4.4 cluster spans three zones with three brokers in each. All topics have replication factor 3, one replica in each zone, `min.insync.replicas=2`, and producers use `acks=all`. All three KRaft controllers run in zone A. Zone A loses power. What happens to partitions whose leader was in zone A?

- A) They get new leaders, but `acks=all` writes fail with `NOT_ENOUGH_REPLICAS`.
- B) Zones B and C elect new leaders at once, because two in-sync replicas are left.
- C) They stay without a leader, because no majority of controllers is left to elect one.
- D) The brokers in zones B and C take over the controller role until zone A returns.

<details><summary>Answer</summary>

**C.** Leader election needs an active controller, and that needs a majority of the controllers. Two replicas of each partition survive, but nobody can choose a leader. Place one controller in each zone.

- Why not A: Two in-sync replicas would satisfy `min.insync.replicas=2`; what is missing is the election.
- Why not B: Enough replicas are left, but only the active controller can record a new leader, and all controllers are down.
- Why not D: A broker never becomes a controller by itself; `process.roles` decides that at its start.
- Ref: [modules/13-tiered-storage-replication-and-capacity.md](../modules/13-tiered-storage-replication-and-capacity.md#3-zones-one-cluster-in-several-buildings), https://kafka.apache.org/44/operations/datacenters/

</details>

### Q-CCAAK-025 · D3 Deployment Architecture · difficulty 3 · multi

A team runs Kafka 4.4 with MirrorMaker 2 copying `orders` from `west` to `east`, with `west->east.sync.group.offsets.enabled=true` and default checkpoint intervals. The `west` cluster suddenly becomes unreachable, and a consumer group processing 1,000 records per second must fail over to `east`. Which two outcomes should the administrator expect? Select **TWO**.

- A) Consumers in `east` must subscribe to `west.orders` unless `IdentityReplicationPolicy` is configured.
- B) MirrorMaker 2 keeps updating the group's offsets in `east` even while consumers are active there.
- C) Producers in `east` must start writing to `orders` before consumers finish reading `west.orders`.
- D) The group can replay thousands of records because the translated offset lags by up to two minutes plus the gap to the last sync pair.
- E) The group resumes at the exact next record because MirrorMaker 2 translates offsets on every batch.

<details><summary>Answer</summary>

**A, D.** With default intervals (`emit.checkpoints.interval.seconds=60` and `sync.group.offsets.interval.seconds=60`) and `offset.lag.max=100`, translated offsets can be up to two minutes old plus the distance to the last saved pair, causing large replays at 1,000 records per second. By default MirrorMaker 2 also prefixes replicated topics with the source cluster alias (`west.orders`), unless `IdentityReplicationPolicy` is configured.

- Why not B: MirrorMaker 2 writes translated offsets only for consumer groups that have no active member in the target cluster.
- Why not C: Starting producers first can cause new events for a key to be processed before older replicated events.
- Why not E: Checkpoints emit every 60 seconds, sync every 60 seconds, and pairs are saved sparsely around `offset.lag.max`.
- Ref: [modules/13-tiered-storage-replication-and-capacity.md](../modules/13-tiered-storage-replication-and-capacity.md#the-position-of-a-group), https://kafka.apache.org/44/operations/geo-replication-cross-cluster-data-mirroring/

</details>

## Domain 4: Kafka Connect

### Q-CCAAK-026 · D4 Kafka Connect · difficulty 1 · single

In a Kafka Connect 4.4 cluster running in distributed mode, which internal compacted topic stores the positions of source connectors, and what is its default partition count?

- A) `status.storage.topic` with 5 partitions by default
- B) `offset.storage.topic` with 25 partitions by default
- C) The consumer group `connect-<name>` with 5 partitions
- D) `config.storage.topic` with 1 partition by default

<details><summary>Answer</summary>

**B.** In distributed mode, Kafka Connect keeps its state in three compacted topics without local files. `offset.storage.topic` holds the positions of source connectors and has 25 partitions by default.

- Why not A: `status.storage.topic` stores the states of connectors and tasks, not the positions of source connectors.
- Why not C: Consumer offsets in `connect-<name>` store positions for sink connectors, not for source connectors.
- Why not D: `config.storage.topic` stores connector and task configurations, not source positions, and it must have exactly 1 partition.
- Ref: [modules/09-kafka-connect-and-change-data-capture.md](../modules/09-kafka-connect-and-change-data-capture.md#1-workers-connectors-and-tasks), https://kafka.apache.org/44/kafka-connect/user-guide/

</details>

### Q-CCAAK-027 · D4 Kafka Connect · difficulty 2 · scenario

A Kafka Connect 4.4 cluster uses a worker default value converter. An administrator deploys a sink connector whose JSON configuration sets `value.converter.schemas.enable` to `true` but omits `value.converter`. What happens when the connector runs?

- A) Connect switches to `JsonConverter` and enables inline schemas.
- B) Connect ignores the setting silently and keeps the worker converter.
- C) The REST interface rejects the configuration with an error.
- D) The sink task starts and immediately enters the `FAILED` state.

<details><summary>Answer</summary>

**B.** Settings for a converter take effect only when the connector also specifies the converter itself. Because `value.converter` is missing, Kafka Connect ignores `value.converter.schemas.enable` without a warning and uses the worker's default converter.

- Why not A: Connect does not infer a converter class from a converter-specific setting such as `value.converter.schemas.enable`.
- Why not C: Kafka Connect accepts the configuration without rejecting it or logging a warning about the missing converter class.
- Why not D: Omitting `value.converter` does not fail task startup on its own; Connect falls back silently to the worker default.
- Ref: [modules/09-kafka-connect-and-change-data-capture.md](../modules/09-kafka-connect-and-change-data-capture.md#2-the-path-of-a-record), https://kafka.apache.org/44/kafka-connect/user-guide/

</details>

### Q-CCAAK-028 · D4 Kafka Connect · difficulty 2 · scenario

On a distributed Kafka Connect 4.4 cluster, `GET /connectors/app-sink/status` reports `connector.state` as `RUNNING`, task 0 as `FAILED`, and task 1 as `RUNNING`. Lag on consumer group `connect-app-sink` is growing. Which REST request restarts only the failed task?

- A) `POST /connectors/app-sink/restart?includeTasks=true&onlyFailed=true`
- B) `PUT /connectors/app-sink/resume`
- C) `POST /connectors/app-sink/restart?includeTasks=false&onlyFailed=false`
- D) `PUT /connectors/app-sink/pause` followed by `PUT /connectors/app-sink/stop`

<details><summary>Answer</summary>

**A.** A connector and each of its tasks maintain separate states, so a connector stays `RUNNING` while a task is `FAILED` and Connect does not restart it automatically. Calling `POST /connectors/app-sink/restart?includeTasks=true&onlyFailed=true` restarts only what has failed.

- Why not B: `resume` continues a paused or stopped connector and does not restart a task that is in the `FAILED` state.
- Why not C: Setting `includeTasks=false` skips tasks and only restarts the connector itself, leaving task 0 in `FAILED`.
- Why not D: Pausing and stopping interrupt the connector instead of restarting the failed task.
- Ref: [modules/09-kafka-connect-and-change-data-capture.md](../modules/09-kafka-connect-and-change-data-capture.md#3-working-with-the-rest-interface), https://kafka.apache.org/44/kafka-connect/user-guide/

</details>

### Q-CCAAK-029 · D4 Kafka Connect · difficulty 2 · multi

An administrator secures a Kafka Connect 4.4 worker so passwords stay out of connector configurations and connectors can override only approved client settings. Which two worker configuration actions are required? Select **TWO**.

- A) Register `FileConfigProvider` using `config.providers` and `config.providers.file.class`.
- B) Set `plugin.path` to point to the secrets properties file on every worker.
- C) Enable built-in REST authentication on port 8083 so only logged-in users can read configurations.
- D) Store connector secrets inside `config.storage.topic` using `value.converter.schemas.enable=true`.
- E) Set `connector.client.config.override.policy=Allowlist` and list allowed settings in `connector.client.config.override.allowlist`.

<details><summary>Answer</summary>

**A, E.** Registering `org.apache.kafka.common.config.provider.FileConfigProvider` lets connectors reference secrets like `${file:/secrets/db.properties:password}` instead of embedding them in JSON. Setting `connector.client.config.override.policy=Allowlist` with `connector.client.config.override.allowlist` limits which client settings a connector may change, which Kafka recommends since version 4.2.

- Why not B: `plugin.path` specifies directories containing connector Java code, not configuration provider secret files.
- Why not C: The Connect REST interface has no login by default, so access must be restricted to trusted machines at the network level.
- Why not D: `value.converter.schemas.enable` applies to record payloads, not to protecting secrets stored in connector configurations.
- Ref: [modules/09-kafka-connect-and-change-data-capture.md](../modules/09-kafka-connect-and-change-data-capture.md#3-working-with-the-rest-interface), https://kafka.apache.org/44/kafka-connect/user-guide/

</details>

### Q-CCAAK-030 · D4 Kafka Connect · difficulty 2 · ordering

An administrator needs to inspect and modify the stored offsets of a running source connector named `events-src` in Kafka Connect 4.4 using the REST interface. Which sequence of requests is correct?

- A) `GET /connectors/events-src/offsets` → `PUT /connectors/events-src/pause` → `PATCH /connectors/events-src/offsets` → `PUT /connectors/events-src/resume`
- B) `GET /connectors/events-src/offsets` → `PUT /connectors/events-src/stop` → `PATCH /connectors/events-src/offsets` → `PUT /connectors/events-src/resume`
- C) `PUT /connectors/events-src/stop` → `PUT /connectors/events-src/resume` → `GET /connectors/events-src/offsets` → `PATCH /connectors/events-src/offsets`
- D) `PATCH /connectors/events-src/offsets` → `GET /connectors/events-src/offsets` → `PUT /connectors/events-src/stop` → `PUT /connectors/events-src/resume`

<details><summary>Answer</summary>

**B.** Since Kafka 3.5 and 3.6, changing connector offsets via the REST interface requires `PUT …/stop` before `PATCH …/offsets`, with a body matching the shape returned by `GET …/offsets`. After patching the offsets, `PUT …/resume` restarts processing.

- Why not A: `PATCH` on offsets is only allowed after `stop`, not after `pause`, which keeps connections open.
- Why not C: Resuming before calling `PATCH` starts the connector again, and `PATCH` is only allowed after `stop`.
- Why not D: `PATCH` on offsets is refused while the connector runs; `stop` must come first.
- Ref: [modules/09-kafka-connect-and-change-data-capture.md](../modules/09-kafka-connect-and-change-data-capture.md#3-working-with-the-rest-interface), https://kafka.apache.org/44/kafka-connect/user-guide/

</details>

### Q-CCAAK-031 · D4 Kafka Connect · difficulty 2 · multi

An administrator configures a Kafka Connect 4.4 cluster in distributed mode so a supported source connector writes records and offsets exactly once into Kafka, and downstream sink connectors read only committed records. Which two settings are required? Select **TWO**.

- A) Run Connect in standalone mode with a local offset file on one worker.
- B) Set `scheduled.rebalance.max.delay.ms=0` on every worker in the cluster.
- C) Set `errors.tolerance=all` on the source connector configuration.
- D) Set `exactly.once.source.support=enabled` on every worker in the cluster.
- E) Set `consumer.isolation.level=read_committed` on the workers running sink connectors.

<details><summary>Answer</summary>

**D, E.** Exactly-once source delivery into Kafka requires distributed mode with `exactly.once.source.support=enabled` on every worker, plus `exactly.once.support=required` on the connector to verify support. Downstream consumers and Connect sink tasks must use `isolation.level=read_committed` (configured as `consumer.isolation.level=read_committed` on the worker).

- Why not A: Exactly-once source support requires distributed mode, not standalone mode.
- Why not B: Rebalance delay only controls how long Connect waits before moving tasks from a missing worker, not transaction guarantees.
- Why not C: `errors.tolerance` controls how errors on individual records are handled and is unrelated to exactly-once transactions.
- Ref: [modules/09-kafka-connect-and-change-data-capture.md](../modules/09-kafka-connect-and-change-data-capture.md#6-delivery-guarantees), https://kafka.apache.org/44/kafka-connect/user-guide/

</details>

### Q-CCAAK-032 · D4 Kafka Connect · difficulty 3 · scenario

A sink connector in Kafka Connect 4.4 is configured with `errors.tolerance=all`, no `errors.deadletterqueue.topic.name`, and no `errors.log.enable`. Several records fail during converter processing. Operations monitors only connector state, task state, and consumer lag for `connect-app-sink`. What does operations see, and what reveals the missing records?

- A) Connector and task stay `RUNNING` with flat lag; `total-records-skipped` or record counts reveal them.
- B) Lag grows steadily while the task stays `RUNNING`; the dead-letter topic headers reveal them.
- C) Both connector and task stop with error logs written; searching worker logs reveals them.
- D) Task state becomes `FAILED` while connector state stays `RUNNING`; restarting the task reveals them.

<details><summary>Answer</summary>

**A.** Setting `errors.tolerance=all` without a dead-letter topic skips records that fail in converters or transformations, keeping both the connector and task `RUNNING` with no growing lag. Because `errors.log.enable` is not enabled, no log entry is written, leaving only the `total-records-skipped` metric or comparing source and target record counts to reveal the gap.

- Why not B: Skipped records advance past the error so lag does not grow, and no dead-letter topic is configured.
- Why not C: Without `errors.log.enable=true`, skipped records produce no log entry, and `errors.tolerance=all` keeps the task running.
- Why not D: With `errors.tolerance=all`, converter errors do not fail the task, so the task remains `RUNNING`.
- Ref: [modules/09-kafka-connect-and-change-data-capture.md](../modules/09-kafka-connect-and-change-data-capture.md#4-records-that-cannot-be-processed), https://kafka.apache.org/44/kafka-connect/user-guide/

</details>

## Domain 5: Apache Kafka Cluster Configuration

### Q-CCAAK-033 · D5 Apache Kafka Cluster Configuration · difficulty 1 · single

In Kafka 4.4, what is the smallest value allowed for `segment.bytes` on a topic?

- A) 1 MiB (`1048576` bytes)
- B) 14 bytes
- C) 10 MiB (`10485760` bytes)
- D) 1 GiB (`1073741824` bytes)

<details><summary>Answer</summary>

**A.** Since Kafka 4.0, `segment.bytes` must be at least `1048576` bytes (1 MiB). If you need segments to roll quickly during tests, lower `segment.ms` instead.

- Why not B: 14 bytes was the limit before Kafka 4.0, which raised the minimum.
- Why not C: 10 MiB is the default for `segment.index.bytes`, not the minimum for `segment.bytes`.
- Why not D: 1 GiB is the default value of `segment.bytes`, not its minimum.
- Ref: [modules/02-storage-segments-indexes-retention-and-compaction.md](../modules/02-storage-segments-indexes-retention-and-compaction.md#5-retention-deleting-old-segments), https://kafka.apache.org/44/configuration/topic-configs/

</details>

### Q-CCAAK-034 · D5 Apache Kafka Cluster Configuration · difficulty 2 · scenario

A Kafka 4.4 topic uses `cleanup.policy=delete`, `retention.ms=3600000` (1 hour), and the default `segment.ms` of 7 days. A few records arrive every hour, so the active segment stays below `segment.bytes` (1 GiB). After 3 days, `kafka-dump-log.sh` still shows records from the first hour. Why?

- A) Kafka skips segment deletion when a topic stays below 1 GiB in total size.
- B) Kafka refuses to delete records from any topic that still has active consumer groups.
- C) The broker deletes segments only after `file.delete.delay.ms` reaches 7 days.
- D) A segment is deleted only after its largest timestamp is older than `retention.ms`.

<details><summary>Answer</summary>

**D.** With `cleanup.policy=delete`, Kafka removes whole segments and checks each segment's largest timestamp. Steady traffic keeps adding newer timestamps to the active segment, so data can stay for up to `segment.ms` plus `retention.ms` (plus the deletion delay).

- Why not A: Time-based retention deletes old segments regardless of `segment.bytes` or total topic size.
- Why not B: Consumers do not block retention, and slow groups lose unread data without warning.
- Why not C: `file.delete.delay.ms` defaults to one minute and runs only after deletion starts.
- Ref: [modules/02-storage-segments-indexes-retention-and-compaction.md](../modules/02-storage-segments-indexes-retention-and-compaction.md#5-retention-deleting-old-segments), https://kafka.apache.org/44/configuration/topic-configs/

</details>

### Q-CCAAK-035 · D5 Apache Kafka Cluster Configuration · difficulty 2 · multi

When a new record arrives on a Kafka 4.4 broker, which conditions cause the active segment to close and roll to a new segment? Select **TWO**.

- A) The log cleaner finishes compacting the active segment.
- B) A consumer finishes reading the last offset in the active segment.
- C) The `.log` file would exceed `segment.bytes`.
- D) The partition's total size reaches `retention.bytes`.
- E) One of the segment's index files is full.

<details><summary>Answer</summary>

**C, E.** A segment rolls when the next record would push the `.log` file past `segment.bytes`, when the segment is older than `segment.ms`, or when an index file (`.index` or `.timeindex`) is full. Kafka checks these limits only when a new record arrives.

- Why not A: Log compaction never touches the active segment.
- Why not B: Consumers do not affect segment rolling or retention on brokers.
- Why not D: `retention.bytes` triggers deletion of the oldest closed segments, not rolling of the active one.
- Ref: [modules/02-storage-segments-indexes-retention-and-compaction.md](../modules/02-storage-segments-indexes-retention-and-compaction.md#1-what-is-on-disk), https://kafka.apache.org/44/configuration/topic-configs/

</details>

### Q-CCAAK-036 · D5 Apache Kafka Cluster Configuration · difficulty 3 · scenario

A Kafka 4.4 topic uses `cleanup.policy=compact` and `delete.retention.ms=86400000` (1 day). Steady traffic continuously rolls segments and compaction runs regularly. On Monday, a producer writes a tombstone (`null` value) for key `customer-7`. A batch service that updates its local customer table once every Sunday without clearing it first runs next Sunday and still holds `customer-7`. Why?

- A) Tombstones apply only to topics configured with `cleanup.policy=compact,delete`.
- B) Compaction kept the tombstone only until `delete.retention.ms` passed, so the weekly job missed the deletion.
- C) `cleanup.policy=compact` keeps tombstones forever until `retention.ms` also deletes the key.
- D) Compaction removed the tombstone immediately on Monday before the segment closed.

<details><summary>Answer</summary>

**B.** When the cleaner first retains a tombstone, it keeps it for `delete.retention.ms` (1 day) so consumers can observe the deletion, then removes it on a later pass. Because the weekly job ran six days later without rebuilding from empty, it never saw the tombstone and kept its stale copy.

- Why not A: Tombstones are the deletion mechanism for `cleanup.policy=compact` topics.
- Why not C: A compacted topic does not use `retention.ms`; tombstones expire after `delete.retention.ms`.
- Why not D: Compaction never cleans the active segment and keeps a tombstone for at least `delete.retention.ms`.
- Ref: [modules/02-storage-segments-indexes-retention-and-compaction.md](../modules/02-storage-segments-indexes-retention-and-compaction.md#6-compaction-keeping-the-latest-value-of-each-key), https://kafka.apache.org/44/configuration/topic-configs/

</details>

### Q-CCAAK-037 · D5 Apache Kafka Cluster Configuration · difficulty 1 · single

In a Kafka 4.4 cluster spanning several data centers, which combination lets a consumer read from a nearby follower replica?

- A) Setting `broker.rack`, `client.rack`, and `replica.selector.class=org.apache.kafka.common.replica.RackAwareReplicaSelector`.
- B) Setting `broker.rack` and `unclean.leader.election.enable=true` on every broker.
- C) Setting `replica.lag.time.max.ms` to 1000 and `client.rack` on every consumer.
- D) Setting `client.rack` on consumers and leaving broker settings at default.

<details><summary>Answer</summary>

**A.** Consumers normally read from the partition leader. Follower fetching requires `broker.rack` on brokers, `replica.selector.class=org.apache.kafka.common.replica.RackAwareReplicaSelector`, and a matching `client.rack` on the consumer.

- Why not B: `unclean.leader.election.enable` controls leader election during outages, not follower reads.
- Why not C: The lag limit decides which replicas are in sync, not from where consumers read.
- Why not D: Brokers must advertise their rack and enable the rack-aware replica selector first.
- Ref: [modules/05-replication-in-sync-replicas-and-kraft.md](../modules/05-replication-in-sync-replicas-and-kraft.md#1-leader-and-followers), https://kafka.apache.org/44/operations/datacenters/

</details>

### Q-CCAAK-038 · D5 Apache Kafka Cluster Configuration · difficulty 2 · scenario

A topic in Kafka 4.4 has replication factor 3 and `min.insync.replicas=2`. Two brokers holding replicas of partition 0 are down, and a producer sends records to the remaining leader using `acks=1`. What happens?

- A) The leader accepts the writes and the log end offset grows, but consumers cannot read them.
- B) The leader commits the records after `replica.lag.time.max.ms`, making them visible to consumers.
- C) The producer immediately receives `NOT_ENOUGH_REPLICAS` and retries until one broker returns.
- D) The leader refuses the write, and the partition is marked offline until a second replica returns.

<details><summary>Answer</summary>

**A.** When the ISR shrinks below `min.insync.replicas`, the high watermark stops regardless of `acks`. With `acks=1`, the leader still accepts writes that remain invisible to consumers and will be lost if that leader fails.

- Why not B: The high watermark does not advance while ISR size is smaller than `min.insync.replicas`.
- Why not C: Only `acks=all` rejects writes with `NOT_ENOUGH_REPLICAS` when the ISR is below `min.insync.replicas`.
- Why not D: A single living leader stays online and still accepts `acks=1` writes when ISR drops below the minimum.
- Ref: [modules/05-replication-in-sync-replicas-and-kraft.md](../modules/05-replication-in-sync-replicas-and-kraft.md#2-when-a-record-is-committed), https://kafka.apache.org/44/configuration/topic-configs/

</details>

### Q-CCAAK-039 · D5 Apache Kafka Cluster Configuration · difficulty 1 · single

Which broker setting has update mode `read-only` in Kafka 4.4 and requires a `server.properties` change plus a broker restart?

- A) `num.io.threads`
- B) `log.retention.ms`
- C) `ssl.keystore.location`
- D) `num.partitions`

<details><summary>Answer</summary>

**D.** `read-only` settings such as `num.partitions`, `log.dirs`, and `quota.window.num` cannot be changed dynamically. Kafka rejects `kafka-configs.sh` attempts to update them while the broker runs.

- Why not A: `num.io.threads` is a `cluster-wide` dynamic setting that updates without a restart.
- Why not B: `log.retention.ms` is a `cluster-wide` dynamic setting that updates without a restart.
- Why not C: `ssl.keystore.location` is a `per-broker` dynamic setting for a named broker.
- Ref: [modules/12-operations.md](../modules/12-operations.md#2-settings-and-where-they-come-from), https://kafka.apache.org/44/configuration/broker-configs/

</details>

### Q-CCAAK-040 · D5 Apache Kafka Cluster Configuration · difficulty 2 · scenario

A Kafka 4.4 cluster has 6 brokers. The network team allows user `reports` a total of 60 MB/s of reads across the cluster. An administrator runs `kafka-configs.sh --alter --entity-type users --entity-name reports --add-config consumer_byte_rate=62914560` (60 MB/s). What happens when `reports` reads heavily from partitions spread across all 6 brokers?

- A) All brokers coordinate through the controller to cap total reads at 60 MB/s.
- B) The broker rejects reads immediately with a quota error once traffic exceeds 10 MB/s.
- C) Each consumer connection gets its own 60 MB/s limit on each broker it contacts.
- D) Each broker enforces a 60 MB/s limit, so total reads can reach 360 MB/s.

<details><summary>Answer</summary>

**D.** Quotas apply independently on each broker, and all connections of user `reports` share one limit per broker. Setting 60 MB/s on 6 brokers permits up to 360 MB/s cluster-wide; use 10 MB/s per broker (`10485760` bytes/s) to approximate a 60 MB/s total.

- Why not A: Brokers enforce byte-rate quotas locally without coordinating across the cluster.
- Why not B: Quotas throttle connections by delaying responses rather than returning quota errors.
- Why not C: All connections matching the same user rule share that rule's quota on each broker.
- Ref: [modules/12-operations.md](../modules/12-operations.md#4-quotas-one-client-must-not-stop-the-others), https://kafka.apache.org/44/configuration/broker-configs/

</details>

### Q-CCAAK-041 · D5 Apache Kafka Cluster Configuration · difficulty 2 · multi

Which statements about configuration providers (`EnvVarConfigProvider`, `FileConfigProvider`, `DirectoryConfigProvider`) in Kafka 4.4 are true? Select **TWO**.

- A) Both Java clients and `librdkafka` resolve the same `${file:...}` placeholders natively.
- B) Set `allowlist.pattern` or `allowed.paths` to restrict what a provider may read.
- C) `DirectoryConfigProvider` reads an entire file as a secret value using `${dir:/path:file}`.
- D) Providers from `server.properties` also resolve `${env:NAME}` in dynamic changes made with `kafka-configs.sh`.
- E) Dynamic passwords set via `kafka-configs.sh` are automatically encrypted in `__cluster_metadata`.

<details><summary>Answer</summary>

**B, C.** Configuration providers fetch values at startup and must be constrained with `allowlist.pattern` or `allowed.paths` to prevent arbitrary reads. `DirectoryConfigProvider` reads whole files (for example Kubernetes secrets), and the providers of `server.properties` are not used for dynamic `kafka-configs.sh` updates.

- Why not A: `librdkafka` does not understand Kafka configuration provider placeholders.
- Why not D: A dynamic value is resolved only with providers that are themselves set dynamically.
- Why not E: Dynamic password values sit readable in the metadata log.
- Ref: [modules/12-operations.md](../modules/12-operations.md#3-values-from-outside-the-file), https://kafka.apache.org/44/configuration/configuration-providers/

</details>

### Q-CCAAK-042 · D5 Apache Kafka Cluster Configuration · difficulty 2 · ordering

Order the four sources of a Kafka 4.4 broker setting from highest precedence to lowest precedence.

- A) `DYNAMIC_BROKER_CONFIG` → `DYNAMIC_DEFAULT_BROKER_CONFIG` → `STATIC_BROKER_CONFIG` → `DEFAULT_CONFIG`
- B) `DYNAMIC_DEFAULT_BROKER_CONFIG` → `DYNAMIC_BROKER_CONFIG` → `STATIC_BROKER_CONFIG` → `DEFAULT_CONFIG`
- C) `DYNAMIC_BROKER_CONFIG` → `STATIC_BROKER_CONFIG` → `DYNAMIC_DEFAULT_BROKER_CONFIG` → `DEFAULT_CONFIG`
- D) `STATIC_BROKER_CONFIG` → `DYNAMIC_BROKER_CONFIG` → `DYNAMIC_DEFAULT_BROKER_CONFIG` → `DEFAULT_CONFIG`

<details><summary>Answer</summary>

**A.** Kafka checks a broker's own dynamic setting first, then the dynamic default for all brokers, then `server.properties`, and finally the built-in default. `kafka-configs.sh --describe --all` shows these `synonyms` in precedence order.

- Why not B: A per-broker dynamic override beats a cluster-wide dynamic default.
- Why not C: `DYNAMIC_DEFAULT_BROKER_CONFIG` applies to all brokers dynamically and beats the static file.
- Why not D: Dynamic settings live in the metadata log and override `server.properties`.
- Ref: [modules/12-operations.md](../modules/12-operations.md#2-settings-and-where-they-come-from), https://kafka.apache.org/44/configuration/broker-configs/

</details>

### Q-CCAAK-043 · D5 Apache Kafka Cluster Configuration · difficulty 2 · ordering

Order the steps to upgrade a KRaft cluster from Kafka 4.3 to Kafka 4.4 without an outage.

- A) Monitor the cluster on 4.3 features → Check upgrade notes and client versions → Run `kafka-features.sh upgrade --release-version 4.4` → Restart all brokers and controllers to 4.4
- B) Restart all brokers and controllers to 4.4 → Run `kafka-features.sh upgrade --release-version 4.4` → Check upgrade notes and client versions → Monitor the cluster on 4.3 features
- C) Check upgrade notes and client versions → Restart all brokers and controllers to 4.4 → Monitor the cluster on 4.3 features → Run `kafka-features.sh upgrade --release-version 4.4`
- D) Check upgrade notes and client versions → Run `kafka-features.sh upgrade --release-version 4.4` → Restart all brokers and controllers to 4.4 → Monitor the cluster on 4.3 features

<details><summary>Answer</summary>

**C.** A KRaft upgrade has two halves: first replace the binaries across all brokers and controllers while keeping the old feature version so rollback stays possible, then finalize with `kafka-features.sh upgrade --release-version 4.4` after monitoring.

- Why not A: Upgrading binaries and checking release notes must happen before finalizing new feature levels.
- Why not B: Check compatibility before restarting, and monitor before finalizing features because 4.4 metadata cannot downgrade.
- Why not D: All brokers and controllers must run the 4.4 binary before you run `kafka-features.sh upgrade`.
- Ref: [modules/12-operations.md](../modules/12-operations.md#an-upgrade-has-two-halves), https://kafka.apache.org/44/getting-started/upgrade/

</details>

### Q-CCAAK-044 · D5 Apache Kafka Cluster Configuration · difficulty 3 · scenario

A Kafka 4.4 broker has three `consumer_byte_rate` quotas configured: `1048576` bytes/s for client ID `report` (no user), `10485760` bytes/s for user `anna` (no client ID), and `524288` bytes/s for the default client ID (no user). Authenticated user `anna` runs a consumer with client ID `report`. Which `consumer_byte_rate` quota applies?

- A) `11534336` bytes/s, because the broker sums the matching user and client ID limits.
- B) `524288` bytes/s, because the smallest configured quota always wins for safety.
- C) `10485760` bytes/s, because the user rule takes precedence and replaces the client ID rule.
- D) `1048576` bytes/s, because client ID `report` is more specific than a user-only rule.

<details><summary>Answer</summary>

**C.** Kafka searches `(user, client)`, `(user, default)`, `(user, –)` before any `(default, ...)` or `(–, client)` rule. Because `(anna, –)` matches before `(–, report)` and only one rule applies per quota kind, `anna` receives `10485760` bytes/s and bypasses the stricter client ID limit.

- Why not A: Rules are never summed; exactly one rule applies for each quota kind.
- Why not B: Kafka picks a single winning rule by hierarchy rather than taking the smallest value.
- Why not D: In the quota lookup order, every user rule beats every client-ID-only rule.
- Ref: [modules/12-operations.md](../modules/12-operations.md#which-quota-applies), https://kafka.apache.org/44/configuration/broker-configs/

</details>

### Q-CCAAK-045 · D5 Apache Kafka Cluster Configuration · difficulty 3 · single

Before a planned rolling restart of a 3-broker Kafka 4.4 cluster, `kafka-topics.sh --describe --at-min-isr-partitions` lists a topic with replication factor 2 and `min.insync.replicas=2` on brokers 1 and 2. What is the consequence and required action before maintenance?

- A) Only `acks=1` producers fail when broker 1 stops; leave the topic settings unchanged and restart broker 2 before broker 1.
- B) Producers with `acks=all` get `NOT_ENOUGH_REPLICAS` while broker 1 or 2 is down; add a third replica or lower `min.insync.replicas` to 1 first.
- C) The controller automatically raises the replication factor to 3 during a graceful stop; proceed with restarting broker 1 and broker 2 in sequence.
- D) The rolling restart succeeds without write errors because `min.insync.replicas` applies only after an unclean crash; keep the configuration as is.

<details><summary>Answer</summary>

**B.** When a topic's `min.insync.replicas` equals its replication factor, neither broker holding a replica can stop without dropping the ISR below the minimum and failing `acks=all` writes. Give the topic a spare replica (or lower `min.insync.replicas` if single-copy durability is acceptable) before maintenance.

- Why not A: `acks=all` producers fail with `NOT_ENOUGH_REPLICAS`, and stopping either broker breaks the minimum ISR.
- Why not C: Kafka never adds replicas automatically during broker restarts.
- Why not D: A graceful stop still removes the broker from the ISR and drops the count below `min.insync.replicas`.
- Ref: [modules/12-operations.md](../modules/12-operations.md#one-broker-at-a-time), https://kafka.apache.org/44/configuration/broker-configs/

</details>

## Domain 6: Observability

### Q-CCAAK-046 · D6 Observability · difficulty 1 · single

In a Kafka 4.4 KRaft cluster with separate controllers, what value indicates a healthy `kafka.controller:type=KafkaController,name=ActiveControllerCount` metric across the controller quorum?

- A) `0` when no topic or metadata changes are running
- B) `1` in the sum over all controllers
- C) `1` on every controller node in the quorum
- D) The total number of registered brokers in the cluster

<details><summary>Answer</summary>

**B.** In a healthy KRaft cluster, exactly one controller is active, so the sum of `ActiveControllerCount` across all controllers equals `1`. If the sum drops to `0`, the cluster cannot change metadata.

- Why not A: A value of `0` means no active controller exists and nobody can change metadata.
- Why not C: Only one controller can be active at a time, while the others stand by.
- Why not D: This metric counts active controllers, not registered brokers.
- Ref: [modules/12-operations.md](../modules/12-operations.md#alerts-for-the-cluster), https://kafka.apache.org/44/operations/monitoring/

</details>

### Q-CCAAK-047 · D6 Observability · difficulty 2 · scenario

A Kafka 4.4 consumer group has a lag of `1,800,000` records. Producers write `1,000` records per second, and the group processes `1,050` records per second. Assuming steady rates, how long will the group take to catch up?

- A) `30` minutes (`1,800` seconds) of steady processing
- B) `28` minutes (`1,714` seconds) of steady processing
- C) `10` hours (`36,000` seconds) of steady processing
- D) `1` hour (`3,600` seconds) of steady processing

<details><summary>Answer</summary>

**C.** The catch-up time is the lag divided by the difference between the read rate and the arrival rate. Dividing `1,800,000` records by `50` records per second gives `36,000` seconds, or `10` hours.

- Why not A: Dividing lag by the producer rate does not reflect the net catch-up speed.
- Why not B: Dividing lag by the consumer read rate ignores the new records that keep arriving.
- Why not D: Catching up in one hour requires a net speed difference of `500` records per second, not `50`.
- Ref: [modules/12-operations.md](../modules/12-operations.md#6-lag), https://kafka.apache.org/44/operations/monitoring/

</details>

### Q-CCAAK-048 · D6 Observability · difficulty 2 · multi

You are configuring production monitoring for a Kafka 4.4 KRaft cluster that runs separate broker and controller processes. Which **TWO** practices match how JMX metrics should be collected? Select **TWO**.

- A) Expose unauthenticated remote JMX ports directly to the monitoring network
- B) Collect metrics only from brokers because they also report `kafka.controller` metrics
- C) Scrape Java producer and consumer metrics directly from the broker JMX interface
- D) Collect metrics from both the separate controller processes and the brokers
- E) Run an exporter inside the broker process to serve metrics to Prometheus over HTTP

<details><summary>Answer</summary>

**D, E.** In production, teams avoid exposing JMX over the network and instead run an in-process exporter that exposes metrics over HTTP for Prometheus. Because `kafka.controller` metrics come from controllers while broker metrics come from brokers, a cluster with separate controllers requires collecting from both.

- Why not A: JMX is closed for remote access by default and should not be opened directly to the network in production.
- Why not B: Metrics under `kafka.controller` come from controller processes, so separate controllers must be scraped too.
- Why not C: Client metrics under `kafka.producer` and `kafka.consumer` are emitted by the client processes, not the broker.
- Ref: [modules/12-operations.md](../modules/12-operations.md#5-what-to-watch), https://kafka.apache.org/44/operations/monitoring/

</details>

### Q-CCAAK-049 · D6 Observability · difficulty 2 · ordering

In a Kafka 4.4 cluster, one consumer group suddenly slows down. Put these troubleshooting steps in the recommended order.

- A) check cluster alerts → compare all clients vs. one client → check client throttle time → inspect client logs and settings
- B) inspect client logs and settings → check client throttle time → compare all clients vs. one client → check cluster alerts
- C) check client throttle time → check cluster alerts → compare all clients vs. one client → inspect client logs and settings
- D) check cluster alerts → check client throttle time → inspect client logs and settings → compare all clients vs. one client

<details><summary>Answer</summary>

**A.** Start with cluster alerts to repair any cluster-wide outage first. Next, check whether all clients or only one are affected; if only one client is slow, check whether it is throttled before inspecting its logs, settings, and metrics.

- Why not B: Troubleshooting should move from the outside in, starting with cluster alerts before client internals.
- Why not C: Cluster-wide alerts must be ruled out before looking for a quota on one client.
- Why not D: You must determine whether all clients or only one client are affected before checking quotas.
- Ref: [modules/12-operations.md](../modules/12-operations.md#8-from-symptom-to-cause), https://kafka.apache.org/44/operations/monitoring/

</details>

### Q-CCAAK-050 · D6 Observability · difficulty 3 · scenario

An invoicing service runs Java consumers against a Kafka 4.4 cluster. Its only lag alert fires when `records-lag-max` exceeds `10,000`. After a release, every consumer instance crashes on startup and stays down all weekend, yet no alert fires. Why did the alert stay silent, and what change prevents this failure mode?

- A) The broker resets `records-lag-max` to zero when a consumer disconnects, so lower the alert threshold well below `10,000` records to trigger on crashes
- B) Consumer metrics are discarded when retention deletes unread segments, so replace the lag alert with `UnderReplicatedPartitions` on every broker
- C) Crashed consumers freeze `last-poll-seconds-ago` at zero, so alert only when `poll-idle-ratio-avg` rises close to `1` across the group
- D) Dead consumers emit no `records-lag-max` value, so measure committed offsets from outside and treat missing data or stuck offsets as an alarm

<details><summary>Answer</summary>

**D.** `records-lag-max` comes from the consumer process itself and tracks the reading position rather than the committed offset, so crashed consumers report nothing and leave an empty graph. An external tool that queries committed offsets and log ends detects both missing data and stuck offsets.

- Why not A: The `records-lag-max` metric comes from the consumer itself and disappears on crash rather than resetting to zero on the broker.
- Why not B: `UnderReplicatedPartitions` tracks replica sync health rather than whether a consumer group is reading messages.
- Why not C: All Java client metrics vanish when the process dies, and a `poll-idle-ratio-avg` near `1` only means the consumer waits for new records.
- Ref: [modules/12-operations.md](../modules/12-operations.md#6-lag), https://kafka.apache.org/44/operations/monitoring/

</details>

### Q-CCAAK-051 · D6 Observability · difficulty 3 · scenario

After upgrading from an older ZooKeeper-based cluster to Kafka 4.4 in KRaft mode, an alert on `ControllerChannelManager` request metrics never fires during a fault test, and the dashboard shows no error. What explains this behavior, and what should you do?

- A) Brokers fetch metadata themselves in KRaft so those metrics do not exist and old dashboards stay silently empty; verify every alert still receives data after an upgrade
- B) The JMX exporter caches stale MBean definitions across restarts, so perform a rolling restart of the controllers to restore `ControllerChannelManager`
- C) `ControllerChannelManager` metrics require raising `kafka.request.logger=DEBUG` on each broker before KRaft exports them to Prometheus
- D) Those metrics were deprecated and moved under `kafka.server:type=group-coordinator-metrics` in Kafka 4.4, so rewrite the alert query to use that name

<details><summary>Answer</summary>

**A.** In KRaft mode, brokers fetch metadata themselves, so `ControllerChannelManager` metrics do not exist even though the Kafka 4.4 monitoring page still lists them. Dashboards show an empty graph without an error for removed metrics, so you must verify after an upgrade that every alert still receives data.

- Why not B: Those metrics do not exist in KRaft mode, so restarting controllers will not bring them back.
- Why not C: Raising logger verbosity only adds request log detail and cannot recreate metrics removed in KRaft.
- Why not D: `kafka.server:type=group-coordinator-metrics` replaces deprecated `GroupMetadataManager` group metrics, not controller channel metrics.
- Ref: [modules/12-operations.md](../modules/12-operations.md#9-then-vs-now), https://kafka.apache.org/44/operations/monitoring/

</details>

## Domain 7: Troubleshooting

### Q-CCAAK-052 · D7 Troubleshooting · difficulty 3 · scenario

A Kafka 4.4 cluster has eligible leader replicas (ELR) enabled, replication factor `3`, and `min.insync.replicas=2`. Brokers `1`, `2`, and `3` crashed one after another. Only broker `1` is running again, and `kafka-topics.sh --describe` shows `Isr:` empty and `Elr: 2,3`, leaving the partition offline. Why is it offline, and what should you do first?

- A) Broker `1` may miss committed records because it is absent from `Elr`; start broker `2` or `3` first.
- B) The partition needs a smaller quorum; lower `min.insync.replicas` to `1` so broker `1` can lead.
- C) Broker `1` is fenced in metadata; run `kafka-cluster.sh unregister --id 1` to let election continue.
- D) No safe leader exists with `Isr` empty; enable `unclean.leader.election.enable=true` to bring broker `1` online.

<details><summary>Answer</summary>

**A.** With ELR enabled, replicas that leave the ISR when it drops below `min.insync.replicas` (or after that) still hold all committed records. Because broker `1` is in neither `Isr` nor `Elr`, electing it could lose data, so you should start broker `2` or `3` first.

- Why not B: Changing `min.insync.replicas` while replicas are missing resets the ELR instead of safely promoting broker `1`.
- Why not C: Unregistering broker `1` removes it from metadata rather than electing a safe leader from the ELR.
- Why not D: Unclean leader election can lose committed records that broker `1` does not have while `Elr` still lists safe candidates.
- Ref: [modules/05-replication-in-sync-replicas-and-kraft.md](../modules/05-replication-in-sync-replicas-and-kraft.md#when-no-safe-candidate-is-left), https://kafka.apache.org/44/operations/basic-kafka-operations/

</details>

### Q-CCAAK-053 · D7 Troubleshooting · difficulty 3 · multi

A Kafka 4.4 cluster runs `StandardAuthorizer` with `SASL_SSL` and `SCRAM-SHA-512`, and `connections.max.reauth.ms` is left at its default `0`. After deleting user `supplier`, their already-open Java client connection keeps reading records. Select **TWO** actions that stop this access or prevent the same gap for future SASL logins.

- A) Wait for the default 24-hour SCRAM session timeout to close the open connection.
- B) Add a `Deny` rule for `Describe` on the topic so the open connection stops fetching.
- C) Remove the user's ACL rules, since the authorizer checks them on every request.
- D) Set a positive `connections.max.reauth.ms` on each SASL listener to force re-authentication.
- E) Set `ssl.client.auth=required` on the `SASL_SSL` listener to revoke active SCRAM sessions.

<details><summary>Answer</summary>

**C, D.** With `connections.max.reauth.ms=0`, Kafka checks a SCRAM password only when the connection opens, so deleting the user does not close existing connections. Removing the user's ACL rules stops access immediately because rules are checked on every request, and setting a positive `connections.max.reauth.ms` forces future SASL sessions (supported by Java clients since 2.2) to re-authenticate.

- Why not A: With `connections.max.reauth.ms=0`, SCRAM sessions have no expiration limit and remain open.
- Why not B: A `Deny` applies only to its exact operation, so denying `Describe` still leaves `Read` allowed.
- Why not E: That setting enforces client certificates on new connections and does not re-check deleted SCRAM passwords.
- Ref: [modules/11-security.md](../modules/11-security.md#4-a-login-that-ends), https://kafka.apache.org/44/security/authentication-using-sasl/

</details>

### Q-CCAAK-054 · D7 Troubleshooting · difficulty 3 · scenario

A Kafka 4.4 cluster recently enabled `StandardAuthorizer` with `allow.everyone.if.no.acl.found=true`. After a team adds a single `Allow` rule for its new reader on topic `invoices`, all other consumers on `invoices` fail with `TOPIC_AUTHORIZATION_FAILED` within seconds. Why did this happen, and how should you avoid it on the next topic?

- A) The new rule conflicts by prefix matching; end the topic name with a dot to isolate teams.
- B) `allow.everyone.if.no.acl.found=true` is ignored unless `User:ANONYMOUS` is placed in `super.users`.
- C) ACL rules require a rolling restart of brokers; restart every broker after adding the new rule.
- D) The fallback applies only to resources with no rules; add `Allow` for `User:*` and `All` first.

<details><summary>Answer</summary>

**D.** The setting `allow.everyone.if.no.acl.found=true` stops applying to a resource as soon as any ACL rule exists for it. Adding an `Allow` for `User:*` with operation `All` first keeps existing clients working while you add exact rules and review `kafka.authorizer.logger` before removing the wildcard rule.

- Why not A: An exact rule on `invoices` does not conflict by prefix, and adding a dot to the topic name does not preserve existing readers.
- Why not B: Adding `User:ANONYMOUS` to `super.users` grants full access to every unauthenticated caller across the whole cluster.
- Why not C: ACL rules propagate through the metadata log without restarts, and the other consumers failed because the topic now has a rule.
- Ref: [modules/11-security.md](../modules/11-security.md#6-securing-a-running-cluster), https://kafka.apache.org/44/security/incorporating-security-features-in-a-running-cluster/

</details>

### Q-CCAAK-055 · D7 Troubleshooting · difficulty 1 · single

A Java producer in Kafka 4.4 fails with `MESSAGE_TOO_LARGE` (`RecordTooLargeException`) while writing to a healthy cluster. Which pair of settings should you compare first?

- A) `retention.bytes` on the topic and `buffer.memory` on the producer
- B) `replica.lag.time.max.ms` on the broker and `fetch.max.bytes` on the consumer
- C) `delivery.timeout.ms` on the producer and `RequestQueueSize` on the broker
- D) `max.message.bytes` on the topic and `max.request.size` on the producer

<details><summary>Answer</summary>

**D.** A mismatch between the topic's `max.message.bytes` and the producer's `max.request.size` is the frequent cause of `MESSAGE_TOO_LARGE` or `RecordTooLargeException`. Comparing both limits first shows which side is rejecting the record.

- Why not A: Those control segment deletion on disk and producer buffer memory, not single-record limits.
- Why not B: Those settings govern ISR membership and consumer fetch size, not producer record size limits.
- Why not C: Those relate to send timeouts and broker queue depth, not oversized message rejections.
- Ref: [modules/12-operations.md](../modules/12-operations.md#8-from-symptom-to-cause), https://kafka.apache.org/44/operations/basic-kafka-operations/

</details>

### Q-CCAAK-056 · D7 Troubleshooting · difficulty 1 · single

The metric `kafka.controller:type=KafkaController,name=OfflinePartitionsCount` shows 3. What does this mean for clients of those partitions?

- A) They can read, but every write fails until the ISR grows again.
- B) They can neither read nor write, because the partitions have no leader.
- C) They are only slower, because one replica of each partition lags behind.
- D) They notice nothing, because the followers answer instead of the leader.

<details><summary>Answer</summary>

**B.** An offline partition has no leader, so nobody can use it. Find the brokers that hold its replicas and start them.

- Why not A: Reads need a leader too, and an offline partition has none.
- Why not C: Lagging replicas are counted by `UnderReplicatedPartitions`.
- Why not D: Followers cannot replace a missing leader; one must be elected first.
- Ref: [modules/12-operations.md](../modules/12-operations.md#alerts-for-the-cluster), https://kafka.apache.org/44/operations/monitoring/

</details>

### Q-CCAAK-057 · D7 Troubleshooting · difficulty 2 · scenario

On a Kafka 4.4 cluster, producers writing with `acks=all` experience higher latency. In `kafka.network:type=RequestMetrics,name=TotalTimeMs` for `request=Produce`, `RemoteTimeMs` is the largest part while `RequestQueueTimeMs` and `LocalTimeMs` stay small. What is the most likely cause?

- A) Too few I/O threads are configured, so requests wait in the broker queue.
- B) The broker is waiting up to `fetch.max.wait.ms` for new records to arrive.
- C) A follower replica is slow to replicate the new batches from the leader.
- D) The leader broker disk is slow or reading older segments no longer in memory.

<details><summary>Answer</summary>

**C.** For `request=Produce`, `RemoteTimeMs` measures the time spent waiting for followers to replicate records when `acks=all` is used. Small `RequestQueueTimeMs` and `LocalTimeMs` values point away from thread exhaustion and the leader's local disk.

- Why not A: Busy or blocked I/O threads increase `RequestQueueTimeMs` rather than `RemoteTimeMs`.
- Why not B: Waiting up to `fetch.max.wait.ms` explains high `RemoteTimeMs` on fetch requests, not on produce requests.
- Why not D: A slow leader disk increases `LocalTimeMs` rather than `RemoteTimeMs`.
- Ref: [modules/12-operations.md](../modules/12-operations.md#is-the-broker-busy), https://kafka.apache.org/44/operations/monitoring/

</details>

### Q-CCAAK-058 · D7 Troubleshooting · difficulty 2 · scenario

An external monitor samples committed offsets and log ends on a Kafka 4.4 cluster. Partition 0 shows a lag of 3 records with an unchanged committed offset across several minutes. Partition 1 shows a lag of 32,000 records that moves up and down and reached 0 once. How should these two partitions be classified?

- A) Both partitions are `ok`, because the combined lag is below 50,000 records.
- B) Partition 0 is `stuck`, and partition 1 is `ok`.
- C) Partition 0 is `ok`, and partition 1 is `behind`.
- D) Both partitions are `behind`, because neither stays at zero lag continuously.

<details><summary>Answer</summary>

**B.** Checking whether the committed offset moves matters more than the raw record count. Partition 0 is `stuck` because waiting records are not being committed, while partition 1 is `ok` because its lag reached 0 at least once.

- Why not A: Fixed record-count thresholds ignore movement and hide a stalled low-traffic partition.
- Why not C: A partition with waiting records whose committed offset never advances is `stuck`, while one that reached 0 is `ok`.
- Why not D: A partition is `behind` only when lag grows with every measurement, not when it fluctuates or hits zero.
- Ref: [modules/12-operations.md](../modules/12-operations.md#6-lag), https://kafka.apache.org/44/operations/monitoring/

</details>

### Q-CCAAK-059 · D7 Troubleshooting · difficulty 2 · scenario

A Kafka 4.4 topic has `remote.storage.enable=true` and `local.retention.ms` shorter than `retention.ms`. The remote store is reachable, yet the local disk is filling up and `kafka.server:type=BrokerTopicMetrics,name=RemoteCopyLagBytes` keeps growing for this topic. The local segments pile up in one partition. What should you inspect there?

- A) An active segment that passed `retention.bytes` before the remote copy finished.
- B) A `remote.log.delete.on.disable=true` flag blocking closed segments from uploading.
- C) A hanging transaction holding back the last stable offset, checked with `kafka-transactions.sh find-hanging`.
- D) A compacted topic setting that silently stops old remote segments from deleting.

<details><summary>Answer</summary>

**C.** Kafka copies a closed segment to remote storage only when all of its records lie before the last stable offset. A hanging transaction whose end marker never reached the partition stops copying for good, so local segments cannot be deleted.

- Why not A: Active segments always stay local and are not eligible for copying to remote storage.
- Why not B: That flag only deletes remote data when tiered storage is turned off for a topic, not during normal copying.
- Why not D: Brokers refuse to combine compaction with tiered storage rather than allowing copy lag to grow.
- Ref: [modules/13-tiered-storage-replication-and-capacity.md](../modules/13-tiered-storage-replication-and-capacity.md#when-may-the-local-copy-go), https://kafka.apache.org/44/operations/tiered-storage/

</details>

### Q-CCAAK-060 · D7 Troubleshooting · difficulty 2 · ordering

You are removing broker `4` from a running Kafka 4.4 cluster without letting new replicas land on it or leaving `FencedBrokerCount` above `0`. Put the steps in the correct order.

- A) Reassign all partitions off broker `4` → Set `cordoned.log.dirs=*` on broker `4` → Stop broker `4` → Run `kafka-cluster.sh unregister --id 4`
- B) Set `cordoned.log.dirs=*` on broker `4` → Stop broker `4` → Reassign all partitions off broker `4` → Run `kafka-cluster.sh unregister --id 4`
- C) Set `cordoned.log.dirs=*` on broker `4` → Reassign all partitions off broker `4` → Run `kafka-cluster.sh unregister --id 4` → Stop broker `4`
- D) Set `cordoned.log.dirs=*` on broker `4` → Reassign all partitions off broker `4` → Stop broker `4` → Run `kafka-cluster.sh unregister --id 4`

<details><summary>Answer</summary>

**D.** First cordon broker `4` so no new replicas are assigned to it, then reassign all of its partitions including internal topics such as `__consumer_offsets`. After stopping the broker, unregister it so `FencedBrokerCount` does not stay above `0`.

- Why not A: Without cordoning first, new topics or partitions can be placed on broker `4` while existing partitions move off.
- Why not B: Stopping broker `4` before moving its partitions leaves replicas unavailable during the reassignment.
- Why not C: The broker must be stopped before it is unregistered from the cluster metadata.
- Ref: [modules/13-tiered-storage-replication-and-capacity.md](../modules/13-tiered-storage-replication-and-capacity.md#6-growing-and-shrinking), https://kafka.apache.org/44/operations/basic-kafka-operations/

</details>

## Mock exam

Take the mock exam before you work through the domains, because it uses the same 60 questions in another order.

> [!IMPORTANT]
> The vendor publishes the time, 90 minutes, but neither the number of questions nor the passing score. The 60 questions and the 70 % below are study conventions of this track, not facts about the exam.

- 60 questions in **90 minutes**, so 90 seconds for each. Try 65 minutes for the first pass and 25 minutes for the questions you marked.
- One point for each question. A `multi` question counts only when both answers are right.
- Study target: **42 of 60** (70 %). Below that, repeat the modules of your weakest domain.
- No documentation and no running cluster.

### Delivery order

| Position | Question | Position | Question | Position | Question | Position | Question | Position | Question |
| --: | --- | --: | --- | --: | --- | --: | --- | --: | --- |
| 1 | 007 | 13 | 036 | 25 | 051 | 37 | 027 | 49 | 054 |
| 2 | 026 | 14 | 057 | 26 | 037 | 38 | 048 | 50 | 009 |
| 3 | 046 | 15 | 042 | 27 | 028 | 39 | 055 | 51 | 021 |
| 4 | 040 | 16 | 017 | 28 | 044 | 40 | 006 | 52 | 020 |
| 5 | 008 | 17 | 018 | 29 | 052 | 41 | 023 | 53 | 047 |
| 6 | 010 | 18 | 015 | 30 | 034 | 42 | 022 | 54 | 056 |
| 7 | 045 | 19 | 058 | 31 | 019 | 43 | 050 | 55 | 031 |
| 8 | 053 | 20 | 013 | 32 | 033 | 44 | 060 | 56 | 005 |
| 9 | 038 | 21 | 011 | 33 | 025 | 45 | 024 | 57 | 041 |
| 10 | 030 | 22 | 014 | 34 | 001 | 46 | 035 | 58 | 039 |
| 11 | 012 | 23 | 043 | 35 | 032 | 47 | 029 | 59 | 002 |
| 12 | 016 | 24 | 004 | 36 | 059 | 48 | 049 | 60 | 003 |

### Scoring key

Difficulty mix: 14 at difficulty 1, 32 at difficulty 2, 14 at difficulty 3.

| Question ID | Domain | Type | Difficulty | Correct answer | Target module |
| --- | --- | --- | --- | --- | --- |
| Q-CCAAK-001 | D1 Apache Kafka Fundamentals | single | 1 | B | Module 01 |
| Q-CCAAK-002 | D1 Apache Kafka Fundamentals | scenario | 2 | B | Module 01 |
| Q-CCAAK-003 | D1 Apache Kafka Fundamentals | multi | 2 | B, E | Module 01 |
| Q-CCAAK-004 | D1 Apache Kafka Fundamentals | scenario | 3 | B | Module 01 |
| Q-CCAAK-005 | D1 Apache Kafka Fundamentals | single | 1 | D | Module 02 |
| Q-CCAAK-006 | D1 Apache Kafka Fundamentals | ordering | 2 | A | Module 02 |
| Q-CCAAK-007 | D1 Apache Kafka Fundamentals | single | 1 | C | Module 05 |
| Q-CCAAK-008 | D1 Apache Kafka Fundamentals | scenario | 2 | C | Module 05 |
| Q-CCAAK-009 | D1 Apache Kafka Fundamentals | single | 2 | D | Module 05 |
| Q-CCAAK-010 | D2 Apache Kafka Security | single | 1 | A | Module 11 |
| Q-CCAAK-011 | D2 Apache Kafka Security | single | 1 | B | Module 11 |
| Q-CCAAK-012 | D2 Apache Kafka Security | scenario | 2 | B | Module 11 |
| Q-CCAAK-013 | D2 Apache Kafka Security | scenario | 2 | D | Module 11 |
| Q-CCAAK-014 | D2 Apache Kafka Security | multi | 2 | B, D | Module 11 |
| Q-CCAAK-015 | D2 Apache Kafka Security | multi | 2 | A, D | Module 11 |
| Q-CCAAK-016 | D2 Apache Kafka Security | ordering | 2 | D | Module 11 |
| Q-CCAAK-017 | D2 Apache Kafka Security | scenario | 3 | C | Module 11 |
| Q-CCAAK-018 | D2 Apache Kafka Security | scenario | 3 | C | Module 11 |
| Q-CCAAK-019 | D3 Deployment Architecture | single | 1 | D | Module 05 |
| Q-CCAAK-020 | D3 Deployment Architecture | single | 1 | D | Module 13 |
| Q-CCAAK-021 | D3 Deployment Architecture | scenario | 2 | C | Module 13 |
| Q-CCAAK-022 | D3 Deployment Architecture | scenario | 2 | C | Module 13 |
| Q-CCAAK-023 | D3 Deployment Architecture | scenario | 2 | C | Module 13 |
| Q-CCAAK-024 | D3 Deployment Architecture | scenario | 3 | C | Module 13 |
| Q-CCAAK-025 | D3 Deployment Architecture | multi | 3 | A, D | Module 13 |
| Q-CCAAK-026 | D4 Kafka Connect | single | 1 | B | Module 09 |
| Q-CCAAK-027 | D4 Kafka Connect | scenario | 2 | B | Module 09 |
| Q-CCAAK-028 | D4 Kafka Connect | scenario | 2 | A | Module 09 |
| Q-CCAAK-029 | D4 Kafka Connect | multi | 2 | A, E | Module 09 |
| Q-CCAAK-030 | D4 Kafka Connect | ordering | 2 | B | Module 09 |
| Q-CCAAK-031 | D4 Kafka Connect | multi | 2 | D, E | Module 09 |
| Q-CCAAK-032 | D4 Kafka Connect | scenario | 3 | A | Module 09 |
| Q-CCAAK-033 | D5 Apache Kafka Cluster Configuration | single | 1 | A | Module 02 |
| Q-CCAAK-034 | D5 Apache Kafka Cluster Configuration | scenario | 2 | D | Module 02 |
| Q-CCAAK-035 | D5 Apache Kafka Cluster Configuration | multi | 2 | C, E | Module 02 |
| Q-CCAAK-036 | D5 Apache Kafka Cluster Configuration | scenario | 3 | B | Module 02 |
| Q-CCAAK-037 | D5 Apache Kafka Cluster Configuration | single | 1 | A | Module 05 |
| Q-CCAAK-038 | D5 Apache Kafka Cluster Configuration | scenario | 2 | A | Module 05 |
| Q-CCAAK-039 | D5 Apache Kafka Cluster Configuration | single | 1 | D | Module 12 |
| Q-CCAAK-040 | D5 Apache Kafka Cluster Configuration | scenario | 2 | D | Module 12 |
| Q-CCAAK-041 | D5 Apache Kafka Cluster Configuration | multi | 2 | B, C | Module 12 |
| Q-CCAAK-042 | D5 Apache Kafka Cluster Configuration | ordering | 2 | A | Module 12 |
| Q-CCAAK-043 | D5 Apache Kafka Cluster Configuration | ordering | 2 | C | Module 12 |
| Q-CCAAK-044 | D5 Apache Kafka Cluster Configuration | scenario | 3 | C | Module 12 |
| Q-CCAAK-045 | D5 Apache Kafka Cluster Configuration | single | 3 | B | Module 12 |
| Q-CCAAK-046 | D6 Observability | single | 1 | B | Module 12 |
| Q-CCAAK-047 | D6 Observability | scenario | 2 | C | Module 12 |
| Q-CCAAK-048 | D6 Observability | multi | 2 | D, E | Module 12 |
| Q-CCAAK-049 | D6 Observability | ordering | 2 | A | Module 12 |
| Q-CCAAK-050 | D6 Observability | scenario | 3 | D | Module 12 |
| Q-CCAAK-051 | D6 Observability | scenario | 3 | A | Module 12 |
| Q-CCAAK-052 | D7 Troubleshooting | scenario | 3 | A | Module 05 |
| Q-CCAAK-053 | D7 Troubleshooting | multi | 3 | C, D | Module 11 |
| Q-CCAAK-054 | D7 Troubleshooting | scenario | 3 | D | Module 11 |
| Q-CCAAK-055 | D7 Troubleshooting | single | 1 | D | Module 12 |
| Q-CCAAK-056 | D7 Troubleshooting | single | 1 | B | Module 12 |
| Q-CCAAK-057 | D7 Troubleshooting | scenario | 2 | C | Module 12 |
| Q-CCAAK-058 | D7 Troubleshooting | scenario | 2 | B | Module 12 |
| Q-CCAAK-059 | D7 Troubleshooting | scenario | 2 | C | Module 13 |
| Q-CCAAK-060 | D7 Troubleshooting | ordering | 2 | D | Module 13 |
