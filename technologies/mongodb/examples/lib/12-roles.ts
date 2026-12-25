/** An empty name means every database or every collection. */
export interface Privilege {
  readonly db: string;
  readonly collection: string;
  readonly actions: readonly string[];
}

export interface Role {
  readonly privileges: readonly Privilege[];
  readonly inherits: readonly string[];
}

/** One role that allows the action is enough. No role can take a right away. */
export function allowed(
  roles: ReadonlyMap<string, Role>,
  granted: readonly string[],
  action: string,
  place: { readonly db: string; readonly collection: string },
): boolean {
  const covers = (privilege: Privilege): boolean =>
    ['', place.db].includes(privilege.db) &&
    ['', place.collection].includes(privilege.collection) &&
    privilege.actions.includes(action);
  const reached = new Set(granted);
  // A set also returns the names that are added during the loop, and each name only once.
  for (const name of reached) {
    // invariant: no role that was read before this one allows the action
    const role = roles.get(name);
    if (role?.privileges.some(covers)) return true;
    for (const parent of role?.inherits ?? []) reached.add(parent);
  }
  return false;
}
