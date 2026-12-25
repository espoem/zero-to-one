import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { type Change, Projection } from './lib/10-projection.ts';

/** The state of the collection after the changes. */
function replay(log: readonly Change[]): Record<string, number> {
  const last = new Map(log.map(({ key, value }) => [key, value]));
  return Object.fromEntries(
    [...last].filter((entry): entry is [string, number] => entry[1] !== undefined),
  );
}

function catchUp(projection: Projection, log: readonly Change[]): void {
  while (!projection.isCurrent(log)) {
    projection.receive(log);
    projection.apply();
  }
}

test('a crash after the change and before the token repeats the change without harm', () => {
  const log = [
    { key: 'a', value: 1 },
    { key: 'a', value: 2 },
  ];
  const projection = new Projection();
  catchUp(projection, log);
  projection.crash();
  assert.equal(projection.isCurrent(log), false);
  catchUp(projection, log);
  assert.deepEqual(projection.documents, { a: 2 });
});

test('the token never counts a change that is only received', () => {
  const log = [{ key: 'a', value: 1 }];
  const projection = new Projection();
  projection.receive(log);
  projection.save();
  projection.crash();
  catchUp(projection, log);
  assert.deepEqual(projection.documents, { a: 1 });
});

test('changes during the first load are not lost', () => {
  const log: Change[] = [{ key: 'a', value: 1 }];
  const projection = new Projection();
  projection.begin(log.length);
  const read = replay(log);
  log.push({ key: 'b', value: 2 });
  projection.load(read);
  catchUp(projection, log);
  assert.deepEqual(projection.documents, { a: 1, b: 2 });
});

test('a crash during the first copy means that the copy must begin again', () => {
  const log = [{ key: 'a', value: 1 }];
  const projection = new Projection();
  projection.begin(log.length);
  projection.crash();
  assert.equal(projection.hasToken, false);
  projection.begin(log.length);
  projection.load(replay(log));
  projection.save();
  projection.crash();
  assert.equal(projection.hasToken, true);
  assert.deepEqual(projection.documents, { a: 1 });
});

test('after all changes the copy equals the collection, whatever crashed before', () => {
  const change = fc.record({
    key: fc.constantFrom('a', 'b', 'c'),
    value: fc.option(fc.nat({ max: 9 }), { nil: undefined }),
  });
  const actions = fc.array(fc.constantFrom('write', 'receive', 'apply', 'save', 'crash'));
  fc.assert(
    fc.property(fc.infiniteStream(change), actions, (changes, steps) => {
      const log: Change[] = [];
      const projection = new Projection();
      for (const step of steps) {
        if (step === 'write') log.push(changes.next().value!);
        if (step === 'receive') projection.receive(log);
        if (step === 'apply') projection.apply();
        if (step === 'save') projection.save();
        if (step === 'crash') projection.crash();
      }
      catchUp(projection, log);
      projection.apply();
      assert.deepEqual(projection.documents, replay(log));
    }),
  );
});
