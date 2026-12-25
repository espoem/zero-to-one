# Module 11: Packs, large repositories and submodules

A repository becomes slow for one of three reasons: it has many objects, many files in the working tree, or many refs. Each reason has another remedy, so measure first.

## 1. Formal definition

A new object is stored as a single compressed file, called a **loose** object. A **pack** holds many objects in one file. It can store an object as a **delta**, which is the difference from another object in the pack. An index file gives the position of each object.

| Command                               | Shows                                       |
| :------------------------------------ | :------------------------------------------ |
| `git count-objects -vH`               | Number and size of loose and packed objects |
| `git repo structure`                  | Counts and sizes by kind of object          |
| `git status` with `GIT_TRACE2_PERF=1` | Where the time goes                         |

The difference between versions is only a matter of storage. Every commit still describes a full snapshot.

## 2. Maintenance

`git maintenance start` registers the repository and runs tasks in the background: it packs objects, updates the commit-graph and fetches ahead of time. A registered repository gets the **incremental** strategy, which deletes no data, and its automatic maintenance after other commands is off.

In a repository that is not registered, manual and automatic maintenance use the **geometric** strategy since Git 2.54. It joins small packs and leaves the large ones alone, so most runs are short.

Objects that no ref and no reflog reaches can be deleted when they are older than two weeks. The age counts from the time when the object was written, so an old commit can disappear with the next `git gc`.

## 3. Get less

| Way | Leaves out | Consequence |
| :-- | :-- | :-- |
| `--depth=1` | Older commits | No merge base, no full blame, and `git describe` finds only a tag on a fetched commit |
| `--filter=blob:none` | Contents of files, until they are needed | The full history of commits, and more requests later |
| `git sparse-checkout set <folder>` | Files in the working tree | All commits still contain all files. To download less as well, clone with `--filter=blob:none --sparse` first |
| `--single-branch` | Other branches | `git fetch` ignores them until you run `git remote set-branches --add origin <branch>` |

```mermaid
flowchart TD
    Q["The clone is slow"] --> P{"Who uses it?"}
    P -->|"a job that builds once"| D["--depth=1"]
    P -->|"a developer"| F["--filter=blob:none"]
    F --> S{"Do they need all folders?"}
    S -->|"no"| C["sparse-checkout"]
```

A partial clone needs the server for old contents. `git blame` can then load many blobs one after another and be very slow.

## 4. Large files

Git stores each version of a file for ever. Text shrinks well in a pack, and videos or archives do not. Git LFS keeps such files outside and stores pointers. Everyone needs the LFS program, and the server needs space for it. Files that a build creates belong into an artifact store.

## 5. Worktrees

`git worktree add ../hotfix release/1.4` checks out the branch `release/1.4` in a second folder with its own index and `HEAD`. Both share the objects and refs. It is faster than a second clone and cleaner than a stash. A branch can be checked out in only one worktree at a time.

Installed packages and build results are not shared, so each worktree needs its own.

## 6. Submodules and their alternatives

A submodule is an entry in a tree that names one commit of another repository. The file `.gitmodules` says where to find it.

| Way             | Version is fixed by    | Fits when                                    |
| :-------------- | :--------------------- | :------------------------------------------- |
| Package manager | A lock file            | The code is published as a package           |
| Submodule       | A commit id            | You need the exact source of another project |
| Subtree         | A copy in your history | Users should not need extra commands         |
| One repository  | The same commit        | The parts change together                    |

A plain clone leaves submodules empty. Use `git clone --recurse-submodules` or `git submodule update --init --recursive`. Push the submodule before the main project, or set `push.recurseSubmodules=check`, so that nobody gets an id that does not exist on the server.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The pipeline that lost its version**

- **Naive assumption / failure mode:** a shallow clone is only a faster clone.
- **Mechanism and observable signal:** the job calls `git describe` or compares with `main`. It fails with `No names found` or finds no merge base.
- **Production practice and trade-off:** use `--filter=blob:none` for jobs that need the history. It downloads more than `--depth=1` and much less than a full clone.

**Case 2: The submodule that nobody can load**

- **Naive assumption / failure mode:** a push of the main project also publishes the submodule.
- **Mechanism and observable signal:** the main project names a commit that exists only on one computer. Every other clone fails with `not our ref`.
- **Production practice and trade-off:** set `push.recurseSubmodules=check`. Git then refuses the push of the main project. It looks only at the remote-tracking branches of the submodule and does not ask its server, so they have to be current.

## Expert and Niche Boundary Cases

- **Contents on demand — Trigger:** a partial clone reads an old version of a file. **Observable signal:** the number of missing objects falls, and the command needs the network. **Blast radius:** work without a connection, and long loops over the history. **Decision/containment rule:** fetch the needed range ahead of time, or use a full clone for analysis. Proof: [`../examples/11-scale.test.ts`](../examples/11-scale.test.ts) › `"a shallow clone cuts the history, and a partial clone keeps it and loads old files on demand"` asserts the count before and after.
- **One branch, two worktrees — Trigger:** you switch to a branch that another worktree uses. **Observable signal:** Git refuses the switch and names the other folder. **Blast radius:** none, the refusal protects the index of the other folder. **Decision/containment rule:** use `--detach` when you only want to look. Proof: [`../examples/11-scale.test.ts`](../examples/11-scale.test.ts) › `"a worktree shares the objects, and one branch cannot be checked out twice"` asserts the refusal.

## Continuity

- **Previous module:** [Module 10: Hooks, signing and security](10-hooks-signing-and-security.md).
- **Next module:** [Module 12: Git 2.98 and the way to Git 3.0](12-git-298-and-the-way-to-git-3.md).
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 11 of 12.
- **Owned here:** [git · Module 11 §3 Get less](#3-get-less).

## Interview Drill

<details><summary>If every commit is a full snapshot, why is a repository small?</summary>

Unchanged files share one blob, and a pack stores similar objects as differences. See [§1](#1-formal-definition).

</details>

<details><summary>What is the difference between a shallow and a partial clone?</summary>

The shallow one has no old commits. The partial one has all commits and loads contents when they are needed. See [§3](#3-get-less).

</details>

<details><summary>Does sparse-checkout make commits smaller?</summary>

No. It only limits the files on the disk. See [§3](#3-get-less).

</details>

<details><summary>When is a worktree better than a stash?</summary>

When you need two branches at the same time, for example a fix during longer work. See [§5](#5-worktrees).

</details>

<details><summary>What exactly does a submodule store in the main project?</summary>

The id of one commit, and in `.gitmodules` the path and the URL. See [§6](#6-submodules-and-their-alternatives).

</details>
