import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { AppendLog } from './lib/09-append-log.ts';
import { SnapshotStore } from './lib/09-snapshot.ts';

test('a snapshot shows one moment, although clients go on writing', () => {
  const store = new SnapshotStore();
  store.set('a', '1');
  store.set('b', '1');
  store.startSnapshot();
  assert.equal(store.saveNext(), true, 'a is saved, b is not');
  store.set('a', '2');
  store.set('b', '2');
  store.set('c', '2');
  assert.deepEqual(Object.fromEntries(store.snapshot ?? []), { a: '1', b: '1' });
  assert.equal(store.get('b'), '2');
});

test('a snapshot equals the state at its start for any order of steps', () => {
  const step = fc.record({
    kind: fc.constantFrom('set', 'delete', 'save'),
    key: fc.constantFrom('a', 'b', 'c', 'd'),
    value: fc.nat(9).map(String),
  });
  fc.assert(
    fc.property(fc.array(step), fc.array(step), (before, during) => {
      const store = new SnapshotStore();
      const run = ({ kind, key, value }: { kind: string; key: string; value: string }) => {
        if (kind === 'set') store.set(key, value);
        else if (kind === 'delete') store.delete(key);
        else store.saveNext();
      };
      before.forEach(run);
      const expected = ['a', 'b', 'c', 'd'].map((key) => store.get(key));
      store.startSnapshot();
      during.forEach(run);
      while (store.saveNext());
      assert.deepEqual(
        ['a', 'b', 'c', 'd'].map((key) => store.snapshot?.get(key)),
        expected,
      );
    }),
  );
});

test('a power failure loses what was not synced', () => {
  const log = new AppendLog();
  log.add('n', 1);
  log.sync();
  log.add('n', 1);
  log.crash();
  assert.equal(log.get('n'), 1);
});

test('changes during a rewrite are kept, and the log is short', () => {
  const log = new AppendLog();
  for (let i = 0; i < 100; i += 1) log.add('n', 1);
  log.startRewrite();
  log.add('n', 1);
  log.sync();
  log.finishRewrite();
  assert.equal(log.entries, 1);
  log.crash();
  assert.equal(log.get('n'), 101);
});

test('after a crash the log has exactly the synced changes', () => {
  const step = fc.constantFrom('add', 'sync', 'start', 'finish', 'crash');
  fc.assert(
    fc.property(fc.array(step, { maxLength: 60 }), (steps) => {
      const log = new AppendLog();
      let synced = 0;
      for (const kind of steps) {
        if (kind === 'add') log.add('n', 1);
        if (kind === 'start') log.startRewrite();
        if (kind === 'sync') log.sync();
        if (kind === 'finish') log.finishRewrite();
        if (kind === 'start' || kind === 'sync') synced = log.get('n');
        if (kind === 'crash') {
          log.crash();
          assert.equal(log.get('n'), synced);
        }
      }
    }),
  );
});
