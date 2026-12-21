import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import {
  swipeMaxOverlap,
  activeSetAt,
  sweepActiveSets,
  buildTree,
  lcaClimb,
  BinaryLifting,
  wordBreakDp,
  maxWeightIndependentSet,
} from './lib/05b-sweep-line-lca-and-tree-dp.ts';
import type { Interval } from './lib/05b-sweep-line-lca-and-tree-dp.ts';

describe('Module 05b: sweep line, LCA, Word Break, and tree DP', () => {
  it('sweep-line peak and active sets match brute force including touching half-open intervals', () => {
    const intervals: Interval[] = [
      { id: 'a', start: 0, end: 2 },
      { id: 'b', start: 2, end: 4 },
      { id: 'c', start: 1, end: 3 },
    ];
    assert.equal(swipeMaxOverlap(intervals), 2);
    assert.equal(sweepActiveSets(intervals), true);
    assert.deepEqual(activeSetAt(intervals, 2), ['b', 'c']);

    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            id: fc.integer({ min: 0, max: 100 }),
            start: fc.integer({ min: -5, max: 10 }),
            length: fc.integer({ min: 1, max: 8 }),
          }),
          { maxLength: 12 },
        ),
        (raw) => {
          const unique = new Map<string, Interval>();
          for (const item of raw) {
            unique.set(String(item.id), {
              id: String(item.id),
              start: item.start,
              end: item.start + item.length,
            });
          }
          const list = [...unique.values()];
          assert.equal(sweepActiveSets(list), true);
          const maxDepth = Math.max(
            0,
            ...list
              .flatMap((i) => [i.start, i.end - 1])
              .map((x) => activeSetAt(list, x + 0.5).length),
          );
          assert.equal(swipeMaxOverlap(list), maxDepth);
        },
      ),
      { numRuns: 120 },
    );
  });

  it('binary lifting agrees with parent climbing on random trees and preserves the LCA ancestor invariant', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 40 }),
        fc.array(fc.integer({ min: 0, max: 40 }), { maxLength: 40 }),
        (n, rawParents) => {
          const parent = new Array<number>(n).fill(0);
          for (let v = 1; v < n; v++) {
            parent[v] = (rawParents[v] ?? 0) % v;
          }
          const tree = buildTree(n, parent);
          const lifting = new BinaryLifting(tree);
          const ancestor = (u: number, v: number): boolean => {
            let cur = u;
            while (cur !== 0) {
              if (cur === v) return true;
              cur = tree.parent[cur]!;
            }
            return v === 0;
          };
          for (let i = 0; i < 8; i++) {
            const u = (rawParents[i] ?? i) % n;
            const v = (rawParents[i + 7] ?? i + 1) % n;
            const expected = lcaClimb(tree, u, v);
            const actual = lifting.lca(u, v);
            assert.equal(actual, expected);
            assert.ok(ancestor(u, actual) && ancestor(v, actual));
          }
        },
      ),
      { numRuns: 80 },
    );
  });

  it('Word Break DP handles canonical and negative cases', () => {
    assert.equal(wordBreakDp('leetcode', ['leet', 'code']), true);
    assert.equal(wordBreakDp('applepenapple', ['apple', 'pen']), true);
    assert.equal(wordBreakDp('catsandog', ['cats', 'dog', 'sand', 'and', 'cat']), false);
    assert.equal(wordBreakDp('', ['a']), true);
  });

  it('tree DP computes maximum-weight independent set on a sample tree', () => {
    // Root 0 (w=3) children 1 (w=2), 2 (w=5); 1 has child 3 (w=4).
    // Optimal: skip root, skip node 1, take node 3 and node 2 => 4 + 5 = 9.
    const weights = [3, 2, 5, 4];
    const children = [[1, 2], [3], [], []];
    assert.equal(maxWeightIndependentSet(weights, children), 9);
    assert.equal(maxWeightIndependentSet([1], [[]]), 1);
  });
});
