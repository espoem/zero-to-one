// Seeded-bug negative spec (expected exit 12).
// Bounds: fixed priority-ordered rule set (Org deny tcp:22 priority 100, Folder allow VPN priority 500, VPC allow web/backend priority 1000); optional VPC allow-SSH rules at priority 500 or 1000; ingress packets from PUBLIC or VPN to WEB or DB on port 22 or 443; one egress packet; at most 5 steps. Unmodeled: goto_next delegation semantics, protocol ICMP/UDP, CIDR prefix-length variation beyond two literal ranges, and IPv6.
// Implementation: technologies/gcp/examples/lib/gcp-models.ts (FirewallEvaluationEngine).
import { FirewallEvaluationEngineBug as FirewallEvaluationEngine } from './mutants/03-firewall-org-deny-bypassed.ts';

const engine = new FirewallEvaluationEngine();
engine.addRule({
  name: 'org-deny-public-ssh',
  priority: 100,
  direction: 'INGRESS',
  action: 'DENY',
  level: 'ORGANIZATION',
  sourceRanges: ['0.0.0.0/0'],
  protocol: 'tcp',
  ports: [22],
});
engine.addRule({
  name: 'folder-allow-corp-vpn',
  priority: 500,
  direction: 'INGRESS',
  action: 'ALLOW',
  level: 'FOLDER',
  sourceRanges: ['10.100.0.0/16'],
  protocol: 'tcp',
  ports: [22, 443, 80],
});
engine.addRule({
  name: 'vpc-allow-web-tagged',
  priority: 1000,
  direction: 'INGRESS',
  action: 'ALLOW',
  level: 'VPC',
  sourceRanges: ['0.0.0.0/0'],
  protocol: 'tcp',
  ports: [80, 443],
  targetTags: ['web-server'],
});
engine.addRule({
  name: 'vpc-allow-backend-sa',
  priority: 1000,
  direction: 'INGRESS',
  action: 'ALLOW',
  level: 'VPC',
  sourceRanges: ['10.0.0.0/8'],
  protocol: 'tcp',
  ports: [8080],
  targetServiceAccounts: ['orders-sa@prod.iam.gserviceaccount.com'],
});

let lastEvaluated = false;
let lastDirection: 'NONE' | 'INGRESS' | 'EGRESS' = 'NONE';
let lastSource: 'NONE' | 'PUBLIC' | 'VPN' = 'NONE';
let lastPort = 0;
let lastAction: 'NONE' | 'ALLOW' | 'DENY' = 'NONE';
let lastRule = 'NONE';
let lastPriority = 0;
let lastLevel: 'NONE' | 'ORGANIZATION' | 'FOLDER' | 'VPC' = 'NONE';
let lastIsDefault = false;
let steps = 0;

export const addVpcAllowSsh = (priority: 500 | 1000): void => {
  if (steps >= 5) return;
  engine.addRule({
    name: `vpc-allow-ssh-${priority}`,
    priority,
    direction: 'INGRESS',
    action: 'ALLOW',
    level: 'VPC',
    sourceRanges: ['0.0.0.0/0'],
    protocol: 'tcp',
    ports: [22],
  });
  steps += 1;
};

export const evaluateIngress = (
  source: 'PUBLIC' | 'VPN',
  port: 22 | 443,
  targetTag: 'WEB' | 'DB',
): void => {
  if (steps >= 5) return;
  const result = engine.evaluatePacket({
    direction: 'INGRESS',
    sourceIp: source === 'PUBLIC' ? '198.51.100.25' : '10.100.1.10',
    destinationIp: '10.0.1.5',
    protocol: 'tcp',
    port,
    vmTags: targetTag === 'WEB' ? ['web-server'] : ['db-node'],
  });
  lastEvaluated = true;
  lastDirection = 'INGRESS';
  lastSource = source;
  lastPort = port;
  lastAction = result.action;
  lastRule = result.matchedRule;
  lastPriority = result.matchedPriority;
  lastLevel = result.matchedLevel;
  lastIsDefault = result.isDefaultRule;
  steps += 1;
};

export const evaluateEgress = (): void => {
  if (steps >= 5) return;
  const result = engine.evaluatePacket({
    direction: 'EGRESS',
    sourceIp: '10.0.1.5',
    destinationIp: '93.184.216.34',
    protocol: 'tcp',
    port: 443,
  });
  lastEvaluated = true;
  lastDirection = 'EGRESS';
  lastSource = 'NONE';
  lastPort = 443;
  lastAction = result.action;
  lastRule = result.matchedRule;
  lastPriority = result.matchedPriority;
  lastLevel = result.matchedLevel;
  lastIsDefault = result.isDefaultRule;
  steps += 1;
};

// Invariant: [Module 03 §2](../../../modules/03-vpc-networking-firewalls-and-hybrid-connectivity.md#2-hierarchical-firewall-policies-vs-vpc-firewall-rules) — Organization-level priority 100 Deny for public SSH preempts any VPC Allow rule at priority 500 or 1000.
export const publicSshDeniedAtOrg = (): boolean => {
  if (!lastEvaluated || lastDirection !== 'INGRESS' || lastSource !== 'PUBLIC' || lastPort !== 22) {
    return true;
  }
  return (
    lastAction === 'DENY' &&
    lastRule === 'org-deny-public-ssh' &&
    lastPriority === 100 &&
    lastLevel === 'ORGANIZATION' &&
    lastIsDefault === false
  );
};

// Invariant: [Module 03 §2](../../../modules/03-vpc-networking-firewalls-and-hybrid-connectivity.md#2-hierarchical-firewall-policies-vs-vpc-firewall-rules) — with no custom egress rule, the implied egress rule at priority 65535 allows outbound traffic.
export const defaultEgressAllowed = (): boolean => {
  if (!lastEvaluated || lastDirection !== 'EGRESS') return true;
  return (
    lastAction === 'ALLOW' &&
    lastRule === 'default-implied-allow-egress' &&
    lastPriority === 65535 &&
    lastIsDefault === true
  );
};
