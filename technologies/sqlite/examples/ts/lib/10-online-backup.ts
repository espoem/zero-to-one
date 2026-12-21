// Online backup step model (Module 10 §3.1, https://www.sqlite.org/backup.html).
/**
 * Simulate sqlite3_backup_step: each step copies up to stepSize pages from the current position;
 * if another connection wrote since the previous step, the next step restarts at page 1.
 * Invariant: copied pages never exceed totalPages, and a restart makes strictly negative progress
 * only until the write stream stops (bounded by maxRounds).
 */
export function simulateOnlineBackup(
  totalPages: number,
  stepSize: number,
  externalWritesBeforeStep: ReadonlySet<number>,
  maxRounds = 50,
): { rounds: number; restarts: number; completed: boolean } {
  let position = 0;
  let restarts = 0;
  let rounds = 0;
  while (rounds < maxRounds) {
    rounds += 1;
    if (rounds > 1 && externalWritesBeforeStep.has(rounds)) {
      position = 0;
      restarts += 1;
    }
    position = Math.min(totalPages, position + stepSize);
    if (position >= totalPages) return { rounds, restarts, completed: true };
  }
  return { rounds, restarts, completed: position >= totalPages };
}
