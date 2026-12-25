import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { CountingTask } from './lib/10-counting-task.ts';
import { type WindowCount, WindowedCount } from './lib/10-windowed-count.ts';

test('a record that arrives late but within the grace period is counted', () => {
  const windows = new WindowedCount(60, 10);
  windows.add('Brno', 50);
  windows.add('Brno', 65);
  assert.deepEqual(windows.add('Brno', 55), { key: 'Brno', start: 0, count: 2 });
  assert.deepEqual(windows.takeClosed(), []);
});

test('a record after the grace period is dropped', () => {
  const windows = new WindowedCount(60, 10);
  windows.add('Brno', 50);
  windows.add('Brno', 70);
  assert.equal(windows.add('Brno', 55), undefined);
  assert.deepEqual(windows.takeClosed(), [{ key: 'Brno', start: 0, count: 1 }]);
});

test('one record with a time in the future closes the earlier windows of all keys', () => {
  const windows = new WindowedCount(60, 10);
  windows.add('Brno', 50);
  windows.add('Brno', 100_000);
  assert.equal(windows.add('Praha', 51), undefined, 'another key is affected too');
});

test('the last window stays open until a newer record arrives', () => {
  const windows = new WindowedCount(60, 10);
  windows.add('Brno', 50);
  assert.deepEqual(windows.takeClosed(), []);
  windows.add('Praha', 70);
  assert.deepEqual(windows.takeClosed(), [{ key: 'Brno', start: 0, count: 1 }]);
});

const record = fc.record({ key: fc.constantFrom('a', 'b'), timestamp: fc.nat({ max: 100 }) });

test('final counts are correct and each window is closed once', () => {
  fc.assert(
    fc.property(
      fc.array(record),
      fc.integer({ min: 1, max: 20 }),
      fc.nat({ max: 20 }),
      (records, size, grace) => {
        const windows = new WindowedCount(size, grace);
        const accepted: string[] = [];
        const final: WindowCount[] = [];
        let latest = 0;
        for (const { key, timestamp } of records) {
          latest = Math.max(latest, timestamp);
          const start = Math.floor(timestamp / size) * size;
          const update = windows.add(key, timestamp);
          assert.equal(update !== undefined, start + size + grace > latest);
          if (update) accepted.push(`${key}@${start}`);
          final.push(...windows.takeClosed());
        }
        for (const { key, start, count } of final) {
          assert.equal(count, accepted.filter((window) => window === `${key}@${start}`).length);
        }
        assert.equal(new Set(final.map(({ key, start }) => `${key}@${start}`)).size, final.length);
      },
    ),
  );
});

test('a restart neither loses nor repeats a count', () => {
  const task = new CountingTask(['Brno', 'Praha', 'Brno']);
  task.process();
  task.commit();
  task.process();
  task.process();
  assert.equal(task.count('Brno'), 2);
  task.restart();
  assert.equal(task.offset, 1);
  assert.equal(task.count('Brno'), 1);
  while (task.process());
  assert.equal(task.count('Brno'), 2);
  assert.equal(task.count('Praha'), 1);
});

test('the state always matches the records before the current offset', () => {
  const action = fc.constantFrom('process', 'process', 'commit', 'restart');
  fc.assert(
    fc.property(fc.array(fc.constantFrom('a', 'b')), fc.array(action), (input, actions) => {
      const task = new CountingTask(input);
      for (const name of actions as ('process' | 'commit' | 'restart')[]) {
        task[name]();
        const done = input.slice(0, task.offset);
        for (const key of ['a', 'b']) {
          assert.equal(task.count(key), done.filter((other) => other === key).length);
        }
      }
    }),
  );
});
