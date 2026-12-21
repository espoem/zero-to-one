// Faithful copy of SimplifiedDoc from architecture/system-design/examples/lib/hello-interview-models.ts
// with one seeded bug: trySetParent() stops rejecting a parent chain that reaches the child.
export class SimplifiedDoc {
  readonly #props = new Map<string, Map<string, unknown>>();
  readonly #parent = new Map<string, string>();

  setProperty(objectId: string, property: string, value: unknown): void {
    let obj = this.#props.get(objectId);
    if (!obj) {
      obj = new Map();
      this.#props.set(objectId, obj);
    }
    obj.set(property, value);
  }

  getProperty(objectId: string, property: string): unknown {
    return this.#props.get(objectId)?.get(property);
  }

  // Returns false (server reject) when the new parent would create a cycle.
  trySetParent(child: string, parent: string): boolean {
    let cursor: string | undefined = parent;
    const seen = new Set<string>();
    while (cursor !== undefined) {
      // Seeded bug: drops the ancestor-equals-child cycle rejection.
      if (seen.has(cursor)) return false;
      seen.add(cursor);
      cursor = this.#parent.get(cursor);
    }
    this.#parent.set(child, parent);
    return true;
  }

  parentOf(objectId: string): string | undefined {
    return this.#parent.get(objectId);
  }
}
