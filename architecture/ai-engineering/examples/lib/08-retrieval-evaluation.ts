/**
 * Module 05: scores for a ranked list, for the right source text, and for the final answer.
 */

export interface RankedScores {
  recall: number;
  precision: number;
  reciprocalRank: number;
  ndcg: number;
}

function discountedGain(grades: readonly number[]): number {
  return grades.reduce((sum, grade, index) => sum + (2 ** grade - 1) / Math.log2(index + 2), 0);
}

/** `grades` holds the relevant documents of one question; a missing document has the grade 0. */
export function scoreRanking(
  ranked: readonly string[],
  grades: ReadonlyMap<string, number>,
  k: number,
): RankedScores {
  if (!Number.isInteger(k) || k < 1) throw new RangeError('k must be a positive integer');
  if (grades.size === 0 || [...grades.values()].some((grade) => grade <= 0)) {
    throw new RangeError('a question needs at least one relevant document, with grades above 0');
  }
  const top = ranked.slice(0, k);
  if (new Set(top).size !== top.length) throw new RangeError('a document occurs twice');

  const found = top.filter((id) => grades.has(id)).length;
  const first = top.findIndex((id) => grades.has(id));
  const ideal = [...grades.values()].sort((a, b) => b - a).slice(0, k);
  return {
    recall: found / grades.size,
    precision: found / k,
    reciprocalRank: first === -1 ? 0 : 1 / (first + 1),
    ndcg: discountedGain(top.map((id) => grades.get(id) ?? 0)) / discountedGain(ideal),
  };
}

/** Characters from `start` up to, but without, `end` in one source document. */
export interface SourceSpan {
  docId: string;
  start: number;
  end: number;
}

/** Share of the evidence spans that lie completely inside one retrieved chunk. */
export function evidenceRecall(
  chunks: readonly SourceSpan[],
  evidence: readonly SourceSpan[],
): number {
  if (evidence.length === 0) throw new RangeError('no evidence');
  const found = evidence.filter((span) =>
    chunks.some(
      (chunk) => chunk.docId === span.docId && chunk.start <= span.start && span.end <= chunk.end,
    ),
  );
  return found.length / evidence.length;
}

/** Ragas 0.4.4 with default settings: F1 of the claims has the weight 0.75, similarity 0.25. */
export function answerCorrectness(
  claims: { shared: number; onlyInAnswer: number; onlyInReference: number },
  similarity: number,
  weights: readonly [facts: number, similarity: number] = [0.75, 0.25],
): number {
  const { shared, onlyInAnswer, onlyInReference } = claims;
  const f1 = shared === 0 ? 0 : shared / (shared + 0.5 * (onlyInAnswer + onlyInReference));
  return (weights[0] * f1 + weights[1] * similarity) / (weights[0] + weights[1]);
}
