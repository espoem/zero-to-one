import assert from 'node:assert/strict';
import test from 'node:test';
import { keysetSeekPage, type FeedRow } from './lib/03-keyset-pagination.ts';
import { createTestDatabase } from './utils/db.ts';

test('keysetSeekPage breaks timestamp ties by descending id with zero duplicates or skips', () => {
  const rows: FeedRow[] = [
    { createdAt: 100, id: 1, payload: 'a' },
    { createdAt: 100, id: 2, payload: 'b' },
    { createdAt: 100, id: 3, payload: 'c' },
    { createdAt: 90, id: 9, payload: 'd' },
  ];
  const seen: number[] = [];
  let cursor = null;
  while (true) {
    const res = keysetSeekPage(rows, cursor, 2);
    if (res.page.length === 0) break;
    for (const row of res.page) seen.push(row.id);
    cursor = res.nextCursor;
  }
  assert.deepEqual(seen, [3, 2, 1, 9]);
});

test('keysetSeekPage does not duplicate previously returned rows after a newer row is inserted', () => {
  const base: FeedRow[] = [
    { createdAt: 30, id: 3, payload: 'c' },
    { createdAt: 20, id: 2, payload: 'b' },
    { createdAt: 10, id: 1, payload: 'a' },
  ];
  const page1 = keysetSeekPage(base, null, 2);
  const mutated: FeedRow[] = [{ createdAt: 40, id: 4, payload: 'new' }, ...base];
  const page2 = keysetSeekPage(mutated, page1.nextCursor, 2);
  assert.deepEqual(
    page1.page.map((r) => r.id),
    [3, 2],
  );
  assert.deepEqual(
    page2.page.map((r) => r.id),
    [1],
  );
});

test('NOT IN subquery returns zero rows when subquery contains a single NULL while NOT EXISTS preserves unmatched rows', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE cust (id INT PRIMARY KEY);
      CREATE TABLE ord (customer_id INT);
      INSERT INTO cust VALUES (1), (2), (3);
      INSERT INTO ord VALUES (1), (NULL);
    `);
    const notIn = await db.query(
      'SELECT id FROM cust WHERE id NOT IN (SELECT customer_id FROM ord);',
    );
    assert.equal(notIn.rows.length, 0);

    const notExists = await db.query<{ id: number }>(
      'SELECT c.id FROM cust c WHERE NOT EXISTS (SELECT 1 FROM ord o WHERE o.customer_id = c.id) ORDER BY c.id;',
    );
    assert.deepEqual(
      notExists.rows.map((r) => r.id),
      [2, 3],
    );
  } finally {
    await db.close();
  }
});

test('PostgreSQL 18 RETURNING OLD and NEW without aliases collapses duplicate status key in JS driver', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE profiles (id INT PRIMARY KEY, status TEXT NOT NULL);
      INSERT INTO profiles VALUES (1, 'pending');
    `);
    const unaliased = await db.query<Record<string, string>>(
      "UPDATE profiles SET status = 'active' WHERE id = 1 RETURNING old.status, new.status;",
    );
    assert.deepEqual(Object.keys(unaliased.rows[0]!), ['status']);
    assert.equal(unaliased.rows[0]!.status, 'active');

    const aliased = await db.query<{ old_status: string; new_status: string }>(
      "UPDATE profiles SET status = 'archived' WHERE id = 1 RETURNING old.status AS old_status, new.status AS new_status;",
    );
    assert.equal(aliased.rows[0]!.old_status, 'active');
    assert.equal(aliased.rows[0]!.new_status, 'archived');
  } finally {
    await db.close();
  }
});
