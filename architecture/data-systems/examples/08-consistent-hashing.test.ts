import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ConsistentHashRing } from './lib/08-consistent-hashing.ts';

export { ConsistentHashRing };

describe('Consistent Hashing with Virtual Nodes', () => {
  it('distributes keys across physical nodes with balanced variance', () => {
    const ring = new ConsistentHashRing(128);
    const nodes = ['node-A', 'node-B', 'node-C', 'node-D'];
    for (const n of nodes) {
      ring.addNode(n);
    }

    const distribution = new Map<string, number>();
    for (const n of nodes) distribution.set(n, 0);

    const totalKeys = 10000;
    for (let i = 0; i < totalKeys; i++) {
      const target = ring.getNode(`key_${i}`);
      distribution.set(target, distribution.get(target)! + 1);
    }

    const expectedAverage = totalKeys / nodes.length; // 2500 keys per node
    for (const [node, count] of distribution.entries()) {
      // With 128 vnodes and avalanche mixing, distribution is well within 25% of average
      const deviation = Math.abs(count - expectedAverage) / expectedAverage;
      assert(
        deviation < 0.25,
        `Node ${node} has ${count} keys (expected ~${expectedAverage}, deviation: ${(deviation * 100).toFixed(1)}%)`,
      );
    }
  });

  it('demonstrates minimal key migration when adding a new node', () => {
    const ring = new ConsistentHashRing(128);
    const initialNodes = ['node-1', 'node-2', 'node-3', 'node-4'];
    for (const n of initialNodes) ring.addNode(n);

    const initialAssignments = new Map<string, string>();
    const totalKeys = 5000;
    for (let i = 0; i < totalKeys; i++) {
      initialAssignments.set(`user_${i}`, ring.getNode(`user_${i}`));
    }

    // Add 5th node
    ring.addNode('node-5');

    let migratedKeys = 0;
    for (let i = 0; i < totalKeys; i++) {
      const key = `user_${i}`;
      const newAssignment = ring.getNode(key);
      if (newAssignment !== initialAssignments.get(key)) {
        migratedKeys++;
        // Any migrated key must have moved to the new node-5!
        assert.equal(newAssignment, 'node-5');
      }
    }

    // In a 4 -> 5 node transition, expected migration is roughly 1/5 = 20%
    const migrationFraction = migratedKeys / totalKeys;
    assert(
      migrationFraction > 0.12 && migrationFraction < 0.28,
      `Migrated fraction was ${(migrationFraction * 100).toFixed(1)}% (expected ~20%)`,
    );
  });
});
