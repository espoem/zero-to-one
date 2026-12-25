# Module 06: TechDocs and search

Documentation is read when it is easy to find and written when it is next to the code. TechDocs turns Markdown files of a repository into pages at the entity. The search finds them.

## 1. Formal definition

**TechDocs** follows the idea "docs like code": Markdown in the repository, review in the same pull request, one build for all.

```mermaid
flowchart LR
    M["docs/*.md and mkdocs.yml"] -->|"generate"| H["HTML"]
    H -->|"publish"| S[("object storage")]
    S --> B["techdocs backend"]
    B -->|"after a check of the rights"| R["reader in the portal"]
```

The entity points to its documentation:

```yaml
metadata:
  annotations:
    backstage.io/techdocs-ref: dir:.
```

`dir:.` means: next to this file is a `mkdocs.yml` and a folder `docs`.

## 2. Two ways to build

|               | `builder: local`                | `builder: external`            |
| :------------ | :------------------------------ | :----------------------------- |
| Who builds?   | the backend, at the first visit | the pipeline of the repository |
| Usual storage | disk of the backend             | object storage, such as S3     |
| First visit   | slow                            | fast                           |
| Fits          | trying out                      | production                     |

The storage is an own setting, `techdocs.publisher.type`. Set both for production, because `external` only stops the building in the backend.

In the pipeline, `--no-docker` needs Python with `mkdocs-techdocs-core` in the image of the job:

```bash
techdocs-cli generate --no-docker
techdocs-cli publish --publisher-type awsS3 --storage-name docs --entity default/component/order-service
```

With the local way, the backend runs foreign build steps, and each instance has its own files. The recommended way needs one more step in each pipeline, which a shared pipeline can contain.

## 3. What the reader protects from

The reader does not trust the HTML. It removes scripts and sanitizes the rest. Since 1.55, the build also removes MkDocs plugins that are not on a list.

The pages are fetched through the backend and not directly from the storage. So the storage stays private, and the rights of the catalog apply: who cannot see the entity cannot read its documentation.

The default engine is MkDocs. Since 1.57, there is an experimental second one, Zensical. Both read the same files.

## 4. Search

The search has three parts:

| Part      | Task                                                                      |
| :-------- | :------------------------------------------------------------------------ |
| collator  | reads documents from a source on a schedule, for example the catalog      |
| decorator | adds something, for example the number of views                           |
| engine    | stores and finds: PostgreSQL, Elasticsearch, OpenSearch or Lunr in memory |

PostgreSQL is enough for most portals and needs no additional system. Lunr keeps the index in the memory of one instance and is only for trying out.

The results are filtered for each user, when `permission.enabled` is `true` and the policy says something about the permission. A collator of your own needs `visibilityPermission` in its factory; without it, the search shows the titles to everybody. When this permission depends on the single thing, each document also needs `authorization.resourceRef`.

## 5. Documentation that lives

- Let the template create `docs/index.md` with the three questions that everybody has: What does it do? How do I run it? Whom do I ask?
- Show the date of the last change and the owner.
- Ask the owner about a page without readers, and delete it when nobody needs it. Instructions for an emergency are rarely read and stay.
- Write how to act, and leave out what the code already says.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Fast in the test, slow on Monday**

- **Naive assumption / failure mode:** the local build is good enough for the start.
- **Mechanism and observable signal:** three instances each build the same documentation at the first visit. After each deployment the disk is empty, and it starts again.
- **Production practice and trade-off:** `external` with object storage before the first real users. It needs a step in the pipelines, which is easier with ten repositories than with three hundred.

**Case 2: The secret title in the search**

- **Naive assumption / failure mode:** the own collator indexes incidents, and the page itself is protected.
- **Mechanism and observable signal:** the search shows the titles to everybody, and the titles say enough.
- **Production practice and trade-off:** set `visibilityPermission` in the collator and `authorization` for each document, and test the search with a user who has few rights.

## Expert and Niche Boundary Cases

- **A page that exists and is not found — Trigger:** the pipeline publishes with `--legacyUseCaseSensitiveTripletPaths`, and `techdocs.legacyUseCaseSensitiveTripletPaths` is not set in the backend. **Observable signal:** a page "not found", although the files are in the storage under `default/Component/shop`. **Blast radius:** all documentation from this pipeline. **Decision/containment rule:** leave the old option out at both sides, so that all paths are in lower case. Proof: non-executable — it needs an object storage that treats upper and lower case as different; the demo has no documentation build.
- **A new service without a page — Trigger:** the template forgets the annotation or the `mkdocs.yml`. **Observable signal:** the tab for the documentation is missing or shows an error. **Blast radius:** each service from this template. **Decision/containment rule:** let a check count the annotation, as the scorecard does. Proof: [`../examples/scorecard.test.ts`](../examples/scorecard.test.ts) › `"a score is stored and can be read"` asserts 50 percent for an entity without documentation and source.

## Continuity

- **Previous module:** [Module 05: Software templates](05-software-templates.md).
- **Next module:** [Module 07: The backend system](07-the-backend-system.md) looks inside of the backend.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 6 of 12.
- **Owned here:** [backstage · Module 06 §2 Two ways to build](#2-two-ways-to-build).

## Interview Drill

<details><summary>What does "docs like code" mean?</summary>

Markdown in the repository with the same review and build as the code. See [§1](#1-formal-definition).

</details>

<details><summary>Why should the pipeline build the documentation and not the backend?</summary>

The visit is fast, instances share the files, and the backend runs no foreign build. See [§2](#2-two-ways-to-build).

</details>

<details><summary>Why does the reader load pages through the backend?</summary>

The storage stays private, and the rights are checked. See [§3](#3-what-the-reader-protects-from).

</details>

<details><summary>What is a collator?</summary>

A part that reads documents for the index on a schedule. See [§4](#4-search).

</details>

<details><summary>Which engine fits the start in production?</summary>

PostgreSQL, because it is already there. See [§4](#4-search).

</details>
