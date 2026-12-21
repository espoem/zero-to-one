// Faithful copy of DockerFirewallEvaluator from technologies/containers/examples/ts/lib/containers-model.ts
// with one seeded bug: published-port DNAT acceptance is evaluated before DOCKER-USER rules.

export interface FirewallPacket {
  srcIp: string;
  dstIp: string;
  dstPort: number;
  inInterface: string;
}

export type FirewallDecision = 'ACCEPT' | 'DROP';

export class DockerFirewallEvaluator {
  public dockerUserRules: ((packet: FirewallPacket) => FirewallDecision | null)[] = [];
  public ufwDefaultPolicy: FirewallDecision = 'DROP';

  public addDockerUserRule(rule: (packet: FirewallPacket) => FirewallDecision | null): void {
    this.dockerUserRules.push(rule);
  }

  public evaluateInboundPacket(
    packet: FirewallPacket,
    publishedPort: number,
  ): {
    decision: FirewallDecision;
    bypassedUfw: boolean;
    handledByDockerUser: boolean;
  } {
    // Seeded bug: published-port DNAT acceptance is checked before DOCKER-USER rules.
    if (packet.dstPort === publishedPort) {
      return {
        decision: 'ACCEPT',
        bypassedUfw: this.ufwDefaultPolicy === 'DROP',
        handledByDockerUser: false,
      };
    }

    for (const rule of this.dockerUserRules) {
      const res = rule(packet);
      if (res !== null) {
        return { decision: res, bypassedUfw: false, handledByDockerUser: true };
      }
    }

    // Normal host packet subject to UFW
    return { decision: this.ufwDefaultPolicy, bypassedUfw: false, handledByDockerUser: false };
  }
}

export interface RootlessNetworkDriver {
  name: 'pasta' | 'slirp4netns';
  supportsIpv6: boolean;
  preservesSourceIp: boolean;
  isRemovedInPodman6: boolean;
}

export function getRootlessNetworkDriver(name: 'pasta' | 'slirp4netns'): RootlessNetworkDriver {
  if (name === 'slirp4netns') {
    return {
      name: 'slirp4netns',
      supportsIpv6: true,
      preservesSourceIp: false, // slirp4netns uses NAT, obliterating source IP!
      isRemovedInPodman6: true, // Gotcha: slirp4netns was removed in Podman 6.0
    };
  }
  return {
    name: 'pasta',
    supportsIpv6: true,
    preservesSourceIp: true, // pasta preserves original source IP!
    isRemovedInPodman6: false,
  };
}
