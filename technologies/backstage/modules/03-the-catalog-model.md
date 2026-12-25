# Module 03: The catalog model

The catalog describes software with few kinds and with relations between them. A good model stays small. Each additional field is one more thing that can be wrong.

## 1. Formal definition

An **entity** is a record with `apiVersion`, `kind`, `metadata` and `spec`. The triple of kind, namespace and name identifies it. As a text, this is the **entity reference** `component:default/order-service`. It is written in lower case and compared without regard to upper and lower case.

```yaml
apiVersion: backstage.io/v1alpha1
kind: Component
metadata:
  name: order-service
  description: Stores orders
  annotations:
    backstage.io/techdocs-ref: dir:.
spec:
  type: service
  lifecycle: production
  owner: group:default/shop
  system: web-shop
  providesApis: [orders]
  dependsOn: [resource:orders-db]
```

The file usually has the name `catalog-info.yaml` and stands in the root of the repository.

## 2. The kinds

```mermaid
flowchart TD
    D["Domain: sales"] --> S["System: web-shop"]
    S --> C["Component: order-service"]
    S --> R["Resource: orders-db"]
    C -->|"provides"| A["API: orders"]
    C -->|"depends on"| R
    T["Group: shop"] -->|"owns"| C
    U["User: ada"] -->|"member of"| T
```

| Kind        | Meaning                                                                          |
| :---------- | :------------------------------------------------------------------------------- |
| Component   | a piece of software with code: service, website, library                         |
| API         | an interface with a definition such as OpenAPI                                   |
| Resource    | something that software needs: database, bucket                                  |
| System      | components, APIs and resources that belong together                              |
| Domain      | systems of one business area                                                     |
| Group, User | teams and people                                                                 |
| Location    | points to other files                                                            |
| Template    | a form with steps, see [Module 05](05-software-templates.md#1-formal-definition) |

Start with Component, Group and User. Add System when people ask what belongs together. You can define own kinds, but each needs its own page, validation and explanation. A `spec.type` of an existing kind is nearly always enough.

## 3. Relations

You write a relation at one side, and the catalog creates both. From `owner: shop` it makes `ownedBy` at the component and `ownerOf` at the group. The processed entity has them in `relations`.

| Field               | Relations                      |
| :------------------ | :----------------------------- |
| `spec.owner`        | `ownedBy`, `ownerOf`           |
| `spec.system`       | `partOf`, `hasPart`            |
| `spec.providesApis` | `providesApi`, `apiProvidedBy` |
| `spec.consumesApis` | `consumesApi`, `apiConsumedBy` |
| `spec.dependsOn`    | `dependsOn`, `dependencyOf`    |
| `spec.memberOf`     | `memberOf`, `hasMember`        |

Read `relations` in your code and not `spec.owner`. The field in `spec` may be short (`shop`), the relation always has the full reference.

The target of a relation does not have to exist. The catalog accepts it, because the other entity may come later.

## 4. Labels, tags and annotations

| Field | For | Example |
| :-- | :-- | :-- |
| `labels` | filters by machines, key and value | `example.com/tier: "1"` |
| `tags` | words for people | `java` |
| `annotations` | the address of the thing in another system | `github.com/project-slug: example/shop` |
| `links` | addresses for people | runbook, dashboard |

Annotations connect plugins with entities. A plugin for builds reads the slug and asks the Git server. The entity itself does not hold the result of the build.

Do not put secrets into any of them. Everybody who may read the entity sees them.

## 5. Ownership

The owner is the most valuable field of the catalog. It answers who is asked, and who is woken up. It gives no rights by itself; a policy can use it for them, see [Module 10](10-login-and-permissions.md).

- Owners are groups and not people. People change teams.
- Read groups and users from the system of the company, such as an LDAP directory. Do not write them by hand.
- Check regularly for owners that do not exist. The [scorecard plugin](../examples/plugins/scorecard-backend/score.ts) of this track does exactly this.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The catalog with four hundred kinds of things**

- **Naive assumption / failure mode:** each server, job and topic becomes an entity, so that nothing is missing.
- **Mechanism and observable signal:** the search returns fifty hits for one service. Nobody maintains the entries, and the catalog needs hours for a round.
- **Production practice and trade-off:** only things with an owner who cares. The rest stays in its own tool and is shown by a plugin on the page of the service.

**Case 2: The team that left**

- **Naive assumption / failure mode:** `owner: team-that-left` is accepted, so it is right.
- **Mechanism and observable signal:** a reference to a missing group is no error. The alarm goes to nobody.
- **Production practice and trade-off:** a regular check for such owners and a rule in the review of `catalog-info.yaml`. The check needs somebody who follows it up.

## Expert and Niche Boundary Cases

- **A dangling reference — Trigger:** an entity names a group that does not exist. **Observable signal:** the relation is there, and the page of the group is not found. **Blast radius:** everything that uses the owner: alarms, rights, reports. **Decision/containment rule:** count the owner only when the group exists. Proof: [`../examples/catalog.test.ts`](../examples/catalog.test.ts) › `"a reference to an entity that does not exist is no error"` asserts the relation and the missing group.
- **An owner that is only a name — Trigger:** a scorecard counts a filled field `owner`. **Observable signal:** 100 percent, although nobody owns the service. **Blast radius:** the trust in the number. **Decision/containment rule:** compare the relation with the existing entities. Proof: [`../examples/scorecard.test.ts`](../examples/scorecard.test.ts) › `"an owner that is only a name does not count"` asserts 25 percent without the group and 50 percent with it.

## Continuity

- **Previous module:** [Module 02: Create, run and configure](02-create-run-and-configure.md).
- **Next module:** [Module 04: The life of an entity](04-the-life-of-an-entity.md) shows how these entities get in and out.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 3 of 12.
- **Owned here:** [backstage · Module 03 §1 Formal definition](#1-formal-definition).

## Interview Drill

<details><summary>What identifies an entity?</summary>

Kind, namespace and name, as a text `kind:namespace/name`. See [§1](#1-formal-definition).

</details>

<details><summary>What is the difference between a Component and a Resource?</summary>

A component is software with own code. A resource is something that software needs. See [§2](#2-the-kinds).

</details>

<details><summary>Why should code read `relations` and not `spec.owner`?</summary>

Relations have full references and exist in both directions. See [§3](#3-relations).

</details>

<details><summary>What are annotations for?</summary>

They name the thing in another system, so that a plugin finds it. See [§4](#4-labels-tags-and-annotations).

</details>

<details><summary>Should an owner be a person?</summary>

No, a group, because people change teams. See [§5](#5-ownership).

</details>
