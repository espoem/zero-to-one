import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import {
  Admin,
  Consumer,
  Producer,
  stringDeserializers,
  stringSerializers,
  type ConsumerOptions,
} from '@platformatic/kafka';
import { bootstrap, createTopic, skip, until } from './support.ts';

const admin = new Admin({ clientId: 'admin', bootstrapBrokers: [bootstrap] });
const producer = new Producer({
  clientId: 'producer',
  bootstrapBrokers: [bootstrap],
  serializers: stringSerializers,
});
after(() => Promise.all([admin.close(), producer.close()]));

function createConsumer(
  groupId: string,
  options: Partial<ConsumerOptions<string, string, string, string>> = {},
) {
  return new Consumer({
    clientId: 'consumer',
    groupId,
    bootstrapBrokers: [bootstrap],
    deserializers: stringDeserializers,
    maxWaitTime: 300,
    ...options,
  });
}

const fromCommitted = { mode: 'committed', fallbackMode: 'earliest' } as const;

async function produce(topic: string, count: number): Promise<void> {
  await producer.send({
    messages: Array.from({ length: count }, (_, i) => ({ topic, value: String(i) })),
  });
}

/** Starts a consumer, takes `take` records and closes it without waiting for more. */
async function readSome(groupId: string, topic: string, take: number, commit: boolean) {
  const consumer = createConsumer(groupId);
  const stream = await consumer.consume({ topics: [topic], autocommit: false, ...fromCommitted });
  const values: string[] = [];
  for await (const message of stream) {
    values.push(message.value!);
    if (commit) await message.commit();
    if (values.length === take) break;
  }
  await consumer.close(true);
  return values;
}

test('a crash before the commit delivers the same records again', { skip }, async () => {
  const topic = await createTopic(admin, 1);
  await produce(topic, 5);
  assert.deepEqual(await readSome('g-' + topic, topic, 2, false), ['0', '1']);
  assert.deepEqual(await readSome('g-' + topic, topic, 2, true), ['0', '1']);
  assert.deepEqual(await readSome('g-' + topic, topic, 3, true), ['2', '3', '4']);
});

test(
  'automatic commits of the Node client skip records the program never saw',
  { skip },
  async () => {
    const topic = await createTopic(admin, 1);
    const groupId = 'auto-' + topic;
    await produce(topic, 20);
    const consumer = createConsumer(groupId);
    const stream = await consumer.consume({ topics: [topic], autocommit: true, ...fromCommitted });
    for await (const message of stream) {
      assert.equal(message.value, '0');
      break;
    }
    const committed = async () => {
      const [group] = await admin.listConsumerGroupOffsets({ groups: [groupId] });
      return group?.topics[0]?.partitions[0]?.committedOffset ?? -1n;
    };
    await until('the client has committed', async () => (await committed()) > 0n);
    assert.equal(await committed(), 20n);
    await consumer.close(true);
  },
);

test('with KIP-848 a second member takes over half of the partitions', { skip }, async () => {
  const topic = await createTopic(admin, 4);
  const options = { groupProtocol: 'consumer' } as const;
  const first = createConsumer('new-' + topic, options);
  const second = createConsumer('new-' + topic, options);
  const owned = (consumer: typeof first) =>
    consumer.assignments?.flatMap((a) => a.partitions).toSorted((a, b) => a - b) ?? [];
  try {
    await first.consume({ topics: [topic], ...fromCommitted });
    await until('the first member owns everything', async () => owned(first).length === 4);
    const before = owned(first);
    await second.consume({ topics: [topic], ...fromCommitted });
    await until(
      'the partitions are shared',
      async () => owned(first).length === 2 && owned(second).length === 2,
    );
    assert.deepEqual(
      [...owned(first), ...owned(second)].toSorted((a, b) => a - b),
      before,
    );
  } finally {
    await Promise.all([first.close(true), second.close(true)]);
  }
});
