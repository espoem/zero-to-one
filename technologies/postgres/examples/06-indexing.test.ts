import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bLinkSearch,
  btreeSkipScan,
  type BLinkLeaf,
  type CompositeEntry,
} from './lib/06-btree-skip-scan.ts';
import { createTestDatabase } from './utils/db.ts';

test('bLinkSearch follows rightLink when target meets or exceeds split page highKey', () => {
  const leaves: BLinkLeaf[] = [
    { id: 1, keys: [10, 20], highKey: 30, rightLink: 2 },
    { id: 2, keys: [30, 40], highKey: 50, rightLink: 3 },
    { id: 3, keys: [50, 60], highKey: null, rightLink: null },
  ];
  const hit = bLinkSearch(leaves, 1, 35);
  assert.deepEqual(hit, { found: false, leafId: 2, rightLinkHops: 1 });

  const exact = bLinkSearch(leaves, 1, 50);
  assert.deepEqual(exact, { found: true, leafId: 3, rightLinkHops: 2 });
});

test('btreeSkipScan matches brute-force filter across every distinct prefix without leading predicate', () => {
  const index: CompositeEntry[] = [
    { prefix: 'done', suffix: 1, rowId: 10 },
    { prefix: 'done', suffix: 5, rowId: 11 },
    { prefix: 'done', suffix: 9, rowId: 12 },
    { prefix: 'pending', suffix: 2, rowId: 20 },
    { prefix: 'pending', suffix: 6, rowId: 21 },
    { prefix: 'running', suffix: 4, rowId: 30 },
    { prefix: 'running', suffix: 12, rowId: 31 },
  ];
  const res = btreeSkipScan(index, 4, 8);
  const oracle = index.filter((e) => e.suffix >= 4 && e.suffix <= 8).map((e) => e.rowId);
  assert.deepEqual(res.rowIds, oracle);
  assert.equal(res.prefixHops, 3);
});

test('expression index creation rejects non-IMMUTABLE STABLE or VOLATILE functions', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE expr_demo (id INT PRIMARY KEY, label TEXT NOT NULL);
      CREATE FUNCTION non_immutable_fn(x TEXT) RETURNS TEXT LANGUAGE sql VOLATILE AS $$ SELECT x || clock_timestamp()::text; $$;
    `);
    await assert.rejects(
      db.exec('CREATE INDEX idx_bad_expr ON expr_demo ((non_immutable_fn(label)));'),
      /functions in index expression must be marked IMMUTABLE/i,
    );
  } finally {
    await db.close();
  }
});

test('partial index is skipped when query predicate does not imply the index WHERE clause', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE notif (id INT PRIMARY KEY, user_id INT NOT NULL, is_read BOOLEAN NOT NULL);
      INSERT INTO notif SELECT i, i % 10, (i % 5 <> 0) FROM generate_series(1, 200) AS i;
      CREATE INDEX idx_notif_unread ON notif (user_id) WHERE is_read = false;
      SET enable_seqscan = off;
    `);
    const planAll = await db.query<{ 'QUERY PLAN': string }>(
      'EXPLAIN SELECT id FROM notif WHERE user_id = 3;',
    );
    assert.doesNotMatch(planAll.rows.map((r) => r['QUERY PLAN']).join('\n'), /idx_notif_unread/);

    const planUnread = await db.query<{ 'QUERY PLAN': string }>(
      'EXPLAIN SELECT id FROM notif WHERE user_id = 3 AND is_read = false;',
    );
    assert.match(planUnread.rows.map((r) => r['QUERY PLAN']).join('\n'), /idx_notif_unread/);
  } finally {
    await db.close();
  }
});
