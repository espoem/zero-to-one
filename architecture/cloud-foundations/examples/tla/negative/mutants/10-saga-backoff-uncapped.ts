export interface SagaStep {
  name: string;
  execute: () => Promise<boolean>;
  compensate: () => Promise<void>;
}

export class SagaCoordinator {
  public executedSteps: string[] = [];
  public compensatedSteps: string[] = [];

  public async run(steps: SagaStep[]): Promise<{ success: boolean; failedAt?: string }> {
    for (const step of steps) {
      try {
        const ok = await step.execute();
        if (!ok) {
          await this.rollback(steps);
          return { success: false, failedAt: step.name };
        }
        this.executedSteps.push(step.name);
      } catch {
        await this.rollback(steps);
        return { success: false, failedAt: step.name };
      }
    }
    return { success: true };
  }

  private async rollback(allSteps: SagaStep[]): Promise<void> {
    const executedInReverse = [...this.executedSteps].reverse();
    for (const executedName of executedInReverse) {
      const step = allSteps.find((s) => s.name === executedName);
      if (step) {
        await step.compensate();
        this.compensatedSteps.push(step.name);
      }
    }
  }

  public static calculateExponentialBackoff(
    attempt: number,
    baseMs: number,
    maxMs: number,
    jitter: boolean = true,
  ): number {
    const raw = Math.max(maxMs, baseMs * 2 ** attempt);
    if (!jitter) return raw;
    return Math.floor(Math.random() * raw);
  }
}
