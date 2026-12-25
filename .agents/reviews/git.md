# Review: technologies/git

## Findings of the author's own checks

| Finding | Resolution |
| :-- | :-- |
| The first version of the model claimed that `--force-if-includes` never removes a published commit of another person. The model checker found a counterexample in five steps: Bob pushes, Ada fetches, rebases, amends his commit and pushes | The implementation was right and the claim was too strong. A test with real Git 2.56.1 shows the same result. The invariant now covers commits that Ada never integrated, and Module 06 §4 and an expert case describe the remaining risk |

## Environment

The scenarios run with the installed Git, which was 2.56.1 on 2026-12-25. Each one uses a temporary repository without the configuration and the `GIT_*` variables of the caller.

## Sources of the texts

Cheap OpenCode models drafted 50 questions and the glossary terms of Modules 01 to 10. The author read all of them, corrected about 20 and wrote the rest. Two corrections came from a trial with real Git:

| Draft or text | Result of the trial |
| :-- | :-- |
| A plain rebase onto a branch with copies of the commits applies them again | Git skips commits whose change is already there. The question now uses a squashed commit |
| Module 07 said that `git bisect run` blames a commit when the script does not exist | Since Git 2.36, Git tests a good commit first and stops with `bogus exit code 127`. The module is corrected, and a test covers it |

## Preliminary reading by Haiku (2026-12-25)

The operator asked to work on the open points with Haiku until the second gate is available. Two Haiku readers went through all modules and the questions. The author checked each finding with a source or a run. This is **not** the second gate, because Haiku is from the same model family as the author.

| Confirmed finding | Correction |
| :-- | :-- |
| Module 11 said that `push.recurseSubmodules=check` asks the server of the submodule | A trial with an unreachable server gives the same answer. Git looks only at remote-tracking branches |
| Module 08 said that a shallow clone has no tags | It has the tags on fetched commits. Modules 08 and 11 say so |
| Module 06 did not say that the model has no plain `--force-with-lease` | The text names the limit |
| The test for `-s ours` compared only names of files | It compares the trees |

Rejected: the doubts about Git 2.98 (`squash`, blame, host name, `--ref-storage-format`). Its release notes confirm all of them.

## Second gate: Sonnet (2026-12-25)

The operator decided to use Sonnet as the second gate of this track, because the Ember council was not available. Sonnet is from the same model family as the author, so this reading is less independent than Ember or Neon. The author checked each finding with a run.

| Confirmed finding | Correction |
| :-- | :-- |
| Module 09 took `filter.<name>.required` as protection for clones without the filter | The setting is missing there too. The text asks for a check in the pipeline |
| Module 11 said that a registered repository uses the geometric strategy | It uses the incremental one; the geometric one is for the others |
| Module 03 said that `branch -d` compares with the upstream or `HEAD` | `HEAD` counts only without an upstream |
| `PUSH_ACCEPTED` allowed a fast-forward before it looked at the lease | The algorithm, the implementation and the mutant check the lease first; a test with real Git covers it |
| Q-GIT-025 and Module 05 did not say how the colleague pulls | They name `pull.rebase=false` |
| The test of a partial commit in Module 02 left untracked files on the disk | `--include-untracked` |
| Module 05 said that `git history` runs no hooks | No hooks for commits or rewrites |

The first verdict was FAIL. All confirmed findings are corrected. Sonnet did not read the corrected texts again.

## Second gate: Antigravity Neon (2026-12-25)

Neon (medium effort) had quota again, so it read all modules, the cheatsheet and the question bank as well, without tools and in 20 parts. The author checked the findings with Git 2.56.1 or in the sources and corrected about 45 places. The most important ones:

| Confirmed finding | Correction |
| :-- | :-- |
| Modules 03 and 07 and the cheatsheet sent readers to the reflog of a deleted branch | It is deleted with the branch; the texts name the log of `HEAD` and `git fsck` |
| Module 03 moved a branch with `update-ref` without a warning about worktrees | The next commit in such a worktree would undo the change; the text says so |
| Module 09 took `user.useConfigOnly` as protection against a global address | The global address has to be removed first |
| Module 11 promised two weeks to rescue an object | The age counts from the time when it was written |
| Module 02 took the rest of a partial commit back with `stash pop` before the commit | Commit first; lines that touch each other still give a conflict |
| Q-GIT-038 started a rebase during an unfinished merge | The merge is aborted first |

Rejected after a check: Git 2.98, `git history squash`, the default file for `blame` and `includeIf` by host name exist in the release notes; `bisect run` stops with `bogus exit code` for 126 and 127; `git pull` stops since 2.33.1, as the source of 2.33.0 and 2.33.1 shows. Neon then read the corrections as a diff: PASS. Its one finding, about staged new files after `stash pop`, was confirmed with a run and corrected.

## Open

The Ember council has not read this track. Sonnet read it instead. The weekly limit of OpenCode Go was used up on 2026-12-25.
