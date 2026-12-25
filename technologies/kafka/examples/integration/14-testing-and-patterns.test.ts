import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Admin, Producer, stringSerializers } from '@platformatic/kafka';
import { bootstrap, createTopic, inBroker, readAll, skip } from './support.ts';

const admin = new Admin({ clientId: 'admin', bootstrapBrokers: [bootstrap] });
const producer = new Producer({
  clientId: 'producer',
  bootstrapBrokers: [bootstrap],
  serializers: stringSerializers,
});
after(() => Promise.all([admin.close(), producer.close()]));

const kafka = (script: string, ...args: string[]) =>
  inBroker(
    'env',
    'KAFKA_HEAP_OPTS=-Xmx128m',
    `/opt/kafka/bin/${script}`,
    '--bootstrap-server',
    'localhost:19092',
    ...args,
  ).toString();

test('reading to the end proves that a record is missing, without waiting', { skip }, async () => {
  const topic = await createTopic(admin, 1);
  await producer.send({ messages: [{ topic, key: 'o-1', value: 'created' }] });
  const seen = await readAll(topic, `check-${topic}`);
  assert.deepEqual(
    seen.map(({ value }) => value),
    ['created'],
  );
});

test('reading to the end does not stop after a few requests', { skip }, async () => {
  const topic = await createTopic(admin, 1);
  // One request returns about one MiB for each partition, so this takes ten of them.
  for (let index = 0; index < 10; index += 1) {
    await producer.send({ messages: [{ topic, key: String(index), value: 'x'.repeat(900_000) }] });
  }
  const seen = await readAll(topic, `large-${topic}`);
  assert.deepEqual(
    seen.map(({ key }) => key),
    Array.from({ length: 10 }, (_, index) => String(index)),
  );
});

test('a view that is built again from the start equals the first one', { skip }, async () => {
  const topic = await createTopic(admin, 3);
  const states = ['created', 'paid', 'shipped'];
  await producer.send({
    messages: states.flatMap((state) =>
      ['o-1', 'o-2', 'o-3', 'o-4'].map((key) => ({ topic, key, value: state })),
    ),
  });
  const build = async (version: string) =>
    new Map(
      (await readAll(topic, `view-${version}-${topic}`)).map(({ key, value }) => [key, value]),
    );
  const first = await build('v1');
  assert.deepEqual(await build('v2'), first);
  assert.deepEqual([...new Set(first.values())], ['shipped']);
  assert.equal(first.size, 4);
});

test('the three measuring tools run with the options of the module', { skip }, async () => {
  const topic = await createTopic(admin, 1);
  const records = ['--topic', topic, '--num-records', '1000'];
  const written = kafka(
    'kafka-producer-perf-test.sh',
    ...records,
    '--record-size',
    '500',
    '--throughput',
    '-1',
    '--command-property',
    'acks=all',
  );
  assert.match(written, /1000 records sent.*99th/);
  const read = kafka('kafka-consumer-perf-test.sh', ...records);
  assert.match(read, /MB\.sec/);
  const latency = kafka(
    'kafka-e2e-latency.sh',
    '--topic',
    topic,
    '--num-records',
    '100',
    '--producer-acks',
    'all',
    '--record-size',
    '500',
  );
  assert.match(latency, /Percentiles: 50th/);
});
