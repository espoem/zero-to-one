import { createHmac } from 'node:crypto';

const hmac = (key: string | Buffer, text: string): Buffer =>
  createHmac('sha256', key).update(text).digest();

/** Runs in the program. It turns a value into tokens that say nothing about the value. */
export function tokensOf(key: Buffer, value: string, partitions: number): Buffer[] {
  return Array.from({ length: partitions }, (_, n) => hmac(key, `${n}/${value}`));
}

/** Runs on the server, which never sees the key or a value. */
export class TagIndex {
  private readonly counters = new Map<string, number>();
  private readonly ids = new Map<string, string>();

  /** Each entry gets another tag, also when the token is the same. */
  add(id: string, token: Buffer): void {
    const counter = hmac(token, 'counter').toString('hex');
    const next = (this.counters.get(counter) ?? 0) + 1;
    this.counters.set(counter, next);
    this.ids.set(hmac(token, String(next)).toString('hex'), id);
  }

  /** Calculates the tags of all entries again, one after the other. */
  find(tokens: readonly Buffer[]): string[] {
    const found: string[] = [];
    for (const token of tokens) {
      const last = this.counters.get(hmac(token, 'counter').toString('hex')) ?? 0;
      for (let n = 1; n <= last; n += 1) {
        // invariant: found contains the entries 1 to n - 1 of this token
        found.push(this.ids.get(hmac(token, String(n)).toString('hex'))!);
      }
    }
    return found;
  }

  /** What a thief sees who copies the index. */
  get stolen(): string[] {
    return [...this.ids.keys()];
  }
}
