/**
 * Test helper: run the track's mise-pinned TypeScript 7 compiler against a fixture
 * project and capture its diagnostics.
 *
 * `mise where` resolves the shared `npm:typescript` install directly, so ancestor
 * `node_modules/.bin` shims (root `tla` contributes TypeScript 6) cannot shadow it.
 * TypeScript 7 ships a native (Go) binary behind a small Node launcher
 * (`typescript/bin/tsc`), so we spawn that launcher with the current Node binary.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const trackRoot = path.resolve(import.meta.dirname, '../..');
const miseToml = readFileSync(path.join(trackRoot, '.mise.toml'), 'utf8');
const pin = miseToml.match(/^\s*"npm:typescript"\s*=\s*"([^"]+)"/m)?.[1];
if (!pin) throw new Error(`${trackRoot}/.mise.toml has no "npm:typescript" pin`);
const installDir = execFileSync('mise', ['-C', trackRoot, 'where', `npm:typescript@${pin}`], {
  encoding: 'utf8',
}).trim();
export const TS_PACKAGE_DIR = path.join(installDir, 'node_modules', 'typescript');
export const TSC_BIN = path.join(TS_PACKAGE_DIR, 'bin', 'tsc');

export interface TscResult {
  readonly status: number | null;
  readonly output: string;
  /** Diagnostic codes in order of appearance, e.g. ["TS2591", "TS2882"]. */
  readonly codes: readonly string[];
}

export function runTsc(args: readonly string[], cwd: string): TscResult {
  const result = spawnSync(process.execPath, [TSC_BIN, ...args], {
    cwd,
    encoding: 'utf8',
  });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
  const codes = [...output.matchAll(/error (TS\d+)/g)].map((m) => m[1] ?? '');
  return { status: result.status, output, codes };
}

export function fixture(metaUrl: string, ...segments: string[]): string {
  return path.join(path.dirname(new URL(metaUrl).pathname), 'fixtures', ...segments);
}
