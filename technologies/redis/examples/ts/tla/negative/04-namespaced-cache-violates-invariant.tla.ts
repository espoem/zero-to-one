// Seeded-bug spec: the mutant namespace bump does not increment, so bumpInvalidatesPriorGeneration must fail (exit 12).
// Bounds: one namespace 'ns', one key 'a', at most 4 actions per run. Unmodeled: multiple namespaces/keys, Redis INCR expiry, and old-generation memory reclamation.
// Implementation: technologies/redis/examples/ts/lib/cachepatterns.ts (NamespacedCache).
import { NamespacedCache } from './mutants/04-namespaced-bug.ts';

let cache = new NamespacedCache();
let steps = 0;
let bumped = false;
let readOldAfterBump = false;

export const setA = () => {
  if (steps >= 4) return;
  cache.set('ns', 'a', bumped ? 'new' : 'old');
  steps += 1;
};

export const bumpNamespace = () => {
  if (steps >= 4) return;
  cache.bump('ns');
  bumped = true;
  steps += 1;
};

export const readA = () => {
  if (steps >= 4) return;
  const v = cache.get('ns', 'a');
  if (bumped && v === 'old') readOldAfterBump = true;
  steps += 1;
};

// Invariant: [Module 04 §3](../../../../modules/04-caching-patterns.md#3-stampede-protection-in-redis) — bumping a namespace generation immediately makes every previously written key in that namespace unreachable through the normal lookup path.
export const bumpInvalidatesPriorGeneration = (): boolean => !readOldAfterBump;
