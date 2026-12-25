import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, beforeEach, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  Batch,
  type GlideClient,
  type GlideReturnType,
  IsolatedScope,
  RequestError,
  Script,
} from '@valkey/valkey-glide';
import { openClient, skip } from './support.ts';

let client: GlideClient;
before(async () => {
  if (!skip) client = await openClient({ requestTimeout: 5000 });
});
beforeEach(async () => {
  if (!skip) await client.flushall();
});
after(() => client?.close());

const send = (...words: string[]): Promise<GlideReturnType> => client.customCommand(words);

/** Runs a job on a connection that nobody else uses, as WATCH needs it. */
async function alone<T>(job: (scope: IsolatedScope) => Promise<T>): Promise<T> {
  const scope = await IsolatedScope.acquire(client);
  try {
    return await job(scope);
  } finally {
    scope.release();
  }
}

test('a command that fails inside EXEC does not undo the others', { skip }, async () => {
  await client.set('name', 'Ada');
  const replies = await client.exec(new Batch(true).incr('a').incr('name').incr('b'), false);
  assert.equal(replies?.[0], 1);
  assert.ok(replies?.[1] instanceof RequestError);
  assert.equal(replies?.[2], 1);
  assert.equal(await client.get('a'), '1');
});

test('a command that cannot be queued cancels the transaction', { skip }, async () => {
  const batch = new Batch(true).incr('a').customCommand(['INCR', 'a', 'b', 'c']);
  await assert.rejects(client.exec(batch, true), /wrong number of arguments|EXECABORT|discarded/);
  assert.equal(await client.get('a'), null);
});

test('WATCH cancels EXEC even if the value is the same again', { skip }, async () => {
  await client.set('state', 'open');
  await alone(async (scope) => {
    await scope.watch('state');
    await client.set('state', 'closed');
    await client.set('state', 'open');
    await scope.multi();
    await scope.set('seen', 'yes');
    assert.equal(await scope.exec(), null);
  });
  assert.equal(await client.exists(['seen']), 0);
});

test('EXEC IFEQ replaces WATCH with one round trip less', { skip }, async () => {
  await client.set('version', '1');
  const write = (expected: string, name: string) =>
    alone(async (scope) => {
      await scope.multi();
      await scope.set('version', '2');
      await scope.set('name', name);
      return scope.executeCommand('EXEC', 'IFEQ', 'version', expected);
    });
  assert.notEqual(await write('1', 'Ada'), null);
  assert.equal(await write('1', 'Bob'), null);
  assert.equal(await client.get('name'), 'Ada');
});

test('an error in the middle of a script leaves the first writes in place', { skip }, async () => {
  const code = `redis.call('SET', KEYS[1], 'written'); return redis.call('INCR', KEYS[1])`;
  await assert.rejects(send('EVAL', code, '1', 'k'), /not an integer/);
  assert.equal(await client.get('k'), 'written');
});

test('the script cache can lose a script, and the client loads it again', { skip }, async () => {
  const script = new Script(`return ARGV[1] .. '!'`);
  assert.equal(await client.invokeScript(script, { args: ['hi'] }), 'hi!');
  await assert.rejects(send('EVALSHA', '0'.repeat(40), '0'), /NOSCRIPT|No matching script/i);
  await send('SCRIPT', 'FLUSH');
  assert.equal(await client.invokeScript(script, { args: ['hi'] }), 'hi!');
  script.release();
});

test('a function reserves stock, also when it is called twice', { skip }, async () => {
  const code = await readFile(new URL('../functions/stock.lua', import.meta.url), 'utf8');
  await send('FUNCTION', 'LOAD', 'REPLACE', code);
  await client.set('stock:1', '3');
  const reserve = (id: string, amount: string, seconds = '60') =>
    client.fcall('stock_reserve', ['stock:1', 'reserved:1'], [id, amount, seconds]);
  assert.equal(await reserve('a', '2'), 1);
  assert.equal(await reserve('a', '2'), 1, 'the repetition takes nothing');
  assert.equal(await reserve('b', '2'), -1);
  assert.equal(await reserve('c', '1', '-1'), 0, 'this one has already expired');
  const released = await client.fcall('stock_release_expired', ['stock:1', 'reserved:1'], []);
  assert.equal(released, 1);
  assert.equal(await send('FCALL_RO', 'stock_left', '1', 'stock:1'), 1);
  await assert.rejects(
    send('FCALL_RO', 'stock_release_expired', '2', 'stock:1', 'reserved:1'),
    /write flag/,
  );
  await assert.rejects(reserve('d', '0'), /positive whole numbers/);
});

test('100 parallel buyers never sell more than the stock', { skip }, async () => {
  await client.set('stock:2', '30');
  const answers = await Promise.all(
    Array.from({ length: 100 }, (_, i) =>
      client.fcall('stock_reserve', ['stock:2', 'reserved:2'], [`buyer-${i}`, '1', '60']),
    ),
  );
  assert.equal(answers.filter((left) => Number(left) >= 0).length, 30);
  assert.equal(await client.get('stock:2'), '0');
});

test('a long script blocks all, answers BUSY, and can be stopped', { skip }, async () => {
  await client.configSet({ 'busy-reply-threshold': '100' });
  const other = await openClient({ requestTimeout: 5000 });
  const endless = send('EVAL', 'while true do end', '0').catch((error: Error) => error);
  await sleep(300);
  await assert.rejects(other.get('k'), /BUSY/);
  assert.equal(await other.customCommand(['SCRIPT', 'KILL']), 'OK');
  assert.match(String(await endless), /Script killed/i);
  assert.equal(await other.get('k'), null);
  await client.configSet({ 'busy-reply-threshold': '5000' });
  other.close();
});
