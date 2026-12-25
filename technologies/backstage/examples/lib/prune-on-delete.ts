/** One line of the graph: a provider or an entity has put the target into the catalog. */
export interface Edge {
  readonly source: string;
  readonly target: string;
}

const isProvider = (name: string): boolean => name.startsWith('provider:');

function reachable(edges: readonly Edge[], start: readonly string[]): Set<string> {
  const found = new Set(start);
  const open = [...start];
  for (let name = open.pop(); name !== undefined; name = open.pop()) {
    for (const edge of edges) {
      if (edge.source !== name || found.has(edge.target)) continue;
      found.add(edge.target);
      open.push(edge.target);
    }
  }
  return found;
}

/** Returns the entities that disappear when the provider removes one entity. */
export function pruneOnDelete(edges: readonly Edge[], provider: string, removed: string): string[] {
  const isRemoved = (edge: Edge): boolean => edge.source === provider && edge.target === removed;
  if (!edges.some(isRemoved)) return [];
  const roots = edges.filter((edge) => isProvider(edge.source) && !isRemoved(edge));
  const kept = reachable(
    edges,
    roots.map((edge) => edge.target),
  );
  return [...reachable(edges, [removed])].filter((entity) => !kept.has(entity)).toSorted();
}
