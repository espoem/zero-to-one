import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { emptySlot, invalidate, look, store } from './lib/10-guarded-cache.ts';

test('a load that began before a change does not store the old value', () => {
  const { slot } = look(emptySlot);
  const version = slot.version; // reads the value 1 from the database
  const changed = invalidate(slot); // somebody else writes the value 2
  assert.equal(store(changed, version, 1).value, undefined);
});

test('after a change, the cache never shows an older value', () => {
  const action = fc.constantFrom('look', 'read', 'store', 'fail', 'change');
  fc.assert(
    fc.property(fc.array(action, { maxLength: 60 }), (actions) => {
      let database = 1;
      let slot = emptySlot;
      let loads: Array<{ version: number; value?: number }> = [];
      for (const what of actions) {
        const first = loads[0];
        if (what === 'look') {
          const next = look(slot);
          slot = next.slot;
          if (next.answer === 'load') loads.push({ version: slot.version });
          if (next.answer === 'hit') assert.equal(slot.value, database);
        } else if (what === 'read') {
          loads = loads.map((load) => ({ value: database, ...load }));
        } else if (what === 'change') {
          database += 1;
          slot = invalidate(slot);
        } else if (first && (what === 'fail' || first.value !== undefined)) {
          slot = store(slot, first.version, what === 'fail' ? undefined : first.value);
          loads.shift();
        }
        assert.ok(loads.filter((load) => load.version === slot.version).length <= 1);
      }
    }),
  );
});
