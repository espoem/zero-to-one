# Demo: a week of a small team

Ada, Bob and Eve share one server. The script plays their week with real Git in a temporary folder and checks each result.

```bash
mise exec -- npm run demo:e2e
```

| Day | What happens | Module |
| :-- | :-- | :-- |
| Monday | Ada publishes the project. The server gets a `pre-receive` hook with two rules | [10](../../modules/10-hooks-signing-and-security.md) |
| Tuesday | Bob corrects an older commit with `--fixup` before the review | [05](../../modules/05-rewriting-history.md) |
| Wednesday | Eve was faster. Bob solves the conflict in a rebase and replaces only his own branch. Ada merges it | [04](../../modules/04-merging-and-conflicts.md), [06](../../modules/06-remotes-fetch-push-and-force.md) |
| Thursday | The server refuses a forced push to `main` and a file with a token | [10](../../modules/10-hooks-signing-and-security.md) |
| Friday | The price is wrong. `git bisect` finds the commit, Ada reverts it and publishes a release | [07](../../modules/07-investigating-and-recovering.md), [08](../../modules/08-team-workflows-and-releases.md) |

```mermaid
flowchart LR
    A["Ada"] -->|"push"| H{"pre-receive"}
    B["Bob"] -->|"push"| H
    E["Eve"] -->|"push"| H
    H -->|"accepted"| S["server.git"]
    H -->|"refused"| R["nothing changes"]
```

## Things to try

1. Remove the rule about `main` from `RULES` in [`team-week.ts`](team-week.ts). The check on Thursday fails, because the commits of the others disappear.
2. Change the bisect script so that it always ends with 1. Bisect then names the first commit after the good one.
3. Replace `--no-ff` with `--squash` and a commit. Compare the graph at the end.

The token check in the hook looks only at the last commit of a push. A token in an older commit of the same push passes. A real server has to check every new commit.
