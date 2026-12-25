# Module 11 — Security

The broker from [Module 01](01-event-log-first-cluster-and-tools.md) lets anyone in. Every program that reaches its port can read all records, write new ones and delete topics. That is fine on a laptop. In a company the same cluster carries salaries and payments, and many teams share it.

Kafka gives you three separate tools. TLS hides the traffic. Authentication finds out who is calling. Authorization decides what the caller may do. You need all three, and each is switched off by default.

**After this module you can:**

- plan the listeners of a broker;
- read the usual TLS errors and find their cause;
- choose between certificates, passwords and tokens;
- explain what the broker stores instead of a password;
- write the smallest set of access rules for a producer, a consumer and a stream application;
- remove a user, including the connections that are already open;
- move a running cluster to encrypted connections without an outage.

**You need:** [Module 01](01-event-log-first-cluster-and-tools.md) and [Module 04](04-consumers-groups-offsets-and-rebalancing.md). [Module 06](06-transactions-and-exactly-once-processing.md) helps with the rules for transactions.

---

## 1. The three checks

A **listener** is an address on which the broker accepts connections. Each listener has a name and one security protocol:

| Protocol         | Encrypted | How the client says who it is                  |
| ---------------- | :-------: | ---------------------------------------------- |
| `PLAINTEXT`      |    no     | It does not. Everyone is `User:ANONYMOUS`      |
| `SSL`            |    yes    | With a certificate, if the broker asks for one |
| `SASL_PLAINTEXT` |    no     | With a password, token or Kerberos ticket      |
| `SASL_SSL`       |    yes    | With a password, token or Kerberos ticket      |

The name `SSL` is historical. Kafka uses its successor TLS, in versions 1.2 and 1.3. **SASL** is a standard frame for logging in; the login method inside it is called a mechanism.

A request passes three checks:

```mermaid
flowchart LR
    C["Client"] -->|"1. TLS"| T["Encrypted connection"]
    T -->|"2. certificate or SASL"| P["Principal, for example User:orders"]
    P -->|"3. rules"| A{"Allowed?"}
    A -->|"yes"| R["Request runs"]
    A -->|"no"| E["Authorization error"]
```

The result of the second check is the **principal**, the name under which the broker knows the caller. All access rules use this name.

One broker usually has several listeners, because different callers log in differently. This is the plan of our example, [docker-compose.security.yml](../docker-compose.security.yml):

| Listener     | Port | Who uses it                                    | Login                     |
| ------------ | ---: | ---------------------------------------------- | ------------------------- |
| `USERS`      | 9094 | people and external programs                   | password (SCRAM) or token |
| `SERVICES`   | 9095 | our services, and the brokers among themselves | certificate               |
| `CONTROLLER` | 9096 | brokers and controllers                        | certificate               |

```properties
listeners=USERS://:9094,SERVICES://:9095,CONTROLLER://:9096
listener.security.protocol.map=USERS:SASL_SSL,SERVICES:SSL,CONTROLLER:SSL
inter.broker.listener.name=SERVICES
controller.listener.names=CONTROLLER
listener.name.services.ssl.client.auth=required
listener.name.controller.ssl.client.auth=required
```

Our broker is also a controller, so it opens the `CONTROLLER` listener itself. On a machine that is only a broker, leave `CONTROLLER` out of `listeners` and also the line with `client.auth` for it. Keep the other two lines about it: the broker needs them to call the controllers.

In production give the brokers a listener of their own. You can then close it to everyone else in the network, and a flood of client connections does not take their place.

A setting that starts with `listener.name.<name>.` applies to one listener only. Write the listener name in lower case there.

Do not forget the controller listener. Whoever can write to it can change the whole cluster.

Start the example and run its tests:

```bash
node examples/security/make-credentials.ts
docker compose -f docker-compose.security.yml up -d --wait
npm run test:security
docker compose -f docker-compose.security.yml down -v
```

The first command creates a small certificate authority and all keys on your machine. Git ignores them.

---

## 2. TLS

TLS does two jobs. It encrypts the traffic, and it proves to the client that it talks to the right broker. The second job needs a **certificate**: a public key and a name, signed by an authority that the client trusts.

The client checks two things:

1. Was the certificate signed by an authority that I know? The client keeps the known authorities in its **truststore**.
2. Does the certificate contain the host name that I called? The names stand in the field "subject alternative name" (SAN).

The broker keeps its own key and certificate in a **keystore**. It needs a truststore too, to check the certificates of clients and of other brokers. Since Kafka 2.7 both stores can be plain PEM files, so you do not need Java tools:

```properties
ssl.keystore.type=PEM
ssl.keystore.location=/credentials/broker.keystore
ssl.truststore.type=PEM
ssl.truststore.location=/credentials/ca.crt
```

A PEM keystore is one file with the private key first and the certificate after it. The key must be in the PKCS#8 form, which starts with `BEGIN PRIVATE KEY`. A key with a password starts with `BEGIN ENCRYPTED PRIVATE KEY` and needs `ssl.key.password`.

A client in Node.js needs the authority, and on the `SERVICES` listener also its own certificate:

```ts
const producer = new Producer({
  clientId: 'orders',
  bootstrapBrokers: ['localhost:9095'],
  serializers: stringSerializers,
  tls: {
    ca: await readFile('ca.crt'),
    cert: await readFile('orders.crt'),
    key: await readFile('orders.key'),
  },
});
```

With `confluent-kafka` in Python the same settings are `security.protocol` with the value `ssl`, `ssl.ca.location`, `ssl.certificate.location` and `ssl.key.location`.

These errors are the most common ones. The live tests produce the first three, and the last text comes from the client itself:

| What you see in Node.js | Cause |
| --- | --- |
| `UNABLE_TO_VERIFY_LEAF_SIGNATURE` | The client does not know the authority. Set `ca` |
| `ERR_TLS_CERT_ALTNAME_INVALID` | The address that you called is not in the certificate, for example an IP address |
| `Connection closed` right after the start | The broker requires a client certificate and got none |
| `Broker requires TLS` | The client speaks without encryption to a listener with TLS |

> [!WARNING]
> Many answers on the internet "fix" the second error by switching off the name check (`ssl.endpoint.identification.algorithm=` in Java, `rejectUnauthorized: false` in Node.js). The Node.js option switches off the check of the authority too. The traffic is still encrypted, but anyone in between can pose as the broker. Add the missing name to the certificate instead.

Four details for operators:

- **A broker certificate needs two uses.** A broker answers clients and also calls other brokers. If the certificate limits its use, it must allow both `serverAuth` and `clientAuth`. With only the first, clients can connect, but the broker cannot reach other brokers or the controllers.
- **The advertised name counts.** The client connects first to the bootstrap address and then to the advertised addresses. Both must be in the certificate.
- **Certificates can change without a restart.** Set `listener.name.<name>.ssl.keystore.location` again for one broker with `kafka-configs.sh`, even if the path is the same. Repeat it for each listener that uses the certificate. By default the new certificate must have the same owner name (`CN=…,O=…`) and the same alternative names as the old one.
- **TLS costs processor time.** The broker can no longer send bytes from the page cache straight to the network ([Module 02](02-storage-segments-indexes-retention-and-compaction.md#3-why-writing-to-disk-is-fast-enough)). Measure it with your own load.

TLS protects data on the way. On the disk of the broker the records are readable. Kafka has no encryption of its own there; use encrypted disks, or encrypt sensitive fields in the producer.

---

## 3. Who are you?

### Certificates

With `ssl.client.auth=required` the client must show a certificate too. This is called mutual TLS. The principal is by default the whole name from the certificate, such as `User:CN=orders,O=zero-to-one`. A mapping rule makes it short:

```properties
ssl.principal.mapping.rules=RULE:^CN=([^,]+),O=zero-to-one$/$1/,DEFAULT
```

The rule reads the name in the certificate, without `User:`. Here `CN=orders,O=zero-to-one` becomes `User:orders`. The first rule that fits wins, and `DEFAULT` keeps the whole name. Write the rule for the full name, including the organisation. A shorter rule such as `CN=([^,]+).*` turns `CN=orders` of another organisation into `User:orders` too, with all its rights.

> [!CAUTION]
> With `ssl.client.auth=requested` a client without a certificate still connects, as `User:ANONYMOUS`. Use `required`.

Certificates suit services: no password can leak, and a platform can renew them automatically. The weak point is removal. Kafka has no setting for certificate revocation lists, so a stolen private key works until its certificate expires. Use short lifetimes, and take the rights away from the principal at once.

### Passwords: SCRAM

The simplest mechanism, `PLAIN`, sends the password itself. The name has nothing to do with `PLAINTEXT`. By default its users stand in the configuration of the broker as readable text.

**SCRAM** is better. The password never travels, and the broker does not store it. The listener must offer the mechanism in `sasl.enabled.mechanisms`. The administrator creates a user with a command:

```bash
kafka-configs.sh --bootstrap-server localhost:9095 --command-config admin.properties \
  --alter --entity-type users --entity-name anna \
  --add-config 'SCRAM-SHA-512=[password=secret-of-anna]'
```

```mermaid
sequenceDiagram
    participant C as Client
    participant B as Broker
    C->>B: user name, random number of the client
    B->>C: both random numbers, salt, iterations
    Note over C: derives the key from the password
    C->>B: proof for exactly this conversation
    Note over B: checks the proof with the stored key
    B->>C: signature of the broker
    Note over C: checks that the broker knows the user
```

The random numbers make each conversation different, so a recorded proof is useless later. The signature at the end works the other way: a false broker cannot create it.

From the password, the salt and the iterations the client derives three keys at each login. The broker got two of them when the user was created:

| Value       | How it is made                     | Who has it        |
| ----------- | ---------------------------------- | ----------------- |
| `clientKey` | from the password                  | only the client   |
| `storedKey` | hash of `clientKey`                | client and broker |
| `serverKey` | from the password, in a second way | client and broker |

In the pseudocode `messages` is the text of the conversation, with both random numbers.

<!-- algorithm: SCRAM-VERIFY lib=../examples/lib/11-scram.ts#verifyProof -->

```text
SCRAM-VERIFY(storedKey, proof, messages)
1   if length(proof) ≠ length(storedKey) then return false
2   signature ← HMAC(storedKey, messages)
3   clientKey ← proof XOR signature
4   // invariant: clientKey is the key of the client only if the proof was made for messages
5   return HASH(clientKey) = storedKey, compared in constant time
```

The client builds the proof as `clientKey XOR HMAC(storedKey, messages)`. The broker knows `storedKey` and undoes the second part. XOR with the same value twice changes nothing, so what remains must be the client key, and its hash must be the stored key. At login the broker sees the client key only for a moment and never sees the password. Its own signature is `HMAC(serverKey, messages)`, which the client can check.

**Optimizations:** the slow part, thousands of rounds of hashing (4,096 by default), runs in the client, so a login is cheap for the broker; the price is work in the client at each new connection, and a new number of iterations needs the password again. More iterations slow down an attacker who has stolen the stored values and tries a list of passwords. The comparison in constant time costs nothing noticeable and hides how many bytes were right.

The [implementation](../examples/lib/11-scram.ts) (ports: [Python](../examples/python/lib/scram.py), [Scala](../examples/scala/lib/Scram.scala)) gives the values from [RFC 7677](https://www.rfc-editor.org/rfc/rfc7677#section-3) for SHA-256; SHA-512 works the same way. The Scala test compares it with the class that Kafka uses.

Know the limits of SCRAM:

- Always use it with TLS. Without TLS an attacker records one login and tries passwords at home.
- Use long generated passwords. The stored keys lie in the metadata log of every controller and broker, so protect those disks and their backups.
- Kafka takes the bytes of the password as they are. The letter é can be written in Unicode in two ways, and the two do not match. Generated ASCII passwords avoid this.
- The first administrator cannot log in with SCRAM, because no user exists yet. Create the user while formatting the disk, with `kafka-storage.sh format` and the option `--add-scram 'SCRAM-SHA-512=[name=admin,password=…]'`, or let the administrator use a certificate, as in our example.

### Tokens: OAUTHBEARER

If your company has an identity provider, a program can fetch a short-lived token there and show it to the broker. The broker checks the signature with the public keys of the provider, and then the end of validity, the issuer and the audience:

```properties
listener.name.users.sasl.enabled.mechanisms=OAUTHBEARER
listener.name.users.oauthbearer.sasl.jaas.config=org.apache.kafka.common.security.oauthbearer.OAuthBearerLoginModule required;
listener.name.users.oauthbearer.sasl.server.callback.handler.class=org.apache.kafka.common.security.oauthbearer.OAuthBearerValidatorCallbackHandler
listener.name.users.oauthbearer.sasl.oauthbearer.jwks.endpoint.url=https://idp.example.com/keys
listener.name.users.oauthbearer.sasl.oauthbearer.expected.audience=kafka
listener.name.users.oauthbearer.sasl.oauthbearer.expected.issuer=https://idp.example.com
```

The audience says for whom the token was made. Without this check a token for the holiday planner would open Kafka too. Since 4.4 a broker with a key address but without the expected audience and issuer does not start.

Since 4.0 the exact address of the keys must also be in a Java system property. Otherwise the broker refuses to use it. It is not a broker setting; pass it when you start the broker:

```bash
export KAFKA_OPTS="-Dorg.apache.kafka.sasl.oauthbearer.allowed.urls=https://idp.example.com/keys"
```

Without the callback handler above, Kafka accepts tokens that are not signed at all. That default is for tests only.

A refused token looks different from a wrong password. The broker answers the login without an error code and puts `{"status":"invalid_token"}` into the answer, and the client must read it. The Java client does. `@platformatic/kafka` 2.24 reads it only if you pass `authBytesValidator`. Without that function it believes that it is logged in, and its next request fails with `ILLEGAL_SASL_STATE`. The live test `a token from the identity provider is accepted only for this cluster` shows both cases. If you see this error, check the token first: its audience, issuer, signature and end.

### Kerberos and delegation tokens

`GSSAPI` is the mechanism for Kerberos. Choose it if your company already runs Kerberos, for example with Active Directory. Do not introduce Kerberos just for Kafka.

A **delegation token** helps when one job starts thousands of workers. The job logs in once and asks Kafka for a token; the workers log in with the token through SCRAM, with `tokenauth="true"` in their login settings. The token needs the same `delegation.token.secret.key` on all brokers and controllers, and a listener with SCRAM. By default it must be renewed every 24 hours and ends after 7 days. A client that logged in with a token cannot create or renew one, so the job itself must do it, with a new token at the latest after 7 days.

### Which one

| Situation                                            | Choice                   |
| ---------------------------------------------------- | ------------------------ |
| Services on a platform that renews certificates      | mutual TLS               |
| An identity provider exists, many programs and teams | `OAUTHBEARER` with TLS   |
| A few users, no other infrastructure                 | `SCRAM-SHA-512` with TLS |
| Kerberos already runs                                | `GSSAPI`                 |
| Your own store of users behind a callback            | `PLAIN` with TLS         |

---

## 4. A login that ends

The broker checks a password when the connection opens. After that it does not ask again. Delete the user, and the open connection works on, for weeks if the client never restarts.

The setting `connections.max.reauth.ms` changes this. The broker tells the client how long the session lasts. The client must log in again on the same connection before the end, or the broker closes it. The default is 0: no limit.

A token already has an end, and the broker respects it even with the default 0. If both exist, the earlier one counts. A client cannot become another user on the same connection.

<!-- algorithm: SESSION-CHECK lib=../examples/lib/11-sasl-session.ts#SaslSession -->

```text
SESSION-CHECK(session, now, login, maxReauth)
1   if login is not given and now > session.ends then close the connection
2   if login is given and login.user ≠ session.user then close the connection
3   if the connection is closed then return false
4   // invariant: session.user never changes while the connection is open
5   if login is given then
6       limit ← login.time + maxReauth, or ∞ if maxReauth = 0
7       session.ends ← min(limit, end of the token or ∞)
8   return true
```

**Optimizations:** the broker compares two numbers for each request and needs no timer for each connection; the trade-off is that an idle connection is closed only with its next request, which does no harm. Clients log in again some time before the end, so that the broker does not close the connection first.

The [implementation](../examples/lib/11-sasl-session.ts) (ports: [Python](../examples/python/lib/sasl_session.py), [Scala](../examples/scala/lib/SaslSession.scala)) has a [TLA-ts specification](../examples/tla/11-sasl-session.tla.ts). It checks all short sequences of requests and logins, with a user who may be deleted at any time. Two versions with a planted error show that it would notice a missing limit and a changed user.

Set the limit on every listener with SASL, for example `connections.max.reauth.ms=3600000` for one hour. A very short limit makes many logins at the same time. Old clients that do not support it are disconnected; Java clients support it since 2.2.

The limit does not exist for certificates. There, remove the access rules: they are checked with each request, also on open connections. Look for rules for `User:*` too, because they would still let the program in.

---

## 5. What may you do?

Logging in gives no protection by itself. **Without an authorizer everyone who can connect may do everything.** Switch it on, on brokers and controllers:

```properties
authorizer.class.name=org.apache.kafka.metadata.authorizer.StandardAuthorizer
super.users=User:broker;User:admin
```

Names in `super.users` are separated by a semicolon, because a certificate name contains commas. A super user passes every check. Make the names of brokers and controllers super users. They need their rights before the first rule can be read.

### A rule

An access rule (**ACL**) has six parts: _this principal_ is _allowed or denied_ _this operation_ on _this resource_, whose name is given _exactly or as a prefix_, from _this host_.

```bash
kafka-acls.sh --bootstrap-server localhost:9095 --command-config admin.properties --add \
  --allow-principal User:orders --operation Write \
  --topic orders. --resource-pattern-type prefixed
```

Without `--allow-host` the rule holds for every host, and without `--resource-pattern-type` the name must match exactly. For a Deny use `--deny-principal` and `--deny-host`. Other options name other resources: `--group`, `--transactional-id`, and `--cluster`, which takes no name. The name `*` means every resource of this type, `User:*` means everyone, and the operation `All` means every operation.

The authorizer decides like this:

1. A super user may do everything.
2. Collect the rules whose name or prefix fits the resource.
3. If there are none, the answer is no, unless `allow.everyone.if.no.acl.found` is `true`. [§ 6](#6-securing-a-running-cluster) explains this setting.
4. If any fitting Deny applies to the caller, the answer is no.
5. If any fitting Allow applies, the answer is yes. Otherwise no.

The order of rules does not matter, and a more exact rule does not beat a general one. One Deny always wins.

Some operations bring others with them. An Allow for `Read`, `Write`, `Delete` or `Alter` also allows `Describe`. An Allow for `AlterConfigs` also allows `DescribeConfigs`. A Deny does not work this way: who may not read a topic may still see that it exists.

<!-- algorithm: AUTHORIZE lib=../examples/lib/11-acl-authorizer.ts#AclAuthorizer -->

```text
AUTHORIZE(rules, principal, host, operation, type, name)
1   if principal is a super user then return true
2   found ← rules[type, literal, "*"] ∪ rules[type, literal, name]
3   for length ← 1 to number of characters in name do
4       // invariant: found has every rule with a prefix shorter than length
5       found ← found ∪ rules[type, prefixed, first length characters of name]
6   if found is empty then return the setting allow.everyone.if.no.acl.found
7   applied ← rules in found that fit principal, host and operation
8   if applied contains a Deny then return false
9   return applied contains an Allow
```

**Optimizations:** rules lie in a table under their type and name, so one check looks up as many keys as the resource name has characters, however many rules the cluster has; the index needs memory for each rule on each broker. A prefix rule instead of a hundred single rules keeps the list short, and in exchange covers names that do not exist yet.

The [implementation](../examples/lib/11-acl-authorizer.ts) (ports: [Python](../examples/python/lib/acl_authorizer.py), [Scala](../examples/scala/lib/AclAuthorizer.scala)) gives the same answers as the `StandardAuthorizer` of Kafka 4.4 for 2,000 random sets of rules.

### The smallest set of rights

| Program | Rights |
| --- | --- |
| Producer, also idempotent | `Write` on the topic |
| Producer with transactions | also `Write` on the transactional ID; if it commits offsets, `Read` on the group and on the input topics |
| Consumer in a group | `Read` on the topic and `Read` on the group |
| Share group | `Read` on the topic and `Read` on the group |
| Kafka Streams | `Read` on input topics, `Write` on output topics, `Read` on the group with the name of the application ID, `All` on topics with the prefix `<application ID>-`. With exactly once also `Write` on transactional IDs with this prefix |
| Connect worker | `Read` on its group, `Read` and `Write` on its three internal topics; `Create` too if they do not exist yet |
| Sink connector | `Read` on the topics and on the group `connect-<name>` |
| Source connector | `Write` on the topics |

Connectors use the name of their worker unless you give them their own login. The worker then needs their rights too.

Two mistakes in old guides:

- `IdempotentWrite` on the cluster has not been needed since 2.8. `Write` on any topic is enough.
- `Create` on the cluster lets a program create topics with any name. Give `Create` on a prefix, or let only the deployment create topics.

Version 2.24 of `@platformatic/kafka` cannot use transactions on a cluster with an authorizer, unless the user has a right that belongs to brokers. It sends a newer form of the request `AddPartitionsToTxn` that only brokers may send, and the broker answers `CLUSTER_AUTHORIZATION_FAILED`. Do not grant `ClusterAction` to get around this. The Java client works with the rights in the table; the live test shows both.

### What the client sees

- If you have no right to a name, a topic that exists and one that does not give the same error, `TOPIC_AUTHORIZATION_FAILED`. A stranger cannot find out names by trying. For you it means: check the spelling before you ask for rights.
- `listTopics` leaves out the topics that you may not see. An empty list can mean missing rights.
- A wrong password and an unknown user also give the same error.
- A new rule needs a moment to reach all brokers. A deployment that creates rules and starts the program at once should try again a few times.

Names make rules simple. If each team owns a prefix such as `payments.`, two or three rules per team are enough. A prefix has no built-in border: a rule for `order` also covers `order-salaries`. End the prefix with a dot, as in `order.`, and use the dot only after the name of the team.

---

## 6. Securing a running cluster

A cluster that already runs without encryption can be changed step by step. Steps 1, 3 and 4 are rolling restarts of the brokers ([Module 05](05-replication-in-sync-replicas-and-kraft.md#6-operating-a-replicated-cluster)). Step 2 belongs to the teams with the clients:

```mermaid
flowchart TD
    A["1. Add a secured listener beside the open one"] --> B["2. Move the clients, one team after another"]
    B --> C["3. Switch the brokers to the secured listener"]
    C --> D["4. Close the open listener"]
```

Between steps 1 and 4 both listeners accept connections. Before you close the old one, check with the metric `connection-count` of this listener that nobody uses it. The metric gives only a number; the owners you find through the addresses of the open connections.

Step 1 changes `listeners`, `advertised.listeners` and `listener.security.protocol.map`, and step 3 changes `inter.broker.listener.name`. The Kafka documentation describes these steps only for the listeners of brokers. The controller listener is not part of them, so plan it separately and rehearse it on a test cluster. The easy way is to secure it when you create the cluster.

The authorizer needs its own plan. When you switch it on, everything without a rule is refused at once. The setting `allow.everyone.if.no.acl.found=true` looks like a safe start, but it applies only to resources without any rule. The first rule for a topic locks out everybody else, as Case 2 shows. A safer way:

1. Clients log in first, and the broker already knows their names.
2. Set `super.users` and the authorizer on brokers and controllers, together with `allow.everyone.if.no.acl.found=true`. This is a rolling restart, controllers first. Nothing is refused yet.
3. For each resource in use, first add a rule that allows `User:*` everything. Then add the exact rules for the known programs. Do this for topics, groups, transactional IDs and the cluster itself.
4. Remove the rule for `User:*` from one resource after another and watch the audit log for refusals. If a program was forgotten, add the rule back. A resource without any exact rule stays open here and closes only in the last step, so look for these first.
5. When no such rule is left, remove the setting with another rolling restart.

The **audit log** is the logger `kafka.authorizer.logger`. With `INFO`, the default, it writes refused requests, with `DEBUG` also the allowed ones. Send it to your central logs. Many refusals of one user mean a wrong deployment or an attack.

---

## 7. Secrets in settings

A broker has passwords too, for example for a keystore. Do not set them as a dynamic setting with `kafka-configs.sh`. The command shows them as hidden, but the value goes as readable text into the metadata log and so onto the disks of all controllers and brokers. The [live test](../examples/integration/11-security.secure.ts) finds one there.

The documentation of older versions offers `password.encoder.secret` for this. Kafka 4 no longer has the setting. Write passwords into the settings file of the broker and let only the user of the broker read it, fetch them at the start with a configuration provider ([Module 12, § 3](12-operations.md#3-values-from-outside-the-file)), or use PEM files without a password and protect them in the same way. [Module 09](09-kafka-connect-and-change-data-capture.md#3-working-with-the-rest-interface) shows the same problem for connectors.

Other programs around Kafka need their own protection. The REST interface of Connect has no login by default, the JMX port neither, and a schema registry has its own access rules. A secured broker does not protect them.

---

## Then vs now

| Earlier | Now |
| --- | --- |
| Rules and SCRAM users lay in ZooKeeper; `AclAuthorizer` read the rules | In the metadata log; `StandardAuthorizer` is the only one included in 4.x |
| The first SCRAM user was written straight into ZooKeeper | `kafka-storage.sh format --add-scram` or an administrator with a certificate |
| `password.encoder.secret` encrypted dynamic passwords | Kafka 4 no longer has it; keep such passwords out of dynamic settings |
| Clients did not check the host name of the broker | They do since 2.0 |
| Only Java keystores | PEM files since 2.7 |
| Idempotent producers needed `IdempotentWrite` | `Write` on a topic is enough since 2.8 |
| A rule named single IP addresses | Ranges such as `10.1.0.0/16` since 4.4, once the metadata version is raised |
| A provider address for tokens worked without a list | The Java system property with the allowed addresses is required since 4.0; the expected audience and issuer since 4.4 |

Before the metadata version is raised to 4.4, the cluster refuses a rule with an address range and answers `UNSUPPORTED_VERSION`.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: One old listener opens the whole cluster**

- **Naive assumption / failure mode:** The brokers talk over `PLAINTEXT` and get authorization errors, so an operator adds `User:ANONYMOUS` to `super.users`.
- **Mechanism and observable signal:** Everyone who connects to any listener without a login has this same name; the audit log at `DEBUG` shows `User:ANONYMOUS` allowed from addresses that are not brokers.
- **Production practice and trade-off:** Give brokers and controllers certificates and make their names super users; you then have certificates to renew before they expire.

**Case 2: The first access rule stops the other teams**

- **Naive assumption / failure mode:** With `allow.everyone.if.no.acl.found=true` a team adds one Allow for its new reader and expects that nothing changes for others.
- **Mechanism and observable signal:** The topic now has a rule, so the setting no longer applies to it; all other programs fail with `TOPIC_AUTHORIZATION_FAILED` within seconds.
- **Production practice and trade-off:** Add an Allow for `User:*` with the operation `All` first, then the exact rules, and remove the first one when the audit log shows no unknown user; the topic stays open to everyone in the meantime, and the log at `DEBUG` is large.

**Case 3: The former supplier still reads**

- **Naive assumption / failure mode:** The contract ends, and the operator deletes the SCRAM user of the supplier.
- **Mechanism and observable signal:** The password was checked only when the connection opened; the group of the supplier stays active and its lag stays low, although a new login fails.
- **Production practice and trade-off:** Remove the access rules first, because they are checked with each request, then delete the user, and set `connections.max.reauth.ms` for the future; the limit brings regular new logins.

## Expert and Niche Boundary Cases

- **A prefix covers names of tomorrow — Trigger:** a prefixed rule that ends in the middle of a name, for example `order` for the topic `orders`, and a later topic `order-salaries`. **Observable signal:** none; the audit log shows allowed reads only at `DEBUG`. **Blast radius:** all topics, groups or transactional IDs that will ever start with these letters. **Decision/containment rule:** end every prefix with a dot (`order.` does not cover `order-salaries`) and let the deployment reject topic names outside the prefix of a team. Proof: [`../examples/11-security.test.ts`](../examples/11-security.test.ts) › `"a prefix also covers names that nobody thought of"` — a rule for `order` allows reading `order-salaries`.
- **A denied reader still sees the topic — Trigger:** a Deny for `Read` on one topic beside a general Allow for `Read` or `Describe`. **Observable signal:** the user finds the name, the partitions and the end offsets, but no records. **Blast radius:** names and volume of confidential topics. **Decision/containment rule:** use Deny only as an exception and name `All`, or better give no Allow at all. Proof: [`../examples/11-security.test.ts`](../examples/11-security.test.ts) › `"an Allow for Read includes Describe, a Deny for Read does not"` — `Read` is refused and `Describe` is allowed.
- **The right password is refused — Trigger:** a password with an accented letter, typed on another system than the one that created it. **Observable signal:** `SASL_AUTHENTICATION_FAILED` for one client, while the same password works elsewhere. **Blast radius:** single users, often after a change of the operating system. **Decision/containment rule:** generate passwords from ASCII characters. Proof: [`../examples/11-security.test.ts`](../examples/11-security.test.ts) › `"the same accented password in two Unicode forms does not match"` — the proof of the second form fails.
- **The certificates of all brokers expire together — Trigger:** a cluster was installed in one day, and nobody watches the end dates. **Observable signal:** new clients fail in the TLS handshake, while open connections still work; replication stops later, when a broker restarts or a connection breaks. **Blast radius:** the whole cluster, one connection after another. **Decision/containment rule:** alert 30 days before the end, renew one broker at a time without a restart, and check replication before the next one. Proof: non-executable — it needs a cluster that runs past the end of its certificates.

## Continuity

- **Previous module:** [Module 10: Kafka Streams](10-kafka-streams.md)
- **Next module:** [Module 12: Operations](12-operations.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 11 of the ordered route.
- **Cross-track ownership:** optional reading: [security-identity · Module 04](../../../architecture/security-identity/modules/04-pki-x509-and-mtls.md#5-mutual-tls-mtls--workload-identity-spiffespire) owns certificates and mutual TLS, and [security-identity · Module 08](../../../architecture/security-identity/modules/08-tokens-jose-and-sender-constraining.md#5-rfc-8725-jwt-best-current-practices-rfc8725bis) owns the checks of signed tokens. This module adds only what Kafka does with them.

Sources: Kafka 4.4 documentation on [listeners](https://kafka.apache.org/44/security/listener-configuration/), [TLS](https://kafka.apache.org/44/security/encryption-and-authentication-using-ssl/), [SASL](https://kafka.apache.org/44/security/authentication-using-sasl/), [authorization](https://kafka.apache.org/44/security/authorization-and-acls/) and [securing a running cluster](https://kafka.apache.org/44/security/incorporating-security-features-in-a-running-cluster/), and the source code of the 4.4.0 authorizer and login code.

---

## Interview Drill

<details><summary>1. What is the difference between authentication and authorization in Kafka?</summary>

Authentication gives the connection a name, the principal, from a certificate or a SASL login. Authorization checks for each request whether this name may do the operation on the resource. Without an authorizer everyone who can connect may do everything. See [§ 1](#1-the-three-checks) and [§ 5](#5-what-may-you-do).
</details>

<details><summary>2. A client reports that the broker's certificate has the wrong name. What do you do?</summary>

Compare the address that the client called with the subject alternative names in the certificate. Remember that the client also uses the advertised addresses. Correct the certificate or the address. Do not switch off the check, because then anyone in between can pose as the broker. See [§ 2](#2-tls).
</details>

<details><summary>3. What does the broker store for a SCRAM user, and why does SCRAM still need TLS?</summary>

A salt, the number of iterations, a stored key and a server key, not the password. A recorded login or a stolen stored key still allows trying passwords offline. TLS hides the login, and long random passwords make trying hopeless. TLS also protects the records themselves. See [§ 3](#3-who-are-you).
</details>

<details><summary>4. PLAIN, SCRAM, OAUTHBEARER or mutual TLS?</summary>

Mutual TLS for services on a platform that renews certificates. OAUTHBEARER if an identity provider exists. SCRAM for a few users without other infrastructure. PLAIN only with TLS and usually with your own store of users. See [§ 3](#3-who-are-you).
</details>

<details><summary>5. You deleted a user. Why can they still read?</summary>

The login is checked when the connection opens. With a password or a certificate the session has no end by default; with a token it ends with the token. Remove the access rules, which are checked with each request. For the future set `connections.max.reauth.ms`. It works for logins with SASL; for certificates only the rules help. See [§ 4](#4-a-login-that-ends).
</details>

<details><summary>6. One rule allows a prefix, another denies a single topic. Which one wins?</summary>

The Deny. Neither order nor precision matters, and an exact Allow does not beat a general Deny. Two limits: a super user passes all rules, and a Deny holds only for its own operation, so a Deny for `Read` leaves `Describe` allowed. See [§ 5](#5-what-may-you-do).
</details>

<details><summary>7. Which rights does a transactional read-process-write program need?</summary>

`Read` on the input topic and on the group, `Write` on the output topic, and `Write` on the transactional ID. `IdempotentWrite` has not been needed since 2.8. See [§ 5](#5-what-may-you-do).
</details>

<details><summary>8. A client gets TOPIC_AUTHORIZATION_FAILED for a topic that should be open. What do you check?</summary>

The spelling first, because a wrong name without a rule gives the same error. Then the principal in the audit log: a mapping rule for certificates may have produced another name. Then the rules for the topic and the operation, including a Deny, a prefix and the host. Perhaps somebody has just added the first rule, and `allow.everyone.if.no.acl.found` no longer helps. A new rule also needs a moment to arrive. See [§ 5](#5-what-may-you-do).
</details>

<details><summary>9. How do you move a running cluster from PLAINTEXT to TLS?</summary>

Add a secured listener beside the open one, move the clients, switch the traffic between brokers, and close the open listener. Each change of the brokers is a rolling restart. The controller listener needs its own plan. Before the last step, check that nobody uses the old listener. See [§ 6](#6-securing-a-running-cluster).
</details>

<details><summary>10. Why must the broker check the audience of a token?</summary>

The same provider signs tokens for many systems. A token for another system has a good signature and a trusted issuer. Only the audience shows that it was not made for Kafka. See [§ 3](#3-who-are-you).
</details>
