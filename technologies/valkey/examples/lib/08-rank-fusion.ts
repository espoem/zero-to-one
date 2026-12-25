export interface Fused {
  readonly key: string;
  readonly score: number;
}

/** Reciprocal rank fusion: joins ranked lists whose scores cannot be compared. */
export function fuse(
  rankings: readonly (readonly string[])[],
  { constant = 60, window = 20 }: { constant?: number; window?: number } = {},
): Fused[] {
  const scores = new Map<string, number>();
  for (const ranking of rankings) {
    ranking.slice(0, window).forEach((key, index) => {
      scores.set(key, (scores.get(key) ?? 0) + 1 / (constant + index + 1));
    });
  }
  return [...scores]
    .map(([key, score]) => ({ key, score }))
    .sort((a, b) => b.score - a.score || (a.key < b.key ? -1 : 1));
}
