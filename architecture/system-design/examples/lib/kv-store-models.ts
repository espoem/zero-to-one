import { createHash } from 'node:crypto';

export type CausalRelation = 'BEFORE' | 'AFTER' | 'EQUAL' | 'CONCURRENT';
export type VectorClock = Readonly<Record<string, number>>;

export function incrementClock(clock: VectorClock, nodeId: string): Record<string, number> {
  return {
    ...clock,
    [nodeId]: (clock[nodeId] ?? 0) + 1,
  };
}

export function compareVectorClocks(a: VectorClock, b: VectorClock): CausalRelation {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  let aLessThanB = false;
  let bLessThanA = false;
  for (const k of keys) {
    const va = a[k] ?? 0;
    const vb = b[k] ?? 0;
    if (va < vb) aLessThanB = true;
    if (vb < va) bLessThanA = true;
  }
  if (!aLessThanB && !bLessThanA) return 'EQUAL';
  if (aLessThanB && !bLessThanA) return 'BEFORE';
  if (bLessThanA && !aLessThanB) return 'AFTER';
  return 'CONCURRENT';
}

export function mergeVectorClocks(a: VectorClock, b: VectorClock): Record<string, number> {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  const merged: Record<string, number> = {};
  for (const k of keys) {
    merged[k] = Math.max(a[k] ?? 0, b[k] ?? 0);
  }
  return merged;
}

export interface LwwRecord {
  value: string;
  wallClockMs: number;
  nodeId: string;
}

/**
 * Last-Write-Wins merge by wall-clock timestamp (tie-broken by nodeId).
 * Demonstrates silent data loss when a causally newer writer's NTP clock lags behind.
 */
export function applyLwwWrite(existing: LwwRecord | undefined, incoming: LwwRecord): LwwRecord {
  if (!existing) return incoming;
  if (incoming.wallClockMs > existing.wallClockMs) return incoming;
  if (incoming.wallClockMs === existing.wallClockMs && incoming.nodeId > existing.nodeId) {
    return incoming;
  }
  return existing;
}

export { DynamoReplicaCluster, type VersionedEntry } from './16-dynamo-replica-cluster.ts';

export interface MerkleNode {
  hash: string;
  bucketStart: number;
  bucketEnd: number;
  left?: MerkleNode;
  right?: MerkleNode;
}

function sha256Hex(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

/**
 * Builds a binary Merkle tree over `bucketCount` power-of-two key-range buckets.
 */
export function buildMerkleTree(
  records: ReadonlyMap<string, string>,
  bucketCount: number,
): MerkleNode {
  if (bucketCount < 1 || (bucketCount & (bucketCount - 1)) !== 0) {
    throw new RangeError('bucketCount must be a positive power of two');
  }
  const buckets: Array<Array<[string, string]>> = Array.from({ length: bucketCount }, () => []);
  for (const [k, v] of records.entries()) {
    const h = createHash('sha256').update(k).digest().readUInt32BE(0);
    const idx = h % bucketCount;
    buckets[idx]?.push([k, v]);
  }

  let level: MerkleNode[] = buckets.map((items, idx) => {
    items.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    const serialized = items.map(([k, v]) => `${k}=${v}`).join('\n');
    return { hash: sha256Hex(serialized), bucketStart: idx, bucketEnd: idx };
  });

  while (level.length > 1) {
    const next: MerkleNode[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i]!;
      const right = level[i + 1]!;
      next.push({
        hash: sha256Hex(`${left.hash}:${right.hash}`),
        bucketStart: left.bucketStart,
        bucketEnd: right.bucketEnd,
        left,
        right,
      });
    }
    level = next;
  }
  return level[0]!;
}

/**
 * Compares two Merkle trees top-down, returning the exact divergent leaf bucket indices
 * and total node hash comparisons performed.
 */
export function diffMerkleTrees(
  a: MerkleNode,
  b: MerkleNode,
): { divergentBuckets: number[]; nodesCompared: number } {
  const divergentBuckets: number[] = [];
  let nodesCompared = 0;

  function walk(na: MerkleNode, nb: MerkleNode): void {
    nodesCompared++;
    if (na.hash === nb.hash) return;
    if (!na.left || !na.right || !nb.left || !nb.right) {
      divergentBuckets.push(na.bucketStart);
      return;
    }
    walk(na.left, nb.left);
    walk(na.right, nb.right);
  }

  walk(a, b);
  return { divergentBuckets, nodesCompared };
}

/**
 * Complementary error function approximation (Abramowitz & Stegun 7.1.26, max error < 1.5e-7)
 * used to compute normal tail probability P_later(t) in Hayashibara's Phi Accrual Failure Detector.
 */
export { PhiAccrualDetector } from './kv-store-core.ts';
