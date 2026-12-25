// Seeded-bug spec: the mutant sends every row of the chunk, also rows that changed in the meantime (exit 12).
// Bounds: a table with the rows a and b, two updates or deletions at any moment, and one chunk that contains both rows. Unmodeled: several chunks, new rows, transactions with more than one row, and a restart in the middle of a chunk.
// Implementation: technologies/kafka/examples/lib/09-chunk-window.ts (ChunkWindow).
import { type TableLogEntry } from '../../lib/09-chunk-window.ts';
import { ChunkWindowKeepAll as ChunkWindow } from './mutants/09-chunk-window-keep-all.ts';

type Table = Readonly<Record<string, string>>;

const change = (table: Table, key: string, row: string | null): Table => {
  const { [key]: _old, ...others } = table;
  return row === null ? others : { ...others, [key]: row };
};

let table: Table = { a: '0', b: '0' };
let log: TableLogEntry[] = [];
let writes = 0;
let step: 'before' | 'low' | 'selected' | 'high' = 'before';
let window = new ChunkWindow();
let position = 0;
let tableAtPosition: Table = { a: '0', b: '0' };
let copy: Table = {};
let highRead = false;

export const write = (key: 'a' | 'b', deleted: boolean) => {
  if (writes === 2 || !(key in table)) return;
  writes += 1;
  const row = deleted ? null : String(writes);
  table = change(table, key, row);
  log = [...log, { type: 'change', key, row }];
};

export const writeLow = () => {
  if (step !== 'before') return;
  step = 'low';
  log = [...log, { type: 'low' }];
};

export const select = () => {
  if (step !== 'low') return;
  step = 'selected';
  window.load(new Map(Object.entries(table)));
};

export const writeHigh = () => {
  if (step !== 'selected') return;
  step = 'high';
  log = [...log, { type: 'high' }];
};

export const readNext = () => {
  const entry = log[position];
  if (!entry) return;
  position += 1;
  if (entry.type === 'high') highRead = true;
  if (entry.type === 'change') tableAtPosition = change(tableAtPosition, entry.key, entry.row);
  for (const { key, row } of window.read(entry)) copy = change(copy, key, row);
};

// Invariant: [Module 09 §5](../../../modules/09-kafka-connect-and-change-data-capture.md#5-the-first-copy-of-a-table) — every row in the copy has the value that the table had at the position read last.
export const copyIsNeverOlderThanTheLog = (): boolean =>
  Object.entries(copy).every(([key, row]) => tableAtPosition[key] === row);

// Invariant: [Module 09 §5](../../../modules/09-kafka-connect-and-change-data-capture.md#5-the-first-copy-of-a-table) — after the chunk, the copy has every row that the table had at the position read last.
export const copyIsCompleteAfterTheChunk = (): boolean =>
  !highRead || Object.keys(tableAtPosition).every((key) => key in copy);
