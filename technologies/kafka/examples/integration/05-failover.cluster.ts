import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { after, test } from 'node:test';
import { inspect } from 'node:util';
import {
  Admin,
  Consumer,
  ProduceAcks,
  Producer,
  stringDeserializers,
  stringSerializers,
} from '@platformatic/kafka';
import { until } from './support.ts';

const bootstrapBrokers = ['localhost:29091', 'localhost:29092', 'localhost:29093'];
const containerCli = process.env.CONTAINER_CLI ?? 'docker';
const admin = new Admin({ clientId: 'admin', bootstrapBrokers });
const producer = new Producer({
  clientId: 'producer',
  bootstrapBrokers,
  serializers: stringSerializers,
  acks: ProduceAcks.ALL,
  // Longer than broker.session.timeout.ms (9 s) plus the election of a new controller.
  retries: 60,
  retryDelay: 500,
});
const strict = new Producer({
  clientId: 'strict',
  bootstrapBrokers,
  serializers: stringSerializers,
  acks: ProduceAcks.ALL,
  retries: 0,
});
after(() => Promise.all([admin.close(), producer.close(), strict.close()]));

const partition = async (topic: string) => {
  const metadata = await admin.metadata({ topics: [topic], forceUpdate: true });
  return metadata.topics.get(topic)!.partitions[0]!;
};

test('confirmed records survive the crash of the leader', async () => {
  const [two, three] = [`two-${Date.now()}`, `three-${Date.now()}`];
  // The first broker of an assignment leads, so killing broker 1 moves only the first topic.
  for (const [topic, minIsr, brokers] of [
    [two, '2', [1, 2, 3]],
    [three, '3', [2, 3, 1]],
  ] as const) {
    await admin.createTopics({
      topics: [topic],
      assignments: [{ partition: 0, brokers: [...brokers] }],
      configs: [{ name: 'min.insync.replicas', value: minIsr }],
    });
  }
  await producer.send({ messages: [{ topic: two, value: 'before' }] });
  await producer.send({ messages: [{ topic: three, value: 'before' }] });

  const { leader } = await partition(two);
  assert.equal(leader, 1);
  execFileSync(containerCli, ['kill', `zto-kafka-${leader}`]);
  try {
    await producer.send({ messages: [{ topic: two, value: 'after' }] });
    await until('the crashed broker left the in-sync replicas', async () => {
      const sizes = await Promise.all([partition(two), partition(three)]);
      return sizes.every(({ isr }) => isr.length === 2);
    });
    assert.notEqual((await partition(two)).leader, leader);
    await assert.rejects(
      strict.send({ messages: [{ topic: three, value: 'refused' }] }),
      (error: Error) => /NOT_ENOUGH_REPLICAS/.test(inspect(error, { depth: 10 })),
    );
    // With acks=1 the leader takes the record, but the high watermark does not move.
    await strict.send({ messages: [{ topic: three, value: 'hidden' }], acks: ProduceAcks.LEADER });
    const [listed] = await admin.listOffsets({
      topics: [{ name: three, partitions: [{ partitionIndex: 0, timestamp: -1n }] }],
    });
    assert.equal(listed!.partitions[0]!.offset, 1n);
  } finally {
    execFileSync(containerCli, ['start', `zto-kafka-${leader}`]);
  }
  await until('the broker is in sync again', async () => {
    const sizes = await Promise.all([partition(two), partition(three)]);
    return sizes.every(({ isr }) => isr.length === 3);
  });

  const consumer = new Consumer({
    clientId: 'reader',
    groupId: `reader-${two}`,
    bootstrapBrokers,
    deserializers: stringDeserializers,
  });
  const stream = await consumer.consume({
    topics: [two, three],
    mode: 'earliest',
    maxFetches: 6,
    maxWaitTime: 300,
  });
  const seen: string[] = [];
  for await (const record of stream) seen.push(`${record.topic}:${record.value}`);
  await consumer.close(true);
  assert.deepEqual(seen.toSorted(), [
    `${three}:before`,
    `${three}:hidden`,
    `${two}:after`,
    `${two}:before`,
  ]);
});
