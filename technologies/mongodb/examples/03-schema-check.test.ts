import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { check, type Schema } from './lib/03-schema-check.ts';

const product: Schema = {
  bsonType: 'object',
  required: ['name', 'price'],
  properties: {
    name: { bsonType: 'string' },
    price: { bsonType: 'number', minimum: 0 },
    state: { enum: ['draft', 'active'] },
    sizes: { bsonType: 'array', maxItems: 3, items: { bsonType: 'int' } },
  },
};

test('a valid document breaks no rule', () => {
  assert.deepEqual(
    check({ name: 'Shoe', price: 59.9, state: 'active', sizes: [41, 42] }, product),
    [],
  );
});

test('each broken rule gives one message with its path', () => {
  assert.deepEqual(check({ price: '5', state: 'old', sizes: [1, 'L', 3, 4] }, product), [
    'name: missing',
    'price: string is not number',
    'state: not in the list',
    'sizes: more than 3 items',
    'sizes.1: string is not int',
  ]);
});

test('a typing error in a field name passes unless unknown fields are forbidden', () => {
  const document = { name: 'Shoe', price: 1, prise: 2 };
  assert.deepEqual(check(document, product), []);
  assert.deepEqual(check(document, { ...product, additionalProperties: false }), [
    'prise: unknown field',
  ]);
});

test('forbidding unknown fields also forbids _id unless it is listed', () => {
  assert.deepEqual(
    check({ _id: 1, name: 'Shoe', price: 1 }, { ...product, additionalProperties: false }),
    ['_id: unknown field'],
  );
});

test('a required field may be null if the type is not checked', () => {
  assert.deepEqual(check({ name: null }, { required: ['name'] }), []);
  assert.deepEqual(check({ name: null }, product), ['price: missing', 'name: null is not string']);
});

test('adding a field that has no rule never changes the result', () => {
  fc.assert(
    fc.property(
      fc.dictionary(
        fc.constantFrom('name', 'price', 'state'),
        fc.oneof(fc.string(), fc.integer()),
        { noNullPrototype: true },
      ),
      (d) => {
        assert.deepEqual(check({ ...d, note: true }, product), check(d, product));
      },
    ),
  );
});
