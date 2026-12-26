# Module 06: Caches and artifacts

Both features store files on GitHub, and they answer different questions. A cache may be lost at any time. An artifact is a result.

## 1. Formal definition

- A **cache** is a set of files under a key, for **other runs**. It may be missing at any time, and a run must give the same result without it.
- An **artifact** is a set of files with a name that belongs to **one run**. It has an identity (number and digest) and a date on which it ends.

|  | Cache | Artifact |
| :-- | :-- | :-- |
| Question | "Can I avoid this work?" | "What did this run produce?" |
| Can be changed | no, a key is written once | no, but `overwrite: true` replaces it by a new one |
| Kept for | 7 days after the last use, 10 GB for each repository | 90 days by default |
| Seen from | own branch, base branch, default branch | the run, and the API with a token |

## 2. The key of a cache

```yaml
- uses: actions/cache@v6
  with:
    path: ~/.npm
    key: npm-${{ runner.os }}-${{ hashFiles('**/package-lock.json') }}
    restore-keys: npm-${{ runner.os }}-
```

A key is written once and never changed. So everything that changes the content must be a part of the key: the lock file, the system, the version of the tool.

The search works in this order, first in the own branch and then in the base and the default branch:

1. the exact key: a hit, and nothing is saved at the end;
2. the newest entry whose key **starts with** the key;
3. the newest entry that starts with one of the `restore-keys`, in their order.

The result of 2 and 3 is older data as a starting point. The job then downloads the rest and saves a new entry at its end, if it succeeded.

The path and the way of compression are a hidden part of the key. The same key with another `path` finds nothing.

Do not cache `node_modules`: `npm ci` deletes the folder first. Cache the store of the package manager, or use the input `cache` of `setup-node`, which does it for you.

## 3. Who can read and write

A run sees the caches of its own branch, of the base of its pull request, and of the default branch. It does not see those of other branches. A pull request writes only into its own space, so it cannot poison `main`.

This has a practical side: a cache for all pull requests must be created **on `main`**. A workflow that runs only for pull requests has a miss at the start of each one.

Events that strangers can cause and that run in the default branch, such as `pull_request_target`, `issue_comment` and `workflow_run`, may only read the caches of the default branch. With `cache-mode` you can limit it further:

```yaml
cache-mode: read # or: write, write-only, none
```

A release should build without a cache (`cache-mode: none`): a poisoned entry then cannot reach your users.

> [!NOTE]
> **Exam delta:** `cache-mode` is newer than the skills of GH-200 from January 2026. The checker actionlint 1.7.12 and `act` 0.2.99 also do not know it yet and report an error.

Everybody who can open a pull request can read the caches of its base. So a cache never contains a token.

## 4. Artifacts

```yaml
- id: upload
  uses: actions/upload-artifact@v7
  with:
    name: shop
    path: dist/
    if-no-files-found: error
    retention-days: 7
```

The defaults are not strict: a wrong path gives only a warning, hence `if-no-files-found: error`. Files whose name starts with a dot are left out, because they often contain secrets. Rights of files are not kept; put them into a tar archive if a program must stay executable.

An artifact cannot be extended. Several jobs of a matrix upload under different names, and one download with `pattern: shop-*` and `merge-multiple: true` collects them.

A download by `artifact-ids` takes exactly the file that this run made. The action also compares the digest and fails when it differs.

For another run, `download-artifact` needs `run-id` and a `github-token` with `actions: read`. If the run came from a fork, the content is untrusted ([Module 04](04-triggers-and-pull-request-trust.md#5-pull-requests-from-strangers)).

## 5. Build once

Build one time, save the artifact, and give the same bytes to each environment. A second build for production is another program, even from the same commit, because its dependencies or its tools may have changed. The [build of the shop](../examples/shop/.github/workflows/build.yml) returns the number of the artifact, and the deployment loads this number.

## 6. Cleaning up

A full cache space removes the entries that were not used for the longest time. Many branches with large caches push out the one of `main`, and everything becomes slow. `gh cache list` and `gh cache delete` show and remove them.

Storage of artifacts costs money for each hour. The REST API lists them with `GET` on `/repos/{owner}/{repo}/actions/artifacts` and `/repos/{owner}/{repo}/actions/caches`, and deletes one with `DELETE` and its number at the end of the path. The time to keep artifacts and logs is a setting of the repository, the organization or the enterprise, and `retention-days` can only make it shorter than this limit.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The cache that never helped**

- **Naive assumption / failure mode:** each pull request saves its cache, so the next one is fast.
- **Mechanism and observable signal:** a pull request writes into the space of its own merge branch. The log of each new pull request says "Cache not found".
- **Production practice and trade-off:** run the same workflow on `push` to `main`, which fills the common cache. It costs one run for each merge.

**Case 2: The approval after a week**

- **Naive assumption / failure mode:** the deployment can wait for a decision as long as it needs.
- **Mechanism and observable signal:** the artifact had `retention-days: 1`. The approval came on Monday, and the job failed because the file was gone.
- **Production practice and trade-off:** keep the artifact longer than people need for the decision, or publish the build into a registry. More days cost more storage.

## Expert and Niche Boundary Cases

- **A near entry before an exact one — Trigger:** the own branch has an entry with the prefix, and `main` has the exact key. **Observable signal:** the older entry of the branch is restored and `cache-hit` is false. **Blast radius:** a slower job, and strange results when the old data matter. **Decision/containment rule:** make the job correct with any starting point. Proof: [`../examples/cache-lookup.test.ts`](../examples/cache-lookup.test.ts) › `"a prefix match in the own branch comes before the exact key in main"` asserts the key of the branch.
- **The same key and another path — Trigger:** someone changes `path` and keeps the key. **Observable signal:** a miss although the list of caches shows the key. **Blast radius:** all jobs that shared this entry. **Decision/containment rule:** share the path between the saving and the restoring step, for example by a variable. Proof: [`../examples/cache-lookup.test.ts`](../examples/cache-lookup.test.ts) › `"the same key with another path is a miss"` asserts no result.
- **Saving after a failure — Trigger:** the tests fail after a long build. **Observable signal:** the next run builds everything again, because `actions/cache` saves only after success. **Blast radius:** slow repairs of a red branch. **Decision/containment rule:** split it into `actions/cache/restore` and `actions/cache/save`, and save before the tests. Proof: non-executable — the end of the job is handled by the runner.

## Continuity

- **Previous module:** [Module 05: Matrix, containers and services](05-matrix-containers-and-services.md).
- **Next module:** [Module 07: Reusing workflows](07-reusing-workflows.md) removes copies between workflows.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 6 of 12.
- **Owned here:** [github-actions · Module 06 §2 The key of a cache](#2-the-key-of-a-cache).

## Interview Drill

<details><summary>What must a job do when the cache is empty?</summary>

Give the same result, only slower. See [§1](#1-formal-definition).

</details>

<details><summary>Why should the lock file be in the key?</summary>

An entry is never changed, so a new content needs a new key. See [§2](#2-the-key-of-a-cache).

</details>

<details><summary>Which caches does a pull request see?</summary>

Its own, those of its base branch and those of the default branch. See [§3](#3-who-can-read-and-write).

</details>

<details><summary>How do you collect the files of a matrix?</summary>

Upload under different names and download them by a pattern. See [§4](#4-artifacts).

</details>

<details><summary>Why is a second build for production wrong?</summary>

It can differ from the tested one. Give the same artifact to each environment. See [§5](#5-build-once).

</details>
