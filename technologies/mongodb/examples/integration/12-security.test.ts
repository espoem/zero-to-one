import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { Db, MongoClient, MongoClientOptions } from 'mongodb';
import { allowed, type Role } from '../lib/12-roles.ts';
import { inContainer, missing, openClient } from './support.ts';

const address = 'mongodb://127.0.0.1:27300/?directConnection=true';
const skip = await missing(address, 'docker compose --profile security up -d --wait', {
  tls: true,
  tlsAllowInvalidCertificates: true,
});

interface Order {
  _id: string;
  customer: string;
  code: string;
  card?: string;
}

const password = 'test-only';
const place = { db: 'module12', collection: 'orders' };
const clients: MongoClient[] = [];
let folder: string;
let tls: MongoClientOptions;
let db: Db;

function connect(options: MongoClientOptions): MongoClient {
  const client = openClient({ serverSelectionTimeoutMS: 3000, ...options }, address);
  clients.push(client);
  return client;
}
const login = (username: string, authSource = 'admin'): MongoClient =>
  connect({ ...tls, auth: { username, password }, authSource });

before(async () => {
  if (skip) return;
  folder = await mkdtemp(join(tmpdir(), 'module12-'));
  for (const file of ['ca.crt', 'report.pem']) {
    writeFileSync(
      join(folder, file),
      inContainer('zto-mongo-secured', 'cat', `/data/tls/${file}`),
      {
        mode: 0o600,
      },
    );
  }
  tls = { tls: true, tlsCAFile: join(folder, 'ca.crt') };
  db = login('admin').db(place.db);
  await db.dropDatabase();
  await db.command({ dropAllUsersFromDatabase: 1 });
  await db.command({ dropAllRolesFromDatabase: 1 });
  await db.collection<Order>('orders').insertMany([
    { _id: 'o1', customer: 'anna', code: 's3cret', card: '4242' },
    { _id: 'o2', customer: 'ben', code: 'other', card: '1111' },
  ]);
  await db.command({
    createRole: 'orderReader',
    privileges: [{ resource: place, actions: ['find'] }],
    roles: [],
  });
  await db.command({
    createRole: 'orderWriter',
    privileges: [{ resource: place, actions: ['insert'] }],
    roles: ['orderReader'],
  });
  await db.command({ createUser: 'shop', pwd: password, roles: ['orderWriter'] });
});
after(async () => {
  if (skip) return;
  await db.dropDatabase();
  await db.command({ dropAllUsersFromDatabase: 1 });
  await db.command({ dropAllRolesFromDatabase: 1 });
  await Promise.all(clients.map((client) => client.close()));
  if (folder) await rm(folder, { recursive: true });
});

test('without TLS there is no connection', { skip }, async () => {
  await assert.rejects(
    connect({}).db('admin').command({ ping: 1 }),
    /MongoServerSelectionError|closed/,
  );
});

test('an unknown certificate authority is refused by the driver', { skip }, async () => {
  const command = connect({ tls: true }).db('admin').command({ ping: 1 });
  await assert.rejects(command, /certificate/);
});

test('a connection without a login may say hello and nothing else', { skip }, async () => {
  const guest = connect(tls);
  assert.equal((await guest.db('admin').command({ ping: 1 }))['ok'], 1);
  await assert.rejects(guest.db(place.db).collection('orders').findOne(), {
    codeName: 'Unauthorized',
  });
});

test('the server allows the same actions as our function', { skip }, async () => {
  const roles = new Map<string, Role>([
    ['orderReader', { privileges: [{ ...place, actions: ['find'] }], inherits: [] }],
    ['orderWriter', { privileges: [{ ...place, actions: ['insert'] }], inherits: ['orderReader'] }],
  ]);
  const shop = login('shop', place.db).db(place.db);
  const orders = shop.collection<Order>('orders');
  const attempts = [
    { action: 'find', collection: 'orders', run: () => orders.findOne() },
    {
      action: 'insert',
      collection: 'orders',
      run: () => orders.insertOne({ _id: 'o3', customer: 'eva', code: 'x' }),
    },
    { action: 'remove', collection: 'orders', run: () => orders.deleteOne({ _id: 'o3' }) },
    { action: 'find', collection: 'users', run: () => shop.collection('users').findOne() },
  ];
  for (const { action, collection, run } of attempts) {
    const expected = allowed(roles, ['orderWriter'], action, { db: place.db, collection });
    if (expected) await run();
    else await assert.rejects(run(), { codeName: 'Unauthorized' });
  }
});

test('a view shows less, and its user cannot read the collection', { skip }, async () => {
  await db.createCollection('orderList', {
    viewOn: 'orders',
    pipeline: [{ $unset: ['card', 'code'] }],
  });
  const resource = { ...place, collection: 'orderList' };
  await db.command({
    createRole: 'support',
    privileges: [{ resource, actions: ['find'] }],
    roles: [],
  });
  await db.command({ createUser: 'support', pwd: password, roles: ['support'] });
  const support = login('support', place.db).db(place.db);
  assert.deepEqual(await support.collection<Order>('orderList').findOne({ _id: 'o1' }), {
    _id: 'o1',
    customer: 'anna',
  });
  await assert.rejects(support.collection('orders').findOne(), { codeName: 'Unauthorized' });
});

test('a program can log in with a certificate and no password', { skip }, async () => {
  const external = login('admin').db('$external');
  const user = 'CN=report,OU=programs,O=example';
  await external.command({ dropAllUsersFromDatabase: 1 });
  await external.command({ createUser: user, roles: [{ role: 'orderReader', db: place.db }] });
  const report = connect({
    ...tls,
    tlsCertificateKeyFile: join(folder, 'report.pem'),
    authMechanism: 'MONGODB-X509',
  });
  assert.equal(
    (await report.db(place.db).collection<Order>('orders').findOne({ _id: 'o1' }))?.customer,
    'anna',
  );
});

test('a filter from the outside can contain an operator', { skip }, async () => {
  const orders = db.collection<Order>('orders');
  const body = JSON.parse('{ "customer": "anna", "code": { "$ne": null } }');
  const found = await orders.findOne({ customer: body.customer, code: body.code });
  assert.equal(found?._id, 'o1');
  const safe = await orders.findOne({ customer: { $eq: body.customer }, code: { $eq: body.code } });
  assert.equal(safe, null);
});
