export interface VlanTag {
  tpid: number;
  pcp: number;
  dei: number;
  vid: number;
}

export interface ArpPacket {
  hardwareType: number;
  protocolType: number;
  hardwareSize: number;
  protocolSize: number;
  opcode: number; // 1 = Request, 2 = Reply
  senderMac: string;
  senderIp: string;
  targetMac: string;
  targetIp: string;
}

function macToString(buf: Buffer, offset: number): string {
  return Array.from(buf.subarray(offset, offset + 6))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join(':');
}

function ipToString(buf: Buffer, offset: number): string {
  return `${buf[offset]}.${buf[offset + 1]}.${buf[offset + 2]}.${buf[offset + 3]}`;
}

export function parseVlanTag(
  buf: Buffer,
  offset: number,
): { vlan: VlanTag; nextEtherType: number } {
  const tpid = buf.readUInt16BE(offset);
  if (tpid !== 0x8100) {
    throw new Error(`Invalid 802.1Q TPID: 0x${tpid.toString(16)}`);
  }
  const tci = buf.readUInt16BE(offset + 2);
  const pcp = (tci >> 13) & 0x07;
  const dei = (tci >> 12) & 0x01;
  const vid = tci & 0x0fff;
  const nextEtherType = buf.readUInt16BE(offset + 4);
  return {
    vlan: { tpid, pcp, dei, vid },
    nextEtherType,
  };
}

export function parseArpPacket(buf: Buffer): ArpPacket {
  if (buf.length < 28) throw new Error('Buffer too small for ARP packet');
  const hardwareType = buf.readUInt16BE(0);
  const protocolType = buf.readUInt16BE(2);
  const hardwareSize = buf[4]!;
  const protocolSize = buf[5]!;
  const opcode = buf.readUInt16BE(6);
  const senderMac = macToString(buf, 8);
  const senderIp = ipToString(buf, 14);
  const targetMac = macToString(buf, 18);
  const targetIp = ipToString(buf, 24);

  return {
    hardwareType,
    protocolType,
    hardwareSize,
    protocolSize,
    opcode,
    senderMac,
    senderIp,
    targetMac,
    targetIp,
  };
}

export class ArpCache {
  private cache = new Map<string, { mac: string; timestamp: number }>();
  private ttlMs: number;

  constructor(ttlMs = 300_000) {
    this.ttlMs = ttlMs;
  }

  processArpPacket(packet: ArpPacket, now = Date.now()): void {
    // ARP snooping / learning: learn sender MAC for sender IP
    this.cache.set(packet.senderIp, {
      mac: packet.senderMac,
      timestamp: now,
    });
  }

  lookup(ip: string, now = Date.now()): string | null {
    const entry = this.cache.get(ip);
    if (!entry) return null;
    if (now - entry.timestamp >= this.ttlMs) {
      this.cache.delete(ip);
      return null;
    }
    return entry.mac;
  }

  size(): number {
    return this.cache.size;
  }
}
