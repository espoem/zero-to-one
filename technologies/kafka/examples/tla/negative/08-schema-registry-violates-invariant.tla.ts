// Seeded-bug spec: the mutant compares a new schema only with the latest version (exit 12).
// Bounds: one subject and three schemas (no currency, currency with a default, currency without one), registered in any order. Unmodeled: other compatibility modes, several subjects, deletion and concurrent registry nodes.
// Implementation: technologies/kafka/examples/lib/08-schema-registry.ts (SchemaRegistry).
import { canRead, type Schema } from '../../lib/08-avro.ts';
import { SchemaRegistryLatestOnly as SchemaRegistry } from './mutants/08-schema-registry-latest-only.ts';

const id = { name: 'id', type: 'string' } as const;
const known: Schema[] = [
  { type: 'record', name: 'Order', fields: [id] },
  {
    type: 'record',
    name: 'Order',
    fields: [id, { name: 'currency', type: 'string', default: 'EUR' }],
  },
  { type: 'record', name: 'Order', fields: [id, { name: 'currency', type: 'string' }] },
];

let registry = new SchemaRegistry('BACKWARD_TRANSITIVE');
let accepted: number[] = [];

export const register = (version: 0 | 1 | 2) => {
  if (accepted.includes(version)) return;
  try {
    registry.register('orders-value', known[version]!);
  } catch {
    return;
  }
  accepted = [...accepted, version];
};

// Invariant: [Module 08 §4](../../../modules/08-schemas-avro-protobuf-and-json-schema.md#4-compatibility-rules) — a reader with the newest schema can read every record in the topic.
export const newestReadsEverything = (): boolean =>
  accepted.every((version) => canRead(known[accepted.at(-1)!]!, known[version]!));
