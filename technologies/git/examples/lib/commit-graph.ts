/** The parents of each commit. */
export type CommitGraph = Readonly<Record<string, readonly string[]>>;

/** The commit itself and everything that can be reached through its parents. */
export function ancestors(graph: CommitGraph, commit: string): Set<string> {
  const seen = new Set<string>();
  const open = [commit];
  for (let next = open.pop(); next !== undefined; next = open.pop()) {
    if (seen.has(next)) continue;
    seen.add(next);
    open.push(...(graph[next] ?? []));
  }
  return seen;
}

/** The common ancestors that are not an ancestor of another common ancestor, sorted by name. */
export function mergeBases(graph: CommitGraph, left: string, right: string): string[] {
  const common = ancestors(graph, left).intersection(ancestors(graph, right));
  const covered = new Set<string>();
  for (const commit of common) {
    for (const parent of graph[commit] ?? []) {
      for (const older of ancestors(graph, parent)) covered.add(older);
    }
  }
  return [...common.difference(covered)].sort();
}

/**
 * The first bad commit between a good and a bad one. Each step tests the commit that splits the
 * remaining ones best, so a branching history works like a line.
 */
export function bisect(
  graph: CommitGraph,
  good: string,
  bad: string,
  isBad: (commit: string) => boolean,
): { firstBad: string; tests: number } {
  let suspects = ancestors(graph, bad).difference(ancestors(graph, good));
  let tests = 0;
  while (suspects.size > 1) {
    let best = '';
    let bestScore = 0;
    for (const commit of suspects) {
      const below = ancestors(graph, commit).intersection(suspects).size;
      const score = Math.min(below, suspects.size - below);
      if (score > bestScore) [best, bestScore] = [commit, score];
    }
    tests += 1;
    const below = ancestors(graph, best);
    suspects = isBad(best) ? suspects.intersection(below) : suspects.difference(below);
  }
  return { firstBad: [...suspects][0] ?? bad, tests };
}
