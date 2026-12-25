import { crc32 } from 'node:zlib';

const M = 0x5bd1e995;

/** MurmurHash2 with the seed and byte order that the Java client uses. Returns a signed int32. */
export function murmur2(data: Uint8Array): number {
  let hash = 0x9747b28c ^ data.length;
  const blocks = data.length >> 2;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);

  for (let i = 0; i < blocks; i += 1) {
    let k = Math.imul(view.getInt32(i * 4, true), M);
    k = Math.imul(k ^ (k >>> 24), M);
    hash = Math.imul(hash, M) ^ k;
  }

  const tail = blocks * 4;
  const remaining = data.length - tail;
  if (remaining === 3) hash ^= data[tail + 2]! << 16;
  if (remaining >= 2) hash ^= data[tail + 1]! << 8;
  if (remaining >= 1) hash = Math.imul(hash ^ data[tail]!, M);

  hash = Math.imul(hash ^ (hash >>> 13), M);
  return hash ^ (hash >>> 15);
}

/** Java client: clears the sign bit, then takes the remainder. */
export function murmur2Partition(key: Uint8Array, partitions: number): number {
  return (murmur2(key) & 0x7fffffff) % partitions;
}

/** Default of `@platformatic/kafka`: reads the same hash as unsigned. */
export function unsignedMurmur2Partition(key: Uint8Array, partitions: number): number {
  return (murmur2(key) >>> 0) % partitions;
}

/** Default of librdkafka (`consistent_random`) for a non-empty key. */
export function crc32Partition(key: Uint8Array, partitions: number): number {
  return crc32(key) % partitions;
}
