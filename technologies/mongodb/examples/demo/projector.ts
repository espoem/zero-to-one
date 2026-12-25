// Keeps `listings`, the collection behind the search page, equal to `products`.
// It can be killed at any moment, because every step can be repeated. Run only one copy: of two, the
// slower one could write an older listing over a newer one.
import { setTimeout as sleep } from 'node:timers/promises';
import type { ChangeStreamDocument, Document } from 'mongodb';
import { MongoServerError } from 'mongodb';
import type { Position, Product } from './config.ts';
import { collectionsOf, databaseOf, openClient } from './config.ts';

const HISTORY_LOST = 286;

const client = openClient('projector');
const { products, listings, positions } = collectionsOf(client);
let stopping = false;

const toListing: Document[] = [
  {
    $project: {
      name: 1,
      brand: 1,
      kind: 1,
      colours: { $setUnion: ['$variants.colour'] },
      priceFrom: { $min: '$variants.price' },
      available: { $gt: [{ $sum: '$variants.stock' }, 0] },
    },
  },
  { $merge: { into: 'listings', whenMatched: 'replace' } },
];

/** Reads the products as they are now. Repeating this gives the same listings. */
async function refresh(ids: readonly string[]): Promise<void> {
  await products.aggregate([{ $match: { _id: { $in: ids } } }, ...toListing]).toArray();
  const rows = await products.find({ _id: { $in: ids } }, { projection: { _id: 1 } }).toArray();
  const existing = new Set(rows.map(({ _id }) => _id));
  await listings.deleteMany({ _id: { $in: ids.filter((id) => !existing.has(id)) } });
}

const save = (position: Omit<Position, '_id'>): Promise<unknown> =>
  positions.replaceOne({ _id: 'listings' }, position, { upsert: true });

/** The moment is taken before the first read and stored after the last write. */
async function buildAll(): Promise<Position> {
  const { operationTime } = await databaseOf(client).command({ ping: 1 });
  await products.aggregate(toListing).toArray();
  const orphans = await listings
    .aggregate<{ _id: string }>([
      { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'origin' } },
      { $match: { origin: [] } },
      { $project: { _id: 1 } },
    ])
    .toArray();
  await listings.deleteMany({ _id: { $in: orphans.map(({ _id }) => _id) } });
  await save({ startAt: operationTime });
  return { _id: 'listings', startAt: operationTime };
}

/** Applies up to 500 changes or one second together, and only then stores the position. */
async function follow(): Promise<void> {
  const position = (await positions.findOne()) ?? (await buildAll());
  const from =
    position.token === undefined
      ? { startAtOperationTime: position.startAt }
      : { resumeAfter: position.token };
  const stream = products.watch<Product, ChangeStreamDocument<Product>>([], {
    ...from,
    maxAwaitTimeMS: 200,
  });
  console.log('projector ready');
  try {
    while (!stopping) {
      const ids = new Set<string>();
      const end = Date.now() + 1000;
      for (let n = 0; n < 500 && Date.now() < end; n += 1) {
        const change = await stream.tryNext();
        if (change === null) break;
        if ('documentKey' in change) ids.add(change.documentKey._id);
      }
      if (ids.size === 0) continue;
      await refresh([...ids]);
      await save({ token: stream.resumeToken });
    }
  } finally {
    await stream.close();
  }
}

process.once('SIGTERM', () => {
  stopping = true;
});
while (!stopping) {
  try {
    await follow();
  } catch (error) {
    console.error(`projector: ${String(error)}`);
    // The oplog no longer has the position, so the listings must be built again.
    if (error instanceof MongoServerError && error.code === HISTORY_LOST) {
      await positions.deleteMany();
    }
    await sleep(500);
  }
}
await client.close();
