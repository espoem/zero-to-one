import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type TestContext, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Admin, FetchIsolationLevels, Producer, stringSerializers } from '@platformatic/kafka';
import { bootstrap, createTopic, inBroker, readAll, skip, until } from './support.ts';

const app = fileURLToPath(new URL('../streams', import.meta.url));
const classPath = skip
  ? ''
  : execFileSync('scala', ['compile', '--print-class-path', app], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();

interface Setup {
  readonly id: string;
  readonly admin: Admin;
  readonly orders: string;
  readonly perCity: string;
  readonly perMinute: string;
  /** Sends orders for Brno, one second apart. */
  send(from: number, to: number): Promise<void>;
  /** Starts the application with an empty state directory. */
  start(): Promise<{ kill(): Promise<void> }>;
  /** Reads the committed values of an output topic. */
  read(topic: string): Promise<(readonly [string, string])[]>;
}

const HOUR = 3_600_000;

async function setup(t: TestContext, firstOrderAt: number): Promise<Setup> {
  const id = `counts-${process.pid}-${Date.now()}`;
  const options = { clientId: id, bootstrapBrokers: [bootstrap] };
  const admin = new Admin(options);
  t.after(() => admin.close());
  const orders = await createTopic(admin, 1, { 'retention.ms': '-1' });
  const perCity = await createTopic(admin, 1, { 'retention.ms': '-1' });
  const perMinute = await createTopic(admin, 1, { 'retention.ms': '-1' });
  let reads = 0;

  return {
    id,
    admin,
    orders,
    perCity,
    perMinute,
    async send(from, to) {
      const producer = new Producer({ ...options, serializers: stringSerializers });
      const seconds = Array.from({ length: to - from }, (_, index) => from + index);
      await producer.send({
        messages: seconds.map((second) => ({
          topic: orders,
          key: `o-${second}`,
          value: 'Brno',
          timestamp: BigInt(firstOrderAt + second * 1000),
        })),
      });
      await producer.close();
    },
    async start() {
      const stateDir = await mkdtemp(join(tmpdir(), 'streams-'));
      const child = spawn(
        'java',
        [
          '-Xmx256m',
          '--enable-native-access=ALL-UNNAMED',
          '-cp',
          classPath,
          'kafkatrack.streams.runOrderCounts',
        ]
          .concat(bootstrap, id, stateDir)
          .concat(orders, perCity, perMinute),
        { stdio: ['ignore', 'pipe', 'inherit'] },
      );
      let log = '';
      child.stdout.setEncoding('utf8').on('data', (text: string) => (log += text));
      const exited = new Promise((resolve) => child.once('exit', resolve));
      const kill = async () => {
        child.kill('SIGKILL');
        await exited;
        await rm(stateDir, { recursive: true, force: true });
      };
      t.after(kill);
      await until('the application runs', async () => {
        assert.equal(child.exitCode, null, log);
        assert.doesNotMatch(log, /state (PENDING_)?ERROR/);
        return log.includes('state RUNNING');
      });
      return { kill };
    },
    async read(topic) {
      reads += 1;
      const { READ_COMMITTED } = FetchIsolationLevels;
      const records = await readAll(topic, `${id}-reader-${reads}`, READ_COMMITTED);
      return records.map(({ key, value }) => [key ?? '', value ?? ''] as const);
    },
  };
}

function kafka(tool: string, ...options: string[]): string {
  const command = [`/opt/kafka/bin/${tool}`, '--bootstrap-server', 'localhost:19092'];
  return inBroker(...command, ...options).toString();
}

test(
  'a killed application with an empty disk continues without a lost or repeated order',
  {
    skip,
  },
  async (t) => {
    const firstOrderAt = Math.floor(Date.now() / HOUR) * HOUR - HOUR;
    const { id, admin, perCity, perMinute, send, start, read } = await setup(t, firstOrderAt);
    await send(0, 500);
    const first = await start();
    await until('some results are committed', async () => (await read(perCity)).length > 0);
    await send(500, 1000);
    await first.kill();

    await start();
    const total = async () => Number((await read(perCity)).at(-1)?.[1]);
    await until('all orders are counted', async () => (await total()) >= 1000);

    const totals = (await read(perCity)).map(([, count]) => Number(count));
    assert.equal(totals.at(-1), 1000);
    assert.deepEqual(
      totals,
      [...new Set(totals)].sort((a, b) => a - b),
      'committed totals only grow',
    );

    // The last order is at second 999, so 15 minutes have ended for certain.
    const minutes = Array.from({ length: 15 }, (_, minute) => [
      `Brno@${firstOrderAt + minute * 60_000}`,
      '60',
    ]);
    assert.deepEqual((await read(perMinute)).slice(0, 15), minutes);

    const internal = (await admin.listTopics({ includeInternals: true }))
      .filter((topic) => topic.startsWith(id))
      .map((topic) => topic.slice(id.length + 1))
      .sort();
    assert.ok(internal.includes('by-city-repartition'));
    assert.ok(internal.includes('total-changelog'));

    assert.match(kafka('kafka-streams-groups.sh', '--list'), new RegExp(id));
    const changelog = kafka('kafka-configs.sh', '--describe', '--topic', `${id}-minute-changelog`);
    assert.match(changelog, /retention\.ms=86470000 /, 'window, grace period and one day');
  },
);

test(
  'a crash loses the open window when the orders are old and the broker deletes its state',
  {
    skip,
  },
  async (t) => {
    const firstOrderAt = Math.floor(Date.now() / HOUR) * HOUR - 30 * 24 * HOUR;
    const { id, perCity, perMinute, send, start, read } = await setup(t, firstOrderAt);
    await send(0, 30);
    const first = await start();
    const last = async () => (await read(perCity)).at(-1)?.[1];
    await until('30 orders are counted', async () => (await last()) === '30');
    const earliest = () =>
      kafka('kafka-get-offsets.sh', '--topic', `${id}-minute-changelog`, '--time', 'earliest');
    await until('the broker has deleted the state', async () => !/:0:0\s*$/.test(earliest()));
    await first.kill();

    await start();
    await send(30, 80);
    await until('80 orders are counted', async () => (await last()) === '80');
    await until('the minute is closed', async () => (await read(perMinute)).length > 0);
    assert.deepEqual(await read(perMinute), [[`Brno@${firstOrderAt}`, '30']], 'not 60');
  },
);
