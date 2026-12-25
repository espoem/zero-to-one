import { connect } from 'node:net';
import { encodeCommand, type Reply, ReplyReader } from './01-resp.ts';

export interface Address {
  readonly host: string;
  readonly port: number;
}

/**
 * Asks the Sentinels for the primary, and asks the server itself whether that is true.
 * GLIDE does not know Sentinel, and it refuses a connection to a replica alone.
 */
export async function findPrimary(sentinels: readonly Address[], name: string): Promise<Address> {
  for (const sentinel of sentinels) {
    const address = await ask(sentinel, 'SENTINEL', 'GET-PRIMARY-ADDR-BY-NAME', name);
    if (!Array.isArray(address)) continue;
    const primary = { host: String(address[0]), port: Number(address[1]) };
    const role = await ask(primary, 'ROLE');
    if (Array.isArray(role) && role[0] === 'master') return primary;
  }
  throw new Error(`no Sentinel knows a working primary for ${name}`);
}

/** Sends one command over its own connection. Undefined means that the server did not answer. */
export function ask({ host, port }: Address, ...command: string[]): Promise<Reply | undefined> {
  return new Promise((resolve) => {
    const reader = new ReplyReader();
    const socket = connect({ host, port, timeout: 1000 }, () => {
      socket.write(encodeCommand(...command));
    });
    const finish = (reply?: Reply) => {
      socket.destroy();
      resolve(reply);
    };
    socket.on('data', (piece: Buffer) => {
      const [reply] = reader.push(piece);
      if (reply !== undefined) finish(reply);
    });
    socket.on('error', () => finish());
    socket.on('timeout', () => finish());
    socket.on('close', () => finish());
  });
}
