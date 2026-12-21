/**
 * Participant in Two-Phase Commit.
 */
export type ParticipantState = 'INIT' | 'PREPARED' | 'COMMITTED' | 'ABORTED';

export class TwoPhaseParticipant {
  state: ParticipantState = 'INIT';
  heldLock: string | null = null;

  prepare(resource: string, canCommit = true): boolean {
    if (!canCommit) {
      this.state = 'ABORTED';
      return false;
    }
    // Mutant bug: clears lock while still in PREPARED state before Phase 2 decision.
    this.heldLock = null;
    this.state = 'PREPARED';
    return true;
  }

  commit(): void {
    if (this.state !== 'PREPARED') throw new Error('Cannot commit un-prepared participant');
    this.state = 'COMMITTED';
    this.heldLock = null; // Release lock
  }

  abort(): void {
    this.state = 'ABORTED';
    this.heldLock = null; // Release lock
  }
}

/**
 * Saga Orchestrator for distributed workflows.
 */
export interface SagaStep<T> {
  name: string;
  forward: (state: T) => boolean;
  compensate: (state: T) => void;
}

export class SagaOrchestrator<T> {
  private readonly executedSteps: SagaStep<T>[] = [];

  execute(state: T, steps: SagaStep<T>[]): { success: boolean; rolledBack: boolean } {
    for (const step of steps) {
      const ok = step.forward(state);
      if (ok) {
        this.executedSteps.push(step);
      } else {
        // Step failed: Execute backward compensating transactions in reverse order!
        while (this.executedSteps.length > 0) {
          const compStep = this.executedSteps.pop()!;
          compStep.compensate(state);
        }
        return { success: false, rolledBack: true };
      }
    }
    return { success: true, rolledBack: false };
  }
}
