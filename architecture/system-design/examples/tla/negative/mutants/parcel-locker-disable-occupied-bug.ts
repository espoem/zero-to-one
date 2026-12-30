// Seeded bug: an occupied compartment may be taken out of service, so its parcel is stranded.
// Parcel locker for Module 29 §1.8: one process, no I/O, clock and code generator injected.
export type Size = 'S' | 'M' | 'L';
export type CompartmentState = 'free' | 'occupied' | 'out-of-service';
export type CompartmentEvent = 'deposit' | 'release' | 'disable' | 'enable';

const RANK: Readonly<Record<Size, number>> = { S: 0, M: 1, L: 2 };
const MAX_CODE_ATTEMPTS = 10;

export const TRANSITIONS: Readonly<
  Record<CompartmentState, Partial<Record<CompartmentEvent, CompartmentState>>>
> = {
  free: { deposit: 'occupied', disable: 'out-of-service' },
  occupied: { release: 'free', disable: 'out-of-service' },
  'out-of-service': { enable: 'free' },
};

export interface Compartment {
  readonly id: string;
  readonly size: Size;
}

/** Strategy: picks one of the compartments that are free and large enough. */
export type CompartmentStrategy = (fitting: readonly Compartment[]) => Compartment | undefined;

export const smallestFit: CompartmentStrategy = (fitting) =>
  fitting.reduce<Compartment | undefined>(
    (best, next) => (best === undefined || RANK[next.size] < RANK[best.size] ? next : best),
    undefined,
  );

export type LockerEvent =
  | { type: 'deposited'; parcelId: string; compartmentId: string; code: string }
  | { type: 'picked-up' | 'returned'; parcelId: string; compartmentId: string };

export type LockerListener = (event: LockerEvent) => void;

export interface LockerOptions {
  readonly clock: () => number;
  readonly newCode: () => string;
  readonly ttlMs: number;
  readonly strategy?: CompartmentStrategy;
  readonly onListenerError?: (error: unknown) => void;
}

export type DepositResult =
  | { ok: true; compartmentId: string; code: string }
  | { ok: false; reason: 'duplicate-parcel' | 'no-compartment' | 'no-code' };

export type PickUpResult =
  | { ok: true; parcelId: string; compartmentId: string }
  | { ok: false; reason: 'unknown-code' | 'expired' };

interface Load {
  readonly parcelId: string;
  readonly code: string;
  readonly expiresAt: number;
}

interface Slot extends Compartment {
  state: CompartmentState;
  load: Load | undefined;
}

export class ParcelLocker {
  private readonly slots: Slot[];
  private readonly options: LockerOptions;
  private readonly listeners = new Set<LockerListener>();
  private readonly issuedCodes = new Set<string>();

  constructor(compartments: readonly Compartment[], options: LockerOptions) {
    if (new Set(compartments.map((c) => c.id)).size !== compartments.length) {
      throw new Error('Compartment ids must be unique');
    }
    if (!Number.isFinite(options.ttlMs) || options.ttlMs <= 0) {
      throw new RangeError('ttlMs must be a positive finite number');
    }
    this.slots = compartments.map(({ id, size }) => ({ id, size, state: 'free', load: undefined }));
    this.options = options;
  }

  subscribe(listener: LockerListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  contents(): { id: string; state: CompartmentState; parcelId: string | undefined }[] {
    return this.slots.map((slot) => ({
      id: slot.id,
      state: slot.state,
      parcelId: slot.state === 'occupied' ? slot.load?.parcelId : undefined,
    }));
  }

  deposit(parcelId: string, size: Size): DepositResult {
    if (this.slots.some((slot) => slot.load?.parcelId === parcelId)) {
      return { ok: false, reason: 'duplicate-parcel' };
    }
    const fitting = this.slots.filter(
      (slot) => slot.state === 'free' && RANK[slot.size] >= RANK[size],
    );
    const strategy = this.options.strategy ?? smallestFit;
    const chosen = strategy(fitting.map(({ id, size: capacity }) => ({ id, size: capacity })));
    if (chosen === undefined) return { ok: false, reason: 'no-compartment' };
    const slot = fitting.find((candidate) => candidate.id === chosen.id);
    if (slot === undefined) throw new Error(`Strategy chose an unusable compartment: ${chosen.id}`);
    const code = this.freshCode();
    if (code === undefined) return { ok: false, reason: 'no-code' };

    // The clock is caller code: read it before any state changes, so a throw leaves the slot free.
    const expiresAt = this.options.clock() + this.options.ttlMs;
    if (!this.apply(slot, 'deposit'))
      throw new Error(`Compartment changed during deposit: ${slot.id}`);
    slot.load = { parcelId, code, expiresAt };
    this.issuedCodes.add(code);
    this.notify({ type: 'deposited', parcelId, compartmentId: slot.id, code });
    return { ok: true, compartmentId: slot.id, code };
  }

  pickUp(code: string): PickUpResult {
    const slot = this.slots.find((candidate) => candidate.load?.code === code);
    if (slot?.load === undefined) return { ok: false, reason: 'unknown-code' };
    if (this.options.clock() >= slot.load.expiresAt) return { ok: false, reason: 'expired' };
    const { parcelId } = slot.load;
    this.release(slot);
    this.notify({ type: 'picked-up', parcelId, compartmentId: slot.id });
    return { ok: true, parcelId, compartmentId: slot.id };
  }

  /** The courier collects every expired parcel. */
  returnExpired(): string[] {
    const now = this.options.clock();
    const returned: string[] = [];
    for (const slot of this.slots) {
      if (slot.load === undefined || now < slot.load.expiresAt) continue;
      const { parcelId } = slot.load;
      this.release(slot);
      returned.push(parcelId);
      this.notify({ type: 'returned', parcelId, compartmentId: slot.id });
    }
    return returned;
  }

  disable(compartmentId: string): boolean {
    return this.apply(this.slot(compartmentId), 'disable');
  }

  enable(compartmentId: string): boolean {
    return this.apply(this.slot(compartmentId), 'enable');
  }

  private slot(compartmentId: string): Slot {
    const found = this.slots.find((slot) => slot.id === compartmentId);
    if (found === undefined) throw new Error(`Unknown compartment: ${compartmentId}`);
    return found;
  }

  private apply(slot: Slot, event: CompartmentEvent): boolean {
    const next = TRANSITIONS[slot.state][event];
    if (next === undefined) return false;
    slot.state = next;
    return true;
  }

  private release(slot: Slot): void {
    this.apply(slot, 'release');
    slot.load = undefined;
  }

  private freshCode(): string | undefined {
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt += 1) {
      const code = this.options.newCode();
      if (!this.issuedCodes.has(code)) return code;
    }
    return undefined;
  }

  // State is already committed here, so a failing listener cannot undo or block the operation.
  private notify(event: LockerEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch (error) {
        (this.options.onListenerError ?? console.error)(error);
      }
    }
  }
}
