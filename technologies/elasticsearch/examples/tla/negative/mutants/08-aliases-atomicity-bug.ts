// Seeded-bug copy of AliasRegistry from examples/lib/lifecycle.ts: update() mutates the live registry instead of a snapshot, so a failing action leaks earlier actions.
export type Doc = Record<string, unknown>;

export type AliasAction =
  | {
      add: { index: string; alias: string; is_write_index?: boolean; filter?: (d: Doc) => boolean };
    }
  | { remove: { index: string; alias: string } }
  | { remove_index: { index: string } };

export interface AliasEntry {
  index: string;
  is_write_index?: boolean;
  filter?: (d: Doc) => boolean;
}

export class AliasRegistryAtomicityBug {
  indices = new Set<string>();
  aliases = new Map<string, AliasEntry[]>();

  /** _aliases applies all actions atomically: either all succeed or none is visible. */
  update(actions: AliasAction[]): void {
    // Seeded bug: operate on the live collections instead of an atomic snapshot.
    const indices = this.indices;
    const aliases = this.aliases;
    for (const a of actions) {
      if ('add' in a) {
        if (!indices.has(a.add.index))
          throw new Error(`index_not_found_exception: no such index [${a.add.index}]`);
        const list = (aliases.get(a.add.alias) ?? []).filter((e) => e.index !== a.add.index);
        list.push({
          index: a.add.index,
          ...(a.add.is_write_index !== undefined ? { is_write_index: a.add.is_write_index } : {}),
          ...(a.add.filter ? { filter: a.add.filter } : {}),
        });
        aliases.set(a.add.alias, list);
      } else if ('remove' in a) {
        const list = aliases.get(a.remove.alias) ?? [];
        if (!list.some((e) => e.index === a.remove.index))
          throw new Error(`aliases_not_found_exception: aliases [${a.remove.alias}] missing`);
        aliases.set(
          a.remove.alias,
          list.filter((e) => e.index !== a.remove.index),
        );
      } else {
        indices.delete(a.remove_index.index);
        for (const [k, v] of aliases)
          aliases.set(
            k,
            v.filter((e) => e.index !== a.remove_index.index),
          );
      }
    }
    for (const [k, v] of aliases) {
      if (v.filter((e) => e.is_write_index).length > 1)
        throw new Error(`illegal_state_exception: alias [${k}] has more than one write index`);
      if (v.length === 0) aliases.delete(k);
    }
    this.indices = indices;
    this.aliases = aliases;
  }

  resolveRead(name: string): string[] {
    if (this.indices.has(name)) return [name];
    return (this.aliases.get(name) ?? []).map((e) => e.index);
  }

  /** Writes through an alias need exactly one target: a single index, or the is_write_index. */
  resolveWrite(name: string): string {
    if (this.indices.has(name)) return name;
    const list = this.aliases.get(name) ?? [];
    const w = list.find((e) => e.is_write_index);
    if (w) return w.index;
    if (list.length === 1 && list[0]!.is_write_index !== false) return list[0]!.index;
    throw new Error(
      `illegal_argument_exception: no write index is defined for alias [${name}]. The write index may be explicitly disabled using is_write_index=false or the alias points to multiple indices without one being designated as a write index`,
    );
  }
}

// ---------------------------------------------------------------------------
// Data streams
// ---------------------------------------------------------------------------
