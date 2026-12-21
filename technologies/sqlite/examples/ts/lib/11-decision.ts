// Graduation decision from Module 11 §6.
export interface SystemNeeds {
  writersOnSeveralHostsNeedSameData: boolean;
  longWriteTransactionsAtHighConcurrency: boolean;
  databaseLevelUsersAndRowSecurity: boolean;
  workingSetOutgrowsOneMachine: boolean;
  operationalNeedsBeyondSqliteTools: boolean;
}

export type Graduation = 'YES' | 'PROBABLY' | 'NO';

/**
 * Decide whether to leave SQLite. Invariant: any hard coordination/scale/security trigger wins over
 * the default; request rate alone never appears in the checklist.
 */
export function shouldLeaveSqlite(s: SystemNeeds): Graduation {
  if (s.writersOnSeveralHostsNeedSameData) return 'YES';
  if (s.longWriteTransactionsAtHighConcurrency) return 'YES';
  if (s.databaseLevelUsersAndRowSecurity) return 'YES';
  if (s.workingSetOutgrowsOneMachine) return 'YES';
  if (s.operationalNeedsBeyondSqliteTools) return 'PROBABLY';
  return 'NO';
}
