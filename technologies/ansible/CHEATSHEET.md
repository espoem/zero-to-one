# Ansible cheatsheet

Commands and patterns by situation. The modules explain the reasons.

## 1. Look before you run

| Question                               | Command                                                 |
| :------------------------------------- | :------------------------------------------------------ |
| Which hosts does a pattern select?     | `ansible 'web:&prod' --list-hosts`                      |
| Which values has a host?               | `ansible-inventory --host web1` (only the inventory)    |
| How are the groups nested?             | `ansible-inventory --graph`                             |
| Which settings are changed, and where? | `ansible-config dump --only-changed`                    |
| Which options has a module?            | `ansible-doc ansible.builtin.copy`                      |
| What would change?                     | `ansible-playbook site.yml --check --diff --limit web1` |

## 2. Run

| Goal                             | Option                              |
| :------------------------------- | :---------------------------------- |
| Only some hosts                  | `--limit web1,web2`                 |
| Only some tasks                  | `--tags deploy`, `--skip-tags slow` |
| Continue at a task               | `--start-at-task "Name"`            |
| Ask before each task             | `--step`                            |
| Typed values                     | `-e '{"debug": false}'`             |
| Run handlers also after an error | `--force-handlers`                  |
| More hosts at once               | `--forks 20`                        |

## 3. Exit codes

| Code | Meaning                                           |
| :--- | :------------------------------------------------ |
| 0    | No failure, also when `hosts:` matched no host    |
| 1    | General error, also when `--limit` leaves no host |
| 2    | A host failed                                     |
| 4    | A host was unreachable                            |

## 4. Variables from weak to strong

`defaults/` of a role → groups → host → facts → play → `vars/` of a role → block → task → `include_vars` → `set_fact`, `register` → parameters of a role → `-e`

## 5. Tasks that tell the truth

| Case                           | Setting                                                      |
| :----------------------------- | :----------------------------------------------------------- |
| Command that only reads        | `changed_when: false`, `check_mode: false`                   |
| Command that creates a file    | `creates: /path`                                             |
| Own condition for an error     | `failed_when: result.rc != 0 or 'degraded' in result.stdout` |
| Wait until it is healthy       | `until`, `retries`, `delay`                                  |
| Check a file before it is used | `validate: visudo -cf %s`                                    |
| Value in a shell command       | `{{ name \| quote }}`                                        |

## 6. Rolling release

```yaml
- hosts: web
  serial: [1, '25%', '100%']
  max_fail_percentage: 0
  tasks:
    - block:
        - {
            name: Take out,
            ansible.builtin.command: 'lbctl disable {{ inventory_hostname }}',
            delegate_to: lb1,
            changed_when: true,
          }
        - { name: Install, ansible.builtin.include_role: { name: shop } }
        - { name: Restart now and not at the end, ansible.builtin.meta: flush_handlers }
        - {
            name: Check,
            ansible.builtin.uri:
              { url: 'http://{{ ansible_host | default(inventory_hostname) }}/health' },
            register: health,
            until: health is succeeded,
            retries: 10,
            delay: 3,
          }
      rescue:
        - {
            name: Stop here,
            ansible.builtin.fail:
              { msg: '{{ ansible_failed_result.msg | default("Not healthy") }}' },
          }
    - {
        name: Put back,
        ansible.builtin.command: 'lbctl enable {{ inventory_hostname }}',
        delegate_to: lb1,
        changed_when: true,
      }
```

## 7. Vault

| Goal         | Command                                                  |
| :----------- | :------------------------------------------------------- |
| New file     | `ansible-vault create group_vars/prod/vault.yml`         |
| Edit         | `ansible-vault edit <file>`                              |
| One value    | `ansible-vault encrypt_string --name vault_token`        |
| New password | `ansible-vault rekey <file>`, and change the secrets too |
| Run          | `--vault-password-file <file>` or `--ask-vault-pass`     |

## 8. Collections and quality

| Goal            | Command                                                 |
| :-------------- | :------------------------------------------------------ |
| Install         | `ansible-galaxy collection install -r requirements.yml` |
| New role        | `ansible-galaxy role init <name>`                       |
| Lint            | `ansible-lint -p`                                       |
| Test a role     | `molecule test`                                         |
| Run in an image | `ansible-navigator run site.yml --mode stdout`          |
