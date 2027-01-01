/** `all`: every part is needed. `any`: one part is enough. A string names one condition. */
export type CauseTree = string | { all: readonly CauseTree[] } | { any: readonly CauseTree[] };

export function happens(tree: CauseTree, present: ReadonlySet<string>): boolean {
  if (typeof tree === 'string') return present.has(tree);
  return 'all' in tree
    ? tree.all.every((part) => happens(part, present))
    : tree.any.some((part) => happens(part, present));
}

function withoutSupersets(sets: readonly ReadonlySet<string>[]): ReadonlySet<string>[] {
  const minimal: ReadonlySet<string>[] = [];
  for (const set of sets.toSorted((a, b) => a.size - b.size)) {
    if (!minimal.some((smaller) => smaller.isSubsetOf(set))) minimal.push(set);
  }
  return minimal;
}

/** All smallest groups of conditions that are enough for the event. */
export function minimalCauseSets(tree: CauseTree): ReadonlySet<string>[] {
  if (typeof tree === 'string') return [new Set([tree])];
  if ('any' in tree) return withoutSupersets(tree.any.flatMap(minimalCauseSets));
  let combined: ReadonlySet<string>[] = [new Set()];
  for (const part of tree.all) {
    const sets = minimalCauseSets(part);
    combined = withoutSupersets(combined.flatMap((left) => sets.map((right) => left.union(right))));
  }
  return combined;
}

/** Conditions of this event without which it would not have happened. */
export function necessaryConditions(tree: CauseTree, present: ReadonlySet<string>): string[] {
  if (!happens(tree, present)) return [];
  return [...present].filter(
    (condition) => !happens(tree, present.difference(new Set([condition]))),
  );
}
