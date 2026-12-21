// Seeded-bug negative spec: imports a faithful mutant copy from negative/mutants/.
// Bounds: capacity 2, refill 2000 tokens/second (2 per ms), one key 'a', virtual clock advances
// by 0..2 ms per action, at most 4 takes and 3 advances.
// Unmodeled: multiple keys, real wall clock, per-key map eviction, and the Fastify hook wiring.
// Implementation: technologies/nodejs/examples/lib/08-resilience.ts (TokenBucket).
import { TokenBucket } from './mutants/08-token-bucket-bug.ts';

let clock = { value: 0 };
let bucket = new TokenBucket(2, 2000, () => clock.value);
let takes = 0;
let advances = 0;

export const advance = (seconds: 0 | 1 | 2) => {
  if (advances >= 3) return;
  advances += 1;
  clock.value += seconds;
};

export const take = () => {
  if (takes >= 4) return;
  takes += 1;
  bucket.take('a');
};

// Invariant: [Module 08 §5.2](../../../modules/08-building-services.md#52-rate-limiting) — for every key, 0 <= tokens <= capacity after every refill and take.
export const tokensStayWithinCapacity = (): boolean => {
  const tokens = bucket.tokensFor('a');
  return tokens >= 0 && tokens <= 2;
};
