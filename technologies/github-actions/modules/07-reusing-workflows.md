# Module 07: Reusing workflows

The third copy of the same steps is the moment to share them. GitHub has four ways, and they differ in what they can contain and in who may change them.

## 1. Formal definition

| Way | Is used at | Contains | Changes reach the user |
| :-- | :-- | :-- | :-- |
| YAML anchor | a node in the same file | any YAML | with the same commit |
| composite action | a step | steps | with the reference `@…` |
| reusable workflow | a job | jobs, with runners and environments | with the reference `@…` |
| workflow template | the start of a new file | a copy of a workflow | never, it is a copy |

So the question is what you share: some lines, some **steps** in your job, whole **jobs** with their rights, or a good beginning.

## 2. A reusable workflow

The called file has the event `workflow_call`, with inputs, secrets and outputs:

```yaml
on:
  workflow_call:
    inputs:
      node: { type: string, default: '26' }
    secrets:
      registry-token: { required: true }
    outputs:
      artifact-id:
        value: ${{ jobs.build.outputs.artifact-id }}
```

The caller uses it in the place of a job:

```yaml
jobs:
  build:
    permissions: { contents: read }
    uses: octo-org/pipelines/.github/workflows/build.yml@3f1c… # full commit
    with: { node: '26' }
    secrets:
      registry-token: ${{ secrets.REGISTRY_TOKEN }}
```

What people often expect wrongly:

- The `env` of the caller does not reach the called workflow. Use inputs.
- The context `github` describes the **caller**: the same event, the same repository.
- The token can only lose rights on its way down, never get more.
- `secrets: inherit` passes all secrets. Name them instead; then a reader sees what the other side gets.
- A called job may use an `environment` and its secrets. The caller cannot pass secrets of an environment.
- A chain has at most ten levels, and one file may use 50 different workflows, with the nested ones.

`./.github/workflows/build.yml` takes the file from the same commit. The newer form `$/…` means the same for actions and workflows and works without a checkout.

## 3. A composite action

```yaml
# .github/actions/setup/action.yml
name: Setup
description: Install Node and the packages
runs:
  using: composite
  steps:
    - uses: actions/setup-node@v7
      with: { node-version: 26, cache: npm }
    - run: npm ci
      shell: bash
```

It runs inside of your job, so it sees your files and can change your environment. `shell` is required in each `run`. It has no access to `secrets`; pass them as inputs. The log shows the whole action as one step.

Choose it for steps that belong together. Choose a reusable workflow when the shared part needs its own runner, its own rights or an environment, or when nobody should be able to add steps in between. The last point is also the reason why a build with a strong proof of origin uses one ([Module 09](09-security.md#6-a-proof-of-origin)).

## 4. Anchors and templates

```yaml
jobs:
  lint:
    steps: &setup
      - uses: actions/checkout@v7
      - run: npm ci
  test:
    steps: *setup
```

An anchor (`&`) names a node and an alias (`*`) repeats it completely. There is no way to add one step to a repeated list. The documentation of GitHub describes anchors and aliases and does not mention the merge key `<<`.

> [!NOTE]
> **Exam delta:** the study guide of GH-200 names anchors, aliases and merges. Know `<<` as a part of YAML 1.1, and do not build on it here.

A **workflow template** (older texts say "starter workflow") is stored in the folder `workflow-templates` of the repository `.github` of an organization, with a file of the same name for its title and description, for example `ci.properties.json` for `ci.yml`. `$default-branch` is replaced when someone uses it. Afterwards, the copy lives alone, and a correction in the template does not reach it.

## 5. References and versions

`@main` runs whatever is there today. `@v3` can be moved by the owner. A full commit cannot change. Between teams of one company, a tag is often an accepted risk; for the rest of the world, see [Module 09](09-security.md#4-the-code-of-others).

A private repository must allow others to use its actions and workflows, in its settings under Actions → Access. People without access to that repository can then see its name and its steps in their logs.

A renamed repository is not followed for actions: the workflow fails.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The deploy that lost its variables**

- **Naive assumption / failure mode:** a reusable workflow is like a function that sees the variables around it.
- **Mechanism and observable signal:** `env.REGION` was set in the caller. The called workflow read an empty text and deployed to the default region.
- **Production practice and trade-off:** one input for each value, with `required: true`. The call is longer and errors appear before the start.

**Case 2: The template with the old error**

- **Naive assumption / failure mode:** a template keeps all repositories up to date.
- **Mechanism and observable signal:** eighty repositories had a copy of a template with an unsafe step. The correction in the template changed none of them.
- **Production practice and trade-off:** put the logic into a reusable workflow and leave only the call in the template. A bad change of the workflow then reaches everybody at once, so give it versions.

## Expert and Niche Boundary Cases

- **A caller that cancels itself — Trigger:** the caller and the called workflow have the same group `${{ github.workflow }}` with `cancel-in-progress`. **Observable signal:** the run ends as cancelled right after its start. **Blast radius:** each repository that calls the workflow. **Decision/containment rule:** put `concurrency` only into the caller, or add a fixed word to the group of the called one. Proof: non-executable — the context of the caller is given by the service.
- **Running it again — Trigger:** someone presses "Re-run failed jobs" after the called workflow was changed on its branch. **Observable signal:** the run still uses the commit of the first attempt. "Re-run all jobs" takes the new one. **Blast radius:** a correction that seems to have no effect. **Decision/containment rule:** start all jobs again after a correction, or use full commits. Proof: non-executable — the service stores the commit of the first attempt.
- **The dollar form and the checkers — Trigger:** a local action is written as `$/.github/actions/…`. **Observable signal:** actionlint 1.7.12 reports that the `ref` is missing, and `act` cannot run it. **Blast radius:** a red check on a correct file. **Decision/containment rule:** use `./` as long as your tools need it, or update the tools first. Proof: [`../examples/workflows.test.ts`](../examples/workflows.test.ts) › `"actionlint 1.7.12 does not know cache-mode, queue and the reference with a dollar sign"` asserts three errors on a valid file.

## Continuity

- **Previous module:** [Module 06: Caches and artifacts](06-caches-and-artifacts.md).
- **Next module:** [Module 08: Writing and releasing actions](08-writing-and-releasing-actions.md) shows how to write the code behind `uses`.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 7 of 12.
- **Owned here:** [github-actions · Module 07 §2 A reusable workflow](#2-a-reusable-workflow).

## Interview Drill

<details><summary>When do you choose a reusable workflow over a composite action?</summary>

When the shared part needs its own runner, rights or environment, or must stay closed for further steps. See [§3](#3-a-composite-action).

</details>

<details><summary>Does `env` reach a called workflow?</summary>

No, only inputs and secrets do. See [§2](#2-a-reusable-workflow).

</details>

<details><summary>Can a called workflow have more rights than its caller?</summary>

No, the token can only lose rights. See [§2](#2-a-reusable-workflow).

</details>

<details><summary>Why does a correction in a template not help existing repositories?</summary>

They have a copy. See [§4](#4-anchors-and-templates).

</details>

<details><summary>Can you add one step to a list that an alias repeats?</summary>

No, an alias repeats the whole node. See [§4](#4-anchors-and-templates).

</details>
