// Seeded-bug negative spec: totalShards omits division by i! and returns falling factorials instead of binomial coefficients (expected exit 12).
// Bounds: 5 physical nodes ('n1'..'n5'), shardSize=2, two customers ('cust-A','cust-B');
// combinatorial probes (4,1), (4,2), (8,1), (8,2); at most 2 customer assignments and 1 totalShards probe.
// Unmodeled: hash collisions across large customer populations, dynamic node membership, binomial overflow beyond N=8.
// Implementation: architecture/cloud-foundations/examples/lib/cloud-models.ts (ShuffleShardAllocator).
import { ShuffleShardAllocator } from './mutants/11-shuffle-sharding-missing-factorial.ts';

const nodes = ['n1', 'n2', 'n3', 'n4', 'n5'];

let assignedCustomers: string[] = [];
let shards: string[][] = [];
let steps = 0;
let totalProbe: 'none' | '4-1' | '4-2' | '8-1' | '8-2' = 'none';
let totalResult = 0;

export function assignShard(customer: 'cust-A' | 'cust-B'): void {
  if (steps >= 2 || assignedCustomers.includes(customer)) return;
  const shard = ShuffleShardAllocator.assignCustomer(customer, nodes, 2);
  assignedCustomers = [...assignedCustomers, customer];
  shards = [...shards, shard];
  steps += 1;
}

export function probeTotalShards(selector: '4-1' | '4-2' | '8-1' | '8-2'): void {
  if (totalProbe !== 'none') return;
  totalProbe = selector;
  if (selector === '4-1') totalResult = ShuffleShardAllocator.totalShards(4, 1);
  if (selector === '4-2') totalResult = ShuffleShardAllocator.totalShards(4, 2);
  if (selector === '8-1') totalResult = ShuffleShardAllocator.totalShards(8, 1);
  if (selector === '8-2') totalResult = ShuffleShardAllocator.totalShards(8, 2);
}

// Invariant: [Module 11 §4](../../../modules/11-resilience-dr-and-multi-region.md#4-shuffle-sharding-mathematical-blast-radius-containment)
// Every customer shard has exactly K distinct physical nodes drawn from the pool, and deterministic reassignment yields the identical shard.
export function shardsRespectSizeAndIsolation(): boolean {
  if (shards.length !== assignedCustomers.length) return false;
  for (let i = 0; i < shards.length; i++) {
    const shard = shards[i]!;
    if (shard.length !== 2) return false;
    if (new Set(shard).size !== shard.length) return false;
    for (const node of shard) {
      if (!nodes.includes(node)) return false;
    }
    const expected = ShuffleShardAllocator.assignCustomer(assignedCustomers[i]!, nodes, 2);
    if (expected.length !== shard.length) return false;
    for (let j = 0; j < expected.length; j++) {
      if (expected[j] !== shard[j]) return false;
    }
  }
  return true;
}

// Invariant: [Module 11 §4](../../../modules/11-resilience-dr-and-multi-region.md#4-shuffle-sharding-mathematical-blast-radius-containment)
// totalShards(N, K) equals the binomial coefficient C(N, K): C(4,1)=4, C(4,2)=6, C(8,1)=8, C(8,2)=28.
export function totalShardsMatchesBinomial(): boolean {
  if (totalProbe === 'none') return true;
  const expectedByProbe: Record<string, number> = { '4-1': 4, '4-2': 6, '8-1': 8, '8-2': 28 };
  return totalResult === expectedByProbe[totalProbe];
}
