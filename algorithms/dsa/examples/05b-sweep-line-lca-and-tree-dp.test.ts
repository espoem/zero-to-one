import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';

interface Interval {
  id: string;
  start: number;
  end: number;
}

function swipeMaxOverlap(intervals: readonly Interval[]): number {
  const events: Array<{ coordinate: number; delta: number }> = [];
  for (const interval of intervals) {
    events.push({ coordinate: interval.start, delta: 1 });
    events.push({ coordinate: interval.end, delta: -1 });
  }
  events.sort((a, b) => a.coordinate - b.coordinate || a.delta - b.delta);
  let active = 0;
  let peak = 0;
  for (const event of events) {
    active += event.delta;
    peak = Math.max(peak, active);
  }
  return peak;
}

function activeSetAt(intervals: readonly Interval[], x: number): string[] {
  return intervals
    .filter((interval) => interval.start <= x && x < interval.end)
    .map((interval) => interval.id)
    .sort();
}

function sweepActiveSets(intervals: readonly Interval[]): boolean {
  const coordinates = [...new Set(intervals.flatMap((i) => [i.start, i.end]))].sort(
    (a, b) => a - b,
  );
  for (const coordinate of coordinates) {
    const probe = coordinate + 0.5;
    const active = intervals
      .filter((interval) => interval.start <= probe && probe < interval.end)
      .map((interval) => interval.id)
      .sort();
    assert.deepEqual(active, activeSetAt(intervals, probe));
  }
  return true;
}

interface Tree {
  parent: number[];
  depth: number[];
  children: number[][];
}

function buildTree(n: number, parent: number[]): Tree {
  const children = Array.from({ length: n }, () => [] as number[]);
  const depth = new Array<number>(n).fill(0);
  for (let v = 1; v < n; v++) {
    children[parent[v]!]!.push(v);
    depth[v] = depth[parent[v]!]! + 1;
  }
  return { parent, depth, children };
}

function lcaClimb(tree: Tree, u0: number, v0: number): number {
  let u = u0;
  let v = v0;
  while (tree.depth[u]! > tree.depth[v]!) u = tree.parent[u]!;
  while (tree.depth[v]! > tree.depth[u]!) v = tree.parent[v]!;
  while (u !== v) {
    u = tree.parent[u]!;
    v = tree.parent[v]!;
  }
  return u;
}

class BinaryLifting {
  private readonly up: number[][];
  private readonly depth: number[];

  constructor(tree: Tree) {
    const n = tree.parent.length;
    const levels = Math.max(1, Math.ceil(Math.log2(n)) + 1);
    this.depth = tree.depth;
    this.up = Array.from({ length: levels }, () => new Array<number>(n).fill(0));
    for (let v = 0; v < n; v++) this.up[0]![v] = tree.parent[v] ?? 0;
    for (let k = 1; k < levels; k++) {
      for (let v = 0; v < n; v++) {
        this.up[k]![v] = this.up[k - 1]![this.up[k - 1]![v]!]!;
      }
    }
  }

  lca(u0: number, v0: number): number {
    let u = u0;
    let v = v0;
    if (this.depth[u]! < this.depth[v]!) [u, v] = [v, u];
    let diff = this.depth[u]! - this.depth[v]!;
    for (let k = 0; diff > 0; k++, diff >>= 1) {
      if (diff & 1) u = this.up[k]![u]!;
    }
    if (u === v) return u;
    for (let k = this.up.length - 1; k >= 0; k--) {
      if (this.up[k]![u] !== this.up[k]![v]) {
        u = this.up[k]![u]!;
        v = this.up[k]![v]!;
      }
    }
    return this.up[0]![u]!;
  }
}

function wordBreakDp(s: string, dictionary: readonly string[]): boolean {
  const set = new Set(dictionary);
  const maxLen = dictionary.reduce((max, word) => Math.max(max, word.length), 0);
  const dp = new Array<boolean>(s.length + 1).fill(false);
  dp[0] = true;
  for (let i = 1; i <= s.length; i++) {
    for (let len = 1; len <= Math.min(i, maxLen); len++) {
      if (dp[i - len] && set.has(s.slice(i - len, i))) {
        dp[i] = true;
        break;
      }
    }
  }
  return dp[s.length]!;
}

function maxWeightIndependentSet(
  weights: readonly number[],
  children: readonly number[][],
  root = 0,
): number {
  const take = new Array<number>(weights.length).fill(0);
  const skip = new Array<number>(weights.length).fill(0);
  const order: number[] = [];
  const stack = [root];
  while (stack.length > 0) {
    const node = stack.pop()!;
    order.push(node);
    for (const child of children[node] ?? []) stack.push(child);
  }
  for (const node of order.reverse()) {
    let takeValue = weights[node]!;
    let skipValue = 0;
    for (const child of children[node] ?? []) {
      takeValue += skip[child]!;
      skipValue += Math.max(take[child]!, skip[child]!);
    }
    take[node] = takeValue;
    skip[node] = skipValue;
  }
  return Math.max(take[root]!, skip[root]!);
}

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
