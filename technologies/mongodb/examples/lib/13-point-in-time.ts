/** One entry of the oplog. It sets a value, so it can be applied again without harm. */
export interface Entry {
  readonly time: number;
  readonly key: string;
  readonly value: number | undefined;
}

export type Documents = ReadonlyMap<string, number>;

export interface Backup {
  readonly documents: Documents;
  /** The oplog when the copy began and when it ended. */
  readonly started: number;
  readonly ended: number;
}

/** Brings a backup to the state at a chosen time, for example just before a mistake. */
export function restore(backup: Backup, log: readonly Entry[], until: number): Documents {
  if (until < backup.ended) throw new Error('this backup is too new; take an older one');
  const documents = new Map(backup.documents);
  for (const { time, key, value } of log) {
    // invariant: all entries up to this one and after the start of the backup are in documents
    if (time <= backup.started || time > until) continue;
    if (value === undefined) documents.delete(key);
    else documents.set(key, value);
  }
  return documents;
}
