// Seeded-bug spec: ReservationPool claims unexpired units, so reservationPoolDisjointAndBounded must fail (exit 12).
// Bounds: cap 2 units, holdMs 1000 ms, claim qty 1|2, clock advance 500|1000 ms, up to 2 live holders, at most 4 steps.
// Unmodeled: cap >2, DB lock timeouts, SKIP LOCKED concurrent transactions, and explicit release/commit transitions.
// Implementation: architecture/system-design/examples/lib/hello-interview-models.ts (ReservationPool).
import { ReservationPool } from './mutants/reservation-pool-bug.ts';

let pool = new ReservationPool(2, 1000);
let now = 0;
let steps = 0;
let h1Ids: number[] = [];
let h1Expiry = 0;
let h2Ids: number[] = [];
let h2Expiry = 0;
let violation = false;

const activeSet = (t: number): number[] => {
  const out: number[] = [];
  if (h1Expiry > t) {
    for (const id of h1Ids) out.push(id);
  }
  if (h2Expiry > t) {
    for (const id of h2Ids) out.push(id);
  }
  return out;
};

export const claim = (holder: 1 | 2, qty: 1 | 2) => {
  if (steps >= 4) return;
  const availBefore = pool.available(now);
  const res = pool.claim(qty, now);
  if (res === null) {
    const capacityLeft = availBefore + (2 - pool.size(now));
    if (capacityLeft >= qty) violation = true;
  } else {
    if (res.length !== qty) violation = true;
    const seen = new Set(res);
    if (seen.size !== qty) violation = true;
    if (holder === 1) {
      h1Ids = res;
      h1Expiry = now + 1000;
    } else {
      h2Ids = res;
      h2Expiry = now + 1000;
    }
  }
  steps += 1;
};

export const advanceClock = (ms: 500 | 1000) => {
  if (steps >= 4) return;
  now += ms;
  steps += 1;
};

// Invariant: [Module 31 §8](../../../modules/31-canonical-designs-v-production-deltas.md#8-production-delta-shopify-inventory-reservations-redis-counters-to-a-mysql-pool)
// Pool size never exceeds cap, each claim returns qty distinct units, and unexpired
// unit IDs held across active claimants remain pairwise disjoint.
export const reservationPoolDisjointAndBounded = (): boolean => {
  if (violation) return false;
  if (pool.size(now) > 2) return false;
  const active = activeSet(now);
  const unique = new Set(active);
  return unique.size === active.length;
};
