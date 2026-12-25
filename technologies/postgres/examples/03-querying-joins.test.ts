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

test('PostgreSQL 19 plans NOT IN as an anti-join only when no NULL is possible', async () => {
  const db = await createTestDatabase();
  const plan = async (): Promise<string> => {
    const { rows } = await db.query<{ 'QUERY PLAN': string }>(
      'EXPLAIN (COSTS OFF) SELECT * FROM parent WHERE id NOT IN (SELECT parent_id FROM child)',
    );
    return rows.map((row) => row['QUERY PLAN']).join('\n');
  };
  try {
    await db.exec(`
      CREATE TABLE parent (id INT PRIMARY KEY);
      CREATE TABLE child (parent_id INT);
      INSERT INTO parent SELECT generate_series(1, 1000);
      INSERT INTO child SELECT generate_series(1, 500);
      ANALYZE parent, child;
    `);
    assert.match(await plan(), /SubPlan/);
    await db.exec('ALTER TABLE child ALTER parent_id SET NOT NULL');
    assert.match(await plan(), /Anti Join/);
  } finally {
    await db.close();
  }
});

test('ON CONFLICT DO SELECT returns the existing row without changing it', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(
      "CREATE TABLE tags (id INT PRIMARY KEY, name TEXT UNIQUE); INSERT INTO tags VALUES (1, 'sql')",
    );
    const { rows } = await db.query(
      "INSERT INTO tags VALUES (2, 'sql') ON CONFLICT (name) DO SELECT RETURNING id, name",
    );
    assert.deepEqual(rows, [{ id: 1, name: 'sql' }]);
  } finally {
    await db.close();
  }
});

test('an alias from SELECT is unknown in WHERE and known in ORDER BY', async () => {
  const db = await createTestDatabase();
  try {
    const query = 'SELECT n * 2 AS twice FROM generate_series(1, 3) n';
    await assert.rejects(db.query(`${query} WHERE twice > 2`), /"twice" does not exist/);
    const { rows } = await db.query(`${query} ORDER BY twice DESC LIMIT 1`);
    assert.deepEqual(rows, [{ twice: 6 }]);
    await assert.rejects(
      db.query('SELECT n FROM generate_series(1, 3) n WHERE count(*) > 1 GROUP BY n'),
      /aggregate functions are not allowed in WHERE/,
    );
  } finally {
    await db.close();
  }
});

test('a filter in WHERE drops the unmatched rows of a LEFT JOIN', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE customers (id INT, name TEXT);
      CREATE TABLE orders (id INT, customer_id INT, status TEXT);
      INSERT INTO customers VALUES (1, 'Ada'), (2, 'Ben');
      INSERT INTO orders VALUES (10, 1, 'paid');
    `);
    const join = 'SELECT name, o.id FROM customers c LEFT JOIN orders o ON o.customer_id = c.id';
    const wrong = await db.query(`${join} WHERE o.status = 'paid' ORDER BY name`);
    assert.deepEqual(wrong.rows, [{ name: 'Ada', id: 10 }]);
    const right = await db.query(`${join} AND o.status = 'paid' ORDER BY name`);
    assert.deepEqual(right.rows, [
      { name: 'Ada', id: 10 },
      { name: 'Ben', id: null },
    ]);
  } finally {
    await db.close();
  }
});

test('joining two child tables doubles both sums', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE lines (order_id INT, price INT);
      CREATE TABLE payments (order_id INT, amount INT);
      INSERT INTO lines VALUES (1, 30), (1, 70);
      INSERT INTO payments VALUES (1, 40), (1, 60);
    `);
    const wrong = await db.query(`SELECT sum(price)::int AS total, sum(amount)::int AS paid
      FROM lines JOIN payments USING (order_id)`);
    assert.deepEqual(wrong.rows, [{ total: 200, paid: 200 }]);
    const right = await db.query(`SELECT total, paid
      FROM (SELECT order_id, sum(price)::int AS total FROM lines GROUP BY order_id) l
      JOIN (SELECT order_id, sum(amount)::int AS paid FROM payments GROUP BY order_id) p
        USING (order_id)`);
    assert.deepEqual(right.rows, [{ total: 100, paid: 100 }]);
  } finally {
    await db.close();
  }
});

/** Two copies of a and b, one c, and two rows without an e-mail address. */
const contacts = `
  CREATE TABLE contacts (id INT PRIMARY KEY, email TEXT, created_at DATE NOT NULL);
  INSERT INTO contacts VALUES
    (1, 'a', '2026-01-01'), (2, 'a', '2026-02-01'), (3, 'b', '2026-01-01'), (4, 'b', '2026-01-01'),
    (5, 'c', '2026-01-01'), (6, NULL, '2026-01-01'), (7, NULL, '2026-02-01');
`;

test('ROW_NUMBER keeps the newest row of each group and treats NULL keys as duplicates', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(contacts);
    const batch = `
      WITH ranked AS (
        SELECT id, ROW_NUMBER() OVER (PARTITION BY email ORDER BY created_at DESC, id DESC) AS copy
        FROM contacts
      )
      DELETE FROM contacts WHERE id IN (SELECT id FROM ranked WHERE copy > 1 LIMIT 2)`;
    assert.equal((await db.query(batch)).affectedRows, 2);
    assert.equal((await db.query(batch)).affectedRows, 1);
    assert.equal((await db.query(batch)).affectedRows, 0);
    const { rows } = await db.query<{ id: number }>('SELECT id FROM contacts ORDER BY id');
    assert.deepEqual(
      rows.map((row) => row.id),
      [2, 4, 5, 7],
    );
  } finally {
    await db.close();
  }
});

test('DELETE USING with = keeps rows whose key is NULL, and only NULLS NOT DISTINCT forbids them', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(contacts);
    await assert.rejects(db.query('CREATE UNIQUE INDEX ON contacts (email)'), { code: '23505' });
    await db.query(`
      DELETE FROM contacts AS old USING contacts AS new
      WHERE old.email = new.email AND (old.created_at, old.id) < (new.created_at, new.id)`);
    const { rows } = await db.query<{ id: number }>('SELECT id FROM contacts ORDER BY id');
    assert.deepEqual(
      rows.map((row) => row.id),
      [2, 4, 5, 6, 7],
    );
    await db.query('CREATE UNIQUE INDEX plain ON contacts (email)');
    await assert.rejects(
      db.query('CREATE UNIQUE INDEX strict ON contacts (email) NULLS NOT DISTINCT'),
      { code: '23505' },
    );
    await db.query('DELETE FROM contacts WHERE id = 6');
    await db.query('CREATE UNIQUE INDEX strict ON contacts (email) NULLS NOT DISTINCT');
    await db.query('ALTER TABLE contacts ADD CONSTRAINT one_email UNIQUE USING INDEX strict');
    await assert.rejects(db.query(`INSERT INTO contacts VALUES (8, NULL, '2026-03-01')`), {
      code: '23505',
    });
  } finally {
    await db.close();
  }
});
