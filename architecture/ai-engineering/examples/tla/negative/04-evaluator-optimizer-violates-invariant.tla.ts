// Seeded-bug spec (expected exit 12): the mutant runEvaluatorOptimizer regenerates on the final iteration, so loopIsBoundedAndAcceptsOnlyPassingDrafts fails.
// Bounds: maxIter in {1, 2, 3}; the evaluator passes once the draft length reaches passAt in {0, 1, 2, 3, 4};
// the generator either appends one character (progress) or returns the same draft (stall); one run per
// configuration.
// Unmodeled: real model calls, rubric content, critic injection, oscillation between distinct drafts.
// Implementation: architecture/ai-engineering/examples/lib/06-production-patterns.ts (runEvaluatorOptimizer).
import { runEvaluatorOptimizer } from './mutants/evaluator-optimizer-extra-generation.ts';
import type { OptimizerResult } from '../../lib/06-production-patterns.ts';

let ran = false;
let maxIter = 0;
let passAt = 0;
let generatorCalls = 0;
let result: OptimizerResult | undefined = undefined;

export const runLoop = (
  iterations: 1 | 2 | 3,
  threshold: 0 | 1 | 2 | 3 | 4,
  progresses: boolean,
) => {
  if (ran) return;
  maxIter = iterations;
  passAt = threshold;
  result = runEvaluatorOptimizer(
    'objective',
    '',
    (_objective, draft) => {
      generatorCalls += 1;
      return progresses ? `${draft}x` : draft;
    },
    (_objective, draft) => ({ passed: draft.length >= threshold, feedback: 'longer' }),
    iterations,
  );
  ran = true;
};

// Invariant: [Module 04 §4.1.1](../../../modules/04-agent-harness-and-orchestration-engineering.md#411-evaluatoroptimizer-mechanics-and-failure-modes)
// The loop respects the hard maxIter ceiling (at most maxIter evaluations and maxIter - 1
// regenerations) and only accepts a draft the critic passed.
export const loopIsBoundedAndAcceptsOnlyPassingDrafts = (): boolean =>
  result === undefined ||
  (result.iterations <= maxIter &&
    generatorCalls <= maxIter - 1 &&
    result.totalCalls === generatorCalls + 1 &&
    (!result.passed || result.draft.length >= passAt));
