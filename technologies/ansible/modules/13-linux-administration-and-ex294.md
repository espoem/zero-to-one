# Module 13: Linux administration and the EX294 exam

Most playbooks do ordinary administration: packages, services, users, disks, firewall, schedules. This module shows the module for each job, its trap, and what the Red Hat exam EX294 asks.

## 1. Formal definition

Each job has a module whose state can be described as a set of facts about the host:

| Job | Module | Collection |
| :-- | :-- | :-- |
| packages | `package`, `dnf`, `apt` | `ansible.builtin` |
| package sources | `yum_repository`, `deb822_repository`, `rpm_key` | `ansible.builtin` |
| services | `systemd_service`, `service` | `ansible.builtin` |
| users and groups | `user`, `group` | `ansible.builtin` |
| schedules | `cron` | `ansible.builtin` |
| archives | `unarchive` / `archive` | `ansible.builtin` / `community.general` |
| SSH keys, mounts, firewall | `authorized_key`, `mount`, `firewalld` | `ansible.posix` |
| SELinux | `selinux`, `seboolean` / `sefcontext` | `ansible.posix` / `community.general` |
| volumes and file systems | `lvg`, `lvol`, `filesystem`, `parted` | `community.general` |

A change must survive a restart of the host. Many settings exist twice: in the running system and in a file. A module that changes only one of them gives a host that behaves differently after the next restart.

## 2. Packages and services

```yaml
- name: Add the package source
  ansible.builtin.yum_repository:
    name: shop
    description: Packages of the shop
    baseurl: https://packages.example.com/el10/
    gpgcheck: true
    gpgkey: https://packages.example.com/key.asc

- name: Install the packages
  ansible.builtin.dnf:
    name: [shop, chrony]
    state: present

- name: Start the services now and at each start of the host
  ansible.builtin.systemd_service:
    name: '{{ item }}'
    state: started
    enabled: true
  loop: [shop, chronyd]
```

`present` installs a missing package and leaves an old one alone. `latest` updates on each run, so the version depends on the day. Write a version when all hosts must be equal.

`state: started` is about now, and `enabled: true` is about the next start. You nearly always need both.

## 3. Users, keys and sudo

```yaml
- name: Create the account
  ansible.builtin.user:
    name: deploy
    groups: [wheel]
    append: true
    password: "{{ vault_deploy_password | password_hash('sha512', vault_deploy_salt) }}"

- name: Allow the key
  ansible.posix.authorized_key:
    user: deploy
    key: "{{ lookup('ansible.builtin.file', 'files/deploy.pub') }}"

- name: Allow sudo
  ansible.builtin.copy:
    content: "deploy ALL=(ALL) NOPASSWD: ALL\n"
    dest: /etc/sudoers.d/deploy
    mode: '0440'
    validate: visudo -cf %s
```

- Without `append: true`, `groups` is the complete list. The user loses all other groups.
- `password` expects a hash. A plain text is written into the file as it is, and the login does not work.
- `password_hash` without a salt takes a random one, so the task reports a change in each run. Give it a fixed salt, or set `update_password: on_create`.

## 4. Disks and mounts

The order is disk, volume group, logical volume, file system, mount:

```yaml
- name: Create the volume group
  community.general.lvg: { vg: data, pvs: /dev/vdb }

- name: Create the volume
  community.general.lvol: { vg: data, lv: shop, size: 10g }

- name: Create the file system
  community.general.filesystem: { fstype: xfs, dev: /dev/data/shop }

- name: Mount it now and at each start
  ansible.posix.mount:
    path: /srv/shop
    src: /dev/data/shop
    fstype: xfs
    state: mounted
```

`filesystem` does nothing when one of the wanted type exists already. With `force: true` it destroys the data, so never write this into a role.

`mount` with `mounted` changes both `/etc/fstab` and the running system. `present` changes only the file.

A larger `size` for `lvol` grows the volume. The file system grows too only with `resizefs: true`. A smaller one is refused without `force`.

These tasks need a real disk, so the [practice tasks](#6-practice) do not contain them. Try them in a virtual machine with an empty second disk.

## 5. Firewall, SELinux and schedules

```yaml
- name: Open HTTPS now and after a restart
  ansible.posix.firewalld:
    service: https
    permanent: true
    immediate: true
    state: enabled

- name: Allow the web server to connect to the database
  ansible.posix.seboolean:
    name: httpd_can_network_connect_db
    state: true
    persistent: true

- name: Give the folder the right label
  community.general.sefcontext:
    target: '/srv/shop(/.*)?'
    setype: httpd_sys_content_t
  notify: Apply the labels

- name: Back up each night
  ansible.builtin.cron:
    name: shop backup
    minute: '15'
    hour: '2'
    job: /usr/local/bin/shop-backup
```

- `sefcontext` only writes the rule. A handler with `restorecon -R /srv/shop` applies it to existing files.
- `cron` finds its line by `name`. A changed name creates a second line, and the old one keeps running.
- Turning SELinux off to solve a problem leaves the host without this protection. Read the denial with `ausearch -m avc` and set the label or the boolean.

Red Hat delivers **system roles** for these jobs (`redhat.rhel_system_roles`, upstream `fedora.linux_system_roles`): `storage`, `firewall`, `selinux`, `timesync`, `network` and others. They work across several versions of the system.

## 6. Practice

The exam EX294 is a practical one. You get several hosts and a list of end states. The playbooks are then applied to fresh hosts, and the result has to survive a restart. There is no internet, only the documentation on the machine, so practise with `ansible-doc` and `ansible-navigator doc`.

It also expects some work around the playbook:

- `ansible-navigator.yml` in the project, with the image and `mode: stdout`
- clone a Git repository, add files and push
- write and start a playbook in VS Code with an Ansible development container

The folder [`practice`](../examples/python/practice/README.md) has tasks with solutions. An own playbook checks the end state, as in the exam. They run in a container with Fedora:

```bash
npm run test:integration
```

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The user without his groups**

- **Naive assumption / failure mode:** `groups: [docker]` adds the user to a group.
- **Mechanism and observable signal:** the module takes the list as complete. The administrator loses `wheel` and with it `sudo`, on all hosts at once.
- **Production practice and trade-off:** `append: true` for people, and the complete list only for technical accounts where nobody else adds groups.

**Case 2: Fine until the restart**

- **Naive assumption / failure mode:** the port is open and the disk is mounted, so the task is done.
- **Mechanism and observable signal:** `firewalld` without `permanent` and a manual `mount` change only the running system. After an update of the kernel, the service is unreachable.
- **Production practice and trade-off:** set both states, and restart one test host at the end of a release of the role. This costs minutes and finds the whole class of errors.

## Expert and Niche Boundary Cases

- **The second schedule — Trigger:** the `name` of a `cron` task is changed. **Observable signal:** `crontab -l` shows two lines with the same job. **Blast radius:** the backup runs twice at the same time. **Decision/containment rule:** remove the old name with `state: absent` in the same change. Proof: [`../examples/python/test_13_practice.py`](../examples/python/test_13_practice.py) › `"test_a_renamed_schedule_leaves_the_old_one"` asserts that both lines exist after the rename.
- **A password that changes each night — Trigger:** `password_hash` is used without a salt. **Observable signal:** `changed=1` for the account in each run. **Blast radius:** the idempotence test fails, and a real change is no longer visible. **Decision/containment rule:** a fixed secret salt per account, or `update_password: on_create`. Proof: non-executable — the filter needs the crypt library of Linux; the practice run in the container compares the hashes, see [§6](#6-practice).

## Continuity

- **Previous module:** [Module 12: Operation at scale](12-operation-at-scale.md).
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 13 of 13.
- **Owned here:** [ansible · Module 13 §3 Users, keys and sudo](#3-users-keys-and-sudo).

## Interview Drill

<details><summary>What is the difference between `started` and `enabled`?</summary>

Now and the next start of the host. You normally need both. See [§2](#2-packages-and-services).

</details>

<details><summary>What does `groups` do without `append`?</summary>

It replaces all other groups of the user. See [§3](#3-users-keys-and-sudo).

</details>

<details><summary>Which value of `state` makes a mount survive a restart and active now?</summary>

`mounted`. See [§4](#4-disks-and-mounts).

</details>

<details><summary>You wrote an SELinux rule with `sefcontext`. Why is access still denied?</summary>

The rule is not applied to existing files yet. Run `restorecon`. See [§5](#5-firewall-selinux-and-schedules).

</details>

<details><summary>Which help is available in the exam?</summary>

The documentation on the machine, such as `ansible-doc`. There is no internet. See [§6](#6-practice).

</details>
