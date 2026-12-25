import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import {
  Admin,
  Consumer,
  Producer,
  stringDeserializers,
  stringSerializers,
} from '@platformatic/kafka';
import { bootstrap, createTopic, readAll, skip } from './support.ts';

const admin = new Admin({ clientId: 'admin', bootstrapBrokers: [bootstrap] });
const producer = new Producer({
  clientId: 'producer',
  bootstrapBrokers: [bootstrap],
  serializers: stringSerializers,
});
after(() => Promise.all([admin.close(), producer.close()]));

test('two groups read the same records and reading removes nothing', { skip }, async () => {
  const topic = await createTopic(admin, 1);
  await producer.send({
    messages: ['created', 'paid', 'shipped'].map((value) => ({ topic, key: 'order-1', value })),
  });
  const billing = await readAll(topic, `billing-${topic}`);
  const analytics = await readAll(topic, `analytics-${topic}`);
  assert.deepEqual(
    billing.map((r) => [r.offset, r.value]),
    [
      [0, 'created'],
      [1, 'paid'],
      [2, 'shipped'],
    ],
  );
  assert.deepEqual(analytics, billing);
});

test(
  'a group continues at its committed offset, but mode earliest ignores it',
  { skip },
  async () => {
    const topic = await createTopic(admin, 1);
    const send = (value: string) => producer.send({ messages: [{ topic, value }] });
    const read = async (mode: 'committed' | 'earliest') => {
      const consumer = new Consumer({
        clientId: 'resume',
        groupId: `resume-${topic}`,
        bootstrapBrokers: [bootstrap],
        deserializers: stringDeserializers,
      });
      const stream = await consumer.consume({
        topics: [topic],
        mode,
        fallbackMode: 'earliest',
        maxFetches: 3,
        maxWaitTime: 300,
      });
      const values: (string | undefined)[] = [];
      for await (const record of stream) values.push(record.value);
      await consumer.close(true);
      return values;
    };
    await send('first');
    assert.deepEqual(await read('committed'), ['first']);
    await send('second');
    assert.deepEqual(await read('committed'), ['second']);
    assert.deepEqual(await read('earliest'), ['first', 'second']);
  },
);

test('deleting records moves the start offset but never reuses offsets', { skip }, async () => {
  const topic = await createTopic(admin, 1);
  const send = (value: string) => producer.send({ messages: [{ topic, value }] });
  for (const value of ['a', 'b', 'c']) await send(value);
  await admin.deleteRecords({
    topics: [{ name: topic, partitions: [{ partition: 0, offset: 2n }] }],
  });
  const result = await send('d');
  assert.equal(result.offsets?.[0]?.offset, 3n);
  const records = await readAll(topic, `after-delete-${topic}`);
  assert.deepEqual(
    records.map((r) => [r.offset, r.value]),
    [
      [2, 'c'],
      [3, 'd'],
    ],
  );
});

test('order holds within a partition, not across the topic', { skip }, async () => {
  const topic = await createTopic(admin, 3);
  for (let i = 0; i < 30; i += 1) {
    await producer.send({ messages: [{ topic, key: `order-${i % 5}`, value: String(i) }] });
  }
  const records = await readAll(topic, `order-${topic}`);
  assert.equal(records.length, 30);
  for (const partition of [0, 1, 2]) {
    const values = records.filter((r) => r.partition === partition).map((r) => Number(r.value));
    assert.deepEqual(
      values,
      values.toSorted((a, b) => a - b),
    );
  }
  assert.ok(new Set(records.map((r) => r.partition)).size > 1);
});
