// Faithful copy of architecture/system-design/examples/lib/19-hotel-reservation-core.ts
// with one seeded bug: a payment confirms a cancelled reservation.
// Dependency-free core extracted from hotel-models.ts so tla-ts can load it without node:crypto.
// hotel-models.ts subclasses HotelReservationDatabaseCore and injects SHA-256 payloadHasher.
export interface RoomTypeInventoryRow {
  readonly hotelId: string;
  readonly roomTypeId: string;
  readonly date: string; // ISO YYYY-MM-DD
  readonly totalInventory: number;
  totalReserved: number;
  version: number;
}

export interface ReservationRequest {
  readonly reservationId: string;
  readonly hotelId: string;
  readonly roomTypeId: string;
  readonly startDate: string; // check-in (inclusive)
  readonly endDate: string; // check-out (exclusive in correct half-open [startDate, endDate))
  readonly roomCount: number;
}

export type ReservationStatus = 'PENDING_PAYMENT' | 'CONFIRMED' | 'CANCELLED';

export interface ReservationRecord {
  readonly reservationId: string;
  readonly hotelId: string;
  readonly roomTypeId: string;
  readonly startDate: string;
  readonly endDate: string;
  readonly nights: readonly string[];
  readonly roomCount: number;
  readonly payloadHash: string; // 64-char hex SHA-256 digest when injected via hotel-models.ts
  status: ReservationStatus;
}

export class OverbookingLimitExceededError extends Error {
  readonly date: string;
  readonly requested: number;
  readonly totalReserved: number;
  readonly maxAllowed: number;

  constructor(date: string, requested: number, totalReserved: number, maxAllowed: number) {
    super(
      `OverbookingLimitExceededError on ${date}: totalReserved(${totalReserved}) + requested(${requested}) > cap(${maxAllowed})`,
    );
    this.name = 'OverbookingLimitExceededError';
    this.date = date;
    this.requested = requested;
    this.totalReserved = totalReserved;
    this.maxAllowed = maxAllowed;
  }
}

export class IdempotencyPayloadMismatchError extends Error {
  constructor(reservationId: string) {
    super(
      `IdempotencyPayloadMismatchError: reservationId ${reservationId} reused with different booking parameters`,
    );
    this.name = 'IdempotencyPayloadMismatchError';
  }
}

export class OptimisticLockConflictError extends Error {
  constructor(date: string, expectedVersion: number, actualVersion: number) {
    super(
      `OptimisticLockConflictError on ${date}: expected version ${expectedVersion}, found ${actualVersion}`,
    );
    this.name = 'OptimisticLockConflictError';
  }
}

export class DeadlockDetectedError extends Error {
  constructor(txA: string, txB: string, keyA: string, keyB: string) {
    super(
      `DeadlockDetectedError (SQLSTATE 40P01): circular wait between ${txA} (holds ${keyA}, waits ${keyB}) and ${txB} (holds ${keyB}, waits ${keyA})`,
    );
    this.name = 'DeadlockDetectedError';
  }
}

// Civil-date arithmetic avoids Date/Intl so the same core loads in tla-ts (bounded model checks).
function isoDateToDayNumber(date: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return Number.NaN;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1) return Number.NaN;
  const leap = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const monthDays = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (d > (monthDays[mo - 1] ?? 0)) return Number.NaN;
  const yAdj = mo <= 2 ? y - 1 : y;
  const era = Math.floor(yAdj / 400);
  const yoe = yAdj - era * 400;
  const doy = Math.floor((153 * (mo + (mo > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function dayNumberToIsoDate(dayNumber: number): string {
  const z = dayNumber + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365,
  );
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp + (mp < 10 ? 3 : -9);
  const year = y + (m <= 2 ? 1 : 0);
  const pad = (n: number, width: number): string => String(n).padStart(width, '0');
  return `${pad(year, 4)}-${pad(m, 2)}-${pad(d, 2)}`;
}

export function expandStayDates(
  startDate: string,
  endDate: string,
  mode: 'half-open' | 'inclusive-between' = 'half-open',
): string[] {
  const startDay = isoDateToDayNumber(startDate);
  const endDay = isoDateToDayNumber(endDate);
  if (Number.isNaN(startDay) || Number.isNaN(endDay) || endDay <= startDay) {
    throw new RangeError(`Invalid stay interval: startDate=${startDate}, endDate=${endDate}`);
  }
  const dates: string[] = [];
  const limitDay = mode === 'half-open' ? endDay - 1 : endDay;
  for (let cur = startDay; cur <= limitDay; cur += 1) {
    dates.push(dayNumberToIsoDate(cur));
  }
  return dates;
}

export function computeOverbookingCap(totalInventory: number, overbookingPct: number): number {
  if (totalInventory < 0 || overbookingPct < 0) {
    throw new RangeError('totalInventory and overbookingPct must be non-negative');
  }
  return Math.floor((totalInventory * (100 + overbookingPct)) / 100);
}

export type PayloadHasher = (canonical: string) => string;

function inventoryKey(hotelId: string, roomTypeId: string, date: string): string {
  return `${hotelId}:${roomTypeId}:${date}`;
}

export class HotelReservationDatabaseCore {
  readonly overbookingPct: number;
  private readonly payloadHasher: PayloadHasher;
  private readonly inventory = new Map<string, RoomTypeInventoryRow>();
  private readonly reservations = new Map<string, ReservationRecord>();
  private readonly cdcOutbox: Array<{ key: string; availableToSell: number }> = [];
  private readonly valkeyCache = new Map<string, number>();

  constructor(options: { overbookingPct?: number; payloadHasher?: PayloadHasher } = {}) {
    this.overbookingPct = options.overbookingPct ?? 10;
    this.payloadHasher = options.payloadHasher ?? ((canonical) => canonical);
  }

  private hashReservation(req: ReservationRequest): string {
    const canonical = `${req.hotelId}|${req.roomTypeId}|${req.startDate}|${req.endDate}|${req.roomCount}`;
    return this.payloadHasher(canonical);
  }

  seedInventoryHorizon(params: {
    hotelId: string;
    roomTypeId: string;
    startDate: string;
    days: number;
    totalInventory: number;
  }): number {
    const startDay = isoDateToDayNumber(params.startDate);
    if (Number.isNaN(startDay)) {
      throw new RangeError(`Invalid startDate: ${params.startDate}`);
    }
    let inserted = 0;

    for (let i = 0; i < params.days; i++) {
      const date = dayNumberToIsoDate(startDay + i);
      const key = inventoryKey(params.hotelId, params.roomTypeId, date);
      if (!this.inventory.has(key)) {
        const row: RoomTypeInventoryRow = {
          hotelId: params.hotelId,
          roomTypeId: params.roomTypeId,
          date,
          totalInventory: params.totalInventory,
          totalReserved: 0,
          version: 1,
        };
        this.inventory.set(key, row);
        this.valkeyCache.set(
          key,
          computeOverbookingCap(row.totalInventory, this.overbookingPct) - row.totalReserved,
        );
        inserted++;
      }
    }
    return inserted;
  }

  getInventoryRow(
    hotelId: string,
    roomTypeId: string,
    date: string,
  ): RoomTypeInventoryRow | undefined {
    return this.inventory.get(inventoryKey(hotelId, roomTypeId, date));
  }

  checkCachedAvailability(req: Omit<ReservationRequest, 'reservationId'>): boolean {
    const nights = expandStayDates(req.startDate, req.endDate, 'half-open');
    for (const date of nights) {
      const available = this.valkeyCache.get(inventoryKey(req.hotelId, req.roomTypeId, date)) ?? 0;
      if (available < req.roomCount) return false;
    }
    return true;
  }

  flushCdcToCache(): number {
    let applied = 0;
    while (this.cdcOutbox.length > 0) {
      const event = this.cdcOutbox.shift();
      if (event) {
        this.valkeyCache.set(event.key, event.availableToSell);
        applied++;
      }
    }
    return applied;
  }

  reserve(
    req: ReservationRequest,
    options: {
      intervalMode?: 'half-open' | 'inclusive-between';
      expectedVersions?: ReadonlyMap<string, number>;
      initialStatus?: 'PENDING_PAYMENT' | 'CONFIRMED';
    } = {},
  ): { record: ReservationRecord; deduplicated: boolean } {
    if (!Number.isInteger(req.roomCount) || req.roomCount <= 0) {
      throw new RangeError('roomCount must be a positive integer');
    }

    const payloadHash = this.hashReservation(req);
    const existing = this.reservations.get(req.reservationId);
    if (existing) {
      if (existing.payloadHash !== payloadHash) {
        throw new IdempotencyPayloadMismatchError(req.reservationId);
      }
      return { record: existing, deduplicated: true };
    }

    const nights = expandStayDates(
      req.startDate,
      req.endDate,
      options.intervalMode ?? 'half-open',
    ).sort((a, b) => {
      const keyA = inventoryKey(req.hotelId, req.roomTypeId, a);
      const keyB = inventoryKey(req.hotelId, req.roomTypeId, b);
      return keyA < keyB ? -1 : keyA > keyB ? 1 : 0;
    });

    const rowsToMutate: Array<{ key: string; row: RoomTypeInventoryRow; cap: number }> = [];
    for (const date of nights) {
      const key = inventoryKey(req.hotelId, req.roomTypeId, date);
      const row = this.inventory.get(key);
      if (!row) {
        throw new Error(`Missing pre-populated inventory row for ${key}`);
      }

      if (options.expectedVersions) {
        const expectedVer = options.expectedVersions.get(date);
        if (expectedVer !== undefined && row.version !== expectedVer) {
          throw new OptimisticLockConflictError(date, expectedVer, row.version);
        }
      }

      const cap = computeOverbookingCap(row.totalInventory, this.overbookingPct);
      if (row.totalReserved + req.roomCount > cap) {
        throw new OverbookingLimitExceededError(date, req.roomCount, row.totalReserved, cap);
      }
      rowsToMutate.push({ key, row, cap });
    }

    for (const { key, row, cap } of rowsToMutate) {
      row.totalReserved += req.roomCount;
      row.version += 1;
      this.cdcOutbox.push({ key, availableToSell: cap - row.totalReserved });
    }

    const record: ReservationRecord = {
      reservationId: req.reservationId,
      hotelId: req.hotelId,
      roomTypeId: req.roomTypeId,
      startDate: req.startDate,
      endDate: req.endDate,
      nights,
      roomCount: req.roomCount,
      payloadHash,
      status: options.initialStatus ?? 'CONFIRMED',
    };
    this.reservations.set(req.reservationId, record);
    return { record, deduplicated: false };
  }

  confirmPayment(reservationId: string): boolean {
    const existing = this.reservations.get(reservationId);
    if (!existing) {
      return false;
    }
    existing.status = 'CONFIRMED';
    return true;
  }

  cancelReservation(reservationId: string): boolean {
    const existing = this.reservations.get(reservationId);
    if (!existing || existing.status === 'CANCELLED') {
      return false;
    }

    for (const date of existing.nights) {
      const key = inventoryKey(existing.hotelId, existing.roomTypeId, date);
      const row = this.inventory.get(key);
      if (row) {
        row.totalReserved -= existing.roomCount;
        row.version += 1;
        const cap = computeOverbookingCap(row.totalInventory, this.overbookingPct);
        this.cdcOutbox.push({ key, availableToSell: cap - row.totalReserved });
      }
    }
    existing.status = 'CANCELLED';
    return true;
  }
}
