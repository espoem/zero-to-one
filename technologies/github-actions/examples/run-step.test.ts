import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseEnvFile } from './lib/env-file.ts';
import { runStep } from './lib/run-step.ts';

test('without shell: bash, a failure at the start of a pipe stays hidden', () => {
  const run = 'false | cat\necho after';
  assert.deepEqual(runStep({ run }), { status: 0, stdout: 'after\n', outputs: {} });
  assert.equal(runStep({ run, shell: 'bash' }).status, 1);
});

test('a step stops at the first command that fails', () => {
  const result = runStep({ run: 'echo before\nfalse\necho after' });
  assert.equal(result.stdout, 'before\n');
  assert.equal(result.status, 1);
});

test('a title inside of run becomes a part of the script', () => {
  const context = { 'github.event.pull_request.title': 'x"; echo "injected' };
  const unsafe = 'echo "${{ github.event.pull_request.title }}"';
  assert.equal(runStep({ run: unsafe }, context).stdout, 'x\ninjected\n');

  const env = { TITLE: '${{ github.event.pull_request.title }}' };
  assert.equal(runStep({ run: 'echo "$TITLE"', env }, context).stdout, 'x"; echo "injected\n');
});

test('a line break in a value adds an output of its own', () => {
  const env = { TITLE: 'x\ndeploy=true' };
  const run = 'echo "title=$TITLE" >> "$GITHUB_OUTPUT"';
  assert.deepEqual(runStep({ run, env }).outputs, { title: 'x', deploy: 'true' });
});

test('a random delimiter keeps a value with line breaks in one output', () => {
  const env = { TITLE: 'x\nEOF\ndeploy=true' };
  const block = (end: string) =>
    `end=${end}\n{ echo "title<<$end"; echo "$TITLE"; echo "$end"; } >> "$GITHUB_OUTPUT"`;
  const run = block('$(od -An -N16 -tx1 /dev/urandom | tr -d " ")');
  assert.deepEqual(runStep({ run, env }).outputs, { title: env.TITLE });
  assert.throws(() => runStep({ run: block('EOF'), env }), /Invalid format 'EOF'/);
});

test('a block without its end is an error', () => {
  assert.throws(() => parseEnvFile('a<<END\n1'), /Matching delimiter not found/);
});
