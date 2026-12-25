import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import {
  Admin,
  ProduceAcks,
  Producer,
  compatibilityPartitioner,
  stringSerializers,
  type ProducerOptions,
} from '@platformatic/kafka';
import { decodeRecordBatch } from '../lib/02-record-batch.ts';
import { murmur2Partition, unsignedMurmur2Partition } from '../lib/03-partitioner.ts';
import { bootstrap, createTopic, inBroker, readAll, skip } from './support.ts';

type Options = Partial<ProducerOptions<string, string, string, string>>;

const admin = new Admin({ clientId: 'admin', bootstrapBrokers: [bootstrap] });
const opened: Producer<string, string, string, string>[] = [];
function createProducer(options: Options = {}) {
  const producer = new Producer({
    clientId: 'producer',
    bootstrapBrokers: [bootstrap],
    serializers: stringSerializers,
    ...options,
  });
  opened.push(producer);
  return producer;
}
after(() => Promise.all([admin.close(), ...opened.map((p) => p.close())]));

const keys = Array.from({ length: 24 }, (_, i) => `order-${i}`);

test(
  'the client default and the Java-compatible partitioner disagree on six partitions',
  { skip },
  async () => {
    const chosen = async (options: Options) => {
      const topic = await createTopic(admin, 6);
      await createProducer(options).send({
        messages: keys.map((key) => ({ topic, key, value: 'x' })),
      });
      const records = await readAll(topic, `partitions-${topic}`);
      return new Map(records.map((r) => [r.key, r.partition]));
    };
    const byDefault = await chosen({});
    const compatible = await chosen({ partitioner: compatibilityPartitioner });
    for (const key of keys) {
      assert.equal(byDefault.get(key), unsignedMurmur2Partition(Buffer.from(key), 6), key);
      assert.equal(compatible.get(key), murmur2Partition(Buffer.from(key), 6), key);
    }
    assert.notDeepEqual(byDefault, compatible);
  },
);

test('linger groups concurrent sends into fewer batches', { skip }, async () => {
  const batches = async (linger: number) => {
    const topic = await createTopic(admin, 1);
    const producer = createProducer({ linger });
    await producer.send({ messages: [{ topic, value: 'warm-up' }] });
    await Promise.all(
      Array.from({ length: 50 }, (_, i) =>
        producer.send({ messages: [{ topic, value: String(i) }] }),
      ),
    );
    const dump = inBroker(
      '/opt/kafka/bin/kafka-dump-log.sh',
      '--files',
      `/var/lib/kafka/data/${topic}-0/00000000000000000000.log`,
    ).toString();
    return dump.match(/^baseOffset:/gm)?.length ?? 0;
  };
  const [separate, grouped] = [await batches(0), await batches(20)];
  assert.ok(grouped < separate, `linger 0: ${separate} batches, linger 20: ${grouped}`);
});

test(
  'an idempotent producer writes its producer ID and sequence into the batch',
  { skip },
  async () => {
    const topic = await createTopic(admin, 1);
    const producer = createProducer({ idempotent: true });
    await producer.send({ messages: [{ topic, value: 'a' }] });
    await producer.send({ messages: [{ topic, value: 'b' }] });
    const segment = inBroker('cat', `/var/lib/kafka/data/${topic}-0/00000000000000000000.log`);
    const first = decodeRecordBatch(segment);
    const second = decodeRecordBatch(segment.subarray(first.sizeInBytes));
    assert.ok(first.producerId >= 0n);
    assert.equal(second.producerId, first.producerId);
    assert.deepEqual([first.baseSequence, second.baseSequence], [0, 1]);
  },
);

test('min.insync.replicas above the replica count does not protect a write', { skip }, async () => {
  const topic = await createTopic(admin, 1, { 'min.insync.replicas': '2' });
  const result = await createProducer({ acks: ProduceAcks.ALL }).send({
    messages: [{ topic, value: 'one copy only' }],
  });
  assert.equal(result.offsets?.[0]?.offset, 0n);
});

test('a batch larger than max.message.bytes is refused', { skip }, async () => {
  const topic = await createTopic(admin, 1, { 'max.message.bytes': '1000' });
  await assert.rejects(
    createProducer({ retries: 0 }).send({ messages: [{ topic, value: 'x'.repeat(2000) }] }),
  );
  assert.deepEqual(await readAll(topic, `large-${topic}`), []);
});
