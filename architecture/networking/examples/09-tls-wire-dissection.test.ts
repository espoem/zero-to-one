import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseTLSClientHello, parseTLSRecordHeader } from './lib/09-tls-wire.ts';

describe('Module 09: TLS 1.3 Wire Record & ClientHello Dissection', () => {
  it('parses a synthetic TLS 1.3 ClientHello record and extracts SNI and version', () => {
    // Construct dummy TLS ClientHello
    const sniBytes = Buffer.from('api.zero-to-one.internal', 'ascii');
    const sniExtData = Buffer.concat([
      Buffer.from([0x00, sniBytes.length + 3]), // Server Name list length
      Buffer.from([0x00]), // Name type = host_name
      Buffer.from([0x00, sniBytes.length]), // Name length
      sniBytes,
    ]);

    const suppVersionsData = Buffer.from([
      0x02, // List length (2 bytes)
      0x03,
      0x04, // TLS 1.3 (0x0304)
    ]);

    const extensionsPayload = Buffer.concat([
      // SNI extension: Type 0x0000, Length, Data
      Buffer.from([0x00, 0x00, 0x00, sniExtData.length]),
      sniExtData,
      // supported_versions: Type 0x002b, Length, Data
      Buffer.from([0x00, 0x2b, 0x00, suppVersionsData.length]),
      suppVersionsData,
    ]);

    const clientHelloBody = Buffer.concat([
      Buffer.from([0x03, 0x03]), // Legacy client version 0x0303
      Buffer.alloc(32, 0xaa), // 32-byte Client Random
      Buffer.from([0x00]), // Session ID len 0
      Buffer.from([0x00, 0x02, 0x13, 0x01]), // Cipher suites: TLS_AES_128_GCM_SHA256 (0x1301)
      Buffer.from([0x01, 0x00]), // Compression methods: 1, null
      Buffer.from([0x00, extensionsPayload.length]),
      extensionsPayload,
    ]);

    // Handshake header: Type 1 (ClientHello), Length (3 bytes)
    const handshakeHeader = Buffer.alloc(4);
    handshakeHeader[0] = 0x01;
    handshakeHeader[1] = (clientHelloBody.length >> 16) & 0xff;
    handshakeHeader[2] = (clientHelloBody.length >> 8) & 0xff;
    handshakeHeader[3] = clientHelloBody.length & 0xff;

    const fullHandshake = Buffer.concat([handshakeHeader, clientHelloBody]);

    // TLS Record Header: 0x16 (Handshake), 0x0303 (TLS 1.2 legacy wire), Length (2 bytes)
    const recordHeader = Buffer.alloc(5);
    recordHeader[0] = 0x16;
    recordHeader.writeUInt16BE(0x0303, 1);
    recordHeader.writeUInt16BE(fullHandshake.length, 3);

    const fullRecord = Buffer.concat([recordHeader, fullHandshake]);

    const { header, payload } = parseTLSRecordHeader(fullRecord);
    assert.equal(header.contentType, 22);
    assert.equal(header.version, 0x0303);

    const parsedClientHello = parseTLSClientHello(payload);
    assert.equal(parsedClientHello.sni, 'api.zero-to-one.internal');
    assert.equal(parsedClientHello.isTLS13, true);
    assert.equal(parsedClientHello.cipherSuites.includes(0x1301), true);
  });
});
