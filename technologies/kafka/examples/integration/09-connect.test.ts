import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { after, test } from 'node:test';
import { Admin, Consumer, Producer, stringSerializers } from '@platformatic/kafka';
import { bootstrap, containerCli, createTopic, skip as kafkaMissing, until } from './support.ts';

const connect = process.env.KAFKA_CONNECT ?? 'http://localhost:8083';
const reachable = await fetch(`${connect}/connectors`, { signal: AbortSignal.timeout(1500) }).then(
  (response) => response.ok,
  () => false,
);
const skip =
  kafkaMissing ||
  (reachable
    ? false
    : `Kafka Connect not reachable on ${connect}; run 'docker compose --profile connect up -d --wait'`);

const admin = new Admin({ clientId: 'admin', bootstrapBrokers: [bootstrap] });
const producer = new Producer({
  clientId: 'producer',
  bootstrapBrokers: [bootstrap],
  serializers: stringSerializers,
});
after(() => Promise.all([admin.close(), producer.close()]));

/** Runs SQL in the database container and returns the result as plain text. */
const sql = (statements: string): string =>
  execFileSync(
    containerCli,
    [
      'exec',
      '-i',
      'zto-postgres',
      'psql',
      '-qAtX',
      '-v',
      'ON_ERROR_STOP=1',
      '-U',
      'postgres',
      'shop',
    ],
    { input: statements, encoding: 'utf8' },
  ).trim();

async function call(method: string, path: string, body?: object) {
  const response = await fetch(`${connect}${path}`, {
    method,
    signal: AbortSignal.timeout(20_000),
    headers: { 'content-type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : undefined };
}

interface Status {
  readonly connector: { readonly state: string };
  readonly tasks: readonly { readonly state: string; readonly trace?: string }[];
}
const status = async (name: string): Promise<Status | undefined> => {
  const { status: code, body } = await call('GET', `/connectors/${name}/status`);
  return code === 200 ? body : undefined;
};
const taskIs = (name: string, state: string) => async () =>
  (await status(name))?.tasks[0]?.state === state;

async function start(name: string, config: Record<string, string>): Promise<void> {
  const created = await call('PUT', `/connectors/${name}/config`, config);
  assert.equal(created.status, 201, JSON.stringify(created.body));
}

const source = (name: string, table: string, extra: Record<string, string> = {}) => ({
  'connector.class': 'io.debezium.connector.postgresql.PostgresConnector',
  'database.hostname': 'postgres',
  'database.user': 'postgres',
  'database.password': 'postgres',
  'database.dbname': 'shop',
  'plugin.name': 'pgoutput',
  'topic.prefix': name,
  'slot.name': name,
  'publication.name': name,
  'publication.autocreate.mode': 'filtered',
  'table.include.list': `public.${table}`,
  'exactly.once.support': 'required',
  'topic.creation.default.partitions': '1',
  'topic.creation.default.replication.factor': '1',
  ...extra,
});

interface Received {
  readonly key: string | undefined;
  readonly value: string | undefined;
  readonly headers: Readonly<Record<string, string>>;
}

/** Reads a topic from its start until it has `count` records. */
async function receive(topic: string, count: number): Promise<Received[]> {
  await until(`${topic} exists`, async () => (await admin.listTopics()).includes(topic));
  const consumer = new Consumer({
    clientId: 'reader',
    groupId: `reader-${topic}-${Date.now()}`,
    bootstrapBrokers: [bootstrap],
  });
  const records: Received[] = [];
  try {
    const stream = await consumer.consume({ topics: [topic], mode: 'earliest', autocommit: false });
    for await (const { key, value, headers } of stream) {
      records.push({
        key: key?.toString(),
        value: value?.toString(),
        headers: Object.fromEntries(
          [...headers].map(([name, content]) => [name.toString(), content?.toString() ?? '']),
        ),
      });
      if (records.length === count) break;
    }
    return records;
  } finally {
    await consumer.close(true);
  }
}

let sequence = 0;
const unique = (what: string) => `${what}_${process.pid}_${(sequence += 1)}`;

test('Debezium sends the existing rows, every change and a tombstone', { skip }, async () => {
  const table = unique('orders');
  const name = unique('cdc');
  sql(`create table ${table} (id text primary key, state text);
       insert into ${table} values ('o-1', 'open');`);
  await start(name, source(name, table));
  await until('the snapshot is done', async () =>
    (await admin.listTopics()).includes(`${name}.public.${table}`),
  );
  sql(`update ${table} set state = 'paid' where id = 'o-1';
       begin; insert into ${table} values ('o-2', 'open'); rollback;
       delete from ${table} where id = 'o-1';`);

  const records = await receive(`${name}.public.${table}`, 4);
  const events = records.map(({ value }) => (value ? JSON.parse(value) : undefined));
  assert.deepEqual(
    events.map((event) => event && { op: event.op, before: event.before, after: event.after }),
    [
      { op: 'r', before: null, after: { id: 'o-1', state: 'open' } },
      { op: 'u', before: null, after: { id: 'o-1', state: 'paid' } },
      { op: 'd', before: { id: 'o-1', state: null }, after: null },
      undefined,
    ],
  );
  assert.ok(records.every(({ key }) => key === '{"id":"o-1"}'));
  assert.ok(events[1].source.lsn < events[2].source.lsn);
  await call('DELETE', `/connectors/${name}`);
});

test('the event router turns outbox rows into events with a key and an ID', { skip }, async () => {
  const table = unique('outbox');
  const name = unique('events');
  sql(`create table ${table} (
         id uuid primary key default gen_random_uuid(),
         aggregatetype text not null, aggregateid text not null,
         type text not null, payload jsonb);`);
  await start(
    name,
    source(name, table, {
      transforms: 'outbox',
      'transforms.outbox.type': 'io.debezium.transforms.outbox.EventRouter',
      'transforms.outbox.route.topic.replacement': `${name}.\${routedByValue}`,
      'transforms.outbox.table.expand.json.payload': 'true',
      'transforms.outbox.table.fields.additional.placement': 'type:header:eventType',
      'key.converter': 'org.apache.kafka.connect.storage.StringConverter',
    }),
  );
  // The rows are deleted at once, so no insert may come before the slot keeps the log.
  await until(
    'the slot is in use',
    async () =>
      sql(`select count(*) from pg_replication_slots
           where slot_name = '${name}' and active and confirmed_flush_lsn is not null`) === '1',
  );
  const insert = (id: string) =>
    `insert into ${table} (aggregatetype, aggregateid, type, payload)
     values ('order', '${id}', 'OrderPaid', '{"total": 40}');`;
  sql(`begin; ${insert('o-1')} rollback;
       begin; ${insert('o-2')} delete from ${table}; commit;`);

  const [event] = await receive(`${name}.order`, 1);
  assert.equal(event?.key, 'o-2');
  assert.deepEqual(JSON.parse(event?.value ?? ''), { total: 40 });
  assert.match(event?.headers.id ?? '', /^[0-9a-f-]{36}$/);
  assert.equal(event?.headers.eventType, 'OrderPaid');
  await call('DELETE', `/connectors/${name}`);
});

const sink = (topic: string, table: string, extra: Record<string, string> = {}) => ({
  'connector.class': 'io.debezium.connector.jdbc.JdbcSinkConnector',
  topics: topic,
  'connection.url': 'jdbc:postgresql://postgres/shop',
  'connection.username': 'postgres',
  'connection.password': 'postgres',
  'insert.mode': 'upsert',
  'primary.key.mode': 'record_value',
  'primary.key.fields': 'id',
  'collection.name.format': table,
  // The sink needs to know the type of each field, so the schema travels in the message.
  // Without this line the next one is ignored, and the converter of the worker is used.
  'value.converter': 'org.apache.kafka.connect.json.JsonConverter',
  'value.converter.schemas.enable': 'true',
  'consumer.override.auto.offset.reset': 'earliest',
  ...extra,
});

const withSchema = (payload: object) =>
  JSON.stringify({
    schema: {
      type: 'struct',
      fields: [
        { field: 'id', type: 'string', optional: false },
        { field: 'state', type: 'string', optional: true },
      ],
    },
    payload,
  });

test('a bad record stops the task but not the connector', { skip }, async () => {
  const topic = await createTopic(admin, 1);
  const table = unique('target');
  const name = unique('sink');
  sql(`create table ${table} (id text primary key, state text);`);
  await producer.send({
    messages: [
      { topic, value: withSchema({ id: 'o-1', state: 'open' }) },
      { topic, value: 'not json' },
      { topic, value: withSchema({ id: 'o-1', state: 'paid' }) },
    ],
  });
  await start(name, sink(topic, table));
  await until('the task fails', taskIs(name, 'FAILED'));
  const failed = await status(name);
  assert.equal(failed?.connector.state, 'RUNNING');
  assert.match(failed?.tasks[0]?.trace ?? '', /Tolerance exceeded in error handler/);

  // The same connector with a dead-letter topic goes on after the bad record.
  const dead = `${topic}-dead`;
  const changed = await call(
    'PUT',
    `/connectors/${name}/config`,
    sink(topic, table, {
      'errors.tolerance': 'all',
      'errors.deadletterqueue.topic.name': dead,
      'errors.deadletterqueue.topic.replication.factor': '1',
      'errors.deadletterqueue.context.headers.enable': 'true',
    }),
  );
  assert.equal(changed.status, 200);
  const [letter] = await receive(dead, 1);
  assert.equal(letter?.value, 'not json');
  assert.equal(letter?.headers['__connect.errors.offset'], '1');
  await until(
    'the last record is written',
    async () => sql(`select state from ${table}`) === 'paid',
  );
  await call('DELETE', `/connectors/${name}`);
});

test(
  'a deleted connector leaves its replication slot and its offset behind',
  { skip },
  async () => {
    const table = unique('payments');
    const name = unique('slot');
    sql(`create table ${table} (id text primary key); insert into ${table} values ('p-1');`);
    await start(name, source(name, table));
    await until('the task runs', taskIs(name, 'RUNNING'));
    const slot = () => sql(`select active from pg_replication_slots where slot_name = '${name}'`);
    await until('the slot is in use', async () => slot() === 't');
    // The first copy must be committed, or the next connector finds no old offset.
    await receive(`${name}.public.${table}`, 1);

    await call('DELETE', `/connectors/${name}`);
    await until('the task has stopped', async () => slot() === 'f');
    const held = `select pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn)
                from pg_replication_slots where slot_name = '${name}'`;
    const before = Number(sql(held));
    sql(`insert into ${table} select 'x-' || n from generate_series(1, 20000) n;`);
    assert.ok(Number(sql(held)) > before + 1_000_000, 'the database keeps the log for the slot');
    sql(`select pg_drop_replication_slot('${name}');`);

    // The new connector finds the offset stored under its old name, but the log is gone.
    await start(name, source(name, table));
    await until('the task fails', taskIs(name, 'FAILED'));
    assert.match((await status(name))?.tasks[0]?.trace ?? '', /no longer available on the server/);

    // Without the old offset it copies the table again.
    await call('PUT', `/connectors/${name}/stop`);
    await until(
      'the connector is stopped',
      async () => (await status(name))?.connector.state === 'STOPPED',
    );
    sql(`delete from ${table} where id <> 'p-1';`);
    assert.equal((await call('DELETE', `/connectors/${name}/offsets`)).status, 200);
    await call('PUT', `/connectors/${name}/resume`);
    const copies = await receive(`${name}.public.${table}`, 2);
    assert.deepEqual(
      copies.map(({ key, value }) => [key, JSON.parse(value ?? '').op]),
      [
        ['{"id":"p-1"}', 'r'],
        ['{"id":"p-1"}', 'r'],
      ],
    );
    await call('DELETE', `/connectors/${name}`);
  },
);

test('offsets can be changed only while the connector is stopped', { skip }, async () => {
  const topic = await createTopic(admin, 1);
  const table = unique('replayed');
  const name = unique('replay');
  sql(`create table ${table} (id text primary key, state text);`);
  await producer.send({ messages: [{ topic, value: withSchema({ id: 'o-1', state: 'open' }) }] });
  await start(name, sink(topic, table));
  const rows = () => sql(`select count(*) from ${table}`);
  await until('the row is written', async () => rows() === '1');

  const refused = await call('DELETE', `/connectors/${name}/offsets`);
  assert.equal(refused.status, 400);
  await call('PUT', `/connectors/${name}/stop`);
  await until('the connector is stopped', async () => {
    const stopped = await status(name);
    return stopped?.connector.state === 'STOPPED' && stopped.tasks.length === 0;
  });
  sql(`delete from ${table};`);
  const reset = await call('DELETE', `/connectors/${name}/offsets`);
  assert.equal(reset.status, 200, JSON.stringify(reset.body));
  await call('PUT', `/connectors/${name}/resume`);
  await until('the row is written again', async () => rows() === '1');
  await call('DELETE', `/connectors/${name}`);
});
