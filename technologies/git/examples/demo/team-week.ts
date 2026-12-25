import { chmodSync } from 'node:fs';
import assert from 'node:assert/strict';
import { GitLab } from '../lib/git-lab.ts';

using lab = new GitLab();
const say = (day: string, text: string): void => console.log(`${day.padEnd(10)} ${text}`);
const onServer = (): string[] => lab.subjects('server.git', 'main');

/** The rule of the server: main moves only forward, and nobody pushes a file with a token. */
const RULES = `#!/bin/sh
while read old new ref; do
  if [ "$ref" = refs/heads/main ] && git cat-file -e "$old" 2>/dev/null; then
    git merge-base --is-ancestor "$old" "$new" || { echo "main only moves forward" >&2; exit 1; }
  fi
  if git grep -q "token=[a-z]" "$new" --; then echo "a file contains a token" >&2; exit 1; fi
done
`;

// Monday: the project starts.
lab.init('server.git', '--bare');
lab.write('server.git', 'hooks/pre-receive', RULES);
chmodSync(lab.path('server.git/hooks/pre-receive'), 0o755);
lab.git('.', 'clone', '--quiet', 'server.git', 'ada');
lab.commit('ada', 'start the shop', {
  '.gitattributes': '* text=auto\n',
  'price.sh': 'echo $((100 * 121 / 100))\n',
});
lab.git('ada', 'push', '--quiet', '-u', 'origin', 'main');
for (const person of ['bob', 'eve']) lab.git('.', 'clone', '--quiet', 'server.git', person);
say('Monday', 'Ada publishes the project, Bob and Eve clone it');

// Tuesday: Bob prepares a clean branch for the review.
lab.git('bob', 'switch', '--quiet', '-c', 'shipping');
lab.commit('bob', 'add shipping', { 'shipping.sh': 'echo 5O\n' });
lab.commit('bob', 'describe shipping', { 'README.md': 'Shipping costs 50.\n' });
lab.write('bob', 'shipping.sh', 'echo 50\n');
lab.git('bob', 'commit', '--quiet', '--all', '--fixup', 'HEAD~');
lab.git('bob', 'rebase', '--quiet', '--autosquash', 'main');
assert.deepEqual(lab.subjects('bob', 'main..'), ['add shipping', 'describe shipping']);
lab.git('bob', 'push', '--quiet', '-u', 'origin', 'shipping');
say('Tuesday', 'Bob folds a correction into its commit and pushes the branch');

// Wednesday: Eve changes main first, so the merge of Bob has a conflict.
lab.commit('eve', 'explain the price', { 'README.md': 'The price includes tax.\n' });
lab.git('eve', 'push', '--quiet');
lab.git('bob', 'fetch', '--quiet');
assert.equal(lab.try('bob', 'rebase', 'origin/main').code, 1);
lab.write('bob', 'README.md', 'The price includes tax.\nShipping costs 50.\n');
lab.git('bob', 'add', 'README.md');
lab.git('bob', 'rebase', '--continue');
lab.git('bob', 'push', '--quiet', '--force-with-lease', '--force-if-includes');
say('Wednesday', 'Bob solves a conflict and replaces only his own branch');

lab.git('ada', 'pull', '--quiet', '--ff-only');
lab.git('ada', 'merge', '--quiet', '--no-ff', 'origin/shipping', '-m', 'merge shipping');
lab.git('ada', 'push', '--quiet');
assert.deepEqual(
  lab.git('server.git', 'log', '--first-parent', '--format=%s', 'main').split('\n'),
  ['merge shipping', 'explain the price', 'start the shop'],
);
say('Wednesday', 'Ada merges the branch, and one line of the log shows one change');

// Thursday: the server refuses a rewritten main and a token.
lab.git('eve', 'commit', '--quiet', '--amend', '-m', 'explain the price better');
assert.match(lab.try('eve', 'push', '--force').err, /main only moves forward/);
lab.git('eve', 'fetch', '--quiet');
lab.git('eve', 'reset', '--quiet', '--hard', 'origin/main');
lab.commit('eve', 'connect the bank', { 'bank.ini': 'token=example\n' });
assert.match(lab.try('eve', 'push').err, /contains a token/);
lab.git('eve', 'reset', '--quiet', '--soft', 'HEAD~');
lab.commit('eve', 'connect the bank', { 'bank.ini': 'token=\n' });
lab.git('eve', 'push', '--quiet');
assert.equal(lab.git('server.git', 'log', '--all', '--format=%s', '-Gtoken=example'), '');
say('Thursday', 'The server refuses a forced push and a token, whatever the client skipped');

// Friday: the price is wrong. Ada finds the commit, reverts it and publishes a release.
lab.git('ada', 'pull', '--quiet', '--ff-only');
const good = lab.git('ada', 'rev-parse', 'HEAD');
for (const [subject, script] of [
  ['round the price', 'echo $((100 * 121 / 100 + 0))\n'],
  ['simplify the price', 'echo $((100 + 121 / 100))\n'],
  ['comment the price', '# price with tax\necho $((100 + 121 / 100))\n'],
] as const) {
  lab.commit('ada', subject, { 'price.sh': script });
}
lab.write('.', 'check.sh', 'test "$(sh price.sh)" = 121\n');
lab.git('ada', 'bisect', 'start', 'HEAD', good);
lab.git('ada', 'bisect', 'run', 'sh', lab.path('check.sh'));
const guilty = lab.git('ada', 'rev-parse', 'refs/bisect/bad');
lab.git('ada', 'bisect', 'reset');
assert.equal(lab.git('ada', 'log', '-1', '--format=%s', guilty), 'simplify the price');
assert.equal(lab.try('ada', 'revert', '--no-edit', guilty).code, 1);
lab.write('ada', 'price.sh', '# price with tax\necho $((100 * 121 / 100))\n');
lab.git('ada', 'add', 'price.sh');
lab.git('ada', 'revert', '--continue');
lab.git('ada', 'tag', '-a', 'v1.0.0', '-m', 'first release');
lab.git('ada', 'push', '--quiet', '--atomic', 'origin', 'main', 'v1.0.0');
assert.equal(lab.git('server.git', 'describe', 'main'), 'v1.0.0');
assert.ok(onServer().includes('Revert "simplify the price"'));
say('Friday', 'Ada finds the wrong commit with bisect, reverts it and releases v1.0.0');
console.log(`\n${lab.git('server.git', 'log', '--graph', '--oneline', '--decorate', 'main')}`);
