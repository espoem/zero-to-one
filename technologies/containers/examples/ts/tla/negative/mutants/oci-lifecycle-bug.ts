// Faithful copy of OciRuntimeContainer from technologies/containers/examples/ts/lib/containers-model.ts
// with one seeded bug: kill records the hook but leaves state unchanged instead of transitioning to stopped.

export type RuntimeLifecycleState = 'creating' | 'created' | 'running' | 'stopped';

export class OciRuntimeContainer {
  public readonly id: string;
  public readonly bundlePath: string;
  public state: RuntimeLifecycleState = 'creating';
  public hooksRun: string[] = [];
  private deleted = false;

  constructor(id: string, bundlePath: string) {
    this.id = id;
    this.bundlePath = bundlePath;
  }

  public create(): void {
    if (this.state !== 'creating') {
      throw new Error(`Cannot transition to created from state ${this.state}`);
    }
    this.hooksRun.push('prestart');
    this.hooksRun.push('createRuntime');
    this.hooksRun.push('createContainer');
    this.state = 'created';
  }

  public start(): void {
    if (this.state !== 'created') {
      throw new Error(`Cannot start container in state ${this.state}; must be in created state`);
    }
    this.hooksRun.push('startContainer');
    this.state = 'running';
  }

  public kill(signal: string): void {
    if (this.state !== 'running' && this.state !== 'created') {
      throw new Error(`Cannot kill container in state ${this.state}`);
    }
    this.hooksRun.push(`kill:${signal}`);
    // Seeded bug: state remains running after kill.
  }

  public delete(force = false): void {
    if (this.deleted) throw new Error(`Container '${this.id}' does not exist`);
    if (this.state === 'running' && !force) {
      throw new Error(`Cannot delete running container '${this.id}' without force=true`);
    }
    if (this.state !== 'stopped') this.kill('SIGKILL'); // Refuses a container that is still in creation.
    this.hooksRun.push('poststop');
    this.deleted = true;
  }
}
