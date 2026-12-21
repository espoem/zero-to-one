// Seeded bug for the TLA-ts invariant check: lca returns the lifted node itself instead of stepping to its parent after the descending loop.
// Copied from ../../../lib/05b-sweep-line-lca-and-tree-dp.ts; only the marked defect differs.
export interface Tree {
  parent: number[];
  depth: number[];
  children: number[][];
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
    return u;
  }
}
