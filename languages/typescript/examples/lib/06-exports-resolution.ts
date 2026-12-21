/**
 * Module 06 — `exports` condition matching in the checker's module resolution.
 *
 * A condition object is walked in key order; the first active key wins. Arrays are
 * tried in order, and nested condition objects repeat the walk.
 */

export type ExportsCondition =
  | string
  | readonly ExportsCondition[]
  | { readonly [condition: string]: ExportsCondition };

/** The active condition set for an importer under `nodenext`. */
export function activeConditions(
  importer: 'import' | 'require',
  custom: readonly string[] = [],
): ReadonlySet<string> {
  return new Set(['types', 'node', importer, ...custom, 'default']);
}

/**
 * Return the first target path reachable through active conditions, or `undefined`
 * when no branch matches. `target` may be a condition object, an ordered fallback
 * array, or a string path.
 */
export function matchExportsCondition(
  target: ExportsCondition,
  active: ReadonlySet<string>,
): string | undefined {
  if (typeof target === 'string') return target;
  if (Array.isArray(target)) {
    for (const candidate of target as readonly ExportsCondition[]) {
      const found = matchExportsCondition(candidate, active);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  for (const [condition, branch] of Object.entries(target)) {
    if (!active.has(condition)) continue;
    const found = matchExportsCondition(branch, active);
    if (found !== undefined) return found;
  }
  return undefined;
}
