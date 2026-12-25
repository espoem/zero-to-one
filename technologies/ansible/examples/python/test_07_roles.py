"""Module 07: roles and collections."""

from lib.ansible_lab import AnsibleLab


def test_import_is_read_before_the_run_and_include_during_it(lab: AnsibleLab) -> None:
    lab.write("roles/app/tasks/main.yml", "- name: Install\n  ansible.builtin.debug:\n")
    listed = {
        way: lab.play(
            f"""
        - hosts: web1
          gather_facts: false
          tasks:
            - ansible.builtin.{way}_role: {{name: app}}
        """,
            "--list-tasks",
        ).out
        for way in ("import", "include")
    }
    assert "Install" in listed["import"]
    assert "Install" not in listed["include"]


def test_a_tag_on_an_include_does_not_reach_the_tasks_inside(lab: AnsibleLab) -> None:
    lab.write("roles/app/tasks/main.yml", "- name: Install\n  ansible.builtin.debug:\n")

    def tasks(way: str, extra: str = "") -> list[str]:
        return lab.play(
            f"""
        - hosts: web1
          gather_facts: false
          tasks:
            - ansible.builtin.{way}_role: {{name: app{extra}}}
              tags: deploy
        """,
            "--tags",
            "deploy",
        ).order()

    assert "app : Install" in tasks("import")
    assert "app : Install" not in tasks("include")
    assert "app : Install" in tasks("include", ", apply: {tags: deploy}")


def test_an_argument_specification_stops_a_role_with_wrong_values(lab: AnsibleLab) -> None:
    lab.write(
        "roles/app/meta/argument_specs.yml",
        """
        argument_specs:
          main:
            options:
              app_port: {type: int, required: true}
        """,
    )
    lab.write("roles/app/tasks/main.yml", "- name: Install\n  ansible.builtin.debug:\n")
    playbook = "- hosts: web1\n  gather_facts: false\n  roles: [app]\n"
    assert lab.play(playbook).code == 2
    assert lab.play(playbook, "-e", "app_port=http").code == 2
    assert lab.play(playbook, "-e", "app_port=80").code == 0


def test_a_dependency_runs_before_the_role(lab: AnsibleLab) -> None:
    lab.write("roles/base/tasks/main.yml", "- name: Users\n  ansible.builtin.debug:\n")
    lab.write("roles/app/tasks/main.yml", "- name: Install\n  ansible.builtin.debug:\n")
    lab.write("roles/app/meta/main.yml", "dependencies: [base]\n")
    run = lab.play("- hosts: web1\n  gather_facts: false\n  roles: [app]\n")
    assert run.order() == ["base : Users", "app : Install"]


def test_a_collection_is_built_installed_and_used_by_its_full_name(lab: AnsibleLab) -> None:
    lab.write(
        "shop/galaxy.yml",
        "namespace: example\nname: shop\nversion: 1.0.0\nreadme: README.md\nauthors: [Ada]\n",
    )
    lab.write("shop/README.md", "# Shop\n")
    lab.write(
        "shop/plugins/filter/price.py",
        """
        class FilterModule:
            def filters(self):
                return {"with_tax": lambda price: price * 121 // 100}
        """,
    )
    assert lab.command("ansible-galaxy", "collection", "build", "shop").code == 0
    archive = "example-shop-1.0.0.tar.gz"
    installed = lab.command(
        "ansible-galaxy", "collection", "install", "--offline", archive, "-p", "collections"
    )
    assert installed.code == 0, installed.err
    run = lab.play("""
    - hosts: web1
      gather_facts: false
      tasks:
        - name: Show
          ansible.builtin.debug: {msg: "{{ 100 | example.shop.with_tax }}"}
    """)
    assert run.results("Show")["web1"]["msg"] == 121
