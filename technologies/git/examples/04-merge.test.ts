import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GitLab } from './lib/git-lab.ts';
import { type CommitGraph, mergeBases } from './lib/commit-graph.ts';

/** main and topic both change the repository after a common first commit. */
function diverged(lab: GitLab, main: Record<string, string>, topic: Record<string, string>): void {
  lab.init('repo');
  lab.commit('repo', 'base', { a: 'one\ntwo\nthree\n' });
  lab.git('repo', 'switch', '--quiet', '-c', 'topic');
  lab.commit('repo', 'topic work', topic);
  lab.git('repo', 'switch', '--quiet', 'main');
  lab.commit('repo', 'main work', main);
}

test('a fast-forward moves the branch and creates no commit', () => {
  using lab = new GitLab();
  lab.init('repo');
  lab.commit('repo', 'base');
  lab.git('repo', 'switch', '--quiet', '-c', 'topic');
  const tip = lab.commit('repo', 'work');
  lab.git('repo', 'switch', '--quiet', 'main');
  lab.git('repo', 'merge', '--quiet', 'topic');
  assert.equal(lab.git('repo', 'rev-parse', 'main'), tip);
});

test('a merge commit has two parents, and the first one is the branch that received the merge', () => {
  using lab = new GitLab();
  diverged(lab, { b: 'main\n' }, { c: 'topic\n' });
  const [main, topic] = ['main', 'topic'].map((name) => lab.git('repo', 'rev-parse', name));
  lab.git('repo', 'merge', '--quiet', 'topic', '-m', 'merge');
  assert.equal(lab.git('repo', 'log', '-1', '--format=%P'), `${main} ${topic}`);
  assert.deepEqual(lab.git('repo', 'log', '--first-parent', '--format=%s').split('\n'), [
    'merge',
    'main work',
    'base',
  ]);
});

test('a conflict stores the base, our version and their version in the index', () => {
  using lab = new GitLab();
  diverged(lab, { a: 'one\nMAIN\nthree\n' }, { a: 'one\nTOPIC\nthree\n' });
  assert.equal(lab.try('repo', 'merge', 'topic').code, 1);
  const lines = [1, 2, 3].map((stage) => lab.git('repo', 'show', `:${stage}:a`).split('\n')[1]);
  assert.deepEqual(lines, ['two', 'MAIN', 'TOPIC']);
  lab.git('repo', 'merge', '--abort');
  assert.equal(lab.git('repo', 'status', '--short'), '');
});

test('a merge without a conflict can still break the program', () => {
  using lab = new GitLab();
  lab.init('repo');
  lab.commit('repo', 'base', { 'tax.mjs': 'export const tax = () => 21;\n' });
  lab.git('repo', 'switch', '--quiet', '-c', 'topic');
  lab.commit('repo', 'use tax', { 'use.mjs': "import { tax } from './tax.mjs';\n" });
  lab.git('repo', 'switch', '--quiet', 'main');
  lab.commit('repo', 'rename tax', { 'tax.mjs': 'export const vat = () => 21;\n' });
  lab.git('repo', 'merge', '--quiet', 'topic', '-m', 'merge');
  assert.match(lab.git('repo', 'show', 'HEAD:use.mjs'), /tax/);
  assert.doesNotMatch(lab.git('repo', 'show', 'HEAD:tax.mjs'), /tax/);
});

test('the option -X ours decides only conflicts, and the strategy -s ours drops their work', () => {
  using lab = new GitLab();
  diverged(lab, { a: 'one\nMAIN\nthree\n' }, { a: 'one\nTOPIC\nthree\n', b: 'new\n' });
  const start = lab.git('repo', 'rev-parse', 'HEAD');
  lab.git('repo', 'merge', '--quiet', '-X', 'ours', 'topic', '-m', 'option');
  assert.equal(lab.git('repo', 'ls-files'), 'a\nb');
  lab.git('repo', 'reset', '--quiet', '--hard', start);
  lab.git('repo', 'merge', '--quiet', '-s', 'ours', 'topic', '-m', 'strategy');
  assert.equal(lab.git('repo', 'ls-files'), 'a');
  assert.equal(
    lab.git('repo', 'rev-parse', 'HEAD^{tree}'),
    lab.git('repo', 'rev-parse', `${start}^{tree}`),
  );
});

test('merge-tree computes a merge without a working tree and reports a conflict by its exit code', () => {
  using lab = new GitLab();
  diverged(lab, { a: 'one\nMAIN\nthree\n' }, { a: 'one\nTOPIC\nthree\n' });
  const before = lab.git('repo', 'rev-parse', 'HEAD');
  assert.equal(lab.try('repo', 'merge-tree', '--write-tree', 'main', 'topic').code, 1);
  assert.equal(lab.git('repo', 'rev-parse', 'HEAD'), before);
  assert.equal(lab.git('repo', 'status', '--short'), '');
});

test('two branches that merged each other have two merge bases, as the algorithm says', () => {
  using lab = new GitLab();
  diverged(lab, { b: 'main\n' }, { c: 'topic\n' });
  const [main = '', topic = ''] = ['main', 'topic'].map((name) =>
    lab.git('repo', 'rev-parse', name),
  );
  lab.git('repo', 'merge', '--quiet', topic, '-m', 'topic into main');
  lab.git('repo', 'switch', '--quiet', 'topic');
  lab.git('repo', 'merge', '--quiet', main, '-m', 'main into topic');
  const graph: CommitGraph = Object.fromEntries(
    lab
      .git('repo', 'rev-list', '--all', '--parents')
      .split('\n')
      .map((line) => line.split(' '))
      .map(([commit = '', ...parents]) => [commit, parents]),
  );
  const tips = ['main', 'topic'].map((name) => lab.git('repo', 'rev-parse', name));
  const expected = lab.git('repo', 'merge-base', '--all', 'main', 'topic').split('\n').sort();
  assert.equal(expected.length, 2);
  assert.deepEqual(mergeBases(graph, tips[0]!, tips[1]!), expected);
});
