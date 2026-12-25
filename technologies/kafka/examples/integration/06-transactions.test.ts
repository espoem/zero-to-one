import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { inspect } from 'node:util';
import {
  Admin,
  Consumer,
  FetchIsolationLevels,
  Producer,
  stringDeserializers,
  stringSerializers,
} from '@platformatic/kafka';
import { bootstrap, createTopic, skip } from './support.ts';

const admin = new Admin({ clientId: 'admin', bootstrapBrokers: [bootstrap] });
const plain = new Producer({
  clientId: 'plain',
  bootstrapBrokers: [bootstrap],
  serializers: stringSerializers,
});
const transactional = (transactionalId: string) =>
  new Producer({
    clientId: transactionalId,
    bootstrapBrokers: [bootstrap],
    serializers: stringSerializers,
    idempotent: true,
    transactionalId,
  });
const newConsumer = (groupId: string) =>
  new Consumer({
    clientId: groupId,
    groupId,
    bootstrapBrokers: [bootstrap],
    deserializers: stringDeserializers,
  });
after(() => Promise.all([admin.close(), plain.close()]));

let readers = 0;
async function read(topic: string, isolationLevel: number): Promise<[bigint, string][]> {
  readers += 1;
  const consumer = newConsumer(`reader-${topic}-${readers}`);
  const stream = await consumer.consume({
    topics: [topic],
    mode: 'earliest',
    isolationLevel,
    maxFetches: 3,
    maxWaitTime: 200,
  });
  const records: [bigint, string][] = [];
  for await (const record of stream) records.push([record.offset, record.value]);
  await consumer.close(true);
  return records;
}
const { READ_COMMITTED, READ_UNCOMMITTED } = FetchIsolationLevels;

test('aborted records are stored and markers use offsets', { skip }, async () => {
  const topic = await createTopic(admin, 1);
  const producer = transactional(`tx-${topic}`);
  const first = await producer.beginTransaction();
  await first.send({ messages: [{ topic, value: 'aborted' }] });
  await first.abort();
  const second = await producer.beginTransaction();
  await second.send({ messages: [{ topic, value: 'committed' }] });
  await second.commit();
  await producer.close();
  assert.deepEqual(await read(topic, READ_COMMITTED), [[2n, 'committed']]);
  assert.deepEqual(await read(topic, READ_UNCOMMITTED), [
    [0n, 'aborted'],
    [2n, 'committed'],
  ]);
});

test('an open transaction hides later plain records', { skip }, async () => {
  const topic = await createTopic(admin, 1);
  const producer = transactional(`tx-${topic}`);
  const transaction = await producer.beginTransaction();
  await transaction.send({ messages: [{ topic, value: 'open' }] });
  await plain.send({ messages: [{ topic, value: 'plain' }] });
  assert.deepEqual(await read(topic, READ_COMMITTED), []);
  await transaction.abort();
  assert.deepEqual(await read(topic, READ_COMMITTED), [[1n, 'plain']]);
  await producer.close();
});

test('a second producer with the same transactional ID fences the first', { skip }, async () => {
  const topic = await createTopic(admin, 1);
  const old = transactional(`tx-${topic}`);
  const abandoned = await old.beginTransaction();
  await abandoned.send({ messages: [{ topic, value: 'old' }] });
  const current = transactional(`tx-${topic}`);
  const transaction = await current.beginTransaction();
  await transaction.send({ messages: [{ topic, value: 'new' }] });
  await transaction.commit();
  await assert.rejects(abandoned.commit(), (error: Error) =>
    /FENCED|INVALID_PRODUCER_EPOCH/.test(inspect(error, { depth: 10 })),
  );
  assert.deepEqual(
    (await read(topic, READ_COMMITTED)).map(([, value]) => value),
    ['new'],
  );
  await old.close(true);
  await current.close();
});

test('a failed attempt leaves no output and its input is read again', { skip }, async () => {
  const input = await createTopic(admin, 1);
  const output = await createTopic(admin, 1);
  await plain.send({ messages: ['1', '2', '3'].map((value) => ({ topic: input, value })) });

  const run = async (failAt: string | null) => {
    const producer = transactional(`tx-${input}`);
    const consumer = newConsumer(`group-${input}`);
    const stream = await consumer.consume({
      topics: [input],
      mode: 'committed',
      fallbackMode: 'earliest',
      isolationLevel: READ_COMMITTED,
      autocommit: false,
      maxFetches: 3,
      maxWaitTime: 200,
    });
    try {
      for await (const message of stream) {
        const transaction = await producer.beginTransaction();
        try {
          await transaction.addConsumer(consumer);
          await transaction.send({
            messages: [{ topic: output, value: String(Number(message.value) * 10) }],
          });
          await transaction.addOffset(message);
          if (message.value === failAt) throw new Error('crash');
          await transaction.commit();
        } catch (error) {
          await transaction.abort();
          throw error;
        }
      }
    } finally {
      await consumer.close(true);
      await producer.close();
    }
  };

  await assert.rejects(run('2'), /crash/);
  await run(null);
  const committed = (await read(output, READ_COMMITTED)).map(([, value]) => value);
  const everything = (await read(output, READ_UNCOMMITTED)).map(([, value]) => value);
  assert.deepEqual(committed, ['10', '20', '30']);
  assert.deepEqual(everything, ['10', '20', '20', '30']);
});
