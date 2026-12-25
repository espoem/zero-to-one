import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GitLab } from './lib/git-lab.ts';

test('a repository with reftable has the same commands and no files below refs/heads', () => {
  using lab = new GitLab();
  lab.init('repo', '--ref-format=reftable');
  const first = lab.commit('repo', 'first');
  lab.git('repo', 'branch', 'Topic');
  lab.git('repo', 'branch', 'topic');
  assert.equal(lab.git('repo', 'rev-parse', '--show-ref-format'), 'reftable');
  assert.equal(lab.git('repo', 'for-each-ref', '--format=%(refname:short)').split('\n').length, 3);
  assert.equal(lab.git('repo', 'rev-parse', 'topic'), first);
});

test('an existing repository can change to reftable and keeps its branches', () => {
  using lab = new GitLab();
  lab.init('repo');
  const first = lab.commit('repo', 'first');
  lab.git('repo', 'refs', 'migrate', '--ref-format=reftable');
  assert.equal(lab.git('repo', 'rev-parse', '--show-ref-format'), 'reftable');
  assert.equal(lab.git('repo', 'rev-parse', 'main'), first);
});

test('a repository with SHA-1 cannot fetch from one with SHA-256', () => {
  using lab = new GitLab();
  lab.init('new', '--object-format=sha256');
  lab.commit('new', 'first');
  lab.init('old', '--object-format=sha1');
  const result = lab.try('old', 'fetch', '../new', 'main');
  assert.notEqual(result.code, 0);
  assert.match(result.err, /object format|algorithm/);
});

test('safe.bareRepository=explicit refuses a bare repository that Git only finds by itself', () => {
  using lab = new GitLab();
  lab.init('project/evil.git', '--bare');
  const strict = ['-c', 'safe.bareRepository=explicit'];
  assert.match(
    lab.try('project/evil.git', ...strict, 'rev-parse', '--git-dir').err,
    /safe\.bareRepository/,
  );
  assert.equal(
    lab.try('project/evil.git', ...strict, '--git-dir=.', 'rev-parse', '--git-dir').code,
    0,
  );
});
