// Seeded-bug spec: a write replaces the whole object (exit 12).
// Bounds: two objects with two properties, the values 1 and 2, at most 4 writes in any order.
// Unmodeled: clients that show their own change before the server answers, deleted properties, and a lost connection.
// Implementation: architecture/system-design/examples/lib/hello-interview-models.ts (SimplifiedDoc).
import { SimplifiedDoc } from './mutants/doc-replaces-object.ts';

let doc = new SimplifiedDoc();
let last: Record<string, number> = {};
let steps = 0;

export const write = (object: 'a' | 'b', property: 'x' | 'fill', value: 1 | 2) => {
  if (steps >= 4) return;
  steps += 1;
  doc.setProperty(object, property, value);
  last = { ...last, [`${object}.${property}`]: value };
};

// Invariant: [Module 31 §7](../../../modules/31-canonical-designs-v-production-deltas.md#7-production-delta-figma-multiplayer-vs-google-docs-editing)
// The last writer wins for each property. A write to one property never removes the change of another one.
export const eachPropertyKeepsItsLastWrite = (): boolean =>
  ['a', 'b'].every((object) =>
    ['x', 'fill'].every(
      (property) => doc.getProperty(object, property) === last[`${object}.${property}`],
    ),
  );
