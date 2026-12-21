import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const checker = join(here, 'check.mjs');

function runChecker(markdown) {
  const dir = mkdtempSync(join(tmpdir(), 'table-check-'));
  try {
    writeFileSync(join(dir, 'fixture.md'), markdown);
    const result = spawnSync(process.execPath, [checker, dir], {
      encoding: 'utf8',
    });
    return { status: result.status, output: `${result.stdout}${result.stderr}` };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('table-check accepts a well-formed table with escaped pipes', () => {
  const result = runChecker('| A | B |\n| --- | --- |\n| x \\| y | z |\n');
  assert.equal(result.status, 0, result.output);
  assert.match(result.output, /0 failing/);
});

test('table-check rejects a row that starts with | but misses the closing |', () => {
  const result = runChecker('| A | B |\n| --- | --- |\n| x | y\n');
  assert.equal(result.status, 1, result.output);
  assert.match(result.output, /unterminated table row/);
});

test('table-check rejects concatenated table rows with extra columns', () => {
  const result = runChecker('| A | B |\n| --- | --- |\n| 1 | 2 | | 3 | 4 |\n');
  assert.equal(result.status, 1, result.output);
  assert.match(result.output, /row has 5 cols, expected 2/);
});

test('table-check rejects concatenated rows even when a previous row lacked its closing |', () => {
  const result = runChecker('| A | B |\n| --- | --- |\n| 1 | 2\n| 3 | 4 | | 5 | 6 |\n');
  assert.equal(result.status, 1, result.output);
  assert.match(result.output, /unterminated table row/);
  assert.match(result.output, /row has 5 cols, expected 2/);
});

test('table-check ignores non-table lines that merely start with | (such as math)', () => {
  const result = runChecker(['$$', '|\\text{Series}| = 10', '$$', ''].join('\n'));
  assert.equal(result.status, 0, result.output);
});
