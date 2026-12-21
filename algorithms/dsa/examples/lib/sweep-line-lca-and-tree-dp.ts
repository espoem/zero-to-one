export interface Interval {
  id: string;
  start: number;
  end: number;
}

export function swipeMaxOverlap(intervals: readonly Interval[]): number {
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

export function activeSetAt(intervals: readonly Interval[], x: number): string[] {
  return intervals
    .filter((interval) => interval.start <= x && x < interval.end)
    .map((interval) => interval.id)
    .sort();
}

export function sweepActiveSets(intervals: readonly Interval[]): boolean {
  const coordinates = [...new Set(intervals.flatMap((i) => [i.start, i.end]))].sort(
    (a, b) => a - b,
  );
  for (const coordinate of coordinates) {
    const probe = coordinate + 0.5;
    const active = intervals
      .filter((interval) => interval.start <= probe && probe < interval.end)
      .map((interval) => interval.id)
      .sort();
    const expected = activeSetAt(intervals, probe);
    if (active.length !== expected.length || active.some((id, i) => id !== expected[i])) {
      throw new Error('sweep active set diverged from brute force');
    }
  }
  return true;
}

export interface Tree {
  parent: number[];
  depth: number[];
  children: number[][];
}

export function buildTree(n: number, parent: number[]): Tree {
  const children = Array.from({ length: n }, () => [] as number[]);
  const depth = new Array<number>(n).fill(0);
  for (let v = 1; v < n; v++) {
    children[parent[v]!]!.push(v);
    depth[v] = depth[parent[v]!]! + 1;
  }
  return { parent, depth, children };
}

export function lcaClimb(tree: Tree, u0: number, v0: number): number {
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

export class BinaryLifting {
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

export function wordBreakDp(s: string, dictionary: readonly string[]): boolean {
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

export function maxWeightIndependentSet(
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
