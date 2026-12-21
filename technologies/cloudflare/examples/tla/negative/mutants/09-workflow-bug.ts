// Mutant: runStep only returns memoized outputs before the first crash/restart; after replayCount > 0 it re-executes completed steps.

export class WorkflowInstance {
  private readonly stepOutputs = new Map<string, unknown>();
  public replayCount = 0;

  async runStep<T>(name: string, stepFn: () => Promise<T>): Promise<T> {
    if (this.stepOutputs.has(name) && this.replayCount === 0) {
      return this.stepOutputs.get(name) as T;
    }

    const output = await stepFn();
    this.stepOutputs.set(name, output);
    return output;
  }

  simulateCrashAndRestart(): void {
    this.replayCount++;
  }

  getStepOutput(name: string): unknown {
    return this.stepOutputs.get(name);
  }
}
