"""Module 02: hosts, groups and patterns."""

from lib.ansible_lab import AnsibleLab

INVENTORY = """
all:
  vars: {ansible_connection: local, level: all}
  children:
    web:
      vars: {level: web}
      hosts:
        web1:
        web2: {level: host}
    prod:
      vars: {level: prod}
      hosts: {web1: , db1: }
    zone:
      children: {web: }
      vars: {level: zone}
"""


def level(lab: AnsibleLab, host: str) -> str:
    result = lab.command("ansible-inventory", "--host", host).data["level"]
    assert isinstance(result, str)
    return result


def test_a_host_value_wins_over_its_group_and_a_child_group_over_its_parent(
    lab: AnsibleLab,
) -> None:
    lab.write("inventory.yml", INVENTORY)
    assert level(lab, "web2") == "host"
    assert level(lab, "db1") == "prod"


def test_groups_of_one_level_are_merged_by_name_unless_a_priority_decides(lab: AnsibleLab) -> None:
    text = """
    all:
      children:
        alpha: {vars: {level: alpha}, hosts: {web1: }}
        beta: {vars: {level: beta}, hosts: {web1: }}
    """
    lab.write("inventory.yml", text)
    assert level(lab, "web1") == "beta"
    lab.write(
        "inventory.yml", text.replace("level: alpha", "level: alpha, ansible_group_priority: 10")
    )
    assert level(lab, "web1") == "alpha"


def test_a_priority_does_not_win_over_a_deeper_group(lab: AnsibleLab) -> None:
    lab.write(
        "inventory.yml", INVENTORY.replace("level: prod", "level: prod, ansible_group_priority: 10")
    )
    assert level(lab, "web1") == "web"


def test_patterns_combine_groups(lab: AnsibleLab) -> None:
    lab.write("inventory.yml", INVENTORY)

    def hosts(pattern: str) -> list[str]:
        out = lab.command("ansible", pattern, "--list-hosts").out
        return sorted(line.strip() for line in out.splitlines()[1:])

    assert hosts("web:&prod") == ["web1"]
    assert hosts("web:!prod") == ["web2"]
    assert hosts("web:prod") == ["db1", "web1", "web2"]


def test_a_limit_that_matches_no_host_is_an_error(lab: AnsibleLab) -> None:
    run = lab.play("- hosts: web\n  gather_facts: false\n", "--limit", "nobody")
    assert run.code != 0
    assert "no hosts to target" in run.err


def test_a_play_for_an_unknown_group_ends_with_success(lab: AnsibleLab) -> None:
    run = lab.play("- hosts: wbe\n  gather_facts: false\n  tasks: []\n")
    assert run.code == 0
    assert "Could not match supplied host pattern" in run.err


def test_an_unknown_group_is_an_error_only_with_the_setting_in_the_right_section(
    lab: AnsibleLab,
) -> None:
    playbook = "- hosts: wbe\n  gather_facts: false\n  tasks: []\n"
    config = lab.root / "ansible.cfg"
    original = config.read_text() if config.exists() else ""
    setting = "host_pattern_mismatch = error"

    def code(section: str) -> int:
        header = f"[{section}]\n"
        text = original if header in original else f"{original}\n{header}"
        config.write_text(text.replace(header, f"{header}{setting}\n"))
        return lab.play(playbook).code

    assert code("defaults") == 0
    assert code("inventory") != 0


def test_a_program_can_be_an_inventory(lab: AnsibleLab) -> None:
    script = lab.write(
        "cloud.py",
        """
        #!/usr/bin/env python3
        import json
        print(json.dumps({"web": {"hosts": ["vm1"]}, "_meta": {"hostvars": {"vm1": {"zone": "a"}}}}))
        """,
    )
    script.chmod(0o755)
    data = lab.command("ansible-inventory", "-i", "cloud.py", "--host", "vm1").data
    assert data["zone"] == "a"
