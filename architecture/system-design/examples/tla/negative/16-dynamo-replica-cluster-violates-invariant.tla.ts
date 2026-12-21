// Seeded-bug spec: DynamoReplicaCluster acknowledges writes below quorum w, so strictQuorumOverlapFresh must fail (exit 12).
// Bounds: home replicas [n1, n2], standby [s1], key 'k', values v1|v2, versions 1|2, strict w=2|r=1 or sloppy w=2|r=1, at most 4 steps.
// Unmodeled: N>2 home replicas, vector clock siblings, concurrent coordinator races, Merkle anti-entropy, and disk corruption.
// Implementation: architecture/system-design/examples/lib/16-dynamo-replica-cluster.ts (DynamoReplicaCluster; re-exported by kv-store-models.ts).
import { DynamoReplicaCluster } from './mutants/dynamo-replica-cluster-bug.ts';

let cluster = new DynamoReplicaCluster(['n1', 'n2'], ['s1']);
let steps = 0;
let lastStrictVersion = 0;
let nextVersion: 1 | 2 | 3 = 1;
let violation = false;
let n1Online = true;
let n2Online = true;

export const toggleHome = (node: 'n1' | 'n2', online: boolean) => {
  if (steps >= 4) return;
  cluster.setNodeOnline(node, online);
  if (node === 'n1') n1Online = online;
  else n2Online = online;
  steps += 1;
};

export const strictWrite = (value: 'v1' | 'v2') => {
  if (steps >= 4 || nextVersion > 2) return;
  const v = nextVersion;
  const res = cluster.write({ key: 'k', value, version: v, w: 2, sloppy: false });
  if (res.ok) {
    if (!n1Online || !n2Online) violation = true;
    if (res.hintedFor.length !== 0) violation = true;
    lastStrictVersion = v;
  } else {
    if (n1Online && n2Online) violation = true;
  }
  nextVersion = v === 1 ? 2 : 3;
  steps += 1;
};

export const sloppyWrite = (value: 'v1' | 'v2') => {
  if (steps >= 4 || nextVersion > 2) return;
  const v = nextVersion;
  const res = cluster.write({ key: 'k', value, version: v, w: 2, sloppy: true });
  const bothDown = !n1Online && !n2Online;
  if (bothDown && res.ok) violation = true;
  if (!n1Online && n2Online) {
    if (!res.ok || res.hintedFor.length !== 1 || res.hintedFor[0] !== 'n1') violation = true;
  }
  if (n1Online && !n2Online) {
    if (!res.ok || res.hintedFor.length !== 1 || res.hintedFor[0] !== 'n2') violation = true;
  }
  nextVersion = v === 1 ? 2 : 3;
  steps += 1;
};

export const strictRead = (repair: boolean) => {
  if (steps >= 4) return;
  const res = cluster.read({ key: 'k', r: 1, syncReadRepair: repair });
  if (res.ok) {
    if (lastStrictVersion > 0 && (!res.entry || res.entry.version < lastStrictVersion)) {
      violation = true;
    }
  } else {
    if (n1Online || n2Online) violation = true;
  }
  steps += 1;
};

export const replay = () => {
  if (steps >= 4) return;
  cluster.replayHints();
  steps += 1;
};

// Invariant: [Module 16 §4.3](../../../modules/16-distributed-key-value-store.md#43-temporary-failures-sloppy-quorums-and-hinted-handoff)
// Strict W=2 writes acknowledge only when both home replicas are online and keep every
// subsequent R=1 read at or above lastStrictVersion; sloppy writes hint only down home nodes.
export const strictQuorumOverlapFresh = (): boolean => {
  if (violation) return false;
  return lastStrictVersion >= 0 && lastStrictVersion <= 2;
};
