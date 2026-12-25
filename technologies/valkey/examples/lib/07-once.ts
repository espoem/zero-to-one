import { randomUUID } from 'node:crypto';

export interface Commands {
  customCommand(words: string[]): Promise<unknown>;
}

export class InProgress extends Error {}
export class DifferentRequest extends Error {}

export interface OnceOptions {
  /** Identifies the content, so that a key cannot be used for a second, different request. */
  readonly fingerprint: string;
  readonly keepSeconds?: number;
  /** Longer than the slowest work. */
  readonly leaseMs?: number;
}

/**
 * Runs the work for the first request with this key. Later ones get the stored answer.
 * The work may only throw if it had no effect, because then the key is free again.
 */
export async function once(
  client: Commands,
  key: string,
  options: OnceOptions,
  work: () => Promise<string>,
): Promise<string> {
  const { fingerprint, keepSeconds = 86_400, leaseMs = 30_000 } = options;
  const mine = JSON.stringify({ fingerprint, lease: randomUUID() });
  const taken = await client.customCommand(['SET', key, mine, 'NX', 'GET', 'PX', String(leaseMs)]);
  if (typeof taken === 'string') {
    const found: { fingerprint: string; answer?: string } = JSON.parse(taken);
    if (found.fingerprint !== fingerprint) throw new DifferentRequest(key);
    if (found.answer === undefined) throw new InProgress(key);
    return found.answer;
  }
  let answer: string;
  try {
    answer = await work();
  } catch (error) {
    await client.customCommand(['DELIFEQ', key, mine]);
    throw error;
  }
  // The work is done. If this write fails, the claim stays, so nobody runs the work at once.
  const done = JSON.stringify({ fingerprint, answer });
  await client.customCommand(['SET', key, done, 'IFEQ', mine, 'EX', String(keepSeconds)]);
  return answer;
}
