# Review: technologies/ansible

## Findings of the author's own checks

| Finding | Resolution |
| :-- | :-- |
| The rollback of the demo installed the broken version again. The version came with `-e`, which wins over the `vars` of the role in the `rescue` block | The demo passes the value under another name. A test, an expert case in Module 04 and a question cover it |
| The author expected that failures add up across batches, because the source divides all failed hosts by the size of the batch | Real runs show that each batch starts at zero. The algorithm follows the runs, and a test compares both in five cases |
| `ansible-core` 2.22 has no `json` callback | The tests use an own callback, which Module 11 explains |
| `~` in the paths of Ansible comes from the account and not from `HOME` | The lab sets absolute paths for temporary files and asynchronous jobs |
| The syllabus missed the administration tasks of EX294 | Module 13 and the practice tasks were added |

## Sources of the texts

The author wrote all texts and questions. No cheap model drafted anything, because the weekly limit of OpenCode Go was used up on 2026-12-25.

## Preliminary reading by Haiku (2026-12-25)

The operator asked to work on the open points with Haiku until the second gate is available. Two Haiku readers went through all modules and the questions. The author checked each finding with a source or a run. This is **not** the second gate, because Haiku is from the same model family as the author.

| Confirmed finding | Correction |
| :-- | :-- |
| Module 02 put `host_pattern_mismatch` into `[defaults]`, where Ansible ignores it without a message | The setting stands in `[inventory]`, and a new test compares both sections |
| Module 03 gave exit code 1 for a missing inventory | It is only a warning with code 0. The table now also names the wrong option (2) and the wrong syntax (4) |
| The cheatsheet said that a run without a matching host ends with 0 | This is true for `hosts:`. `--limit` without a host ends with 1 |
| The test of the rollback did not try the advised way | It maps the outer value to the parameter and checks both versions |
| Module 02 called the group with the priority a parent of the other group | It is another group that is less deep |

Rejected: the doubts about the versions of the deprecations, the trust in templates and `no_log`. The changelogs of 2.20 to 2.22 confirm the texts.

**Module 13 in a container:** a Haiku agent ran the tasks for users, groups, passwords, keys, sudo, `cron`, `firewalld` and `systemd_service` twice in Fedora 45 with systemd and `NET_ADMIN`. All statements about them held. `chronyd` cannot start there without `CAP_SYS_TIME`. Storage and SELinux passed only the check of the syntax.

## Second gate: Sonnet (2026-12-25)

The operator decided to use Sonnet as the second gate of this track, because the Ember council was not available. Sonnet is from the same model family as the author, so this reading is less independent than Ember or Neon. The author checked each finding in the sources or with a run.

| Confirmed finding | Correction |
| :-- | :-- |
| The rolling release in the cheatsheet checked the health before the handlers ran | `flush_handlers` and a repeated check |
| The loop for users in Module 05 had `groups` without `append` | `append: true` |
| Module 01 said that a wrong `regexp` adds a line in each run | Only a new value adds one |
| Module 02 said that values below `:vars` are always text | 2.22.1 converts them, unlike its documentation |
| Module 04 advised an ad hoc command that does not know roles and plays | The text names the limit |
| Q-EX294-045 asked for a second default | One is enough |
| Module 10 said that `command` is always skipped in check mode | Not with `creates` or `removes` |
| Module 11 gave the old callbacks to `ansible-core` | They belong to Ansible 2.9 |
| The template in Module 05 failed for a host without `ansible_host` | It has a default |

The first verdict was FAIL. All confirmed findings are corrected. Sonnet did not read the corrected texts again.

## Second gate: Antigravity Neon (2026-12-25)

Neon (medium effort) had quota again and read the track without tools, in parts. The author checked the disputed findings with ansible-core 2.22.1 or in its sources and corrected about 50 places, with the question bank and the cheatsheet. The most important ones:

| Confirmed finding | Correction |
| :-- | :-- |
| Module 06 said that `fail` in a `rescue` stops the release | With batches of two hosts, the next batch started; `max_fail_percentage: 0` stops it |
| Module 04 took a type in the argument specification as a cure for `-e flag=false` | The value stays the text `false` |
| Module 07 said that a role runs only once in a play | `import_role` and `include_role` run it each time |
| Module 05 did not say where `is file` looks, and that `default(…, true)` replaces `false` and `0` | It says both |
| The pseudocode in Module 08 compared a share with a percentage | It compares whole numbers, as the implementations do |

Rejected after a run: `lineinfile` does not add the same line twice; `until: result.finished` is a boolean; the strategy `free` does warn about `max_fail_percentage`. Neon then read the corrections as a diff: PASS.

## Open

- The Ember council has not read this track, for the same reason. Sonnet read it instead.
- Storage and SELinux were not run. They need a virtual machine. The modules follow the documentation of the collections.
