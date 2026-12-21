#!/usr/bin/env node
// Enforces the mirrored trio layout for algorithm examples across TypeScript, Python, and Scala.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const TRACKS = [
  {
    track: 'algorithms/dsa',
    supportUnits: {
      'binary-counter':
        'Mirrored support unit for module 01 amortization prose and TLA-ts spec 01-binary-counter.tla.ts; TypeScript, Python, and Scala implementations exercise the same BinaryCounter and popcount contract.',
      'shrinking-array':
        'Mirrored support unit for module 01 shrink-policy analysis and TLA-ts spec 01-shrinking-array.tla.ts; trio mirrors compare copy counts under half and quarter thresholds.',
      'linear-structures-and-deque':
        'Mirrored support unit for module 02 ring-buffer deque, sentinel list, and bitwise primitives; trio mirrors share the same behavior tests and TLA-ts specs.',
    },
  },
  {
    track: 'architecture/distributed-systems',
    supportUnits: {
      prng: 'Shared deterministic Mulberry32 PRNG used by distributed-systems modules 01/02/12 and their tests across all three languages; mirrored in TypeScript, Python, and Scala with seed-42 parity.',
      'system-models':
        'Mirrored support unit for module 01 Two Generals and CAP partition models; TypeScript, Python, and Scala implement the same simulation and test contracts.',
      'rpc-and-detectors':
        'Mirrored support unit for module 02 idempotency table, jitter backoff, and Phi-Accrual detector; all three implementations share the same deterministic contract tests.',
    },
  },
  {
    track: 'architecture/data-systems',
    supportUnits: {},
  },
];

const PASCAL_OVERRIDES = { bplus: 'BPlus', xfetch: 'XFetch' };
const FORBIDDEN_PYTHON = /^(?:part\d+_|dist\d|data\d)/;
const FORBIDDEN_SCALA = /^(?:Part\d|Dist\d|Data\d|Data[A-Z])/;
const PYTHON_NAME = /^[a-z][a-z0-9_]*$/;
const SCALA_NAME = /^[A-Z][A-Za-z0-9]*$/;
const TS_NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const ALGORITHM_MARKER_RE = /<!--\s*algorithm:[^>]*-->/g;
const MARKER_RE =
  /^<!--\s*algorithm:\s*[A-Z0-9_]+\s+lib=\.\.\/examples\/lib\/([^#\s]+)#[^\s]+\s*-->$/;
const PYTHON_TOP_LEVEL_ALLOWLIST = new Set([
  'conftest.py',
  'pyproject.toml',
  'uv.lock',
  '.python-version',
]);
const SCALA_TOP_LEVEL_ALLOWLIST = new Set(['.scalafmt.conf', 'project.scala']);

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

function slugFromTs(tsFile) {
  return tsFile.replace(/\.ts$/, '');
}

function listFiles(dir) {
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return [];
  return readdirSync(dir).filter((name) => {
    const path = join(dir, name);
    return statSync(path).isFile();
  });
}

function main() {
  const rootArg = process.argv.slice(2).find((arg) => !arg.startsWith('-'));
  const repoRoot = resolve(rootArg ?? '.');
  const issues = [];
  let unitCount = 0;

  const issue = (trackRoot, relPath, message) => {
    issues.push(`${relative(repoRoot, join(trackRoot, relPath))}: ${message}`);
  };

  for (const cfg of TRACKS) {
    const trackRoot = join(repoRoot, cfg.track);
    const examples = join(trackRoot, 'examples');
    if (!existsSync(trackRoot)) {
      issues.push(`${cfg.track}: track directory missing`);
      continue;
    }
    const configIssue = (message) => {
      issues.push(`${cfg.track}: ${message}`);
    };

    const tsLibDir = join(examples, 'lib');
    const tsLibFiles = listFiles(tsLibDir)
      .filter((name) => name.endsWith('.ts'))
      .sort();
    for (const file of listFiles(tsLibDir)) {
      if (!file.endsWith('.ts')) {
        issue(
          trackRoot,
          `examples/lib/${file}`,
          'unexpected file in examples/lib (only .ts sources are allowed)',
        );
      }
    }
    const tsLibBySlug = new Map();
    for (const file of tsLibFiles) {
      const slug = slugFromTs(file);
      if (tsLibBySlug.has(slug)) {
        issue(
          trackRoot,
          `examples/lib/${file}`,
          `duplicate TypeScript unit slug "${slug}" also produced by ${tsLibBySlug.get(slug)}`,
        );
      } else {
        tsLibBySlug.set(slug, file);
      }
    }

    const markerUnits = new Map();
    const modulesDir = join(trackRoot, 'modules');
    for (const file of listFiles(modulesDir)
      .filter((name) => name.endsWith('.md'))
      .sort()) {
      const source = readFileSync(join(modulesDir, file), 'utf8');
      for (const rawMatch of source.matchAll(ALGORITHM_MARKER_RE)) {
        const raw = rawMatch[0];
        const match = MARKER_RE.exec(raw);
        if (!match) {
          issue(trackRoot, `modules/${file}`, `malformed algorithm marker: ${raw}`);
          continue;
        }
        const tsLibFile = match[1];
        const tsLibPath = join(examples, 'lib', tsLibFile);
        if (!existsSync(tsLibPath) || !statSync(tsLibPath).isFile()) {
          issue(
            trackRoot,
            `examples/lib/${tsLibFile}`,
            'marker references missing TypeScript source',
          );
          continue;
        }
        const slug = slugFromTs(tsLibFile);
        if (!TS_NAME.test(slug)) {
          issue(
            trackRoot,
            `examples/lib/${tsLibFile}`,
            `cannot derive prefix-free kebab-case unit slug from ${tsLibFile}`,
          );
          continue;
        }
        if (markerUnits.has(slug) && markerUnits.get(slug) !== tsLibFile) {
          issue(
            trackRoot,
            `examples/lib/${tsLibFile}`,
            `duplicate marker unit slug "${slug}" also produced by ${markerUnits.get(slug)}`,
          );
          continue;
        }
        markerUnits.set(slug, tsLibFile);
      }
    }
    if (markerUnits.size === 0) {
      issue(trackRoot, 'modules', 'no algorithm markers found');
    }

    const supportUnits = new Map(Object.entries(cfg.supportUnits));
    const canonicalSlugs = new Set([...markerUnits.keys(), ...supportUnits.keys()]);
    for (const [slug, reason] of supportUnits) {
      if (typeof reason !== 'string' || reason.trim().length === 0) {
        configIssue(`supportUnits entry "${slug}" must have a non-empty reason`);
      }
      if (markerUnits.has(slug)) {
        configIssue(`supportUnits entry "${slug}" duplicates a marked unit`);
      }
      if (!tsLibBySlug.has(slug)) {
        configIssue(`supportUnits entry "${slug}" is stale (no TypeScript source with that slug)`);
      }
    }

    unitCount += canonicalSlugs.size;
    const expectedPyStems = new Set();
    const expectedScalaStems = new Set();

    for (const slug of [...canonicalSlugs].sort()) {
      const tsLibFile = markerUnits.get(slug) ?? `${slug}.ts`;
      const tsStem = tsLibFile.replace(/\.ts$/, '');
      const pyStem = snake(slug);
      const scalaStem = pascal(slug);
      expectedPyStems.add(pyStem);
      expectedScalaStems.add(scalaStem);

      const required = [
        ['TypeScript source', `examples/lib/${tsLibFile}`],
        ['TypeScript test', `examples/${tsStem}.test.ts`],
        ['Python source', `examples/python/lib/${pyStem}.py`],
        ['Python test', `examples/python/test_${pyStem}.py`],
        ['Scala source', `examples/scala/lib/${scalaStem}.scala`],
        ['Scala test', `examples/scala/${scalaStem}.test.scala`],
      ];
      for (const [kind, path] of required) {
        if (!existsSync(join(trackRoot, path))) {
          issue(trackRoot, path, `missing ${kind} for mirrored unit "${slug}"`);
        }
      }
    }

    // TypeScript source and test mirrors (all library modules, including support helpers).
    for (const file of tsLibFiles) {
      const stem = file.slice(0, -3);
      const slug = slugFromTs(file);
      if (!TS_NAME.test(stem)) {
        issue(
          trackRoot,
          `examples/lib/${file}`,
          `TypeScript source must be prefix-free kebab-case (${stem})`,
        );
      }
      const testPath = join(examples, `${stem}.test.ts`);
      if (!existsSync(testPath)) {
        issue(trackRoot, `examples/${stem}.test.ts`, `missing TypeScript test mirror for ${file}`);
      }
      if (!markerUnits.has(slug) && !supportUnits.has(slug)) {
        issue(
          trackRoot,
          `examples/lib/${file}`,
          'unregistered TypeScript source module (add a marker or supportUnits in tools/language-mirror-check/check.mjs)',
        );
      }
      const source = readFileSync(join(tsLibDir, file), 'utf8');
      if (/(?:from|require\()\s*['"]node:test['"]/.test(source)) {
        issue(
          trackRoot,
          `examples/lib/${file}`,
          'implementation module must not import node:test; keep tests in the mirror test file',
        );
      }
    }
    for (const file of listFiles(examples)) {
      if (!file.endsWith('.test.ts')) {
        issue(
          trackRoot,
          `examples/${file}`,
          'unexpected file in examples/ (expected *.test.ts; directories lib, python, scala, tla)',
        );
      }
    }
    for (const file of listFiles(examples)
      .filter((name) => name.endsWith('.test.ts'))
      .sort()) {
      const stem = file.replace(/\.test\.ts$/, '');
      if (!TS_NAME.test(stem)) {
        issue(
          trackRoot,
          `examples/${file}`,
          `TypeScript test must be prefix-free kebab-case (${stem})`,
        );
      }
      if (!existsSync(join(tsLibDir, `${stem}.ts`))) {
        issue(
          trackRoot,
          `examples/${file}`,
          'orphan TypeScript test without a matching examples/lib source',
        );
      }
    }

    // Python source and test mirrors.
    const pyDir = join(examples, 'python');
    const pyLibDir = join(pyDir, 'lib');
    for (const file of listFiles(pyLibDir)) {
      if (!file.endsWith('.py')) {
        issue(
          trackRoot,
          `examples/python/lib/${file}`,
          'unexpected file in examples/python/lib (only .py sources are allowed)',
        );
      }
    }
    for (const file of listFiles(pyLibDir)
      .filter((name) => name.endsWith('.py') && name !== '__init__.py')
      .sort()) {
      const stem = file.slice(0, -3);
      if (!PYTHON_NAME.test(stem)) {
        issue(
          trackRoot,
          `examples/python/lib/${file}`,
          `Python source must be snake_case (${stem})`,
        );
      }
      if (FORBIDDEN_PYTHON.test(stem)) {
        issue(
          trackRoot,
          `examples/python/lib/${file}`,
          `forbidden lane/prefix naming (${stem}); use the mirrored unit slug`,
        );
      }
      if (!existsSync(join(pyDir, `test_${stem}.py`))) {
        issue(
          trackRoot,
          `examples/python/test_${stem}.py`,
          `missing Python test mirror for ${file}`,
        );
      }
      if (!expectedPyStems.has(stem)) {
        issue(
          trackRoot,
          `examples/python/lib/${file}`,
          'unregistered Python source module (no canonical mirrored unit)',
        );
      }
      const source = readFileSync(join(pyLibDir, file), 'utf8');
      if (/^\s*(?:import|from)\s+(?:pytest|hypothesis|unittest)\b/m.test(source)) {
        issue(
          trackRoot,
          `examples/python/lib/${file}`,
          'implementation module must not import a test framework; keep tests in the mirror test file',
        );
      }
    }
    for (const file of listFiles(pyDir).sort()) {
      if (file.endsWith('.py') && file.startsWith('test_')) {
        const stem = file.replace(/^test_/, '').replace(/\.py$/, '');
        if (!PYTHON_NAME.test(stem)) {
          issue(
            trackRoot,
            `examples/python/${file}`,
            `Python test must mirror snake_case source (${stem})`,
          );
        }
        if (FORBIDDEN_PYTHON.test(stem)) {
          issue(trackRoot, `examples/python/${file}`, `forbidden lane/prefix naming (${stem})`);
        }
        if (!existsSync(join(pyLibDir, `${stem}.py`))) {
          issue(
            trackRoot,
            `examples/python/${file}`,
            'orphan Python test without a matching examples/python/lib source',
          );
        }
        continue;
      }
      if (!PYTHON_TOP_LEVEL_ALLOWLIST.has(file)) {
        issue(
          trackRoot,
          `examples/python/${file}`,
          'unexpected Python file (allowed: test_*.py, conftest.py, pyproject.toml, uv.lock, .python-version)',
        );
      }
    }

    // Scala source and test mirrors.
    const scalaDir = join(examples, 'scala');
    const scalaLibDir = join(scalaDir, 'lib');
    for (const file of listFiles(scalaLibDir)) {
      if (!file.endsWith('.scala')) {
        issue(
          trackRoot,
          `examples/scala/lib/${file}`,
          'unexpected file in examples/scala/lib (only .scala sources are allowed)',
        );
      }
    }
    for (const file of listFiles(scalaLibDir)
      .filter((name) => name.endsWith('.scala'))
      .sort()) {
      const stem = file.replace(/\.scala$/, '');
      if (!SCALA_NAME.test(stem)) {
        issue(trackRoot, `examples/scala/lib/${file}`, `Scala source must be PascalCase (${stem})`);
      }
      if (FORBIDDEN_SCALA.test(stem)) {
        issue(
          trackRoot,
          `examples/scala/lib/${file}`,
          `forbidden lane/prefix naming (${stem}); use the mirrored unit slug`,
        );
      }
      if (!existsSync(join(scalaDir, `${stem}.test.scala`))) {
        issue(
          trackRoot,
          `examples/scala/${stem}.test.scala`,
          `missing Scala test mirror for ${file}`,
        );
      }
      if (!expectedScalaStems.has(stem)) {
        issue(
          trackRoot,
          `examples/scala/lib/${file}`,
          'unregistered Scala source module (no canonical mirrored unit)',
        );
      }
      const source = readFileSync(join(scalaLibDir, file), 'utf8');
      if (
        /^\s*import\s+(?:munit|org\.scalacheck)\b|extends\s+(?:munit\.)?ScalaCheckSuite/m.test(
          source,
        )
      ) {
        issue(
          trackRoot,
          `examples/scala/lib/${file}`,
          'implementation module must not depend on munit/ScalaCheck; keep tests in the mirror test file',
        );
      }
    }
    for (const file of listFiles(scalaDir)
      .filter((name) => name.endsWith('.test.scala'))
      .sort()) {
      const stem = file.replace(/\.test\.scala$/, '');
      if (!SCALA_NAME.test(stem)) {
        issue(
          trackRoot,
          `examples/scala/${file}`,
          `Scala test must mirror PascalCase source (${stem})`,
        );
      }
      if (FORBIDDEN_SCALA.test(stem)) {
        issue(trackRoot, `examples/scala/${file}`, `forbidden lane/prefix naming (${stem})`);
      }
      if (!existsSync(join(scalaLibDir, `${stem}.scala`))) {
        issue(
          trackRoot,
          `examples/scala/${file}`,
          'orphan Scala test without a matching examples/scala/lib source',
        );
      }
    }
    for (const file of listFiles(scalaDir)) {
      if (file.endsWith('.test.scala') || SCALA_TOP_LEVEL_ALLOWLIST.has(file)) continue;
      issue(
        trackRoot,
        `examples/scala/${file}`,
        'unexpected Scala file (allowed: *.test.scala, .scalafmt.conf, project.scala)',
      );
    }
  }

  if (issues.length > 0) {
    for (const line of issues) console.error(`FAIL ${line}`);
    console.error(
      `language-mirror-check: ${issues.length} issue(s) across ${unitCount} mirrored unit(s)`,
    );
    process.exitCode = 1;
  } else {
    console.log(`language-mirror-check: ${unitCount} mirrored unit(s), 0 issue(s)`);
  }
}

const invokedDirectly =
  process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) main();
