/**
 * Executable models for Module 19: Hotel Reservation System (ByteByteGo Ch. 22).
 * Covers:
 *  1. Half-open `[checkIn, checkOut)` date intervals vs naive inclusive `BETWEEN` off-by-one bug,
 *     plus controlled overbooking (`total_reserved + roomCount <= floor(total_inventory * (100 + overbookingPct) / 100)`)
 *  2. Idempotent reservation API (`reservationId` UNIQUE key + SHA-256 payload-hash drift rejection)
 *     and Temporal Saga state transitions (`PENDING_PAYMENT -> CONFIRMED / CANCELLED`)
 *  3. Pessimistic locking with canonical `ORDER BY hotel_id ASC, room_type_id ASC, date ASC` deadlock
 *     avoidance vs unsorted circular-wait deadlocks (`SQLSTATE 40P01`), plus OCC (`version` CAS)
 *  4. Asynchronous Debezium-style CDC -> Valkey/Redis inventory cache proving stale cache reads never cause
 *     overselling when the ACID database enforces the authoritative booking invariant
 *  5. Back-of-the-envelope capacity, funnel conversion (3 -> 30 -> 300 QPS), 73M-row horizon, and 16-shard OTA sizing
 */

import { createHash } from 'node:crypto';
import {
  DeadlockDetectedError,
  HotelReservationDatabaseCore,
} from './19-hotel-reservation-core.ts';

export {
  computeOverbookingCap,
  DeadlockDetectedError,
  expandStayDates,
  IdempotencyPayloadMismatchError,
  OptimisticLockConflictError,
  OverbookingLimitExceededError,
  type ReservationRecord,
  type ReservationRequest,
  type RoomTypeInventoryRow,
} from './19-hotel-reservation-core.ts';

function sha256Hex(canonical: string): string {
  return createHash('sha256').update(canonical).digest('hex');
}

/**
 * Authoritative relational database engine for `room_type_inventory` and `reservation`,
 * paired with an asynchronous Debezium-style CDC stream feeding a Valkey/Redis inventory cache.
 */
export class HotelReservationDatabase extends HotelReservationDatabaseCore {
  constructor(options: { overbookingPct?: number } = {}) {
    super({ ...options, payloadHasher: sha256Hex });
  }
}

/**
 * Step-by-step row-lock acquisition simulator proving why unsorted multi-row `SELECT ... FOR UPDATE`
 * across overlapping `(hotel_id, room_type_id, date)` targets deadlocks (`SQLSTATE 40P01`) when two
 * concurrent transactions interleave lock requests in opposite order, whereas canonical ascending
 * composite-key ordering (`ORDER BY hotel_id ASC, room_type_id ASC, date ASC`) serializes cleanly.
 */
export function simulateConcurrentLockOrder(params: {
  txADates: readonly string[];
  txBDates: readonly string[];
  canonicalSort: boolean;
}): { committedInOrder: readonly ['txA', 'txB'] } {
  if (params.txADates.length === 0 || params.txBDates.length === 0) {
    throw new RangeError('txADates and txBDates must be non-empty');
  }

  const orderA = params.canonicalSort ? [...params.txADates].sort() : [...params.txADates];
  const orderB = params.canonicalSort ? [...params.txBDates].sort() : [...params.txBDates];

  const heldByA = new Set<string>();
  const heldByB = new Set<string>();
  let idxA = 0;
  let idxB = 0;

  while (idxA < orderA.length || idxB < orderB.length) {
    const targetA = orderA[idxA];
    const targetB = orderB[idxB];

    const aBlockedByB = targetA !== undefined && heldByB.has(targetA);
    const bBlockedByA = targetB !== undefined && heldByA.has(targetB);

    if (aBlockedByB && bBlockedByA) {
      throw new DeadlockDetectedError('txA', 'txB', targetB!, targetA!);
    }

    // Interleave lock acquisition steps while neither transaction is blocked;
    // once one transaction blocks on a lock held by the other, the holder runs to commit and releases its locks.
    if (
      targetA !== undefined &&
      !aBlockedByB &&
      (idxA <= idxB || bBlockedByA || targetB === undefined)
    ) {
      if (targetB === targetA && !heldByB.has(targetA)) {
        // Both contend for the exact same next key: txA wins the lock, txB blocks behind txA
        heldByA.add(targetA);
        idxA++;
        while (idxA < orderA.length) {
          const nextA = orderA[idxA]!;
          if (heldByB.has(nextA)) {
            throw new DeadlockDetectedError('txA', 'txB', targetA, nextA);
          }
          heldByA.add(nextA);
          idxA++;
        }
        heldByA.clear();
      } else {
        heldByA.add(targetA);
        idxA++;
        if (idxA === orderA.length) heldByA.clear();
      }
    } else if (targetB !== undefined && !bBlockedByA) {
      heldByB.add(targetB);
      idxB++;
      if (idxB === orderB.length) heldByB.clear();
    }
  }

  return { committedInOrder: ['txA', 'txB'] };
}

export interface HotelCapacityEstimate {
  readonly dailyReservations: number;
  readonly averageReservationTps: number;
  readonly reservationPageQps: number;
  readonly detailPageQps: number;
  readonly inventoryHorizonRows: number;
  readonly otaPerShardQps: number;
}

/**
 * Quantitative capacity and funnel conversion model for ByteByteGo Ch. 22:
 *  - 5,000 hotels, 1,000,000 rooms, 70% occupancy, 3-day average stay
 *  - 10% funnel conversion per step (Detail Page -> Reservation Page -> Confirmed Booking)
 *  - 2-year (730-day) rolling `room_type_inventory` horizon across 20 room types/hotel
 *  - OTA 1,000x scale-out across 16 `hotel_id` shards
 */
export function estimateHotelSystemCapacity(options: {
  hotels: number;
  totalRooms: number;
  occupancyRatio: number;
  avgStayDays: number;
  roomTypesPerHotel: number;
  horizonYears: number;
  funnelStepConversion: number;
  otaPeakQps: number;
  shardCount: number;
}): HotelCapacityEstimate {
  const dailyReservations = (options.totalRooms * options.occupancyRatio) / options.avgStayDays;
  const averageReservationTps = dailyReservations / 86_400;
  const reservationPageQps = averageReservationTps / options.funnelStepConversion;
  const detailPageQps = reservationPageQps / options.funnelStepConversion;
  const inventoryHorizonRows =
    options.hotels * options.roomTypesPerHotel * options.horizonYears * 365;
  const otaPerShardQps = options.otaPeakQps / options.shardCount;

  return {
    dailyReservations,
    averageReservationTps,
    reservationPageQps,
    detailPageQps,
    inventoryHorizonRows,
    otaPerShardQps,
  };
}
