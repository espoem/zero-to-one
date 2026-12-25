import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import {
  Admin,
  ConfigResourceTypes,
  IncrementalAlterConfigOperationTypes,
  Producer,
  ShareConsumer,
  stringDeserializers,
  stringSerializers,
} from '@platformatic/kafka';
import { setTimeout as sleep } from 'node:timers/promises';
import { bootstrap, createTopic, readAll, skip, until } from './support.ts';

const admin = new Admin({ clientId: 'admin', bootstrapBrokers: [bootstrap] });
const producer = new Producer({
  clientId: 'producer',
  bootstrapBrokers: [bootstrap],
  serializers: stringSerializers,
});
after(() => Promise.all([admin.close(), producer.close()]));

async function configure(type: number, name: string, configs: Record<string, string>) {
  await admin.incrementalAlterConfigs({
    resources: [
      {
        resourceType: type as 32,
        resourceName: name,
        configs: Object.entries(configs).map(([key, value]) => ({
          name: key,
          value,
          configOperation: IncrementalAlterConfigOperationTypes.SET,
        })),
      },
    ],
  });
}

const worker = (groupId: string, maxRecords = 500) =>
  new ShareConsumer({
    clientId: 'worker',
    groupId,
    bootstrapBrokers: [bootstrap],
    deserializers: stringDeserializers,
    acknowledgementMode: 'explicit',
    maxRecords,
    maxWaitTime: 200,
  });

const send = async (topic: string, values: string[]) => {
  // One batch for each record: the broker hands out whole batches.
  for (const value of values) await producer.send({ messages: [{ topic, value }] });
};

type Answer = 'accept' | 'release' | 'reject';

/** Runs share consumers with the given handlers until `finished` holds, then closes them. */
async function work(
  topic: string,
  group: string,
  handlers: ((value: string, deliveryCount: number) => Promise<Answer> | Answer)[],
  finished: () => Promise<boolean>,
): Promise<void> {
  const consumers = handlers.map(() => worker(group, 2));
  try {
    const streams = await Promise.all(
      consumers.map((consumer) => consumer.consume({ topics: [topic] })),
    );
    const loops = streams.map(async (stream, i) => {
      for await (const message of stream) {
        message.acknowledge(await handlers[i]!(message.value!, message.deliveryCount));
      }
    });
    await until('the workers are done', finished);
    await Promise.all(consumers.map((consumer) => consumer.close(true)));
    await Promise.all(loops);
  } finally {
    await Promise.allSettled(consumers.map((consumer) => consumer.close(true)));
  }
}

test('two workers share the records of one partition', { skip }, async () => {
  const topic = await createTopic(admin, 1);
  const group = `share-${topic}`;
  await configure(ConfigResourceTypes.GROUP, group, { 'share.auto.offset.reset': 'earliest' });
  const values = Array.from({ length: 20 }, (_, i) => String(i));
  await send(topic, values);
  const seen: string[][] = [[], []];
  const handlers = seen.map((own) => async (value: string): Promise<Answer> => {
    await sleep(50);
    own.push(value);
    return 'accept';
  });
  await work(topic, group, handlers, async () => seen.flat().length >= 20);
  assert.deepEqual(seen.flat().toSorted(), values.toSorted());
  assert.ok(seen.every((own) => own.length > 0));
});

test('a poison record is retried and then goes to the dead-letter topic', { skip }, async () => {
  const topic = await createTopic(admin, 1);
  const deadLetters = `dlq.${topic}`;
  await admin.createTopics({
    topics: [deadLetters],
    partitions: 1,
    replicas: 1,
    configs: [{ name: 'errors.deadletterqueue.group.enable', value: 'true' }],
  });
  const group = `share-${topic}`;
  await configure(ConfigResourceTypes.GROUP, group, {
    'share.auto.offset.reset': 'earliest',
    'share.delivery.count.limit': '3',
    'errors.deadletterqueue.topic.name': deadLetters,
    'errors.deadletterqueue.copy.record.enable': 'true',
  });
  await send(topic, ['good', 'poison', 'fine']);
  const log: string[] = [];
  const handler = (value: string, deliveryCount: number): Answer => {
    log.push(`${value} ${deliveryCount}`);
    return value === 'poison' ? 'release' : 'accept';
  };
  let dead: (string | undefined)[] = [];
  await work(topic, group, [handler], async () => {
    dead = (await readAll(deadLetters, `dlq-reader-${Date.now()}`)).map(({ value }) => value);
    return dead.length > 0;
  });
  assert.deepEqual(dead, ['poison']);
  assert.deepEqual(log.toSorted(), ['fine 1', 'good 1', 'poison 1', 'poison 2', 'poison 3']);
});

test('a new share group skips records from before its start', { skip }, async () => {
  const topic = await createTopic(admin, 1);
  await send(topic, ['old']);
  const seen: string[] = [];
  const handler = (value: string): Answer => {
    seen.push(value);
    return 'accept';
  };
  // The group fixes its start with the first fetch, so keep sending until one record arrives.
  await work(topic, `share-${topic}`, [handler], async () => {
    await send(topic, ['new']);
    return seen.length > 0;
  });
  assert.ok(!seen.includes('old'));
});
