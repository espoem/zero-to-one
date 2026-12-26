# Module 03: Expressions and conditions

An expression decides if a job runs and which values it gets. Its language is small, but its comparisons and its hidden `success()` surprise even experienced people.

## 1. Formal definition

An expression is a text in `${{ … }}`. Its values are null, boolean, number, string, array and object. It reads **contexts** and calls functions, and it has no loops and no variables.

The operator `==` first looks at the types:

- two strings are compared **without case**;
- values of different types become numbers: null and an empty string are 0, `true` is 1, and a text that is no number is `NaN`, which equals nothing;
- arrays and objects are equal only when they are the same instance.

In an `if`, the values `false`, `0`, `NaN`, `''` and null count as false. Everything else is true, also the string `'false'`.

## 2. Contexts

| Context                         | Contains                            | Known when           |
| :------------------------------ | :---------------------------------- | :------------------- |
| `github`                        | event, branch, commit, person       | always               |
| `needs`                         | results and outputs of earlier jobs | from the job on      |
| `matrix`, `strategy`            | the values of this job              | in the job           |
| `steps`, `runner`, `env`, `job` | the state of this job               | on the runner        |
| `vars`, `secrets`, `inputs`     | settings and parameters             | depends on the place |

Not every context is allowed at every place. `secrets` cannot be used in an `if`. To ask if a secret exists, put it into the `env` of the job and check `env.NAME != ''` in the `if` of a step. The `if` of a job can read neither of them. `github.head_ref` has a value only for pull requests.

To see what is there, print one context, for example `toJSON(github.event)`, and never `secrets`.

## 3. The hidden success

GitHub adds `success() &&` to each `if` that contains no status function. So these two are different:

```yaml
if: steps.test.outputs.report != '' # only when all earlier steps passed
if: ${{ !cancelled() && steps.test.outputs.report != '' }} # also after a failure
```

| Function      | True when                                                |
| :------------ | :------------------------------------------------------- |
| `success()`   | everything before has succeeded                          |
| `failure()`   | a step before failed, or for a job, one of its ancestors |
| `cancelled()` | the run was cancelled                                    |
| `always()`    | always, also after a cancellation                        |

Prefer `!cancelled()` to `always()` for reports. With `always()`, a job goes on after a person has pressed "Cancel". An expression that starts with `!` needs `${{ }}`, because `!` has a meaning in YAML.

## 4. Conditions between jobs

A job is skipped when one of its ancestors failed **or was skipped**. This also passes through a job in between that ran anyway.

A skipped job reports its check as "Success". So this gate does not protect a branch:

```yaml
gate:
  needs: [test, size] # when test fails, gate is skipped, and the merge is open
  runs-on: ubuntu-latest
  steps:
    - run: echo ok
```

The correct gate always runs and looks at the results itself:

```yaml
gate:
  if: ${{ always() }}
  needs: [test, size]
  runs-on: ubuntu-latest
  steps:
    - env:
        RESULTS: ${{ join(needs.*.result, ' ') }}
      shell: bash
      run: |
        for result in $RESULTS; do
          [[ "$result" == success ]] || exit 1
        done
```

The demo runs this gate twice, with a small and with a too large file. Decide what a skipped job means for you: here, it closes the gate.

## 5. Useful functions

- `fromJSON` turns a text into a value. With it, an output becomes a boolean, a number or a matrix.
- `hashFiles('**/package-lock.json')` is the key of a cache ([Module 06](06-caches-and-artifacts.md#2-the-key-of-a-cache)).
- `contains`, `startsWith`, `endsWith`, `format` and `join` work without case where they compare.
- `a && b || c` replaces a condition with two values. It fails when `b` is empty, `0` or `false`; the result is then `c`.

GitHub looks at the `if` of a job **before** it creates the matrix, so `matrix` is not available there.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The gate that opened the door**

- **Naive assumption / failure mode:** a required job at the end of the graph protects the branch.
- **Mechanism and observable signal:** the tests failed, so the gate was skipped, and a skipped check counts as "Success". The pull request with the failure was merged.
- **Production practice and trade-off:** `if: ${{ always() }}` and a look at `needs.*.result`. The gate then also runs after a cancellation, which is correct because it fails there.

**Case 2: The output that was always true**

- **Naive assumption / failure mode:** `if: ${{ steps.check.outputs.changed }}` is false for the output `false`.
- **Mechanism and observable signal:** outputs are strings, and `"false"` is not empty. The deployment runs each time.
- **Production practice and trade-off:** compare with a string: `== 'true'`. A wrong word is then false, so typing errors stop the deployment and do not start it.

## Expert and Niche Boundary Cases

- **An old skip far away — Trigger:** `deploy` needs `build`, and `build` ran with `always()` behind a skipped job. **Observable signal:** `build` is green and `deploy` is skipped without a reason that people see. **Blast radius:** releases stop when an optional job is added at the start of the graph. **Decision/containment rule:** give the later job its own condition, `${{ !cancelled() && needs.build.result == 'success' }}`. Proof: [`../examples/job-graph.test.ts`](../examples/job-graph.test.ts) › `"a job stays skipped when a job further back was skipped, even if its direct need is green"` asserts that `deploy` is skipped.
- **Truth of a string — Trigger:** an output is used as a condition without a comparison. **Observable signal:** the step runs with the output `false`. **Blast radius:** each condition of this form. **Decision/containment rule:** compare outputs with a string or convert them by `fromJSON`. Proof: [`../examples/expressions.test.ts`](../examples/expressions.test.ts) › `"the output false is true in an if"` asserts that the string is true.
- **A comparison across types — Trigger:** `steps.x.outputs.ok == true` with the output `true`. **Observable signal:** the condition is false, because the text becomes `NaN` and the boolean becomes 1. **Blast radius:** a step that never runs, without an error. **Decision/containment rule:** write `== 'true'`. Proof: [`../examples/expressions.test.ts`](../examples/expressions.test.ts) › `"the text true is not equal to the boolean true"` asserts that the result is false.

## Continuity

- **Previous module:** [Module 02: Steps, shells and data](02-steps-shells-and-data.md).
- **Next module:** [Module 04: Triggers and the trust of pull requests](04-triggers-and-pull-request-trust.md) asks who may start a workflow.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 3 of 12.
- **Owned here:** [github-actions · Module 03 §4 Conditions between jobs](#4-conditions-between-jobs).

## Interview Drill

<details><summary>What does GitHub add to an `if` without a status function?</summary>

`success() &&`. See [§3](#3-the-hidden-success).

</details>

<details><summary>When is `always()` a bad choice?</summary>

For work that should stop when a person cancels the run; use `!cancelled()`. See [§3](#3-the-hidden-success).

</details>

<details><summary>What does a skipped required job report?</summary>

Success, so a gate must run always and check the results. See [§4](#4-conditions-between-jobs).

</details>

<details><summary>Is `"Main" == "main"` true?</summary>

Yes, strings are compared without case. See [§1](#1-formal-definition).

</details>

<details><summary>What is wrong with `a && b || c`?</summary>

When `b` is false, empty or 0, the result is `c`. See [§5](#5-useful-functions).

</details>
