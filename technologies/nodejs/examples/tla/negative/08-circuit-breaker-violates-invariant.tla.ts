// Seeded-bug negative spec: imports a faithful mutant copy from negative/mutants/.
// Bounds: threshold 2, cool-down 1 ms, virtual clock advances by 0..2 per action, at most 5 calls.
// Unmodeled: concurrent in-flight probes, real wall-clock timing, and half-open probe counts > 1
// (actions are sequential here, so the single-probe flag is exercised only across one call).
// Implementation: technologies/nodejs/examples/lib/08-resilience.ts (CircuitBreaker).
import { CircuitBreaker } from './mutants/08-circuit-breaker-bug.ts';

let clock = { value: 0 };
let breaker = new CircuitBreaker(2, 1, () => clock.value);
let lastOpenAt = 0;
let calls = 0;
let advances = 0;
let executedWhileOpen = false;
let failedProbeStayedHalfOpen = false;
let closedAfterSuccess = true;

export const advance = (ms: 0 | 1 | 2) => {
  if (advances >= 3) return;
  advances += 1;
  clock.value += ms;
};

export const call = async (outcome: 'ok' | 'fail') => {
  if (calls >= 5) return;
  calls += 1;
  const before = breaker.current;
  const wasCooledDown = clock.value - lastOpenAt >= 1;
  let executed = 0;
  try {
    await breaker.call(async () => {
      executed += 1;
      if (outcome === 'fail') throw new Error('down');
      return 'ok';
    });
  } catch {
    // rejected: either fast-fail while open or dependency failure
  }
  const after = breaker.current;
  if (before === 'open' && !wasCooledDown) {
    if (executed > 0) executedWhileOpen = true;
  }
  const probed = before === 'open' && wasCooledDown;
  if (probed && outcome === 'fail' && after !== 'open') failedProbeStayedHalfOpen = true;
  if (probed && outcome === 'ok' && after !== 'closed') closedAfterSuccess = false;
  if (after === 'open' && (before !== 'open' || wasCooledDown)) lastOpenAt = clock.value;
};

// Invariant: [Module 08 §5.4](../../../modules/08-building-services.md#54-protecting-yourself-from-dependencies) — while open inside the cool-down calls fail fast without executing, a failed half-open probe reopens the breaker, and a successful probe closes it.
export const breakerStateContract = (): boolean =>
  !executedWhileOpen && !failedProbeStayedHalfOpen && closedAfterSuccess;
