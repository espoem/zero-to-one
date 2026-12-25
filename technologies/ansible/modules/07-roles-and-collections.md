# Module 07: Roles and collections

A role is a folder with a fixed structure that configures one thing. A collection is a package with roles, modules and plugins, and it has a version.

## 1. Formal definition

```text
roles/nginx/
├── defaults/main.yml        values that users may change
├── vars/main.yml            constants of the role
├── tasks/main.yml           the start
├── handlers/main.yml
├── templates/  files/
└── meta/
    ├── main.yml             dependencies and description
    └── argument_specs.yml   the interface
```

Ansible reads the `main.yml` of each part. A template or a file is found in the role without a path. A role under `roles:` or in `dependencies` runs only once in a play, unless its parameters differ or `allow_duplicates: true` is set. `import_role` and `include_role` run it each time.

## 2. Import and include

|  | `import_role`, `import_tasks` | `include_role`, `include_tasks` |
| :-- | :-- | :-- |
| When is the file read? | before the run | when the task is reached |
| Name of the file from a fact or loop | no | yes |
| `when` on it | copied to each task inside | decides once about the whole |
| Tags on it | copied to each task inside | only on the include itself |
| `--list-tasks`, `--start-at-task` | sees the tasks | does not see them |

Use an import for a fixed structure and an include when a fact or a loop chooses the file, for example `include_tasks: "{{ ansible_facts['os_family'] }}.yml"`.

The copied `when` has a trap. If a task inside changes the variable of the condition, the rest is skipped. With an include, the whole file runs.

## 3. The interface of a role

`meta/argument_specs.yml` describes the parameters. Ansible checks them before the first task of the role:

```yaml
argument_specs:
  main:
    short_description: Install the shop
    options:
      shop_port:
        type: int
        required: true
        description: The port on which the shop listens.
      shop_mode:
        type: str
        choices: [normal, readonly]
        default: normal
        description: How the shop starts.
```

A missing or wrong value then stops the role with one clear message, before a task of this role has changed anything. Earlier roles and tasks have run already. The `default` here is only documentation; the real one belongs in `defaults/main.yml`. Since 2.22, `no_log: true` in the specification also masks the value in the output.

## 4. Collections

The full name of a module has three parts: `namespace.collection.module`. Write it always, also for `ansible.builtin.copy`. Without it, the result depends on the search path.

```yaml
# requirements.yml
collections:
  - name: community.postgresql
    version: 4.1.0
  - name: https://git.example.com/platform/shop.git
    type: git
    version: v1.3.0
roles: []
```

```bash
ansible-galaxy collection install -r requirements.yml -p collections
```

Write exact versions. For a Git source, use the id of a commit, because a tag can move. List the dependencies too: their own ranges are open. The plugins of a collection run on the control node with your rights, next to your keys and secrets, and its modules run on all your hosts. So read what you install and keep a copy in your own server. `ansible-galaxy collection verify -r requirements.yml` compares the installed files with the server, but not those from Git.

**Then vs now:** up to Ansible 2.9, all modules came in one package. With 2.10, most moved to collections. The package `ansible` still delivers a selection of them, and `ansible-core` alone only has `ansible.builtin`.

## 5. Build an own collection

```text
collections/ansible_collections/example/shop/
├── galaxy.yml            namespace, name, version, dependencies
├── meta/runtime.yml      requires_ansible: ">=2.20"
├── roles/  playbooks/
└── plugins/
    ├── modules/  module_utils/
    └── filter/  lookup/  inventory/  callback/
```

`ansible-galaxy collection build` makes the archive and `publish` uploads it to Galaxy or an own Automation Hub. A role that needs an own module should be in a collection, because then both have one version.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The tag that ran nothing**

- **Naive assumption / failure mode:** `--tags deploy` starts all tasks of the included role.
- **Mechanism and observable signal:** the tag was on `include_role`. The include runs, and the tasks inside have no tag, so all are skipped. The exit code is 0.
- **Production practice and trade-off:** use `apply: {tags: deploy}` together with `tags`, or an import. Check with a run in a test and not with `--list-tasks`, which does not show includes.

**Case 2: The role that changed overnight**

- **Naive assumption / failure mode:** `version: main` or no version always brings the newest and best.
- **Mechanism and observable signal:** a new release of the collection renamed an option. The pipeline fails on a day when nobody changed the repository.
- **Production practice and trade-off:** exact versions and a regular update as an own change. It needs somebody who does the updates.

## Expert and Niche Boundary Cases

- **An include hides its tasks — Trigger:** you start with `--start-at-task` or list the tasks of a playbook with includes. **Observable signal:** the name is not found, or the list has only the line of the include. **Blast radius:** a repeated run after a failure starts at the wrong place. **Decision/containment rule:** use imports for structure that is known before the run. Proof: [`../examples/python/test_07_roles.py`](../examples/python/test_07_roles.py) › `"test_import_is_read_before_the_run_and_include_during_it"` asserts that the task is listed only with the import.
- **A wrong type stops early — Trigger:** a caller passes `app_port=http`. **Observable signal:** the first task of the role is the check of the arguments, and it fails. **Blast radius:** none in this role; tasks before it have run already. **Decision/containment rule:** give each shared role a specification. Proof: [`../examples/python/test_07_roles.py`](../examples/python/test_07_roles.py) › `"test_an_argument_specification_stops_a_role_with_wrong_values"` asserts that a missing and a wrong value fail and a good one passes.

## Continuity

- **Previous module:** [Module 06: Handlers, blocks and failures](06-handlers-blocks-and-failures.md).
- **Next module:** [Module 08: Strategies, batches and delegation](08-strategies-batches-and-delegation.md) decides on how many hosts the roles run at once.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 7 of 13.
- **Owned here:** [ansible · Module 07 §2 Import and include](#2-import-and-include).

## Interview Drill

<details><summary>What is the difference between import and include?</summary>

An import is read before the run and copies tags and conditions to the tasks. An include is read when it is reached. See [§2](#2-import-and-include).

</details>

<details><summary>Where does the default value of a role parameter belong?</summary>

In `defaults/main.yml`. The one in the specification is only documentation. See [§3](#3-the-interface-of-a-role).

</details>

<details><summary>Why should you write `ansible.builtin.copy` and not `copy`?</summary>

The full name does not depend on the search path. See [§4](#4-collections).

</details>

<details><summary>Two roles depend on the role `base`. How often does it run?</summary>

Once in a play, if the parameters are the same. See [§1](#1-formal-definition).

</details>

<details><summary>How do you make a collection reproducible?</summary>

Exact versions in `requirements.yml` and an own server. See [§4](#4-collections).

</details>
