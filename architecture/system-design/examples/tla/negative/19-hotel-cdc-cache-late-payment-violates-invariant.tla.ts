// Seeded-bug spec: a late payment confirms a cancelled reservation (exit 12).
// Bounds: one room type with one room and one night, reservations r1 and r2, at most 6 steps.
// Unmodeled: loss or reordering of change events, a cache that expires, several nights and shards, and SHA-256 (the core uses the canonical string).
// Implementation: architecture/system-design/examples/lib/19-hotel-reservation-core.ts (HotelReservationDatabaseCore).
import { HotelReservationDatabaseCore } from './mutants/hotel-late-payment.ts';

const stay = {
  hotelId: 'h1',
  roomTypeId: 'r1',
  startDate: '2026-01-01',
  endDate: '2026-01-02',
  roomCount: 1,
};
let db = new HotelReservationDatabaseCore({ overbookingPct: 0 });
db.seedInventoryHorizon({ ...stay, days: 1, totalInventory: 1 });
let steps = 0;
let cacheIsCurrent = true;
let cancelled: string[] = [];
let revived = false;

export const reserve = (reservationId: 'r1' | 'r2') => {
  if (steps >= 6) return;
  steps += 1;
  try {
    const options = { initialStatus: 'PENDING_PAYMENT' as const };
    if (!db.reserve({ ...stay, reservationId }, options).deduplicated) cacheIsCurrent = false;
  } catch {
    // The night is sold out.
  }
};

export const cancel = (reservationId: 'r1' | 'r2') => {
  if (steps >= 6) return;
  steps += 1;
  if (!db.cancelReservation(reservationId)) return;
  cacheIsCurrent = false;
  cancelled = [...cancelled, reservationId].sort();
};

export const confirmPayment = (reservationId: 'r1' | 'r2') => {
  if (steps >= 6) return;
  steps += 1;
  if (db.confirmPayment(reservationId) && cancelled.includes(reservationId)) revived = true;
};

export const flush = () => {
  if (steps >= 6) return;
  steps += 1;
  db.flushCdcToCache();
  cacheIsCurrent = true;
};

// Invariant: [Module 19 §4.2](../../../modules/19-hotel-reservation-system.md#42-valkeyredis-inventory-cache-synchronized-via-debezium-cdc)
// After all change events are applied, the cache says the same as the database.
export const flushedCacheMatchesTheDatabase = (): boolean => {
  const free = db.getInventoryRow('h1', 'r1', '2026-01-01')!.totalReserved === 0;
  return !cacheIsCurrent || db.checkCachedAvailability(stay) === free;
};

// Invariant: [Module 19 §5.2](../../../modules/19-hotel-reservation-system.md#52-coordinating-with-external-payment-service-why-saga-beats-2pc)
// A late payment does not confirm a reservation that was cancelled.
export const cancelledReservationStaysCancelled = (): boolean => !revived;
