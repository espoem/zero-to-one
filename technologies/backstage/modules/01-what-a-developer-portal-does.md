# Module 01: What a developer portal does

A company has hundreds of services, and nobody knows all of them. Who owns this one? Where is its documentation? How do I start a new one? Backstage is a framework for a website that answers these questions in one place.

## 1. Formal definition

Backstage is a **framework** and no finished product. You create an own application from its packages, choose plugins and run it yourself. It started at Spotify and is a project of the Cloud Native Computing Foundation.

Four functions are the core:

| Function           | Question that it answers                       |
| :----------------- | :--------------------------------------------- |
| Software Catalog   | What do we have, and who owns it?              |
| Software Templates | How do I start something new in the right way? |
| TechDocs           | Where is the documentation?                    |
| Search             | Where was that?                                |

Everything else is a plugin: builds, costs, alarms, clusters. Even the four functions are plugins.

## 2. Architecture

```mermaid
flowchart LR
    B["browser: frontend app in React"] -->|"HTTP, token of the user"| K["backend in Node.js"]
    K --> P1["plugin catalog"]
    K --> P2["plugin scaffolder"]
    K --> P3["plugin auth"]
    P1 --> D1[("database catalog")]
    P2 --> D2[("database scaffolder")]
    P1 -->|"reads"| G["Git server"]
    P2 -->|"creates repositories"| G
```

- The **frontend** is a single page application. It runs in the browser and holds no secrets.
- The **backend** is one Node.js process with many plugins. Each plugin has an own path (`/api/catalog`), an own logical database and talks to other plugins over HTTP or with events.
- PostgreSQL stores the data in production.

This separation allows you to move a plugin into its own process later without a change of its code.

## 3. What the catalog is not

The catalog shows what is written elsewhere, mostly in files next to the code. It is a **cache with relations** and no source of truth. So a wrong entry is corrected at the source.

It is also no inventory of running machines. A cluster has thousands of pods that change each minute. The catalog holds the few things that a person owns: the service, its interface, its database.

## 4. Build, buy or neither

| Situation | Fits |
| :-- | :-- |
| Hundreds of developers, many services, a team that can write TypeScript | own Backstage |
| Same needs, but no team for it | a hosted portal, also ones based on Backstage |
| Ten services and one team | a page with links |

The costs are not the installation but the years after it: a new release every month, plugins, and the work on the quality of the data. Plan at least one or two people for it permanently. This number is experience and no rule of the project.

## 5. Try the demo

The [portal of this track](../examples/portal/README.md) starts a real backend with catalog, templates, permissions and own plugins:

```bash
mise exec -- npm run demo:e2e
```

It creates a new service from a template, finds it in the catalog, rates it and removes it again. It needs no container and no account.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The portal with nice empty pages**

- **Naive assumption / failure mode:** install Backstage first, and the data come by themselves.
- **Mechanism and observable signal:** after three months, half of the owners are teams that no longer exist. People look once and do not return.
- **Production practice and trade-off:** start with one question that hurts, for example "who owns this service?", and the data for it. The portal then grows more slowly, but it is right.

**Case 2: The product that nobody maintains**

- **Naive assumption / failure mode:** Backstage is installed like a wiki.
- **Mechanism and observable signal:** a year later, twelve releases are missing. An update breaks five plugins at once, and nobody has time.
- **Production practice and trade-off:** one owner with time for a monthly update, or a hosted portal. Both cost money, only at different places.

## Expert and Niche Boundary Cases

- **A second way to the same data — Trigger:** a team stores additional facts by hand in the portal. **Observable signal:** the values differ from the repository, and nobody knows which are right. **Blast radius:** decisions on wrong data, for example an alarm for the wrong team. **Decision/containment rule:** read facts from their source with a provider, and offer no form for them. Proof: non-executable — it is a rule for the design; no program can decide which source is the right one.
- **A deleted entry returns — Trigger:** somebody deletes an entry in the portal, but the file still exists. **Observable signal:** the entry disappears for a moment and is there again with a new id. **Blast radius:** saved ids of the old entry. Links with the name of the entity still work. **Decision/containment rule:** remove the entry at its source. Proof: [`../examples/portal/portal.test.ts`](../examples/portal/portal.test.ts) › `"an entity that its source still names comes back"` asserts the new id of the returned entity.

## Continuity

- **Next module:** [Module 02: Create, run and configure](02-create-run-and-configure.md) creates an own application.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 1 of 12.
- **Owned here:** [backstage · Module 01 §3 What the catalog is not](#3-what-the-catalog-is-not).

## Interview Drill

<details><summary>What is Backstage: a product or a framework?</summary>

A framework. You build and run an own application from it. See [§1](#1-formal-definition).

</details>

<details><summary>Name the four core functions.</summary>

Catalog, templates, TechDocs and search. See [§1](#1-formal-definition).

</details>

<details><summary>How do two backend plugins talk to each other?</summary>

Over HTTP or with events, never through the internal code or the database of the other plugin. Shared types come from a `-common` or `-node` package. See [§2](#2-architecture).

</details>

<details><summary>Where do you correct a wrong owner?</summary>

At the source, usually in the file in the repository. See [§3](#3-what-the-catalog-is-not).

</details>

<details><summary>When is Backstage the wrong choice?</summary>

For few services, or without people who can maintain it. See [§4](#4-build-buy-or-neither).

</details>
