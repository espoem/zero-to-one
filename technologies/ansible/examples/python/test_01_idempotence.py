"""Module 01: desired state, changes and ad hoc commands."""

from lib.ansible_lab import AnsibleLab

COPY = """
- hosts: web
  gather_facts: false
  tasks:
    - name: Write the file
      ansible.builtin.copy:
        content: "port=80\\n"
        dest: "{{ dest }}/app.conf"
        mode: "0644"
"""


def test_second_run_of_a_module_changes_nothing(lab: AnsibleLab) -> None:
    assert lab.play(COPY).stats("web1")["changed"] == 1
    assert lab.play(COPY).stats("web1")["changed"] == 0


def test_a_manual_edit_is_corrected_by_the_next_run(lab: AnsibleLab) -> None:
    lab.play(COPY)
    lab.write("hosts/web1/app.conf", "port=8080\n")
    run = lab.play(COPY)
    assert (run.stats("web1")["changed"], run.stats("web2")["changed"]) == (1, 0)
    assert lab.read("hosts/web1/app.conf") == "port=80\n"


def test_a_command_reports_a_change_each_time_unless_it_knows_its_result(lab: AnsibleLab) -> None:
    playbook = """
    - hosts: web1
      gather_facts: false
      tasks:
        - name: Plain
          ansible.builtin.command: date
        - name: With creates
          ansible.builtin.command:
            cmd: touch {{ dest }}/done
            creates: "{{ dest }}/done"
        - name: Read only
          ansible.builtin.command: date
          changed_when: false
    """
    assert lab.play(playbook).stats("web1")["changed"] == 2
    assert lab.play(playbook).stats("web1")["changed"] == 1


def test_a_line_that_is_appended_by_a_shell_grows_with_each_run(lab: AnsibleLab) -> None:
    playbook = """
    - hosts: web1
      gather_facts: false
      tasks:
        - name: Shell
          ansible.builtin.shell: echo "a=1" >> {{ dest }}/shell.conf
        - name: Module
          ansible.builtin.lineinfile:
            path: "{{ dest }}/module.conf"
            line: "a=1"
            create: true
            mode: "0644"
    """
    lab.play(playbook)
    lab.play(playbook)
    assert lab.read("hosts/web1/shell.conf") == "a=1\na=1\n"
    assert lab.read("hosts/web1/module.conf") == "a=1\n"


def test_check_mode_predicts_a_change_and_writes_nothing(lab: AnsibleLab) -> None:
    run = lab.play(COPY, "--check", "--diff")
    assert run.stats("web1")["changed"] == 1
    assert run.results("Write the file")["web1"]["diff"][0]["after"] == "port=80\n"
    assert not (lab.root / "hosts/web1/app.conf").exists()
