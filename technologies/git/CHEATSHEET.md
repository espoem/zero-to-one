# Git cheatsheet

Commands by situation. The modules explain the reasons.

## 1. See the state

| Question                        | Command                              |
| :------------------------------ | :----------------------------------- |
| What goes into the next commit? | `git diff --staged`                  |
| What is not staged?             | `git diff`                           |
| How far am I from the server?   | `git fetch && git status -sb`        |
| What did this branch change?    | `git diff main...HEAD`               |
| Which commits are only here?    | `git log --oneline main..HEAD`       |
| Where does a setting come from? | `git config get --show-origin <key>` |

## 2. Undo

| Situation | Command | Danger |
| :-- | :-- | :-- |
| Unstage a file | `git restore --staged <file>` | None |
| Throw away an edit | `git restore <file>` | The edit is lost |
| Change the last commit, not pushed | `git commit --amend` | New id |
| Remove the last commit, keep the changes | `git reset --soft HEAD~` | None |
| Remove the last commit and the changes | `git reset --hard HEAD~` | Edits that are not committed are lost too |
| Undo a published commit | `git revert <commit>` | None |
| Undo a published merge | `git revert -m 1 <merge>` | A second merge brings nothing back |

## 3. Combine and move

| Goal | Command |
| :-- | :-- |
| Bring a branch up to date, own branch | `git fetch && git rebase origin/main` |
| Move only the new commits | `git rebase --onto <new base> <old base> <branch>` |
| Fold a correction into an older commit | `git commit --fixup <commit>`, then `git rebase --autosquash <base>` |
| Copy one fix | `git cherry-pick -x <commit>` |
| Stop a merge or a rebase | `git merge --abort`, `git rebase --abort` |
| Test a merge without files | `git merge-tree --write-tree <a> <b>` |

## 4. Push

| Situation                         | Command                                           |
| :-------------------------------- | :------------------------------------------------ |
| First push of a branch            | `git push -u origin HEAD`                         |
| After a rebase of your own branch | `git push --force-with-lease --force-if-includes` |
| Branch and tag together           | `git push --atomic origin main v1.4.0`            |
| Delete a branch on the server     | `git push origin --delete <branch>`               |

## 5. Search and rescue

| Goal | Command |
| :-- | :-- |
| Find the commit that broke it | `git bisect start <bad> <good>`, then `git bisect run <script>` |
| When did this text appear or disappear? | `git log -S'<text>'` |
| History of a function | `git log -L :<function>:<file>` |
| Where was the branch before? | `git reflog show <branch>` |
| Bring back a deleted branch | `git branch <name> <id>`, with the id from `git reflog` or `git fsck`; the log of the branch is gone |
| Find objects without a name | `git fsck --lost-found` |

## 6. Clone less

| Need | Command |
| :-- | :-- |
| One build | `git clone --depth=1 <url>` |
| Work with the full history | `git clone --filter=blob:none <url>` |
| Only some folders | `git clone --filter=blob:none --sparse <url>`, then `git sparse-checkout set <folder>` |
| A second branch at the same time | `git worktree add ../<folder> <branch>` |
| Submodules too | `git clone --recurse-submodules <url>` |

## 7. Settings to start with

```bash
git config set --global init.defaultBranch main
git config set --global pull.ff only
git config set --global push.autoSetupRemote true
git config set --global push.useForceIfIncludes true
git config set --global fetch.prune true
git config set --global merge.conflictStyle zdiff3
git config set --global rerere.enabled true
```

## 8. Ranges

| Expression | Meaning |
| :-- | :-- |
| `HEAD~2` | Two steps back along the first parents |
| `HEAD^2` | Second parent of a merge |
| `a..b` | Reached by `b` and not by `a` |
| `a...b` | `log`: only one of them reaches it. `diff`: changes of `b` since the common ancestor |
| `:/<text>` | The newest commit whose message matches |

## 9. A secret was pushed

1. Revoke it at the service.
2. Read the logs of the service.
3. Rewrite the history only when you must, and ask everybody for a new clone.
