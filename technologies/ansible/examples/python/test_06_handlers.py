"""Module 06: handlers, blocks and failures."""

from lib.ansible_lab import AnsibleLab

RESTART = """
- hosts: web
  gather_facts: false
  handlers:
    - name: Restart
      ansible.builtin.shell: echo restart >> {{ dest }}/log
  tasks:
    - name: First file
      ansible.builtin.copy: {content: "1", dest: "{{ dest }}/a", mode: "0644"}
      notify: Restart
    - name: Second file
      ansible.builtin.copy: {content: "2", dest: "{{ dest }}/b", mode: "0644"}
      notify: Restart
    - name: Check
      ansible.builtin.command: "{{ check | default('true') }}"
      changed_when: false
"""


def test_a_handler_runs_once_after_the_tasks_and_only_after_a_change(lab: AnsibleLab) -> None:
    assert lab.play(RESTART).order()[-1] == "Restart"
    assert lab.read("hosts/web1/log") == "restart\n"
    assert "Restart" not in lab.play(RESTART).order()


def test_a_failure_between_change_and_handler_loses_the_restart(lab: AnsibleLab) -> None:
    assert lab.play(RESTART, "-e", "check=false").code == 2
    assert lab.play(RESTART).stats("web1")["changed"] == 0
    assert not (lab.root / "hosts/web1/log").exists()


def test_force_handlers_runs_them_also_after_a_failure(lab: AnsibleLab) -> None:
    lab.play(RESTART, "-e", "check=false", "--force-handlers")
    assert lab.read("hosts/web1/log") == "restart\n"


def test_a_failed_host_leaves_the_play_and_the_others_continue(lab: AnsibleLab) -> None:
    run = lab.play("""
    - hosts: web
      gather_facts: false
      tasks:
        - name: Fail on one
          ansible.builtin.fail:
          when: inventory_hostname == 'web1'
        - name: Later
          ansible.builtin.debug:
    """)
    assert run.code == 2
    assert list(run.results("Later")) == ["web2"]


def test_rescue_handles_a_failure_and_always_runs_in_any_case(lab: AnsibleLab) -> None:
    run = lab.play("""
    - hosts: web1
      gather_facts: false
      tasks:
        - block:
            - name: Deploy
              ansible.builtin.command: "false"
          rescue:
            - name: Roll back
              ansible.builtin.debug: {msg: "{{ ansible_failed_task.name }}"}
          always:
            - name: Release the lock
              ansible.builtin.debug:
    """)
    assert run.code == 0
    assert run.results("Roll back")["web1"]["msg"] == "Deploy"
    assert run.stats("web1")["rescued"] == 1


def test_failed_when_decides_by_the_output(lab: AnsibleLab) -> None:
    run = lab.play("""
    - hosts: web1
      gather_facts: false
      tasks:
        - name: Status
          ansible.builtin.command: echo degraded
          register: status
          changed_when: false
          failed_when: "'degraded' in status.stdout"
    """)
    assert run.code == 2
