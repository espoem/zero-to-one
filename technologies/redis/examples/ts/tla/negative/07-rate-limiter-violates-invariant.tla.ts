// Seeded-bug spec: the mutant SlidingLog never prunes expired timestamps, so its admit/reject decision diverges and rateLimitersRespectBounds must fail (exit 12).
// Bounds: sliding log limit 2 over 1000 ms, timestamps in {0, 500, 1001}, GCRA 1 req/s burst 2 at t=0, at most 5 actions per run. Unmodeled: clock skew, Lua execution, INCREX, and multiple keys.
// Implementation: technologies/redis/examples/ts/lib/coordination.ts (SlidingLog, Gcra).
import { SlidingLog } from './mutants/07-slidinglog-bug.ts';
import { Gcra } from '../../lib/coordination.ts';

let sl = new SlidingLog(2, 1000);
let gcra = new Gcra(1, 2);
let admitted: number[] = [];
let badDecision = false;
let gcraBreach = false;
let steps = 0;
let clock: 0 | 500 | 1001 = 0;
let burstRan = false;

export const hitSliding = (when: 0 | 500 | 1001) => {
  if (steps >= 5 || when < clock) return;
  clock = when;
  const inWindow = admitted.filter((t) => t > when - 1000 && t <= when).length;
  const expected = inWindow < 2;
  const ok = sl.allow(when);
  if (ok !== expected) badDecision = true;
  if (ok) admitted = [...admitted, when];
  steps += 1;
};

export const burstGcra = () => {
  if (steps >= 5 || burstRan) return;
  let admittedNow = 0;
  for (let i = 0; i < 3; i++) if (gcra.allow(0)) admittedNow += 1;
  if (admittedNow > 2 || admittedNow === 0) gcraBreach = true;
  burstRan = true;
  steps += 1;
};

// Invariant: [Module 07 §1](../../../../modules/07-coordination-rate-limits-locks-and-idempotency.md#1-rate-limiters) — the exact sliding log admits a request iff fewer than the limit were admitted in the trailing window, and GCRA admits at most the configured burst at a single instant.
export const rateLimitersRespectBounds = (): boolean => !badDecision && !gcraBreach;
