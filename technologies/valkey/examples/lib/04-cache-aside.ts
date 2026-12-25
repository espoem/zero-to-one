import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';

export interface Commands {
  customCommand(words: string[]): Promise<unknown>;
}

export interface CacheAsideOptions {
  readonly ttlSeconds?: number;
  /** Longer than the slowest load. After it, another reader may load. */
  readonly leaseMs?: number;
  readonly pollMs?: number;
}

/** Reads through the cache. For each missing key only one reader calls `load`. */
export async function readThrough(
  client: Commands,
  key: string,
  load: () => Promise<string>,
  { ttlSeconds = 60, leaseMs = 5000, pollMs = 20 }: CacheAsideOptions = {},
): Promise<string> {
  for (;;) {
    const found = await client.customCommand(['GET', key]);
    if (typeof found === 'string' && found.startsWith('value:')) return found.slice(6);
    if (found === null) {
      const lease = `lease:${randomUUID()}`;
      const taken = await client.customCommand(['SET', key, lease, 'NX', 'PX', String(leaseMs)]);
      if (taken === 'OK') return loadWithLease(client, key, lease, load, ttlSeconds);
    }
    await sleep(pollMs);
  }
}

async function loadWithLease(
  client: Commands,
  key: string,
  lease: string,
  load: () => Promise<string>,
  ttlSeconds: number,
): Promise<string> {
  try {
    const value = await load();
    // Fails if the key was removed in the meantime, because the value may be old then.
    const store = ['SET', key, `value:${value}`, 'IFEQ', lease, 'EX', String(ttlSeconds)];
    await client.customCommand(store);
    return value;
  } catch (error) {
    await client.customCommand(['DELIFEQ', key, lease]);
    throw error;
  }
}
