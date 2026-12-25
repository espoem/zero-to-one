# Valkey Glossary

Terms of the [Valkey track](README.md) in English with Czech equivalents. Czech teams often use the English word; where that is usual, the table gives both. The track repeats the general terms its reader needs.

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Access Control List (ACL)** | **Seznam řízení přístupu** | The rules that say which commands, keys and channels a user may use. | [Valkey: Access control lists](https://valkey.io/topics/acl/) |
| **Active Defragmentation** | **Aktivní defragmentace** | Moving values together while the server runs, so that memory pages can go back to the system. | [Valkey: Memory optimization](https://valkey.io/topics/memory-optimization/) |
| **AOF Rewrite** | **Přepis AOF** | Replacing the log by a short base with the present data. | [Valkey: Persistence](https://valkey.io/topics/persistence/) |
| **Append-Only File (AOF)** | **Soubor AOF (log změn)** | A log of all changes that the server runs again at its start. | [Valkey: Persistence](https://valkey.io/topics/persistence/) |
| **Asynchronous Replication** | **Asynchronní replikace** | The primary answers before the replicas have the change. | [Valkey: Replication](https://valkey.io/topics/replication/) |
| **At-Least-Once Delivery** | **Doručení alespoň jednou** | A message is repeated until it is confirmed, so it can arrive several times. | [Valkey: Streams](https://valkey.io/topics/streams-intro/) |
| **At-Most-Once Delivery** | **Doručení nejvýše jednou** | A message arrives once or never. Pub/Sub works like this. | [Valkey: Pub/Sub](https://valkey.io/topics/pubsub/) |
| **Atomic Slot Migration** | **Atomický přesun slotů** | Moving slots so that clients see only the old or only the new owner. | [Valkey: Atomic slot migration](https://valkey.io/topics/atomic-slot-migration/) |
| **Atomicity** | **Atomičnost** | Other clients see all effects of a transaction or script, or none. It does not include a rollback. | [Valkey: Transactions](https://valkey.io/topics/transactions/) |
| **B+ Tree** | **B+ strom** | A sorted tree with many entries per node and all data in the leaves. Large sorted sets use it since 9.2. | [Valkey: Sorted sets](https://valkey.io/topics/sorted-sets/) |
| **Backfill** | **Zpětné naplnění indexu** | Reading the keys that existed before an index was created. | [Valkey: Search](https://valkey.io/topics/search/) |
| **Bitmap** | **Bitová mapa** | A string in which commands set, read and count single bits. | [Valkey: Bitmaps](https://valkey.io/topics/bitmaps/) |
| **Bloom Filter** | **Bloomův filtr** | A small bit array that answers "surely not" or "probably" to the question whether an item was added. | [Valkey: Bloom filters](https://valkey.io/topics/bloomfilters/) |
| **Bulk String** | **Řetězec s délkou (_bulk string_)** | A string in the protocol that starts with its length in bytes, so it can hold any data. | [Valkey: Protocol](https://valkey.io/topics/protocol/) |
| **Cache Stampede** | **Nápor na databázi po vypršení klíče (_cache stampede_)** | Many readers load the same missing value at the same time. | [Valkey: SET](https://valkey.io/commands/set/) |
| **Cache-Aside** | **Cache vedle databáze (_cache-aside_)** | The program reads the cache, loads a missing value from the database and stores it. | [Valkey: Client-side caching](https://valkey.io/topics/client-side-caching/) |
| **Client-Side Caching** | **Cache na straně klienta** | Copies in the memory of the program. The server sends a message when a key changes. | [Valkey: Client-side caching](https://valkey.io/topics/client-side-caching/) |
| **Command Log** | **Protokol příkazů** | A list of slow commands, large requests and large replies. | [Valkey: COMMANDLOG GET](https://valkey.io/commands/commandlog-get/) |
| **Consumer Group** | **Skupina konzumentů** | Readers of a stream that share its entries. Each group gets all entries. | [Valkey: Streams](https://valkey.io/topics/streams-intro/) |
| **Copy-on-Write** | **Kopírování při zápisu** | Two processes share memory, and a page is copied only when one of them changes it. | [Valkey: Persistence](https://valkey.io/topics/persistence/) |
| **Dead-Letter Stream** | **Stream pro nezpracovatelné zprávy (_dead-letter_)** | A second stream for entries that failed too often. | [Valkey: Streams](https://valkey.io/topics/streams-intro/) |
| **Effects Replication** | **Replikace účinků** | Replicas get the single writes of a script, not the script. | [Valkey: Scripting](https://valkey.io/topics/eval-intro/) |
| **Encoding** | **Vnitřní kódování (_encoding_)** | The form in which the server stores a value of a type, for example `listpack` or `hashtable`. | [Valkey: Memory optimization](https://valkey.io/topics/memory-optimization/) |
| **Eviction** | **Vyřazení klíče (_eviction_)** | Removing keys because the memory limit is reached. | [Valkey: Key eviction](https://valkey.io/topics/lru-cache/) |
| **Expiry (TTL)** | **Vypršení platnosti (_TTL_)** | Removing a key or field when its time is over. | [Valkey: EXPIRE](https://valkey.io/commands/expire/) |
| **Failover** | **Převzetí služby (_failover_)** | A replica becomes the primary because the old one is gone. | [Valkey: Sentinel](https://valkey.io/topics/sentinel/) |
| **Fencing Token** | **Ochranný token (_fencing token_)** | A number that grows with each lock. The protected data refuses lower numbers. | [Valkey: Distributed locks](https://valkey.io/topics/distlock/) |
| **Fixed Window** | **Pevné časové okno** | Counting requests in time spans of equal length. | [Valkey: INCREX](https://valkey.io/commands/increx/) |
| **Forkless Snapshot** | **Snímek bez `fork()`** | A snapshot that a thread of the server writes itself. A key is saved before it is changed. | [Valkey: Forkless operations](https://valkey.io/topics/forkless/) |
| **Fragmentation** | **Fragmentace paměti** | Memory that the process holds but cannot give back, because its pages are partly in use. | [Valkey: Memory optimization](https://valkey.io/topics/memory-optimization/) |
| **Function** | **Funkce na serveru** | Named Lua code in a library that the server saves and replicates. | [Valkey: Functions](https://valkey.io/topics/functions-intro/) |
| **Generic Cell Rate Algorithm (GCRA)** | **Algoritmus GCRA** | A rate limit that stores one time per caller and allows a short burst. | [ITU-T I.371](https://www.itu.int/rec/T-REC-I.371) |
| **Geospatial Index** | **Geoprostorový index** | A sorted set whose scores are made from longitude and latitude. | [Valkey: Geospatial](https://valkey.io/topics/geospatial/) |
| **Hash** | **Hash (záznam s poli)** | A value with fields that can be read and changed one by one. | [Valkey: Hashes](https://valkey.io/topics/hashes/) |
| **Hash Slot** | **Hašovací slot** | One of 16,384 parts of the key space. Each belongs to one primary. | [Valkey: Cluster specification](https://valkey.io/topics/cluster-spec/) |
| **Hash Tag** | **Hašovací značka (_hash tag_)** | The part of a key in braces. Only it decides about the slot. | [Valkey: Cluster specification](https://valkey.io/topics/cluster-spec/) |
| **Hierarchical Navigable Small World (HNSW)** | **HNSW** | A graph of neighbours for a fast, approximate search of near vectors. | [Valkey: Search](https://valkey.io/topics/search/) |
| **Hit Ratio** | **Úspěšnost cache (_hit ratio_)** | The share of reads that find their value in the cache. | [Valkey: INFO](https://valkey.io/commands/info/) |
| **Hot Key** | **Horký klíč** | A key that gets a large share of all requests, so that its server is overloaded. | [Valkey: Hot keys](https://valkey.io/topics/hotkeys/) |
| **HyperLogLog** | **HyperLogLog** | A structure of at most about 12 KB that estimates the number of different members. | [Valkey: HyperLogLogs](https://valkey.io/topics/hyperloglogs/) |
| **Idempotency Key** | **Klíč idempotence** | A value that the client sends with every attempt of the same request, so that the server can recognize a repetition. | [IETF draft](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/) |
| **Invalidation** | **Zneplatnění** | Removing a copy, or telling its holder that it is old. | [Valkey: Client-side caching](https://valkey.io/topics/client-side-caching/) |
| **Key** | **Klíč** | The name under which the server stores one value. | [Valkey: Keyspace](https://valkey.io/topics/keyspace/) |
| **Lazy Freeing** | **Uvolňování na pozadí (_lazy freeing_)** | Freeing the memory of a removed value in another thread. | [Valkey: UNLINK](https://valkey.io/commands/unlink/) |
| **Lease** | **Dočasné oprávnění (_lease_)** | A unique mark with an expiry time under a missing key. Only its holder may store the value. | [Valkey: SET](https://valkey.io/commands/set/) |
| **Least Frequently Used (LFU)** | **Nejméně často používané (_LFU_)** | Policy that evicts the keys with the lowest estimated number of accesses. | [Valkey: Key eviction](https://valkey.io/topics/lru-cache/) |
| **Least Recently Used (LRU)** | **Nejdéle nepoužité (_LRU_)** | Policy that evicts the keys whose last access is the oldest. The server estimates it from samples. | [Valkey: Key eviction](https://valkey.io/topics/lru-cache/) |
| **Listpack** | **Listpack (souvislý blok záznamů)** | One piece of memory with all entries of a small collection in a row. | [Valkey: Memory optimization](https://valkey.io/topics/memory-optimization/) |
| **Lock with an Expiry (Lease)** | **Zámek s vypršením (_lease_)** | A lock that frees itself after a time if its holder does not extend it. | [Valkey: Distributed locks](https://valkey.io/topics/distlock/) |
| **Main Thread** | **Hlavní vlákno** | The one thread that runs all commands, one after the other. | [Valkey: Latency](https://valkey.io/topics/latency/) |
| **Module** | **Modul serveru** | A library that adds types and commands to the server. | [Valkey: Modules](https://valkey.io/topics/modules-intro/) |
| **Optimistic Locking** | **Optimistické zamykání** | Working without a lock and repeating if somebody changed the data in the meantime. | [Valkey: Transactions](https://valkey.io/topics/transactions/) |
| **Path Hash** | **Hash s cestami (_path hash_)** | A value that stores fields at byte paths and finds stored prefixes of a path. New in 9.2. | [Valkey: Path hashes](https://valkey.io/topics/path-hashes/) |
| **Pending Entries List (PEL)** | **Seznam nepotvrzených záznamů (_PEL_)** | The entries that a group has handed out and that are not confirmed. | [Valkey: Streams](https://valkey.io/topics/streams-intro/) |
| **Pipeline** | **Zřetězení příkazů (_pipelining_)** | Sending several commands without waiting for each reply. The commands stay separate. | [Valkey: Pipelining](https://valkey.io/topics/pipelining/) |
| **Protected Mode** | **Chráněný režim** | Without a password and address the server answers only its own machine. | [Valkey: Security](https://valkey.io/topics/security/) |
| **Publish/Subscribe (Pub/Sub)** | **Publikování a odběr (_Pub/Sub_)** | Passing messages to all who listen now, without keeping them. | [Valkey: Pub/Sub](https://valkey.io/topics/pubsub/) |
| **Push Message** | **Nevyžádaná zpráva (_push_)** | A message of RESP3 that the server sends without a request. | [Valkey: Protocol](https://valkey.io/topics/protocol/) |
| **Quorum** | **Kvórum** | In Sentinel, the number of processes that must agree that the primary is down. | [Valkey: Sentinel](https://valkey.io/topics/sentinel/) |
| **Radix Tree** | **Radixový strom** | A tree in which keys with the same beginning share nodes. | [Valkey: Path hashes](https://valkey.io/topics/path-hashes/) |
| **Recall** | **Úplnost (_recall_)** | The share of the right results that a search finds. | [Valkey: Search](https://valkey.io/topics/search/) |
| **Reciprocal Rank Fusion (RRF)** | **Fúze podle pořadí (_RRF_)** | Joining ranked lists by the places of their entries instead of their scores. | [Valkey: FT.HYBRID](https://valkey.io/commands/ft.hybrid/) |
| **Redlock** | **Redlock** | A lock on several independent servers that needs a majority. | [Valkey: Distributed locks](https://valkey.io/topics/distlock/) |
| **Replication Backlog** | **Zásobník replikace (_backlog_)** | The last changes that a primary keeps for replicas that were away for a short time. | [Valkey: Replication](https://valkey.io/topics/replication/) |
| **Replication ID** | **Identifikátor replikace** | A name for one history of the data. A promoted replica starts a new one. | [Valkey: Replication](https://valkey.io/topics/replication/) |
| **Resident Set Size (RSS)** | **Rezidentní paměť (_RSS_)** | The memory a process holds as the operating system sees it. | [Valkey: INFO](https://valkey.io/commands/info/) |
| **RESP** | **Protokol RESP** | The protocol between client and server. Version 2 is the default of a connection, `HELLO 3` switches to version 3. | [Valkey: Protocol](https://valkey.io/topics/protocol/) |
| **Role** | **Role** | A named set of rights that can be given to several users. Since 9.2. | [Valkey: Access control lists](https://valkey.io/topics/acl/) |
| **Round-Trip Time (RTT)** | **Doba obrátky (_RTT_)** | The time for a request to the server and the reply back. | [Valkey: Pipelining](https://valkey.io/topics/pipelining/) |
| **Score** | **Skóre** | The 64-bit floating-point number that gives a member its place in a sorted set. | [Valkey: Sorted sets](https://valkey.io/topics/sorted-sets/) |
| **Script Cache** | **Cache skriptů** | The scripts that the server knows by their hash. It can lose them at any time. | [Valkey: Scripting](https://valkey.io/topics/eval-intro/) |
| **Sentinel** | **Sentinel** | A process that watches servers and replaces a dead primary together with others. | [Valkey: Sentinel](https://valkey.io/topics/sentinel/) |
| **Shard** | **Shard (část clusteru)** | A primary with its replicas. They hold the same slots. | [Valkey: Cluster tutorial](https://valkey.io/topics/cluster-tutorial/) |
| **Snapshot (RDB)** | **Snímek (_RDB_)** | A file with all data of one moment. | [Valkey: Persistence](https://valkey.io/topics/persistence/) |
| **Sorted Set** | **Seřazená množina** | A set whose members are ordered by score, then by bytes. | [Valkey: Sorted sets](https://valkey.io/topics/sorted-sets/) |
| **Stream** | **Stream (proud záznamů)** | A log in memory. Its entries have an ID with the time and several fields. | [Valkey: Streams](https://valkey.io/topics/streams-intro/) |
| **Transaction** | **Transakce** | Commands between `MULTI` and `EXEC` that run without another client in between. | [Valkey: Transactions](https://valkey.io/topics/transactions/) |
| **Transport Layer Security (TLS)** | **Zabezpečení transportní vrstvy** | Encryption of a connection, with a check of one or both sides by certificates. | [Valkey: TLS](https://valkey.io/topics/tls/) |
| **Valkey GLIDE** | **Valkey GLIDE** | The client library of the Valkey project, with one core for several languages. | [Valkey: GLIDE](https://glide.valkey.io/) |
| **Vector Search** | **Vektorové vyhledávání** | Finding entries whose lists of numbers are close to a given one. | [Valkey: Search](https://valkey.io/topics/search/) |
| **Write-Behind** | **Odložený zápis (_write-behind_)** | Writing to the cache now and to the database later. | [Valkey: Persistence](https://valkey.io/topics/persistence/) |
