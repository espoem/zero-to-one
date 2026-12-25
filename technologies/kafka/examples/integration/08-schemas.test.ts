import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Admin, Consumer, Producer } from '@platformatic/kafka';
import avro from 'avsc';
import { frame, unframe } from '../lib/08-schema-registry.ts';
import { bootstrap, createTopic, skip as kafkaMissing } from './support.ts';

const registry = process.env.SCHEMA_REGISTRY ?? 'http://localhost:8081';
const reachable = await fetch(`${registry}/subjects`, { signal: AbortSignal.timeout(1500) }).then(
  (response) => response.ok,
  () => false,
);
const skip =
  kafkaMissing ||
  (reachable
    ? false
    : `registry not reachable on ${registry}; run 'docker compose --profile schemas up -d --wait'`);

const admin = new Admin({ clientId: 'admin', bootstrapBrokers: [bootstrap] });
const producer = new Producer({ clientId: 'producer', bootstrapBrokers: [bootstrap] });
after(() => Promise.all([admin.close(), producer.close()]));

const order = (...fields: object[]) => ({ type: 'record', name: 'Order', fields });
const id = { name: 'id', type: 'string' };
const v1 = order(id);
const v2 = order(id, { name: 'currency', type: 'string', default: 'EUR' });
const v3 = order(id, { name: 'currency', type: 'string' });

async function call(method: string, path: string, body?: object) {
  const response = await fetch(`${registry}${path}`, {
    method,
    signal: AbortSignal.timeout(10_000),
    headers: { 'content-type': 'application/vnd.schemaregistry.v1+json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, body: (await response.json()) as Record<string, unknown> };
}

const register = (subject: string, schema: object, schemaType = 'AVRO') =>
  call('POST', `/subjects/${subject}/versions`, { schema: JSON.stringify(schema), schemaType });

let subjects = 0;
const newSubject = () => `subject-${process.pid}-${Date.now()}-${(subjects += 1)}`;

test('one reader handles records of two schema versions', { skip }, async () => {
  const topic = await createTopic(admin, 1);
  const first = await register(`${topic}-value`, v1);
  const second = await register(`${topic}-value`, v2);
  const write = (schemaId: unknown, schema: object, value: object) =>
    frame(schemaId as number, avro.Type.forSchema(schema as avro.Schema).toBuffer(value));
  await producer.send({
    messages: [
      { topic, value: write(first.body.id, v1, { id: 'o-1' }) },
      { topic, value: write(second.body.id, v2, { id: 'o-2', currency: 'CZK' }) },
    ],
  });

  const reader = avro.Type.forSchema(v2 as avro.Schema);
  const consumer = new Consumer({
    clientId: 'reader',
    groupId: `reader-${topic}`,
    bootstrapBrokers: [bootstrap],
  });
  const values: Buffer[] = [];
  try {
    const stream = await consumer.consume({
      topics: [topic],
      mode: 'earliest',
      autocommit: false,
      maxFetches: 3,
      maxWaitTime: 300,
    });
    for await (const { value } of stream) values.push(value!);
  } finally {
    await consumer.close(true);
  }
  const seen = await Promise.all(
    values.map(async (value) => {
      const { schemaId, payload } = unframe(value);
      const { body } = await call('GET', `/schemas/ids/${schemaId}`);
      const writer = avro.Type.forSchema(JSON.parse(body.schema as string) as avro.Schema);
      return { ...(reader.fromBuffer(payload, reader.createResolver(writer)) as object) };
    }),
  );
  assert.deepEqual(seen, [
    { id: 'o-1', currency: 'EUR' },
    { id: 'o-2', currency: 'CZK' },
  ]);
});

test(
  'the registry refuses a required field, but only against the latest version',
  {
    skip,
  },
  async () => {
    const subject = newSubject();
    assert.equal((await register(subject, v1)).status, 200);
    assert.equal((await register(subject, v3)).status, 409);
    assert.equal((await register(subject, v2)).status, 200);
    assert.equal((await register(subject, v3)).status, 200, 'BACKWARD skips version 1');

    const strict = newSubject();
    await call('PUT', `/config/${strict}`, { compatibility: 'BACKWARD_TRANSITIVE' });
    await register(strict, v1);
    await register(strict, v2);
    assert.equal((await register(strict, v3)).status, 409);
  },
);

test(
  'an open JSON Schema refuses a new optional field and a closed one accepts it',
  {
    skip,
  },
  async () => {
    const schema = (closed: boolean, properties: object) => ({
      type: 'object',
      properties,
      ...(closed ? { additionalProperties: false } : {}),
    });
    const before = { id: { type: 'string' } };
    const later = { ...before, note: { type: 'string' } };
    const evolve = async (closed: boolean) => {
      const subject = newSubject();
      assert.equal((await register(subject, schema(closed, before), 'JSON')).status, 200);
      return (await register(subject, schema(closed, later), 'JSON')).status;
    };
    assert.equal(await evolve(false), 409);
    assert.equal(await evolve(true), 200);
  },
);
