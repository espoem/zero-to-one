import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { after, before, test } from 'node:test';
import { Binary, ClientEncryption, type Document, Int32, type MongoClient } from 'mongodb';
import { openClient, skip } from './support.ts';

const keyVaultNamespace = 'module12.__keyVault';
// A key in the program is good enough for a test. In production it is in a key service.
const kmsProviders = { local: { key: randomBytes(96) } };
const autoEncryption = { keyVaultNamespace, kmsProviders, bypassQueryAnalysis: true };
const age = { min: new Int32(0), max: new Int32(130), trimFactor: 4, sparsity: 1n };
const name = {
  caseSensitive: false,
  diacriticSensitive: false,
  prefix: { strMinQueryLength: 2, strMaxQueryLength: 6 },
};

let server: MongoClient;
let program: MongoClient;
let encryption: ClientEncryption;
let keys: Record<'illness' | 'age' | 'name', Binary>;

before(async () => {
  if (skip) return;
  server = openClient();
  program = openClient({ autoEncryption });
  await server.db('module12').dropDatabase();
  encryption = new ClientEncryption(server, { keyVaultNamespace, kmsProviders });
  const newKey = (): Promise<Binary> => encryption.createDataKey('local');
  keys = { illness: await newKey(), age: await newKey(), name: await newKey() };
  const fields = [
    {
      path: 'illness',
      keyId: keys.illness,
      bsonType: 'string',
      queries: { queryType: 'equality' },
    },
    { path: 'age', keyId: keys.age, bsonType: 'int', queries: { queryType: 'range', ...age } },
    {
      path: 'name',
      keyId: keys.name,
      bsonType: 'string',
      queries: {
        queryType: 'prefix',
        ...name.prefix,
        caseSensitive: false,
        diacriticSensitive: false,
      },
    },
  ];
  await program.db('module12').createCollection('patients', { encryptedFields: { fields } });
  const patients = [
    { _id: 1, name: 'Žaneta', illness: 'flu', age: 30 },
    { _id: 2, name: 'Zanda', illness: 'flu', age: 64 },
    { _id: 3, name: 'Karel', illness: 'diabetes', age: 71 },
  ];
  for (const patient of patients) {
    await program
      .db('module12')
      .collection<Document>('patients')
      .insertOne({
        _id: patient._id as never,
        name: await encryption.encrypt(patient.name, nameOptions),
        illness: await encryption.encrypt(patient.illness, equalOptions()),
        age: await encryption.encrypt(new Int32(patient.age), rangeOptions()),
      });
  }
});
after(async () => {
  await program?.close();
  await server?.db('module12').dropDatabase();
  await server?.close();
});

const nameOptions = {
  get keyId() {
    return keys.name;
  },
  algorithm: 'String',
  contentionFactor: 8,
  stringOptions: name,
} as const;
const equalOptions = () =>
  ({ keyId: keys.illness, algorithm: 'Indexed', contentionFactor: 8 }) as const;
const rangeOptions = () =>
  ({ keyId: keys.age, algorithm: 'Range', contentionFactor: 8, rangeOptions: age }) as const;

const find = (filter: Document): Promise<Document[]> =>
  program
    .db('module12')
    .collection('patients')
    .find(filter, { projection: { __safeContent__: 0 }, sort: { _id: 1 } })
    .toArray();

test('a program with the key finds and reads the patients', { skip }, async () => {
  const flu = await encryption.encrypt('flu', { ...equalOptions(), queryType: 'equality' });
  assert.deepEqual(await find({ illness: flu }), [
    { _id: 1, name: 'Žaneta', illness: 'flu', age: 30 },
    { _id: 2, name: 'Zanda', illness: 'flu', age: 64 },
  ]);
});

test('the server has no text, and equal values look different', { skip }, async () => {
  const rows = await server.db('module12').collection('patients').find().sort({ _id: 1 }).toArray();
  const [first, second] = rows.map((row) => row['illness']);
  assert.ok(first instanceof Binary && second instanceof Binary);
  assert.notEqual(first.toString('hex'), second.toString('hex'));
  assert.equal(JSON.stringify(rows).includes('flu'), false);
});

test('a range works on encrypted numbers', { skip }, async () => {
  const older = await encryption.encryptExpression(
    { $and: [{ age: { $gte: new Int32(60) } }, { age: { $lte: new Int32(130) } }] },
    { ...rangeOptions(), queryType: 'range' },
  );
  assert.deepEqual(
    (await find(older)).map((row) => row['_id']),
    [2, 3],
  );
});

test('the beginning of a name is found without case and accents', { skip }, async () => {
  const prefix = await encryption.encrypt('zan', {
    ...nameOptions,
    keyId: keys.name,
    queryType: 'prefix',
  });
  const rows = await find({ $expr: { $encStrStartsWith: { input: '$name', prefix } } });
  assert.deepEqual(
    rows.map((row) => row['_id']),
    [1, 2],
  );
});

test('deterministic encryption gives equal values the same bytes', { skip }, async () => {
  const options = {
    keyId: keys.illness,
    algorithm: 'AEAD_AES_256_CBC_HMAC_SHA_512-Deterministic',
  } as const;
  const [a, b] = [
    await encryption.encrypt('flu', options),
    await encryption.encrypt('flu', options),
  ];
  assert.equal(a.toString('hex'), b.toString('hex'));
});

test('without its data key a value is lost for ever', { skip }, async () => {
  const keyId = await encryption.createDataKey('local');
  const secret = await encryption.encrypt('anna', { keyId, algorithm: 'Unindexed' });
  assert.equal(await encryption.decrypt(secret), 'anna');
  await encryption.deleteKey(keyId);
  const later = new ClientEncryption(server, { keyVaultNamespace, kmsProviders });
  await assert.rejects(later.decrypt(secret), /not all keys requested were satisfied/);
});
