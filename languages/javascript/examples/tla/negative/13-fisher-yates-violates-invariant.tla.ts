// Expected failure: exit 12 (violates resultIsPermutation because mutant overwrites instead of swapping).
// Bounds: one shuffle of the 3-element array [1, 2, 3]; the two random draws Fisher–Yates makes
// for n = 3 range over {0, 0.25, 0.5, 0.75} each (passed as quarters because
// TLA-ts numbers are integers in -3..3), which covers every swap index j for i = 2 and i = 1.
// Unmodeled: arrays longer than 3, uniformity of the output distribution (a statistical property,
// not a state invariant), and non-number elements.
// Implementation: languages/javascript/examples/lib/13-safe-merge-shuffle.js (shuffle).
import { shuffle } from './mutants/13-safe-merge-shuffle.js';

let result: number[] = [1, 2, 3];
let done = false;

export const shuffleOnce = (q1: 0 | 1 | 2 | 3, q2: 0 | 1 | 2 | 3) => {
  if (done) return;
  const draws = [q1 / 4, q2 / 4];
  let k = 0;
  result = shuffle([1, 2, 3], () => draws[k++] ?? 0);
  done = true;
};

// Invariant: [Module 13 §6](../../../modules/13-correctness-security-pitfalls.md#6-sorting) — a Fisher–Yates shuffle returns a permutation of its input.
export const resultIsPermutation = (): boolean =>
  result.length === 3 && [1, 2, 3].every((v) => result.filter((x) => x === v).length === 1);
