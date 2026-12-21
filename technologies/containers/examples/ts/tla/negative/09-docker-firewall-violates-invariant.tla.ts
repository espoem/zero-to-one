// Seeded-bug spec: published-port DNAT acceptance is evaluated before DOCKER-USER rules, so dockerFirewallPrecedenceHolds must fail (exit 12).
// Bounds: rule in {none, drop}, port in {published, other}; at most 2 evaluations per run.
// Unmodeled: conntrack established flows, SNAT MASQUERADE egress, IPv6 rules, hairpin mode, and nftables backend translation.
// Implementation: technologies/containers/examples/ts/lib/containers-model.ts (DockerFirewallEvaluator).
import { DockerFirewallEvaluator, type FirewallPacket } from './mutants/docker-firewall-bug.ts';

type Rule = 'none' | 'drop';
type Port = 'published' | 'other';

let lastRule: 'none' | Rule = 'none';
let lastPort: 'none' | Port = 'none';
let decision: 'unset' | 'ACCEPT' | 'DROP' | 'other' = 'unset';
let handledByDockerUser: 'unset' | 'yes' | 'no' = 'unset';
let bypassedUfw: 'unset' | 'yes' | 'no' = 'unset';
let steps: 0 | 1 | 2 = 0;

export const evaluatePublishedPort = (rule: Rule, port: Port) => {
  if (steps >= 2) return;
  const firewall = new DockerFirewallEvaluator();
  firewall.ufwDefaultPolicy = 'DROP';
  if (rule === 'drop') {
    firewall.addDockerUserRule((packet) => (packet.dstPort === 5432 ? 'DROP' : null));
  }
  const packet: FirewallPacket = {
    srcIp: '198.51.100.23',
    dstIp: '203.0.113.10',
    dstPort: port === 'published' ? 5432 : 8080,
    inInterface: 'eth0',
  };
  const result = firewall.evaluateInboundPacket(packet, 5432);
  lastRule = rule;
  lastPort = port;
  decision =
    result.decision === 'ACCEPT' ? 'ACCEPT' : result.decision === 'DROP' ? 'DROP' : 'other';
  handledByDockerUser = result.handledByDockerUser ? 'yes' : 'no';
  bypassedUfw = result.bypassedUfw ? 'yes' : 'no';
  steps = (steps + 1) as 0 | 1 | 2;
};

// Invariant: [Module 09 §4](../../../../modules/09-container-networking.md#4-the-host-firewall-collision-ufw-bypass-and-the-docker-user-chain)
// DOCKER-USER drop rules win for published ports, unhandled published ports bypass a DROP default UFW policy, and non-published ports stay with UFW.
export const dockerFirewallPrecedenceHolds = (): boolean => {
  if (lastRule === 'drop' && lastPort === 'published') {
    return decision === 'DROP' && handledByDockerUser === 'yes';
  }
  if (lastRule === 'none' && lastPort === 'published') {
    return decision === 'ACCEPT' && bypassedUfw === 'yes' && handledByDockerUser === 'no';
  }
  if (lastPort === 'other') {
    return decision === 'DROP' && handledByDockerUser === 'no' && bypassedUfw === 'no';
  }
  return true;
};
