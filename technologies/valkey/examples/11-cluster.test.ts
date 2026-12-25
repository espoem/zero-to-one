import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { crc16, hashTag, keySlot, SLOTS } from './lib/11-key-slot.ts';
import { ClusterClient, SlotServers } from './lib/11-slot-routing.ts';

test('the checksum and the slots match the specification', () => {
  assert.equal(crc16(Buffer.from('123456789')), 0x31c3);
  assert.deepEqual(['foo', 'bar', ''].map(keySlot), [12_182, 5061, 0]);
});

test('keys with the same tag share a slot, and an empty tag does not count', () => {
  assert.equal(keySlot('{user1}:cart'), keySlot('{user1}:profile'));
  assert.equal(hashTag('a{b}{c}'), 'b', 'only the first tag counts');
  assert.equal(hashTag('a{}{c}'), 'a{}{c}', 'an empty tag means the whole key');
  assert.equal(hashTag('a{b'), 'a{b');
  assert.equal(hashTag('{{b}}'), '{b');
});

test('user keys spread evenly over three servers', () => {
  const counts = [0, 0, 0];
  for (let i = 0; i < 30_000; i += 1) {
    const server = Math.floor((keySlot(`user:${i}`) * 3) / SLOTS);
    counts[server] = (counts[server] ?? 0) + 1;
  }
  assert.ok(
    counts.every((count) => Math.abs(count - 10_000) < 400),
    counts.join(),
  );
});

test('a client asks the wrong server only once for each slot', () => {
  const servers = new SlotServers();
  servers.assign(5, 1);
  const client = new ClusterClient(servers, 0);
  for (let i = 0; i < 10; i += 1) client.write(5, `w${i}`);
  assert.equal(client.redirections, 1);
  servers.startMigration(5, 2);
  client.write(5, 'during');
  servers.finishMigration(5);
  client.write(5, 'after');
  assert.equal(client.redirections, 2);
  assert.deepEqual(servers.dataOf(5).slice(-2), ['during', 'after']);
});

test('no confirmed write is lost or doubled while slots move', () => {
  const step = fc.record({
    kind: fc.constantFrom('write', 'start', 'finish', 'cancel'),
    slot: fc.nat(1),
    server: fc.nat(2),
  });
  fc.assert(
    fc.property(fc.array(step, { maxLength: 60 }), (steps) => {
      const servers = new SlotServers();
      servers.assign(0, 0);
      servers.assign(1, 1);
      const clients = [new ClusterClient(servers, 0), new ClusterClient(servers, 1)];
      const written: string[][] = [[], []];
      steps.forEach(({ kind, slot, server }, i) => {
        if (kind === 'write') {
          clients[i % 2]?.write(slot, `w${i}`);
          written[slot]?.push(`w${i}`);
        }
        if (kind === 'start') servers.startMigration(slot, server);
        if (kind === 'finish') servers.finishMigration(slot);
        if (kind === 'cancel') servers.cancelMigration(slot);
        assert.deepEqual(servers.dataOf(slot), written[slot]);
      });
    }),
  );
});
