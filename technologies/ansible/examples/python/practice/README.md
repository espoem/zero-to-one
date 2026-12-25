# Practice: administration tasks

Each task describes an end state. Write an own playbook first, then compare it with the file in `solutions`. The playbook with the same number in `verify` checks the result from outside.

| Task | End state |
| :-- | :-- |
| 01 | The package source `shop` exists and is switched off. The packages `acl`, `cronie` and `sudo` are installed |
| 02 | The account `deploy` is in `release` and `wheel`, has a hashed password and uses `sudo` without a password |
| 03 | New files in `/srv/release` belong to the group `release`. The account `nobody` can list the folder |
| 04 | `deploy` runs `/usr/local/bin/shop-backup` each night at 02:15 |
| 05 | An archive of `/etc/sudoers.d` exists and is unpacked in `/srv/restore` |
| 06 | `/root/report.txt` contains the system, the memory and `NONE` for a missing second disk |

```bash
mise exec -- npm run test:integration
```

The script [`run.sh`](run.sh) runs in a container with Fedora 45. It installs Ansible, applies each solution twice, expects no change in the second run, and then starts the check. To test your own solution, replace the file in `solutions`.
