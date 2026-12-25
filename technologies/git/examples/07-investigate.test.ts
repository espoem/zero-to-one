import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GitLab } from './lib/git-lab.ts';

test('bisect run finds the commit that broke a check', () => {
  using lab = new GitLab();
  lab.init('repo');
  const commits = Array.from({ length: 16 }, (_, index) =>
    lab.commit('repo', `change ${index}`, {
      value: index < 11 ? `ok ${index}` : `broken ${index}`,
    }),
  );
  lab.git('repo', 'bisect', 'start', 'HEAD', commits[0]!);
  const report = lab.git('repo', 'bisect', 'run', 'grep', '-q', '^ok', 'value');
  assert.match(report, new RegExp(`${commits[11]} is the first 'bad' commit`));
  assert.ok(report.split("running 'grep'").length - 1 <= 4);
});

test('log -S finds the commits that change how often a text occurs, and log -G every changed line', () => {
  using lab = new GitLab();
  lab.init('repo');
  lab.commit('repo', 'add limit', { a: 'limit = 10\n' });
  lab.commit('repo', 'raise limit', { a: 'limit = 20\n' });
  lab.commit('repo', 'remove limit', { a: 'none\n' });
  const search = (option: string) => lab.git('repo', 'log', '--format=%s', option).split('\n');
  assert.deepEqual(search('-Slimit'), ['remove limit', 'add limit']);
  assert.deepEqual(search('-Glimit'), ['remove limit', 'raise limit', 'add limit']);
});

test('blame skips a commit that only changed the format', () => {
  using lab = new GitLab();
  lab.init('repo');
  const author = lab.commit('repo', 'write', { 'a.js': 'const answer = 42;\n' });
  const format = lab.commit('repo', 'format', { 'a.js': "const answer = 42; // '\n" });
  const blame = (...options: string[]) =>
    lab.git('repo', 'blame', '--porcelain', ...options, 'a.js').slice(0, 40);
  assert.equal(blame('--ignore-revs-file', ''), format);
  assert.equal(blame('--ignore-rev', format), author);
});

test('the reflog brings back commits after reset --hard, but not edits that were never stored', () => {
  using lab = new GitLab();
  lab.init('repo');
  lab.commit('repo', 'first', { a: '1\n' });
  lab.commit('repo', 'second', { a: '2\n' });
  lab.write('repo', 'a', 'not committed\n');
  lab.git('repo', 'reset', '--quiet', '--hard', 'HEAD~');
  lab.git('repo', 'reset', '--quiet', '--hard', 'HEAD@{1}');
  assert.equal(lab.git('repo', 'show', ':a'), '2');
});

test('fsck finds a staged file whose entry was overwritten', () => {
  using lab = new GitLab();
  lab.init('repo');
  lab.commit('repo', 'first', { a: '1\n' });
  lab.write('repo', 'a', 'staged once\n');
  lab.git('repo', 'add', 'a');
  lab.git('repo', 'reset', '--quiet', '--hard');
  const [, , blob = ''] = lab.git('repo', 'fsck', '--dangling').split(' ');
  assert.equal(lab.git('repo', 'cat-file', '-p', blob), 'staged once');
});

test('bisect run stops when the script does not exist instead of blaming a commit', () => {
  using lab = new GitLab();
  lab.init('repo');
  const [good = ''] = [1, 2, 3, 4].map((value) => lab.commit('repo', `change ${value}`));
  lab.git('repo', 'bisect', 'start', 'HEAD', good);
  const result = lab.try('repo', 'bisect', 'run', './missing.sh');
  assert.notEqual(result.code, 0);
  assert.match(result.err, /bogus exit code 127/);
});
