import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { Transaction, TransactionStore } from './lib/05-transaction-store.ts';

const set = (key: string, value: string) => ({ name: 'SET', key, value }) as const;
const add = (key: string, amount: number) => ({ name: 'INCRBY', key, amount }) as const;

test('a failed command does not undo the others', () => {
  const store = new TransactionStore();
  store.run(set('name', 'Ada'));
  const replies = new Transaction(store).exec([add('a', 1), add('name', 1), add('b', 1)]);
  assert.deepEqual(replies, ['1', { error: 'ERR value is not an integer' }, '1']);
  assert.equal(store.get('a'), '1');
});

test('a change of a watched key cancels the whole transaction', () => {
  const store = new TransactionStore();
  store.run(set('stock', '1'));
  const [first, second] = [new Transaction(store), new Transaction(store)];
  first.watch('stock');
  second.watch('stock');
  assert.deepEqual(first.exec([add('stock', -1)]), ['0']);
  assert.equal(second.exec([add('stock', -1), set('order', '2')]), null);
  assert.equal(store.get('stock'), '0');
  assert.equal(store.get('order'), undefined);
});

test('IFEQ does not see a change that was undone, WATCH does', () => {
  const store = new TransactionStore();
  store.run(set('state', 'open'));
  const [watching, comparing] = [new Transaction(store), new Transaction(store)];
  watching.watch('state');
  store.run(set('state', 'closed'));
  store.run(set('state', 'open'));
  assert.equal(watching.exec([set('seen', 'w')]), null);
  const condition = { kind: 'IFEQ', key: 'state', value: 'open' } as const;
  assert.deepEqual(comparing.exec([set('seen', 'c')], [condition]), ['OK']);
});

test('all conditions have to hold', () => {
  const store = new TransactionStore();
  store.run(set('a', '1'));
  const run = (...conditions: Parameters<Transaction['exec']>[1] & object) =>
    new Transaction(store).exec([add('n', 1)], conditions) !== null;
  assert.equal(run({ kind: 'XX', key: 'a' }, { kind: 'NX', key: 'b' }), true);
  assert.equal(run({ kind: 'XX', key: 'a' }, { kind: 'NX', key: 'a' }), false);
  assert.equal(run({ kind: 'IFNE', key: 'b', value: '1' }), true, 'a missing key is different');
  assert.equal(run({ kind: 'IFEQ', key: 'b', value: '' }), false);
});

test('transfers with WATCH in any order lose no money', () => {
  const step = fc.record({ client: fc.nat(2), kind: fc.constantFrom('read', 'write') });
  fc.assert(
    fc.property(fc.array(step, { maxLength: 40 }), (steps) => {
      const store = new TransactionStore();
      store.run(set('a', '5'));
      store.run(set('b', '5'));
      const seen: ({ transaction: Transaction; a: number; b: number } | undefined)[] = [];
      for (const { client, kind } of steps) {
        const state = seen[client];
        if (kind === 'read') {
          const transaction = new Transaction(store);
          transaction.watch('a');
          transaction.watch('b');
          seen[client] = { transaction, a: Number(store.get('a')), b: Number(store.get('b')) };
        } else if (state !== undefined) {
          if (state.a > 0) {
            state.transaction.exec([set('a', `${state.a - 1}`), set('b', `${state.b + 1}`)]);
          }
          seen[client] = undefined;
        }
        assert.equal(Number(store.get('a')) + Number(store.get('b')), 10);
        assert.ok(Number(store.get('a')) >= 0);
      }
    }),
  );
});
