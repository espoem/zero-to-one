import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { change, save, type Row, type Store } from './lib/06-optimistic-save.ts';

/** A store in which each operation takes as long as the scheduler decides. */
function slowStore(schedule: () => Promise<unknown>): Store<string[]> & { row: Row<string[]> } {
  return {
    row: { version: 1, value: [] },
    async read() {
      await schedule();
      return this.row;
    },
    async write(seen, value) {
      await schedule();
      const result = save(this.row, seen, value);
      if (result !== 'conflict') this.row = result;
      return result;
    },
  };
}

test('every confirmed change is in the final value exactly once, in any order of steps', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.scheduler(),
      fc.integer({ min: 1, max: 5 }),
      fc.integer({ min: 1, max: 3 }),
      async (scheduler, clients, attempts) => {
        const store = slowStore(() => scheduler.schedule(Promise.resolve()));
        const work = Array.from({ length: clients }, (_, i) =>
          change(store, (list) => [...list, `c${i}`], attempts),
        );
        await scheduler.waitFor(Promise.all(work));
        const results = await Promise.all(work);
        const confirmed = results.flatMap((result, i) => (result === 'conflict' ? [] : [`c${i}`]));
        assert.deepEqual(store.row.value.toSorted(), confirmed);
        assert.equal(store.row.version, 1 + confirmed.length);
        assert.ok(confirmed.length >= Math.min(clients, attempts));
      },
    ),
  );
});

test('a change that was based on an old version is refused', () => {
  const first = { version: 1, value: 'draft' };
  const second = save(first, first, 'by Eva');
  assert.deepEqual(second, { version: 2, value: 'by Eva' });
  assert.equal(save(second as Row<string>, first, 'by Adam'), 'conflict');
});
