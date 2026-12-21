/**
 * Executable models for Module 21: Real-Time Gaming Leaderboard (ByteByteGo Ch. 25).
 * Covers:
 *  1. IEEE-754 53-bit safe integer composite score encoding (`21-bit score` + `32-bit inverted relative ms`)
 *     for deterministic earliest-achiever tie-breaking vs naive >53-bit float precision collapse
 *  2. Hash-Sharded Leaderboard (Valkey/Redis Cluster `hash(user_id) % S`): Top-K scatter-gather
 *     and exact global rank via `ZSCORE` + parallel `ZCOUNT` (vs broken naive `ZREVRANK` sum)
 *  3. Score-Range Sharded Leaderboard (`[0..100)`, `[100..500)`, ...): `ZCARD`-based global rank
 *     and atomic cross-shard boundary migration preventing ghost duplicate entries
 *  4. Server-authoritative anti-cheat score ingestion (`HMAC-SHA256` signature + idempotent `match_id`)
 *  5. Capacity & realistic Valkey ZSET memory sizing (`128 B/member` skiplist+dict + `2x` `fork()` CoW headroom)
 */

import { createHmac } from 'node:crypto';
import {
  HashShardedLeaderboard,
  IdempotentScoreIngestor as IdempotentScoreIngestorCore,
  UntrustedScoreSubmissionError,
  type SignedMatchSubmission,
} from './leaderboard-core.ts';

export {
  decodeCompositeScore,
  encodeCompositeScore,
  encodeUnsafeOver53BitFloat,
  estimateLeaderboardSizing,
  HashShardedLeaderboard,
  RangeShardedLeaderboard,
  UntrustedScoreSubmissionError,
} from './leaderboard-core.ts';
export type { SignedMatchSubmission } from './leaderboard-core.ts';

export function signMatchOutcome(
  params: Omit<SignedMatchSubmission, 'serverSignature'>,
  serverSecret: string,
): string {
  const payload = `${params.matchId}|${params.userId}|${params.pointsDelta}|${params.achievedAtMs}`;
  return createHmac('sha256', serverSecret).update(payload).digest('hex');
}

export class IdempotentScoreIngestor extends IdempotentScoreIngestorCore {
  constructor(options: { serverSecret: string; leaderboard: HashShardedLeaderboard }) {
    const serverSecret = options.serverSecret;
    super({
      leaderboard: options.leaderboard,
      verifySubmission: (sub) => {
        const expectedSig = signMatchOutcome(sub, serverSecret);
        if (sub.serverSignature !== expectedSig) {
          throw new UntrustedScoreSubmissionError(sub.matchId);
        }
      },
    });
  }
}
