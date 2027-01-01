import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import {
  type CauseTree,
  happens,
  minimalCauseSets,
  necessaryConditions,
} from './lib/32-contributing-causes.ts';
import { falseImprovementRate, recoverySegments } from './lib/32-recovery-time.ts';
import { ReleaseTrack } from './lib/32-release-promotion.ts';

// Schema 1 has the old column, schema 2 has both, schema 3 has only the new one.
// NEW writes both columns, so it needs both. CLEANUP no longer writes the old one.
const OLD = { digest: 'sha256:old', oldestSchema: 1, newestSchema: 2 };
const NEW = { digest: 'sha256:new', oldestSchema: 2, newestSchema: 2 };
const CLEANUP = { digest: 'sha256:cleanup', oldestSchema: 2, newestSchema: 3 };

function trackWithBothReleases(): ReleaseTrack {
  const track = new ReleaseTrack([OLD, NEW, CLEANUP]);
  track.recordPass(OLD.digest);
  assert.equal(track.promote(OLD.digest), true);
  assert.equal(track.migrate(), true);
  track.recordPass(NEW.digest);
  assert.equal(track.promote(NEW.digest), true);
  return track;
}

describe('Module 32: promotion of a release', () => {
  it('a second build needs its own evidence, even from the same commit', () => {
    const rebuilt = { ...OLD, digest: 'sha256:rebuilt' };
    const track = new ReleaseTrack([OLD, rebuilt]);
    track.recordPass(OLD.digest);
    assert.equal(track.promote(rebuilt.digest), false);
    assert.equal(track.promote(OLD.digest), true);
    assert.equal(track.production, OLD.digest);
  });

  it('a rollback promotes the older digest without a new build', () => {
    const track = trackWithBothReleases();
    assert.deepEqual(track.rollbackTargets(), [OLD.digest]);
    assert.equal(track.promote(OLD.digest), true);
    assert.equal(track.production, OLD.digest);
  });

  it('the removal of the old column closes the way back', () => {
    const track = trackWithBothReleases();
    assert.equal(track.migrate(), false, 'the new release still writes the old column');
    track.recordPass(CLEANUP.digest);
    assert.equal(track.promote(CLEANUP.digest), true);
    assert.equal(track.migrate(), true);
    assert.deepEqual(track.rollbackTargets(), []);
    assert.equal(track.promote(OLD.digest), false);
    assert.equal(track.production, CLEANUP.digest);
  });

  it('a migration that production cannot work with is refused', () => {
    const track = new ReleaseTrack([OLD]);
    track.recordPass(OLD.digest);
    track.promote(OLD.digest);
    assert.equal(track.migrate(), true);
    assert.equal(track.migrate(), false);
    assert.equal(track.schema, 2);
  });

  it('rejects evidence for an unknown release', () => {
    assert.throws(() => new ReleaseTrack([OLD]).recordPass('sha256:other'), RangeError);
  });
});

const OUTAGE: CauseTree = {
  all: [
    'release reads only the new column',
    { any: ['import fills only the old column', 'backfill stopped early'] },
    'no check compares the columns',
    'canary ended before the sale',
  ],
};
const LONG_OUTAGE: CauseTree = {
  all: [OUTAGE, { any: ['no alert for each event', 'no runbook'] }],
};
const PRESENT = new Set([
  'release reads only the new column',
  'import fills only the old column',
  'no check compares the columns',
  'canary ended before the sale',
  'no alert for each event',
]);

const names = ['a', 'b', 'c', 'd', 'e'];
const trees: fc.Arbitrary<CauseTree> = fc.letrec<{ tree: CauseTree }>((tie) => ({
  tree: fc.oneof(
    { maxDepth: 3 },
    fc.constantFrom(...names),
    fc.record({ all: fc.array(tie('tree'), { minLength: 1, maxLength: 3 }) }),
    fc.record({ any: fc.array(tie('tree'), { minLength: 1, maxLength: 3 }) }),
  ),
})).tree;
const allSubsets = Array.from(
  { length: 2 ** names.length },
  (_, bits) => new Set(names.filter((_name, i) => (bits >> i) & 1)),
);
const keys = (sets: readonly ReadonlySet<string>[]): string[] =>
  sets.map((set) => [...set].toSorted().join()).toSorted();

describe('Module 32: contributing causes', () => {
  it('each of four conditions was necessary, and none was enough', () => {
    const necessary = necessaryConditions(OUTAGE, PRESENT);
    assert.equal(necessary.length, 4);
    for (const condition of necessary) {
      assert.equal(happens(OUTAGE, new Set([condition])), false);
    }
  });

  it('the missing alert made the outage longer but did not cause it', () => {
    const withAlert = PRESENT.difference(new Set(['no alert for each event']));
    assert.equal(happens(OUTAGE, withAlert), true);
    assert.equal(happens(LONG_OUTAGE, PRESENT), true);
    assert.equal(happens(LONG_OUTAGE, withAlert), false);
  });

  it('a repaired import leaves the second way to the same outage open', () => {
    const repaired = PRESENT.difference(new Set(['import fills only the old column']));
    assert.equal(happens(OUTAGE, repaired), false);
    assert.equal(happens(OUTAGE, repaired.union(new Set(['backfill stopped early']))), true);
    assert.equal(minimalCauseSets(OUTAGE).length, 2);
  });

  it('the minimal sets equal a search through all subsets', () => {
    fc.assert(
      fc.property(trees, (tree) => {
        const enough = allSubsets.filter((set) => happens(tree, set));
        const smallest = enough.filter(
          (set) => !enough.some((other) => other.size < set.size && other.isSubsetOf(set)),
        );
        assert.deepEqual(keys(minimalCauseSets(tree)), keys(smallest));
      }),
    );
  });

  it('a necessary condition is in every minimal set that was present', () => {
    fc.assert(
      fc.property(trees, fc.constantFrom(...allSubsets), (tree, present) => {
        const sets = minimalCauseSets(tree).filter((set) => set.isSubsetOf(present));
        const expected =
          sets.length === 0
            ? []
            : [...present].filter((name) => sets.every((set) => set.has(name)));
        assert.deepEqual(necessaryConditions(tree, present), expected);
      }),
    );
  });
});

describe('Module 32: recovery time', () => {
  it('splits the worked incident into its parts', () => {
    const at = (hours: number, minutes: number): number => hours * 60 + minutes;
    assert.deepEqual(
      recoverySegments({
        started: at(10, 0),
        detected: at(10, 14),
        declared: at(10, 18),
        mitigated: at(10, 29),
        resolved: at(11, 50),
      }),
      { detect: 14, declare: 4, mitigate: 11, repair: 81, impact: 29 },
    );
  });

  it('rejects times that go back', () => {
    assert.throws(
      () => recoverySegments({ started: 5, detected: 4, declared: 6, mitigated: 7, resolved: 8 }),
      RangeError,
    );
  });

  it('with few incidents, the mean often improves although nothing changed', () => {
    const ten = falseImprovementRate(10, 0.1);
    const thousand = falseImprovementRate(1000, 0.1, 1, 2000);
    assert.ok(ten > 0.35 && ten < 0.45, `10 incidents: ${ten}`);
    assert.ok(thousand < 0.05, `1000 incidents: ${thousand}`);
  });
});
