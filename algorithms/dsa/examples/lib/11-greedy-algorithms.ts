export interface Interval {
  start: number;
  end: number;
}

/**
 * Interval Scheduling: Maximum non-overlapping intervals via Earliest Finish Time.
 * Time: O(n log n), Space: O(n).
 */
export function maxNonOverlappingIntervals(intervals: Interval[]): Interval[] {
  if (intervals.length === 0) return [];
  const sorted = [...intervals].sort((a, b) => a.end - b.end);
  const selected: Interval[] = [sorted[0]!];
  let lastEnd = sorted[0]!.end;

  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i]!.start >= lastEnd) {
      selected.push(sorted[i]!);
      lastEnd = sorted[i]!.end;
    }
  }
  return selected;
}

/**
 * Jump Game: Can reach last index?
 * Time: O(n), Space: O(1).
 */
export function canJump(nums: number[]): boolean {
  let maxReach = 0;
  for (let i = 0; i < nums.length; i++) {
    if (i > maxReach) return false;
    maxReach = Math.max(maxReach, i + nums[i]!);
    if (maxReach >= nums.length - 1) return true;
  }
  return true;
}

/**
 * Gas Station: Complete circular tour index.
 * Time: O(n), Space: O(1).
 */
export function canCompleteCircuit(gas: number[], cost: number[]): number {
  let totalGas = 0;
  let totalCost = 0;
  let tank = 0;
  let startIdx = 0;

  for (let i = 0; i < gas.length; i++) {
    totalGas += gas[i]!;
    totalCost += cost[i]!;
    tank += gas[i]! - cost[i]!;
    if (tank < 0) {
      startIdx = i + 1;
      tank = 0;
    }
  }
  return totalGas >= totalCost ? startIdx : -1;
}

/**
 * Fractional Knapsack: Greedy by value-to-weight ratio.
 * Time: O(n log n), Space: O(n).
 */
export function fractionalKnapsack(weights: number[], values: number[], capacity: number): number {
  interface Item {
    weight: number;
    value: number;
    ratio: number;
  }
  const items: Item[] = weights.map((w, i) => ({
    weight: w,
    value: values[i]!,
    ratio: values[i]! / w,
  }));
  items.sort((a, b) => b.ratio - a.ratio);

  let totalValue = 0;
  let remainingCap = capacity;

  for (const item of items) {
    if (remainingCap <= 0) break;
    if (item.weight <= remainingCap) {
      totalValue += item.value;
      remainingCap -= item.weight;
    } else {
      totalValue += item.ratio * remainingCap;
      remainingCap = 0;
    }
  }
  return totalValue;
}

/**
 * Coin Change comparison: Demonstrates greedy failure on arbitrary denominations.
 */
export function coinChangeGreedy(coins: number[], target: number): number | null {
  const sorted = [...coins].sort((a, b) => b - a);
  let count = 0;
  let rem = target;
  for (const c of sorted) {
    if (rem >= c) {
      const take = Math.floor(rem / c);
      count += take;
      rem -= take * c;
    }
  }
  return rem === 0 ? count : null;
}

export function coinChangeDP(coins: number[], target: number): number {
  const dp = new Array<number>(target + 1).fill(Infinity);
  dp[0] = 0;
  for (let i = 1; i <= target; i++) {
    for (const c of coins) {
      if (i >= c && dp[i - c]! !== Infinity) {
        dp[i] = Math.min(dp[i]!, dp[i - c]! + 1);
      }
    }
  }
  return dp[target]! === Infinity ? -1 : dp[target]!;
}
