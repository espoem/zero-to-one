export class CidrBlock {
  public readonly cidr: string;
  public readonly baseIp: number;
  public readonly prefixLen: number;
  public readonly size: number;

  constructor(cidr: string) {
    this.cidr = cidr;
    const parts = cidr.trim().split('/');
    if (parts.length !== 2) throw new Error(`Invalid CIDR format: ${cidr}`);
    const ipStr = parts[0]!;
    const prefix = parseInt(parts[1]!, 10);
    if (isNaN(prefix) || prefix < 0 || prefix > 32) {
      throw new Error(`Invalid prefix length: ${prefix}`);
    }
    this.prefixLen = prefix;
    this.baseIp = CidrBlock.ipToNumber(ipStr);
    this.size = 2 ** (32 - prefix);
    const mask = prefix === 0 ? 0 : (~0 << (32 - prefix)) >>> 0;
    this.baseIp = (this.baseIp & mask) >>> 0;
  }

  public static ipToNumber(ip: string): number {
    const octets = ip.split('.').map((o) => parseInt(o, 10));
    if (octets.length !== 4 || octets.some((o) => isNaN(o) || o < 0 || o > 255)) {
      throw new Error(`Invalid IPv4 address: ${ip}`);
    }
    return ((octets[0]! << 24) | (octets[1]! << 16) | (octets[2]! << 8) | octets[3]!) >>> 0;
  }

  public static numberToIp(num: number): string {
    return [(num >>> 24) & 255, (num >>> 16) & 255, (num >>> 8) & 255, num & 255].join('.');
  }

  public overlaps(other: CidrBlock): boolean {
    const startA = this.baseIp;
    const endA = startA + this.size - 1;
    const startB = other.baseIp;
    const endB = startB + other.size - 1;
    return !(endA < startB || startA > endB);
  }

  public split(newPrefixLen: number): CidrBlock[] {
    if (newPrefixLen <= this.prefixLen || newPrefixLen > 32) {
      throw new Error(`New prefix ${newPrefixLen} must be greater than current ${this.prefixLen}`);
    }
    const count = 2 ** (newPrefixLen - this.prefixLen);
    const subSize = 2 ** (32 - newPrefixLen);
    const result: CidrBlock[] = [];
    for (let i = 0; i < count; i++) {
      const subBase = (this.baseIp + (i % 2) * subSize) >>> 0;
      result.push(new CidrBlock(`${CidrBlock.numberToIp(subBase)}/${newPrefixLen}`));
    }
    return result;
  }
}
