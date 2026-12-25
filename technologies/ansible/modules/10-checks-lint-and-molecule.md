# Module 10: Checks, lint and Molecule

An error in a playbook costs little at the desk and much on a hundred hosts. Several cheap checks find different errors. None of them replaces the others.

## 1. Formal definition

| Check | Runs tasks? | Finds |
| :-- | :-- | :-- |
| `--syntax-check` | no | wrong YAML, unknown keywords, missing imported files |
| `ansible-lint` | no | bad habits, deprecated syntax, missing `changed_when` |
| `--check --diff` | only reads, except tasks with `check_mode: false` and lookups | what would change on the real hosts |
| Molecule | on a test host | whether the role works, is idempotent and gives the wanted result |

```mermaid
flowchart LR
    A["syntax check"] --> B["lint"] --> C["Molecule"] --> D["check mode against production"] --> E["first batch"]
```

The first ones take seconds and need no host, so they run on each commit.

## 2. Syntax check

`ansible-playbook --syntax-check site.yml` reads the playbook and all imports. It does not look into includes, and it does not know the options of the modules: a misspelled option fails only when the task runs, or in the linter.

## 3. The linter

`ansible-lint` has profiles that build on each other: `min`, `basic`, `moderate`, `safety`, `shared`, `production`. Begin with `basic` in an old repository and go up.

```yaml
# .ansible-lint
profile: production
exclude_paths: [collections/]
```

Rules worth knowing: `no-changed-when` (a command without a statement about changes), `fqcn` (short module names), `risky-file-permissions` (a file without a mode), `no-handler` (a restart with `when: result.changed` in place of a handler), `var-naming` (a role variable without the name of the role).

Switch a rule off for one line with `# noqa: rule-name`, not in the whole project, and write the reason in a comment above it.

## 4. Check mode

With `--check`, modules compare and report but do not write. `--diff` shows the difference of files.

`command` and `shell` cannot predict anything, so they are skipped. With `creates` or `removes`, they report whether they would run. A later task that reads their result then fails. For a command that only reads, set `check_mode: false`, and it runs also in the trial:

```yaml
- name: Read the installed version
  ansible.builtin.command: shop --version
  register: shop_installed
  changed_when: false
  check_mode: false
```

The trial cannot see effects of earlier tasks: when the package is not installed, a task that starts its service fails in the trial. Such roles need `when: not (ansible_check_mode and package is changed)` in a few places, with the registered result of the installation. A plain `not ansible_check_mode` would also hide a stopped service on a finished host.

## 5. Molecule

Molecule runs a role on a test host through a fixed sequence:

1. `create` starts the host, and `prepare` installs what the test needs
2. `converge` runs the role
3. `idempotence` runs it again and fails when a task reports a change
4. `verify` runs a playbook with assertions
5. `destroy` removes the host

The [scenario of this track](../examples/python/molecule_demo/roles/settings/molecule/default/molecule.yml) uses the control node as the host and runs with `npm run test:molecule`. For roles with packages and services, use a container or a virtual machine. A container without `systemd` cannot test a service.

In `verify`, ask the system from outside: does the port answer, does the file contain the value? A check of the same module with the same options proves nothing.

**Then vs now:** Molecule used to have a driver for each platform. Today the `default` driver leaves creating and removing to your own playbooks, and `verify` is a playbook too instead of a test in Python.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The role that only worked once**

- **Naive assumption / failure mode:** the test runs the role and it is green.
- **Mechanism and observable signal:** the second run in production changes a file again, because the role writes a random value.
- **Production practice and trade-off:** the idempotence step belongs into each test. Roles with a real one-time step need a marker, such as `creates`.

**Case 2: The trial that proved nothing**

- **Naive assumption / failure mode:** `--check` was green, so the release cannot fail.
- **Mechanism and observable signal:** the important step was a `command`. It was skipped, and its counter is `skipped` in the summary.
- **Production practice and trade-off:** read the skipped tasks of a trial, and test the role for real in Molecule. The trial then only answers what will change on these hosts.

## Expert and Niche Boundary Cases

- **A misspelled option — Trigger:** a task has `contents` instead of `content`. **Observable signal:** the syntax check is green, and the task fails on the host with `Unsupported parameters`. **Blast radius:** the tasks before it are already done. **Decision/containment rule:** run the linter, which knows the options of the modules. Proof: [`../examples/python/test_10_quality.py`](../examples/python/test_10_quality.py) › `"test_a_syntax_check_does_not_find_a_misspelled_option"` asserts the green check and the failed run.
- **A trial breaks on a skipped command — Trigger:** a task uses the output of a command. **Observable signal:** in check mode, the task fails with an undefined value. **Blast radius:** the trial is useless for all following tasks. **Decision/containment rule:** `check_mode: false` for commands that only read. Proof: [`../examples/python/test_10_quality.py`](../examples/python/test_10_quality.py) › `"test_check_mode_fails_when_a_task_needs_the_result_of_a_skipped_one"` asserts the failure and the fixed version.

## Continuity

- **Previous module:** [Module 09: Secrets and Vault](09-secrets-and-vault.md).
- **Next module:** [Module 11: Own modules and plugins](11-own-modules-and-plugins.md) shows what to do when no module fits.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 10 of 13.
- **Owned here:** [ansible · Module 10 §5 Molecule](#5-molecule).

## Interview Drill

<details><summary>What does `--syntax-check` not find?</summary>

Wrong options of modules and errors in included files. See [§2](#2-syntax-check).

</details>

<details><summary>Why is a command skipped in check mode?</summary>

Ansible cannot know what it would change, unless the task has `creates` or `removes`. See [§4](#4-check-mode).

</details>

<details><summary>Which step of Molecule finds a task that always changes something?</summary>

`idempotence`. See [§5](#5-molecule).

</details>

<details><summary>What should `verify` check?</summary>

The result from outside, not the same options with the same module. See [§5](#5-molecule).

</details>

<details><summary>In what order do you introduce the linter into an old repository?</summary>

A low profile first, then a higher one step by step. See [§3](#3-the-linter).

</details>
