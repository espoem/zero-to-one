# Module 12: Operation at scale

A playbook on one laptop is a tool. For a team it becomes a service: the same versions for everybody, a log of the runs, fast enough for many hosts.

## 1. Formal definition

The time of a run is roughly

$$T \approx \sum_{i=1}^{n} \left\lceil \frac{h}{f} \right\rceil (c + w_i)$$

for $n$ tasks, $h$ hosts, $f$ forks, the cost $c$ of one module start and the work $w_i$. With small tasks, $c$ dominates: several round trips over SSH and the start of Python. So the ways to a faster run are fewer tasks, more forks and a smaller $c$.

## 2. Less waiting

Measure first: `callbacks_enabled = ansible.posix.profile_tasks` shows the time of each task.

| Step | Effect | Condition |
| :-- | :-- | :-- |
| `pipelining = true` | no temporary file, fewer round trips | sudo must not require a terminal (`requiretty`) |
| `forks = 50` | more hosts at once | memory on the control node |
| SSH `ControlPersist` | one login for many tasks | default is 60 s already |
| `gather_facts: false` or a cache | saves the first task | the playbook needs no fresh facts |
| list instead of a loop | one start in place of many | the module accepts a list |

A fact cache (`fact_caching = ansible.builtin.jsonfile`) keeps the facts between runs, by default for 24 hours. A play can then use facts of hosts that it does not touch, and they can be a day old.

## 3. Execution environments

A laptop, a pipeline and a server have different versions of Ansible, Python and collections. An **execution environment** is a container image with all of them. `ansible-builder` makes it from a description:

```yaml
version: 3
images:
  base_image: { name: registry.example.com/ee-minimal:2.22 }
dependencies:
  galaxy: requirements.yml
  python: requirements.txt
```

`ansible-navigator run site.yml --mode stdout` starts the playbook in this image. The configuration, the inventory and the SSH agent come from outside.

**Red Hat Ansible Automation Platform** builds on it: a web interface and an API for runs, rights per team, stored credentials that users can use but not read, schedules, and workflows with approvals. Its open source base is AWX. Event-Driven Ansible starts a playbook when a rule matches an event, for example an alert.

## 4. Drift and removal

Nothing corrects a host between two runs. Two ways help:

- A scheduled run with `--check` reports differences and changes nothing. The exit code is 0 also when it finds some, so read the summary.
- A scheduled normal run corrects them. This is right only if a surprise restart at night is acceptable.

Removing a task leaves its result on the hosts. Do it in two steps: first a task with `state: absent` that runs everywhere, later delete this task. Hosts that are replaced instead of changed do not have this problem.

`ansible-pull` turns the direction around: each host fetches the repository and runs it on itself. This works for thousands of hosts and through firewalls, but there is no common summary, and each host can read the whole repository.

## 5. Version history

| Version | Date | Important for practice |
| :-- | :-- | :-- |
| 2.10 | 2020 | modules move to collections |
| 2.19 | July 2025 | new template engine: conditions must be boolean, only trusted text is a template |
| 2.20 | November 2025 | Python 3.12 on the control node, top-level facts deprecated |
| 2.21 | May 2026 | guessing a failure from `rc` deprecated |
| 2.22 | November 2026 | secrets masked in the output, Python 3.13 on the control node, `six` warns |

A new version comes each May and November, and each one gets fixes for about 18 months. Update once a year at least. Read the porting guide, run the linter with the new version, then the Molecule tests, then `--check` against real hosts.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: It works on my laptop**

- **Naive assumption / failure mode:** the version of the collections does not matter much.
- **Mechanism and observable signal:** the pipeline had a newer collection with another default. The same commit gave different files on the hosts, depending on who started it.
- **Production practice and trade-off:** one image for all, built in the pipeline and named by its version. Somebody has to rebuild it for security fixes.

**Case 2: The forgotten administrator**

- **Naive assumption / failure mode:** an account was removed from the list of users, so it is gone.
- **Mechanism and observable signal:** the loop only creates the accounts in the list. The old one still exists on each host.
- **Production practice and trade-off:** keep a list of removed users with `state: absent`, or compare the existing accounts with the list. The second way needs care with accounts of the system.

## Expert and Niche Boundary Cases

- **Drift without an alarm — Trigger:** a nightly `--check` run finds a changed host. **Observable signal:** `changed=1` in the summary and the exit code 0. **Blast radius:** an alarm that looks at the code never fires. **Decision/containment rule:** read the numbers of the summary, for example with a callback. Proof: [`../examples/python/test_12_operation.py`](../examples/python/test_12_operation.py) › `"test_a_scheduled_check_run_finds_drift"` asserts the code 0 and the change on exactly one host.
- **A deleted task — Trigger:** a task is removed from the playbook. **Observable signal:** its file is still on the host and still active, for example in `conf.d`. **Blast radius:** hosts of different age behave differently. **Decision/containment rule:** first `state: absent`, then delete the task. Proof: [`../examples/python/test_12_operation.py`](../examples/python/test_12_operation.py) › `"test_a_removed_task_does_not_remove_its_result"` asserts that the file stays until a task removes it.

## Continuity

- **Previous module:** [Module 11: Own modules and plugins](11-own-modules-and-plugins.md).
- **Next module:** [Module 13: Linux administration and the EX294 exam](13-linux-administration-and-ex294.md) applies all of this to the daily work on Linux hosts.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 12 of 13.
- **Owned here:** [ansible · Module 12 §3 Execution environments](#3-execution-environments).

## Interview Drill

<details><summary>A run over 200 hosts is slow. What do you do first?</summary>

Measure the time of the tasks, then more forks, pipelining and fewer facts. See [§2](#2-less-waiting).

</details>

<details><summary>What is an execution environment?</summary>

A container image with Ansible, Python and the collections in fixed versions. See [§3](#3-execution-environments).

</details>

<details><summary>How do you find drift without changing anything?</summary>

A scheduled run with `--check`, and an evaluation of the summary. See [§4](#4-drift-and-removal).

</details>

<details><summary>When does `ansible-pull` make sense?</summary>

For very many hosts or hosts that cannot be reached from outside. See [§4](#4-drift-and-removal).

</details>

<details><summary>What changed with 2.19 for old playbooks?</summary>

Conditions must be boolean, and only trusted text is a template. See [§5](#5-version-history).

</details>
