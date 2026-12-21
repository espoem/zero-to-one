// -----------------------------------------------------------------------------
// Persistent Singly-Linked List (Module 02: Structural Sharing & Stack Safety)
// -----------------------------------------------------------------------------
export type List<A> =
  | { readonly tag: 'Nil' }
  | { readonly tag: 'Cons'; readonly head: A; readonly tail: List<A> };

export const Nil: List<never> = { tag: 'Nil' };

export function Cons<A>(head: A, tail: List<A>): List<A> {
  return { tag: 'Cons', head, tail };
}

export function listOf<A>(...items: readonly A[]): List<A> {
  let acc: List<A> = Nil;
  for (let i = items.length - 1; i >= 0; i--) {
    acc = Cons(items[i]!, acc);
  }
  return acc;
}

export function toArray<A>(xs: List<A>): A[] {
  const out: A[] = [];
  let cur: List<A> = xs;
  while (cur.tag === 'Cons') {
    out.push(cur.head);
    cur = cur.tail;
  }
  return out;
}

export function tail<A>(xs: List<A>): List<A> {
  return xs.tag === 'Cons' ? xs.tail : Nil;
}

export function setHead<A>(xs: List<A>, h: A): List<A> {
  return xs.tag === 'Cons' ? Cons(h, xs.tail) : Cons(h, Nil);
}

// Naive recursive foldRight: O(n) call-stack frames -> overflows on large lists
export function foldRightUnsafe<A, B>(xs: List<A>, z: B, f: (a: A, b: B) => B): B {
  if (xs.tag === 'Nil') return z;
  return f(xs.head, foldRightUnsafe(xs.tail, z, f));
}

// Stack-safe iterative foldLeft: O(1) stack space
export function foldLeft<A, B>(xs: List<A>, z: B, f: (b: B, a: A) => B): B {
  let acc = z;
  let cur = xs;
  while (cur.tag === 'Cons') {
    acc = f(acc, cur.head);
    cur = cur.tail;
  }
  return acc;
}

export function reverse<A>(xs: List<A>): List<A> {
  return foldLeft(xs, Nil as List<A>, (acc, a) => Cons(a, acc));
}

// Stack-safe foldRight expressed via foldLeft on reversed list (or continuation/trampoline)
export function foldRightSafe<A, B>(xs: List<A>, z: B, f: (a: A, b: B) => B): B {
  return foldLeft(reverse(xs), z, (b, a) => f(a, b));
}

export function append<A>(xs: List<A>, ys: List<A>): List<A> {
  return foldRightSafe(xs, ys, (a, acc) => Cons(a, acc));
}

// -----------------------------------------------------------------------------
// Persistent Binary Tree (Catamorphism)
// -----------------------------------------------------------------------------
export type Tree<A> =
  | { readonly tag: 'Leaf'; readonly value: A }
  | { readonly tag: 'Branch'; readonly left: Tree<A>; readonly right: Tree<A> };

export const Leaf = <A>(value: A): Tree<A> => ({ tag: 'Leaf', value });
export const Branch = <A>(left: Tree<A>, right: Tree<A>): Tree<A> => ({
  tag: 'Branch',
  left,
  right,
});

export function foldTree<A, B>(t: Tree<A>, f: (a: A) => B, g: (l: B, r: B) => B): B {
  if (t.tag === 'Leaf') return f(t.value);
  return g(foldTree(t.left, f, g), foldTree(t.right, f, g));
}

// -----------------------------------------------------------------------------
// Algebraic Error Handling: Option, Either, Validated (Module 03)
// -----------------------------------------------------------------------------
export type Option<A> = { readonly tag: 'None' } | { readonly tag: 'Some'; readonly value: A };

export const None: Option<never> = { tag: 'None' };
export const Some = <A>(value: A): Option<A> => ({ tag: 'Some', value });

export function mapOption<A, B>(oa: Option<A>, f: (a: A) => B): Option<B> {
  return oa.tag === 'Some' ? Some(f(oa.value)) : None;
}

export function flatMapOption<A, B>(oa: Option<A>, f: (a: A) => Option<B>): Option<B> {
  return oa.tag === 'Some' ? f(oa.value) : None;
}

export function getOrElse<A>(oa: Option<A>, fallback: () => A): A {
  return oa.tag === 'Some' ? oa.value : fallback();
}

export function sequenceOption<A>(xs: readonly Option<A>[]): Option<readonly A[]> {
  const out: A[] = [];
  for (const x of xs) {
    if (x.tag === 'None') return None;
    out.push(x.value);
  }
  return Some(out);
}

export type Either<E, A> =
  | { readonly tag: 'Left'; readonly error: E }
  | { readonly tag: 'Right'; readonly value: A };

export const Left = <E>(error: E): Either<E, never> => ({ tag: 'Left', error });
export const Right = <A>(value: A): Either<never, A> => ({ tag: 'Right', value });

export function flatMapEither<E, A, B>(ea: Either<E, A>, f: (a: A) => Either<E, B>): Either<E, B> {
  return ea.tag === 'Right' ? f(ea.value) : ea;
}

export function map2Either<E, A, B, C>(
  ea: Either<E, A>,
  eb: Either<E, B>,
  f: (a: A, b: B) => C,
): Either<E, C> {
  return flatMapEither(ea, (a) => (eb.tag === 'Right' ? Right(f(a, eb.value)) : eb));
}

export type Validated<E, A> =
  | { readonly tag: 'Invalid'; readonly errors: readonly E[] }
  | { readonly tag: 'Valid'; readonly value: A };

export const Invalid = <E>(...errors: readonly E[]): Validated<E, never> => ({
  tag: 'Invalid',
  errors,
});
export const Valid = <A>(value: A): Validated<never, A> => ({ tag: 'Valid', value });

export function map2Validated<E, A, B, C>(
  va: Validated<E, A>,
  vb: Validated<E, B>,
  f: (a: A, b: B) => C,
): Validated<E, C> {
  if (va.tag === 'Valid' && vb.tag === 'Valid') {
    return Valid(f(va.value, vb.value));
  }
  if (va.tag === 'Invalid' && vb.tag === 'Invalid') {
    return { tag: 'Invalid', errors: [...va.errors, ...vb.errors] };
  }
  return va.tag === 'Invalid' ? va : (vb as Validated<E, never>);
}
