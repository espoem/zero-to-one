/** The parts of a path. A part in braces, like `{id}`, fits any text. */
export type Pattern = readonly string[];

export interface Route {
  method: string;
  path: Pattern;
}

export interface Router {
  prefix: Pattern;
  children: readonly (Route | Router)[];
}

export type Found = { route: Route; status: 200 | 405 } | undefined;

function fits(pattern: Pattern, path: readonly string[]): boolean {
  return pattern.every(
    (part, index) => part === path[index] || (part.startsWith('{') && index < path.length),
  );
}

/** Finds the first route that fits, in the order of the code. */
export function findRoute(router: Router, method: string, path: readonly string[]): Found {
  if (!fits(router.prefix, path)) return undefined;
  const rest = path.slice(router.prefix.length);
  let partial: Found;
  for (const child of router.children) {
    if ('children' in child) {
      const found = findRoute(child, method, rest);
      if (found?.status === 200) return found;
      partial ??= found;
    } else if (child.path.length === rest.length && fits(child.path, rest)) {
      if (child.method === method) return { route: child, status: 200 };
      partial ??= { route: child, status: 405 };
    }
  }
  return partial;
}
