"""An own module: keeps one key of a JSON file at a wanted value."""

import json
from pathlib import Path
from typing import Any

from ansible.module_utils.basic import AnsibleModule  # type: ignore[import-untyped]

DOCUMENTATION = """
module: json_setting
short_description: Keep one key of a JSON file at a wanted value
description: Changes the file only when the key is missing or has another value.
options:
  path: {description: The JSON file., type: path, required: true}
  key: {description: The key on the top level., type: str, required: true}
  value: {description: The wanted value., type: raw}
  state: {description: Whether the key exists., type: str, choices: [present, absent], default: present}
author: Zero to One
"""


def desired(current: dict[str, Any], key: str, value: Any, state: str) -> dict[str, Any]:
    """The wanted content. A pure function, so that it can be tested without Ansible."""
    rest = {name: old for name, old in current.items() if name != key}
    if state == "absent":
        return rest
    return {**current, key: value}


def main() -> None:
    module = AnsibleModule(
        argument_spec={
            "path": {"type": "path", "required": True},
            "key": {"type": "str", "required": True, "no_log": False},
            "value": {"type": "raw"},
            "state": {"type": "str", "choices": ["present", "absent"], "default": "present"},
        },
        required_if=[("state", "present", ["value"])],
        supports_check_mode=True,
    )
    path = Path(module.params["path"])
    try:
        before = json.loads(path.read_text()) if path.exists() else {}
    except json.JSONDecodeError as error:
        module.fail_json(msg=f"{path} is not valid JSON: {error}")
    after = desired(before, module.params["key"], module.params["value"], module.params["state"])
    changed = before != after
    if changed and not module.check_mode:
        # The temporary file lies on the managed host; atomic_move replaces the target in one step.
        temporary = Path(module.tmpdir) / "json_setting"
        temporary.write_text(json.dumps(after, indent=2) + "\n")
        module.atomic_move(str(temporary), str(path))
    module.exit_json(changed=changed, diff={"before": before, "after": after})


if __name__ == "__main__":
    main()
