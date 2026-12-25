import { execFileSync } from 'node:child_process';
import { connect } from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { Admin, Consumer, stringDeserializers } from '@platformatic/kafka';

export const bootstrap = process.env.KAFKA_BOOTSTRAP ?? 'localhost:9092';
export const containerCli = process.env.CONTAINER_CLI ?? 'docker';
const container = process.env.KAFKA_CONTAINER ?? 'zto-kafka';

export function reachable(address: string): Promise<boolean> {
  const [host = 'localhost', port = '9092'] = address.split(':');
  return new Promise((resolve) => {
    const socket = connect({ host, port: Number(port), timeout: 1500 });
    const finish = (result: boolean) => {
      socket.destroy();
      resolve(result);
    };
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

export const skip = (await reachable(bootstrap))
  ? false
  : `Kafka not reachable on ${bootstrap}; run 'docker compose up -d --wait'`;

let sequence = 0;

/** Creates a topic with a unique name. The Compose volume is removed after the tests. */
export async function createTopic(
  admin: Admin,
  partitions: number,
  configs: Record<string, string> = {},
): Promise<string> {
  sequence += 1;
  const topic = `test-${process.pid}-${Date.now()}-${sequence}`;
  await admin.createTopics({
    topics: [topic],
    partitions,
    replicas: 1,
    configs: Object.entries(configs).map(([name, value]) => ({ name, value })),
  });
  return topic;
}

export interface SeenRecord {
  readonly partition: number;
  readonly offset: number;
  readonly key: string | undefined;
  readonly value: string | undefined;
}

/** Reads a topic from its start with a new group, up to the end that it has at this moment. */
export async function readAll(
  topic: string,
  groupId: string,
  isolationLevel?: number,
): Promise<SeenRecord[]> {
  const consumer = new Consumer({
    clientId: 'reader',
    groupId,
    bootstrapBrokers: [bootstrap],
    deserializers: stringDeserializers,
  });
  const isolation = isolationLevel === undefined ? {} : { isolationLevel };
  try {
    const ends = (await consumer.listOffsets({ topics: [topic], ...isolation })).get(topic) ?? [];
    const stream = await consumer.consume({
      topics: [topic],
      mode: 'earliest',
      autocommit: false,
      maxWaitTime: 100,
      ...isolation,
    });
    const records: SeenRecord[] = [];
    const failure = new Promise<never>((_, reject) => stream.once('error', reject));
    stream.on('data', ({ partition, offset, key, value }) => {
      records.push({ partition, offset: Number(offset), key, value });
    });
    // The position, not the last record: markers of transactions and compacted offsets
    // never arrive as records.
    const atEnd = () =>
      stream.readableLength === 0 &&
      ends.every(
        (end, partition) => (stream.offsetsToFetch.get(`${topic}:${partition}`) ?? -1n) >= end,
      );
    const deadline = Date.now() + 30_000;
    while (!atEnd()) {
      if (Date.now() > deadline) throw new Error(`the end of ${topic} was not reached`);
      await Promise.race([sleep(20), failure]);
    }
    // Records written after `ends` was read may have come along.
    return records.filter(({ partition, offset }) => BigInt(offset) < (ends[partition] ?? 0n));
  } finally {
    await consumer.close(true);
  }
}

export async function until(what: string, check: () => Promise<boolean>): Promise<void> {
  const deadline = Date.now() + 30_000;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`timed out waiting until ${what}`);
    await sleep(500);
  }
}

/** Runs a command inside the broker container. */
export function inBroker(...command: string[]): Buffer {
  return execFileSync(containerCli, ['exec', container, ...command], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}
