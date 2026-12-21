// Decision checklist from https://www.sqlite.org/whentouse.html (Module 01 §1.1).
export interface WorkloadFit {
  dataSharedOverNetwork: boolean;
  writersCannotTakeTurns: boolean;
  datasetNearTerabytes: boolean;
}

export type EngineChoice = 'CLIENT/SERVER' | 'SQLITE';

/**
 * Apply the first three tests of the "when to use SQLite" checklist in order.
 * Invariant: the first disqualifying condition wins; otherwise SQLite is the default.
 */
export function chooseEngine(workload: WorkloadFit): EngineChoice {
  if (workload.dataSharedOverNetwork) return 'CLIENT/SERVER';
  if (workload.writersCannotTakeTurns) return 'CLIENT/SERVER';
  if (workload.datasetNearTerabytes) return 'CLIENT/SERVER';
  return 'SQLITE';
}
