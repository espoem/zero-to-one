# Module 02: Steps, shells and data

A step runs a script in a shell, and small files carry its results to later steps and jobs. Most surprises come from the shell and from these files, not from YAML.

## 1. Formal definition

A step ends with an exit code. Zero means success, any other number means failure, and a failure ends the job unless a later step says otherwise.

A `run` step is a text. The runner replaces each `${{ … }}` in it, writes the result into a temporary file, and starts the shell with this file. So an expression is no variable of the shell: it is a piece of the program ([Module 09](09-security.md#3-text-that-becomes-code)).

Each step starts a new shell. `cd` and `export` end with the step.

## 2. The shell

| Setting         | Command on Linux and macOS                 | A failure inside of a pipe |
| :-------------- | :----------------------------------------- | :------------------------- |
| no `shell`      | `bash -e {0}`                              | hidden                     |
| `shell: bash`   | `bash --noprofile --norc -eo pipefail {0}` | ends the step              |
| `shell: python` | `python {0}`                               | no pipe                    |

The first two look the same and are not. With `npm test | tee log.txt` and no `shell`, the step gets the exit code of `tee`, and a red test run is green. Set the shell once for the whole workflow:

```yaml
defaults:
  run:
    shell: bash
```

The default on Windows is `pwsh`. The same line then also makes the scripts equal on all systems, with the bash of Git for Windows.

`-e` has its own gaps, as in every script: a command in an `if`, before `&&` or `||` does not end the step.

## 3. Variables

There are three kinds, and they are easy to mix:

| Kind | Written as | Replaced by | Seen by |
| :-- | :-- | :-- | :-- |
| environment variable | `$NAME` | the shell | the process |
| context `env` | `${{ env.NAME }}` | the runner, before the shell | the text of the step |
| configuration variable | `${{ vars.NAME }}` | GitHub, from the settings | each place where the context is allowed |

`env` can stand at the workflow, the job and the step, and the closest one wins. A value for a job condition cannot come from `env`, because GitHub looks at the condition before a runner exists.

## 4. Outputs, environment and summary

A step writes into files whose paths are in variables:

```yaml
- id: version
  run: |
    echo "number=$(cat VERSION)" >> "$GITHUB_OUTPUT"
    echo "NODE_ENV=test" >> "$GITHUB_ENV"
    echo "$HOME/.local/bin" >> "$GITHUB_PATH"
    echo "### Built version $(cat VERSION)" >> "$GITHUB_STEP_SUMMARY"
- run: echo "${{ steps.version.outputs.number }} $NODE_ENV"
```

The values count for **later** steps, not for the one that writes them.

A value with line breaks needs a delimiter that does not occur in it. A fixed `EOF` is wrong for text from outside, so take a random one:

```bash
end=$(openssl rand -hex 16)
{ echo "title<<$end"; printf '%s\n' "$TITLE"; echo "$end"; } >> "$GITHUB_OUTPUT"
```

To pass a value to another job, map it in `jobs.<id>.outputs` and read it with `needs.<id>.outputs`. The limits are 1 MB for each job and 50 MB for a run. A value that contains a secret is not passed at all: the log shows `Skip output … since it may contain secret`.

## 5. Messages for people

A line with a special form is a command for the runner:

```bash
echo "::error file=src/cart.js,line=12,title=Price::negative total"
echo "::group::Install"; npm ci; echo "::endgroup::"
echo "::add-mask::$TOKEN"
```

An error or a warning becomes an annotation at the line of the pull request. `add-mask` hides a value from then on, but not where it was already printed. Such commands work in each output, so untrusted text in the log can also use them. `::stop-commands::<random text>` switches them off until `::<random text>::` comes.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The test run that was always green**

- **Naive assumption / failure mode:** a step fails when its command fails.
- **Mechanism and observable signal:** `npm test | tee test.log` without `shell: bash` returns the code of `tee`. The log shows failed tests and the check is green.
- **Production practice and trade-off:** `defaults.run.shell: bash` in each workflow. Commands such as `grep -q` with an early end of the pipe can then fail for another reason, and need `|| true` where this is right.

**Case 2: The variable that came too late**

- **Naive assumption / failure mode:** `echo "V=1" >> "$GITHUB_ENV"` sets `V` at once.
- **Mechanism and observable signal:** the next line of the same script prints an empty value. The next step has it.
- **Production practice and trade-off:** use a normal shell variable inside of the step, and the file only for later steps.

## Expert and Niche Boundary Cases

- **One value becomes two outputs — Trigger:** a title with a line break is written with `echo "title=$TITLE"`. **Observable signal:** a second output appears, for example `deploy=true`. **Blast radius:** a later condition reads a value that an outsider wrote. **Decision/containment rule:** use a random delimiter for each text that you do not control. Proof: [`../examples/run-step.test.ts`](../examples/run-step.test.ts) › `"a line break in a value adds an output of its own"` asserts that the outputs are `title` and `deploy`.
- **The fixed delimiter — Trigger:** the text itself contains a line `EOF`. **Observable signal:** the value ends early and the step fails, or the rest is read as further outputs. **Blast radius:** the same as above, although a delimiter is there. **Decision/containment rule:** create the delimiter in the step. Proof: [`../examples/run-step.test.ts`](../examples/run-step.test.ts) › `"a random delimiter keeps a value with line breaks in one output"` asserts that a random one keeps the text and a fixed `EOF` is an error.
- **A hidden failure in a pipe — Trigger:** no `shell` is set. **Observable signal:** the step is green and the command before the pipe failed. **Blast radius:** each step with a pipe in the repository. **Decision/containment rule:** set `shell: bash` as the default. Proof: [`../examples/run-step.test.ts`](../examples/run-step.test.ts) › `"without shell: bash, a failure at the start of a pipe stays hidden"` asserts status 0 without it and 1 with it.

## Continuity

- **Previous module:** [Module 01: Events, workflows, jobs and runners](01-events-workflows-jobs-and-runners.md).
- **Next module:** [Module 03: Expressions and conditions](03-expressions-and-conditions.md) explains the `${{ … }}` and the `if`.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 2 of 12.
- **Owned here:** [github-actions · Module 02 §2 The shell](#2-the-shell).

## Interview Drill

<details><summary>What does `shell: bash` change on Linux, where bash is the default?</summary>

It adds `pipefail` and starts bash without its profile files. See [§2](#2-the-shell).

</details>

<details><summary>Why is `${{ env.X }}` not the same as `$X`?</summary>

The runner puts the first into the text before the shell starts; the shell reads the second as data. See [§3](#3-variables).

</details>

<details><summary>How does a value get from one job to another?</summary>

Step output, then `jobs.<id>.outputs`, then `needs.<id>.outputs`. See [§4](#4-outputs-environment-and-summary).

</details>

<details><summary>Why does a job output with a password arrive empty?</summary>

The runner drops outputs that may contain a secret. See [§4](#4-outputs-environment-and-summary).

</details>

<details><summary>How do you write a text of a user into `GITHUB_OUTPUT`?</summary>

With a block and a random delimiter. See [§4](#4-outputs-environment-and-summary).

</details>
