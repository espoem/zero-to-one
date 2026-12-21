// Seeded-bug spec (expected exit 12): the mutant correctiveRagAnswer cites ungraded external evidence, so gateCitesAcceptedEvidenceWithinBudget fails.
// Bounds: one primary document p and one fallback document f per retrieval; grades in {0, 1, 2} on a
// scaled grader with tauLow = 1 and tauHigh = 2; maxRetries in {0, 1}; rewrite either appends a marker
// (progress) or returns the same query (no progress); strip refinement keeps docs at or above the
// threshold; one gate run per configuration.
// Unmodeled: real retrievers and graders, strip decomposition inside a document, latency and cost.
// Implementation: architecture/ai-engineering/examples/lib/06-production-patterns.ts (correctiveRagAnswer).
import { correctiveRagAnswer } from './mutants/corrective-rag-ungraded-external.ts';
import type { RagDoc, RagResult } from '../../lib/06-production-patterns.ts';

let ran = false;
let maxRetries = 0;
let gradeById: Record<string, number> = {};
let result: RagResult | undefined = undefined;
let generateCalls = 0;

export const runGate = (
  primaryGrade: 0 | 1 | 2,
  fallbackGrade: 0 | 1 | 2,
  retries: 0 | 1,
  rewriteProgresses: boolean,
) => {
  if (ran) return;
  maxRetries = retries;
  gradeById = { p: primaryGrade, f: fallbackGrade };
  const grade = (_q: string, doc: RagDoc): number => gradeById[doc.id] ?? 0;
  result = correctiveRagAnswer(
    'q',
    [{ id: 'p', text: 'primary' }],
    () => [{ id: 'f', text: 'fallback' }],
    grade,
    2,
    1,
    {
      generate: (_q, docs) => {
        generateCalls += 1;
        return docs.map((doc) => doc.id).join(',');
      },
      rewrite: (q) => (rewriteProgresses ? `${q}+` : q),
      refine: (q, docs, g, threshold) => docs.filter((doc) => g(q, doc) >= threshold),
      maxRetries: retries,
    },
  );
  ran = true;
};

// Invariant: [Module 03 §5.2](../../../modules/03-advanced-rag-patterns.md#52-corrective-rag-crag-retrieval-quality-gate)
// Citations are a subset of accepted evidence (grade >= tauLow) and an answer makes exactly one
// generation call; abstention makes zero generation calls and cites nothing; the gate never exceeds
// maxRetries + 1 attempts.
export const gateCitesAcceptedEvidenceWithinBudget = (): boolean =>
  result === undefined ||
  (result.attempts >= 1 &&
    result.attempts <= maxRetries + 1 &&
    (result.status === 'answered'
      ? result.answerCalls === 1 &&
        generateCalls === 1 &&
        result.citedIds.length > 0 &&
        result.citedIds.every((id) => (gradeById[id] ?? 0) >= 1)
      : result.answerCalls === 0 && generateCalls === 0 && result.citedIds.length === 0));
