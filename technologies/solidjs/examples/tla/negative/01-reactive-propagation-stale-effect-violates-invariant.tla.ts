// Seeded-bug negative spec (expected exit 12).
// Bounds: source values in {0, 1, 2}; at most 4 write/flush actions; memos a = s + 1 and b = 2 * s; one effect sink.
// Unmodeled: microtask scheduling, dynamic dependency re-recording, ownership and disposal, async holds, custom comparators.
// Implementation: technologies/solidjs/examples/lib/01-reactive-graph.ts (ReactiveGraph, buildDiamondGraph).
import { buildDiamondGraph } from './mutants/01-reactive-graph-stale-effect.ts';

const diamond = buildDiamondGraph();
let steps = 0;

export const writeSource = (value: 0 | 1 | 2) => {
  if (steps >= 4) return;
  diamond.graph.write(diamond.s, value);
  steps += 1;
};

export const flush = () => {
  if (steps >= 4) return;
  diamond.graph.flush();
  steps += 1;
};

// Invariant: [Module 01 §2](../../../modules/01-reactive-core.md#2-formal-definitions) — every observation of the diamond sink is glitch-free and the latest observation matches the committed source state.
export const diamondSinkNeverTorn = (): boolean => {
  const source = diamond.graph.read(diamond.s);
  const a = diamond.graph.read(diamond.a);
  const b = diamond.graph.read(diamond.b);
  if (a !== source + 1 || b !== source * 2) return false;
  if (diamond.graph.observations.length === 0) return false;
  const last = diamond.graph.observations[diamond.graph.observations.length - 1]!;
  if (last[0] !== a || last[1] !== b) return false;
  for (const pair of diamond.graph.observations) {
    if (pair[1] !== 2 * (pair[0]! - 1)) return false;
  }
  return true;
};
