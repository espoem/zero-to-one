// Seeded bug: the old version stays open when a new one starts.
/** One value of a dimension attribute, valid from `validFrom` up to but not including `validTo`. */
export interface DimensionVersion {
  value: string;
  validFrom: number;
  validTo: number | null;
}

/**
 * Records that `value` is true from `at` until the next known version. Changes may arrive in any
 * order. A second change with the same time replaces the first.
 */
export function recordChange(
  history: readonly DimensionVersion[],
  value: string,
  at: number,
): DimensionVersion[] {
  const firstLater = history.findIndex((version) => version.validFrom > at);
  const position = firstLater === -1 ? history.length : firstLater;
  const later = history.slice(position);
  const earlier = history
    .slice(0, position)
    .filter((version) => version.validFrom !== at)
    .map((version) =>
      version.validTo !== null && version.validTo > at ? { ...version, validTo: at } : version,
    );
  return [...earlier, { value, validFrom: at, validTo: later[0]?.validFrom ?? null }, ...later];
}

/** The version that was valid at a time, or undefined before the first one. */
export function versionAt(
  history: readonly DimensionVersion[],
  at: number,
): DimensionVersion | undefined {
  return history.find(
    ({ validFrom, validTo }) => validFrom <= at && (validTo === null || at < validTo),
  );
}

/** Joins neighbours with the same value. Use the result for reading only, not for the next change. */
export function mergeEqualVersions(history: readonly DimensionVersion[]): DimensionVersion[] {
  const merged: DimensionVersion[] = [];
  for (const version of history) {
    const last = merged.at(-1);
    if (last?.value === version.value) last.validTo = version.validTo;
    else merged.push({ ...version });
  }
  return merged;
}
