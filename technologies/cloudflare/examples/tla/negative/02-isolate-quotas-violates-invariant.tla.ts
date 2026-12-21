// Seeded-bug spec: mutant relaxes the memory guard so allocation exceeds maxMemoryBytes and isolateWithinQuotas fails (exit 12).
// Bounds: memory limit 4 bytes, CPU limit 2 ms, allocation/free/CPU literals 1|2, at most 4 actions.
// Unmodeled: V8 heap fragmentation/GC, wall-clock I/O suspension, default 128 MB/10 ms/30 s quotas, and isolate eviction.
// Implementation: technologies/cloudflare/examples/lib/edge-models.ts (IsolateExecutionHarness).
import { IsolateExecutionHarness } from './mutants/02-isolate-quotas-bug.ts';

let harness = new IsolateExecutionHarness({ maxMemoryBytes: 4, maxCpuTimeMs: 2 });
let steps = 0;

export const allocate = (bytes: 1 | 2) => {
  if (steps >= 4) return;
  try {
    harness.allocate(bytes);
  } catch {
    // Error 1102 rejects the allocation; state must remain within quota.
  }
  steps += 1;
};

export const releaseMemory = (bytes: 1 | 2) => {
  if (steps >= 4) return;
  harness.free(bytes);
  steps += 1;
};

export const consumeCpu = (ms: 1 | 2) => {
  if (steps >= 4) return;
  try {
    harness.consumeCpu(ms);
  } catch {
    // Error 1102 terminates the isolate; recorded metrics stay at the pre-violation value.
  }
  steps += 1;
};

// Invariant: [Module 02 §4](../../../modules/02-runtime-internals-and-workerd.md#4-resource-quotas-cpu-time-vs-wall-clock-accounting) — failed quota checks never leave the isolate reporting memory or CPU usage above its configured limits.
export const isolateWithinQuotas = (): boolean => {
  const metrics = harness.getMetrics();
  return (
    metrics.allocatedBytes >= 0 &&
    metrics.allocatedBytes <= 4 &&
    metrics.cpuTimeMs >= 0 &&
    metrics.cpuTimeMs <= 2
  );
};
