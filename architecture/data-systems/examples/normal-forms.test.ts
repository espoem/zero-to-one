import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  type Dependency,
  attributeClosure,
  candidateKeys,
  decomposeBcnf,
  highestNormalForm,
  synthesize3nf,
} from './lib/normal-forms.ts';

/** `fd('ab', 'c')` is `{a, b} -> {c}`. */
const fd = (left: string, right: string): Dependency => ({ left: [...left], right: [...right] });
const attrs = (names: string) => [...names];
const sets = (...parts: string[]) => parts.map(attrs);

const inside = (a: readonly string[], b: readonly string[]) => a.every((name) => b.includes(name));

const powerSet = (items: readonly string[]): string[][] =>
  items.reduce<string[][]>(
    (all, item) => [...all, ...all.map((set) => [...set, item])],
    [[] as string[]],
  );

/** Oracle: X+ is the intersection of all sets that contain X and are closed under F. */
function oracle(attributes: readonly string[], dependencies: readonly Dependency[]) {
  const closed = powerSet(attributes).filter((set) =>
    dependencies.every(({ left, right }) => !inside(left, set) || inside(right, set)),
  );
  const closure = (start: readonly string[]) =>
    closed
      .filter((set) => inside(start, set))
      .reduce((common, set) => common.filter((name) => set.includes(name)), [...attributes]);
  /** Candidate keys of a part under the dependencies projected from F+. */
  const keys = (part: readonly string[]) => {
    const superkeys = powerSet(part).filter((set) => inside(part, closure(set)));
    return superkeys.filter(
      (set) => !superkeys.some((other) => other.length < set.length && inside(other, set)),
    );
  };
  const violations = (part: readonly string[]) =>
    powerSet(part).flatMap((left) =>
      closure(left)
        .filter((name) => part.includes(name) && !left.includes(name))
        .filter(() => !inside(part, closure(left)))
        .map((name) => ({ left, name })),
    );
  const isBcnf = (part: readonly string[]) => violations(part).length === 0;
  const is3nf = (part: readonly string[]) => {
    const prime = keys(part).flat();
    return violations(part).every(({ name }) => prime.includes(name));
  };
  const is2nf = (part: readonly string[]) => {
    const prime = keys(part).flat();
    return keys(part).every((key) =>
      powerSet(key)
        .filter((set) => set.length < key.length)
        .every((set) => closure(set).every((name) => prime.includes(name) || !part.includes(name))),
    );
  };
  return { closure, keys, isBcnf, is3nf, is2nf };
}

/** Do the dependencies projected on the parts still imply every dependency of F? */
function preserves(
  attributes: readonly string[],
  dependencies: readonly Dependency[],
  parts: readonly string[][],
): boolean {
  const { closure } = oracle(attributes, dependencies);
  const projected = parts.flatMap((part) =>
    powerSet(part).map((left) => ({
      left,
      right: closure(left).filter((name) => part.includes(name)),
    })),
  );
  const kept = oracle(attributes, projected);
  return dependencies.every(({ left, right }) => inside(right, kept.closure(left)));
}

type Row = Record<string, number>;

/** Makes random rows satisfy F: two values that must be equal become one in the whole column. */
function repair(rows: Row[], dependencies: readonly Dependency[]): Row[] {
  const table = rows.map((row) => ({ ...row }));
  for (let changed = true; changed;) {
    changed = false;
    for (const { left, right } of dependencies) {
      for (const first of table) {
        for (const second of table) {
          if (!left.every((name) => first[name] === second[name])) continue;
          for (const name of right) {
            const from = second[name]!;
            const to = first[name]!;
            if (from === to) continue;
            for (const row of table) if (row[name] === from) row[name] = to;
            changed = true;
          }
        }
      }
    }
  }
  return table;
}

/** The natural join of the projections of the rows on the parts, as a sorted set of rows. */
function joinOfProjections(rows: Row[], parts: readonly string[][]): string[] {
  let joined: Row[] = [{}];
  for (const part of parts) {
    const projection = [
      ...new Map(rows.map((row) => [part.map((name) => row[name]).join(), row])).values(),
    ].map((row): Row => Object.fromEntries(part.map((name) => [name, row[name]!])));
    joined = joined.flatMap((left) =>
      projection
        .filter((right) => part.every((name) => !(name in left) || left[name] === right[name]))
        .map((right) => ({ ...left, ...right })),
    );
  }
  return distinct(joined);
}

const distinct = (rows: Row[]) =>
  [...new Set(rows.map((row) => JSON.stringify(Object.entries(row).sort())))].sort();

const schema = fc.integer({ min: 1, max: 5 }).chain((size) => {
  const attributes = attrs('abcde'.slice(0, size));
  const side = fc.shuffledSubarray(attributes, { minLength: 1 });
  return fc.record({
    attributes: fc.constant(attributes),
    dependencies: fc.array(fc.record({ left: side, right: side }), { maxLength: 5 }),
    rows: fc.array(
      fc.record(
        Object.fromEntries(attributes.map((name) => [name, fc.nat(2)])),
      ) as fc.Arbitrary<Row>,
      { maxLength: 6 },
    ),
  });
});

describe('Normal forms', () => {
  const lesson = ['room', 'slot', 'course', 'teacher', 'phone'];
  const lessonRules: Dependency[] = [
    { left: ['room', 'slot'], right: ['course'] },
    { left: ['course'], right: ['teacher', 'phone'] },
    { left: ['teacher'], right: ['phone'] },
  ];

  it('the lesson table of the module splits into three tables', () => {
    assert.deepEqual(attributeClosure(lesson, lessonRules, ['course']), [
      'course',
      'teacher',
      'phone',
    ]);
    assert.deepEqual(candidateKeys(lesson, lessonRules), [['room', 'slot']]);
    assert.equal(highestNormalForm(lesson, lessonRules), '2NF');
    assert.deepEqual(decomposeBcnf(lesson, lessonRules), [
      ['teacher', 'phone'],
      ['course', 'teacher'],
      ['room', 'slot', 'course'],
    ]);
    assert.deepEqual(synthesize3nf(lesson, lessonRules), [
      ['course', 'teacher'],
      ['teacher', 'phone'],
      ['room', 'slot', 'course'],
    ]);
  });

  it('BCNF loses a dependency of the student, course and teacher table', () => {
    const table = ['student', 'course', 'teacher'];
    const rules: Dependency[] = [
      { left: ['student', 'course'], right: ['teacher'] },
      { left: ['teacher'], right: ['course'] },
    ];
    assert.equal(highestNormalForm(table, rules), '3NF');
    assert.deepEqual(candidateKeys(table, rules), [
      ['student', 'course'],
      ['student', 'teacher'],
    ]);
    const parts = decomposeBcnf(table, rules);
    assert.deepEqual(parts, [
      ['course', 'teacher'],
      ['student', 'teacher'],
    ]);
    assert.equal(preserves(table, rules, parts), false);
    assert.deepEqual(synthesize3nf(table, rules), [table]);
  });

  it('a projected dependency that F does not list breaks BCNF', () => {
    const rules = [fd('a', 'b'), fd('bc', 'd')];
    assert.equal(highestNormalForm(attrs('acde'), []), 'BCNF');
    assert.deepEqual(attributeClosure(attrs('abcde'), rules, attrs('ac')), attrs('abcd'));
    assert.equal(highestNormalForm(attrs('acde'), [fd('ac', 'd')]), '1NF');
    assert.deepEqual(decomposeBcnf(attrs('abcde'), rules), sets('ab', 'acd', 'ace'));
    assert.deepEqual(synthesize3nf(attrs('abcde'), rules), sets('ab', 'bcd', 'ace'));
  });

  it('a split on columns that are no key adds rows that were never there', () => {
    const rows = [
      { a: 0, b: 0, c: 0 },
      { a: 1, b: 0, c: 1 },
    ];
    assert.equal(joinOfProjections(rows, sets('ab', 'bc')).length, 4);
  });

  it('equal tables are kept once and no dependencies give one table', () => {
    assert.deepEqual(synthesize3nf(attrs('ab'), [fd('a', 'b'), fd('b', 'a')]), sets('ab'));
    assert.deepEqual(synthesize3nf(attrs('ab'), []), sets('ab'));
    assert.deepEqual(decomposeBcnf(attrs('a'), []), sets('a'));
  });

  it('bad input is refused', () => {
    assert.throws(() => candidateKeys([], []), /no attributes/);
    assert.throws(() => candidateKeys(attrs('aa'), []), /unique/);
    assert.throws(() => decomposeBcnf(attrs('a'), [fd('a', 'z')]), /unknown attribute: z/);
    assert.throws(() => synthesize3nf(attrs('a'), [fd('', 'a')]), /both sides/);
    assert.throws(() => highestNormalForm(attrs('a'), [fd('a', '')]), /both sides/);
    assert.throws(() => attributeClosure(attrs('a'), [], attrs('z')), /unknown attribute: z/);
  });

  it('property: closure, keys and normal form agree with brute force', () => {
    fc.assert(
      fc.property(schema, ({ attributes, dependencies }) => {
        const truth = oracle(attributes, dependencies);
        for (const start of powerSet(attributes)) {
          assert.deepEqual(attributeClosure(attributes, dependencies, start), truth.closure(start));
        }
        const canonical = (keys: string[][]) => keys.map((key) => key.join('')).sort();
        assert.deepEqual(
          canonical(candidateKeys(attributes, dependencies)),
          canonical(truth.keys(attributes)),
        );
        const expected = truth.isBcnf(attributes)
          ? 'BCNF'
          : truth.is3nf(attributes)
            ? '3NF'
            : truth.is2nf(attributes)
              ? '2NF'
              : '1NF';
        assert.equal(highestNormalForm(attributes, dependencies), expected);
      }),
      { numRuns: 300 },
    );
  });

  it('property: every BCNF part is in BCNF and the join gives back the rows', () => {
    fc.assert(
      fc.property(schema, ({ attributes, dependencies, rows }) => {
        const parts = decomposeBcnf(attributes, dependencies);
        const truth = oracle(attributes, dependencies);
        assert.ok(parts.every((part) => truth.isBcnf(part)));
        assert.deepEqual(new Set(parts.flat()), new Set(attributes));
        const table = repair(rows, dependencies);
        assert.deepEqual(joinOfProjections(table, parts), distinct(table));
      }),
      { numRuns: 300 },
    );
  });

  it('property: 3NF synthesis keeps dependencies, is lossless and gives 3NF parts', () => {
    fc.assert(
      fc.property(schema, ({ attributes, dependencies, rows }) => {
        const parts = synthesize3nf(attributes, dependencies);
        const truth = oracle(attributes, dependencies);
        assert.ok(parts.every((part) => truth.is3nf(part)));
        assert.ok(preserves(attributes, dependencies, parts));
        const table = repair(rows, dependencies);
        assert.deepEqual(joinOfProjections(table, parts), distinct(table));
        assert.deepEqual(synthesize3nf(attributes, [...dependencies].reverse()), parts);
      }),
      { numRuns: 300 },
    );
  });
});
