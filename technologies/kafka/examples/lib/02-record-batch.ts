/** Record batch format v2 (magic 2), without compression. */
export interface BatchRecord {
  readonly timestamp: number;
  readonly key: Buffer | null;
  readonly value: Buffer | null;
  readonly headers: readonly (readonly [name: string, value: Buffer | null])[];
}

export interface RecordBatch {
  readonly baseOffset: bigint;
  readonly partitionLeaderEpoch: number;
  readonly producerId: bigint;
  readonly producerEpoch: number;
  readonly baseSequence: number;
  readonly records: readonly BatchRecord[];
}

export interface DecodedBatch extends RecordBatch {
  /** Bytes the batch occupies in the segment file. */
  readonly sizeInBytes: number;
  readonly offsets: readonly bigint[];
}

const HEADER_BYTES = 61;
const CRC_START = 21;

const CRC32C_TABLE = Uint32Array.from({ length: 256 }, (_, byte) => {
  let crc = byte;
  for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? (crc >>> 1) ^ 0x82f63b78 : crc >>> 1;
  return crc;
});

export function crc32c(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) crc = CRC32C_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Signed variable-length integer: ZigZag, then seven bits per byte. */
export function encodeVarint(value: number): Buffer {
  let rest = BigInt.asUintN(64, (BigInt(value) << 1n) ^ (BigInt(value) >> 63n));
  const bytes: number[] = [];
  while (rest > 0x7fn) {
    bytes.push(Number(rest & 0x7fn) | 0x80);
    rest >>= 7n;
  }
  bytes.push(Number(rest));
  return Buffer.from(bytes);
}

/** Reads values from left to right. */
export class Reader {
  position = 0;
  readonly data: Buffer;

  constructor(data: Buffer) {
    this.data = data;
  }

  varint(): number {
    let result = 0n;
    let shift = 0n;
    while (true) {
      const byte = this.data.readUInt8(this.position);
      this.position += 1;
      result |= BigInt(byte & 0x7f) << shift;
      if (byte < 0x80) return Number((result >> 1n) ^ -(result & 1n));
      shift += 7n;
    }
  }

  bytes(length: number): Buffer {
    if (length < 0 || this.position + length > this.data.length) {
      throw new RangeError('the data ends too early');
    }
    this.position += length;
    return this.data.subarray(this.position - length, this.position);
  }

  nullableBytes(): Buffer | null {
    const length = this.varint();
    return length === -1 ? null : this.bytes(length);
  }
}

function lengthPrefixed(data: Buffer | null): Buffer {
  return data === null ? encodeVarint(-1) : Buffer.concat([encodeVarint(data.length), data]);
}

export function encodeRecordBatch(batch: RecordBatch): Buffer {
  const first = batch.records[0];
  if (!first) throw new RangeError('a produced batch needs at least one record');

  const body = batch.records.map((record, index) => {
    const content = Buffer.concat([
      Buffer.from([0]),
      encodeVarint(record.timestamp - first.timestamp),
      encodeVarint(index),
      lengthPrefixed(record.key),
      lengthPrefixed(record.value),
      encodeVarint(record.headers.length),
      ...record.headers.flatMap(([name, value]) => [
        lengthPrefixed(Buffer.from(name)),
        lengthPrefixed(value),
      ]),
    ]);
    return Buffer.concat([encodeVarint(content.length), content]);
  });

  const header = Buffer.alloc(HEADER_BYTES);
  const total = HEADER_BYTES + body.reduce((sum, record) => sum + record.length, 0);
  header.writeBigInt64BE(batch.baseOffset, 0);
  header.writeInt32BE(total - 12, 8);
  header.writeInt32BE(batch.partitionLeaderEpoch, 12);
  header.writeInt8(2, 16);
  header.writeInt16BE(0, 21);
  header.writeInt32BE(batch.records.length - 1, 23);
  header.writeBigInt64BE(BigInt(first.timestamp), 27);
  header.writeBigInt64BE(BigInt(Math.max(...batch.records.map((r) => r.timestamp))), 35);
  header.writeBigInt64BE(batch.producerId, 43);
  header.writeInt16BE(batch.producerEpoch, 51);
  header.writeInt32BE(batch.baseSequence, 53);
  header.writeInt32BE(batch.records.length, 57);

  const encoded = Buffer.concat([header, ...body]);
  encoded.writeUInt32BE(crc32c(encoded.subarray(CRC_START)), 17);
  return encoded;
}

/** Decodes the first batch in `data`, which may be the start of a segment file. */
export function decodeRecordBatch(data: Buffer): DecodedBatch {
  if (data.length < HEADER_BYTES) throw new RangeError('incomplete batch header');
  const sizeInBytes = data.readInt32BE(8) + 12;
  if (sizeInBytes < HEADER_BYTES || data.length < sizeInBytes) {
    throw new RangeError('incomplete batch');
  }
  if (data.readInt8(16) !== 2) throw new Error(`unsupported magic ${data.readInt8(16)}`);
  if (data.readUInt32BE(17) !== crc32c(data.subarray(CRC_START, sizeInBytes))) {
    throw new Error('CRC mismatch: the batch is corrupt');
  }
  if ((data.readInt16BE(21) & 0b111) !== 0) throw new Error('compressed batches are not supported');

  const baseOffset = data.readBigInt64BE(0);
  const baseTimestamp = Number(data.readBigInt64BE(27));
  const reader = new Reader(data.subarray(HEADER_BYTES, sizeInBytes));
  const offsets: bigint[] = [];
  const records: BatchRecord[] = [];
  for (let i = data.readInt32BE(57); i > 0; i -= 1) {
    reader.varint(); // record length
    reader.bytes(1); // unused attributes
    const timestamp = baseTimestamp + reader.varint();
    offsets.push(baseOffset + BigInt(reader.varint()));
    const key = reader.nullableBytes();
    const value = reader.nullableBytes();
    const headers = Array.from({ length: reader.varint() }, () => {
      const name = reader.bytes(reader.varint()).toString();
      return [name, reader.nullableBytes()] as const;
    });
    records.push({ timestamp, key, value, headers });
  }

  return {
    baseOffset,
    partitionLeaderEpoch: data.readInt32BE(12),
    producerId: data.readBigInt64BE(43),
    producerEpoch: data.readInt16BE(51),
    baseSequence: data.readInt32BE(53),
    sizeInBytes,
    offsets,
    records,
  };
}
