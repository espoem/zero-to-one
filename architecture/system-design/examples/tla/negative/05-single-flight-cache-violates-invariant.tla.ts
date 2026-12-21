// Seeded-bug spec: getOrLoad skips inFlight coalescing, so singleFlightCoalesces must fail (exit 12).
// Bounds: one key 'k', values v1|v2, loader outcome succeed|fail, two concurrent callers per wave, at most 2 waves.
// Unmodeled: multiple distinct keys, arbitrary N>2 caller interleavings across event-loop ticks, cancellation, and cache eviction.
// Implementation: architecture/system-design/examples/lib/system-design-models.ts (SingleFlightCache).
import { SingleFlightCache } from './mutants/single-flight-cache-bug.ts';

let cache = new SingleFlightCache<string>();
let waves = 0;
let loaderCalls = 0;
let cached = false;
let cachedValue: 'none' | 'v1' | 'v2' = 'none';
let violation = false;

export const runWave = async (outcome: 'succeed' | 'fail', value: 'v1' | 'v2') => {
  if (waves >= 2) return;
  const callsBefore = loaderCalls;
  const gate: { release?: () => void; failLoad?: () => void } = {};

  const p1 = cache.getOrLoad(
    'k',
    () =>
      new Promise<string>((resolve, reject) => {
        loaderCalls += 1;
        gate.release = () => resolve(value);
        gate.failLoad = () => reject(new Error('loader failed'));
      }),
  );
  const p2 = cache.getOrLoad('k', async () => {
    loaderCalls += 1;
    return value;
  });

  if (outcome === 'succeed') {
    if (gate.release) gate.release();
    const r1 = await p1;
    const r2 = await p2;
    if (r1 !== r2) violation = true;
    if (cached) {
      if (loaderCalls !== callsBefore) violation = true;
      if (r1 !== cachedValue) violation = true;
    } else {
      if (loaderCalls !== callsBefore + 1) violation = true;
      if (r1 !== value) violation = true;
      cached = true;
      cachedValue = value;
    }
  } else {
    if (gate.failLoad) gate.failLoad();
    let failed1 = false;
    let failed2 = false;
    try {
      const r1 = await p1;
      if (!cached || r1 !== cachedValue) violation = true;
    } catch {
      failed1 = true;
    }
    try {
      const r2 = await p2;
      if (!cached || r2 !== cachedValue) violation = true;
    } catch {
      failed2 = true;
    }
    if (cached) {
      if (failed1 || failed2) violation = true;
      if (loaderCalls !== callsBefore) violation = true;
    } else {
      if (!failed1 || !failed2) violation = true;
      if (loaderCalls !== callsBefore + 1) violation = true;
    }
  }
  waves += 1;
};

// Invariant: [Module 05 §3.1](../../../modules/05-caching-strategies-and-invalidation.md#31-cache-stampede--thundering-herd)
// Concurrent misses coalesce to a single loader call, failures clear in-flight state without
// caching, and subsequent waves after a successful load never call the loader again.
export const singleFlightCoalesces = (): boolean => {
  if (violation) return false;
  if (loaderCalls < 0 || loaderCalls > waves) return false;
  return cached ? cachedValue !== 'none' : cachedValue === 'none';
};
