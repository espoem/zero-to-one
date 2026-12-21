export interface DNSHeader {
  id: number;
  qr: boolean; // 0 = Query, 1 = Response
  opcode: number;
  aa: boolean; // Authoritative Answer
  tc: boolean; // Truncation
  rd: boolean; // Recursion Desired
  ra: boolean; // Recursion Available
  rcode: number; // 0=NOERROR, 3=NXDOMAIN, etc.
  qdCount: number;
  anCount: number;
  nsCount: number;
  arCount: number;
}

export function parseDNSHeader(buf: Buffer): DNSHeader {
  if (buf.length < 12) throw new Error('Buffer too small for DNS header');
  const id = buf.readUInt16BE(0);
  const flags = buf.readUInt16BE(2);
  const qdCount = buf.readUInt16BE(4);
  const anCount = buf.readUInt16BE(6);
  const nsCount = buf.readUInt16BE(8);
  const arCount = buf.readUInt16BE(10);

  const qr = (flags & 0x8000) !== 0;
  const opcode = (flags >> 11) & 0x0f;
  const aa = (flags & 0x0400) !== 0;
  const tc = (flags & 0x0200) !== 0;
  const rd = (flags & 0x0100) !== 0;
  const ra = (flags & 0x0080) !== 0;
  const rcode = flags & 0x000f;

  return { id, qr, opcode, aa, tc, rd, ra, rcode, qdCount, anCount, nsCount, arCount };
}

export function encodeQName(domain: string): Buffer {
  const parts = domain.split('.');
  const buffers: Buffer[] = [];
  for (const part of parts) {
    if (part.length === 0) continue;
    const lenBuf = Buffer.from([part.length]);
    const strBuf = Buffer.from(part, 'ascii');
    buffers.push(lenBuf, strBuf);
  }
  buffers.push(Buffer.from([0x00])); // Terminal zero
  return Buffer.concat(buffers);
}

export function decodeQName(buf: Buffer, offset: number): { name: string; nextOffset: number } {
  const labels: string[] = [];
  let curr = offset;
  let jumped = false;
  let nextOffset = 0;

  while (curr < buf.length) {
    const len = buf[curr]!;
    if (len === 0) {
      if (!jumped) nextOffset = curr + 1;
      break;
    }

    // Check pointer compression (0xC0 = 11000000)
    if ((len & 0xc0) === 0xc0) {
      const pointerOffset = buf.readUInt16BE(curr) & 0x3fff;
      if (!jumped) nextOffset = curr + 2;
      jumped = true;
      curr = pointerOffset;
      continue;
    }

    curr++;
    labels.push(buf.subarray(curr, curr + len).toString('ascii'));
    curr += len;
  }

  return {
    name: labels.join('.'),
    nextOffset: jumped ? nextOffset : curr + 1,
  };
}
