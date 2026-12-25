import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { SnapshotStore, WriteConflict } from './lib/07-snapshot-store.ts';

function storeWith(values: Record<string, number>): SnapshotStore {
  const store = new SnapshotStore();
  store.begin('setup');
  for (const [key, value] of Object.entries(values)) store.write('setup', key, value);
  store.commit('setup');
  return store;
}

test('a transaction does not see what others commit after its start', () => {
  const store = storeWith({ a: 1 });
  store.begin('reader');
  store.begin('writer');
  store.write('writer', 'a', 2);
  store.commit('writer');
  assert.equal(store.read('reader', 'a'), 1);
});

test('the second writer of a value is aborted, also after the first one has committed', () => {
  const store = storeWith({ a: 1 });
  for (const id of ['first', 'second', 'third']) store.begin(id);
  store.write('first', 'a', 2);
  assert.throws(() => store.write('second', 'a', 3), WriteConflict);
  store.commit('first');
  assert.throws(() => store.write('third', 'a', 4), WriteConflict);
  assert.equal(store.isOpen('third'), false);
});

test('two transactions that read both values and write different ones break a rule together', () => {
  const store = storeWith({ ada: 1, bob: 1 });
  for (const [id, other] of [
    ['ada', 'bob'],
    ['bob', 'ada'],
  ] as const) {
    store.begin(id);
    assert.equal(store.read(id, other), 1);
  }
  for (const id of ['ada', 'bob']) store.write(id, id, 0);
  for (const id of ['ada', 'bob']) store.commit(id);
  assert.equal(store.committed('ada')! + store.committed('bob')!, 0);
});

test('writing the value that a decision depends on prevents this', () => {
  const store = storeWith({ ada: 1, bob: 1 });
  store.begin('ada');
  store.begin('bob');
  store.write('ada', 'bob', store.read('ada', 'bob')!);
  assert.throws(() => store.write('bob', 'bob', 0), WriteConflict);
});

test('an aborted transaction leaves nothing behind', () => {
  const store = storeWith({ a: 1 });
  store.begin('t');
  store.write('t', 'a', 9);
  store.abort('t');
  assert.equal(store.committed('a'), 1);
});

test('money is neither lost nor created by any mixture of transfers', () => {
  const account = fc.constantFrom('a', 'b', 'c');
  const step = fc.record({
    id: fc.constantFrom('t1', 't2', 't3'),
    from: account,
    to: account,
    end: fc.constantFrom('commit', 'abort', 'none'),
  });
  fc.assert(
    fc.property(fc.array(step, { maxLength: 30 }), (steps) => {
      const store = storeWith({ a: 10, b: 10, c: 10 });
      for (const { id, from, to, end } of steps) {
        if (!store.isOpen(id)) store.begin(id);
        try {
          store.write(id, from, store.read(id, from)! - 1);
          store.write(id, to, store.read(id, to)! + 1);
        } catch (error) {
          if (!(error instanceof WriteConflict)) throw error;
          continue;
        }
        if (end === 'commit') store.commit(id);
        if (end === 'abort') store.abort(id);
      }
      const total = ['a', 'b', 'c'].reduce((sum, key) => sum + store.committed(key)!, 0);
      assert.equal(total, 30);
    }),
  );
});
