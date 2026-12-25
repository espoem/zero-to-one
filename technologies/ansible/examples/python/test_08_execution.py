"""Module 08: strategies, batches and delegation."""

from lib.ansible_lab import AnsibleLab

ROLLOUT = """
- hosts: web
  gather_facts: false
  serial: {serial}
  max_fail_percentage: {limit}
  tasks:
    - name: Update
      ansible.builtin.shell: echo {{{{ inventory_hostname }}}} >> ../log
      args: {{chdir: "{{{{ dest }}}}"}}
    - name: Check
      ansible.builtin.command: "{{{{ 'false' if inventory_hostname in bad | default([]) else 'true' }}}}"
"""


def updated(lab: AnsibleLab) -> list[str]:
    return sorted(lab.read("hosts/log").split())


def test_a_rolling_update_stops_after_the_first_bad_batch(lab: AnsibleLab) -> None:
    lab.hosts("web1", "web2", "web3", "web4")
    run = lab.play(ROLLOUT.format(serial=1, limit=0), "-e", '{"bad": ["web2"]}')
    assert run.code != 0
    assert updated(lab) == ["web1", "web2"]


def test_a_failure_limit_must_be_exceeded_and_not_only_reached(lab: AnsibleLab) -> None:
    lab.hosts("web1", "web2", "web3", "web4")
    lab.play(ROLLOUT.format(serial=2, limit=50), "-e", '{"bad": ["web2"]}')
    assert updated(lab) == ["web1", "web2", "web3", "web4"]


def test_without_serial_all_hosts_are_changed_before_the_first_check(lab: AnsibleLab) -> None:
    lab.hosts("web1", "web2", "web3", "web4")
    lab.play(ROLLOUT.format(serial="'100%'", limit=0), "-e", '{"bad": ["web2"]}')
    assert len(updated(lab)) == 4


def test_run_once_gives_its_result_to_all_hosts(lab: AnsibleLab) -> None:
    run = lab.play("""
    - hosts: web
      gather_facts: false
      tasks:
        - name: Migrate
          ansible.builtin.command: echo done
          register: migration
          run_once: true
        - name: Show
          ansible.builtin.debug: {msg: "{{ migration.stdout }}"}
    """)
    assert list(run.results("Migrate")) == ["web1"]
    assert run.results("Show")["web2"]["msg"] == "done"


def test_a_delegated_task_keeps_the_variables_of_its_host(lab: AnsibleLab) -> None:
    run = lab.play("""
    - hosts: web1
      gather_facts: false
      tasks:
        - name: Show
          ansible.builtin.command: "echo {{ inventory_hostname }}"
          delegate_to: web2
    """)
    result = run.results("Show")["web1"]
    assert result["stdout"] == "web1"
    assert result["_ansible_delegated_vars"]["ansible_delegated_host"] == "web2"


def test_until_repeats_a_task_until_its_condition_holds(lab: AnsibleLab) -> None:
    run = lab.play("""
    - hosts: web1
      gather_facts: false
      tasks:
        - name: Wait
          ansible.builtin.shell: echo x >> {{ dest }}/tries; wc -l < {{ dest }}/tries
          register: tries
          until: tries.stdout | int >= 3
          retries: 5
          delay: 0
    """)
    assert run.results("Wait")["web1"]["attempts"] == 3


def test_an_asynchronous_task_is_started_first_and_collected_later(lab: AnsibleLab) -> None:
    run = lab.play("""
    - hosts: web1
      gather_facts: false
      tasks:
        - name: Start
          ansible.builtin.command: sleep 1
          async: 30
          poll: 0
          register: job
        - name: Collect
          ansible.builtin.async_status: {jid: "{{ job.ansible_job_id }}"}
          register: state
          until: state.finished
          retries: 20
          delay: 1
    """)
    assert run.results("Start")["web1"]["finished"] in (0, False)
    assert run.results("Collect")["web1"]["rc"] == 0


def test_a_rollback_cannot_replace_a_version_that_came_as_an_extra_variable(
    lab: AnsibleLab,
) -> None:
    lab.write(
        "roles/app/tasks/main.yml",
        "- name: Install\n  ansible.builtin.debug: {msg: '{{ app_version }}'}\n",
    )
    playbook = """
    - hosts: web1
      gather_facts: false
      tasks:
        - block:
            - ansible.builtin.command: "false"
          rescue:
            - ansible.builtin.include_role: {name: app}
              vars: {app_version: old}
    """
    broken = lab.play(playbook, "-e", "app_version=new")
    assert broken.results("Install")["web1"]["msg"] == "new"

    renamed = playbook.replace(
        '- ansible.builtin.command: "false"',
        "- ansible.builtin.include_role: {name: app}\n"
        "              vars: {app_version: '{{ release }}'}\n"
        '            - ansible.builtin.command: "false"',
    )
    installed = lab.play(renamed, "-e", "release=new")
    assert "new" in installed.out
    assert installed.results("Install")["web1"]["msg"] == "old"
