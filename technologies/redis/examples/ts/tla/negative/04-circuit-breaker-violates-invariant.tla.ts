// Seeded-bug spec: the mutant breaker admits concurrent half-open probes, so atMostOneHalfOpenProbe must fail (exit 12).
// Bounds: failure threshold 2, cooldown 1000 ms, clock in {0, 1000}, at most 5 actions per run. Unmodeled: concurrent callers in flight, real HTTP latency, and multiple breakers across instances.
// Implementation: technologies/redis/examples/ts/lib/cachepatterns.ts (CircuitBreaker).
import { CircuitBreaker } from './mutants/04-breaker-bug.ts';

let clock = { value: 0 };
let breaker = new CircuitBreaker(2, 1000, () => clock.value);
let probeOutstanding = false;
let doubleProbe = false;
let steps = 0;

const observeProbe = (allowed: boolean, before: string): void => {
  if (before === 'half-open' && allowed && probeOutstanding) doubleProbe = true;
  if (allowed && breaker.state === 'half-open') probeOutstanding = true;
  else if (breaker.state === 'closed' || breaker.state === 'open') probeOutstanding = false;
};

export const fail = () => {
  if (steps >= 5) return;
  breaker.failure();
  if (breaker.state === 'open' || breaker.state === 'closed') probeOutstanding = false;
  steps += 1;
};

export const succeed = () => {
  if (steps >= 5) return;
  breaker.success();
  probeOutstanding = false;
  steps += 1;
};

export const advanceClock = () => {
  if (steps >= 5) return;
  clock.value = 1000;
  steps += 1;
};

export const tryAllow = () => {
  if (steps >= 5) return;
  const before = breaker.state;
  const allowed = breaker.allow();
  observeProbe(allowed, before);
  steps += 1;
};

// Invariant: [Module 04 §3](../../../../modules/04-caching-patterns.md#3-stampede-protection-in-redis) — a half-open circuit breaker admits at most one probe at a time, and a failure in half-open re-opens the breaker.
export const atMostOneHalfOpenProbe = (): boolean => !doubleProbe;
