import assert from 'node:assert/strict';
import test from 'node:test';
import fc from 'fast-check';
import { compactLog, type KeyedRecord } from './lib/02-compaction.ts';
import {
  crc32c,
  decodeRecordBatch,
  encodeRecordBatch,
  encodeVarint,
  type RecordBatch,
} from './lib/02-record-batch.ts';
import { sparseIndexLookup } from './lib/02-sparse-index.ts';

const bytes = fc.uint8Array({ maxLength: 40 }).map((data) => Buffer.from(data));
const nullableBytes = fc.option(bytes, { nil: null });
const batches: fc.Arbitrary<RecordBatch> = fc.record(
  {
    baseOffset: fc.bigInt({ min: 0n, max: 2n ** 60n }),
    partitionLeaderEpoch: fc.nat(1000),
    producerId: fc.bigInt({ min: -1n, max: 2n ** 40n }),
    producerEpoch: fc.integer({ min: -1, max: 32767 }),
    baseSequence: fc.integer({ min: -1, max: 0x7fffffff }),
    records: fc.array(
      fc.record(
        {
          timestamp: fc.integer({ min: 0, max: 4_000_000_000_000 }),
          key: nullableBytes,
          value: nullableBytes,
          headers: fc.array(fc.tuple(fc.string({ maxLength: 10 }), nullableBytes), {
            maxLength: 3,
          }),
        },
        { noNullPrototype: true },
      ),
      { minLength: 1, maxLength: 6 },
    ),
  },
  { noNullPrototype: true },
);

const sample: RecordBatch = {
  baseOffset: 0n,
  partitionLeaderEpoch: 0,
  producerId: -1n,
  producerEpoch: -1,
  baseSequence: -1,
  records: [{ timestamp: 1, key: Buffer.from('k'), value: Buffer.from('v'), headers: [] }],
};

test('CRC-32C matches the published check value', () => {
  assert.equal(crc32c(Buffer.from('123456789')), 0xe3069283);
});

test('varints use ZigZag so that small negative numbers stay short', () => {
  assert.deepEqual([...encodeVarint(-1)], [1]);
  assert.deepEqual([...encodeVarint(1)], [2]);
  assert.deepEqual([...encodeVarint(300)], [0xd8, 0x04]);
});

test('a record batch survives encoding and decoding', () => {
  fc.assert(
    fc.property(batches, (batch) => {
      const encoded = encodeRecordBatch(batch);
      const { sizeInBytes, offsets, ...decoded } = decodeRecordBatch(encoded);
      assert.deepEqual(decoded, batch);
      assert.equal(sizeInBytes, encoded.length);
      assert.deepEqual(
        offsets,
        batch.records.map((_, i) => batch.baseOffset + BigInt(i)),
      );
    }),
  );
});

test('the CRC covers the records but not the partition leader epoch', () => {
  const encoded = encodeRecordBatch(sample);
  const newEpoch = Buffer.from(encoded);
  newEpoch.writeInt32BE(7, 12);
  assert.equal(decodeRecordBatch(newEpoch).partitionLeaderEpoch, 7);

  const corrupt = Buffer.from(encoded);
  corrupt[corrupt.length - 2]! ^= 1;
  assert.throws(() => decodeRecordBatch(corrupt), /CRC mismatch/);
});

test('sparse index lookup returns the closest entry at or before the target', () => {
  const entries = fc
    .uniqueArray(fc.nat(500), { maxLength: 20 })
    .map((offsets) =>
      offsets.toSorted((a, b) => a - b).map((offset) => ({ offset, position: offset * 100 })),
    );
  fc.assert(
    fc.property(entries, fc.nat(600), (index, target) => {
      const oracle = index.findLast((e) => e.offset <= target) ?? { offset: 0, position: 0 };
      assert.deepEqual(sparseIndexLookup(index, 0, target), oracle);
    }),
  );
});

const keyed = fc
  .array(
    fc.record({
      key: fc.constantFrom('a', 'b', 'c'),
      value: fc.option(fc.string({ maxLength: 3 }), { nil: null }),
    }),
    { maxLength: 20 },
  )
  .map((items) => items.map((item, offset): KeyedRecord => ({ offset, ...item })));

const finalState = (records: readonly KeyedRecord[]) => {
  const table = new Map<string, string>();
  for (const { key, value } of records) {
    if (value === null) table.delete(key);
    else table.set(key, value);
  }
  return new Map([...table].toSorted(([a], [b]) => a.localeCompare(b)));
};

test('compaction preserves the final state, the order and the active segment', () => {
  fc.assert(
    fc.property(keyed, fc.nat(20), (records, activeBaseOffset) => {
      const options = { activeBaseOffset, now: 0, deleteRetentionMs: 10 };
      const once = compactLog(records, options);
      const later = compactLog(once, { ...options, now: 10 });
      for (const result of [once, later]) {
        assert.deepEqual(finalState(result), finalState(records));
        const offsets = result.map((r) => r.offset);
        assert.deepEqual(
          offsets,
          offsets.toSorted((a, b) => a - b),
        );
        assert.deepEqual(
          result.filter((r) => r.offset >= activeBaseOffset),
          records.filter((r) => r.offset >= activeBaseOffset),
        );
      }
    }),
  );
});

test('a tombstone survives until its delete horizon and then disappears', () => {
  const records: KeyedRecord[] = [
    { offset: 0, key: 'a', value: '1' },
    { offset: 1, key: 'a', value: null },
  ];
  const clean = (input: readonly KeyedRecord[], now: number) =>
    compactLog(input, { activeBaseOffset: 2, now, deleteRetentionMs: 100 });
  const first = clean(records, 1000);
  assert.deepEqual(first, [{ offset: 1, key: 'a', value: null, deleteHorizon: 1100 }]);
  assert.equal(clean(first, 1099).length, 1);
  assert.equal(clean(first, 1100).length, 0);
});
