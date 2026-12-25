import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { z } from 'zod';
import { checkShape, type Shape } from './lib/05-check-shape.ts';

const names = fc.constantFrom('a', 'b', 'c');
const { shape } = fc.letrec<{ shape: Shape }>((tie) => ({
  shape: fc.oneof(
    { maxDepth: 3, withCrossShrink: true },
    fc.record({
      kind: fc.constant('integer' as const),
      min: fc.nat(3),
      max: fc.integer({ min: 3, max: 9 }),
    }),
    fc.record({ kind: fc.constant('text' as const), maxLength: fc.nat(3) }),
    fc.record({ kind: fc.constant('list' as const), item: tie('shape'), maxItems: fc.nat(3) }),
    fc.record({
      kind: fc.constant('record' as const),
      fields: fc.dictionary(names, tie('shape'), { maxKeys: 3 }),
      optional: fc.uniqueArray(names),
    }),
  ),
}));

/** Values that often fit the shape, and sometimes do not. */
function inputFor(part: Shape): fc.Arbitrary<unknown> {
  const wrong = fc.constantFrom<unknown>(null, undefined, 'long text', 1.5, 99, [], {}, true);
  const right = (): fc.Arbitrary<unknown> => {
    switch (part.kind) {
      case 'integer':
        return fc.integer({ min: part.min, max: part.max });
      case 'text':
        return fc.string({ maxLength: part.maxLength });
      case 'list':
        return fc.array(inputFor(part.item), { maxLength: part.maxItems });
      case 'record':
        return fc.record(
          {
            ...Object.fromEntries(Object.entries(part.fields).map(([k, v]) => [k, inputFor(v)])),
            extra: fc.boolean(),
          },
          { requiredKeys: [] },
        );
    }
  };
  return fc.oneof({ arbitrary: right(), weight: 9 }, { arbitrary: wrong, weight: 1 });
}

function toZod(part: Shape): z.ZodType {
  switch (part.kind) {
    case 'integer':
      return z.int().min(part.min).max(part.max);
    case 'text':
      return z.string().max(part.maxLength);
    case 'list':
      return z.array(toZod(part.item)).max(part.maxItems);
    case 'record':
      return z.object(
        Object.fromEntries(
          Object.entries(part.fields).map(([name, field]) => [
            name,
            part.optional.includes(name) ? toZod(field).optional() : toZod(field),
          ]),
        ),
      );
  }
}

test('Zod accepts the same data, returns the same copy and names the same places', () => {
  const property = fc.property(
    shape.chain((s) => fc.tuple(fc.constant(s), inputFor(s))),
    ([s, input]) => {
      const own = checkShape(s, input);
      const other = toZod(s).safeParse(input);
      assert.equal(own.errors.length === 0, other.success);
      if (other.success) {
        // JSON removes the difference between a missing field and `undefined`.
        assert.equal(JSON.stringify(own.value), JSON.stringify(other.data));
      } else {
        const places = new Set(other.error.issues.map((issue) => issue.path.join('.')));
        for (const place of own.errors) assert.ok(places.has(place), place);
      }
    },
  );
  fc.assert(property, { numRuns: 2000 });
});

const booking: Shape = {
  kind: 'record',
  optional: ['guests'],
  fields: {
    people: { kind: 'integer', min: 1, max: 9 },
    guests: {
      kind: 'list',
      maxItems: 3,
      item: { kind: 'record', optional: [], fields: { name: { kind: 'text', maxLength: 5 } } },
    },
  },
};

test('all wrong places are reported at once', () => {
  const { errors } = checkShape(booking, { people: 0, guests: [{ name: 'Ada' }, { name: 7 }] });
  assert.deepEqual(errors, ['people', 'guests.1.name']);
});

test('unknown fields do not get into the copy', () => {
  const { value } = checkShape(booking, { people: 2, paid: true });
  assert.deepEqual(value, { people: 2 });
});

test('a list that is too long is refused without a look at its items', () => {
  const guests = new Proxy(Array(1_000_000).fill(0), {
    get(target, key) {
      if (key === 'length') return target.length;
      throw new Error(`read ${String(key)}`);
    },
  });
  assert.deepEqual(checkShape(booking, { people: 2, guests }).errors, ['guests']);
});
