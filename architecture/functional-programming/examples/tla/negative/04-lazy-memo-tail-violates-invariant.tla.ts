// Seeded bug: lazyCons omits cachedTail guard, violating tailEvaluatedAtMostOnce (expected exit 12).
// Bounds: one LazyStream Cons node created with local counters; three sequential force operations
// op1, op2, op3 drawn from 'head' | 'tail'; head and tail callbacks return integer constants.
// Unmodeled: recursive infinite streams, exceptions thrown inside thunks, GC head retention.
// Implementation: architecture/functional-programming/examples/lib/02-laziness-and-state.ts (lazyCons).
import { Empty, lazyCons } from './mutants/04-lazy-memo-no-tail-cache.ts';

let ran = false;
let headForced = false;
let tailForced = false;
let headEvals = 0;
let tailEvals = 0;
let sameTailRef = true;
let sameHeadVal = true;

export const probeMemo = (
  op1: 'head' | 'tail',
  op2: 'head' | 'tail',
  op3: 'head' | 'tail',
): void => {
  if (ran) return;
  const s = lazyCons(
    () => {
      headEvals += 1;
      return headEvals;
    },
    () => {
      tailEvals += 1;
      return lazyCons(
        () => tailEvals,
        () => Empty,
      );
    },
  );
  if (s.tag !== 'Cons') return;

  const ops: readonly ('head' | 'tail')[] = [op1, op2, op3];
  let firstHead: number | undefined = undefined;
  let firstTail: object | undefined = undefined;

  for (const op of ops) {
    if (op === 'head') {
      headForced = true;
      const v = s.head();
      if (firstHead === undefined) firstHead = v;
      else if (firstHead !== v) sameHeadVal = false;
    } else {
      tailForced = true;
      const t = s.tail();
      if (firstTail === undefined) firstTail = t;
      else if (firstTail !== t) sameTailRef = false;
    }
  }
  ran = true;
};

// Invariant: [Module 04 §2](../../../modules/04-strictness-laziness-and-corecursion.md#2-thunks-and-memoised-lazy-lists-lazylist)
// Call-by-need memoizes head thunks so repeated reads evaluate head at most once and return identical values.
export const headEvaluatedAtMostOnce = (): boolean =>
  headEvals === (headForced ? 1 : 0) && sameHeadVal;

// Invariant: [Module 04 §2](../../../modules/04-strictness-laziness-and-corecursion.md#2-thunks-and-memoised-lazy-lists-lazylist)
// Call-by-need memoizes tail thunks so repeated reads evaluate tail at most once and share the same tail object.
export const tailEvaluatedAtMostOnce = (): boolean =>
  tailEvals === (tailForced ? 1 : 0) && sameTailRef;
