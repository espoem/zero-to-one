import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GitLab } from './lib/git-lab.ts';

test('the setting of the repository wins over the included file that comes before it', () => {
  using lab = new GitLab();
  lab.init('repo');
  lab.write('.', 'team.cfg', '[pull]\n\trebase = true\n[fetch]\n\tprune = true\n');
  lab.git('repo', 'config', 'set', 'include.path', lab.path('team.cfg'));
  lab.git('repo', 'config', 'set', 'pull.rebase', 'false');
  assert.equal(lab.git('repo', 'config', 'get', 'pull.rebase'), 'false');
  assert.equal(lab.git('repo', 'config', 'get', 'fetch.prune'), 'true');
  assert.match(lab.git('repo', 'config', 'get', '--show-origin', 'fetch.prune'), /team\.cfg/);
});

test('includeIf applies a file only to repositories below the given folder', () => {
  using lab = new GitLab();
  lab.write('.', 'work.cfg', '[user]\n\temail = ada@work.example.com\n');
  for (const folder of ['work/app', 'private/app']) {
    lab.init(folder);
    lab.git(
      folder,
      'config',
      'set',
      `includeIf.gitdir:${lab.path('work')}/.path`,
      lab.path('work.cfg'),
    );
  }
  assert.equal(lab.git('work/app', 'config', 'get', 'user.email'), 'ada@work.example.com');
  assert.equal(lab.try('private/app', 'config', 'get', 'user.email').code, 1);
});

test('a text attribute stores LF, and eol=crlf changes only the file in the working tree', () => {
  using lab = new GitLab();
  lab.init('repo');
  lab.commit('repo', 'first', {
    '.gitattributes': '*.bat text eol=crlf\n',
    'run.bat': 'a\r\nb\r\n',
  });
  assert.match(lab.git('repo', 'ls-files', '--eol', 'run.bat'), /^i\/lf\s+w\/crlf/);
  lab.git('repo', 'rm', '--quiet', '--cached', 'run.bat');
  lab.git('repo', 'checkout', '--force', 'HEAD', '--', 'run.bat');
  assert.equal(readFileSync(lab.path('repo/run.bat'), 'utf8'), 'a\r\nb\r\n');
});

test('merge=union keeps the lines of both sides and reports no conflict', () => {
  using lab = new GitLab();
  lab.init('repo');
  lab.commit('repo', 'base', { '.gitattributes': 'CHANGES merge=union\n', CHANGES: 'start\n' });
  lab.git('repo', 'switch', '--quiet', '-c', 'topic');
  lab.commit('repo', 'topic', { CHANGES: 'start\ntopic\n' });
  lab.git('repo', 'switch', '--quiet', 'main');
  lab.commit('repo', 'main', { CHANGES: 'start\nmain\n' });
  lab.git('repo', 'merge', '--quiet', 'topic', '-m', 'merge');
  assert.equal(lab.git('repo', 'show', 'HEAD:CHANGES'), 'start\nmain\ntopic');
});

test('a clean filter changes what is stored, and a clone without the filter gets the stored text', () => {
  using lab = new GitLab();
  lab.init('repo');
  lab.git('repo', 'config', 'set', 'filter.no-token.clean', 'sed "s/token=.*/token=/"');
  lab.commit('repo', 'first', {
    '.gitattributes': '*.ini filter=no-token\n',
    'a.ini': 'token=example\n',
  });
  assert.equal(readFileSync(lab.path('repo/a.ini'), 'utf8'), 'token=example\n');
  assert.equal(lab.git('repo', 'show', 'HEAD:a.ini'), 'token=');
  lab.git('.', 'clone', '--quiet', 'repo', 'copy');
  assert.equal(readFileSync(lab.path('copy/a.ini'), 'utf8'), 'token=\n');
});

test('rerere remembers how a conflict was solved and solves it again', () => {
  using lab = new GitLab();
  lab.init('repo');
  lab.git('repo', 'config', 'set', 'rerere.enabled', 'true');
  lab.commit('repo', 'base', { a: 'base\n' });
  lab.git('repo', 'switch', '--quiet', '-c', 'topic');
  lab.commit('repo', 'topic', { a: 'topic\n' });
  lab.git('repo', 'switch', '--quiet', 'main');
  const main = lab.commit('repo', 'main', { a: 'main\n' });
  assert.equal(lab.try('repo', 'merge', 'topic').code, 1);
  lab.commit('repo', 'merge', { a: 'both\n' });
  lab.git('repo', 'reset', '--quiet', '--hard', main);
  assert.equal(lab.try('repo', 'merge', 'topic').code, 1);
  assert.equal(readFileSync(lab.path('repo/a'), 'utf8'), 'both\n');
});
