// Module 11: SQLite in WebAssembly, file portability between builds, and WAL shipping (the Litestream idea).
import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { Replica, SyncLog } from './lib/11-sync-log.ts';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';
import Database from 'better-sqlite3';
import { open, scalar, tempDir } from './lib/helpers.ts';
import { shouldLeaveSqlite } from './lib/11-decision.ts';

const tmp = tempDir();
after(() => tmp.cleanup());
const sqlite3 = await sqlite3InitModule();

describe('the official WebAssembly build', () => {
  test('@sqlite.org/sqlite-wasm 3.55.0-build1 bundles exactly 3.55.0, the newest engine in this track', () => {
    const db = new sqlite3.oo1.DB(':memory:', 'c');
    assert.equal(db.selectValue('SELECT sqlite_version()'), '3.55.0');
    assert.equal(db.selectValue("SELECT date('2026-02-10', 'end of month')"), '2026-02-28');
    db.close();
  });

  test('its build differs: single-threaded, no loadable extensions, 8 KiB default pages, bytecode() vtab', () => {
    const db = new sqlite3.oo1.DB(':memory:', 'c');
    const opts = db.selectValues('PRAGMA compile_options') as string[];
    for (const o of [
      'THREADSAFE=0',
      'OMIT_LOAD_EXTENSION',
      'DEFAULT_PAGE_SIZE=8192',
      'ENABLE_BYTECODE_VTAB',
      'ENABLE_SESSION',
    ]) {
      assert.ok(opts.includes(o), o);
    }
    assert.equal(db.selectValue("SELECT opcode FROM bytecode('SELECT 1') WHERE addr = 0"), 'Init');
    db.close();
  });

  test('negative: the OPFS VFS is not available outside a browser worker', () => {
    assert.equal(sqlite3.capi.sqlite3_vfs_find('opfs'), 0);
  });

  test('the file format is portable: a WASM-built image opens in better-sqlite3', () => {
    const db = new sqlite3.oo1.DB(':memory:', 'c');
    db.exec(
      "CREATE TABLE note(id INTEGER PRIMARY KEY, body TEXT) STRICT; INSERT INTO note(body) VALUES ('from the browser')",
    );
    const image = sqlite3.capi.sqlite3_js_db_export(db);
    db.close();
    const path = tmp.file('from-wasm.db');
    writeFileSync(path, image);
    const native = open(path);
    assert.equal(scalar(native, 'SELECT body FROM note'), 'from the browser');
    assert.equal(scalar(native, 'PRAGMA page_size'), 8192, 'the page size travels with the file');
    assert.equal(new Database(path).pragma('integrity_check', { simple: true }), 'ok');
  });
});

describe('WAL shipping: a snapshot plus later WAL content reproduces the primary', () => {
  test('a replica built from a checkpointed snapshot and a copied -wal file sees later commits', () => {
    const primaryPath = tmp.file('primary.db');
    const primary = open(primaryPath);
    primary.pragma('journal_mode = WAL');
    primary.pragma('wal_autocheckpoint = 0'); // the shipper, not SQLite, decides when to checkpoint
    primary.exec(
      "CREATE TABLE ev(id INTEGER PRIMARY KEY, msg TEXT); INSERT INTO ev(msg) VALUES ('before snapshot')",
    );
    // 1. Snapshot: checkpoint everything into the main file, then copy it while the WAL is empty.
    primary.pragma('wal_checkpoint(TRUNCATE)');
    const replicaPath = tmp.file('replica.db');
    copyFileSync(primaryPath, replicaPath);
    // 2. New commits land only in the primary's WAL.
    primary.exec("INSERT INTO ev(msg) VALUES ('after snapshot 1'), ('after snapshot 2')");
    // 3. Ship the WAL (Litestream does this continuously, but converts it to LTX files).
    copyFileSync(`${primaryPath}-wal`, `${replicaPath}-wal`);
    const replica = open(replicaPath);
    assert.deepEqual(replica.prepare('SELECT msg FROM ev ORDER BY id').pluck().all(), [
      'before snapshot',
      'after snapshot 1',
      'after snapshot 2',
    ]);
    assert.equal(replica.pragma('integrity_check', { simple: true }), 'ok');
  });

  test('negative: a torn WAL copy is cut at the last valid commit frame, not corrupted', () => {
    const primaryPath = tmp.file('p2.db');
    const primary = open(primaryPath);
    primary.pragma('journal_mode = WAL');
    primary.pragma('wal_autocheckpoint = 0');
    primary.exec('CREATE TABLE ev(id INTEGER PRIMARY KEY, msg TEXT)');
    primary.pragma('wal_checkpoint(TRUNCATE)');
    const replicaPath = tmp.file('r2.db');
    copyFileSync(primaryPath, replicaPath);
    primary.exec("INSERT INTO ev(msg) VALUES ('tx1')");
    primary.exec("INSERT INTO ev(msg) VALUES ('tx2')");
    const wal = readFileSync(`${primaryPath}-wal`);
    // Ship everything except the last 100 bytes: the final frame is incomplete.
    writeFileSync(`${replicaPath}-wal`, wal.subarray(0, wal.length - 100));
    const replica = open(replicaPath);
    assert.deepEqual(replica.prepare('SELECT msg FROM ev').pluck().all(), ['tx1']);
    assert.equal(replica.pragma('integrity_check', { simple: true }), 'ok');
  });
});

test('shouldLeaveSqlite escalates only on hard coordination, security or scale triggers', () => {
  const none = {
    writersOnSeveralHostsNeedSameData: false,
    longWriteTransactionsAtHighConcurrency: false,
    databaseLevelUsersAndRowSecurity: false,
    workingSetOutgrowsOneMachine: false,
    operationalNeedsBeyondSqliteTools: false,
  };
  assert.equal(shouldLeaveSqlite(none), 'NO');
  assert.equal(shouldLeaveSqlite({ ...none, operationalNeedsBeyondSqliteTools: true }), 'PROBABLY');
  assert.equal(shouldLeaveSqlite({ ...none, writersOnSeveralHostsNeedSameData: true }), 'YES');
  assert.equal(shouldLeaveSqlite({ ...none, databaseLevelUsersAndRowSecurity: true }), 'YES');
});

describe('sync log: the rules hold for random edits on three devices', () => {
  const step = fc.record({
    device: fc.nat({ max: 2 }),
    action: fc.constantFrom('write', 'delete', 'send', 'pull'),
    pick: fc.nat(),
  });

  test('property: no text is overwritten unseen, no change is lost, and all devices converge', () => {
    fc.assert(
      fc.property(fc.array(step, { maxLength: 60 }), (steps) => {
        const server = new SyncLog();
        const devices = ['a', 'b', 'c'].map((name) => new Replica(name));
        const send = (d: Replica) => d.pending.forEach((change) => server.receive(change));
        const pull = (d: Replica) => server.entries.slice(d.cursor).forEach((e) => d.apply(e));
        for (const { device, action, pick } of steps) {
          const d = devices[device]!;
          const known = ['x', ...d.confirmed.map((v) => v.note)]; // copies can be edited as well
          const note = known[pick % known.length]!;
          if (action === 'write') d.write(note, `${d.device}${d.last + 1}`);
          if (action === 'delete') d.write(note, null);
          if (action === 'send') d.pending.slice(0, 1).forEach((c) => server.receive(c));
          if (action === 'pull') pull(d);
        }
        for (const d of devices) {
          send(d);
          pull(d);
        }
        for (const d of devices) pull(d);

        const { entries } = server;
        for (const d of devices) {
          assert.deepEqual(d.pending, []);
          assert.deepEqual(d.confirmed, devices[0]!.confirmed);
          assert.equal(entries.filter((e) => e.device === d.device).length, d.last);
        }
        for (const entry of entries) {
          const before = entries.findLast((e) => e.seq < entry.seq && e.target === entry.target);
          if (entry.target === null || before === undefined || before.text === null) continue;
          assert.ok(
            before.device === entry.device || before.seq <= entry.base,
            'overwritten unseen',
          );
        }
      }),
      { numRuns: 1000 },
    );
  });

  test('a copy is made only when a text would be lost', () => {
    const second = (first: string | null, then: string | null) => {
      const server = new SyncLog();
      server.receive({ device: 'a', n: 1, note: 'x', text: first, base: 0 });
      return server.receive({ device: 'b', n: 1, note: 'x', text: then, base: 0 });
    };
    assert.deepEqual(second('one', 'two'), { kind: 'accept', target: 'x~b~0' });
    assert.deepEqual(second('one', 'one'), { kind: 'accept', target: 'x' }, 'the same edit twice');
    assert.deepEqual(second(null, 'two'), { kind: 'accept', target: 'x' }, 'the note comes back');
    assert.deepEqual(second('one', null), { kind: 'accept', target: null }, 'the text stays');
  });

  test('a copy that somebody else has edited is not overwritten either', () => {
    const server = new SyncLog();
    server.receive({ device: 'a', n: 1, note: 'x', text: 'one', base: 0 });
    server.receive({ device: 'b', n: 1, note: 'x', text: 'two', base: 0 });
    server.receive({ device: 'a', n: 2, note: 'x~b~0', text: 'two, edited by a', base: 2 });
    const late = server.receive({ device: 'b', n: 2, note: 'x', text: 'three', base: 0 });
    assert.deepEqual(late, { kind: 'accept', target: 'x~b~0~2' });
  });

  test('negative: a number with other content is refused, and so is a gap', () => {
    const server = new SyncLog();
    const change = { device: 'a', n: 1, note: 'x', text: 'one', base: 0 };
    assert.deepEqual(server.receive(change), { kind: 'accept', target: 'x' });
    assert.deepEqual(server.receive(change), { kind: 'duplicate' });
    assert.deepEqual(server.receive({ ...change, text: 'two' }), { kind: 'mismatch' });
    assert.deepEqual(server.receive({ ...change, n: 3 }), { kind: 'mismatch' });
    assert.equal(server.entries.length, 1);
  });
});
