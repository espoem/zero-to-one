# branch-audit

Shows what would be lost if an old branch were deleted. It only reads the repository.

```bash
mise exec -- node tools/branch-audit/audit.mjs        # compare with main
mise exec -- node tools/branch-audit/audit.mjs v1.0   # compare with another base
```

For each other local or remote branch the tool counts the file versions at its tip that no commit of the base contains, and lists those whose path the base does not have. A branch with zero versions has no content of its own at its tip. The tool looks only at the tip and not at older commits of the branch.

A rebase or squash merge changes the commit ids, so `git branch --merged` reports merged branches as unmerged. `git cherry` compares patches and fails for squash merges and for commits that were changed later. The tool compares file contents instead. It reads the history of the base once, so the time does not grow with the number of files that differ.
