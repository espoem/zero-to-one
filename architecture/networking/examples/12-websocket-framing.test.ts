import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  computeWebSocketAcceptKey,
  encodeWebSocketFrame,
  maskWebSocketPayload,
  parseWebSocketFrame,
} from './lib/12-websocket-frame.ts';

describe('Module 12: Real-Time Protocols: WebSocket Handshake & Framing (RFC 6455)', () => {
  it('correctly calculates the Sec-WebSocket-Accept key per RFC 6455 spec example', () => {
    // Example from RFC 6455 §4.2.2:
    // Key: "dGhlIHNhbXBsZSBub25jZQ==" -> Accept: "s3pPLMBiTxaQ9kYGzzhZRbK+xOo="
    const clientKey = 'dGhlIHNhbXBsZSBub25jZQ==';
    const accept = computeWebSocketAcceptKey(clientKey);
    assert.equal(accept, 's3pPLMBiTxaQ9kYGzzhZRbK+xOo=');
  });

  it('encodes and decodes masked text frame from client', () => {
    const message = 'Hello Zero-to-One WebSockets!';
    const encoded = encodeWebSocketFrame({
      fin: true,
      opcode: 0x01, // Text frame
      masked: true, // Mandatory for client
      payload: Buffer.from(message, 'utf-8'),
    });

    const parsed = parseWebSocketFrame(encoded);
    assert.equal(parsed.fin, true);
    assert.equal(parsed.opcode, 1);
    assert.equal(parsed.masked, true);
    assert.equal(parsed.payload.toString('utf-8'), message);
  });

  it('property test: XOR masking is an involution (masking twice yields original bytes)', () => {
    fc.assert(
      fc.property(
        fc.uint8Array({ minLength: 0, maxLength: 500 }),
        fc.uint8Array({ minLength: 4, maxLength: 4 }),
        (dataArr, maskArr) => {
          const data = Buffer.from(dataArr);
          const mask = Buffer.from(maskArr);
          const masked = maskWebSocketPayload(data, mask);
          const unmasked = maskWebSocketPayload(masked, mask);
          assert.deepEqual(unmasked, data);
        },
      ),
    );
  });
});
