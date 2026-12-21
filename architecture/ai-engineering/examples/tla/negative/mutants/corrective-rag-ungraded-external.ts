// Seeded-bug copy of correctiveRagAnswer (lib/06-production-patterns.ts) that cites ungraded external evidence.
import type { RagDoc, RagOptions, RagResult } from '../../../lib/06-production-patterns.ts';

export function correctiveRagAnswer(
  query: string,
  primary: RagDoc[],
  fallbackRetrieval: (query: string, attempt: number) => RagDoc[],
  grade: (query: string, doc: RagDoc) => number,
  tauHigh: number,
  tauLow: number,
  options: RagOptions,
): RagResult {
  if (tauLow > tauHigh) throw new RangeError('tauLow must be <= tauHigh');
  let q = query;
  let answerCalls = 0;
  let attempts = 0;
  for (let attempt = 0; attempt <= options.maxRetries; attempt++) {
    attempts += 1;
    const candidates = attempt === 0 ? primary : fallbackRetrieval(q, attempt);
    const usedFallback = attempt > 0;
    const correct = candidates.filter((doc) => grade(q, doc) >= tauHigh);
    if (correct.length > 0) {
      const refined = options.refine(q, correct, grade, tauHigh);
      if (refined.length > 0) {
        answerCalls += 1;
        return {
          status: 'answered',
          answer: options.generate(q, refined),
          usedFallback,
          answerCalls,
          attempts,
          citedIds: refined.map((doc) => doc.id),
        };
      }
    }
    const ambiguous = candidates.filter((doc) => {
      const score = grade(q, doc);
      return score >= tauLow && score < tauHigh;
    });
    if (ambiguous.length > 0) {
      const refinedInternal = options.refine(q, ambiguous, grade, tauLow);
      // SEEDED BUG: external evidence is appended without grading against tauLow.
      const external = fallbackRetrieval(q, attempt);
      const combined: RagDoc[] = [];
      const seen = new Set<string>();
      for (const doc of [...refinedInternal, ...external]) {
        if (!seen.has(doc.id)) {
          seen.add(doc.id);
          combined.push(doc);
        }
      }
      if (combined.length > 0) {
        answerCalls += 1;
        return {
          status: 'answered',
          answer: options.generate(q, combined),
          usedFallback,
          answerCalls,
          attempts,
          citedIds: combined.map((doc) => doc.id),
        };
      }
    }
    if (attempt === options.maxRetries) break;
    const nextQuery = options.rewrite(q, attempt);
    if (nextQuery.trim() === '' || nextQuery === q) break;
    q = nextQuery;
  }
  return {
    status: 'abstained',
    answer: 'INSUFFICIENT_EVIDENCE',
    usedFallback: false,
    answerCalls,
    attempts,
    citedIds: [],
  };
}
