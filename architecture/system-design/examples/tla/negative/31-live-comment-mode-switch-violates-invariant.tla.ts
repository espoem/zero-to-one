// Seeded-bug spec: sampling exits at samplingEnter instead of samplingExit, violating liveCommentHysteresisHolds (exit 12).
// Bounds: default hysteresis thresholds (samplingEnter=500, samplingExit=250, snapshotEnter=5000, snapshotExit=2500), velocities in {200, 300, 500, 3000, 6000}, at most 3 updates. Unmodeled: per-comment velocity distributions, client poll jitter, and network delay between snapshots.
// Implementation: architecture/system-design/examples/lib/hello-interview-models.ts (LiveCommentModeSwitch).
import { LiveCommentModeSwitchBug as LiveCommentModeSwitch } from './mutants/31-live-comment-mode-switch-bug.ts';

type Mode = 'push' | 'sampling' | 'snapshot';
const switcher = new LiveCommentModeSwitch();
let expectedMode: Mode = 'push';
let steps = 0;

const expectedTransition = (before: Mode, velocity: 200 | 300 | 500 | 3000 | 6000): Mode => {
  if (before === 'push' && velocity >= 5000) return 'snapshot';
  if (before === 'push' && velocity >= 500) return 'sampling';
  if (before === 'sampling' && velocity >= 5000) return 'snapshot';
  if (before === 'sampling' && velocity < 250) return 'push';
  if (before === 'snapshot' && velocity < 250) return 'push';
  if (before === 'snapshot' && velocity < 2500) return 'sampling';
  return before;
};

export const updateVelocity = (velocity: 200 | 300 | 500 | 3000 | 6000) => {
  if (steps >= 3) return;
  expectedMode = expectedTransition(expectedMode, velocity);
  switcher.update(velocity);
  steps += 1;
};

// Invariant: [Module 31 §4.2](../../../modules/31-canonical-designs-v-production-deltas.md#42-regimes-2-and-3-sampling-then-snapshot-pull) — the live-comment regime switch follows the hysteresis dead-band so velocity between samplingExit and samplingEnter never flaps the active delivery mode.
export const liveCommentHysteresisHolds = (): boolean => switcher.mode() === expectedMode;
