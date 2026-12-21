import assert from 'node:assert/strict';

// ---------------------------------------------------------------------------
// Master theorem classifier for T(n) = a T(n/b) + Theta(n^c log^k n)  (CLRS 4e §4.5)
// ---------------------------------------------------------------------------
export type MasterResult =
  | { kind: 'case1'; exponent: number; logPower: 0 }
  | { kind: 'case2'; exponent: number; logPower: number }
  | { kind: 'case3'; exponent: number; logPower: number }
  | { kind: 'gap'; reason: string };

export function classifyMaster(a: number, b: number, c: number, k: number): MasterResult {
  if (!(a >= 1) || !(b > 1)) throw new RangeError('need a >= 1, b > 1');
  const p = Math.log(a) / Math.log(b); // watershed exponent log_b a
  const eps = 1e-12;
  if (c < p - eps) return { kind: 'case1', exponent: p, logPower: 0 };
  if (Math.abs(c - p) <= eps) {
    // CLRS 4e Case 2 is stated for k >= 0 only.
    if (k >= 0) return { kind: 'case2', exponent: p, logPower: k + 1 };
    return {
      kind: 'gap',
      reason:
        'k < 0: f(n) is only polylog-smaller than the watershed; Case 2 as stated needs k >= 0',
    };
  }
  // c > p: polynomially larger. For f(n) = n^c log^k n the regularity condition holds
  // (a f(n/b) = a b^-c n^c log^k(n/b) <= (a / b^c + o(1)) f(n) and a / b^c < 1 because c > log_b a).
  return { kind: 'case3', exponent: c, logPower: k };
}

export function exactPowerRecurrence(
  a: number,
  base: number,
  f: (n: number) => number,
  maxJ: number,
): number[] {
  // T(1) = base, T(2^j) = a * T(2^(j-1)) + f(2^j)   (b = 2, exact powers of two only)
  const t: number[] = [base];
  for (let j = 1; j <= maxJ; j++) t.push(a * t[j - 1]! + f(2 ** j));
  return t;
}

export { ShrinkingArray } from './01c-shrinking-array.ts';

export function akraBazziP(terms: Array<[a: number, b: number]>): number {
  // unique p with sum a_i b_i^p = 1; the sum is strictly decreasing in p when every 0 < b_i < 1.
  let lo = -10;
  let hi = 10;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    const s = terms.reduce((acc, [a, b]) => acc + a * b ** mid, 0);
    if (s > 1) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

// ---------------------------------------------------------------------------
// Insertion sort with an executable loop invariant (CLRS 4e §2.1)
// ---------------------------------------------------------------------------
export function insertionSortChecked(input: readonly number[]): {
  sorted: number[];
  comparisons: number;
} {
  const A = input.slice();
  let comparisons = 0;
  const original = input.slice();
  for (let j = 1; j < A.length; j++) {
    // Invariant: A[0..j) is a sorted permutation of original[0..j)
    const prefix = A.slice(0, j);
    assert.deepEqual(
      prefix,
      prefix.slice().sort((x, y) => x - y),
      'prefix sorted at loop top',
    );
    assert.deepEqual(
      prefix.slice().sort((x, y) => x - y),
      original.slice(0, j).sort((x, y) => x - y),
      'prefix is a permutation',
    );
    const key = A[j]!;
    let i = j - 1;
    while (i >= 0) {
      comparisons++;
      if (A[i]! > key) {
        A[i + 1] = A[i]!;
        i--;
      } else break;
    }
    A[i + 1] = key;
  }
  return { sorted: A, comparisons };
}
