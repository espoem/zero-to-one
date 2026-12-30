import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  type Audit,
  type PipelineTask,
  Backfill,
  PartitionStore,
  executeRun,
  orderTasks,
  runBackfill,
} from './lib/partition-pipeline.ts';

const source = (name: string, rows: (interval: number) => string[]): PipelineTask => ({
  name,
  upstream: [],
  run: rows,
});

const step = (name: string, upstream: string[]): PipelineTask => ({
  name,
  upstream,
  run: (_, input) => input.map((row) => `${row}>${name}`),
});

const orders = source('orders', (day) => [`${day}:a`, `${day}:b`]);
const passes: Audit = (rows) => rows.every((row) => !row.includes('bad'));

/** Reachability by brute force: a graph has a cycle if a task reaches itself. */
function isRunnable(tasks: readonly PipelineTask[]): boolean {
  const upstreamOf = new Map(tasks.map((task) => [task.name, task.upstream]));
  const reaches = (from: string, to: string, depth: number): boolean =>
    depth <= tasks.length &&
    upstreamOf.get(from)!.some((name) => name === to || reaches(name, to, depth + 1));
  return tasks.every((task) => !reaches(task.name, task.name, 0));
}

const graph = fc
  .integer({ min: 1, max: 5 })
  .chain((size) =>
    fc.array(fc.subarray(Array.from({ length: size }, (_, index) => `t${index}`)), {
      minLength: size,
      maxLength: size,
    }),
  )
  .map((edges) => edges.map((upstream, index) => step(`t${index}`, upstream)));

describe('Partition pipeline', () => {
  it('a second run of an interval replaces the partition and changes nothing', () => {
    const store = new PartitionStore();
    executeRun(store, [orders], passes, 1);
    executeRun(store, [orders], passes, 1);
    assert.deepEqual(store.read(1), ['1:a', '1:b']);
  });

  it('a failed audit leaves the published partition visible', () => {
    const store = new PartitionStore();
    executeRun(store, [orders], passes, 1);
    const broken = source('orders', () => ['bad']);
    assert.equal(executeRun(store, [broken], passes, 1), 'audit-failed');
    assert.deepEqual(store.read(1), ['1:a', '1:b']);
  });

  it('staged output is not readable', () => {
    const store = new PartitionStore();
    store.stage(1, ['1:a']);
    assert.equal(store.read(1), undefined);
    assert.equal(
      store.publish(1, () => false),
      false,
    );
    assert.equal(store.read(1), undefined);
  });

  it('a retry repeats a failed computation and stops after the last attempt', () => {
    let failures = 2;
    const flaky = source('orders', () => {
      if (failures > 0) {
        failures -= 1;
        throw new Error('source is away');
      }
      return ['a'];
    });
    const store = new PartitionStore();
    assert.equal(executeRun(store, [flaky], passes, 1, 2), 'failed');
    assert.equal(store.read(1), undefined);
    assert.equal(executeRun(store, [flaky], passes, 1, 1), 'published');
  });

  it('a cycle and an unknown upstream task are refused', () => {
    assert.throws(() => orderTasks([step('a', ['b']), step('b', ['a'])]), /cycle/);
    assert.throws(() => orderTasks([step('a', ['gone'])]), /unknown/);
  });

  it('a repeated task name is refused', () => {
    assert.throws(() => orderTasks([step('a', []), step('a', [])]), /unique/);
  });

  it('a run with fewer than one attempt is refused', () => {
    for (const attempts of [0, -1]) {
      assert.throws(() => executeRun(new PartitionStore(), [orders], passes, 1, attempts));
    }
  });

  it('a pick of an interval that is not running is refused', () => {
    const store = new PartitionStore();
    const backfill = new Backfill(store, 1, 3, 2);
    assert.throws(() => runBackfill(store, [orders], passes, backfill, () => 9), /not running/);
    assert.deepEqual(backfill.running(), []);
  });

  it('an error releases all running intervals', () => {
    const store = new PartitionStore();
    const broken: Audit = () => {
      throw new Error('audit is away');
    };
    const backfill = new Backfill(store, 1, 3, 2);
    assert.throws(() => runBackfill(store, [orders], broken, backfill), /audit is away/);
    assert.deepEqual([store.claim(1), store.claim(2)], [true, true]);
  });

  it('a backfill skips an interval that another run holds', () => {
    const store = new PartitionStore();
    store.claim(2);
    const results = runBackfill(store, [orders], passes, new Backfill(store, 1, 4, 2));
    assert.deepEqual([...results.keys()], [1, 3]);
    assert.equal(store.read(2), undefined);
  });

  it('the list of running intervals is a copy', () => {
    const backfill = new Backfill(new PartitionStore(), 1, 3, 2);
    backfill.start();
    const before = backfill.running();
    backfill.start();
    assert.deepEqual(before, [1]);
  });

  it('a backfill holds at most its limit and takes the newest interval first on request', () => {
    const store = new PartitionStore();
    const backfill = new Backfill(store, 1, 5, 2, true);
    assert.deepEqual([backfill.start(), backfill.start(), backfill.start()], [4, 3, null]);
    backfill.finish(4);
    assert.equal(backfill.start(), 2);
  });

  it('two backfills never run the same interval at the same time', () => {
    const store = new PartitionStore();
    const first = new Backfill(store, 1, 3, 1);
    const second = new Backfill(store, 1, 3, 1);
    assert.deepEqual([first.start(), second.start()], [1, 2]);
  });

  it('property: a task graph is ordered if and only if no task reaches itself', () => {
    fc.assert(
      fc.property(graph, (tasks) => {
        if (!isRunnable(tasks)) {
          assert.throws(() => orderTasks(tasks));
          return;
        }
        const done = new Set<string>();
        for (const task of orderTasks(tasks)) {
          assert.ok(task.upstream.every((name) => done.has(name)));
          done.add(task.name);
        }
        assert.equal(done.size, tasks.length);
      }),
    );
  });

  it('property: two backfills in any order give the state of one run per interval', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 6 }),
        fc.integer({ min: 1, max: 4 }),
        fc.boolean(),
        fc.array(fc.nat(3), { minLength: 6, maxLength: 6 }),
        fc.subarray([0, 1, 2, 3, 4, 5]),
        fc.subarray([0, 1, 2, 3, 4, 5]),
        (days, limit, newestFirst, choices, badDays, oldDays) => {
          const load = source('load', (day) => [badDays.includes(day) ? 'bad' : `${day}`]);
          const tasks = [load, step('clean', ['load'])];
          const store = new PartitionStore();
          for (const day of oldDays) {
            store.stage(day, ['old']);
            store.publish(day, passes);
          }
          let turn = 0;
          const pick = (running: readonly number[]) => {
            assert.ok(running.length <= limit);
            return running[choices[turn++ % choices.length]! % running.length]!;
          };
          for (let round = 0; round < 2; round += 1) {
            const backfill = new Backfill(store, 0, days, limit, newestFirst);
            runBackfill(store, tasks, passes, backfill, pick);
            for (let day = 0; day < days; day += 1) {
              const kept = oldDays.includes(day) ? ['old'] : undefined;
              assert.deepEqual(store.read(day), badDays.includes(day) ? kept : [`${day}>clean`]);
            }
          }
        },
      ),
    );
  });
});
