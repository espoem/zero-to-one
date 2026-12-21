#!/usr/bin/env node
// Deterministic TypeScript 7 launcher for every track.
//
// Resolves the caller's track-pinned `"npm:typescript"` install through mise and
// spawns its Node launcher directly. Walking PATH instead would pick the root
// `.bin/tsc` shim contributed transitively by the `tla` package (TypeScript 6).
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

function findTrackRoot(start) {
  let dir = path.resolve(start);
  while (true) {
    if (existsSync(path.join(dir, '.mise.toml'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error(`No .mise.toml found above ${start}`);
    dir = parent;
  }
}

const trackRoot = findTrackRoot(process.env.ZTO_TSC_TRACK ?? process.cwd());
const miseToml = readFileSync(path.join(trackRoot, '.mise.toml'), 'utf8');
const pin = miseToml.match(/^\s*"npm:typescript"\s*=\s*"([^"]+)"/m)?.[1];
if (!pin) throw new Error(`${trackRoot}/.mise.toml has no "npm:typescript" pin`);
const installDir = execFileSync('mise', ['-C', trackRoot, 'where', `npm:typescript@${pin}`], {
  encoding: 'utf8',
}).trim();
const tsc = path.join(installDir, 'node_modules', 'typescript', 'bin', 'tsc');
const result = spawnSync(process.execPath, [tsc, ...process.argv.slice(2)], {
  stdio: 'inherit',
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
