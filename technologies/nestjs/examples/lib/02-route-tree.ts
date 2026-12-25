export interface Match<Handler> {
  handler: Handler;
  params: Record<string, string>;
}

/** Each route keeps the names of its own parameters: `/:id` and `/:room/times` share a node. */
interface Route<Handler> {
  handler: Handler;
  names: readonly string[];
}

class Node<Handler> {
  readonly literals = new Map<string, Node<Handler>>();
  parameter: Node<Handler> | undefined;
  wildcard: Route<Handler> | undefined;
  route: Route<Handler> | undefined;
}

const segments = (path: string): string[] => path.split('/').filter(Boolean);

function match<Handler>(
  { handler, names }: Route<Handler>,
  values: readonly string[],
): Match<Handler> {
  return { handler, params: Object.fromEntries(names.map((name, i) => [name, values[i] ?? ''])) };
}

/** Finds the most specific route: a fixed word wins over `:name`, and `:name` wins over `*`. */
export class RouteTree<Handler> {
  readonly #root = new Node<Handler>();

  add(pattern: string, handler: Handler): void {
    let node = this.#root;
    const names: string[] = [];
    for (const segment of segments(pattern)) {
      if (segment === '*') {
        node.wildcard = { handler, names: [...names, '*'] };
        return;
      }
      if (segment.startsWith(':')) {
        names.push(segment.slice(1));
        node = node.parameter ??= new Node();
      } else {
        const next = node.literals.get(segment) ?? new Node<Handler>();
        node.literals.set(segment, next);
        node = next;
      }
    }
    node.route = { handler, names };
  }

  find(path: string): Match<Handler> | undefined {
    return this.#find(this.#root, segments(path), 0, []);
  }

  #find(
    node: Node<Handler>,
    path: readonly string[],
    depth: number,
    values: readonly string[],
  ): Match<Handler> | undefined {
    const segment = path[depth];
    if (segment === undefined) {
      return node.route && match(node.route, values);
    }
    const literal = node.literals.get(segment);
    const byWord = literal && this.#find(literal, path, depth + 1, values);
    if (byWord) return byWord;
    const byName =
      node.parameter && this.#find(node.parameter, path, depth + 1, [...values, segment]);
    if (byName) return byName;
    return node.wildcard && match(node.wildcard, [...values, path.slice(depth).join('/')]);
  }
}
