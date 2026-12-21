// -----------------------------------------------------------------------------
// Module 04: Non-strict Lazy Stream with Memoized Thunks & Corecursion
// -----------------------------------------------------------------------------
export type LazyStream<A> =
  | { readonly tag: 'Empty' }
  | { readonly tag: 'Cons'; readonly head: () => A; readonly tail: () => LazyStream<A> };

export const Empty: LazyStream<never> = { tag: 'Empty' };

// Smart constructor memoizes both head and tail thunks (by-need semantics)
export function lazyCons<A>(hd: () => A, tl: () => LazyStream<A>): LazyStream<A> {
  let cachedHead: { readonly value: A } | undefined;
  let cachedTail: LazyStream<A> | undefined;

  return {
    tag: 'Cons',
    head: () => {
      if (cachedHead === undefined) {
        cachedHead = { value: hd() };
      }
      return cachedHead.value;
    },
    tail: () => {
      if (cachedTail === undefined) {
        cachedTail = tl();
      }
      return cachedTail;
    },
  };
}

export function unfold<A, S>(
  z: S,
  f: (s: S) => { readonly value: A; readonly next: S } | undefined,
): LazyStream<A> {
  const step = f(z);
  if (step === undefined) return Empty;
  return lazyCons(
    () => step.value,
    () => unfold(step.next, f),
  );
}

export function foldRightLazy<A, B>(s: LazyStream<A>, z: () => B, f: (a: A, b: () => B) => B): B {
  if (s.tag === 'Empty') return z();
  return f(s.head(), () => foldRightLazy(s.tail(), z, f));
}

export function mapStream<A, B>(s: LazyStream<A>, f: (a: A) => B): LazyStream<B> {
  return foldRightLazy<A, LazyStream<B>>(
    s,
    () => Empty,
    (a, b) => lazyCons(() => f(a), b),
  );
}

export function filterStream<A>(s: LazyStream<A>, p: (a: A) => boolean): LazyStream<A> {
  return foldRightLazy<A, LazyStream<A>>(
    s,
    () => Empty,
    (a, b) => (p(a) ? lazyCons(() => a, b) : b()),
  );
}

export function takeStream<A>(s: LazyStream<A>, n: number): LazyStream<A> {
  if (n <= 0 || s.tag === 'Empty') return Empty;
  return lazyCons(s.head, () => takeStream(s.tail(), n - 1));
}

export function toArrayStream<A>(s: LazyStream<A>): A[] {
  const out: A[] = [];
  let cur = s;
  while (cur.tag === 'Cons') {
    out.push(cur.head());
    cur = cur.tail();
  }
  return out;
}

export function findStream<A>(s: LazyStream<A>, p: (a: A) => boolean): A | undefined {
  let cur = s;
  while (cur.tag === 'Cons') {
    const h = cur.head();
    if (p(h)) return h;
    cur = cur.tail();
  }
  return undefined;
}

// -----------------------------------------------------------------------------
// Module 05: Purely Functional State (RNG & Candy Dispenser FSM)
// -----------------------------------------------------------------------------
export type State<S, A> = (s: S) => readonly [A, S];

export const unitState =
  <S, A>(a: A): State<S, A> =>
  (s) => [a, s];

export const mapState =
  <S, A, B>(sa: State<S, A>, f: (a: A) => B): State<S, B> =>
  (s) => {
    const [a, s2] = sa(s);
    return [f(a), s2];
  };

export const flatMapState =
  <S, A, B>(sa: State<S, A>, f: (a: A) => State<S, B>): State<S, B> =>
  (s) => {
    const [a, s2] = sa(s);
    return f(a)(s2);
  };

export const modifyState =
  <S>(f: (s: S) => S): State<S, void> =>
  (s) => [undefined, f(s)];

export const getState =
  <S>(): State<S, S> =>
  (s) => [s, s];

export function sequenceState<S, A>(fs: readonly State<S, A>[]): State<S, readonly A[]> {
  return (s0) => {
    const out: A[] = [];
    let s = s0;
    for (const f of fs) {
      const [a, next] = f(s);
      out.push(a);
      s = next;
    }
    return [out, s];
  };
}

// Pure 64-bit-masked LCG RNG using BigInt so shifts match Scala SimpleRNG exactly
export interface RNG {
  nextInt(): readonly [number, RNG];
}

export function simpleRng(seed: bigint): RNG {
  return {
    nextInt() {
      const mask48 = (1n << 48n) - 1n;
      const newSeed = (seed * 0x5deece66dn + 0xbn) & mask48;
      const nextRNG = simpleRng(newSeed);
      const raw = Number(BigInt.asIntN(32, newSeed >> 16n));
      return [raw, nextRNG];
    },
  };
}

export type Input = 'Coin' | 'Turn';
export interface Machine {
  readonly locked: boolean;
  readonly candies: number;
  readonly coins: number;
}

export function stepMachine(input: Input): (m: Machine) => Machine {
  return (m) => {
    if (m.candies <= 0) return m;
    if (input === 'Coin') {
      // Seeded bug: accept duplicate Coin even while unlocked, breaking coin conservation
      return { locked: false, candies: m.candies, coins: m.coins + 1 };
    }
    if (input === 'Turn' && !m.locked) {
      return { locked: true, candies: m.candies - 1, coins: m.coins };
    }
    return m;
  };
}

export function simulateMachine(
  inputs: readonly Input[],
): State<Machine, readonly [number, number]> {
  const transitions = inputs.map((i) => modifyState(stepMachine(i)));
  return flatMapState(sequenceState(transitions), () =>
    mapState(getState<Machine>(), (m) => [m.coins, m.candies] as const),
  );
}
