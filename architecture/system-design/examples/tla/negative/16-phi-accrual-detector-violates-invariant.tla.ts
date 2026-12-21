// Seeded-bug spec: heartbeat never trims the sliding window, violating phiWindowIsBounded (exit 12).
// Bounds: sliding window maxWindow=2, minStdDevMs=50, heartbeat timestamps in {0, 100, 200, 300}, at most 4 heartbeat actions. Unmodeled: network delay/jitter distributions, clock drift, and adaptive threshold conviction policies.
// Implementation: architecture/system-design/examples/lib/kv-store-core.ts (PhiAccrualDetector, re-exported by kv-store-models.ts).
import { PhiAccrualDetectorBug as PhiAccrualDetector } from './mutants/16-phi-accrual-detector-bug.ts';

const detector = new PhiAccrualDetector({ maxWindow: 2, minStdDevMs: 50 });
let steps = 0;

export const heartbeat = (timestamp: 0 | 100 | 200 | 300) => {
  if (steps >= 4) return;
  detector.heartbeat(timestamp);
  steps += 1;
};

// Invariant: [Module 16 §4.2](../../../modules/16-distributed-key-value-store.md#42-gossip-membership-and-phi-accrual-failure-detection) — the heartbeat inter-arrival history never grows past maxWindow and always yields a finite non-negative suspicion score.
export const phiWindowIsBounded = (): boolean =>
  detector.sampleCount <= 2 &&
  detector.sampleCount <= steps &&
  Number.isFinite(detector.phi(500)) &&
  detector.phi(500) >= 0;
