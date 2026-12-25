#!/bin/bash
# Turns the two folders into Git repositories, as a Git server would have them.
set -euo pipefail
export GIT_AUTHOR_NAME=lab GIT_AUTHOR_EMAIL=lab@example.com GIT_COMMITTER_NAME=lab GIT_COMMITTER_EMAIL=lab@example.com
for name in library shop; do
  cp -r "/srv/source/$name" "/srv/git/$name"
  git -C "/srv/git/$name" init -q -b main
  git -C "/srv/git/$name" add .
  git -C "/srv/git/$name" commit -q -m "first version"
done
git -C /srv/git/shop branch feature/price
