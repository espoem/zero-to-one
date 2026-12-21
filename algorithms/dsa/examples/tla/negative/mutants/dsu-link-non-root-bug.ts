// Seeded bug for the TLA-ts invariant check: the equal-rank branch links the argument nodes instead of their roots, detaching the old root.
// Copied from ../../../lib/08-shortest-paths-and-mst.ts; only the marked defect differs.
export class DisjointSetUnion {
  private parent: number[];
  private rank: number[];

  constructor(size: number) {
    this.parent = Array.from({ length: size }, (_, i) => i);
    this.rank = new Array(size).fill(0);
  }

  find(x: number): number {
    if (this.parent[x] !== x) {
      this.parent[x] = this.find(this.parent[x]!); // Path compression
    }
    return this.parent[x]!;
  }

  union(x: number, y: number): boolean {
    const rootX = this.find(x);
    const rootY = this.find(y);
    if (rootX === rootY) return false; // Already in same set

    // Union by rank
    if (this.rank[rootX]! < this.rank[rootY]!) {
      this.parent[rootX] = rootY;
    } else if (this.rank[rootX]! > this.rank[rootY]!) {
      this.parent[rootY] = rootX;
    } else {
      this.parent[y] = x;
      this.rank[rootX]!++;
    }
    return true;
  }
}
