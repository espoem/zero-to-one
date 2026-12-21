// Seeded-bug spec: mutant skips the multiple-write-index check, violating singleWriteIndexPerAlias (exit 12).
// Bounds: 2 indices ('a', 'b'), at most 4 seeded alias-update transitions (seed, failedUpdate, swap, addSecondWrite), alias names 'seed' and 'products'. Unmodeled: filters and routing on alias entries, index deletion via remove_index, concurrent alias updates, and partial write failures inside the cluster state.
// Implementation: technologies/elasticsearch/examples/lib/lifecycle.ts (AliasRegistry).
import { AliasRegistryWriteIndexBug as AliasRegistry } from './mutants/08-aliases-write-index-bug.ts';

let registry = new AliasRegistry();
registry.indices = new Set(['a', 'b']);
let steps = 0;
let seeded = false;
let atomicOk = true;

const seedActions = [
  { add: { index: 'a', alias: 'seed' } },
  { add: { index: 'b', alias: 'seed', is_write_index: true } },
];

export const seed = () => {
  if (seeded || steps >= 4) return;
  registry.update(seedActions);
  seeded = true;
  steps += 1;
};

export const failedUpdate = () => {
  if (!seeded || steps >= 4) return;
  const before = registry.resolveRead('seed').slice();
  try {
    registry.update([
      { remove: { index: 'a', alias: 'seed' } },
      { remove: { index: 'ghost', alias: 'seed' } },
    ]);
  } catch {
    // expected aliases_not_found_exception on 'ghost'
  }
  const after = registry.resolveRead('seed');
  if (after.length !== before.length) atomicOk = false;
  for (let i = 0; i < before.length; i += 1) {
    if (after[i] !== before[i]) atomicOk = false;
  }
  steps += 1;
};

export const swapWriteIndex = () => {
  if (!seeded || steps >= 4) return;
  registry.update([
    { remove: { index: 'b', alias: 'seed' } },
    { add: { index: 'b', alias: 'seed', is_write_index: true } },
  ]);
  steps += 1;
};

export const addSecondWrite = () => {
  if (!seeded || steps >= 4) return;
  try {
    registry.update([
      { add: { index: 'a', alias: 'seed', is_write_index: false } },
      { add: { index: 'b', alias: 'seed', is_write_index: true } },
      { add: { index: 'a', alias: 'seed', is_write_index: true } },
    ]);
  } catch {
    // a valid implementation rejects the second write index
  }
  steps += 1;
};

// Invariant: [Module 08 §3.3](../../../modules/08-ingest-pipelines-and-data-lifecycle.md#33-zero-downtime-mapping-changes-with-aliases)
// Every alias has at most one entry marked as its write index.
export const singleWriteIndexPerAlias = (): boolean => {
  for (const entries of registry.aliases.values()) {
    let writes = 0;
    for (const entry of entries) if (entry.is_write_index) writes += 1;
    if (writes > 1) return false;
  }
  return true;
};

// Invariant: [Module 08 §3.3](../../../modules/08-ingest-pipelines-and-data-lifecycle.md#33-zero-downtime-mapping-changes-with-aliases)
// A failing _aliases action list leaves the alias membership unchanged.
export const failedUpdateIsAtomic = (): boolean => {
  if (!seeded) return true;
  return atomicOk && registry.resolveRead('seed').includes('a');
};
