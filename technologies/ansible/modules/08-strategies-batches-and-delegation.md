# Module 08: Strategies, batches and delegation

Speed and safety pull in opposite directions. More hosts at once finish sooner, and a bad version then reaches more of them.

## 1. Formal definition

A **strategy** gives the order of pairs (task, host). Let the tasks be $t_1 \dots t_n$.

| Strategy | Order |
| :-- | :-- |
| `linear` (default) | $t_{i+1}$ starts on any host only after $t_i$ has ended on all |
| `free` | each host goes through its tasks as fast as it can |
| `host_pinned` | like `free`, but works on at most `forks` hosts and starts a new one only when another one has finished completely |

`forks` (default 5) is the largest number of hosts that work at the same time. `serial` splits the hosts of a play into batches, and the whole play runs for one batch after the other. `throttle` limits a single task.

With 100 hosts, 5 forks and a task of 2 seconds, one task takes about 40 seconds. With 50 forks it takes 4, if the control node has the memory and the target of the task, such as a package server, can carry it.

## 2. Batches

`serial` accepts a number, a share or a list. The last entry repeats:

```yaml
serial: [1, '10%', '50%']
```

One host is the trial, then the batches grow. A share is rounded down, but a batch has at least one host.

## 3. Rolling updates

A batch ends the play when more than `max_fail_percentage` of **its** hosts failed, or when all of them failed. The share has to be exceeded: with 2 hosts and a limit of 50, one failure is allowed. Failures of earlier batches do not count.

<!-- algorithm: ROLLING_UPDATE lib=../examples/lib/rolling-update.ts#RollingUpdate -->

```text
ROLLING_UPDATE(hosts, sizes, limit, bad)
1  start = 1; k = 1; updated = empty list
2  while start <= length(hosts)
3      // invariant: hosts[1 .. start-1] are updated, and none of their batches exceeded the limit
4      size = sizes[min(k, length(sizes))]
5      if size is a share: size = max(1, floor(size * length(hosts)))
6      batch = hosts[start .. min(start + size - 1, length(hosts))]
7      append batch to updated
8      failed = number of hosts of batch that are in bad
9      if failed == length(batch) or failed * 100 > limit * length(batch)
10         return updated
11     start = start + length(batch); k = k + 1
12 return updated
```

**Optimizations:** growing batches reduce the number of rounds from $n$ to about $\log n$ and keep the first risk at one host; the price is a larger risk in the last batches. Line 9 compares whole numbers and not shares, which avoids rounding errors and costs nothing.

Implementations: [TypeScript](../examples/lib/rolling-update.ts), [Python](../examples/python/lib/rolling_update.py), [Scala](../examples/scala/lib/RollingUpdate.scala). A [test](../examples/python/test_rolling_update.py) compares the Python one with real playbooks.

A complete release takes a host out of the load balancer, waits for its open requests, installs, checks the health and puts the host back. The [demo](../examples/python/demo/README.md) does this while a client sends requests.

`max_fail_percentage` works only with the strategy `linear`. With `free`, Ansible warns and ignores it.

## 4. Delegation

`delegate_to` runs a task on another host but with the variables of the current one. Only the values for the connection, such as `ansible_host` and `ansible_user`, come from the target:

```yaml
- name: Take this host out of the load balancer
  ansible.builtin.command: 'lbctl disable {{ inventory_hostname }}'
  delegate_to: lb1.example.com
  changed_when: true
```

`run_once: true` runs a task on the first host of the **batch** and gives the result to all hosts of the batch. With `serial`, a database migration therefore runs once for each batch. Put it into an own play before the update.

Many hosts that delegate to the same target change it at the same time. Two of them that edit one file with `lineinfile` lose a line now and then. `throttle: 1` makes them wait.

## 5. Long tasks

```yaml
- name: Start the backup
  ansible.builtin.command: /usr/local/bin/backup
  async: 3600
  poll: 0
  register: backup

- name: Wait for the end
  ansible.builtin.async_status:
    jid: '{{ backup.ansible_job_id }}'
  register: backup_state
  until: backup_state.finished
  retries: 120
  delay: 30
```

With `poll: 0`, the task runs in the background and the connection closes. With a `poll` above 0, Ansible waits but does not lose the task when the SSH connection has a time limit. After `async` seconds the task is stopped.

`until` with `retries` and `delay` repeats a task until a condition holds. Use it for health checks instead of a fixed pause.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The migration that ran five times**

- **Naive assumption / failure mode:** `run_once` means once per release.
- **Mechanism and observable signal:** the play had `serial: 2` and ten hosts. The migration started once in each of the five batches. The second start failed on an existing table.
- **Production practice and trade-off:** put the migration into an own play without `serial`, and make it safe to repeat. The schema then has to work with the old version of the program too, because the hosts change later.

**Case 2: All servers without the service**

- **Naive assumption / failure mode:** a playbook that worked for one host also works for all.
- **Mechanism and observable signal:** without `serial`, the default strategy restarts the service on all hosts in the same task. The load balancer has no target for some seconds.
- **Production practice and trade-off:** `serial` with a health check. The release takes longer, in return an error reaches only the first batch.

## Expert and Niche Boundary Cases

- **The limit is reached, not exceeded — Trigger:** two hosts in a batch, one fails, and the limit is 50. **Observable signal:** the update continues. **Blast radius:** the next batches also lose half of their hosts, until the capacity is not enough. **Decision/containment rule:** use 0 when no host may fail, and 49 when you mean "less than half". The value is the same for all batches of a play; for a stricter start, use an own play. Proof: [`../examples/python/test_08_execution.py`](../examples/python/test_08_execution.py) › `"test_a_failure_limit_must_be_exceeded_and_not_only_reached"` asserts that all four hosts are updated.
- **The delegated task sees foreign facts — Trigger:** a task is delegated and uses `ansible_facts`. **Observable signal:** the values belong to the original host and not to the target. **Blast radius:** a path or a package name that is wrong on the target. **Decision/containment rule:** read the values with `hostvars[target]`, and gather them before with `delegate_facts: true`. Proof: [`../examples/python/test_08_execution.py`](../examples/python/test_08_execution.py) › `"test_a_delegated_task_keeps_the_variables_of_its_host"` asserts that `inventory_hostname` is the original host although another one did the work.

## Continuity

- **Previous module:** [Module 07: Roles and collections](07-roles-and-collections.md).
- **Next module:** [Module 09: Secrets and Vault](09-secrets-and-vault.md) keeps the passwords of these tasks out of files and logs.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 8 of 13.
- **Owned here:** [ansible · Module 08 §3 Rolling updates](#3-rolling-updates).

## Interview Drill

<details><summary>What is the difference between forks and serial?</summary>

`forks` limits how many hosts work at the same time. `serial` sends the whole play through one batch after the other. See [§1](#1-formal-definition).

</details>

<details><summary>A batch of 4 hosts has a limit of 25 percent and one failure. Does the update stop?</summary>

No, the share has to be exceeded. See [§3](#3-rolling-updates).

</details>

<details><summary>Which variables does a delegated task use?</summary>

Those of the current host, not of the target. The values for the connection are the exception. See [§4](#4-delegation).

</details>

<details><summary>Why does a task with `run_once` run several times?</summary>

It runs once per batch. See [§4](#4-delegation).

</details>

<details><summary>How do you run a task that takes longer than an SSH session may last?</summary>

With `async`, and `async_status` for the result. See [§5](#5-long-tasks).

</details>
