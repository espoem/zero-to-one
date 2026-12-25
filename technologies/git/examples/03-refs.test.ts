import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GitLab } from './lib/git-lab.ts';

test('a branch is a name for one commit, and a commit moves only the current branch', () => {
  using lab = new GitLab();
  lab.init('repo');
  const first = lab.commit('repo', 'first');
  lab.git('repo', 'branch', 'other');
  const second = lab.commit('repo', 'second');
  assert.equal(lab.git('repo', 'symbolic-ref', 'HEAD'), 'refs/heads/main');
  assert.equal(lab.git('repo', 'rev-parse', 'main'), second);
  assert.equal(lab.git('repo', 'rev-parse', 'other'), first);
});

test('a commit on a detached HEAD belongs to no branch, and the reflog still finds it', () => {
  using lab = new GitLab();
  lab.init('repo');
  lab.commit('repo', 'first');
  lab.git('repo', 'switch', '--quiet', '--detach');
  const lost = lab.commit('repo', 'experiment');
  lab.git('repo', 'switch', '--quiet', 'main');
  assert.equal(lab.git('repo', 'branch', '--contains', lost), '');
  assert.equal(lab.git('repo', 'rev-parse', 'HEAD@{1}'), lost);
  lab.git('repo', 'branch', 'saved', lost);
  assert.deepEqual(lab.subjects('repo', 'saved'), ['first', 'experiment']);
});

test('branch -d refuses a branch whose commits are not merged', () => {
  using lab = new GitLab();
  lab.init('repo');
  lab.commit('repo', 'first');
  lab.git('repo', 'switch', '--quiet', '-c', 'topic');
  lab.commit('repo', 'work');
  lab.git('repo', 'switch', '--quiet', 'main');
  assert.match(lab.try('repo', 'branch', '-d', 'topic').err, /not fully merged/);
  assert.equal(lab.try('repo', 'branch', '-D', 'topic').code, 0);
});

test('a branch and a folder of branches cannot share a name', () => {
  using lab = new GitLab();
  lab.init('repo');
  lab.commit('repo', 'first');
  lab.git('repo', 'branch', 'release');
  assert.notEqual(lab.try('repo', 'branch', 'release/1.0').code, 0);
});

test('two dots select commits of one side, three dots select commits of both sides', () => {
  using lab = new GitLab();
  lab.init('repo');
  lab.commit('repo', 'base');
  lab.git('repo', 'switch', '--quiet', '-c', 'topic');
  lab.commit('repo', 'topic work');
  lab.git('repo', 'switch', '--quiet', 'main');
  lab.commit('repo', 'main work');
  assert.deepEqual(lab.subjects('repo', 'main..topic'), ['topic work']);
  assert.deepEqual(lab.subjects('repo', 'main...topic').sort(), ['main work', 'topic work']);
});

test('update-ref with an old value refuses to move a branch that somebody else moved', () => {
  using lab = new GitLab();
  lab.init('repo');
  const first = lab.commit('repo', 'first');
  const second = lab.commit('repo', 'second');
  const result = lab.try('repo', 'update-ref', 'refs/heads/main', first, first);
  assert.notEqual(result.code, 0);
  assert.equal(lab.git('repo', 'rev-parse', 'main'), second);
});
