// Faithful copy of authoritative-netcode.ts prefix through AuthoritativeGameServer
// with one seeded bug: step() no longer skips inputs with seq <= lastProcessedSeq.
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
        // Seeded bug: re-applies duplicate input sequence numbers instead of skipping them.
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
