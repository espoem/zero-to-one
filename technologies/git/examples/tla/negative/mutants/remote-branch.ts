// Seeded bug: --force-if-includes checks only the lease, not whether the work was integrated.
export type PushMode = 'normal' | 'force-with-lease' | 'force-if-includes';

/** A branch is the list of its commits, oldest first. */
export type History = readonly string[];

const contains = (history: History, start: History): boolean =>
  start.every((commit, index) => history[index] === commit);

/** The branch on the server. It changes only through `push`. */
export class RemoteBranch {
  history: History;

  constructor(history: History) {
    this.history = history;
  }
}

/** One clone: the local branch, the last state seen on the server and the states worked on. */
export class Clone {
  local: History;
  tracking: History;
  private integrated: History;
  private readonly remote: RemoteBranch;

  constructor(remote: RemoteBranch) {
    this.remote = remote;
    this.local = remote.history;
    this.tracking = remote.history;
    this.integrated = remote.history;
  }

  commit(id: string): void {
    this.local = [...this.local, id];
  }

  /** Replaces the last commit, as `git commit --amend` does. */
  amend(id: string): void {
    this.local = [...this.local.slice(0, -1), id];
  }

  /** Reads the server and changes only the tracking branch. */
  fetch(): void {
    this.tracking = this.remote.history;
  }

  /** Puts the local commits that the server does not have on top of the tracking branch. */
  rebase(): void {
    const own = this.local.filter(
      (commit) => !this.tracking.includes(commit) && !this.integrated.includes(commit),
    );
    this.local = [...this.tracking, ...own];
    this.integrated = this.tracking;
  }

  push(mode: PushMode): boolean {
    if (!this.accepts(mode)) return false;
    this.remote.history = this.local;
    this.tracking = this.local;
    this.integrated = this.local;
    return true;
  }

  private accepts(mode: PushMode): boolean {
    const server = this.remote.history;
    const fastForward = contains(this.local, server);
    if (mode === 'normal') return fastForward;
    const leaseHolds = server.length === this.tracking.length && contains(server, this.tracking);
    if (mode === 'force-with-lease' || fastForward) return leaseHolds;
    return leaseHolds;
  }
}
