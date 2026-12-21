import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  computeIPv4Checksum,
  parseIPv4Header,
  parsePcapGlobalHeader,
} from './lib/01-pcap-parser.ts';

describe('Module 01: Pcap Binary Parsing & Packet Dissection', () => {
  it('parses a valid libpcap global header', () => {
    const pcapHeader = Buffer.alloc(24);
    pcapHeader.writeUInt32BE(0xa1b2c3d4, 0); // Magic (Big-endian)
    pcapHeader.writeUInt16BE(2, 4); // Major
    pcapHeader.writeUInt16BE(4, 6); // Minor
    pcapHeader.writeInt32BE(0, 8); // ThisZone
    pcapHeader.writeUInt32BE(0, 12); // SigFigs
    pcapHeader.writeUInt32BE(65535, 16); // SnapLen
    pcapHeader.writeUInt32BE(1, 20); // LinkType (Ethernet)

    const parsed = parsePcapGlobalHeader(pcapHeader);
    assert.equal(parsed.magicNumber, 0xa1b2c3d4);
    assert.equal(parsed.versionMajor, 2);
    assert.equal(parsed.versionMinor, 4);
    assert.equal(parsed.snapLen, 65535);
    assert.equal(parsed.network, 1);
  });

  it('correctly constructs and verifies an IPv4 packet with checksum', () => {
    const ipBuf = Buffer.alloc(20);
    ipBuf[0] = 0x45; // Version 4, IHL 5 (20 bytes)
    ipBuf[1] = 0x00; // DSCP 0, ECN 0
    ipBuf.writeUInt16BE(40, 2); // Total length (20 IP + 20 TCP)
    ipBuf.writeUInt16BE(0x1234, 4); // ID
    ipBuf.writeUInt16BE(0x4000, 6); // Flags: DF=1, Offset=0
    ipBuf[8] = 64; // TTL = 64
    ipBuf[9] = 6; // Protocol = TCP
    ipBuf.write(
      '192.168.1.100'
        .split('.')
        .map(Number)
        .map((b) => String.fromCharCode(b))
        .join(''),
      12,
      'binary',
    );
    ipBuf.write(
      '203.0.113.5'
        .split('.')
        .map(Number)
        .map((b) => String.fromCharCode(b))
        .join(''),
      16,
      'binary',
    );

    const expectedChecksum = computeIPv4Checksum(ipBuf, 20);
    ipBuf.writeUInt16BE(expectedChecksum, 10);

    const { header } = parseIPv4Header(ipBuf);
    assert.equal(header.version, 4);
    assert.equal(header.ihl, 20);
    assert.equal(header.ttl, 64);
    assert.equal(header.protocol, 6);
    assert.equal(header.flags.df, true);
    assert.equal(header.srcIp, '192.168.1.100');
    assert.equal(header.destIp, '203.0.113.5');
    assert.equal(header.isValidChecksum, true);
  });

  it('property test: IPv4 checksum calculation satisfies one-complement property', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 254 }),
        fc.integer({ min: 1, max: 254 }),
        fc.integer({ min: 1, max: 255 }),
        (srcByte, dstByte, id) => {
          const buf = Buffer.alloc(20);
          buf[0] = 0x45;
          buf.writeUInt16BE(20, 2);
          buf.writeUInt16BE(id, 4);
          buf[8] = 64;
          buf[9] = 17; // UDP
          buf[12] = 10;
          buf[13] = 0;
          buf[14] = 0;
          buf[15] = srcByte;
          buf[16] = 10;
          buf[17] = 0;
          buf[18] = 1;
          buf[19] = dstByte;

          const checksum = computeIPv4Checksum(buf, 20);
          buf.writeUInt16BE(checksum, 10);

          const { header } = parseIPv4Header(buf);
          assert.equal(header.isValidChecksum, true);
        },
      ),
    );
  });
});
