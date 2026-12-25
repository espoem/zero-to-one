"""Module 03: configuration, plays and connections."""

import json

from lib.ansible_lab import AnsibleLab


def test_only_one_configuration_file_is_used(lab: AnsibleLab) -> None:
    lab.write("other.cfg", "[defaults]\nforks = 9\n")
    lab.write("ansible.cfg", "[defaults]\nforks = 7\ntimeout = 33\n")

    def value(name: str, config: str) -> str:
        run = lab.command(
            "ansible-config",
            "dump",
            "--format",
            "json",
            "-t",
            "base",
            env={"ANSIBLE_CONFIG": config},
        )
        found = next(item for item in json.loads(run.out) if item.get("name") == name)
        return str(found["value"])

    assert value("DEFAULT_FORKS", str(lab.root / "ansible.cfg")) == "7"
    assert value("DEFAULT_FORKS", str(lab.root / "other.cfg")) == "9"
    assert value("DEFAULT_TIMEOUT", str(lab.root / "other.cfg")) == "10"


def test_an_environment_variable_wins_over_the_file(lab: AnsibleLab) -> None:
    lab.write("ansible.cfg", "[defaults]\nforks = 7\n")
    run = lab.command(
        "ansible-config", "dump", "--only-changed", "-t", "base", env={"ANSIBLE_FORKS": "3"}
    )
    assert "DEFAULT_FORKS(env: ANSIBLE_FORKS) = 3" in run.out


def test_a_connection_variable_wins_over_the_command_line_option(lab: AnsibleLab) -> None:
    playbook = "- hosts: web1\n  gather_facts: false\n  tasks:\n    - ansible.builtin.ping:\n"
    assert lab.play(playbook, "--connection", "ssh").code == 0
    assert lab.play(playbook, "-e", "ansible_connection=missing").code != 0


def test_the_sections_of_a_play_have_a_fixed_order(lab: AnsibleLab) -> None:
    lab.write("roles/app/tasks/main.yml", "- name: Role\n  ansible.builtin.debug:\n")
    run = lab.play("""
    - hosts: web1
      gather_facts: false
      post_tasks:
        - {name: After, ansible.builtin.debug: }
      tasks:
        - {name: Task, ansible.builtin.debug: }
      roles: [app]
      pre_tasks:
        - {name: Before, ansible.builtin.debug: }
    """)
    assert run.order() == ["Before", "app : Role", "Task", "After"]


def test_an_unreachable_host_has_its_own_exit_code(lab: AnsibleLab) -> None:
    lab.write(
        "inventory.yml", "all:\n  hosts:\n    gone: {ansible_host: 127.0.0.1, ansible_port: 1}\n"
    )
    run = lab.play("- hosts: all\n  gather_facts: false\n  tasks:\n    - ansible.builtin.ping:\n")
    assert run.code == 4
    assert run.stats("gone")["unreachable"] == 1
