# Module 05: Matrix, containers and services

One job definition can become many jobs, and a job can have a database next to it. This module shows how GitHub calculates the jobs and how containers reach each other.

## 1. Formal definition

A matrix has axes $A_1, \dots, A_n$, each with a list of values. The original jobs are the product $A_1 \times \dots \times A_n$. Then two lists change them:

- `exclude` removes each job that agrees with **all pairs of the rule**. A rule may name only some axes.
- `include` works afterwards. Each entry is added to all original jobs in which it changes no value of an axis. If there is no such job, the entry becomes a new job.

GitHub allows at most 256 jobs from a matrix in one run.

## 2. How the jobs are calculated

<!-- algorithm: MATRIX_JOBS lib=../examples/lib/matrix-jobs.ts#matrixJobs -->

```text
MATRIX_JOBS(axes, exclude, include)
1  original = product of all axes, or an empty list without axes
2  remove from original each job that agrees with a rule of exclude
3  jobs = copy of original; added = empty list
4  for each entry in include
5      // invariant: the values of the axes in jobs are the same as in original
6      fits = jobs whose original has the same value for each axis named in entry
7      if fits is empty
8          append entry to added
9      else
10         add all pairs of entry to each job in fits
11 return jobs followed by added
```

**Optimizations:** the test in line 6 looks at the original values and not at the pairs that earlier entries added, so an entry costs one pass over the product and later entries may replace added pairs; the price is that an entry never extends a job which another entry created, and such a job must be written completely.

The [TypeScript](../examples/lib/matrix-jobs.ts), [Python](../examples/python/lib/matrix_jobs.py) and [Scala](../examples/scala/lib/MatrixJobs.scala) versions pass the example of the GitHub documentation with its six jobs.

```yaml
strategy:
  fail-fast: false
  max-parallel: 4
  matrix:
    os: [ubuntu-24.04, windows-2025]
    node: [24, 26]
    exclude:
      - os: windows-2025
        node: 24
    include:
      - os: ubuntu-24.04
        node: 26
        coverage: true
```

This gives three jobs, and one of them has `matrix.coverage`.

## 3. Failure and size

`fail-fast` is `true` by default: the first failure cancels all other jobs of the matrix. This saves money and hides which variants are broken. For a test on several versions, `false` is mostly better.

`continue-on-error: ${{ matrix.experimental }}` lets one variant fail without a red run. `max-parallel` protects something that all jobs share, such as a test account.

A matrix can come from an earlier job:

```yaml
jobs:
  plan:
    runs-on: ubuntu-latest
    outputs:
      packages: ${{ steps.list.outputs.packages }}
    steps:
      - uses: actions/checkout@v7
      - id: list
        run: echo "packages=$(ls packages | jq -Rnc '[inputs]')" >> "$GITHUB_OUTPUT"
  test:
    needs: plan
    if: ${{ needs.plan.outputs.packages != '[]' }}
    strategy:
      matrix:
        package: ${{ fromJSON(needs.plan.outputs.packages) }}
```

An empty list is an error, so the condition comes first. All jobs of a matrix share one set of outputs, and the last job that writes a name wins. Use different names or artifacts.

## 4. Services

```yaml
services:
  postgres:
    image: postgres:18
    env:
      POSTGRES_PASSWORD: postgres
    ports: ['5432:5432']
    options: >-
      --health-cmd pg_isready --health-interval 5s --health-timeout 5s --health-retries 10
```

A service is a container that lives as long as the job. The `options` with a health check are important: with them, GitHub waits until the database is ready. Without them, the first test is a race.

The address depends on the job:

| The job runs                  | Address of the service                                  |
| :---------------------------- | :------------------------------------------------------ |
| on the machine                | `localhost` and the published port                      |
| in a container (`container:`) | the name of the service, `postgres`, and its inner port |

Services and container jobs need Linux and Docker on the runner. The [integration workflow](../examples/shop/.github/workflows/integration.yml) of the shop is a complete example.

## 5. A job in a container

`container: node:26` runs all steps in this image. The tools are then fixed by you and not by the image of the runner. But the first start loads the image, and small images lack `bash`, `git` or the libraries that an action needs. In a container, the default shell is `sh`, so set `shell: bash` only if it is there.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The one red test that cancelled the others**

- **Naive assumption / failure mode:** a matrix shows which versions work.
- **Mechanism and observable signal:** version 24 failed after one minute and `fail-fast` cancelled 26. The team repaired 24 and then found that 26 was broken too.
- **Production practice and trade-off:** `fail-fast: false` for tests, and the default for expensive jobs whose result is useless after one failure.

**Case 2: The database that was sometimes there**

- **Naive assumption / failure mode:** a service is ready when the steps start.
- **Mechanism and observable signal:** the container was started and PostgreSQL still prepared its files. One run in ten failed with "connection refused".
- **Production practice and trade-off:** a health check in `options`. The job starts some seconds later.

## Expert and Niche Boundary Cases

- **Two entries for one new job — Trigger:** `include` has `{os: mac}` and then `{os: mac, node: 26}`. **Observable signal:** two jobs appear, the first one without `node`. **Blast radius:** a job with an empty version installs some default version and is green. **Decision/containment rule:** write each new job completely in one entry. Proof: [`../examples/matrix-jobs.test.ts`](../examples/matrix-jobs.test.ts) › `"an include does not extend a job that another include added"` asserts that both entries stay separate.
- **The excluded job is back — Trigger:** `exclude` removes a variant and `include` names it again. **Observable signal:** the job runs. **Blast radius:** a variant that someone removed on purpose. **Decision/containment rule:** search `include` before you trust an `exclude`. Proof: [`../examples/matrix-jobs.test.ts`](../examples/matrix-jobs.test.ts) › `"an include can bring back an excluded job"` asserts that the last job is the excluded one.
- **Outputs of a matrix — Trigger:** each job writes the output `digest`. **Observable signal:** a later job sees one value, and it changes between runs. **Blast radius:** a release with the file of one system for all. **Decision/containment rule:** one name for each variant, or artifacts. Proof: non-executable — the order in which the jobs end is decided by the service.

## Continuity

- **Previous module:** [Module 04: Triggers and the trust of pull requests](04-triggers-and-pull-request-trust.md).
- **Next module:** [Module 06: Caches and artifacts](06-caches-and-artifacts.md) keeps files between jobs and runs.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 5 of 12.
- **Owned here:** [github-actions · Module 05 §2 How the jobs are calculated](#2-how-the-jobs-are-calculated).

## Interview Drill

<details><summary>Does an `exclude` need all axes?</summary>

No. It removes each job that agrees with the named pairs. See [§1](#1-formal-definition).

</details>

<details><summary>When does an `include` create a new job?</summary>

When it fits to no original job without changing a value of an axis. See [§1](#1-formal-definition).

</details>

<details><summary>What does `fail-fast` do?</summary>

It cancels the other jobs of the matrix after the first failure, and it is on by default. See [§3](#3-failure-and-size).

</details>

<details><summary>How does a job in a container reach the service `redis`?</summary>

By the name `redis` and the inner port. See [§4](#4-services).

</details>

<details><summary>How do you make a matrix from a list of folders?</summary>

An earlier job writes JSON into an output, and `fromJSON` reads it. See [§3](#3-failure-and-size).

</details>
