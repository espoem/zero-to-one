import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  quickSort3Way,
  quickSelect,
  shipWithinDays,
  bubbleSortWithStats,
  selectionSortWithStats,
  inversionCount,
  rotationStart,
  searchRotated,
} from './lib/sorting-and-selection.ts';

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

  it('property: rotated search agrees with a linear scan, also with duplicates', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 0, max: 6 }), { maxLength: 12 }),
        fc.nat(20),
        fc.integer({ min: -1, max: 7 }),
        (values, shift, target) => {
          const sorted = values.toSorted((a, b) => a - b);
          const cut = sorted.length === 0 ? 0 : shift % sorted.length;
          const rotated = [...sorted.slice(cut), ...sorted.slice(0, cut)];

          const start = rotationStart(rotated);
          assert.deepEqual([...rotated.slice(start), ...rotated.slice(0, start)], sorted);

          const found = searchRotated(rotated, target);
          assert.equal(found !== -1, rotated.includes(target));
          if (found !== -1) assert.equal(rotated[found], target);
        },
      ),
      { numRuns: 500 },
    );
  });

  it('duplicates hide the boundary from a comparison with the last element', () => {
    const firstTrue = (arr: number[]) => {
      let left = 0;
      let right = arr.length - 1;
      while (left < right) {
        const mid = Math.floor((left + right) / 2);
        if (arr[mid]! <= arr.at(-1)!) right = mid;
        else left = mid + 1;
      }
      return left;
    };
    assert.equal(firstTrue([4, 5, 6, 1, 2]), 3);
    assert.equal(firstTrue([1, 1, 1, 0, 1]), 0); // T T T T T: the boundary is invisible
    assert.equal(rotationStart([1, 1, 1, 0, 1]), 3);
  });

  it('removing an equal last element must not remove the start of the order', () => {
    assert.equal(rotationStart([1, 1, 2, 1]), 3);
  });
});
