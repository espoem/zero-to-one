import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { ChunkWindow, type RowEvent, type TableLogEntry } from './lib/09-chunk-window.ts';
import { type ChangeEvent, type Row, TableCopy, UNAVAILABLE } from './lib/09-table-copy.ts';

function deliver(copy: Map<string, string>, deliveries: readonly RowEvent[]): void {
  for (const { key, row } of deliveries) {
    if (row === null) copy.delete(key);
    else copy.set(key, row);
  }
}

test('a row that changes while its chunk is read is sent only with its new value', () => {
  const window = new ChunkWindow();
  window.read({ type: 'low' });
  window.load(
    new Map([
      ['o-1', 'open'],
      ['o-2', 'open'],
    ]),
  );
  assert.deepEqual(window.read({ type: 'change', key: 'o-1', row: 'paid' }), [
    { key: 'o-1', row: 'paid', fromSnapshot: false },
  ]);
  assert.deepEqual(window.read({ type: 'high' }), [
    { key: 'o-2', row: 'open', fromSnapshot: true },
  ]);
});

test('a row that is deleted while its chunk is read does not come back', () => {
  const window = new ChunkWindow();
  const copy = new Map<string, string>();
  window.read({ type: 'low' });
  window.load(new Map([['o-1', 'open']]));
  deliver(copy, window.read({ type: 'change', key: 'o-1', row: null }));
  deliver(copy, window.read({ type: 'high' }));
  assert.equal(copy.size, 0);
});

test('a high watermark needs a chunk', () => {
  const window = new ChunkWindow();
  assert.throws(() => window.read({ type: 'high' }), /without a chunk/);
});

const keys = ['a', 'b', 'c'] as const;
const change = fc.record({
  key: fc.constantFrom(...keys),
  row: fc.option(fc.string({ maxLength: 3 }), { nil: null }),
});

test('the copy equals the table at every position of the log after the snapshot', () => {
  fc.assert(
    fc.property(
      fc.dictionary(fc.constantFrom(...keys), fc.string({ maxLength: 3 })),
      fc.tuple(fc.array(change), fc.array(change), fc.array(change), fc.array(change)),
      (start, [before, beforeSelect, afterSelect, later]) => {
        const table = new Map(Object.entries(start));
        const write = (changes: typeof before): TableLogEntry[] =>
          changes.map(({ key, row }) => {
            deliver(table, [{ key, row, fromSnapshot: false }]);
            return { type: 'change', key, row };
          });
        const atStart = new Map(table);
        const first = write(before);
        const second = write(beforeSelect);
        const chunk = new Map(table);
        const rest: TableLogEntry[] = [...write(afterSelect), { type: 'high' }, ...write(later)];

        const window = new ChunkWindow();
        window.load(chunk);
        const copy = new Map<string, string>();
        const expected = atStart;
        let complete = false;
        for (const entry of [...first, { type: 'low' } as const, ...second, ...rest]) {
          deliver(copy, window.read(entry));
          if (entry.type === 'change') deliver(expected, [{ ...entry, fromSnapshot: false }]);
          if (entry.type === 'high') complete = true;
          if (complete) assert.deepEqual(new Map([...copy].sort()), new Map([...expected].sort()));
          else for (const [key, row] of copy) assert.equal(row, expected.get(key));
        }
      },
    ),
  );
});

test('a repeated old event does not move the copy back', () => {
  const copy = new TableCopy();
  const open: ChangeEvent = { key: 'o-1', lsn: 10, after: { state: 'open' } };
  assert.ok(copy.apply(open));
  assert.equal(copy.apply(open), false, 'the same event again changes nothing');
  assert.ok(copy.apply({ key: 'o-1', lsn: 20, after: { state: 'paid' } }));
  assert.equal(copy.apply(open), false);
  assert.deepEqual(copy.get('o-1'), { state: 'paid' });
});

test('a repeated old event does not bring a deleted row back', () => {
  const copy = new TableCopy();
  const created: ChangeEvent = { key: 'o-1', lsn: 10, after: { state: 'open' } };
  copy.apply(created);
  copy.apply({ key: 'o-1', lsn: 20, after: null });
  assert.equal(copy.apply(created), false);
  assert.equal(copy.get('o-1'), undefined);
});

test('an unchanged large value keeps its old content', () => {
  const copy = new TableCopy();
  copy.apply({ key: 'o-1', lsn: 10, after: { state: 'open', note: 'long text' } });
  copy.apply({ key: 'o-1', lsn: 20, after: { state: 'paid', note: UNAVAILABLE } });
  assert.deepEqual(copy.get('o-1'), { state: 'paid', note: 'long text' });
  assert.throws(
    () => copy.apply({ key: 'o-2', lsn: 30, after: { state: 'open', note: UNAVAILABLE } }),
    /old value of note is not known/,
  );
});

test('repeated events never change the result', () => {
  fc.assert(
    fc.property(fc.array(change), fc.infiniteStream(fc.nat()), (changes, random) => {
      const events = changes.map(({ key, row }, lsn): ChangeEvent => ({
        key,
        lsn,
        after: row === null ? null : { row },
      }));
      const expected = new Map<string, Row | null>();
      const copy = new TableCopy();
      for (const [index, event] of events.entries()) {
        expected.set(event.key, event.after);
        copy.apply(event);
        // The source task crashes here and sends the last events again.
        for (const repeated of events.slice(random.next().value % (index + 1), index + 1)) {
          copy.apply(repeated);
          for (const [key, row] of expected) assert.deepEqual(copy.get(key), row ?? undefined);
        }
      }
    }),
  );
});
