// Seeded bug: createBlockingPool omits pool.inFlight-- in finally, violating idleAfterTaskReturn (expected exit 12).
// Bounds: capacity in {1, 2}; nesting depth in {1, 2} with depth > capacity rejected by DeadlockDetectedError
// and caught by the harness; two sequential top-level executions per configuration.
// Unmodeled: real OS thread scheduling, asynchronous queues, ExecutorService timeouts, thread interrupts.
// Implementation: architecture/functional-programming/examples/lib/03-par-deadlock-and-nonblocking.ts (createBlockingPool).
import { createBlockingPool } from './mutants/06-blocking-pool-leak-inflight.ts';

let ran = false;
let capacity = 1;
let peakInFlight = 0;
let finalInFlight = 0;

export const runWithinCapacity = (cap: 1 | 2, nested: boolean): void => {
  if (ran) return;
  capacity = cap;
  const pool = createBlockingPool(cap);
  const runOnce = (): void => {
    pool.submit(() => {
      if (pool.inFlight > peakInFlight) peakInFlight = pool.inFlight;
      if (nested) {
        pool.submit(() => {
          if (pool.inFlight > peakInFlight) peakInFlight = pool.inFlight;
          return 1;
        })();
      }
      return 0;
    })();
  };
  const attempt = (): void => {
    try {
      runOnce();
    } catch {
      // A correct bounded pool rejects depth beyond capacity with DeadlockDetectedError.
    }
  };
  attempt();
  attempt();
  finalInFlight = pool.inFlight;
  ran = true;
};

// Invariant: [Module 06 §3](../../../modules/06-purely-functional-parallelism-and-laws.md#3-critical-failure-mode-fixed-size-executorservice-deadlock)
// Active in-flight worker slots never exceed the bounded pool capacity.
export const inFlightWithinCapacity = (): boolean => peakInFlight >= 0 && peakInFlight <= capacity;

// Invariant: [Module 06 §3](../../../modules/06-purely-functional-parallelism-and-laws.md#3-critical-failure-mode-fixed-size-executorservice-deadlock)
// Submitting tasks returns in-flight worker occupancy to zero once submitted tasks complete.
export const idleAfterTaskReturn = (): boolean => finalInFlight === 0;
