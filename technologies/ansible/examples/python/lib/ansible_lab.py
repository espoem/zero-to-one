"""Runs real Ansible against local hosts in a temporary folder."""

import json
import os
import subprocess
import sys
from collections.abc import Mapping
from dataclasses import dataclass
from pathlib import Path
from textwrap import dedent
from typing import Any

BIN = Path(sys.executable).parent


@dataclass(frozen=True)
class Run:
    code: int
    out: str
    err: str

    @property
    def data(self) -> dict[str, Any]:
        """The JSON of the callback, which starts after possible warnings."""
        result: dict[str, Any] = json.loads(self.out[self.out.index("{") :])
        return result

    def stats(self, host: str) -> dict[str, int]:
        found: dict[str, int] = self.data["stats"][host]
        return found

    def results(self, task: str) -> dict[str, dict[str, Any]]:
        """The result of a task for each host."""
        return {
            host: result
            for entry in self.data["tasks"]
            if entry["name"].rsplit(" : ", 1)[-1] == task
            for host, result in entry["hosts"].items()
        }

    def order(self) -> list[str]:
        """The names of the tasks in the order in which they started."""
        return [entry["name"] for entry in self.data["tasks"]]


class AnsibleLab:
    """Each host is a folder below `hosts`. No SSH and no configuration of the user are involved."""

    def __init__(self, root: Path) -> None:
        self.root = root
        self.env = {
            "PATH": f"{BIN}{os.pathsep}{os.environ['PATH']}",
            "HOME": str(root / "home"),
            "LC_ALL": "en_US.UTF-8",
            "ANSIBLE_CONFIG": str(root / "ansible.cfg"),
            "ANSIBLE_HOME": str(root / "home/.ansible"),
            # Ansible expands `~` from the account and not from HOME, so both paths are absolute.
            "ANSIBLE_REMOTE_TMP": str(root / "home/tmp"),
            "ANSIBLE_ASYNC_DIR": str(root / "home/async"),
            "ANSIBLE_LOCALHOST_WARNING": "false",
            "ANSIBLE_NOCOLOR": "1",
            "ANSIBLE_CALLBACK_PLUGINS": str(Path(__file__).parents[1] / "callback_plugins"),
            "ANSIBLE_STDOUT_CALLBACK": "run_report",
        }
        (root / "home").mkdir()
        self.write("ansible.cfg", "[defaults]\ninventory = inventory.yml\nroles_path = roles\n")
        self.hosts("web1", "web2")

    def write(self, name: str, content: str) -> Path:
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(dedent(content).lstrip("\n"))
        return path

    def read(self, name: str) -> str:
        return (self.root / name).read_text()

    def hosts(self, *names: str) -> None:
        """Writes an inventory with the group `web`. `dest` is the folder of a host."""
        for name in names:
            (self.root / "hosts" / name).mkdir(parents=True, exist_ok=True)
        entries = "".join(f"        {name}:\n" for name in names)
        self.write(
            "inventory.yml",
            "all:\n"
            "  vars:\n"
            "    ansible_connection: local\n"
            f"    ansible_python_interpreter: {sys.executable}\n"
            f"    dest: {self.root}/hosts/{{{{ inventory_hostname }}}}\n"
            "  children:\n    web:\n      hosts:\n" + entries,
        )

    def command(self, *args: str, env: Mapping[str, str] | None = None) -> Run:
        done = subprocess.run(
            args,
            cwd=self.root,
            env={**self.env, **(env or {})},
            capture_output=True,
            text=True,
            stdin=subprocess.DEVNULL,
            timeout=120,
        )
        return Run(done.returncode, done.stdout, done.stderr)

    def play(self, playbook: str, *args: str, env: Mapping[str, str] | None = None) -> Run:
        """Runs a playbook that is given as text."""
        self.write("site.yml", playbook)
        return self.command("ansible-playbook", "site.yml", *args, env=env)
