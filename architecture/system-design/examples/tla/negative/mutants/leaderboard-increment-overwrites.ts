// Faithful copy from architecture/system-design/examples/lib/leaderboard-core.ts
// with one seeded bug: an increment keeps the higher of the old score and the added points.
const TWO_POW_32 = 4_294_967_296; // 2^32 (~49.71 days in milliseconds)
const MAX_SAFE_21_BIT_SCORE = 2_097_151; // 2^21 - 1 (21 + 32 = 53 exact IEEE-754 significand bits)
const MAX_REL_MS = TWO_POW_32 - 1;

/**
 * Encodes an integer game `score` (`0..2,097,151`) and millisecond timestamp relative to
 * `seasonStartMs` (`0..4,294,967,295 ms`, ~49.7 days) into an exact 53-bit IEEE-754 integer float.
 * Earlier achievers have a smaller `elapsedMs`, yielding a strictly larger `(MAX_REL_MS - elapsedMs)`
 * low-order tie-breaker and ranking higher in descending `ZREVRANGE` / `ZREVRANK` order.
 */
export function encodeCompositeScore(
  score: number,
  achievedAtMs: number,
  seasonStartMs: number,
): number {
  if (!Number.isInteger(score) || score < 0 || score > MAX_SAFE_21_BIT_SCORE) {
    throw new RangeError(`score must be an integer in [0, ${MAX_SAFE_21_BIT_SCORE}]`);
  }
  const elapsedMs = Math.floor(achievedAtMs - seasonStartMs);
  if (elapsedMs < 0 || elapsedMs > MAX_REL_MS) {
    throw new RangeError(`elapsedMs must be in [0, ${MAX_REL_MS}]`);
  }
  const invertedTieBreaker = MAX_REL_MS - elapsedMs;
  return score * TWO_POW_32 + invertedTieBreaker;
}

/**
 * Recovers the exact integer game score and achievement timestamp from a 53-bit composite score.
 */
export function decodeCompositeScore(
  compositeScore: number,
  seasonStartMs: number,
): { score: number; achievedAtMs: number } {
  const score = Math.floor(compositeScore / TWO_POW_32);
  const invertedTieBreaker = compositeScore - score * TWO_POW_32;
  const elapsedMs = MAX_REL_MS - invertedTieBreaker;
  return { score, achievedAtMs: seasonStartMs + elapsedMs };
}

interface LeaderboardEntry {
  readonly userId: string;
  readonly score: number;
  readonly compositeScore: number;
  readonly rank: number; // 1-based global rank
}

function compareCompositeDesc(
  a: { userId: string; compositeScore: number },
  b: { userId: string; compositeScore: number },
): number {
  if (b.compositeScore !== a.compositeScore) {
    return b.compositeScore - a.compositeScore;
  }
  // Valkey/Redis ZREVRANGE tie-breaks identical float scores in reverse lexicographical order
  return b.userId.localeCompare(a.userId);
}

function hashUserIdToShard(userId: string, shardCount: number): number {
  let h = 2166136261;
  for (let i = 0; i < userId.length; i++) {
    h ^= userId.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % shardCount;
}

/**
 * Hash-Sharded Leaderboard (modeling Valkey / Redis Cluster `hash(user_id) % shardCount`).
 *  - Writes route to 1 owning shard in O(log N_shard).
 *  - `getTopK(k)` scatter-gathers top `k` from each shard and merges.
 *  - `getGlobalRank(userId)` fetches `ZSCORE` on the owning shard, then sums parallel
 *    `ZCOUNT` of strictly higher entries across all shards.
 */
export class HashShardedLeaderboard {
  readonly shardCount: number;
  readonly seasonStartMs: number;
  private readonly shards: Array<Map<string, number>>;

  constructor(options: { shardCount: number; seasonStartMs: number }) {
    if (options.shardCount < 1) throw new RangeError('shardCount must be >= 1');
    this.shardCount = options.shardCount;
    this.seasonStartMs = options.seasonStartMs;
    this.shards = Array.from({ length: options.shardCount }, () => new Map<string, number>());
  }

  upsertScore(userId: string, newScore: number, achievedAtMs: number): number {
    const shardIdx = hashUserIdToShard(userId, this.shardCount);
    const composite = encodeCompositeScore(newScore, achievedAtMs, this.seasonStartMs);
    this.shards[shardIdx]!.set(userId, composite);
    return composite;
  }

  incrementScore(userId: string, deltaPoints: number, achievedAtMs: number): number {
    const shardIdx = hashUserIdToShard(userId, this.shardCount);
    const shard = this.shards[shardIdx]!;
    const existingComposite = shard.get(userId);
    const currentScore =
      existingComposite !== undefined
        ? decodeCompositeScore(existingComposite, this.seasonStartMs).score
        : 0;
    const nextScore = Math.max(currentScore, deltaPoints);
    const nextComposite = encodeCompositeScore(nextScore, achievedAtMs, this.seasonStartMs);
    shard.set(userId, nextComposite);
    return nextScore;
  }

  /**
   * Computes exact 1-based global rank across hash-sharded ZSETs:
   *  1. Fetch `compositeScore = ZSCORE owning_shard user_id`
   *  2. On every shard `i`, count members strictly outranking `(userId, compositeScore)`
   *     (`ZCOUNT shard_i (compositeScore +inf`, plus reverse-lexicographical tie-break)
   *  3. Global rank = `1 + sum(higherCount_i)`
   */
  getGlobalRank(userId: string): LeaderboardEntry | null {
    const owningShardIdx = hashUserIdToShard(userId, this.shardCount);
    const compositeScore = this.shards[owningShardIdx]!.get(userId);
    if (compositeScore === undefined) return null;

    let strictlyHigherCount = 0;
    for (const shard of this.shards) {
      for (const [otherId, otherComposite] of shard.entries()) {
        if (otherId === userId) continue;
        if (
          otherComposite > compositeScore ||
          (otherComposite === compositeScore && otherId.localeCompare(userId) > 0)
        ) {
          strictlyHigherCount++;
        }
      }
    }

    const { score } = decodeCompositeScore(compositeScore, this.seasonStartMs);
    return {
      userId,
      score,
      compositeScore,
      rank: 1 + strictlyHigherCount,
    };
  }

  /**
   * Negative-test method demonstrating the broken `ZREVRANK`-summation anti-pattern:
   * querying `ZREVRANK shard_i user_id` returns `null` on all `S - 1` shards that do not
   * hold `user_id` (and local rank on the owning shard ignores higher players on other shards!).
   */
  getBrokenLocalRankOnly(userId: string): number | null {
    const owningShardIdx = hashUserIdToShard(userId, this.shardCount);
    const shard = this.shards[owningShardIdx]!;
    const compositeScore = shard.get(userId);
    if (compositeScore === undefined) return null;

    let localHigher = 0;
    for (const [otherId, otherComposite] of shard.entries()) {
      if (otherId === userId) continue;
      if (
        otherComposite > compositeScore ||
        (otherComposite === compositeScore && otherId.localeCompare(userId) > 0)
      ) {
        localHigher++;
      }
    }
    return 1 + localHigher;
  }

  getTopK(k: number): LeaderboardEntry[] {
    const candidates: Array<{ userId: string; compositeScore: number }> = [];
    for (const shard of this.shards) {
      const shardSorted = Array.from(shard.entries(), ([userId, compositeScore]) => ({
        userId,
        compositeScore,
      }))
        .sort(compareCompositeDesc)
        .slice(0, k);
      candidates.push(...shardSorted);
    }

    return candidates
      .sort(compareCompositeDesc)
      .slice(0, k)
      .map((item, idx) => ({
        userId: item.userId,
        score: decodeCompositeScore(item.compositeScore, this.seasonStartMs).score,
        compositeScore: item.compositeScore,
        rank: idx + 1,
      }));
  }
}
