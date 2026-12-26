// Faithful copy of ContainerProcessTree from technologies/containers/examples/ts/lib/containers-model.ts
// with one seeded bug: shell-form sendSignal forwards SIGTERM instead of returning an empty forwarded list.

export type InitType = 'exec-form' | 'shell-form' | 'tini-init';

export interface ProcessNode {
  pid: number;
  ppid: number;
  name: string;
  isZombie: boolean;
  exitCode?: number;
}

export class ContainerProcessTree {
  public readonly initType: InitType;
  private nextPid = 1;
  public processes: Map<number, ProcessNode> = new Map();
  public signalsReceived: { targetPid: number; signal: string }[] = [];
  public gracePeriodExpired = false;

  constructor(initType: InitType) {
    this.initType = initType;
    if (initType === 'shell-form') {
      // PID 1 is /bin/sh -c "app"
      this.processes.set(1, { pid: 1, ppid: 0, name: '/bin/sh', isZombie: false });
      // Child process is the actual app (PID 2)
      this.processes.set(2, { pid: 2, ppid: 1, name: 'node-app', isZombie: false });
      this.nextPid = 3;
    } else if (initType === 'tini-init') {
      // PID 1 is tini
      this.processes.set(1, { pid: 1, ppid: 0, name: 'tini', isZombie: false });
      // Child process is the app
      this.processes.set(2, { pid: 2, ppid: 1, name: 'node-app', isZombie: false });
      this.nextPid = 3;
    } else {
      // Exec form: PID 1 is directly the app
      this.processes.set(1, { pid: 1, ppid: 0, name: 'node-app', isZombie: false });
      this.nextPid = 2;
    }
  }

  public spawn(ppid: number, name: string): number {
    const parent = this.processes.get(ppid);
    if (!parent || parent.isZombie) {
      throw new Error(`Cannot spawn from non-existent or zombie parent PID ${ppid}`);
    }
    const pid = this.nextPid++;
    this.processes.set(pid, { pid, ppid, name, isZombie: false });
    return pid;
  }

  public exit(pid: number, exitCode: number): void {
    const proc = this.processes.get(pid);
    if (!proc) {
      return;
    }
    proc.isZombie = true;
    proc.exitCode = exitCode;
    if (pid === 1) {
      this.killAll(); // The kernel ends the whole PID namespace together with its init process.
      return;
    }

    // Reparent orphaned children to PID 1
    for (const child of this.processes.values()) {
      if (child.ppid === pid && child.pid !== 1) {
        child.ppid = 1;
      }
    }
  }

  public sendSignal(signal: 'SIGTERM' | 'SIGKILL' | 'SIGINT'): {
    forwardedTo: number[];
    killedImmediately: boolean;
  } {
    this.signalsReceived.push({ targetPid: 1, signal });
    const forwardedTo: number[] = [];

    if (signal === 'SIGKILL') {
      // SIGKILL unconditionally destroys all processes in PID namespace
      this.killAll();
      return { forwardedTo: [1], killedImmediately: true };
    }

    // Graceful signals (SIGTERM/SIGINT)
    if (this.initType === 'shell-form') {
      // Gotcha: /bin/sh DOES NOT forward SIGTERM to child processes!
      // Shell ignores SIGTERM unless trap is registered.
      // Seeded bug: shell-form forwards SIGTERM to its child instead of ignoring it.
      return { forwardedTo: [2], killedImmediately: false };
    }

    if (this.initType === 'tini-init') {
      // Tini forwards only to the child that it started, not to adopted orphans (option -g: to its process group)
      if (this.processes.get(2)?.isZombie === false) {
        forwardedTo.push(2);
        this.signalsReceived.push({ targetPid: 2, signal });
      }
      return { forwardedTo, killedImmediately: false };
    }

    // Exec form: PID 1 received signal directly
    forwardedTo.push(1);
    return { forwardedTo, killedImmediately: false };
  }

  private killAll(): void {
    for (const p of this.processes.values()) {
      if (p.isZombie) continue; // A process that has ended keeps its exit code.
      p.isZombie = true;
      p.exitCode = 137; // 128 + 9
    }
  }

  public reapZombies(): number[] {
    const reaped: number[] = [];

    if (this.initType === 'shell-form') {
      // Gotcha: Shell does not reap orphaned grandchildren!
      // Only reaps direct child if waited.
      return reaped;
    }

    if (this.initType === 'tini-init') {
      // Tini acts as subreaper and reaps all orphaned zombies reparented to PID 1
      for (const [pid, p] of this.processes.entries()) {
        if (p.ppid === 1 && p.isZombie && pid !== 1) {
          reaped.push(pid);
          this.processes.delete(pid);
        }
      }
    }

    return reaped;
  }

  public simulateStopTimeout(gracePeriodSec = 10): { exitCode: number; reason: string } {
    const { forwardedTo } = this.sendSignal('SIGTERM');

    if (forwardedTo.length === 0) {
      // Signal was ignored (e.g. shell-form entrypoint)
      // Daemon waits 10s grace period and then issues SIGKILL
      this.gracePeriodExpired = true;
      this.sendSignal('SIGKILL');
      return {
        exitCode: 137,
        reason: `SIGTERM ignored by PID 1; killed with SIGKILL after ${gracePeriodSec}s grace period`,
      };
    }

    // App received SIGTERM and shut down cleanly
    const appPid = forwardedTo[0] ?? 1;
    this.exit(appPid, 0);
    return {
      exitCode: 0,
      reason: 'Graceful shutdown on SIGTERM completed within grace period',
    };
  }
}
