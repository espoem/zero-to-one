import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  MinHeap,
  TreeNode,
  morrisInOrder,
  MedianFinder,
  FenwickTree,
  Trie,
  largestK,
  mergeSorted,
} from './lib/trees-and-heaps.ts';

describe('Module 06: Trees, Heaps & Priority Queues', () => {
  it('MinHeap buildHeap constructs heap in linear time and extracts in sorted order', () => {
    const numbers = [9, 4, 7, 1, -2, 6, 5];
    const heap = MinHeap.fromArray(numbers);

    const sorted: number[] = [];
    while (heap.size > 0) {
      sorted.push(heap.pop()!);
    }

    assert.deepEqual(sorted, [-2, 1, 4, 5, 6, 7, 9]);
  });

  it('property: MinHeap extraction order matches a sorted oracle for arbitrary push sequences', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: -50, max: 50 }), { maxLength: 40 }), (values) => {
        const heap = new MinHeap<number>();
        for (const value of values) heap.push(value);
        assert.equal(heap.size, values.length);
        const sorted = [...values].sort((a, b) => a - b);
        for (const expected of sorted) {
          assert.equal(heap.peek(), expected);
          assert.equal(heap.pop(), expected);
        }
        assert.equal(heap.size, 0);
        assert.equal(heap.pop(), undefined);
      }),
      { seed: 13, numRuns: 120 },
    );
  });

  it('Morris In-Order Traversal visits BST in sorted order in O(1) auxiliary space', () => {
    // Construct BST:
    //       4
    //     /   \
    //    2     6
    //   / \   / \
    //  1   3 5   7
    const root = new TreeNode(4);
    root.left = new TreeNode(2);
    root.right = new TreeNode(6);
    root.left.left = new TreeNode(1);
    root.left.right = new TreeNode(3);
    root.right.left = new TreeNode(5);
    root.right.right = new TreeNode(7);

    const visited = morrisInOrder(root);
    assert.deepEqual(visited, [1, 2, 3, 4, 5, 6, 7]);
  });

  it('MedianFinder computes running stream medians via Two Heaps', () => {
    const mf = new MedianFinder();
    mf.addNum(1);
    assert.equal(mf.findMedian(), 1);
    mf.addNum(2);
    assert.equal(mf.findMedian(), 1.5);
    mf.addNum(3);
    assert.equal(mf.findMedian(), 2);
    mf.addNum(10);
    assert.equal(mf.findMedian(), 2.5);
    mf.addNum(4);
    assert.equal(mf.findMedian(), 3);
  });

  it('Fenwick Tree executes point updates and range sum queries accurately', () => {
    const bit = new FenwickTree(6);
    const initial = [1, 3, 5, 7, 9, 11];

    for (let i = 0; i < initial.length; i++) {
      bit.add(i, initial[i]!);
    }

    assert.equal(bit.rangeSum(0, 2), 1 + 3 + 5); // 9
    assert.equal(bit.rangeSum(1, 4), 3 + 5 + 7 + 9); // 24
    assert.equal(bit.rangeSum(0, 5), 36);

    // Update index 2 by adding 6 (5 -> 11)
    bit.add(2, 6);
    assert.equal(bit.rangeSum(0, 2), 1 + 3 + 11); // 15
    assert.equal(bit.rangeSum(2, 2), 11);
  });

  it('Trie correctly inserts, searches full words, and matches prefixes', () => {
    const trie = new Trie();
    trie.insert('apple');

    assert.equal(trie.search('apple'), true);
    assert.equal(trie.search('app'), false);
    assert.equal(trie.startsWith('app'), true);

    trie.insert('app');
    assert.equal(trie.search('app'), true);
  });

  it('property: largestK equals the first k values of the sorted input', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: -20, max: 20 })), fc.nat(12), (values, k) => {
        const expected = values.toSorted((a, b) => b - a).slice(0, k);
        assert.deepEqual(largestK(values, k), expected);
      }),
    );
  });

  it('largestK reads a stream once, so the input need not fit into memory', () => {
    function* stream() {
      for (let i = 0; i < 100_000; i++) yield (i * 7919) % 100_003;
    }
    const values = [...stream()].toSorted((a, b) => b - a);
    assert.deepEqual(largestK(stream(), 3), values.slice(0, 3));
    assert.throws(() => largestK([1], -1), RangeError);
  });

  it('property: mergeSorted equals sorting all lists together', () => {
    fc.assert(
      fc.property(
        fc.array(fc.array(fc.integer({ min: -20, max: 20 })), { maxLength: 6 }),
        (raw) => {
          const lists = raw.map((list) => list.toSorted((a, b) => a - b));
          assert.deepEqual(
            mergeSorted(lists),
            raw.flat().toSorted((a, b) => a - b),
          );
        },
      ),
    );
  });
});
