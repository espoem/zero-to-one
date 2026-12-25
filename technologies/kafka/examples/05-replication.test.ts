import assert from 'node:assert/strict';
import test from 'node:test';
import fc from 'fast-check';
import { ReplicatedPartition } from './lib/05-replicated-partition.ts';

const catchUp = (partition: ReplicatedPartition, ...followers: number[]) => {
  for (const follower of followers) {
    for (let i = 0; i < 10; i += 1) partition.replicate(follower);
  }
};
const values = (partition: ReplicatedPartition, id: number) =>
  partition.replicas[id]!.log.map((entry) => entry.value);

test('a record is committed when all in-sync replicas have it', () => {
  const partition = new ReplicatedPartition(3, 2);
  partition.produce('a');
  catchUp(partition, 1);
  assert.equal(partition.highWatermark, 0);
  catchUp(partition, 2);
  assert.equal(partition.highWatermark, 1);
});

test('removing a slow follower lets the high watermark advance', () => {
  const partition = new ReplicatedPartition(3, 2);
  partition.produce('a');
  catchUp(partition, 1);
  partition.dropLagging(2);
  assert.equal(partition.highWatermark, 1);
});

test('below min.insync.replicas the partition refuses writes and commits nothing', () => {
  const partition = new ReplicatedPartition(3, 2);
  partition.crash(1);
  partition.produce('a');
  partition.crash(2);
  assert.equal(partition.produce('b'), 'not-enough-replicas');
  assert.equal(partition.highWatermark, 0);
});

test('an unconfirmed record on a crashed leader is cut when it returns', () => {
  const partition = new ReplicatedPartition(3, 2);
  partition.produce('only on the leader');
  partition.crash(0);
  partition.produce('b');
  partition.restart(0);
  catchUp(partition, 0, 1, 2);
  assert.deepEqual(values(partition, 0), ['b']);
});

test('a new leader does not count records a follower copied from the old one', () => {
  const partition = new ReplicatedPartition(3, 2);
  partition.produce('a');
  partition.replicate(2);
  partition.crash(0);
  partition.produce('b');
  assert.equal(partition.highWatermark, 0, 'replica 2 holds a different record at offset 0');
  catchUp(partition, 2);
  assert.equal(partition.highWatermark, 1);
  assert.deepEqual(values(partition, 2), ['b']);
});

test('an eligible leader replica takes over when the in-sync set is empty', () => {
  const partition = new ReplicatedPartition(3, 2);
  partition.produce('a');
  catchUp(partition, 1, 2);
  partition.crash(2);
  partition.crash(1);
  partition.crash(0);
  assert.deepEqual([partition.leader, partition.isr, partition.elr], [null, [], [1, 0]]);
  partition.restart(2);
  assert.equal(partition.leader, null, 'replica 2 left while others could still commit');
  partition.restart(1);
  assert.equal(partition.leader, 1);
  assert.deepEqual(values(partition, 1), ['a']);
});

test('confirmed records survive any order of crashes, restarts and slow followers', () => {
  const step = fc.oneof(
    { weight: 3, arbitrary: fc.constant(['produce', 0] as const) },
    { weight: 6, arbitrary: fc.tuple(fc.constant('replicate' as const), fc.nat(2)) },
    { weight: 1, arbitrary: fc.tuple(fc.constant('dropLagging' as const), fc.nat(2)) },
    { weight: 1, arbitrary: fc.tuple(fc.constant('crash' as const), fc.nat(2)) },
    { weight: 2, arbitrary: fc.tuple(fc.constant('restart' as const), fc.nat(2)) },
  );
  fc.assert(
    fc.property(fc.array(step, { maxLength: 80 }), (steps) => {
      const partition = new ReplicatedPartition(3, 2);
      const confirmed: string[] = [];
      steps.forEach(([action, id], i) => {
        if (action === 'produce') partition.produce(String(i));
        else partition[action](id);
        if (partition.leader === null) return;
        const log = values(partition, partition.leader);
        assert.deepEqual(log.slice(0, confirmed.length), confirmed);
        confirmed.push(...log.slice(confirmed.length, partition.highWatermark));
      });
    }),
    { numRuns: 2000 },
  );
});
