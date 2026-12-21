import { CircularDeque } from './02-linear-structures-and-deque.ts';

// Sliding Window Maximum using Monotonic Decreasing Deque in O(n) time
export function maxSlidingWindow(nums: number[], k: number): number[] {
  if (nums.length === 0 || k === 0) return [];
  const result: number[] = [];
  const deque = new CircularDeque<number>(); // Stores indices, O(1) at both ends

  for (let i = 0; i < nums.length; i++) {
    // 1. Remove indices that are outside the current window
    while ((deque.peekFront() ?? Infinity) <= i - k) {
      deque.popFront();
    }

    // 2. Maintain monotonic decreasing order: pop elements smaller than current
    while (deque.peekBack() !== undefined && nums[deque.peekBack()!]! <= nums[i]!) {
      deque.popBack();
    }

    // 3. Push current index
    deque.pushBack(i);

    // 4. Record max once first window of size k is complete
    if (i >= k - 1) {
      result.push(nums[deque.peekFront()!]!);
    }
  }

  return result;
}

// Subarray Sum Equals K using Prefix Sums + Hash Map (handles negative integers)
export function subarraySum(nums: number[], k: number): number {
  let count = 0;
  let prefixSum = 0;
  const prefixMap = new Map<number, number>();
  prefixMap.set(0, 1); // Base case: prefix before index 0 has sum 0

  for (const num of nums) {
    prefixSum += num;
    const complement = prefixSum - k;
    if (prefixMap.has(complement)) {
      count += prefixMap.get(complement)!;
    }
    prefixMap.set(prefixSum, (prefixMap.get(prefixSum) ?? 0) + 1);
  }

  return count;
}

// Cyclic Sort: In-place O(n) sorting of numbers in range [1, n] in O(1) space
export function cyclicSort(nums: number[]): void {
  let i = 0;
  while (i < nums.length) {
    const correctIdx = nums[i]! - 1;
    if (nums[i]! > 0 && nums[i]! <= nums.length && nums[i]! !== nums[correctIdx]) {
      [nums[i], nums[correctIdx]] = [nums[correctIdx]!, nums[i]!];
    } else {
      i++;
    }
  }
}

// Kadane's Algorithm: O(n) Maximum Subarray Sum
export function maxSubArray(nums: number[]): number {
  let currentSum = nums[0]!;
  let maxSum = nums[0]!;

  for (let i = 1; i < nums.length; i++) {
    currentSum = Math.max(nums[i]!, currentSum + nums[i]!);
    maxSum = Math.max(maxSum, currentSum);
  }

  return maxSum;
}
