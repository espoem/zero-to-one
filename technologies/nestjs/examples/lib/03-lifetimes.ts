/** How long an object lives, from the longest life to the shortest. */
const ORDER = ['shared', 'per group', 'per request'] as const;
export type Lifetime = (typeof ORDER)[number];

export interface Definition {
  /** The lifetime that the class asks for. Without it, the class takes the shortest of its needs. */
  declared?: 'per group' | 'per request';
  needs: readonly string[];
}

/** Returns how long the object of each class really lives. */
export function lifetimes(definitions: ReadonlyMap<string, Definition>): Map<string, Lifetime> {
  const result = new Map<string, Lifetime>();
  const users = new Map<string, string[]>();
  const changed: string[] = [];
  for (const [name, { declared, needs }] of definitions) {
    result.set(name, declared ?? 'shared');
    if (declared) changed.push(name);
    for (const need of needs) users.set(need, [...(users.get(need) ?? []), name]);
  }
  for (let name = changed.pop(); name !== undefined; name = changed.pop()) {
    const lifetime = result.get(name) ?? 'shared';
    for (const user of users.get(name) ?? []) {
      if (definitions.get(user)?.declared) continue;
      if (ORDER.indexOf(lifetime) <= ORDER.indexOf(result.get(user) ?? 'shared')) continue;
      result.set(user, lifetime);
      changed.push(user);
    }
  }
  return result;
}
