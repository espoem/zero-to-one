export const SLOTS = 16_384;

/** CRC-16/XMODEM: polynomial 0x1021, start value 0. */
export function crc16(bytes: Uint8Array): number {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : crc << 1;
    }
  }
  return crc;
}

/** The part of the key that decides about the slot: the first `{…}` if it is not empty. */
export function hashTag(key: string): string {
  const open = key.indexOf('{');
  const close = key.indexOf('}', open + 1);
  return open !== -1 && close > open + 1 ? key.slice(open + 1, close) : key;
}

export const keySlot = (key: string): number =>
  crc16(new TextEncoder().encode(hashTag(key))) % SLOTS;
