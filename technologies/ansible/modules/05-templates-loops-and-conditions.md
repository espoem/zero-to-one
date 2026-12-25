# Module 05: Templates, loops and conditions

Templates turn values into configuration files. The language is Jinja2, with filters and tests from Ansible. Loops and conditions repeat or skip a task.

## 1. Formal definition

A template is a function from variables to text. Ansible evaluates it on the control node and sends only the result. So a template can use all variables and lookups, but a file that it reads has to be on the control node.

```jinja
{# templates/upstream.conf.j2 #}
upstream shop {
{% for host in groups['web'] | sort %}
    server {{ hostvars[host]['ansible_host'] | default(host) }}:{{ shop_port }};
{% endfor %}
}
```

`{{ … }}` writes a value, `{% … %}` controls, `{# … #}` is a comment. The `sort` matters: without a fixed order, the file can differ between two runs and restart the service.

## 2. Write files safely

```yaml
- name: Write the configuration
  ansible.builtin.template:
    src: sudoers.j2
    dest: /etc/sudoers.d/deploy
    owner: root
    mode: '0440'
    validate: visudo -cf %s
```

The module writes a temporary file, runs `validate` on it and renames it. A file with an error never reaches its place.

Put the mode in quotes. Without quotes, YAML makes a number of it. `0440` still works by luck, but `440` is read as a decimal number and gives the rights `0670`.

| Need                            | Module                               |
| :------------------------------ | :----------------------------------- |
| whole file with values          | `template`                           |
| whole file as it is             | `copy`                               |
| one line in a foreign file      | `lineinfile`                         |
| a marked part of a foreign file | `blockinfile`                        |
| many small files                | build an archive and use `unarchive` |

Prefer the drop-in folder of a program, such as `conf.d`, to changes in a foreign file.

## 3. Filters, tests and lookups

A **filter** changes a value, a **test** answers a question, a **lookup** fetches something on the control node.

| Example | Result |
| :-- | :-- |
| `x \| default('d')` | `d` when `x` is undefined |
| `x \| default('d', true)` | `d` also for an empty text, `false` and `0` |
| `users \| map(attribute='name') \| list` | the names |
| `users \| selectattr('active') \| list` | only the active ones |
| `a \| combine(b, recursive=true)` | a merged dictionary |
| `x is defined`, `path is file` | tests; `is file` looks at the control node, for a host use `stat` |
| `lookup('env', 'HOME')` | a value from the control node |

`default(omit)` leaves an option out completely, as if it had not been written.

## 4. Loops and conditions

```yaml
- name: Create the users
  ansible.builtin.user:
    name: '{{ item.name }}'
    groups: '{{ item.groups }}'
    append: true
  loop: '{{ app_users }}'
  loop_control:
    label: '{{ item.name }}'
  when: item.active | default(true)
```

`when` is evaluated for each item and without `{{ }}`. `label` keeps the output short. With `register`, the results of all items are in `result.results`.

A loop calls the module once for each item. For packages this is slow, so pass the list to the option instead: `name: "{{ packages }}"`.

**Then vs now:** `with_items` and its relatives still work. `loop` has been recommended since 2.5. `with_items` flattens one level of a nested list, and `loop` does not.

## 5. Quoting and untrusted text

A value that starts with `{{` needs quotes, or YAML reads a dictionary. A colon followed by a space needs quotes as well.

In a `shell` task, a value becomes part of the command:

```yaml
- name: Count the lines of one file
  ansible.builtin.shell: wc -l < {{ file_name | quote }}
  changed_when: false
```

Without `quote`, the name `a; reboot` would run a second command. With `command` and `argv` the danger does not exist, because no shell takes part.

Ansible marks where a template comes from. Text from a host, for example the output of a command, is not evaluated as a template even when it contains `{{ }}`. **Then vs now:** before 2.19, Ansible marked the known dangerous sources, such as results from hosts, as unsafe. Since then it is the other way round: only text from trusted sources, such as playbooks and variable files, can be a template.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The load balancer with one server**

- **Naive assumption / failure mode:** the list of servers is built from `groups["web"]`, so it is always complete.
- **Mechanism and observable signal:** the run used `--limit lb1`. The facts of the other hosts are missing, and a `default("")` in the template hides it. The new file has empty addresses.
- **Production practice and trade-off:** leave out the `default`, so that the run fails, and gather the needed facts with a separate task that loops over the web servers with `delegate_to` and `delegate_facts: true`.

**Case 2: A restart each night**

- **Naive assumption / failure mode:** a template without changes in its values gives the same file.
- **Mechanism and observable signal:** it contains the date or an unsorted set. The task reports `changed` each night and the service restarts.
- **Production practice and trade-off:** no time in templates, and `sort` for each list that comes from a set. The time of the change is in the log of the run.

## Expert and Niche Boundary Cases

- **Empty is not undefined — Trigger:** a variable exists with an empty text. **Observable signal:** `default("d")` returns the empty text. **Blast radius:** a configuration line such as `listen = ` that the program reads as "all addresses". **Decision/containment rule:** use `default("d", true)` when empty is not a valid value. It also replaces `false` and `0`, so do not use it for switches and numbers. Proof: [`../examples/python/test_05_templates.py`](../examples/python/test_05_templates.py) › `"test_default_covers_undefined_but_not_empty_values"` asserts the three different results.
- **A check against the old file — Trigger:** `validate` checks a command that ignores its argument, or the option is missing. **Observable signal:** the file with an error is in place, and the service fails at the next restart, perhaps weeks later. **Blast radius:** all hosts of the batch. **Decision/containment rule:** each complete file whose program has a checker gets `validate` with `%s`. A part such as a file in `conf.d` cannot be checked alone; check the whole configuration in a task before the restart. Proof: [`../examples/python/test_05_templates.py`](../examples/python/test_05_templates.py) › `"test_validate_keeps_the_old_file_when_the_new_one_is_wrong"` asserts that the task fails and the old content stays.

## Continuity

- **Previous module:** [Module 04: Variables, facts and precedence](04-variables-facts-and-precedence.md).
- **Next module:** [Module 06: Handlers, blocks and failures](06-handlers-blocks-and-failures.md) reacts to a changed file and to errors.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 5 of 13.
- **Owned here:** [ansible · Module 05 §5 Quoting and untrusted text](#5-quoting-and-untrusted-text).

## Interview Drill

<details><summary>Where is a template evaluated?</summary>

On the control node. The host gets only the finished file. See [§1](#1-formal-definition).

</details>

<details><summary>What does `validate` protect against?</summary>

A file with an error is never moved to its place. See [§2](#2-write-files-safely).

</details>

<details><summary>Why should you pass a list of packages instead of a loop?</summary>

A loop starts the module once for each item. See [§4](#4-loops-and-conditions).

</details>

<details><summary>How do you put a value safely into a shell command?</summary>

With the filter `quote`, or use `command` with `argv`. See [§5](#5-quoting-and-untrusted-text).

</details>

<details><summary>Which cause makes a template report `changed` in each run?</summary>

Something in it changes, such as a date or an unsorted list. See [§1](#1-formal-definition).

</details>
