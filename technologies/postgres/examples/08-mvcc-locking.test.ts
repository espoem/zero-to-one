import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TableLockQueue,
  isTupleVisible,
  locksConflict,
  type TableLockMode,
} from './lib/08-mvcc-locking.ts';
import { createTestDatabase } from './utils/db.ts';

test('8x8 table lock conflict matrix matches PostgreSQL symmetry and ACCESS_SHARE vs ACCESS_EXCLUSIVE rules', () => {
  const modes: TableLockMode[] = [
    'ACCESS_SHARE',
    'ROW_SHARE',
    'ROW_EXCLUSIVE',
    'SHARE_UPDATE_EXCLUSIVE',
    'SHARE',
    'SHARE_ROW_EXCLUSIVE',
    'EXCLUSIVE',
    'ACCESS_EXCLUSIVE',
  ];
  for (const a of modes) {
    for (const b of modes) {
      assert.equal(
        locksConflict(a, b),
        locksConflict(b, a),
        `matrix must be symmetric for ${a}/${b}`,
      );
    }
  }
  assert.equal(locksConflict('ACCESS_SHARE', 'ACCESS_SHARE'), false);
  assert.equal(locksConflict('ACCESS_SHARE', 'ACCESS_EXCLUSIVE'), true);
  assert.equal(locksConflict('SHARE', 'SHARE'), false);
  assert.equal(locksConflict('SHARE', 'ROW_EXCLUSIVE'), true);
  assert.equal(locksConflict('SHARE_UPDATE_EXCLUSIVE', 'SHARE_UPDATE_EXCLUSIVE'), true);
});

test('FIFO lock queue blocks incoming ACCESS_SHARE behind queued ACCESS_EXCLUSIVE until timeout releases waiter', () => {
  const q = new TableLockQueue();
  assert.equal(q.request('reader1', 'ACCESS_SHARE'), 'GRANTED');
  assert.equal(q.request('ddl', 'ACCESS_EXCLUSIVE'), 'WAITING');
  assert.equal(q.request('reader2', 'ACCESS_SHARE'), 'WAITING');
  assert.equal(q.hasConflictingGrants(), false);

  assert.equal(q.releaseOrTimeout('ddl'), true);
  const r2 = q.entries.find((e) => e.owner === 'reader2');
  assert.equal(r2?.granted, true, 'reader2 must proceed once timed-out DDL exits queue');
  assert.equal(q.hasConflictingGrants(), false);
});

test('isTupleVisible hides uncommitted and snapshot-active xmin rows while keeping in-progress deletes visible', () => {
  const snap = { xmin: 100, xmax: 105, activeXids: [101] };
  assert.equal(isTupleVisible({ xmin: 90, xmax: 0, committedXids: [90] }, snap), true);
  assert.equal(isTupleVisible({ xmin: 101, xmax: 0, committedXids: [101] }, snap), false);
  assert.equal(isTupleVisible({ xmin: 95, xmax: 101, committedXids: [95, 101] }, snap), true);
  assert.equal(isTupleVisible({ xmin: 95, xmax: 98, committedXids: [95, 98] }, snap), false);
  assert.equal(isTupleVisible({ xmin: 96, xmax: 0, committedXids: [] }, snap), false);
});

test('FOR UPDATE SKIP LOCKED and pg_try_advisory_xact_lock behave deterministically inside transaction', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE work_q (id INT PRIMARY KEY, status TEXT NOT NULL);
      INSERT INTO work_q VALUES (1, 'pending'), (2, 'pending');
      BEGIN;
    `);
    const lock = await db.query<{ ok: boolean }>('SELECT pg_try_advisory_xact_lock(777) AS ok;');
    assert.equal(lock.rows[0]!.ok, true);

    const row = await db.query<{ id: number }>(
      "SELECT id FROM work_q WHERE status = 'pending' ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED;",
    );
    assert.equal(row.rows[0]!.id, 1);
    await db.exec('COMMIT;');
  } finally {
    await db.close();
  }
});
