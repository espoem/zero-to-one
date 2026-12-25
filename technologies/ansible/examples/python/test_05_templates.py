"""Module 05: templates, loops and conditions."""

from lib.ansible_lab import AnsibleLab


def test_a_template_builds_a_file_from_the_facts_of_other_hosts(lab: AnsibleLab) -> None:
    lab.write(
        "upstream.j2",
        """
        {% for host in groups['web'] | sort %}
        server {{ hostvars[host].address }};
        {% endfor %}
        """,
    )
    lab.write("host_vars/web1.yml", "address: 192.0.2.1\n")
    lab.write("host_vars/web2.yml", "address: 192.0.2.2\n")
    lab.play("""
    - hosts: web1
      gather_facts: false
      tasks:
        - ansible.builtin.template: {src: upstream.j2, dest: "{{ dest }}/upstream", mode: "0644"}
    """)
    assert lab.read("hosts/web1/upstream") == "server 192.0.2.1;\nserver 192.0.2.2;\n"


def test_validate_keeps_the_old_file_when_the_new_one_is_wrong(lab: AnsibleLab) -> None:
    lab.write("hosts/web1/app.json", "{}\n")
    run = lab.play("""
    - hosts: web1
      gather_facts: false
      tasks:
        - ansible.builtin.copy:
            content: "{ wrong"
            dest: "{{ dest }}/app.json"
            mode: "0644"
            validate: python3 -m json.tool %s
    """)
    assert run.code == 2
    assert lab.read("hosts/web1/app.json") == "{}\n"


def test_default_covers_undefined_but_not_empty_values(lab: AnsibleLab) -> None:
    run = lab.play("""
    - hosts: web1
      gather_facts: false
      vars: {empty: ""}
      tasks:
        - name: Show
          ansible.builtin.debug:
            msg: "{{ [missing | default('d'), empty | default('d'), empty | default('d', true)] }}"
        - name: Fail
          ansible.builtin.debug: {msg: "{{ missing }}"}
    """)
    assert run.results("Show")["web1"]["msg"] == ["d", "", "d"]
    assert run.code == 2


def test_a_condition_on_a_loop_is_checked_for_each_item(lab: AnsibleLab) -> None:
    run = lab.play("""
    - hosts: web1
      gather_facts: false
      tasks:
        - name: Loop
          ansible.builtin.command: "echo {{ item }}"
          loop: [1, 2, 3]
          when: item != 2
          changed_when: false
          register: result
        - name: Show
          ansible.builtin.debug:
            msg: "{{ result.results | rejectattr('skipped', 'defined') | map(attribute='stdout') }}"
    """)
    assert run.results("Show")["web1"]["msg"] == ["1", "3"]
