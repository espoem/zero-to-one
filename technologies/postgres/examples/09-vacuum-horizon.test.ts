import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FROZEN_TRANSACTION_ID,
  XidWraparoundGuard,
  autovacuumThreshold,
  computeOldestXminHorizon,
  xidPrecedes,
} from './lib/09-vacuum-horizon.ts';
import { createTestDatabase } from './utils/db.ts';

test('autovacuumThreshold computes 20M dead tuples under defaults on a 100M-row table', () => {
  assert.equal(autovacuumThreshold(100_000_000), 20_000_050);
  assert.equal(autovacuumThreshold(100_000_000, 5000, 0.02), 2_005_000);
});

test('xidPrecedes handles 32-bit wraparound seam and treats FrozenTransactionId as older than normal XIDs', () => {
  assert.equal(xidPrecedes(FROZEN_TRANSACTION_ID, 3), true);
  assert.equal(xidPrecedes(3, FROZEN_TRANSACTION_ID), false);
  assert.equal(xidPrecedes(0xffff_fff0, 0x0000_0010), true);
  assert.equal(xidPrecedes(0x0000_0010, 0xffff_fff0), false);
});

test('computeOldestXminHorizon is pinned by the minimum across backends, slots, and prepared xacts', () => {
  assert.equal(
    computeOldestXminHorizon({
      nextXid: 1000,
      activeBackendXmins: [900],
      slotXmins: [400],
      preparedXmins: [650],
    }),
    400,
  );
  assert.equal(
    computeOldestXminHorizon({
      nextXid: 1000,
      activeBackendXmins: [],
      slotXmins: [],
      preparedXmins: [],
    }),
    1000,
  );
});

test('XidWraparoundGuard halts writes at stopLimitAge and resumes after freezeUpTo advances horizon', () => {
  const guard = new XidWraparoundGuard(4, 2, 3);
  assert.equal(guard.allocateWrite(), true);
  assert.equal(guard.allocateWrite(), true);
  assert.equal(guard.warningActive, true);
  assert.equal(guard.allocateWrite(), true);
  assert.equal(guard.allocateWrite(), false);
  assert.equal(guard.writesHalted, true);
  assert.equal(guard.wrappedAround, false);

  guard.freezeUpTo(5);
  assert.equal(guard.writesHalted, false);
  assert.equal(guard.allocateWrite(), true);
});

test('VACUUM ONLY on partitioned parent succeeds in PostgreSQL 18 without error', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE vac_parent (id INT NOT NULL, part_key INT NOT NULL) PARTITION BY RANGE (part_key);
      CREATE TABLE vac_child_1 PARTITION OF vac_parent FOR VALUES FROM (0) TO (10);
      INSERT INTO vac_parent VALUES (1, 5);
    `);
    await db.exec('VACUUM ONLY vac_parent;');
    const cnt = await db.query<{ c: string }>('SELECT COUNT(*)::text AS c FROM vac_parent;');
    assert.equal(Number(cnt.rows[0]!.c), 1);
  } finally {
    await db.close();
  }
});
