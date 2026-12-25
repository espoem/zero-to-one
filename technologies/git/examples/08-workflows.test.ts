import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GitLab } from './lib/git-lab.ts';

function topic(lab: GitLab): void {
  lab.init('repo');
  lab.commit('repo', 'base', { a: '1\n' });
  lab.git('repo', 'switch', '--quiet', '-c', 'topic');
  lab.commit('repo', 'part 1', { a: '2\n' });
  lab.commit('repo', 'part 2', { a: '3\n' });
  lab.git('repo', 'switch', '--quiet', 'main');
}

test('a squash merge has one parent, so Git does not know that the branch was merged', () => {
  using lab = new GitLab();
  topic(lab);
  lab.git('repo', 'merge', '--quiet', '--squash', 'topic');
  lab.git('repo', 'commit', '--quiet', '-m', 'the feature');
  assert.equal(lab.git('repo', 'log', '-1', '--format=%P').split(' ').length, 1);
  assert.equal(lab.git('repo', 'branch', '--merged', 'main').includes('topic'), false);
});

test('more work on a branch after its squash merge conflicts with its own changes', () => {
  using lab = new GitLab();
  topic(lab);
  lab.git('repo', 'merge', '--quiet', '--squash', 'topic');
  lab.git('repo', 'commit', '--quiet', '-m', 'the feature');
  lab.git('repo', 'switch', '--quiet', 'topic');
  lab.commit('repo', 'part 3', { a: '4\n' });
  assert.equal(lab.try('repo', 'merge', 'main').code, 1);
  lab.git('repo', 'merge', '--abort');
  lab.git('repo', 'rebase', '--quiet', '--onto', 'main', 'topic~1');
  assert.deepEqual(lab.subjects('repo'), ['base', 'the feature', 'part 3']);
});

test('describe counts the commits since the last annotated tag and ignores a lightweight one', () => {
  using lab = new GitLab();
  lab.init('repo');
  lab.commit('repo', 'release');
  lab.git('repo', 'tag', '-a', 'v1.0.0', '-m', 'first release');
  lab.commit('repo', 'fix');
  lab.git('repo', 'tag', 'my-note');
  assert.match(lab.git('repo', 'describe'), /^v1\.0\.0-1-g[0-9a-f]+$/);
  assert.equal(lab.git('repo', 'cat-file', '-t', 'v1.0.0'), 'tag');
  assert.equal(lab.git('repo', 'cat-file', '-t', 'my-note'), 'commit');
});

test('range-diff compares two versions of a branch commit by commit', () => {
  using lab = new GitLab();
  topic(lab);
  lab.git('repo', 'branch', 'before', 'topic');
  lab.git('repo', 'switch', '--quiet', 'topic');
  lab.git('repo', 'commit', '--quiet', '--amend', '-m', 'part 2, better');
  const lines = lab.git('repo', 'range-diff', '--no-color', 'main', 'before', 'topic').split('\n');
  assert.match(lines[0]!, /^1: .* = 1: .* part 1$/);
  assert.match(lines[1]!, /^2: .* ! 2: /);
});
