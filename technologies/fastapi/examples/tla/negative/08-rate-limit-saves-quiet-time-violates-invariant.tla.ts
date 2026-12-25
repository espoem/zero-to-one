// Seeded-bug spec: the mutant differs in that a quiet time is saved without a limit (exit 12).
// Bounds: one client; time 0 to 3; one request per time unit and a burst of 2; at most five allowed requests. Unmodeled: several clients, clocks that differ between processes.
// Implementation: technologies/fastapi/examples/lib/08-rate-limit.ts (take).
import { take } from './mutants/08-rate-limit-saves-quiet-time.ts';

const rate = { interval: 1, burst: 2 };

let now = 0;
let free = 0;
let allowed: number[] = [];

export const tick = () => {
  if (now < 3) now += 1;
};

export const request = () => {
  if (allowed.length === 5) return;
  const result = take(free, now, rate);
  free = result.free;
  if (result.wait === 0) allowed = [...allowed, now];
};

// Invariant: [Module 08 §6](../../../modules/08-errors-middleware-and-limits.md#6-limits-for-clients) — no window contains more than the burst and one request per time unit.
export const withinTheRate = (): boolean =>
  allowed.every((from, i) =>
    allowed.every((to, j) => j < i || j - i + 1 <= rate.burst + (to - from) / rate.interval),
  );
