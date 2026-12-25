#!/usr/bin/env node
// Validates every ```mermaid fenced block in Markdown files under the given roots.
// Each diagram must parse with both Mermaid 11 and Mermaid 12 so it renders on GitHub
// regardless of which major GitHub currently ships. Exit code 1 on any failure.
// Diagrams that passed before with the same package-lock.json are not parsed again.
// `--no-cache` parses all of them.
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises';
import { statSync } from 'node:fs';
import { join, relative } from 'node:path';

const sha256 = (text) => createHash('sha256').update(text).digest('hex');

let engines;
async function loadEngines() {
  const { JSDOM } = await import('jsdom');
  const dom = new JSDOM('<!doctype html><html><body></body></html>');
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  const loaded = [];
  for (const [name, spec] of [
    ['mermaid@12', 'mermaid'],
    ['mermaid@11', 'mermaid11'],
  ]) {
    const { default: m } = await import(spec);
    m.initialize({ startOnLoad: false, securityLevel: 'strict' });
    loaded.push([name, m]);
  }
  return loaded;
}

const lock = await readFile(join(import.meta.dirname, 'package-lock.json'), 'utf8');
const cacheDir = join(import.meta.dirname, 'node_modules/.cache/mermaid-check');
const cacheFile = join(cacheDir, `${sha256(lock)}.json`);

async function readPassed() {
  try {
    return new Set(JSON.parse(await readFile(cacheFile, 'utf8')));
  } catch {
    return new Set(); // Missing or damaged: all diagrams are parsed.
  }
}

const SKIP = new Set([
  'node_modules',
  '.git',
  'styled-system',
  'dist',
  'build',
  '.mise',
  '.venv',
  '.pytest_cache',
  '.mypy_cache',
  '.ruff_cache',
]);
async function* walk(dir) {
  try {
    if (!statSync(dir).isDirectory()) {
      if (dir.endsWith('.md')) yield dir;
      return;
    }
  } catch {
    return;
  }
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p);
    else if (e.name.endsWith('.md')) yield p;
  }
}

const args = process.argv.slice(2);
const useCache = !args.includes('--no-cache');
const roots = args.filter((arg) => arg !== '--no-cache');
const passed = useCache ? await readPassed() : new Set();
const known = passed.size;
if (roots.length === 0) roots.push('.');
const cwd = process.cwd();
let total = 0,
  failed = 0;
for (const root of roots) {
  for await (const file of walk(root)) {
    const lines = (await readFile(file, 'utf8')).split('\n');
    for (let i = 0; i < lines.length; i++) {
      const open = lines[i].match(/^(\s*)(`{3,}|~{3,})\s*mermaid\s*$/);
      if (!open) continue;
      const fence = open[2];
      const start = i + 1;
      const body = [];
      for (i = i + 1; i < lines.length && !lines[i].trimStart().startsWith(fence); i++)
        body.push(lines[i]);
      const src = body.join('\n');
      total++;
      const key = sha256(src);
      if (passed.has(key)) continue;
      engines ??= await loadEngines();
      let valid = true;
      for (const [name, m] of engines) {
        try {
          await m.parse(src);
        } catch (err) {
          failed++;
          valid = false;
          const msg = String(err?.message ?? err)
            .split('\n')
            .slice(0, 3)
            .join(' | ');
          console.log(`FAIL ${relative(cwd, file)}:${start} [${name}] ${msg}`);
          break;
        }
      }
      if (valid) passed.add(key);
    }
  }
}
if (passed.size > known) {
  await mkdir(cacheDir, { recursive: true });
  const temporary = `${cacheFile}.${process.pid}.tmp`;
  await writeFile(temporary, JSON.stringify([...passed]));
  await rename(temporary, cacheFile);
}
console.log(`mermaid-check: ${total} diagram(s), ${failed} failing`);
process.exit(failed ? 1 : 0);
