# Module 06: Handlers, blocks and failures

A service has to restart after its configuration changed, and only then. Handlers do this. Blocks say what happens after an error.

## 1. Formal definition

A **handler** is a task that runs only when another task notifies it and reports `changed`. Ansible keeps a set of notified handlers for each host. At certain points it runs them, each at most once per point and in the order of their **definition**, not of the notification.

```mermaid
sequenceDiagram
    participant T as tasks
    participant H as notified handlers
    participant S as service
    T->>H: configuration changed, notify "Restart"
    T->>H: certificate changed, notify "Restart"
    Note over H: the set contains "Restart" once
    H->>S: restart at the end of the section
```

```yaml
tasks:
  - name: Write the configuration
    ansible.builtin.template: { src: app.j2, dest: /etc/app.conf, mode: '0644' }
    notify: Restart the shop
handlers:
  - name: Restart the shop
    ansible.builtin.service: { name: shop, state: restarted }
```

With `listen: "web changed"`, several handlers react to one message.

## 2. When handlers run

Handlers run after `pre_tasks`, after `roles` and `tasks`, and after `post_tasks`. When a later task needs the restarted service, run them earlier:

```yaml
- name: Restart now, because the health check comes next
  ansible.builtin.meta: flush_handlers
```

## 3. A lost notification

The set of notified handlers lives only in the memory of this run. When a task between the change and the end fails, the host leaves the play and its handlers do not run. The next run finds the file already correct, reports `ok` and notifies nobody. The service keeps the old configuration until somebody restarts it for another reason.

Three ways help:

- `--force-handlers` or `force_handlers: true` runs the handlers also after a failure.
- `flush_handlers` right after the change makes the window short.
- A check compares the running service with the file, for example through an address that shows the loaded version.

The last one is the only one that also survives a crash of the control node.

## 4. Blocks

```yaml
- block:
    - name: Install the new version
      ansible.builtin.include_role: { name: shop }
  rescue:
    - name: Say what failed
      ansible.builtin.debug:
        msg: "{{ ansible_failed_task.name }}: {{ ansible_failed_result.msg | default('') }}"
    - name: Go back
      ansible.builtin.include_role: { name: shop_rollback }
  always:
    - name: Remove the lock
      ansible.builtin.file: { path: /run/deploy.lock, state: absent }
```

When the `rescue` part succeeds, the host counts as good and the exit code is 0. End it with a `fail` task when the release must not continue, and set `max_fail_percentage: 0` in the play. With `fail` alone, only this host stops, and the next batch still starts unless the whole batch failed.

`rescue` does not catch an unreachable host or a syntax error. It undoes nothing by itself.

## 5. What counts as a failure

| Setting | Effect |
| :-- | :-- |
| `failed_when` | own condition, for example on the output |
| `ignore_errors: true` | shows the error and continues |
| `ignore_unreachable: true` | the same for a lost connection |
| `any_errors_fatal: true` | one failed host stops the play for all |
| `max_fail_percentage` | stops above a share, see [Module 08](08-strategies-batches-and-delegation.md#3-rolling-updates) |

A `failed_when` replaces the check of the exit code. If the code still matters, include it: `failed_when: result.rc != 0 or 'degraded' in result.stdout`.

Prefer `failed_when` to `ignore_errors`, which also hides the errors that you did not think of.

**Then vs now:** a module that returns a non-zero `rc` without the key `failed` counts as failed today. This guess is deprecated since 2.21, and 2.22 warns about it. Own modules have to say `failed` themselves.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The service with the old certificate**

- **Naive assumption / failure mode:** the playbook ran again without errors, so the new certificate is active.
- **Mechanism and observable signal:** the first run failed after the copy. The second one saw no change and did not notify. The expiry date in the browser is still the old one.
- **Production practice and trade-off:** check the certificate over the network after the run, and set `force_handlers`. A forced restart also happens after a failure in between, so `validate` has to protect the file.

**Case 2: The rollback that looked like a success**

- **Naive assumption / failure mode:** a `rescue` block makes the release safe.
- **Mechanism and observable signal:** the rescue succeeded, so the exit code is 0. The pipeline shows a green release, and the next batch gets the broken version as well.
- **Production practice and trade-off:** end the rescue with `fail`, and set `max_fail_percentage: 0`. The pipeline is then red although all hosts work, which is the right signal.

## Expert and Niche Boundary Cases

- **The change without a restart — Trigger:** a task fails between a changed file and the handler. **Observable signal:** the next run reports `changed=0` and no restart. **Blast radius:** the host runs with the old configuration until an unplanned restart, often at the worst time. **Decision/containment rule:** compare the loaded version with the file, and do not trust a green second run. Proof: [`../examples/python/test_06_handlers.py`](../examples/python/test_06_handlers.py) › `"test_a_failure_between_change_and_handler_loses_the_restart"` asserts that the second run changes nothing and the restart never happened.
- **A healthy exit code with a bad answer — Trigger:** a program reports its problem only in the text. **Observable signal:** the task is `ok`. **Blast radius:** the following tasks work on a degraded system. **Decision/containment rule:** write a `failed_when` for each command whose exit code does not tell everything. Proof: [`../examples/python/test_06_handlers.py`](../examples/python/test_06_handlers.py) › `"test_failed_when_decides_by_the_output"` asserts that the run fails although the command returned 0.

## Continuity

- **Previous module:** [Module 05: Templates, loops and conditions](05-templates-loops-and-conditions.md).
- **Next module:** [Module 07: Roles and collections](07-roles-and-collections.md) puts tasks, handlers and defaults into reusable parts.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 6 of 13.
- **Owned here:** [ansible · Module 06 §3 A lost notification](#3-a-lost-notification).

## Interview Drill

<details><summary>Five tasks notify the same handler. How often does it run?</summary>

Once, at the end of the section. See [§1](#1-formal-definition).

</details>

<details><summary>In which order do two notified handlers run?</summary>

In the order of their definition. See [§1](#1-formal-definition).

</details>

<details><summary>A run failed after the file was changed. Why does the next run not restart the service?</summary>

The file is already correct, so nothing notifies. The first notification was only in memory. See [§3](#3-a-lost-notification).

</details>

<details><summary>What is the exit code after a successful rescue?</summary>

0. Add a `fail` task and `max_fail_percentage: 0` when the release has to stop. See [§4](#4-blocks).

</details>

<details><summary>Why is `failed_when` better than `ignore_errors`?</summary>

It names the expected case and lets other errors through. See [§5](#5-what-counts-as-a-failure).

</details>
