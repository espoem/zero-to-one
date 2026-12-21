// Seeded-bug copy of runEvaluatorOptimizer (lib/06-production-patterns.ts) without the final-iteration break.
import type { OptimizerResult } from '../../../lib/06-production-patterns.ts';

export function runEvaluatorOptimizer(
  objective: string,
  initialDraft: string,
  generate: (objective: string, draft: string, feedback: string) => string,
  evaluate: (objective: string, draft: string) => { passed: boolean; feedback: string },
  maxIter: number,
): OptimizerResult {
  if (maxIter < 1) throw new RangeError('maxIter must be >= 1');
  let draft = initialDraft;
  let totalCalls = 1;
  for (let iteration = 1; iteration <= maxIter; iteration++) {
    const verdict = evaluate(objective, draft);
    if (verdict.passed) {
      return { passed: true, draft, iterations: iteration, totalCalls };
    }
    // SEEDED BUG: no final-iteration break, so the generator runs once more than the budget allows.
    const next = generate(objective, draft, verdict.feedback);
    totalCalls += 1;
    if (next === draft) break;
    draft = next;
  }
  return { passed: false, draft, iterations: maxIter, totalCalls };
}
