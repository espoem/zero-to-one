# Module 01: Desired state and idempotence

Ansible describes how a system should look and changes only what differs. It needs no agent on the managed hosts: it connects over SSH, runs a small program there and reads the answer.

## 1. Formal definition

A task calls a **module** with options. The module compares the **desired state** with the current state $s$ and applies a function $f$. The task is **idempotent** when $f(f(s)) = f(s)$: a second run changes nothing.

```mermaid
flowchart LR
    A["read the current state"] --> B{"equal to the desired state?"}
    B -->|"yes"| C["ok, changed = false"]
    B -->|"no"| D["change it"]
    D --> E["changed = true"]
```

The report `changed` is part of the contract. Handlers, the summary and the search for drift depend on it, so a wrong value causes real damage.

## 2. How a task reaches a host

The computer that runs Ansible is the **control node**. The others are **managed nodes**. For each task and host, the control node does this:

1. It fills in the variables and templates.
2. It packs the module and its options into one Python file.
3. It sends the file over the connection and starts it with the Python of the managed node.
4. It reads one JSON object from the output and removes the file.

`ansible-core` 2.22 needs Python 3.13 to 3.15 on the control node and Python 3.9 to 3.15 on a managed node. A Windows machine can be a managed node through PowerShell, but not a control node.

Two packages exist. `ansible-core` holds the engine and about 70 modules under the name `ansible.builtin`. The package `ansible` adds a large selection of collections, see [Module 07](07-roles-and-collections.md).

## 3. Ad hoc commands

A single task does not need a playbook:

```bash
ansible web -m ansible.builtin.ping
ansible web -m ansible.builtin.service -a "name=nginx state=restarted" --become
ansible-doc ansible.builtin.copy
```

`ping` here is no network ping. It checks the connection and the Python of the host. `ansible-doc` shows the documentation without a network, which is also the help you have in the Red Hat exam.

Use ad hoc commands to look at something or for one urgent action. Anything that has to be true tomorrow belongs in a playbook.

## 4. Modules before commands

`command` and `shell` cannot know what a command changes, so they always report `changed`. Three ways bring them back to the contract:

```yaml
- name: Create the database once
  ansible.builtin.command:
    cmd: initdb /srv/db
    creates: /srv/db/PG_VERSION

- name: Read the version
  ansible.builtin.command: psql --version
  changed_when: false

- name: Apply migrations
  ansible.builtin.command: ./migrate
  register: migrate
  changed_when: "'applied 0' not in migrate.stdout"
```

`command` starts the program directly. `shell` goes through `/bin/sh` and understands pipes and redirections, and with them the danger of [injection](05-templates-loops-and-conditions.md#5-quoting-and-untrusted-text).

## 5. What Ansible does not do

| Question | Answer |
| :-- | :-- |
| Does it remember what it created? | No. There is no state file. It compares with the live host on each run. |
| Does it remove what you deleted from the playbook? | No. You need a task with `state: absent`, see [Module 12](12-operation-at-scale.md#4-drift-and-removal). |
| Does it correct a host between two runs? | No. Something has to start it. |
| Is a playbook a transaction? | No. A failure leaves the finished tasks in place, see [Module 06](06-handlers-blocks-and-failures.md#4-blocks). |

Terraform creates infrastructure and keeps a state file. Ansible configures what runs on it. The two are often used together. For containers, much of this work moves into the image, and Ansible stays for the hosts, the network devices and the steps around a release.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The line that appears a hundred times**

- **Naive assumption / failure mode:** `echo "vm.swappiness=1" >> /etc/sysctl.conf` in a `shell` task does the job.
- **Mechanism and observable signal:** each run adds the line again and reports `changed`. The file grows with every nightly run.
- **Production practice and trade-off:** use `lineinfile`, or better a template of the whole file. A template also removes what somebody else added, which has to be wanted.

**Case 2: The summary that is never green**

- **Naive assumption / failure mode:** a few tasks with `changed` in each run do no harm.
- **Mechanism and observable signal:** the handlers of these tasks restart the service each night. In the summary, nobody can see a real change any more.
- **Production practice and trade-off:** a second run in the test must report `changed=0`. The extra `changed_when` and `creates` cost a line each.

## Expert and Niche Boundary Cases

- **Two rights to one line — Trigger:** `lineinfile` has a `regexp` that does not match the line that it writes. **Observable signal:** each new value adds a line, and the old one stays. A run with the same value reports `ok`. **Blast radius:** the configuration contains several values, and the program takes the first or the last. **Decision/containment rule:** the pattern has to match the old and the new form; for more than two lines, use a template. Proof: non-executable — the module accepts such a pattern without a message, and a second run with the same value changes nothing. Only a review or a run with a new value finds it.
- **A change by hand — Trigger:** somebody edited a managed file on one host. **Observable signal:** the next run reports one `changed` for this host only. **Blast radius:** the edit is lost without a question. **Decision/containment rule:** run with `--check --diff` first when hosts are edited by hand, and write the header "managed by Ansible" into the file. Proof: [`../examples/python/test_01_idempotence.py`](../examples/python/test_01_idempotence.py) › `"test_a_manual_edit_is_corrected_by_the_next_run"` asserts that exactly this host changes and gets the old content back.

## Continuity

- **Next module:** [Module 02: Inventory, groups and patterns](02-inventory-groups-and-patterns.md) says which hosts a play works on.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 1 of 13.
- **Owned here:** [ansible · Module 01 §1 Formal definition](#1-formal-definition).

## Interview Drill

<details><summary>What does idempotent mean for a task?</summary>

The second run finds the desired state and changes nothing. See [§1](#1-formal-definition).

</details>

<details><summary>Why does `command` always report a change?</summary>

It does not know what the program did. Use `creates` or `changed_when`. See [§4](#4-modules-before-commands).

</details>

<details><summary>What must be installed on a managed node?</summary>

A server for the connection, normally SSH, and Python 3.9 or newer. No agent. See [§2](#2-how-a-task-reaches-a-host).

</details>

<details><summary>You delete a task from the playbook. What happens to its file on the hosts?</summary>

It stays. Ansible has no state file and no memory. See [§5](#5-what-ansible-does-not-do).

</details>

<details><summary>What does the ping module check?</summary>

That Ansible can log in and run Python there. It sends no ICMP packet. See [§3](#3-ad-hoc-commands).

</details>
