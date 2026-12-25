"""Module 04: precedence, facts and types."""

from lib.ansible_lab import AnsibleLab

SHOW = """
- hosts: web1
  gather_facts: false
  roles: [app]
  tasks:
    - name: Show
      ansible.builtin.debug:
        var: level
"""


def shown(lab: AnsibleLab, playbook: str = SHOW, *args: str) -> object:
    return lab.play(playbook, *args).results("Show")["web1"]["level"]


def test_each_later_source_wins_over_the_earlier_ones(lab: AnsibleLab) -> None:
    lab.write("roles/app/defaults/main.yml", "level: role default\n")
    assert shown(lab) == "role default"
    lab.write("group_vars/all.yml", "level: group\n")
    assert shown(lab) == "group"
    lab.write("host_vars/web1.yml", "level: host\n")
    assert shown(lab) == "host"
    play = SHOW.replace("  roles", "  vars: {level: play}\n  roles")
    assert shown(lab, play) == "play"
    lab.write("roles/app/vars/main.yml", "level: role vars\n")
    assert shown(lab, play) == "role vars"
    assert shown(lab, play, "-e", "level=extra") == "extra"


def test_an_extra_variable_as_key_and_value_is_always_text(lab: AnsibleLab) -> None:
    playbook = """
    - hosts: web1
      gather_facts: false
      tasks:
        - name: Show
          ansible.builtin.debug:
            msg: "{{ flag | type_debug }}"
    """
    assert "str" in lab.play(playbook, "-e", "flag=false").results("Show")["web1"]["msg"]
    assert "bool" in lab.play(playbook, "-e", '{"flag": false}').results("Show")["web1"]["msg"]


def test_a_condition_must_be_a_boolean(lab: AnsibleLab) -> None:
    playbook = """
    - hosts: web1
      gather_facts: false
      tasks:
        - name: Show
          ansible.builtin.debug: {}
          when: flag
    """
    run = lab.play(playbook, "-e", "flag=false")
    assert run.code != 0
    assert "boolean" in run.out


def test_set_fact_stays_for_later_plays_and_play_vars_do_not(lab: AnsibleLab) -> None:
    run = lab.play("""
    - hosts: web1
      gather_facts: false
      vars: {of_play: 1}
      tasks:
        - ansible.builtin.set_fact: {of_host: 1}
    - hosts: web1
      gather_facts: false
      tasks:
        - name: Show
          ansible.builtin.debug:
            msg: "{{ of_host is defined }} {{ of_play is defined }}"
    """)
    assert run.results("Show")["web1"]["msg"] == "True False"


def test_a_variable_is_computed_when_it_is_used(lab: AnsibleLab) -> None:
    run = lab.play("""
    - hosts: web1
      gather_facts: false
      vars: {name: old, text: "hello {{ name }}"}
      tasks:
        - ansible.builtin.set_fact: {name: new}
        - name: Show
          ansible.builtin.debug: {msg: "{{ text }}"}
    """)
    assert run.results("Show")["web1"]["msg"] == "hello new"
