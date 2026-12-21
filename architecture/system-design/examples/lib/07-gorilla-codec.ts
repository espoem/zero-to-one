// Extracted Gorilla TSDB codecs from 07-slo-burn-rates-and-health.test.ts.
export function encodeDoubleDeltaBits(timestamps: number[]): {
  totalBits: number;
  zeroDeltaCount: number;
} {
  let totalBits = 0;
  let zeroDeltaCount = 0;
  for (let i = 2; i < timestamps.length; i += 1) {
    const prevDelta = timestamps[i - 1]! - timestamps[i - 2]!;
    const curDelta = timestamps[i]! - timestamps[i - 1]!;
    const d = curDelta - prevDelta;
    if (d === 0) {
      totalBits += 1; // single '0' bit
      zeroDeltaCount += 1;
    } else if (d >= -63 && d <= 64) {
      totalBits += 2 + 7; // '10' + 7 bits
    } else if (d >= -255 && d <= 256) {
      totalBits += 3 + 9; // '110' + 9 bits
    } else if (d >= -2047 && d <= 2048) {
      totalBits += 4 + 12; // '1110' + 12 bits
    } else {
      totalBits += 4 + 32; // '1111' + 32 bits
    }
  }
  return { totalBits, zeroDeltaCount };
}

export function xorFloatBitLength(v1: number, v2: number): number {
  const buf = new ArrayBuffer(16);
  const floats = new Float64Array(buf);
  const ints = new BigUint64Array(buf);
  floats[0] = v1;
  floats[1] = v2;
  const xor = ints[0]! ^ ints[1]!;
  if (xor === 0n) {
    return 1; // single '0' bit for unchanged value
  }
  const bitString = xor.toString(2).padStart(64, '0');
  const rawLeading = bitString.indexOf('1');
  const leading = Math.min(rawLeading, 31); // Gorilla 5-bit leading-zero field
  const trailing = 63 - bitString.lastIndexOf('1');
  const meaningfulBits = 64 - leading - trailing;
  return 2 + 5 + 6 + meaningfulBits;
}
