// Seeded-bug spec: mutant violates rangeMigrationLeavesNoGhosts with a seeded bug, so exit 12 is expected.
// Bounds: brackets low [0,100), high [100,1000), seasonStartMs 0, users u1|u2, scores 50|150, times 0|1, at most 3 upserts.
// Unmodeled: >2 users, top-K pagination across shards, concurrent migration races, and score decreases.
// Implementation: architecture/system-design/examples/lib/leaderboard-core.ts (RangeShardedLeaderboard).
import { RangeShardedLeaderboard } from './mutants/range-sharded-leaderboard-bug.ts';

const lb = new RangeShardedLeaderboard({
  brackets: [
    { id: 'low', minScore: 0, maxScore: 100 },
    { id: 'high', minScore: 100, maxScore: 1000 },
  ],
  seasonStartMs: 0,
});
let steps = 0;
let hasU1 = false;
let hasU2 = false;
let violation = false;

export const upsert = (user: 'u1' | 'u2', score: 50 | 150, achievedAtMs: 0 | 1) => {
  if (steps >= 3) return;
  lb.upsertScore(user, score, achievedAtMs);
  if (user === 'u1') hasU1 = true;
  else hasU2 = true;
  steps += 1;
};

// Invariant: [Module 21 §4.1](../../../modules/21-realtime-gaming-leaderboard.md#41-option-a-score-range-partitioning-1100-100500--1000)
// Crossing a score bracket migrates a user atomically: total bracket cardinality equals distinct ranked users.
export const rangeMigrationLeavesNoGhosts = (): boolean => {
  if (violation) return false;
  const cards = lb.getShardCardinalities();
  let total = 0;
  for (const count of cards.values()) total += count;
  const distinct = (hasU1 ? 1 : 0) + (hasU2 ? 1 : 0);
  return total === distinct;
};
