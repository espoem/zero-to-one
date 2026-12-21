// Seeded-bug spec: confirmBooking leaves holdExpiresAt on a BOOKED seat, so seatStateConsistent must fail (exit 12).
// Bounds: one seat 'A', users u1|u2, hold TTL 0|1000 ms, clock advance 0|500|1000 ms, expected version 0|1|2|3|4, at most 4 successful transitions.
// Unmodeled: multiple seats and cross-seat contention, cancellation/release APIs, concurrent interleavings, clock rollback, payment/PSP webhook races, and retries beyond 4 transitions.
// Implementation: architecture/system-design/examples/lib/system-design-models.ts (FakeClock, SeatInventory).
import { FakeClock, SeatInventory } from './mutants/seat-inventory-bug.ts';

let clock = new FakeClock(0);
let inventory = new SeatInventory(['A'], clock);
let steps = 0;
let mutations = 0;
let illegalMutation = false;
let modelNow = 0;
let heldUser: 'none' | 'u1' | 'u2' = 'none';
let heldExpiryExpected = 0;
let bookedBy: 'none' | 'u1' | 'u2' = 'none';
let bookedVersion = -1;
let lastConfirmedAt = -1;
let lastConfirmedExpiry = -2;

const snapshotKey = () => {
  const seat = inventory.getSeat('A');
  return `${seat.status}:${seat.version}:${seat.holdOwner ?? ''}:${seat.holdExpiresAt ?? ''}`;
};

export const reserve = (user: 'u1' | 'u2', ttl: 0 | 1000, expectedVersion: 0 | 1 | 2 | 3 | 4) => {
  if (steps >= 4) return;
  const before = snapshotKey();
  try {
    inventory.reserveSeat('A', user, expectedVersion, ttl);
  } catch {
    if (snapshotKey() !== before) illegalMutation = true;
    return;
  }
  steps += 1;
  mutations += 1;
  heldUser = user;
  heldExpiryExpected = modelNow + ttl;
};

export const confirm = (user: 'u1' | 'u2', expectedVersion: 0 | 1 | 2 | 3 | 4) => {
  if (steps >= 4) return;
  const before = snapshotKey();
  const seatBefore = inventory.getSeat('A');
  try {
    const version = inventory.confirmBooking('A', user, expectedVersion);
    steps += 1;
    mutations += 1;
    bookedBy = user;
    bookedVersion = version;
    lastConfirmedAt = modelNow;
    lastConfirmedExpiry = seatBefore.holdExpiresAt ?? -2;
  } catch {
    if (snapshotKey() !== before) illegalMutation = true;
    return;
  }
};

export const advanceClock = (ms: 0 | 500 | 1000) => {
  if (steps >= 4) return;
  clock.advance(ms);
  modelNow += ms;
  steps += 1;
};

// Invariant: [Module 10 §1.3](../../../modules/10-contention-inventory-and-financial-correctness.md#13-two-phase-ttl-reservation-holds-and-hotel-overbooking-guards)
// Seat state machine: a booked seat is absorbing, keeps its confirmer and version,
// and was confirmed before its hold expiry; held seats keep the reserver's expiry;
// rejected calls never mutate state.
export const seatStateConsistent = (): boolean => {
  const seat = inventory.getSeat('A');
  if (illegalMutation) return false;
  if (seat.version !== mutations) return false;
  if (bookedVersion !== -1) {
    if (seat.status !== 'BOOKED') return false;
    if (seat.version !== bookedVersion) return false;
    if (seat.holdOwner !== bookedBy) return false;
    if (seat.holdExpiresAt !== undefined) return false;
    if (!(lastConfirmedAt < lastConfirmedExpiry)) return false;
  }
  if (seat.status === 'HELD') {
    if (seat.holdOwner !== heldUser) return false;
    if (seat.holdExpiresAt !== heldExpiryExpected) return false;
  }
  if (seat.status === 'AVAILABLE') {
    return seat.version === 0 && seat.holdExpiresAt === undefined && bookedVersion === -1;
  }
  return true;
};
