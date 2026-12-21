#!/usr/bin/env node
// Runs a track's declared test glob groups (hermetic/integration or custom named groups).
// Every `examples/**/*.test.*` / `*.spec.*` / `test-*` file must match exactly one
// declared group, so a newly added test can never be silently excluded by a numeric glob.
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, matchesGlob } from 'node:path';
import { spawnSync } from 'node:child_process';

const mode = process.argv[2];
const cwd = process.cwd();
const pkg = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8'));
const config = pkg.zeroToOneTestGlobs;
const modes = config
  ? Object.keys(config).filter((key) => Array.isArray(config[key]) && config[key].length > 0)
  : [];
if (!mode || !modes.includes(mode)) {
  console.error(
    `usage: node tools/test-glob/run.mjs <${modes.join('|') || 'mode'}> (modes are declared in package.json zeroToOneTestGlobs)`,
  );
  process.exit(2);
}

function matches(rel, patterns) {
  let matched = false;
  for (const pattern of patterns) {
    if (pattern.startsWith('!')) {
      if (matchesGlob(rel, pattern.slice(1))) matched = false;
    } else if (matchesGlob(rel, pattern)) {
      matched = true;
    }
  }
  return matched;
}

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'styled-system' || entry.name === 'dist')
      continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else yield full;
  }
}

const testFiles = [];
try {
  for (const full of walk(join(cwd, 'examples'))) {
    const rel = relative(cwd, full).replaceAll('\\', '/');
    if (
      /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(rel) ||
      /(?:^|\/)test-[^/]+\.[cm]?[jt]sx?$/.test(rel) ||
      /(?:^|\/)test\.[cm]?[jt]sx?$/.test(rel) ||
      /(?:^|\/)[^/]+[-_]test\.[cm]?[jt]sx?$/.test(rel)
    ) {
      testFiles.push(rel);
    }
  }
} catch {
  // examples/ may be absent in fixture tracks; treat as no test files.
}
testFiles.sort();

const problems = [];
const selected = [];
for (const rel of testFiles) {
  const matchedModes = modes.filter((name) => matches(rel, config[name]));
  if (matchedModes.length !== 1) {
    const where =
      matchedModes.length === 0 ? 'neither of' : `both ${matchedModes.join(' and ')} of`;
    problems.push(
      `${rel}: matched by ${where} the declared test glob groups (${modes.join(', ')})`,
    );
    continue;
  }
  if (matchedModes[0] === mode) selected.push(rel);
}
if (problems.length > 0) {
  for (const problem of problems) console.error(`test-glob: ${problem}`);
  process.exit(1);
}
if (selected.length === 0) {
  console.error(`test-glob: no ${mode} test files matched in ${cwd}`);
  process.exit(1);
}

const configuredRunner = pkg.zeroToOneTestRunners?.[mode];
let command = process.execPath;
let args = ['--experimental-strip-types', '--test', ...selected];
if (Array.isArray(configuredRunner) && configuredRunner.length > 0) {
  command = configuredRunner[0] === 'node' ? process.execPath : join(cwd, configuredRunner[0]);
  args = [...configuredRunner.slice(1), ...selected];
}
const result = spawnSync(command, args, { cwd, stdio: 'inherit' });
if (result.error) {
  console.error(
    `test-glob: failed to run ${configuredRunner?.[0] ?? 'node'}: ${result.error.message}`,
  );
  process.exit(1);
}
process.exit(result.status ?? 1);
