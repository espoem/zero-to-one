// Seeded-bug spec: mutant violates hashShardedGlobalRankExact with a seeded bug, so exit 12 is expected.
// Bounds: 2 hash shards (u1 -> shard 1, u2 -> shard 0), seasonStartMs 0, two users u1|u2, scores 10|20, times 0|1, at most 2 upserts.
// Unmodeled: >2 users, tie-breaking across equal timestamps, score increments, top-K hydration, and rehash migration.
// Implementation: architecture/system-design/examples/lib/leaderboard-core.ts (HashShardedLeaderboard).
import { HashShardedLeaderboard } from './mutants/hash-sharded-leaderboard-bug.ts';

const lb = new HashShardedLeaderboard({ shardCount: 2, seasonStartMs: 0 });
let steps = 0;
let hasU1 = false;
let hasU2 = false;
let scoreU1 = 0;
let scoreU2 = 0;
let timeU1 = 0;
let timeU2 = 0;
let violation = false;

export const upsert = (user: 'u1' | 'u2', score: 10 | 20, achievedAtMs: 0 | 1) => {
  if (steps >= 2) return;
  if (user === 'u1' && hasU1) return;
  if (user === 'u2' && hasU2) return;
  lb.upsertScore(user, score, achievedAtMs);
  if (user === 'u1') {
    hasU1 = true;
    scoreU1 = score;
    timeU1 = achievedAtMs;
  } else {
    hasU2 = true;
    scoreU2 = score;
    timeU2 = achievedAtMs;
  }
  steps += 1;
};

// Invariant: [Module 21 §4.2](../../../modules/21-realtime-gaming-leaderboard.md#42-option-b-hash-partitioning-valkey--redis-cluster-crc16user_id--16384)
// Global rank is computed across every shard: distinct ranks 1..2 match composite score and earliest-achiever order.
export const hashShardedGlobalRankExact = (): boolean => {
  if (violation) return false;
  if (!hasU1 || !hasU2) return true;
  const r1 = lb.getGlobalRank('u1');
  const r2 = lb.getGlobalRank('u2');
  if (r1 === null || r2 === null) return false;
  if (r1.rank === r2.rank) return false;
  const u1Ahead = scoreU1 > scoreU2 || (scoreU1 === scoreU2 && timeU1 < timeU2);
  return u1Ahead ? r1.rank === 1 && r2.rank === 2 : r2.rank === 1 && r1.rank === 2;
};
