// Faithful copy from architecture/system-design/examples/lib/hello-interview-models.ts
// with one seeded bug: a write replaces the whole object.
export class SimplifiedDoc {
  readonly #props = new Map<string, Map<string, unknown>>();
  readonly #parent = new Map<string, string>();

  setProperty(objectId: string, property: string, value: unknown): void {
    const obj = new Map<string, unknown>();
    this.#props.set(objectId, obj);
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
      if (cursor === child) return false;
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
