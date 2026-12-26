// Quicksort with 3-Way Dutch National Flag Partitioning
export function quickSort3Way(arr: number[], low = 0, high = arr.length - 1): void {
  if (low >= high) return;

  // Randomized pivot selection to avoid adversarial O(n^2)
  const pivotIdx = low + Math.floor(Math.random() * (high - low + 1));
  const pivot = arr[pivotIdx]!;
  [arr[low], arr[pivotIdx]] = [arr[pivotIdx]!, arr[low]!];

  let lt = low; // arr[low ... lt - 1] < pivot
  let i = low + 1; // arr[lt ... i - 1] === pivot
  let gt = high; // arr[gt + 1 ... high] > pivot

  while (i <= gt) {
    if (arr[i]! < pivot) {
      [arr[lt], arr[i]] = [arr[i]!, arr[lt]!];
      lt++;
      i++;
    } else if (arr[i]! > pivot) {
      [arr[i], arr[gt]] = [arr[gt]!, arr[i]!];
      gt--;
    } else {
      i++;
    }
  }

  quickSort3Way(arr, low, lt - 1);
  quickSort3Way(arr, gt + 1, high);
}

// Quickselect: O(n) average time k-th smallest element finder (0-indexed)
export function quickSelect(arr: number[], k: number): number {
  let low = 0;
  let high = arr.length - 1;

  while (low <= high) {
    if (low === high) return arr[low]!;

    const pivotIdx = low + Math.floor(Math.random() * (high - low + 1));
    const pivot = arr[pivotIdx]!;
    [arr[low], arr[pivotIdx]] = [arr[pivotIdx]!, arr[low]!];

    let lt = low;
    let i = low + 1;
    let gt = high;

    while (i <= gt) {
      if (arr[i]! < pivot) {
        [arr[lt], arr[i]] = [arr[i]!, arr[lt]!];
        lt++;
        i++;
      } else if (arr[i]! > pivot) {
        [arr[i], arr[gt]] = [arr[gt]!, arr[i]!];
        gt--;
      } else {
        i++;
      }
    }

    // After 3-way partition:
    // arr[low ... lt-1] < pivot
    // arr[lt ... gt] === pivot
    // arr[gt+1 ... high] > pivot
    if (k < lt) {
      high = lt - 1;
    } else if (k > gt) {
      low = gt + 1;
    } else {
      return arr[k]!;
    }
  }
  throw new Error('k out of bounds');
}

// "Binary Search on Answer": Minimum capacity to ship packages within D days
export function shipWithinDays(weights: number[], days: number): number {
  let left = Math.max(...weights); // Lower bound: must carry at least the heaviest package
  let right = weights.reduce((sum, w) => sum + w, 0); // Upper bound: ship everything in 1 day

  // Monotonic predicate P(capacity): Can we ship within `days`?
  const canShip = (capacity: number): boolean => {
    let daysNeeded = 1;
    let currentLoad = 0;

    for (const w of weights) {
      if (currentLoad + w > capacity) {
        daysNeeded++;
        currentLoad = w;
      } else {
        currentLoad += w;
      }
    }
    return daysNeeded <= days;
  };

  while (left < right) {
    const mid = left + Math.floor((right - left) / 2);
    if (canShip(mid)) {
      right = mid; // Try smaller capacity
    } else {
      left = mid + 1; // Need larger capacity
    }
  }

  return left;
}

export type SortStats = { comparisons: number; swaps: number };

export function bubbleSortWithStats<T>(
  input: readonly T[],
  compare: (a: T, b: T) => number,
): { sorted: T[]; stats: SortStats } {
  const sorted = [...input];
  const stats: SortStats = { comparisons: 0, swaps: 0 };
  for (let pass = 0; pass < sorted.length - 1; pass++) {
    let swapped = false;
    for (let j = 0; j < sorted.length - 1 - pass; j++) {
      stats.comparisons += 1;
      if (compare(sorted[j]!, sorted[j + 1]!) > 0) {
        [sorted[j], sorted[j + 1]] = [sorted[j + 1]!, sorted[j]!];
        stats.swaps += 1;
        swapped = true;
      }
    }
    if (!swapped) break;
  }
  return { sorted, stats };
}

export function selectionSortWithStats<T>(
  input: readonly T[],
  compare: (a: T, b: T) => number,
): { sorted: T[]; stats: SortStats } {
  const sorted = [...input];
  const stats: SortStats = { comparisons: 0, swaps: 0 };
  for (let i = 0; i < sorted.length - 1; i++) {
    let min = i;
    for (let j = i + 1; j < sorted.length; j++) {
      stats.comparisons += 1;
      if (compare(sorted[j]!, sorted[min]!) < 0) min = j;
    }
    if (min !== i) {
      [sorted[i], sorted[min]] = [sorted[min]!, sorted[i]!];
      stats.swaps += 1;
    }
  }
  return { sorted, stats };
}

export function inversionCount(keys: readonly number[]): number {
  let inversions = 0;
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      if (keys[i]! > keys[j]!) inversions += 1;
    }
  }
  return inversions;
}

/** Index of the first element of the sorted order in a rotated sorted array (0 when empty). */
export function rotationStart(arr: readonly number[]): number {
  let left = 0;
  let right = Math.max(arr.length - 1, 0);
  while (left < right) {
    const mid = left + Math.floor((right - left) / 2);
    if (arr[mid]! > arr[right]!) {
      left = mid + 1; // the drop is to the right of mid
    } else if (arr[mid]! < arr[right]!) {
      right = mid; // mid can be the start itself
    } else {
      // Equal values say nothing about the side, so remove only one element.
      if (arr[right - 1]! > arr[right]!) return right;
      right--;
    }
  }
  return left;
}

/** Index of `target` in a rotated sorted array, or -1. */
export function searchRotated(arr: readonly number[], target: number): number {
  const n = arr.length;
  const start = rotationStart(arr);
  let left = 0;
  let right = n;
  while (left < right) {
    const mid = left + Math.floor((right - left) / 2);
    if (arr[(start + mid) % n]! < target) left = mid + 1;
    else right = mid;
  }
  const index = (start + left) % n;
  return left < n && arr[index] === target ? index : -1;
}
