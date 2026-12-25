/** The same record has the offset `source` in one cluster and `target` in the other. */
export interface OffsetSync {
  readonly source: number;
  readonly target: number;
}

/**
 * Finds a position in the copy for a group that has committed `committed` in the original.
 * Returns `undefined` if the group stands before everything that was copied.
 */
export function translateOffset(
  syncs: readonly OffsetSync[],
  committed: number,
): number | undefined {
  const sync = syncs.findLast(({ source }) => source <= committed);
  if (sync === undefined) return undefined;
  // Between two known pairs we cannot know how many records were dropped, so we go back.
  return committed === sync.source ? sync.target : sync.target + 1;
}
