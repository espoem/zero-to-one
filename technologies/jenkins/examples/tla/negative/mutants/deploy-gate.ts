// Seeded bug: the gate has only the lock and no milestone.
/** The gate of `deployShop`: a lock, and a milestone inside of it. Builds are numbers. */
export class DeployGate {
  readonly deployed: number[] = [];
  private holder: number | undefined;
  private newest = 0;

  /** Takes the lock and passes the milestone. An older build than the newest one is cancelled. */
  enter(build: number): 'entered' | 'waiting' | 'cancelled' {
    if (this.holder !== undefined) return 'waiting';
    this.holder = build;
    this.newest = build;
    return 'entered';
  }

  /** Ends the deployment and gives the lock back. A failed one deployed nothing. */
  leave(build: number, success: boolean): void {
    if (this.holder !== build) return;
    if (success) this.deployed.push(build);
    this.holder = undefined;
  }
}
