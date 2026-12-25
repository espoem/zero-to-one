// The database connection without PostgreSQL: a small server speaks just enough of its protocol.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, type AddressInfo } from 'node:net';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

/** One message of PostgreSQL: a letter, the length and the content. */
function message(type: string, content: string): Buffer {
  const length = Buffer.alloc(4);
  length.writeInt32BE(4 + content.length);
  return Buffer.concat([Buffer.from(type), length, Buffer.from(content, 'latin1')]);
}

test('negative: a server that stops during a transaction ends the transaction and not the program', async () => {
  const server = createServer((socket) => {
    socket.once('data', () => {
      socket.write(Buffer.concat([message('R', '\0\0\0\0'), message('Z', 'I')]));
      socket.once('data', () => {
        socket.end(Buffer.concat([message('C', 'BEGIN\0'), message('Z', 'T')]));
      });
    });
    socket.on('error', () => undefined);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  process.env['DATABASE_URL'] = `postgres://postgres@127.0.0.1:${port}/orders`;
  const { Database, transaction } = await import('./orders/database.ts');
  const database = new Database();
  try {
    // The connection breaks between two queries, when no query is there to report the error.
    const work = transaction(database, async (client) => {
      await sleep(50);
      await client.query('SELECT 1');
    });
    await assert.rejects(work, /not queryable|terminated/);
    assert.equal(database.totalCount, 0, 'the broken connection must not go back to the pool');
  } finally {
    await database.end();
    server.close();
  }
});
