import assert from 'node:assert/strict';
import test from 'node:test';
import fc from 'fast-check';
import {
  appendRecord,
  deleteBefore,
  emptyLog,
  fetchRecords,
  type PartitionLog,
} from './lib/01-partition-log.ts';

const build = (values: readonly string[]): PartitionLog => values.reduce(appendRecord, emptyLog);

test('append assigns consecutive offsets and a fetch does not change the log', () => {
  const log = build(['a', 'b', 'c']);
  const before = structuredClone(log);
  assert.deepEqual(fetchRecords(log, 1, 10), {
    kind: 'records',
    records: [
      { offset: 1, value: 'b' },
      { offset: 2, value: 'c' },
    ],
    next: 3,
  });
  assert.deepEqual(log, before);
});

test('two readers with their own positions both see every record in order', () => {
  fc.assert(
    fc.property(fc.array(fc.string()), fc.integer({ min: 1, max: 5 }), (values, max) => {
      const log = build(values);
      const read = (size: number): string[] => {
        const seen: string[] = [];
        for (let position = 0; position < log.endOffset;) {
          const result = fetchRecords(log, position, size);
          assert.equal(result.kind, 'records');
          if (result.kind !== 'records') break;
          seen.push(...result.records.map((r) => r.value));
          position = result.next;
        }
        return seen;
      };
      assert.deepEqual(read(max), values);
      assert.deepEqual(read(1), values);
    }),
  );
});

test('retention moves the start offset and a slow reader gets offset-out-of-range', () => {
  const log = appendRecord(deleteBefore(build(['a', 'b', 'c']), 2), 'd');
  assert.deepEqual([log.startOffset, log.endOffset], [2, 4]);
  assert.deepEqual(fetchRecords(log, 1, 10), { kind: 'offset-out-of-range' });
  assert.deepEqual(fetchRecords(log, 5, 10), { kind: 'offset-out-of-range' });
});

test('a reader at the end offset gets no records and keeps its position', () => {
  assert.deepEqual(fetchRecords(build(['a']), 1, 10), { kind: 'records', records: [], next: 1 });
});
