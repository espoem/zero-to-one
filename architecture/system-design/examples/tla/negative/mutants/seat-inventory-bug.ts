// Faithful copy of Clock/FakeClock and VersionConflictError/SeatInventory from
// architecture/system-design/examples/lib/system-design-models.ts with one seeded bug:
// confirmBooking does not clear holdExpiresAt on a BOOKED seat.
export interface Clock {
  now(): number;
}

export class FakeClock implements Clock {
  private currentMs: number;

  constructor(initialMs = 0) {
    this.currentMs = initialMs;
  }

  now(): number {
    return this.currentMs;
  }

  advance(deltaMs: number): number {
    this.currentMs += deltaMs;
    return this.currentMs;
  }

  set(ms: number): void {
    this.currentMs = ms;
  }
}

export class VersionConflictError extends Error {
  constructor(seatId: string, expected: number, actual: number) {
    super(`Version conflict for ${seatId}: expected ${expected}, actual ${actual}`);
    this.name = 'VersionConflictError';
  }
}

export interface SeatState {
  status: 'AVAILABLE' | 'HELD' | 'BOOKED';
  version: number;
  holdOwner?: string;
  holdExpiresAt?: number;
}

export class SeatInventory {
  private readonly clock: Clock;
  private readonly seats = new Map<string, SeatState>();

  constructor(seatIds: string[], clock: Clock) {
    this.clock = clock;
    for (const id of seatIds) {
      this.seats.set(id, { status: 'AVAILABLE', version: 0 });
    }
  }

  getSeat(seatId: string): SeatState {
    const seat = this.seats.get(seatId);
    if (!seat) throw new Error(`Unknown seat: ${seatId}`);
    return { ...seat };
  }

  reserveSeat(seatId: string, userId: string, expectedVersion: number, holdTtlMs: number): number {
    const seat = this.seats.get(seatId);
    if (!seat) throw new Error(`Unknown seat: ${seatId}`);
    if (seat.version !== expectedVersion) {
      throw new VersionConflictError(seatId, expectedVersion, seat.version);
    }

    const now = this.clock.now();
    const isExpiredHold =
      seat.status === 'HELD' && seat.holdExpiresAt !== undefined && now >= seat.holdExpiresAt;

    if (seat.status !== 'AVAILABLE' && !isExpiredHold) {
      throw new Error(`Seat ${seatId} is not available (status=${seat.status})`);
    }

    seat.status = 'HELD';
    seat.holdOwner = userId;
    seat.holdExpiresAt = now + holdTtlMs;
    seat.version += 1;
    return seat.version;
  }

  confirmBooking(seatId: string, userId: string, expectedVersion: number): number {
    const seat = this.seats.get(seatId);
    if (!seat) throw new Error(`Unknown seat: ${seatId}`);
    if (seat.version !== expectedVersion) {
      throw new VersionConflictError(seatId, expectedVersion, seat.version);
    }
    const now = this.clock.now();
    if (
      seat.status !== 'HELD' ||
      seat.holdOwner !== userId ||
      seat.holdExpiresAt === undefined ||
      now >= seat.holdExpiresAt
    ) {
      throw new Error(`Hold invalid or expired for seat ${seatId}`);
    }

    seat.status = 'BOOKED';
    // Seeded bug: holdExpiresAt is left set on a BOOKED seat.
    seat.version += 1;
    return seat.version;
  }
}
