# Module 12 — Operations, security and migration

The server runs, and other people depend on it. This module is about the daily work: who may do what, how you see a problem before your users do, how you find its cause, and how you get to a new version without a break.

**After this module you can:**

- give each program only the rights that it needs, with users and roles;
- encrypt connections and check both sides with certificates;
- name the numbers to watch, and find a slow command or a hot key;
- move from Redis OSS or an older Valkey to the current version, with a way back.

**You need:** [Module 09](09-persistence-and-snapshots.md) and [Module 10](10-replication-and-sentinel.md). The live tests use the services `valkey` and `older` in `docker-compose.yml`.

---

## 1. Three walls

Valkey trusts its clients. Whoever reaches the port and has a user with all rights can read and delete everything with one command.

| Wall       | Setting                           | It stops                                      |
| ---------- | --------------------------------- | --------------------------------------------- |
| Network    | `bind`, firewall, private network | People who should not reach the port at all   |
| Encryption | `tls-port`, certificates          | People who can listen in between              |
| Rights     | Users and roles (ACL)             | A program with an error, or a stolen password |

Without a password and without `bind`, Valkey answers only requests from its own machine. This is the **protected mode**. In a container it is often switched off, because requests come from outside. Then the network is your only wall. Publish the port only on `127.0.0.1`, or not at all.

---

## 2. Users and roles

Each connection belongs to a **user**. A new connection is the user `default`, who may do everything. So create your own users, and switch `default` off:

```text
ACL SETROLE cache-reader ~cache:* +@read
ACL SETROLE cache-writer ~cache:* +@write +@read
ACL SETUSER shop on ><password> role=cache-writer ~cart:* +get +set +del +info
ACL SETUSER default off
ACL SAVE
```

| Rule                    | Meaning                                               |
| ----------------------- | ----------------------------------------------------- |
| `~cart:*`               | Keys that begin with `cart:`, for reading and writing |
| `%R~price:*`            | These keys only for reading                           |
| `+get`, `-keys`         | Allow or forbid one command                           |
| `+@read`, `-@dangerous` | The same for a whole category. `ACL CAT` lists them   |
| `db=0`                  | Only this database, since 9.1                         |
| `role=a,b`              | Roles, since 9.2. This replaces all earlier roles     |

The rules for commands work from left to right. The last one that fits wins. So `+@all -@dangerous` is useful, and `-@dangerous +@all` allows everything.

<!-- algorithm: MAY-RUN lib=../examples/lib/12-access-rules.ts#isAllowed -->

```text
MAY-RUN(user, command, keys)
1  for each set of rules in (own rules of the user, then each role) do
2      // invariant: no earlier set allows the whole command
3      last ← the last command rule in the set that names command or one of its categories
4      if last allows the command
5         and each key fits a key rule of the same set, with the needed access then
6          return yes
7  return no
```

**Optimizations:** the server keeps one bit per command for each set, so line 3 is a single look and does not depend on the number of rules. Key patterns must be compared one after the other, so a user with hundreds of patterns pays for them on every command. Short prefixes are cheaper than many single names.

Two results surprise people:

- **Sets do not add up.** One role may read `shop:*`, another may write `cart:*`. Together they do not allow writing to `shop:*`.
- **A role cannot be limited by the user.** A set can only add rights. If a role allows too much, change the role.

The model is in [TypeScript](../examples/lib/12-access-rules.ts), [Python](../examples/python/lib/access_rules.py) and [Scala](../examples/scala/lib/AccessRules.scala). A live test compares it with `ACL DRYRUN`, which answers the same question on a real server without running the command.

Users that you create with `ACL SETUSER` live in memory. `ACL SAVE` writes them to the file from `aclfile`; without such a file use `CONFIG REWRITE`. `ACL LOG` shows refused commands and wrong passwords.

> [!TIP]
> Test a new user with your real client library. GLIDE sends `INFO` when it connects, and `INFO` is in the category `@dangerous`. Without `+info` the connection fails.

**LDAP:** the bundle has a module that checks passwords against a directory such as Active Directory. The rights still come from the users in Valkey.

---

## 3. Encrypted connections

```text
# no connections without encryption
port 0
tls-port 6379
tls-cert-file server.crt
tls-key-file server.key
tls-ca-cert-file ca.crt
# replicas and the servers of a cluster also use TLS
tls-replication yes
tls-cluster yes
# read new certificate files once a day
tls-auto-reload-interval 86400
```

By default the server also asks the **client** for a certificate, `tls-auth-clients yes`. With `no` the password is enough. `tls-auth-clients-user` takes the name of the user from the certificate, so the program needs no password at all.

The client must check the name and the issuer of the server. Many examples on the internet switch this check off. Then the connection is encrypted, but you do not know with whom.

Our live test creates its own authority and three certificates. A client with the right certificate gets an answer. A client that does not know the authority refuses the server, and the server refuses a client without a certificate.

TLS needs CPU time. `io-threads` takes a part of it from the main thread ([Module 01](01-model-protocol-and-first-server.md)).

---

## 4. What to watch

| Number from `INFO` | Alarm when |
| --- | --- |
| `used_memory` against `maxmemory` | It is above 80 % and the server is not a cache |
| `mem_fragmentation_ratio` | Clearly above 1.5 for hours, or below 1, which means swap |
| `evicted_keys` | It grows, and you did not plan for eviction |
| `keyspace_hits`, `keyspace_misses` | The hit rate drops |
| `connected_clients`, `rejected_connections` | Near `maxclients`; any rejected connection |
| `blocked_clients` | It grows without end |
| `master_link_status`, offset of the replicas | `down`, or the distance grows |
| `rdb_last_bgsave_status`, `aof_last_write_status` | Not `ok` |
| `latest_fork_usec` | Above some 100 ms |

Measure the response time **from your program** too. The server does not see the network or a queue in the client library.

**Settings of the machine**, once per server: `vm.overcommit_memory=1`, so that a copy of the process can start; transparent huge pages off, because they make each copy slower; some swap, so that a mistake makes the server slow and does not kill it.

---

## 5. Finding the cause

```mermaid
flowchart TD
    A["Requests are slow"] --> B{"Is the CPU of the main thread at 100 %?"}
    B -->|"yes"| C["COMMANDLOG GET 10 slow<br/>INFO commandstats"]
    B -->|"no"| D{"valkey-cli --latency is also slow?"}
    C --> E["One slow command: change it"]
    C --> F["Many quick ones: pipeline, cache,<br/>HOTKEYS GET"]
    D -->|"yes"| G["Machine: swap, disk, copy of the process<br/>LATENCY LATEST"]
    D -->|"no"| H["Network or client: pool, large replies<br/>COMMANDLOG GET 10 large-reply"]
```

| Tool | It shows | Before you use it |
| --- | --- | --- |
| `COMMANDLOG GET 10 slow` | Commands above 10 ms, with their arguments | On by default. The time in the queue is not included |
| `COMMANDLOG GET 10 large-reply` | Replies above 1 MB. Also `large-request` | On by default |
| `INFO commandstats` | Calls and time per command | On by default |
| `LATENCY LATEST` | Breaks by cause: fork, disk, expiry | Set `latency-monitor-threshold 100` |
| `HOTKEYS GET` | Keys with the most accesses, since 9.2 | Set `hotkeys-top-k`. The result is an estimate |
| `valkey-cli --bigkeys`, `--memkeys` | The largest keys | Reads all keys in small steps |
| `CLIENT LIST` | Each connection, its buffers and last command | Set a name in each program |
| `MONITOR` | Every command | Only for seconds. It costs a lot of throughput |

---

## 6. A new version

A replica may be **newer** than its primary. So the way without a long break is:

```mermaid
sequenceDiagram
    participant P as Programs
    participant O as Old server
    participant N as New server
    Note over N: operator runs REPLICAOF old 6379
    O-->>N: full copy, then all changes
    Note over N: wait for master_link_status:up
    P->>O: stop writing for a moment
    O-->>N: last changes, checked with WAIT
    Note over N: operator runs REPLICAOF NO ONE
    P->>N: programs use the new address
```

With Sentinel or a cluster, update all replicas first, then change roles with `SENTINEL FAILOVER … COORDINATED` or `CLUSTER FAILOVER`, and update the old primary last.

**From where can you come?**

| Source | Way |
| --- | --- |
| Valkey 7.2, 8.x, 9.x | Replication, or the snapshot file |
| Redis OSS up to 7.2 | The same: Valkey began as a copy of 7.2.4 |
| Redis 7.4 and later | Not with files or replication, because the format is another one. Read and write key by key with a tool or your own program |

**The way back.** The snapshot file of a new version cannot be read by an old one. Over replication, a current primary writes the copy in the older format for an older replica. This works only while no key needs something new. In our live test the old server gets all data back from 9.2. Then one hash field gets an expiry, and the new server refuses with `Can't store key`. So before an update:

1. Make a backup and try to restore it.
2. Keep the old server for some days.
3. Do not use new commands or types until you are sure that you stay.

**Check in your programs:** `INFO` still reports `redis_version:7.2.4`, because old libraries look at it. The real version is in `valkey_version`. Commands that only Redis has, such as `JSON` in the core or `VADD`, need the bundle or do not exist.

---

## 7. Then vs now

**Versions of Valkey**

| Version | Date | Important for practice |
| --- | --- | --- |
| 7.2.5 | April 2024 | First stable version. The same data and commands as Redis OSS 7.2 |
| 8.0 | September 2024 | New I/O threads, copy to replicas over two connections, `CLUSTER SLOT-STATS` |
| 8.1 | March 2025 | New hash table with less memory per key, `SET … IFEQ`, `COMMANDLOG` |
| 9.0 | October 2025 | Atomic slot migration, expiry of hash fields, databases in a cluster, `DELIFEQ` |
| 9.1 | May 2026 | `MSETEX`, `HGETDEL`, `CLUSTERSCAN`, rights per database |
| 9.2 | November 2026 | Roles, `HOTKEYS`, `INCREX`, snapshots without a copy of the process |

Each minor version gets corrections for three years.

| Then | Now |
| --- | --- |
| `requirepass`: one password for all | Users and roles |
| `rename-command FLUSHALL ""` | `-flushall` or `-@dangerous` for the user |
| `SLOWLOG GET` | `COMMANDLOG GET … slow`; the old name still works |
| `redis-cli --hotkeys`, only with an LFU policy | `HOTKEYS GET` |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The open port**

- **Naive assumption / failure mode:** `ports: ['6379:6379']` in a compose file on a server with a public address, because "there is a firewall".
- **Mechanism and observable signal:** Docker writes its own rules in front of the firewall. After some hours all keys are gone, and there is a new key with a demand for money or a strange `cron` line.
- **Production practice and trade-off:** Publish on `127.0.0.1` or only in the container network, and switch the `default` user off; for a look from outside you then need a tunnel.

**Case 2: The curious colleague**

- **Naive assumption / failure mode:** Everybody uses the same password with all rights, and somebody looks for a key with `KEYS *`.
- **Mechanism and observable signal:** The server stands still for seconds; `COMMANDLOG GET 10 slow` shows the command and the address, but not the person.
- **Production practice and trade-off:** One user per program and person, people without `@dangerous`; somebody has to maintain the rights, and roles make this bearable.

**Case 3: Update on Friday, back on Monday**

- **Naive assumption / failure mode:** A team updates in place and starts to use field expiry the same day. On Monday an old library makes trouble, and they want to go back.
- **Mechanism and observable signal:** The old version does not start with the new file: `Can't handle RDB format version`.
- **Production practice and trade-off:** Update over a replica and wait with new features; for some days you pay for two servers.

## Expert and Niche Boundary Cases

- **Two half rights — Trigger:** a user has a role that reads all keys and a role that writes a few. **Observable signal:** `NOPERM` for a write, although "write" and "all keys" are both somewhere in the rights. **Blast radius:** single commands of one program. **Decision/containment rule:** put the command and its keys into the same role, and check with `ACL DRYRUN`. Proof: [`../examples/12-access-rules.test.ts`](../examples/12-access-rules.test.ts) › `"rules of two roles do not add up for one command"`.
- **The order of the rules — Trigger:** somebody adds `+@all` at the end of an existing user. **Observable signal:** none, until a forbidden command works. **Blast radius:** everything that this user can reach. **Decision/containment rule:** write the whole user again with `reset` at the front, instead of adding rules. Proof: [`../examples/12-access-rules.test.ts`](../examples/12-access-rules.test.ts) › `"the last matching rule decides about a command"`.
- **More roles, more rights — Trigger:** a role "read only" is given to a user in order to limit it. **Observable signal:** the user can still write. **Blast radius:** a false feeling of safety. **Decision/containment rule:** roles only add; remove the other rights instead. Proof: [`../examples/12-access-rules.test.ts`](../examples/12-access-rules.test.ts) › `"one more role never takes a permission away"`.
- **The way back closes silently — Trigger:** one program uses a new type after the update. **Observable signal:** an older replica never finishes its copy; the primary logs `Can't store key`. **Blast radius:** the plan for going back. **Decision/containment rule:** forbid the new commands in the rights until the old server is switched off. Proof: non-executable — it needs two versions of the server; the live test of this module shows it.

## Continuity

- **Previous module:** [Module 11: Cluster](11-cluster.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 12 of the ordered route.
- **Cross-track ownership:** optional reading: [security-identity · Module 04](../../../architecture/security-identity/modules/04-pki-x509-and-mtls.md#1-x509-certificate-architecture-rfc-5280) explains certificates and authorities.

---

## Interview Drill

<details><summary>1. How do you secure a new Valkey server?</summary>

A private network, TLS, the `default` user off, and one user per program with only its keys and commands. See [§ 1](#1-three-walls).
</details>

<details><summary>2. A user has two roles. How does the server decide?</summary>

It checks each set of rules alone. One of them must allow the command and all its keys. Rights from two sets are not combined. See [§ 2](#2-users-and-roles).
</details>

<details><summary>3. What is wrong with `-@dangerous +@all`?</summary>

The last fitting rule wins, so everything is allowed. The order must be the other way round. See [§ 2](#2-users-and-roles).
</details>

<details><summary>4. The slow log is empty, but the requests are slow. Where do you look?</summary>

The log has only the time of the command itself. The cause can be the queue in front of the main thread, a break of the machine, the network or the client. See [§ 5](#5-finding-the-cause).
</details>

<details><summary>5. How do you update without a long break?</summary>

Add the new version as a replica, wait until it has everything, stop writes for a moment, promote it, and change the address. See [§ 6](#6-a-new-version).
</details>

<details><summary>6. Can you go back?</summary>

Not with the file. Over replication it can work, if no key uses something new. A backup and the old server are the safe way. See [§ 6](#6-a-new-version).
</details>

<details><summary>7. Can Valkey read the data of Redis 8?</summary>

No. Redis changed the format after 7.2. You must copy key by key. See [§ 6](#6-a-new-version).
</details>
