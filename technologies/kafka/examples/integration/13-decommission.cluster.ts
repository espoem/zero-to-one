import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { until } from './support.ts';

const containerCli = process.env.CONTAINER_CLI ?? 'docker';
const bootstrap = ['--bootstrap-server', 'kafka-1:19092,kafka-2:19092'];

/** Runs a Kafka tool in the first broker. `input` is written to the file `/tmp/plan.json` first. */
function kafka(script: string, args: string[], input = ''): string {
  return execFileSync(
    containerCli,
    [
      'exec',
      '-i',
      '-e',
      'KAFKA_HEAP_OPTS=-Xmx128m',
      'zto-kafka-1',
      'sh',
      '-c',
      'cat > /tmp/plan.json; script=$1; shift; exec /opt/kafka/bin/$script "$@"',
      'sh',
      script,
      ...args,
      ...bootstrap,
    ],
    { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
  );
}

test('a broker is closed, emptied, stopped and removed', { timeout: 180_000 }, async () => {
  const topic = `moved-${Date.now()}`;
  const cordon = (change: string[]) =>
    kafka('kafka-configs.sh', [
      '--alter',
      '--entity-type',
      'brokers',
      '--entity-name',
      '3',
      ...change,
    ]);
  const describe = (name: string) => kafka('kafka-topics.sh', ['--describe', '--topic', name]);
  const create = (name: string) =>
    kafka('kafka-topics.sh', [
      '--create',
      '--topic',
      name,
      '--partitions',
      '3',
      '--replication-factor',
      '2',
    ]);
  const onBrokerThree = /Replicas: (3,|\d,3)/;

  create(topic);
  assert.match(describe(topic), onBrokerThree);
  cordon(['--add-config', 'cordoned.log.dirs=*']);
  try {
    create(`${topic}-new`);
    assert.doesNotMatch(describe(`${topic}-new`), onBrokerThree);

    const topics = JSON.stringify({ version: 1, topics: [{ topic }] });
    const proposal = kafka(
      'kafka-reassign-partitions.sh',
      ['--topics-to-move-json-file', '/tmp/plan.json', '--broker-list', '1,2', '--generate'],
      topics,
    );
    const [current, plan] = proposal.split('\n').filter((line) => line.startsWith('{'));
    assert.ok(current !== undefined && plan !== undefined, 'the tool prints two JSON lines');
    const file = ['--reassignment-json-file', '/tmp/plan.json'];
    kafka('kafka-reassign-partitions.sh', [...file, '--execute', '--throttle', '50000000'], plan);
    await until('the partitions have moved', async () =>
      /is completed/.test(kafka('kafka-reassign-partitions.sh', [...file, '--verify'], plan)),
    );
    assert.doesNotMatch(describe(topic), onBrokerThree);
    assert.match(kafka('kafka-log-dirs.sh', ['--describe', '--broker-list', '3']), /"broker":3/);

    execFileSync(containerCli, ['stop', 'zto-kafka-3']);
    const unregistered = kafka('kafka-cluster.sh', ['unregister', '--id', '3']);
    assert.match(unregistered, /Broker 3 is no longer registered/);
  } finally {
    execFileSync(containerCli, ['start', 'zto-kafka-3']);
    cordon(['--delete-config', 'cordoned.log.dirs']);
  }
});
