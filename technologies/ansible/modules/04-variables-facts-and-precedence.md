# Module 04: Variables, facts and precedence

The same playbook works on a laptop and in production because the values differ. Ansible has 22 places for a value, and most errors with variables come from using too many of them.

## 1. Formal definition

Each source of variables has a rank. For a name, the source with the highest rank decides, and the value is replaced as a whole. Dictionaries are not merged.

The complete list in the [documentation](https://docs.ansible.com/projects/ansible/latest/playbook_guide/playbooks_variables.html) has 22 steps. These are the ones to know, from weak to strong:

```mermaid
flowchart TD
    A["role defaults"] --> B["inventory: groups"] --> C["inventory: host"] --> D["host facts and cached set_fact"] --> E["vars of the play"] --> F["vars of the role"] --> G["vars of the block and the task"] --> H["include_vars"] --> K["set_fact, registered results"] --> I["parameters of a role or an include"] --> J["extra variables: -e"]
```

Two results matter most: a value in `defaults/` of a role is made to be replaced, a value in `vars/` of a role is not. And `-e` always wins.

## 2. A rule that is easy to keep

| Value                               | Place               |
| :---------------------------------- | :------------------ |
| sensible default of a role          | `defaults/main.yml` |
| constant that the role needs inside | `vars/main.yml`     |
| differs per environment or place    | `group_vars`        |
| belongs to one machine              | `host_vars`         |
| only for this run                   | `-e`                |

Write the name of the role in front: `nginx_port`, not `port`. All roles of a play share one space of names.

To find out which value the inventory gives a host, ask Ansible: `ansible web1 -m ansible.builtin.debug -a "var=nginx_port"`. This command knows no play and no role. For their values, add a `debug` task to the play.

## 3. Facts

Facts are values that Ansible reads from the host: system, addresses, memory, disks. Read them through `ansible_facts`:

```yaml
- name: Show the memory
  ansible.builtin.debug:
    msg: "{{ ansible_facts['memtotal_mb'] }} MB on {{ ansible_facts['distribution'] }}"
```

Gathering costs a second or more for each host. Turn it off with `gather_facts: false` when no fact is used, or read a part, for example with `gather_subset: ['!all', '!min', network]`. Without the two exclusions, Ansible also reads the basic facts.

A program or a file in `/etc/ansible/facts.d/*.fact` adds own facts below `ansible_facts['ansible_local']`.

**Then vs now:** facts are also available as top-level names such as `ansible_distribution`. This way is deprecated since 2.20, and the default changes in 2.24. Write `ansible_facts['distribution']` in new code.

## 4. Magic variables

| Name                 | Content                           |
| :------------------- | :-------------------------------- |
| `inventory_hostname` | the name in the inventory         |
| `ansible_host`       | the address for the connection    |
| `groups['web']`      | the names of the hosts in a group |
| `hostvars['web1']`   | the variables of another host     |
| `ansible_play_batch` | the hosts of the current batch    |
| `ansible_check_mode` | whether this is a trial run       |

`hostvars` contains the facts of another host only when this run has gathered them or a cache has them. A play with `--limit web1` that builds a load balancer from the facts of all web servers therefore fails or, with a `default`, writes a too short list.

## 5. Types and time

Templates are evaluated late: at the moment of use, for the current host. A variable can use another one that is defined later. `set_fact` computes the value at once and keeps it for the host until the end of the run.

`-e flag=false` passes the text `"false"`. The JSON form keeps the type:

```bash
ansible-playbook site.yml -e '{"debug_mode": false, "replicas": 3}'
```

**Then vs now:** until 2.18, `when: flag` accepted any text and took a non-empty text for true, so the text `"false"` was true. Since 2.19, a condition must give a boolean, or the task fails. For values from outside write `when: flag | bool`.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The merged dictionary that was not merged**

- **Naive assumption / failure mode:** `group_vars` sets `app: {port: 80, workers: 4}`, and `host_vars` changes only `app: {port: 81}`.
- **Mechanism and observable signal:** the whole dictionary is replaced. The template fails because `app.workers` is undefined.
- **Production practice and trade-off:** use flat names such as `app_port`. The setting `hash_behaviour = merge` changes the meaning of foreign roles as well, so do not use it; the filter `combine` merges where you want it.

**Case 2: The value that nobody could change**

- **Naive assumption / failure mode:** a role puts its port into `vars/main.yml`, and the team sets it in `group_vars`.
- **Mechanism and observable signal:** the port does not change and there is no message, because the variables of a role win over the inventory.
- **Production practice and trade-off:** a value for users belongs in `defaults/`. Describe it in the argument specification, see [Module 07](07-roles-and-collections.md#3-the-interface-of-a-role).

## Expert and Niche Boundary Cases

- **Extra variable against rollback — Trigger:** a release gets `-e app_version=3.0`, and the `rescue` block calls the role with the old version in `vars`. **Observable signal:** the rollback runs without an error and installs 3.0 again. **Blast radius:** the broken version stays on the host, and the log speaks of a rollback. **Decision/containment rule:** pass the outer value under another name and map it to the parameter of the role in both places. Proof: [`../examples/python/test_08_execution.py`](../examples/python/test_08_execution.py) › `"test_a_rollback_cannot_replace_a_version_that_came_as_an_extra_variable"` asserts that the role still gets the new version, and the old one after the rename.
- **Text instead of a boolean — Trigger:** a pipeline passes `-e flag=false`. **Observable signal:** `Conditional result … must be a boolean`, or with `not flag` in a template a wrong text. **Blast radius:** each task that uses the flag. **Decision/containment rule:** pass JSON, as in `-e '{"flag": false}'`, or write `flag | bool`. A type in the argument specification does not help: it accepts the text `false` and does not convert it. Proof: [`../examples/python/test_04_variables.py`](../examples/python/test_04_variables.py) › `"test_a_condition_must_be_a_boolean"` asserts that the run fails with a message about the boolean.

## Continuity

- **Previous module:** [Module 03: Configuration, plays and connections](03-configuration-plays-and-connections.md).
- **Next module:** [Module 05: Templates, loops and conditions](05-templates-loops-and-conditions.md) turns these values into files.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 4 of 13.
- **Owned here:** [ansible · Module 04 §1 Formal definition](#1-formal-definition).

## Interview Drill

<details><summary>What is the difference between defaults and vars of a role?</summary>

Defaults are the weakest source and made to be replaced. The vars win over the inventory. See [§1](#1-formal-definition).

</details>

<details><summary>What wins over everything?</summary>

Extra variables with `-e`. That also makes them dangerous for a rollback. See [§1](#1-formal-definition).

</details>

<details><summary>A host sets one key of a dictionary. What happens to the other keys?</summary>

They are gone, because the value is replaced as a whole. See [§1](#1-formal-definition).

</details>

<details><summary>Why does `-e flag=false` fail in a condition?</summary>

The value is the text "false". Use JSON or `| bool`. See [§5](#5-types-and-time).

</details>

<details><summary>Why is a fact of another host sometimes undefined?</summary>

The run gathered no facts there, for example because of `--limit`. See [§4](#4-magic-variables).

</details>
