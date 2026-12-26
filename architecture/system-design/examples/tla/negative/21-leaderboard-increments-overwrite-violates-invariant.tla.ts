// Seeded-bug spec: an increment does not add the points (exit 12).
// Bounds: 2 hash shards, two users on different shards, increments of 10 or 20 points at the times 0 and 1, at most 3 increments.
// Unmodeled: increments that run at the same time (one command is atomic in Valkey), equal scores at equal times, repeated deliveries (see 21-idempotent-score-ingestor), and rehashing.
// Implementation: architecture/system-design/examples/lib/leaderboard-core.ts (HashShardedLeaderboard).
import { HashShardedLeaderboard } from './mutants/leaderboard-increment-overwrites.ts';

let board = new HashShardedLeaderboard({ shardCount: 2, seasonStartMs: 0 });
let points = { u1: 0, u2: 0 };
let reachedAt = { u1: 0, u2: 0 };
let steps = 0;

export const increment = (user: 'u1' | 'u2', delta: 10 | 20, at: 0 | 1) => {
  if (steps >= 3) return;
  steps += 1;
  board.incrementScore(user, delta, at);
  points = { ...points, [user]: points[user] + delta };
  reachedAt = { ...reachedAt, [user]: at };
};

// Invariant: [Module 21 §4.2](../../../modules/21-realtime-gaming-leaderboard.md#42-option-b-hash-partitioning-valkey--redis-cluster-crc16user_id--16384)
// The score is the sum of all increments, and the rank across the shards follows the sums. Of two equal scores, the one that was reached first is higher.
export const ranksFollowTheSums = (): boolean => {
  const u1 = board.getGlobalRank('u1');
  const u2 = board.getGlobalRank('u2');
  if ((u1?.score ?? 0) !== points.u1 || (u2?.score ?? 0) !== points.u2) return false;
  if (u1 === null || u2 === null) return true;
  const lead = points.u1 - points.u2 || reachedAt.u2 - reachedAt.u1;
  return lead === 0 || lead > 0 === u1.rank < u2.rank;
};
