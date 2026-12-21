import crypto from 'node:crypto';

export {
  LeastConnectionsBalancer,
  LeastResponseTimeP2CBalancer,
  RoundRobinBalancer,
  SmoothWeightedRoundRobinBalancer,
  type WeightedBackend,
} from './15-balancing-core.ts';

function hashUint32(input: string): number {
  return crypto.createHash('sha256').update(input).digest().readUInt32BE(0);
}

/**
 * Modulo IP Hash balancer (Nginx ip_hash style: /24 IPv4 prefix or full IP).
 */
export class IpHashBalancer {
  private readonly backends: readonly string[];
  private readonly maskIpv4Slash24: boolean;

  constructor(backends: readonly string[], maskIpv4Slash24 = true) {
    if (backends.length === 0) throw new Error('IpHashBalancer requires at least one backend');
    this.backends = [...backends];
    this.maskIpv4Slash24 = maskIpv4Slash24;
  }

  private normalizeIp(ip: string): string {
    if (!this.maskIpv4Slash24) return ip;
    const octets = ip.split('.');
    if (octets.length === 4) {
      return `${octets[0]}.${octets[1]}.${octets[2]}.0`;
    }
    return ip;
  }

  route(clientIp: string): string {
    const key = this.normalizeIp(clientIp);
    const idx = hashUint32(key) % this.backends.length;
    return this.backends[idx]!;
  }
}

interface RingEntry {
  point: number;
  backend: string;
}

/**
 * Karger Consistent Hash Ring with virtual nodes and binary-search lookup.
 */
export class ConsistentHashRing {
  private readonly vnodes: number;
  private readonly ring: RingEntry[] = [];

  constructor(backends: readonly string[], vnodes = 150) {
    if (backends.length === 0) throw new Error('ConsistentHashRing requires at least one backend');
    if (vnodes <= 0) throw new Error('vnodes must be positive');
    this.vnodes = vnodes;
    for (const backend of backends) {
      for (let v = 0; v < this.vnodes; v++) {
        this.ring.push({
          point: hashUint32(`${backend}#vnode-${v}`),
          backend,
        });
      }
    }
    this.ring.sort((a, b) => a.point - b.point);
  }

  route(key: string): string {
    const target = hashUint32(key);
    let lo = 0;
    let hi = this.ring.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >>> 1;
      if (this.ring[mid]!.point < target) {
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    const idx = lo < this.ring.length ? lo : 0;
    return this.ring[idx]!.backend;
  }
}
