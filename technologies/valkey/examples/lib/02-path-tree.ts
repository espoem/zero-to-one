type Node<V> = { value: V | undefined; children: Map<number, Node<V>> };

/** Values stored at byte paths. Finds all stored paths that are a prefix of a query. */
export class PathTree<V> {
  readonly #root: Node<V> = { value: undefined, children: new Map() };

  set(path: string, value: V): void {
    let node = this.#root;
    for (const byte of Buffer.from(path)) {
      let child = node.children.get(byte);
      if (child === undefined) {
        child = { value: undefined, children: new Map() };
        node.children.set(byte, child);
      }
      node = child;
    }
    node.value = value;
  }

  /** The stored paths that are a prefix of `query`, from the longest to the shortest. */
  prefixes(query: string): { path: string; value: V }[] {
    const bytes = Buffer.from(query);
    const found: { path: string; value: V }[] = [];
    let node: Node<V> | undefined = this.#root;
    // invariant: `node` is reached by the first `length` bytes of the query,
    // and `found` holds every shorter stored prefix, longest first
    for (let length = 0; node !== undefined; length += 1) {
      if (node.value !== undefined) {
        found.unshift({ path: bytes.toString('utf8', 0, length), value: node.value });
      }
      if (length === bytes.length) break;
      node = node.children.get(bytes[length]!);
    }
    return found;
  }

  longestPrefix(query: string): { path: string; value: V } | undefined {
    return this.prefixes(query)[0];
  }
}
