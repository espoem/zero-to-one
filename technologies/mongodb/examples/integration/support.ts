import { execFileSync } from 'node:child_process';
import { MongoClient, type MongoClientOptions } from 'mongodb';

export const uri =
  process.env['MONGODB_URI'] ??
  'mongodb://127.0.0.1:27017,127.0.0.1:27018,127.0.0.1:27019/?replicaSet=rs0';

/** Returns a reason to skip the tests, or false when a server answers. */
export async function missing(
  address: string,
  start: string,
  options: MongoClientOptions = {},
): Promise<string | false> {
  const client = new MongoClient(address, { serverSelectionTimeoutMS: 1500, ...options });
  try {
    await client.db('admin').command({ ping: 1 });
    return false;
  } catch {
    return `no MongoDB server answers; start one with \`${start}\``;
  } finally {
    await client.close();
  }
}

export const skip = await missing(uri, 'docker compose up -d --wait');

export function openClient(options: MongoClientOptions = {}, address = uri): MongoClient {
  return new MongoClient(address, { serverSelectionTimeoutMS: 15_000, ...options });
}

/** For the end of a test file. Without a server the client was never opened. */
export async function removeDatabase(client: MongoClient | undefined, name: string): Promise<void> {
  await client?.db(name).dropDatabase();
  await client?.close();
}

/** Runs a program inside a container of the Compose file. */
export function inContainer(container: string, ...command: string[]): string {
  const cli = process.env['CONTAINER_CLI'] ?? 'docker';
  return execFileSync(cli, ['exec', container, ...command], { encoding: 'utf8' });
}
