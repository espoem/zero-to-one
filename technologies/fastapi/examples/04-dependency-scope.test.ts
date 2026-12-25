import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { withDependencies, type Provider } from './lib/04-dependency-scope.ts';

// Resource i can need only resources with a smaller number, so there is no circle.
const graph = fc
  .integer({ min: 1, max: 6 })
  .chain((size) =>
    fc.tuple(...Array.from({ length: size }, (_, i) => fc.subarray([...Array(i).keys()]))),
  );

function providersFor(needs: number[][], broken: number, log: string[]): Map<string, Provider> {
  return new Map(
    needs.map((list, i) => [
      `r${i}`,
      {
        needs: list.map((n) => `r${n}`),
        open() {
          if (i === broken) throw new Error(`r${i} does not open`);
          log.push(`open r${i}`);
          return { value: `r${i}`, close: () => log.push(`close r${i}`) };
        },
      },
    ]),
  );
}

test('each resource opens once after its needs, and closing is the exact reverse', () => {
  fc.assert(
    fc.property(graph, fc.integer({ min: -1, max: 5 }), (needs, broken) => {
      const log: string[] = [];
      const providers = providersFor(needs, broken, log);
      let used = false;
      try {
        withDependencies(providers, [...providers.keys()], () => (used = true));
      } catch (error) {
        assert.equal((error as Error).message, `r${broken} does not open`);
      }
      assert.equal(used, broken < 0 || broken >= needs.length);

      const opened = log.filter((line) => line.startsWith('open')).map((line) => line.slice(5));
      const closed = log.filter((line) => line.startsWith('close')).map((line) => line.slice(6));
      assert.equal(new Set(opened).size, opened.length);
      assert.deepEqual(closed, opened.toReversed());
      for (const [position, name] of opened.entries())
        for (const need of providers.get(name)!.needs)
          assert.ok(opened.indexOf(need) < position, `${need} must open before ${name}`);
    }),
  );
});

test('an error while closing does not keep the others open', () => {
  const closed: string[] = [];
  const resource = (name: string, fails: boolean): Provider => ({
    needs: [],
    open: () => ({
      value: name,
      close() {
        closed.push(name);
        if (fails) throw new Error(`${name} does not close`);
      },
    }),
  });
  const providers = new Map([
    ['pool', resource('pool', false)],
    ['session', resource('session', true)],
  ]);
  assert.throws(() => withDependencies(providers, ['pool', 'session'], () => 1), /does not close/);
  assert.deepEqual(closed, ['session', 'pool']);
});
