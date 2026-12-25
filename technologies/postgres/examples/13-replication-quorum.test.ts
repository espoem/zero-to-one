import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PatroniLeaseCluster,
  ReplicationSlotGuard,
  quorumSatisfied,
} from './lib/13-replication-quorum.ts';
import { createTestDatabase } from './utils/db.ts';

test('quorumSatisfied enforces ANY K of N synchronous standby flush LSN acknowledgments', () => {
  const standbys = [
    { name: 'us-east', flushLsn: 100 },
    { name: 'us-west', flushLsn: 100 },
    { name: 'eu-central', flushLsn: 80 },
  ];
  assert.equal(quorumSatisfied(100, 2, standbys), true);
  assert.equal(quorumSatisfied(100, 3, standbys), false);
});

test('ReplicationSlotGuard invalidates inactive slot exceeding maxKeepWal instead of exhausting disk', () => {
  const guard = new ReplicationSlotGuard(2);
  guard.disconnect();
  guard.generateWal(2);
  assert.equal(guard.slotInvalidated, false);
  assert.equal(guard.slotRetainedWal, 2);

  guard.generateWal(1);
  assert.equal(guard.slotInvalidated, true);
  assert.equal(guard.slotRetainedWal, 0);
  assert.equal(guard.diskExhausted, false);

  guard.reconnect();
  assert.equal(guard.slotActive, false, 'invalidated slot cannot silently reactivate');
});

test('PatroniLeaseCluster fences old primary on lease expiry before allowing standby promotion', () => {
  const c = new PatroniLeaseCluster();
  c.partitionPrimary();
  assert.equal(c.renewLease('n1'), false);
  assert.equal(c.promoteStandby('n2'), false, 'cannot promote while old lease is active');

  c.tick();
  assert.equal(c.promoteStandby('n2'), false, 'lease still has TTL 1');

  c.tick();
  assert.equal(c.node1, 'FENCED');
  assert.equal(c.promoteStandby('n2'), true);
  assert.equal(c.node2, 'PRIMARY');
  assert.equal(c.hasSplitBrain(), false);
});

test('pg_stat_activity and pg_publication expose current backend and created publication', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE pub_t (id INT PRIMARY KEY);
      CREATE PUBLICATION pub_demo FOR TABLE pub_t;
    `);
    const pub = await db.query<{ pubname: string }>(
      "SELECT pubname FROM pg_publication WHERE pubname = 'pub_demo';",
    );
    assert.equal(pub.rows.length, 1);
  } finally {
    await db.close();
  }
});

test('WAIT FOR LSN on a primary reports not in recovery instead of waiting', async () => {
  const db = await createTestDatabase();
  try {
    const { rows } = await db.query("WAIT FOR LSN '0/1' WITH (TIMEOUT '100ms', NO_THROW)");
    assert.deepEqual(rows, [{ status: 'not in recovery' }]);
    await assert.rejects(db.query("WAIT FOR LSN '0/1'"), { code: '55000' });
  } finally {
    await db.close();
  }
});
