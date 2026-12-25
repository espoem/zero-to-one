// Runs the server as a process of its own and kills it. The devices use real files and real HTTP.
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { after, afterEach, beforeEach, test } from 'node:test';
import fc from 'fast-check';
import { Replica, SyncLog, type Entry } from '../ts/lib/11-sync-log.ts';
import { Device } from './device.ts';
import { Store } from './store.ts';
import { sync } from './sync.ts';

const root = mkdtempSync(join(tmpdir(), 'notes-demo-'));
after(() => rmSync(root, { recursive: true, force: true }));

let directory: string;
let server: ChildProcess;
let url: string;
let devices: Device[];

async function start(database = 'server.db', port = 0): Promise<void> {
  const script = join(import.meta.dirname, 'server.ts');
  server = spawn(process.execPath, [script, join(directory, database), String(port)], {
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  for await (const line of createInterface({ input: server.stdout! })) {
    url = `http://127.0.0.1:${line.split(' ').at(-1)}`;
    return;
  }
  throw new Error('the server did not start');
}

async function stop(signal: NodeJS.Signals = 'SIGTERM'): Promise<void> {
  if (server.exitCode !== null || server.signalCode !== null) return;
  const exit = new Promise((resolve) => server.once('exit', resolve));
  server.kill(signal);
  await exit;
}

function open(name: string): Device {
  const device = new Device(join(directory, `${name}.db`));
  devices.push(device);
  return device;
}

const texts = (device: Device) => device.notes().map((n) => n.text);

/** The log, read directly from the file of the server. */
function log(): Entry[] {
  const store = new Store(join(directory, 'server.db'));
  try {
    return store.db.prepare('SELECT * FROM log ORDER BY seq').all() as unknown as Entry[];
  } finally {
    store.db.close();
  }
}

const post = (body: string) => fetch(`${url}/sync`, { method: 'POST', body });

/** A proxy that calls `before` when the server has answered, and drops the answer if it returns false. */
async function proxy(before: () => boolean): Promise<{ address: string; server: Server }> {
  const between = createServer(async (request, response) => {
    const answer = await fetch(`${url}/sync`, {
      method: 'POST',
      body: Buffer.concat(await Array.fromAsync(request as AsyncIterable<Buffer>)),
    });
    const text = await answer.text();
    if (before()) response.writeHead(answer.status).end(text);
    else request.socket.destroy();
  });
  await new Promise<void>((resolve) => between.listen(0, '127.0.0.1', resolve));
  const { port } = between.address() as AddressInfo;
  return { address: `http://127.0.0.1:${port}`, server: between };
}

beforeEach(async () => {
  directory = mkdtempSync(join(root, 'test-'));
  devices = [];
  await start();
});
afterEach(async () => {
  for (const device of devices) device.db.close();
  await stop('SIGKILL');
});

test('two devices that work offline end with the same notes', async () => {
  const [phone, laptop] = [open('phone'), open('laptop')];
  phone.write('milk', 'buy milk');
  phone.write('milk', 'buy milk and bread');
  laptop.write('trip', 'book the train');
  assert.deepEqual(texts(phone), ['buy milk and bread']);

  await sync(phone, url);
  await sync(laptop, url);
  await sync(phone, url);
  assert.deepEqual(texts(phone), ['buy milk and bread', 'book the train']);
  assert.deepEqual(laptop.notes(), phone.notes());

  laptop.write('milk', null);
  await sync(laptop, url);
  await sync(phone, url);
  assert.deepEqual(texts(phone), ['book the train']);
});

test('two edits of the same version leave both texts, the later one as a copy', async () => {
  const [phone, laptop] = [open('phone'), open('laptop')];
  phone.write('plan', 'first version');
  await sync(phone, url);
  await sync(laptop, url);

  phone.write('plan', 'edited on the phone');
  laptop.write('plan', 'edited on the laptop');
  laptop.write('plan', 'edited twice on the laptop');
  await sync(phone, url);
  await sync(laptop, url);
  await sync(phone, url);

  assert.deepEqual(texts(phone), ['edited on the phone', 'edited twice on the laptop']);
  assert.deepEqual(laptop.notes(), phone.notes());
  assert.equal(phone.notes()[0]?.note, 'plan');
});

test('an edit survives a deletion that did not know it, in both orders', async () => {
  for (const editFirst of [true, false]) {
    const [phone, laptop] = [open(`phone-${editFirst}`), open(`laptop-${editFirst}`)];
    phone.write(`note-${editFirst}`, 'old text');
    await sync(phone, url);
    await sync(laptop, url);
    phone.write(`note-${editFirst}`, `new text ${editFirst}`);
    laptop.write(`note-${editFirst}`, null);
    for (const device of editFirst ? [phone, laptop, phone] : [laptop, phone, laptop]) {
      await sync(device, url);
    }
    assert.ok(texts(phone).includes(`new text ${editFirst}`));
    assert.deepEqual(laptop.notes(), phone.notes());
  }
});

test('a lost response does not repeat or lose a change', async () => {
  const phone = open('phone');
  phone.write('a', 'one');
  phone.write('b', 'two');
  const broken = await proxy(() => false);
  await assert.rejects(sync(phone, broken.address), /fetch failed/);
  broken.server.close();
  assert.equal(log().length, 2, 'the server has the changes');
  assert.equal(phone.pending().length, 2, 'the device does not know it');

  await sync(phone, url);
  assert.equal(log().length, 2);
  assert.equal(phone.pending().length, 0);
  assert.deepEqual(texts(phone), ['one', 'two']);
});

test('an edit during a running request is not lost', async () => {
  const phone = open('phone');
  phone.write('a', 'before');
  let answers = 0;
  const slow = await proxy(() => {
    answers += 1;
    if (answers === 1) phone.write('a', 'during');
    return true;
  });
  await sync(phone, slow.address);
  slow.server.close();
  slow.server.closeAllConnections();
  assert.equal(answers, 2);
  assert.deepEqual(texts(phone), ['during']);
  assert.deepEqual(
    log().map((e) => e.text),
    ['before', 'during'],
  );
});

test('two sync runs of one device at the same time do not disturb each other', async () => {
  const phone = open('phone');
  for (let i = 0; i < 30; i++) phone.write(`note-${i}`, 'text');
  await Promise.all([sync(phone, url), sync(phone, url), sync(phone, url)]);
  assert.equal(log().length, 30);
  assert.equal(phone.notes().length, 30);
});

test('killing the server again and again loses nothing and repeats nothing', async () => {
  const { port } = new URL(url);
  const workers = [open('d0'), open('d1'), open('d2'), open('d3')];
  const rounds = 40;
  let running = true;
  const work = workers.map(async (device, d) => {
    for (let i = 1; i <= rounds; i++) {
      device.write(`note-${d}-${i}`, `text ${d}-${i}`);
      for (;;) {
        try {
          await sync(device, url);
          break;
        } catch (error) {
          assert.match(String(error), /fetch failed|terminated/);
          await new Promise((resolve) => setTimeout(resolve, 10));
        }
      }
    }
  });
  let kills = 0;
  const killer = (async () => {
    while (running) {
      await new Promise((resolve) => setTimeout(resolve, 15));
      await stop('SIGKILL');
      kills += 1;
      await start('server.db', Number(port));
    }
  })();
  try {
    await Promise.all(work);
  } finally {
    running = false;
    await killer;
  }
  for (const device of workers) await sync(device, url);

  const entries = log();
  assert.ok(kills >= 3, `only ${kills} kills`);
  assert.equal(entries.length, workers.length * rounds);
  assert.equal(new Set(entries.map((e) => e.text)).size, entries.length);
  for (const device of workers) assert.equal(device.notes().length, entries.length);
});

test('killing the app keeps every change that it has confirmed to the user', async () => {
  const path = join(directory, 'phone.db');
  const script = `
    const { Device } = await import(${JSON.stringify(join(import.meta.dirname, 'device.ts'))});
    const { sync } = await import(${JSON.stringify(join(import.meta.dirname, 'sync.ts'))});
    const device = new Device(process.argv[1]);
    const run = Date.now();
    for (let i = 1; ; i++) {
      device.write(run + '-' + i, 'text');
      console.log(run + '-' + i);
      if (i % 5 === 0) await sync(device, process.argv[2]);
    }`;
  const confirmed: string[] = [];
  for (let round = 1; round <= 3; round++) {
    const app = spawn(process.execPath, ['--input-type=module', '-e', script, path, url], {
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    const exit = new Promise((resolve) => app.once('exit', resolve));
    let seen = 0;
    for await (const line of createInterface({ input: app.stdout })) {
      confirmed.push(line);
      if (++seen === 20 + round) app.kill('SIGKILL');
    }
    await exit;
  }
  const phone = open('phone');
  await sync(phone, url);
  const notes = new Set(phone.notes().map((n) => n.note));
  assert.ok(confirmed.length >= 60);
  assert.deepEqual(
    confirmed.filter((note) => !notes.has(note)),
    [],
  );
  assert.equal(log().length, notes.size);
});

test('a copied device file gets a name of its own, and both keep their notes', async () => {
  const phone = open('phone');
  phone.write('shared', 'written before the copy');
  phone.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  copyFileSync(join(directory, 'phone.db'), join(directory, 'copy.db'));
  const copy = open('copy');
  assert.equal(copy.self.device, phone.self.device);

  phone.write('p', 'only on the phone');
  copy.write('c', 'only on the copy');
  copy.write('d', 'also only on the copy');
  await sync(phone, url);
  await sync(copy, url);
  await sync(phone, url);

  assert.notEqual(copy.self.device, phone.self.device);
  assert.deepEqual(texts(phone), [
    'only on the copy',
    'also only on the copy',
    'only on the phone',
    'written before the copy',
  ]);
  assert.deepEqual(copy.notes(), phone.notes());
  copy.write('e', 'under the new name');
  await sync(copy, url);
  await sync(phone, url);
  assert.deepEqual(copy.notes(), phone.notes());
});

test('a device notices a server that was restored from an old backup', async () => {
  const phone = open('phone');
  phone.write('a', 'in the backup');
  await sync(phone, url);
  await stop();
  copyFileSync(join(directory, 'server.db'), join(directory, 'backup.db'));
  await start();
  phone.write('b', 'after the backup');
  await sync(phone, url);
  await stop();

  await start('backup.db');
  const laptop = open('laptop');
  laptop.write('c', 'takes the same place in the log');
  await sync(laptop, url);
  await assert.rejects(sync(phone, url), /409.*other history/);
  assert.deepEqual(texts(phone), ['in the backup', 'after the backup']);
});

test('an error in the middle of a batch changes nothing, on the server and on the device', () => {
  const store = new Store(':memory:');
  const phone = open('phone');
  phone.write('good', 'text');
  phone.write('bad', 'text');
  store.db.exec(`CREATE TRIGGER fail BEFORE INSERT ON version WHEN NEW.note = 'bad'
    BEGIN SELECT RAISE(ABORT, 'disk error'); END`);
  assert.throws(() => store.sync(phone.pending(), null), /disk error/);
  assert.equal(store.db.prepare('SELECT count(*) AS n FROM log').get()?.['n'], 0);

  store.db.exec('DROP TRIGGER fail');
  const reply = store.sync(phone.pending(), null);
  store.db.close();
  assert.ok(reply.kind === 'entries');
  phone.db.exec(`CREATE TRIGGER fail BEFORE INSERT ON confirmed WHEN NEW.note = 'bad'
    BEGIN SELECT RAISE(ABORT, 'disk error'); END`);
  assert.throws(() => phone.apply(reply.entries), /disk error/);
  assert.equal(phone.pending().length, 2);
  assert.equal(phone.self.position, null);
});

test('large notes and long offline times are sent in several requests', async () => {
  const [phone, laptop] = [open('phone'), open('laptop')];
  const large = '\u0001'.repeat(99_990);
  const longName = (i: number) => String(i).padEnd(50_000, '\u0001');
  for (let i = 0; i < 12; i++) phone.write(`large-${i}`, large);
  for (let i = 0; i < 12; i++) phone.write(longName(i), null);
  for (let i = 0; i < 250; i++) phone.write('small', `version ${i}`);
  await sync(phone, url);
  await sync(laptop, url);
  assert.equal(laptop.notes().length, 13);
  assert.deepEqual(laptop.notes(), phone.notes());
  assert.throws(() => phone.write('large', `${large}123456`), /at most 100000 bytes/);
  assert.throws(() => phone.write('', 'text'), /needs a name/);
});

test('the server refuses wrong input', async () => {
  const change = { device: 'd', n: 1, note: 'x', text: 'y', base: 0 };
  const wrong = [
    '{',
    '[]',
    '{"changes":{},"position":null}',
    '{"changes":[]}',
    '{"changes":[],"position":{"seq":0,"device":"d","n":1}}',
    ...[{ n: 0 }, { n: 1.5 }, { note: '' }, { text: 5 }, { base: -1 }, { device: null }].map(
      (part) => JSON.stringify({ changes: [{ ...change, ...part }], position: null }),
    ),
    JSON.stringify({ changes: Array(101).fill(change), position: null }),
  ];
  for (const body of wrong) assert.equal((await post(body)).status, 400, body.slice(0, 80));
  assert.equal((await post(`"${'x'.repeat(1024 * 1024)}"`)).status, 413);
  const gap = JSON.stringify({ changes: [{ ...change, n: 2 }], position: null });
  assert.equal((await post(gap)).status, 409);
  assert.equal((await fetch(url)).status, 404);
  assert.deepEqual(log(), []);
});

test('server and device flush every commit to the disk', () => {
  const store = new Store(join(directory, 'server.db'));
  devices.push(store as unknown as Device); // closed after the test
  for (const { db } of [store, open('phone')]) {
    assert.deepEqual({ ...db.prepare('PRAGMA journal_mode').get() }, { journal_mode: 'wal' });
    assert.deepEqual({ ...db.prepare('PRAGMA synchronous').get() }, { synchronous: 2 });
    assert.deepEqual({ ...db.prepare('PRAGMA fullfsync').get() }, { fullfsync: 1 });
  }
});

test('property: the SQL behaves like the checked model for random edits and lost responses', () => {
  const device = fc.nat({ max: 2 });
  const step = fc.oneof(
    fc.record({
      kind: fc.constant('write' as const),
      device,
      note: fc.constantFrom('x', 'y'),
      text: fc.option(fc.constantFrom('one', 'two', 'three')),
    }),
    fc.record({ kind: fc.constantFrom('sync' as const, 'lost response' as const), device }),
    // The user writes twice during a request: before the answer is applied and after it.
    fc.record({ kind: fc.constant('busy sync' as const), device, note: fc.constantFrom('x', 'y') }),
  );
  let run = 0;
  fc.assert(
    fc.property(fc.array(step, { maxLength: 25 }), (steps) => {
      run += 1;
      const store = new Store(':memory:');
      const real = ['a', 'b', 'c'].map((name) => {
        const db = new Device(':memory:');
        db.db.prepare('UPDATE self SET device = ?').run(name);
        return db;
      });
      const model = { log: new SyncLog(), devices: ['a', 'b', 'c'].map((n) => new Replica(n)) };
      const write = (d: number, note: string, text: string | null) => {
        real[d]!.write(note, text);
        model.devices[d]!.write(note, text);
      };
      const exchange = (d: number, lost: boolean, during = () => {}) => {
        const reply = store.sync(real[d]!.pending(), real[d]!.self.position);
        assert.equal(reply.kind, 'entries');
        const replica = model.devices[d]!;
        for (const change of replica.pending) model.log.receive(change);
        during();
        if (lost || reply.kind !== 'entries') return;
        real[d]!.apply(reply.entries);
        for (const entry of model.log.entries.slice(replica.cursor)) replica.apply(entry);
      };
      const compare = () => {
        for (const [d, replica] of model.devices.entries()) {
          const names = new Set([...replica.confirmed, ...replica.pending].map((v) => v.note));
          const expected = [...names]
            .map((note) => ({ note, text: replica.read(note) }))
            .filter((n) => n.text !== null)
            .toSorted((a, b) => (a.note < b.note ? -1 : 1));
          assert.deepEqual(
            real[d]!.notes().map((n) => ({ ...n })),
            expected,
          );
        }
      };
      for (const s of steps) {
        if (s.kind === 'write') write(s.device, s.note, s.text);
        else if (s.kind === 'busy sync') {
          exchange(s.device, false, () => write(s.device, s.note, 'during'));
          write(s.device, s.note, 'after');
        } else exchange(s.device, s.kind === 'lost response');
        compare();
      }
      for (const d of [0, 1, 2, 0, 1, 2]) exchange(d, false);
      compare();
      const rows = store.db.prepare('SELECT * FROM log ORDER BY seq').all();
      assert.deepEqual(
        rows.map((row) => ({ ...row })),
        model.log.entries.map((entry) => ({ ...entry })),
      );
      assert.deepEqual(real[1]!.notes(), real[0]!.notes());
      assert.deepEqual(real[2]!.notes(), real[0]!.notes());
      for (const { db } of [store, ...real]) db.close();
    }),
    { numRuns: 300 },
  );
  assert.ok(run >= 300);
});
