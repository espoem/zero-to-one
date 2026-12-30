// Seeded-bug spec: deposit treats every unoccupied compartment as free, including an out-of-service one. outOfServiceStaysEmpty must fail (exit 12).
// Bounds: compartments c1 (S) and c2 (M), parcels p1|p2, sizes S|M, codes a|b (each issued at most once), clock 0..2, ttl 1.
// Unmodeled: size L, custom strategies, notification listeners, concurrent calls, clock rollback and more than two deposits.
// Implementation: architecture/system-design/examples/lib/28-parcel-locker.ts (ParcelLocker).
import { ParcelLocker } from './mutants/parcel-locker-deposit-out-of-service-bug.ts';

let now = 0;
let offeredCode: 'a' | 'b' = 'a';
let locker = new ParcelLocker(
  [
    { id: 'c1', size: 'S' },
    { id: 'c2', size: 'M' },
  ],
  { clock: () => now, newCode: () => offeredCode, ttlMs: 1 },
);
let heldC1: 'none' | 'p1' | 'p2' = 'none';
let heldC2: 'none' | 'p1' | 'p2' = 'none';
let disabledC1 = false;
let disabledC2 = false;

export const deposit = (parcel: 'p1' | 'p2', size: 'S' | 'M', code: 'a' | 'b') => {
  offeredCode = code;
  const result = locker.deposit(parcel, size);
  if (!result.ok) return;
  if (result.compartmentId === 'c1') heldC1 = parcel;
  else heldC2 = parcel;
};

export const pickUp = (code: 'a' | 'b') => {
  const result = locker.pickUp(code);
  if (!result.ok) return;
  if (result.compartmentId === 'c1') heldC1 = 'none';
  else heldC2 = 'none';
};

export const advanceClock = () => {
  if (now < 2) now += 1;
};

export const returnExpired = () => {
  for (const parcel of locker.returnExpired()) {
    if (heldC1 === parcel) heldC1 = 'none';
    if (heldC2 === parcel) heldC2 = 'none';
  }
};

export const disable = (id: 'c1' | 'c2') => {
  if (!locker.disable(id)) return;
  if (id === 'c1') disabledC1 = true;
  else disabledC2 = true;
};

export const enable = (id: 'c1' | 'c2') => {
  if (!locker.enable(id)) return;
  if (id === 'c1') disabledC1 = false;
  else disabledC2 = false;
};

// Invariant: [Module 29 §1.8](../../../modules/29-design-vocabulary-i-software-system-architecture.md#18-the-object-oriented-design-round)
// Every accepted parcel that is not yet released is in exactly its compartment.
export const acceptedParcelsStayStored = (): boolean => {
  const [c1, c2] = locker.contents();
  return (c1?.parcelId ?? 'none') === heldC1 && (c2?.parcelId ?? 'none') === heldC2;
};

// Invariant: [Module 29 §1.8](../../../modules/29-design-vocabulary-i-software-system-architecture.md#18-the-object-oriented-design-round)
// A compartment taken out of service stays out of service, and empty, until it is enabled.
export const outOfServiceStaysEmpty = (): boolean => {
  const [c1, c2] = locker.contents();
  if (disabledC1 && c1?.state !== 'out-of-service') return false;
  if (disabledC2 && c2?.state !== 'out-of-service') return false;
  return true;
};
