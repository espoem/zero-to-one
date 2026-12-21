// Seeded-bug spec: reserve skips overbooking cap check, so hotelOverbookingAndIdempotencySafe must fail (exit 12).
// Bounds: 1 hotel 'h1', 1 room type 'r1', 2 seeded nights (2026-01-01, 2026-01-02), inventory 1, overbookingPct 0, reservationIds res1|res2, roomCount 1, half-open stays [01,02)|[02,03)|[01,03), at most 4 steps.
// Bounds: 1 hotel 'h1', 1 room type 'r1', 2 seeded nights (2026-01-01, 2026-01-02), inventory 1, overbookingPct 0, reservationIds res1|res2, roomCount 1, half-open stays [01,02)|[02,03)|[01,03), at most 4 steps.
// Unmodeled: SHA-256 digest computation (uses injective canonical string key via HotelReservationDatabaseCore), OCC version mismatches, multi-hotel locking, and concurrent row-lock interleavings.
// Implementation: architecture/system-design/examples/lib/19-hotel-reservation-core.ts (HotelReservationDatabaseCore; subclassed with SHA-256 by hotel-models.ts).
import { HotelReservationDatabaseCore } from './mutants/hotel-reservation-bug.ts';

let db = new HotelReservationDatabaseCore({ overbookingPct: 0 });
db.seedInventoryHorizon({
  hotelId: 'h1',
  roomTypeId: 'r1',
  startDate: '2026-01-01',
  days: 2,
  totalInventory: 1,
});

let steps = 0;
let res1Active = false;
let res1Stay: 'none' | 'd1' | 'd2' | 'both' = 'none';
let res2Active = false;
let res2Stay: 'none' | 'd1' | 'd2' | 'both' = 'none';
let violation = false;

const startFor = (stay: 'd1' | 'd2' | 'both') => (stay === 'd2' ? '2026-01-02' : '2026-01-01');
const endFor = (stay: 'd1' | 'd2' | 'both') => (stay === 'd1' ? '2026-01-02' : '2026-01-03');
const usesDay = (stay: 'none' | 'd1' | 'd2' | 'both', day: 'd1' | 'd2') =>
  stay === 'both' || stay === day;

const reservedOn = (day: 'd1' | 'd2'): number =>
  (res1Active && usesDay(res1Stay, day) ? 1 : 0) + (res2Active && usesDay(res2Stay, day) ? 1 : 0);

export const reserve = (resId: 'res1' | 'res2', stay: 'd1' | 'd2' | 'both') => {
  if (steps >= 4) return;
  const isRes1 = resId === 'res1';
  const prevStay = isRes1 ? res1Stay : res2Stay;
  const seen = prevStay !== 'none';
  const wouldExceed =
    (usesDay(stay, 'd1') && reservedOn('d1') + 1 > 1) ||
    (usesDay(stay, 'd2') && reservedOn('d2') + 1 > 1);
  let threw = false;
  let dedup = false;
  try {
    const out = db.reserve({
      reservationId: resId,
      hotelId: 'h1',
      roomTypeId: 'r1',
      startDate: startFor(stay),
      endDate: endFor(stay),
      roomCount: 1,
    });
    dedup = out.deduplicated;
  } catch {
    threw = true;
    const expectedMismatch = seen && prevStay !== stay;
    const expectedOverbook = !seen && wouldExceed;
    if (!expectedMismatch && !expectedOverbook) violation = true;
  }
  if (!threw) {
    if (seen) {
      if (!dedup || prevStay !== stay) violation = true;
    } else {
      if (dedup || wouldExceed) violation = true;
      if (isRes1) {
        res1Active = true;
        res1Stay = stay;
      } else {
        res2Active = true;
        res2Stay = stay;
      }
    }
  }
  steps += 1;
};

export const cancel = (resId: 'res1' | 'res2') => {
  if (steps >= 4) return;
  const wasActive = resId === 'res1' ? res1Active : res2Active;
  const changed = db.cancelReservation(resId);
  if (changed !== wasActive) violation = true;
  if (resId === 'res1') res1Active = false;
  else res2Active = false;
  steps += 1;
};

// Invariant: [Module 19 §2.3](../../../modules/19-hotel-reservation-system.md#23-the-off-by-one-checkout-bug-between-vs-half-open-checkin-checkout-and-controlled-overbooking)
// Half-open stays never reserve checkout night, reserved count per night stays within [0, cap],
// reservationId deduplicates matching payloads and rejects drift, and cancel is idempotent.
export const hotelOverbookingAndIdempotencySafe = (): boolean => {
  if (violation) return false;
  const r1 = db.getInventoryRow('h1', 'r1', '2026-01-01')!;
  const r2 = db.getInventoryRow('h1', 'r1', '2026-01-02')!;
  if (r1.totalReserved < 0 || r1.totalReserved > 1) return false;
  if (r2.totalReserved < 0 || r2.totalReserved > 1) return false;
  return r1.totalReserved === reservedOn('d1') && r2.totalReserved === reservedOn('d2');
};
