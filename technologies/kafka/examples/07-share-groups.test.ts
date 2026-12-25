import assert from 'node:assert/strict';
import test from 'node:test';
import fc from 'fast-check';
import { SharePartition } from './lib/07-share-partition.ts';

const withRecords = (count: number, partition = new SharePartition(3, 10)) => {
  for (let i = 0; i < count; i += 1) partition.append();
  return partition;
};
const offsets = (delivered: { offset: number }[]) => delivered.map(({ offset }) => offset);

test('two members read different records of the same partition', () => {
  const partition = withRecords(4);
  assert.deepEqual(offsets(partition.acquire('a', 2, 0)), [0, 1]);
  assert.deepEqual(offsets(partition.acquire('b', 2, 0)), [2, 3]);
});

test('a released record is delivered again after later records', () => {
  const partition = withRecords(3);
  partition.acquire('a', 1, 0);
  assert.deepEqual(offsets(partition.acquire('b', 1, 0)), [1]);
  partition.acknowledge('a', 0, 'release', 1);
  assert.deepEqual(partition.acquire('b', 1, 1), [{ offset: 0, deliveryCount: 2 }]);
});

test('an acknowledgement after the lock expired is refused', () => {
  const partition = withRecords(1);
  partition.acquire('slow', 1, 0);
  assert.deepEqual(partition.acquire('b', 1, 10), [{ offset: 0, deliveryCount: 2 }]);
  assert.equal(partition.acknowledge('slow', 0, 'accept', 11), false);
  assert.equal(partition.acknowledge('b', 0, 'accept', 11), true);
});

test('renewing keeps the lock without a new delivery', () => {
  const partition = withRecords(1);
  partition.acquire('a', 1, 0);
  assert.equal(partition.acknowledge('a', 0, 'renew', 9), true);
  assert.deepEqual(partition.acquire('b', 1, 15), []);
  assert.equal(partition.records[0]!.count, 1);
});

test('a record that no member finishes is archived at the delivery limit', () => {
  const partition = withRecords(1);
  for (const now of [0, 10, 20]) assert.equal(partition.acquire('a', 1, now).length, 1);
  assert.deepEqual(partition.acquire('a', 1, 30), []);
  assert.equal(partition.records[0]!.state, 'archived');
  assert.equal(partition.startOffset, 1);
});

test('unfinished records use up the lock limit and stop the partition', () => {
  const partition = withRecords(5, new SharePartition(3, 10, 2));
  assert.deepEqual(offsets(partition.acquire('a', 5, 0)), [0, 1]);
  assert.deepEqual(partition.acquire('b', 5, 0), []);
  partition.acknowledge('a', 1, 'accept', 1);
  assert.deepEqual(offsets(partition.acquire('b', 5, 1)), [2]);
  assert.equal(partition.startOffset, 0);
});

test('every record ends once, whatever the members do', () => {
  const step = fc.record({
    member: fc.constantFrom('a', 'b', 'c'),
    action: fc.constantFrom('acquire', 'acquire', 'accept', 'release', 'reject', 'renew', 'wait'),
    offset: fc.nat(5),
  });
  fc.assert(
    fc.property(fc.array(step, { maxLength: 80 }), (steps) => {
      const partition = withRecords(6);
      const finished = new Set<number>();
      let now = 0;
      for (const { member, action, offset } of steps) {
        if (action === 'wait') now += 4;
        else if (action === 'acquire') {
          for (const record of partition.acquire(member, 2, now)) {
            assert.ok(!finished.has(record.offset));
            assert.ok(record.deliveryCount <= 3);
          }
        } else if (partition.acknowledge(member, offset, action, now)) {
          assert.ok(!finished.has(offset));
          if (action === 'accept' || action === 'reject') finished.add(offset);
        }
      }
      for (let round = 0; round < 3; round += 1) {
        now += 10;
        partition.acquire('last', 6, now);
      }
      partition.acquire('last', 6, now + 10);
      assert.equal(partition.startOffset, 6);
    }),
    { numRuns: 1000 },
  );
});
