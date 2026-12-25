import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { planCapacity } from './lib/13-capacity.ts';
import { type OffsetSync, translateOffset } from './lib/13-offset-translation.ts';
import { type Broker, placeReplicas, survivesRackLoss } from './lib/13-replica-placement.ts';
import { TieredLog } from './lib/13-tiered-log.ts';

test('a local segment stays until its remote copy is complete', () => {
  const log = new TieredLog();
  log.roll(100);
  log.stable(100);
  log.startCopy();
  assert.equal(log.startCopy(), undefined, 'one copy at a time');
  assert.equal(log.expireLocal(), false, 'the copy still runs');
  log.finishCopy();
  assert.equal(log.expireLocal(), true);
  assert.equal(log.source(50), 'remote');
  assert.equal(log.startCopy(), undefined, 'nothing is left to copy');
});

test('an open transaction keeps a segment on the local disk', () => {
  const log = new TieredLog();
  log.roll(100);
  log.stable(99);
  assert.equal(log.startCopy(), undefined);
  assert.equal(log.expireLocal(), false);
});

test('every offset can be read after any order of steps', () => {
  const step = fc.oneof(
    fc.integer({ min: 1, max: 5 }).map((n) => (log: TieredLog) => log.roll(n)),
    fc.integer({ min: 0, max: 50 }).map((n) => (log: TieredLog) => log.stable(n)),
    fc.constant((log: TieredLog) => void log.startCopy()),
    fc.constant((log: TieredLog) => log.finishCopy()),
    fc.constant((log: TieredLog) => void log.expireLocal()),
  );
  fc.assert(
    fc.property(fc.array(step, { maxLength: 40 }), (steps) => {
      const log = new TieredLog();
      for (const run of steps) {
        run(log);
        for (let offset = 0; offset < log.end; offset += 1) {
          assert.notEqual(log.source(offset), 'nowhere');
        }
      }
    }),
  );
});

test('the translated position is just after the last known pair', () => {
  const syncs = [
    { source: 0, target: 0 },
    { source: 100, target: 90 },
  ];
  assert.equal(translateOffset(syncs, 100), 90);
  assert.equal(translateOffset(syncs, 180), 91, 'up to 79 records are read again');
  assert.equal(translateOffset(syncs.slice(1), 50), undefined);
});

test('after a move no record is skipped, whatever the mirror left out', () => {
  // true: the record was copied; false: it was left out, for example a transaction marker.
  const input = fc.record({
    copied: fc.array(fc.boolean(), { minLength: 1, maxLength: 60 }),
    committed: fc.nat({ max: 60 }),
    every: fc.integer({ min: 1, max: 10 }),
  });
  fc.assert(
    fc.property(input, ({ copied, committed, every }) => {
      const targetOf = new Map<number, number>();
      copied.forEach((kept, source) => {
        if (kept) targetOf.set(source, targetOf.size);
      });
      const syncs: OffsetSync[] = [...targetOf]
        .filter((_, index) => index % every === 0)
        .map(([source, target]) => ({ source, target }));
      const position = translateOffset(syncs, committed);
      if (position === undefined) return;
      for (const [source, target] of targetOf) {
        if (source >= committed) assert.ok(target >= position, `record ${source} is skipped`);
      }
    }),
  );
});

const zones = (...sizes: number[]): Broker[] =>
  sizes
    .flatMap((size, zone) => Array.from({ length: size }, () => `zone-${zone}`))
    .map((rack, id) => ({ id, rack }));

test('three zones survive the loss of one, two zones do not', () => {
  const three = zones(2, 2, 2);
  assert.equal(survivesRackLoss(three, placeReplicas(three, 12, 3), 2), true);
  const two = zones(3, 3);
  assert.equal(survivesRackLoss(two, placeReplicas(two, 12, 3), 2), false);
});

test('a small zone gets as many replicas as a large one', () => {
  const load = new Map<number, number>();
  for (const id of placeReplicas(zones(4, 4, 1), 40, 3).flat()) {
    load.set(id, (load.get(id) ?? 0) + 1);
  }
  assert.equal(load.get(8), 40, 'the only broker of the third zone holds every partition');
  assert.equal(load.get(0), 10);
});

test('in equal zones every broker leads equally often', () => {
  const nine = zones(3, 3, 3);
  const leaders = placeReplicas(nine, 9, 3).map(([leader]) => leader);
  assert.equal(new Set(leaders).size, 9);
});

test('no broker holds two replicas of a partition, and zones are used evenly', () => {
  const input = fc.record({
    sizes: fc.array(fc.integer({ min: 1, max: 4 }), { minLength: 1, maxLength: 4 }),
    partitions: fc.integer({ min: 1, max: 20 }),
    factor: fc.integer({ min: 1, max: 4 }),
  });
  fc.assert(
    fc.property(input, ({ sizes, partitions, factor }) => {
      const brokers = zones(...sizes);
      fc.pre(factor <= brokers.length);
      for (const replicas of placeReplicas(brokers, partitions, factor)) {
        assert.equal(new Set(replicas).size, factor);
        const racks = new Set(replicas.map((id) => brokers[id]!.rack));
        assert.equal(racks.size, Math.min(factor, sizes.length));
      }
    }),
  );
});

const broker = { networkMBps: 1000, diskMBps: 500, diskGB: 4000, usable: 0.6 };

test('retention, not traffic, decides the size of a normal cluster', () => {
  const load = {
    peakMBps: 50,
    averageMBps: 20,
    readers: 3,
    replicationFactor: 3,
    retentionHours: 168,
  };
  const plan = planCapacity(load, broker);
  assert.deepEqual(plan, {
    brokers: 17,
    limitedBy: 'disk space',
    localGB: 36_288,
    remoteGB: 0,
  });
});

test('tiered storage moves the limit away from the disk', () => {
  const load = {
    peakMBps: 50,
    averageMBps: 20,
    readers: 3,
    replicationFactor: 3,
    retentionHours: 168,
    localRetentionHours: 6,
  };
  const plan = planCapacity(load, broker);
  assert.equal(plan.brokers, 3);
  assert.equal(plan.limitedBy, 'replicas');
  assert.equal(plan.localGB, 1296);
  assert.equal(plan.remoteGB, 12_096, 'one copy of the whole week');
});

test('many readers make the network the limit', () => {
  const load = {
    peakMBps: 200,
    averageMBps: 100,
    readers: 20,
    replicationFactor: 3,
    retentionHours: 1,
  };
  assert.equal(planCapacity(load, broker).limitedBy, 'network out');
});

test('incoming data, disk writes and the remote copy can each decide the size', () => {
  const load = {
    peakMBps: 1100,
    averageMBps: 100,
    readers: 0,
    replicationFactor: 3,
    retentionHours: 1,
  };
  const fastDisk = { ...broker, diskMBps: 5000 };
  const inbound = planCapacity(load, fastDisk);
  assert.deepEqual([inbound.brokers, inbound.limitedBy], [7, 'network in']);
  const writes = planCapacity(load, { ...broker, diskMBps: 400 });
  assert.deepEqual([writes.brokers, writes.limitedBy], [15, 'disk writes']);
  const tiered = { ...load, readers: 2, retentionHours: 24, localRetentionHours: 1 };
  const remote = planCapacity(tiered, fastDisk);
  assert.deepEqual([remote.brokers, remote.limitedBy], [11, 'network out']);
});
