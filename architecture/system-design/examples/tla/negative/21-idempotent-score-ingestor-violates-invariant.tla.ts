// Seeded-bug spec: mutant violates scoreIngestionIdempotentAndAuthenticated with a seeded bug, so exit 12 is expected.
// Bounds: one leaderboard user 'u1' (2 shards), matchIds m1|m2, points 10|20, signature valid|forged, at most 3 submits.
// Unmodeled: HMAC-SHA256 digest computation (injected verifier), multiple users, negative points, and concurrent retries.
// Implementation: architecture/system-design/examples/lib/leaderboard-core.ts (HashShardedLeaderboard, IdempotentScoreIngestor; HMAC adapter in leaderboard-models.ts).
import {
  HashShardedLeaderboard,
  IdempotentScoreIngestor,
  UntrustedScoreSubmissionError,
} from './mutants/idempotent-score-ingestor-bug.ts';

const leaderboard = new HashShardedLeaderboard({ shardCount: 2, seasonStartMs: 0 });
const ingestor = new IdempotentScoreIngestor({
  leaderboard,
  verifySubmission: (sub) => {
    if (sub.serverSignature !== 'valid') {
      throw new UntrustedScoreSubmissionError(sub.matchId);
    }
  },
});
let steps = 0;
let m1Done = false;
let m1Score = 0;
let m2Done = false;
let m2Score = 0;
let violation = false;

export const submitMatch = (
  matchId: 'm1' | 'm2',
  points: 10 | 20,
  signature: 'valid' | 'forged',
) => {
  if (steps >= 3) return;
  try {
    const res = ingestor.submitMatchScore({
      matchId,
      userId: 'u1',
      pointsDelta: points,
      achievedAtMs: 0,
      serverSignature: signature,
    });
    if (signature === 'forged') {
      violation = true;
    } else if (matchId === 'm1') {
      if (m1Done) {
        if (!res.deduplicated || res.newScore !== m1Score) violation = true;
      } else {
        m1Done = true;
        m1Score = res.newScore;
      }
    } else if (m2Done) {
      if (!res.deduplicated || res.newScore !== m2Score) violation = true;
    } else {
      m2Done = true;
      m2Score = res.newScore;
    }
  } catch {
    if (signature !== 'forged') violation = true;
  }
  steps += 1;
};

// Invariant: [Module 21 §2.2](../../../modules/21-realtime-gaming-leaderboard.md#22-the-anti-cheat-trust-boundary-why-game-clients-must-never-call-post-v1scores)
// Forged submissions throw without mutation, and retried matchIds deduplicate without changing the stored score.
export const scoreIngestionIdempotentAndAuthenticated = (): boolean => {
  if (violation) return false;
  const rank = leaderboard.getGlobalRank('u1');
  const currentScore = rank === null ? 0 : rank.score;
  return (!m1Done || m1Score <= currentScore) && (!m2Done || m2Score <= currentScore);
};
