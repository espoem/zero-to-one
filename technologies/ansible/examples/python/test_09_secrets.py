"""Module 09: Vault and masked output."""

from lib.ansible_lab import AnsibleLab

SECRET = "example-secret-value"


def vault(lab: AnsibleLab) -> None:
    lab.write("vault.txt", "example-vault-password\n")
    lab.write("group_vars/web/vault.yml", f"vault_token: {SECRET}\n")
    done = lab.command(
        "ansible-vault", "encrypt", "--vault-password-file", "vault.txt", "group_vars/web/vault.yml"
    )
    assert done.code == 0, done.err


PLAY = """
- hosts: web1
  gather_facts: false
  tasks:
    - name: Write
      ansible.builtin.copy:
        content: "{{ vault_token }}"
        dest: "{{ dest }}/token"
        mode: "0600"
    - name: Show
      ansible.builtin.debug: {msg: "token {{ vault_token }}"}
    - name: Encoded
      ansible.builtin.debug: {msg: "{{ vault_token | b64encode }}"}
"""


def test_a_vault_file_is_unreadable_without_its_password(lab: AnsibleLab) -> None:
    vault(lab)
    assert lab.read("group_vars/web/vault.yml").startswith("$ANSIBLE_VAULT;1.1;AES256")
    assert lab.play(PLAY).code != 0
    assert lab.play(PLAY, "--vault-password-file", "vault.txt").code == 0
    assert lab.read("hosts/web1/token") == SECRET


def test_a_decrypted_value_is_masked_in_the_output_but_not_after_a_transformation(
    lab: AnsibleLab,
) -> None:
    vault(lab)
    run = lab.play(PLAY, "--vault-password-file", "vault.txt", "-vvv", "--diff")
    assert run.results("Show")["web1"]["msg"] == "token $REDACTED$"
    assert SECRET not in run.out + run.err
    assert run.results("Encoded")["web1"]["msg"] == "ZXhhbXBsZS1zZWNyZXQtdmFsdWU="


def test_no_log_hides_the_whole_result(lab: AnsibleLab) -> None:
    run = lab.play("""
    - hosts: web1
      gather_facts: false
      tasks:
        - name: Quiet
          ansible.builtin.command: echo private
          no_log: true
    """)
    assert "stdout" not in run.results("Quiet")["web1"]
    assert "censored" in run.results("Quiet")["web1"]


def test_a_new_password_does_not_open_old_copies(lab: AnsibleLab) -> None:
    vault(lab)
    old = lab.read("group_vars/web/vault.yml")
    lab.write("new.txt", "another-example\n")
    lab.command(
        "ansible-vault", "rekey", "--vault-password-file", "vault.txt",
        "--new-vault-password-file", "new.txt", "group_vars/web/vault.yml",
    )  # fmt: skip
    lab.write("old.yml", old)
    opened = lab.command("ansible-vault", "view", "--vault-password-file", "vault.txt", "old.yml")
    assert SECRET in opened.out
