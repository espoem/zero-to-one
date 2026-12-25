import { type Document, ObjectId, type Value } from './01-bson-format.ts';

export type TypeName =
  | 'string'
  | 'int'
  | 'long'
  | 'double'
  | 'bool'
  | 'date'
  | 'objectId'
  | 'null'
  | 'object'
  | 'array'
  | 'number';

/** The part of `$jsonSchema` that most collections need. */
export interface Schema {
  readonly bsonType?: TypeName | readonly TypeName[];
  readonly enum?: readonly Value[];
  readonly minimum?: number;
  readonly required?: readonly string[];
  readonly properties?: { readonly [name: string]: Schema };
  readonly additionalProperties?: boolean;
  readonly items?: Schema;
  readonly maxItems?: number;
}

function typeOf(value: Value): TypeName {
  if (value === null) return 'null';
  if (typeof value === 'bigint') return 'long';
  if (typeof value === 'number')
    return Number.isInteger(value) && Math.abs(value) < 2 ** 31 ? 'int' : 'double';
  if (typeof value === 'boolean') return 'bool';
  if (typeof value === 'string') return 'string';
  if (value instanceof Date) return 'date';
  if (value instanceof ObjectId) return 'objectId';
  return Array.isArray(value) ? 'array' : 'object';
}

const isNumber = (type: TypeName): boolean =>
  type === 'int' || type === 'long' || type === 'double';

/** Returns one message for each rule that the value breaks. An empty list means that it is valid. */
export function check(value: Value, schema: Schema, path = ''): string[] {
  const type = typeOf(value);
  const allowed = schema.bsonType === undefined ? undefined : [schema.bsonType].flat();
  if (
    allowed !== undefined &&
    !allowed.some((a) => a === type || (a === 'number' && isNumber(type)))
  ) {
    return [`${path || 'document'}: ${type} is not ${allowed.join(' or ')}`];
  }
  const errors: string[] = [];
  if (schema.enum !== undefined && !schema.enum.includes(value))
    errors.push(`${path}: not in the list`);
  if (schema.minimum !== undefined && isNumber(type) && (value as number) < schema.minimum) {
    errors.push(`${path}: below ${schema.minimum}`);
  }
  if (Array.isArray(value)) {
    if (schema.maxItems !== undefined && value.length > schema.maxItems) {
      errors.push(`${path}: more than ${schema.maxItems} items`);
    }
    const { items } = schema;
    if (items !== undefined) {
      for (const [i, item] of value.entries()) errors.push(...check(item, items, `${path}.${i}`));
    }
  } else if (type === 'object') {
    errors.push(...checkFields(value as Document, schema, path === '' ? '' : `${path}.`));
  }
  return errors;
}

function checkFields(document: Document, schema: Schema, prefix: string): string[] {
  const errors: string[] = [];
  const { required = [], properties = {}, additionalProperties = true } = schema;
  for (const name of required) {
    if (!Object.hasOwn(document, name)) errors.push(`${prefix}${name}: missing`);
  }
  for (const [name, value] of Object.entries(document)) {
    // invariant: errors contains every broken rule of the fields before this one
    const rule = Object.hasOwn(properties, name) ? properties[name] : undefined;
    if (rule !== undefined) errors.push(...check(value, rule, `${prefix}${name}`));
    else if (!additionalProperties) errors.push(`${prefix}${name}: unknown field`);
  }
  return errors;
}
