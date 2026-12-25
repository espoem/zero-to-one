import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import type { ClientSession, Collection, Db, MongoClient, MongoServerError } from 'mongodb';
import { openClient, removeDatabase, skip } from './support.ts';

interface Account {
  _id: string;
  balance: number;
}

let client: MongoClient;
let db: Db;
let accounts: Collection<Account>;
before(async () => {
  if (skip) return;
  client = openClient();
  db = client.db('module07');
  await db.dropDatabase();
  accounts = db.collection('accounts');
  await db.createCollection('log');
});
beforeEach(async () => {
  if (skip) return;
  await accounts.deleteMany({});
  await db.collection('log').deleteMany({});
  await accounts.insertMany([
    { _id: 'ada', balance: 100 },
    { _id: 'bob', balance: 0 },
  ]);
});
after(() => removeDatabase(client, 'module07'));

const balance = async (_id: string, session?: ClientSession): Promise<number | undefined> =>
  (await accounts.findOne({ _id }, session === undefined ? {} : { session }))?.balance;

/** Opens a session with a running transaction, and closes it at the end of the test. */
async function inTransaction(work: (session: ClientSession) => Promise<void>): Promise<void> {
  const session = client.startSession();
  session.startTransaction();
  try {
    await work(session);
  } finally {
    await session.endSession();
  }
}

test('an error undoes all writes of the transaction', { skip }, async () => {
  const transfer = client.withSession((session) =>
    session.withTransaction(async () => {
      await accounts.updateOne({ _id: 'ada' }, { $inc: { balance: -30 } }, { session });
      await accounts.updateOne({ _id: 'bob' }, { $inc: { balance: 30 } }, { session });
      throw new Error('the rules forbid this');
    }),
  );
  await assert.rejects(transfer, /the rules forbid this/);
  assert.equal(await balance('ada'), 100);
});

test('a write without the session is not part of the transaction', { skip }, async () => {
  await inTransaction(async (session) => {
    await accounts.updateOne({ _id: 'ada' }, { $inc: { balance: -30 } }, { session });
    await accounts.updateOne({ _id: 'bob' }, { $inc: { balance: 30 } });
    await session.abortTransaction();
  });
  assert.equal(await balance('ada'), 100);
  assert.equal(await balance('bob'), 30);
});

test('a transaction reads from one moment, whatever others commit', { skip }, async () => {
  await inTransaction(async (session) => {
    assert.equal(await balance('ada', session), 100);
    await accounts.updateOne({ _id: 'ada' }, { $set: { balance: 1 } });
    assert.equal(await balance('ada', session), 100);
    assert.equal(await balance('ada'), 1);
  });
});

test('the second transaction that writes the same document fails at once', { skip }, async () => {
  await inTransaction(async (first) => {
    await accounts.updateOne({ _id: 'ada' }, { $inc: { balance: 1 } }, { session: first });
    await inTransaction(async (second) => {
      await assert.rejects(
        accounts.updateOne({ _id: 'ada' }, { $inc: { balance: 1 } }, { session: second }),
        (error: MongoServerError) =>
          error.code === 112 && error.hasErrorLabel('TransientTransactionError'),
      );
    });
    await first.commitTransaction();
  });
  assert.equal(await balance('ada'), 101);
});

test('a write outside a transaction waits for the transaction', { skip }, async () => {
  await inTransaction(async (session) => {
    await accounts.updateOne({ _id: 'ada' }, { $inc: { balance: 1 } }, { session });
    let done = false;
    const outside = accounts.updateOne({ _id: 'ada' }, { $inc: { balance: 10 } }).then(() => {
      done = true;
    });
    await balance('bob');
    assert.equal(done, false);
    await session.commitTransaction();
    await outside;
  });
  assert.equal(await balance('ada'), 111);
});

test('two transactions can break a rule that each of them has checked', { skip }, async () => {
  await accounts.updateMany({}, { $set: { balance: 1 } });
  const leave = async (me: string, other: string, session: ClientSession): Promise<void> => {
    assert.equal(await balance(other, session), 1);
    await accounts.updateOne({ _id: me }, { $set: { balance: 0 } }, { session });
  };
  await inTransaction(async (first) => {
    await inTransaction(async (second) => {
      await leave('ada', 'bob', first);
      await leave('bob', 'ada', second);
      await second.commitTransaction();
    });
    await first.commitTransaction();
  });
  assert.equal(await accounts.countDocuments({ balance: 1 }), 0);
});

test('withTransaction runs the function again after a conflict', { skip }, async () => {
  let runs = 0;
  await client.withSession((session) =>
    session.withTransaction(async () => {
      runs += 1;
      const before = await balance('ada', session);
      if (runs === 1) await accounts.updateOne({ _id: 'ada' }, { $inc: { balance: 1 } });
      await accounts.updateOne({ _id: 'ada' }, { $set: { balance: before! * 2 } }, { session });
    }),
  );
  assert.equal(runs, 2);
  assert.equal(await balance('ada'), 202);
});

test('a duplicate key ends the whole transaction', { skip }, async () => {
  await inTransaction(async (session) => {
    await accounts.insertOne({ _id: 'cyril', balance: 0 }, { session });
    await assert.rejects(accounts.insertOne({ _id: 'ada', balance: 0 }, { session }), {
      code: 11000,
    });
    await assert.rejects(accounts.insertOne({ _id: 'dana', balance: 0 }, { session }), {
      codeName: 'NoSuchTransaction',
    });
  });
  assert.equal(await accounts.countDocuments(), 2);
});

test('a lost answer to the commit does not commit twice', { skip }, async () => {
  const admin = client.db('admin');
  await admin.command({
    configureFailPoint: 'failCommand',
    mode: { times: 1 },
    data: {
      failCommands: ['commitTransaction'],
      writeConcernError: { code: 91, errmsg: 'shutting down' },
    },
  });
  await client.withSession((session) =>
    session.withTransaction(async () => {
      await accounts.updateOne({ _id: 'ada' }, { $inc: { balance: 5 } }, { session });
    }),
  );
  assert.equal(await balance('ada'), 105);
});

test('a failed write concern does not undo the write', { skip }, async () => {
  await assert.rejects(
    accounts.updateOne({ _id: 'ada' }, { $set: { balance: 7 } }, { writeConcern: { w: 5 } }),
    { codeName: 'UnsatisfiableWriteConcern' },
  );
  assert.equal(await balance('ada'), 7);
});

test('a session reads its own write from a secondary', { skip }, async () => {
  const options = { readPreference: 'secondary', readConcern: { level: 'majority' } } as const;
  await client.withSession({ causalConsistency: true }, async (session) => {
    for (let value = 0; value < 20; value++) {
      const writeConcern = { w: 'majority' } as const;
      await accounts.updateOne(
        { _id: 'bob' },
        { $set: { balance: value } },
        { session, writeConcern },
      );
      const read = await accounts.findOne({ _id: 'bob' }, { session, ...options });
      assert.equal(read?.balance, value);
    }
  });
});

test('a snapshot session reads several collections as of one moment', { skip }, async () => {
  const log = db.collection('log');
  await log.insertOne({ text: 'first' }, { writeConcern: { w: 'majority' } });
  await client.withSession({ snapshot: true }, async (session) => {
    assert.equal((await log.find({}, { session }).toArray()).length, 1);
    await accounts.updateOne({ _id: 'ada' }, { $set: { balance: 0 } });
    await log.insertOne({ text: 'second' });
    assert.equal(await balance('ada', session), 100);
    assert.equal((await log.find({}, { session }).toArray()).length, 1);
  });
});

test('the default is to wait for a majority', { skip }, async () => {
  const defaults = await client.db('admin').command({ getDefaultRWConcern: 1 });
  assert.equal(defaults['defaultWriteConcern'].w, 'majority');
  assert.equal(defaults['defaultReadConcern'].level, 'local');
});
