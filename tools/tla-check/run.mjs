#!/usr/bin/env node
// Bounded TLA-ts verification gate for zero-to-one tracks.
//
// Positive specs live in `<track>/examples/tla/*.tla.ts` (or `examples/ts/tla/`).
// Negative specs live in `examples/tla/negative/` and end with an expected-failure
// suffix: -violates-invariant (12), -violates-liveness (13), -throws (14), -deadlocks (11).
//
// A passing run proves only that no modeled property is violated inside the declared
// finite bounds. TLA-ts exits 0 even when it silently skips an exported function, so this
// wrapper also fails on the skip and narrowing lines printed by tla-ts.
//
// Only models whose inputs changed since their last expected result run again (results.mjs).
// `--no-cache` runs all of them. The static checks of the specs always run.

import { execFile, spawnSync } from 'node:child_process';
import { parseSync } from 'oxc-parser';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { readResult, resultKey, writeResult } from './results.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../..');
const TLA_BIN = resolve(REPO_ROOT, 'node_modules/tla/dist/cli.js');
// tla 0.0.25 on Node 26.14 and older misses states of async models and still exits 0.
const MIN_NODE = [26, 15, 1];
const DEFAULT_TIMEOUT_MS = 300_000;
const CACHE_DIR = resolve(REPO_ROOT, 'node_modules/.cache/tla-check');
// One model needs about 500 MB, and more than 4 at a time are not faster.
const JOBS = Math.max(1, Math.min(4, Math.floor(availableParallelism() / 2)));

const NEGATIVE_SUFFIXES = [
  ['-violates-invariant', 12],
  ['-violates-liveness', 13],
  ['-throws', 14],
  ['-deadlocks', 11],
];

const WARNING_PATTERNS = [
  [/^tla-ts calls no /m, 'tla-ts skipped an exported function'],
  [/^tla-ts calls .+ with .+ as /m, 'tla-ts narrowed an argument domain'],
  [/^tla-ts checks \d+ of the \d+ functions/m, 'tla-ts skipped at least one exported function'],
  [/^tla-ts can't check any export of/m, 'tla-ts checks no exported function'],
];

function fail(errors, rel, message) {
  errors.push(`${rel}: ${message}`);
}

function discoverSpecDirs(root) {
  const dirs = [];
  const seen = new Set();
  const skip = new Set([
    'node_modules',
    '.git',
    '.mise',
    '.venv',
    'dist',
    'build',
    'styled-system',
    '.scala-build',
    '.bsp',
    '.panda',
    '.pytest_cache',
    '.mypy_cache',
    '.ruff_cache',
  ]);
  const add = (dir) => {
    const resolved = resolve(dir);
    if (!seen.has(resolved)) {
      seen.add(resolved);
      dirs.push(resolved);
    }
  };
  const visit = (dir) => {
    if (
      existsSync(join(dir, 'examples/tla')) &&
      statSync(join(dir, 'examples/tla')).isDirectory()
    ) {
      add(join(dir, 'examples/tla'));
    }
    if (
      existsSync(join(dir, 'examples/ts/tla')) &&
      statSync(join(dir, 'examples/ts/tla')).isDirectory()
    ) {
      add(join(dir, 'examples/ts/tla'));
    }
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (skip.has(entry.name) || entry.name.startsWith('.')) continue;
      if (entry.name === 'examples') continue;
      visit(join(dir, entry.name));
    }
  };
  if (existsSync(root) && statSync(root).isDirectory()) visit(resolve(root));
  return dirs;
}

function readSpec(file) {
  const text = readFileSync(file, 'utf8');
  const lines = text.split(/\r?\n/);
  return { text, lines };
}

function checkBounds(file, errors, display) {
  const { lines } = readSpec(file);
  const head = lines.slice(0, 30).join('\n');
  if (!/^\s*\/\/\s*Bounds:/m.test(head)) {
    fail(errors, display, 'missing `// Bounds:` header listing the finite domains checked');
  }
  if (!/^\s*\/\/.*\bunmodeled\b/im.test(head)) {
    fail(errors, display, '`// Bounds:` header must also state the unmodeled behavior');
  }
}

function ghSlug(text) {
  return text
    .replace(/<[^>]+>/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/`/g, '')
    .replace(/\*\*|__/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
    .replace(/ /g, '-');
}

function headingAnchors(text) {
  const anchors = new Set();
  const seen = new Map();
  let fence = null;
  for (const line of text.split(/\r?\n/)) {
    const fenceMatch = line.match(/^\s*(```|~~~)/);
    if (fenceMatch) {
      fence = fence === null ? fenceMatch[1] : fence === fenceMatch[1] ? null : fence;
      continue;
    }
    if (fence !== null) continue;
    const h = line.match(/^#{1,6}\s+(.*?)\s*#*\s*$/);
    if (!h) continue;
    const base = ghSlug(h[1]);
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    anchors.add(n === 0 ? base : `${base}-${n}`);
  }
  return anchors;
}

function moduleRootForSpec(specFile) {
  let dir = dirname(specFile);
  while (dir !== dirname(dir)) {
    if (
      dir.endsWith(`${sep}examples${sep}tla`) ||
      dir.endsWith(`${sep}examples${sep}ts${sep}tla`)
    ) {
      return {
        trackRoot: resolve(
          dir,
          dir.endsWith(`${sep}examples${sep}ts${sep}tla`) ? '../../..' : '../..',
        ),
        tlaDir: dir,
      };
    }
    dir = dirname(dir);
  }
  return null;
}

function checkImports(file, errors, display, { negative }) {
  const { text } = readSpec(file);
  const importRe = /(?:from\s+|import\s*\(\s*)['"](\.[^'"]+)['"]/g;
  const targets = [];
  for (const m of text.matchAll(importRe)) targets.push(m[1]);
  const info = moduleRootForSpec(file);
  const trackRoot = info ? info.trackRoot : resolve(dirname(file), '../..');
  const normalizedTrackRoot = resolve(trackRoot);
  let hasMutantImport = false;
  for (const raw of targets) {
    const resolvedTarget = resolve(dirname(file), raw);
    const rel = relative(normalizedTrackRoot, resolvedTarget).replaceAll('\\', '/');
    if (/\.test\./.test(resolvedTarget)) {
      fail(errors, display, `spec imports a test file: ${raw}`);
      continue;
    }
    if (rel.startsWith('..') || resolve(resolvedTarget) === normalizedTrackRoot) {
      fail(errors, display, `spec imports outside its own track: ${raw}`);
      continue;
    }
    const normalized = resolvedTarget.replaceAll('\\', '/');
    if (negative) {
      if (normalized.includes('/negative/mutants/')) hasMutantImport = true;
      if (!normalized.includes('/negative/mutants/') && !normalized.includes('/lib/')) {
        fail(errors, display, `negative spec must import only its mutant or the track lib: ${raw}`);
      }
      if (
        normalized.includes('/lib/') &&
        !hasMutantImport &&
        !normalized.includes('/negative/mutants/')
      ) {
        // allowed alongside a mutant; checked below
      }
    } else {
      if (normalized.includes('/negative/')) {
        fail(errors, display, `positive spec must not import negative mutants: ${raw}`);
        continue;
      }
      const inLib =
        normalized.includes('/examples/lib/') ||
        normalized.includes('/examples/ts/lib/') ||
        normalized.includes('/examples/tla/') ||
        normalized.includes('/examples/ts/tla/');
      if (!inLib) {
        fail(
          errors,
          display,
          `positive spec import must come from the track's examples/lib or local tla helpers: ${raw}`,
        );
      }
    }
  }
  if (negative && !hasMutantImport) {
    fail(errors, display, 'negative spec must import a seeded-bug copy from negative/mutants/');
  }
}

function collectInvariants(file, errors, display) {
  const { lines } = readSpec(file);
  const invariants = [];
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const m = line.match(/^export\s+(?:const|function)\s+([A-Za-z_$][\w$]*)/);
    if (!m) continue;
    if (!/\(\s*\)\s*(?::\s*boolean\s*)?(?:=>|\{)/.test(line)) continue;
    if (!/\(\s*\)\s*:\s*boolean\b/.test(line)) continue;
    const name = m[1];
    let comment = '';
    for (let j = i - 1; j >= Math.max(0, i - 12); j -= 1) {
      const prev = lines[j].trim();
      if (prev.startsWith('//')) {
        comment = `${prev}\n${comment}`;
        continue;
      }
      if (prev.startsWith('*') || prev.startsWith('/*')) {
        comment = `${prev}\n${comment}`;
        continue;
      }
      break;
    }
    const link = comment.match(/\[([^\]]+)\]\(([^)]+#[a-z0-9_-]+)\)/i);
    if (!link) {
      fail(
        errors,
        display,
        `invariant on line ${i + 1} has no // Invariant: [Module ...](<module file>#<anchor>) comment naming its owning module anchor`,
      );
      invariants.push({ name, line: i + 1, anchorKey: null, anchor: null });
      continue;
    }
    const target = link[2];
    const [pathPart, anchorPart] = target.split('#');
    const targetFile = resolve(dirname(file), pathPart);
    let anchorKey = null;
    if (!existsSync(targetFile)) {
      fail(
        errors,
        display,
        `invariant line ${i + 1} anchor target file does not exist: ${pathPart}`,
      );
    } else {
      const anchors = headingAnchors(readFileSync(targetFile, 'utf8'));
      if (!anchors.has(anchorPart)) {
        fail(
          errors,
          display,
          `invariant line ${i + 1} anchor #${anchorPart} not found in ${pathPart}`,
        );
      } else {
        anchorKey = `${resolve(targetFile)}#${anchorPart}`;
      }
    }
    invariants.push({ name, line: i + 1, anchorKey, anchor: target });
  }
  return invariants;
}

function booleanInvariantNames(file) {
  const names = new Set();
  for (const line of readSpec(file).lines) {
    const m = line.match(/^export\s+(?:const|function)\s+([A-Za-z_$][\w$]*)/);
    if (!m) continue;
    if (/\(\s*\)\s*:\s*boolean\b/.test(line)) names.add(m[1]);
  }
  return names;
}

function checkBoundsDirectives(file, errors, display) {
  const { lines } = readSpec(file);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!/@(constraint|actionConstraint|view|symmetric)\b/.test(line)) continue;
    if (!/^\s*(\*|\/\/|\/\*)/.test(line)) continue;
    const prevLine = i > 0 ? lines[i - 1] : '';
    if (!/tla-bound:/.test(prevLine) && !/tla-bound:/.test(line)) {
      fail(
        errors,
        display,
        `line ${i + 1}: @${line.match(/@(constraint|actionConstraint|view|symmetric)/)?.[1]} needs a // tla-bound: <reason> comment above it`,
      );
    }
  }
}

let tlaNode;

/** The Node of the repository root, because a track may pin an older one. Without mise: this Node. */
function findTlaNode() {
  if (tlaNode) return tlaNode;
  const pinned = spawnSync('mise', ['-C', REPO_ROOT, 'which', 'node'], { encoding: 'utf8' });
  const node = pinned.status === 0 ? pinned.stdout.trim() : process.execPath;
  const { stdout } = spawnSync(node, ['--version'], { encoding: 'utf8' });
  const version = (stdout ?? '').trim().replace(/^v/, '').split('.').map(Number);
  const differing = MIN_NODE.findIndex((part, i) => version[i] !== part);
  if (differing !== -1 && !(version[differing] > MIN_NODE[differing])) {
    console.error(
      `tla-check: needs Node ${MIN_NODE.join('.')} or newer, found ${version.join('.')}; run mise install at the repository root`,
    );
    process.exit(1);
  }
  tlaNode = node;
  return node;
}

const runs = new Map();

function execTla(file, args, timeoutMs) {
  return new Promise((done) => {
    execFile(
      findTlaNode(),
      [TLA_BIN, file, ...args],
      { cwd: dirname(file), timeout: timeoutMs, maxBuffer: 32 * 1024 * 1024 },
      (error, stdout, stderr) => {
        const output = `${stdout}${stderr}`;
        if (!error || (typeof error.code === 'number' && !error.killed)) {
          done({ status: error?.code ?? 0, output, error: null });
        } else if (error.killed && !error.code) {
          const reason = 'unbounded state space or oversized bounds';
          done({ status: null, output, error: `timed out after ${timeoutMs / 1000}s (${reason})` });
        } else {
          done({ status: null, output, error: error.message });
        }
      },
    );
  });
}

/** Fills `runs` for all specs. Returns how many models ran and how many were unchanged. */
async function runModels(dirs, { timeoutMs, useCache }) {
  if (!existsSync(TLA_BIN)) {
    console.error(
      `tla-check: tla binary not found at ${relative(REPO_ROOT, TLA_BIN)}; run npm install at the repository root`,
    );
    process.exit(1);
  }
  const models = dirs.flatMap((dir) => {
    const { positive, negative } = collectSpecFiles(dir);
    return [
      ...positive.map((file) => ({ file, expected: 0 })),
      ...negative.map((file) => ({ file, expected: expectedNegativeCode(basename(file)) })),
    ].filter(({ expected }) => expected !== null);
  });
  if (models.length === 0) return { ran: 0, unchanged: 0 };
  const lock = readFileSync(join(REPO_ROOT, 'package-lock.json'), 'utf8');
  const node = spawnSync(findTlaNode(), ['--version'], { encoding: 'utf8' }).stdout.trim();
  const tools = [lock, node, process.env.NODE_OPTIONS ?? ''];
  const pending = [];
  for (const { file, expected } of models) {
    const args = ['-noGenerateSpecTE', '-workers', '1', '-strictThrows'];
    if (expected === 11) args.push('-checkDeadlock');
    const key = useCache ? resultKey(file, { root: REPO_ROOT, args, tools }) : null;
    const known = key && readResult(CACHE_DIR, key);
    if (known) runs.set(file, known);
    else pending.push({ file, expected, args, key });
  }
  const queue = pending.values();
  const work = async () => {
    for (const { file, expected, args, key } of queue) {
      const run = await execTla(file, args, timeoutMs);
      runs.set(file, run);
      if (key && run.status === expected) writeResult(CACHE_DIR, key, run);
    }
  };
  await Promise.all(Array.from({ length: JOBS }, work));
  return { ran: pending.length, unchanged: models.length - pending.length };
}

function checkWarnings(output, errors, display) {
  for (const [pattern, label] of WARNING_PATTERNS) {
    const match = output.match(pattern);
    if (match) fail(errors, display, `${label}: ${match[0].trim()}`);
  }
}

function checkPositive(file, errors) {
  const display = relative(REPO_ROOT, file);
  checkBounds(file, errors, display);
  checkBoundsDirectives(file, errors, display);
  checkImports(file, errors, display, { negative: false });
  const invariants = collectInvariants(file, errors, display);
  if (invariants.length === 0) {
    fail(
      errors,
      display,
      'no exported invariant annotated `(): boolean`; declare at least one invariant with its module anchor comment',
    );
  }
  const run = runs.get(file);
  if (run.error) {
    fail(errors, display, run.error);
    return;
  }
  checkWarnings(run.output, errors, display);
  if (run.status !== 0) {
    const tail = run.output
      .split(/\r?\n/)
      .filter((line) => /Error|error|violated|deadlock/i.test(line))
      .slice(0, 4)
      .join(' | ');
    fail(errors, display, `expected exit 0, got ${run.status}${tail ? ` (${tail})` : ''}`);
    return;
  }
  // Progress lines have the same words, but numbers such as 2,001.
  const distinct = run.output.match(/^\d+ states generated, (\d+) distinct states found/m);
  const count = distinct ? Number(distinct[1]) : 0;
  if (count < 2) {
    fail(
      errors,
      display,
      `explored only ${count} distinct state(s); an action model must reach at least 2 states`,
    );
  }
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function stripComments(text) {
  let out = '';
  let i = 0;
  let quote = null;
  while (i < text.length) {
    const c = text[i];
    if (quote) {
      out += c;
      if (c === '\\') {
        out += text[i + 1] ?? '';
        i += 2;
        continue;
      }
      if (c === quote) quote = null;
      i += 1;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') {
      quote = c;
      out += c;
      i += 1;
      continue;
    }
    if (c === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i += 1;
      continue;
    }
    if (c === '/' && text[i + 1] === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }
    out += c;
    i += 1;
  }
  return out;
}

function normalizeDeclaration(text, renameFrom, renameTo) {
  let stripped = stripComments(text);
  if (renameFrom && renameTo && renameFrom !== renameTo) {
    stripped = stripped.replace(new RegExp(`\\b${escapeRegExp(renameFrom)}\\b`, 'g'), renameTo);
  }
  stripped = stripped.replace(/\b([A-Za-z_$][\w$]*)Bug\b/g, '$1');
  return stripped
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/\s+/g, ' '))
    .filter((line) => line.length > 0)
    .join('\n');
}

function declarationName(node) {
  if (!node) return null;
  if (node.type === 'VariableDeclaration') {
    return node.declarations?.[0]?.id?.name ?? null;
  }
  return node.id?.name ?? null;
}

function parseTopLevelDeclarations(file, errors, display) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    fail(errors, display, `cannot read file: ${error.message}`);
    return [];
  }
  let parsed;
  try {
    parsed = parseSync(file, text);
  } catch (error) {
    fail(errors, display, `failed to parse: ${error.message}`);
    return [];
  }
  if (parsed.errors && parsed.errors.length > 0) {
    fail(errors, display, `failed to parse: ${parsed.errors[0].message}`);
    return [];
  }
  const declarations = [];
  for (const statement of parsed.program.body) {
    let target = statement;
    if (
      statement.type === 'ExportNamedDeclaration' ||
      statement.type === 'ExportDefaultDeclaration'
    ) {
      if (!statement.declaration) continue;
      target = statement.declaration;
    }
    if (target.type === 'VariableDeclaration') {
      for (const declarator of target.declarations ?? []) {
        if (declarator.id?.type === 'Identifier') {
          declarations.push({
            name: declarator.id.name,
            text: text.slice(statement.start, statement.end),
          });
        }
      }
      continue;
    }
    const name = declarationName(target);
    if (name && target.start !== undefined && target.end !== undefined) {
      // For export wrappers keep the whole statement so export modifiers match the lib copy too.
      declarations.push({ name, text: text.slice(statement.start, statement.end) });
    }
  }
  return declarations;
}

function diffLines(aText, bText) {
  const a = aText.length === 0 ? [] : aText.split('\n');
  const b = bText.length === 0 ? [] : bText.split('\n');
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix += 1;
  let suffix = 0;
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  const A = a.slice(prefix, a.length - suffix);
  const B = b.slice(prefix, b.length - suffix);
  if (A.length === 0 || B.length === 0) {
    return { changed: A.length + B.length, hunks: A.length + B.length > 0 ? 1 : 0 };
  }
  const n = A.length;
  const m = B.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  let i = 0;
  let j = 0;
  let changed = 0;
  let hunks = 0;
  let inHunk = false;
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) {
      i += 1;
      j += 1;
      inHunk = false;
      continue;
    }
    if (!inHunk) {
      hunks += 1;
      inHunk = true;
    }
    changed += 1;
    if (i < n && (j >= m || dp[i + 1][j] >= dp[i][j + 1])) i += 1;
    else j += 1;
  }
  return { changed, hunks };
}

const MAX_MUTANT_CHANGED_LINES = 28;
const MAX_MUTANT_HUNKS = 4;

function resolveLibDeclaration(name, libDeclarations) {
  let real = libDeclarations.get(name);
  if (!real && name.endsWith('Bug')) {
    real = libDeclarations.get(name.slice(0, -3));
  }
  if (!real) {
    let best = null;
    for (const [libName, candidate] of libDeclarations) {
      if (libName.length >= 3 && name.startsWith(libName)) {
        if (!best || libName.length > best.name.length) best = { name: libName, candidate };
      }
    }
    if (best) real = best.candidate;
  }
  return real ?? null;
}

function checkMutantTopLevelStatements(mutantFile, libFiles, libDeclarations, errors, display) {
  let text;
  try {
    text = readFileSync(mutantFile, 'utf8');
  } catch {
    return;
  }
  let parsed;
  try {
    parsed = parseSync(mutantFile, text);
  } catch {
    return;
  }
  if (parsed.errors?.length > 0) return;
  for (const statement of parsed.program?.body ?? []) {
    if (statement.type === 'ImportDeclaration') continue;
    if (
      statement.type === 'ExportNamedDeclaration' &&
      statement.source &&
      statement.declaration === null
    ) {
      const source = statement.source.value;
      if (typeof source === 'string') {
        const resolved = resolve(dirname(mutantFile), source);
        if (libFiles.includes(resolved) && existsSync(resolved)) continue;
      }
      fail(
        errors,
        display,
        'mutant top-level re-export must reference the copied track lib module',
      );
      continue;
    }
    if (statement.type === 'ExportAllDeclaration') {
      fail(
        errors,
        display,
        'mutant must not use top-level export *; copy and export only the seeded declarations',
      );
      continue;
    }
    if (statement.type === 'EmptyStatement') continue;
    let target = statement;
    if (
      statement.type === 'ExportNamedDeclaration' ||
      statement.type === 'ExportDefaultDeclaration'
    ) {
      target = statement.declaration;
    }
    if (!target) {
      fail(
        errors,
        display,
        `mutant contains an unsupported executable top-level statement (${statement.type})`,
      );
      continue;
    }
    if (target.type === 'VariableDeclaration') {
      for (const declarator of target.declarations ?? []) {
        if (declarator.id?.type !== 'Identifier') {
          fail(
            errors,
            display,
            `mutant contains an unsupported top-level ${target.type} binding not present in the lib copy`,
          );
          continue;
        }
        if (!resolveLibDeclaration(declarator.id.name, libDeclarations)) {
          fail(
            errors,
            display,
            `mutant declares top-level '${declarator.id.name}' which has no matching declaration in the track lib`,
          );
        }
      }
      continue;
    }
    const allowedDeclarationTypes = new Set([
      'FunctionDeclaration',
      'ClassDeclaration',
      'TSInterfaceDeclaration',
      'TSTypeAliasDeclaration',
      'TSEnumDeclaration',
    ]);
    if (!allowedDeclarationTypes.has(target.type)) {
      fail(
        errors,
        display,
        `mutant contains an executable top-level ${statement.type} not present in the track lib copy`,
      );
      continue;
    }
    const name = target.id?.name ?? null;
    if (!name || !resolveLibDeclaration(name, libDeclarations)) {
      fail(
        errors,
        display,
        `mutant declares top-level '${name ?? '<anonymous>'}' which has no matching declaration in the track lib`,
      );
    }
  }
}

function invariantSignatureMap(file) {
  const text = readSpec(file).text;
  let parsed;
  try {
    parsed = parseSync(file, text);
  } catch {
    return new Map();
  }
  if (parsed.errors?.length > 0 || !parsed.program) return new Map();
  const out = new Map();
  for (const statement of parsed.program.body ?? []) {
    if (statement.type !== 'ExportNamedDeclaration' || !statement.declaration) continue;
    const decl = statement.declaration;
    const raw = text.slice(statement.start, statement.end);
    if (!/\(\s*\)\s*:\s*boolean\b/.test(raw)) continue;
    let name = null;
    if (decl.type === 'FunctionDeclaration') name = decl.id?.name ?? null;
    if (decl.type === 'VariableDeclaration') {
      name = decl.declarations?.[0]?.id?.name ?? null;
    }
    if (!name) continue;
    out.set(name, stripComments(raw).replace(/\s+/g, ' ').trim());
  }
  return out;
}

function classMemberSignatures(declText, renameFrom, renameTo) {
  let parsed;
  try {
    parsed = parseSync('declaration.ts', declText);
  } catch {
    return null;
  }
  if (parsed.errors?.length > 0 || !parsed.program) return null;
  const statement = parsed.program.body?.[0];
  if (!statement) return null;
  const decl =
    statement.type === 'ExportNamedDeclaration' || statement.type === 'ExportDefaultDeclaration'
      ? statement.declaration
      : statement;
  if (!decl || decl.type !== 'ClassDeclaration') return null;
  const members = new Map();
  for (const member of decl.body?.body ?? []) {
    if (!member || member.start === undefined || member.end === undefined) continue;
    const keyNode = member.key;
    let key = '';
    if (keyNode?.type === 'Identifier') key = keyNode.name;
    else if (keyNode?.type === 'PrivateIdentifier') key = `#${keyNode.name}`;
    else if (keyNode?.type === 'Literal') key = String(keyNode.value);
    else key = String(member.start);
    const kind = member.type === 'MethodDefinition' ? member.kind : member.type;
    const staticPrefix = member.static ? 'static ' : '';
    let normalized = stripComments(declText.slice(member.start, member.end));
    if (renameFrom && renameTo && renameFrom !== renameTo) {
      normalized = normalized.replace(
        new RegExp(`\\b${escapeRegExp(renameFrom)}\\b`, 'g'),
        renameTo,
      );
    }
    normalized = normalized
      .replace(/\b([A-Za-z_$][\w$]*)Bug\b/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();
    members.set(`${staticPrefix}${kind}:${key}`, normalized);
  }
  return members;
}

function differingClassMembers(realText, mutantText, realName, mutantName) {
  const realMembers = classMemberSignatures(realText, realName, realName);
  const mutantMembers = classMemberSignatures(mutantText, mutantName, realName);
  if (!realMembers || !mutantMembers) return null;
  const keys = new Set([...realMembers.keys(), ...mutantMembers.keys()]);
  let differing = 0;
  for (const key of keys) {
    if (realMembers.get(key) !== mutantMembers.get(key)) differing += 1;
  }
  return differing;
}

function harnessItems(file) {
  const text = readSpec(file).text;
  let parsed;
  try {
    parsed = parseSync(file, text);
  } catch {
    return null;
  }
  if (parsed.errors?.length > 0 || !parsed.program) return null;
  const imports = [];
  const statements = [];
  for (const statement of parsed.program.body ?? []) {
    if (statement.type === 'ImportDeclaration') {
      const declKind = statement.importKind === 'type' ? 'type' : 'value';
      for (const spec of statement.specifiers ?? []) {
        const kind = spec.importKind === 'type' ? 'type' : declKind;
        const local = spec.local?.name ?? null;
        if (local) imports.push(`${kind}:${local}`);
      }
      continue;
    }
    if (
      statement.type === 'ExportNamedDeclaration' ||
      statement.type === 'ExportDefaultDeclaration'
    ) {
      if (statement.declaration) {
        const raw = text.slice(statement.start, statement.end);
        if (/\(\s*\)\s*:\s*boolean\b/.test(raw)) continue;
      }
    }
    statements.push(
      stripComments(text.slice(statement.start, statement.end))
        .split(/\r?\n/)
        .map((line) => line.trim().replace(/\s+/g, ' '))
        .filter((line) => line.length > 0)
        .join('\n'),
    );
  }
  imports.sort();
  return { imports, statements };
}

function checkNegativeHarness(file, posFile, errors, display) {
  const neg = harnessItems(file);
  const pos = harnessItems(posFile);
  if (!neg || !pos) {
    fail(errors, display, 'failed to parse negative or positive spec for harness comparison');
    return;
  }
  const posDisplay = relative(REPO_ROOT, posFile);
  if (JSON.stringify(neg.imports) !== JSON.stringify(pos.imports)) {
    fail(
      errors,
      display,
      `negative spec import bindings differ from paired positive spec ${posDisplay}: negative [${neg.imports.join(', ')}] vs positive [${pos.imports.join(', ')}]`,
    );
  }
  if (neg.statements.length !== pos.statements.length) {
    fail(
      errors,
      display,
      `negative spec harness has ${neg.statements.length} top-level statement(s) outside invariants while paired positive ${posDisplay} has ${pos.statements.length}; mirror the positive actions, helpers, and state initializers exactly (only the invariant bodies and imports may differ as required, and invariant bodies must match too)`,
    );
    return;
  }
  for (let i = 0; i < pos.statements.length; i += 1) {
    if (neg.statements[i] !== pos.statements[i]) {
      const snippet = pos.statements[i].split('\n')[0].slice(0, 80);
      fail(
        errors,
        display,
        `negative spec harness statement ${i + 1} differs from paired positive spec ${posDisplay} (${snippet}); mirror the positive actions, helpers, and top-level state initializers exactly so failure is attributed to the mutant`,
      );
      return;
    }
  }
}

function declarationKindText(text) {
  let parsed;
  try {
    parsed = parseSync('declaration.ts', text);
  } catch {
    return null;
  }
  if (parsed.errors?.length > 0 || !parsed.program) return null;
  const statement = parsed.program.body?.[0];
  if (!statement) return null;
  const target =
    statement.type === 'ExportNamedDeclaration' || statement.type === 'ExportDefaultDeclaration'
      ? statement.declaration
      : statement;
  return target?.type ?? null;
}

function checkMutantFidelity(negFile, posFile, errors, display) {
  const posText = readSpec(posFile).text;
  const libFiles = [];
  for (const m of posText.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
    const resolved = resolve(dirname(posFile), m[1]);
    if (resolved.replaceAll('\\', '/').includes('/lib/') && existsSync(resolved))
      libFiles.push(resolved);
  }
  if (libFiles.length === 0) {
    fail(
      errors,
      display,
      'paired positive spec imports no track lib implementation to compare mutants against',
    );
    return;
  }
  const libDeclarations = new Map();
  for (const libFile of libFiles) {
    const libErrorCount = errors.length;
    const declarations = parseTopLevelDeclarations(libFile, errors, relative(REPO_ROOT, libFile));
    if (errors.length !== libErrorCount) continue;
    for (const declaration of declarations) {
      if (!libDeclarations.has(declaration.name)) {
        libDeclarations.set(declaration.name, { ...declaration, file: libFile });
      }
    }
  }

  const negText = readSpec(negFile).text;
  const mutantFiles = [];
  for (const m of negText.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
    const resolved = resolve(dirname(negFile), m[1]);
    if (resolved.replaceAll('\\', '/').includes('/mutants/') && existsSync(resolved)) {
      mutantFiles.push(resolved);
    }
  }
  for (const mutantFile of mutantFiles) {
    const mutantDisplay = relative(REPO_ROOT, mutantFile);
    checkMutantTopLevelStatements(mutantFile, libFiles, libDeclarations, errors, mutantDisplay);
    const declarations = parseTopLevelDeclarations(mutantFile, errors, mutantDisplay);
    const differingDeclarations = [];
    for (const declaration of declarations) {
      const real = resolveLibDeclaration(declaration.name, libDeclarations);
      if (!real) {
        fail(
          errors,
          mutantDisplay,
          `mutant declaration '${declaration.name}' has no matching declaration in the track lib (${libFiles
            .map((f) => relative(REPO_ROOT, f))
            .join(', ')})`,
        );
        continue;
      }
      const realName = real.name;
      const realNorm = normalizeDeclaration(real.text);
      const mutantNorm = normalizeDeclaration(declaration.text, declaration.name, realName);
      if (realNorm === mutantNorm) continue;
      const declKind = declarationKindText(declaration.text);
      if (
        declKind === 'FunctionDeclaration' ||
        declKind === 'VariableDeclaration' ||
        declKind === 'ClassDeclaration' ||
        declKind === 'TSEnumDeclaration'
      ) {
        differingDeclarations.push(declaration.name);
      }
      const diff = diffLines(realNorm, mutantNorm);
      const realLines = realNorm.split('\n').length;
      const mutantLines = mutantNorm.split('\n').length;
      const tooLarge =
        diff.changed > MAX_MUTANT_CHANGED_LINES ||
        diff.hunks > MAX_MUTANT_HUNKS ||
        (realLines >= 20 && mutantLines < Math.ceil(realLines * 0.65));
      if (tooLarge) {
        fail(
          errors,
          mutantDisplay,
          `mutant declaration '${declaration.name}' drifts from ${relative(REPO_ROOT, real.file)} '${realName}' by ${diff.changed} changed line(s) across ${diff.hunks} hunk(s) (${mutantLines}/${realLines} lines; budget: ${MAX_MUTANT_CHANGED_LINES} lines, ${MAX_MUTANT_HUNKS} hunks, no body replacement); copy the real declaration and seed only the bug`,
        );
      }
      const differingMembers = differingClassMembers(
        real.text,
        declaration.text,
        realName,
        declaration.name,
      );
      if (differingMembers !== null && differingMembers > 1) {
        fail(
          errors,
          mutantDisplay,
          `mutant class '${declaration.name}' changes ${differingMembers} separate members of ${relative(REPO_ROOT, real.file)} '${realName}'; seed exactly one member/hunk so a second semantic change cannot hide in the fidelity budget`,
        );
      }
      if (
        (declKind === 'FunctionDeclaration' || declKind === 'VariableDeclaration') &&
        diff.hunks > 1
      ) {
        fail(
          errors,
          mutantDisplay,
          `mutant ${declKind === 'FunctionDeclaration' ? 'function' : 'variable declaration'} '${declaration.name}' changes ${diff.hunks} separate hunks of ${relative(REPO_ROOT, real.file)} '${realName}'; seed exactly one hunk so a second semantic change cannot hide in the fidelity budget`,
        );
      }
    }
    if (differingDeclarations.length > 1) {
      fail(
        errors,
        mutantDisplay,
        `mutant seeds changes in ${differingDeclarations.length} separate top-level declarations (${differingDeclarations.join(', ')}); a faithful copy may differ from the track lib by only one seeded declaration/bug`,
      );
    }
  }
}

function suffixPattern() {
  return '-(violates-invariant|violates-liveness|throws|deadlocks)';
}

function pairPositiveSpec(negFile, invariantNames, errors, display) {
  const specDir = dirname(dirname(negFile));
  const negatives = new Set(invariantNames);
  const candidates = [];
  let entries;
  try {
    entries = readdirSync(specDir, { withFileTypes: true });
  } catch {
    entries = [];
  }
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.tla.ts')) continue;
    const candidateFile = join(specDir, entry.name);
    const names = booleanInvariantNames(candidateFile);
    if (names.size === 0) continue;
    let containsAll = true;
    for (const name of negatives) {
      if (!names.has(name)) {
        containsAll = false;
        break;
      }
    }
    if (containsAll) candidates.push({ file: candidateFile, name: entry.name });
  }
  if (candidates.length === 0) {
    fail(
      errors,
      display,
      `cannot pair negative spec with a positive spec in ${relative(REPO_ROOT, specDir)} that declares its invariant(s): ${[...negatives].join(', ')}`,
    );
    return null;
  }
  if (candidates.length === 1) return candidates[0].file;
  const base = basename(negFile).replace(new RegExp(`${suffixPattern()}[.]tla[.]ts$`), '');
  const exact = candidates.find((c) => c.name === `${base}.tla.ts`);
  if (exact) return exact.file;
  const num = base.match(/^([0-9]+[a-z]?)/)?.[1] ?? '';
  const rest = base.slice(num.length).replace(/^-/, '');
  let best = candidates[0];
  let bestScore = -1;
  for (const candidate of candidates) {
    const stem = candidate.name.slice(0, -'.tla.ts'.length);
    const candidateRest = stem.slice(num.length).replace(/^-/, '');
    let lcp = 0;
    while (lcp < rest.length && lcp < candidateRest.length && rest[lcp] === candidateRest[lcp])
      lcp += 1;
    while (lcp > 0 && rest[lcp - 1] === '-') lcp -= 1;
    const score = lcp + (stem.startsWith(num) ? 0.5 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = candidate;
    }
  }
  return best.file;
}

function checkNegativeInvariants(file, errors, display) {
  const invariants = collectInvariants(file, errors, display);
  if (invariants.length === 0) {
    fail(
      errors,
      display,
      'negative spec declares no exported invariant annotated `(): boolean`; reuse the paired positive invariant and its module anchor',
    );
    return null;
  }
  const posFile = pairPositiveSpec(
    file,
    invariants.map((invariant) => invariant.name),
    errors,
    display,
  );
  if (!posFile) return null;
  const posDisplay = relative(REPO_ROOT, posFile);
  const posInvariants = collectInvariants(posFile, [], posDisplay);
  const posByName = new Map();
  for (const invariant of posInvariants) {
    if (!posByName.has(invariant.name)) posByName.set(invariant.name, invariant);
  }
  for (const invariant of invariants) {
    const posInvariant = posByName.get(invariant.name);
    if (!posInvariant) {
      fail(
        errors,
        display,
        `negative invariant '${invariant.name}' is not declared by the paired positive spec ${relative(REPO_ROOT, posFile)}`,
      );
      continue;
    }
    if (
      posInvariant.anchorKey &&
      invariant.anchorKey &&
      invariant.anchorKey !== posInvariant.anchorKey
    ) {
      fail(
        errors,
        display,
        `negative invariant '${invariant.name}' anchors ${invariant.anchor} but the positive spec anchors ${posInvariant.anchor}`,
      );
    }
  }
  const negBodies = invariantSignatureMap(file);
  const posBodies = invariantSignatureMap(posFile);
  for (const invariant of invariants) {
    const negBody = negBodies.get(invariant.name);
    const posBody = posBodies.get(invariant.name);
    if (negBody !== undefined && posBody !== undefined && negBody !== posBody) {
      fail(
        errors,
        display,
        `negative invariant '${invariant.name}' body differs from paired positive spec ${relative(REPO_ROOT, posFile)}; copy the positive invariant body unchanged so failure is attributed to the mutant`,
      );
    }
  }
  checkNegativeHarness(file, posFile, errors, display);
  return posFile;
}

function expectedNegativeCode(name) {
  for (const [suffix, code] of NEGATIVE_SUFFIXES) {
    if (name.endsWith(`${suffix}.tla.ts`)) return code;
  }
  return null;
}

function checkNegative(file, expected, errors) {
  const display = relative(REPO_ROOT, file);
  checkBounds(file, errors, display);
  checkBoundsDirectives(file, errors, display);
  checkImports(file, errors, display, { negative: true });
  const posFile = checkNegativeInvariants(file, errors, display);
  if (posFile) checkMutantFidelity(file, posFile, errors, display);
  const run = runs.get(file);
  if (run.error) {
    fail(errors, display, run.error);
    return;
  }
  checkWarnings(run.output, errors, display);
  if (run.status !== expected) {
    fail(errors, display, `expected seeded-failure exit ${expected}, got ${run.status}`);
  }
}

function collectSpecFiles(dir) {
  const positive = [];
  const negative = [];
  const unexpected = [];
  const walk = (current) => {
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const full = join(current, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '.git') continue;
        walk(full);
        continue;
      }
      if (!entry.name.endsWith('.tla.ts')) continue;
      const rel = relative(dir, full).replaceAll('\\', '/');
      const parts = rel.split('/');
      if (parts.some((part) => part.startsWith('.')) || parts.includes('mutants')) {
        unexpected.push(full);
        continue;
      }
      const negativeIndex = parts.indexOf('negative');
      if (negativeIndex !== -1) {
        negative.push(full);
      } else {
        positive.push(full);
      }
    }
  };
  walk(dir);
  positive.sort();
  negative.sort();
  unexpected.sort();
  return { positive, negative, unexpected };
}

function checkSpecDir(dir, errors) {
  const { positive, negative, unexpected } = collectSpecFiles(dir);

  const displayDir = relative(REPO_ROOT, dir);
  for (const file of unexpected) {
    fail(
      errors,
      relative(REPO_ROOT, file),
      'unexpected *.tla.ts under a dot-directory or mutants/ directory; move specs to the top level or negative/ as plain seeds',
    );
  }
  if (positive.length === 0) fail(errors, displayDir, 'no positive *.tla.ts specs found');
  if (negative.length === 0) fail(errors, displayDir, 'no seeded-failure spec found in negative/');

  let totalInvariants = 0;
  for (const file of positive) {
    const { lines } = readSpec(file);
    totalInvariants += lines.filter(
      (line) =>
        /^export\s+(?:const|function)\s+[A-Za-z_$][\w$]*/.test(line) &&
        /\(\s*\)\s*:\s*boolean\b/.test(line),
    ).length;
    checkPositive(file, errors);
  }
  if (totalInvariants > negative.length) {
    fail(
      errors,
      displayDir,
      `found ${totalInvariants} modeled invariant(s) but only ${negative.length} seeded-failure negative spec(s); every invariant needs at least one negative spec`,
    );
  }
  for (const file of negative) {
    const name = basename(file);
    const expected = expectedNegativeCode(name);
    if (expected === null) {
      fail(
        errors,
        relative(REPO_ROOT, file),
        'negative spec name must end with -violates-invariant, -violates-liveness, -throws, or -deadlocks',
      );
      continue;
    }
    checkNegative(file, expected, errors);
  }
  return { positive: positive.length, negative: negative.length };
}

async function main() {
  const args = process.argv.slice(2);
  const timeoutFlag = args.findIndex((arg) => arg === '--timeout');
  let timeoutMs = DEFAULT_TIMEOUT_MS;
  if (timeoutFlag !== -1) {
    timeoutMs = Number(args[timeoutFlag + 1]) * 1000;
    args.splice(timeoutFlag, 2);
  }

  const noCacheIndex = args.indexOf('--no-cache');
  if (noCacheIndex !== -1) args.splice(noCacheIndex, 1);

  let dirs = [];
  let allowEmpty = false;
  const allowEmptyIndex = args.indexOf('--allow-empty');
  if (allowEmptyIndex !== -1) {
    allowEmpty = true;
    args.splice(allowEmptyIndex, 1);
  }
  if (args[0] === '--repo') {
    const root = args[1] ? resolve(args[1]) : REPO_ROOT;
    dirs = discoverSpecDirs(root);
    if (dirs.length === 0) {
      if (!allowEmpty) {
        console.error(
          `tla-check: no spec directories discovered under ${relative(REPO_ROOT, root) || '.'}; pass --allow-empty to permit an empty run`,
        );
        process.exit(1);
      }
      console.log('tla-check: 0 spec director(ies), 0 issue(s)');
      return;
    }
  } else {
    if (args.length === 0) {
      console.error(
        'usage: node tools/tla-check/run.mjs [--no-cache] [--timeout <s>] <examples/tla dir>... | --repo [root]',
      );
      process.exit(2);
    }
    dirs = args.map((arg) => resolve(arg));
  }

  const present = dirs.filter((dir) => existsSync(dir) && statSync(dir).isDirectory());
  const useCache = noCacheIndex === -1;
  const { ran, unchanged } = await runModels(present, { timeoutMs, useCache });
  console.log(`tla-check: ${ran} model(s) ran, ${unchanged} unchanged since their last run`);

  const errors = [];
  let positiveTotal = 0;
  let negativeTotal = 0;
  for (const dir of dirs) {
    if (!existsSync(dir) || !statSync(dir).isDirectory()) {
      fail(errors, relative(REPO_ROOT, dir), 'spec directory does not exist');
      continue;
    }
    const counts = checkSpecDir(dir, errors);
    positiveTotal += counts.positive;
    negativeTotal += counts.negative;
  }

  if (errors.length > 0) {
    for (const error of errors) console.error(`tla-check: ${error}`);
    console.error(
      `tla-check: ${positiveTotal} positive spec(s), ${negativeTotal} negative spec(s), ${errors.length} issue(s)`,
    );
    process.exit(1);
  }
  console.log(
    `tla-check: ${positiveTotal} positive spec(s), ${negativeTotal} negative spec(s), 0 issue(s)`,
  );
}

await main();
