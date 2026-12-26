export interface CacheEntry {
  readonly key: string;
  readonly ref: string;
  /** Path and compression. An entry with another version is invisible. */
  readonly version: string;
  readonly created: number;
}

export interface CacheRequest {
  readonly key: string;
  readonly restoreKeys?: readonly string[];
  readonly version: string;
  /** The scopes in their order: the own ref, the base branch, the default branch. */
  readonly refs: readonly string[];
}

/** The entry that `actions/cache` restores. `hit` is true only for the exact key. */
export function findCache(
  entries: readonly CacheEntry[],
  { key, restoreKeys = [], version, refs }: CacheRequest,
): { entry: CacheEntry; hit: boolean } | undefined {
  for (const ref of refs) {
    const visible = entries
      .filter((entry) => entry.ref === ref && entry.version === version)
      .toSorted((left, right) => right.created - left.created);
    const exact = visible.find((entry) => entry.key === key);
    if (exact) return { entry: exact, hit: true };
    for (const prefix of [key, ...restoreKeys]) {
      const partial = visible.find((entry) => entry.key.startsWith(prefix));
      if (partial) return { entry: partial, hit: false };
    }
  }
  return undefined;
}
