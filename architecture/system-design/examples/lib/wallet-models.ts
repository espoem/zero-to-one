import { createHash } from 'node:crypto';
import {
  EventSourcedWalletMachineCore,
  ShardedRaftWalletClusterCore,
  TccTransferCoordinatorCore,
} from './24-wallet-core.ts';

/**
 * Executable models for Module 24: Digital Wallet (ByteByteGo Ch. 27).
 * Covers:
 *  1. Fixed-point monetary string -> BigInt minor-unit conversion (vs IEEE-754 float precision drift)
 *     and 1M Transfer TPS -> 2M Account-Leg TPS cluster node-count sizing
 *  2. Distributed Transactions via Try-Confirm/Cancel (TC/C):
 *     - Deduct-first Try (`A: -$amount, C: NOP`) vs broken credit-first Try double-spend hazard
 *     - Persistent Phase Status Table recovery + SHA-256 payload mismatch defense (`409 Conflict`)
 *     - Out-of-Order Execution (`Cancel` arriving before delayed `Try` -> persistent `outOfOrderFlag`
 *       tombstone rejecting late `Try`) and guard against `Cancel` after `Confirm`
 *  3. Deterministic Event Sourcing + CQRS + Snapshots:
 *     - Command vs immutable Event log vs State vs Deterministic State Machine
 *     - Full genesis replay, historical point-in-time balance audit (`getBalanceAtSeq`),
 *       and binary Snapshot + tail-event recovery
 *  4. Multi-Raft Sharded Event-Sourced Wallet Cluster where ONLY the Raft Leader validates
 *     Commands and replicates immutable Events to Followers (`RPO = 0`, zero phantom escrow accounts,
 *     and strict global conservation `sum(allBalances) === initialSupply`)
 *  5. Push-Based Reverse Proxy CQRS vs Pull-Based Client Polling amplification
 */

const MAX_INT64_MINOR_UNITS = (1n << 63n) - 1n;

/**
 * Parses an exact decimal currency string (e.g. `"19.99"`) into 64-bit bounded integer minor units
 * (`1999n` cents) without ever touching IEEE-754 floating-point representation.
 */
export function parseExactDecimalToMinorUnits(amountStr: string, decimals = 2): bigint {
  const trimmed = amountStr.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    throw new SyntaxError(`Invalid monetary decimal string: "${amountStr}"`);
  }
  const [wholePart = '0', fracPart = ''] = trimmed.split('.');
  if (fracPart.length > decimals) {
    throw new RangeError(
      `Fractional precision (${fracPart.length}) exceeds currency decimals (${decimals})`,
    );
  }
  const paddedFrac = fracPart.padEnd(decimals, '0');
  const value = BigInt(wholePart) * 10n ** BigInt(decimals) + BigInt(paddedFrac || '0');
  if (value > MAX_INT64_MINOR_UNITS) {
    throw new RangeError(`Minor units (${value}) exceed signed 64-bit integer ceiling`);
  }
  return value;
}

function sha256Hex(canonical: string): string {
  return createHash('sha256').update(canonical).digest('hex');
}

/**
 * Models a Try-Confirm/Cancel (TC/C) Distributed Transaction Coordinator across sharded
 * account databases with a persistent Phase Status Table, SHA-256 payload binding, and
 * Out-of-Order Cancel tombstone defense.
 */
export class TccTransferCoordinator extends TccTransferCoordinatorCore {
  constructor() {
    super(sha256Hex);
  }
}

/**
 * Deterministic Event-Sourced Wallet State Machine (modeling local `mmap` Event Log +
 * local RocksDB LSM state projection + periodic immutable binary Snapshots).
 */
export class EventSourcedWalletMachine extends EventSourcedWalletMachineCore {
  constructor() {
    super(sha256Hex);
  }
}

/**
 * Multi-Raft Sharded Event-Sourced Wallet Cluster:
 *  - Partitions accounts across `shardCount` independent Raft consensus groups (`RF = 3`).
 *  - Validates Commands ONLY on each shard's Raft Leader and replicates ONLY the emitted
 *    immutable `WalletEvent` entries to alive Followers (`quorum >= 2`).
 *  - Executes cross-shard transfers via deduct-first Saga/TC/C orchestration and survives
 *    Raft leader failovers with zero data loss (`RPO = 0`) and zero phantom escrow leakage.
 */
export class ShardedRaftWalletCluster extends ShardedRaftWalletClusterCore {
  constructor(shardCount: number) {
    super(shardCount, sha256Hex);
  }
}

/**
 * Compares Push-Based Reverse Proxy CQRS (where the read-only state machine pushes
 * completion directly back to the reverse proxy) against Pull-Based Client Polling.
 */
export function compareCqrsPushVsPolling(options: {
  transferTps: number;
  eventCommitLatencyMs: number;
  clientPollIntervalMs: number;
}): {
  pushRpcPerTransfer: number;
  pollRpcPerTransfer: number;
  totalPollingQps: number;
  pushCompletionLatencyMs: number;
  pollCompletionLatencyMs: number;
} {
  const pushRpcPerTransfer = 1;
  const pollRpcPerTransfer = Math.ceil(options.eventCommitLatencyMs / options.clientPollIntervalMs);
  const totalPollingQps = options.transferTps * pollRpcPerTransfer;
  const pushCompletionLatencyMs = options.eventCommitLatencyMs;
  const pollCompletionLatencyMs = pollRpcPerTransfer * options.clientPollIntervalMs;

  return {
    pushRpcPerTransfer,
    pollRpcPerTransfer,
    totalPollingQps,
    pushCompletionLatencyMs,
    pollCompletionLatencyMs,
  };
}

/**
 * Computes required database/partition node count for `transferTps` (where each transfer
 * has `legsPerTransfer = 2` account mutations) across single-node TPS tiers.
 */
export function estimateWalletClusterSizing(options: {
  transferTps: number;
  legsPerTransfer?: number;
  perNodeLegTpsTiers: readonly number[];
}): {
  totalLegTps: number;
  nodesByTier: Array<{ perNodeLegTps: number; requiredNodes: number }>;
} {
  const legs = options.legsPerTransfer ?? 2;
  const totalLegTps = options.transferTps * legs;
  const nodesByTier = options.perNodeLegTpsTiers.map((perNodeLegTps) => ({
    perNodeLegTps,
    requiredNodes: Math.ceil(totalLegTps / perNodeLegTps),
  }));
  return { totalLegTps, nodesByTier };
}
