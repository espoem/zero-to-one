import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { BSON, Long, ObjectId as DriverId } from 'mongodb';
import {
  decodeDocument,
  type Document,
  encodeDocument,
  ObjectId,
  type Value,
} from './lib/01-bson-format.ts';

const name = fc.string({ maxLength: 5 }).filter((s) => !s.includes('\0') && s !== '__proto__');
const { value } = fc.letrec<{ value: Value }>((tie) => ({
  value: fc.oneof(
    { maxDepth: 3 },
    fc.constant(null),
    fc.boolean(),
    fc.integer(),
    fc.double({ noNaN: true }),
    fc.bigInt({ min: -(2n ** 63n), max: 2n ** 63n - 1n }),
    fc.string({ unit: 'grapheme' }),
    fc.date({ noInvalidDate: true }),
    fc
      .string({ unit: fc.constantFrom(...'0123456789abcdef'), minLength: 24, maxLength: 24 })
      .map((hex) => new ObjectId(hex)),
    fc.array(tie('value'), { maxLength: 4 }),
    fc.dictionary(name, tie('value'), { maxKeys: 4, noNullPrototype: true }),
  ),
}));
const document = fc.dictionary(name, value, { maxKeys: 5, noNullPrototype: true });

function forDriver(v: Value): unknown {
  if (typeof v === 'bigint') return Long.fromBigInt(v);
  if (v instanceof ObjectId) return new DriverId(v.hex);
  if (Array.isArray(v)) return v.map(forDriver);
  if (v === null || typeof v !== 'object' || v instanceof Date) return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, forDriver(x)]));
}

test('a small document has the bytes that the specification describes', () => {
  const bytes = encodeDocument({ name: 'Ada', age: 36 });
  assert.equal(
    bytes.toString('hex'),
    [
      '1c000000',
      '02',
      '6e616d6500',
      '04000000',
      '41646100',
      '10',
      '61676500',
      '24000000',
      '00',
    ].join(''),
  );
});

test('our bytes equal the bytes of the driver', () => {
  fc.assert(
    fc.property(document, (d) => {
      const expected = BSON.serialize(forDriver(d) as BSON.Document);
      assert.equal(encodeDocument(d).toString('hex'), Buffer.from(expected).toString('hex'));
    }),
  );
});

test('decoding returns the document that was encoded', () => {
  fc.assert(fc.property(document, (d) => assert.deepEqual(decodeDocument(encodeDocument(d)), d)));
});

test('the order of the fields is part of the document', () => {
  assert.notDeepEqual(encodeDocument({ a: 1, b: 2 }), encodeDocument({ b: 2, a: 1 }));
});

test('a whole number above 32 bits becomes a double and loses its last digits', () => {
  const typeOf = (v: Value): number => encodeDocument({ v }).readUInt8(4);
  assert.equal(typeOf(2 ** 31 - 1), 0x10);
  assert.equal(typeOf(2 ** 31), 0x01);
  assert.equal(typeOf(2n ** 31n), 0x12);
  assert.equal(
    BSON.deserialize(BSON.serialize({ v: Number('9007199254740993') }))['v'],
    9007199254740992,
  );
  assert.equal(decodeDocument(encodeDocument({ v: 9007199254740993n }))['v'], 9007199254740993n);
});

test('every document repeats the names of its fields', () => {
  const long: Document = { temperatureInCelsius: 20 };
  const short: Document = { t: 20 };
  assert.equal(
    encodeDocument(long).length - encodeDocument(short).length,
    'temperatureInCelsius'.length - 1,
  );
});

test('an ObjectId contains its creation time in whole seconds', () => {
  const id = new ObjectId('65920080aabbccddee000001');
  assert.equal(id.createdAt.toISOString(), '2024-01-01T00:00:00.000Z');
  assert.throws(() => new ObjectId('42'), TypeError);
});

test('a cut document is rejected', () => {
  const bytes = encodeDocument({ name: 'Ada' });
  assert.throws(() => decodeDocument(bytes.subarray(0, -1)), RangeError);
});
