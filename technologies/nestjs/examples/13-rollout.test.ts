import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { nextStep, type Fleet, type RolloutRules } from './lib/13-rollout.ts';

const rules = fc.record({
  size: fc.integer({ min: 1, max: 8 }),
  extra: fc.integer({ min: 1, max: 4 }),
});

/** Runs a release and returns how it looks when nothing more can happen. */
function release({ size, extra }: RolloutRules, isBroken: boolean): Fleet {
  let fleet: Fleet = { old: size, starting: 0, ready: 0 };
  for (;;) {
    assert.ok(fleet.old + fleet.ready >= size, 'too few processes answer');
    assert.ok(fleet.old + fleet.starting + fleet.ready <= size + extra, 'too many processes run');
    const step = nextStep(fleet, { size, extra });
    if (step === 'start new') fleet = { ...fleet, starting: fleet.starting + 1 };
    else if (step === 'stop old') fleet = { ...fleet, old: fleet.old - 1 };
    else if (step === 'done' || isBroken || fleet.starting === 0) return fleet;
    else fleet = { ...fleet, starting: fleet.starting - 1, ready: fleet.ready + 1 };
  }
}

test('a good version replaces all processes, and enough of them answer all the time', () => {
  fc.assert(
    fc.property(rules, (rule) => {
      assert.deepEqual(release(rule, false), { old: 0, starting: 0, ready: rule.size });
    }),
  );
});

test('a version that never gets ready stops the release, and the old one stays', () => {
  fc.assert(
    fc.property(rules, (rule) => {
      const starting = Math.min(rule.extra, rule.size);
      assert.deepEqual(release(rule, true), { old: rule.size, starting, ready: 0 });
    }),
  );
});
