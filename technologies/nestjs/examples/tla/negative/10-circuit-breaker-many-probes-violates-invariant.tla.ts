// Seeded-bug spec: the mutant differs in that other calls may start during a probe (exit 12).
// Bounds: two calls that can take any time, a clock from 0 to 3, two failures open the breaker, a pause of 1. Unmodeled: more than two calls at once, rates of failures instead of failures in a row, a call that never ends.
// Implementation: technologies/nestjs/examples/lib/10-circuit-breaker.ts (allow, record).
import {
  allow,
  closedBreaker,
  record,
  type Breaker,
} from './mutants/10-circuit-breaker-many-probes.ts';

const rules = { maxFailures: 2, pause: 1 };

let breaker: Breaker = closedBreaker;
let now = 0;
// The epoch in which each call started; 0 means that no call runs.
let first = 0;
let second = 0;
let tooEarly = false;
let oldResultCounted = false;

export const tick = () => {
  if (now < 3) now += 1;
};

export const call = (which: 'first' | 'second') => {
  if ((which === 'first' ? first : second) !== 0) return;
  const next = allow(breaker, now);
  if (next.allowed && breaker.mode === 'open' && now < breaker.openUntil) tooEarly = true;
  breaker = next.breaker;
  if (!next.allowed) return;
  if (which === 'first') first = breaker.epoch;
  else second = breaker.epoch;
};

export const answer = (which: 'first' | 'second', success: boolean) => {
  const epoch = which === 'first' ? first : second;
  if (epoch === 0) return;
  const next = record(breaker, epoch, success, now, rules);
  if (epoch !== breaker.epoch && next.mode !== breaker.mode) oldResultCounted = true;
  breaker = next;
  if (which === 'first') first = 0;
  else second = 0;
};

// Invariant: [Module 10 §3](../../../modules/10-queues-caching-and-resilience.md#3-when-another-service-is-down) — no call starts before the pause is over.
export const thePauseIsKept = (): boolean => !tooEarly;

// Invariant: [Module 10 §3](../../../modules/10-queues-caching-and-resilience.md#3-when-another-service-is-down) — only one probe runs at a time.
export const oneProbe = (): boolean =>
  breaker.mode !== 'probing' || first !== breaker.epoch || second !== breaker.epoch;

// Invariant: [Module 10 §3](../../../modules/10-queues-caching-and-resilience.md#3-when-another-service-is-down) — results from an earlier epoch change nothing.
export const oldResultsAreIgnored = (): boolean => !oldResultCounted;
