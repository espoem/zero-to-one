import assert from 'node:assert/strict';
import test from 'node:test';
import fc from 'fast-check';
import { TransactionalLog } from './lib/06-transactional-log.ts';

test('a transaction becomes visible as a whole when its commit marker is written', () => {
  const log = new TransactionalLog();
  const epoch = log.init(1);
  log.appendInTransaction(1, epoch, 'a');
  log.appendInTransaction(1, epoch, 'b');
  assert.deepEqual(log.readCommitted(0), { values: [], position: 0 });
  log.end(1, epoch, 'commit');
  assert.deepEqual(log.readCommitted(0), { values: ['a', 'b'], position: 3 });
});

test('aborted records stay in the log and only read_committed skips them', () => {
  const log = new TransactionalLog();
  const epoch = log.init(1);
  log.appendInTransaction(1, epoch, 'a');
  log.end(1, epoch, 'abort');
  log.append('b');
  assert.deepEqual(log.readUncommitted(0).values, ['a', 'b']);
  assert.deepEqual(log.readCommitted(0), { values: ['b'], position: 3 });
});

test('an open transaction holds back every later record of the partition', () => {
  const log = new TransactionalLog();
  const epoch = log.init(1);
  log.append('before');
  log.appendInTransaction(1, epoch, 'open');
  log.append('after');
  assert.deepEqual(log.readCommitted(0), { values: ['before'], position: 1 });
  log.end(1, epoch, 'abort');
  assert.deepEqual(log.readCommitted(1).values, ['after']);
});

test('a new instance aborts the open transaction and fences the old one', () => {
  const log = new TransactionalLog();
  const old = log.init(1);
  log.appendInTransaction(1, old, 'a');
  const current = log.init(1);
  assert.throws(() => log.appendInTransaction(1, old, 'b'), /producer 1 is fenced/);
  assert.throws(() => log.end(1, old, 'commit'), /producer 1 is fenced/);
  log.appendInTransaction(1, current, 'c');
  log.end(1, current, 'commit');
  assert.deepEqual(log.readCommitted(0).values, ['c']);
});

test('a read_committed reader gets each committed record exactly once and in order', () => {
  const step = fc.tuple(
    fc.constantFrom('append', 'send', 'send', 'commit', 'abort', 'restart', 'read'),
    fc.constantFrom(1, 2),
  );
  fc.assert(
    fc.property(fc.array(step, { maxLength: 60 }), (steps) => {
      const log = new TransactionalLog();
      const epochs = new Map([1, 2].map((id) => [id, log.init(id)]));
      const pending = new Map<number, number[]>([
        [1, []],
        [2, []],
      ]);
      const committed: number[] = [];
      const seen: string[] = [];
      let position = 0;
      const read = () => {
        const result = log.readCommitted(position);
        seen.push(...result.values);
        position = result.position;
      };
      steps.forEach(([action, id], i) => {
        const own = pending.get(id)!;
        if (action === 'append') {
          log.append(String(i));
          committed.push(i);
        } else if (action === 'send') {
          log.appendInTransaction(id, epochs.get(id)!, String(i));
          own.push(i);
        } else if (action === 'read') {
          read();
        } else if (action === 'restart') {
          epochs.set(id, log.init(id));
          own.length = 0;
        } else if (own.length > 0) {
          log.end(id, epochs.get(id)!, action);
          if (action === 'commit') committed.push(...own);
          own.length = 0;
        }
      });
      for (const id of [1, 2]) log.init(id);
      read();
      assert.deepEqual(seen, committed.toSorted((a, b) => a - b).map(String));
    }),
    { numRuns: 1000 },
  );
});
