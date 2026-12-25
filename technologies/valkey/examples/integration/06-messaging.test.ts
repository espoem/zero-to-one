import assert from 'node:assert/strict';
import { connect } from 'node:net';
import { after, before, beforeEach, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { Batch, type GlideClient, type GlideReturnType } from '@valkey/valkey-glide';
import { backlog, work } from '../lib/06-worker.ts';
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

async function until(what: string, condition: () => Promise<boolean>): Promise<void> {
  const end = Date.now() + 8000;
  while (!(await condition())) {
    if (Date.now() > end) throw new Error(`timed out waiting until ${what}`);
    await sleep(20);
  }
}

test('a message goes only to those who listen at that moment', { skip }, async () => {
  assert.equal(await client.publish('hello?', 'news'), 0, 'nobody listens');
  const received: string[] = [];
  const listener = await openClient({
    pubsubSubscriptions: {
      channelsAndPatterns: { 0: new Set(['news']) },
      callback: ({ message }) => received.push(String(message)),
    },
  });
  await until('the listener is known', async () => (await client.publish('ping', 'news')) === 1);
  await until('it has arrived', async () => received.length > 0);
  assert.ok(!received.includes('hello?'));
  listener.close();
});

test('LMOVE keeps a job in a second list until it is done', { skip }, async () => {
  await client.lpush('jobs', ['a', 'b']);
  assert.equal(await send('LMOVE', 'jobs', 'working:w1', 'RIGHT', 'LEFT'), 'a');
  // The worker dies here. The job is still there.
  assert.deepEqual(await client.lrange('working:w1', 0, -1), ['a']);
  assert.deepEqual(await client.lrange('jobs', 0, -1), ['b']);
});

test('ACKED deletes an entry only when all groups are done', { skip }, async () => {
  for (const group of ['mail', 'stats'])
    await send('XGROUP', 'CREATE', 's', group, '$', 'MKSTREAM');
  const id = String(await client.xadd('s', [['order', '1']]));
  const remove = (group: string) => send('XACKDEL', 's', group, 'ACKED', 'IDS', '1', id);
  await send('XREADGROUP', 'GROUP', 'mail', 'a', 'STREAMS', 's', '>');
  assert.deepEqual(await remove('mail'), [2], 'stats has not read it');
  await send('XREADGROUP', 'GROUP', 'stats', 'b', 'STREAMS', 's', '>');
  assert.deepEqual(await remove('stats'), [1]);
  assert.equal(await client.xlen('s'), 0);
});

test('XADD with MAXLEN removes entries that nobody has handled', { skip }, async () => {
  await send('XGROUP', 'CREATE', 's', 'g', '$', 'MKSTREAM');
  for (let i = 0; i < 5; i += 1) await send('XADD', 's', 'MAXLEN', '=', '2', '*', 'n', String(i));
  const [batch] = (await client.xreadgroup('g', 'c', { s: '>' })) ?? [];
  assert.equal(Object.keys(batch?.value ?? {}).length, 2);
});

test('two workers handle every job, also after a crash and with a bad job', { skip }, async () => {
  await send('XGROUP', 'CREATE', 'jobs', 'mail', '$', 'MKSTREAM');
  for (let i = 0; i < 40; i += 1) await client.xadd('jobs', [['n', String(i)]]);
  // This consumer takes ten jobs and dies.
  await client.xreadgroup('mail', 'dead', { jobs: '>' }, { count: 10 });

  const done = new Map<string, number>();
  const stop = new AbortController();
  const run = async (consumer: string) => {
    const own = await openClient({ requestTimeout: 3000 });
    await work(own, {
      stream: 'jobs',
      group: 'mail',
      consumer,
      signal: stop.signal,
      takeOverAfterMs: 200,
      maxAttempts: 3,
      handle: async ({ fields }) => {
        const n = fields.get('n') ?? '';
        if (n === '7') throw new Error('cannot be handled');
        done.set(n, (done.get(n) ?? 0) + 1);
      },
    });
    own.close();
  };
  const workers = [run('w1'), run('w2')];
  await until('the bad job is put aside', async () => (await client.xlen('jobs:dead')) === 1);
  await until('all jobs are done', async () => (await backlog(client, 'jobs')).entries === 0);
  stop.abort();
  await Promise.all(workers);
  assert.equal(done.size, 39);
  assert.deepEqual(await backlog(client, 'jobs'), { entries: 0, oldestMs: 0 });
});

test('messages that pile up for a listener end its connection', { skip }, async () => {
  await client.configSet({ 'client-output-buffer-limit': 'pubsub 1mb 1mb 1' });
  const socket = connect({ host, port }).on('error', () => undefined);
  socket.write('SUBSCRIBE flood\r\n');
  await until('the listener is known', async () => (await client.publish('ping', 'flood')) === 1);
  // The server sends nothing during a transaction, so all 3000 messages wait in its buffer.
  const batch = new Batch(true);
  for (let i = 0; i < 3000; i += 1) batch.publish('x'.repeat(1000), 'flood');
  await client.exec(batch, true);
  await until('it is gone', async () => (await client.publish('ping', 'flood')) === 0);
  await client.configSet({ 'client-output-buffer-limit': 'pubsub 32mb 8mb 60' });
  socket.destroy();
});
