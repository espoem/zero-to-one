import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, beforeEach, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import type { GlideClient, GlideReturnType } from '@valkey/valkey-glide';
import { DifferentRequest, InProgress, once } from '../lib/07-once.ts';
import { openClient, skip } from './support.ts';

let client: GlideClient;
before(async () => {
  if (!skip) client = await openClient();
});
beforeEach(async () => {
  if (skip) return;
  await client.flushall();
  const code = await readFile(new URL('../functions/coordination.lua', import.meta.url), 'utf8');
  await client.customCommand(['FUNCTION', 'LOAD', 'REPLACE', code]);
});
after(() => client?.close());

const send = (...words: string[]): Promise<GlideReturnType> => client.customCommand(words);
const lock = (ms: number) =>
  client.fcall('lock_acquire', ['lock:report', 'lock:report:tokens'], [String(ms)]);

test('only one of many clients gets the lock, and only its holder frees it', { skip }, async () => {
  const answers = await Promise.all(Array.from({ length: 20 }, () => lock(5000)));
  assert.deepEqual(
    answers.filter((token) => token !== 0),
    [1],
  );
  assert.equal(await client.delifeq('lock:report', '99'), false);
  assert.equal(await client.delifeq('lock:report', '1'), true);
  assert.equal(await lock(5000), 2);
});

test('a holder can extend its own lock, but not one that it has lost', { skip }, async () => {
  assert.equal(await lock(100), 1);
  const extend = (token: string) => send('SET', 'lock:report', token, 'IFEQ', token, 'PX', '5000');
  assert.equal(await extend('1'), 'OK');
  assert.ok(Number(await client.pttl('lock:report')) > 4000);
  await client.del(['lock:report']);
  await lock(5000);
  assert.equal(await extend('1'), null);
});

test('INCREX limits requests per window in one command', { skip }, async () => {
  const request = () => send('INCREX', 'limit:ada', 'EX', '60', 'ENX', 'UBOUND', '3');
  const answers = await Promise.all(Array.from({ length: 5 }, request));
  assert.deepEqual(answers, [
    [1, 1],
    [2, 1],
    [3, 1],
    [3, 0],
    [3, 0],
  ]);
  assert.ok(Number(await client.ttl('limit:ada')) > 55);
});

test('the function for GCRA allows a burst and then says how long to wait', { skip }, async () => {
  const request = () => client.fcall('gcra_request', ['limit:bob'], ['200', '3']);
  const answers = await Promise.all(Array.from({ length: 5 }, request));
  assert.deepEqual(answers.slice(0, 3), [0, 0, 0]);
  const wait = Number(answers[4]);
  assert.ok(wait > 100 && wait <= 200, `${wait}`);
  await sleep(wait + 5);
  assert.equal(await request(), 0);
  await sleep(800);
  assert.equal(await client.exists(['limit:bob']), 0, 'an idle caller needs no memory');
});

test(
  'a request with a key runs once, and a repetition gets the same answer',
  { skip },
  async () => {
    let payments = 0;
    const pay = (fingerprint = 'order 1, 20 EUR') =>
      once(client, 'idem:k1', { fingerprint }, async () => {
        payments += 1;
        await sleep(50);
        return `payment ${payments}`;
      });
    const [first, second] = await Promise.allSettled([pay(), pay()]);
    assert.equal(first.status, 'fulfilled');
    assert.ok(second.status === 'rejected' && second.reason instanceof InProgress);
    assert.equal(await pay(), 'payment 1');
    assert.equal(payments, 1);
    await assert.rejects(pay('order 1, 99 EUR'), DifferentRequest);
  },
);

test('a failed request can be repeated with the same key', { skip }, async () => {
  const run = (work: () => Promise<string>) => once(client, 'idem:k2', { fingerprint: 'f' }, work);
  await assert.rejects(
    run(() => Promise.reject(new Error('provider is down'))),
    /provider/,
  );
  assert.equal(await run(async () => 'ok'), 'ok');
});
