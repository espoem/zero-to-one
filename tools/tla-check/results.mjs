// Results of earlier model runs, so that only models with changed inputs run again.
//
// A run is decided by the spec, every file it imports, the options, tla with its TypeScript
// (root package-lock.json) and Node. The key is the hash of all of them.

import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { parseSync } from 'oxc-parser';

/** Returns the spec and all files it imports, or null when the imports do not name every input. */
export function inputFiles(spec) {
  const files = new Set();
  const pending = [spec];
  while (pending.length > 0) {
    const file = pending.pop();
    if (files.has(file)) continue;
    if (!existsSync(file)) return null;
    files.add(file);
    const { module, errors } = parseSync(file, readFileSync(file, 'utf8'));
    if (errors.length > 0 || module.dynamicImports.length > 0) return null;
    const requests = [
      ...module.staticImports.map((entry) => entry.moduleRequest.value),
      ...module.staticExports.flatMap(({ entries }) =>
        entries.flatMap(({ moduleRequest }) => moduleRequest?.value ?? []),
      ),
    ];
    for (const request of requests) {
      if (!request.startsWith('.')) return null;
      pending.push(resolve(dirname(file), request));
    }
  }
  return [...files].sort();
}

/** Returns the key of a run, or null when the model must run every time. */
export function resultKey(spec, { root, args, tools }) {
  const files = inputFiles(spec);
  if (!files) return null;
  const hash = createHash('sha256').update(JSON.stringify([relative(root, spec), args, tools]));
  for (const file of files) {
    const content = readFileSync(file);
    hash.update(`\0${relative(root, file)}\0${content.length}\0`).update(content);
  }
  return hash.digest('hex');
}

export function readResult(dir, key) {
  try {
    return JSON.parse(readFileSync(join(dir, `${key}.json`), 'utf8'));
  } catch {
    return null; // Missing or damaged: the model runs again.
  }
}

export function writeResult(dir, key, result) {
  mkdirSync(dir, { recursive: true });
  const temporary = join(dir, `${randomUUID()}.tmp`);
  writeFileSync(temporary, JSON.stringify(result));
  renameSync(temporary, join(dir, `${key}.json`));
}
