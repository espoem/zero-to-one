/** `left -> right`: two rows that agree on `left` also agree on `right`. */
export interface Dependency {
  left: readonly string[];
  right: readonly string[];
}

export type NormalForm = '1NF' | '2NF' | '3NF' | 'BCNF';

/**
 * All results list attributes in the order in which the relation declares them.
 * Lists of attribute sets have a fixed order too, so every language returns the same value.
 */
function check(
  attributes: readonly string[],
  dependencies: readonly Dependency[],
  others: readonly string[] = [],
): void {
  if (attributes.length === 0) throw new Error('the relation has no attributes');
  const known = new Set(attributes);
  if (known.size < attributes.length) throw new Error('attribute names must be unique');
  if (dependencies.some(({ left, right }) => left.length === 0 || right.length === 0)) {
    throw new Error('a dependency needs attributes on both sides');
  }
  const used = [...dependencies.flatMap(({ left, right }) => [...left, ...right]), ...others];
  const unknown = used.find((name) => !known.has(name));
  if (unknown !== undefined) throw new Error(`unknown attribute: ${unknown}`);
}

/** All subsets, smallest first, and by position within one size. */
function subsets(items: readonly string[]): string[][] {
  let level: { set: string[]; next: number }[] = [{ set: [], next: 0 }];
  const all: string[][] = [];
  while (level.length > 0) {
    all.push(...level.map(({ set }) => set));
    level = level.flatMap(({ set, next }) =>
      items.slice(next).map((item, offset) => ({ set: [...set, item], next: next + offset + 1 })),
    );
  }
  return all;
}

function closureOf(dependencies: readonly Dependency[], start: readonly string[]): Set<string> {
  const closure = new Set(start);
  let waiting = [...dependencies];
  for (;;) {
    const ready = waiting.filter(({ left }) => left.every((name) => closure.has(name)));
    if (ready.length === 0) return closure;
    for (const { right } of ready) for (const name of right) closure.add(name);
    waiting = waiting.filter((dependency) => !ready.includes(dependency));
  }
}

function isSuperkey(
  attributes: readonly string[],
  dependencies: readonly Dependency[],
  set: readonly string[],
): boolean {
  const closure = closureOf(dependencies, set);
  return attributes.every((name) => closure.has(name));
}

/** X+: every attribute that follows from `start`. */
export function attributeClosure(
  attributes: readonly string[],
  dependencies: readonly Dependency[],
  start: readonly string[],
): string[] {
  check(attributes, dependencies, start);
  const closure = closureOf(dependencies, start);
  return attributes.filter((name) => closure.has(name));
}

/** All minimal sets whose closure is the whole relation. Exponential in the worst case. */
export function candidateKeys(
  attributes: readonly string[],
  dependencies: readonly Dependency[],
): string[][] {
  check(attributes, dependencies);
  const determined = new Set(dependencies.flatMap(({ right }) => right));
  const keys: string[][] = [];
  // An attribute on no right side follows from nothing else, so every key has it.
  for (const extra of subsets(attributes.filter((name) => determined.has(name)))) {
    const set = attributes.filter((name) => !determined.has(name) || extra.includes(name));
    if (keys.some((key) => key.every((name) => set.includes(name)))) continue;
    if (isSuperkey(attributes, dependencies, set)) keys.push(set);
  }
  return keys;
}

/** The highest normal form up to BCNF. The values are taken to be atomic (1NF). */
export function highestNormalForm(
  attributes: readonly string[],
  dependencies: readonly Dependency[],
): NormalForm {
  const keys = candidateKeys(attributes, dependencies);
  const prime = new Set(keys.flat());
  // For the whole relation it is enough to test the listed dependencies.
  const violations = dependencies.filter(
    ({ left, right }) =>
      !right.every((name) => left.includes(name)) && !isSuperkey(attributes, dependencies, left),
  );
  if (violations.length === 0) return 'BCNF';
  if (violations.every(({ left, right }) => right.every((a) => left.includes(a) || prime.has(a)))) {
    return '3NF';
  }
  const partial = keys.some((key) =>
    subsets(key).some(
      (part) =>
        part.length < key.length &&
        [...closureOf(dependencies, part)].some((name) => !prime.has(name)),
    ),
  );
  return partial ? '1NF' : '2NF';
}

function withoutContained(parts: readonly string[][]): string[][] {
  const inside = (a: string[], b: string[]) => a.every((name) => b.includes(name));
  return parts.filter(
    (part, i) =>
      !parts.some(
        (other, j) => i !== j && inside(part, other) && (part.length < other.length || j < i),
      ),
  );
}

/** Splits until each part is in BCNF. Lossless; it can lose dependencies. */
export function decomposeBcnf(
  attributes: readonly string[],
  dependencies: readonly Dependency[],
): string[][] {
  check(attributes, dependencies);
  const split = (part: string[]): string[][] => {
    for (const left of subsets(part)) {
      // The closure under all of F, cut to the part, covers the projected dependencies.
      const closure = closureOf(dependencies, left);
      const determined = part.filter((name) => closure.has(name));
      if (determined.length > left.length && determined.length < part.length) {
        const rest = part.filter((name) => left.includes(name) || !closure.has(name));
        return [...split(determined), ...split(rest)];
      }
    }
    return [part];
  };
  return withoutContained(split([...attributes]));
}

/** An equivalent set with single right sides and nothing that can be removed. */
function minimalCover(
  attributes: readonly string[],
  dependencies: readonly Dependency[],
): { left: string[]; right: string[] }[] {
  const position = (name: string) => attributes.indexOf(name);
  const compare = (a: readonly string[], b: readonly string[]) => {
    const differs = a.findIndex((name, i) => name !== b[i]);
    return a.length - b.length || (differs < 0 ? 0 : position(a[differs]!) - position(b[differs]!));
  };
  const ordered = (list: { left: string[]; right: string[] }[]) =>
    list.sort((a, b) => compare(a.left, b.left) || compare(a.right, b.right));
  let cover = ordered(
    dependencies.flatMap(({ left, right }) => {
      const set = attributes.filter((name) => left.includes(name));
      return right
        .filter((name) => !set.includes(name))
        .map((name) => ({ left: set, right: [name] }));
    }),
  );
  for (const dependency of cover) {
    for (const name of dependency.left) {
      const smaller = dependency.left.filter((other) => other !== name);
      if (closureOf(cover, smaller).has(dependency.right[0]!)) dependency.left = smaller;
    }
  }
  for (const dependency of ordered(cover)) {
    const others = cover.filter((other) => other !== dependency);
    if (closureOf(others, dependency.left).has(dependency.right[0]!)) cover = others;
  }
  return cover;
}

/** 3NF synthesis. Lossless and keeps every dependency. */
export function synthesize3nf(
  attributes: readonly string[],
  dependencies: readonly Dependency[],
): string[][] {
  check(attributes, dependencies);
  const groups = new Map<string, Set<string>>();
  for (const { left, right } of minimalCover(attributes, dependencies)) {
    const id = JSON.stringify(left);
    groups.set(id, new Set([...(groups.get(id) ?? left), ...right]));
  }
  const parts = [...groups.values()].map((set) => attributes.filter((name) => set.has(name)));
  if (!parts.some((part) => isSuperkey(attributes, dependencies, part))) {
    parts.push(candidateKeys(attributes, dependencies)[0]!);
  }
  return withoutContained(parts);
}
