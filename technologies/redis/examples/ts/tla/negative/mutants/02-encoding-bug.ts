// Faithful copy of EncodingConfig, DEFAULTS and HashModel from
// technologies/redis/examples/ts/lib/encoding.ts with one seeded bug: HDEL downgrades a
// hashtable-encoded hash back to listpack when it shrinks below the threshold.
export interface EncodingConfig {
  hashMaxListpackEntries: number;
  hashMaxListpackValue: number;
  setMaxIntsetEntries: number;
  setMaxListpackEntries: number;
  setMaxListpackValue: number;
  zsetMaxListpackEntries: number;
  zsetMaxListpackValue: number;
}

export const DEFAULTS: EncodingConfig = {
  hashMaxListpackEntries: 512,
  hashMaxListpackValue: 64,
  setMaxIntsetEntries: 512,
  setMaxListpackEntries: 128,
  setMaxListpackValue: 64,
  zsetMaxListpackEntries: 128,
  zsetMaxListpackValue: 64,
};

const bytes = (s: string) => {
  let n = 0;
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    n += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
  }
  return n;
};

export class HashModel {
  encoding: 'listpack' | 'hashtable' = 'listpack';
  private readonly fields = new Map<string, string>();
  private readonly cfg: EncodingConfig;
  constructor(cfg: EncodingConfig = DEFAULTS) {
    this.cfg = cfg;
  }
  hset(field: string, value: string): void {
    this.fields.set(field, value);
    if (
      this.encoding === 'listpack' &&
      (this.fields.size > this.cfg.hashMaxListpackEntries ||
        bytes(field) > this.cfg.hashMaxListpackValue ||
        bytes(value) > this.cfg.hashMaxListpackValue)
    ) {
      this.encoding = 'hashtable';
    }
  }
  hdel(field: string): void {
    this.fields.delete(field);
    if (this.encoding === 'hashtable' && this.fields.size <= this.cfg.hashMaxListpackEntries) {
      this.encoding = 'listpack';
    }
  }
  get size(): number {
    return this.fields.size;
  }
}
