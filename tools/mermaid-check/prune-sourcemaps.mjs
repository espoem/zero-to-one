// Removes dependency source maps that are never loaded by mermaid-check.
// Runs as a postinstall hook so a fresh `npm ci` does not keep ~160 MB of .map files.
import { readdirSync, statSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), 'node_modules');
let removed = 0;
let bytes = 0;

function walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory() && !entry.isSymbolicLink()) {
      walk(path);
    } else if (entry.isFile() && entry.name.endsWith('.map')) {
      const size = statSync(path).size;
      unlinkSync(path);
      removed += 1;
      bytes += size;
    }
  }
}

try {
  walk(root);
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

console.log(`mermaid-check: pruned ${removed} source map(s), ${(bytes / 1024).toFixed(1)} KB`);
