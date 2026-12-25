import assert from 'node:assert/strict';
import test from 'node:test';
import { createTestDatabase } from './utils/db.ts';

test('float8 0.1 + 0.2 diverges from 0.3 while numeric evaluates exact equality', async () => {
  const db = await createTestDatabase();
  try {
    const res = await db.query<{ float_eq: boolean; num_eq: boolean }>(
      'SELECT (0.1::float8 + 0.2::float8) = 0.3::float8 AS float_eq, (0.1::numeric + 0.2::numeric) = 0.3::numeric AS num_eq;',
    );
    assert.equal(res.rows[0]!.float_eq, false);
    assert.equal(res.rows[0]!.num_eq, true);
  } finally {
    await db.close();
  }
});

test('NOT VALID check constraint allows pre-existing violation while blocking new violating inserts', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE ledger_entries (id INT PRIMARY KEY, amount NUMERIC(10, 2) NOT NULL);
      INSERT INTO ledger_entries VALUES (1, -5.00);
      ALTER TABLE ledger_entries ADD CONSTRAINT chk_positive CHECK (amount > 0) NOT VALID;
    `);

    await assert.rejects(
      db.query('INSERT INTO ledger_entries VALUES (2, -1.00);'),
      /violates check constraint/i,
    );

    const meta = await db.query<{ convalidated: boolean }>(
      "SELECT convalidated FROM pg_constraint WHERE conname = 'chk_positive';",
    );
    assert.equal(meta.rows[0]!.convalidated, false);

    await assert.rejects(
      db.query('ALTER TABLE ledger_entries VALIDATE CONSTRAINT chk_positive;'),
      /violated by some row/i,
    );
  } finally {
    await db.close();
  }
});

test('aborted transaction does not recycle allocated sequence values leaving a permanent gap', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE seq_gap_demo (
        id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
        label TEXT NOT NULL
      );
      INSERT INTO seq_gap_demo (label) VALUES ('first');
    `);

    await assert.rejects(
      db.exec(`
        BEGIN;
        INSERT INTO seq_gap_demo (label) VALUES ('aborted');
        SELECT 1 / 0;
        COMMIT;
      `),
    );
    await db.exec('ROLLBACK;');

    await db.exec("INSERT INTO seq_gap_demo (label) VALUES ('after_abort');");
    const rows = await db.query<{ id: string; label: string }>(
      'SELECT id::text, label FROM seq_gap_demo ORDER BY id ASC;',
    );
    assert.deepEqual(
      rows.rows.map((r) => [Number(r.id), r.label]),
      [
        [1, 'first'],
        [3, 'after_abort'],
      ],
    );
  } finally {
    await db.close();
  }
});

test('PostgreSQL 18 virtual generated column computes on read and rejects direct inserts', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE virt_items (
        id INT PRIMARY KEY,
        price NUMERIC(10, 2) NOT NULL,
        qty INT NOT NULL,
        total NUMERIC(12, 2) GENERATED ALWAYS AS (price * qty) VIRTUAL
      );
      INSERT INTO virt_items (id, price, qty) VALUES (1, 12.50, 4);
    `);
    const res = await db.query<{ total: string }>('SELECT total FROM virt_items WHERE id = 1;');
    assert.equal(Number(res.rows[0]!.total), 50);

    await assert.rejects(
      db.query('INSERT INTO virt_items (id, price, qty, total) VALUES (2, 1, 1, 99);'),
      /cannot insert a non-DEFAULT value/i,
    );
  } finally {
    await db.close();
  }
});

test('a virtual generated column cannot be indexed, its expression can', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec('CREATE TABLE v (a INT, doubled INT GENERATED ALWAYS AS (a * 2) VIRTUAL)');
    await assert.rejects(db.query('CREATE INDEX ON v (doubled)'), { code: '0A000' });
    await assert.rejects(db.query('CREATE INDEX ON v ((doubled))'), { code: '0A000' });
    await db.query('CREATE INDEX ON v ((a * 2))');

    // The planner reads a virtual column as its expression with a cast to the type of the column.
    await db.exec(`
      CREATE TABLE w (price NUMERIC(10, 2), qty INT,
        total NUMERIC(12, 2) GENERATED ALWAYS AS (price * qty) VIRTUAL);
      INSERT INTO w SELECT g, 1 FROM generate_series(1, 5000) g;
      CREATE INDEX without_cast ON w ((price * qty));
      ANALYZE w;
    `);
    const plan = async (): Promise<string> =>
      JSON.stringify((await db.query('EXPLAIN SELECT * FROM w WHERE total = 5')).rows);
    assert.match(await plan(), /Seq Scan/);
    await db.exec('CREATE INDEX with_cast ON w (((price * qty)::numeric(12, 2))); ANALYZE w');
    assert.match(await plan(), /with_cast/);
  } finally {
    await db.close();
  }
});

test('a deferrable foreign key lets two tables refer to each other', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE accounts (account_id INT PRIMARY KEY, owner_id INT NOT NULL);
      CREATE TABLE account_owners (
        owner_id INT PRIMARY KEY, account_id INT NOT NULL REFERENCES accounts);
      ALTER TABLE accounts ADD CONSTRAINT fk_owner FOREIGN KEY (owner_id)
        REFERENCES account_owners DEFERRABLE INITIALLY DEFERRED;
      BEGIN;
      INSERT INTO accounts VALUES (101, 501);
      INSERT INTO account_owners VALUES (501, 101);
      COMMIT;
    `);
    await db.exec('BEGIN; INSERT INTO accounts VALUES (102, 502)');
    await assert.rejects(db.query('COMMIT'), { code: '23503', constraint: 'fk_owner' });
  } finally {
    await db.close();
  }
});

test('deleting a parent takes no lock that blocks other writes to the child', async () => {
  const db = await createTestDatabase();
  const locks = async (table: string): Promise<string[]> => {
    const { rows } = await db.query<{ mode: string }>(
      'SELECT mode FROM pg_locks WHERE relation = $1::regclass ORDER BY mode',
      [table],
    );
    return rows.map(({ mode }) => mode);
  };
  try {
    await db.exec(`
      CREATE TABLE parent (id INT PRIMARY KEY);
      CREATE TABLE child (parent_id INT REFERENCES parent);
      CREATE TABLE later (parent_id INT);
      INSERT INTO parent VALUES (1), (2);
      INSERT INTO child VALUES (1);
    `);
    await db.exec('BEGIN; DELETE FROM parent WHERE id = 2');
    assert.deepEqual(await locks('child'), ['RowShareLock']);
    await db.exec('ROLLBACK; BEGIN');
    await db.exec('ALTER TABLE later ADD FOREIGN KEY (parent_id) REFERENCES parent');
    for (const table of ['later', 'parent']) {
      const held = await locks(table);
      assert.ok(held.includes('ShareRowExclusiveLock'), `${table}: ${held.join()}`);
      assert.ok(!held.includes('AccessExclusiveLock'), `${table}: ${held.join()}`);
    }
    await db.exec('ROLLBACK');
  } finally {
    await db.close();
  }
});

test('PostgreSQL 19 compresses large values with lz4 by default', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec("CREATE TABLE docs (t TEXT); INSERT INTO docs VALUES (repeat('abc', 20000))");
    const { rows } = await db.query<{ method: string }>(
      'SELECT pg_column_compression(t) AS method FROM docs',
    );
    assert.equal(rows[0]!.method, 'lz4');
  } finally {
    await db.close();
  }
});

test('splitting a table by its dependencies loses no row and allows one place per fact', async () => {
  const db = await createTestDatabase();
  try {
    await db.exec(`
      CREATE TABLE wide (order_id INT, product_id INT, quantity INT, product_name TEXT,
        customer_id INT, customer_city TEXT, PRIMARY KEY (order_id, product_id));
      INSERT INTO wide VALUES (1, 1, 2, 'pen', 7, 'Brno'), (1, 2, 1, 'ink', 7, 'Brno'),
        (2, 1, 5, 'pen', 8, 'Praha');

      CREATE TABLE customers (id INT PRIMARY KEY, city TEXT NOT NULL);
      CREATE TABLE products (id INT PRIMARY KEY, name TEXT NOT NULL);
      CREATE TABLE orders (id INT PRIMARY KEY, customer_id INT NOT NULL REFERENCES customers);
      CREATE TABLE lines (order_id INT REFERENCES orders, product_id INT REFERENCES products,
        quantity INT NOT NULL, PRIMARY KEY (order_id, product_id));
      INSERT INTO customers SELECT DISTINCT customer_id, customer_city FROM wide;
      INSERT INTO products SELECT DISTINCT product_id, product_name FROM wide;
      INSERT INTO orders SELECT DISTINCT order_id, customer_id FROM wide;
      INSERT INTO lines SELECT order_id, product_id, quantity FROM wide;
    `);
    const joined = `SELECT l.order_id, l.product_id, l.quantity, p.name, o.customer_id, c.city
      FROM lines l JOIN orders o ON o.id = l.order_id JOIN products p ON p.id = l.product_id
      JOIN customers c ON c.id = o.customer_id`;
    const difference = await db.query(
      `(TABLE wide EXCEPT ${joined}) UNION ALL (${joined} EXCEPT TABLE wide)`,
    );
    assert.deepEqual(difference.rows, []);

    // The wide table accepts two cities for one customer. The split one has a single place.
    await db.query("UPDATE wide SET customer_city = 'Plzeň' WHERE order_id = 1 AND product_id = 1");
    const cities = 'SELECT count(DISTINCT customer_city)::int AS n FROM wide WHERE customer_id = 7';
    assert.deepEqual((await db.query(cities)).rows, [{ n: 2 }]);
    await assert.rejects(db.query("INSERT INTO customers VALUES (7, 'Plzeň')"), /customers_pkey/);
  } finally {
    await db.close();
  }
});
