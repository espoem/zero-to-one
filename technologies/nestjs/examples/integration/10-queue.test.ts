import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { NestFactory } from '@nestjs/core';
import { InvoicesModule, InvoicesService, Mailbox } from '../apps/10-queue.ts';
import { emptyDatabase } from './postgres.ts';

test('a queue repeats failed jobs, gives up on hopeless ones and ignores duplicates', async (t) => {
  const url = await emptyDatabase(t);
  if (!url) return;
  const app = await NestFactory.createApplicationContext(InvoicesModule.forRoot(url), {
    logger: false,
    abortOnError: false,
  });
  t.after(() => app.close());
  const invoices = app.get(InvoicesService);
  for (const booking of [1, 13, -1, 1]) await invoices.request(booking);

  const limit = Date.now() + 20_000;
  let counts = await invoices.counts();
  while ((counts.completed ?? 0) + (counts.failed ?? 0) < 3) {
    assert.ok(Date.now() < limit, JSON.stringify(counts));
    await sleep(20);
    counts = await invoices.counts();
  }
  assert.deepEqual([counts.completed, counts.failed], [2, 1]);
  const { attempts, sent } = app.get(Mailbox);
  assert.deepEqual(sent.toSorted(), [1, 13]);
  assert.deepEqual(attempts.toSorted(), ['-1/0', '1/0', '13/0', '13/1', '13/2']);
});
