import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { TRACKS } from './check.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const checker = join(here, 'check.mjs');
const PASCAL_OVERRIDES = { bplus: 'BPlus', xfetch: 'XFetch' };

function write(root, path, content = '') {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

function snake(slug) {
  return slug.replaceAll('-', '_');
}

function pascal(slug) {
  return slug
    .split('-')
    .map((part) => {
      if (part in PASCAL_OVERRIDES) return PASCAL_OVERRIDES[part];
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join('');
}

function addMirrors(root, track, tsFile, pyStem, scalaStem) {
  write(root, `${track}/examples/lib/${tsFile}`, 'export function demo() {}\n');
  write(root, `${track}/examples/${tsFile.replace(/\.ts$/, '.test.ts')}`, '// test\n');
  write(root, `${track}/examples/python/lib/${pyStem}.py`, 'def demo() -> None:\n    pass\n');
  write(root, `${track}/examples/python/test_${pyStem}.py`, 'def test_demo() -> None:\n    pass\n');
  write(root, `${track}/examples/scala/lib/${scalaStem}.scala`, 'def demo(): Unit = ()\n');
  write(root, `${track}/examples/scala/${scalaStem}.test.scala`, 'class DemoTopicTest\n');
}

function addMarker(root, track, moduleFile, name, tsFile) {
  write(
    root,
    `${track}/modules/${moduleFile}`,
    `<!-- algorithm: ${name} lib=../examples/lib/${tsFile}#demo -->\n`,
  );
}

function addUnit(root, track, tsFile, pyStem, scalaStem, moduleFile = '01-demo.md', name = 'DEMO') {
  addMarker(root, track, moduleFile, name, tsFile);
  addMirrors(root, track, tsFile, pyStem, scalaStem);
}

function addAllowedTopLevelFiles(root, track) {
  write(root, `${track}/examples/python/pyproject.toml`, '[project]\n');
  write(root, `${track}/examples/python/uv.lock`, '');
  write(root, `${track}/examples/python/.python-version`, '3.15.3\n');
  write(root, `${track}/examples/python/conftest.py`, '');
  write(root, `${track}/examples/scala/.scalafmt.conf`, '');
  write(root, `${track}/examples/scala/project.scala`, '');
}

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'language-mirror-'));
  for (const cfg of TRACKS) {
    const track = cfg.track;
    addUnit(root, track, 'demo-topic.ts', 'demo_topic', 'DemoTopic');
    for (const slug of Object.keys(cfg.supportUnits)) {
      addMirrors(root, track, `${slug}.ts`, snake(slug), pascal(slug));
    }
    addAllowedTopLevelFiles(root, track);
  }
  return root;
}

function run(root) {
  const result = spawnSync(process.execPath, [checker, root], { encoding: 'utf8' });
  return { status: result.status, output: `${result.stdout}${result.stderr}` };
}

function withFixture(body) {
  const root = fixture();
  try {
    body(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('language-mirror-check accepts a valid mirrored trio fixture', () => {
  withFixture((root) => {
    const result = run(root);
    assert.equal(result.status, 0, result.output);
    assert.match(result.output, /9 mirrored unit\(s\), 0 issue\(s\)/);
  });
});

test('language-mirror-check rejects a missing Python source mirror', () => {
  withFixture((root) => {
    rmSync(join(root, 'algorithms/dsa/examples/python/lib/demo_topic.py'));
    const result = run(root);
    assert.equal(result.status, 1, result.output);
    assert.match(result.output, /missing Python source for mirrored unit "demo-topic"/);
  });
});

test('language-mirror-check rejects a missing Scala test mirror', () => {
  withFixture((root) => {
    rmSync(join(root, 'architecture/data-systems/examples/scala/DemoTopic.test.scala'));
    const result = run(root);
    assert.equal(result.status, 1, result.output);
    assert.match(result.output, /missing Scala test for mirrored unit "demo-topic"/);
  });
});

test('language-mirror-check rejects a missing support-unit mirror', () => {
  withFixture((root) => {
    rmSync(join(root, 'architecture/distributed-systems/examples/python/lib/prng.py'));
    const result = run(root);
    assert.equal(result.status, 1, result.output);
    assert.match(result.output, /missing Python source for mirrored unit "prng"/);
  });
});

test('language-mirror-check rejects lane-prefixed stray Python files', () => {
  withFixture((root) => {
    write(root, 'algorithms/dsa/examples/python/lib/part1_legacy.py', 'x = 1\n');
    write(
      root,
      'algorithms/dsa/examples/python/test_part1_legacy.py',
      'def test_x() -> None:\n    pass\n',
    );
    const result = run(root);
    assert.equal(result.status, 1, result.output);
    assert.match(result.output, /forbidden lane\/prefix naming \(part1_legacy\)/);
  });
});

test('language-mirror-check rejects lane-prefixed Scala files', () => {
  withFixture((root) => {
    write(root, 'architecture/distributed-systems/examples/scala/lib/Dist01Legacy.scala', 'x\n');
    write(
      root,
      'architecture/distributed-systems/examples/scala/Dist01Legacy.test.scala',
      'class Dist01LegacyTest\n',
    );
    const result = run(root);
    assert.equal(result.status, 1, result.output);
    assert.match(result.output, /forbidden lane\/prefix naming \(Dist01Legacy\)/);
  });
});

test('language-mirror-check rejects orphan tests and unregistered modules', () => {
  withFixture((root) => {
    write(
      root,
      'algorithms/dsa/examples/python/test_orphan.py',
      'def test_x() -> None:\n    pass\n',
    );
    write(root, 'algorithms/dsa/examples/lib/mystery.ts', 'export const x = 1;\n');
    write(root, 'algorithms/dsa/examples/mystery.test.ts', '// test\n');
    const result = run(root);
    assert.equal(result.status, 1, result.output);
    assert.match(result.output, /orphan Python test/);
    assert.match(result.output, /unregistered TypeScript source module/);
  });
});

test('language-mirror-check rejects orphan TypeScript and Scala tests', () => {
  withFixture((root) => {
    write(root, 'algorithms/dsa/examples/orphan.test.ts', '// test\n');
    write(root, 'architecture/data-systems/examples/scala/Orphan.test.scala', 'class OrphanTest\n');
    const result = run(root);
    assert.equal(result.status, 1, result.output);
    assert.match(result.output, /orphan TypeScript test/);
    assert.match(result.output, /orphan Scala test/);
  });
});

test('language-mirror-check rejects a missing TypeScript test mirror', () => {
  withFixture((root) => {
    rmSync(join(root, 'algorithms/dsa/examples/demo-topic.test.ts'));
    const result = run(root);
    assert.equal(result.status, 1, result.output);
    assert.match(result.output, /missing TypeScript test mirror for demo-topic\.ts/);
  });
});

test('language-mirror-check rejects test frameworks inside implementation modules', () => {
  withFixture((root) => {
    write(root, 'algorithms/dsa/examples/python/lib/demo_topic.py', 'import pytest\n');
    write(
      root,
      'algorithms/dsa/examples/scala/lib/DemoTopic.scala',
      'import munit.ScalaCheckSuite\n',
    );
    write(root, 'algorithms/dsa/examples/lib/demo-topic.ts', "import test from 'node:test';\n");
    const result = run(root);
    assert.equal(result.status, 1, result.output);
    assert.match(result.output, /must not import a test framework/);
    assert.match(result.output, /must not depend on munit\/ScalaCheck/);
    assert.match(result.output, /must not import node:test/);
  });
});

test('language-mirror-check rejects markers pointing to missing TypeScript sources', () => {
  withFixture((root) => {
    addMarker(root, 'algorithms/dsa', '02-missing.md', 'MISSING', 'missing-topic.ts');
    const result = run(root);
    assert.equal(result.status, 1, result.output);
    assert.match(result.output, /marker references missing TypeScript source/);
  });
});

test('language-mirror-check rejects malformed algorithm markers', () => {
  withFixture((root) => {
    write(
      root,
      'algorithms/dsa/modules/02-malformed.md',
      '<!-- algorithm: demo lib=../examples/lib/demo-topic.ts#demo -->\n',
    );
    const result = run(root);
    assert.equal(result.status, 1, result.output);
    assert.match(result.output, /malformed algorithm marker/);
  });
});

test('language-mirror-check rejects order-prefixed TypeScript filenames', () => {
  withFixture((root) => {
    write(root, 'algorithms/dsa/examples/lib/05-demo-topic.ts', 'export const duplicate = 1;\n');
    write(root, 'algorithms/dsa/examples/05-demo-topic.test.ts', '// test\n');
    const result = run(root);
    assert.equal(result.status, 1, result.output);
    assert.match(
      result.output,
      /TypeScript source must be prefix-free kebab-case \(05-demo-topic\)/,
    );
  });
});

test('language-mirror-check rejects stale supportUnits entries', () => {
  withFixture((root) => {
    rmSync(join(root, 'algorithms/dsa/examples/lib/binary-counter.ts'));
    rmSync(join(root, 'architecture/distributed-systems/examples/lib/prng.ts'));
    const result = run(root);
    assert.equal(result.status, 1, result.output);
    assert.match(result.output, /supportUnits entry "binary-counter" is stale/);
    assert.match(result.output, /supportUnits entry "prng" is stale/);
    assert.match(result.output, /missing TypeScript source for mirrored unit "prng"/);
  });
});

test('language-mirror-check rejects unexpected top-level Python and Scala files', () => {
  withFixture((root) => {
    write(root, 'algorithms/dsa/examples/python/helpers.py', 'x = 1\n');
    write(root, 'architecture/distributed-systems/examples/scala/Stray.scala', 'class Stray\n');
    const result = run(root);
    assert.equal(result.status, 1, result.output);
    assert.match(result.output, /unexpected Python file/);
    assert.match(result.output, /unexpected Scala file/);
  });
});

test('language-mirror-check honors PascalCase overrides for bplus and xfetch units', () => {
  withFixture((root) => {
    addUnit(
      root,
      'architecture/data-systems',
      'bplus-tree.ts',
      'bplus_tree',
      'BPlusTree',
      '02-bplus.md',
      'BPLUS_TREE_INSERT',
    );
    addUnit(
      root,
      'architecture/data-systems',
      'cache-xfetch.ts',
      'cache_xfetch',
      'CacheXFetch',
      '03-xfetch.md',
      'CACHE_XFETCH',
    );
    const result = run(root);
    assert.equal(result.status, 0, result.output);
    assert.match(result.output, /11 mirrored unit\(s\), 0 issue\(s\)/);
  });
});
