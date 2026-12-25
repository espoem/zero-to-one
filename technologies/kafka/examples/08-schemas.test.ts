import assert from 'node:assert/strict';
import { test } from 'node:test';
import avro from 'avsc';
import fc from 'fast-check';
import {
  canRead,
  decode,
  encode,
  type Field,
  type RecordSchema,
  type Schema,
  type Value,
} from './lib/08-avro.ts';
import { frame, SchemaRegistry, unframe } from './lib/08-schema-registry.ts';

const order = (...fields: Field[]): RecordSchema => ({ type: 'record', name: 'Order', fields });
const id: Field = { name: 'id', type: 'string' };
const currency: Field = { name: 'currency', type: 'string' };
const v1 = order(id);
const v2 = order(id, { ...currency, default: 'EUR' });
const v3 = order(id, currency);

test('a new reader fills a missing field with its default', () => {
  const old = encode(v1, { id: 'o-1' });
  assert.deepEqual(decode(old, v1, v2), { id: 'o-1', currency: 'EUR' });
});

test('an old reader skips a field it does not know', () => {
  const data = encode(order(currency, id), { currency: 'CZK', id: 'o-1' });
  assert.deepEqual(decode(data, order(currency, id), v1), { id: 'o-1' });
});

test('decoding with the wrong writer schema returns wrong data without an error', () => {
  const written = order({ name: 'net', type: 'long' }, { name: 'tax', type: 'long' });
  const guessed = order({ name: 'tax', type: 'long' }, { name: 'net', type: 'long' });
  const data = encode(written, { net: 100, tax: 21 });
  assert.deepEqual(decode(data, guessed), { tax: 100, net: 21 });
});

test('a new enum symbol breaks old readers unless their enum has a default', () => {
  const status = (symbols: string[], fallback?: string): Schema => ({
    type: 'enum',
    name: 'Status',
    symbols,
    ...(fallback === undefined ? {} : { default: fallback }),
  });
  const next = status(['PAID', 'REFUNDED']);
  assert.equal(canRead(status(['PAID']), next), false);
  const tolerant = status(['UNKNOWN', 'PAID'], 'UNKNOWN');
  assert.equal(decode(encode(next, 'REFUNDED'), next, tolerant), 'UNKNOWN');
});

test('BACKWARD compares only with the latest version', () => {
  const plain = new SchemaRegistry('BACKWARD');
  for (const schema of [v1, v2, v3]) plain.register('orders-value', schema);
  assert.equal(canRead(v3, v1), false, 'the newest reader fails on the oldest records');

  const transitive = new SchemaRegistry('BACKWARD_TRANSITIVE');
  transitive.register('orders-value', v1);
  transitive.register('orders-value', v2);
  assert.throws(() => transitive.register('orders-value', v3), /incompatible/);
});

test('FORWARD accepts a new required field and BACKWARD refuses it', () => {
  const forward = new SchemaRegistry('FORWARD');
  forward.register('orders-value', v1);
  forward.register('orders-value', v3);
  const backward = new SchemaRegistry('BACKWARD');
  backward.register('orders-value', v1);
  assert.throws(() => backward.register('orders-value', v3), /incompatible/);
});

test('the same schema has one ID in all subjects', () => {
  const registry = new SchemaRegistry();
  assert.equal(registry.register('orders-value', v1), registry.register('archive-value', v1));
  assert.notEqual(registry.register('orders-value', v2), registry.register('orders-value', v1));
  assert.equal(registry.versions('orders-value').length, 2);
});

test('a message without the schema prefix is refused', () => {
  assert.deepEqual(unframe(frame(258, Buffer.from('x'))), {
    schemaId: 258,
    payload: Buffer.from('x'),
  });
  assert.equal(frame(258, Buffer.alloc(0)).toString('hex'), '0000000102');
  assert.throws(() => unframe(Buffer.from('{"id":"o-1"}')), /no schema ID/);
});

test('avsc writes a large negative long as a different number', () => {
  const long = avro.Type.forSchema('long');
  const value = -(2 ** 52) - 1;
  assert.equal(decode(encode('long', value), 'long'), value);
  assert.notEqual(decode(long.toBuffer(value), 'long'), value);
});

const primitive = fc.constantFrom<Schema>('boolean', 'int', 'long', 'double', 'string');
const symbols = fc.subarray(['A', 'B', 'C'], { minLength: 1 });
const enumeration = (name: string) =>
  symbols.chain((list) =>
    fc.option(fc.constantFrom(...list), { nil: undefined }).map((fallback): Schema => ({
      type: 'enum',
      name,
      symbols: list,
      ...(fallback === undefined ? {} : { default: fallback }),
    })),
  );
const fieldType = (name: string) =>
  fc.oneof(
    primitive,
    enumeration(`${name}_type`),
    primitive.map((type): Schema => ['null', type]),
  );

function valueOf(schema: Schema): fc.Arbitrary<Value> {
  if (Array.isArray(schema)) return fc.oneof(...schema.map(valueOf));
  if (typeof schema === 'object' && 'fields' in schema) {
    return fc.record(Object.fromEntries(schema.fields.map((f) => [f.name, valueOf(f.type)])), {
      noNullPrototype: true,
    });
  }
  if (typeof schema === 'object' && 'symbols' in schema) return fc.constantFrom(...schema.symbols);
  switch (schema) {
    case 'boolean':
      return fc.boolean();
    case 'int':
      return fc.integer();
    case 'long':
      // avsc reads larger values with a rounding error.
      return fc.integer({ min: -(2 ** 52), max: 2 ** 52 - 1 });
    case 'double':
      return fc.double({ noNaN: true });
    case 'string':
      return fc.string();
    default:
      return fc.constant(null);
  }
}

const field = (name: string): fc.Arbitrary<Field> =>
  fieldType(name).chain((type) =>
    fc
      .option(valueOf(Array.isArray(type) ? type[0]! : type), { nil: undefined })
      .map((value) => ({ name, type, ...(value === undefined ? {} : { default: value }) })),
  );
const recordSchema = fc
  .tuple(...['a', 'b', 'c'].map((name) => fc.option(field(name), { nil: undefined })))
  .map((fields) => order(...fields.filter((f) => f !== undefined)));

const official = (schema: Schema) => avro.Type.forSchema(schema as avro.Schema);

test('our encoding has the same bytes as the avsc library', () => {
  fc.assert(
    fc.property(
      recordSchema.chain((schema) => fc.tuple(fc.constant(schema), valueOf(schema))),
      ([schema, value]) => {
        const data = encode(schema, value);
        assert.deepEqual(data, official(schema).toBuffer(value));
        assert.deepEqual(decode(data, schema), value);
      },
    ),
  );
});

test('the compatibility check and the resolved values agree with avsc', () => {
  fc.assert(
    fc.property(
      recordSchema.chain((writer) => fc.tuple(fc.constant(writer), recordSchema, valueOf(writer))),
      ([writer, reader, value]) => {
        const target = official(reader);
        let resolver: avro.Resolver | undefined;
        try {
          resolver = target.createResolver(official(writer));
        } catch {
          // avsc refuses the pair.
        }
        assert.equal(canRead(reader, writer), resolver !== undefined);
        if (!resolver) return;
        const data = encode(writer, value);
        const expected = target.fromBuffer(data, resolver) as object;
        assert.deepEqual(decode(data, writer, reader), { ...expected });
      },
    ),
    { numRuns: 1000 },
  );
});
