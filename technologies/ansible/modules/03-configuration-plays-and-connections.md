# Module 03: Configuration, plays and connections

A playbook is a list of plays. A play connects hosts with tasks. The configuration decides how Ansible logs in, how many hosts it handles at once and which files it reads.

## 1. Formal definition

A **play** maps a pattern of hosts to an ordered list of tasks. Its parts always run in this order, whatever the order in the file:

```mermaid
flowchart LR
    A["gather facts"] --> B["pre_tasks"] --> C["roles"] --> D["tasks"] --> E["post_tasks"]
```

After `pre_tasks`, after `roles` with `tasks`, and after `post_tasks`, the notified handlers run.

```yaml
- name: Configure the web servers
  hosts: web
  become: true
  tasks:
    - name: Install nginx
      ansible.builtin.package:
        name: nginx
        state: present
```

With the default strategy, a task runs on all hosts of the play before the next task starts. A host that fails leaves the play and also the later plays of the run.

## 2. One configuration file

Ansible looks for a file in this order and uses only the first one. It does not merge them:

1. the path in `ANSIBLE_CONFIG`
2. `ansible.cfg` in the current folder
3. `~/.ansible.cfg`
4. `/etc/ansible/ansible.cfg`

An environment variable wins over the file. Ansible ignores an `ansible.cfg` in a folder that everybody can write to, because a stranger could place it there.

```bash
ansible-config dump --only-changed -t all
ansible-config init --disabled > ansible.cfg
```

The first command shows each changed value and where it comes from. The second writes a file with all settings as comments. Since 2.22, `ansible-config` looks at the settings of all plugins by default, not only at the base.

## 3. Connections

| Plugin | Use |
| :-- | :-- |
| `ssh` | default, uses the OpenSSH program of the control node |
| `local` | runs on the control node itself |
| `winrm`, `psrp` | Windows |
| `community.docker.docker`, `containers.podman.podman` | into a running container, from collections |

Because `ssh` uses the real OpenSSH, your `~/.ssh/config` with jump hosts applies.

Host keys are checked by default. Do not turn the check off for all hosts, because then Ansible also talks to a machine that only pretends to be yours. Distribute the keys with `known_hosts`, or sign them with a certificate authority.

**Then vs now:** `ansible-core` no longer contains the `paramiko` connection, and the value `smart` for the transport is gone since 2.20. Old configurations with `transport = smart` have to lose this line.

## 4. Rights with become

Log in with a normal account and raise the rights only where a task needs them:

```yaml
- name: Restart the service
  ansible.builtin.service:
    name: shop
    state: restarted
  become: true

- name: Read the tables as the owner
  ansible.builtin.command: psql -c '\dt'
  become: true
  become_user: postgres
  changed_when: false
```

`become: true` means "through sudo as root", unless `become_method` or `become_user` say something else. For an account without a password for sudo, limit where it can log in from. A sudo rule that allows only certain commands does not work, because Ansible starts Python with a file whose name changes each time.

Changing from one normal user to another normal user is harder: the second one cannot read the temporary file of the first. Ansible uses access control lists (package `acl`) for this. Without them it stops, and that is better than a file that everybody can read.

## 5. Exit codes

| Code | Meaning                                                               |
| :--- | :-------------------------------------------------------------------- |
| 0    | no failure, also when `hosts:` matched no host                        |
| 1    | general error, for example a missing playbook                         |
| 2    | at least one host failed, or a wrong option                           |
| 4    | at least one host was unreachable, or the playbook has a wrong syntax |

A missing inventory is only a warning, see [Module 02](02-inventory-groups-and-patterns.md#6-sources-that-fail).

Failed and unreachable are different states. A `rescue` block does not catch an unreachable host.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The configuration that was ignored**

- **Naive assumption / failure mode:** settings from `/etc/ansible/ansible.cfg` stay valid next to the file of the project.
- **Mechanism and observable signal:** the first file wins and the rest is not read. After somebody adds a small `ansible.cfg` to the project, the number of forks falls back to 5.
- **Production practice and trade-off:** keep one complete file in the repository, and print `ansible-config dump --only-changed` at the start of each pipeline.

**Case 2: The check that was turned off for speed**

- **Naive assumption / failure mode:** `host_key_checking = false` only avoids a question at the first login.
- **Mechanism and observable signal:** the control node sends the sudo password and secrets to any machine that answers at the address.
- **Production practice and trade-off:** fill `known_hosts` when a machine is created. This needs a step in the process that creates machines.

## Expert and Niche Boundary Cases

- **A variable wins over an option — Trigger:** an inventory sets `ansible_connection` or `ansible_user`, and you start with `--connection` or `--user`. **Observable signal:** the option has no effect and there is no message. **Blast radius:** a test that should use another account runs with the normal one. **Decision/containment rule:** override with `-e ansible_user=…`, which wins over everything. Proof: [`../examples/python/test_03_configuration.py`](../examples/python/test_03_configuration.py) › `"test_a_connection_variable_wins_over_the_command_line_option"` asserts that the run with `--connection ssh` still uses the local connection of the inventory.
- **Unreachable and failed — Trigger:** one host does not answer. **Observable signal:** exit code 4 and the counter `unreachable`, not `failed`. **Blast radius:** scripts that only look for code 2 take the run for good. **Decision/containment rule:** treat each code except 0 as an error, and count unreachable hosts separately. Proof: [`../examples/python/test_03_configuration.py`](../examples/python/test_03_configuration.py) › `"test_an_unreachable_host_has_its_own_exit_code"` asserts the code 4 and the counter.

## Continuity

- **Previous module:** [Module 02: Inventory, groups and patterns](02-inventory-groups-and-patterns.md).
- **Next module:** [Module 04: Variables, facts and precedence](04-variables-facts-and-precedence.md) gives the tasks different values for different hosts.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 3 of 13.
- **Owned here:** [ansible · Module 03 §2 One configuration file](#2-one-configuration-file).

## Interview Drill

<details><summary>In which order do roles, tasks and pre_tasks run?</summary>

`pre_tasks`, `roles`, `tasks`, `post_tasks`, whatever the order in the file. See [§1](#1-formal-definition).

</details>

<details><summary>Two configuration files exist. Which settings apply?</summary>

Only those of the first file that was found. See [§2](#2-one-configuration-file).

</details>

<details><summary>Why can you not limit sudo to certain commands for Ansible?</summary>

Each task starts Python with a new temporary file. See [§4](#4-rights-with-become).

</details>

<details><summary>What does exit code 4 mean?</summary>

A host was unreachable. See [§5](#5-exit-codes).

</details>

<details><summary>How do you find out where a setting comes from?</summary>

`ansible-config dump --only-changed`. See [§2](#2-one-configuration-file).

</details>
