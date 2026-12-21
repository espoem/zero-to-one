// Seeded-bug spec: mutant violates lagCompensationFloorsToSnapshot with a seeded bug, so exit 12 is expected.
// Bounds: one player p1, snapshots at times 1|2 with x 0|1, shots at times 0|1|2, at most 3 record/shoot actions.
// Unmodeled: >1 player, duplicate timestamp ordering, interpolation, and network clock skew.
// Implementation: architecture/system-design/examples/lib/authoritative-netcode.ts (LagCompensationBuffer).
import { LagCompensationBuffer } from './mutants/lag-compensation-buffer-bug.ts';
import type { WorldSnapshot } from '../../lib/authoritative-netcode.ts';

const buffer = new LagCompensationBuffer();
let steps = 0;
let hasT1 = false;
let hasT2 = false;
let xT1 = 0;
let xT2 = 0;
let violation = false;

const makeSnapshot = (timeMs: number, x: number): WorldSnapshot => ({
  tick: timeMs,
  timeMs,
  players: new Map([['p1', { x, y: 0, lastProcessedSeq: 0 }]]),
});

export const record = (timeMs: 1 | 2, x: 0 | 1) => {
  if (steps >= 3) return;
  if (timeMs === 1) {
    if (hasT1) return;
    hasT1 = true;
    xT1 = x;
  } else {
    if (hasT2) return;
    hasT2 = true;
    xT2 = x;
  }
  buffer.record(makeSnapshot(timeMs, x));
  steps += 1;
};

export const shoot = (shotTimeMs: 0 | 1 | 2) => {
  if (steps >= 3) return;
  const pos = buffer.positionAt('p1', shotTimeMs);
  let expectedExists = false;
  let expectedX = 0;
  if (shotTimeMs === 0) {
    expectedExists = false;
  } else if (shotTimeMs === 1) {
    if (hasT1) {
      expectedExists = true;
      expectedX = xT1;
    }
  } else if (hasT2) {
    expectedExists = true;
    expectedX = xT2;
  } else if (hasT1) {
    expectedExists = true;
    expectedX = xT1;
  }
  if (expectedExists) {
    if (pos === undefined || pos.x !== expectedX) violation = true;
  } else if (pos !== undefined) {
    violation = true;
  }
  steps += 1;
};

// Invariant: [Module 21 §2.3](../../../modules/21-realtime-gaming-leaderboard.md#23-authoritative-server-netcode-tick-loop-prediction-reconciliation-interpolation-and-lag-compensation)
// Shooting reconstructs the latest recorded snapshot at or before the shot time (never a newer snapshot), or undefined before history starts.
export const lagCompensationFloorsToSnapshot = (): boolean => !violation;
