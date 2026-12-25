import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { Admin, Producer, stringSerializers } from '@platformatic/kafka';
import { decodeRecordBatch } from '../lib/02-record-batch.ts';
import { bootstrap, createTopic, inBroker, readAll, skip, until } from './support.ts';

const admin = new Admin({ clientId: 'admin', bootstrapBrokers: [bootstrap] });
const producer = new Producer({
  clientId: 'producer',
  bootstrapBrokers: [bootstrap],
  serializers: stringSerializers,
});
after(() => Promise.all([admin.close(), producer.close()]));

/** Timestamp -2 asks for the log start offset. */
async function listOffset(topic: string, timestamp: bigint): Promise<bigint> {
  const [listed] = await admin.listOffsets({
    topics: [{ name: topic, partitions: [{ partitionIndex: 0, timestamp }] }],
  });
  return listed!.partitions[0]!.offset;
}

test('our decoder reads the first batch of a real segment file', { skip }, async () => {
  const topic = await createTopic(admin, 1);
  await producer.send({
    messages: [
      { topic, key: 'order-1', value: 'created', headers: new Map([['source', 'web']]) },
      { topic, key: 'order-1', value: 'paid' },
    ],
  });
  const segment = inBroker('cat', `/var/lib/kafka/data/${topic}-0/00000000000000000000.log`);
  const batch = decodeRecordBatch(segment);
  assert.equal(batch.sizeInBytes, segment.length);
  assert.deepEqual(batch.offsets, [0n, 1n]);
  assert.deepEqual(
    batch.records.map((r) => [r.key?.toString(), r.value?.toString()]),
    [
      ['order-1', 'created'],
      ['order-1', 'paid'],
    ],
  );
  assert.deepEqual(
    batch.records[0]!.headers.map(([name, value]) => [name, value?.toString()]),
    [['source', 'web']],
  );
});

test('compaction keeps the latest value per key and leaves offset gaps', { skip }, async () => {
  const topic = await createTopic(admin, 1, {
    'cleanup.policy': 'compact',
    'segment.ms': '500',
    'min.cleanable.dirty.ratio': '0.01',
  });
  const send = (key: string, value: string) => producer.send({ messages: [{ topic, key, value }] });
  for (const value of ['1', '2', '3']) await send('a', value);
  await send('b', '1');
  await sleep(700);
  await send('c', '1'); // A new record rolls the old segment, which can then be cleaned.

  let records = await readAll(topic, `compact-${topic}`);
  await until('the cleaner has run', async () => {
    records = await readAll(topic, `compact-${topic}-${Date.now()}`);
    return records.length === 3;
  });
  assert.deepEqual(
    records.map((r) => [r.offset, r.key, r.value]),
    [
      [2, 'a', '3'],
      [3, 'b', '1'],
      [4, 'c', '1'],
    ],
  );
});

test('a compacted topic refuses a record without a key', { skip }, async () => {
  const topic = await createTopic(admin, 1, { 'cleanup.policy': 'compact' });
  await assert.rejects(producer.send({ messages: [{ topic, value: 'no key' }] }));
  assert.deepEqual(await readAll(topic, `keyless-${topic}`), []);
});

test('new records postpone retention and an idle topic becomes empty', { skip }, async () => {
  const topic = await createTopic(admin, 1, { 'retention.ms': '1000' });
  const start = () => listOffset(topic, -2n);
  for (let i = 0; i < 10; i += 1) {
    await producer.send({ messages: [{ topic, value: String(i) }] });
    await sleep(300);
  }
  assert.equal(await start(), 0n, 'three seconds of traffic outlive one second of retention');
  await until('the active segment is deleted', async () => (await start()) === 10n);
});

test('retention deletes whole closed segments', { skip }, async () => {
  // Long enough that a busy machine still sees the first segment before it expires.
  const topic = await createTopic(admin, 1, { 'segment.ms': '500', 'retention.ms': '5000' });
  const send = (value: string) => producer.send({ messages: [{ topic, value }] });
  await send('old-1');
  await send('old-2');
  await sleep(700);
  await send('new');
  const start = () => listOffset(topic, -2n);
  assert.equal(await start(), 0n);
  await until('the first segment is gone', async () => (await start()) >= 2n);
});
