import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { DeployGate } from './lib/deploy-gate.ts';

test('an older build that waited for the lock is cancelled after a newer one', () => {
  const gate = new DeployGate();
  assert.equal(gate.enter(3), 'entered');
  assert.equal(gate.enter(2), 'waiting');
  gate.leave(3, true);
  assert.equal(gate.enter(2), 'cancelled');
  assert.deepEqual(gate.deployed, [3]);
});

test('a failed deployment also closes the way for older builds', () => {
  const gate = new DeployGate();
  gate.enter(3);
  gate.leave(3, false);
  assert.equal(gate.enter(2), 'cancelled');
  assert.equal(gate.enter(4), 'entered');
});

test('the numbers of the deployed builds only grow', () => {
  const step = fc.record({ build: fc.integer({ min: 1, max: 6 }), success: fc.boolean() });
  fc.assert(
    fc.property(fc.array(step), (steps) => {
      const gate = new DeployGate();
      for (const { build, success } of steps) {
        if (gate.enter(build) === 'entered') gate.leave(build, success);
      }
      const sorted = [...new Set(gate.deployed)].toSorted((left, right) => left - right);
      assert.deepEqual(gate.deployed, sorted);
    }),
  );
});
