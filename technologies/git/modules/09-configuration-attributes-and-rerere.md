# Module 09: Configuration, attributes and rerere

Two kinds of settings exist. The configuration belongs to a person or a clone and is never pushed. Attributes are a file in the project, so every clone gets them. Put a rule into the right one, or it will work only on your machine.

## 1. Formal definition

Git reads the configuration files in a fixed order. For a setting with one value, the last value wins.

| Order | Scope    | File                                                        |
| :---- | :------- | :---------------------------------------------------------- |
| 1     | System   | The `gitconfig` of the installation                         |
| 2     | Global   | `~/.config/git/config`, then `~/.gitconfig`                 |
| 3     | Local    | `config` in the folder `.git`                               |
| 4     | Worktree | `config.worktree`, when this extension is on                |
| 5     | Command  | `git -c key=value` and variables such as `GIT_CONFIG_COUNT` |

`git config list --show-origin --show-scope` prints where each value comes from.

## 2. Different settings for different folders

`includeIf` reads another file only when a condition holds:

```ini
[includeIf "gitdir:~/work/"]
    path = ~/.config/git/work
```

All repositories below `~/work/` then use the work address. Other conditions look at the current branch with `onbranch:`, at the remote with `hasconfig:remote.*.url:`, and since Git 2.98 at the name of the computer.

An included file takes the place of the `include` line. Settings after this line win over it, and settings before it lose.

## 3. A useful start

| Setting                        | Effect                                                |
| :----------------------------- | :---------------------------------------------------- |
| `pull.ff=only`                 | A pull stops when it would need a merge               |
| `push.autoSetupRemote=true`    | The first push of a branch sets its upstream          |
| `push.useForceIfIncludes=true` | Module 06 explains it                                 |
| `fetch.prune=true`             | Deleted branches disappear from the tracking branches |
| `merge.conflictStyle=zdiff3`   | Conflicts also show the base                          |
| `rebase.autosquash=true`       | Fixup commits are sorted in an interactive rebase     |
| `rerere.enabled=true`          | Git remembers how you solved a conflict               |

## 4. Attributes

`.gitattributes` gives properties to paths. The last matching line wins for each property.

| Attribute                  | Effect                                           |
| :------------------------- | :----------------------------------------------- |
| `* text=auto`              | Text files are stored with LF                    |
| `*.bat text eol=crlf`      | The file on the disk has CRLF, the stored one LF |
| `*.png binary`             | No conversion, no text difference, no text merge |
| `CHANGELOG.md merge=union` | A merge keeps the lines of both sides            |
| `package-lock.json -diff`  | The difference is not printed                    |
| `docs/ export-ignore`      | `git archive` leaves the folder out              |

After you add `text` to an existing project, run `git add --renormalize .` and commit the result once.

## 5. Filters

A **clean** filter changes a file on the way into the store, and a **smudge** filter on the way out. Git LFS works this way: it stores a small pointer in Git and the large file elsewhere.

The attribute is in the project, but the command of the filter is in the configuration of each clone. A clone without the command gets the stored text, and Git does not complain. `filter.<name>.required=true` does not help here, because it is also in the configuration of each clone. It only turns a missing or failing command into an error in a clone that already knows the filter. So install the filter in every clone and job, and let the pipeline check the content.

A clean filter is a weak protection for secrets, because one clone without the configuration is enough to commit them.

## 6. rerere

The name means "reuse recorded resolution". With `rerere.enabled`, Git stores each conflict together with your solution. When the same conflict appears again, for example in a repeated rebase, Git writes your solution into the file.

It still stops, so that you can look at the result. A wrong solution is remembered too. `git rerere forget <file>` removes it while the file is still in conflict.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Every line changed**

- **Naive assumption / failure mode:** line endings are a setting of each developer.
- **Mechanism and observable signal:** one editor saved a file with CRLF. The difference shows all lines, and blame names the wrong person.
- **Production practice and trade-off:** commit `* text=auto` and normalise the project once. This one commit touches many files, so do it when few branches are open.

**Case 2: The commit with the private address**

- **Naive assumption / failure mode:** you will remember to set the address in each new clone.
- **Mechanism and observable signal:** the global value was used, and the published commit shows it. The commit cannot change without a new id.
- **Production practice and trade-off:** remove the address from the global configuration, set it only with `includeIf` by folder, and set `user.useConfigOnly=true`. Git then refuses a commit in a folder without an address. With a global address, this setting does nothing.

## Expert and Niche Boundary Cases

- **Filter without a command — Trigger:** a clone has the attribute and not the configuration of the filter. **Observable signal:** the file contains the stored text, and no message appears. **Blast radius:** builds use a pointer or an empty value. **Decision/containment rule:** install the filter in each job, and let the pipeline check the content of the file. Proof: [`../examples/09-configuration.test.ts`](../examples/09-configuration.test.ts) › `"a clean filter changes what is stored, and a clone without the filter gets the stored text"` asserts the text in both clones.
- **Union merge of a structured file — Trigger:** `merge=union` is set for JSON or YAML. **Observable signal:** the merge reports no conflict, and the file has both lines. **Blast radius:** a duplicated key or a broken file on `main`. **Decision/containment rule:** use it only for files where each line stands alone. Proof: [`../examples/09-configuration.test.ts`](../examples/09-configuration.test.ts) › `"merge=union keeps the lines of both sides and reports no conflict"` asserts the merged text.

## Continuity

- **Previous module:** [Module 08: Team workflows and releases](08-team-workflows-and-releases.md).
- **Next module:** [Module 10: Hooks, signing and security](10-hooks-signing-and-security.md) enforces rules.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 9 of 12.
- **Owned here:** [git · Module 09 §4 Attributes](#4-attributes).

## Interview Drill

<details><summary>Which value wins when a setting is global and local?</summary>

The local one, because Git reads it later. A value on the command line wins over both. See [§1](#1-formal-definition).

</details>

<details><summary>How do you use another address for the repositories of your company?</summary>

With `includeIf` and a `gitdir:` condition. See [§2](#2-different-settings-for-different-folders).

</details>

<details><summary>Why do line endings belong into .gitattributes and not into the configuration?</summary>

The file is part of the project, so every clone follows the same rule. See [§4](#4-attributes).

</details>

<details><summary>What happens when a filter is not configured in a clone?</summary>

Git writes the stored text without a message. `required` changes nothing, because it is missing in this clone too. See [§5](#5-filters).

</details>

<details><summary>What is the risk of rerere?</summary>

It repeats a wrong solution as well as a right one. Read the result before you continue. See [§6](#6-rerere).

</details>
