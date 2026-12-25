// Runs against docker-compose.large.yml: npm run test:large
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { inspect } from 'node:util';
import {
  Admin,
  Consumer,
  ListOffsetTimestamps,
  Producer,
  stringDeserializers,
  stringSerializers,
} from '@platformatic/kafka';
import { reachable, until } from './support.ts';

const west = 'localhost:9101';
const east = 'localhost:9102';
const skip =
  (await reachable(west)) && (await reachable(east))
    ? false
    : "Two clusters not reachable; see module 13, section 1, then run 'docker compose -f docker-compose.large.yml up -d --wait'";

describe('large clusters', { skip }, () => {
  let admins: Record<'west' | 'east', Admin>;
  let producer: Producer<string, string, string, string>;

  before(() => {
    const admin = (address: string) =>
      new Admin({ clientId: 'operator', bootstrapBrokers: [address] });
    admins = { west: admin(west), east: admin(east) };
    producer = new Producer({
      clientId: 'shop',
      bootstrapBrokers: [west],
      serializers: stringSerializers,
    });
  });
  after(async () => {
    await producer?.close();
    await admins?.west.close();
    await admins?.east.close();
  });

  const offset = async (
    cluster: Admin,
    topic: string,
    position: keyof typeof ListOffsetTimestamps,
  ) => {
    const [listed] = await cluster.listOffsets({
      topics: [
        {
          name: topic,
          partitions: [{ partitionIndex: 0, timestamp: ListOffsetTimestamps[position] }],
        },
      ],
    });
    return Number(listed!.partitions[0]!.offset);
  };

  const firstRecord = async (address: string, topic: string) => {
    const consumer = new Consumer({
      clientId: 'reader',
      groupId: `reader-${Date.now()}`,
      bootstrapBrokers: [address],
      deserializers: stringDeserializers,
    });
    try {
      const stream = await consumer.consume({ topics: [topic], mode: 'earliest' });
      for await (const record of stream) return record;
      return undefined;
    } finally {
      await consumer.close(true);
    }
  };

  test('old records leave the local disk and can still be read', async () => {
    const topic = `history-${Date.now()}`;
    await admins.west.createTopics({
      topics: [topic],
      partitions: 1,
      replicas: 1,
      configs: [
        { name: 'remote.storage.enable', value: 'true' },
        { name: 'local.retention.ms', value: '1000' },
        { name: 'retention.ms', value: '3600000' },
        { name: 'segment.bytes', value: '1048576' },
      ],
    });
    const value = 'x'.repeat(100_000);
    for (let record = 0; record < 40; record += 1) {
      await producer.send({ messages: [{ topic, key: `k${record}`, value }] });
    }
    await until('the first segments are only remote', async () => {
      return (await offset(admins.west, topic, 'EARLIEST_LOCAL')) > 0;
    });
    assert.equal(await offset(admins.west, topic, 'EARLIEST'), 0);
    assert.equal((await firstRecord(west, topic))?.key, 'k0');
  });

  test('a compacted topic cannot use tiered storage', async () => {
    await assert.rejects(
      admins.west.createTopics({
        topics: [`profiles-${Date.now()}`],
        partitions: 1,
        replicas: 1,
        configs: [
          { name: 'remote.storage.enable', value: 'true' },
          { name: 'cleanup.policy', value: 'compact' },
        ],
      }),
      (error) => {
        assert.match(inspect(error, { depth: 12 }), /INVALID_CONFIG/);
        return true;
      },
    );
  });

  test('the mirror copies records under a new name and moves the group without skipping', async (t) => {
    const topic = `orders-${Date.now()}`;
    const copy = `west.${topic}`;
    const groupId = `billing-${Date.now()}`;
    await admins.west.createTopics({ topics: [topic], partitions: 1, replicas: 1 });
    for (let n = 0; n < 30; n += 1) {
      await producer.send({ messages: [{ topic, key: 'k', value: String(n) }] });
    }
    await until('the copy exists', async () => {
      return (await admins.east.listTopics()).includes(copy);
    });
    await until('the copy is complete', async () => {
      return (await offset(admins.east, copy, 'LATEST')) === 30;
    });

    await admins.west.alterConsumerGroupOffsets({
      groupId,
      topics: [{ name: topic, partitionOffsets: [{ partition: 0, offset: 20n }] }],
    });
    let moved = -1;
    await until('the group has a position in the east', async () => {
      const groups = await admins.east
        .listConsumerGroupOffsets({ groups: [groupId] })
        .catch(() => []);
      const partition = groups[0]?.topics.find(({ name }) => name === copy)?.partitions[0];
      moved = Number(partition?.committedOffset ?? -1);
      return moved >= 0;
    });
    t.diagnostic(`offset 20 in the west became ${moved} in the east`);
    assert.ok(moved <= 20, `position ${moved} would skip records`);
  });
});
