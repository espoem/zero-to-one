import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GitLab } from './lib/git-lab.ts';

function withTopic(lab: GitLab): void {
  lab.init('repo');
  lab.commit('repo', 'base', { a: '1\n' });
  lab.git('repo', 'switch', '--quiet', '-c', 'topic');
  lab.commit('repo', 'topic 1', { t1: '1\n' });
  lab.commit('repo', 'topic 2', { t2: '1\n' });
  lab.git('repo', 'switch', '--quiet', 'main');
  lab.commit('repo', 'main work', { m: '1\n' });
}

test('a rebase copies the commits to a new base and leaves the old ones behind', () => {
  using lab = new GitLab();
  withTopic(lab);
  const old = lab.git('repo', 'rev-parse', 'topic');
  lab.git('repo', 'switch', '--quiet', 'topic');
  lab.git('repo', 'rebase', '--quiet', 'main');
  assert.deepEqual(lab.subjects('repo'), ['base', 'main work', 'topic 1', 'topic 2']);
  assert.notEqual(lab.git('repo', 'rev-parse', 'topic'), old);
  assert.equal(lab.git('repo', 'rev-parse', 'ORIG_HEAD'), old);
});

test('rebase --onto moves a branch that started on another topic', () => {
  using lab = new GitLab();
  withTopic(lab);
  lab.git('repo', 'switch', '--quiet', '-c', 'child', 'topic');
  lab.commit('repo', 'child work', { c: '1\n' });
  lab.git('repo', 'rebase', '--quiet', '--onto', 'main', 'topic');
  assert.deepEqual(lab.subjects('repo'), ['base', 'main work', 'child work']);
});

test('reset moves the branch: soft keeps the index, mixed the files, hard nothing', () => {
  using lab = new GitLab();
  const statusAfter = (mode: string): string => {
    lab.init(mode);
    lab.commit(mode, 'first', { a: '1\n' });
    lab.commit(mode, 'second', { a: '2\n' });
    lab.git(mode, 'reset', '--quiet', `--${mode}`, 'HEAD~');
    return lab.git(mode, 'status', '--short');
  };
  assert.deepEqual(['soft', 'mixed', 'hard'].map(statusAfter), ['M  a', ' M a', '']);
});

test('after the revert of a merge, a second merge of the branch does not bring its work back', () => {
  using lab = new GitLab();
  withTopic(lab);
  lab.git('repo', 'merge', '--quiet', 'topic', '-m', 'merge');
  lab.git('repo', 'revert', '--no-edit', '-m', '1', 'HEAD');
  assert.equal(lab.git('repo', 'ls-files'), 'a\nm');
  assert.match(lab.git('repo', 'merge', 'topic'), /Already up to date/);
  lab.git('repo', 'revert', '--no-edit', 'HEAD');
  assert.equal(lab.git('repo', 'ls-files'), 'a\nm\nt1\nt2');
});

test('autosquash folds a fixup commit into the commit that it names', () => {
  using lab = new GitLab();
  withTopic(lab);
  lab.git('repo', 'switch', '--quiet', 'topic');
  lab.write('repo', 't1', 'fixed\n');
  lab.git('repo', 'add', 't1');
  lab.git('repo', 'commit', '--quiet', '--fixup', 'HEAD~');
  lab.git('repo', 'rebase', '--quiet', '--autosquash', 'main');
  assert.deepEqual(lab.subjects('repo', 'main..'), ['topic 1', 'topic 2']);
  assert.equal(lab.git('repo', 'show', 'HEAD~:t1'), 'fixed');
});

test('cherry-pick copies one change, and cherry finds the copy by its patch', () => {
  using lab = new GitLab();
  withTopic(lab);
  lab.git('repo', 'cherry-pick', 'topic~');
  assert.equal(lab.git('repo', 'log', '-1', '--format=%s'), 'topic 1');
  const marks = lab
    .git('repo', 'cherry', 'main', 'topic')
    .split('\n')
    .map((line) => line[0]);
  assert.deepEqual(marks, ['-', '+']);
});

test('git history rewords an old commit and moves every branch above it', () => {
  using lab = new GitLab();
  withTopic(lab);
  lab.git('repo', 'branch', 'copy', 'topic');
  lab.git('repo', '-c', 'core.editor=printf "better\\n" >', 'history', 'reword', 'topic~');
  assert.deepEqual(lab.subjects('repo', 'topic'), ['base', 'better', 'topic 2']);
  assert.equal(lab.git('repo', 'rev-parse', 'copy'), lab.git('repo', 'rev-parse', 'topic'));
});
