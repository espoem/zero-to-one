// Seeded-bug spec: mutant copy differs by one seeded bug; expected exit 12 (-violates-invariant).
// Bounds: 6 storage nodes with status changes on nodes 0..2, LSN values {1, 2}, at most 4 write/read/status transitions.
// Unmodeled: Protection Group sizing, cross-region Aurora Global Database lag, crash recovery replay, and gossip message ordering.
// Implementation: technologies/aws/examples/lib/07-aurora-quorum.ts (AuroraStorageCluster).
import { AuroraStorageCluster } from './mutants/07-aurora-quorum-bug.ts';

type Lsn = 1 | 2;

let cluster = new AuroraStorageCluster();
let steps: 0 | 1 | 2 | 3 | 4 = 0;

let lastWriteLsn: 0 | Lsn = 0;
let lastWriteSuccess = false;
let lastWriteAcks = 0;
let lastWriteOnline = 0;

let lastReadLsn: 0 | Lsn = 0;
let lastReadSuccess = false;
let lastReadData = '';
let lastReadExpectedSuccess = false;
let lastReadExpectedData = '';

const onlineCount = (): number => {
  let count = 0;
  for (let id = 0; id < 6; id++) {
    if (cluster.getNode(id)?.isOnline) count++;
  }
  return count;
};

const expectedRead = (lsn: Lsn): { success: boolean; data: string } => {
  const responding = [0, 1, 2, 3, 4, 5]
    .map((id) => cluster.getNode(id))
    .filter((node) => node !== undefined && node.isOnline)
    .slice(0, 3);
  const record = responding.find((node) => node?.records.has(lsn));
  return {
    success: responding.length >= 3 && record !== undefined,
    data: record?.records.get(lsn)?.data ?? '',
  };
};

export const setStatus = (nodeId: 0 | 1 | 2, status: 'online' | 'offline') => {
  if (steps >= 4) return;
  cluster.setNodeStatus(nodeId, status === 'online');
  steps = (steps + 1) as 0 | 1 | 2 | 3 | 4;
};

export const write = (lsn: Lsn) => {
  if (steps >= 4) return;
  lastWriteOnline = onlineCount();
  const result = cluster.writeRedoLog({ lsn, transactionId: `tx-${lsn}`, data: `log-${lsn}` });
  lastWriteLsn = lsn;
  lastWriteSuccess = result.success;
  lastWriteAcks = result.acks;
  steps = (steps + 1) as 0 | 1 | 2 | 3 | 4;
};

export const read = (lsn: Lsn) => {
  if (steps >= 4) return;
  const expected = expectedRead(lsn);
  const result = cluster.readRecord(lsn);
  lastReadLsn = lsn;
  lastReadSuccess = result.success;
  lastReadData = result.data ?? '';
  lastReadExpectedSuccess = expected.success;
  lastReadExpectedData = expected.data;
  steps = (steps + 1) as 0 | 1 | 2 | 3 | 4;
};

// Invariant: [Module 07 §3](../../../modules/07-relational-databases-rds-aurora-and-dsql.md#3-amazon-aurora-distributed-log-structured-storage-architecture)
// Writes commit only with 4 of 6 acknowledgements, and a read returns the committed record whenever the first 3 responding nodes include a node holding it.
export const quorumResultsMatchOnlineNodes = (): boolean => {
  if (lastWriteLsn !== 0) {
    if (lastWriteAcks !== lastWriteOnline) return false;
    if (lastWriteSuccess !== lastWriteOnline >= 4) return false;
  }
  if (lastReadLsn !== 0) {
    if (lastReadSuccess !== lastReadExpectedSuccess) return false;
    if (lastReadSuccess && lastReadData !== lastReadExpectedData) return false;
  }
  return true;
};
