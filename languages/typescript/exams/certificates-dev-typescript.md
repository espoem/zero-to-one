# Question Bank: certificates.dev TypeScript Certification (Mid-Level & Advanced)

Original practice questions written from the public topic list (<https://certificates.dev/typescript>, checked 2026-10-29) and the TypeScript documentation. Domain weights are not published, so domains are weighted equally. Difficulty: 1 (recall) · 2 (applied) · 3 (harder than the exam). Answers assume TypeScript 7.0 with `strict` unless a question names another version; see the exam delta in [README.md](./README.md).

Contents: [Mid-Level](#mid-level) (M-001–M-060) · [Advanced](#advanced) (S-001–S-060) · [Hands-on](#hands-on-challenges) (H-001–H-003) · [Mock exam](#mock-exam)

---

## Mid-Level

### Q-TSC-M-001 · Modeling states with unions and type guards · difficulty 1 · single

Which declaration makes the states "loading without data" and "success with an error" unrepresentable?

- A) `type S = { loading: boolean; data?: Data; error?: Error }`
- B) `type S = { status: "loading" } | { status: "success"; data: Data } | { status: "error"; error: Error }`
- C) `type S = Partial<{ loading: true; data: Data; error: Error }>`
- D) `interface S { status: string; data: Data | null; error: Error | null }`

<details><summary>Answer</summary>

**B.** A discriminated union lists only legal combinations; narrowing on `status` gives exactly the fields of that state.

- Why not A: any combination of the optional fields is allowed.
- Why not C: everything optional, same problem.
- Why not D: `status: string` is not a discriminant and nulls allow mixed states.
- Ref: [modules/03](../modules/03-unions-narrowing-and-control-flow.md#lesson-33-discriminated-unions--exhaustiveness-checking), https://www.typescriptlang.org/docs/handbook/2/narrowing.html#discriminated-unions

</details>

### Q-TSC-M-002 · Modeling states with unions and type guards · difficulty 2 · single

```ts
function label(n: number | null) {
  if (n) return `#${n}`;
  return 'none';
}
```

What does `label(0)` return, and what is the fix?

- A) `"#0"`; no fix needed
- B) `"none"`; use `n !== null`
- C) A compile error, because `n` may be `0`
- D) `"none"`; use `typeof n === "object"`

<details><summary>Answer</summary>

**B.** Truthiness removes `null` but also `0`.

- Why not A: `0` is falsy.
- Why not C: truthiness checks are legal.
- Why not D: `typeof null === "object"`, so that test is true for `null`, not a fix for numbers.
- Ref: [modules/03](../modules/03-unions-narrowing-and-control-flow.md#322-truthiness-equality-and-narrowing-pitfalls), https://www.typescriptlang.org/docs/handbook/2/narrowing.html#truthiness-narrowing

</details>

### Q-TSC-M-003 · Modeling states with unions and type guards · difficulty 2 · multi

Which of these narrow `x: string | number[]` to `number[]` in the true branch? (Select all.)

- A) `Array.isArray(x)`
- B) `typeof x === "object"`
- C) `x instanceof Array`
- D) `"length" in x`

<details><summary>Answer</summary>

**A, B, C.** `Array.isArray` is declared as a predicate; `typeof … === "object"` removes `string`; `instanceof Array` narrows to the array member.

- Why not D: `"length" in x` produces compile error TS2361/TS2686 ("The right-hand side of an 'in' expression must not be a primitive") because `x` includes the primitive type `string`. TypeScript only permits `in` operator narrowing when the target operand type is constrained to `object`.
- Ref: [modules/03](../modules/03-unions-narrowing-and-control-flow.md#lesson-32-control-flow-narrowing), https://www.typescriptlang.org/docs/handbook/2/narrowing.html

</details>

### Q-TSC-M-004 · Modeling states with unions and type guards · difficulty 2 · scenario

A reducer switches on `action.type` and has `default: { const _x: never = action; }`. A teammate adds a new action member but no case. What happens?

- A) It compiles; the new action silently falls into `default`
- B) Compile error in `default`: the new member is not assignable to `never`
- C) Runtime error only
- D) Compile error where the action union is declared

<details><summary>Answer</summary>

**B.** In `default`, the narrowed type is the union of unhandled members, which is no longer `never`.

- Why not A: that is exactly what the check prevents.
- Why not C: it fails at compile time (and may also throw if you call `assertNever`).
- Why not D: the union declaration is valid.
- Ref: [modules/03](../modules/03-unions-narrowing-and-control-flow.md#334-exhaustiveness-checking-with-never), https://www.typescriptlang.org/docs/handbook/2/narrowing.html#exhaustiveness-checking

</details>

### Q-TSC-M-005 · Modeling states with unions and type guards · difficulty 3 · single

```ts
type M = { kind: 'n'; v: number } | { kind: 's'; v: string };
function f(m: M) {
  let { kind, v } = m;
  if (kind === 'n') {
    const x: number = v;
  }
}
```

Why is `const x: number = v` an error?

- A) Destructuring never narrows
- B) The destructured variables are `let`, so TypeScript does not correlate them
- C) `v` is `any`
- D) `kind` is not a literal type

<details><summary>Answer</summary>

**B.** Correlated narrowing of destructured unions (TS 4.6+) works for `const` declarations and non-reassigned parameters only.

- Why not A: with `const { kind, v } = m` it narrows.
- Why not C: `v` is `number | string`.
- Why not D: `kind` is `"n" | "s"`.
- Ref: [modules/03](../modules/03-unions-narrowing-and-control-flow.md#333-the-destructuring-trap), https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-6.html

</details>

### Q-TSC-M-006 · Generics · difficulty 1 · single

What does `function first<T>(xs: T[]): T | undefined { return xs[0]; }` return for `first(["a", "b"])`?

- A) `string | undefined`
- B) `"a" | undefined`
- C) `"a" | "b" | undefined`
- D) `unknown`

<details><summary>Answer</summary>

**A.** The array literal is inferred as `string[]`, so `T` is `string`.

- Why not B, C: literals widen for an unconstrained `T` without `const`.
- Why not D: inference succeeds.
- Ref: [modules/07](../modules/07-generics-and-inference.md#how-inference-works), https://www.typescriptlang.org/docs/handbook/2/generics.html

</details>

### Q-TSC-M-007 · Generics · difficulty 2 · single

Which signature makes `pick(user, ["id", "name"])` return `{ id: …; name: … }` and reject unknown keys?

- A) `pick<T>(obj: T, keys: string[]): Partial<T>`
- B) `pick<T, K extends keyof T>(obj: T, keys: K[]): Pick<T, K>`
- C) `pick<T, K>(obj: T, keys: K[]): T[K]`
- D) `pick(obj: object, keys: PropertyKey[]): object`

<details><summary>Answer</summary>

**B.** `K` is constrained to the keys of `T` and inferred from the array.

- Why not A: no key checking and no precise result.
- Why not C: `T[K]` requires `K extends keyof T`; it also returns a property type, not an object.
- Why not D: untyped.
- Ref: [modules/07](../modules/07-generics-and-inference.md#challenge-3-type-safe-pickobj-keys), https://www.typescriptlang.org/docs/handbook/2/generics.html#using-type-parameters-in-generic-constraints

</details>

### Q-TSC-M-008 · Generics · difficulty 2 · single

`function machine<S extends string>(states: S[], initial: S)`; the call `machine(["idle", "busy"], "done")` compiles. Which change makes it an error?

- A) `initial: Exclude<S, never>`
- B) `initial: NoInfer<S>`
- C) `<const S extends string>`
- D) `initial: string & S`

<details><summary>Answer</summary>

**B.** `NoInfer` removes `initial` as an inference site, so `S` is inferred only from `states` and `"done"` is rejected.

- Why not A: still an inference site.
- Why not C: `const` keeps literals but `"done"` still contributes a candidate.
- Why not D: still an inference site.
- Ref: [modules/07](../modules/07-generics-and-inference.md#how-inference-works), https://www.typescriptlang.org/docs/handbook/utility-types.html#noinfertype

</details>

### Q-TSC-M-009 · Generics · difficulty 2 · single

Which is a "useless generic" (a type parameter that adds no checking)?

- A) `function id<T>(x: T): T`
- B) `function parse<T>(json: string): T`
- C) `function map<T, U>(xs: T[], f: (x: T) => U): U[]`
- D) `function keys<T extends object>(o: T): (keyof T)[]`

<details><summary>Answer</summary>

**B.** `T` appears only in the return type: the caller picks it and nothing verifies it; it is a cast in disguise.

- Why not A, C, D: each relates at least two positions.
- Ref: [modules/07](../modules/07-generics-and-inference.md#743-the-rule-of-two-spotting-useless-generics), https://www.typescriptlang.org/docs/handbook/2/functions.html#guidelines-for-writing-good-generic-functions

</details>

### Q-TSC-M-010 · Generics · difficulty 3 · single

For `function get<T, K extends keyof T>(o: T, k: K): T[K]`, what does `get<User>(user, "name")` produce?

- A) It infers `K` from `"name"`
- B) Error: expected 2 type arguments (no partial inference)
- C) `K` defaults to `keyof User`
- D) `K` becomes `never`

<details><summary>Answer</summary>

**B.** Type arguments are all-or-nothing (TS2558) unless the rest have defaults.

- Why not A: inference is disabled once you pass type arguments.
- Why not C: `K` has no default.
- Why not D: no instantiation happens.
- Ref: [modules/07](../modules/07-generics-and-inference.md#how-inference-works), https://www.typescriptlang.org/docs/handbook/2/generics.html

</details>

### Q-TSC-M-011 · Utility types and type operators · difficulty 1 · single

`const ROUTES = ["/", "/users"] as const;` Which type is `"/" | "/users"`?

- A) `typeof ROUTES`
- B) `(typeof ROUTES)[number]`
- C) `keyof typeof ROUTES`
- D) `ReturnType<typeof ROUTES>`

<details><summary>Answer</summary>

**B.** Indexing a tuple type with `number` gives the union of element types.

- Why not A: that is the readonly tuple.
- Why not C: gives index keys and array methods.
- Why not D: `ROUTES` is not a function.
- Ref: [modules/08](../modules/08-type-derivation-and-template-literals.md#converting-arrays-and-tuples-to-unions), https://www.typescriptlang.org/docs/handbook/2/indexed-access-types.html

</details>

### Q-TSC-M-012 · Utility types and type operators · difficulty 2 · single

```ts
type E = { type: 'a'; x: 1 } | { type: 'b'; y: 2 };
type R = Omit<E, 'x'>;
```

What is `R`?

- A) `{ type: "a" } | { type: "b"; y: 2 }`
- B) `{ type: "a" | "b" }`
- C) `{ type: "a" | "b"; y: 2 }`
- D) `never`

<details><summary>Answer</summary>

**B.** `Omit` maps over `keyof E`, which for a union is only the common key `type`.

- Why not A: that needs a distributive `Omit`.
- Why not C: `y` is not a common key.
- Why not D: the result is a valid object type.
- Ref: [modules/08](../modules/08-type-derivation-and-template-literals.md#filtering-unions-with-extract-and-exclude), https://www.typescriptlang.org/docs/handbook/utility-types.html#omittype-keys

</details>

### Q-TSC-M-013 · Utility types and type operators · difficulty 1 · single

Which utility type produces the resolved value type of `async function load(): Promise<User[]>`?

- A) `ReturnType<typeof load>`
- B) `Awaited<ReturnType<typeof load>>`
- C) `Parameters<typeof load>`
- D) `InstanceType<typeof load>`

<details><summary>Answer</summary>

**B.** `ReturnType` gives `Promise<User[]>`; `Awaited` unwraps it (recursively).

- Why not A: still a promise.
- Why not C: the parameter tuple.
- Why not D: for constructors.
- Ref: [modules/08](../modules/08-type-derivation-and-template-literals.md#extracting-from-async-functions-awaited), https://www.typescriptlang.org/docs/handbook/utility-types.html#awaitedtype

</details>

### Q-TSC-M-014 · Utility types and type operators · difficulty 2 · multi

Which statements about `keyof` are true? (Select all.)

- A) `keyof { [k: string]: unknown }` is `string | number`
- B) `keyof (A | B)` contains only keys present in both
- C) `keyof (A & B)` contains keys of either
- D) `keyof never` is `never`

<details><summary>Answer</summary>

**A, B, C.**

- Why not D: `keyof never` is `string | number | symbol` (every key).
- Ref: [modules/08](../modules/08-type-derivation-and-template-literals.md#the-type-operators-precisely), https://www.typescriptlang.org/docs/handbook/2/keyof-types.html

</details>

### Q-TSC-M-015 · Utility types and type operators · difficulty 2 · single

`type Variant = "primary" | "secondary" | string;` loses editor suggestions. Which keeps them while accepting any string?

- A) `"primary" | "secondary" | String`
- B) `"primary" | "secondary" | (string & {})`
- C) `Extract<string, "primary" | "secondary">`
- D) `"primary" | "secondary" | unknown`

<details><summary>Answer</summary>

**B.** `string & {}` is not absorbed by subtype reduction, so the literals remain members.

- Why not A: `String` is the boxed wrapper type; using it is discouraged and it is not a reliable way to keep suggestions.
- Why not C: `Extract<string, "primary" | "secondary">` is `never`, because `string` is not assignable to either literal.
- Why not D: collapses to `unknown`.
- Ref: [modules/08](../modules/08-type-derivation-and-template-literals.md#the-string---autocompletion-trick), https://www.typescriptlang.org/docs/handbook/2/template-literal-types.html

</details>

### Q-TSC-M-016 · Typed classes and decorators · difficulty 1 · single

Which member is inaccessible at runtime from outside the class?

- A) `private token: string`
- B) `#token: string`
- C) `protected token: string`
- D) `readonly token: string`

<details><summary>Answer</summary>

**B.** ECMAScript private names are enforced by the runtime; the others are erased checks.

- Why not A, C: TypeScript-only, reachable via `obj["token"]` or casts.
- Why not D: only blocks writes at compile time.
- Ref: [modules/05](../modules/05-classes-mutability-and-ts-only-syntax.md#typescript-private-vs-ecmascript-private-hard-fields), https://www.typescriptlang.org/docs/handbook/2/classes.html#caveats

</details>

### Q-TSC-M-017 · Typed classes and decorators · difficulty 2 · single

With `noImplicitOverride`, a subclass declares `override describ()` while the base has `describe()`. Result?

- A) Compiles; adds a new method
- B) Error TS4113: the member does not exist in the base class
- C) Runtime error
- D) The base method is renamed

<details><summary>Answer</summary>

**B.**

- Why not A: that is what happens _without_ `override`.
- Why not C, D: purely a compile-time check.
- Ref: [modules/05](../modules/05-classes-mutability-and-ts-only-syntax.md#extends-super-implements-and-override), https://www.typescriptlang.org/tsconfig#noImplicitOverride

</details>

### Q-TSC-M-018 · Typed classes and decorators · difficulty 2 · single

A standard (TC39) method decorator receives which arguments?

- A) `(target, propertyKey, descriptor)`
- B) `(value, context)` where `context` is e.g. `ClassMethodDecoratorContext`
- C) `(constructor)` only
- D) `(target, key, parameterIndex)`

<details><summary>Answer</summary>

**B.**

- Why not A: the legacy `experimentalDecorators` signature.
- Why not C: class decorators receive the class (and a context in the standard form).
- Why not D: legacy parameter decorators; no standard equivalent.
- Ref: [modules/10](../modules/10-type-safe-api-design-patterns.md#lesson-106-typing-decorators), https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-0.html#decorators

</details>

### Q-TSC-M-019 · Typed classes and decorators · difficulty 2 · single

A method returns `this`. What does `new UserRepo().save(u).count()` need to compile, where `count` exists only on the subclass `UserRepo` and `save` is declared in the base class?

- A) `save` must return the base class type
- B) `save(): this` (polymorphic `this`)
- C) A cast
- D) It cannot be typed

<details><summary>Answer</summary>

**B.** The `this` type resolves to the receiver's type.

- Why not A: loses `count`.
- Why not C: unnecessary.
- Why not D: polymorphic `this` expresses the receiver type, so the chain is typable without a cast.
- Ref: [modules/05](../modules/05-classes-mutability-and-ts-only-syntax.md#typing-this), https://www.typescriptlang.org/docs/handbook/2/classes.html#this-types

</details>

### Q-TSC-M-020 · Typed classes and decorators · difficulty 3 · scenario

A NestJS app relies on `design:paramtypes` metadata. The team wants to run its TypeScript with Node's built-in type stripping. What is the problem?

- A) None; Node emits metadata
- B) Decorators are not erasable and metadata needs type information, so `tsc` (or a full transform) must compile the code
- C) Only `emitDecoratorMetadata` must be enabled in `tsconfig.json`
- D) Switch to standard decorators, which emit the same metadata

<details><summary>Answer</summary>

**B.** Node strips types only; it cannot run decorator syntax, and metadata emit requires the checker.

- Why not A: Node does not read tsconfig or emit metadata.
- Why not C: Node ignores tsconfig.
- Why not D: standard decorators have no type metadata.
- Ref: [modules/10](../modules/10-type-safe-api-design-patterns.md#lesson-106-typing-decorators), [modules/01](../modules/01-toolchain-and-compiler-model.md#12-where-the-property-breaks-non-erasable-syntax), https://www.typescriptlang.org/docs/handbook/decorators.html

</details>

### Q-TSC-M-021 · Async code, iterators and errors · difficulty 1 · single

Under `strict`, what is the type of `e` in `catch (e) {}`?

- A) `any`
- B) `Error`
- C) `unknown`
- D) `never`

<details><summary>Answer</summary>

**C.** `useUnknownInCatchVariables` is part of `strict`.

- Why not A: the pre-4.4/non-strict behaviour.
- Why not B: anything can be thrown.
- Why not D: `never` means no value can occur, but any value can be thrown.
- Ref: [modules/03](../modules/03-unions-narrowing-and-control-flow.md#324-the-unknown-type-in-catch-clauses), https://www.typescriptlang.org/tsconfig#useUnknownInCatchVariables

</details>

### Q-TSC-M-022 · Async code, iterators and errors · difficulty 2 · single

`const [a, b] = await Promise.all([fetchUser(), fetchCount()])` where they return `Promise<User>` and `Promise<number>`. Types of `a`, `b`?

- A) `User | number` each
- B) `User` and `number`
- C) `unknown` each
- D) `Promise<User>` and `Promise<number>`

<details><summary>Answer</summary>

**B.** `Promise.all` maps over the tuple, preserving positions, and awaits each.

- Why not A: `Promise.all` preserves per-element tuple types rather than collapsing results into a union.
- Why not C: TypeScript infers specific constituent types rather than falling back to `unknown`.
- Why not D: `await` unwraps the outer Promise layer returned by `Promise.all`.
- Ref: [modules/02](../modules/02-essential-types-and-functions.md#232-concurrent-promises-promiseall-and-promiseallsettled), https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-5.html

</details>

### Q-TSC-M-023 · Async code, iterators and errors · difficulty 2 · single

What does the third type argument of `Generator<number, string, boolean>` describe?

- A) The yielded values
- B) The return value
- C) The value passed to `next(x)` (and produced by `yield` inside)
- D) The error type

<details><summary>Answer</summary>

**C.**

- Why not A, B: first and second arguments.
- Why not D: generators have no typed error channel.
- Ref: [modules/02](../modules/02-essential-types-and-functions.md#lesson-24-typing-iteration-and-generators), https://www.typescriptlang.org/docs/handbook/release-notes/typescript-3-6.html

</details>

### Q-TSC-M-024 · Async code, iterators and errors · difficulty 2 · single

In TS 5.6+ with `strict`, what is `it.next().value` when `done` is `true` for `const it = [1, 2].values()`?

- A) `any`
- B) `undefined` (`BuiltinIteratorReturn`)
- C) `number`
- D) `never`

<details><summary>Answer</summary>

**B.** `strictBuiltinIteratorReturn` makes built-in iterators' return type `undefined`.

- Why not A: the pre-5.6 behaviour.
- Why not C: when `done` is `true`, the value is the iterator return value, not the yielded `number` element type.
- Why not D: `undefined` is the declared return type under `strictBuiltinIteratorReturn`, not an impossible type.
- Ref: [modules/02](../modules/02-essential-types-and-functions.md#lesson-24-typing-iteration-and-generators), https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-6.html

</details>

### Q-TSC-M-025 · Async code, iterators and errors · difficulty 3 · single

`async function f(): Promise<void> { return 1; }` — what happens?

- A) Compiles; `1` is ignored
- B) Error: `number` is not assignable to `void`
- C) Compiles and resolves to `1` typed as `void`
- D) Runtime error

<details><summary>Answer</summary>

**B.** An explicitly declared `void` (or `Promise<void>`) return type forbids returning a value; the "void means ignored" rule applies to function _types_ used as callbacks, not to declared return types.

- Why not A: An explicit `void` return type on a function declaration strictly forbids returning non-undefined values.
- Why not C: TypeScript treats returning a number from a `void`-declared function as a type error rather than silently coercing the return value.
- Why not D: This is a static type-checking error emitted by the compiler, not a runtime exception.
- Ref: [modules/02](../modules/02-essential-types-and-functions.md#214-function-types--callback-signatures), https://www.typescriptlang.org/docs/handbook/2/functions.html#return-type-void

</details>

### Q-TSC-M-026 · Resources, external data and the DOM · difficulty 1 · single

What is the safest type for `JSON.parse(body)` before validation?

- A) `any`
- B) `unknown`
- C) `object`
- D) The expected DTO type via `as`

<details><summary>Answer</summary>

**B.** Forces narrowing or schema parsing before use.

- Why not A: disables checks.
- Why not C: JSON can be a primitive.
- Why not D: an unchecked claim.
- Ref: [modules/11](../modules/11-runtime-boundaries-validation.md#1-the-boundary-problem-stated-precisely), https://www.typescriptlang.org/docs/handbook/2/narrowing.html

</details>

### Q-TSC-M-027 · Resources, external data and the DOM · difficulty 2 · single

```ts
const S = z.object({ n: z.string().transform(Number), on: z.boolean().default(false) });
```

What is `z.input<typeof S>`?

- A) `{ n: number; on: boolean }`
- B) `{ n: string; on?: boolean | undefined }`
- C) `{ n: string; on: boolean }`
- D) `{ n: number; on?: boolean }`

<details><summary>Answer</summary>

**B.** Inputs are pre-transform, and a default makes the input optional.

- Why not A: that is the output (`z.infer`).
- Why not C: the default makes the input optional because `undefined` is valid input.
- Why not D: the transform changes only the output type; input `n` remains a string.
- Ref: [modules/11](../modules/11-runtime-boundaries-validation.md#2-how-a-schema-library-computes-static-types), https://zod.dev/api

</details>

### Q-TSC-M-028 · Resources, external data and the DOM · difficulty 2 · single

`document.querySelector("#email")` returns `Element | null`. How do you get an `HTMLInputElement` safely?

- A) `document.querySelector("#email") as HTMLInputElement`
- B) `const el = document.querySelector("#email"); if (el instanceof HTMLInputElement) …`
- C) `document.querySelector<HTMLInputElement>("#email")!`
- D) `<HTMLInputElement>document.querySelector("#email")`

<details><summary>Answer</summary>

**B.** A runtime check narrows soundly.

- Why not A, C: assertions; wrong element or `null` crashes later.
- Why not D: an assertion (and banned under `erasableSyntaxOnly`).
- Ref: [modules/04](../modules/04-objects-assignability-and-weird-parts.md#the-limits-of-as-and-the-double-assertion-smell), https://www.typescriptlang.org/docs/handbook/dom-manipulation.html

</details>

### Q-TSC-M-029 · Resources, external data and the DOM · difficulty 2 · single

Which value can be bound with `using r = …`?

- A) `{ close(): void }`
- B) `{ [Symbol.dispose](): void }`
- C) `Promise<void>`
- D) `() => void`

<details><summary>Answer</summary>

**B.** `using` requires `Disposable | null | undefined`.

- Why not A: Explicit resource management under `using` binds to the well-known `Symbol.dispose` protocol rather than an arbitrary `close()` method.
- Why not C: Asynchronous resources like Promises require `await using` and `Symbol.asyncDispose`.
- Why not D: Bare functions do not implement the Disposable interface required by `using`.
- Ref: [modules/10](../modules/10-type-safe-api-design-patterns.md#lesson-105-typing-explicit-resource-management), https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-2.html

</details>

### Q-TSC-M-030 · Resources, external data and the DOM · difficulty 3 · scenario

A library accepts "any schema" from users. Which parameter type keeps it independent of Zod/Valibot versions?

- A) `z.ZodType`
- B) `StandardSchemaV1`
- C) `(x: unknown) => boolean`
- D) `unknown`

<details><summary>Answer</summary>

**B.** Standard Schema is the shared interface (`~standard.validate`, phantom `types`).

- Why not A: couples to one library and major version.
- Why not C: loses the output type and issues.
- Why not D: untyped.
- Ref: [modules/11](../modules/11-runtime-boundaries-validation.md#4-standard-schema-a-library-neutral-contract), https://standardschema.dev

</details>

### Q-TSC-M-031 · Modules and shipping in a real project · difficulty 1 · single

Under `module: "nodenext"`, how do you import `./util.ts` from an ES module (no extension rewriting)?

- A) `import { x } from "./util"`
- B) `import { x } from "./util.js"`
- C) `import { x } from "util"`
- D) `import x = require("./util")`

<details><summary>Answer</summary>

**B.** Specifiers name the emitted file; TS maps `.js` back to `.ts`.

- Why not A: TS2835 under nodenext.
- Why not C: a bare package specifier.
- Why not D: not allowed in ESM.
- Ref: [modules/06](../modules/06-modules-declarations-and-tsconfig.md#3-module-resolution-nodenext-vs-bundler), https://www.typescriptlang.org/docs/handbook/modules/reference.html

</details>

### Q-TSC-M-032 · Modules and shipping in a real project · difficulty 2 · single

After upgrading to TypeScript 6.0/7.0, `process` is "Cannot find name". Why?

- A) `@types/node` was removed from npm
- B) `types` now defaults to `[]`
- C) `lib` no longer includes Node
- D) `strict` hides globals

<details><summary>Answer</summary>

**B.** Add `"types": ["node"]`.

- Why not C: Node types never came from `lib`.
- Why not A: `@types/node` is still published and installed; TS 6+ stops auto-including it.
- Why not D: `strict` does not hide globals; the missing global comes from the `types` default.
- Ref: [modules/01](../modules/01-toolchain-and-compiler-model.md#4-defaults-and-removals-ts-5x--60--70), https://devblogs.microsoft.com/typescript/announcing-typescript-6-0/

</details>

### Q-TSC-M-033 · Modules and shipping in a real project · difficulty 2 · single

`import { User } from "./user.js"` where `User` is an interface, with `verbatimModuleSyntax`. Result?

- A) Elided silently
- B) Error TS1484: use a type-only import
- C) Runtime import of `User`
- D) Converted to `import type` automatically

<details><summary>Answer</summary>

**B.**

- Why not A: elision is what `verbatimModuleSyntax` removes.
- Why not C: a runtime import would fail under Node, and `verbatimModuleSyntax` rejects it earlier with TS1484.
- Why not D: `verbatimModuleSyntax` never rewrites imports based on type analysis; the annotation must be explicit.
- Ref: [modules/06](../modules/06-modules-declarations-and-tsconfig.md#4-import-elision-and-verbatimmodulesyntax), https://www.typescriptlang.org/tsconfig#verbatimModuleSyntax

</details>

### Q-TSC-M-034 · Modules and shipping in a real project · difficulty 2 · multi

Which are hard errors in TypeScript 7.0? (Select all.)

- A) `"baseUrl": "."`
- B) `"moduleResolution": "node"`
- C) `"module": "nodenext"`
- D) `"target": "es5"`

<details><summary>Answer</summary>

**A, B, D.** Deprecated in 6.0, removed in 7.0 (TS5102/TS5108).

- Why not C: the recommended setting for Node.
- Ref: [modules/01](../modules/01-toolchain-and-compiler-model.md#42-removed-in-70-deprecated-in-60), https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/

</details>

### Q-TSC-M-035 · Modules and shipping in a real project · difficulty 3 · scenario

A Vite app adds `import "./global.css"` and TS 7 reports TS2882. Best fix?

- A) Disable `strict`
- B) Add `declare module "*.css";` in an included `.d.ts`
- C) Use `// @ts-ignore`
- D) Switch to `moduleResolution: "node"`

<details><summary>Answer</summary>

**B.** `noUncheckedSideEffectImports` is on by default; an ambient pattern declaration satisfies it (Vite's `vite/client` types also provide such declarations when listed in `types`).

- Why not A: unrelated flag.
- Why not C: hides the signal per import.
- Why not D: removed in 7.0.
- Ref: [modules/06](../modules/06-modules-declarations-and-tsconfig.md#52-ambient-modules-for-non-code-assets), https://www.typescriptlang.org/tsconfig#noUncheckedSideEffectImports

</details>

---

### Q-TSC-M-036 · Modeling states with unions and type guards · difficulty 2 · single

In a `switch` over a discriminated union `state.status`, how do you make the compiler flag a newly added union member at the end of the switch?

- A) Add a `default` branch that throws `new Error("unreachable")`
- B) annotate a `const` with `never` in the final branch, for example `const _exhaustive: never = state`
- C) cast `state` to `any` after the switch
- D) add `// @ts-ignore` above the switch

<details><summary>Answer</summary>

**B.** The `never` annotation fails to compile if any union case remains unhandled, turning exhaustiveness into a checked invariant.

- Why not A: A runtime throw is valid Defensive programming but the compiler still allows the switch to fall through when a new case is added.
- Why not C: Casting to `any` explicitly disables the check rather than enforcing it.
- Why not D: `@ts-ignore` suppresses diagnostics instead of proving every state was handled.
- Ref: [modules/03-unions-narrowing-and-control-flow.md](../modules/03-unions-narrowing-and-control-flow.md#lesson-33-discriminated-unions--exhaustiveness-checking), https://www.typescriptlang.org/docs/handbook/2/narrowing.html

</details>

---

### Q-TSC-M-037 · Modeling states with unions and type guards · difficulty 2 · single

A function takes `value: string | number | null` and returns early with `if (!value) return 0;`. Why is this narrowing incomplete for a billing amount that can legitimately be `0`?

- A) `!value` is a syntax error on union types
- B) truthiness excludes every falsy value, including the valid numeric `0`, so the early return conflates absence with a legitimate zero
- C) TypeScript narrows `number` to `never` after the check
- D) `null` is not part of a union type

<details><summary>Answer</summary>

**B.** Truthiness checks test runtime value, not only nullishness; `0` should be tested with `value === null` when zero is meaningful.

- Why not A: Truthiness guards are valid on unions.
- Why not C: TypeScript does not narrow `0` to `never`; it narrows the control-flow type based on truthiness.
- Why not D: `null` can be a member of a union in strict mode.
- Ref: [modules/03-unions-narrowing-and-control-flow.md](../modules/03-unions-narrowing-and-control-flow.md#lesson-33-discriminated-unions--exhaustiveness-checking), https://www.typescriptlang.org/docs/handbook/2/narrowing.html

</details>

---

### Q-TSC-M-038 · Modeling states with unions and type guards · difficulty 2 · scenario

A `isNonEmptyString(value: unknown): value is string` guard returns `typeof value === "string" && value.length > 0`. What is required of that return expression?

- A) It only needs a return type annotation; the body can return anything
- B) the runtime check must be compatible with the asserted type and the caller must still treat the value consistently with the guard
- C) the predicate must throw for invalid input
- D) the predicate must be `async`

<details><summary>Answer</summary>

**B.** A user-defined type guard is a trust assertion: the implementation must actually test the runtime condition promised by the narrowed type.

- Why not A: The compiler trusts the annotation, so an incorrect predicate can produce unsound narrowing at call sites.
- Why not C: Throwing is not required; returning a boolean is the normal contract.
- Why not D: Type guards are synchronous type predicates, not promises.
- Ref: [modules/03-unions-narrowing-and-control-flow.md](../modules/03-unions-narrowing-and-control-flow.md#334-exhaustiveness-checking-with-never), https://www.typescriptlang.org/docs/handbook/2/narrowing.html

</details>

---

### Q-TSC-M-039 · Modeling states with unions and type guards · difficulty 1 · single

Why is a union member with an optional discriminant, such as `{ status?: "ok"; value: number }`, weaker for exhaustive narrowing than one with a required literal discriminant?

- A) Optional properties cannot be read in TypeScript
- B) `status` can also be `undefined`, so the union no longer partitions states cleanly at the discriminant
- C) TypeScript requires all discriminants to be numbers
- D) optional properties disable union types entirely

<details><summary>Answer</summary>

**B.** A missing discriminant allows an extra state with `status: undefined`; required literal discriminants make the state space explicit.

- Why not A: Optional properties are readable after narrowing.
- Why not C: String and number literal discriminants are both allowed.
- Why not D: Unions remain available; the problem is the unrepresented `undefined` branch.
- Ref: [modules/03-unions-narrowing-and-control-flow.md](../modules/03-unions-narrowing-and-control-flow.md#lesson-33-discriminated-unions--exhaustiveness-checking), https://www.typescriptlang.org/docs/handbook/2/narrowing.html

</details>

---

### Q-TSC-M-040 · Generics · difficulty 2 · single

Why is `function first<T>(items: readonly T[]): T | undefined` often better than declaring the parameter as `any[]`?

- A) It makes the function run faster at runtime
- B) it preserves the element type so callers receive `T | undefined` and the compiler can catch type errors
- C) `readonly T[]` prevents callers from passing arrays
- D) generics erase the need to check whether the array is empty

<details><summary>Answer</summary>

**B.** The generic parameter carries the element type from the argument into the return type without sacrificing the empty-array case.

- Why not A: Type annotations are erased and do not speed up JavaScript execution.
- Why not C: Readonly arrays accept ordinary arrays; the modifier only prevents mutation through that type.
- Why not D: The `| undefined` return still forces callers to handle an empty array.
- Ref: [modules/07-generics-and-inference.md](../modules/07-generics-and-inference.md#how-inference-works), https://www.typescriptlang.org/docs/handbook/2/generics.html

</details>

---

### Q-TSC-M-041 · Generics · difficulty 2 · single

For a function `function get<T, K extends keyof T>(obj: T, key: K)`, what does `K extends keyof T` enforce?

- A) `key` must be a string literal at compile time only
- B) `key` must be one of the property names of `T`, and the result can be typed as `T[K]`
- C) `T` must be a class declaration
- D) `keyof T` converts every property value to `string`

<details><summary>Answer</summary>

**B.** Constraining the key parameter to `keyof T` links the key expression to the object type and gives precise indexed-access return typing.

- Why not A: Numeric and symbol keys are also possible; the constraint is about keys of `T`, not just string literals.
- Why not C: `T` can be any object-like type, including interfaces and type literals.
- Why not D: `keyof T` is a union of property keys, not a conversion of values.
- Ref: [modules/07-generics-and-inference.md](../modules/07-generics-and-inference.md#how-inference-works), https://www.typescriptlang.org/docs/handbook/2/generics.html

</details>

---

### Q-TSC-M-042 · Generics · difficulty 3 · single

On an interface `interface Producer<out T> { produce(): T }`, what does the `out` variance annotation communicate?

- A) `T` is only used in input parameter positions
- B) `T` is used only in output positions, so the interface can be covariant in `T`
- C) `T` must be a primitive type
- D) `T` is inferred as `never` when omitted

<details><summary>Answer</summary>

**B.** `out` marks a type parameter as covariant usage; TypeScript checks the declaration against the annotation and rejects invalid input-position uses.

- Why not A: `out` means output/covariant usage; input positions are contravariant and would require a different design.
- Why not C: The variance annotation is independent of whether the argument is primitive or object-like.
- Why not D: Omitted type arguments follow normal inference or default rules, not automatic `never`.
- Ref: [modules/07-generics-and-inference.md](../modules/07-generics-and-inference.md#variance-and-variance-annotations), https://www.typescriptlang.org/docs/handbook/2/generics.html

</details>

---

### Q-TSC-M-043 · Utility types and type operators · difficulty 1 · single

What is the difference between `Pick<User, "id" | "email">` and `Omit<User, "password">` for a user interface?

- A) `Pick` selects the listed keys, while `Omit` removes the listed keys from all remaining properties
- B) `Pick` removes keys and `Omit` selects keys
- C) both produce `any`
- D) `Omit` is only available for arrays

<details><summary>Answer</summary>

**A.** `Pick` keeps the named keys and `Omit` excludes them, each preserving the underlying property types.

- Why not B: The names describe the operations: Pick selects and Omit removes.
- Why not C: Both produce concrete object types derived from the input.
- Why not D: Both utility types operate on object types, not only arrays.
- Ref: [modules/08-type-derivation-and-template-literals.md](../modules/08-type-derivation-and-template-literals.md#the-type-operators-precisely), https://www.typescriptlang.org/docs/handbook/utility-types.html

</details>

---

### Q-TSC-M-044 · Utility types and type operators · difficulty 2 · single

What type does `Awaited<Promise<Promise<number>>>` resolve to in modern TypeScript?

- A) `Promise<number>`
- B) `number`
- C) `unknown`
- D) `never`

<details><summary>Answer</summary>

**B.** `Awaited` recursively unwraps nested promise-like values until the non-thenable type remains.

- Why not A: Awaited unwraps the outer and nested promise wrappers, not just the first layer.
- Why not C: `unknown` would discard the known numeric payload.
- Why not D: `never` would imply no possible value, which is not the case.
- Ref: [modules/08-type-derivation-and-template-literals.md](../modules/08-type-derivation-and-template-literals.md#the-type-operators-precisely), https://www.typescriptlang.org/docs/handbook/utility-types.html

</details>

---

### Q-TSC-M-045 · Utility types and type operators · difficulty 2 · single

What is the result of `Extract<"a" | "b" | 1, string>`?

- A) `"a" | "b"`
- B) `1`
- C) `string | number`
- D) `never`

<details><summary>Answer</summary>

**A.** `Extract<T, U>` keeps the union members assignable to `U`; the string literals survive and the numeric literal is removed.

- Why not B: The numeric member is not assignable to `string` and is filtered out.
- Why not C: The result is a subset of the input union, not a widening to primitive types.
- Why not D: Two members match, so the result is non-empty.
- Ref: [modules/08-type-derivation-and-template-literals.md](../modules/08-type-derivation-and-template-literals.md#the-type-operators-precisely), https://www.typescriptlang.org/docs/handbook/utility-types.html

</details>

---

### Q-TSC-M-046 · Typed classes and decorators · difficulty 2 · single

What is the key runtime difference between a `private` TypeScript modifier and an ECMAScript `#private` field?

- A) `private` is a compile-time-only restriction and is still an ordinary JavaScript property at runtime, while `#private` enforces runtime privacy
- B) both are removed completely at runtime
- C) `#private` fields are public by default
- D) `private` fields cannot be used in constructors

<details><summary>Answer</summary>

**A.** TypeScript `private` is erased and can be reached through bracket access or serialization, whereas native private fields are enforced by the runtime.

- Why not B: Only the TypeScript modifier is erased; native private fields remain in emitted JavaScript.
- Why not C: Native `#private` fields are not accessible as ordinary public properties.
- Why not D: Constructors may initialize private fields normally.
- Ref: [modules/05-classes-mutability-and-ts-only-syntax.md](../modules/05-classes-mutability-and-ts-only-syntax.md#typescript-private-vs-ecmascript-private-hard-fields), https://www.typescriptlang.org/docs/handbook/2/classes.html

</details>

---

### Q-TSC-M-047 · Typed classes and decorators · difficulty 2 · single

Why should a subclass method that overrides a base method use the `override` modifier?

- A) It makes the method private
- B) it asks the compiler to verify that a matching base member exists, catching accidental overrides after a base rename
- C) it prevents the base constructor from running
- D) it forces dynamic dispatch at runtime

<details><summary>Answer</summary>

**B.** `override` turns a silent rename bug into a compile-time error and documents the subclass contract.

- Why not A: `override` controls checking and documentation, not visibility.
- Why not C: The base constructor call is governed by `super()`, not the `override` keyword.
- Why not D: Method dispatch is already dynamic; `override` is a type-checking aid.
- Ref: [modules/05-classes-mutability-and-ts-only-syntax.md](../modules/05-classes-mutability-and-ts-only-syntax.md#extends-super-implements-and-override), https://www.typescriptlang.org/docs/handbook/2/classes.html

</details>

---

### Q-TSC-M-048 · Typed classes and decorators · difficulty 1 · single

What restriction applies to an `abstract` class in TypeScript?

- A) It cannot have any methods
- B) it cannot be instantiated directly and may declare abstract members that subclasses must implement
- C) it must be exported as a namespace
- D) it cannot be extended

<details><summary>Answer</summary>

**B.** Abstract classes define shared behavior and an incomplete contract; concrete subclasses are required to supply abstract members.

- Why not A: Abstract classes can contain concrete methods and fields.
- Why not C: Namespaces are unrelated to class abstractness.
- Why not D: Abstract classes are designed to be extended.
- Ref: [modules/05-classes-mutability-and-ts-only-syntax.md](../modules/05-classes-mutability-and-ts-only-syntax.md#extends-super-implements-and-override), https://www.typescriptlang.org/docs/handbook/2/classes.html

</details>

---

### Q-TSC-M-049 · Typed classes and decorators · difficulty 3 · single

When multiple decorators are applied to the same class member, how are decorator expressions and invocations ordered?

- A) Expressions are evaluated top-to-bottom and decorator functions are invoked bottom-to-top
- B) Both evaluation and invocation run bottom-to-top
- C) Both run top-to-bottom
- D) decorators run only at runtime after the instance is garbage-collected

<details><summary>Answer</summary>

**A.** Decorator factory expressions are evaluated in source order, while the resulting decorator functions are applied from the closest decorator upward.

- Why not B: Evaluation of the expressions follows top-to-bottom source order.
- Why not C: Application is reversed, from the innermost decorator outward.
- Why not D: Decorators execute during class definition, not at garbage collection.
- Ref: [modules/10-type-safe-api-design-patterns.md](../modules/10-type-safe-api-design-patterns.md#lesson-106-typing-decorators), https://www.typescriptlang.org/docs/handbook/decorators.html#decorator-evaluation

</details>

---

### Q-TSC-M-050 · Async code, iterators and errors · difficulty 1 · single

What does `Promise.all([p1, p2])` do when `p1` rejects first?

- A) It waits for all promises and resolves with both outcomes
- B) the returned promise rejects with that first rejection reason (the other promises still continue running)
- C) it retries `p1` automatically
- D) it converts rejections into `undefined`

<details><summary>Answer</summary>

**B.** `Promise.all` is fail-fast on the aggregate promise; it does not cancel already-started operations.

- Why not A: That is closer to `Promise.allSettled`, which returns status entries for every input.
- Why not C: `Promise.all` performs no retry logic.
- Why not D: Rejections are not converted to `undefined`.
- Ref: [modules/02-essential-types-and-functions.md](../modules/02-essential-types-and-functions.md#232-concurrent-promises-promiseall-and-promiseallsettled), https://www.typescriptlang.org/docs/handbook/2/functions.html

</details>

---

### Q-TSC-M-051 · Async code, iterators and errors · difficulty 1 · single

Which result shape does `Promise.allSettled` produce for a rejected input promise?

- A) It throws synchronously before returning an array
- B) an entry `{ status: "rejected", reason: Error }`
- C) `undefined`
- D) `{ status: "fulfilled", value: null }`

<details><summary>Answer</summary>

**B.** `allSettled` resolves with one discriminated result per input, preserving whether each input fulfilled or rejected.

- Why not A: `allSettled` does not reject just because individual inputs reject.
- Why not C: Each input produces a descriptive result object.
- Why not D: A rejected input is marked `rejected` with its reason, not turned into a fulfilled null.
- Ref: [modules/02-essential-types-and-functions.md](../modules/02-essential-types-and-functions.md#232-concurrent-promises-promiseall-and-promiseallsettled), https://www.typescriptlang.org/docs/handbook/2/functions.html

</details>

---

### Q-TSC-M-052 · Async code, iterators and errors · difficulty 2 · scenario

A repository exposes `async *items()` that awaits a page before yielding each record. Which consumer coroutine naturally processes every item with backpressure-friendly `await` semantics?

- A) `for await (const item of repo.items()) { ... }`
- B) `Array.from(repo.items())` without awaiting
- C) `repo.items().map(JSON.stringify)`
- D) `for (const item of repo.items())` with no async handling

<details><summary>Answer</summary>

**A.** `for await...of` consumes an async iterator sequentially, awaiting each `next()` result before entering the loop body.

- Why not B: `Array.from` does not consume async iterables; it treats the async iterable as a non-iterable array-like value and returns `[]`.
- Why not C: AsyncIterable does not expose an array `map` method.
- Why not D: A plain `for...of` does not await async iterator results.
- Ref: [modules/02-essential-types-and-functions.md](../modules/02-essential-types-and-functions.md#lesson-24-typing-iteration-and-generators), https://www.typescriptlang.org/docs/handbook/2/functions.html

</details>

---

### Q-TSC-M-053 · Async code, iterators and errors · difficulty 2 · single

With `useUnknownInCatchVariables` enabled, what type does the caught binding `e` have in `catch (e) { ... }`?

- A) `Error`
- B) `unknown`
- C) `any`
- D) `never`

<details><summary>Answer</summary>

**B.** Unknown is safer because JavaScript can throw any value, not only `Error` instances; callers must narrow before using properties.

- Why not A: Not every thrown value is an `Error` instance, so assuming `Error` would be unsound.
- Why not C: The flag exists specifically to avoid the unsafe `any` default.
- Why not D: A catch block is reachable and `never` would make the value unusable.
- Ref: [modules/03-unions-narrowing-and-control-flow.md](../modules/03-unions-narrowing-and-control-flow.md#324-the-unknown-type-in-catch-clauses), https://www.typescriptlang.org/docs/handbook/2/narrowing.html

</details>

---

### Q-TSC-M-054 · Resources, external data and the DOM · difficulty 2 · single

What does a `using` declaration do when a timeout resource implements `Symbol.dispose`?

- A) It schedules disposal with `setTimeout` after the function returns
- B) it registers the resource for deterministic disposal when the enclosing lexical scope exits
- C) it disposes the resource at garbage-collection time only
- D) it makes the resource immutable

<details><summary>Answer</summary>

**B.** `using` is explicit resource management: disposal is tied to lexical scope exit, not garbage collection or a timer.

- Why not A: Disposal is synchronous at scope exit, not scheduled later.
- Why not C: The point of `using` is to avoid relying on GC finalization timing.
- Why not D: `using` controls lifetime, not property mutability.
- Ref: [modules/10-type-safe-api-design-patterns.md](../modules/10-type-safe-api-design-patterns.md#lesson-105-typing-explicit-resource-management), https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-2.html#using-declarations-and-explicit-resource-management

</details>

---

### Q-TSC-M-055 · Resources, external data and the DOM · difficulty 2 · scenario

When an external `JSON.parse` result is stored as `unknown`, what must a caller do before reading `result.user.name`?

- A) cast directly to `any` and hope the field exists
- B) narrow or validate the value at runtime so TypeScript can prove the property exists
- C) disable strict mode for the file
- D) wrap every access in `console.log`

<details><summary>Answer</summary>

**B.** `unknown` forces a runtime check or schema validation before property access; that check narrows the value and protects against malformed external data.

- Why not A: Casting to `any` discards the safety boundary without checking the runtime shape.
- Why not C: Disabling strict mode weakens the guard rather than validating the value.
- Why not D: Logging does not prove or narrow the value type.
- Ref: [modules/11-runtime-boundaries-validation.md](../modules/11-runtime-boundaries-validation.md#1-the-boundary-problem-stated-precisely), https://zod.dev

</details>

---

### Q-TSC-M-056 · Resources, external data and the DOM · difficulty 1 · single

Why is `unknown` generally preferred over `any` for a function parameter that receives an untrusted callback payload?

- A) `unknown` can be assigned to any property without narrowing
- B) `unknown` requires narrowing before use, while `any` silently disables type checking across operations
- C) `any` is not valid in TypeScript 7
- D) `unknown` is a runtime wrapper class

<details><summary>Answer</summary>

**B.** `unknown` preserves type safety at the boundary; `any` propagates unchecked assumptions into the rest of the program.

- Why not A: `unknown` specifically disallows property access before narrowing.
- Why not C: `any` remains a TypeScript type, though it should be used deliberately.
- Why not D: `unknown` is a compile-time type, erased at runtime.
- Ref: [modules/11-runtime-boundaries-validation.md](../modules/11-runtime-boundaries-validation.md#1-the-boundary-problem-stated-precisely), https://www.typescriptlang.org/docs/handbook/2/narrowing.html

</details>

---

### Q-TSC-M-057 · Modules and shipping in a real project · difficulty 2 · single

What does `verbatimModuleSyntax: true` require when importing a symbol used only as a type?

- A) Use `import type { Foo } from "./foo.ts"` so the import is explicitly erased
- B) Use a namespace import for every type
- C) Convert the type to an `any` annotation
- D) Disable module resolution entirely

<details><summary>Answer</summary>

**A.** The option preserves import/export syntax exactly unless it is marked type-only, so type-only imports must say `import type`.

- Why not B: Namespace imports can still be marked type-only, but they are not required for all types.
- Why not C: `any` does not satisfy the module-syntax rule.
- Why not D: Module resolution still runs; the flag changes import emission semantics.
- Ref: [modules/06-modules-declarations-and-tsconfig.md](../modules/06-modules-declarations-and-tsconfig.md#4-import-elision-and-verbatimmodulesyntax), https://www.typescriptlang.org/docs/handbook/modules/reference.html

</details>

---

### Q-TSC-M-058 · Modules and shipping in a real project · difficulty 2 · single

Under `moduleResolution: "nodenext"` in an ESM package, which import specifier is normally required for a local TypeScript file?

- A) a bare package name without a file extension
- B) the emitted relative path with an explicit `.js` extension, for example `./util.js`
- C) the source path with no extension, because TypeScript rewrites it automatically
- D) an absolute `/src/util.ts` path

<details><summary>Answer</summary>

**B.** NodeNext follows Node ESM resolution, where relative specifiers include the emitted file extension; TypeScript maps `./util.js` back to `./util.ts` during type checking.

- Why not A: A bare specifier resolves a package, not a local file.
- Why not C: NodeNext does not silently append extensions for relative ESM imports.
- Why not D: Absolute source paths are not portable package specifiers.
- Ref: [modules/06-modules-declarations-and-tsconfig.md](../modules/06-modules-declarations-and-tsconfig.md#3-module-resolution-nodenext-vs-bundler), https://www.typescriptlang.org/docs/handbook/modules/reference.html

</details>

---

### Q-TSC-M-059 · Modules and shipping in a real project · difficulty 2 · single

What is the main benefit of enabling `isolatedDeclarations` in a library project?

- A) It minifies runtime JavaScript automatically
- B) it requires exported declarations to have explicit, self-contained types so declaration emit can be done file-by-file in parallel
- C) it removes all `import` statements from the output
- D) it forces every module to be CommonJS

<details><summary>Answer</summary>

**B.** Explicit annotations make each file's `.d.ts` derivable without whole-program inference, enabling faster parallel declaration builds.

- Why not A: `isolatedDeclarations` is a type-system/emission constraint, not a minifier.
- Why not C: Imports remain part of the module graph.
- Why not D: The option is independent of module format.
- Ref: [modules/13-library-authoring-performance-and-type-tests.md](../modules/13-library-authoring-performance-and-type-tests.md#12-isolateddeclarations), https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-5.html#isolated-declarations

</details>

---

### Q-TSC-M-060 · Modules and shipping in a real project · difficulty 1 · single

What is the correct way to declare that a JSON module is imported through a bundler feature rather than emitted as JavaScript?

- A) add an ambient module declaration such as `declare module "*.json" { const value: unknown; export default value }`
- B) import it with `require()` inside an ES module only
- C) change every type to `any`
- D) delete the `package.json` `type` field

<details><summary>Answer</summary>

**A.** Ambient module declarations describe non-code assets to the type checker while leaving the actual loading behavior to the bundler.

- Why not B: `require()` does not describe the asset type to TypeScript in an ESM-only project.
- Why not C: Using `any` removes checking instead of typing the asset.
- Why not D: Package type metadata controls module format, not asset typing.
- Ref: [modules/06-modules-declarations-and-tsconfig.md](../modules/06-modules-declarations-and-tsconfig.md#52-ambient-modules-for-non-code-assets), https://www.typescriptlang.org/docs/handbook/modules/reference.html

</details>

---

## Advanced

### Q-TSC-S-001 · How the type system works · difficulty 2 · single

Why does `const p: Point = { x: 1, y: 2, z: 3 }` fail while `const q = { x: 1, y: 2, z: 3 }; const p: Point = q;` compiles?

- A) `q` is widened to `any`
- B) Excess-property checks apply only to fresh object literals
- C) Variables are compared nominally
- D) `z` is removed from `q` at runtime

<details><summary>Answer</summary>

**B.** Freshness is lost once the literal is stored; width subtyping then allows extra properties.

- Why not A: `q` has a precise type.
- Why not C: TypeScript is structural.
- Why not D: no runtime change.
- Ref: [modules/04](../modules/04-objects-assignability-and-weird-parts.md#assignability-formally), https://www.typescriptlang.org/docs/handbook/2/objects.html#excess-property-checks

</details>

### Q-TSC-S-002 · How the type system works · difficulty 3 · single

With `strictFunctionTypes`, which assignment still compiles even though it is unsound?

- A) `const h: { handle: (a: Animal) => void } = { handle: (d: Dog) => {} }`
- B) `const h: { handle(a: Animal): void } = { handle: (d: Dog) => {} }`
- C) `const f: (a: Animal) => void = (d: Dog) => {}`
- D) None of them

<details><summary>Answer</summary>

**B.** Method-shorthand parameters are compared bivariantly.

- Why not A, C: function-typed properties and function types are checked contravariantly and reject `Dog`.
- Why not D: B still compiles because method-shorthand parameters are bivariant.
- Ref: [modules/04](../modules/04-objects-assignability-and-weird-parts.md#assignability-formally), https://www.typescriptlang.org/tsconfig#strictFunctionTypes

</details>

### Q-TSC-S-003 · How the type system works · difficulty 2 · single

Why does `Object.keys(obj)` return `string[]` instead of `(keyof T)[]`?

- A) A bug kept for compatibility
- B) Values may have more keys than their static type (width subtyping), so `(keyof T)[]` would be unsound
- C) `keyof` cannot be computed for objects
- D) Symbol keys

<details><summary>Answer</summary>

**B.**

- Why not D: `Object.keys` excludes symbols anyway; that is not the reason.
- Why not A: this is a deliberate soundness trade-off, not a bug kept for compatibility.
- Why not C: `keyof` is computed for objects and powers the utility types in this bank.
- Ref: [modules/04](../modules/04-objects-assignability-and-weird-parts.md#objectkeys--objectentries-return-string), https://www.typescriptlang.org/docs/handbook/2/objects.html

</details>

### Q-TSC-S-004 · How the type system works · difficulty 2 · single

`type AB = { k: 1; a: string } & { k: 2; b: string }`. What is `AB`?

- A) `{ k: 1 | 2; a: string; b: string }`
- B) `{ k: never; a: string; b: string }`
- C) `never`
- D) A compile error

<details><summary>Answer</summary>

**C.** An intersection of object types whose shared literal-typed property is disjoint reduces to `never` (TS 3.9+).

- Why not B: the property-level `never` is reduced to the whole type.
- Why not A: intersecting disjoint literal property types never yields `1 | 2`; the whole type reduces to `never`.
- Why not D: the alias itself is valid; the error would only appear at use, not as a compile error on the alias.
- Ref: [modules/08](../modules/08-type-derivation-and-template-literals.md#the-type-operators-precisely), https://www.typescriptlang.org/docs/handbook/2/objects.html#intersection-types

</details>

### Q-TSC-S-005 · How the type system works · difficulty 3 · single

Which declaration triggers TS2636 (variance annotation contradicts usage)?

- A) `interface P<out T> { get(): T }`
- B) `interface C<in T> { accept: (v: T) => void }`
- C) `interface W<out T> { accept: (v: T) => void }`
- D) `interface M<out T> { accept(v: T): void }`

<details><summary>Answer</summary>

**C.** `T` is used contravariantly in a function-typed property but annotated `out`.

- Why not D: method parameters are bivariant, so the annotation is not contradicted (verified with tsc 7.1.2).
- Why not A: `out T` on a get-only producer matches its covariant usage.
- Why not B: `in T` on a consumer matches its contravariant usage.
- Ref: [modules/07](../modules/07-generics-and-inference.md#variance-and-variance-annotations), https://www.typescriptlang.org/docs/handbook/2/generics.html#variance-annotations

</details>

### Q-TSC-S-006 · Conditional and mapped types · difficulty 1 · single

`type ToArray<T> = T extends unknown ? T[] : never;` What is `ToArray<string | number>`?

- A) `(string | number)[]`
- B) `string[] | number[]`
- C) `never`
- D) `unknown[]`

<details><summary>Answer</summary>

**B.** Naked type parameter → distributive.

- Why not A: Naked type parameters distribute over union members individually, yielding `string[] | number[]` instead of an array of unions.
- Why not C: `T` matches `unknown`, so the true branch evaluates for each union member rather than resolving to `never`.
- Why not D: Distribution preserves the constituent member types rather than widening to `unknown[]`.
- Ref: [modules/09](../modules/09-conditional-mapped-and-recursive-types.md#formal-semantics-in-brief), https://www.typescriptlang.org/docs/handbook/2/conditional-types.html#distributive-conditional-types

</details>

### Q-TSC-S-007 · Conditional and mapped types · difficulty 2 · single

`type IsNever<T> = T extends never ? true : false;` What is `IsNever<never>`?

- A) `true`
- B) `false`
- C) `never`
- D) `boolean`

<details><summary>Answer</summary>

**C.** Distribution over the empty union yields `never`. Use `[T] extends [never]`.

- Why not A: Conditional types distribute over union components, and `never` is an empty union with zero components, producing `never`.
- Why not B: The false branch is never reached because an empty union does not evaluate any branches.
- Why not D: The evaluation produces `never` directly, not the `boolean` union `true | false`.
- Ref: [modules/09](../modules/09-conditional-mapped-and-recursive-types.md#the-behavior-of-never-in-conditional-types), https://www.typescriptlang.org/docs/handbook/2/conditional-types.html

</details>

### Q-TSC-S-008 · Conditional and mapped types · difficulty 2 · single

Which mapped type preserves `readonly` and `?` modifiers of `T` and maps tuples to tuples?

- A) `{ [K in keyof T]: F<T[K]> }`
- B) `{ [K in string]: F<K> }`
- C) `{ [K in "a" | "b"]: F<K> }` (an explicit key union)
- D) `Record<keyof T, F<unknown>>`

<details><summary>Answer</summary>

**A.** A homomorphic mapped type over `keyof T` copies modifiers and handles arrays/tuples.

- Why not C: a mapped type over a literal key union knows nothing about `T`'s modifiers.
- Why not D: `Record` is not homomorphic.
- Why not B: mapping over `string` is not homomorphic over `T` and does not preserve `readonly`, optionality, or tuple shapes.
- Ref: [modules/09](../modules/09-conditional-mapped-and-recursive-types.md#formal-semantics-in-brief), https://www.typescriptlang.org/docs/handbook/2/mapped-types.html

</details>

### Q-TSC-S-009 · Conditional and mapped types · difficulty 2 · single

Which expression removes all function-valued properties from `T`?

- A) `{ [K in keyof T]: T[K] extends Function ? never : T[K] }`
- B) `{ [K in keyof T as T[K] extends (...a: never[]) => unknown ? never : K]: T[K] }`
- C) `Omit<T, Function>`
- D) `Exclude<T, Function>`

<details><summary>Answer</summary>

**B.** Remapping a key to `never` drops it.

- Why not A: keeps the keys with type `never`.
- Why not C: `Omit` takes keys, not types.
- Why not D: filters union members, not properties.
- Ref: [modules/09](../modules/09-conditional-mapped-and-recursive-types.md#key-filtering-via-as-never), https://www.typescriptlang.org/docs/handbook/2/mapped-types.html

</details>

### Q-TSC-S-010 · Conditional and mapped types · difficulty 3 · single

`type F<T> = T extends [infer H extends number, ...unknown[]] ? H : never;` What is `F<["1", 2]>`?

- A) `1`
- B) `"1"`
- C) `never`
- D) `number`

<details><summary>Answer</summary>

**C.** The head `"1"` does not satisfy `extends number`, so the false branch is taken.

- Why not A: no conversion happens for tuple elements (only template literals parse with `infer N extends number`).
- Why not B: `infer H extends number` rejects the head `"1"`, so the false branch yields `never` rather than the literal.
- Why not D: `number` is only the constraint; `"1"` fails it and the result is `never`.
- Ref: [modules/09](../modules/09-conditional-mapped-and-recursive-types.md#lesson-92-pattern-matching-with-the-infer-keyword), https://www.typescriptlang.org/docs/handbook/2/conditional-types.html#inferring-within-conditional-types

</details>

### Q-TSC-S-011 · Type-level programming · difficulty 2 · single

In TypeScript 7.0, what is `HeadTail<"😀ab">` for ``type HeadTail<S> = S extends `${infer H}${infer T}` ? [H, T] : never``?

- A) `["\ud83d", "\ude00ab"]`
- B) `["😀", "ab"]`
- C) `never`
- D) `[string, string]`

<details><summary>Answer</summary>

**B.** 7.0 infers by code point. A was the ≤ 6.0 behaviour (exam delta: older material shows A).

- Why not A: Splitting into UTF-16 surrogate code units was the legacy behavior in TypeScript 6 and earlier.
- Why not C: The template literal pattern successfully matches any non-empty string.
- Why not D: TypeScript template literal inference preserves string literal types rather than widening to `[string, string]`.
- Ref: [modules/09](../modules/09-conditional-mapped-and-recursive-types.md#952-then-vs-now-template-literal-inference-by-code-point-ts-70), https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/

</details>

### Q-TSC-S-012 · Type-level programming · difficulty 2 · single

Which version is tail-recursive (evaluated as a loop with a 1000-iteration limit)?

- A) `type B<N, A extends unknown[] = []> = A["length"] extends N ? A : [...B<N, [...A, 0]>]`
- B) `type B<N, A extends unknown[] = []> = A["length"] extends N ? A : B<N, [...A, 0]>`
- C) Both
- D) Neither; TS has no tail-call handling

<details><summary>Answer</summary>

**B.** The recursive reference must be the whole branch. A wraps it in a spread and hits TS5114 (circular instantiation) at ~48 elements in 7.1.2.

- Why not A: Wrapping the recursive call in an outer tuple spread prevents tail-call elimination in the type checker.
- Why not C: Only the direct tail-position call in B qualifies for tail-recursion optimization.
- Why not D: TypeScript 4.5+ natively detects and optimizes tail-recursive conditional types up to 1000 iterations.
- Ref: [modules/13](../modules/13-library-authoring-performance-and-type-tests.md#42-recursion-limits), https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-5.html

</details>

### Q-TSC-S-013 · Type-level programming · difficulty 3 · scenario

``type D = "0"|…|"9"; type Five = `${D}${D}${D}${D}${D}`;`` reports TS2590. Why?

- A) Template literals cannot contain unions
- B) The cross product (100,000 members) exceeds the union size limit
- C) Recursion depth
- D) `D` must be a `number`

<details><summary>Answer</summary>

**B.** Measured in 7.1.2: 50,000 members compile, 100,000 fail with "too complex to represent".

- Why not A: Template literal types fully support unions within replacement interpolations.
- Why not C: The failure is due to union size combinatorics rather than recursive type evaluation depth.
- Why not D: Template literal interpolation converts string and number literals identically.
- Ref: [modules/08](../modules/08-type-derivation-and-template-literals.md#cartesian-product--permutations-of-template-literal-unions), https://www.typescriptlang.org/docs/handbook/2/template-literal-types.html

</details>

### Q-TSC-S-014 · Type-level programming · difficulty 2 · single

What does `` `${infer N extends number}` `` do when matched against `"42"`?

- A) Fails to match
- B) Infers `N = 42` (a numeric literal)
- C) Infers `N = number`
- D) Infers `N = "42"`

<details><summary>Answer</summary>

**B.** Constrained `infer` in a template literal parses the text into the literal type.

- Why not A: The constraint `extends number` matches any numeric string pattern and parses it.
- Why not C: Constrained `infer` resolves to the narrowest literal type matching the string text rather than widening to `number`.
- Why not D: The `extends number` clause parses the matched characters into a numeric literal type `42` rather than preserving the string `"42"`.
- Ref: [modules/09](../modules/09-conditional-mapped-and-recursive-types.md#lesson-92-pattern-matching-with-the-infer-keyword), https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-8.html

</details>

### Q-TSC-S-015 · Type-level programming · difficulty 3 · ordering

Order the steps TypeScript performs to evaluate `C<A | B>` where `type C<T> = T extends X ? Y<T> : Z`:

- A) 4 → 2 → 3 → 1
- B) 2 → 4 → 1 → 3
- C) 4 → 3 → 2 → 1
- D) 2 → 4 → 3 → 1

<details><summary>Answer</summary>

**A.** Instantiation reveals a union in a distributive position, each member is evaluated, and results are unioned.

- Why not B: checking whether `T` is a naked parameter happens after instantiating `T`, not before.
- Why not C: the per-member checks must complete before their results are combined.
- Why not D: evaluation of `A` and `B` happens before the final union, not after it.
- Ref: [modules/09](../modules/09-conditional-mapped-and-recursive-types.md#formal-semantics-in-brief), https://www.typescriptlang.org/docs/handbook/2/conditional-types.html#distributive-conditional-types

</details>

### Q-TSC-S-016 · Designing types others will use · difficulty 2 · single

A function accepts `id: UserId` where `type UserId = string & { readonly __brand: "UserId" }`. How should callers obtain a `UserId`?

- A) `"abc" as UserId` anywhere
- B) Through a parser/smart constructor that validates and returns `UserId`
- C) `new UserId("abc")`
- D) It is impossible

<details><summary>Answer</summary>

**B.** Brands are only meaningful if one audited function creates them.

- Why not A: compiles but defeats the purpose.
- Why not C: a type alias has no constructor.
- Why not D: branded types remain obtainable through a parser or smart constructor; only unchecked construction is discouraged.
- Ref: [modules/10](../modules/10-type-safe-api-design-patterns.md#1014-smart-constructors--validation-boundaries), [modules/11](../modules/11-runtime-boundaries-validation.md#53-branded-outputs), https://www.typescriptlang.org/docs/handbook/2/narrowing.html#using-type-predicates

</details>

### Q-TSC-S-017 · Designing types others will use · difficulty 2 · single

What does a `const` type parameter (`<const T>`) change for callers?

- A) `T` must be a constant
- B) Arguments are inferred as if written with `as const` (literal, readonly tuple types)
- C) The function cannot mutate its argument at runtime
- D) Explicit type arguments are forbidden

<details><summary>Answer</summary>

**B.**

- Why not C: no runtime effect.
- Why not A: a `const` type parameter does not require a runtime constant, it changes call-site inference.
- Why not D: explicit type arguments are still allowed; the annotation only affects inferred arguments.
- Ref: [modules/07](../modules/07-generics-and-inference.md#734-literal-inference--const-type-parameters-), https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-0.html#const-type-parameters

</details>

### Q-TSC-S-018 · Designing types others will use · difficulty 3 · scenario

A UI library wants users to add their own theme tokens with autocompletion. Which API shape allows that?

- A) `export type Tokens = { primary: string }`; users redeclare it
- B) `export interface Tokens {}`; users augment it with `declare module "lib" { interface Tokens { … } }`
- C) `export const tokens = {} as any`
- D) A generic parameter on every component

<details><summary>Answer</summary>

**B.** Interfaces merge; type aliases do not (duplicate identifier).

- Why not D: works but burdens every call site.
- Why not A: a `type` alias cannot be merged, so consumers cannot add tokens through it.
- Why not C: `any` erases autocomplete and checking for every token.
- Ref: [modules/06](../modules/06-modules-declarations-and-tsconfig.md#62-module-augmentation), https://www.typescriptlang.org/docs/handbook/declaration-merging.html#module-augmentation

</details>

### Q-TSC-S-019 · Designing types others will use · difficulty 2 · single

How do you type a polymorphic React component whose props depend on an `as` prop?

- A) `props: any`
- B) `<E extends ElementType = "span">(p: { as?: E } & Omit<ComponentProps<E>, "as">)`
- C) Overloads for every HTML tag
- D) `React.FC<HTMLAttributes<HTMLElement>>`

<details><summary>Answer</summary>

**B.** `E` is inferred from `as`; `ComponentProps<E>` supplies the matching attributes.

- Why not D: accepts attributes of no particular element.
- Why not A: `any` discards all element attribute checking and completion.
- Why not C: per-tag overloads duplicate declarations and drift as tags are added.
- Ref: [modules/12](../modules/12-typing-ui-frameworks.md#26-polymorphic-components-as-prop), https://react.dev/reference/react

</details>

### Q-TSC-S-020 · Designing types others will use · difficulty 3 · single

In React 19 types, why does `<div ref={(el) => (node = el)} />` fail to compile?

- A) Refs must be objects
- B) A ref callback may return a cleanup function, so returning the assigned element is a type error
- C) `node` is `const`
- D) `el` is `never`

<details><summary>Answer</summary>

**B.** React 19 types the callback return as `void | (() => void)`.

- Why not A: React 19 continues to support ref callbacks in addition to object refs created by `useRef`.
- Why not C: The error arises from the callback's return expression, not the mutability modifier of the variable.
- Why not D: `el` is properly typed as `HTMLDivElement | null`.
- Ref: [modules/12](../modules/12-typing-ui-frameworks.md#33-ref-callbacks-may-return-a-cleanup), https://react.dev/reference/react-dom/components/common#ref-callback

</details>

### Q-TSC-S-021 · Authoring and shipping typed libraries · difficulty 2 · single

Why should `"types"` be the first key in an `exports` condition object?

- A) JSON requires it
- B) Conditions match in order; a preceding `import`/`default` is chosen first and TS falls back to looking next to the JS file
- C) Node reads only the first key
- D) npm rejects the package otherwise

<details><summary>Answer</summary>

**B.** publint flags it; attw reports `FallbackCondition` when declarations are not adjacent.

- Why not A: JSON objects have arbitrary key ordering, but export resolution algorithms process keys sequentially.
- Why not C: Node.js evaluates conditions against the current runtime environment rather than stopping at the first key.
- Why not D: npm accepts valid package.json manifests regardless of condition order, though type checkers will fail to resolve types correctly.
- Ref: [modules/13](../modules/13-library-authoring-performance-and-type-tests.md#21-the-minimal-correct-esm-only-package), https://www.typescriptlang.org/docs/handbook/modules/reference.html#packagejson-exports

</details>

### Q-TSC-S-022 · Authoring and shipping typed libraries · difficulty 2 · single

What does `isolatedDeclarations` require?

- A) No imports between files
- B) Exported declarations must have types that can be emitted without inference (explicit return types, etc.)
- C) One declaration per file
- D) `declaration: false`

<details><summary>Answer</summary>

**B.** It enables per-file declaration emit; violations are TS9007–TS9013-family errors (TS9013 in the track's fixture).

- Why not A: `isolatedDeclarations` permits standard module imports between files.
- Why not C: Multiple public and private declarations may coexist in a single source file.
- Why not D: `isolatedDeclarations` requires declaration generation (`declaration: true`) to be enabled.
- Ref: [modules/13](../modules/13-library-authoring-performance-and-type-tests.md#12-isolateddeclarations), https://www.typescriptlang.org/tsconfig#isolatedDeclarations

</details>

### Q-TSC-S-023 · Authoring and shipping typed libraries · difficulty 3 · scenario

A dual package points both `import` and `require` at `dist/index.d.ts` (ESM). CJS consumers see wrong default-import types. What does attw call this, and the fix?

- A) "NoResolution"; add `main`
- B) "Masquerading as ESM"; ship `index.d.cts` for the `require` branch
- C) "Untyped"; add `typesVersions`
- D) Nothing; it is correct

<details><summary>Answer</summary>

**B.** A `.d.ts` is interpreted in one module format; each format needs its own declarations (or ship ESM only).

- Why not A: `NoResolution` indicates a missing entry point, whereas here resolution succeeds with the incorrect module format.
- Why not C: `typesVersions` was a legacy redirection mechanism superseded by modern package export conditions.
- Why not D: Pointing CJS `require` at ESM declaration files causes default export mismatch errors in consuming projects.
- Ref: [modules/13](../modules/13-library-authoring-performance-and-type-tests.md#22-dual-esmcjs-packages-and-masquerading), https://arethetypeswrong.github.io

</details>

### Q-TSC-S-024 · Authoring and shipping typed libraries · difficulty 2 · single

Exporting `const router = createRouter({ … })` without an annotation yields TS2883 (TS2742 before 7.0) ("inferred type cannot be named"). Fix?

- A) Add `skipLibCheck`
- B) Annotate the export with a public, importable type
- C) Disable `declaration`
- D) Use `export default`

<details><summary>Answer</summary>

**B.** The emitted `.d.ts` would need a path into another package's internals.

- Why not A: `skipLibCheck` skips checking declaration files of dependencies, but does not fix local declaration emission errors.
- Why not C: Disabling `declaration` prevents publishing library type definitions entirely rather than fixing the unnamed type.
- Why not D: Switching between named and default exports does not eliminate the requirement for public return type annotations.
- Ref: [modules/13](../modules/13-library-authoring-performance-and-type-tests.md#11-what-a-dts-file-is), https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/

</details>

### Q-TSC-S-025 · Authoring and shipping typed libraries · difficulty 2 · single

Why are `// @ts-expect-error` lines preferred over `// @ts-ignore` in type tests?

- A) They are faster
- B) They fail (TS2578) when the expected error disappears, so the negative test can fail
- C) They suppress all errors in the file
- D) They work in JavaScript only

<details><summary>Answer</summary>

**B.**

- Why not A: Both directives are handled during comment parsing and have negligible impact on compilation speed.
- Why not C: `@ts-expect-error` suppresses only the diagnostic on the immediate subsequent line.
- Why not D: `@ts-expect-error` works across both TypeScript and JavaScript files.
- Ref: [modules/13](../modules/13-library-authoring-performance-and-type-tests.md#31-ts-expect-error-as-a-negative-test), https://www.typescriptlang.org/docs/handbook/release-notes/typescript-3-9.html#-ts-expect-error-comments

</details>

### Q-TSC-S-026 · Performance and the native compiler · difficulty 1 · single

What is the main source of TypeScript 7's speed-up?

- A) A new type system with fewer features
- B) A native Go port with shared-memory parallel parsing and type checking
- C) Skipping type checking
- D) Incremental builds only

<details><summary>Answer</summary>

**B.** 7.7×–11.9× full-build speed-ups were reported at the default `--checkers 4`.

- Why not A: TypeScript 7 maintains type system backwards compatibility without dropping core features.
- Why not C: TypeScript 7 performs full type checking and semantic analysis.
- Why not D: The speedup applies to full clean builds as well as incremental compilation.
- Ref: [modules/01](../modules/01-toolchain-and-compiler-model.md#3-typescript-7-the-native-compiler), https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/

</details>

### Q-TSC-S-027 · Performance and the native compiler · difficulty 2 · single

What does `--checkers 8` change?

- A) Runs eight separate compilations of the project
- B) Splits type checking of the program across eight checker workers
- C) Enables eight extra strictness checks
- D) Builds eight project references in parallel

<details><summary>Answer</summary>

**B.**

- Why not D: that is `--builders`.
- Why not A: separate compilations would duplicate work instead of sharing one program across checkers.
- Why not C: `--checkers` controls parallelism, not strictness checks.
- Ref: [modules/01](../modules/01-toolchain-and-compiler-model.md#32-the-new-cli-knobs), https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/

</details>

### Q-TSC-S-028 · Performance and the native compiler · difficulty 2 · single

Your typescript-eslint setup breaks after moving to TS 7.0. Why?

- A) ESLint does not support TS syntax
- B) 7.0's `typescript` package has no classic compiler API; use the `@typescript/typescript6` bridge for API consumers
- C) The rules require `strict: false`
- D) 7.0 removed `.d.ts` files

<details><summary>Answer</summary>

**B.** Alias `typescript` to `npm:@typescript/typescript6@^6.0.2` and keep 7.0's `tsc` (e.g. via `@typescript/native`).

- Why not A: ESLint supports TypeScript syntax via TypeScript-ESTree parser integrations.
- Why not C: Strict compiler flags do not prevent typescript-eslint from running.
- Why not D: TypeScript 7 fully produces and consumes `.d.ts` declaration files.
- Ref: [modules/01](../modules/01-toolchain-and-compiler-model.md#5-no-classic-api-in-70-and-the-60-bridge), https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/

</details>

### Q-TSC-S-029 · Performance and the native compiler · difficulty 2 · multi

Which help diagnose slow type checking? (Select all.)

- A) `tsc --extendedDiagnostics`
- B) `tsc --generateTrace dir`
- C) `tsc --listFilesOnly`
- D) Replacing large object intersections with `interface … extends`

<details><summary>Answer</summary>

**A, B, D.** A and B measure; D is a known fix (interfaces are cached).

- Why not C: lists files, no timing.
- Ref: [modules/13](../modules/13-library-authoring-performance-and-type-tests.md#4-type-performance), https://www.typescriptlang.org/tsconfig#extendedDiagnostics

</details>

### Q-TSC-S-030 · Performance and the native compiler · difficulty 3 · scenario

After upgrading to 7.0, snapshot tests of generated `.d.ts` files fail although nothing changed semantically: `"b" | "a"` became `"a" | "b"`. Explanation?

- A) A 7.0 bug
- B) `stableTypeOrdering` (always on in 7.0) orders union members deterministically
- C) `strict` changed
- D) `rootDir` changed

<details><summary>Answer</summary>

**B.** Regenerate snapshots once; assert codes rather than message text.

- Why not A: Deterministic union ordering is an intentional compiler optimization, not a regression.
- Why not C: Strict flags enforce type safety checks without altering declaration serialization order.
- Why not D: `rootDir` configures project file hierarchies and has no effect on internal type sorting.
- Ref: [modules/01](../modules/01-toolchain-and-compiler-model.md#33-determinism-stabletypeordering), https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/

</details>

### Q-TSC-S-031 · Runtime validation and migration · difficulty 2 · single

Which is a parser in the sense of "parse, don't validate"?

- A) `isEmail(s: string): boolean`
- B) `parseEmail(s: string): Email | null` where `Email` is branded
- C) `s as Email`
- D) `assert(s.includes("@"))`

<details><summary>Answer</summary>

**B.** It returns a more precise type that records the evidence.

- Why not A: `isEmail` acts as a boolean predicate without refining or capturing domain guarantees in the type system.
- Why not C: `as Email` is an unchecked type assertion that bypasses validation entirely without examining data at runtime.
- Why not D: `assert` throws on invalid inputs without transforming the string into a refined branded type.
- Ref: [modules/11](../modules/11-runtime-boundaries-validation.md#11-parse-dont-validate), https://www.typescriptlang.org/docs/handbook/2/narrowing.html#using-type-predicates

</details>

### Q-TSC-S-032 · Runtime validation and migration · difficulty 2 · single

In Zod 4, what is the difference between `.default(v)` and `.prefault(v)` on `undefined` input?

- A) None
- B) `.default` returns `v` as output without parsing; `.prefault` parses `v` as input
- C) `.prefault` is deprecated
- D) `.default` throws

<details><summary>Answer</summary>

**B.** Exam delta: Zod 3's `.default` behaved like Zod 4's `.prefault`.

- Why not A: `.default` and `.prefault` differ fundamentally in whether the fallback value passes through schema transformations.
- Why not C: Both methods are active and supported in Zod 4.
- Why not D: `.default` succeeds and provides the fallback value when receiving `undefined`.
- Ref: [modules/11](../modules/11-runtime-boundaries-validation.md#21-default-vs-prefault-zod-4-semantics), https://zod.dev/v4/changelog

</details>

### Q-TSC-S-033 · Runtime validation and migration · difficulty 2 · ordering

Order a safe 5.x → 7.0 migration:

- A) 2 → 4 → 3 → 1
- B) 2 → 3 → 4 → 1
- C) 4 → 2 → 3 → 1
- D) 1 → 2 → 3 → 4

<details><summary>Answer</summary>

**B.** Upgrade to 6.0 and fix deprecations, make the new defaults explicit, move API consumers to the bridge, then switch CI to 7.0. (The numbered steps are 2, 3, 4, 1.)

- Why not A: switching API consumers to the bridge before making `types`/`rootDir` explicit leaves the shared config invalid for 7.0.
- Why not C: moving API consumers before upgrading to 6.0 skips the deprecation-fix stage.
- Why not D: switching CI to 7.0 first exposes every deprecation at once instead of staging the migration.
- Ref: [modules/13](../modules/13-library-authoring-performance-and-type-tests.md#62-typescript-5x--60--70), https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/

</details>

### Q-TSC-S-034 · Runtime validation and migration · difficulty 3 · scenario

A JS project type-checked with JSDoc uses `@enum` and Closure-style `function(string): number` types. What happens under TS 7.0?

- A) Nothing changes
- B) Those JSDoc forms are no longer understood; types degrade or new errors appear
- C) TS 7 refuses to check JS files
- D) They are converted automatically

<details><summary>Answer</summary>

**B.** 7.0 reworked JSDoc support; `@enum` is not special and Closure function syntax is unsupported.

- Why not A: TypeScript 7 rewrote the compiler frontend, deprecating legacy JSDoc type constructs.
- Why not C: TS 7 continues to support `checkJs` for type-checking standard JavaScript files.
- Why not D: Legacy JSDoc comments are not automatically transformed into modern TypeScript annotations.
- Ref: [modules/13](../modules/13-library-authoring-performance-and-type-tests.md#5-javascript-with-jsdoc-checkjs-in-ts-7), https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/

</details>

### Q-TSC-S-035 · Runtime validation and migration · difficulty 2 · single

Why must a React/Solid server function validate its arguments even when they are typed?

- A) Types are erased and the function is a public HTTP endpoint
- B) TypeScript cannot type async functions
- C) Serialization changes the types
- D) It does not need to

<details><summary>Answer</summary>

**A.**

- Why not B: TypeScript natively types asynchronous functions via `Promise<T>`.
- Why not C: Data serialization does not change the static compile-time type definitions.
- Why not D: Omitting server validation allows malicious clients to invoke endpoints with arbitrary payloads.
- Ref: [modules/11](../modules/11-runtime-boundaries-validation.md#54-server-functions-and-rpc), [modules/12](../modules/12-typing-ui-frameworks.md#38-server-function-arguments-a-type-level-serializability-constraint), https://react.dev/reference/rsc/server-functions

</details>

### Q-TSC-S-036 · Designing types others will use · difficulty 3 · single

A recursive utility type is defined as `type DotPath<T> = T extends Record<string, unknown> ? ... : never;`. When passed `interface Config { host: string; tls: { port: number } }`, what does `DotPath<Config>` evaluate to, and why?

- A) `"host" | "tls" | "tls.port"`, because interfaces and object type aliases have identical assignability to `Record<string, unknown>`.
- B) `never`, because `interface` declarations are open to declaration merging and lack an implicit string index signature, so `Config extends Record<string, unknown>` is `false`.
- C) `string`, because TypeScript widens recursive template literal types when checking interfaces.
- D) Compile error `TS2589`, because `Config` is cyclic.

<details><summary>Answer</summary>

**B.** Interfaces do not receive an implicit index signature because another declaration could merge incompatible members later. Constraining `DotPath<T>` with `T extends object` (excluding built-in leaves such as `Date`, `RegExp`, `Map`, `Set`, functions, and arrays) works for both `interface` and `type` definitions.

- Why not A: Only closed `type` aliases satisfy `Record<string, unknown>` implicitly; `interface` types do not.
- Why not C: TypeScript does not widen a failing conditional type branch to `string`; it takes the false branch (`never`).
- Why not D: `Config` has finite depth 2 and is not cyclic.
- Why not D: `Config` is not cyclic, so TS2589 is unrelated; the constraint itself is false.
- Ref: [modules/14](../modules/14-strict-fp-library-es2024-vs-es6.md#6-reference-defect-audit-five-bugs-caught-and-fixed-by-verification), [modules/04](../modules/04-objects-assignability-and-weird-parts.md#411-interface-vs-type), https://www.typescriptlang.org/docs/handbook/2/conditional-types.html

</details>

### Q-TSC-S-037 · Designing types others will use · difficulty 2 · single

Under `"isolatedDeclarations": true` and `"declaration": true`, an internal library exports `export const lodash = Object.freeze({ ...underscore, flatten: Arr.flatten });` without a type annotation. What happens during `tsc` checking?

- A) Succeeds, because `Object.freeze` provides a contextual type.
- B) Fails with `TS9010`/`TS9013`, requiring an explicit type annotation on `lodash` (and `Omit<UnderscoreFacade, 'flatten'>` when extending `UnderscoreFacade` with an incompatible `flatten` signature).
- C) Succeeds only when `erasableSyntaxOnly` is disabled.
- D) Emits `any` silently in the `.d.ts` output.

<details><summary>Answer</summary>

**B.** Isolated declarations forbid expression-level inference on exported variables so `.d.ts` files can be generated per-file without running full type checking. Annotating `lodash: LodashFacade` where `LodashFacade extends Omit<UnderscoreFacade, 'flatten'>` resolves both `TS9010`/`TS9013` and the `TS2430` override conflict.

- Why not A: `Object.freeze` is a generic call expression, which `isolatedDeclarations` cannot infer without an explicit annotation.
- Why not C: `erasableSyntaxOnly` governs runtime-erased syntax, not declaration emit inference.
- Why not D: `isolatedDeclarations` reports hard errors (`TS9010`/`TS9013`) rather than silently emitting `any`.
- Ref: [modules/14](../modules/14-strict-fp-library-es2024-vs-es6.md#12-dual-compiler-enforcement-profiles), [modules/13](../modules/13-library-authoring-performance-and-type-tests.md#1-declaration-emit), https://www.typescriptlang.org/tsconfig#isolatedDeclarations

</details>

### Q-TSC-S-038 · Designing types others will use · difficulty 2 · single

Which `tsconfig.json` configuration statically guarantees that a teaching module written for ES6 (ECMAScript 2015) cannot call `Object.hasOwn`, `Object.groupBy`, `Array.prototype.toSorted`, or `Symbol.dispose`?

- A) `"target": "ES2015"` alone with default `"lib"` and `"types": ["node"]`.
- B) `"target": "ES2015"`, `"lib": ["ES2015"]`, and `"types": []` (with a minimal declaration only for `setTimeout`/`clearTimeout`).
- C) `"erasableSyntaxOnly": true` and `"strict": true`.
- D) `"module": "CommonJS"` and `"noEmit": true`.

<details><summary>Answer</summary>

**B.** Setting `"lib": ["ES2015"]` and `"types": []` strips every ES2016–ES2024 and `@types/node` global declaration from the checker, turning any post-ES2015 runtime call into an immediate `TS2339` compile error.

- Why not A: `@types/node` pulls in newer ES lib references (including ES2022–ES2024 globals), defeating the ES2015 library gate.
- Why not C: `erasableSyntaxOnly` checks TypeScript-only syntax, not ECMAScript standard library version boundaries.
- Why not D: Module format does not restrict available standard library globals.
- Ref: [modules/14](../modules/14-strict-fp-library-es2024-vs-es6.md#12-dual-compiler-enforcement-profiles), https://www.typescriptlang.org/tsconfig#lib

</details>

### Q-TSC-S-039 · Designing types others will use · difficulty 2 · multi

Which two design changes eliminate impossible states and timer leaks in a strict `debounce` utility?

- A) Replace `{ leading?: boolean; trailing?: boolean }` with `type DebounceMode = { edge: 'trailing' } | { edge: 'leading' } | { edge: 'both' }`.
- B) Store `timerId?: number`, `pendingArgs?: Args`, and `disposed: boolean` as separate mutable variables.
- C) Model the internal lifecycle as a 5-state discriminated union guarded by `assertNever` and implement `[Symbol.dispose]` (`Disposable`).
- D) Cast `pendingArgs as any` inside the timer callback to simplify control flow.

<details><summary>Answer</summary>

**A, C.** `DebounceMode` eliminates the degenerate `{ leading: false, trailing: false }` configuration, while a discriminated-union FSM ties `timerId` and `pendingArgs` strictly to the states where they exist and `[Symbol.dispose]` guarantees deterministic timer cleanup with `using`.

- Why not B: Separate booleans and optional fields create impossible state combinations that the type checker cannot reject.
- Why not D: Casting to `any` bypasses exhaustiveness and strict null checking.
- Ref: [modules/14](../modules/14-strict-fp-library-es2024-vs-es6.md#3-explicit-finite-state-machines--resource-disposal-once-debounce-throttle-trampoline), https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-2.html#using-declarations-and-explicit-resource-management

</details>

### Q-TSC-S-040 · Authoring and shipping typed libraries · difficulty 2 · single

You want to import an internal, non-publishable TypeScript utility library as `#strata/es2024` and `#strata/es6/object` across Node 26 tests, `tsc` (`moduleResolution: "NodeNext"`), and Vite without publishing to npm. What is the standard configuration mechanism?

- A) Add `"exports": { "#strata/*": "./lib/*.ts" }` in `package.json`.
- B) Add `"imports": { "#strata/es2024": "./.../lib/es2024/index.ts", "#strata/es2024/*": "./.../lib/es2024/*.ts" }` in `package.json` (and mirror the alias in Vite/browser `tsconfig` where needed).
- C) Set `"baseUrl": "."` in TypeScript 7 `tsconfig.json`.
- D) Install the folder via `npm link` into the global `node_modules`.

<details><summary>Answer</summary>

**B.** Node.js subpath `"imports"` (`#`-prefixed specifiers in `package.json`) are designed specifically for private internal package mappings and are natively understood by Node 26 and TypeScript `NodeNext`.

- Why not A: `"exports"` defines the public entry points for external consumers and forbids `#`-prefixed keys.
- Why not C: Standalone `baseUrl` was removed in TypeScript 7.0 ([Module 01](../modules/01-toolchain-and-compiler-model.md)) and is not understood by Node.js at runtime.
- Why not D: `npm link` mutates global environment state and violates isolated workspace hygiene.
- Ref: [modules/14](../modules/14-strict-fp-library-es2024-vs-es6.md#11-internal-subpath-imports-strata-without-publishing), [modules/06](../modules/06-modules-declarations-and-tsconfig.md), https://nodejs.org/api/packages.html#subpath-imports

</details>

---

### Q-TSC-S-041 · How the type system works · difficulty 2 · single

Which statement best distinguishes `any` from `unknown` in function signatures?

- A) `any` is safer because it permits every operation and `unknown` rejects every value
- B) `unknown` accepts every value but requires narrowing before use, while `any` opts out of checking
- C) both types are identical in strict mode
- D) `unknown` can only represent `null`

<details><summary>Answer</summary>

**B.** `unknown` is a top type with a use restriction; `any` is an escape hatch that propagates unchecked operations.

- Why not A: `any` is less safe because it suppresses checking; `unknown` forces validation.
- Why not C: Strict mode keeps them distinct.
- Why not D: `unknown` represents any value until narrowed, not only null.
- Ref: [modules/04-objects-assignability-and-weird-parts.md](../modules/04-objects-assignability-and-weird-parts.md#assignability-formally), https://www.typescriptlang.org/docs/handbook/2/narrowing.html

</details>

---

### Q-TSC-S-042 · How the type system works · difficulty 2 · single

Why does `const p: Point = { x: 1, y: 2, z: 3 }` fail while assigning a variable holding the same object literal can succeed for a narrower `Point` type?

- A) object literals are checked nominally
- B) excess-property freshness checks apply to newly created literals, while a variable's inferred structural type can be compared by normal width subtyping
- C) `Point` is always sealed against extra properties at runtime
- D) TypeScript removes `z` when assigning

<details><summary>Answer</summary>

**B.** Fresh object literals receive excess-property checks; once stored in a variable, ordinary structural assignability permits extra properties.

- Why not A: TypeScript is structural, not nominal, except for private brand-like members.
- Why not C: No runtime sealing occurs; the object still has `z`.
- Why not D: Types are erased and no property is removed.
- Ref: [modules/04-objects-assignability-and-weird-parts.md](../modules/04-objects-assignability-and-weird-parts.md#assignability-formally), https://www.typescriptlang.org/docs/handbook/2/objects.html

</details>

---

### Q-TSC-S-043 · How the type system works · difficulty 1 · single

What does the `as const` assertion on an object literal change about its inferred type?

- A) It preserves literal property types as deeply readonly at the type level without freezing the object at runtime
- B) it changes the runtime prototype to `null`
- C) it widens every property to `any`
- D) it turns the object into a `Map`

<details><summary>Answer</summary>

**A.** `as const` asks for readonly literal types; it is a compile-time assertion, not a runtime `Object.freeze`.

- Why not B: The runtime prototype is unchanged.
- Why not C: Literal types are preserved rather than widened to `any`.
- Why not D: The value remains an ordinary object literal.
- Ref: [modules/05-classes-mutability-and-ts-only-syntax.md](../modules/05-classes-mutability-and-ts-only-syntax.md#objectfreeze-vs-as-const--unsafe-tuples), https://www.typescriptlang.org/docs/handbook/2/objects.html

</details>

---

### Q-TSC-S-044 · Conditional and mapped types · difficulty 2 · single

Why does `type MyExclude<T, U> = T extends U ? never : T` distribute over unions when `T` is a naked type parameter?

- A) `never` is a subtype of every type, so the conditional is always true
- B) naked type parameters in conditional types distribute over each union member before evaluating the branch
- C) `U` must always be a function type
- D) distributive behavior happens only when `T` is `any`

<details><summary>Answer</summary>

**B.** Conditional types are distributive over naked type-parameter unions, which is why `Exclude<"a" | "b", "a">` becomes `"b"`.

- Why not A: `never` as a branch result removes a member rather than making the condition always true.
- Why not C: `U` can be any type used in the assignability test.
- Why not D: Distribution occurs for union members of a naked type parameter, not only `any`.
- Ref: [modules/09-conditional-mapped-and-recursive-types.md](../modules/09-conditional-mapped-and-recursive-types.md#formal-semantics-in-brief), https://www.typescriptlang.org/docs/handbook/2/conditional-types.html

</details>

---

### Q-TSC-S-045 · Conditional and mapped types · difficulty 2 · single

In `type Element<T> = T extends readonly (infer U)[] ? U : never`, what does the `infer U` clause do?

- A) It declares a runtime variable named `U`
- B) it introduces a type variable whose type is matched from the array element position
- C) it converts the array to `never`
- D) it constrains `T` to be a string

<details><summary>Answer</summary>

**B.** `infer` binds a new type variable to whatever type occupies that matched position, enabling extraction patterns.

- Why not A: `infer` exists only in type-level conditional syntax and is erased at runtime.
- Why not C: The false branch is `never`; matching extracts the element type.
- Why not D: The pattern matches arrays, not strings.
- Ref: [modules/09-conditional-mapped-and-recursive-types.md](../modules/09-conditional-mapped-and-recursive-types.md#lesson-92-pattern-matching-with-the-infer-keyword), https://www.typescriptlang.org/docs/handbook/2/conditional-types.html

</details>

---

### Q-TSC-S-046 · Conditional and mapped types · difficulty 3 · single

Why does a mapped type with `as never` on some keys remove those keys from the resulting type?

- A) `never` is the only allowed key remapping type
- B) a property whose remapped key is `never` is omitted from the mapped object type
- C) `as never` changes runtime property deletion
- D) TypeScript forbids remapping keys in mapped types

<details><summary>Answer</summary>

**B.** Key remapping can filter keys: mapping a key to `never` drops that property from the resulting mapped type.

- Why not A: Any assignable key type can be produced by remapping; `never` is specifically the filtering result.
- Why not C: Mapped types are compile-time only and do not delete runtime properties.
- Why not D: Key remapping with `as` is a supported TypeScript feature.
- Ref: [modules/09-conditional-mapped-and-recursive-types.md](../modules/09-conditional-mapped-and-recursive-types.md#key-filtering-via-as-never), https://www.typescriptlang.org/docs/handbook/2/mapped-types.html

</details>

---

### Q-TSC-S-047 · Type-level programming · difficulty 1 · single

What union does the template-literal type `` `${"a" | "b"}${1 | 2}` `` expand to?

- A) `"a1" | "a2" | "b1" | "b2"`
- B) `"ab12"`
- C) `"a" | "b" | 1 | 2`
- D) `string`

<details><summary>Answer</summary>

**A.** Template literal types distribute over placeholder unions, producing the Cartesian product of the alternatives.

- Why not B: The placeholders are alternatives, not concatenated single characters.
- Why not C: The result is a union of strings formed by substitution, not the input members alone.
- Why not D: The literal combinations stay distinct instead of widening to `string`.
- Ref: [modules/08-type-derivation-and-template-literals.md](../modules/08-type-derivation-and-template-literals.md#the-type-operators-precisely), https://www.typescriptlang.org/docs/handbook/2/template-literal-types.html

</details>

---

### Q-TSC-S-048 · Type-level programming · difficulty 3 · single

When a deeply recursive conditional type triggers an excessive type-instantiation error, what is the usual robust fix?

- A) raise `noImplicitAny`
- B) add an explicit base case and/or tail-recursive accumulator, or constrain the recursion input breadth, instead of letting unbounded recursion expand
- C) change all interfaces to `any`
- D) disable declaration emit

<details><summary>Answer</summary>

**B.** Recursive type evaluation needs a terminating base case and bounded growth; accumulator patterns and breadth limits keep instantiation depth manageable.

- Why not A: `noImplicitAny` controls implicit typing, not recursive instantiation depth.
- Why not C: Replacing interfaces with `any` removes type information rather than fixing recursion.
- Why not D: Declaration emit settings do not terminate runaway type recursion.
- Ref: [modules/13-library-authoring-performance-and-type-tests.md](../modules/13-library-authoring-performance-and-type-tests.md#42-recursion-limits), https://www.typescriptlang.org/docs/handbook/2/conditional-types.html

</details>

---

### Q-TSC-S-049 · Type-level programming · difficulty 2 · single

What advantage does `const x = value satisfies Config` have over `const x: Config = value` when `value` is an object literal?

- A) `satisfies` preserves the more specific inferred type of `x` while still checking assignability to `Config`
- B) `satisfies` performs runtime validation of `Config`
- C) `satisfies` makes `x` mutable
- D) `satisfies` removes `Config` from the type system

<details><summary>Answer</summary>

**A.** `satisfies` checks the expression against the target type without widening the variable to the annotation, preserving literal or narrower information.

- Why not B: Both constructs are compile-time only, not runtime validators.
- Why not C: `satisfies` is unrelated to mutability modifiers.
- Why not D: `Config` remains part of the check; the variable simply keeps its inferred type.
- Ref: [modules/09-conditional-mapped-and-recursive-types.md](../modules/09-conditional-mapped-and-recursive-types.md#formal-semantics-in-brief), https://www.typescriptlang.org/docs/handbook/release-notes/typescript-4-9.html#the-satisfies-operator

</details>

---

### Q-TSC-S-050 · Designing types others will use · difficulty 2 · single

Why should a public function accept `readonly string[]` rather than `string[]` when it never mutates the array?

- A) `readonly string[]` accepts both mutable and readonly arrays and communicates the no-mutation contract
- B) readonly arrays are faster at runtime
- C) `string[]` cannot be passed to generic functions
- D) readonly arrays cannot be iterated

<details><summary>Answer</summary>

**A.** A readonly array parameter is wider at the call site and protects callers from accidental mutation assumptions.

- Why not B: The readonly modifier is compile-time only and does not change runtime representation.
- Why not C: `string[]` remains usable where mutation is required; the point is contract compatibility.
- Why not D: Readonly arrays are iterable with `for...of` and array methods such as `map`.
- Ref: [modules/10-type-safe-api-design-patterns.md](../modules/10-type-safe-api-design-patterns.md#1014-smart-constructors--validation-boundaries), https://www.typescriptlang.org/docs/handbook/2/objects.html

</details>

---

### Q-TSC-S-051 · Designing types others will use · difficulty 2 · single

What does `NonNullable<string | null | undefined>` produce?

- A) `string | null`
- B) `string`
- C) `unknown`
- D) `never`

<details><summary>Answer</summary>

**B.** `NonNullable<T>` is defined as `T & {}` / `Exclude<T, null | undefined>`, removing both nullish members from the union.

- Why not A: `null` is filtered out along with `undefined`.
- Why not C: `unknown` would widen instead of removing nullish branches.
- Why not D: At least one non-null member remains.
- Ref: [modules/08-type-derivation-and-template-literals.md](../modules/08-type-derivation-and-template-literals.md#filtering-unions-with-extract-and-exclude), https://www.typescriptlang.org/docs/handbook/utility-types.html

</details>

---

### Q-TSC-S-052 · Designing types others will use · difficulty 3 · single

What is the practical reason to prefer a named domain type such as `UserId` (branded or opaque) over a bare `string` in a public API?

- A) it prevents accidentally passing an arbitrary string for a different identifier at compile time when the type is opaque/branded
- B) it makes string comparison case-insensitive at runtime
- C) it removes the need to validate user input
- D) it automatically serializes IDs as numbers

<details><summary>Answer</summary>

**A.** Branding or opaque types distinguish semantically different strings and turn argument-order or wrong-ID bugs into type errors.

- Why not B: The type system does not change string comparison semantics.
- Why not C: A branded type still requires runtime parsing and validation at the boundary.
- Why not D: The underlying runtime representation remains whatever you choose, commonly a string.
- Ref: [modules/11-runtime-boundaries-validation.md](../modules/11-runtime-boundaries-validation.md#53-branded-outputs), https://standardschema.dev

</details>

---

### Q-TSC-S-053 · Authoring and shipping typed libraries · difficulty 2 · single

Why is a `.d.ts` declaration map useful in a published package?

- A) It maps generated declaration files back to original source locations so editors can navigate to the implementation source
- B) it minifies the package at install time
- C) it executes the declaration files in Node
- D) it replaces runtime validation

<details><summary>Answer</summary>

**A.** Declaration maps preserve the link between emitted types and the original source during go-to-definition and debugging.

- Why not B: Source maps do not minify code.
- Why not C: Declaration files are type descriptions and are not executed as runtime modules.
- Why not D: Types are erased at runtime and cannot validate input.
- Ref: [modules/13-library-authoring-performance-and-type-tests.md](../modules/13-library-authoring-performance-and-type-tests.md#11-what-a-dts-file-is), https://www.typescriptlang.org/docs/handbook/declaration-files/introduction.html

</details>

---

### Q-TSC-S-054 · Authoring and shipping typed libraries · difficulty 2 · single

What is the difference between `@ts-ignore` and `@ts-expect-error` above an intentionally invalid line in a type test?

- A) `@ts-expect-error` reports an error if the next line unexpectedly compiles without an error
- B) `@ts-ignore` is checked while `@ts-expect-error` is ignored
- C) both behave identically in every compiler version
- D) `@ts-expect-error` only works in JavaScript files

<details><summary>Answer</summary>

**A.** `@ts-expect-error` makes a negative type test self-checking: if the compiler stops erroring there, the test itself fails.

- Why not B: The checking roles are the reverse: both suppress the next error, but only `@ts-expect-error` errors when none occurred.
- Why not C: Their behavior differs precisely when the following line has no diagnostic.
- Why not D: Both directives are valid in TypeScript source files.
- Ref: [modules/13-library-authoring-performance-and-type-tests.md](../modules/13-library-authoring-performance-and-type-tests.md#31-ts-expect-error-as-a-negative-test), https://www.typescriptlang.org/docs/handbook/release-notes/typescript-3-9.html#-ts-expect-error-comments

</details>

---

### Q-TSC-S-055 · Authoring and shipping typed libraries · difficulty 2 · single

In a package.json `exports` map, why is a separate `"types"` condition important for TypeScript consumers?

- A) It tells the resolver where to find declaration files for a conditional export path
- B) it runs the TypeScript compiler at install time
- C) it converts ESM to CommonJS
- D) it prevents consumers from importing the package

<details><summary>Answer</summary>

**A.** The `types` condition must resolve before `import`/`require` runtime conditions so TypeScript finds the matching `.d.ts` for each entry point.

- Why not B: Package exports metadata only guides module resolution; it does not execute compiler commands.
- Why not C: Format conversion is handled by build outputs, not the exports condition name.
- Why not D: The condition makes typed imports resolvable rather than blocking them.
- Ref: [modules/13-library-authoring-performance-and-type-tests.md](../modules/13-library-authoring-performance-and-type-tests.md#11-what-a-dts-file-is), https://www.typescriptlang.org/docs/handbook/modules/reference.html

</details>

---

### Q-TSC-S-056 · Performance and the native compiler · difficulty 3 · single

A recursive conditional type explodes instantiation depth on a large union. Which change most directly bounds the work?

- A) add a terminating base case and process the union through a tail-recursive accumulator or bounded helper instead of unbounded nested recursion
- B) raise the runtime JIT threshold
- C) replace the return type with `void`
- D) move the type into a `.json` file

<details><summary>Answer</summary>

**A.** Recursive type evaluation is driven by instantiation structure; base cases and accumulator recursion constrain depth for large unions.

- Why not B: JIT thresholds affect JavaScript execution, not compile-time type instantiation.
- Why not C: `void` changes the public contract and does not solve the recursive expansion.
- Why not D: Types cannot be defined as JSON declarations.
- Ref: [modules/13-library-authoring-performance-and-type-tests.md](../modules/13-library-authoring-performance-and-type-tests.md#42-recursion-limits), https://www.typescriptlang.org/docs/handbook/2/conditional-types.html

</details>

---

### Q-TSC-S-057 · Performance and the native compiler · difficulty 1 · single

What does `tsc --noEmit` do compared with a normal `tsc` build?

- A) It type-checks the project and reports diagnostics without writing JavaScript or declaration files
- B) it runs tests instead of compiling
- C) it deletes existing output files
- D) it disables type checking

<details><summary>Answer</summary>

**A.** `--noEmit` keeps type checking active while suppressing emit, which is useful in CI and editor/type-test workflows.

- Why not B: `tsc` is the compiler/type checker, not a test runner.
- Why not C: The flag suppresses output generation; it does not clean old artifacts.
- Why not D: It specifically preserves checking and only skips emit.
- Ref: [modules/01-toolchain-and-compiler-model.md](../modules/01-toolchain-and-compiler-model.md#3-typescript-7-the-native-compiler), https://www.typescriptlang.org/tsconfig#noEmit

</details>

---

### Q-TSC-S-058 · Performance and the native compiler · difficulty 2 · single

Why can an exported type alias with an inferred complex return type slow down declaration emit and consumer checking?

- A) consumers must recompute or load a large structural type, whereas an explicit small interface or alias can provide a stable named boundary
- B) type aliases are executed at runtime on module import
- C) TypeScript forbids exporting type aliases from libraries
- D) explicit interfaces disable structural typing

<details><summary>Answer</summary>

**A.** Large inferred types can expand across declaration files and increase instantiation work; stable explicit annotations keep the public contract small and predictable.

- Why not B: Type aliases are compile-time and do not execute at module load.
- Why not C: Exported type aliases are a standard library authoring tool.
- Why not D: Interfaces remain structural; they simply name the shape for consumers.
- Ref: [modules/13-library-authoring-performance-and-type-tests.md](../modules/13-library-authoring-performance-and-type-tests.md#4-type-performance), https://www.typescriptlang.org/docs/handbook/2/indexed-access-types.html

</details>

---

### Q-TSC-S-059 · Runtime validation and migration · difficulty 2 · single

What does "parse, don't validate" mean for an external API response boundary?

- A) parse the raw input into a narrower trusted domain type once and return that value, instead of scattering boolean validation checks through the code
- B) replace TypeScript with regex checks at every property read
- C) trust the response after casting it with `as`
- D) validate only during production incidents

<details><summary>Answer</summary>

**A.** Parsing converts untrusted input into a type the rest of the program can trust, centralizing failure handling and avoiding repeated ad-hoc checks.

- Why not B: Ad-hoc checks duplicate logic and do not produce a reusable narrowed domain value.
- Why not C: A cast is erased and does not validate the actual wire shape.
- Why not D: Validation belongs at the boundary on every request, not only during incidents.
- Ref: [modules/11-runtime-boundaries-validation.md](../modules/11-runtime-boundaries-validation.md#11-parse-dont-validate), https://zod.dev

</details>

---

### Q-TSC-S-060 · Runtime validation and migration · difficulty 2 · single

What is a branded output type in a runtime validation library?

- A) a type produced after successful schema parsing that carries a compile-time marker distinguishing validated data from raw strings or plain objects
- B) a CSS class added to the DOM
- C) a React component wrapper
- D) a runtime cache key that disables type checking

<details><summary>Answer</summary>

**A.** Branded outputs let APIs accept only values that passed the declared parse/schema boundary, preserving safety across module boundaries.

- Why not B: This is a TypeScript type-level concept, not a styling mechanism.
- Why not C: Branding is independent of UI components.
- Why not D: The marker adds type distinction; it does not disable checking.
- Ref: [modules/11-runtime-boundaries-validation.md](../modules/11-runtime-boundaries-validation.md#1-the-boundary-problem-stated-precisely), https://standardschema.dev

</details>

---

## Hands-on challenges

### H-001 · Type-level programming · difficulty 3 · hands-on

Implement `PathParams<P>` and `buildPath(pattern, params)` so that `buildPath("/users/:id/posts/:postId", { id: 7, postId: "a b" })` returns `"/users/7/posts/a%20b"`, a missing or unknown parameter is a compile error, and a pattern without parameters accepts `{}`.
<details><summary>Answer</summary>

Reference solution and verification: [`examples/exams/h001-build-path.test.ts`](../examples/exams/h001-build-path.test.ts) (run `node --test examples/exams/h001-build-path.test.ts` and `npm run typecheck`). Key points: recursive template-literal parsing, a mapped type over the parameter-name union, `const P` to keep the literal, one audited cast in the implementation.

- Ref: [modules/09](../modules/09-conditional-mapped-and-recursive-types.md#challenge-1-transform-url-path-parameters-into-an-object), https://www.typescriptlang.org/docs/handbook/2/template-literal-types.html

</details>

### H-002 · Designing types others will use · difficulty 3 · hands-on

Implement `createEmitter<Events>()` with `on(name, listener): Disposable`, `off` and `emit(name, ...payload)`, typed by an event map where `void` events take no payload; unknown events and wrong payloads must not compile, and `using` a subscription must unsubscribe it.
<details><summary>Answer</summary>

Reference solution and verification: [`examples/exams/h002-typed-emitter.test.ts`](../examples/exams/h002-typed-emitter.test.ts). Key points: `K extends keyof Events`, conditional rest parameters `Events[K] extends void ? [] : [Events[K]]`, returning a `Disposable`.

- Ref: [modules/10](../modules/10-type-safe-api-design-patterns.md#lesson-105-typing-explicit-resource-management), [modules/07](../modules/07-generics-and-inference.md#how-inference-works), https://www.typescriptlang.org/docs/handbook/2/generics.html

</details>

### H-003 · Designing types others will use · difficulty 3 · hands-on

Implement parallel ES2024 (`#strata/es2024`) and ES6 (`#strata/es6`, compiling under `lib: ["ES2015"]`) versions of `isEqual`, `debounce`, `groupBy`, and `lensIndex`, proving bijective `Set`/`Map` structural equality, 5-state FSM disposal (`Symbol.dispose` vs `usingResource`), and all three Lens laws.
<details><summary>Answer</summary>

Reference implementation and verification: [`examples/14-strict-fp-es2024-vs-es6/strict-fp-parity.test.ts`](../examples/14-strict-fp-es2024-vs-es6/strict-fp-parity.test.ts) and [`examples/14-strict-fp-es2024-vs-es6/strict-fp-types.test.ts`](../examples/14-strict-fp-es2024-vs-es6/strict-fp-types.test.ts) (run `mise exec -- npm run typecheck` and `mise exec -- node --test examples/14-strict-fp-es2024-vs-es6/*.test.ts`).

- Ref: [modules/14](../modules/14-strict-fp-library-es2024-vs-es6.md#3-explicit-finite-state-machines--resource-disposal-once-debounce-throttle-trampoline), https://www.typescriptlang.org/docs/handbook/release-notes/typescript-5-2.html#using-declarations-and-explicit-resource-management

</details>

---

## Mock exam

Format mirrors the Advanced exam: **40 multiple-choice questions + 2 coding challenges, 135 minutes** (allow ~30 min for the questions and 105 min for the challenges). Answer without opening the modules.

**Questions (40):** 35 of the 40 Advanced questions (S-001–S-035), plus 5 Mid-Level carry-over questions: M-005, M-010, M-020, M-030, M-035. S-036–S-040 are excluded from this mock and remain available as extra practice.

**Challenges (2):** H-001, H-002. A challenge counts as passed when its test file passes and `npm run typecheck` reports no errors. H-003 is excluded from this mock and remains available as extra practice.

**Scoring key.** Single/scenario/ordering: 1 point if exactly right. Multi-select: 1 point only if all correct options and no incorrect ones are selected. Pass: ≥ 28/40 (70%) **and** both challenges passed, mirroring the published pass rule.

| Domain                                 | Questions in mock  |
| -------------------------------------- | ------------------ |
| How the type system works              | S-001–S-005        |
| Conditional and mapped types           | S-006–S-010        |
| Type-level programming                 | S-011–S-015        |
| Designing types others will use        | S-016–S-020, M-020 |
| Authoring and shipping typed libraries | S-021–S-025, M-035 |
| Performance and the native compiler    | S-026–S-030        |
| Runtime validation and migration       | S-031–S-035, M-030 |
| Mid-level carry-over                   | M-005, M-010       |

---

## Complete Scoring Key

Covers all 120 multiple-choice questions in reading order (`Q-TSC-M-001`–`Q-TSC-M-060`, `Q-TSC-S-001`–`Q-TSC-S-060`). Multi-select answers list every correct letter; ordering answers give the letter whose option matches the required order. Hands-on tasks `H-001`–`H-003` are verified by their linked test files and `mise exec -- npm run typecheck`.

| Question ID | Domain | Type | Difficulty | Answer | Module |
| --- | --- | --- | --- | --- | --- |
| Q-TSC-M-001 | Modeling states with unions and type guards | single | 1 | B | Module 03 |
| Q-TSC-M-002 | Modeling states with unions and type guards | single | 2 | B | Module 03 |
| Q-TSC-M-003 | Modeling states with unions and type guards | multi | 2 | A, B, C | Module 03 |
| Q-TSC-M-004 | Modeling states with unions and type guards | scenario | 2 | B | Module 03 |
| Q-TSC-M-005 | Modeling states with unions and type guards | single | 3 | B | Module 03 |
| Q-TSC-M-006 | Generics | single | 1 | A | Module 07 |
| Q-TSC-M-007 | Generics | single | 2 | B | Module 07 |
| Q-TSC-M-008 | Generics | single | 2 | B | Module 07 |
| Q-TSC-M-009 | Generics | single | 2 | B | Module 07 |
| Q-TSC-M-010 | Generics | single | 3 | B | Module 07 |
| Q-TSC-M-011 | Utility types and type operators | single | 1 | B | Module 08 |
| Q-TSC-M-012 | Utility types and type operators | single | 2 | B | Module 08 |
| Q-TSC-M-013 | Utility types and type operators | single | 1 | B | Module 08 |
| Q-TSC-M-014 | Utility types and type operators | multi | 2 | A, B, C | Module 08 |
| Q-TSC-M-015 | Utility types and type operators | single | 2 | B | Module 08 |
| Q-TSC-M-016 | Typed classes and decorators | single | 1 | B | Module 05 |
| Q-TSC-M-017 | Typed classes and decorators | single | 2 | B | Module 05 |
| Q-TSC-M-018 | Typed classes and decorators | single | 2 | B | Module 10 |
| Q-TSC-M-019 | Typed classes and decorators | single | 2 | B | Module 05 |
| Q-TSC-M-020 | Typed classes and decorators | scenario | 3 | B | Module 10 |
| Q-TSC-M-021 | Async code, iterators and errors | single | 1 | C | Module 03 |
| Q-TSC-M-022 | Async code, iterators and errors | single | 2 | B | Module 02 |
| Q-TSC-M-023 | Async code, iterators and errors | single | 2 | C | Module 02 |
| Q-TSC-M-024 | Async code, iterators and errors | single | 2 | B | Module 02 |
| Q-TSC-M-025 | Async code, iterators and errors | single | 3 | B | Module 02 |
| Q-TSC-M-026 | Resources, external data and the DOM | single | 1 | B | Module 11 |
| Q-TSC-M-027 | Resources, external data and the DOM | single | 2 | B | Module 11 |
| Q-TSC-M-028 | Resources, external data and the DOM | single | 2 | B | Module 04 |
| Q-TSC-M-029 | Resources, external data and the DOM | single | 2 | B | Module 10 |
| Q-TSC-M-030 | Resources, external data and the DOM | scenario | 3 | B | Module 11 |
| Q-TSC-M-031 | Modules and shipping in a real project | single | 1 | B | Module 06 |
| Q-TSC-M-032 | Modules and shipping in a real project | single | 2 | B | Module 01 |
| Q-TSC-M-033 | Modules and shipping in a real project | single | 2 | B | Module 06 |
| Q-TSC-M-034 | Modules and shipping in a real project | multi | 2 | A, B, D | Module 01 |
| Q-TSC-M-035 | Modules and shipping in a real project | scenario | 3 | B | Module 06 |
| Q-TSC-S-001 | How the type system works | single | 2 | B | Module 04 |
| Q-TSC-S-002 | How the type system works | single | 3 | B | Module 04 |
| Q-TSC-S-003 | How the type system works | single | 2 | B | Module 04 |
| Q-TSC-S-004 | How the type system works | single | 2 | C | Module 08 |
| Q-TSC-S-005 | How the type system works | single | 3 | C | Module 07 |
| Q-TSC-S-006 | Conditional and mapped types | single | 1 | B | Module 09 |
| Q-TSC-S-007 | Conditional and mapped types | single | 2 | C | Module 09 |
| Q-TSC-S-008 | Conditional and mapped types | single | 2 | A | Module 09 |
| Q-TSC-S-009 | Conditional and mapped types | single | 2 | B | Module 09 |
| Q-TSC-S-010 | Conditional and mapped types | single | 3 | C | Module 09 |
| Q-TSC-S-011 | Type-level programming | single | 2 | B | Module 09 |
| Q-TSC-S-012 | Type-level programming | single | 2 | B | Module 13 |
| Q-TSC-S-013 | Type-level programming | scenario | 3 | B | Module 08 |
| Q-TSC-S-014 | Type-level programming | single | 2 | B | Module 09 |
| Q-TSC-S-015 | Type-level programming | ordering | 3 | A | Module 09 |
| Q-TSC-S-016 | Designing types others will use | single | 2 | B | Module 10 |
| Q-TSC-S-017 | Designing types others will use | single | 2 | B | Module 07 |
| Q-TSC-S-018 | Designing types others will use | scenario | 3 | B | Module 06 |
| Q-TSC-S-019 | Designing types others will use | single | 2 | B | Module 12 |
| Q-TSC-S-020 | Designing types others will use | single | 3 | B | Module 12 |
| Q-TSC-S-021 | Authoring and shipping typed libraries | single | 2 | B | Module 13 |
| Q-TSC-S-022 | Authoring and shipping typed libraries | single | 2 | B | Module 13 |
| Q-TSC-S-023 | Authoring and shipping typed libraries | scenario | 3 | B | Module 13 |
| Q-TSC-S-024 | Authoring and shipping typed libraries | single | 2 | B | Module 13 |
| Q-TSC-S-025 | Authoring and shipping typed libraries | single | 2 | B | Module 13 |
| Q-TSC-S-026 | Performance and the native compiler | single | 1 | B | Module 01 |
| Q-TSC-S-027 | Performance and the native compiler | single | 2 | B | Module 01 |
| Q-TSC-S-028 | Performance and the native compiler | single | 2 | B | Module 01 |
| Q-TSC-S-029 | Performance and the native compiler | multi | 2 | A, B, D | Module 13 |
| Q-TSC-S-030 | Performance and the native compiler | scenario | 3 | B | Module 01 |
| Q-TSC-S-031 | Runtime validation and migration | single | 2 | B | Module 11 |
| Q-TSC-S-032 | Runtime validation and migration | single | 2 | B | Module 11 |
| Q-TSC-S-033 | Runtime validation and migration | ordering | 2 | B | Module 13 |
| Q-TSC-S-034 | Runtime validation and migration | scenario | 3 | B | Module 13 |
| Q-TSC-S-035 | Runtime validation and migration | single | 2 | A | Module 11 |
| Q-TSC-S-036 | Designing types others will use | single | 3 | B | Module 14 |
| Q-TSC-S-037 | Designing types others will use | single | 2 | B | Module 14 |
| Q-TSC-S-038 | Designing types others will use | single | 2 | B | Module 14 |
| Q-TSC-S-039 | Designing types others will use | multi | 2 | A, C | Module 14 |
| Q-TSC-S-040 | Authoring and shipping typed libraries | single | 2 | B | Module 14 |
| Q-TSC-M-036 | Modeling states with unions and type guards | single | 2 | B | Module 03 |
| Q-TSC-M-037 | Modeling states with unions and type guards | single | 2 | B | Module 03 |
| Q-TSC-M-038 | Modeling states with unions and type guards | scenario | 2 | B | Module 03 |
| Q-TSC-M-039 | Modeling states with unions and type guards | single | 1 | B | Module 03 |
| Q-TSC-M-040 | Generics | single | 2 | B | Module 07 |
| Q-TSC-M-041 | Generics | single | 2 | B | Module 07 |
| Q-TSC-M-042 | Generics | single | 3 | B | Module 07 |
| Q-TSC-M-043 | Utility types and type operators | single | 1 | A | Module 08 |
| Q-TSC-M-044 | Utility types and type operators | single | 2 | B | Module 08 |
| Q-TSC-M-045 | Utility types and type operators | single | 2 | A | Module 08 |
| Q-TSC-M-046 | Typed classes and decorators | single | 2 | A | Module 05 |
| Q-TSC-M-047 | Typed classes and decorators | single | 2 | B | Module 05 |
| Q-TSC-M-048 | Typed classes and decorators | single | 1 | B | Module 05 |
| Q-TSC-M-049 | Typed classes and decorators | single | 3 | A | Module 10 |
| Q-TSC-M-050 | Async code, iterators and errors | single | 1 | B | Module 02 |
| Q-TSC-M-051 | Async code, iterators and errors | single | 1 | B | Module 02 |
| Q-TSC-M-052 | Async code, iterators and errors | scenario | 2 | A | Module 02 |
| Q-TSC-M-053 | Async code, iterators and errors | single | 2 | B | Module 03 |
| Q-TSC-M-054 | Resources, external data and the DOM | single | 2 | B | Module 10 |
| Q-TSC-M-055 | Resources, external data and the DOM | scenario | 2 | B | Module 11 |
| Q-TSC-M-056 | Resources, external data and the DOM | single | 1 | B | Module 11 |
| Q-TSC-M-057 | Modules and shipping in a real project | single | 2 | A | Module 06 |
| Q-TSC-M-058 | Modules and shipping in a real project | single | 2 | B | Module 06 |
| Q-TSC-M-059 | Modules and shipping in a real project | single | 2 | B | Module 13 |
| Q-TSC-M-060 | Modules and shipping in a real project | single | 1 | A | Module 06 |
| Q-TSC-S-041 | How the type system works | single | 2 | B | Module 04 |
| Q-TSC-S-042 | How the type system works | single | 2 | B | Module 04 |
| Q-TSC-S-043 | How the type system works | single | 1 | A | Module 05 |
| Q-TSC-S-044 | Conditional and mapped types | single | 2 | B | Module 09 |
| Q-TSC-S-045 | Conditional and mapped types | single | 2 | B | Module 09 |
| Q-TSC-S-046 | Conditional and mapped types | single | 3 | B | Module 09 |
| Q-TSC-S-047 | Type-level programming | single | 1 | A | Module 08 |
| Q-TSC-S-048 | Type-level programming | single | 3 | B | Module 13 |
| Q-TSC-S-049 | Type-level programming | single | 2 | A | Module 09 |
| Q-TSC-S-050 | Designing types others will use | single | 2 | A | Module 10 |
| Q-TSC-S-051 | Designing types others will use | single | 2 | B | Module 08 |
| Q-TSC-S-052 | Designing types others will use | single | 3 | A | Module 11 |
| Q-TSC-S-053 | Authoring and shipping typed libraries | single | 2 | A | Module 13 |
| Q-TSC-S-054 | Authoring and shipping typed libraries | single | 2 | A | Module 13 |
| Q-TSC-S-055 | Authoring and shipping typed libraries | single | 2 | A | Module 13 |
| Q-TSC-S-056 | Performance and the native compiler | single | 3 | A | Module 13 |
| Q-TSC-S-057 | Performance and the native compiler | single | 1 | A | Module 01 |
| Q-TSC-S-058 | Performance and the native compiler | single | 2 | A | Module 13 |
| Q-TSC-S-059 | Runtime validation and migration | single | 2 | A | Module 11 |
| Q-TSC-S-060 | Runtime validation and migration | single | 2 | A | Module 11 |
