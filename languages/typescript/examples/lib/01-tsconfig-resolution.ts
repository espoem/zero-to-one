/**
 * Module 01 — tsconfig resolution across `extends` chains.
 *
 * Mirrors the rules in `modules/01-toolchain-and-compiler-model.md` §2.4: `extends`
 * may be a path, a package name, or an array; `compilerOptions` merge per option
 * with the child winning; `files`, `include` and `exclude` are replaced, never merged.
 */

export interface TsConfigLike {
  readonly extends?: string | readonly string[];
  readonly compilerOptions?: Readonly<Record<string, unknown>>;
  readonly files?: readonly string[];
  readonly include?: readonly string[];
  readonly exclude?: readonly string[];
}

export interface ResolvedTsConfig {
  readonly compilerOptions: Readonly<Record<string, unknown>>;
  readonly files: readonly string[];
  readonly include: readonly string[];
  readonly exclude: readonly string[];
}

const EMPTY: ResolvedTsConfig = {
  compilerOptions: {},
  files: [],
  include: [],
  exclude: [],
};

function applyLayer(parent: ResolvedTsConfig, layer: TsConfigLike): ResolvedTsConfig {
  return {
    compilerOptions: { ...parent.compilerOptions, ...layer.compilerOptions },
    files: layer.files ?? parent.files,
    include: layer.include ?? parent.include,
    exclude: layer.exclude ?? parent.exclude,
  };
}

/** Flatten an `extends` value into its ordered parent specifiers. */
export function extendsList(config: TsConfigLike): readonly string[] {
  if (config.extends === undefined) return [];
  return typeof config.extends === 'string' ? [config.extends] : config.extends;
}

/**
 * Resolve a config and its `extends` graph. Parents are applied left to right, so a
 * later parent wins over an earlier one and the leaf config wins over every parent.
 * A cycle throws instead of recursing forever.
 */
export function resolveTsConfig(
  config: TsConfigLike,
  load: (specifier: string) => TsConfigLike,
): ResolvedTsConfig {
  const resolve = (current: TsConfigLike, stack: readonly string[]): ResolvedTsConfig => {
    let result = EMPTY;
    for (const specifier of extendsList(current)) {
      if (stack.includes(specifier)) {
        throw new Error(`Circular tsconfig extends: ${[...stack, specifier].join(' -> ')}`);
      }
      result = applyLayer(result, resolve(load(specifier), [...stack, specifier]));
    }
    return applyLayer(result, current);
  };
  return resolve(config, []);
}
