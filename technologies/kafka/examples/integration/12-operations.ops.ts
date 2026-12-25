// Runs against docker-compose.operations.yml: npm run test:operations
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';
import {
  Admin,
  ClientQuotaEntityTypes,
  ClientQuotaKeys,
  ConfigResourceTypes,
  IncrementalAlterConfigOperationTypes,
  Producer,
  stringSerializers,
} from '@platformatic/kafka';
import { containerCli, reachable, until } from './support.ts';

const container = 'zto-kafka-operations';
const address = 'localhost:9097';
const skip = (await reachable(address))
  ? false
  : "Kafka for operations not reachable; run 'docker compose -f docker-compose.operations.yml up -d --wait'";

const tool = (name: string, ...args: string[]) =>
  execFileSync(
    containerCli,
    ['exec', '-e', 'KAFKA_HEAP_OPTS=-Xmx128m', container, `/opt/kafka/bin/${name}`, ...args],
    { stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 },
  ).toString();

describe('operations', { skip }, () => {
  let admin: Admin;

  before(async () => {
    admin = new Admin({ clientId: 'operator', bootstrapBrokers: [address], retries: 0 });
    await admin.createTopics({ topics: ['work'], partitions: 1, replicas: 1 });
  });
  after(() => admin?.close());

  const setOnBroker = (name: string, value: string) =>
    admin.incrementalAlterConfigs({
      resources: [
        {
          resourceType: ConfigResourceTypes.BROKER,
          resourceName: '1',
          configs: [{ name, value, configOperation: IncrementalAlterConfigOperationTypes.SET }],
        },
      ],
    });

  const setting = async (name: string) => {
    const [broker] = await admin.describeConfigs({
      resources: [
        {
          resourceType: ConfigResourceTypes.BROKER,
          resourceName: '1',
          configurationKeys: [name],
        },
      ],
      includeSynonyms: true,
    });
    return broker!.configs[0]!;
  };

  test('a value for one broker beats the value for all brokers, and both beat the default', async () => {
    // @platformatic/kafka 2.24 cannot address all brokers at once, so we use the tool.
    tool(
      'kafka-configs.sh',
      '--bootstrap-server',
      address,
      '--alter',
      '--entity-type',
      'brokers',
      '--entity-default',
      '--add-config',
      'log.cleaner.threads=2',
    );
    await until('the value for all brokers holds', async () => {
      return (await setting('log.cleaner.threads')).value === '2';
    });
    await setOnBroker('log.cleaner.threads', '3');
    await until('the value for broker 1 holds', async () => {
      return (await setting('log.cleaner.threads')).value === '3';
    });
    const { synonyms } = await setting('log.cleaner.threads');
    assert.deepEqual(
      synonyms.map(({ value }) => value),
      ['3', '2', '1'],
    );
  });

  test('a read-only setting needs a restart', async () => {
    assert.equal((await setting('num.partitions')).readOnly, true);
    await assert.rejects(setOnBroker('num.partitions', '3'));
  });

  test('the providers of the broker file do not work in a dynamic change', async () => {
    assert.equal((await setting('num.network.threads')).value, '4', 'from the environment');
    assert.equal((await setting('log.retention.hours')).value, '48', 'from another file');
    await assert.rejects(setOnBroker('num.io.threads', '${env:ZTO_NETWORK_THREADS}'));
  });

  test('the broker holds back a client that writes above its quota', async () => {
    await admin.alterClientQuotas({
      entries: [
        {
          entities: [{ entityType: ClientQuotaEntityTypes.CLIENT_ID, entityName: 'greedy' }],
          ops: [{ key: ClientQuotaKeys.PRODUCER_BYTE_RATE, value: 10_000, remove: false }],
        },
      ],
    });
    const twoRequests = async (clientId: string) => {
      const producer = new Producer({
        clientId,
        bootstrapBrokers: [address],
        serializers: stringSerializers,
      });
      const send = async () => {
        const started = performance.now();
        await producer.send({ messages: [{ topic: 'work', value: 'x'.repeat(120_000) }] });
        return performance.now() - started;
      };
      try {
        await producer.metadata({ topics: ['work'] });
        return [await send(), await send()] as const;
      } finally {
        await producer.close();
      }
    };
    const [first, second] = await twoRequests('greedy');
    assert.ok(first < 1500, `the first request is answered at once, took ${first} ms`);
    assert.ok(second > 1500, `the connection was closed for reading, took ${second} ms`);
    const [, other] = await twoRequests('modest');
    assert.ok(other < 1500, `a client without a quota does not wait, took ${other} ms`);
  });

  test('every metric that the module teaches exists in this broker', () => {
    const lesson = readFileSync(new URL('../../modules/12-operations.md', import.meta.url), 'utf8');
    const taught = [...lesson.matchAll(/`(kafka\.\w+:type=[^`]+)`/g)].map(([, name]) => name!);
    assert.ok(taught.length >= 10);
    const dump = tool(
      'kafka-jmx.sh',
      '--jmx-url',
      'service:jmx:rmi:///jndi/rmi://localhost:9999/jmxrmi',
      '--one-time',
      '--report-format',
      'properties',
    );
    const missing = taught.filter((name) => !dump.includes(name));
    assert.deepEqual(missing, []);
  });

  test(
    'a new program still works with the old features until the operator finalizes them',
    { timeout: 120_000 },
    (t) => {
      const finalized = () =>
        /metadata\.version.*FinalizedVersionLevel: (\S+)/.exec(
          tool('kafka-features.sh', '--bootstrap-server', address, 'describe'),
        )?.[1];
      if (finalized() !== '4.3-IV0') {
        t.skip('This cluster is already finalized; start again with an empty volume');
        return;
      }
      const change = (direction: string, version: string) =>
        tool(
          'kafka-features.sh',
          '--bootstrap-server',
          address,
          direction,
          '--release-version',
          version,
        );
      change('upgrade', '4.4');
      assert.equal(finalized(), '4.4-IV2');
      assert.throws(
        () => change('downgrade', '4.3'),
        ({ stdout }: { stdout: Buffer }) => stdout.includes('might delete metadata information'),
      );
    },
  );
});
