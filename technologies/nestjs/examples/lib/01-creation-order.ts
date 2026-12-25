/** Which other classes each class needs in its constructor. */
export type Dependencies = ReadonlyMap<string, readonly string[]>;

/** Returns the classes in an order in which each one comes after everything that it needs. */
export function creationOrder(dependencies: Dependencies): string[] {
  const created = new Set<string>();
  const path: string[] = [];

  function create(name: string): void {
    if (created.has(name)) return;
    if (path.includes(name)) {
      throw new Error(`circular: ${[...path.slice(path.indexOf(name)), name].join(' -> ')}`);
    }
    const needs = dependencies.get(name);
    if (!needs) throw new Error(`unknown: ${[...path, name].join(' -> ')}`);
    path.push(name);
    for (const need of needs) create(need);
    path.pop();
    created.add(name);
  }

  for (const name of dependencies.keys()) create(name);
  return [...created];
}
