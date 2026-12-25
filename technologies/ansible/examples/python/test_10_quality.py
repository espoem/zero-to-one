"""Module 10: checks before a run."""

from lib.ansible_lab import AnsibleLab


def test_a_syntax_check_does_not_find_a_misspelled_option(lab: AnsibleLab) -> None:
    playbook = """
    - hosts: web1
      gather_facts: false
      tasks:
        - name: Write
          ansible.builtin.copy: {contents: x, dest: "{{ dest }}/a"}
    """
    assert lab.play(playbook, "--syntax-check").code == 0
    assert lab.play(playbook).code == 2


def test_the_linter_finds_a_command_that_always_reports_a_change(lab: AnsibleLab) -> None:
    lab.write(
        "bad.yml",
        """
    ---
    - name: Example
      hosts: web1
      tasks:
        - name: Read the date
          ansible.builtin.command: date
        - name: Write a file
          copy:
            content: x
            dest: /tmp/example
    """,
    )
    run = lab.command(
        "ansible-lint",
        "--offline",
        "-q",
        "-p",
        "bad.yml",
        env={"ANSIBLE_STDOUT_CALLBACK": "default"},
    )
    assert run.code != 0
    for rule in ("no-changed-when", "fqcn", "risky-file-permissions"):
        assert rule in run.out


def test_check_mode_fails_when_a_task_needs_the_result_of_a_skipped_one(lab: AnsibleLab) -> None:
    playbook = """
    - hosts: web1
      gather_facts: false
      tasks:
        - name: Read
          ansible.builtin.command: echo 1
          register: version
          changed_when: false
        - name: Use
          ansible.builtin.debug: {msg: "{{ version.stdout_lines[0] }}"}
    """
    assert lab.play(playbook, "--check").code == 2
    fixed = playbook.replace(
        "changed_when: false", "changed_when: false\n          check_mode: false"
    )
    assert lab.play(fixed, "--check").code == 0
