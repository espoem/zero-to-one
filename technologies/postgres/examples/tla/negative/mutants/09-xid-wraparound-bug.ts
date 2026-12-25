// Seeded bug: allocateWrite() omits the stopLimitAge guard, allowing XID age to exceed maxAge.
export const FROZEN_TRANSACTION_ID = 2;
export const XID_MODULUS = 2 ** 32;
export const XID_HALF = 2 ** 31;

/**
 * Computes the autovacuum trigger threshold:
 *   min(maxThreshold, threshold + scaleFactor * reltuples)
 * The cap is autovacuum_vacuum_max_threshold, new in PostgreSQL 18.
 */
export function autovacuumThreshold(
  reltuples: number,
  threshold = 50,
  scaleFactor = 0.2,
  maxThreshold = 100_000_000,
): number {
  return Math.min(maxThreshold, threshold + scaleFactor * reltuples);
}

/**
 * PostgreSQL modulo-2^31 TransactionIdPrecedes semantics.
 * FrozenTransactionId (2) is strictly older than every normal XID (>= 3).
 */
export function xidPrecedes(a: number, b: number): boolean {
  if (a === b) return false;
  if (a === FROZEN_TRANSACTION_ID && b >= 3) return true;
  if (b === FROZEN_TRANSACTION_ID && a >= 3) return false;
  const diff = (a - b) | 0; // signed 32-bit two's complement difference
  return diff < 0;
}

export interface HorizonInput {
  nextXid: number;
  activeBackendXmins: readonly number[];
  slotXmins: readonly number[];
  preparedXmins: readonly number[];
}

/**
 * Returns the oldest active xmin horizon blocking dead-tuple pruning.
 * If no blockers exist, returns nextXid.
 */
export function computeOldestXminHorizon(input: HorizonInput): number {
  let oldest = input.nextXid;
  for (const xid of input.activeBackendXmins) {
    if (xidPrecedes(xid, oldest)) oldest = xid;
  }
  for (const xid of input.slotXmins) {
    if (xidPrecedes(xid, oldest)) oldest = xid;
  }
  for (const xid of input.preparedXmins) {
    if (xidPrecedes(xid, oldest)) oldest = xid;
  }
  return oldest;
}

/**
 * Bounded state machine modeling XID allocation, aggressive freeze scans,
 * and the xidStopLimit safety shutdown before 2^31 wraparound.
 */
export class XidWraparoundGuardBug {
  nextXid = 3;
  oldestUnfrozenXid = 3;
  readonly stopLimitAge: number;
  readonly warnLimitAge: number;
  readonly maxAge: number;
  writesHalted = false;
  wrappedAround = false;

  constructor(maxAge: number, warnLimitAge: number, stopLimitAge: number) {
    this.maxAge = maxAge;
    this.warnLimitAge = warnLimitAge;
    this.stopLimitAge = stopLimitAge;
  }

  get age(): number {
    return this.nextXid - this.oldestUnfrozenXid;
  }

  get warningActive(): boolean {
    return this.age >= this.warnLimitAge;
  }

  allocateWrite(): boolean {
    // Seeded bug: stopLimitAge write-halt guard omitted.
    this.nextXid += 1;
    if (this.nextXid - this.oldestUnfrozenXid > this.maxAge) {
      this.wrappedAround = true;
    }
    return true;
  }

  freezeUpTo(targetXid: number): void {
    if (targetXid > this.oldestUnfrozenXid && targetXid <= this.nextXid) {
      this.oldestUnfrozenXid = targetXid;
      if (this.age < this.stopLimitAge) {
        this.writesHalted = false;
      }
    }
  }
}
