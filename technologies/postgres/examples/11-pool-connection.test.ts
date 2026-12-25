// The pool of the demo without PostgreSQL: a small server speaks just enough of its protocol.
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer, type AddressInfo } from 'node:net';
import { test } from 'node:test';

/** One message of PostgreSQL: a letter, the length and the content. */
function message(type: string, content: string): Buffer {
  const length = Buffer.alloc(4);
  length.writeInt32BE(4 + content.length);
  return Buffer.concat([Buffer.from(type), length, Buffer.from(content, 'latin1')]);
}

test('negative: a connection that breaks during a transaction ends the request and not the process', async () => {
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
  process.env.APP_URL = `postgres://ledger_app@127.0.0.1:${port}/ledger`;
  const { accounts, pool } = await import('./demo/ledger.ts');
  try {
    await assert.rejects(accounts(1), /not queryable|terminated/);
    assert.equal(pool.totalCount, 0, 'the broken connection must not go back to the pool');
  } finally {
    await pool.end();
    server.close();
  }
});
