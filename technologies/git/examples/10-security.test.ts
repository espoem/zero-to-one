import { chmodSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GitLab } from './lib/git-lab.ts';

function hook(lab: GitLab, repository: string, name: string, script: string): void {
  lab.write(repository, `hooks/${name}`, `#!/bin/sh\n${script}\n`);
  chmodSync(lab.path(`${repository}/hooks/${name}`), 0o755);
}

test('a pre-commit hook stops a commit, --no-verify skips it, and a clone does not get it', () => {
  using lab = new GitLab();
  lab.init('repo');
  lab.commit('repo', 'first');
  hook(lab, 'repo/.git', 'pre-commit', 'echo "tests failed" >&2; exit 1');
  assert.match(lab.try('repo', 'commit', '--allow-empty', '-m', 'x').err, /tests failed/);
  assert.equal(lab.try('repo', 'commit', '--allow-empty', '--no-verify', '-m', 'x').code, 0);
  lab.git('.', 'clone', '--quiet', 'repo', 'copy');
  assert.equal(lab.try('copy', 'commit', '--allow-empty', '-m', 'y').code, 0);
});

test('a pre-receive hook on the server checks every push, whatever the client skipped', () => {
  using lab = new GitLab();
  lab.init('server.git', '--bare');
  hook(
    lab,
    'server.git',
    'pre-receive',
    'while read old new ref; do [ "$ref" != refs/heads/main ] || { echo "main is protected" >&2; exit 1; }; done',
  );
  lab.git('.', 'clone', '--quiet', 'server.git', 'ada');
  lab.commit('ada', 'first');
  assert.match(lab.try('ada', 'push', '--no-verify', 'origin', 'main').err, /main is protected/);
  assert.equal(lab.try('ada', 'push', 'origin', 'main:topic').code, 0);
});

test('a deleted secret stays in the history, and every clone receives it', () => {
  using lab = new GitLab();
  lab.init('repo');
  lab.commit('repo', 'oops', { 'config.ini': 'password = example-password\n' });
  lab.commit('repo', 'remove the password', { 'config.ini': 'password = \n' });
  lab.git('.', 'clone', '--quiet', 'repo', 'copy');
  assert.equal(lab.git('copy', 'log', '--format=%s', '-Sexample-password').split('\n').length, 2);
});

test('author and committer are free text, and only a signature proves who made a commit', () => {
  using lab = new GitLab();
  lab.init('repo');
  lab.git(
    'repo',
    'commit',
    '--quiet',
    '--allow-empty',
    '--author=Eve <eve@example.com>',
    '-m',
    'x',
  );
  assert.equal(lab.git('repo', 'log', '-1', '--format=%an %G?'), 'Eve N');
  spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'test', '-f', lab.path('id')]);
  const key = spawnSync('cat', [lab.path('id.pub')], { encoding: 'utf8' }).stdout.trim();
  lab.write('.', 'signers', `ada@example.com ${key}\n`);
  const signing = ['-c', 'gpg.format=ssh', '-c', `user.signingKey=${lab.path('id')}`];
  lab.git('repo', ...signing, 'commit', '--quiet', '--allow-empty', '-S', '-m', 'signed');
  const check = (signers: string) =>
    lab.git(
      'repo',
      '-c',
      `gpg.ssh.allowedSignersFile=${lab.path(signers)}`,
      'log',
      '-1',
      '--format=%G?',
    );
  assert.equal(check('signers'), 'G');
  lab.write('.', 'nobody', '');
  assert.notEqual(check('nobody'), 'G');
});

test('a hook from the configuration runs without a file in the hooks folder', () => {
  using lab = new GitLab();
  lab.init('repo');
  lab.git('repo', 'config', 'set', 'hook.check.event', 'pre-commit');
  lab.git('repo', 'config', 'set', 'hook.check.command', 'echo "checked" >&2; false');
  const result = lab.try('repo', 'commit', '--allow-empty', '-m', 'x');
  assert.notEqual(result.code, 0);
  assert.match(result.err, /checked/);
});
