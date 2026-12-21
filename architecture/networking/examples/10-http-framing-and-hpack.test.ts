import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  encodeHTTP2FrameHeader,
  HpackDynamicTable,
  parseChunkedBody,
  parseHTTP2FrameHeader,
} from './lib/10-http-framing.ts';

describe('Module 10: HTTP/1.1 Chunked Framing & HTTP/2 Binary Frames / HPACK', () => {
  it('correctly parses an HTTP/1.1 Chunked Transfer Encoding payload', () => {
    const rawChunks = Buffer.from(
      '7\r\n' + 'Mozilla\r\n' + '9\r\n' + 'Developer\r\n' + '0\r\n\r\n',
    );

    const assembled = parseChunkedBody(rawChunks);
    assert.equal(assembled.toString('ascii'), 'MozillaDeveloper');
  });

  it('encodes and decodes an HTTP/2 9-byte frame header', () => {
    // Type 0x01 (HEADERS), Flags 0x05 (END_STREAM | END_HEADERS), Stream ID 3
    const encoded = encodeHTTP2FrameHeader(256, 0x01, 0x05, 3);
    assert.equal(encoded.length, 9);

    const parsed = parseHTTP2FrameHeader(encoded);
    assert.equal(parsed.length, 256);
    assert.equal(parsed.type, 0x01);
    assert.equal(parsed.flags, 0x05);
    assert.equal(parsed.streamId, 3);
  });

  it('manages HPACK static lookups and dynamic table FIFO sliding-window insertion', () => {
    const dynamicTable = new HpackDynamicTable(256); // 256 bytes buffer

    // Static lookup
    const methodGet = dynamicTable.get(2);
    assert.deepEqual(methodGet, [':method', 'GET']);

    const status200 = dynamicTable.get(8);
    assert.deepEqual(status200, [':status', '200']);

    // Dynamic insert
    dynamicTable.insert('x-custom-tenant', 'tenant-12345');
    // First dynamic entry is accessed at index 62
    assert.deepEqual(dynamicTable.get(62), ['x-custom-tenant', 'tenant-12345']);
  });
});
