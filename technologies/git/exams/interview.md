# Git: interview question bank

60 original questions for technical interviews, five for each module. Answer first, then open the answer.

### Q-GIT-001 · Objects, commits and ids · difficulty 1 · single

A tree entry stores the name app.ts, a mode and an object id. What kind of object does that id name?

- A) A blob with the bytes of app.ts
- B) A tree for the folder app.ts
- C) A commit with app.ts as its root
- D) An annotated tag for app.ts

<details><summary>Answer</summary>

**A.** A tree entry points to the bytes of a file, and the blob stores those bytes without the name or permissions. A commit points to one root tree, a tag points to an object, and a folder tree lists children.

- Why not B: A tree lists names, modes and ids for a folder, but this entry is a file with a mode.
- Why not C: A commit points to one root tree, not to a file entry.
- Why not D: An annotated tag points to an object and carries a tagger and a message, not file content.
- Ref: [modules/01-objects-commits-and-ids.md](../modules/01-objects-commits-and-ids.md#1-formal-definition), https://git-scm.com/book/en/v2/Git-Internals-Git-Objects

</details>

### Q-GIT-002 · Objects, commits and ids · difficulty 3 · scenario

A commit contains a secret. The developer runs git commit --amend to remove it. Then git cat-file -e <old id> exits with 0. What should the team conclude?

- A) The amend deleted the old commit, and exit code 0 only means the new commit exists.
- B) The old commit is still in the object store, so the secret must be treated as published and replaced.
- C) The secret is safe because git fsck no longer lists the old commit.
- D) The old commit is now an annotated tag that points to the new commit.

<details><summary>Answer</summary>

**B.** Amend creates a new commit, and the object store keeps the old one, so git cat-file -e still succeeds. Anyone with access to the store can read the secret, so it must be replaced.

- Why not A: The amend cannot delete the old object, and exit code 0 means the old object exists.
- Why not C: fsck output does not remove the old object, which is still readable.
- Why not D: Amend creates a new commit, not an annotated tag.
- Ref: [modules/01-objects-commits-and-ids.md](../modules/01-objects-commits-and-ids.md#expert-and-niche-boundary-cases), https://git-scm.com/book/en/v2/Git-Internals-Git-Objects

</details>

### Q-GIT-003 · Objects, commits and ids · difficulty 2 · scenario

A developer runs git cherry-pick abc123. The new commit has a different id. A script that compares commit ids prints 'missing'. How can the script find the copied change?

- A) Run git rev-parse HEAD:src/app.ts and compare the file id.
- B) Run git count-objects -v and compare repository size.
- C) Compare the change with git cherry or git patch-id.
- D) Run git ls-tree -r HEAD and compare tree listings.

<details><summary>Answer</summary>

**C.** A cherry-pick has another parent and another date, so the id differs even when the change is present. Compare the change with git cherry or git patch-id, which needs the differences and is slower than comparing ids.

- Why not A: git rev-parse HEAD:src/app.ts gives the id of one file, not the copied change.
- Why not B: git count-objects -v reports repository size, not whether a change exists.
- Why not D: git ls-tree -r HEAD lists files in one commit and does not compare changes.
- Ref: [modules/01-objects-commits-and-ids.md](../modules/01-objects-commits-and-ids.md#study-cases-common-failure-modes-vs-production-practice), https://git-scm.com/book/en/v2/Git-Internals-Git-Objects

</details>

### Q-GIT-004 · Objects, commits and ids · difficulty 2 · scenario

A repository runs git count-objects -v after every build. size-pack keeps growing, mostly because one generated file is committed again each time. What explains this?

- A) Git stores only differences, so the growth must come from commit messages.
- B) Git deduplicates the generated file across commits because its name is the same.
- C) Pack compression shrinks each generated file to almost nothing, so the file cannot be the cause.
- D) Each version is a new blob, and a commit stores a complete snapshot.

<details><summary>Answer</summary>

**D.** A commit stores a complete snapshot, and each new version of the generated file is a new blob. Compressed files hardly shrink in a pack, so size-pack keeps growing.

- Why not A: A commit is not a list of differences. A pack does store differences, but compressed files give almost none. And commit messages do not explain the pack growth.
- Why not B: Deduplication applies only to identical content, and a new version has new bytes.
- Why not C: Generated files that are already compressed hardly shrink in a pack.
- Ref: [modules/01-objects-commits-and-ids.md](../modules/01-objects-commits-and-ids.md#study-cases-common-failure-modes-vs-production-practice), https://git-scm.com/book/en/v2/Git-Internals-Git-Objects

</details>

### Q-GIT-005 · Objects, commits and ids · difficulty 3 · multi

A program writes tree objects itself. It sorts names as plain text and writes lib before lib.txt when the entries are the folder lib and the file lib.txt. git fsck then reports broken order. Which two statements are correct?

- A) Git compares a folder as if its name ended with a slash, so lib.txt must stand before lib.
- B) The tree id differs from Git's id, and every commit that uses this tree is affected.
- C) Git always puts folders before files, so lib before lib.txt is correct.
- D) Only the commit message id changes; the tree id does not cover names.

<details><summary>Answer</summary>

**A,B.** Git sorts tree entries by name but compares a folder as if its name ended with a slash, so lib.txt must stand before lib. A wrong order gives a different tree id, and git fsck reports the tree as broken.

- Why not C: Git does not put folders first; the slash rule puts lib.txt before lib.
- Why not D: A tree id covers names, modes and ids, and a bad tree affects every commit that uses it.
- Ref: [modules/01-objects-commits-and-ids.md](../modules/01-objects-commits-and-ids.md#2-how-an-id-is-computed), https://git-scm.com/book/en/v2/Git-Internals-Git-Objects

</details>

### Q-GIT-006 · Index, working tree and undo · difficulty 2 · scenario

You edit `src/api.js`, run `git add src/api.js`, and edit the file again. `git status --short` prints `MM src/api.js`. You run `git commit`. What does the commit contain?

- A) Both edits, because the file is already in the index.
- B) Only the first edit, the version recorded in the index.
- C) Only the second edit, because it is newer than the index.
- D) No edit, because Git refuses to commit a file with staged and unstaged changes.

<details><summary>Answer</summary>

**B.** The first column of the short status is the difference between `HEAD` and the index. The second column is the difference between the index and the files. The commit takes the staged version, and the second edit waits for another `git add`.

- Why not A: A later edit is not part of the next commit until you add the file again.
- Why not C: A commit takes the staged version. The newest content on the disk stays out.
- Why not D: Git does not refuse the commit. It commits the index, and the second edit stays in the working tree.
- Ref: [modules/02-index-working-tree-and-undo.md](../modules/02-index-working-tree-and-undo.md#2-staging), https://git-scm.com/docs/git-restore

</details>

### Q-GIT-007 · Index, working tree and undo · difficulty 3 · scenario

Your repository tracks `local.cfg` and `git status` keeps listing your changes to it. You add the line `local.cfg` to `.gitignore` and commit the rule. `git status` still lists the file, and `git check-ignore -v local.cfg` prints nothing. Which steps fix this?

- A) Keep the rule and run `git restore local.cfg` to reset the file.
- B) Move the rule into the file that `core.excludesFile` names.
- C) Run `git rm --cached local.cfg`, commit, and keep the rule in `.gitignore`.
- D) Run `git clean -f` to delete the ignored file.

<details><summary>Answer</summary>

**C.** A pattern in `.gitignore` applies only to files that Git does not track, so the rule has no effect while the file is in the index. `git rm --cached` takes the file out of the index and the commit records that. After that the file is untracked and the rule applies to it.

- Why not A: `git restore` throws away the edit in the working tree, and the file stays tracked. Later changes appear in `git status` again.
- Why not B: The file named by `core.excludesFile` holds rules for your own editor. It does not change the fact that a rule never applies to a tracked file.
- Why not D: `git clean` deletes untracked files and the deletion cannot be undone. `local.cfg` is tracked, so this does not solve the problem.
- Ref: [modules/02-index-working-tree-and-undo.md](../modules/02-index-working-tree-and-undo.md#3-ignore-rules), https://git-scm.com/docs/git-restore

</details>

### Q-GIT-008 · Index, working tree and undo · difficulty 3 · scenario

You run `git stash push` and keep working on the branch. The branch changes the same lines as the stash, so `git stash pop` ends with a conflict and exit code 1. `git stash list` still shows the entry. What is true and what should you do next?

- A) The entry was deleted, so the changes are gone and you must write them again.
- B) The entry is kept, so solve the conflict and then run `git stash drop`.
- C) The entry is applied and kept, so run `git stash pop` again to delete it.
- D) The entry became a commit on a new branch, so switch to that branch.

<details><summary>Answer</summary>

**B.** `git stash pop` applies the entry and then deletes it. After a conflict it keeps the entry, so nothing is lost. Solve the conflict and then remove the entry with `git stash drop`.

- Why not A: A pop with a conflict keeps the entry. Nothing is lost.
- Why not C: A later pop applies the same change again. It does not remove the entry.
- Why not D: A pop with a conflict creates no branch. The entry stays in the stash list.
- Ref: [modules/02-index-working-tree-and-undo.md](../modules/02-index-working-tree-and-undo.md#5-stash), https://git-scm.com/docs/git-restore

</details>

### Q-GIT-009 · Index, working tree and undo · difficulty 2 · multi

Which commands change the index? Choose all correct options.

- A) `git add <file>`
- B) `git rm <file>`
- C) `git restore --staged <file>`
- D) `git restore <file>`

<details><summary>Answer</summary>

**A,B,C.** `add`, `rm` and `restore --staged` change the index. `git restore <file>` changes the files on the disk, and the index stays as it was.

- Why not D: This command throws away an edit in the working tree. The index is not changed.
- Ref: [modules/02-index-working-tree-and-undo.md](../modules/02-index-working-tree-and-undo.md#1-formal-definition), https://git-scm.com/docs/git-restore

</details>

### Q-GIT-010 · Index, working tree and undo · difficulty 3 · ordering

The file `report.py` must move to `src/report.py` and most of its content must be rewritten. The log should show the move as a rename. Which order of steps achieves this?

- A) Move the file, rewrite the content, then make one commit for both.
- B) Rewrite the content, move the file, then make one commit for both.
- C) Move the file, rewrite the content, make one commit, then run `git log --follow` to force the rename.
- D) Move the file, commit, rewrite the content, commit again.

<details><summary>Answer</summary>

**D.** Git does not store that a file was renamed. It reports a rename when the deleted and the added file are similar enough, by default at least 50 %. A move plus a large rewrite in one commit can fall below this limit, so move first, commit, and rewrite in a second commit.

- Why not A: The move and the rewrite share one commit, and the similarity can fall below 50 %. Git then reports a delete and an add.
- Why not B: Both changes share one commit, so the same similarity problem appears.
- Why not C: `git log --follow` does not force a rename. When the combined commit falls below the limit, `--follow` stops at this commit.
- Ref: [modules/02-index-working-tree-and-undo.md](../modules/02-index-working-tree-and-undo.md#6-renames), https://git-scm.com/docs/git-restore

</details>

### Q-GIT-011 · Branches, refs and the reflog · difficulty 2 · multi

Which statements about refs and branches are correct?

- A) `refs/heads/<name>` points to a commit and moves with each commit on that branch.
- B) `refs/tags/<name>` moves with each commit made on the current branch.
- C) A commit that can be reached from `main` cannot also belong to `topic`.
- D) `refs/remotes/<remote>/<name>` points to a commit and moves with a fetch or a push.

<details><summary>Answer</summary>

**A,D.** `refs/heads/<name>` moves with commits on its branch, and `refs/remotes/<remote>/<name>` moves with a fetch or a push. Tag refs do not move by themselves, and a commit reachable through the parents can belong to many branches.

- Why not B: `refs/tags/<name>` points to a commit or a tag object and does not move by itself.
- Why not C: Commits of a branch are those reachable through its parents, so the same commit can belong to many branches, including both `main` and `topic`.
- Ref: [modules/03-branches-refs-and-reflog.md](../modules/03-branches-refs-and-reflog.md#1-formal-definition), https://git-scm.com/docs/gitrevisions

</details>

### Q-GIT-012 · Branches, refs and the reflog · difficulty 2 · scenario

A build job checks out a tag, commits a fix, and then switches to `main`:

```text
$ git checkout v3.1
$ git status
HEAD detached
$ git commit -m "build fix"
$ git switch main
# Git prints a warning with the commit id because no branch reaches it
```

No command has moved `HEAD` since `git switch main`. Which command creates branch `rescue` at the `build fix` commit?

- A) `git switch -c rescue`
- B) `git branch rescue refs/tags/v3.1`
- C) `git branch rescue HEAD@{1}`
- D) `git branch rescue HEAD`

<details><summary>Answer</summary>

**C.** `HEAD@{1}` names where `HEAD` pointed before the switch, which was the commit you created after checking out the tag. `git switch -c` creates a branch from the current `HEAD`, so it gives that commit only while you are still on it.

- Why not A: `git switch -c` creates the branch from the current `HEAD`, which is now `main`. It is the command to use while you are still on the detached commit, not after leaving it.
- Why not B: `refs/tags/v3.1` names the tag ref you checked out, whereas `rescue` must point to the new `build fix` commit created after that checkout.
- Why not D: After `git switch main`, `HEAD` points to `main` rather than to the detached commit, so `git branch rescue HEAD` would point `rescue` at `main`.
- Ref: [modules/03-branches-refs-and-reflog.md](../modules/03-branches-refs-and-reflog.md#2-head-and-the-detached-state), https://git-scm.com/docs/gitrevisions

</details>

### Q-GIT-013 · Branches, refs and the reflog · difficulty 2 · scenario

New commits on `main` added `rate-limit=200` after `topic` diverged. During a review you run:

```text
$ git log --oneline main..topic
a91f0c2 Add invoice export
$ git diff main topic
-rate-limit=200
```

You want to see the changes made on `topic` since the common ancestor without the new work on `main`. Which command and explanation are right?

- A) `git diff main topic`, because comparing the two snapshots shows only changes that `topic` itself made.
- B) `git diff main...topic`, because three dots in `git diff` select the changes of `topic` since the common ancestor.
- C) `git diff main...topic`, because three dots in `git diff` select commits that only one of the two branches reaches.
- D) `git log main...topic`, because commits that only one side reaches are printed as the line-by-line changes of `topic`.

<details><summary>Answer</summary>

**B.** Three dots in `git diff` select the changes of `topic` since the common ancestor. This hides the new work on `main` in a review, which a comparison of the two snapshots does not do.

- Why not A: `git diff main topic` compares two snapshots, so the line added on `main` appears in the output as if `topic` had removed it.
- Why not C: Selecting commits that only one of the two reaches is the meaning of the three-dot expression in `git log`, not in `git diff`.
- Why not D: `git log` lists commits, and the three-dot form in `git log` selects commits that only one of `main` and `topic` reaches rather than the changes of `topic` since the common ancestor.
- Ref: [modules/03-branches-refs-and-reflog.md](../modules/03-branches-refs-and-reflog.md#3-select-commits), https://git-scm.com/docs/gitrevisions

</details>

### Q-GIT-014 · Branches, refs and the reflog · difficulty 2 · scenario

A repository has only the branch `main`. A developer runs:

```text
$ git branch release
$ git branch release/1.0
cannot lock ref 'refs/heads/release/1.0'
```

Why does the second command fail, and how can the team avoid this conflict from the start?

- A) `git branch` treats `/` as a separator that requires a matching remote-tracking ref to exist first. Creating `refs/remotes/origin/release` with a fetch would allow `git branch release/1.0` to succeed.
- B) Git allows only one branch name for each commit, so `release/1.0` would succeed if it pointed to a different commit.
- C) Creating `release` attaches `HEAD` to it, and `HEAD` must be detached with `git checkout` before a name containing a slash can be created.
- D) A name can be a branch or a folder of branches, but not both, so the team should agree on a scheme such as `release/<version>` before the first branch.

<details><summary>Answer</summary>

**D.** A name can be a branch or a folder of branches, and not both, so the branch named `release` prevents creating a branch inside `release` as a folder. Agreeing on a scheme such as `release/<version>` before the first branch avoids this collision.

- Why not A: The local ref `refs/heads/release` already occupies the name `release`, and fetching a remote-tracking ref would not remove that conflict.
- Why not B: Many branch names can point to the same commit, and changing the target commit does not make `release` and `release/1.0` compatible.
- Why not C: `git branch release` creates a ref and does not move `HEAD`, and whether `HEAD` is detached does not change the folder conflict between these names.
- Ref: [modules/03-branches-refs-and-reflog.md](../modules/03-branches-refs-and-reflog.md#4-delete-and-rename), https://git-scm.com/docs/gitrevisions

</details>

### Q-GIT-015 · Branches, refs and the reflog · difficulty 3 · single

You inspect a branch after a mistaken reset and then look into a fresh clone:

```text
$ git reflog show topic   # lists earlier positions of topic
$ git clone . ../fresh
$ cd ../fresh
$ git reflog
1a2b3c4 HEAD@{0}: clone: from /work/shop
```

Why does the fresh clone not show the earlier positions, and which default limits apply in the original clone?

- A) The reflog is local and is not pushed or cloned, so the clone knows only its own start. By default entries are kept for 90 days, and entries that the tip of the ref does not reach are kept for 30 days.
- B) `git reflog show topic` reads the reflog from the remote server, so it stays empty until the next push. Reflog entries expire after 30 days in all cases by default.
- C) `git clone` copies only the `HEAD` reflog and does not copy branch reflogs. Entries that the current branch does not reach are kept for 90 days, and other entries for 30 days.
- D) `git clone` copies branch reflogs only after a `git fetch`, so the fresh clone has not downloaded them yet. In the original clone, entries are deleted as soon as a branch moves past them.

<details><summary>Answer</summary>

**A.** Each clone keeps its own reflog. The new one contains only the clone itself. By default, Git keeps entries for 90 days, and entries that the tip of the ref does not reach for 30 days.

- Why not B: The reflog is local to each clone rather than stored on a remote server, and the default limits are 90 and 30 days, not 30 days for everything.
- Why not C: A new clone copies no reflog at all, and the 90 and 30 day limits are reversed here.
- Why not D: Reflog entries do not arrive through a later `git fetch`, and Git keeps them for the default periods instead of deleting them when a branch moves past them.
- Ref: [modules/03-branches-refs-and-reflog.md](../modules/03-branches-refs-and-reflog.md#5-the-reflog), https://git-scm.com/docs/gitrevisions

</details>

### Q-GIT-016 · Merging and conflicts · difficulty 1 · single

Branch `main` is an ancestor of `topic`. You run `git merge topic` while on `main`. What does Git do by default?

- A) Creates a merge commit with two parents and keeps the `topic` name where it is.
- B) Moves the `main` name forward to the commit of `topic` without creating a merge commit.
- C) Stops with a conflict because `main` has no changes to combine.
- D) Deletes `topic` after copying its commits onto `main`.

<details><summary>Answer</summary>

**B.** When our branch is an ancestor of the other one, there is nothing to combine. Git moves the name forward, and this is a fast-forward. `git merge --no-ff` creates a merge commit anyway.

- Why not A: A merge commit is created by `git merge --no-ff`, not by the default fast-forward.
- Why not C: There is no conflict because `main` is an ancestor of `topic`.
- Why not D: A merge does not delete the merged branch.
- Ref: [modules/04-merging-and-conflicts.md](../modules/04-merging-and-conflicts.md#1-formal-definition), https://git-scm.com/docs/git-merge

</details>

### Q-GIT-017 · Merging and conflicts · difficulty 2 · scenario

During a merge conflict in `app.ts`, `git show :2:app.ts` prints your branch's version and `git show :3:app.ts` prints the other branch's version. What does `git show :1:app.ts` print?

- A) The version from the branch you were on before the merge.
- B) The version from the branch being merged.
- C) The common base version used for the three-way merge.
- D) The merged result after Git resolved all conflicts.

<details><summary>Answer</summary>

**C.** During a conflict, the index holds three versions: `:1` is the base, `:2` is ours, and `:3` is theirs. The base is the common ancestor version used by the three-way merge.

- Why not A: That is `:2:app.ts`, the ours version.
- Why not B: That is `:3:app.ts`, the theirs version.
- Why not D: The conflict is not resolved yet, so there is no merged result in the index.
- Ref: [modules/04-merging-and-conflicts.md](../modules/04-merging-and-conflicts.md#3-read-and-solve-a-conflict), https://git-scm.com/docs/git-merge

</details>

### Q-GIT-018 · Merging and conflicts · difficulty 3 · multi

On `main`, you run `git merge -s ours topic` to finish a merge. Later you find that files added only on `topic` are missing from `main`. Which two statements are correct?

- A) The merge commit has the same tree as its first parent.
- B) The merge commit contains all files added only on `topic` and resolves conflicts in our favour.
- C) `-s ours` is the normal strategy limited to conflicting places.
- D) `-X ours` would decide only conflicting places in our favour and keep other changes from both sides.

<details><summary>Answer</summary>

**A,D.** `-s ours` ignores the other side completely and still records the merge, so the merge commit has the same tree as its first parent. `-X ours` is an option of the normal strategy and decides only conflicting places in our favour.

- Why not B: `-s ours` ignores the other side, so files added only on `topic` are missing.
- Why not C: `-s ours` is a different strategy, not the normal strategy limited to conflicts; that is `-X ours`.
- Ref: [modules/04-merging-and-conflicts.md](../modules/04-merging-and-conflicts.md#study-cases-common-failure-modes-vs-production-practice), https://git-scm.com/docs/git-merge

</details>

### Q-GIT-019 · Merging and conflicts · difficulty 3 · scenario

Two long-lived branches have merged each other. `git merge-base --all left right` prints two commit ids. What happens in the next merge of the two?

- A) The repository is corrupt because a pair of branches can have only one merge base.
- B) Git will refuse the next merge until one of the two bases is deleted.
- C) The two bases mean that every conflict is already resolved automatically.
- D) The default strategy `ort` merges the bases first and uses the result as a temporary base.

<details><summary>Answer</summary>

**D.** Two branches that merged each other can have two merge bases. The default strategy `ort` then merges the bases first and uses the result as a temporary base.

- Why not A: Two merge bases are possible when two branches merged each other.
- Why not B: Git does not refuse. A merge base is a commit of the history and cannot be deleted.
- Why not C: Conflicts can still appear, also in places that nobody changed recently.
- Ref: [modules/04-merging-and-conflicts.md](../modules/04-merging-and-conflicts.md#2-find-the-merge-base), https://git-scm.com/docs/git-merge

</details>

### Q-GIT-020 · Merging and conflicts · difficulty 2 · ordering

You are resolving a conflict in `app.ts`. Which order is the safest?

- A) Read both changes with `git log --merge -p app.ts`, edit the file to serve both purposes, run the tests, `git add app.ts`, `git merge --continue`.
- B) Edit the file to serve both purposes, `git add app.ts`, read both changes with `git log --merge -p app.ts`, run the tests, `git merge --continue`.
- C) Run the tests, `git merge --continue`, edit the file to serve both purposes, `git add app.ts`, read both changes with `git log --merge -p app.ts`.
- D) `git add app.ts`, edit the file to serve both purposes, run the tests, `git merge --continue`, read both changes with `git log --merge -p app.ts`.

<details><summary>Answer</summary>

**A.** First find out why both changes were made. Then edit the file so that it serves both purposes, test it, and only then mark it as solved.

- Why not B: Reading both changes comes before editing.
- Why not C: Tests and `git merge --continue` come after editing and adding.
- Why not D: `git add` comes after editing and tests, and reading comes first.
- Ref: [modules/04-merging-and-conflicts.md](../modules/04-merging-and-conflicts.md#3-read-and-solve-a-conflict), https://git-scm.com/docs/git-merge

</details>

### Q-GIT-021 · Rewriting history · difficulty 1 · single

You copy a fix from `main` to the `release` branch with `git cherry-pick <commit>`. What does the option `-x` do?

- A) It marks the copy in the output of `git cherry` with a `-`.
- B) It writes the id of the original commit into the message of the copy.
- C) It copies the commit under its original id, so both branches share one commit.
- D) It opens an editor and forces you to write a new message.

<details><summary>Answer</summary>

**B.** `-x` notes the original id in the message of the copy. That keeps the link to the source of the fix readable later.

- Why not A: The `-` comes from `git cherry`, a separate command that compares changes and not ids. `-x` only changes the commit message.
- Why not C: A copy always gets a new id. `-x` only writes the old id into the message.
- Why not D: `-x` adds its note on its own. It opens no editor and forces no new message.
- Ref: [modules/05-rewriting-history.md](../modules/05-rewriting-history.md#6-cherry-pick), https://git-scm.com/docs/git-rebase

</details>

### Q-GIT-022 · Rewriting history · difficulty 2 · multi

Which statements about `git reset` are true? Select all that apply.

- A) `git reset --soft` moves the branch, and the index and the working tree stay.
- B) `git reset --mixed` moves the branch, and the index stays where it was.
- C) `git reset --hard` moves the branch and the index, and the working tree follows, with all edits lost.
- D) `git reset --keep` moves the branch only and never touches the working tree.

<details><summary>Answer</summary>

**A,C.** `--soft` moves only the branch. `--mixed`, the default, also moves the index. `--hard` also moves the working tree, and the edits are lost.

- Why not B: With `--mixed` the index follows the branch. Only the working tree stays.
- Why not D: `--keep` keeps edits in files that the move does not change, and stops when it would overwrite an edit.
- Ref: [modules/05-rewriting-history.md](../modules/05-rewriting-history.md#4-reset), https://git-scm.com/docs/git-rebase

</details>

### Q-GIT-023 · Rewriting history · difficulty 2 · scenario

On branch `main` sit commits `m1`, `m2`, `m3` in order, and `m2` edited `notes.txt`. A developer has an uncommitted line in `notes.txt` and wants the branch at `m1`. Two runs, each from the same starting state at `m3` with the edit present:

```bash
$ git reset --hard m1
$ git status --short
# no output, the edit is gone

$ git reset --keep m1
error: Entry 'notes.txt' not uptodate. Cannot merge.
$ git status --short
 M notes.txt
```

After `--keep` the branch is still at `m3` and the edit is still there. Why did `--hard` destroy the edit while `--keep` stopped?

- A) Reset modes never touch the working tree, so the edit was lost for another reason.
- B) `--keep` refuses whenever the working tree holds any edit, even when the move would not touch that file.
- C) `--keep` asks for confirmation before it moves, and here nobody confirmed.
- D) `--hard` moves the branch, the index and the working tree, so the edit is lost, while `--keep` moves the same way but stops when the move would overwrite an edit, and this move would.

<details><summary>Answer</summary>

**D.** `--hard` moves the branch, the index and the working tree, and edits are lost. `--keep` keeps edits in other files and stops when it would overwrite one. Here `m2` edited `notes.txt`, so the move would overwrite the edit and `--keep` refuses.

- Why not A: `--hard` changes the working tree.
- Why not B: `--keep` stops only when the move would overwrite an edit. It does not refuse on any edit in the tree.
- Why not C: No reset mode asks for confirmation. `--keep` stops on its own when it would overwrite an edit.
- Ref: [modules/05-rewriting-history.md](../modules/05-rewriting-history.md#4-reset), https://git-scm.com/docs/git-rebase

</details>

### Q-GIT-024 · Rewriting history · difficulty 3 · scenario

Branch `child` started on branch `topic`. Branch `topic` was then merged into `main` with squash, so `main` holds its work in one new commit. On `child` the log shows:

```bash
$ git log --oneline main..child
c2 (HEAD -> child) document the timeout flag
c1 add the timeout flag
t2 fix the import filter
t1 add the import filter
```

Which command puts `child` on `main` with only `c1` and `c2`?

- A) `git rebase --onto main topic child`
- B) `git rebase main child`
- C) `git rebase --onto main child topic`
- D) `git cherry-pick main..child`

<details><summary>Answer</summary>

**A.** `--onto` takes the new base, the old base and the branch, so it copies exactly `topic..child`. Only `c1` and `c2` land on `main`. A plain rebase would copy the commits of `topic` as well.

- Why not B: A plain rebase takes `main..child`, which contains `t1` and `t2`. Git skips copies of the same single change, but it does not recognise two commits in one squashed commit.
- Why not C: The two branch names are swapped. The range `child..topic` holds none of the commits you want, and the command moves `topic` instead of `child`.
- Why not D: It applies all four commits on top of the current branch and does not move `child` to `main`.
- Ref: [modules/05-rewriting-history.md](../modules/05-rewriting-history.md#3-move-a-branch-to-another-base), https://git-scm.com/docs/git-rebase

</details>

### Q-GIT-025 · Rewriting history · difficulty 3 · scenario

Adam and Eva share branch `feature`. Adam rebases it onto `main`, pushes it with force and tells Eva to pull:

```bash
$ git rebase main
Successfully rebased and updated refs/heads/feature.
```

Eva has set `pull.rebase=false`. After `git pull`, she sees every change of the branch twice in `git log --oneline`. What happened?

- A) The rebase created a merge commit that keeps both lines of history, so each change sits on two commits.
- B) Git stores every commit twice after a rebase, once under the old id and once under the new id.
- C) The rebase created copies with new ids and moved the branch. Eva still had the old commits, and the pull added the new copies beside them.
- D) Her log lists reflog entries, and `ORIG_HEAD` still points at the old ids.

<details><summary>Answer</summary>

**C.** A rebase creates new commits with new ids and moves the branch name. The old commits stay in Eva's repository. Her pull merges the new copies beside them, so each change appears twice.

- Why not A: A rebase creates no merge commit. It copies commits onto the new base and moves the branch.
- Why not B: Git does not store commits twice. The old commits and the new copies are different commits, and the pull put both into Eva's history.
- Why not D: `git log` shows the history of the branch, not reflog entries. `ORIG_HEAD` points at the old commits but adds nothing to the log.
- Ref: [modules/05-rewriting-history.md](../modules/05-rewriting-history.md#study-cases-common-failure-modes-vs-production-practice), https://git-scm.com/docs/git-rebase

</details>

### Q-GIT-026 · Remotes, fetch, push and force · difficulty 2 · scenario

Mira is on `main` and runs:

```bash
git fetch
git rev-list --count --left-right '@{upstream}...'
```

The output is:

```text
2	3
```

Nothing else changes on the server. Her config has `pull.ff=only`. What is true now, and what does `git pull` do when she runs it next?

- A) `git fetch` moved `refs/heads/main` forward by 2 commits, and `git pull` now merges `origin/main` into `main`.
- B) `main` lacks 2 commits that `origin/main` has, and `origin/main` lacks 3 commits that `main` has. `git pull` stops and lets Mira decide.
- C) `main` lacks 3 commits that `origin/main` has, and `origin/main` lacks 2 commits that `main` has. `git pull` rebases Mira's 2 local commits onto `origin/main`.
- D) `git fetch` updated Mira's working files to the server state, and `git pull` creates a merge commit without stopping.

<details><summary>Answer</summary>

**B.** In `@{upstream}...` the left count belongs to the upstream and the right count belongs to the local branch. Mira is behind by 2 commits and ahead by 3 commits. When both sides have new commits, `pull.ff=only` makes `git pull` stop so Mira can decide.

- Why not A: `git fetch` moves tracking branches such as `origin/main`, not `refs/heads/main`.
- Why not C: The left count is 2, so 2 commits are missing from `main` and 3 commits are local only. `pull.ff=only` also stops rather than rebasing when both sides have new commits.
- Why not D: `git fetch` does not touch working files, and `pull.ff=only` stops when both sides have new commits instead of creating a merge commit.
- Ref: [modules/06-remotes-fetch-push-and-force.md](../modules/06-remotes-fetch-push-and-force.md#2-fetch-and-pull), https://git-scm.com/docs/git-push

</details>

### Q-GIT-027 · Remotes, fetch, push and force · difficulty 1 · multi

Both sides of `main` have new commits, and you run `git pull`. Which setting and result pairs are correct? Select all that apply.

- A) `pull.ff=only`: Git stops, and you decide.
- B) `pull.rebase=true`: Git creates a merge commit without rebasing.
- C) `pull.rebase=false`: Git creates a merge commit.
- D) `pull.ff=only`: Git rebases your local commits on top of the server commits.

<details><summary>Answer</summary>

**A,C.** The table for `git pull` maps `pull.ff=only` to stopping so you can decide when both sides have new commits. It maps `pull.rebase=true` to copying your commits on top of the server commits, and `pull.rebase=false` to creating a merge commit.

- Why not B: With `pull.rebase=true`, your commits are copied on top of the commits of the server. A merge commit is created with `pull.rebase=false`.
- Why not D: `pull.ff=only` makes Git stop when both sides have new commits. Copying your commits on top of the server commits belongs to `pull.rebase=true`.
- Ref: [modules/06-remotes-fetch-push-and-force.md](../modules/06-remotes-fetch-push-and-force.md#2-fetch-and-pull), https://git-scm.com/docs/git-push

</details>

### Q-GIT-028 · Remotes, fetch, push and force · difficulty 3 · scenario

Jana amended commit `c2` on `main` into `c2new`. Nobody else pushed to `main`, her tracking branch `origin/main` points to `c2` like the server, and her branch reflog contains `c2`. She runs:

```bash
git push --force-if-includes origin main
```

The output is:

```text
! [rejected]        main -> main (non-fast-forward)
```

Why was the push rejected, and which command replaces `main` on the server with both the lease check and the inclusion check?

- A) The push was rejected because `c2new` is missing from the reflog. Running `git push --force origin main` checks both conditions before replacing the branch.
- B) The push was rejected because the server is ahead of `origin/main`. Running `git fetch` alone updates `main` on the server.
- C) `--force-if-includes` has no effect without a lease, so this ran as a normal push of a non-fast-forward update. Run `git push --force-with-lease --force-if-includes origin main`.
- D) The inclusion check failed because `c2` is not an ancestor of `c2new`. Running `git push --force-with-lease origin main` checks the reflog without a lease.

<details><summary>Answer</summary>

**C.** `--force-if-includes` has no effect without a lease, so Jana's command was a normal push. The server rejects a non-fast-forward update in a normal push. With `--force-with-lease --force-if-includes`, the server branch equals `origin/main` at `c2` and `c2` is in her branch reflog, so both checks pass.

- Why not A: `--force-if-includes` looks for the commit of the tracking branch in the reflog, and `--force` checks nothing before replacing the branch.
- Why not B: The server and `origin/main` are both at `c2`, so the server is not ahead. `git fetch` updates tracking branches in your clone and never moves a branch on the server.
- Why not D: The inclusion check looks in the branch reflog rather than testing ancestry. Plain `--force-with-lease` checks only the lease and does not run the reflog inclusion check.
- Ref: [modules/06-remotes-fetch-push-and-force.md](../modules/06-remotes-fetch-push-and-force.md#4-force-pushes), https://git-scm.com/docs/git-push

</details>

### Q-GIT-029 · Remotes, fetch, push and force · difficulty 2 · scenario

Eva pushes two branches to a server that supports `--atomic`:

```bash
git push origin main release
```

The output is:

```text
main: rejected
release: accepted
```

Later, Eva runs a second push with `--atomic` for `main` and `release`. In this second push, `main` is again rejected. What happens on the server in the two pushes?

- A) In the first push, `main` stays unchanged on the server and `release` moves. In the second push, neither `main` nor `release` moves.
- B) In the first push, neither branch moves on the server. In the second push, `release` moves and `main` stays unchanged.
- C) In the first push, `main` moves and `release` stays unchanged. In the second push, only `release` moves.
- D) In the first push, both branches move on the server. In the second push, both branches move again unless `--force` is added.

<details><summary>Answer</summary>

**A.** Without `--atomic`, the server decides about each branch separately, so `release` moved and `main` stayed unchanged. `git push --atomic` asks for all or none, and Eva's server supports it. Because `main` is rejected in the second push, the whole second push is rejected.

- Why not B: `release` was accepted in the first push, so it moved on the server. With `--atomic` in the second push, a rejected `main` prevents `release` from moving.
- Why not C: `main` was rejected and `release` was accepted, which is the reverse of this claim. With `--atomic`, a rejected `main` also stops `release`.
- Why not D: A push without `--atomic` can move only some names, and here `main` was rejected. `--force` is not what makes a multi-branch push all or none.
- Ref: [modules/06-remotes-fetch-push-and-force.md](../modules/06-remotes-fetch-push-and-force.md#3-push), https://git-scm.com/docs/git-push

</details>

### Q-GIT-030 · Remotes, fetch, push and force · difficulty 2 · ordering

Order these four changes from the oldest Git version to the newest Git version: introduction of `--force-with-lease`, introduction of `git switch topic`, addition of `--force-if-includes` for use with a lease, and `git pull` stopping by default when both sides have new commits and nothing is configured.

- A) `git switch topic` -> `--force-with-lease` -> `--force-if-includes` -> `git pull` stops by default on diverged branches
- B) `--force-with-lease` -> `git switch topic` -> `--force-if-includes` -> `git pull` stops by default on diverged branches
- C) `--force-with-lease` -> `--force-if-includes` -> `git switch topic` -> `git pull` stops by default on diverged branches
- D) `git pull` stops by default on diverged branches -> `--force-if-includes` -> `git switch topic` -> `--force-with-lease`

<details><summary>Answer</summary>

**B.** `--force-with-lease` came first in Git 1.8.5. Next came `git switch topic` in Git 2.23 and `--force-if-includes` in Git 2.30. Last came the default `git pull` stop in Git 2.33.1.

- Why not A: Git 1.8.5 is older than Git 2.23, so `--force-with-lease` must come before `git switch topic`.
- Why not C: `git switch topic` arrived in Git 2.23, before `--force-if-includes` in Git 2.30, so the middle two entries are swapped.
- Why not D: This is the newest-to-oldest order. The question asks for oldest to newest, starting with Git 1.8.5.
- Ref: [modules/06-remotes-fetch-push-and-force.md](../modules/06-remotes-fetch-push-and-force.md#5-then-vs-now), https://git-scm.com/docs/git-push

</details>

### Q-GIT-031 · Investigating and recovering · difficulty 3 · scenario

You run `git bisect run ./check.sh`. The script starts with `cd build`, and older commits have no folder `build`. The script then ends with 1. What happens, and how do you correct it?

- A) Git skips these commits, so nothing has to change.
- B) Git stops with `bogus exit code`, so you must rename the script.
- C) Git counts these commits as bad and can blame the wrong one. End with 125 when the check cannot run.
- D) Git counts these commits as good, because the check itself found no error.

<details><summary>Answer</summary>

**C.** Every code from 1 to 127 except 125 means bad. The script has to say with 125 that a commit cannot be tested.

- Why not A: Git skips a commit only when the script ends with 125.
- Why not B: Git makes this check only for the codes 126 and 127.
- Why not D: Only the code 0 means good.
- Ref: [modules/07-investigating-and-recovering.md](../modules/07-investigating-and-recovering.md#2-bisect), https://git-scm.com/docs/git-bisect

</details>

### Q-GIT-032 · Investigating and recovering · difficulty 2 · scenario

You want to know which release contains commit a1b2c3d. Which command answers this?

- A) `git tag --contains a1b2c3d`
- B) `git log -S'a1b2c3d'`
- C) `git blame a1b2c3d`
- D) `git reflog a1b2c3d`

<details><summary>Answer</summary>

**A.** `git tag --contains <commit>` lists all tags from which the commit can be reached.

- Why not B: `-S` searches for commits that change how often a text occurs, not for tags.
- Why not C: `git blame` names the last change to a line in a file.
- Why not D: `git reflog` shows where refs were, not which tags contain a commit.
- Ref: [modules/07-investigating-and-recovering.md](../modules/07-investigating-and-recovering.md#3-search-the-history), https://git-scm.com/docs/git-bisect

</details>

### Q-GIT-033 · Investigating and recovering · difficulty 2 · scenario

You dropped a stash with `git stash drop`. Which command should you run to find the lost commits?

- A) `git reflog`
- B) `git fsck --no-reflogs --unreachable`
- C) `git stash list`
- D) `git log -S`

<details><summary>Answer</summary>

**B.** A dropped stash has no ref any more, but its commits stay in the object store for a while. `git fsck` lists them.

- Why not A: `git reflog` shows `HEAD` by default. The log of the stash is deleted together with its last entry.
- Why not C: `git stash list` shows current stashes; the dropped stash is gone from that list.
- Why not D: `git log -S` searches for text changes in reachable history.
- Ref: [modules/07-investigating-and-recovering.md](../modules/07-investigating-and-recovering.md#4-recover-lost-work), https://git-scm.com/docs/git-bisect

</details>

### Q-GIT-034 · Investigating and recovering · difficulty 2 · multi

Which two statements about the bisect algorithm are true?

- A) It keeps the first bad commit inside the suspect set in every round.
- B) It picks the suspect whose ancestors split the suspects most evenly.
- C) It needs a history without merges to work.
- D) It tests every suspect before it returns.

<details><summary>Answer</summary>

**A,B.** The first bad commit always stays among the suspects, and the most even split keeps the number of tests small.

- Why not C: The split by ancestors also works in a history with merges.
- Why not D: The loop halves the suspects; it does not test every suspect.
- Ref: [modules/07-investigating-and-recovering.md](../modules/07-investigating-and-recovering.md#2-bisect), https://git-scm.com/docs/git-bisect

</details>

### Q-GIT-035 · Investigating and recovering · difficulty 1 · ordering

You want a script to find the first bad commit between v2.3.0 and HEAD. Which order of commands is correct?

- A) `git bisect run ./check.sh`, `git bisect start HEAD v2.3.0`, `git bisect reset`
- B) `git bisect start HEAD v2.3.0`, `git bisect reset`, `git bisect run ./check.sh`
- C) `git bisect reset`, `git bisect start HEAD v2.3.0`, `git bisect run ./check.sh`
- D) `git bisect start HEAD v2.3.0`, `git bisect run ./check.sh`, `git bisect reset`

<details><summary>Answer</summary>

**D.** Start the bisection with the bad and good endpoints first. Then run the script, and reset when the search is done.

- Why not A: `git bisect run` needs an active bisection, so it cannot come before `git bisect start`.
- Why not B: `git bisect reset` ends the bisection, so the run would have no active bisection.
- Why not C: `git bisect reset` before the start has no bisection to end.
- Ref: [modules/07-investigating-and-recovering.md](../modules/07-investigating-and-recovering.md#2-bisect), https://git-scm.com/docs/git-bisect

</details>

### Q-GIT-036 · Team workflows and releases · difficulty 1 · single

When do we call a branch stable?

- A) It was never merged from another branch.
- B) It has a tag with the newest version.
- C) It changes only through fast-forwards.
- D) Each commit on its first-parent line passed the checks.

<details><summary>Answer</summary>

**D.** What counts is that each commit on the first-parent line passed the checks. Tags, merges and fast-forwards do not decide this.

- Why not A: A stable branch can receive merges. The checks on the first-parent line decide, not the absence of merges.
- Why not B: Tags mark releases. The definition of a stable branch says nothing about tags.
- Why not C: Merge commits, squash and rebase are all possible on a stable branch.
- Ref: [modules/08-team-workflows-and-releases.md](../modules/08-team-workflows-and-releases.md#1-formal-definition), https://git-scm.com/docs/gitworkflows

</details>

### Q-GIT-037 · Team workflows and releases · difficulty 2 · multi

Which statements about trailers are true?

- A) They stand at the end of a commit message.
- B) A script can build release notes from them.
- C) They are stored in a separate object with an author and a date.
- D) Only git interpret-trailers can read them.

<details><summary>Answer</summary>

**A,B.** Trailers are lines such as Fixes: #123 at the end of a commit message. git interpret-trailers and git log --format='%(trailers)' can read them.

- Why not C: A separate object with author and date describes an annotated tag. Trailers are lines in the commit message.
- Why not D: git log --format='%(trailers)' also reads them.
- Ref: [modules/08-team-workflows-and-releases.md](../modules/08-team-workflows-and-releases.md#3-commits-that-help-a-reader), https://git-scm.com/docs/gitworkflows

</details>

### Q-GIT-038 · Team workflows and releases · difficulty 3 · scenario

A team merges every reviewed branch with squash. The last commit of Alice's branch topic that went into the squash is 4d5e6f7. Alice adds two new commits to topic and runs:

git checkout topic git merge main

Output:

CONFLICT (content): Merge conflict in app.js

The conflicts are in lines that only Alice changed. She runs git merge --abort. She wants to keep her two new commits and base them on main. Which command does this?

- A) git rebase --onto main 4d5e6f7 topic
- B) git rebase main topic
- C) git merge --squash main
- D) git revert 4d5e6f7

<details><summary>Answer</summary>

**A.** main has the squashed commit but not the commits of topic, so the merge starts from the old base and reports conflicts with Alice's own changes. git rebase --onto main 4d5e6f7 topic moves only the two new commits, the ones after 4d5e6f7, onto main.

- Why not B: This replays the old commits of topic too, so the conflicts with Alice's own changes return.
- Why not C: A squash merge in this direction only stages the difference. It does not base the new commits on main.
- Why not D: Reverting the old commit removes earlier work. It does not move the new commits onto main.
- Ref: [modules/08-team-workflows-and-releases.md](../modules/08-team-workflows-and-releases.md#2-three-ways-to-integrate-a-change), https://git-scm.com/docs/gitworkflows

</details>

### Q-GIT-039 · Team workflows and releases · difficulty 2 · scenario

A pipeline builds the version string with git describe. A developer marks the new release:

git tag v2.0.0

The job then runs:

git describe

Output:

v1.9.0-3-g5f6a7b8

Why does the output not contain v2.0.0?

- A) The tag has no message, so git describe skips it.
- B) The tag must be signed before git describe sees it.
- C) git describe ignores lightweight tags unless you add --tags.
- D) git describe shows only tags that were pushed to the server.

<details><summary>Answer</summary>

**C.** git tag v2.0.0 created a lightweight tag, and such a tag holds only the name of a commit. git describe ignores lightweight tags unless you add --tags, so the output still counts three commits after the last annotated tag v1.9.0.

- Why not A: A lightweight tag is valid without a message. git describe ignores it because of its kind, not because of a missing message.
- Why not B: Signatures are optional on annotated tags. git describe does not require a signature.
- Why not D: git describe reads the local repository. Push state does not matter for it.
- Ref: [modules/08-team-workflows-and-releases.md](../modules/08-team-workflows-and-releases.md#4-tags-and-versions), https://git-scm.com/docs/gitworkflows

</details>

### Q-GIT-040 · Team workflows and releases · difficulty 2 · scenario

A reviewer asks Alice to change one commit after the review. Alice rewrites topic and posts the new version. The reviewer runs:

git range-diff main origin/topic@{1} origin/topic

Output:

1: a1b2c3d = 1: e4f5a6b Fix typo in login 2: b4c5d6e ! 2: f7a8b9c Add password check

What does ! mean?

- A) The commit is new and had no previous version.
- B) The commit changed between the two versions of the branch.
- C) The commit was already merged into main.
- D) The commit fails the checks.

<details><summary>Answer</summary>

**B.** git range-diff pairs the old and the new commits of the branch and shows only what changed between them. = means that a commit is the same, and ! means that it changed.

- Why not A: Each pair in the output has an old and a new version. ! marks a pair in which the commit changed.
- Why not C: range-diff compares two versions of the branch. It does not report what was merged into main.
- Why not D: range-diff shows differences between commits. It does not run any checks.
- Ref: [modules/08-team-workflows-and-releases.md](../modules/08-team-workflows-and-releases.md#6-compare-two-versions-of-a-branch), https://git-scm.com/docs/gitworkflows

</details>

### Q-GIT-041 · Configuration, attributes and rerere · difficulty 2 · ordering

Order the configuration scopes from first to last as Git reads them.

- A) Local -> Global -> System -> Worktree -> Command
- B) System -> Global -> Local -> Command -> Worktree
- C) Global -> System -> Local -> Worktree -> Command
- D) System -> Global -> Local -> Worktree -> Command

<details><summary>Answer</summary>

**D.** Git reads System, then Global, then Local, then Worktree when the extension is on, and Command last. For a setting with one value, the last value wins.

- Why not A: System is read first and Global is read before Local, so this order reverses the main sequence.
- Why not B: Worktree is read before Command, so putting Command before Worktree gives Worktree the later position.
- Why not C: System is read before Global, so Global cannot come first in the full sequence.
- Ref: [modules/09-configuration-attributes-and-rerere.md](../modules/09-configuration-attributes-and-rerere.md#1-formal-definition), https://git-scm.com/docs/gitattributes

</details>

### Q-GIT-042 · Configuration, attributes and rerere · difficulty 2 · scenario

A developer has this `~/.gitconfig`: [user] email = personal@example.com [includeIf "gitdir:~/work/"] path = ~/.config/git/work [user] email = default@example.com The file `~/.config/git/work` sets `user.email` to `work@example.com`. No other configuration scope sets `user.email`. In the repository `~/work/shop`, the developer runs `git config user.email` and gets: default@example.com Why does this value appear?

- A) `gitdir:` matches only the exact directory `~/work/`, so `~/work/shop` never reads the included file.
- B) The repository matches `gitdir:~/work/`, and the `user.email` setting after the `includeIf` line wins over the included file.
- C) Git reads a configuration file from bottom to top, so `personal@example.com` replaces both later addresses.
- D) An included file is read after the whole including file, so `work@example.com` must override `default@example.com`.

<details><summary>Answer</summary>

**B.** The repository is below `~/work/`, so the `gitdir:` condition holds. The included file takes the place of the include line, which means `work@example.com` replaces `personal@example.com`. The later setting in `~/.gitconfig` then wins over the included setting, so `default@example.com` is returned.

- Why not A: The condition applies to all repositories below `~/work/`, so `~/work/shop` does match.
- Why not C: Settings after the include line win over the included file and over settings before it, and Git does not read the file bottom to top.
- Why not D: The included file takes the place of the include line, so a setting after that line in `~/.gitconfig` wins over it.
- Ref: [modules/09-configuration-attributes-and-rerere.md](../modules/09-configuration-attributes-and-rerere.md#2-different-settings-for-different-folders), https://git-scm.com/docs/gitattributes

</details>

### Q-GIT-043 · Configuration, attributes and rerere · difficulty 3 · scenario

A repository has `*.json merge=union` in `.gitattributes`. Two branches add different `port` lines to `settings.json`. On `feature-a`, a developer runs `git merge feature-b` and Git reports no conflict. The developer then runs `grep '"port"' settings.json` and sees: "port": 8080, "port": 9090 What does this result mean?

- A) `merge=union` kept both lines and reported no conflict, leaving a duplicated key, so this use breaks the rule that each line must stand alone.
- B) Git checked the merged file as JSON and accepted two `port` keys because their numbers differ.
- C) `-diff` on another path suppressed the conflict report for `settings.json` while the merge stayed unresolved.
- D) The duplicate key is harmless for `main` because union merge checks that the merged structure still has unique keys.

<details><summary>Answer</summary>

**A.** `merge=union` keeps the lines of both sides and reports no conflict. On this JSON file that produces a duplicated key, which is why union merge belongs only where each line stands alone.

- Why not B: `merge=union` combines lines without validating JSON keys, and the printed file still contains both lines.
- Why not C: `-diff` controls whether a difference is printed, and `settings.json` does not even have that attribute in this scenario.
- Why not D: The boundary case for union merge warns of a duplicated key or a broken file on `main`, so it does not guarantee unique keys.
- Ref: [modules/09-configuration-attributes-and-rerere.md](../modules/09-configuration-attributes-and-rerere.md#4-attributes), https://git-scm.com/docs/gitattributes

</details>

### Q-GIT-044 · Configuration, attributes and rerere · difficulty 1 · scenario

`~/.gitconfig` sets `user.name` to `Global User`, and `.git/config` in the current repository sets it to `Repo User`. No Worktree or Command value is set for `user.name`. A developer runs `git -c "user.name=Command User" config user.name` and sees: Command User The developer then runs `git config user.name` without `-c`. What does the second command print, and why?

- A) `Command User`, because `-c` writes its value into `.git/config` for later commands.
- B) `Global User`, because Global scope is read after Local scope.
- C) `Repo User`, because the second command has no Command scope value, so Local is the last scope that sets this value.
- D) `Command User` and `Repo User` on separate lines, because `git config` prints every scope's value.

<details><summary>Answer</summary>

**C.** `git -c key=value` is in Command scope, which Git reads after Local scope, so it supplies the value for the first command. In the second command no Command scope value is set, and Local is read after Global, so `Repo User` wins.

- Why not A: `-c` is listed under Command scope, not as a write to `.git/config`, so it does not replace the stored Local value.
- Why not B: Global is read before Local, and the last value wins for a setting with one value.
- Why not D: For a setting with one value Git keeps the last value, rather than printing one value per scope by default.
- Ref: [modules/09-configuration-attributes-and-rerere.md](../modules/09-configuration-attributes-and-rerere.md#1-formal-definition), https://git-scm.com/docs/gitattributes

</details>

### Q-GIT-045 · Configuration, attributes and rerere · difficulty 3 · scenario

A repository has `rerere.enabled=true`. During a repeated rebase, Git hits the same conflict in `app.cfg` again, writes a solution into the file, and stops. The developer runs `cat app.cfg` and sees: mode=old-bad-value The developer recognizes that this remembered resolution is wrong and runs `git rerere forget app.cfg`. Which statement is correct?

- A) Git stopped so the result could be inspected, and `git rerere forget app.cfg` removes the recorded resolution for that file.
- B) Git stopped because `rerere` never writes to conflicted files, and `forget` inserts conflict markers into `app.cfg`.
- C) `git rerere forget app.cfg` changes `rerere.enabled` to `false` in the Local configuration.
- D) Git stopped because no solution was stored, and `forget` saves the current `mode=old-bad-value` text as a new solution.

<details><summary>Answer</summary>

**A.** `rerere.enabled` makes Git store conflicts with their solutions and write a remembered solution into the file when the same conflict appears again. Git still stops for inspection, and `git rerere forget <file>` removes a remembered resolution, including a wrong one.

- Why not B: Git writes the remembered solution into the file and still stops, while `forget` removes the remembered resolution rather than inserting conflict markers.
- Why not C: The command removes the remembered resolution for the named file and does not change `rerere.enabled`.
- Why not D: A solution was stored and written into the file, which is why its value appears, and `forget` removes that stored resolution.
- Ref: [modules/09-configuration-attributes-and-rerere.md](../modules/09-configuration-attributes-and-rerere.md#6-rerere), https://git-scm.com/docs/gitattributes

</details>

### Q-GIT-046 · Hooks, signing and security · difficulty 2 · multi

Which statements about hooks are correct?

- A) pre-commit runs before the message is written and can stop the commit.
- B) pre-receive runs on the server once for each ref and can stop only that ref.
- C) commit-msg runs after the message is written and can be skipped with --no-verify.
- D) update runs once for each push and can stop the whole push.

<details><summary>Answer</summary>

**A,C.** pre-commit runs before the message is written and can stop the commit. commit-msg runs after the message is written, can stop the commit, and the author can skip it with --no-verify. pre-receive runs once for each push and can stop the whole push, while update runs once for each ref and can stop only that ref.

- Why not B: pre-receive is the hook that runs once for each push and can stop the whole push, and update is the one that runs once for each ref, not pre-receive once per ref.
- Why not D: update runs on the server once for each ref and can stop only that ref; it is pre-receive that runs once for each push and can stop the whole push.
- Ref: [modules/10-hooks-signing-and-security.md](../modules/10-hooks-signing-and-security.md#1-formal-definition), https://git-scm.com/docs/githooks

</details>

### Q-GIT-047 · Hooks, signing and security · difficulty 1 · scenario

A new teammate clones the repository and runs `ls .git/hooks`. The folder has only sample files, and the team's pre-commit check does not run. What is the reason?

- A) Git removed the team hooks because hooks can only exist on the server.
- B) Files in .git/hooks are not part of a clone; the project must share hooks by a setup tool, core.hooksPath, or configuration.
- C) The teammate must set commit.gpgSign true to turn local hooks on.
- D) A clone copies the hooks by default, so the teammate must have deleted them by hand.

<details><summary>Answer</summary>

**B.** A clone must not run foreign programs, so Git does not copy the hooks. A team shares them with a tool, with core.hooksPath or in the configuration.

- Why not A: Hooks run locally and on the server.
- Why not C: commit.gpgSign turns commit signing on; it does not enable or install local hooks.
- Why not D: A clone never copies hooks.
- Ref: [modules/10-hooks-signing-and-security.md](../modules/10-hooks-signing-and-security.md#2-share-hooks-with-a-team), https://git-scm.com/docs/githooks

</details>

### Q-GIT-048 · Hooks, signing and security · difficulty 3 · scenario

A developer signs a commit with an SSH key, and `git log -1 --format=%G?` does not print `G`. The signature is present, but the key is missing from `gpg.ssh.allowedSignersFile`. What should a review script conclude?

- A) The commit is unsigned, so the review script should reject it as malformed.
- B) The signature is valid and trusted because Git can read the SSH key from the commit.
- C) The signature is trusted because `%G?` prints `G` only when a signature is present.
- D) The signature is present but not trusted; the script must check the status and identity, not only the presence of a signature.

<details><summary>Answer</summary>

**D.** A signature is trusted only when a matching entry exists in `gpg.ssh.allowedSignersFile`. Without that entry, Git reports a signature that is present but not trusted, and `%G?` does not print `G`. A script that only checks whether a signature exists would accept it, so check the status and identity and keep the allowed signers list under review.

- Why not A: The signature is present; the missing trusted key affects trust, not whether a signature exists.
- Why not B: Git does not trust the SSH key just because it can read it; it needs a matching entry in gpg.ssh.allowedSignersFile.
- Why not C: `%G?` prints `G` for a good signature of a trusted key, and not for every signature.
- Ref: [modules/10-hooks-signing-and-security.md](../modules/10-hooks-signing-and-security.md#expert-and-niche-boundary-cases), https://git-scm.com/docs/githooks

</details>

### Q-GIT-049 · Hooks, signing and security · difficulty 2 · scenario

A developer removed a password in a new commit and says the problem is fixed. `git log -S 'secret' --oneline` still prints the older commit. What should the team do?

- A) Force-push the new commit and ask forks to pull it; the old commit then disappears from every clone.
- B) Run git filter-repo first, because rewriting history removes the need to revoke the secret.
- C) Revoke the secret and create a new one, inspect service logs for foreign use, and remove the secret from history only when necessary.
- D) Delete the file again with git rm and commit; the next commit removes the value from older objects.

<details><summary>Answer</summary>

**C.** A file deleted in a later commit still exists in the older commit, and every clone and fork has it. Revocation comes first, then the logs of the service, and a rewrite only when it is necessary. git filter-repo changes all ids and requires everybody to get a new clone, but rewriting does not replace revocation.

- Why not A: The old commit remains in clones and forks; a force-push does not remove it from forks, and rewriting is not the first step.
- Why not B: A rewrite does not replace the revocation, because old copies still exist.
- Why not D: A later deletion does not remove the value from older commits, and scanners still find it.
- Ref: [modules/10-hooks-signing-and-security.md](../modules/10-hooks-signing-and-security.md#4-secrets-in-the-history), https://git-scm.com/docs/githooks

</details>

### Q-GIT-050 · Hooks, signing and security · difficulty 3 · scenario

Git refuses a repository that belongs to another user and mentions `safe.directory`. A teammate proposes `git config --global --add safe.directory '*'`. What do you answer?

- A) Do not use `*`; it switches the check off for all folders.
- B) Use `*`; safe.directory then checks each folder separately.
- C) Set `safe.bareRepository=explicit`; it makes a repository owned by another user trusted.
- D) Set `protocol.file.allow`; it disables the ownership check for local paths.

<details><summary>Answer</summary>

**A.** safe.directory is the protection by which Git refuses a repository that belongs to another user. The value `*` switches the check off for all folders. The other settings address different protections: safe.bareRepository=explicit limits bare repositories found by Git, and protocol.file.allow controls local paths for submodules.

- Why not B: `*` switches the check off for all folders.
- Why not C: safe.bareRepository=explicit makes Git avoid bare repositories that it finds by itself; it does not make another user's repository trusted.
- Why not D: protocol.file.allow controls whether a submodule can use a local path; it does not disable the ownership check.
- Ref: [modules/10-hooks-signing-and-security.md](../modules/10-hooks-signing-and-security.md#5-repositories-that-you-do-not-trust), https://git-scm.com/docs/githooks

</details>

### Q-GIT-051 · Packs, large repositories and submodules · difficulty 2 · scenario

A job clones with `--depth=1` and then runs `git describe`. It prints `fatal: No names found, cannot describe anything.` A full clone takes four minutes. Which change fixes the job and keeps the clone small?

- A) Clone with `--filter=blob:none`
- B) Clone with `--single-branch` and `--depth=1`
- C) Run `git sparse-checkout set .` before `git describe`
- D) Run `git gc` after the clone

<details><summary>Answer</summary>

**A.** A partial clone has all commits and tags and loads the contents of files only when they are needed. `git describe` reads only commits and tags.

- Why not B: The history still has only one commit.
- Why not C: This changes the files on the disk and not the history.
- Why not D: Packing cannot add commits that were never downloaded.
- Ref: [modules/11-packs-large-repositories-and-submodules.md](../modules/11-packs-large-repositories-and-submodules.md#3-get-less), https://git-scm.com/docs/partial-clone

</details>

### Q-GIT-052 · Packs, large repositories and submodules · difficulty 3 · scenario

After a push of the main project, every other clone fails:

```text
$ git submodule update --init
fatal: remote error: upload-pack: not our ref 4f1c2d3...
```

It works on the computer of the author. What happened, and which setting prevents it?

- A) The URL in `.gitmodules` is wrong. Set `submodule.recurse=true`
- B) The submodule is on a branch and not on a commit. Set `submodule.branch=main`
- C) The commit of the submodule was never pushed. Set `push.recurseSubmodules=check`
- D) The clones are shallow. Set `fetch.unshallow=true`

<details><summary>Answer</summary>

**C.** The main project stores only the id of a commit. Here the commit exists only in the clone of the author. With `check`, Git refuses the push of the main project until the submodule is pushed.

- Why not A: With a wrong URL, Git could not reach the repository at all. Here the server answers.
- Why not B: A submodule always stores a commit id. A branch would not change this.
- Why not D: The message says that the server does not have the commit. The depth of the clone does not matter.
- Ref: [modules/11-packs-large-repositories-and-submodules.md](../modules/11-packs-large-repositories-and-submodules.md#6-submodules-and-their-alternatives), https://git-scm.com/docs/partial-clone

</details>

### Q-GIT-053 · Packs, large repositories and submodules · difficulty 2 · multi

What do two worktrees of one repository share?

- A) The index
- B) The objects
- C) `HEAD`
- D) The branches

<details><summary>Answer</summary>

**B,D.** Objects and refs exist once. Each worktree has its own files, its own index and its own `HEAD`.

- Why not A: Each worktree prepares its own next commit.
- Why not C: Each worktree is on its own branch.
- Ref: [modules/11-packs-large-repositories-and-submodules.md](../modules/11-packs-large-repositories-and-submodules.md#5-worktrees), https://git-scm.com/docs/partial-clone

</details>

### Q-GIT-054 · Packs, large repositories and submodules · difficulty 3 · single

Each commit describes a full snapshot. Why can a repository with 10 000 commits still be small?

- A) Git deletes the oldest snapshots automatically
- B) A commit stores only the changed lines
- C) Every commit is compressed as one archive
- D) Unchanged files share one blob, and a pack stores similar objects as differences

<details><summary>Answer</summary>

**D.** The snapshot is the model, and the pack is the storage. Both facts are true at the same time.

- Why not A: Git never deletes objects that a ref can reach.
- Why not B: A commit names a tree with all files. Differences are computed when you ask for them.
- Why not C: Objects are stored one by one and shared between commits.
- Ref: [modules/11-packs-large-repositories-and-submodules.md](../modules/11-packs-large-repositories-and-submodules.md#1-formal-definition), https://git-scm.com/docs/partial-clone

</details>

### Q-GIT-055 · Packs, large repositories and submodules · difficulty 2 · scenario

A developer runs `git sparse-checkout set apps/web` in a large repository and then commits a change. A colleague asks whether the commit has deleted all other folders. What is true?

- A) The commit contains all folders, because only the files on the disk are limited
- B) The commit contains only `apps/web`
- C) The other folders are ignored until the next merge
- D) The other folders were deleted in the index but not on the server

<details><summary>Answer</summary>

**A.** Sparse-checkout changes the working tree. The index still has all entries, so the new tree has them too.

- Why not B: The tree of a commit comes from the index, which is complete.
- Why not C: Nothing is ignored. A merge also works with all folders.
- Why not D: The index keeps the entries and marks them as not checked out.
- Ref: [modules/11-packs-large-repositories-and-submodules.md](../modules/11-packs-large-repositories-and-submodules.md#3-get-less), https://git-scm.com/docs/partial-clone

</details>

### Q-GIT-056 · Git 2.98 and the way to Git 3.0 · difficulty 1 · single

What happens to an existing repository with SHA-1 when you install Git 3.0?

- A) Git converts it to SHA-256 at the first command
- B) It continues to work with SHA-1
- C) Git opens it only for reading
- D) You have to clone it again

<details><summary>Answer</summary>

**B.** The new defaults apply to new repositories. The project has no plan to remove SHA-1.

- Why not A: There is no conversion of the objects in place.
- Why not C: Git still writes such repositories.
- Why not D: A clone would take over the same format.
- Ref: [modules/12-git-298-and-the-way-to-git-3.md](../modules/12-git-298-and-the-way-to-git-3.md#2-what-changes-in-git-30), https://git-scm.com/docs/BreakingChanges

</details>

### Q-GIT-057 · Git 2.98 and the way to Git 3.0 · difficulty 2 · scenario

A deployment script reads the current commit with `cat .git/refs/heads/main`. In a new repository it fails with `No such file or directory`, although `git log main` works. What is the best correction?

- A) Read `.git/packed-refs` when the file is missing
- B) Run `git gc` before the script
- C) Use `git rev-parse refs/heads/main`
- D) Create the file with `git branch -f main`

<details><summary>Answer</summary>

**C.** The command works with loose files, packed refs and reftable. The files are an internal detail.

- Why not A: With reftable this file has no refs either.
- Why not B: Packing moves refs away from single files and makes the problem more frequent.
- Why not D: With reftable no such file appears, and the script should not change a branch.
- Ref: [modules/12-git-298-and-the-way-to-git-3.md](../modules/12-git-298-and-the-way-to-git-3.md#5-prepare-your-scripts), https://git-scm.com/docs/BreakingChanges

</details>

### Q-GIT-058 · Git 2.98 and the way to Git 3.0 · difficulty 3 · scenario

A backup script runs `cd /srv/git/shop.git && git bundle create /backup/shop.bundle --all`. The folder is a bare repository. What happens when `safe.bareRepository` is `explicit`, and how do you prepare the script?

- A) Nothing changes, because the setting concerns only clones
- B) Git asks for a confirmation, so add `--yes`
- C) Git creates an empty bundle, so add `--mirror`
- D) Git refuses the repository. Name it with `git --git-dir=/srv/git/shop.git`

<details><summary>Answer</summary>

**D.** With `explicit`, Git does not use a bare repository that it only finds through the current folder. A repository that you name still works.

- Why not A: The setting concerns every command inside a bare repository.
- Why not B: Git shows an error and asks nothing.
- Why not C: No bundle is created, because Git stops before.
- Ref: [modules/12-git-298-and-the-way-to-git-3.md](../modules/12-git-298-and-the-way-to-git-3.md#2-what-changes-in-git-30), https://git-scm.com/docs/BreakingChanges

</details>

### Q-GIT-059 · Git 2.98 and the way to Git 3.0 · difficulty 2 · multi

Which problems of the `files` format does reftable solve?

- A) Two branch names that differ only in case collide on macOS
- B) Deleting one ref can rewrite a large file
- C) Blobs of large files need much space
- D) A push over a slow network takes long

<details><summary>Answer</summary>

**A,B.** Reftable does not use file names for refs, and it adds a small table for each change.

- Why not C: Reftable stores names and not contents.
- Why not D: The format is local. The transport sends objects as before.
- Ref: [modules/12-git-298-and-the-way-to-git-3.md](../modules/12-git-298-and-the-way-to-git-3.md#3-reftable), https://git-scm.com/docs/BreakingChanges

</details>

### Q-GIT-060 · Git 2.98 and the way to Git 3.0 · difficulty 3 · scenario

A team created its repository with `git init --object-format=sha256`. The first push fails, because the server supports only SHA-1. The repository has 30 commits. What can the team do?

- A) Run `git refs migrate --ref-format=files` and push again
- B) Export the history and import it into a new repository with SHA-1. All ids change
- C) Set `init.defaultObjectFormat=sha1` in the existing repository
- D) Push with `--force`, so that the server takes over the format

<details><summary>Answer</summary>

**B.** The object format is fixed when the repository is created. The contents can be written again in a new repository, for example with `git fast-export` and `git fast-import`.

- Why not A: This converts the storage of the refs and not the objects.
- Why not C: The setting applies only to new repositories.
- Why not D: A forced push changes which commit a branch names. The server still cannot read the objects.
- Ref: [modules/12-git-298-and-the-way-to-git-3.md](../modules/12-git-298-and-the-way-to-git-3.md#1-formal-definition), https://git-scm.com/docs/BreakingChanges

</details>

## Mock exam

24 questions in 45 minutes, without notes. For a question with several right answers, all of them are needed. Compare your answers with the scoring key below.

| Question ID | Domain                                   | Difficulty |
| :---------- | :--------------------------------------- | :--------- |
| Q-GIT-002   | Objects, commits and ids                 | 3          |
| Q-GIT-004   | Objects, commits and ids                 | 2          |
| Q-GIT-007   | Index, working tree and undo             | 3          |
| Q-GIT-009   | Index, working tree and undo             | 2          |
| Q-GIT-012   | Branches, refs and the reflog            | 2          |
| Q-GIT-014   | Branches, refs and the reflog            | 2          |
| Q-GIT-017   | Merging and conflicts                    | 2          |
| Q-GIT-019   | Merging and conflicts                    | 3          |
| Q-GIT-022   | Rewriting history                        | 2          |
| Q-GIT-024   | Rewriting history                        | 3          |
| Q-GIT-027   | Remotes, fetch, push and force           | 1          |
| Q-GIT-029   | Remotes, fetch, push and force           | 2          |
| Q-GIT-032   | Investigating and recovering             | 2          |
| Q-GIT-034   | Investigating and recovering             | 2          |
| Q-GIT-037   | Team workflows and releases              | 2          |
| Q-GIT-039   | Team workflows and releases              | 2          |
| Q-GIT-042   | Configuration, attributes and rerere     | 2          |
| Q-GIT-044   | Configuration, attributes and rerere     | 1          |
| Q-GIT-047   | Hooks, signing and security              | 1          |
| Q-GIT-049   | Hooks, signing and security              | 2          |
| Q-GIT-052   | Packs, large repositories and submodules | 3          |
| Q-GIT-054   | Packs, large repositories and submodules | 3          |
| Q-GIT-057   | Git 2.98 and the way to Git 3.0          | 2          |
| Q-GIT-059   | Git 2.98 and the way to Git 3.0          | 2          |

| Right answers | What to do next                                              |
| :------------ | :----------------------------------------------------------- |
| 20–24         | Explain three answers aloud without the text                 |
| 16–19         | Read the modules of the wrong answers and run their examples |
| 0–15          | Follow the ordered route of the study path again             |

## Scoring key

| Question ID | Domain                                   | Type     | Difficulty | Answer |
| :---------- | :--------------------------------------- | :------- | :--------- | :----- |
| Q-GIT-001   | Objects, commits and ids                 | single   | 1          | A      |
| Q-GIT-002   | Objects, commits and ids                 | scenario | 3          | B      |
| Q-GIT-003   | Objects, commits and ids                 | scenario | 2          | C      |
| Q-GIT-004   | Objects, commits and ids                 | scenario | 2          | D      |
| Q-GIT-005   | Objects, commits and ids                 | multi    | 3          | A,B    |
| Q-GIT-006   | Index, working tree and undo             | scenario | 2          | B      |
| Q-GIT-007   | Index, working tree and undo             | scenario | 3          | C      |
| Q-GIT-008   | Index, working tree and undo             | scenario | 3          | B      |
| Q-GIT-009   | Index, working tree and undo             | multi    | 2          | A,B,C  |
| Q-GIT-010   | Index, working tree and undo             | ordering | 3          | D      |
| Q-GIT-011   | Branches, refs and the reflog            | multi    | 2          | A,D    |
| Q-GIT-012   | Branches, refs and the reflog            | scenario | 2          | C      |
| Q-GIT-013   | Branches, refs and the reflog            | scenario | 2          | B      |
| Q-GIT-014   | Branches, refs and the reflog            | scenario | 2          | D      |
| Q-GIT-015   | Branches, refs and the reflog            | single   | 3          | A      |
| Q-GIT-016   | Merging and conflicts                    | single   | 1          | B      |
| Q-GIT-017   | Merging and conflicts                    | scenario | 2          | C      |
| Q-GIT-018   | Merging and conflicts                    | multi    | 3          | A,D    |
| Q-GIT-019   | Merging and conflicts                    | scenario | 3          | D      |
| Q-GIT-020   | Merging and conflicts                    | ordering | 2          | A      |
| Q-GIT-021   | Rewriting history                        | single   | 1          | B      |
| Q-GIT-022   | Rewriting history                        | multi    | 2          | A,C    |
| Q-GIT-023   | Rewriting history                        | scenario | 2          | D      |
| Q-GIT-024   | Rewriting history                        | scenario | 3          | A      |
| Q-GIT-025   | Rewriting history                        | scenario | 3          | C      |
| Q-GIT-026   | Remotes, fetch, push and force           | scenario | 2          | B      |
| Q-GIT-027   | Remotes, fetch, push and force           | multi    | 1          | A,C    |
| Q-GIT-028   | Remotes, fetch, push and force           | scenario | 3          | C      |
| Q-GIT-029   | Remotes, fetch, push and force           | scenario | 2          | A      |
| Q-GIT-030   | Remotes, fetch, push and force           | ordering | 2          | B      |
| Q-GIT-031   | Investigating and recovering             | scenario | 3          | C      |
| Q-GIT-032   | Investigating and recovering             | scenario | 2          | A      |
| Q-GIT-033   | Investigating and recovering             | scenario | 2          | B      |
| Q-GIT-034   | Investigating and recovering             | multi    | 2          | A,B    |
| Q-GIT-035   | Investigating and recovering             | ordering | 1          | D      |
| Q-GIT-036   | Team workflows and releases              | single   | 1          | D      |
| Q-GIT-037   | Team workflows and releases              | multi    | 2          | A,B    |
| Q-GIT-038   | Team workflows and releases              | scenario | 3          | A      |
| Q-GIT-039   | Team workflows and releases              | scenario | 2          | C      |
| Q-GIT-040   | Team workflows and releases              | scenario | 2          | B      |
| Q-GIT-041   | Configuration, attributes and rerere     | ordering | 2          | D      |
| Q-GIT-042   | Configuration, attributes and rerere     | scenario | 2          | B      |
| Q-GIT-043   | Configuration, attributes and rerere     | scenario | 3          | A      |
| Q-GIT-044   | Configuration, attributes and rerere     | scenario | 1          | C      |
| Q-GIT-045   | Configuration, attributes and rerere     | scenario | 3          | A      |
| Q-GIT-046   | Hooks, signing and security              | multi    | 2          | A,C    |
| Q-GIT-047   | Hooks, signing and security              | scenario | 1          | B      |
| Q-GIT-048   | Hooks, signing and security              | scenario | 3          | D      |
| Q-GIT-049   | Hooks, signing and security              | scenario | 2          | C      |
| Q-GIT-050   | Hooks, signing and security              | scenario | 3          | A      |
| Q-GIT-051   | Packs, large repositories and submodules | scenario | 2          | A      |
| Q-GIT-052   | Packs, large repositories and submodules | scenario | 3          | C      |
| Q-GIT-053   | Packs, large repositories and submodules | multi    | 2          | B,D    |
| Q-GIT-054   | Packs, large repositories and submodules | single   | 3          | D      |
| Q-GIT-055   | Packs, large repositories and submodules | scenario | 2          | A      |
| Q-GIT-056   | Git 2.98 and the way to Git 3.0          | single   | 1          | B      |
| Q-GIT-057   | Git 2.98 and the way to Git 3.0          | scenario | 2          | C      |
| Q-GIT-058   | Git 2.98 and the way to Git 3.0          | scenario | 3          | D      |
| Q-GIT-059   | Git 2.98 and the way to Git 3.0          | multi    | 2          | A,B    |
| Q-GIT-060   | Git 2.98 and the way to Git 3.0          | scenario | 3          | B      |
