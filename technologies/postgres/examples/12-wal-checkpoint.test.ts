import assert from 'node:assert/strict';
import test from 'node:test';
import { WalFpiTracker, walFilenamePrefix } from './lib/12-wal-checkpoint.ts';
import { createTestDatabase } from './utils/db.ts';

test('WalFpiTracker emits post-checkpoint FPI before delta and recovers torn page on the same timeline', () => {
  const t = new WalFpiTracker(true);
  t.writePage(1);
  assert.equal(t.wal[0]!.kind, 'FPI');
  assert.equal(t.wal[1]!.kind, 'DELTA');

  t.writePage(1);
  assert.equal(t.wal.length, 3);
  assert.equal(t.wal[2]!.kind, 'DELTA');

  t.checkpoint();
  t.writePage(1);
  assert.equal(t.wal[3]!.kind, 'FPI', 'first write after checkpoint must emit a fresh FPI');

  assert.equal(t.crashWithTornPageAndRecover(1), true);
  assert.equal(t.tornUnrecoverable, false);
  assert.equal(t.timeline, 1);
  assert.equal(walFilenamePrefix(t.timeline), '00000001');

  t.promote();
  assert.equal(walFilenamePrefix(t.timeline), '00000002');
});

test('WalFpiTracker with full_page_writes disabled leaves torn page unrecoverable after crash', () => {
  const t = new WalFpiTracker(false);
  t.writePage(1);
  assert.equal(t.crashWithTornPageAndRecover(1), false);
  assert.equal(t.tornUnrecoverable, true);
});

test('pg_current_wal_lsn advances strictly monotonically after DML writes and CHECKPOINT', async () => {
  const db = await createTestDatabase();
  try {
    const before = await db.query<{ lsn: string }>('SELECT pg_current_wal_lsn()::text AS lsn;');
    await db.exec(
      'CREATE TABLE lsn_probe (id INT); INSERT INTO lsn_probe VALUES (1), (2); CHECKPOINT;',
    );
    const diff = await db.query<{ delta: string }>(
      `SELECT pg_wal_lsn_diff(pg_current_wal_lsn(), '${before.rows[0]!.lsn}'::pg_lsn)::text AS delta;`,
    );
    assert.ok(Number(diff.rows[0]!.delta) > 0);
  } finally {
    await db.close();
  }
});
