// Seeded-bug spec: CircuitBreaker omits maxHalfOpenProbes cap, so circuitBreakerProbeInvariant must fail (exit 12).
// Bounds: failureThreshold 1, successThreshold 1, cooldownMs 1000, maxHalfOpenProbes 1, probeTimeoutMs 1000, clock advance 1000 ms, up to 2 tracked permits, at most 5 steps.
// Unmodeled: concurrent multi-thread races, sliding error-rate windows, jittered cooldowns, and >2 concurrent permits.
// Implementation: architecture/system-design/examples/lib/25-circuit-breaker-and-recommendation-funnel.ts (CircuitBreaker).
import { CircuitBreaker, type ProbePermit } from './mutants/circuit-breaker-bug.ts';

let breaker = new CircuitBreaker({
  failureThreshold: 1,
  successThreshold: 1,
  cooldownMs: 1000,
  maxHalfOpenProbes: 1,
  probeTimeoutMs: 1000,
});

let nowMs = 0;
let steps = 0;
let p1: ProbePermit | null = null;
let p2: ProbePermit | null = null;
let p1Open = false;
let p2Open = false;
let violation = false;

export const admit = () => {
  if (steps >= 5) return;
  const stateBefore = breaker.state;
  const probeBefore = breaker.activeProbeCount;
  const permit = breaker.admit(nowMs);
  if (permit === null) {
    if (stateBefore === 'CLOSED') violation = true;
    if (stateBefore === 'HALF_OPEN' && probeBefore < 1) violation = true;
  } else {
    if (breaker.activeProbeCount > 1) violation = true;
    if (!p1Open) {
      p1 = permit;
      p1Open = true;
    } else if (!p2Open) {
      p2 = permit;
      p2Open = true;
    }
  }
  steps += 1;
};

export const complete = (slot: 1 | 2, success: boolean) => {
  if (steps >= 5) return;
  const permit = slot === 1 ? p1 : p2;
  if (permit === null) return;
  const settled = breaker.complete(permit, nowMs, success);
  const wasOpen = slot === 1 ? p1Open : p2Open;
  if (!wasOpen && settled) violation = true;
  if (slot === 1) p1Open = false;
  else p2Open = false;
  if (breaker.activeProbeCount > 1) violation = true;
  steps += 1;
};

export const advanceClock = () => {
  if (steps >= 5) return;
  nowMs += 1000;
  steps += 1;
};

// Invariant: [Module 08 §5.3](../../../modules/08-rate-limiting-load-shedding-and-resilience.md#53-circuit-breaker-state-machine-and-probe-invariant)
// At most maxHalfOpenProbes probes are active simultaneously, CLOSED never rejects
// admission, and settling an already-settled permit is an idempotent no-op.
export const circuitBreakerProbeInvariant = (): boolean => {
  if (violation) return false;
  return breaker.activeProbeCount >= 0 && breaker.activeProbeCount <= 1;
};
