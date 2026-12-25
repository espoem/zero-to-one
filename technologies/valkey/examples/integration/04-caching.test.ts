import assert from 'node:assert/strict';
import { once } from 'node:events';
import { connect } from 'node:net';
import { after, before, beforeEach, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { ClientSideCache, type GlideClient, type GlideReturnType } from '@valkey/valkey-glide';
import { readThrough } from '../lib/04-cache-aside.ts';
import { encodeCommand } from '../lib/01-resp.ts';
import { host, openClient, port, skip } from './support.ts';

let client: GlideClient;
before(async () => {
  if (!skip) client = await openClient();
});
beforeEach(async () => {
  if (!skip) await client.flushall();
});
after(() => client?.close());

const send = (...words: string[]): Promise<GlideReturnType> => client.customCommand(words);

test('of 100 parallel readers one loads the value', { skip }, async () => {
  let loads = 0;
  const load = async () => {
    loads += 1;
    await sleep(50);
    return 'shoe';
  };
  const values = await Promise.all(
    Array.from({ length: 100 }, () => readThrough(client, 'product:1', load)),
  );
  assert.deepEqual(new Set(values), new Set(['shoe']));
  assert.equal(loads, 1);
  assert.ok(Number(await client.ttl('product:1')) > 50);
});

test('a value that became old during the load is not stored', { skip }, async () => {
  let price = '10';
  const value = await readThrough(client, 'price:1', async () => {
    const read = price;
    price = '12'; // Somebody changes the price and removes the key.
    await client.del(['price:1']);
    return read;
  });
  assert.equal(value, '10', 'this reader gets the value from before the change');
  assert.equal(await client.exists(['price:1']), 0);
  assert.equal(await readThrough(client, 'price:1', async () => price), '12');
});

test('a failed load frees the key at once', { skip }, async () => {
  await assert.rejects(
    readThrough(client, 'k', () => Promise.reject(new Error('database is down'))),
    /database is down/,
  );
  assert.equal(await readThrough(client, 'k', async () => 'v', { leaseMs: 60_000 }), 'v');
});

test('the server tells a tracking client that a key has changed', { skip }, async () => {
  await send('SET', 'user:1', 'Ada');
  const socket = connect({ host, port });
  await once(socket, 'connect');
  let received = '';
  socket.setEncoding('utf8').on('data', (piece: string) => {
    received += piece;
  });
  const commands = [
    encodeCommand('HELLO', '3'),
    encodeCommand('CLIENT', 'TRACKING', 'ON'),
    encodeCommand('GET', 'user:1'),
  ];
  socket.write(Buffer.concat(commands));
  await sleep(50);
  assert.ok(received.endsWith('$3\r\nAda\r\n'));
  received = '';
  await send('SET', 'user:1', 'Bob');
  await send('SET', 'user:1', 'Cyd');
  await sleep(50);
  // One message for two changes: the server forgets the key until the client reads it again.
  assert.equal(received, '>2\r\n$10\r\ninvalidate\r\n*1\r\n$6\r\nuser:1\r\n');
  socket.destroy();
});

test(
  'a client with a local cache reads without the server and sees changes',
  { skip },
  async () => {
    const near = await openClient({
      clientSideCache: new ClientSideCache({
        maxCacheKb: 1024,
        entryTtlMs: 60_000,
        enableMetrics: true,
        serverAssisted: true,
      }),
    });
    await send('SET', 'user:2', 'Ada');
    const gets = async () =>
      /cmdstat_get:calls=(\d+)/.exec(String(await send('INFO', 'commandstats')))?.[1];
    assert.equal(await near.get('user:2'), 'Ada');
    const before = await gets();
    for (let i = 0; i < 100; i += 1) assert.equal(await near.get('user:2'), 'Ada');
    assert.equal(await gets(), before, 'the server saw none of the 100 reads');
    assert.ok((await near.getCacheHitRate()) > 0.9);
    await send('SET', 'user:2', 'Bob');
    await sleep(50);
    assert.equal(await near.get('user:2'), 'Bob');
    near.close();
  },
);

test('the server reports its hottest keys', { skip }, async () => {
  await client.configSet({ 'hotkeys-top-k': '10', 'hotkeys-sampling-percentage': '100' });
  await sleep(1000);
  const end = performance.now() + 2200;
  while (performance.now() < end) {
    await Promise.all([
      ...Array.from({ length: 20 }, () => client.get('home')),
      client.get('product:7'),
      client.get('missing'),
    ]);
  }
  const report = JSON.stringify(await send('HOTKEYS', 'GET'));
  await client.configSet({ 'hotkeys-top-k': '0', 'hotkeys-sampling-percentage': '1' });
  console.log(report);
  assert.match(report, /home/);
  assert.match(report, /missing/, 'keys that do not exist are counted too');
  assert.ok(report.indexOf('home') < report.indexOf('product:7'));
});
