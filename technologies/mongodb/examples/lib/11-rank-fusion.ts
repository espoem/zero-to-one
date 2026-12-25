import { best, type Hit } from './11-text-index.ts';

/** Softens the difference between the first places. */
const OFFSET = 60;

/** Joins several result lists. Only the places count, because the scores cannot be compared. */
export function rankFusion(
  lists: Readonly<Record<string, readonly string[]>>,
  weights: Readonly<Record<string, number>> = {},
): Hit[] {
  const scores = new Map<string, number>();
  for (const [name, ids] of Object.entries(lists)) {
    for (const [index, id] of ids.entries()) {
      // invariant: scores[id] is the sum for all lists and places that were read so far
      const score = (weights[name] ?? 1) / (OFFSET + index + 1);
      scores.set(id, (scores.get(id) ?? 0) + score);
    }
  }
  return best(scores, scores.size);
}
