import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ReplicaGroup, type ShardConfig, ShardController } from './lib/14-sharded-kv.ts';

export { ReplicaGroup, type ShardConfig, ShardController };

describe('Module 14: Sharded Multi-Raft Key-Value Store & Handoff', () => {
  test('Routes keys to assigned replica group via shard controller', () => {
    const controller = new ShardController(10);
    // Group 100 owns shard 0; Group 200 owns shard 1
    controller.reassignShard(1, 200);

    const group100 = new ReplicaGroup(100, [0]);
    const group200 = new ReplicaGroup(200, [1]);

    // Write to shard 0 succeeds on group 100
    assert.equal(group100.put(0, 'order_123', 'DetailsA'), true);
    assert.equal(group100.get(0, 'order_123'), 'DetailsA');

    // Write to shard 1 rejected on group 100, succeeds on group 200
    assert.equal(group100.put(1, 'order_456', 'DetailsB'), false);
    assert.equal(group200.put(1, 'order_456', 'DetailsB'), true);
    assert.equal(group200.get(1, 'order_456'), 'DetailsB');
  });

  test('Shard migration freezes source group and transfers snapshot preserving linearizability', () => {
    const group100 = new ReplicaGroup(100, [0]);
    const group200 = new ReplicaGroup(200, []);

    // Initial write to Shard 0 in Group 100
    group100.put(0, 'user_profile', 'ActiveProfileData');

    // Migration initiated: Group 100 freezes Shard 0 and creates snapshot
    const snapshot = group100.freezeAndExtractShard(0);

    // Group 100 will now REJECT new writes to Shard 0 (frozen!)
    assert.equal(group100.put(0, 'user_profile', 'NewStaleData'), false);

    // Group 200 installs snapshot and activates Shard 0
    group200.assignShard(0, snapshot);

    // Group 200 can now serve reads and writes with zero data loss
    assert.equal(group200.get(0, 'user_profile'), 'ActiveProfileData');
    assert.equal(group200.put(0, 'user_profile', 'UpdatedProfileData'), true);
    assert.equal(group200.get(0, 'user_profile'), 'UpdatedProfileData');
  });
});
