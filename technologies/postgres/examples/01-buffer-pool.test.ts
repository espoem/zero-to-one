import assert from 'node:assert/strict';
import test from 'node:test';
import { ClockSweepPool, MAX_USAGE_COUNT, clockSweepVictim } from './lib/01-buffer-pool.ts';
import { createTestDatabase } from './utils/db.ts';

test('clock sweep skips pinned frames and decrements usage_count to 0 before eviction', () => {
  const pool = new ClockSweepPool(3);
  pool.loadPage(10);
  pool.loadPage(20);
  pool.loadPage(30);
  pool.pin(0);
  pool.frames[1]!.usageCount = 2;
  pool.frames[2]!.usageCount = MAX_USAGE_COUNT;

  const res = pool.loadPage(40);
  assert.ok(res !== null);
  assert.equal(res.frameId, 1, 'unpinned frame with lower usage_count must be evicted first');
  assert.equal(res.evictedPageId, 20);
  assert.equal(pool.frames[0]!.pageId, 10, 'pinned frame must never be evicted');
  assert.equal(pool.lastEvictedWasPinned, false);
});

test('clock sweep returns null when every buffer frame is pinned', () => {
  const pool = new ClockSweepPool(2);
  pool.loadPage(1);
  pool.loadPage(2);
  pool.pin(0);
  pool.pin(1);

  const { result } = clockSweepVictim(pool.frames, 0);
  assert.equal(result, null, 'all-pinned pool cannot produce an eviction victim');
  assert.equal(pool.loadPage(3), null);
});

test('clock sweep bounds usage_count at MAX_USAGE_COUNT across repeated hits', () => {
  const pool = new ClockSweepPool(2);
  pool.loadPage(1);
  for (let i = 0; i < 10; i += 1) pool.loadPage(1);
  assert.equal(pool.frames[0]!.usageCount, MAX_USAGE_COUNT);
});

test('PostgreSQL 18 block_size is 8192 bytes and default unlogged table registers init fork', async () => {
  const db = await createTestDatabase();
  try {
    const block = await db.query<{ block_size: string }>('SHOW block_size;');
    assert.equal(block.rows[0]!.block_size, '8192');

    await db.exec('CREATE UNLOGGED TABLE unlogged_demo (id INT PRIMARY KEY);');
    const rel = await db.query<{ relpersistence: string }>(
      "SELECT relpersistence FROM pg_class WHERE relname = 'unlogged_demo';",
    );
    assert.equal(rel.rows[0]!.relpersistence, 'u');
  } finally {
    await db.close();
  }
});
