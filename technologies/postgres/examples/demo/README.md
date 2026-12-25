# Demo: a ledger for many tenants

Several companies keep their accounts in one database. The service moves money between the accounts of one company. The demo shows how the database keeps the companies apart, why no transfer is lost or counted twice, and how the schema changes while requests keep coming.

## Run it

You need Node.js 26 and a container engine. From the track directory:

```bash
npm ci
mise exec -- npm run demo:e2e
```

The command starts PostgreSQL 19, runs [the test](e2e.test.ts) and removes everything. It takes less than a minute. The ports 4210, 4211, 4212 and 5442 must be free. If your Compose is a separate program, set `COMPOSE=docker-compose`.

To play with it yourself, start the parts by hand:

```bash
docker compose -f examples/demo/docker-compose.yml up -d --wait
node examples/demo/migrate.ts
docker exec -i zto-demo-postgres psql -U ledger_owner ledger <<'SQL'
INSERT INTO tenants VALUES (1, sha256('secret'));
INSERT INTO accounts VALUES (1, 1, 10000, false), (1, 2, 0, false);
SQL
node examples/demo/server.ts &
curl localhost:4210/transfers -H 'Authorization: Bearer secret' -H 'Idempotency-Key: invoice-7' \
  -d '{"source":1,"target":2,"amount":2500,"description":"invoice 7"}'
curl localhost:4210/accounts -H 'Authorization: Bearer secret'
curl localhost:4210/accounts/1/statement -H 'Authorization: Bearer secret'
```

At the end, stop the service and remove the server with `docker compose -f examples/demo/docker-compose.yml down -v`.

## Architecture

```mermaid
flowchart LR
    C["Clients, one token per tenant"] -->|"HTTP"| S["server.ts, any number of copies"]
    S --> L["ledger.ts: every statement of the service"]
    L -->|"role ledger_app, policies apply"| P[("PostgreSQL 19")]
    D["Deployment"] --> M["migrate.ts: the steps of migrations.ts"]
    M -->|"role ledger_owner, owns the tables"| P
```

| File | Role |
| --- | --- |
| [`roles.sql`](roles.sql) | Two roles without special rights: one owns the schema, one runs the service |
| [`migrations.ts`](migrations.ts) | The schema, the policies and every later change, in small steps |
| [`migrate.ts`](migrate.ts) | Runs the missing steps without stopping the service |
| [`ledger.ts`](ledger.ts) | The transactions of the service |
| [`server.ts`](server.ts) | HTTP and the check of the input |
| [`e2e.test.ts`](e2e.test.ts) | Takes the service through three releases, two at a time, and kills a migration |

## The way of a transfer

```mermaid
sequenceDiagram
    participant C as Client
    participant S as Service
    participant P as PostgreSQL
    C->>S: POST /transfers, Idempotency-Key invoice-7
    S->>P: tenant_of(token)
    S->>P: BEGIN, set app.tenant for this transaction
    S->>P: INSERT transfer ON CONFLICT DO SELECT
    Note over P: a second request with this key waits here
    S->>P: lock both accounts, smaller number first
    S->>P: UPDATE both balances
    Note over P: CHECK stops an overdraft and undoes everything
    S->>P: COMMIT
    S-->>C: 201
    C->>S: the same request again, because the answer was lost
    S->>P: INSERT returns the existing row
    S-->>C: 200 with the same transfer
```

## The decisions

| Problem | Decision | Price |
| --- | --- | --- |
| A query without a tenant filter must not show other companies | Row-level security for the role of the service ([Module 10](../../modules/10-server-programming-and-security.md#7-row-level-security-rls--multi-tenant-defense)) | Every request needs a transaction that sets the tenant |
| A pooled connection still knows the last tenant | The setting ends with the transaction. An empty setting matches no row | None |
| Foreign keys do not obey policies | Every key contains the tenant, so a transfer cannot point to an account of another company | Longer keys |
| The service must find the tenant before it can name one | One `SECURITY DEFINER` function that turns a token into a number. The table of tokens stays closed | One more query per request |
| The answer gets lost and the client tries again | The key of the request is unique, and `ON CONFLICT DO SELECT` returns the first result ([Module 03](../../modules/03-sql-querying-filtering-and-joins.md#8-then-vs-now-querying--mutations)) | Needs PostgreSQL 19. Before, a second query reads the row |
| Two opposite transfers | Both lock the smaller account number first ([Module 08](../../modules/08-concurrency-mvcc-and-isolation.md#6-row-level-locking--non-blocking-work-queues)) | An account that everybody uses, such as the cash account, handles one transfer at a time |
| No account except the cash account may go below zero | A `CHECK` on the balance, tested in the same transaction as the transfer | The balance is stored twice: as a number and as the sum of the transfers. The test compares them |

## The rename in three releases

The column `note` becomes `description`. A plain `RENAME` would break every copy of the service that still runs the old release.

| Step | Database | Release that runs | Writes | Reads |
| :-: | --- | --- | --- | --- |
| 1 | `note` | 1 | `note` | `note` |
| 2 | add `description`, empty | 1 and 2 | 2 writes both | 2 reads `description`, else `note` |
| 3 | fill old rows, index, `NOT NULL`, `note` may be empty | 2 | both | both |
| 4 | no change | 2 and 3 | 3 writes `description` | 3 reads `description` |
| 5 | drop `note` | 3 | `description` | `description` |

The old rows are filled only when release 1 is gone. Before that, it would add new rows without a description. A way back exists until step 5: release 2 can read what release 3 writes.

## Four traps

**`FOR UPDATE` deadlocks here, although the order is right.** The new transfer has foreign keys to both accounts, so it already holds a `KEY SHARE` lock on both rows. `FOR UPDATE` conflicts with the `KEY SHARE` lock of the opposite transfer, which waits in the same way. `FOR NO KEY UPDATE` does not conflict with it.

**A change that waits for a lock stops the service.** `ALTER TABLE` waits behind a long report, and all later requests wait behind `ALTER TABLE`. The migration gives up after 200 ms, lets the requests through and tries again.

**A killed index build leaves an invalid index.** It costs time on every write and helps no query. `CREATE INDEX IF NOT EXISTS` would accept it, so the migration drops it first. The server must also learn that the client has died: without `client_connection_check_interval`, the build goes on and keeps its lock.

**`pg_advisory_lock` and `CREATE INDEX CONCURRENTLY` block each other.** The second deployment waits for the advisory lock inside a statement, and this statement holds a snapshot. The index build of the first one waits until older snapshots are gone. PostgreSQL ends one of them with `deadlock detected`. The migration therefore asks with `pg_try_advisory_lock` in a loop.

With `FORCE ROW LEVEL SECURITY` there would be a fifth: the policies would also apply to the owner, no policy is for the owner, and the step that fills old rows would end without an error and without a changed row.

## What is left out

The passwords stand in the files, and there is no TLS. Accounts are created by hand, and all amounts are in one currency. The table of transfers is never cleaned or partitioned ([Module 11](../../modules/11-partitioning-connections-and-application-integration.md)). There is one server without a backup or a standby ([Module 12](../../modules/12-durability-backup-and-pitr.md), [Module 13](../../modules/13-high-availability-replication-and-extensions.md)).
