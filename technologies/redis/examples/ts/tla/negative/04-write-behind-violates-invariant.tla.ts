// Seeded-bug spec: the mutant write-behind does not clear its buffer on flush, so flushesDrainBufferAndAckMatches must fail (exit 12).
// Bounds: 3 keys {a,b,c}, buffer capacity 3, at most 4 actions per run. Unmodeled: concurrent flushes, real database acknowledgments, retries, and TTLs.
// Implementation: technologies/redis/examples/ts/lib/cachepatterns.ts (WriteBehind).
import { WriteBehind } from './mutants/04-writebehind-bug.ts';

let w = new WriteBehind<number>(3);
let steps = 0;
let writes = 0;
let flushedTwiceWithoutWrite = false;
let justFlushed = false;
let acknowledgedMismatch = false;
let unflushed: string[] = [];
let wrongLoss = false;

const observe = (): void => {
  if (w.acknowledged !== writes) acknowledgedMismatch = true;
};

export const writeA = () => {
  if (steps >= 4) return;
  writes += 1;
  w.write('a', writes);
  if (!unflushed.includes('a')) unflushed = [...unflushed, 'a'];
  justFlushed = false;
  observe();
  steps += 1;
};

export const writeB = () => {
  if (steps >= 4) return;
  writes += 1;
  w.write('b', writes);
  if (!unflushed.includes('b')) unflushed = [...unflushed, 'b'];
  justFlushed = false;
  observe();
  steps += 1;
};

export const writeC = () => {
  if (steps >= 4) return;
  writes += 1;
  w.write('c', writes);
  if (!unflushed.includes('c')) unflushed = [...unflushed, 'c'];
  justFlushed = false;
  observe();
  steps += 1;
};

export const flush = () => {
  if (steps >= 4) return;
  const added = w.flush();
  unflushed = [];
  if (justFlushed && added > 0) flushedTwiceWithoutWrite = true;
  justFlushed = true;
  observe();
  steps += 1;
};

export const crash = () => {
  if (steps >= 4) return;
  if (w.crash().join() !== unflushed.join()) wrongLoss = true;
  unflushed = [];
  justFlushed = true;
  steps += 1;
};

// Invariant: [Module 04 §3](../../../../modules/04-caching-patterns.md#3-stampede-protection-in-redis) — a crash loses exactly the acknowledged writes that were not flushed, and it reports each of them.
export const crashReportsEachLostKey = (): boolean => !wrongLoss;

// Invariant: [Module 04 §3](../../../../modules/04-caching-patterns.md#3-stampede-protection-in-redis) — a successful flush drains the write-behind buffer, so an immediate second flush writes nothing, and acknowledged writes match the total number of writes.
export const flushesDrainBufferAndAckMatches = (): boolean =>
  !flushedTwiceWithoutWrite && !acknowledgedMismatch;
