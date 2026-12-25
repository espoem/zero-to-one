"""Module 12: speed, evidence and drift."""

from lib.ansible_lab import AnsibleLab


def test_facts_from_a_cache_are_available_without_gathering(lab: AnsibleLab) -> None:
    cache = {
        "ANSIBLE_CACHE_PLUGIN": "ansible.builtin.jsonfile",
        "ANSIBLE_CACHE_PLUGIN_CONNECTION": "facts",
    }
    lab.play("- hosts: web1\n  gather_facts: true\n", env=cache)
    playbook = """
    - hosts: web1
      gather_facts: false
      tasks:
        - name: Show
          ansible.builtin.debug: {msg: "{{ ansible_facts.system is defined }}"}
    """
    assert lab.play(playbook, env=cache).results("Show")["web1"]["msg"] is True
    assert lab.play(playbook).results("Show")["web1"]["msg"] is False


def test_a_scheduled_check_run_finds_drift(lab: AnsibleLab) -> None:
    playbook = """
    - hosts: web
      gather_facts: false
      tasks:
        - ansible.builtin.copy: {content: "a", dest: "{{ dest }}/a", mode: "0644"}
    """
    lab.play(playbook)
    lab.write("hosts/web2/a", "edited by hand")
    run = lab.play(playbook, "--check")
    assert run.code == 0
    assert {host: run.stats(host)["changed"] for host in ("web1", "web2")} == {"web1": 0, "web2": 1}


def test_a_removed_task_does_not_remove_its_result(lab: AnsibleLab) -> None:
    playbook = """
    - hosts: web1
      gather_facts: false
      tasks:
        - ansible.builtin.copy: {content: "a", dest: "{{ dest }}/old", mode: "0644"}
    """
    lab.play(playbook)
    lab.play("- hosts: web1\n  gather_facts: false\n  tasks: []\n")
    assert (lab.root / "hosts/web1/old").exists()
    lab.play(
        playbook.replace(
            'ansible.builtin.copy: {content: "a", dest',
            "ansible.builtin.file: {state: absent, path",
        ).replace(', mode: "0644"', "")
    )
    assert not (lab.root / "hosts/web1/old").exists()
