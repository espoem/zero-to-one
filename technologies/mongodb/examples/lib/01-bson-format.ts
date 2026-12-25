/** An ObjectId: 12 bytes, written as 24 hexadecimal digits. */
export class ObjectId {
  readonly hex: string;
  constructor(hex: string) {
    if (!/^[0-9a-f]{24}$/.test(hex)) throw new TypeError('an ObjectId has 24 hexadecimal digits');
    this.hex = hex;
  }

  /** The first four bytes are the creation time in seconds. */
  get createdAt(): Date {
    return new Date(Number.parseInt(this.hex.slice(0, 8), 16) * 1000);
  }
}

export type Value =
  | null
  | boolean
  | number
  | bigint
  | string
  | Date
  | ObjectId
  | Value[]
  | { [field: string]: Value };
export type Document = { [field: string]: Value };

const INT32_MAX = 2 ** 31 - 1;
const INT32_MIN = -(2 ** 31);

function int32(value: number): Buffer {
  const bytes = Buffer.alloc(4);
  bytes.writeInt32LE(value);
  return bytes;
}

function int64(value: bigint): Buffer {
  const bytes = Buffer.alloc(8);
  bytes.writeBigInt64LE(value);
  return bytes;
}

function double(value: number): Buffer {
  const bytes = Buffer.alloc(8);
  bytes.writeDoubleLE(value);
  return bytes;
}

/** The type number of a value, and its bytes. */
function encodeValue(value: Value): [type: number, bytes: Buffer] {
  if (value === null) return [0x0a, Buffer.alloc(0)];
  if (typeof value === 'boolean') return [0x08, Buffer.from([value ? 1 : 0])];
  if (typeof value === 'bigint') return [0x12, int64(value)];
  if (typeof value === 'number') {
    const isInt32 = Number.isInteger(value) && value >= INT32_MIN && value <= INT32_MAX;
    return isInt32 && !Object.is(value, -0) ? [0x10, int32(value)] : [0x01, double(value)];
  }
  if (typeof value === 'string') {
    const text = Buffer.from(value);
    return [0x02, Buffer.concat([int32(text.length + 1), text, Buffer.from([0])])];
  }
  if (value instanceof Date) return [0x09, int64(BigInt(value.getTime()))];
  if (value instanceof ObjectId) return [0x07, Buffer.from(value.hex, 'hex')];
  if (Array.isArray(value)) return [0x04, encodeFields(value.map((item, i) => [`${i}`, item]))];
  return [0x03, encodeDocument(value)];
}

function encodeFields(fields: [name: string, value: Value][]): Buffer {
  const parts: Buffer[] = [];
  for (const [name, value] of fields) {
    if (name.includes('\0')) throw new TypeError('a field name cannot contain a null character');
    const [type, bytes] = encodeValue(value);
    // invariant: parts holds the complete elements of all earlier fields, in their order
    parts.push(Buffer.from([type]), Buffer.from(`${name}\0`), bytes);
  }
  const body = Buffer.concat(parts);
  return Buffer.concat([int32(4 + body.length + 1), body, Buffer.from([0])]);
}

/** Writes a document as BSON. */
export function encodeDocument(document: Document): Buffer {
  return encodeFields(Object.entries(document));
}

/** Reads one BSON document. */
export function decodeDocument(bytes: Buffer): Document {
  return Object.fromEntries(decodeFields(bytes));
}

function decodeFields(bytes: Buffer): [string, Value][] {
  if (bytes.readInt32LE(0) !== bytes.length || bytes.at(-1) !== 0) {
    throw new RangeError('the length does not fit the document');
  }
  const fields: [string, Value][] = [];
  let at = 4;
  while (at < bytes.length - 1) {
    const type = bytes.readUInt8(at);
    const nameEnd = bytes.indexOf(0, at + 1);
    const start = nameEnd + 1;
    const [value, size] = decodeValue(type, bytes, start);
    fields.push([bytes.toString('utf8', at + 1, nameEnd), value]);
    at = start + size;
  }
  return fields;
}

function decodeValue(type: number, bytes: Buffer, at: number): [value: Value, size: number] {
  switch (type) {
    case 0x01:
      return [bytes.readDoubleLE(at), 8];
    case 0x02: {
      const length = bytes.readInt32LE(at);
      return [bytes.toString('utf8', at + 4, at + 4 + length - 1), 4 + length];
    }
    case 0x03: {
      const size = bytes.readInt32LE(at);
      return [decodeDocument(bytes.subarray(at, at + size)), size];
    }
    case 0x04: {
      const size = bytes.readInt32LE(at);
      return [decodeFields(bytes.subarray(at, at + size)).map(([, item]) => item), size];
    }
    case 0x07:
      return [new ObjectId(bytes.toString('hex', at, at + 12)), 12];
    case 0x08:
      return [bytes.readUInt8(at) === 1, 1];
    case 0x09:
      return [new Date(Number(bytes.readBigInt64LE(at))), 8];
    case 0x0a:
      return [null, 0];
    case 0x10:
      return [bytes.readInt32LE(at), 4];
    case 0x12:
      return [bytes.readBigInt64LE(at), 8];
    default:
      throw new TypeError(`type ${type} is not supported here`);
  }
}
