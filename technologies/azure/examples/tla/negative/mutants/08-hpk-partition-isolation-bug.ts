// Mutant: HierarchicalPartitionCollection collapses all subpartitions onto the leading key path.
const SHA256_K: number[] = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function rotr32(value: number, shift: number): number {
  return ((value >>> shift) | (value << (32 - shift))) >>> 0;
}

// Pure-JS SHA-256 so these state models carry no node:crypto import for TLA-ts.
function sha256Bytes(text: string): Uint8Array {
  const bytes = Array.from(new TextEncoder().encode(text));
  const bitLength = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  const high = Math.floor(bitLength / 0x100000000) >>> 0;
  const low = bitLength >>> 0;
  for (let i = 0; i < 4; i++) bytes.push((high >>> (24 - i * 8)) & 0xff);
  for (let i = 0; i < 4; i++) bytes.push((low >>> (24 - i * 8)) & 0xff);

  const hash = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];

  for (let chunk = 0; chunk < bytes.length; chunk += 64) {
    const w: number[] = [];
    for (let i = 0; i < 16; i++) {
      const offset = chunk + i * 4;
      w.push(
        (((bytes[offset] ?? 0) << 24) |
          ((bytes[offset + 1] ?? 0) << 16) |
          ((bytes[offset + 2] ?? 0) << 8) |
          (bytes[offset + 3] ?? 0)) >>>
          0,
      );
    }
    for (let i = 16; i < 64; i++) {
      const s0 =
        (rotr32(w[i - 15] ?? 0, 7) ^ rotr32(w[i - 15] ?? 0, 18) ^ ((w[i - 15] ?? 0) >>> 3)) >>> 0;
      const s1 =
        (rotr32(w[i - 2] ?? 0, 17) ^ rotr32(w[i - 2] ?? 0, 19) ^ ((w[i - 2] ?? 0) >>> 10)) >>> 0;
      w.push((((w[i - 16] ?? 0) + s0 + (w[i - 7] ?? 0) + s1) >>> 0) >>> 0);
    }

    let [a, b, c, d, e, f, g, h] = hash;
    for (let i = 0; i < 64; i++) {
      const s1 = (rotr32(e ?? 0, 6) ^ rotr32(e ?? 0, 11) ^ rotr32(e ?? 0, 25)) >>> 0;
      const ch = (((e ?? 0) & (f ?? 0)) ^ (~(e ?? 0) & (g ?? 0))) >>> 0;
      const temp1 = ((((h ?? 0) + s1) >>> 0) + ch + (SHA256_K[i] ?? 0) + (w[i] ?? 0)) >>> 0;
      const s0 = (rotr32(a ?? 0, 2) ^ rotr32(a ?? 0, 13) ^ rotr32(a ?? 0, 22)) >>> 0;
      const maj = (((a ?? 0) & (b ?? 0)) ^ ((a ?? 0) & (c ?? 0)) ^ ((b ?? 0) & (c ?? 0))) >>> 0;
      const temp2 = (s0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = ((d ?? 0) + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    hash[0] = ((hash[0] ?? 0) + (a ?? 0)) >>> 0;
    hash[1] = ((hash[1] ?? 0) + (b ?? 0)) >>> 0;
    hash[2] = ((hash[2] ?? 0) + (c ?? 0)) >>> 0;
    hash[3] = ((hash[3] ?? 0) + (d ?? 0)) >>> 0;
    hash[4] = ((hash[4] ?? 0) + (e ?? 0)) >>> 0;
    hash[5] = ((hash[5] ?? 0) + (f ?? 0)) >>> 0;
    hash[6] = ((hash[6] ?? 0) + (g ?? 0)) >>> 0;
    hash[7] = ((hash[7] ?? 0) + (h ?? 0)) >>> 0;
  }

  const out = new Uint8Array(32);
  for (let i = 0; i < 8; i++) {
    const word = hash[i] ?? 0;
    out[i * 4] = (word >>> 24) & 0xff;
    out[i * 4 + 1] = (word >>> 16) & 0xff;
    out[i * 4 + 2] = (word >>> 8) & 0xff;
    out[i * 4 + 3] = word & 0xff;
  }
  return out;
}

export const LOGICAL_PARTITION_LIMIT_BYTES = 20 * 1024 * 1024 * 1024;

export class LogicalPartition {
  public bytesUsed = 0;

  write(sizeBytes: number): { status: number; substatus?: number; code?: string } {
    if (this.bytesUsed + sizeBytes > LOGICAL_PARTITION_LIMIT_BYTES) {
      return { status: 403, substatus: 1014, code: 'PartitionKeyRangeIsFull' };
    }
    this.bytesUsed += sizeBytes;
    return { status: 201 };
  }
}

export const MAX_PARTITION_RU_PER_SEC = 10_000;

export interface HpkQueryRouteResult {
  strategy: 'single-partition' | 'prefix-targeted' | 'fan-out';
  prefixLength: number;
  partitionsContacted: number;
  matchedLogicalPartitions: number;
}

export class HierarchicalPartitionCollectionBug {
  private partitions = new Map<string, LogicalPartition>();
  public readonly keyPaths: string[];

  constructor(keyPaths: string[]) {
    this.keyPaths = keyPaths;
  }

  write(doc: Record<string, unknown>, sizeBytes: number): ReturnType<LogicalPartition['write']> {
    // Seeded bug: only the first key path is hashed, collapsing all subpartitions of a tenant onto one logical partition.
    const key = this.keyPaths
      .slice(0, 1)
      .map((p) => String(doc[p] ?? ''))
      .join('!');
    let partition = this.partitions.get(key);
    if (!partition) {
      partition = new LogicalPartition();
      this.partitions.set(key, partition);
    }
    return partition.write(sizeBytes);
  }

  partitionCount(): number {
    return this.partitions.size;
  }

  maxUsageBytes(): number {
    let max = 0;
    for (const p of this.partitions.values()) {
      max = Math.max(max, p.bytesUsed);
    }
    return max;
  }

  /**
   * Routes a query using contiguous leading HPK prefix values.
   * Supplying leading `keyPaths[0]` (e.g. `tenantId`) targets only the partition(s)
   * holding that prefix; omitting `keyPaths[0]` forces a full fan-out across all
   * physical partitions.
   */
  routeQuery(filter: Record<string, string>, totalPhysicalPartitions: number): HpkQueryRouteResult {
    let prefixLength = 0;
    for (const path of this.keyPaths) {
      if (filter[path] === undefined) break;
      prefixLength += 1;
    }
    if (prefixLength === 0) {
      return {
        strategy: 'fan-out',
        prefixLength: 0,
        partitionsContacted: totalPhysicalPartitions,
        matchedLogicalPartitions: this.partitions.size,
      };
    }
    const prefixParts = this.keyPaths.slice(0, prefixLength).map((p) => filter[p] ?? '');
    const prefixJoined = prefixParts.join('!');
    let matchedLogical = 0;
    const physicalHits = new Set<number>();
    for (const key of this.partitions.keys()) {
      const parts = key.split('!');
      if (parts.slice(0, prefixLength).join('!') === prefixJoined) {
        matchedLogical += 1;
        // Subpartitions sharing the leading level co-locate on the leading-level hash range.
        physicalHits.add(hashPartitionKey(parts[0] ?? '', totalPhysicalPartitions));
      }
    }
    if (prefixLength === this.keyPaths.length) {
      return {
        strategy: 'single-partition',
        prefixLength,
        partitionsContacted: 1,
        matchedLogicalPartitions: Math.max(1, matchedLogical),
      };
    }
    return {
      strategy: 'prefix-targeted',
      prefixLength,
      partitionsContacted: Math.max(1, physicalHits.size),
      matchedLogicalPartitions: matchedLogical,
    };
  }
}

function hashPartitionKey(key: string, buckets: number): number {
  const digest = sha256Bytes(key);
  return (digest[0] ?? 0) % buckets;
}
