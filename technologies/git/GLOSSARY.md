# Git glossary

Terms of this track in English and Czech. The English term stands in the Czech column when Czech engineers normally use it.

## 1. Objects, commits and ids (Module 01)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Object store** | **objektové úložiště** | A map from an object id to an immutable object. | [Module 01](./modules/01-objects-commits-and-ids.md#1-formal-definition) |
| **Blob** | _blob_ | An object that stores the bytes of one file and not its name or permissions. | [Module 01](./modules/01-objects-commits-and-ids.md#1-formal-definition) |
| **Tree** | **strom** | An object that lists names, modes and ids for one folder and does not know its own name. | [Module 01](./modules/01-objects-commits-and-ids.md#1-formal-definition) |
| **Commit** | _commit_ | An object with one tree, zero or more parents, author, committer and message, and it stores a complete snapshot. | [Module 01](./modules/01-objects-commits-and-ids.md#1-formal-definition) |
| **Annotated tag** | **anotovaný tag** | An object that stores one target object, a name, a tagger and a message. | [Module 01](./modules/01-objects-commits-and-ids.md#1-formal-definition) |
| **Object id** | **id objektu** | A hash of the object kind, the byte length and the content, used as the object's name. | [Module 01](./modules/01-objects-commits-and-ids.md#2-how-an-id-is-computed) |
| **Object format** | **formát objektů** | The single hash function that a repository uses for all its objects, SHA-1 or SHA-256. | [Module 01](./modules/01-objects-commits-and-ids.md#4-sha-1-and-sha-256) |
| **Patch id** | **patch-id** | A value computed from a change that lets you compare changes instead of commit ids. | [Module 01](./modules/01-objects-commits-and-ids.md#study-cases-common-failure-modes-vs-production-practice) |

## 2. Index, working tree and undo (Module 02)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Index** | _index_ | The tree that holds the content of the next commit and is changed by `add`, `rm` and `restore --staged`. | [Module 02](./modules/02-index-working-tree-and-undo.md#1-formal-definition) |
| **Working tree** | **pracovní strom** | The tree that holds the files on the disk and is changed by your editor, `restore` and `switch`. | [Module 02](./modules/02-index-working-tree-and-undo.md#1-formal-definition) |
| **HEAD** | _HEAD_ | The tree that holds the last commit and is changed by `commit`, `reset` and `switch`. | [Module 02](./modules/02-index-working-tree-and-undo.md#1-formal-definition) |
| **Staging** | _staging_ | The act of copying the content of a file into the object store and recording its id in the index with `git add`. | [Module 02](./modules/02-index-working-tree-and-undo.md#2-staging) |
| **Untracked file** | **nesledovaný soubor** | A file that Git does not track; ignore rules apply only to such files. | [Module 02](./modules/02-index-working-tree-and-undo.md#3-ignore-rules) |
| **Ignore rule** | **pravidlo v .gitignore** | A pattern in `.gitignore` that applies only to files that Git does not track. | [Module 02](./modules/02-index-working-tree-and-undo.md#3-ignore-rules) |
| **Revert** | _revert_ | The command `git revert` that undoes a published commit by creating a new commit. | [Module 02](./modules/02-index-working-tree-and-undo.md#4-undo-a-change) |
| **Stash** | _stash_ | A stored state of the index and the working tree, saved as commits by `git stash push`, which then cleans both trees. | [Module 02](./modules/02-index-working-tree-and-undo.md#5-stash) |
| **Rename detection** | **detekce přejmenování** | The comparison of deleted and added files that reports a rename when they are similar enough, by default at least 50 %. | [Module 02](./modules/02-index-working-tree-and-undo.md#6-renames) |

## 3. Branches, refs and the reflog (Module 03)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Ref** | _ref_ | A ref is a name that points to an object. | [Module 03](./modules/03-branches-refs-and-reflog.md#1-formal-definition) |
| **Branch** | **větev** | A branch is a name for one commit, and its commits are all commits that can be reached from it through the parents. | [Module 03](./modules/03-branches-refs-and-reflog.md#1-formal-definition) |
| **Detached HEAD** | _detached HEAD_ | A detached HEAD is the state where HEAD points directly to a commit, so committing in this state does not move any branch. | [Module 03](./modules/03-branches-refs-and-reflog.md#2-head-and-the-detached-state) |
| **Upstream** | _upstream_ | The upstream of a branch is its tracking branch, which the expression topic@{upstream} selects. | [Module 03](./modules/03-branches-refs-and-reflog.md#3-select-commits) |
| **Reflog** | _reflog_ | The reflog is the local log in each clone of where its refs pointed before. | [Module 03](./modules/03-branches-refs-and-reflog.md#5-the-reflog) |
| **git update-ref** | _git update-ref_ | git update-ref is the command that moves a ref only when it still has the specified old value. | [Module 03](./modules/03-branches-refs-and-reflog.md#6-move-a-ref-safely-in-a-script) |

## 4. Merging and conflicts (Module 04)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **merge base** | _merge base_ | A common ancestor that no other common ancestor can reach. | [Module 04](./modules/04-merging-and-conflicts.md#1-formal-definition) |
| **common ancestor** | **společný předek** | A commit that both commits can reach. | [Module 04](./modules/04-merging-and-conflicts.md#1-formal-definition) |
| **three-way merge** | **třícestné sloučení** | A merge that compares the base, our version and their version of each part of a file. | [Module 04](./modules/04-merging-and-conflicts.md#1-formal-definition) |
| **fast-forward** | _fast-forward_ | A merge where our branch is an ancestor of the other branch and Git moves the branch name forward without a merge commit. | [Module 04](./modules/04-merging-and-conflicts.md#1-formal-definition) |
| **conflict** | **konflikt** | A state where both sides changed the same place and only a person knows what the result should be. | [Module 04](./modules/04-merging-and-conflicts.md#1-formal-definition) |
| **first parent** | **první rodič** | The first parent of a merge commit is the branch that you were on. | [Module 04](./modules/04-merging-and-conflicts.md#5-the-two-parents) |
| **generation number** | **generační číslo** | A number stored in the commit-graph file for each commit that shortens the ancestor walk. | [Module 04](./modules/04-merging-and-conflicts.md#2-find-the-merge-base) |
| **merge queue** | _merge queue_ | A practice where each change waits for one more pipeline before `main` moves. | [Module 04](./modules/04-merging-and-conflicts.md#study-cases-common-failure-modes-vs-production-practice) |

## 5. Rewriting history (Module 05)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **rebase** | _rebase_ | A command that takes the commits of a range in order, applies each change to a new base, and moves the branch to the last new commit. | [Module 05](./modules/05-rewriting-history.md#1-formal-definition) |
| **fixup** | _fixup_ | A correction commit recorded with `git commit --fixup <commit>`; `git rebase --autosquash` sorts it into the commit it corrects. | [Module 05](./modules/05-rewriting-history.md#2-clean-up-before-a-review) |
| **rebase --onto** | _rebase --onto_ | A form of rebase that names the copied range exactly, so a branch that started on another topic branch moves without the commits of that branch. | [Module 05](./modules/05-rewriting-history.md#3-move-a-branch-to-another-base) |
| **--update-refs** | _--update-refs_ | A rebase option that moves the other branches that point into the rewritten range, which helps with a stack of branches. | [Module 05](./modules/05-rewriting-history.md#3-move-a-branch-to-another-base) |
| **hard reset** | _hard reset_ | A reset mode that moves the branch, the index and the working tree; uncommitted edits are lost. | [Module 05](./modules/05-rewriting-history.md#4-reset) |
| **cherry-pick** | _cherry-pick_ | A command that copies one change to the current branch, for example a fix to a release branch. | [Module 05](./modules/05-rewriting-history.md#6-cherry-pick) |
| **git history** | _git history_ | An experimental command since Git 2.54 that rewrites one commit and moves all local branches above it; it refuses when a replayed commit is a merge or a conflict would appear. | [Module 05](./modules/05-rewriting-history.md#7-git-history) |

## 6. Remotes, fetch, push and force (Module 06)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Tracking branch** | **sledovací větev** | A tracking branch is the last state of the server that your clone has seen, and it can be old. | [Module 06](./modules/06-remotes-fetch-push-and-force.md#1-formal-definition) |
| **Fetch** | _fetch_ | `git fetch` downloads missing objects and moves tracking branches without touching your branches or your files. | [Module 06](./modules/06-remotes-fetch-push-and-force.md#2-fetch-and-pull) |
| **Pull** | _pull_ | `git pull` is a fetch followed by a merge or a rebase of the current branch. | [Module 06](./modules/06-remotes-fetch-push-and-force.md#2-fetch-and-pull) |
| **Atomic push** | _atomic push_ | `git push --atomic` asks the server to move all names in the push or none of them, and the server has to support this option. | [Module 06](./modules/06-remotes-fetch-push-and-force.md#3-push) |
| **Force push** | _force push_ | A force push replaces a branch on the server even when the update is not a fast-forward, which is needed after a rebase or an amend. | [Module 06](./modules/06-remotes-fetch-push-and-force.md#4-force-pushes) |
| **Force-with-lease** | _force-with-lease_ | `--force-with-lease` lets the server move a branch only when the branch is still where your tracking branch says it is. | [Module 06](./modules/06-remotes-fetch-push-and-force.md#4-force-pushes) |
| **Force-if-includes** | _force-if-includes_ | `--force-if-includes` looks in the reflog of your branch for the commit of the tracking branch when used with a lease, and it has no effect without a lease. | [Module 06](./modules/06-remotes-fetch-push-and-force.md#4-force-pushes) |

## 7. Investigating and recovering (Module 07)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Bisection** | **bisekce** | A search that finds a bad commit whose parents are all good by testing a commit that splits the remaining candidates in half. | [Module 07](./modules/07-investigating-and-recovering.md#1-formal-definition) |
| **git bisect run** | _git bisect run_ | A command that runs a script on each tested commit and reads the script exit code to decide whether the commit is good, bad or skipped. | [Module 07](./modules/07-investigating-and-recovering.md#2-bisect) |
| **Exit code 125** | **návratový kód 125** | The exit code that tells `git bisect run` the commit cannot be tested, so Git skips it. | [Module 07](./modules/07-investigating-and-recovering.md#2-bisect) |
| **git log -S** | _git log -S_ | A history search that shows commits where the number of occurrences of a text changes. | [Module 07](./modules/07-investigating-and-recovering.md#3-search-the-history) |
| **git log -G** | _git log -G_ | A history search that shows commits whose changed lines match a regular expression. | [Module 07](./modules/07-investigating-and-recovering.md#3-search-the-history) |
| **git blame** | _git blame_ | A command that names the last change to each line of a file. | [Module 07](./modules/07-investigating-and-recovering.md#3-search-the-history) |
| **blame.ignoreRevsFile** | _blame.ignoreRevsFile_ | A Git setting that names a file listing commits that blame should ignore. | [Module 07](./modules/07-investigating-and-recovering.md#3-search-the-history) |

## 8. Team workflows and releases (Module 08)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Stable branch** | **stabilní větev** | A branch where each commit on its first-parent line passed the checks. | [Module 08](./modules/08-team-workflows-and-releases.md#1-formal-definition) |
| **Trunk-based development** | _trunk-based development_ | A workflow with main as the only long-lived branch, for teams that release often and hide unfinished work behind a flag. | [Module 08](./modules/08-team-workflows-and-releases.md#1-formal-definition) |
| **Release branch** | _release branch_ | A long-lived branch for one version, used when customers run several versions. | [Module 08](./modules/08-team-workflows-and-releases.md#1-formal-definition) |
| **Squash merge** | _squash merge_ | An integration way that puts all commits of a branch into one new commit on main. | [Module 08](./modules/08-team-workflows-and-releases.md#2-three-ways-to-integrate-a-change) |
| **Trailer** | _trailer_ | A line such as Fixes: #123 or Reviewed-by: at the end of a commit message, which a script can read to build release notes. | [Module 08](./modules/08-team-workflows-and-releases.md#3-commits-that-help-a-reader) |
| **Lightweight tag** | **lehký tag** | A tag that contains only the name of a commit. | [Module 08](./modules/08-team-workflows-and-releases.md#4-tags-and-versions) |
| **Range-diff** | _range-diff_ | A command that pairs the old and new commits of a rewritten branch and shows only what changed between them. | [Module 08](./modules/08-team-workflows-and-releases.md#6-compare-two-versions-of-a-branch) |

## 9. Configuration, attributes and rerere (Module 09)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Configuration** | **konfigurace** | Configuration is read from System, Global, Local, Worktree and Command scopes, and for a setting with one value the last value read wins. | [Module 09](./modules/09-configuration-attributes-and-rerere.md#1-formal-definition) |
| **includeIf** | _includeIf_ | An `includeIf` directive reads another configuration file only when its condition holds, and the included file takes the place of the include line. | [Module 09](./modules/09-configuration-attributes-and-rerere.md#2-different-settings-for-different-folders) |
| **.gitattributes** | _.gitattributes_ | `.gitattributes` gives properties to paths in a project file that every clone gets. | [Module 09](./modules/09-configuration-attributes-and-rerere.md#4-attributes) |
| **Union merge** | _union merge_ | `merge=union` makes a merge keep the lines of both sides for matching paths. | [Module 09](./modules/09-configuration-attributes-and-rerere.md#4-attributes) |
| **Clean filter** | _clean filter_ | A clean filter changes a file on its way into the store. | [Module 09](./modules/09-configuration-attributes-and-rerere.md#5-filters) |
| **Smudge filter** | _smudge filter_ | A smudge filter changes a file on its way out of the store. | [Module 09](./modules/09-configuration-attributes-and-rerere.md#5-filters) |
| **Required filter** | **povinný filtr** | `filter.<name>.required=true` marks a filter as required when a file without that filter is useless. | [Module 09](./modules/09-configuration-attributes-and-rerere.md#5-filters) |
| **rerere** | _rerere_ | `rerere` means reuse recorded resolution, and with `rerere.enabled` Git stores conflicts with their solutions and writes a remembered solution into the file when the same conflict appears again. | [Module 09](./modules/09-configuration-attributes-and-rerere.md#6-rerere) |

## 10. Hooks, signing and security (Module 10)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **hook** | _hook_ | A program that Git runs at a fixed point and that can stop an action when it exits with a code other than 0. | [Module 10](./modules/10-hooks-signing-and-security.md#1-formal-definition) |
| **pre-commit hook** | **hook pre-commit** | A hook that runs before the commit message is written, can stop the commit, and can be skipped by the author with --no-verify. | [Module 10](./modules/10-hooks-signing-and-security.md#1-formal-definition) |
| **pre-receive hook** | **hook pre-receive** | A server hook that runs once for each push, cannot be skipped by the author, and can stop the whole push. | [Module 10](./modules/10-hooks-signing-and-security.md#1-formal-definition) |
| **core.hooksPath** | _core.hooksPath_ | A configuration setting that points Git to a folder that contains hooks. | [Module 10](./modules/10-hooks-signing-and-security.md#2-share-hooks-with-a-team) |
| **commit signature** | **podpis commitu** | A signature that connects a commit with a key and proves who had the key, not that the code is good. | [Module 10](./modules/10-hooks-signing-and-security.md#3-sign-commits-and-tags) |
| **allowed signers file** | **allowedSignersFile** | The list of trusted keys in gpg.ssh.allowedSignersFile; without a matching entry, an SSH signature is present but not trusted. | [Module 10](./modules/10-hooks-signing-and-security.md#3-sign-commits-and-tags) |
| **git filter-repo** | _git filter-repo_ | A tool that can remove a secret from history, changes all ids, and makes everybody need a new clone. | [Module 10](./modules/10-hooks-signing-and-security.md#4-secrets-in-the-history) |
| **safe.directory** | _safe.directory_ | A protection by which Git refuses a repository that belongs to another user. | [Module 10](./modules/10-hooks-signing-and-security.md#5-repositories-that-you-do-not-trust) |
| **credential helper** | _credential helper_ | A program that stores a token in the system keychain, while the store helper writes it as plain text into a file. | [Module 10](./modules/10-hooks-signing-and-security.md#6-credentials) |

## 11. Packs, large repositories and submodules (Module 11)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Loose object** | **volný objekt** | An object that is stored as its own compressed file. | [Module 11](./modules/11-packs-large-repositories-and-submodules.md#1-formal-definition) |
| **Pack** | **balíček (packfile)** | A file that holds many objects and can store an object as the difference from another one. | [Module 11](./modules/11-packs-large-repositories-and-submodules.md#1-formal-definition) |
| **Shallow clone** | **mělký klon** | A clone that leaves out older commits. | [Module 11](./modules/11-packs-large-repositories-and-submodules.md#3-get-less) |
| **Partial clone** | **částečný klon** | A clone that has all commits and loads the contents of files when they are needed. | [Module 11](./modules/11-packs-large-repositories-and-submodules.md#3-get-less) |
| **Sparse checkout** | _sparse checkout_ | A working tree that contains only chosen folders. | [Module 11](./modules/11-packs-large-repositories-and-submodules.md#3-get-less) |
| **Worktree** | _worktree_ | A further folder with its own branch, index and `HEAD` that shares the objects and refs of a repository. | [Module 11](./modules/11-packs-large-repositories-and-submodules.md#5-worktrees) |
| **Submodule** | **submodul** | An entry in a tree that names one commit of another repository. | [Module 11](./modules/11-packs-large-repositories-and-submodules.md#6-submodules-and-their-alternatives) |

## 12. Git 2.98 and the way to Git 3.0 (Module 12)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Ref storage format** | **formát uložení referencí** | The way in which a repository stores its refs, `files` or `reftable`. | [Module 12](./modules/12-git-298-and-the-way-to-git-3.md#1-formal-definition) |
| **Reftable** | _reftable_ | A binary format that stores refs in sorted tables and changes several refs together. | [Module 12](./modules/12-git-298-and-the-way-to-git-3.md#3-reftable) |
| **Bare repository** | **holý repozitář (bare)** | A repository without a working tree, usually on a server. | [Module 12](./modules/12-git-298-and-the-way-to-git-3.md#2-what-changes-in-git-30) |
| **Breaking change** | **nekompatibilní změna** | A change that can stop existing scripts or tools from working. | [Module 12](./modules/12-git-298-and-the-way-to-git-3.md#2-what-changes-in-git-30) |
