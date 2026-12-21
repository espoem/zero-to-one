import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';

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

describe('Module 04: Sorting, Selection & Monotone Predicate Search', () => {
  it('3-way Quicksort sorts arrays with high duplicate density efficiently', () => {
    const data = [4, 2, 4, 3, 4, 1, 4, 2, 4, 4];
    quickSort3Way(data);
    assert.deepEqual(data, [1, 2, 2, 3, 4, 4, 4, 4, 4, 4]);
  });

  it('Quickselect accurately finds the k-th smallest element in O(n) average time', () => {
    const data = [7, 10, 4, 3, 20, 15]; // Sorted: [3, 4, 7, 10, 15, 20]

    assert.equal(quickSelect([...data], 0), 3); // 1st smallest
    assert.equal(quickSelect([...data], 1), 4); // 2nd smallest
    assert.equal(quickSelect([...data], 2), 7); // 3rd smallest
    assert.equal(quickSelect([...data], 3), 10); // 4th smallest
    assert.equal(quickSelect([...data], 5), 20); // Largest
  });

  it('Binary Search on Answer solves the package shipping capacity problem correctly', () => {
    // Packages: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], Days = 5
    // Capacity 15 ships: [1..5] (15), [6, 7] (13), [8] (8), [9] (9), [10] (10) in 5 days
    const weights = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    assert.equal(shipWithinDays(weights, 5), 15);
  });

  it('property test: 3-way Quicksort always matches native Array.prototype.sort()', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: -1000, max: 1000 })), (rawArray) => {
        const copy1 = [...rawArray];
        const copy2 = [...rawArray];

        quickSort3Way(copy1);
        copy2.sort((a, b) => a - b);

        assert.deepEqual(copy1, copy2);
      }),
      { numRuns: 150 },
    );
  });
});

type SortStats = { comparisons: number; swaps: number };

function bubbleSortWithStats<T>(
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

function selectionSortWithStats<T>(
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

describe('Module 04 delta: elementary bubble and selection sort invariants', () => {
  const asc = (a: number, b: number): number => a - b;

  it('bubble sort uses n-1 comparisons on sorted input and n(n-1)/2 on reversed input with early exit', () => {
    const sorted = bubbleSortWithStats([1, 2, 3, 4], asc);
    assert.deepEqual(sorted.sorted, [1, 2, 3, 4]);
    assert.deepEqual(sorted.stats, { comparisons: 3, swaps: 0 });

    const reversed = bubbleSortWithStats([4, 3, 2, 1], asc);
    assert.deepEqual(reversed.sorted, [1, 2, 3, 4]);
    assert.deepEqual(reversed.stats, { comparisons: 6, swaps: 6 });
  });

  it('selection sort always performs n(n-1)/2 comparisons and at most n-1 exchanges', () => {
    for (const input of [
      [1, 2, 3, 4],
      [4, 3, 2, 1],
      [3, 1, 4, 2],
    ]) {
      const result = selectionSortWithStats(input, asc);
      assert.deepEqual(
        result.sorted,
        [1, 2, 3, 4].slice(0, input.length).sort((a, b) => a - b),
      );
      assert.equal(result.stats.comparisons, (input.length * (input.length - 1)) / 2);
      assert.ok(result.stats.swaps <= input.length - 1);
    }
  });

  it('selection sort is unstable in-place: equal key 2 changes relative order', () => {
    const input = [
      { key: 2, id: 'a' },
      { key: 2, id: 'b' },
      { key: 1, id: 'c' },
    ];
    const result = selectionSortWithStats(input, (x, y) => x.key - y.key);
    assert.deepEqual(
      result.sorted.map((item) => `${item.key}:${item.id}`),
      ['1:c', '2:b', '2:a'],
    );
  });

  it('property: bubble and selection match native order; bubble is stable on tagged equal keys', () => {
    fc.assert(
      fc.property(
        fc
          .array(fc.integer({ min: -20, max: 20 }), { maxLength: 40 })
          .map((keys) => keys.map((key, id) => ({ key, id }))),
        (raw) => {
          const byKey = (a: { key: number }, b: { key: number }): number => a.key - b.key;
          const expectedKeys = raw.map((item) => item.key).sort((a, b) => a - b);

          const bubble = bubbleSortWithStats(raw, byKey);
          assert.deepEqual(
            bubble.sorted.map((item) => item.key),
            expectedKeys,
          );
          assert.equal(bubble.stats.swaps <= (raw.length * (raw.length - 1)) / 2, true);

          const selection = selectionSortWithStats(raw, byKey);
          assert.deepEqual(
            selection.sorted.map((item) => item.key),
            expectedKeys,
          );
          const expectedComparisons = raw.length < 2 ? 0 : (raw.length * (raw.length - 1)) / 2;
          assert.equal(selection.stats.comparisons, expectedComparisons);

          // Bubble sort stability: among equal keys, input order of ids is preserved.
          for (let i = 1; i < bubble.sorted.length; i++) {
            const prev = bubble.sorted[i - 1]!;
            const cur = bubble.sorted[i]!;
            if (prev.key === cur.key) assert.ok(prev.id < cur.id);
          }
        },
      ),
      { numRuns: 120 },
    );
  });
});

function inversionCount(keys: readonly number[]): number {
  let inversions = 0;
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      if (keys[i]! > keys[j]!) inversions += 1;
    }
  }
  return inversions;
}

describe('Module 04 delta: exact elementary-sort counts and deterministic edges', () => {
  const asc = (a: number, b: number): number => a - b;

  it('parameterized exact counts over sizes 2, 5, and 17 for sorted and reversed inputs', () => {
    for (const size of [2, 5, 17]) {
      const sorted = Array.from({ length: size }, (_, i) => i + 1);
      const reversed = Array.from({ length: size }, (_, i) => size - i);

      const bubbleSorted = bubbleSortWithStats(sorted, asc);
      assert.deepEqual(bubbleSorted.sorted, sorted);
      assert.deepEqual(bubbleSorted.stats, { comparisons: size - 1, swaps: 0 });

      const bubbleReversed = bubbleSortWithStats(reversed, asc);
      assert.deepEqual(bubbleReversed.sorted, sorted);
      assert.deepEqual(bubbleReversed.stats, {
        comparisons: (size * (size - 1)) / 2,
        swaps: (size * (size - 1)) / 2,
      });

      const selectionSorted = selectionSortWithStats(sorted, asc);
      assert.deepEqual(selectionSorted.sorted, sorted);
      assert.deepEqual(selectionSorted.stats, {
        comparisons: (size * (size - 1)) / 2,
        swaps: 0,
      });

      const selectionReversed = selectionSortWithStats(reversed, asc);
      assert.deepEqual(selectionReversed.sorted, sorted);
      assert.deepEqual(selectionReversed.stats, {
        comparisons: (size * (size - 1)) / 2,
        swaps: Math.floor(size / 2),
      });
    }
  });

  it('handles deterministic edge cases: empty, one element, all equal, and duplicates', () => {
    for (const input of [[], [7]] as number[][]) {
      assert.deepEqual(bubbleSortWithStats(input, asc).stats, { comparisons: 0, swaps: 0 });
      assert.deepEqual(selectionSortWithStats(input, asc).stats, { comparisons: 0, swaps: 0 });
    }
    assert.deepEqual(bubbleSortWithStats([2, 2, 2, 2], asc).stats, { comparisons: 3, swaps: 0 });
    assert.deepEqual(selectionSortWithStats([2, 2, 2, 2], asc).stats, {
      comparisons: 6,
      swaps: 0,
    });
    assert.deepEqual(bubbleSortWithStats([2, 1, 2], asc).stats, { comparisons: 3, swaps: 1 });
    assert.deepEqual(selectionSortWithStats([2, 1, 2], asc).stats, {
      comparisons: 3,
      swaps: 1,
    });
  });

  it('property: bubble swaps equal the inversion count and selection swaps stay bounded', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: -10, max: 10 }), { maxLength: 30 }), (keys) => {
        const bubble = bubbleSortWithStats(keys, asc);
        assert.equal(bubble.stats.swaps, inversionCount(keys));
        const selection = selectionSortWithStats(keys, asc);
        assert.ok(selection.stats.swaps <= Math.max(0, keys.length - 1));
        assert.equal(
          selection.stats.comparisons,
          keys.length < 2 ? 0 : (keys.length * (keys.length - 1)) / 2,
        );
      }),
      { numRuns: 150 },
    );
  });
});
