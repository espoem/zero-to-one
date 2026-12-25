import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GitLab } from './lib/git-lab.ts';

test('a commit takes the staged version and not the later edit', () => {
  using lab = new GitLab();
  lab.init('repo');
  lab.commit('repo', 'first', { a: 'one\n' });
  lab.write('repo', 'a', 'two\n');
  lab.git('repo', 'add', 'a');
  lab.write('repo', 'a', 'three\n');
  assert.equal(lab.git('repo', 'status', '--short'), 'MM a');
  lab.git('repo', 'commit', '--quiet', '-m', 'second');
  assert.equal(lab.git('repo', 'show', 'HEAD:a'), 'two');
  assert.equal(lab.git('repo', 'status', '--short'), ' M a');
});

test('an ignore rule has no effect on a file that Git already tracks', () => {
  using lab = new GitLab();
  lab.init('repo');
  lab.commit('repo', 'first', { 'local.cfg': 'one\n' });
  lab.commit('repo', 'ignore it', { '.gitignore': 'local.cfg\n' });
  lab.write('repo', 'local.cfg', 'two\n');
  assert.equal(lab.git('repo', 'status', '--short'), ' M local.cfg');
  lab.git('repo', 'rm', '--quiet', '--cached', 'local.cfg');
  lab.git('repo', 'commit', '--quiet', '-m', 'stop tracking');
  assert.equal(lab.git('repo', 'status', '--short'), '');
});

test('restore --staged keeps the edit, and restore without it deletes the edit', () => {
  using lab = new GitLab();
  lab.init('repo');
  lab.commit('repo', 'first', { a: 'one\n' });
  lab.write('repo', 'a', 'two\n');
  lab.git('repo', 'add', 'a');
  lab.git('repo', 'restore', '--staged', 'a');
  assert.equal(lab.git('repo', 'status', '--short'), ' M a');
  lab.git('repo', 'restore', 'a');
  assert.equal(lab.git('repo', 'status', '--short'), '');
});

test('Git stores no rename: it compares the contents when it shows a difference', () => {
  using lab = new GitLab();
  lab.init('repo');
  const text = Array.from({ length: 10 }, (_, line) => `line ${line}\n`).join('');
  lab.commit('repo', 'first', { old: text });
  lab.git('repo', 'mv', 'old', 'new');
  lab.commit('repo', 'rename', { new: `${text}one more\n` });
  assert.match(
    lab.git('repo', 'show', '--format=', '--name-status', '-M', 'HEAD'),
    /^R\d+\told\tnew$/,
  );
  assert.equal(
    lab.git('repo', 'show', '--format=', '--name-status', '--no-renames', 'HEAD'),
    'A\tnew\nD\told',
  );
});

test('a stash is a commit, and pop keeps it after a conflict', () => {
  using lab = new GitLab();
  lab.init('repo');
  lab.commit('repo', 'first', { a: 'one\n' });
  lab.write('repo', 'a', 'mine\n');
  lab.git('repo', 'stash', 'push', '--quiet');
  assert.equal(lab.git('repo', 'cat-file', '-t', 'stash@{0}'), 'commit');
  lab.commit('repo', 'second', { a: 'theirs\n' });
  assert.equal(lab.try('repo', 'stash', 'pop').code, 1);
  assert.equal(lab.git('repo', 'stash', 'list').split('\n').length, 1);
});
