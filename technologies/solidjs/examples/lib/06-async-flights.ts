/**
 * Module 06 — last-run-wins flight tracker for async computations.
 *
 * Each `begin()` starts a new run and returns its run id. A flight may settle
 * at any time; its value is accepted only when its run id is still the latest
 * launched run. Stale settlements are counted and discarded.
 */

export class FlightTracker {
  latestRunId = 0;
  acceptedRunId = 0;
  committed: string | null = null;
  staleSettlements = 0;
  acceptedSettlements = 0;

  begin(): number {
    this.latestRunId += 1;
    return this.latestRunId;
  }

  settle(runId: number, value: string): boolean {
    if (runId !== this.latestRunId) {
      this.staleSettlements += 1;
      return false;
    }
    this.committed = value;
    this.acceptedRunId = runId;
    this.acceptedSettlements += 1;
    return true;
  }

  isCurrent(runId: number): boolean {
    return runId === this.latestRunId;
  }
}
