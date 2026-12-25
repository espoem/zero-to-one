/** Something that must be closed, together with the value that others use. */
export interface Resource {
  readonly value: string;
  close(): void;
}

/** Says which other values it needs and how to open the resource from them. */
export interface Provider {
  readonly needs: readonly string[];
  open(values: readonly string[]): Resource;
}

/**
 * Opens the wanted resources with everything they need, calls `use`, and closes them in reverse
 * order. Each resource is opened once. The needs must not form a circle.
 */
export function withDependencies<T>(
  providers: ReadonlyMap<string, Provider>,
  wanted: readonly string[],
  use: (values: readonly string[]) => T,
): T {
  using opened = new DisposableStack();
  const cache = new Map<string, string>();

  function solve(name: string): string {
    const known = cache.get(name);
    if (known !== undefined) return known;
    const provider = providers.get(name);
    if (provider === undefined) throw new Error(`No provider for ${name}`);
    const resource = provider.open(provider.needs.map(solve));
    opened.defer(() => resource.close());
    cache.set(name, resource.value);
    return resource.value;
  }

  return use(wanted.map(solve));
}
