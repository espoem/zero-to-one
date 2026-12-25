import assert from 'node:assert/strict';
import { once } from 'node:events';
import { connect } from 'node:net';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { Batch, type GlideClient, RequestError, TimeoutError } from '@valkey/valkey-glide';
import { encodeCommand, type Reply, ReplyError, ReplyReader } from '../lib/01-resp.ts';
import { cli, host, openClient, port, skip } from './support.ts';

let client: GlideClient;
before(async () => {
  if (skip) return;
  client = await openClient();
  await client.flushall();
});
after(() => client?.close());

/** Sends bytes on a plain socket and returns the first `count` replies. */
async function talk(bytes: Buffer, count: number): Promise<Reply[]> {
  const socket = connect({ host, port });
  await once(socket, 'connect');
  socket.write(bytes);
  const reader = new ReplyReader();
  const replies: Reply[] = [];
  for await (const piece of socket) {
    replies.push(...reader.push(piece));
    if (replies.length >= count) break;
  }
  return replies;
}

test('our own protocol code can talk to the server', { skip }, async () => {
  const commands = [
    encodeCommand('SET', 'city', 'Žilina'),
    encodeCommand('GET', 'city'),
    encodeCommand('GET', 'nothing'),
    encodeCommand('INCR', 'city'),
  ];
  assert.deepEqual(await talk(Buffer.concat(commands), 4), [
    'OK',
    'Žilina',
    null,
    new ReplyError('ERR value is not an integer or out of range'),
  ]);
});

test('RESP3 answers with a map where RESP2 answers with a flat list', { skip }, async () => {
  await client.hset('user:1', { name: 'Ada', city: 'London' });
  const [flat] = await talk(encodeCommand('HGETALL', 'user:1'), 1);
  assert.deepEqual(flat, ['name', 'Ada', 'city', 'London']);
  const replies = await talk(
    Buffer.concat([encodeCommand('HELLO', '3'), encodeCommand('HGETALL', 'user:1')]),
    2,
  );
  assert.deepEqual(
    replies[1],
    new Map([
      ['name', 'Ada'],
      ['city', 'London'],
    ]),
  );
});

test('a client that looks for the version must read valkey_version', { skip }, () => {
  const info = cli('INFO', 'server');
  assert.match(info, /^redis_version:7\.2\.4\r?$/m);
  assert.match(info, /^server_name:valkey\r?$/m);
  assert.match(info, /^valkey_version:9\.2\.\d+\r?$/m);
});

test('a command that does not fit the type fails and changes nothing', { skip }, async () => {
  await client.set('greeting', 'hello');
  await assert.rejects(client.lpush('greeting', ['x']), (error) => {
    assert.ok(error instanceof RequestError);
    assert.match(error.message, /WRONGTYPE/);
    return true;
  });
  assert.equal(await client.get('greeting'), 'hello');
});

test('INCR from many clients loses no step', { skip }, async () => {
  const clients = await Promise.all(Array.from({ length: 5 }, () => openClient()));
  await Promise.all(
    clients.flatMap((each) => Array.from({ length: 200 }, () => each.incr('visits'))),
  );
  for (const each of clients) each.close();
  assert.equal(await client.get('visits'), '1000');
});

test('a pipeline is not a transaction', { skip }, async () => {
  await client.del(['a', 'b']);
  const pipeline = new Batch(false).set('a', '1').lpush('a', ['x']).set('b', '2');
  const replies = await client.exec(pipeline, false);
  assert.equal(replies?.length, 3);
  assert.ok(replies[1] instanceof RequestError);
  assert.equal(await client.get('b'), '2', 'the command after the error ran');
});

test('a slow command makes every other client wait', { skip }, async () => {
  const patient = await openClient({ requestTimeout: 2000 });
  const started = performance.now();
  const slow = patient.customCommand(['DEBUG', 'SLEEP', '0.4']);
  await sleep(50);
  const other = await openClient({ requestTimeout: 2000 });
  await other.get('visits');
  const waited = performance.now() - started;
  await slow;
  patient.close();
  other.close();
  assert.ok(waited > 300, `waited ${waited} ms`);
});

test('a timeout in the client does not cancel the command', { skip }, async () => {
  const patient = await openClient({ requestTimeout: 2000 });
  await client.del(['late']);
  const slow = patient.customCommand(['DEBUG', 'SLEEP', '0.6']);
  await sleep(50);
  // The default limit of GLIDE is 250 ms, and the server is busy for longer.
  await assert.rejects(client.set('late', 'written'), TimeoutError);
  await slow;
  await sleep(50);
  assert.equal(await patient.get('late'), 'written');
  patient.close();
});
