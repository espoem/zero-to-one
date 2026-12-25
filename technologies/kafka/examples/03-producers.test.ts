import assert from 'node:assert/strict';
import test from 'node:test';
import fc from 'fast-check';
import { IdempotentPartition } from './lib/03-idempotent-partition.ts';
import {
  crc32Partition,
  murmur2,
  murmur2Partition,
  unsignedMurmur2Partition,
} from './lib/03-partitioner.ts';

const keys = fc.uint8Array({ maxLength: 20 });

test('murmur2 reproduces the hash values from the Kafka test suite', () => {
  const vectors: readonly (readonly [string, number])[] = [
    ['21', -973932308],
    ['foobar', -790332482],
    ['a-little-bit-long-string', -985981536],
    ['a-little-bit-longer-string', -1486304829],
    ['lkjh234lh9fiuh90y23oiuhsafujhadof229phr9h19h89h8', -58897971],
    ['abc', 479470107],
  ];
  for (const [key, expected] of vectors) assert.equal(murmur2(Buffer.from(key)), expected, key);
});

test('signed and unsigned murmur2 agree when the partition count is a power of two', () => {
  fc.assert(
    fc.property(keys, fc.integer({ min: 0, max: 10 }), (key, exponent) => {
      const partitions = 2 ** exponent;
      assert.equal(unsignedMurmur2Partition(key, partitions), murmur2Partition(key, partitions));
    }),
  );
});

test('three client defaults send the same key to three different partitions', () => {
  const key = Buffer.from('order-9');
  const partitions = 6;
  const chosen = [murmur2Partition, unsignedMurmur2Partition, crc32Partition].map((partition) =>
    partition(key, partitions),
  );
  assert.equal(new Set(chosen).size, 3, `chosen partitions: ${chosen.join(', ')}`);
});

test('adding partitions moves existing keys', () => {
  const moved = Array.from({ length: 1000 }, (_, i) => Buffer.from(`order-${i}`)).filter(
    (key) => murmur2Partition(key, 6) !== murmur2Partition(key, 8),
  );
  assert.ok(moved.length > 600, `${moved.length} of 1000 keys moved`);
});

const batch = (baseSequence: number, count = 1, epoch = 0) => ({
  producerId: 1,
  epoch,
  baseSequence,
  count,
});

test('any mix of retries leaves each record in the log exactly once', () => {
  fc.assert(
    fc.property(
      fc.array(fc.integer({ min: 1, max: 4 }), { minLength: 1, maxLength: 12 }),
      fc.array(fc.nat(4), { maxLength: 12 }),
      (sizes, retries) => {
        const partition = new IdempotentPartition();
        const sent: { baseSequence: number; count: number; offset: number }[] = [];
        let next = 0;
        sizes.forEach((count, i) => {
          const result = partition.append(batch(next, count));
          assert.equal(result.kind, 'appended');
          sent.push({ baseSequence: next, count, offset: next });
          next += count;
          const retried = sent.at(-1 - (retries[i] ?? 0));
          if (retried) {
            assert.deepEqual(partition.append(batch(retried.baseSequence, retried.count)), {
              kind: 'duplicate',
              baseOffset: retried.offset,
            });
          }
        });
        assert.deepEqual(
          partition.log.map((r) => r.sequence),
          Array.from({ length: next }, (_, i) => i),
        );
      },
    ),
  );
});

test('a retry older than the last five batches is refused, not recognised as a duplicate', () => {
  const partition = new IdempotentPartition();
  for (let sequence = 0; sequence < 6; sequence += 1) partition.append(batch(sequence));
  assert.equal(partition.append(batch(1)).kind, 'duplicate');
  assert.equal(partition.append(batch(0)).kind, 'out-of-order-sequence');
});

test('a gap is refused and a new epoch must start at sequence zero', () => {
  const partition = new IdempotentPartition();
  partition.append(batch(0));
  assert.equal(partition.append(batch(2)).kind, 'out-of-order-sequence');
  assert.equal(partition.append(batch(1, 1, 1)).kind, 'out-of-order-sequence');
  assert.equal(partition.append(batch(0, 1, 1)).kind, 'appended');
  assert.equal(partition.append(batch(1, 1, 0)).kind, 'invalid-producer-epoch');
});

test('the first batch of an unknown producer is accepted with any sequence', () => {
  const partition = new IdempotentPartition();
  assert.equal(partition.append(batch(1)).kind, 'appended');
  assert.equal(partition.append(batch(0)).kind, 'out-of-order-sequence');
});

test('a restarted producer gets a new producer ID, so its resend is stored twice', () => {
  const partition = new IdempotentPartition();
  partition.append(batch(0));
  assert.equal(partition.append({ ...batch(0), producerId: 2 }).kind, 'appended');
  assert.equal(partition.log.length, 2);
});

test('sequence numbers wrap to zero after the largest int32', () => {
  const partition = new IdempotentPartition();
  partition.append(batch(0x7fffffff));
  assert.equal(partition.append(batch(0)).kind, 'appended');
});
