/**
 * Module 06 — project-reference build order for `tsc -b`.
 *
 * A project lists its dependencies in `references`; every dependency must be built
 * before the projects that reference it. A cycle is reported instead of recursing.
 */

export interface ProjectGraph {
  readonly [project: string]: readonly string[];
}

/**
 * Return project names in dependency-first order. Projects keep input order when
 * independent, so the output is deterministic.
 */
export function orderProjectReferences(graph: ProjectGraph): readonly string[] {
  const state = new Map<string, 'visiting' | 'done'>();
  const order: string[] = [];
  const visit = (project: string, trail: readonly string[]): void => {
    const current = state.get(project);
    if (current === 'done') return;
    if (current === 'visiting') {
      throw new Error(`Circular project reference: ${[...trail, project].join(' -> ')}`);
    }
    state.set(project, 'visiting');
    for (const dependency of graph[project] ?? []) {
      visit(dependency, [...trail, project]);
    }
    state.set(project, 'done');
    order.push(project);
  };
  for (const project of Object.keys(graph)) visit(project, []);
  return order;
}
