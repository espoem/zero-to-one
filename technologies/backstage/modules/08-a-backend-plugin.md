# Module 08: A backend plugin

This module builds the scorecard: a plugin that rates the entries of the catalog, stores the result and offers it over HTTP. It is small and has all parts of a real one.

## 1. Formal definition

```bash
yarn new --select backend-plugin
```

```mermaid
flowchart LR
    T["scheduler, every 10 minutes"] --> R["refresh"]
    R -->|"service token"| C["catalog"]
    R --> D[("scores")]
    U["user"] -->|"GET /api/scorecard/scores/…"| H["router"]
    H -->|"token for the user"| C
    H --> D
```

The files of the [example](../examples/plugins/scorecard-backend/plugin.ts):

| File        | Content                                         |
| :---------- | :---------------------------------------------- |
| `score.ts`  | the rules, a function without dependencies      |
| `store.ts`  | the table                                       |
| `plugin.ts` | the connection of both with services and routes |

The rules know nothing about Backstage except the type of an entity. So they can be tested in a millisecond.

## 2. Data

Each plugin gets an own logical database. The table belongs to it alone:

```ts
await client.transaction(async (transaction) => {
  await transaction('scores').delete();
  for (const [entityRef, score] of scores) {
    await transaction('scores').insert({ entity_ref: entityRef, percent: score.percent });
  }
});
```

- Use the entity reference as the key and not `metadata.uid`. The uid changes when an entity is deleted and returns.
- The example creates its table at the start. A real plugin uses migrations of Knex, so that a later version can change the table.
- With several instances, two may start at once. Migrations have a lock for this, a simple `createTable` has not.

## 3. Work on a schedule

```ts
await scheduler.scheduleTask({
  id: 'refresh-scores',
  frequency: { minutes: 10 },
  timeout: { minutes: 1 },
  scope: 'global',
  fn: refresh,
});
```

`global` means that the task runs on one instance, although all of them have it. The database holds the lock. `local` runs it on each instance, for example to fill a cache in memory. After the `timeout`, another run may start, but the old one is only asked to stop: `fn` gets an `AbortSignal` and has to look at it.

`setInterval` would run on each instance and has no time limit.

## 4. Routes

```ts
router.get('/scores/:kind/:namespace/:name', async (request, response) => {
  const { kind, namespace, name } = request.params;
  const credentials = await httpAuth.credentials(request, { allow: ['user', 'service'] });
  const entity = await catalog.getEntityByRef({ kind, namespace, name }, { credentials });
  const score = entity && (await store.find(stringifyEntityRef(entity)));
  if (!score) throw new NotFoundError(`No score for ${kind}:${namespace}/${name}`);
  response.json(score);
});
```

- All routes need a login by default. An open one must be named with `httpRouter.addAuthPolicy`.
- The question to the catalog is asked for the user: the service gets a short token for exactly this user and the catalog. Who cannot see the entity gets 404 and does not learn that it exists.
- Errors from `@backstage/errors` become the right status: `NotFoundError` 404, `NotAllowedError` 403, `InputError` 400, `ConflictError` 409.
- Use `express-promise-router`. The router of Express 4 does not notice a rejected promise: the request hangs, and only the log has an entry `Unhandled rejection`.

## 5. Tests

| Level    | Tool                          | Example                                              |
| :------- | :---------------------------- | :--------------------------------------------------- |
| rules    | plain function                | `scoreEntity`                                        |
| plugin   | `startTestBackend` with mocks | status 401, 403 and 404                              |
| together | the real backend              | the [portal test](../examples/portal/portal.test.ts) |

```ts
const backend = await startTestBackend({
  features: [
    scorecardPlugin,
    catalogServiceMock.factory({ entities }),
    mockServices.permissions.factory({ result }),
  ],
});
```

`startTestBackend` starts real routes with a database in memory in less than a second. It gives core services as mocks. A request without a login counts as a test user, and permissions are allowed. So a test for 401 needs `mockCredentials.none.header()`, and one for 403 needs the denied result as above. Projects from `create-app` use Jest. This track uses the test runner of Node.js, and most of the tools work there too. The ones with `.mock()` need Jest.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The request that never ended**

- **Naive assumption / failure mode:** an error in an async route becomes a status 500.
- **Mechanism and observable signal:** the route used the router of Express 4. The denied request had no answer, and the log showed an unhandled rejection. The first version of this example had exactly this error.
- **Production practice and trade-off:** `express-promise-router`, and a test for each error status and not only for 200.

**Case 2: Three times the same mail**

- **Naive assumption / failure mode:** a task with `setInterval` sends a report each morning.
- **Mechanism and observable signal:** the backend runs with three instances, and everybody gets three mails.
- **Production practice and trade-off:** the scheduler with the scope `global`. A task then must not depend on the memory of one instance. A run can also be repeated after a crash, so store in the database that the mail was sent.

## Expert and Niche Boundary Cases

- **A refused right as an answer — Trigger:** a user without the permission calls the route. **Observable signal:** status 403 with a readable error. **Blast radius:** without the right router: a request without an answer. **Decision/containment rule:** test the refusal like the success. Proof: [`../examples/scorecard.test.ts`](../examples/scorecard.test.ts) › `"a caller without the permission cannot refresh"` asserts status 403 from the running plugin.
- **A request without a login — Trigger:** somebody calls the API directly. **Observable signal:** status 401 before the code of the plugin runs. **Blast radius:** none, because closed is the default. **Decision/containment rule:** open single routes only on purpose, and never the whole plugin. Proof: [`../examples/scorecard.test.ts`](../examples/scorecard.test.ts) › `"a request without a login gets 401"` asserts the status for a request without credentials.

## Continuity

- **Previous module:** [Module 07: The backend system](07-the-backend-system.md).
- **Next module:** [Module 09: The frontend system](09-the-frontend-system.md) shows the score in the browser.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 8 of 12.
- **Owned here:** [backstage · Module 08 §1 Formal definition](#1-formal-definition).

## Interview Drill

<details><summary>Why is the entity reference a better key than the uid?</summary>

The uid changes when the entity is removed and returns. See [§2](#2-data).

</details>

<details><summary>How does a task run only once with three instances?</summary>

With the scheduler and the scope `global`, which uses a lock in the database. See [§3](#3-work-on-a-schedule).

</details>

<details><summary>What is the danger of async routes with Express 4?</summary>

A rejected promise is not handled, so the request hangs. See [§4](#4-routes).

</details>

<details><summary>Are routes of a plugin open by default?</summary>

No, they need a user or a service. See [§4](#4-routes).

</details>

<details><summary>How do you test a plugin without the real catalog?</summary>

`startTestBackend` with `catalogServiceMock`. See [§5](#5-tests).

</details>
