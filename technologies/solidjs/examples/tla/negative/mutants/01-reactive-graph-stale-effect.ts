/**
 * Module 01 — bounded push-pull reactive scheduler model.
 *
 * This is the executable, pure-TypeScript realisation of the scheduler
 * contract taught in Module 01 §2: writes are staged, a flush commits them,
 * computations run in non-decreasing height order, equal results cut off
 * propagation, and sinks (effects) apply only after every computation has
 * settled. Real Solid adds ownership, async holds and dynamic dependency
 * edge re-recording; those are out of scope for this small model.
 */

export interface GraphNode {
  kind: 'source' | 'memo' | 'effect';
  deps: number[];
  depValues: number[];
  subs: number[];
  value: number;
  staged: number;
  hasStaged: boolean;
  dirty: boolean;
  check: boolean;
  height: number;
  runs: number;
  compute: (() => number) | null;
  apply: (() => void) | null;
}

export interface DiamondGraph {
  graph: ReactiveGraph;
  s: number;
  a: number;
  b: number;
  sink: number;
}

export class ReactiveGraph {
  nodes: GraphNode[] = [];
  observations: number[][] = [];
  flushes = 0;

  source(initial: number): number {
    this.nodes.push({
      kind: 'source',
      deps: [],
      depValues: [],
      subs: [],
      value: initial,
      staged: initial,
      hasStaged: false,
      dirty: false,
      check: false,
      height: 0,
      runs: 0,
      compute: null,
      apply: null,
    });
    return this.nodes.length - 1;
  }

  private nodeHeight(deps: number[]): number {
    let height = 0;
    for (const dep of deps) {
      const candidate = this.nodes[dep]!.height + 1;
      if (candidate > height) height = candidate;
    }
    return height;
  }

  private subscribe(id: number, deps: number[]): void {
    for (const dep of deps) this.nodes[dep]!.subs.push(id);
  }

  memo(deps: number[], compute: () => number): number {
    const id = this.nodes.length;
    this.nodes.push({
      kind: 'memo',
      deps: [...deps],
      depValues: [],
      subs: [],
      value: 0,
      staged: 0,
      hasStaged: false,
      dirty: false,
      check: false,
      height: this.nodeHeight(deps),
      runs: 0,
      compute,
      apply: null,
    });
    this.subscribe(id, deps);
    const node = this.nodes[id]!;
    node.value = compute();
    node.depValues = deps.map((dep) => this.nodes[dep]!.value);
    node.runs = 1;
    return id;
  }

  effect(deps: number[], apply: () => void): number {
    const id = this.nodes.length;
    this.nodes.push({
      kind: 'effect',
      deps: [...deps],
      depValues: [],
      subs: [],
      value: 0,
      staged: 0,
      hasStaged: false,
      dirty: false,
      check: false,
      height: this.nodeHeight(deps),
      runs: 0,
      compute: null,
      apply,
    });
    this.subscribe(id, deps);
    const node = this.nodes[id]!;
    node.depValues = deps.map((dep) => this.nodes[dep]!.value);
    apply();
    node.runs = 1;
    return id;
  }

  read(id: number): number {
    return this.nodes[id]!.value;
  }

  write(id: number, value: number): void {
    const node = this.nodes[id]!;
    if (node.kind !== 'source') return;
    node.staged = value;
    node.hasStaged = true;
  }

  private markDirect(id: number): void {
    for (const sub of this.nodes[id]!.subs) {
      this.markNode(sub, true);
    }
  }

  private markNode(id: number, direct: boolean): void {
    const node = this.nodes[id]!;
    if (node.kind === 'source') return;
    if (direct) {
      if (node.dirty) return;
      node.dirty = true;
      node.check = false;
      this.markChildren(id, false);
    } else {
      if (node.dirty || node.check) return;
      node.check = true;
      this.markChildren(id, false);
    }
  }

  private markChildren(id: number, direct: boolean): void {
    for (const sub of this.nodes[id]!.subs) this.markNode(sub, direct);
  }

  private depsChanged(node: GraphNode): boolean {
    for (let i = 0; i < node.deps.length; i += 1) {
      if (this.nodes[node.deps[i]!]!.value !== node.depValues[i]) return true;
    }
    return false;
  }

  private snapshotDeps(node: GraphNode): void {
    node.depValues = node.deps.map((dep) => this.nodes[dep]!.value);
  }

  flush(): void {
    this.flushes += 1;
    // 1. Commit staged source writes; only a real value change propagates.
    for (let i = 0; i < this.nodes.length; i += 1) {
      const node = this.nodes[i]!;
      if (node.kind !== 'source' || !node.hasStaged) continue;
      const changed = node.staged !== node.value;
      node.value = node.staged;
      node.hasStaged = false;
      if (changed) this.markDirect(i);
    }
    // 2. (seeded bug) Apply effects before computations settle.
    for (let i = 0; i < this.nodes.length; i += 1) {
      const node = this.nodes[i]!;
      if (node.kind !== 'effect') continue;
      if (!node.dirty && !node.check) continue;
      const changed = node.dirty || this.depsChanged(node);
      node.dirty = false;
      node.check = false;
      if (!changed) continue;
      node.apply!();
      node.runs += 1;
      this.snapshotDeps(node);
    }
    // 3. Recompute computations in non-decreasing height order.
    let maxHeight = 0;
    for (let i = 0; i < this.nodes.length; i += 1) {
      if (this.nodes[i]!.height > maxHeight) maxHeight = this.nodes[i]!.height;
    }
    for (let h = 0; h <= maxHeight; h += 1) {
      for (let i = 0; i < this.nodes.length; i += 1) {
        const node = this.nodes[i]!;
        if (node.kind !== 'memo' || node.height !== h) continue;
        if (!node.dirty && !node.check) continue;
        if (node.check && !node.dirty && !this.depsChanged(node)) {
          node.check = false;
          continue;
        }
        const previous = node.value;
        const next = node.compute!();
        node.value = next;
        node.runs += 1;
        node.dirty = false;
        node.check = false;
        this.snapshotDeps(node);
        if (next !== previous) this.markDirect(i);
      }
    }
  }
}

export function buildDiamondGraph(): DiamondGraph {
  const graph = new ReactiveGraph();
  const s = graph.source(0);
  const a = graph.memo([s], () => graph.read(s) + 1);
  const b = graph.memo([s], () => graph.read(s) * 2);
  const sink = graph.effect([a, b], () => {
    graph.observations = [...graph.observations, [graph.read(a), graph.read(b)]];
  });
  return { graph, s, a, b, sink };
}
