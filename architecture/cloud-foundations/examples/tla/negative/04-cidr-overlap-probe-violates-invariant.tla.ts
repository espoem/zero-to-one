// Seeded-bug negative spec: overlaps() checks base-IP equality instead of interval containment (expected exit 12).
// Bounds: one /24 parent split into prefix 25 or 26 (2 or 4 children); three overlap probes
// (identical /16, contained /18, disjoint /16); at most one split and one probe.
// Unmodeled: IPv6 prefixes, cloud-reserved address arithmetic, route-table propagation, CIDR normalization edge cases.
// Implementation: architecture/cloud-foundations/examples/lib/cloud-models.ts (CidrBlock).
import { CidrBlock } from './mutants/04-cidr-overlap-equality-only.ts';

const parent = new CidrBlock('10.20.0.0/24');
const corpNetwork = new CidrBlock('10.20.0.0/16');
const acquisitionNetwork = new CidrBlock('10.20.128.0/18');
const separateNetwork = new CidrBlock('10.30.0.0/16');

let subnets: CidrBlock[] = [];
let requestedPrefix: 25 | 26 | 0 = 0;
let splitDone = false;
let overlapProbe: 'none' | 'same' | 'contained' | 'disjoint' = 'none';
let probeResult = false;

export function splitParent(newPrefix: 25 | 26): void {
  if (splitDone) return;
  subnets = parent.split(newPrefix);
  requestedPrefix = newPrefix;
  splitDone = true;
}

export function probeOverlap(kind: 'same' | 'contained' | 'disjoint'): void {
  if (overlapProbe !== 'none') return;
  if (kind === 'same') {
    probeResult = corpNetwork.overlaps(corpNetwork);
  } else if (kind === 'contained') {
    probeResult = corpNetwork.overlaps(acquisitionNetwork);
  } else {
    probeResult = corpNetwork.overlaps(separateNetwork);
  }
  overlapProbe = kind;
}

// Invariant: [Module 04 §2](../../../modules/04-virtual-networking.md#2-cloud-subnetting-and-reserved-addresses)
// Splitting a parent block yields exactly 2^(newPrefix-parentPrefix) children that all share the new prefix, lie inside the parent, are pairwise disjoint, and conserve total address count.
export function splitChildrenPartitionParent(): boolean {
  if (!splitDone) return true;
  if (requestedPrefix !== 25 && requestedPrefix !== 26) return false;
  if (subnets.length !== 2 ** (requestedPrefix - 24)) return false;
  let totalSize = 0;
  for (let i = 0; i < subnets.length; i++) {
    const child = subnets[i]!;
    if (child.prefixLen !== requestedPrefix) return false;
    if (!parent.overlaps(child)) return false;
    totalSize += child.size;
    for (let j = i + 1; j < subnets.length; j++) {
      if (child.overlaps(subnets[j]!)) return false;
    }
  }
  return totalSize === parent.size;
}

// Invariant: [Module 04 §1](../../../modules/04-virtual-networking.md#1-rfc-1918-cidr-planning-and-the-overlap-disaster)
// Overlap detection returns true for identical and contained blocks and false for disjoint RFC 1918 blocks.
export function overlapProbeIsExact(): boolean {
  if (overlapProbe === 'none') return true;
  if (overlapProbe === 'disjoint') return probeResult === false;
  return probeResult === true;
}
