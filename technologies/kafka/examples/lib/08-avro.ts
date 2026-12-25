import { encodeVarint, Reader } from './02-record-batch.ts';

/** The part of Avro that this module needs. Arrays, maps, bytes and references are left out. */
export type Schema =
  | 'null'
  | 'boolean'
  | 'int'
  | 'long'
  | 'double'
  | 'string'
  | readonly Schema[]
  | RecordSchema
  | EnumSchema;

export interface RecordSchema {
  readonly type: 'record';
  readonly name: string;
  readonly fields: readonly Field[];
}

export interface Field {
  readonly name: string;
  readonly type: Schema;
  /** Used by a reader when the writer did not know the field. */
  readonly default?: Value;
}

export interface EnumSchema {
  readonly type: 'enum';
  readonly name: string;
  readonly symbols: readonly string[];
  /** Used by a reader when it does not know the symbol. */
  readonly default?: string;
}

export type Value = null | boolean | number | string | { readonly [field: string]: Value };

const isUnion = (schema: Schema): schema is readonly Schema[] => Array.isArray(schema);

const WIDER: Readonly<Record<string, readonly Schema[]>> = {
  int: ['long', 'double'],
  long: ['double'],
};

/** Can a program with schema `reader` read everything that was written with schema `writer`? */
export function canRead(reader: Schema, writer: Schema): boolean {
  if (isUnion(writer)) return writer.every((branch) => canRead(reader, branch));
  if (isUnion(reader)) return reader.some((branch) => canRead(branch, writer));
  if (typeof writer === 'string') {
    return reader === writer || (WIDER[writer]?.includes(reader) ?? false);
  }
  if (typeof reader === 'string') return false;
  if (reader.name !== writer.name) return false;
  if (reader.type === 'enum') {
    return (
      writer.type === 'enum' &&
      (reader.default !== undefined || writer.symbols.every((s) => reader.symbols.includes(s)))
    );
  }
  return (
    writer.type === 'record' &&
    reader.fields.every((field) => {
      const written = writer.fields.find(({ name }) => name === field.name);
      return written ? canRead(field.type, written.type) : field.default !== undefined;
    })
  );
}

/** Writes only values. Names and types are not in the bytes. */
export function encode(schema: Schema, value: Value): Buffer {
  if (isUnion(schema)) {
    const branch = schema.findIndex((candidate) => matches(candidate, value));
    if (branch === -1) throw new TypeError('the value fits no branch of the union');
    return Buffer.concat([encodeVarint(branch), encode(schema[branch]!, value)]);
  }
  if (!matches(schema, value)) throw new TypeError(`not a valid ${describe(schema)}`);
  if (typeof schema !== 'string') {
    if (schema.type === 'enum') return encodeVarint(schema.symbols.indexOf(value as string));
    const fields = value as Readonly<Record<string, Value>>;
    return Buffer.concat(schema.fields.map(({ name, type }) => encode(type, fields[name]!)));
  }
  switch (schema) {
    case 'null':
      return Buffer.alloc(0);
    case 'boolean':
      return Buffer.from([value ? 1 : 0]);
    case 'int':
    case 'long':
      return encodeVarint(value as number);
    case 'double': {
      const bytes = Buffer.alloc(8);
      bytes.writeDoubleLE(value as number);
      return bytes;
    }
    case 'string': {
      const text = Buffer.from(value as string);
      return Buffer.concat([encodeVarint(text.length), text]);
    }
  }
}

/** Reads bytes written with `writer` and returns the value in the shape of `reader`. */
export function decode(data: Buffer, writer: Schema, reader: Schema = writer): Value {
  if (!canRead(reader, writer)) throw new TypeError('the reader schema cannot read this data');
  const source = new Reader(data);
  const value = resolve(source, writer, reader);
  if (source.position !== data.length) throw new RangeError('bytes are left over');
  return value;
}

function resolve(source: Reader, writer: Schema, reader: Schema): Value {
  if (isUnion(writer)) {
    const branch = writer[source.varint()];
    if (branch === undefined) throw new RangeError('unknown union branch');
    return resolve(source, branch, reader);
  }
  if (isUnion(reader)) {
    return resolve(
      source,
      writer,
      reader.find((branch) => canRead(branch, writer))!,
    );
  }
  if (typeof writer !== 'string' && typeof reader !== 'string') {
    if (writer.type === 'enum' && reader.type === 'enum') {
      const symbol = writer.symbols[source.varint()];
      if (symbol === undefined) throw new RangeError('unknown enum symbol');
      return reader.symbols.includes(symbol) ? symbol : reader.default!;
    }
    if (writer.type === 'record' && reader.type === 'record') {
      return resolveRecord(source, writer, reader);
    }
  }
  switch (writer) {
    case 'null':
      return null;
    case 'boolean':
      return source.bytes(1)[0] === 1;
    case 'int':
    case 'long':
      return source.varint();
    case 'double':
      return source.bytes(8).readDoubleLE();
    case 'string':
      return source.bytes(source.varint()).toString();
    default:
      throw new TypeError('the schemas do not match');
  }
}

function resolveRecord(source: Reader, writer: RecordSchema, reader: RecordSchema): Value {
  const found = new Map<string, Value>();
  for (const written of writer.fields) {
    const wanted = reader.fields.find(({ name }) => name === written.name);
    // An unknown field must be read as well, because the next one starts behind it.
    const value = resolve(source, written.type, wanted?.type ?? written.type);
    if (wanted) found.set(written.name, value);
  }
  return Object.fromEntries(
    reader.fields.map((field) => [
      field.name,
      found.has(field.name) ? found.get(field.name)! : field.default!,
    ]),
  );
}

function matches(schema: Schema, value: Value | undefined): boolean {
  if (isUnion(schema)) return schema.some((branch) => matches(branch, value));
  if (typeof schema !== 'string') {
    if (schema.type === 'enum') return schema.symbols.includes(value as string);
    return (
      typeof value === 'object' &&
      value !== null &&
      schema.fields.every(({ name, type }) => matches(type, value[name]))
    );
  }
  switch (schema) {
    case 'null':
      return value === null;
    case 'int':
      return Number.isInteger(value) && value === ((value as number) | 0);
    case 'long':
      return Number.isSafeInteger(value);
    case 'double':
      return typeof value === 'number';
    default:
      return typeof value === schema;
  }
}

function describe(schema: Exclude<Schema, readonly Schema[]>): string {
  return typeof schema === 'string' ? schema : `${schema.type} ${schema.name}`;
}
