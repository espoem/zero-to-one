// Seeded-bug spec: mutant violates authoritativeTickDedupesAndBoundsHistory with a seeded bug, so exit 12 is expected.
// Bounds: one player p1, tickMs 10, maxHistory 2, duplicate queued input seq=1 dx=1 twice, at most 3 fixed ticks.
// Unmodeled: multiple players, out-of-order sequences beyond the duplicate, interpolation, and packet loss.
// Implementation: architecture/system-design/examples/lib/authoritative-netcode.ts (AuthoritativeGameServer).
import { AuthoritativeGameServer } from './mutants/authoritative-game-server-bug.ts';

const server = new AuthoritativeGameServer(10, 2);
server.addPlayer('p1', 0, 0);
server.enqueueInput('p1', { seq: 1, dx: 1, dy: 0 });
server.enqueueInput('p1', { seq: 1, dx: 1, dy: 0 });
let steps = 0;
let historyLength = 0;
let violation = false;

export const stepOnce = () => {
  if (steps >= 3) return;
  const snapshot = server.step();
  const player = snapshot.players.get('p1');
  if (snapshot.tick !== steps + 1) violation = true;
  if (player === undefined) violation = true;
  else {
    if (player.x !== 1 || player.y !== 0 || player.lastProcessedSeq !== 1) violation = true;
  }
  const history = server.historySnapshots();
  historyLength = history.length;
  if (history.length > 2) violation = true;
  for (let i = 1; i < history.length; i += 1) {
    const prev = history[i - 1];
    const cur = history[i];
    if (prev === undefined || cur === undefined || cur.tick <= prev.tick) violation = true;
  }
  steps += 1;
};

// Invariant: [Module 21 §2.3](../../../modules/21-realtime-gaming-leaderboard.md#23-authoritative-server-netcode-tick-loop-prediction-reconciliation-interpolation-and-lag-compensation)
// Duplicate input sequence numbers are applied once, ticks strictly increase, and retained history is bounded to maxHistory (2).
export const authoritativeTickDedupesAndBoundsHistory = (): boolean => {
  if (violation) return false;
  if (steps === 0) return true;
  return historyLength >= 1 && historyLength <= 2;
};
