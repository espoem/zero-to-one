import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { connect } from 'node:tls';
import type { GlideClient, GlideReturnType } from '@valkey/valkey-glide';
import { encodeCommand } from '../lib/01-resp.ts';
import { type CommandInfo, isAllowed, Permissions } from '../lib/12-access-rules.ts';
import { docker, host, openClient, port, skipWithout } from './support.ts';

const olderPort = 6383;
const skip = (await skipWithout(port)) || (await skipWithout(olderPort));
let client: GlideClient;
let older: GlideClient;
before(async () => {
  if (skip) return;
  client = await openClient({ requestTimeout: 5000 });
  older = await openClient({ addresses: [{ host, port: olderPort }], requestTimeout: 5000 });
  await client.flushall();
});
after(async () => {
  if (skip) return;
  await send('ACL', 'DELUSER', 'shop', 'report');
  for (const role of ['reader', 'cashier']) await send('ACL', 'DELROLE', role);
  client.close();
  older.close();
});

const send = (...words: string[]): Promise<GlideReturnType> => client.customCommand(words);

async function until(what: string, condition: () => Promise<boolean>): Promise<void> {
  for (let i = 0; i < 200; i += 1) {
    if (await condition().catch(() => false)) return;
    await sleep(50);
  }
  throw new Error(`timed out waiting until ${what}`);
}

/** Both outputs of the container. */
const logOf = (container: string): string =>
  execFileSync(
    'sh',
    ['-c', `"$0" logs "$1" 2>&1`, process.env.CONTAINER_CLI ?? 'docker', container],
    {
      encoding: 'utf8',
    },
  );

test('our rules and the server decide the same way', { skip }, async () => {
  const info: Record<string, CommandInfo & { arguments: string[] }> = {
    get: { categories: ['read', 'string', 'fast'], access: 'read', arguments: [] },
    set: { categories: ['write', 'string', 'slow'], access: 'write', arguments: ['v'] },
    hgetall: { categories: ['read', 'hash', 'slow'], access: 'read', arguments: [] },
    lpush: { categories: ['write', 'list', 'fast'], access: 'write', arguments: ['v'] },
  };
  const roles = {
    reader: '~shop:* +@read -hgetall',
    cashier: '%R~price:* ~cart:? +@all -@list',
  };
  const own = '~own:* +@write';
  for (const [name, rules] of Object.entries(roles)) {
    await send('ACL', 'SETROLE', name, ...rules.split(' '));
  }
  await send(
    'ACL',
    'SETUSER',
    'shop',
    'reset',
    'on',
    'nopass',
    'role=reader,cashier',
    ...own.split(' '),
  );
  const sets = [own, ...Object.values(roles)].map((rules) => new Permissions(rules));
  let allowed = 0;
  for (const [name, command] of Object.entries(info)) {
    for (const key of ['shop:1', 'price:1', 'cart:1', 'cart:10', 'own:1', 'other']) {
      const reply = await send('ACL', 'DRYRUN', 'shop', name, key, ...command.arguments);
      assert.equal(
        reply === 'OK',
        isAllowed(sets, name, command, [key]),
        `${name} ${key}: ${reply}`,
      );
      if (reply === 'OK') allowed += 1;
    }
  }
  assert.ok(allowed > 3 && allowed < 20, `${allowed}`);
});

test('a user without the right gets an error, and the log shows it', { skip }, async (t) => {
  await send(
    'ACL',
    'SETUSER',
    'report',
    'reset',
    'on',
    '>only-for-this-test',
    '~stats:*',
    '+@read',
    // The client library asks for the role of the server when it connects.
    '+info',
  );
  await send('ACL', 'LOG', 'RESET');
  const report = await openClient({
    credentials: { username: 'report', password: 'only-for-this-test' },
  });
  t.after(() => report.close());
  assert.equal(await report.get('stats:today'), null);
  await assert.rejects(report.flushall(), /PermissionDenied/);
  await assert.rejects(report.get('orders'), /PermissionDenied/);
  assert.match(JSON.stringify(await send('ACL', 'LOG')), /flushall/i);
});

test('the command log shows slow commands and large replies', { skip }, async () => {
  await client.configSet({
    'commandlog-execution-slower-than': '1000',
    'commandlog-reply-larger-than': '100000',
  });
  for (const type of ['slow', 'large-reply']) await send('COMMANDLOG', 'RESET', type);
  await client.set('page', 'x'.repeat(200_000));
  await client.get('page');
  await send('DEBUG', 'SLEEP', '0.01');
  const log = async (type: string) => JSON.stringify(await send('COMMANDLOG', 'GET', '5', type));
  assert.match(await log('large-reply'), /"get","page"/i);
  assert.match(await log('slow'), /"debug","sleep"/i);
  await client.configSet({
    'commandlog-execution-slower-than': '10000',
    'commandlog-reply-larger-than': '1048576',
  });
});

test(
  'a server moves to a new version as a replica, and back while it has no new types',
  { skip },
  async () => {
    await client.flushall();
    await older.mset(
      Object.fromEntries(Array.from({ length: 2000 }, (_, i) => [`k:${i}`, `${i}`])),
    );
    await send('REPLICAOF', 'older', '6379');
    await until('the copy is complete', async () =>
      String(await send('INFO', 'replication')).includes('master_link_status:up'),
    );
    await older.set('last', 'write');
    assert.equal(await older.wait(1, 2000), 1);
    await send('REPLICAOF', 'NO', 'ONE');
    assert.equal(await client.dbsize(), 2001);
    assert.equal(await client.get('last'), 'write');

    // The way back: without a common history the older server needs a full copy, and the new one
    // writes it in the older format.
    await send('DEBUG', 'CHANGE-REPL-ID');
    await older.customCommand(['REPLICAOF', 'valkey', '6379']);
    await client.set('from', 'new');
    await until(
      'the older server has the new key',
      async () => (await older.get('from')) === 'new',
    );

    // The older format has no expiry for hash fields.
    await older.customCommand(['REPLICAOF', 'NO', 'ONE']);
    await client.hset('cart', { apple: '1' });
    await send('HEXPIRE', 'cart', '1000', 'FIELDS', '1', 'apple');
    await send('DEBUG', 'CHANGE-REPL-ID');
    await older.customCommand(['REPLICAOF', 'valkey', '6379']);
    await until('the new server refuses the copy', async () =>
      logOf('zto-valkey').includes("Can't store key"),
    );
    await older.customCommand(['REPLICAOF', 'NO', 'ONE']);
  },
);

test(
  'with TLS a client checks the server, and the server checks the client',
  { skip },
  async () => {
    const folder = await mkdtemp(join(tmpdir(), 'valkey-tls-'));
    const openssl = (command: string) =>
      execFileSync('openssl', command.split(' '), {
        cwd: folder,
        stdio: ['ignore', 'ignore', 'pipe'],
      });
    try {
      openssl('req -x509 -newkey rsa:2048 -nodes -keyout ca.key -out ca.crt -days 1 -subj /CN=ca');
      await writeFile(join(folder, 'server.ext'), 'subjectAltName=DNS:localhost\n');
      await writeFile(join(folder, 'client.ext'), 'extendedKeyUsage=clientAuth\n');
      for (const name of ['server', 'client']) {
        openssl(
          `req -newkey rsa:2048 -nodes -keyout ${name}.key -out ${name}.csr -subj /CN=${name}`,
        );
        openssl(
          `x509 -req -in ${name}.csr -CA ca.crt -CAkey ca.key -CAcreateserial -out ${name}.crt -days 1 -extfile ${name}.ext`,
        );
      }
      docker('exec', 'zto-valkey', 'mkdir', '-p', '/tmp/tls');
      for (const file of ['ca.crt', 'server.crt', 'server.key']) {
        docker(
          'exec',
          'zto-valkey',
          'sh',
          '-c',
          `cat > /tmp/tls/${file} <<'END'\n${await readFile(join(folder, file), 'utf8')}END`,
        );
      }
      await client.configSet({
        'tls-cert-file': '/tmp/tls/server.crt',
        'tls-key-file': '/tmp/tls/server.key',
        'tls-ca-cert-file': '/tmp/tls/ca.crt',
        'tls-auth-clients': 'yes',
        'tls-port': '6390',
      });
      const [ca, cert, key] = await Promise.all(
        ['ca.crt', 'client.crt', 'client.key'].map((file) => readFile(join(folder, file))),
      );
      const ping = (options: { ca?: Buffer; cert?: Buffer; key?: Buffer }): Promise<string> =>
        new Promise((resolve) => {
          const socket = connect({ host: 'localhost', port: 6390, ...options }, () =>
            socket.write(encodeCommand('PING')),
          );
          socket.once('data', (data: Buffer) => {
            resolve(data.toString().trim());
            socket.destroy();
          });
          socket.once('error', (error) => resolve(`failed: ${error.message}`));
          socket.once('close', () => resolve('failed: closed'));
        });
      assert.ok(ca && cert && key);
      assert.equal(await ping({ ca, cert, key }), '+PONG');
      assert.match(await ping({ cert, key }), /^failed: .*certificate/, 'unknown authority');
      assert.match(await ping({ ca }), /^failed/, 'no certificate of the client');
    } finally {
      await client.configSet({ 'tls-port': '0' });
      await rm(folder, { recursive: true });
    }
  },
);
