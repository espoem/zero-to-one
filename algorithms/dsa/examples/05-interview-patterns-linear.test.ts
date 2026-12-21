import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  maxSlidingWindow,
  subarraySum,
  cyclicSort,
  maxSubArray,
} from './lib/05-interview-patterns-linear.ts';

describe('Module 05: Interview Pattern Catalog (Linear & Pointers)', () => {
  it('Sliding Window Maximum computes running window maximums in O(n) time', () => {
    const nums = [1, 3, -1, -3, 5, 3, 6, 7];
    const k = 3;
    const expected = [3, 3, 5, 5, 6, 7];

    assert.deepEqual(maxSlidingWindow(nums, k), expected);
  });

  it('Subarray Sum Equals K correctly counts subarrays in arrays with negative numbers', () => {
    // Array: [1, -1, 1, 1, 1, -1], k = 2
    // Exactly 6 subarrays sum to 2: [0..3], [2..3], [1..4], [3..4], [0..5], [2..5]
    const nums = [1, -1, 1, 1, 1, -1];
    assert.equal(subarraySum(nums, 2), 6);

    // Negative target: exactly 2 subarrays sum to -2: [-2] and [1, -1, -2]
    assert.equal(subarraySum([1, -1, -2, 2], -2), 2);
  });

  it('Cyclic Sort sorts unsorted 1-to-N permutations in-place in O(n) time', () => {
    const nums = [3, 5, 2, 1, 4];
    cyclicSort(nums);
    assert.deepEqual(nums, [1, 2, 3, 4, 5]);
  });

  it("property test: Kadane's algorithm matches exhaustive O(n^2) brute force", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: -50, max: 50 }), { minLength: 1, maxLength: 30 }),
        (nums) => {
          const kadaneResult = maxSubArray(nums);

          // Ground-truth brute force O(n^2)
          let bruteMax = -Infinity;
          for (let start = 0; start < nums.length; start++) {
            let sum = 0;
            for (let end = start; end < nums.length; end++) {
              sum += nums[end]!;
              if (sum > bruteMax) bruteMax = sum;
            }
          }

          assert.equal(kadaneResult, bruteMax);
        },
      ),
      { numRuns: 150 },
    );
  });
});
