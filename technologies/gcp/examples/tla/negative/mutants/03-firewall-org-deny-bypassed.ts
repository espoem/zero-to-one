// Seeded-bug copy of FirewallEvaluationEngine from examples/lib/gcp-models.ts: VPC rules are evaluated before organization rules.
export type FirewallLevel = 'ORGANIZATION' | 'FOLDER' | 'VPC';
export type FirewallAction = 'ALLOW' | 'DENY';
export type FirewallDirection = 'INGRESS' | 'EGRESS';

export interface FirewallRule {
  name: string;
  priority: number; // 0 to 65535 (lower evaluates first)
  direction: FirewallDirection;
  action: FirewallAction;
  level: FirewallLevel;
  sourceRanges?: string[]; // e.g. ["10.0.0.0/8", "0.0.0.0/0"]
  destinationRanges?: string[];
  protocol: 'tcp' | 'udp' | 'icmp' | 'all';
  ports?: number[]; // e.g. [80, 443]
  targetTags?: string[];
  targetServiceAccounts?: string[];
  disabled?: boolean;
}

export interface NetworkPacket {
  direction: FirewallDirection;
  sourceIp: string;
  destinationIp: string;
  protocol: 'tcp' | 'udp' | 'icmp';
  port?: number;
  vmTags?: string[];
  vmServiceAccount?: string;
}

export interface FirewallEvaluationResult {
  action: FirewallAction;
  matchedRule: string;
  matchedPriority: number;
  matchedLevel: FirewallLevel;
  isDefaultRule: boolean;
}

export class FirewallEvaluationEngineBug {
  private rules: FirewallRule[] = [];

  public addRule(rule: FirewallRule): void {
    this.rules.push(rule);
  }

  private ipMatchesCidr(ip: string, cidr: string): boolean {
    if (cidr === '0.0.0.0/0' || cidr === ip) return true;
    const [range, bitsStr] = cidr.split('/');
    if (!range || !bitsStr) return false;
    const bits = parseInt(bitsStr, 10);
    const ipToNum = (addr: string) =>
      addr.split('.').reduce((acc, octet) => (acc << 8) + parseInt(octet, 10), 0) >>> 0;
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return (ipToNum(ip) & mask) === (ipToNum(range) & mask);
  }

  public evaluatePacket(packet: NetworkPacket): FirewallEvaluationResult {
    // Hierarchical rules evaluate before VPC rules when priorities conflict.
    // Within the same level or overall, lower priority numbers evaluate first (0 is highest precedence).
    const sorted = [...this.rules]
      .filter((r) => !r.disabled && r.direction === packet.direction)
      .sort((a, b) => {
        // Seeded bug: VPC rules outrank organization rules (level weights reversed).
        const levelWeight: Record<FirewallLevel, number> = {
          ORGANIZATION: 3,
          FOLDER: 2,
          VPC: 1,
        };
        if (levelWeight[a.level] !== levelWeight[b.level]) {
          return levelWeight[a.level] - levelWeight[b.level];
        }
        return a.priority - b.priority;
      });

    for (const rule of sorted) {
      // 1. Protocol match
      if (rule.protocol !== 'all' && rule.protocol !== packet.protocol) {
        continue;
      }

      // 2. Port match (for TCP/UDP)
      if (rule.ports && rule.ports.length > 0 && packet.port !== undefined) {
        if (!rule.ports.includes(packet.port)) {
          continue;
        }
      }

      // 3. IP range match
      if (packet.direction === 'INGRESS' && rule.sourceRanges && rule.sourceRanges.length > 0) {
        const matchesRange = rule.sourceRanges.some((cidr) =>
          this.ipMatchesCidr(packet.sourceIp, cidr),
        );
        if (!matchesRange) continue;
      }
      if (
        packet.direction === 'EGRESS' &&
        rule.destinationRanges &&
        rule.destinationRanges.length > 0
      ) {
        const matchesRange = rule.destinationRanges.some((cidr) =>
          this.ipMatchesCidr(packet.destinationIp, cidr),
        );
        if (!matchesRange) continue;
      }

      // 4. Target tag match
      if (rule.targetTags && rule.targetTags.length > 0) {
        const hasTag = rule.targetTags.some((tag) => packet.vmTags?.includes(tag));
        if (!hasTag) continue;
      }

      // 5. Target Service Account match
      if (rule.targetServiceAccounts && rule.targetServiceAccounts.length > 0) {
        const hasSa = rule.targetServiceAccounts.includes(packet.vmServiceAccount ?? '');
        if (!hasSa) continue;
      }

      // Rule matched
      return {
        action: rule.action,
        matchedRule: rule.name,
        matchedPriority: rule.priority,
        matchedLevel: rule.level,
        isDefaultRule: false,
      };
    }

    // Default Google Cloud firewall behavior (priority 65535)
    if (packet.direction === 'INGRESS') {
      return {
        action: 'DENY',
        matchedRule: 'default-implied-deny-ingress',
        matchedPriority: 65535,
        matchedLevel: 'VPC',
        isDefaultRule: true,
      };
    } else {
      return {
        action: 'ALLOW',
        matchedRule: 'default-implied-allow-egress',
        matchedPriority: 65535,
        matchedLevel: 'VPC',
        isDefaultRule: true,
      };
    }
  }
}
