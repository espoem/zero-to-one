import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { createPatch, mergePatch, type Json } from './lib/03-merge-patch.ts';

type JsonObject = { [name: string]: Json };

// No `null` inside: a merge patch cannot store it.
const { object } = fc.letrec<{ object: JsonObject; value: Json }>((tie) => ({
  object: fc.dictionary(fc.constantFrom('a', 'b', 'c'), tie('value'), {
    maxKeys: 3,
    noNullPrototype: true,
  }),
  value: fc.oneof(
    { depthSize: 'small' },
    fc.integer({ min: 0, max: 2 }),
    fc.array(fc.integer({ min: 0, max: 2 }), { maxLength: 2 }),
    tie('object'),
  ),
}));

test('a patch between two documents makes the second out of the first', () => {
  fc.assert(
    fc.property(object, object, (before, after) => {
      const patch = createPatch(before, after);
      assert.deepEqual(mergePatch(before, patch), after);
      assert.deepEqual(mergePatch(after, patch), after); // a repeated request changes nothing
    }),
  );
});

test('a missing field stays, null removes it, and a list is replaced as a whole', () => {
  const document = { title: 'Contract', note: 'draft', tags: ['a', 'b'] };
  assert.deepEqual(mergePatch(document, { note: null, tags: ['c'] }), {
    title: 'Contract',
    tags: ['c'],
  });
});
