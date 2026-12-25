/**
 * Collects the keys that many callers ask for and loads them together.
 * `loadMany` returns a map, so the order of the rows does not matter, and a row may be missing.
 */
export function createLoader<K, V>(
  loadMany: (keys: K[]) => Promise<ReadonlyMap<K, V>>,
  schedule: (run: () => void) => void = (run) => setImmediate(run),
): (key: K) => Promise<V | undefined> {
  let batch = new Map<K, PromiseWithResolvers<V | undefined>>();

  async function run(): Promise<void> {
    const current = batch;
    batch = new Map();
    try {
      const found = await loadMany([...current.keys()]);
      for (const [key, caller] of current) caller.resolve(found.get(key));
    } catch (error) {
      for (const caller of current.values()) caller.reject(error);
    }
  }

  return (key) => {
    if (batch.size === 0) schedule(() => void run());
    const caller = batch.get(key) ?? Promise.withResolvers<V | undefined>();
    batch.set(key, caller);
    return caller.promise;
  };
}
