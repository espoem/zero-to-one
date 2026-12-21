// Seeded-bug spec: the mutant LazyExpireStore returns expired values, so expiryNeverReturnsOrEvictsLive must fail (exit 12).
// Bounds: one session key with TTL 100 ms, clock sampled at 0/50/150 ms, two volatile keys (expired, live), at most 4 actions per run. Unmodeled: thousands of keys sampled per active-expire loop, RNG distributions, eviction policies, and memory fragmentation.
// Implementation: technologies/redis/examples/ts/lib/keyspace.ts (LazyExpireStore, activeExpireCycle).
import { LazyExpireStore } from './mutants/03-keyspace-bug.ts';
import { activeExpireCycle } from '../../lib/keyspace.ts';

let store = new LazyExpireStore();
const volatileKeys = [
  { name: 'expired', expiresAt: 0 },
  { name: 'live', expiresAt: 1000 },
];
let steps = 0;
let expiredReturned = false;
let liveEvicted = false;
let expiredKeptAfterCycle = false;
let sizeAfterExpiredRead = -1;
let hasSession = false;
let clock: 0 | 50 | 150 = 0;

export const setSession = () => {
  if (steps >= 4 || hasSession) return;
  store.set('session', 'x', 100, 0);
  hasSession = true;
  steps += 1;
};

export const readAt50 = () => {
  if (steps >= 4 || !hasSession || clock !== 0) return;
  clock = 50;
  if (store.get('session', 50) !== 'x') expiredReturned = true;
  steps += 1;
};

export const readAt150 = () => {
  if (steps >= 4 || !hasSession || clock !== 50) return;
  clock = 150;
  if (store.get('session', 150) !== null) expiredReturned = true;
  sizeAfterExpiredRead = store.dbsize();
  steps += 1;
};

export const runActiveCycle = () => {
  if (steps >= 4) return;
  const r = activeExpireCycle(volatileKeys, 1, () => 0, 1, 1);
  if (!r.remaining.some((k) => k.name === 'live')) liveEvicted = true;
  if (r.remaining.some((k) => k.name === 'expired')) expiredKeptAfterCycle = true;
  steps += 1;
};

// Invariant: [Module 03 §2](../../../../modules/03-keys-expiry-eviction-and-memory.md#2-how-keys-actually-expire) — lazy expiry never returns an expired value and reclaims it on access, while active expiry removes due keys without ever evicting live keys.
export const expiryNeverReturnsOrEvictsLive = (): boolean =>
  !expiredReturned &&
  !liveEvicted &&
  !expiredKeptAfterCycle &&
  (sizeAfterExpiredRead === -1 || sizeAfterExpiredRead === 0);
