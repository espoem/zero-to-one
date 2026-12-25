# Module 12 — Security and Encryption

A new MongoDB server on your own machine asks nobody for a password. This module closes it step by step: the network, the login, the rights, and at the end fields that even the administrator of the database cannot read.

**After this module you can:**

- start a server that accepts only known programs;
- give each program only the rights that it needs;
- change passwords, keys and certificates without a stop;
- choose between the kinds of encryption, and say what each one does not protect;
- search in encrypted fields.

**You need:** [Module 01](01-document-model-bson-and-first-server.md) and [Module 08](08-replication.md).

---

## 1. The order of the doors

```mermaid
flowchart LR
  P["Program"] --> N["Network: who can reach the port?"]
  N --> T["TLS: is this the right server?"]
  T --> L["Login: who is this?"]
  L --> R["Roles: may it do this?"]
  R --> D["Data"]
```

Do these five things before the first real document:

1. **Network.** A packaged server listens only on `127.0.0.1`. A container image listens on all addresses. Open the port only for the machines of your programs, never for the internet.
2. **Access control.** Set `security.authorization: enabled` and create users.
3. **TLS** for all connections (`net.tls.mode: requireTLS`), also between the members.
4. **One user for each program**, each with its own rights.
5. **Updates.** Install patch releases soon. They contain security fixes.

In Atlas, points 2 and 3 are always on. You are still responsible for the list of allowed addresses, the users and their rights.

Start the secured server for this module:

```bash
docker compose --profile security up -d --wait
```

---

## 2. Who is there

| Mechanism | For whom | Edition |
| --- | --- | --- |
| SCRAM-SHA-256 (name and password, default) | Programs and people | All |
| X.509 (a certificate) | Programs, members of the set | All |
| OIDC (an account of your company or cloud) | People and programs, no stored password | Enterprise, Atlas |
| Kerberos | Older company networks | Enterprise |
| LDAP | Deprecated since 8.0; do not start with it | Enterprise |

**The first user.** With access control and without any user, a connection from the same machine may create one user. This is the **localhost exception**. It ends with this user. Give it rights for administration, and create all others with it.

**The members of a replica set** must also log in to each other: with a shared file (`keyFile`) or with certificates. This setting turns on access control for everybody.

**A user belongs to the database where it was created.** The program must name this database with `authSource`. A wrong `authSource` gives "Authentication failed", although name and password are right.

**Changes without a stop:**

- **Password of a program:** create a second user, give it to the program, remove the first one. If you change the password directly, running programs fail when they open their next connection.
- **Shared file:** it can contain several keys, as a YAML list. Restart the members one by one with old and new, then with only the new one.
- **Certificates:** replace the files and run `rotateCertificates`. A restart is not needed.

---

## 3. What it may do

A **role** is a list of rights. A right is an action in a place, for example `find` in `shop.orders`.

```javascript
db.getSiblingDB('shop').createRole({
  role: 'orderReader',
  privileges: [{ resource: { db: 'shop', collection: 'orders' }, actions: ['find'] }],
  roles: [],
});
db.getSiblingDB('shop').createRole({
  role: 'orderWriter',
  privileges: [{ resource: { db: 'shop', collection: 'orders' }, actions: ['insert', 'update'] }],
  roles: ['orderReader'],
});
db.getSiblingDB('shop').createUser({ user: 'web', pwd: passwordPrompt(), roles: ['orderWriter'] });
```

<!-- algorithm: ALLOWED lib=../examples/lib/12-roles.ts#allowed -->

```text
ALLOWED(roles, granted, action, place)
1   reached = granted
2   for each role r in reached
3       // invariant: no role before r allows the action
4       if a right of r contains the action and the place
5           return true
6       add the roles that r inherits to reached, if they are not there
7   return false
```

**Optimizations:** The server calculates the rights of a user once and keeps them in memory until a role changes. A set of reached roles also protects against a circle of roles.

Implementation: [TypeScript](../examples/lib/12-roles.ts), [Python](../examples/python/lib/roles.py) and [Scala](../examples/scala/lib/Roles.scala). The [live test](../examples/integration/12-security.test.ts) compares it with the server.

**There is no "no".** A role can only add rights. If a user has `readAnyDatabase`, a second role cannot hide one collection. Start with nothing and add.

**Ready-made roles:**

| Role | Use it for | Remark |
| --- | --- | --- |
| `read`, `readWrite` | One database, for a program | `readWrite` may also drop collections and create indexes |
| `dbAdmin` | Indexes, validation, statistics |  |
| `clusterMonitor` | Monitoring | Reads no documents of your programs |
| `backup`, `restore` | Backup tools |  |
| `userAdmin…` | Managing users | Can give itself every right |
| `root` | Emergency | Never for a program |

**Less than a collection.** Rights end at the collection. If support may see orders but not card numbers, create a view without these fields and give rights only for the view. A view can also use `$$USER_ROLES` (since 7.0) and show each role something else.

---

## 4. Do not trust the input

A web request can contain an object where you expect a text:

```javascript
// Request body: { "customer": "anna", "code": { "$ne": null } }
db.orders.findOne({ customer: body.customer, code: body.code }); // finds the order without the code
```

The filter now says "the code is not empty". This is an **operator injection**.

```javascript
db.orders.findOne({ customer: { $eq: body.customer }, code: { $eq: body.code } }); // finds nothing
```

Two protections belong together. First, check the type of every field at the border of your program. Second, use `$eq` for values from the outside; then an object is only an object.

Never build `$where`, `$function`, or the name of a field or collection from the input.

---

## 5. Encryption: three places

| Kind | Protects against | Does not protect against | Edition |
| --- | --- | --- | --- |
| TLS | Somebody who reads the network | Anybody with a login | All |
| Encryption of the files | A stolen disk or backup | Anybody with a login; the memory | Enterprise, Atlas; otherwise encrypt the disk |
| Encryption in the program | Administrators, the provider, a stolen database | Somebody who controls your program or its keys | All; automatic only in Enterprise and Atlas |

The first two should always be on. They cost little. The third costs work and functions. Use it for a few fields: health data, national ID numbers, bank accounts.

**The driver does the third kind.** It encrypts before sending and decrypts after receiving. The server never has the key.

```mermaid
flowchart LR
  K["Master key in a key service"] -->|"opens"| D["Data key, stored encrypted in the key vault"]
  D -->|"encrypts"| F["One field of a collection"]
```

Two levels of keys make a change cheap: for a new master key, only the small data keys are encrypted again (`rewrapManyDataKey`), not all documents.

**A lost key is lost data.** If a data key or the master key is deleted, nobody can read the field again, not even MongoDB. Back up the key vault together with the data, and do not delete old master keys. You can also use this effect: with one data key for each person, deleting the key makes the data of this person unreadable in all backups. This needs the older method of the next section.

---

## 6. Search in encrypted fields

If equal values gave equal bytes, a thief could count them. In a list of illnesses the most frequent one is easy to guess. **Queryable Encryption** avoids this: equal values look different, and the server can still find them.

```javascript
const encryptedFields = {
  fields: [
    { path: 'illness', keyId, bsonType: 'string', queries: { queryType: 'equality' } },
    {
      path: 'age',
      keyId: keyId2,
      bsonType: 'int',
      queries: { queryType: 'range', min: 0, max: 130 },
    },
    { path: 'note', keyId: keyId3, bsonType: 'string' }, // encrypted, but not searchable
  ],
};
await db.createCollection('patients', { encryptedFields });
```

This is the idea in a simple form. The real method has more steps.

<!-- algorithm: FIND lib=../examples/lib/12-encrypted-index.ts#TagIndex -->

```text
FIND(tokens)
1   // the program made the tokens with its key: HMAC(key, partition and value)
2   found = empty list
3   for each token t
4       last = counters[HMAC(t, "counter")]        // how many entries have this token
5       for n = 1 to last
6           // invariant: found contains the entries 1 to n - 1 of this token
7           add ids[HMAC(t, n)] to found
8   return found
```

**Optimizations:** Each new entry increases the counter of its token, so two writes with the same value must wait for each other. With several **partitions** (`contention`, 8 by default) they rarely meet. The price is that each search needs more tokens. Use a small number if there are few writes with equal values.

Implementation: [TypeScript](../examples/lib/12-encrypted-index.ts), [Python](../examples/python/lib/encrypted_index.py) and [Scala](../examples/scala/lib/EncryptedIndex.scala).

**What you can search for:** equal values, ranges of numbers and dates, and since 9.0 also the beginning, the end or a part of a text. Choose this when you create the collection. It cannot be changed later.

**What it costs:**

- Two more collections and more index entries for each searchable field. Measure disk and write time first.
- No reads from secondaries, no encrypted shard key, no encrypted `_id`.
- An existing collection cannot be converted. Copy its documents one by one into a new one.
- The server hides these queries in its log and profiler. Measure slow queries in your program.

**What it does not hide:** the number of documents, the fields that are not encrypted, and which queries are repeated. MongoDB says clearly that it protects against a stolen copy and not against somebody who watches all queries for a long time.

**The older method** is called Client-Side Field Level Encryption (CSFLE). It can use a different key for each document. It can search only for equal values, and then equal values have equal bytes. Do not use this form for fields with few different values.

| Your need                         | Choose                                     |
| --------------------------------- | ------------------------------------------ |
| New program, search in the field  | Queryable Encryption                       |
| A key for each customer or person | CSFLE, random form, no search              |
| Community edition                 | Both, with calls to `encrypt` in your code |

---

## 7. See what happened

- **Audit log** (Enterprise and Atlas): who logged in, who changed roles, who read what. Filter it; a log of all reads becomes large and slow.
- **Server log** (all editions): connections, failed logins, slow queries. Send it to another system, where an attacker on the server cannot delete it.
- **Values in logs.** The log of slow queries contains the values of filters. In Enterprise, `redactClientLogData` replaces them. In the Community edition, limit who can read the log.
- **Alarm** for: many failed logins, a new user with administration rights, reads by `root`.

---

## 8. Then vs now

| Then | Now |
| --- | --- |
| The server listened on all addresses (before 3.6) | Only on `127.0.0.1` until you change `net.bindIp` |
| MONGODB-CR, SCRAM-SHA-1 | SCRAM-SHA-256 since 4.0 |
| LDAP for people | OIDC since 7.0; LDAP is deprecated since 8.0 |
| Search in encrypted fields only with equal bytes | Queryable Encryption: equality since 7.0, ranges since 8.0, parts of texts since 9.0 |
| `mongocryptd` as an extra process | A library for the driver; `mongocryptd` is deprecated since 9.0 |

**Pitfall when you mix both.** A collection cannot use CSFLE and Queryable Encryption together. Plan a new collection for the change, and let the program write to both for a time.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The test server on the internet**

- **Naive assumption / failure mode:** A container is started with `-p 27017:27017` for a week of tests, without users, because "nobody knows the address".
- **Mechanism and observable signal:** Programs search all addresses for this port; after some hours the collections are gone, and a new one contains a demand for money.
- **Production practice and trade-off:** Bind ports to `127.0.0.1`, reach them through a VPN, and turn on access control in every environment; the first start takes ten minutes longer.

**Case 2: The encrypted field that everybody could read**

- **Naive assumption / failure mode:** The blood group is encrypted with the deterministic form of CSFLE, because support must search for it.
- **Mechanism and observable signal:** There are only eight different values, so equal bytes show the groups; their known frequency tells which is which.
- **Production practice and trade-off:** Queryable Encryption, where equal values look different; the collection must be built again and needs more disk.

## Expert and Niche Boundary Cases

- **A role that should take a right away — Trigger:** a user with a wide role also gets a narrow one. **Observable signal:** the user still reads everything. **Blast radius:** all collections of the wide role. **Decision/containment rule:** remove the wide role; rights are only added. Proof: [`../examples/12-roles.test.ts`](../examples/12-roles.test.ts) › `"a narrow role does not limit a wide one"`.
- **Equal bytes for equal values — Trigger:** deterministic encryption of a field with few values. **Observable signal:** a stolen copy shows how often each value occurs. **Blast radius:** the whole field. **Decision/containment rule:** use Queryable Encryption, or the random form without search. Proof: [`../examples/12-encrypted-index.test.ts`](../examples/12-encrypted-index.test.ts) › `"a fixed token for a value shows how often it occurs"`.
- **Contention that does not fit — Trigger:** the program encrypts a query for a range or a prefix with another `contentionFactor` than the collection. **Observable signal:** the error "max contention … does not match". **Blast radius:** all queries on this field. **Decision/containment rule:** keep the settings of a field in one place in the code. Proof: non-executable — it needs a server; a live test of this module uses matching values.
- **Restored data without the key vault — Trigger:** a backup contains the documents but not the collection with the data keys. **Observable signal:** the driver reports that a key is missing. **Blast radius:** all encrypted fields. **Decision/containment rule:** back up both together, and test a restore with decryption. Proof: non-executable — it needs a server; a live test of this module deletes a data key.

## Continuity

- **Previous module:** [Module 11: Search and Vector Search](11-search-and-vector-search.md)
- **Next module:** [Module 13: Operations, Backup and Versions](13-operations-backup-and-versions.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 12 of the ordered route.
- **Cross-track ownership:** optional reading: [security-identity · Module 02](../../../architecture/security-identity/modules/02-crypto-primitives-for-engineers.md) explains encryption and keys in general.

---

## Interview Drill

<details><summary>1. What do you change first on a new server of your own?</summary>

Limit the network, turn on access control, require TLS, create one user for each program with few rights, and install updates. See [§ 1](#1-the-order-of-the-doors).
</details>

<details><summary>2. What is the localhost exception?</summary>

If no user exists, a connection from the same machine may create the first one. After this it is over. See [§ 2](#2-who-is-there).
</details>

<details><summary>3. A login fails although name and password are right. What do you check?</summary>

`authSource`. The user belongs to the database where it was created. See [§ 2](#2-who-is-there).
</details>

<details><summary>4. How do you hide one field from a group of users?</summary>

With a view without the field, and rights only for the view. Rights end at the collection. See [§ 3](#3-what-it-may-do).
</details>

<details><summary>5. What is an operator injection?</summary>

The input contains an object such as `{ "$ne": null }` and changes the meaning of the filter. Check the types and use `$eq`. See [§ 4](#4-do-not-trust-the-input).
</details>

<details><summary>6. The disk is encrypted. Can the administrator of the database read the data?</summary>

Yes. The server decrypts for everybody with a login. Only encryption in the program prevents it. See [§ 5](#5-encryption-three-places).
</details>

<details><summary>7. Why is deterministic encryption dangerous for a field with few values?</summary>

Equal values have equal bytes. Who knows the usual frequency can guess the values. See [§ 6](#6-search-in-encrypted-fields).
</details>

<details><summary>8. What does Queryable Encryption cost?</summary>

More disk and slower writes, no reads from secondaries, fixed query types, and no conversion of an existing collection. See [§ 6](#6-search-in-encrypted-fields).
</details>
