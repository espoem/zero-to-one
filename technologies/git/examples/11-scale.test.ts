import { existsSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GitLab } from './lib/git-lab.ts';

const kilobytes = (lab: GitLab, folder: string, key: string): number =>
  Number(new RegExp(`^${key}: (\\d+)`, 'm').exec(lab.git(folder, 'count-objects', '-v'))?.[1]);

/** A server that allows partial clones, with three versions of one file and a second folder. */
function server(lab: GitLab): string {
  lab.init('work');
  for (const version of [1, 2, 3]) {
    lab.commit('work', `version ${version}`, { 'app/a': `${version}\n`, 'docs/b': 'docs\n' });
  }
  lab.git('.', 'clone', '--quiet', '--bare', 'work', 'server.git');
  lab.git('server.git', 'config', 'uploadpack.allowFilter', 'true');
  return `file://${lab.path('server.git')}`;
}

test('a pack stores similar versions as differences and is much smaller than loose objects', () => {
  using lab = new GitLab();
  lab.init('repo');
  const lines = Array.from({ length: 4000 }, (_, line) => `${line} ${(line * 7919) % 10_007}\n`);
  for (let version = 0; version < 20; version += 1) {
    lab.commit('repo', `version ${version}`, { a: [...lines, `${version}\n`].join('') });
  }
  const loose = kilobytes(lab, 'repo', 'size');
  lab.git('repo', 'gc', '--quiet');
  assert.equal(kilobytes(lab, 'repo', 'count'), 0);
  assert.ok(kilobytes(lab, 'repo', 'size-pack') * 5 < loose);
});

test('a shallow clone cuts the history, and a partial clone keeps it and loads old files on demand', () => {
  using lab = new GitLab();
  const url = server(lab);
  lab.git('.', 'clone', '--quiet', '--depth=1', url, 'shallow');
  assert.deepEqual(lab.subjects('shallow'), ['version 3']);
  lab.git('.', 'clone', '--quiet', '--filter=blob:none', url, 'partial');
  assert.equal(lab.subjects('partial').length, 3);
  const missing = () =>
    lab
      .git('partial', 'rev-list', '--objects', '--all', '--missing=print')
      .split('\n')
      .filter((line) => line.startsWith('?')).length;
  assert.equal(missing(), 2);
  assert.equal(lab.git('partial', 'show', 'HEAD~2:app/a'), '1');
  assert.equal(missing(), 1);
});

test('sparse-checkout writes only the chosen folders, and the commit still has all files', () => {
  using lab = new GitLab();
  lab.git('.', 'clone', '--quiet', server(lab), 'copy');
  lab.git('copy', 'sparse-checkout', 'set', 'app');
  assert.equal(existsSync(lab.path('copy/docs')), false);
  assert.equal(lab.git('copy', 'ls-tree', '-r', '--name-only', 'HEAD'), 'app/a\ndocs/b');
  assert.equal(lab.git('copy', 'status', '--short'), '');
});

test('a worktree shares the objects, and one branch cannot be checked out twice', () => {
  using lab = new GitLab();
  lab.init('repo');
  const first = lab.commit('repo', 'first');
  lab.git('repo', 'worktree', 'add', '--quiet', '-b', 'hotfix', '../hotfix');
  lab.commit('hotfix', 'fix');
  assert.deepEqual(lab.subjects('repo', 'hotfix'), ['first', 'fix']);
  assert.equal(lab.git('repo', 'rev-parse', 'main'), first);
  assert.match(lab.try('hotfix', 'switch', 'main').err, /already (checked out|used by worktree)/);
});

test('a submodule records one commit of the other repository, and a plain clone leaves it empty', () => {
  using lab = new GitLab();
  lab.init('library');
  const pinned = lab.commit('library', 'library 1', { l: '1\n' });
  lab.init('app');
  lab.git('app', 'submodule', '--quiet', 'add', lab.path('library'), 'library');
  lab.commit('app', 'use the library');
  lab.commit('library', 'library 2', { l: '2\n' });
  assert.match(
    lab.git('app', 'ls-tree', 'HEAD', 'library'),
    new RegExp(`^160000 commit ${pinned}`),
  );
  lab.git('.', 'clone', '--quiet', 'app', 'plain');
  assert.equal(existsSync(lab.path('plain/library/l')), false);
  lab.git('plain', 'submodule', '--quiet', 'update', '--init');
  assert.equal(lab.git('plain/library', 'rev-parse', 'HEAD'), pinned);
});
