export interface ModuleShape {
  provides: readonly string[];
  /** Tokens of own providers and names of imported modules that are passed on. */
  exports: readonly string[];
  imports: readonly string[];
}

/** Returns the module whose provider `start` receives for `token`. */
export function findOwner(
  modules: ReadonlyMap<string, ModuleShape>,
  start: string,
  token: string,
): string | undefined {
  if (modules.get(start)?.provides.includes(token)) return start;
  const seen = new Set<string>();

  const search = (user: string, isStart: boolean): string | undefined => {
    const { imports = [], exports = [] } = modules.get(user) ?? {};
    for (const name of imports) {
      // Behind the first step, only modules that are passed on are visible.
      if (seen.has(name) || (!isStart && !exports.includes(name))) continue;
      seen.add(name);
      const next = modules.get(name);
      if (next?.provides.includes(token) && next.exports.includes(token)) return name;
      const owner = search(name, false);
      if (owner !== undefined) return owner;
    }
    return undefined;
  };
  return search(start, true);
}
