import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { decodeQuicVarInt, encodeQuicVarInt } from './lib/11-quic-varint.ts';

describe('Module 11: QUIC Transport Variable-Length Integers (RFC 9000)', () => {
  it('correctly encodes boundary values across all 4 prefix tiers', () => {
    // Tier 1: 1 byte (0 to 63)
    const b1 = encodeQuicVarInt(25);
    assert.equal(b1.length, 1);
    assert.equal(decodeQuicVarInt(b1, 0).value, 25n);

    // Tier 2: 2 bytes (64 to 16,383)
    const b2 = encodeQuicVarInt(494);
    assert.equal(b2.length, 2);
    assert.equal(decodeQuicVarInt(b2, 0).value, 494n);

    // Tier 3: 4 bytes (16,384 to 1,073,741,823)
    const b3 = encodeQuicVarInt(15293);
    assert.equal(b3.length, 2); // 15293 fits in 2 bytes
    const b4 = encodeQuicVarInt(200_000);
    assert.equal(b4.length, 4);
    assert.equal(decodeQuicVarInt(b4, 0).value, 200_000n);

    // Tier 4: 8 bytes
    const b5 = encodeQuicVarInt(5_000_000_000n);
    assert.equal(b5.length, 8);
    assert.equal(decodeQuicVarInt(b5, 0).value, 5_000_000_000n);
  });

  it('property test: lossless round-trip encoding/decoding for arbitrary integers', () => {
    fc.assert(
      fc.property(fc.bigInt({ min: 0n, max: 1_000_000_000_000n }), (val) => {
        const encoded = encodeQuicVarInt(val);
        const { value: decoded, bytesRead } = decodeQuicVarInt(encoded, 0);
        assert.equal(decoded, val);
        assert.equal(bytesRead, encoded.length);
      }),
    );
  });
});
