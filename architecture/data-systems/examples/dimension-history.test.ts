import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  type DimensionVersion,
  mergeEqualVersions,
  recordChange,
  versionAt,
} from './lib/dimension-history.ts';

type Change = readonly [value: string, at: number];

const record = (changes: readonly Change[]): DimensionVersion[] =>
  changes.reduce<DimensionVersion[]>(
    (history, [value, at]) => recordChange(history, value, at),
    [],
  );

const changes = fc.uniqueArray(fc.tuple(fc.constantFrom('Brno', 'Praha', 'Plzen'), fc.nat(20)), {
  selector: ([, at]) => at,
  maxLength: 8,
});

describe('History of a dimension (SCD type 2)', () => {
  it('closes the old version and opens a new one at the same time', () => {
    assert.deepEqual(
      record([
        ['Brno', 1],
        ['Praha', 5],
      ]),
      [
        { value: 'Brno', validFrom: 1, validTo: 5 },
        { value: 'Praha', validFrom: 5, validTo: null },
      ],
    );
  });

  it('puts a late change between the versions that surround it', () => {
    assert.deepEqual(
      record([
        ['Brno', 1],
        ['Praha', 9],
        ['Plzen', 5],
      ]),
      [
        { value: 'Brno', validFrom: 1, validTo: 5 },
        { value: 'Plzen', validFrom: 5, validTo: 9 },
        { value: 'Praha', validFrom: 9, validTo: null },
      ],
    );
  });

  it('a second change with the same time is a correction and leaves no empty version', () => {
    assert.deepEqual(
      record([
        ['Brno', 1],
        ['Praha', 5],
        ['Plzen', 5],
      ]),
      [
        { value: 'Brno', validFrom: 1, validTo: 5 },
        { value: 'Plzen', validFrom: 5, validTo: null },
      ],
    );
  });

  it('dropping a change that repeats the value gives a wrong answer after a late change', () => {
    const facts: Change[] = [
      ['Brno', 1],
      ['Brno', 5],
      ['Praha', 3],
    ];
    const dropsRepeats = facts.reduce<DimensionVersion[]>(
      (history, [value, at]) => mergeEqualVersions(recordChange(history, value, at)),
      [],
    );
    assert.equal(versionAt(record(facts), 6)?.value, 'Brno');
    assert.equal(versionAt(dropsRepeats, 6)?.value, 'Praha');
  });

  it('property: the order of arrival does not change the history', () => {
    fc.assert(
      fc.property(
        changes.chain((list) =>
          fc.tuple(fc.constant(list), fc.shuffledSubarray(list, { minLength: list.length })),
        ),
        ([list, shuffled]) => assert.deepEqual(record(shuffled), record(list)),
      ),
    );
  });

  it('property: every time gives the value of the last change before it, also after merging', () => {
    fc.assert(
      fc.property(changes, fc.nat(22), (list, at) => {
        const expected = list
          .filter(([, from]) => from <= at)
          .toSorted((a, b) => a[1] - b[1])
          .at(-1)?.[0];
        const history = record(list);
        assert.equal(versionAt(history, at)?.value, expected);
        assert.equal(versionAt(mergeEqualVersions(history), at)?.value, expected);
      }),
    );
  });
});
