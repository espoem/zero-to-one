import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GitLab } from './lib/git-lab.ts';

/** A bare server and two clones that start with the same commit. */
function team(lab: GitLab): void {
  lab.init('server.git', '--bare');
  lab.git('.', 'clone', '--quiet', 'server.git', 'ada');
  lab.commit('ada', 'base', { a: '1\n' });
  lab.git('ada', 'push', '--quiet', '-u', 'origin', 'main');
  lab.git('.', 'clone', '--quiet', 'server.git', 'bob');
}

const server = (lab: GitLab): string[] => lab.subjects('server.git', 'main');

test('fetch changes the tracking branch and not the local one', () => {
  using lab = new GitLab();
  team(lab);
  lab.commit('bob', 'from bob');
  lab.git('bob', 'push', '--quiet');
  lab.git('ada', 'fetch', '--quiet');
  assert.deepEqual(lab.subjects('ada', 'main'), ['base']);
  assert.deepEqual(lab.subjects('ada', 'origin/main'), ['base', 'from bob']);
  assert.equal(lab.git('ada', 'rev-list', '--count', '--left-right', '@{upstream}...'), '1\t0');
});

test('a push that would drop commits of the server is refused', () => {
  using lab = new GitLab();
  team(lab);
  lab.commit('bob', 'from bob');
  lab.git('bob', 'push', '--quiet');
  lab.commit('ada', 'from ada');
  assert.match(lab.try('ada', 'push').err, /\[rejected\]/);
  assert.deepEqual(server(lab), ['base', 'from bob']);
});

test('force-with-lease refuses unseen work, but a fetch in the background removes this protection', () => {
  using lab = new GitLab();
  team(lab);
  lab.commit('bob', 'from bob');
  lab.git('bob', 'push', '--quiet');
  lab.git('ada', 'commit', '--quiet', '--amend', '-m', 'base, better');
  assert.match(lab.try('ada', 'push', '--force-with-lease').err, /stale info/);
  lab.git('ada', 'fetch', '--quiet');
  assert.match(
    lab.try('ada', 'push', '--force-with-lease', '--force-if-includes').err,
    /remote ref updated since checkout/,
  );
  assert.deepEqual(server(lab), ['base', 'from bob']);
  lab.git('ada', 'push', '--quiet', '--force-with-lease');
  assert.deepEqual(server(lab), ['base, better']);
});

test('force-with-lease refuses even a fast-forward when the tracking branch is old', () => {
  using lab = new GitLab();
  team(lab);
  lab.commit('bob', 'from bob');
  lab.git('bob', 'push', '--quiet');
  lab.git('ada', 'pull', '--quiet', '--ff-only', lab.path('bob'), 'main');
  lab.commit('ada', 'from ada');
  assert.match(lab.try('ada', 'push', '--force-with-lease').err, /stale info/);
  lab.git('ada', 'push', '--quiet');
  assert.deepEqual(server(lab), ['base', 'from bob', 'from ada']);
});

test('an atomic push changes all branches or none', () => {
  using lab = new GitLab();
  team(lab);
  lab.commit('bob', 'from bob');
  lab.git('bob', 'push', '--quiet');
  lab.commit('ada', 'from ada');
  lab.git('ada', 'branch', 'new');
  assert.notEqual(lab.try('ada', 'push', '--atomic', 'origin', 'main', 'new').code, 0);
  assert.equal(lab.git('server.git', 'branch', '--list', 'new'), '');
  assert.notEqual(lab.try('ada', 'push', 'origin', 'main', 'new').code, 0);
  assert.equal(lab.git('server.git', 'branch', '--list', 'new').trim(), 'new');
});

test('fetch --prune removes the tracking branch of a deleted branch and keeps the local one', () => {
  using lab = new GitLab();
  team(lab);
  lab.git('ada', 'switch', '--quiet', '-c', 'topic');
  lab.git('ada', 'push', '--quiet', '-u', 'origin', 'topic');
  lab.git('server.git', 'branch', '-D', 'topic');
  lab.git('ada', 'fetch', '--quiet', '--prune');
  const branches = lab.git('ada', 'branch', '--all', '--format=%(refname:short)').split('\n');
  assert.ok(branches.includes('topic'));
  assert.ok(!branches.includes('origin/topic'));
});

test('force-if-includes lets a push replace a commit of another person that was integrated first', () => {
  using lab = new GitLab();
  team(lab);
  lab.commit('bob', 'from bob', { b: '1\n' });
  lab.git('bob', 'push', '--quiet');
  lab.git('ada', 'pull', '--quiet', '--rebase');
  lab.git('ada', 'commit', '--quiet', '--amend', '-m', 'from bob, reworded by ada');
  lab.git('ada', 'push', '--quiet', '--force-with-lease', '--force-if-includes');
  assert.deepEqual(server(lab), ['base', 'from bob, reworded by ada']);
});
