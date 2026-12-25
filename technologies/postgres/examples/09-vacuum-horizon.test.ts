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

test('autovacuumThreshold stops at autovacuum_vacuum_max_threshold on a very large table', async () => {
  assert.equal(autovacuumThreshold(499_999_000), 99_999_850);
  assert.equal(autovacuumThreshold(2_000_000_000), 100_000_000);
  const db = await createTestDatabase();
  try {
    const { rows } = await db.query('SHOW autovacuum_vacuum_max_threshold');
    assert.deepEqual(rows, [{ autovacuum_vacuum_max_threshold: '100000000' }]);
  } finally {
    await db.close();
  }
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

test('VACUUM ONLY on a partitioned parent only warns, ANALYZE ONLY fills the parent statistics', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE vac_parent (id INT NOT NULL, part_key INT NOT NULL) PARTITION BY RANGE (part_key);
      CREATE TABLE vac_child_1 PARTITION OF vac_parent FOR VALUES FROM (0) TO (10);
      INSERT INTO vac_parent SELECT g, g % 10 FROM generate_series(1, 200) g;
    `);
    const notices: (string | undefined)[] = [];
    await db.query('VACUUM ONLY vac_parent', [], { onNotice: (n) => notices.push(n.message) });
    assert.deepEqual(notices, ['VACUUM ONLY of partitioned table "vac_parent" has no effect']);
    await assert.rejects(db.query('VACUUM (ONLY) vac_parent'), { code: '42601' });

    await db.query('ANALYZE ONLY vac_parent');
    const stats = await db.query<{ relname: string; reltuples: number }>(
      "SELECT relname, reltuples FROM pg_class WHERE relname LIKE 'vac_%' ORDER BY relname",
    );
    assert.deepEqual(stats.rows, [
      { relname: 'vac_child_1', reltuples: -1 },
      { relname: 'vac_parent', reltuples: 200 },
    ]);
  } finally {
    await db.close();
  }
});

test('REPACK returns the space of dead rows that VACUUM only marks as reusable', async () => {
  const db = await createTestDatabase();
  const size = async (): Promise<number> => {
    const { rows } = await db.query<{ size: number }>(
      "SELECT pg_relation_size('bloated')::int AS size",
    );
    return rows[0]!.size;
  };
  try {
    await db.exec(`
      CREATE TABLE bloated (id INT PRIMARY KEY, payload TEXT);
      INSERT INTO bloated SELECT g, repeat('x', 200) FROM generate_series(1, 5000) g;
      DELETE FROM bloated WHERE id % 10 <> 0;
    `);
    const before = await size();
    await db.exec('VACUUM bloated');
    assert.equal(await size(), before);
    await db.exec('REPACK bloated');
    assert.ok((await size()) < before / 5);
    await assert.rejects(db.query('REPACK CONCURRENTLY bloated'), { code: '42601' });
  } finally {
    await db.close();
  }
});
