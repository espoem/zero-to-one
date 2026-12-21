// Seeded-bug spec: mutant violates predictionReconcilesPendingTail with a seeded bug, so exit 12 is expected.
// Bounds: one player p1, one local input seq=1 dx=1, server snapshots with lastProcessedSeq 0|1 and authoritative x 0|1, at most 4 actions.
// Unmodeled: multiple pending inputs, interpolation, packet loss, and out-of-order snapshots (monotonic ack assumed).
// Implementation: architecture/system-design/examples/lib/authoritative-netcode.ts (PredictedClient).
import { PredictedClient, type WorldSnapshot } from './mutants/predicted-client-bug.ts';

const client = new PredictedClient();
let steps = 0;
let applied = false;
let staleTested = false;
let lastAcked = 0;
let violation = false;

const snapshotFor = (processedSeq: number, x: number): WorldSnapshot => ({
  tick: 1,
  timeMs: 1,
  players: new Map([['p1', { x, y: 0, lastProcessedSeq: processedSeq }]]),
});

export const applyInput = () => {
  if (applied || steps >= 4) return;
  client.applyLocalInput({ seq: 1, dx: 1, dy: 0 });
  applied = true;
  const pos = client.predictedPosition();
  if (pos.x !== 1 || pos.y !== 0 || client.pendingCount() !== 1) violation = true;
  steps += 1;
};

export const applyStaleInput = () => {
  if (!applied || staleTested || steps >= 4) return;
  let threw = false;
  try {
    client.applyLocalInput({ seq: 1, dx: 1, dy: 0 });
  } catch {
    threw = true;
  }
  if (!threw) violation = true;
  staleTested = true;
  steps += 1;
};

export const onServerSnapshot = (processedSeq: 0 | 1, x: 0 | 1) => {
  if (!applied || steps >= 4) return;
  if (processedSeq < lastAcked) return;
  client.onServerSnapshot(snapshotFor(processedSeq, x), 'p1');
  lastAcked = processedSeq;
  const expectedX = processedSeq === 0 ? x + 1 : x;
  const expectedPending = processedSeq === 0 ? 1 : 0;
  const pos = client.predictedPosition();
  if (pos.x !== expectedX || client.pendingCount() !== expectedPending) violation = true;
  steps += 1;
};

// Invariant: [Module 21 §2.3](../../../modules/21-realtime-gaming-leaderboard.md#23-authoritative-server-netcode-tick-loop-prediction-reconciliation-interpolation-and-lag-compensation)
// Reconciliation adopts the authoritative x, discards acknowledged inputs, and replays only still-pending tail inputs.
export const predictionReconcilesPendingTail = (): boolean => {
  if (violation) return false;
  if (!applied) return true;
  return client.pendingCount() <= 1;
};
