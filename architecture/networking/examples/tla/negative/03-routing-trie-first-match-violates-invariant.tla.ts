// Seeded bug: lookup returns at the first matching route along the path instead of tracking the deepest match.
// Bounds: 4 fixed CIDR routes (/0, /8, /16, /24) added at most once each, 4 probe IPs, at most 5 actions total.
// Unmodeled: 128-bit IPv6 tries, route withdrawal/update, metrics beyond prefix length, and Patricia path compression.
// Implementation: architecture/networking/examples/lib/03-cidr-routing.ts (RoutingTrie, ipToNumber).
import { ipToNumber, RoutingTrie } from './mutants/03-cidr-routing-first-match.ts';

type Cidr = '0.0.0.0/0' | '10.0.0.0/8' | '10.20.0.0/16' | '10.20.30.0/24';
type ProbeIp = '8.8.8.8' | '10.5.1.1' | '10.20.1.100' | '10.20.30.45';

const GATEWAYS: Record<Cidr, string> = {
  '0.0.0.0/0': 'DefaultGateway',
  '10.0.0.0/8': 'CorporateBackbone',
  '10.20.0.0/16': 'BranchRouter',
  '10.20.30.0/24': 'ServerVLAN',
};

const trie = new RoutingTrie();
const added: Array<{ cidr: Cidr; gateway: string }> = [];
let lastProbeIp: ProbeIp | null = null;
let lastResult: { gateway: string; prefixLength: number } | null = null;
let routesAtProbe = 0;
let steps = 0;

function prefixOf(cidr: Cidr): number {
  return Number.parseInt(cidr.split('/')[1]!, 10);
}

function prefixMatches(ip: ProbeIp, cidr: Cidr): boolean {
  const p = prefixOf(cidr);
  const mask = p === 0 ? 0 : ~((1 << (32 - p)) - 1) >>> 0;
  const net = ipToNumber(cidr.split('/')[0]!);
  return (ipToNumber(ip) & mask) >>> 0 === (net & mask) >>> 0;
}

export const addRoute = (cidr: Cidr) => {
  if (steps >= 5) return;
  if (added.some((r) => r.cidr === cidr)) return;
  trie.addRoute(cidr, GATEWAYS[cidr]);
  added.push({ cidr, gateway: GATEWAYS[cidr] });
  steps += 1;
};

export const lookup = (ip: ProbeIp) => {
  if (steps >= 5) return;
  lastProbeIp = ip;
  lastResult = trie.lookup(ip);
  routesAtProbe = added.length;
  steps += 1;
};

// Invariant: [Module 03 §3](../../../modules/03-ip-addressing-and-routing.md#3-longest-prefix-match-lpm-via-radix--patricia-tries)
// A lookup returns the gateway of a matching installed route with the strictly longest matching prefix, or null when no installed route covers the probe.
export const longestPrefixMatchSelectsMostSpecificRoute = (): boolean => {
  if (lastProbeIp === null) return true;
  if (routesAtProbe !== added.length) return true;
  const matching = added.filter((r) => prefixMatches(lastProbeIp!, r.cidr));
  if (matching.length === 0) return lastResult === null;
  let bestLen = -1;
  for (const route of matching) {
    const len = prefixOf(route.cidr);
    if (len > bestLen) bestLen = len;
  }
  const best = matching.filter((r) => prefixOf(r.cidr) === bestLen);
  if (lastResult === null) return false;
  return lastResult.prefixLength === bestLen && best.some((r) => r.gateway === lastResult!.gateway);
};
