import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { ChangeStream, ChangeStreamDocument, Collection, Db, MongoClient } from 'mongodb';
import { openClient, removeDatabase, skip } from './support.ts';

interface Product {
  _id: string;
  price: number;
}

let client: MongoClient;
let db: Db;
before(async () => {
  if (skip) return;
  client = openClient();
  db = client.db('module10');
  await db.dropDatabase();
});
after(() => removeDatabase(client, 'module10'));

async function fresh(name: string): Promise<Collection<Product>> {
  await db.createCollection(name);
  return db.collection<Product>(name);
}

/** Opens the stream on the server now. Without this it would open at the first read. */
async function opened<T extends ChangeStream<Product>>(stream: T): Promise<T> {
  await stream.tryNext();
  return stream;
}

async function take(stream: ChangeStream<Product>, count: number) {
  const events: ChangeStreamDocument<Product>[] = [];
  while (events.length < count) events.push(await stream.next());
  return events;
}

test('each change gives one event; an update has only the changed fields', { skip }, async () => {
  const products = await fresh('events');
  const stream = await opened(products.watch());
  await products.insertOne({ _id: 'a', price: 1 });
  await products.updateOne({ _id: 'a' }, { $set: { price: 2 } });
  await products.updateOne({ _id: 'a' }, { $set: { price: 2 } }); // changes nothing
  await products.deleteOne({ _id: 'a' });
  const [insert, update, remove] = await take(stream, 3);
  assert.equal(insert?.operationType === 'insert' && insert.fullDocument.price, 1);
  assert.ok(update?.operationType === 'update');
  assert.deepEqual(update.updateDescription.updatedFields, { price: 2 });
  assert.equal(update.fullDocument, undefined);
  assert.ok(remove?.operationType === 'delete');
  assert.deepEqual(remove.documentKey, { _id: 'a' });
  await stream.close();
});

test('a new stream continues after the stored token', { skip }, async () => {
  const products = await fresh('resume');
  const stream = await opened(products.watch());
  await products.insertOne({ _id: 'a', price: 1 });
  const [first] = await take(stream, 1);
  await stream.close();
  await products.insertOne({ _id: 'b', price: 2 }); // nobody is listening
  const next = products.watch([], { resumeAfter: first!._id });
  const [second] = await take(next, 1);
  assert.ok(second?.operationType === 'insert');
  assert.equal(second.documentKey._id, 'b');
  await next.close();
});

test(
  'updateLookup reads the document later, so it can be newer than the event',
  { skip },
  async () => {
    const products = await fresh('lookup');
    await products.insertOne({ _id: 'a', price: 1 });
    const stream = await opened(products.watch([], { fullDocument: 'updateLookup' }));
    await products.updateOne({ _id: 'a' }, { $set: { price: 2 } });
    await products.updateOne({ _id: 'a' }, { $set: { price: 3 } });
    const [event] = await take(stream, 1);
    assert.ok(event?.operationType === 'update');
    assert.deepEqual(event.updateDescription.updatedFields, { price: 2 });
    assert.equal(event.fullDocument?.price, 3);
    await stream.close();
  },
);

test('stored images show the document before and after the change', { skip }, async () => {
  await db.createCollection('images', { changeStreamPreAndPostImages: { enabled: true } });
  const products = db.collection<Product>('images');
  await products.insertOne({ _id: 'a', price: 1 });
  const options = { fullDocument: 'required', fullDocumentBeforeChange: 'required' } as const;
  const stream = await opened(products.watch([], options));
  await products.updateOne({ _id: 'a' }, { $set: { price: 2 } });
  await products.updateOne({ _id: 'a' }, { $set: { price: 3 } });
  const [event] = await take(stream, 1);
  assert.ok(event?.operationType === 'update');
  assert.equal(event.fullDocumentBeforeChange?.price, 1);
  assert.equal(event.fullDocument?.price, 2);
  await stream.close();
});

test('the server filters events before it sends them', { skip }, async () => {
  const products = await fresh('filtered');
  const stream = await opened(products.watch([{ $match: { 'fullDocument.price': { $gt: 100 } } }]));
  await products.insertMany([
    { _id: 'cheap', price: 1 },
    { _id: 'expensive', price: 500 },
  ]);
  const [event] = await take(stream, 1);
  assert.equal(event?.operationType === 'insert' && event.fullDocument._id, 'expensive');
  await stream.close();
});

test(
  'the events of a transaction come after the commit and share its number',
  { skip },
  async () => {
    const products = await fresh('transaction');
    const stream = await opened(products.watch());
    await client.withSession((session) =>
      session.withTransaction(async () => {
        await products.insertOne({ _id: 'a', price: 1 }, { session });
        await products.insertOne({ _id: 'b', price: 1 }, { session });
        assert.equal(await stream.tryNext(), null);
      }),
    );
    const [first, second] = await take(stream, 2);
    assert.ok(first?.operationType === 'insert' && second?.operationType === 'insert');
    assert.ok(first.txnNumber !== undefined && first.txnNumber === second.txnNumber);
    await stream.close();
  },
);

test('dropping the collection ends the stream; startAfter opens a new one', { skip }, async () => {
  const products = await fresh('dropped');
  const stream = await opened(products.watch());
  await products.drop();
  const [drop, invalidate] = await take(stream, 2);
  assert.equal(drop?.operationType, 'drop');
  assert.equal(invalidate?.operationType, 'invalidate');
  await assert.rejects(products.watch([], { resumeAfter: invalidate!._id }).next());
  const next = products.watch([], { startAfter: invalidate!._id });
  await products.insertOne({ _id: 'again', price: 1 });
  assert.equal((await take(next, 1))[0]?.operationType, 'insert');
  await next.close();
});
