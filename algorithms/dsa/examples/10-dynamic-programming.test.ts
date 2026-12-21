import test from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  knapsack01,
  knapsackUnbounded,
  lengthOfLIS,
  naiveLIS,
  longestCommonSubsequence,
  levenshteinDistance,
  tspHeldKarp,
} from './lib/10-dynamic-programming.ts';

test('Module 10: Dynamic Programming: Foundations to Advanced Dimensions', async (t) => {
  await t.test('0/1 Knapsack vs Unbounded Knapsack semantics', () => {
    const weights = [2, 3, 4];
    const values = [3, 4, 5];
    const capacity = 5;

    // 0/1: Best is items 0 & 1 (weight 2+3=5, value 3+4=7)
    const val01 = knapsack01(weights, values, capacity);
    assert.equal(val01, 7);

    // Unbounded: Best is item 0 taken twice (weight 2*2=4, value 3*2=6) or item 0 + 1 (val 7)
    assert.equal(knapsack01([2], [3], 6), 3);
    assert.equal(knapsackUnbounded([2], [3], 6), 9);
  });

  await t.test('Longest Increasing Subsequence O(n log n) Patience Sorting', () => {
    const nums = [10, 9, 2, 5, 3, 7, 101, 18];
    assert.equal(lengthOfLIS(nums), 4);
    assert.equal(lengthOfLIS([0, 1, 0, 3, 2, 3]), 4);
    assert.equal(lengthOfLIS([7, 7, 7, 7]), 1);
    assert.equal(lengthOfLIS([]), 0);
  });

  await t.test('String DP: LCS and Levenshtein Edit Distance', () => {
    assert.equal(longestCommonSubsequence('abcde', 'ace'), 3);
    assert.equal(longestCommonSubsequence('abc', 'abc'), 3);
    assert.equal(longestCommonSubsequence('abc', 'def'), 0);

    assert.equal(levenshteinDistance('horse', 'ros'), 3);
    assert.equal(levenshteinDistance('intention', 'execution'), 5);
    assert.equal(levenshteinDistance('', 'hello'), 5);
    assert.equal(levenshteinDistance('hello', 'hello'), 0);
  });

  await t.test('Held-Karp Bitmask DP for TSP', () => {
    const dist = [
      [0, 10, 15, 20],
      [10, 0, 35, 25],
      [15, 35, 0, 30],
      [20, 25, 30, 0],
    ];
    assert.equal(tspHeldKarp(dist), 80);
  });

  await t.test('Property test: O(n log n) LIS equals naive O(n^2) LIS oracle', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: -100, max: 100 }), { minLength: 0, maxLength: 50 }),
        (nums) => {
          const expected = naiveLIS(nums);
          const actual = lengthOfLIS(nums);
          return expected === actual;
        },
      ),
      { seed: 42, numRuns: 100 },
    );
  });
});
