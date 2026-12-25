/** The processes of one application while a new version replaces the old one. */
export interface Fleet {
  old: number;
  /** New processes that do not answer yet. */
  starting: number;
  /** New processes that answer. */
  ready: number;
}

export interface RolloutRules {
  size: number;
  /** How many processes may run in addition to `size` during the change. */
  extra: number;
}

/** The next step of a release. The caller asks again after each change of the fleet. */
export function nextStep(
  { old, starting, ready }: Fleet,
  { size, extra }: RolloutRules,
): 'stop old' | 'start new' | 'wait' | 'done' {
  if (old === 0 && ready >= size) return 'done';
  if (old > 0 && old + starting + ready > size) return 'stop old';
  const isMissing = starting + ready < size;
  if (isMissing && old + starting + ready < size + extra) return 'start new';
  return 'wait';
}
