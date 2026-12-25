# Module 11: Deployment and operation

A portal in production is one image, one PostgreSQL and a good configuration. The rest is watching it and knowing where it becomes slow.

## 1. Formal definition

The production image contains the backend, and the backend also serves the built frontend. So one container is enough for the start.

```bash
yarn install --immutable
yarn tsc
yarn build:backend
docker image build . -f packages/backend/Dockerfile --tag portal:1.0.0
```

```mermaid
flowchart LR
    U["users"] --> L["load balancer with TLS"]
    L --> B1["backend 1"]
    L --> B2["backend 2"]
    B1 --> P[("PostgreSQL")]
    B2 --> P
    B1 --> O[("object storage for TechDocs")]
```

The host that builds and the image need the same version of Node.js, because some packages contain compiled code. A build in several stages inside of Docker avoids the question.

## 2. Configuration for production

```yaml
app: { baseUrl: https://portal.example.com }
backend:
  baseUrl: https://portal.example.com
  listen: ':7007'
  database:
    client: pg
    connection:
      host: ${POSTGRES_HOST}
      user: ${POSTGRES_USER}
      password: ${POSTGRES_PASSWORD}
      ssl: { rejectUnauthorized: true }
```

- Both `baseUrl` must be the address that the browser uses. A wrong one shows an empty page, errors of CORS or a login that ends in a circle.
- The database user must be able to create databases, because each plugin gets one. Otherwise, set `pluginDivisionMode: schema`. Then each plugin has a schema in one database. Name this database in `connection.database`; the user needs the right to create schemas in it.
- Secrets come from the environment. The keys for user tokens are created and changed by the auth plugin.

## 3. Operation in Kubernetes

```yaml
livenessProbe:
  httpGet: { path: /.backstage/health/v1/liveness, port: 7007 }
readinessProbe:
  httpGet: { path: /.backstage/health/v1/readiness, port: 7007 }
```

The readiness answers only when all plugins have started. The first start needs more time, because each plugin changes its tables. Add a `startupProbe` with enough time, or the liveness probe can end the pod in the middle of it. The readiness does not ask the database.

Two or three replicas are normal. The catalog and the tasks share the work through the database and need no further setting. Two other parts do:

- **Search with Lunr:** each scheduled run fills the index of only one replica. The others answer with old results or with `MissingIndexError`. Use PostgreSQL or another common engine.
- **Documentation on the disk:** a replica finds only its own files and answers 404 for the others. Use an object storage and `builder: external`.

Check the number of connections: each plugin has an own pool. Twenty plugins with ten connections and three replicas can ask for six hundred. Limit the pool with `knexConfig.pool.max`. A connection pooler helps less than usual, because each plugin has an own database and so an own pool there too.

## 4. Watch it

| Signal                              | Meaning                           |
| :---------------------------------- | :-------------------------------- |
| time from a change to the catalog   | does the processing keep up?      |
| errors of entities                  | how good are the data?            |
| tasks of the scaffolder that failed | are templates broken?             |
| delay of the event loop             | does one plugin block all others? |
| status 429 from the Git server      | is the interval too short?        |

Metrics come through OpenTelemetry. The logs contain the name of the plugin.

All plugins share one thread. A plugin that parses a large file for two seconds stops the login of everybody during this time.

## 5. Split it

Start with one backend. Split when a plugin disturbs others or needs other rights. For a high level of security, run `auth` in an own process with an own database, because it signs the tokens.

For a split you need a second backend package, a discovery that knows both addresses, and a rule in the load balancer by path (`/api/catalog`). The code of the plugins stays the same.

Protect the portal from the internet. It is designed for a protected network and has only simple measures against overload.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The login in a circle**

- **Naive assumption / failure mode:** the image works locally, so the address is a detail.
- **Mechanism and observable signal:** `backend.baseUrl` was still `http://localhost:7007`. The browser sent the login to itself.
- **Production practice and trade-off:** both addresses in the file for production, and a check in a browser after the deployment that logs in. It needs a test user at the login provider; a token for machines does not go this way and would find nothing.

**Case 2: Six hundred connections**

- **Naive assumption / failure mode:** a third replica makes the portal more stable.
- **Mechanism and observable signal:** PostgreSQL refuses new connections. The third replica does not become ready, and the two others stay ready but answer some requests with errors.
- **Production practice and trade-off:** compute plugins × pool × replicas before you scale, and limit the pool. A pool that is too small makes requests wait.

## Expert and Niche Boundary Cases

- **A blocked event loop — Trigger:** a plugin computes for seconds in a request. **Observable signal:** all plugins answer slowly at the same moment, and the liveness check fails. **Blast radius:** the whole portal, up to a restart in a circle. **Decision/containment rule:** move the work to a scheduled task in small parts, to a worker thread or to an own backend. Proof: non-executable — it needs load on a running portal; the tests start one request at a time.
- **A repository that is gone — Trigger:** a team deletes its repository. **Observable signal:** the entity disappears after the next run of the provider. **Blast radius:** links to this service. **Decision/containment rule:** let the provider remove entries, and keep important history elsewhere. Proof: [`../examples/portal/portal.test.ts`](../examples/portal/portal.test.ts) › `"a deleted repository disappears from the catalog"` asserts the missing entity in the running portal.

## Continuity

- **Previous module:** [Module 10: Login and permissions](10-login-and-permissions.md).
- **Next module:** [Module 12: Adoption and updates](12-adoption-and-updates.md) keeps the portal useful and up to date.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 11 of 12.
- **Owned here:** [backstage · Module 11 §2 Configuration for production](#2-configuration-for-production).

## Interview Drill

<details><summary>Why can one container be enough?</summary>

The backend also serves the frontend. See [§1](#1-formal-definition).

</details>

<details><summary>The page is empty after the deployment. What do you check first?</summary>

`app.baseUrl` and `backend.baseUrl`. See [§2](#2-configuration-for-production).

</details>

<details><summary>What must you change to run three replicas?</summary>

Nothing in the core, but Lunr and local documentation do not work, and the connections must fit. See [§3](#3-operation-in-kubernetes).

</details>

<details><summary>Why can one plugin slow down all others?</summary>

They share one thread of Node.js. See [§4](#4-watch-it).

</details>

<details><summary>When do you move the auth plugin into an own process?</summary>

For high security, because it signs the tokens. See [§5](#5-split-it).

</details>
