// Faithful copy of S3BucketPartitionSimulation from technologies/aws/examples/lib/06-s3-prefix-partitioning.ts
// with one seeded bug: If-None-Match: * rejects only when the object does not exist.
export interface S3StoredObject {
  key: string;
  prefix: string;
  etag: string;
  content: string;
  versionId: string;
  lastModified: number;
}

export interface S3PutObjectInput {
  key: string;
  content: string;
  ifNoneMatch?: string; // e.g. "*" or specific ETag
  ifMatch?: string; // specific ETag
}

export interface S3OperationResult<T = void> {
  statusCode: number;
  data?: T;
  error?: string;
  etag?: string;
  partitionId?: string;
}

const MD5_SHIFTS = [
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14,
  20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6,
  10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
];

const MD5_K: number[] = [
  0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee, 0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
  0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be, 0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
  0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa, 0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
  0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed, 0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
  0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c, 0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
  0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05, 0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
  0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039, 0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
  0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1, 0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391,
];

function rotl32(value: number, shift: number): number {
  return ((value << shift) | (value >>> (32 - shift))) >>> 0;
}

// Pure-JS MD5 so the model file carries no node:crypto import for TLA-ts.
export function md5Hex(text: string): string {
  const bytes = Array.from(new TextEncoder().encode(text));
  const bitLength = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  const low = bitLength >>> 0;
  const high = Math.floor(bitLength / 0x100000000) >>> 0;
  for (let i = 0; i < 4; i++) bytes.push((low >>> (i * 8)) & 0xff);
  for (let i = 0; i < 4; i++) bytes.push((high >>> (i * 8)) & 0xff);

  let a0 = 0x67452301;
  let b0 = 0xefcdab89;
  let c0 = 0x98badcfe;
  let d0 = 0x10325476;

  for (let chunk = 0; chunk < bytes.length; chunk += 64) {
    const words: number[] = [];
    for (let i = 0; i < 16; i++) {
      const offset = chunk + i * 4;
      words.push(
        ((bytes[offset] ?? 0) |
          ((bytes[offset + 1] ?? 0) << 8) |
          ((bytes[offset + 2] ?? 0) << 16) |
          ((bytes[offset + 3] ?? 0) << 24)) >>>
          0,
      );
    }

    let a = a0;
    let b = b0;
    let c = c0;
    let d = d0;

    for (let i = 0; i < 64; i++) {
      let f: number;
      let g: number;
      if (i < 16) {
        f = (b & c) | (~b & d);
        g = i;
      } else if (i < 32) {
        f = (d & b) | (~d & c);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        f = b ^ c ^ d;
        g = (3 * i + 5) % 16;
      } else {
        f = c ^ (b | ~d);
        g = (7 * i) % 16;
      }
      const sum = (a + f + (MD5_K[i] ?? 0) + (words[g] ?? 0)) >>> 0;
      const nextB = (b + rotl32(sum, MD5_SHIFTS[i] ?? 0)) >>> 0;
      a = d;
      d = c;
      c = b;
      b = nextB;
    }

    a0 = (a0 + a) >>> 0;
    b0 = (b0 + b) >>> 0;
    c0 = (c0 + c) >>> 0;
    d0 = (d0 + d) >>> 0;
  }

  const words = [a0, b0, c0, d0];
  let hex = '';
  for (const word of words) {
    for (let i = 0; i < 4; i++) {
      hex += ((word >>> (i * 8)) & 0xff).toString(16).padStart(2, '0');
    }
  }
  return hex;
}

export class S3BucketPartitionSimulation {
  public static readonly BASE_PUT_RATE_LIMIT = 3500;
  public static readonly BASE_GET_RATE_LIMIT = 5500;

  private partitions: Map<
    string,
    { currentPuts: number; currentGets: number; subPartitions: string[] }
  > = new Map();
  private objects: Map<string, S3StoredObject> = new Map();
  private partitionSplitCount = 0;
  private readonly deterministic: boolean;
  private clockCounter = 0;

  constructor(options: { deterministic?: boolean } = {}) {
    this.partitions.set('root', { currentPuts: 0, currentGets: 0, subPartitions: [] });
    this.deterministic = options.deterministic ?? false;
  }

  private now(): number {
    if (this.deterministic) {
      this.clockCounter += 1;
      return this.clockCounter;
    }
    return Date.now();
  }

  private uniqueSuffix(): string {
    if (this.deterministic) {
      this.clockCounter += 1;
      return this.clockCounter.toString(36);
    }
    return Math.random().toString(36).substring(2, 7);
  }

  private getPrefix(key: string): string {
    const lastSlash = key.lastIndexOf('/');
    return lastSlash >= 0 ? key.substring(0, lastSlash + 1) : '';
  }

  public getSplitCount(): number {
    return this.partitionSplitCount;
  }

  public resetRateWindows(): void {
    for (const part of this.partitions.values()) {
      part.currentPuts = 0;
      part.currentGets = 0;
    }
  }

  public putObject(
    input: S3PutObjectInput,
  ): S3OperationResult<{ etag: string; versionId: string }> {
    const prefix = this.getPrefix(input.key);
    let part = this.partitions.get(prefix);
    if (!part) {
      part = { currentPuts: 0, currentGets: 0, subPartitions: [] };
      this.partitions.set(prefix, part);
    }

    part.currentPuts += 1;
    if (part.currentPuts > S3BucketPartitionSimulation.BASE_PUT_RATE_LIMIT) {
      this.partitionSplitCount += 1;
      part.subPartitions.push(`${prefix}sub-a/`, `${prefix}sub-b/`);
    }

    const existing = this.objects.get(input.key);

    // Conditional Write: If-None-Match: * (prevent overwriting existing object)
    if (input.ifNoneMatch === '*' && !existing) {
      // Seeded bug: inverted existence check
      return {
        statusCode: 412,
        error:
          'PreconditionFailed: At least one of the pre-conditions you specified did not hold (object exists).',
      };
    }

    // Conditional Write: If-None-Match matching existing ETag
    if (
      input.ifNoneMatch &&
      input.ifNoneMatch !== '*' &&
      existing &&
      existing.etag === input.ifNoneMatch
    ) {
      return {
        statusCode: 412,
        error: 'PreconditionFailed: Object ETag matched If-None-Match condition.',
      };
    }

    // Conditional Write: If-Match matching current ETag
    if (input.ifMatch && (!existing || existing.etag !== input.ifMatch)) {
      return {
        statusCode: 412,
        error: 'PreconditionFailed: Object ETag does not match If-Match condition.',
      };
    }

    const etag = `"${md5Hex(input.content)}"`;
    const timestamp = this.now();
    const versionId = `v-${timestamp}-${this.uniqueSuffix()}`;
    const stored: S3StoredObject = {
      key: input.key,
      prefix,
      etag,
      content: input.content,
      versionId,
      lastModified: timestamp,
    };

    this.objects.set(input.key, stored);

    return {
      statusCode: 200,
      etag,
      data: { etag, versionId },
      partitionId: prefix || 'root',
    };
  }

  public getObject(key: string): S3OperationResult<S3StoredObject> {
    const prefix = this.getPrefix(key);
    let part = this.partitions.get(prefix);
    if (!part) {
      part = { currentPuts: 0, currentGets: 0, subPartitions: [] };
      this.partitions.set(prefix, part);
    }

    part.currentGets += 1;
    if (part.currentGets > S3BucketPartitionSimulation.BASE_GET_RATE_LIMIT) {
      this.partitionSplitCount += 1;
    }

    const obj = this.objects.get(key);
    if (!obj) {
      return {
        statusCode: 404,
        error: 'NoSuchKey: The specified key does not exist.',
      };
    }

    return {
      statusCode: 200,
      data: obj,
      etag: obj.etag,
      partitionId: prefix || 'root',
    };
  }
}
