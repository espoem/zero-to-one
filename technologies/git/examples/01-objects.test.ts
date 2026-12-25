import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GitLab } from './lib/git-lab.ts';
import { type TreeEntry, objectId, treeContent } from './lib/object-id.ts';

test('the id of a blob depends only on its content', () => {
  using lab = new GitLab();
  lab.init('repo');
  lab.commit('repo', 'two names', { 'a.txt': 'hello\n', 'b/c.txt': 'hello\n' });
  const expected = objectId('blob', Buffer.from('hello\n'));
  assert.equal(lab.git('repo', 'rev-parse', 'HEAD:a.txt'), expected);
  assert.equal(lab.git('repo', 'rev-parse', 'HEAD:b/c.txt'), expected);
});

test('the id of a tree covers names, modes and ids, with folders sorted as if they ended with a slash', () => {
  using lab = new GitLab();
  lab.init('repo');
  lab.commit('repo', 'sorting', { 'lib/x': '1', 'lib.txt': '2', lib0: '3' });
  const entries = lab
    .git('repo', 'ls-tree', 'HEAD')
    .split('\n')
    .map((line): TreeEntry => {
      const [mode = '', , id = '', name = ''] = line.split(/[ \t]/);
      return { mode: mode.replace(/^0/, '') as TreeEntry['mode'], id, name };
    });
  assert.deepEqual(
    entries.map(({ name }) => name),
    ['lib.txt', 'lib', 'lib0'],
  );
  const id = objectId('tree', treeContent(entries.toReversed()));
  assert.equal(id, lab.git('repo', 'rev-parse', 'HEAD^{tree}'));
});

test('a commit names one tree and its parents, so a new message gives a new id and keeps the tree', () => {
  using lab = new GitLab();
  lab.init('repo');
  lab.commit('repo', 'first', { a: '1' });
  const old = lab.commit('repo', 'secnd', { a: '2' });
  lab.git('repo', 'commit', '--quiet', '--amend', '-m', 'second');
  const [tree = '', parent = ''] = lab.git('repo', 'cat-file', '-p', 'HEAD').split('\n');
  assert.equal(tree, `tree ${lab.git('repo', 'rev-parse', `${old}^{tree}`)}`);
  assert.equal(parent, `parent ${lab.git('repo', 'rev-parse', `${old}~`)}`);
  assert.notEqual(lab.git('repo', 'rev-parse', 'HEAD'), old);
  assert.equal(lab.try('repo', 'cat-file', '-e', old).code, 0);
});

test('a repository with SHA-256 hashes the same bytes with another function', () => {
  using lab = new GitLab();
  lab.init('repo', '--object-format=sha256');
  lab.commit('repo', 'first', { a: 'hello\n' });
  const id = lab.git('repo', 'rev-parse', 'HEAD:a');
  assert.equal(id.length, 64);
  assert.equal(id, objectId('blob', Buffer.from('hello\n'), 'sha256'));
});
