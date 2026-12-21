/**
 * Executable models for the authoritative-server netcode delta in Module 21.
 * Covers fixed-step authoritative ticks, queued input commands, client-side
 * prediction with server reconciliation, snapshot interpolation, and
 * lag-compensated hit reconstruction over recorded server history.
 */

export interface InputCommand {
  readonly seq: number;
  readonly dx: number;
  readonly dy: number;
}

export interface PlayerSnapshot {
  readonly x: number;
  readonly y: number;
  readonly lastProcessedSeq: number;
}

export interface WorldSnapshot {
  readonly tick: number;
  readonly timeMs: number;
  readonly players: ReadonlyMap<string, PlayerSnapshot>;
}

interface MutablePlayer {
  x: number;
  y: number;
  lastProcessedSeq: number;
}

function assertFinite(value: number, label: string): void {
  if (!Number.isFinite(value)) throw new RangeError(`${label} must be finite`);
}

function assertInput(input: InputCommand): void {
  if (!Number.isInteger(input.seq) || input.seq < 1) {
    throw new RangeError('input seq must be a positive integer');
  }
  assertFinite(input.dx, 'input dx');
  assertFinite(input.dy, 'input dy');
}

export class AuthoritativeGameServer {
  private tick = 0;
  private timeMs = 0;
  private readonly tickMs: number;
  private readonly maxHistory: number;
  private readonly players = new Map<string, MutablePlayer>();
  private readonly queues = new Map<string, InputCommand[]>();
  private readonly history: WorldSnapshot[] = [];

  constructor(tickMs = 50, maxHistory = 256) {
    if (!Number.isFinite(tickMs) || tickMs <= 0) {
      throw new RangeError('tickMs must be finite and positive');
    }
    if (!Number.isInteger(maxHistory) || maxHistory < 1) {
      throw new RangeError('maxHistory must be a positive integer');
    }
    this.tickMs = tickMs;
    this.maxHistory = maxHistory;
  }

  addPlayer(playerId: string, x = 0, y = 0): void {
    assertFinite(x, 'player x');
    assertFinite(y, 'player y');
    this.players.set(playerId, { x, y, lastProcessedSeq: 0 });
    this.queues.set(playerId, []);
  }

  enqueueInput(playerId: string, input: InputCommand): void {
    if (!this.players.has(playerId)) throw new RangeError(`unknown player: ${playerId}`);
    assertInput(input);
    this.queues.get(playerId)?.push(input);
  }

  /** Advance exactly one fixed tick, consuming queued commands in sequence order. */
  step(): WorldSnapshot {
    this.tick += 1;
    this.timeMs += this.tickMs;
    for (const [playerId, player] of this.players) {
      const queue = this.queues.get(playerId);
      if (queue === undefined) continue;
      queue.sort((left, right) => left.seq - right.seq);
      for (const input of queue) {
        if (input.seq <= player.lastProcessedSeq) continue;
        player.x += input.dx;
        player.y += input.dy;
        player.lastProcessedSeq = input.seq;
      }
      queue.length = 0;
    }
    const players = new Map<string, PlayerSnapshot>();
    for (const [playerId, player] of this.players) {
      players.set(playerId, {
        x: player.x,
        y: player.y,
        lastProcessedSeq: player.lastProcessedSeq,
      });
    }
    const snapshot: WorldSnapshot = { tick: this.tick, timeMs: this.timeMs, players };
    this.history.push(snapshot);
    if (this.history.length > this.maxHistory) {
      this.history.splice(0, this.history.length - this.maxHistory);
    }
    return snapshot;
  }

  /** Retained snapshots, oldest first, bounded to `maxHistory` entries. */
  historySnapshots(): readonly WorldSnapshot[] {
    return this.history;
  }
}

export class PredictedClient {
  private predictedX = 0;
  private predictedY = 0;
  private lastAckedSeq = 0;
  private lastLocalSeq = 0;
  private pending: InputCommand[] = [];

  predictedPosition(): { x: number; y: number } {
    return { x: this.predictedX, y: this.predictedY };
  }

  pendingCount(): number {
    return this.pending.length;
  }

  /** Apply an input locally before the server confirms it; sequence numbers must increase strictly. */
  applyLocalInput(input: InputCommand): void {
    assertInput(input);
    if (input.seq <= this.lastLocalSeq) {
      throw new RangeError('local input seq must be strictly increasing');
    }
    this.lastLocalSeq = input.seq;
    this.pending.push(input);
    this.predictedX += input.dx;
    this.predictedY += input.dy;
  }

  /**
   * Adopt the authoritative state, discard acknowledged inputs, and replay the
   * still-unacknowledged tail. Returns the correction distance in world units.
   */
  onServerSnapshot(snapshot: WorldSnapshot, playerId: string): number {
    const authoritative = snapshot.players.get(playerId);
    if (authoritative === undefined) {
      throw new RangeError(`snapshot has no player: ${playerId}`);
    }
    if (authoritative.lastProcessedSeq < this.lastAckedSeq) return 0;
    const previousX = this.predictedX;
    const previousY = this.predictedY;
    this.lastAckedSeq = authoritative.lastProcessedSeq;
    this.pending = this.pending.filter((input) => input.seq > this.lastAckedSeq);
    this.predictedX = authoritative.x;
    this.predictedY = authoritative.y;
    this.pending.sort((left, right) => left.seq - right.seq);
    for (const input of this.pending) {
      this.predictedX += input.dx;
      this.predictedY += input.dy;
    }
    return Math.hypot(this.predictedX - previousX, this.predictedY - previousY);
  }
}

/**
 * Sample a player position at `renderTimeMs` by interpolating between the two
 * bracketing snapshots. Before the first or after the last known snapshot the
 * position clamps to the edge snapshot; it never extrapolates a missing future.
 * Input order does not matter; if snapshots share a timestamp, the last one in
 * input order wins.
 */
export function sampleInterpolatedPosition(
  snapshots: readonly WorldSnapshot[],
  playerId: string,
  renderTimeMs: number,
): { x: number; y: number } | undefined {
  const sorted = snapshots
    .filter((snapshot) => snapshot.players.has(playerId))
    .sort((left, right) => left.timeMs - right.timeMs);
  if (sorted.length === 0) return undefined;
  const samples: WorldSnapshot[] = [];
  for (const snapshot of sorted) {
    const previous = samples[samples.length - 1];
    if (previous !== undefined && previous.timeMs === snapshot.timeMs) {
      samples[samples.length - 1] = snapshot;
    } else {
      samples.push(snapshot);
    }
  }
  const first = samples[0];
  const last = samples[samples.length - 1];
  if (first === undefined || last === undefined) return undefined;
  if (renderTimeMs <= first.timeMs) {
    const state = first.players.get(playerId);
    return state === undefined ? undefined : { x: state.x, y: state.y };
  }
  if (renderTimeMs >= last.timeMs) {
    const state = last.players.get(playerId);
    return state === undefined ? undefined : { x: state.x, y: state.y };
  }
  for (let index = 0; index < samples.length - 1; index += 1) {
    const left = samples[index];
    const right = samples[index + 1];
    if (left === undefined || right === undefined) continue;
    if (renderTimeMs < left.timeMs || renderTimeMs > right.timeMs) continue;
    const leftState = left.players.get(playerId);
    const rightState = right.players.get(playerId);
    if (leftState === undefined || rightState === undefined) continue;
    const alpha = (renderTimeMs - left.timeMs) / (right.timeMs - left.timeMs);
    return {
      x: leftState.x + (rightState.x - leftState.x) * alpha,
      y: leftState.y + (rightState.y - leftState.y) * alpha,
    };
  }
  return undefined;
}

export class LagCompensationBuffer {
  private readonly snapshots: WorldSnapshot[] = [];

  record(snapshot: WorldSnapshot): void {
    this.snapshots.push(snapshot);
    this.snapshots.sort((left, right) => left.timeMs - right.timeMs);
  }

  /** Reconstruct the latest authoritative state at or before `shotTimeMs`. */
  positionAt(playerId: string, shotTimeMs: number): { x: number; y: number } | undefined {
    let match: WorldSnapshot | undefined;
    for (const snapshot of this.snapshots) {
      if (snapshot.timeMs > shotTimeMs) continue;
      if (match === undefined || snapshot.timeMs > match.timeMs) match = snapshot;
    }
    const state = match?.players.get(playerId);
    return state === undefined ? undefined : { x: state.x, y: state.y };
  }
}

export function withinHitRadius(
  aimPoint: { x: number; y: number },
  target: { x: number; y: number },
  radius: number,
): boolean {
  if (!Number.isFinite(radius) || radius < 0) {
    throw new RangeError('hit radius must be finite and non-negative');
  }
  return Math.hypot(target.x - aimPoint.x, target.y - aimPoint.y) <= radius;
}
