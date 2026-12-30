import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import { type LockerOptions, ParcelLocker, type Size } from './lib/28-parcel-locker.ts';

const COMPARTMENTS = [
  { id: 'l1', size: 'L' },
  { id: 's1', size: 'S' },
  { id: 'm1', size: 'M' },
] as const;
const TTL = 100;

function setup(overrides: Partial<LockerOptions> = {}) {
  const clock = { now: 0 };
  let issued = 0;
  const locker = new ParcelLocker(COMPARTMENTS, {
    clock: () => clock.now,
    newCode: () => `code-${(issued += 1)}`,
    ttlMs: TTL,
    ...overrides,
  });
  return { locker, clock };
}

function depositOk(locker: ParcelLocker, parcelId: string, size: Size) {
  const result = locker.deposit(parcelId, size);
  assert.ok(result.ok, `deposit of ${parcelId} failed`);
  return result;
}

describe('Parcel locker (Module 29 §1.8)', () => {
  it('chooses the smallest free compartment that fits', () => {
    const { locker } = setup();
    assert.equal(depositOk(locker, 'a', 'S').compartmentId, 's1');
    assert.equal(depositOk(locker, 'b', 'S').compartmentId, 'm1');
    assert.deepEqual(locker.deposit('c', 'M').ok, true);
    assert.deepEqual(locker.deposit('d', 'S'), { ok: false, reason: 'no-compartment' });
  });

  it('refuses a second parcel with the same id', () => {
    const { locker } = setup();
    depositOk(locker, 'a', 'S');
    assert.deepEqual(locker.deposit('a', 'S'), { ok: false, reason: 'duplicate-parcel' });
  });

  it('refuses a wrong code and a reused code', () => {
    const { locker } = setup();
    const { code } = depositOk(locker, 'a', 'S');
    assert.deepEqual(locker.pickUp('wrong'), { ok: false, reason: 'unknown-code' });
    assert.deepEqual(locker.pickUp(code), { ok: true, parcelId: 'a', compartmentId: 's1' });
    assert.deepEqual(locker.pickUp(code), { ok: false, reason: 'unknown-code' });
  });

  it('never issues a code twice, even when the generator repeats', () => {
    const { locker } = setup({ newCode: () => 'same' });
    depositOk(locker, 'a', 'S');
    locker.pickUp('same');
    assert.deepEqual(locker.deposit('b', 'S'), { ok: false, reason: 'no-code' });
    assert.ok(locker.contents().every((c) => c.state === 'free'));
  });

  it('keeps an expired parcel in its compartment until the courier returns it', () => {
    const { locker, clock } = setup();
    const { code } = depositOk(locker, 'a', 'S');
    assert.deepEqual(locker.returnExpired(), []);
    clock.now = TTL;
    assert.deepEqual(locker.pickUp(code), { ok: false, reason: 'expired' });
    assert.equal(depositOk(locker, 'b', 'S').compartmentId, 'm1');
    assert.deepEqual(locker.returnExpired(), ['a']);
    assert.deepEqual(locker.pickUp(code), { ok: false, reason: 'unknown-code' });
  });

  it('never chooses an out-of-service compartment and never disables an occupied one', () => {
    const { locker } = setup();
    assert.equal(locker.disable('s1'), true);
    assert.equal(depositOk(locker, 'a', 'S').compartmentId, 'm1');
    assert.equal(locker.disable('m1'), false);
    assert.equal(locker.enable('s1'), true);
    assert.equal(depositOk(locker, 'b', 'S').compartmentId, 's1');
  });

  it('rejects a strategy that picks a compartment outside the offered list', () => {
    const { locker } = setup({ strategy: () => ({ id: 's1', size: 'S' }) });
    assert.throws(() => locker.deposit('a', 'M'), /unusable compartment/);
  });

  it('keeps the deposit and informs other listeners when one listener throws', () => {
    const errors: unknown[] = [];
    const { locker } = setup({ onListenerError: (error) => errors.push(error) });
    const seen: string[] = [];
    locker.subscribe(() => {
      throw new Error('SMS gateway down');
    });
    const unsubscribe = locker.subscribe((event) => seen.push(event.type));
    const { code } = depositOk(locker, 'a', 'S');
    unsubscribe();
    assert.equal(locker.pickUp(code).ok, true);
    assert.deepEqual(seen, ['deposited']);
    assert.equal(errors.length, 2);
  });

  it('leaves the compartment free when the clock throws or the slot changes during a deposit', () => {
    const broken = setup({
      clock: () => {
        throw new Error('no clock');
      },
    }).locker;
    assert.throws(() => broken.deposit('a', 'S'), /no clock/);
    assert.ok(broken.contents().every((c) => c.state === 'free'));

    const { locker } = setup({
      newCode: () => {
        locker.disable('s1');
        return 'code';
      },
    });
    assert.throws(() => locker.deposit('a', 'S'), /changed during deposit/);
    assert.equal(locker.contents().find((c) => c.id === 's1')?.state, 'out-of-service');
  });

  it('refuses a time to live that is not a positive finite number', () => {
    for (const ttlMs of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      assert.throws(() => setup({ ttlMs }), RangeError);
    }
  });

  it('matches a naive model on random operation sequences', () => {
    const rank = { S: 0, M: 1, L: 2 };
    const size = fc.constantFrom<Size>('S', 'M', 'L');
    const compartment = fc.constantFrom('s1', 'm1', 'l1');
    const operation = fc.oneof(
      fc.record({ kind: fc.constant('deposit' as const), parcel: fc.nat(5), size }),
      // Picks one of the codes issued so far (used ones too) or a code never issued.
      fc.record({ kind: fc.constant('pickUp' as const), which: fc.nat(8) }),
      fc.record({ kind: fc.constant('advance' as const), ms: fc.constantFrom(0, 50, TTL) }),
      fc.record({ kind: fc.constant('return' as const) }),
      fc.record({ kind: fc.constantFrom('disable' as const, 'enable' as const), compartment }),
    );
    fc.assert(
      fc.property(fc.array(operation, { maxLength: 40 }), (operations) => {
        const { locker, clock } = setup();
        // Naive model: one record per compartment, scanned in size order.
        const model = [...COMPARTMENTS].map((c) => ({
          ...c,
          out: false,
          load: undefined as { parcel: string; code: string; until: number } | undefined,
        }));
        const bySize = [...model].sort((a, b) => rank[a.size] - rank[b.size]);
        const codes: string[] = [];
        for (const op of operations) {
          if (op.kind === 'deposit') {
            const parcel = `p${op.parcel}`;
            const result = locker.deposit(parcel, op.size);
            const duplicate = model.some((c) => c.load?.parcel === parcel);
            const target = bySize.find((c) => !c.out && !c.load && rank[c.size] >= rank[op.size]);
            assert.equal(result.ok, !duplicate && target !== undefined);
            if (result.ok && target) {
              assert.equal(result.compartmentId, target.id);
              target.load = { parcel, code: result.code, until: clock.now + TTL };
              codes.push(result.code);
            }
          } else if (op.kind === 'pickUp') {
            const code = codes[op.which] ?? 'never-issued';
            const holder = model.find((c) => c.load?.code === code);
            const allowed = holder?.load !== undefined && clock.now < holder.load.until;
            assert.equal(locker.pickUp(code).ok, allowed);
            if (holder && allowed) holder.load = undefined;
          } else if (op.kind === 'advance') {
            clock.now += op.ms;
          } else if (op.kind === 'return') {
            const due = model.filter((c) => c.load && clock.now >= c.load.until);
            assert.deepEqual(
              locker.returnExpired(),
              due.map((c) => c.load?.parcel),
            );
            for (const c of due) c.load = undefined;
          } else {
            const c = model.find((entry) => entry.id === op.compartment);
            assert.ok(c);
            const disable = op.kind === 'disable';
            const allowed = disable ? !c.out && !c.load : c.out;
            assert.equal(locker[op.kind](c.id), allowed);
            if (allowed) c.out = disable;
          }
          assert.deepEqual(
            locker.contents(),
            model.map((c) => ({
              id: c.id,
              state: c.out ? 'out-of-service' : c.load ? 'occupied' : 'free',
              parcelId: c.load?.parcel,
            })),
          );
        }
      }),
      { numRuns: 500 },
    );
  });
});
