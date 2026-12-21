// Seeded bug: attempt leaves isCommitted unchanged, violating attemptResetsCommit (expected exit 12).
// Bounds: input sample drawn from 'abc' | 'abd' | 'x'; fixed grammar pLeft = flatMap(literal('ab'),
// () => literal('c')) and pRight = literal('abd'); one evaluation comparing or(pLeft, pRight) vs
// or(attempt(pLeft), pRight) at offset 0.
// Unmodeled: recursive grammars, Packrat memo tables, regex combinators, multi-frame error stacks.
// Implementation: architecture/functional-programming/examples/lib/04-parsers-and-monoids.ts (or, attempt, flatMap, literal).
import { attempt, flatMap, literal, or } from './mutants/08-parser-commit-broken-attempt.ts';

let ran = false;
let sample: 'abc' | 'abd' | 'x' = 'x';
let committedTag: 'Success' | 'Failure' = 'Failure';
let committedFlag = false;
let committedConsumed = 0;
let backtrackTag: 'Success' | 'Failure' = 'Failure';
let backtrackConsumed = 0;

export const parseSample = (input: 'abc' | 'abd' | 'x'): void => {
  if (ran) return;
  sample = input;
  const pLeft = flatMap(literal('ab'), () => literal('c'));
  const pRight = literal('abd');

  const rCommitted = or(pLeft, () => pRight)({ input, offset: 0 });
  committedTag = rCommitted.tag;
  if (rCommitted.tag === 'Failure') {
    committedFlag = rCommitted.isCommitted;
    committedConsumed = 0;
  } else {
    committedFlag = false;
    committedConsumed = rCommitted.consumed;
  }

  const rBacktrack = or(attempt(pLeft), () => pRight)({ input, offset: 0 });
  backtrackTag = rBacktrack.tag;
  backtrackConsumed = rBacktrack.tag === 'Success' ? rBacktrack.consumed : 0;
  ran = true;
};

// Invariant: [Module 08 §4](../../../modules/08-parser-combinators-and-algebraic-design.md#controlling-backtracking-committed-branches-and-attempt)
// After consuming 'ab' on 'abd', failure on 'c' commits the left branch and blocks fallback to pRight.
export const committedFailureBlocksFallback = (): boolean =>
  !ran ||
  (sample === 'abd'
    ? committedTag === 'Failure' && committedFlag
    : sample === 'abc'
      ? committedTag === 'Success' && committedConsumed === 3
      : committedTag === 'Failure' && !committedFlag);

// Invariant: [Module 08 §4](../../../modules/08-parser-combinators-and-algebraic-design.md#controlling-backtracking-committed-branches-and-attempt)
// Wrapping pLeft in attempt clears isCommitted on failure so or backtracks and matches 'abd'.
export const attemptResetsCommit = (): boolean =>
  !ran ||
  (sample === 'abd' || sample === 'abc'
    ? backtrackTag === 'Success' && backtrackConsumed === 3
    : backtrackTag === 'Failure');
