import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  totalNQueens,
  minSubsetSumDiff,
  karatsubaMultiply,
  closestPairDistance,
} from './lib/09-backtracking-and-divide-conquer.ts';

describe('Module 09: Recursion, Backtracking & Divide-and-Conquer', () => {
  it('N-Queens bitmask solver accurately computes distinct solutions for N=4 and N=8', () => {
    assert.equal(totalNQueens(4), 2);
    assert.equal(totalNQueens(8), 92);
    assert.equal(totalNQueens(1), 1);
  });

  it('Meet-in-the-Middle solves closest subset sum in O(2^(n/2) * n) time', () => {
    // Array of 20 elements (2^20 ~ 10^6 iterations)
    const nums = [5, 12, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97];
    const target = 500;

    const diff = minSubsetSumDiff(nums, target);
    assert.equal(diff, 0); // Exact subset exists
  });

  it('Karatsuba multiplication matches native BigInt multiplication', () => {
    const a = 12345678901234567890n;
    const b = 98765432109876543210n;

    assert.equal(karatsubaMultiply(a, b), a * b);
  });

  it('Closest Pair finds the minimum distance with the strip bound and matches brute force', () => {
    const points: [number, number][] = [
      [0, 0],
      [5, 1],
      [2, 2],
      [2.1, 2.1],
      [9, 9],
    ];
    assert.ok(Math.abs(closestPairDistance(points) - Math.hypot(0.1, 0.1)) < 1e-12);
    assert.equal(closestPairDistance([[0, 0]]), Infinity);

    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.integer({ min: -50, max: 50 }), fc.integer({ min: -50, max: 50 })), {
          minLength: 2,
          maxLength: 24,
        }),
        (pts) => {
          let brute = Infinity;
          for (let i = 0; i < pts.length; i++) {
            for (let j = i + 1; j < pts.length; j++) {
              brute = Math.min(brute, Math.hypot(pts[i]![0] - pts[j]![0], pts[i]![1] - pts[j]![1]));
            }
          }
          assert.ok(Math.abs(closestPairDistance(pts) - brute) < 1e-9);
        },
      ),
      { seed: 17, numRuns: 100 },
    );
  });

  it('property test: Karatsuba multiplication is mathematically identical to BigInt *', () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 0n, max: 1000000000000000n }),
        fc.bigInt({ min: 0n, max: 1000000000000000n }),
        (x, y) => {
          assert.equal(karatsubaMultiply(x, y), x * y);
        },
      ),
      { numRuns: 100 },
    );
  });
});
