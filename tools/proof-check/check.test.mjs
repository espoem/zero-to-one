import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const checker = join(import.meta.dirname, 'check.mjs');
const TITLE = 'the older build is cancelled';

/** Says whether the checker accepts a munit test that a module cites as its proof. */
function isAccepted(scala) {
  const root = mkdtempSync(join(tmpdir(), 'proof-check-'));
  try {
    const track = join(root, 'technologies', 'sample');
    mkdirSync(join(track, 'modules'), { recursive: true });
    mkdirSync(join(track, 'examples'));
    writeFileSync(join(track, 'examples', 'Gate.test.scala'), scala);
    const path = '../examples/Gate.test.scala';
    const proof = `Proof: [\`${path}\`](${path}) › \`"${TITLE}"\` asserts it.`;
    writeFileSync(
      join(track, 'modules', '01-gate.md'),
      `# Gate\n\n## Expert and Niche Boundary Cases\n\n- **Gate — Trigger:** a. **Observable signal:** b. **Blast radius:** c. **Decision/containment rule:** d. ${proof}\n`,
    );
    const run = spawnSync(process.execPath, [checker, root], { encoding: 'utf8' });
    const output = `${run.stdout}${run.stderr}`;
    assert.match(output, /1 module\(s\)/);
    return !output.includes('not declared as an active leaf test');
  } finally {
    rmSync(root, { recursive: true });
  }
}

const suite = (body) => `class GateTest extends munit.FunSuite:\n\n${body}\n`;

test('an active munit test is a proof', () => {
  assert.equal(isAccepted(suite(`  test("${TITLE}") {\n    assert(true)\n  }`)), true);
});

for (const [name, body] of [
  ['another title', '  test("something else") {\n  }'],
  ['an ignored test', `  test("${TITLE}".ignore) {\n  }`],
  ['a commented test', `  // test("${TITLE}") {\n  /*\n  test("${TITLE}") {\n  }\n  */`],
  ['a test that can skip itself', `  test("${TITLE}") {\n    assume(sys.env.contains("CI"))\n  }`],
]) {
  test(`${name} is no proof`, () => {
    assert.equal(isAccepted(suite(body)), false);
  });
}
