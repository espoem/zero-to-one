# Module 02: Inventory, groups and patterns

The inventory is the list of the managed hosts. Groups give them roles, places and environments, and most values are attached to groups.

## 1. Formal definition

An inventory is a set of hosts, a set of groups and a relation "is a child of" between groups that must not contain a cycle. A host can be in many groups. Two groups always exist: `all`, and `ungrouped` for hosts without another group.

```yaml
all:
  children:
    web:
      hosts:
        web1.example.com:
        web2.example.com: { ansible_port: 2222 }
    db:
      hosts:
        db[1:3].example.com:
    prague:
      children: { web, db }
```

The same in the INI format uses `[web]`, `[prague:children]` and `[web:vars]`. In INI, Ansible reads values as Python literals when it can, so `5` is a number and `True` a boolean. The documentation of the plugin says that values below `:vars` stay text, but 2.22.1 converts them too. YAML shows the type in the file, so prefer it.

`ansible-inventory --graph` shows the tree, `--host web1.example.com` the values that the inventory gives one host. For variables next to the playbook, add `--playbook-dir`.

## 2. Where values live

```text
inventory/
├── hosts.yml
├── group_vars/
│   ├── all.yml
│   └── web/
│       ├── main.yml
│       └── vault.yml
└── host_vars/
    └── web1.example.com.yml
```

Ansible also reads `group_vars` and `host_vars` next to the playbook, and the file for the same group or host wins over the one next to the inventory. A `host_vars` value always wins over a `group_vars` value. Choose one place. Next to the inventory is better when each environment has its own folder.

## 3. Order of the groups

When several groups set the same name, this order decides. A later one wins:

1. `all`
2. groups by their depth: a child wins over its parent
3. on the same depth, by the alphabet: the last name wins
4. the host itself

`ansible_group_priority` changes only step 3. The default is 1, and the higher number wins. It has to stand in the inventory source itself, not in `group_vars`.

A result that depends on the alphabet surprises everybody. Give each value to groups of one kind only, for example addresses to the place and sizes to the environment.

## 4. Patterns

| Pattern              | Hosts                        |
| :------------------- | :--------------------------- |
| `web:db` or `web,db` | in one of the two or in both |
| `web:&prague`        | in both                      |
| `web:!web1`          | in `web`, without `web1`     |
| `web[0]`             | the first one                |
| `~web\d+`            | by a regular expression      |

In a shell, put the pattern in single quotes, because `!` and `&` have a meaning there. `--limit` cuts the hosts of a play further, and `--limit @file` reads them from a file.

`--list-hosts` prints the result without running anything. Make it a habit before each run with a pattern.

## 5. Dynamic inventory

A cloud changes its hosts by itself, so the list has to come from its API. An **inventory plugin** reads a YAML file, whose name must have a fixed ending, for example `prod.aws_ec2.yml`:

```yaml
plugin: amazon.aws.aws_ec2
regions: [eu-central-1]
keyed_groups:
  - key: tags.role
    prefix: role
compose:
  ansible_host: private_ip_address
```

The older way is a program that prints JSON for `--list`. With the key `_meta.hostvars`, Ansible starts it once and not once per host. Both ways work next to a static file in the same folder.

**Then vs now:** scripts such as `ec2.py` were the usual way in old versions. Plugins from collections replaced them, because they have a cache, groups from tags and the documentation in `ansible-doc`.

## 6. Sources that fail

A source that cannot be read is a warning by default, and the run continues with the hosts of the other sources. With a cloud inventory this means: the login has expired, and the play ends with success on zero hosts.

```ini
[inventory]
unparsed_is_failed = true
any_unparsed_is_failed = true
host_pattern_mismatch = error
```

Set all three in automation. They belong in the section `[inventory]`. Ansible ignores `host_pattern_mismatch` in `[defaults]` without a message.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The green run without hosts**

- **Naive assumption / failure mode:** an exit code of 0 means that the release is out.
- **Mechanism and observable signal:** the group has a typing error or the inventory was empty. Ansible writes `Could not match supplied host pattern` and ends with 0.
- **Production practice and trade-off:** make unread sources and unmatched patterns an error. For groups that may be empty, a check of the number of hosts is needed.

**Case 2: The wrong database after a rename**

- **Naive assumption / failure mode:** a new name for a group has no effect on values.
- **Mechanism and observable signal:** two groups of the same depth set `db_host`. After the rename, the alphabet chooses the other one.
- **Production practice and trade-off:** compare `ansible-inventory --list` before and after the change. It takes a minute and shows each value that moved.

## Expert and Niche Boundary Cases

- **Priority against depth — Trigger:** a group has a high `ansible_group_priority`, and a deeper group sets the same name. **Observable signal:** the value of the deeper group still wins. **Blast radius:** its hosts run with a value that the owner of the other group believes to be overruled. **Decision/containment rule:** use the priority only between groups of one depth. Proof: [`../examples/python/test_02_inventory.py`](../examples/python/test_02_inventory.py) › `"test_a_priority_does_not_win_over_a_deeper_group"` asserts that the deeper group wins although the other one has the priority 10.
- **A limit without a match — Trigger:** `--limit` names a host that is not in the inventory. **Observable signal:** Ansible ends with an error, while an unknown group in `hosts:` is only a warning. **Blast radius:** none for the limit; for `hosts:`, a release that did nothing. **Decision/containment rule:** do not take the behaviour of one as a proof for the other. Proof: [`../examples/python/test_02_inventory.py`](../examples/python/test_02_inventory.py) › `"test_a_play_for_an_unknown_group_ends_with_success"` asserts the exit code 0 together with the warning.

## Continuity

- **Previous module:** [Module 01: Desired state and idempotence](01-desired-state-and-idempotence.md).
- **Next module:** [Module 03: Configuration, plays and connections](03-configuration-plays-and-connections.md) connects to these hosts and runs plays on them.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 2 of 13.
- **Owned here:** [ansible · Module 02 §3 Order of the groups](#3-order-of-the-groups).

## Interview Drill

<details><summary>Which value wins: parent group or child group?</summary>

The child, and the host over both. See [§3](#3-order-of-the-groups).

</details>

<details><summary>Two groups of the same depth set one name. Which one wins?</summary>

The one whose name comes last in the alphabet, unless `ansible_group_priority` differs. See [§3](#3-order-of-the-groups).

</details>

<details><summary>How do you select the web servers in Prague without web1?</summary>

`web:&prague:!web1`. See [§4](#4-patterns).

</details>

<details><summary>Why is `_meta` important in an inventory script?</summary>

Without it, Ansible starts the script again for each host. See [§5](#5-dynamic-inventory).

</details>

<details><summary>How do you prevent a green run on zero hosts?</summary>

Turn unread sources and unmatched patterns into errors. See [§6](#6-sources-that-fail).

</details>
