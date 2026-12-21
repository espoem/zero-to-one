// -----------------------------------------------------------------------------
// Modules 10 & 11: Functor, Monad (Kleisli), Applicative (4 laws), Traverse
// -----------------------------------------------------------------------------
export type Option<A> = { readonly tag: 'None' } | { readonly tag: 'Some'; readonly value: A };
export const None: Option<never> = { tag: 'None' };
export const Some = <A>(value: A): Option<A> => ({ tag: 'Some', value });

export const optionMonad = {
  unit: <A>(a: A): Option<A> => Some(a),
  map: <A, B>(oa: Option<A>, f: (a: A) => B): Option<B> =>
    oa.tag === 'Some' ? Some(f(oa.value)) : None,
  flatMap: <A, B>(oa: Option<A>, f: (a: A) => Option<B>): Option<B> =>
    oa.tag === 'Some' ? f(oa.value) : None,
  compose:
    <A, B, C>(f: (a: A) => Option<B>, g: (b: B) => Option<C>) =>
    (a: A): Option<C> =>
      optionMonad.flatMap(f(a), g),
  apply: <A, B>(ofn: Option<(a: A) => B>, oa: Option<A>): Option<B> =>
    ofn.tag === 'Some' && oa.tag === 'Some' ? Some(ofn.value(oa.value)) : None,
  product: <A, B>(oa: Option<A>, ob: Option<B>): Option<readonly [A, B]> =>
    oa.tag === 'Some' && ob.tag === 'Some' ? Some([oa.value, ob.value] as const) : None,
};

export type Validation<E, A> =
  | { readonly tag: 'Failure'; readonly head: E; readonly tail: readonly E[] }
  | { readonly tag: 'Success'; readonly value: A };

export const vSuccess = <A>(value: A): Validation<never, A> => ({ tag: 'Success', value });
export const vFailure = <E>(head: E, ...tail: readonly E[]): Validation<E, never> => ({
  tag: 'Failure',
  head,
  tail,
});

export function validationMap2<E, A, B, C>(
  va: Validation<E, A>,
  vb: Validation<E, B>,
  f: (a: A, b: B) => C,
): Validation<E, C> {
  if (va.tag === 'Success' && vb.tag === 'Success') {
    return vSuccess(f(va.value, vb.value));
  }
  if (va.tag === 'Failure' && vb.tag === 'Failure') {
    return vFailure(va.head, ...va.tail, vb.head, ...vb.tail);
  }
  return va.tag === 'Failure' ? va : (vb as Validation<E, never>);
}

export function validationApply<E, A, B>(
  vf: Validation<E, (a: A) => B>,
  va: Validation<E, A>,
): Validation<E, B> {
  return validationMap2(vf, va, (f, a) => f(a));
}

export function validationMap<E, A, B>(va: Validation<E, A>, f: (a: A) => B): Validation<E, B> {
  return va.tag === 'Success' ? vSuccess(f(va.value)) : va;
}

export function validationProduct<E, A, B>(
  va: Validation<E, A>,
  vb: Validation<E, B>,
): Validation<E, readonly [A, B]> {
  return validationMap2(va, vb, (a, b) => [a, b] as const);
}

// Traverse for Array into Option or Validation
export function traverseArrayOption<A, B>(
  xs: readonly A[],
  f: (a: A) => Option<B>,
): Option<readonly B[]> {
  const out: B[] = [];
  for (const x of xs) {
    const r = f(x);
    if (r.tag === 'None') return None;
    out.push(r.value);
  }
  return Some(out);
}

export function traverseArrayValidation<E, A, B>(
  xs: readonly A[],
  f: (a: A) => Validation<E, B>,
): Validation<E, readonly B[]> {
  let acc: Validation<E, readonly B[]> = vSuccess([]);
  for (const x of xs) {
    acc = validationMap2(acc, f(x), (list, b) => [...list, b]);
  }
  return acc;
}

// Stateful traversal: zipWithIndex implemented solely via State + Traverse
export type State<S, A> = (s: S) => readonly [A, S];

export function traverseArrayState<S, A, B>(
  xs: readonly A[],
  f: (a: A) => State<S, B>,
): State<S, readonly B[]> {
  return (s0) => {
    const out: B[] = [];
    let s = s0;
    for (const x of xs) {
      const [b, next] = f(x)(s);
      out.push(b);
      s = next;
    }
    return [out, s];
  };
}

export function zipWithIndex<A>(xs: readonly A[]): readonly (readonly [A, number])[] {
  const [res] = traverseArrayState<number, A, readonly [A, number]>(xs, (a) => (idx) => [
    [a, idx] as const,
    idx + 1,
  ])(0);
  return res;
}
