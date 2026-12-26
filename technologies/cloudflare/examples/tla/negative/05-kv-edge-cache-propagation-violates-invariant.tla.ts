// Seeded-bug spec: mutant makes propagateInvalidation a no-op, so propagationInvalidatesStaleCaches fails after a write and invalidation (exit 12).
// Bounds: two PoPs (PRG, FRA), one key, values 'a'|'b', cache TTL 1, clock 0..3, at most 5 actions.
// Unmodeled: network propagation delay above the TTL, real wall-clock defaults, list pagination, metadata size limits, and concurrent writers.
// Implementation: technologies/cloudflare/examples/lib/edge-models.ts (CentralKVStore, EdgePoPKVStore).
import { CentralKVStore } from './mutants/05-kv-propagation-bug.ts';

let central = new CentralKVStore<string>();
let prg = central.createPoP('PRG', 1);
let fra = central.createPoP('FRA', 1);
let latest = 'unset';
let clock = 0;
let steps = 0;
let expiryViolation = false;
let propagationViolation = false;
let checkExpiry = false;
let checkPropagation = false;

export const write = (value: 'a' | 'b') => {
  if (steps >= 5) return;
  central.put('k', value);
  latest = value;
  steps += 1;
};

export const remove = () => {
  if (steps >= 5) return;
  central.delete('k');
  latest = 'unset';
  steps += 1;
};

export const readPrg = async () => {
  if (steps >= 5) return;
  const result = await prg.get('k', clock);
  const expected = latest === 'unset' ? null : latest;
  if (checkExpiry && result.value !== expected) expiryViolation = true;
  if (checkPropagation && result.value !== expected) propagationViolation = true;
  checkExpiry = false;
  checkPropagation = false;
  steps += 1;
};

export const readFra = async () => {
  if (steps >= 5) return;
  const result = await fra.get('k', clock);
  const expected = latest === 'unset' ? null : latest;
  if (checkExpiry && result.value !== expected) expiryViolation = true;
  if (checkPropagation && result.value !== expected) propagationViolation = true;
  checkExpiry = false;
  checkPropagation = false;
  steps += 1;
};

export const advanceClock = () => {
  if (steps >= 5) return;
  if (clock >= 3) return;
  clock += 1;
  checkExpiry = true;
  steps += 1;
};

export const propagateInvalidation = () => {
  if (steps >= 5) return;
  central.propagateInvalidation('k');
  checkPropagation = true;
  steps += 1;
};

// Invariant: [Module 05 §1](../../../modules/05-workers-kv-and-eventual-consistency.md#1-internal-architecture-central-storage-and-distributed-edge-caches) — once the clock advances past a cache entry's edge TTL, the next read reflects the latest value committed to the central store.
export const ttlExpiryRevealsLatestWrite = (): boolean => !expiryViolation;

// Invariant: [Module 05 §2](../../../modules/05-workers-kv-and-eventual-consistency.md#2-eventual-consistency-and-propagation-latency) — after invalidation propagates, a previously cached PoP serves the latest committed write rather than a stale value.
export const propagationInvalidatesStaleCaches = (): boolean => !propagationViolation;
