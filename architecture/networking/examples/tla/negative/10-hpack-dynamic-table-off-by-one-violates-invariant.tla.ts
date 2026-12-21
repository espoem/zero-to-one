// Seeded bug: dynamic table index base is off by one (61 instead of 62), shifting every dynamic reference.
// Bounds: one HPACK dynamic table (max 100 bytes), names {'a','b'}, values {'1','1234567890'}, at most 5 inserts.
// Unmodeled: Huffman coding, wire integer prefixes, table-size updates, and concurrent HTTP/2 streams.
// Implementation: architecture/networking/examples/lib/10-http-framing.ts (HpackDynamicTable).
import { HpackDynamicTable } from './mutants/10-http-framing-hpack-off-by-one.ts';

const table = new HpackDynamicTable(100);
let lastInserted: [string, string] | null = null;
let steps = 0;

export const insert = (name: 'a' | 'b', value: '1' | '1234567890') => {
  if (steps >= 5) return;
  table.insert(name, value);
  lastInserted = [name, value];
  steps += 1;
};

function entryBytes(entry: [string, string]): number {
  return entry[0].length + entry[1].length + 32;
}

// Invariant: [Module 10 §6](../../../modules/10-http-1-1-and-http-2.md#6-hpack-header-compression-rfc-7541)
// The newest dynamic entry is reachable at index 62, static table indices are never displaced, and accounted dynamic bytes stay within capacity.
export const hpackDynamicTablePreservesIndexSpaceAndCapacity = (): boolean => {
  const method = table.get(2);
  if (!method || method[0] !== ':method' || method[1] !== 'GET') return false;
  if (lastInserted !== null) {
    const head = table.get(62);
    if (!head || head[0] !== lastInserted[0] || head[1] !== lastInserted[1]) return false;
  }
  if (table.size() > 2) return false;
  const e1 = table.get(62);
  const e2 = table.get(63);
  let total = 0;
  if (e1) total += entryBytes(e1);
  if (e2) total += entryBytes(e2);
  return total <= 100;
};
