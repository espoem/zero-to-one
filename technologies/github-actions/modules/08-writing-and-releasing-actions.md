# Module 08: Writing and releasing actions

An action is a small program with a description in `action.yml`. This module builds one, tests it without GitHub, and shows how others can trust its versions.

## 1. Formal definition

An action is a folder with `action.yml`. This file is its public contract: the inputs, the outputs, and the part `runs`, which says how it starts.

| Type | `runs.using` | Good for | Limits |
| :-- | :-- | :-- | :-- |
| JavaScript | `node24` | fast, on all systems, uses the API | the packages must be in the repository |
| Docker | `docker` | fixed tools, any language | Linux only, slower start |
| composite | `composite` | some existing steps | no `pre` and `post`, no secrets |

## 2. The contract

This is the [action of the shop](../examples/shop/.github/actions/size-limit/action.yml):

```yaml
name: Size limit
description: Fails when a file is larger than the limit
inputs:
  path: { description: The file to measure, required: true }
  limit-bytes: { description: The largest size that is allowed, required: true }
outputs:
  bytes: { description: The size of the file }
runs:
  using: node24
  main: main.js
```

The runner passes each input as a variable of the environment: `INPUT_` and the name in upper case. Spaces become `_`, but a hyphen stays, so `limit-bytes` is `INPUT_LIMIT-BYTES`. A shell cannot read such a name as `$NAME`; JavaScript can.

`required: true` gives no error when the input is missing. The action must check it itself.

Every input is a text. `Number('')` is 0 and `Boolean('false')` is true, so convert with care.

## 3. The program

[main.js](../examples/shop/.github/actions/size-limit/main.js) has no packages. It reads the variables, writes the size into `GITHUB_OUTPUT` and the summary, and ends with code 1 and an `::error` line when the file is too large. It encodes `%` and line breaks in the message, because a line break ends the command.

Larger actions use `@actions/core` for this. Then the packages must be in the repository: the runner does **not** run `npm install`. Usually a bundler puts everything into one file in `dist/`, and a check in CI builds it again and compares. Without this check, nobody can see if `dist/` belongs to the source.

`post` runs at the end of the job, also after a failure, for example to delete a key. `pre` runs before all steps. It is not available for local actions, because the runner has no files of the repository at this time.

An API call for a result such as a comment needs a token. Take it as an input with the default `${{ github.token }}` and write into the README which permissions it needs.

## 4. Testing

There are three levels:

1. The program with variables and temporary files, in milliseconds. The [tests](../examples/size-limit.test.ts) of the shop do this.
2. The action in a workflow on your computer with `act`. The demo does this.
3. The action in a workflow of its own repository with `uses: ./`, on all systems that you promise.

An action that must fail is tested with `continue-on-error: true` and a next step that checks `steps.<id>.outcome == 'failure'`. `outcome` is the result before `continue-on-error`, and `conclusion` the one after it.

## 5. Versions

Users write `@v2` and expect corrections without a change. So the custom is: a release has the full tag `v2.3.1`, and the tag `v2` is moved to it.

This custom is comfortable and dangerous: who can move a tag can change the code in thousands of repositories. **Immutable releases** solve one half: the tag and the files of such a release can never change. You can still have a moving `v2`, as long as it is a plain tag without a release.

A breaking change is a new major version. It includes a removed input, a new default, a new required permission, and a new `runs.using` that older self-hosted runners do not have.

For the Marketplace, the repository must be public, with one `action.yml` in the root and a name that nobody else has. Inside of a company, a private repository with access for the organization is enough.

## 6. What users ask before they trust it

- Which permissions does it need, and why?
- Does it send anything to another server?
- Is `dist/` built from the source, and can I check it?
- How do I report a security problem?

Answer this in the README. "Verified creator" in the Marketplace says who the owner is and not that the code is good.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The limit that was never checked**

- **Naive assumption / failure mode:** `required: true` makes sure that the input is there.
- **Mechanism and observable signal:** a typing error `limit_bytes` gave only a warning about an unexpected input. The program read an empty text and got `NaN` as the limit, and `size > NaN` is false: always green.
- **Production practice and trade-off:** check each input at the start and fail with its name. Some lines more in each action.

**Case 2: The action without its packages**

- **Naive assumption / failure mode:** the runner installs what `package.json` names.
- **Mechanism and observable signal:** "Cannot find module '@actions/core'" in the first use from another repository. The local test had `node_modules`.
- **Production practice and trade-off:** commit a bundle in `dist/` and compare it in CI. The repository is larger and each change has a generated part.

## Expert and Niche Boundary Cases

- **A name with a hyphen — Trigger:** the shell script of a Docker action reads the input. **Observable signal:** `$INPUT_LIMIT_BYTES` is empty. **Blast radius:** each input with a hyphen. **Decision/containment rule:** use names without a hyphen. A composite action gets no such variables at all and passes `inputs` with `env:`. Proof: [`../examples/size-limit.test.ts`](../examples/size-limit.test.ts) › `"an input name keeps its hyphen, so the name with an underscore is empty"` asserts that the action refuses the empty limit.
- **A message with a line break — Trigger:** an error text contains `\n` or `%`. **Observable signal:** only the first line is in the annotation, and the rest can be read as another command. **Blast radius:** logs that show untrusted text. **Decision/containment rule:** encode `%`, `\r` and `\n` in messages. Proof: [`../examples/size-limit.test.ts`](../examples/size-limit.test.ts) › `"a file above the limit fails with an annotation"` asserts the form of the line.
- **The old runner — Trigger:** an action changes to `node24`. **Observable signal:** self-hosted runners that were not updated fail with an unknown `using`. **Blast radius:** all users with their own runners. **Decision/containment rule:** make it a major version and name the oldest runner. Proof: non-executable — it needs an old version of the runner.

## Continuity

- **Previous module:** [Module 07: Reusing workflows](07-reusing-workflows.md).
- **Next module:** [Module 09: Security](09-security.md) explains whom you can trust.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 8 of 12.
- **Owned here:** [github-actions · Module 08 §2 The contract](#2-the-contract).

## Interview Drill

<details><summary>Which three types of actions exist?</summary>

JavaScript, Docker container and composite. See [§1](#1-formal-definition).

</details>

<details><summary>What happens when a required input is missing?</summary>

Nothing by itself. The action must check it. See [§2](#2-the-contract).

</details>

<details><summary>Why is there a `dist/` folder in many actions?</summary>

The runner installs no packages, so they are bundled into the repository. See [§3](#3-the-program).

</details>

<details><summary>How do you test that an action fails?</summary>

`continue-on-error: true` and a check of `outcome`. See [§4](#4-testing).

</details>

<details><summary>What does an immutable release protect?</summary>

The tag and the files of this release can no longer change. See [§5](#5-versions).

</details>
