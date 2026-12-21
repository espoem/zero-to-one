// Seeded-bug spec: fencedWrite accepts stale tokens, so fencingTokensMonotonic must fail (exit 12).
// Bounds: clients c1|c2, lock TTL 1000 ms, clock advance 1000 ms, key 'k', values v1|v2, tokens 0|1|2|3, at most 4 steps.
// Unmodeled: multiple keys, unfenced writes (documented anti-pattern), clock rollback, and network partitions across lock nodes.
// Implementation: architecture/system-design/examples/lib/system-design-models.ts (FakeClock, DistributedLockWithFencing, FencedStorage).
import {
  DistributedLockWithFencing,
  FakeClock,
  FencedStorage,
} from './mutants/fencing-lock-bug.ts';

let clock = new FakeClock(0);
let lock = new DistributedLockWithFencing(clock);
let storage = new FencedStorage<string>();
let steps = 0;
let highestIssuedToken = 0;
let highestWrittenToken = 0;
let lastWrittenValue: 'none' | 'v1' | 'v2' = 'none';
let lockExpiresAt = 0;
let modelNow = 0;
let violation = false;

export const acquire = (client: 'c1' | 'c2') => {
  if (steps >= 4) return;
  const res = lock.acquire(client, 1000);
  if (res.acquired) {
    if (modelNow < lockExpiresAt) violation = true;
    if (res.token <= highestIssuedToken) violation = true;
    highestIssuedToken = res.token;
    lockExpiresAt = modelNow + 1000;
  } else {
    if (modelNow >= lockExpiresAt) violation = true;
  }
  steps += 1;
};

export const advanceClock = () => {
  if (steps >= 4) return;
  clock.advance(1000);
  modelNow += 1000;
  steps += 1;
};

export const write = (token: 0 | 1 | 2 | 3, value: 'v1' | 'v2') => {
  if (steps >= 4) return;
  const before = storage.read('k');
  let threw = false;
  try {
    storage.fencedWrite('k', value, token);
  } catch {
    threw = true;
    if (token >= highestWrittenToken) violation = true;
    if (storage.read('k') !== before) violation = true;
  }
  if (!threw) {
    if (token < highestWrittenToken) violation = true;
    highestWrittenToken = token;
    lastWrittenValue = value;
  }
  steps += 1;
};

// Invariant: [Module 10 §1.5](../../../modules/10-contention-inventory-and-financial-correctness.md#15-distributed-locks-and-the-fencing-token-proof)
// Fencing tokens strictly increase on acquisition, active leases block new acquirers, and
// fencedWrite rejects every token below highestWrittenToken without mutating stored state.
export const fencingTokensMonotonic = (): boolean => {
  if (violation) return false;
  const cur = storage.read('k');
  if (lastWrittenValue === 'none') return cur === undefined;
  return cur === lastWrittenValue;
};
