# Module 09: Secrets and Vault

A playbook needs passwords, and its repository is read by many people. Vault encrypts them in the repository. Masking and `no_log` keep them out of the output.

## 1. Formal definition

**Vault** encrypts a file or a single value with a password. The format is text and starts with a line such as `$ANSIBLE_VAULT;1.1;AES256`. The key comes from the password and a random salt through PBKDF2 with 10 000 rounds of SHA-256. The content is encrypted with AES in counter mode, and an HMAC finds any change.

10 000 rounds are few for today. Somebody who has a copy of the repository can try many passwords per second. The protection therefore depends on the password: let a program create a long random one.

```bash
ansible-vault create group_vars/prod/vault.yml
ansible-vault edit group_vars/prod/vault.yml
ansible-vault encrypt_string --name 'vault_db_password'
ansible-vault rekey group_vars/prod/vault.yml
```

## 2. Order in the files

Encrypt whole files and give the names a prefix. A readable file refers to them:

```yaml
# group_vars/prod/main.yml
db_password: '{{ vault_db_password }}'

# group_vars/prod/vault.yml (encrypted)
vault_db_password: example
```

A search for `db_password` then finds the place, although the value itself is encrypted.

**Vault ids** separate passwords for environments: `--vault-id prod@prompt --vault-id dev@dev.txt`. The id is only a hint. By default Ansible tries all given passwords for each file. `vault_id_match = true` uses only the matching one.

## 3. Where the password comes from

| Source | Use |
| :-- | :-- |
| `--ask-vault-pass` | a person |
| `--vault-password-file file` | a pipeline that writes the file from its own secret store |
| the same with an executable file | the file is started and prints the password, for example from a password manager |

The other way is to keep no secret in the repository and read it at run time with a lookup from a secret store, such as `community.hashi_vault.vault_kv2_get`. This gives rotation, access rules and a log of the reads. In exchange, the playbook works only when the store is reachable.

## 4. Masked output

Since `ansible-core` 2.22, Ansible knows certain values as **secrets** and writes `$REDACTED$` in their place: on the screen, in the log file, in callbacks and in the module log on the host. Registered automatically are decrypted Vault contents, options with `no_log`, and passwords from a prompt. Other values can be added:

```yaml
- name: Get a token
  ansible.builtin.command: get-token
  register: token
  changed_when: false
  no_log: true

- name: Mark the token as a secret
  ansible.builtin.set_fact:
    api_token: '{{ token.stdout | ansible.builtin.register_secret }}'
  no_log: true
```

Masking compares text. A value that was changed, for example by Base64 or as part of a hash, is a different text and stays readable. Files on the host contain the real value of course.

**Then vs now:** before 2.22, only `no_log` protected the output, and a Vault value in a `debug` task or in `--diff` was printed. If your playbooks also run with an older version, `no_log` is still necessary. It also stays necessary for a secret that a task creates or reads from a server, because Ansible does not know that it is one. Tools that looked for the text `VALUE_SPECIFIED_IN_NO_LOG_PARAMETER` have to be changed.

## 5. What stays on the host

- The module file with its options lies in the temporary folder for a moment. With pipelining, it goes over the connection without a file, see [Module 12](12-operation-at-scale.md#2-less-waiting).
- A command line is visible in the process list for all users of the host. Pass a secret through a file or `stdin`, not as an argument.
- A `template` with `backup: true` leaves old files with old passwords.
- A fact cache can contain values that were set with `cacheable: true`.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The new password that changed nothing**

- **Naive assumption / failure mode:** `ansible-vault rekey` makes a leaked password worthless.
- **Mechanism and observable signal:** the old versions of the file are in the history of Git and open with the old password. The secrets inside are the same.
- **Production practice and trade-off:** change the secrets themselves, then the password. This takes work in each system that uses them.

**Case 2: The log of the pipeline**

- **Naive assumption / failure mode:** the token is encrypted in the repository, so it is safe.
- **Mechanism and observable signal:** a task built a header with `b64encode` and failed. The error output contained the header, and the log is kept for a year.
- **Production practice and trade-off:** `no_log: true` on each task that handles a transformed secret. An error is then harder to understand, so limit it to these tasks.

## Expert and Niche Boundary Cases

- **A transformed secret — Trigger:** a playbook prints a value that was encoded. **Observable signal:** the output has readable Base64 instead of `$REDACTED$`. **Blast radius:** everybody with access to the log. **Decision/containment rule:** register the result of the transformation as well, or use `no_log`. Proof: [`../examples/python/test_09_secrets.py`](../examples/python/test_09_secrets.py) › `"test_a_decrypted_value_is_masked_in_the_output_but_not_after_a_transformation"` asserts that the plain value is masked and the encoded one is not.
- **An old copy after a new password — Trigger:** a person who left the team still has a clone. **Observable signal:** the old password opens the old file. **Blast radius:** all secrets that were in it and are still valid. **Decision/containment rule:** treat the departure like a leak: change the secrets. Proof: [`../examples/python/test_09_secrets.py`](../examples/python/test_09_secrets.py) › `"test_a_new_password_does_not_open_old_copies"` asserts that the old copy still opens with the old password.

## Continuity

- **Previous module:** [Module 08: Strategies, batches and delegation](08-strategies-batches-and-delegation.md).
- **Next module:** [Module 10: Checks, lint and Molecule](10-checks-lint-and-molecule.md) finds errors before a playbook reaches a host.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 9 of 13.
- **Owned here:** [ansible · Module 09 §4 Masked output](#4-masked-output).

## Interview Drill

<details><summary>Is it safe to put a Vault file into a public repository?</summary>

Only as safe as its password: the key derivation is weak for today. Better do not. See [§1](#1-formal-definition).

</details>

<details><summary>A colleague leaves. Is `rekey` enough?</summary>

No. The old copies open with the old password, so the secrets have to change. See [§1](#1-formal-definition).

</details>

<details><summary>What does Ansible 2.22 mask by itself?</summary>

Vault contents, `no_log` options and passwords from a prompt, but not a transformed value. See [§4](#4-masked-output).

</details>

<details><summary>Why the prefix `vault_`?</summary>

A readable file refers to the encrypted name, so a search finds the place. See [§2](#2-order-in-the-files).

</details>

<details><summary>Why is a password on a command line a risk?</summary>

Other users of the host see it in the process list. See [§5](#5-what-stays-on-the-host).

</details>
