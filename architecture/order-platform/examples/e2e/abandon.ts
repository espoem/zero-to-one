// Changes a product inside a transaction and then waits. The test kills this program.
import { MongoClient } from 'mongodb';

const client = new MongoClient(process.argv[2]!);
const session = client.startSession();
session.startTransaction();
await client
  .db('stock')
  .collection<{ _id: string }>('products')
  .updateOne({ _id: process.argv[3]! }, { $inc: { pieces: -1 } }, { session });
console.log('changed');
