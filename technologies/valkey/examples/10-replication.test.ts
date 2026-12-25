import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { ReplicatedLog } from './lib/10-replication.ts';

function pair(backlog = 10): [ReplicatedLog, ReplicatedLog] {
  const primary = new ReplicatedLog('h1', backlog);
  const replica = new ReplicatedLog('none', backlog);
  assert.equal(replica.syncFrom(primary), 'full');
  return [primary, replica];
}

test('a short interruption needs only the missing part', () => {
  const [primary, replica] = pair(3);
  for (const value of ['a', 'b', 'c']) primary.write(value);
  assert.equal(replica.syncFrom(primary), 'partial');
  for (const value of ['d', 'e', 'f', 'g']) primary.write(value);
  assert.equal(replica.syncFrom(primary), 'full', 'the backlog holds only three');
  assert.deepEqual(replica.data, primary.data);
});

test('a failover loses writes that the replica has not received', () => {
  const [old, replica] = pair();
  old.write('sent');
  replica.syncFrom(old);
  old.write('confirmed, but not sent');
  replica.promote('h2');
  assert.deepEqual(replica.data, ['sent']);
  assert.equal(old.syncFrom(replica), 'full', 'the old primary knows more than the new one');
  assert.deepEqual(old.data, ['sent']);
});

test('after a failover the other replicas do not need a full copy', () => {
  const [old, first] = pair();
  const second = new ReplicatedLog('none', 10);
  second.syncFrom(old);
  old.write('a');
  first.syncFrom(old);
  first.promote('h2');
  first.write('b');
  assert.equal(second.syncFrom(first), 'partial');
  assert.deepEqual(second.data, ['a', 'b']);
});

test('after a sync both servers have the same data, whatever happened before', () => {
  const step = fc.record({
    kind: fc.constantFrom('write', 'sync', 'promote'),
    node: fc.nat(2),
    other: fc.nat(2),
  });
  fc.assert(
    fc.property(fc.array(step, { maxLength: 40 }), fc.nat(4), (steps, backlog) => {
      const nodes = [0, 1, 2].map(() => new ReplicatedLog('h0', backlog));
      steps.forEach(({ kind, node, other }, i) => {
        const server = nodes[node];
        const source = nodes[other];
        if (server === undefined || source === undefined || server === source) return;
        if (kind === 'sync') {
          server.syncFrom(source);
          assert.deepEqual(server.data, source.data);
        } else {
          // Only a primary accepts writes, and each new primary starts a new history.
          server.promote(`h${i + 1}`);
          if (kind === 'write') server.write(`w${i}`);
        }
      });
    }),
  );
});
