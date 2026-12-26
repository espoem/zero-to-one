// Seeded-bug spec: the repair copies records from nodes that are offline (exit 12).
// Bounds: 6 storage nodes, status changes of nodes 0..2, one write of each of two LSNs, repairs at any time.
// Unmodeled: the quorums (see 07-aurora-quorum), the order of single gossip messages, and the truncation of records that did not reach the write quorum.
// Implementation: technologies/aws/examples/lib/07-aurora-quorum.ts (AuroraStorageCluster).
import { AuroraStorageCluster } from './mutants/07-aurora-offline-gossip-bug.ts';

const ids = [0, 1, 2, 3, 4, 5];
let cluster = new AuroraStorageCluster();
let written: boolean[] = [false, false];
let invented = false;

const online = () => ids.map((id) => cluster.getNode(id)!).filter((node) => node.isOnline);

export const setStatus = (id: 0 | 1 | 2, isOnline: boolean) => cluster.setNodeStatus(id, isOnline);

/** All nodes but 0 are offline for a moment, so only node 0 gets this record. */
export const writeToFirstNode = () => {
  if (written[0] || !cluster.getNode(0)!.isOnline) return;
  written[0] = true;
  const others = online().filter((node) => node.id !== 0);
  for (const node of others) cluster.setNodeStatus(node.id, false);
  cluster.writeRedoLog({ lsn: 1, transactionId: 't1', data: 'x' });
  for (const node of others) cluster.setNodeStatus(node.id, true);
};

export const write = () => {
  if (written[1]) return;
  written[1] = true;
  cluster.writeRedoLog({ lsn: 2, transactionId: 't2', data: 'y' });
};

export const repair = () => {
  const reachable = new Set(online().flatMap((node) => [...node.records.keys()]));
  cluster.peerGossipRepair();
  invented ||= online().some((node) => [...node.records.keys()].some((lsn) => !reachable.has(lsn)));
};

// Invariant: [Module 07 §3](../../../modules/07-relational-databases-rds-aurora-and-dsql.md#background-peer-gossip-protocol)
// A repair gives a node only records that a node with a connection has.
export const repairUsesOnlyReachableNodes = (): boolean => !invented;
