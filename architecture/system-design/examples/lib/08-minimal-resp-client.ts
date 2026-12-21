// Extracted minimal RESP2 client from 08-redis-integration.test.ts.
import net from 'node:net';

export type RespValue = string | number | null | RespValue[];

/**
 * Minimal zero-dependency RESP2 client over node:net for Redis / Valkey integration tests.
 */
export class MinimalRespClient {
  private readonly socket: net.Socket;
  private buffer: Buffer = Buffer.alloc(0);
  private readonly waiters: Array<{
    resolve: (value: RespValue) => void;
    reject: (err: Error) => void;
  }> = [];

  private constructor(socket: net.Socket) {
    this.socket = socket;
    socket.on('data', (chunk: Buffer) => {
      this.buffer = Buffer.concat([this.buffer, chunk]);
      this.drainResponses();
    });
    socket.on('error', (err) => {
      while (this.waiters.length > 0) {
        this.waiters.shift()?.reject(err);
      }
    });
  }

  static async connect(host: string, port: number, timeoutMs = 500): Promise<MinimalRespClient> {
    return new Promise((resolve, reject) => {
      const socket = net.createConnection({ host, port });
      const timer = setTimeout(() => {
        socket.destroy();
        reject(new Error(`Connection timeout to ${host}:${port}`));
      }, timeoutMs);

      socket.once('connect', () => {
        clearTimeout(timer);
        resolve(new MinimalRespClient(socket));
      });
      socket.once('error', (err) => {
        clearTimeout(timer);
        socket.destroy();
        reject(err);
      });
    });
  }

  command(...args: Array<string | number>): Promise<RespValue> {
    const parts: Buffer[] = [Buffer.from(`*${args.length}\r\n`, 'utf8')];
    for (const arg of args) {
      const buf = Buffer.from(String(arg), 'utf8');
      parts.push(Buffer.from(`$${buf.byteLength}\r\n`, 'utf8'), buf, Buffer.from('\r\n', 'utf8'));
    }
    const payload = Buffer.concat(parts);
    return new Promise((resolve, reject) => {
      this.waiters.push({ resolve, reject });
      this.socket.write(payload);
    });
  }

  close(): void {
    this.socket.destroy();
  }

  private drainResponses(): void {
    while (this.waiters.length > 0) {
      const parsed = this.tryParseValue(0);
      if (!parsed) break;
      this.buffer = this.buffer.subarray(parsed.nextOffset);
      const waiter = this.waiters.shift();
      if (parsed.error) {
        waiter?.reject(parsed.error);
      } else {
        waiter?.resolve(parsed.value);
      }
    }
  }

  private tryParseValue(
    offset: number,
  ): { value: RespValue; error?: Error; nextOffset: number } | null {
    if (offset >= this.buffer.length) return null;
    const lineEnd = this.buffer.indexOf('\r\n', offset);
    if (lineEnd === -1) return null;

    const prefix = String.fromCharCode(this.buffer[offset] ?? 0);
    const line = this.buffer.subarray(offset + 1, lineEnd).toString('utf8');

    if (prefix === '+') {
      return { value: line, nextOffset: lineEnd + 2 };
    }
    if (prefix === '-') {
      return { value: null, error: new Error(`Redis error: ${line}`), nextOffset: lineEnd + 2 };
    }
    if (prefix === ':') {
      return { value: Number(line), nextOffset: lineEnd + 2 };
    }
    if (prefix === '$') {
      const len = Number(line);
      if (len === -1) return { value: null, nextOffset: lineEnd + 2 };
      const endOfBulk = lineEnd + 2 + len;
      if (this.buffer.length < endOfBulk + 2) return null;
      const value = this.buffer.subarray(lineEnd + 2, endOfBulk).toString('utf8');
      return { value, nextOffset: endOfBulk + 2 };
    }
    if (prefix === '*') {
      const count = Number(line);
      if (count === -1) return { value: null, nextOffset: lineEnd + 2 };
      const items: RespValue[] = [];
      let cursor = lineEnd + 2;
      for (let i = 0; i < count; i += 1) {
        const elem = this.tryParseValue(cursor);
        if (!elem) return null;
        if (elem.error) return elem;
        items.push(elem.value);
        cursor = elem.nextOffset;
      }
      return { value: items, nextOffset: cursor };
    }

    return {
      value: null,
      error: new Error(`Unsupported RESP prefix: ${prefix}`),
      nextOffset: this.buffer.length,
    };
  }
}
