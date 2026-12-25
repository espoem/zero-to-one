# Module 11: Own modules and plugins

When three shell tasks with `changed_when` describe one thing, an own module is shorter and can be tested. A plugin extends Ansible itself on the control node.

## 1. Formal definition

A **module** is a program. It receives its options, runs on the managed node and prints one JSON object. The keys with a meaning are `changed`, `failed`, `msg` and `diff`.

A **plugin** is Python code inside the process on the control node.

| Kind               | Task                                                   |
| :----------------- | :----------------------------------------------------- |
| filter, test       | change or check a value in a template                  |
| lookup             | fetch data on the control node                         |
| inventory          | list hosts                                             |
| callback           | react to events of the run                             |
| connection, become | reach a host, change the user                          |
| action             | runs on the control node before or instead of a module |

`template` is such a pair: the action plugin fills in the template on the control node, and the module `copy` writes the file on the host.

## 2. A module

The complete example is [`json_setting.py`](../examples/python/library/json_setting.py). Its core:

```python
def desired(current, key, value, state):
    """The wanted content. A pure function, so that it can be tested without Ansible."""
    rest = {name: old for name, old in current.items() if name != key}
    if state == "absent":
        return rest
    return {**current, key: value}


before = json.loads(path.read_text()) if path.exists() else {}
after = desired(before, key, value, state)
changed = before != after
if changed and not module.check_mode:
    temporary.write_text(json.dumps(after, indent=2) + "\n")
    module.atomic_move(str(temporary), str(path))
module.exit_json(changed=changed, diff={"before": before, "after": after})
```

The order read, compute, compare, write gives idempotence, check mode and the difference at the same time. The pure function in the middle gets a property test: the second application changes nothing.

## 3. Rules for a good module

- `supports_check_mode=True`, and then really do not write.
- Report errors with `fail_json(msg=…)`. A traceback helps nobody who runs the playbook.
- Never print anything else. One extra line on the output breaks the JSON.
- Write files with `atomic_move`, so that a reader never sees half a file.
- Mark passwords with `no_log=True` in the options.
- Use only the standard library if possible. Every other package has to be on each managed node, for Python 3.9 or newer.

Small own modules live in `library/` next to the playbook. Shared ones belong in a collection.

## 4. A filter

```python
class FilterModule:
    def filters(self):
        return {"with_tax": lambda price: price * 121 // 100}
```

In the collection `example.shop`, the file is `plugins/filter/price.py`, and the call is `{{ 100 | example.shop.with_tax }}`. A filter is often the right answer to a template expression that nobody can read any more.

## 5. A callback

A callback receives the events of a run. This track uses [an own one](../examples/python/callback_plugins/run_report.py) that prints the run as one JSON object, and its tests read this object.

One callback of the type `stdout` writes the screen. Others, for notifications or metrics, have to be named in `callbacks_enabled`.

**Then vs now:** Ansible 2.9 had a `json` and a `yaml` callback for the output. `ansible-core` 2.22 contains only `default`, `minimal`, `junit` and the deprecated `oneline` and `tree`. The setting `callback_result_format = yaml` of the `default` callback replaced the second one. For JSON, take the collection `ansible.posix` or an own callback.

Since 2.22, callbacks receive results in which secrets are already masked.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The module that lied in the trial**

- **Naive assumption / failure mode:** a module without a word about check mode just works.
- **Mechanism and observable signal:** without `supports_check_mode`, Ansible skips the task, and the trial says nothing about it. With the flag but without the check in the code, the trial changes production.
- **Production practice and trade-off:** set the flag and test that `--check` leaves the file untouched. Three lines are enough for this test.

**Case 2: The missing package on one host**

- **Naive assumption / failure mode:** the module imports `requests`, which exists everywhere.
- **Mechanism and observable signal:** on a minimal host the task ends with a traceback of the import.
- **Production practice and trade-off:** use `ansible.module_utils.urls` from the core, or catch the import error and report it with `missing_required_lib`.

## Expert and Niche Boundary Cases

- **A broken file — Trigger:** the JSON file on the host was damaged by hand. **Observable signal:** a module that treats an unreadable file as empty reports `changed` and writes only its own key. **Blast radius:** all other settings in the file are lost. **Decision/containment rule:** stop with a message and leave the file as it is. Proof: [`../examples/python/test_11_own_modules.py`](../examples/python/test_11_own_modules.py) › `"test_a_broken_file_is_an_error_and_stays_untouched"` asserts the error and the unchanged content.
- **An option that depends on another — Trigger:** `state: present` needs a `value`. **Observable signal:** without a rule, the module writes `null` into the file. **Blast radius:** a program that starts with an empty setting. **Decision/containment rule:** declare it with `required_if`, so that the check happens before the work. Proof: [`../examples/python/test_11_own_modules.py`](../examples/python/test_11_own_modules.py) › `"test_a_missing_option_is_reported_before_the_module_works"` asserts that the run fails and names the option.

## Continuity

- **Previous module:** [Module 10: Checks, lint and Molecule](10-checks-lint-and-molecule.md).
- **Next module:** [Module 12: Operation at scale](12-operation-at-scale.md) runs everything for many hosts and many people.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 11 of 13.
- **Owned here:** [ansible · Module 11 §3 Rules for a good module](#3-rules-for-a-good-module).

## Interview Drill

<details><summary>Where does a module run and where does a plugin run?</summary>

The module on the managed node, the plugin on the control node. See [§1](#1-formal-definition).

</details>

<details><summary>How does a module support check mode?</summary>

It sets `supports_check_mode=True`, computes the change and reports it, but does not write. Without this option, Ansible skips it. See [§2](#2-a-module).

</details>

<details><summary>Why must a module not print a progress message?</summary>

Its output is one JSON object. See [§3](#3-rules-for-a-good-module).

</details>

<details><summary>Which module is in truth an action plugin and a module together?</summary>

`template`: the control node fills it in, and the host gets the file. See [§1](#1-formal-definition).

</details>

<details><summary>What does a property test of a module check first?</summary>

That a second application changes nothing. See [§2](#2-a-module).

</details>
