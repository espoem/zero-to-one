# Module 04: The life of an entity

A file in a repository becomes an entry in the catalog in three steps. Whoever knows them understands why an entry is missing, old or back again.

## 1. Formal definition

```mermaid
flowchart LR
    P["entity provider"] -->|"ingestion"| U["unprocessed entity"]
    U -->|"processing"| E["processed entity, relations, errors"]
    E -->|"stitching"| F["final entity in the API"]
    E -->|"emits further entities"| U
```

1. **Ingestion:** an entity provider reads a source and puts raw entities into its own bucket.
2. **Processing:** processors check each entity, complete it, emit relations and further entities. This repeats in a loop for each entity.
3. **Stitching:** the final entity is composed from the processed one, all relations that start at it, also those that other entities have emitted for it, and its errors.

All three run in the background. So a change is not visible at once, and an answer from the API is a moment old.

## 2. Two ways in

|  | Location | Provider |
| :-- | :-- | :-- |
| How | a person registers the address of a file | code reads all repositories of an organization |
| New services | must be registered | appear by themselves |
| Removed ones | need a manual step | disappear by themselves |
| Fits | the first weeks, single cases | everything else |

An own provider is short. The [one of this track](../examples/plugins/catalog-module-folders/folder-provider.ts) reads folders:

```ts
await connection.applyMutation({ type: 'full', entities: this.read() });
```

A `full` mutation means: this is everything that I have. What is missing is removed. A `delta` mutation names what was added and removed, and fits events.

The name of the provider belongs to its bucket in the database. After a rename, the catalog removes the entities of the old name at the next start, because no provider with this name exists any more. With `catalog.orphanProviderStrategy: keep` they stay, and you have to remove them.

## 3. Errors keep the last good state

An invalid new version does not replace the good one. The entity stays with its old content, and the page shows the error. This is good for the readers and bad for the author, who thinks that the change has arrived.

An entity that was never valid is not visible at all. The plugin for unprocessed entities (`catalog-unprocessed-entities`) shows such cases. The module `catalog-backend-module-logs` writes the errors into the log.

A location that came from a repository may not point to a file on the server. Otherwise, anybody with a repository could read files of the backend.

## 4. Removal

The catalog remembers which provider or entity has brought in an entity. This graph is different from the relations.

<!-- algorithm: PRUNE_ON_DELETE lib=../examples/lib/prune-on-delete.ts#pruneOnDelete -->

```text
PRUNE_ON_DELETE(edges, provider, removed)
1  if edge provider → removed does not exist, return nothing
2  rest = edges without provider → removed
3  below = removed and all entities that can be reached from it
4  kept = {}
5  for each edge (some provider → e) in rest
6      // invariant: each entity in kept has a way from a provider in rest
7      add e and everything that can be reached from e to kept
8  return below without kept
```

**Optimizations:** the catalog looks upwards only from the entities in `below` and does not walk through the whole graph, which makes a removal cheap in a large catalog; the price is a second recursive query. Counting the references would be cheaper still, but two entities that emit each other would then keep themselves alive for ever.

Implementations: [TypeScript](../examples/lib/prune-on-delete.ts), [Python](../examples/python/lib/prune_on_delete.py), [Scala](../examples/scala/lib/PruneOnDelete.scala). A bounded model runs adding, emitting and removing in all orders and finds no entity without an origin.

An entity that its parent no longer emits is an **orphan**. By default, the catalog deletes orphans (`orphanStrategy: delete`).

The portal has two actions. "Unregister" removes a location that somebody registered by hand, together with all entities from it, and they stay away. "Delete" removes only this entity. When its source still names it, it returns after the next round.

## 5. Speed and freshness

`catalog.processingInterval` says how long the catalog waits before it processes an entity again. A short time gives fresh data and many requests to the Git server, which has limits. A provider has an own `schedule` for its source.

Better than a short interval are events: the Git server sends a webhook, and only the changed entity is read. Since 1.57, webhook endpoints refuse requests when no secret is configured.

All instances of the backend share the work through the database. More instances therefore process faster.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The empty answer that deleted everything**

- **Naive assumption / failure mode:** a provider reads an API and sends the result as a full mutation.
- **Mechanism and observable signal:** the API answered with an empty list during an outage. The catalog removed two thousand entities, and with them the bookmarks and scores.
- **Production practice and trade-off:** an error must stop the mutation, and a sudden loss of many entities should stop it as well. A real large removal then needs a manual step.

**Case 2: The entry that does not change**

- **Naive assumption / failure mode:** the author corrected the file and waits.
- **Mechanism and observable signal:** the new version has a missing field. The old content stays, and only the page of the entity shows an error.
- **Production practice and trade-off:** check `catalog-info.yaml` in the pipeline of the repository. This is one more check for each team, and it takes a second.

## Expert and Niche Boundary Cases

- **An invalid new version — Trigger:** a change removes a required field. **Observable signal:** the old version stays visible. **Blast radius:** only this entity, but nobody notices. **Decision/containment rule:** show errors to the owner, or check the file before the merge. Proof: [`../examples/catalog.test.ts`](../examples/catalog.test.ts) › `"an invalid new version does not replace the last good one"` asserts the old owner after a broken update.
- **Entities that emit each other — Trigger:** two location files name each other, and their provider is removed. **Observable signal:** with counted references, both would stay for ever. **Blast radius:** dead entries that nobody can delete for long. **Decision/containment rule:** ask for a way from a provider, not for a reference. Proof: [`../examples/prune-on-delete.test.ts`](../examples/prune-on-delete.test.ts) › `"two entities that emit each other do not keep themselves alive"` asserts that both disappear.
- **A location with a path of the server — Trigger:** a file in a repository names `/etc/...` as the target. **Observable signal:** the location does not appear, and the content is not read. **Blast radius:** none, because the catalog refuses it. **Decision/containment rule:** keep the types of locations separate, and do not widen the list of allowed ones. Proof: [`../examples/catalog.test.ts`](../examples/catalog.test.ts) › `"a location from a repository cannot read files of the server"` asserts that neither the location nor its file is visible.

## Continuity

- **Previous module:** [Module 03: The catalog model](03-the-catalog-model.md).
- **Next module:** [Module 05: Software templates](05-software-templates.md) creates new entries together with their repository.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 4 of 12.
- **Owned here:** [backstage · Module 04 §1 Formal definition](#1-formal-definition).

## Interview Drill

<details><summary>Name the three steps from the source to the API.</summary>

Ingestion, processing and stitching. See [§1](#1-formal-definition).

</details>

<details><summary>What does a full mutation do with missing entities?</summary>

It removes them. See [§2](#2-two-ways-in).

</details>

<details><summary>Why is an entry old although the file has changed?</summary>

The new version is invalid, so the last good one stays, or the next round has not come yet. See [§3](#3-errors-keep-the-last-good-state) and [§5](#5-speed-and-freshness).

</details>

<details><summary>You delete an entry, and it returns. Why?</summary>

Its source still names it. See [§4](#4-removal).

</details>

<details><summary>Why does the catalog not count references to decide about removal?</summary>

Two entities that emit each other would never disappear. See [§4](#4-removal).

</details>
