/**
 * 0/1 Knapsack with 1-D space optimization (reverse loop).
 * Time: O(n * W), Space: O(W).
 */
export function knapsack01(weights: number[], values: number[], capacity: number): number {
  const dp = new Array<number>(capacity + 1).fill(0);
  for (let i = 0; i < weights.length; i++) {
    const w = weights[i]!;
    const v = values[i]!;
    for (let cap = capacity; cap >= w; cap--) {
      dp[cap] = Math.max(dp[cap]!, dp[cap - w]! + v);
    }
  }
  return dp[capacity]!;
}

/**
 * Unbounded Knapsack with 1-D space optimization (forward loop).
 * Time: O(n * W), Space: O(W).
 */
export function knapsackUnbounded(weights: number[], values: number[], capacity: number): number {
  const dp = new Array<number>(capacity + 1).fill(0);
  for (let i = 0; i < weights.length; i++) {
    const w = weights[i]!;
    const v = values[i]!;
    for (let cap = w; cap <= capacity; cap++) {
      dp[cap] = Math.max(dp[cap]!, dp[cap - w]! + v);
    }
  }
  return dp[capacity]!;
}

/**
 * Longest Increasing Subsequence via Patience Sorting.
 * Invariant: tails[i] stores the minimal tail of an increasing subsequence of length i + 1.
 * Time: O(n log n), Space: O(n).
 */
export function lengthOfLIS(nums: number[]): number {
  if (nums.length === 0) return 0;
  const tails: number[] = [];

  for (const x of nums) {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const mid = lo + ((hi - lo) >>> 1);
      if (tails[mid]! >= x) {
        hi = mid;
      } else {
        lo = mid + 1;
      }
    }
    if (lo === tails.length) {
      tails.push(x);
    } else {
      tails[lo] = x;
    }
  }
  return tails.length;
}

/**
 * Naive O(n^2) LIS for property testing verification oracle.
 */
export function naiveLIS(nums: number[]): number {
  if (nums.length === 0) return 0;
  const dp = new Array<number>(nums.length).fill(1);
  let maxLen = 1;
  for (let i = 0; i < nums.length; i++) {
    for (let j = 0; j < i; j++) {
      if (nums[j]! < nums[i]!) {
        dp[i] = Math.max(dp[i]!, dp[j]! + 1);
      }
    }
    maxLen = Math.max(maxLen, dp[i]!);
  }
  return maxLen;
}

/**
 * Longest Common Subsequence (LCS) with O(min(m, n)) rolling row space.
 * Time: O(m * n), Space: O(min(m, n)).
 */
export function longestCommonSubsequence(s1: string, s2: string): number {
  if (s1.length < s2.length) {
    return longestCommonSubsequence(s2, s1);
  }
  const m = s1.length;
  const n = s2.length;
  let prev = new Array<number>(n + 1).fill(0);
  let curr = new Array<number>(n + 1).fill(0);

  for (let i = 1; i <= m; i++) {
    const c1 = s1.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      if (c1 === s2.charCodeAt(j - 1)) {
        curr[j] = prev[j - 1]! + 1;
      } else {
        curr[j] = Math.max(prev[j]!, curr[j - 1]!);
      }
    }
    const temp = prev;
    prev = curr;
    curr = temp;
  }
  return prev[n]!;
}

/**
 * Levenshtein Edit Distance.
 * Time: O(m * n), Space: O(n).
 */
export function levenshteinDistance(s1: string, s2: string): number {
  const m = s1.length;
  const n = s2.length;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  let curr = new Array<number>(n + 1).fill(0);

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      if (s1[i - 1] === s2[j - 1]) {
        curr[j] = prev[j - 1]!;
      } else {
        curr[j] =
          1 +
          Math.min(
            prev[j]!, // Delete
            curr[j - 1]!, // Insert
            prev[j - 1]!, // Replace
          );
      }
    }
    const temp = prev;
    prev = curr;
    curr = temp;
  }
  return prev[n]!;
}

/**
 * Held-Karp Bitmask DP for Traveling Salesperson Problem (TSP).
 * Returns min tour cost starting at vertex 0, visiting all n nodes, and returning to 0.
 * Time: O(n^2 * 2^n), Space: O(n * 2^n).
 */
export function tspHeldKarp(dist: number[][]): number {
  const n = dist.length;
  if (n <= 1) return 0;
  const numStates = 1 << n;
  const INF = 1e9;
  // Flat typed-array memo indexed by mask * n + u to avoid nested-array GC churn.
  const memo = new Float64Array(numStates * n).fill(-1);

  function solve(mask: number, u: number): number {
    // If all vertices visited, return to start (0)
    if (mask === numStates - 1) {
      return dist[u]![0]!;
    }
    const idx = mask * n + u;
    if (memo[idx]! !== -1) {
      return memo[idx]!;
    }

    let minCost = INF;
    for (let v = 0; v < n; v++) {
      if ((mask & (1 << v)) === 0) {
        const cost = dist[u]![v]! + solve(mask | (1 << v), v);
        minCost = Math.min(minCost, cost);
      }
    }
    memo[idx] = minCost;
    return minCost;
  }

  return solve(1, 0); // start at node 0 with mask 1 (bit 0 set)
}
