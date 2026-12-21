# Module 01: Toolchain & Compiler Model (TypeScript 7)

> Example and tests: [`examples/01-toolchain/toolchain.test.ts`](../examples/01-toolchain/toolchain.test.ts) (compiler fixtures in [`examples/01-toolchain/fixtures/`](../examples/01-toolchain/fixtures/)). Run: `mise exec -- node --test examples/01-toolchain/`

TypeScript is two programs that happen to share a parser: a **type checker** that proves properties of your program without running it, and an **emitter** that deletes the proof and leaves JavaScript. Almost every toolchain decision in a TypeScript codebase (which tool strips types, which one checks them, which flags are legal) follows from keeping those two jobs apart. This module builds that model, then applies it to the toolchain as it stands in TypeScript 7.0: a native Go compiler, new defaults, no classic programmatic API, and a compatibility bridge for tools that still need the 6.0 API.

---

## 1. The erasure model

### 1.1 Formal statement

Let `S` be a TypeScript source program and `erase(S)` the JavaScript program obtained by deleting every type-level construct: annotations, `interface` and `type` declarations, type arguments, `declare` declarations, `as`/`satisfies`/`!` operators, `import type`/`export type`, and `implements` clauses.

TypeScript's design goal is the **erasure property**:

> For every well-typed program `S` that uses only erasable syntax, the runtime behaviour of `S` is the runtime behaviour of `erase(S)`.

Two consequences follow, and both shape the rest of the course:

1. **Types cannot influence runtime behaviour.** There is no overload dispatch on static types, no runtime type information, and no checked casts. `x as User` compiles to `x`. If you need a runtime decision, you need a runtime value (a discriminant, a schema, a `typeof` test). See [Module 11](./11-runtime-boundaries-validation.md).
2. **Erasure is a per-file, syntax-directed transformation.** Deleting an annotation requires no knowledge of other files. That is what lets esbuild, SWC, Oxc, Babel and Node's built-in stripper "compile" TypeScript without a type checker.

### 1.2 Where the property breaks: non-erasable syntax

A handful of TypeScript constructs **emit runtime code** and therefore violate the property:

| Construct | Emitted JavaScript | Why it is not erasable |
| --- | --- | --- |
| `enum E { A }` | An IIFE that builds a bidirectional object | Introduces a runtime value |
| `namespace N { export const x = 1 }` (with values) | An IIFE populating an object | Introduces a runtime value |
| `constructor(private x: number)` (parameter properties) | `this.x = x;` in the constructor body | Generates assignments |
| `import fs = require("fs")` / `export =` | CommonJS `require` / `module.exports` | Module-format specific emit |
| `<T>expr` (angle-bracket assertion) | `expr` | Erasable in principle, but ambiguous with JSX, so strippers refuse it |
| Legacy decorators with `emitDecoratorMetadata` | `__decorate`/`__metadata` calls carrying **type** information | Emit depends on types |

`const enum` is worse: erasing it correctly needs the _value_ of the enum member, which lives in another file. That is the canonical example of an emit that is not per-file, and the reason `isolatedModules` exists: with it, using a `const enum` declared in another file's declarations is **TS2748** ("Cannot access ambient const enums when 'isolatedModules' is enabled"; fixture `const-enum-isolated/`). Library authors should never export `const enum`s across package boundaries.

### 1.3 `isolatedModules`, `verbatimModuleSyntax`, `erasableSyntaxOnly`

Three flags let the type checker _enforce_ that a per-file transpiler will be correct:

| Flag | Guarantee it gives a per-file transpiler |
| --- | --- |
| `isolatedModules` | Every file can be transpiled without type information (no cross-file `const enum` inlining, re-exports of types are marked). |
| `verbatimModuleSyntax` | Import/export elision is purely syntactic: anything without `type` is kept, anything with `type` is dropped. Implies `isolatedModules`. |
| `erasableSyntaxOnly` | No construct from the table above appears, so _deleting_ type syntax is the whole compilation. |

`verbatimModuleSyntax` + `erasableSyntaxOnly` is the configuration for code that runs under Node's type stripping. The track's own [`tsconfig.json`](../tsconfig.json) uses both. The fixture [`erasable/`](../examples/01-toolchain/fixtures/erasable/) shows `tsc` reporting **TS1294** ("This syntax is not allowed when 'erasableSyntaxOnly' is enabled") for an `enum`, a value `namespace`, a parameter property and a `<number>` cast.

---

## 2. Anatomy of a compiler run

```mermaid
flowchart LR
    subgraph Front["Per-file (parallel)"]
        SRC[".ts / .tsx / .d.ts"] --> SCAN["Scanner<br/>tokens"] --> PARSE["Parser<br/>AST"] --> BIND["Binder<br/>symbols, flow nodes"]
    end
    BIND --> PROG["Program<br/>file graph via module resolution"]
    PROG --> CHECK["Checker(s)<br/>types, relations, diagnostics"]
    CHECK --> DIAG["Diagnostics"]
    PROG --> EMIT["Emitter<br/>.js, .d.ts, .map"]
    CHECK -. "type info only for<br/>const enum / decorator metadata<br/>/ declaration emit" .-> EMIT
```

- **Scanner and parser.** Produce a concrete-ish AST for each file. Parsing is context-free per file (except for `.tsx` vs `.ts` and `jsx` options), which is why it parallelises trivially.
- **Binder.** Walks each AST, creates **symbols** for declarations (merging declarations that share a name: `interface` merging, namespace + function merging), and builds the **control-flow graph** used later for narrowing ([Module 03](./03-unions-narrowing-and-control-flow.md)).
- **Program.** The set of root files plus everything reached through module resolution (`import`, `/// <reference>`, `types`), plus `lib.*.d.ts` files chosen by `target`/`lib`.
- **Checker.** Lazily computes the type of each node and checks assignability ([Module 04](./04-objects-assignability-and-weird-parts.md)). It is the expensive part: on large codebases checking usually dominates total time.
- **Emitter.** Prints JavaScript (essentially `erase(S)` plus down-levelling for older `target`s) and, when `declaration` is on, `.d.ts` files. Declaration emit _does_ need the checker, unless `isolatedDeclarations` is on ([Module 13](./13-library-authoring-performance-and-type-tests.md)).

### 2.1 Lowering and `target`

`target` controls **syntax lowering**: features newer than the target are rewritten (e.g. class fields into constructor assignments, `using` into `try`/`finally` with `__addDisposableResource` helpers). `lib` controls which **type declarations** for built-ins are visible. They are independent: `target: "es2022"` with `lib: ["esnext"]` type-checks calls to `Iterator.prototype.map` but does not polyfill them. Polyfilling is never the compiler's job.

### 2.2 Inside the checker

The checker is the part that "knows" TypeScript. A few internal facts explain most of its observable behaviour:

- **Symbols vs types.** The binder creates a _symbol_ per declared name, with flags saying what it is (value, type, namespace, or several at once: a class is both a value and a type; `const enum` is a type and an inlinable value). Merged declarations ([Module 06](./06-modules-declarations-and-tsconfig.md)) are one symbol with several declarations. Types are created lazily by the checker from symbols when something asks for them.
- **Interned, identity-compared types.** Primitive, literal and union types are interned: `"a" | "b"` written twice is the _same_ type object, which is what makes most relation checks O(1) for identical types. Unions are stored as sorted, deduplicated member lists, and _subtype reduction_ removes members that are subtypes of other members in some contexts (why `"a" | string` is `string`).
- **Relation caches.** Assignability, comparability (used by `as` and `===`) and identity are separate relations, each memoised per (source, target) pair. Generic types are compared through their **variance** (computed once per declaration with marker types, [Module 07](./07-generics-and-inference.md)) instead of structurally each time.
- **Laziness and deferral.** Types of declarations are resolved on demand; circular references are detected with a resolution stack (TS2456 "Type alias circularly references itself", TS7022 "implicitly has type 'any' because it … is referenced directly or indirectly in its own initializer"). Conditional types with unresolved type parameters are _deferred_ ([Module 09](./09-conditional-mapped-and-recursive-types.md)).
- **Interfaces vs intersections.** An `interface` is a named object type whose members are resolved once and cached; an intersection `A & B` is re-examined member by member at each use. That is the mechanical reason the performance guidance prefers `interface … extends` ([Module 13](./13-library-authoring-performance-and-type-tests.md)).

Two consequences for TS 7: each parallel checker keeps its _own_ caches (so a type may be computed once per checker), and diagnostics are produced per checker and merged, which is why stable type ordering (§3.3) was needed for deterministic output.

### 2.3 Emit, lowering and helpers

`tsc` emits JavaScript for the configured `target` by **lowering** syntax the target lacks. The fixture [`lowering/`](../examples/01-toolchain/fixtures/lowering/index.ts) is compiled three times by the tests:

| `target` | `using held = r` | `#count` private field |
| --- | --- | --- |
| `esnext` | kept verbatim | kept |
| `es2022` | lowered to `__addDisposableResource`/`__disposeResources` helpers inside `try`/`catch`/`finally` | kept (native since ES2022) |
| `es2015` | lowered | lowered to `WeakMap`-based `__classPrivateFieldGet`/`Set` helpers |

Helpers are inlined into every file by default. With `importHelpers: true` they are imported from `tslib` instead (smaller bundles; `tslib` must be a runtime dependency). Lowering never adds missing _library_ functions: that is `lib`'s domain, and a mismatch is reported as **TS2550** ("Property 'toSorted' does not exist on type 'number[]'. … Try changing the 'lib' compiler option to 'es2023' or later", fixture `lib-mismatch/`).

### Then vs now: class fields (`useDefineForClassFields`)

**Then (target < ES2022, TS ≤ 3.x behaviour).** Class fields were emitted as _assignments_ in the constructor (`this.x = 1`), which runs setters inherited from a base class and ignores `declare`-free redeclarations.

**Now (default `true` when `target` ≥ ES2022, i.e. always with TS 6/7 defaults).** Fields use ECMAScript `[[Define]]` semantics (`Object.defineProperty`), which shadows base-class accessors and initialises fields _after_ the base constructor runs. **Pitfall:** code that redeclares a base-class property in a subclass just to narrow its type (`name: string` over a base accessor) now overwrites the accessor; use `declare name: string;` for type-only redeclaration.

### 2.4 Configuration resolution

1. `tsc -p dir` reads `dir/tsconfig.json`; without `-p`, `tsc` walks up from the current directory.
2. `extends` (a path, a package name, or an array of them since 5.0) is resolved first; the child's `compilerOptions` are merged over the parent's _per option_, while `files`, `include` and `exclude` are _replaced_, not merged. Relative paths in a config are resolved relative to the file that declares them.
3. `include` selects files by glob; `exclude` only filters `include` (an imported file is still part of the program even if excluded). `files` lists exact roots.
4. `--showConfig` prints the effective, merged configuration: the test `--showConfig prints the effective config after extends merging` shows `strict: false` arriving from `config/base.json`. `--explainFiles` prints why each file is in the program (root, import, `lib` reference, `types` entry), and `--listFilesOnly` prints the list without checking. These three flags answer most "why is this file checked / why does this option apply" questions.

### 2.5 Incremental builds

With `incremental` (implied by `composite`), `tsc` writes a `.tsbuildinfo` file recording each file's version hash, its _declaration signature_ (a hash of its public `.d.ts` surface), the options, and the diagnostics. On the next run, files whose hash is unchanged are skipped; a changed file whose declaration signature is unchanged does not force its importers to be re-checked. The test `incremental builds` runs the same build twice and asserts that the second run emits nothing (`--listEmittedFiles` is empty). TS 7's `--watch` uses the same information with a new file watcher (a Go port of Parcel's watcher, per the release post).

**Failure modes.** Deleting `outDir` but not the `.tsbuildinfo` makes `tsc` believe the outputs are current (it emits nothing; asserted by the test `failure mode: deleting outDir …`): delete both, or put `tsBuildInfoFile` inside `outDir`. Changing a dependency in `node_modules` that is not a tracked input can leave stale diagnostics; CI should start from a clean state.

---

## 3. TypeScript 7: the native compiler

### 3.1 What changed and why

TypeScript 7.0 (npm `typescript@7.0.2`, published 2026-07-08) is a **port** of the compiler from TypeScript to Go. It was a port rather than a rewrite: the Go code mirrors the structure of the JavaScript code base so that type-checking results stay compatible with 6.0. The release announcement reports full-build speed-ups of 7.7× to 11.9× at the default of four checkers (for example the VS Code repository: 125.7 s → 10.6 s) and lower memory use (VS Code: 5.2 GB → 4.2 GB).

The speed comes from two sources:

1. **Native code.** Go compiles ahead of time; there is no JIT warm-up and object layout is compact.
2. **Shared-memory parallelism.** Go has goroutines and shared memory. JavaScript workers do not share heaps, so the 6.0 compiler could not parallelise the checker without copying the whole program. In 7.0, parsing and binding run in parallel per file, and type checking is split across **N checker instances** that share the immutable program.

```mermaid
flowchart TB
    P["Program (immutable ASTs + symbols, shared)"]
    P --> C1["Checker 1<br/>files 1, 5, 9…"]
    P --> C2["Checker 2<br/>files 2, 6, 10…"]
    P --> C3["Checker 3"]
    P --> C4["Checker 4"]
    C1 & C2 & C3 & C4 --> D["Merged diagnostics<br/>(stable ordering)"]
```

Each checker owns its own type cache, so a type used by files on two checkers may be computed twice. That is the memory/CPU trade-off behind the flag.

### 3.2 The new CLI knobs

| Flag | Meaning | Default |
| --- | --- | --- |
| `--checkers <n>` | Number of type-checker workers per project. Experimental. | 4 |
| `--builders <n>` | Number of project-reference projects built in parallel under `tsc -b`. Experimental. | Number of logical CPU cores (or 1 when `--singleThreaded`) |
| `--singleThreaded` | One checker; parsing and emit on one thread. Useful for profiling and reproducible traces. | off |
| `--ignoreConfig` | Allow `tsc file.ts` when a `tsconfig.json` is present. Without it, 7.0 reports **TS5112**. | off |

The test `--checkers and --singleThreaded are accepted` runs both. Speed-ups are hardware-dependent, so the track records performance numbers as information, not as assertions.

### 3.3 Determinism: `stableTypeOrdering`

The 6.0 checker assigned type IDs in the order types were created, and union members were printed in ID order. With parallel checkers, creation order depends on scheduling, so 7.0 orders types by a stable key. The option `stableTypeOrdering` is always active in 7.0; while setting `"stableTypeOrdering": false` is accepted silently for compatibility with 6.0 migration configs, the parallel pipeline ignores disabling it. TS 6.0 offers the same flag so you can preview 7.0's ordering before migrating.

**Failure mode:** snapshot tests of `.d.ts` output or of error messages churn on upgrade because union members print in a different order (`"b" | "a"` becomes `"a" | "b"`). Regenerate the snapshots in a dedicated commit.

### 3.4 Editor integration

The 7.0 language server speaks the Language Server Protocol (LSP) directly and is multi-threaded. In 6.x, editors talked to `tsserver` over a TypeScript-specific protocol, and **language-service plugins** (CSS-modules plugins, the Next.js plugin, Vue/Volar, Angular template checking) were loaded into `tsserver`. 7.0 has no plugin system, so those tools only work against 6.0 until 7.1's content mappers land (see §5).

When the editor shows stale types after a branch switch, restart the language server (VS Code: "TypeScript: Restart TS Server", or the "Disable/Enable TypeScript 7 Language Server" commands of the TS 7 extension).

Hover introspection still works the same way, and course material uses the _twoslash_ convention `// ^?` to show what the editor would display:

```ts
const user = { id: 'usr_102', loginCount: 42 };
user.loginCount;
//   ^? (property) loginCount: number
```

JSDoc on declarations (`@deprecated`, `@example`, `@param`) is surfaced in hovers and completions; `@deprecated` renders the symbol struck through.

---

## 4. Defaults and removals: TS 5.x → 6.0 → 7.0

TypeScript 6.0 (2026-03-23) was the last JavaScript-based compiler and a **transition release**: it changed defaults and deprecated options. TypeScript 7.0 turns every 6.0 deprecation into a **hard error**.

### 4.1 Changed defaults (since 6.0, kept in 7.0)

| Option | 5.x default | 6.0 / 7.0 default | Consequence |
| --- | --- | --- | --- |
| `strict` | `false` | `true` | A bare `tsconfig.json` is strict. |
| `module` | `commonjs` (depending on `target`) | `esnext` | Set `nodenext` for Node packages, `preserve` for bundlers. |
| `target` | `es5` | Latest stable ES year (6.0: `es2025`) | Less down-levelling by default. |
| `types` | All of `node_modules/@types/*` | `[]` | `process`, `Buffer`, `describe` become "Cannot find name". Omit `types` or set `typeRoots` to restore auto-inclusion. |
| `rootDir` | Common directory of all inputs | The directory containing `tsconfig.json` | Emit layout can change; 7.0 reports **TS5011** if the inferred common directory differs. |
| `noUncheckedSideEffectImports` | `false` | `true` | `import "./styles.css"` needs a declaration (**TS2882**). |
| `libReplacement` | `true` | `false` | `@typescript/lib-*` packages are no longer picked up implicitly. |
| `stableTypeOrdering` | n/a | `true` (cannot be disabled in 7.0) | Union print order changes. |

### 4.2 Removed in 7.0 (deprecated in 6.0)

`target: es5`, `downlevelIteration`, `moduleResolution: node`/`node10`/`classic`, `module: amd`/`umd`/`systemjs`/`none`, `baseUrl`, `outFile`, `esModuleInterop: false`, `allowSyntheticDefaultImports: false`, `alwaysStrict: false`, the `module` keyword for namespaces (`module Foo {}` → `namespace Foo {}`), and import `assert { … }` (use `with { … }`).

The fixture [`removed-options/`](../examples/01-toolchain/fixtures/removed-options/tsconfig.json) shows the exact diagnostics: **TS5102** "Option 'baseUrl' has been removed" (with the hint `"paths": {"*": ["./*"]}`) and **TS5108** "Option 'moduleResolution=node10' has been removed" for each removed _value_.

### Then vs now: project configuration

**Then (TS ≤ 5.9).** A `tsconfig.json` restated almost everything, because the defaults were tuned for 2012-era ES5 scripts:

```jsonc
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "esModuleInterop": true,
    "skipLibCheck": true,
    "baseUrl": ".",
    "paths": { "@/*": ["src/*"] },
  },
}
```

**Now (TS 6.0/7.0).** State only what differs from the defaults:

```jsonc
{
  "compilerOptions": {
    "module": "nodenext",
    "types": ["node"],
    "rootDir": "./src",
    "outDir": "./dist",
    "paths": { "@/*": ["./src/*"] },
    "noUncheckedIndexedAccess": true,
    "skipLibCheck": true,
  },
}
```

**Why it changed.** The old defaults silently produced weak configurations (non-strict, ambient `@types` pollution, CommonJS emit). With the Go port the team also dropped options whose semantics were costly to port (`baseUrl` resolution, `node10` resolution, ES5 lowering).

**Migration steps.**

1. Upgrade to 6.0 first. Fix every deprecation warning instead of silencing it with `"ignoreDeprecations": "6.0"`. Turn on `stableTypeOrdering` in 6.0 to see 7.0's ordering early.
2. Add `"types": [...]` explicitly (`node`, test-runner globals).
3. Replace `baseUrl` + `paths` with `paths` entries that start with `./`.
4. Replace `moduleResolution: node` with `nodenext` (Node packages) or `bundler` (apps built by Vite/esbuild).
5. Set `rootDir` if your sources live in a subdirectory and you emit.
6. Add ambient declarations for side-effect imports of non-code assets (`declare module "*.css";`).
7. Switch to 7.0 for `tsc`. Keep 6.0 for tools that need the API (§5).

**Pitfalls of mixing.** A monorepo that upgrades one package to 7.0 while a shared base config still has `baseUrl` breaks _every_ package at once, because the error is reported on the shared config. Upgrade the base config first. Running 6.0 and 7.0 side by side is supported, but they must read the same `tsconfig.json`, so that config must be valid for 7.0.

---

## 5. No classic API in 7.0, and the 6.0 bridge

### 5.1 What "no API" means precisely

In 5.x/6.x, `import ts from "typescript"` gave you the whole compiler: `ts.createProgram`, `ts.transpileModule`, the language service. Linters (typescript-eslint), framework checkers (vue-tsc/Volar, Angular), documentation tools and codemods are built on it.

In 7.0.2 the package's main entry exports only `version` and `versionMajorMinor`. The test `TS 7 has no classic programmatic API on the main entry point` asserts that `createProgram` and `transpileModule` are `undefined`. The `package.json` `exports` map does contain `./unstable/sync`, `./unstable/async`, `./unstable/ast` and similar subpaths: an **unstable** API over the native process, not covered by the announcement and not meant for production tools. The 7.1 beta (2026-10-20) promotes a new API to `typescript/sync`, `typescript/async`, `typescript/fs`, `typescript/ast`, `typescript/ast/is` and `typescript/ast/factory`, with `Disposable` `API` and `Program` objects:

```ts
// TypeScript 7.1 beta (preview, not taught as current): the new API
import { API } from 'typescript/sync';
using api = new API();
using program = api.createProgram(fileNames, options);
const result = program.emit();
```

It is a _different_ API. Code written against `ts.createProgram` from 6.0 does not port mechanically.

### 5.2 The bridge: `@typescript/typescript6`

`@typescript/typescript6@6.0.2` re-exports the 6.0 API and ships the 6.0 compiler as a binary named `tsc6`. Two installation patterns:

```jsonc
// A: tools that import "typescript" get 6.0; you still get the 7.0 tsc via a second alias
{
  "devDependencies": {
    "typescript": "npm:@typescript/typescript6@^6.0.2",
    "@typescript/native": "npm:typescript@^7.0.2",
  },
}
```

```jsonc
// B: keep "typescript" at 7.0 and add the bridge for one tool that accepts a custom compiler path
{
  "devDependencies": {
    "typescript": "7.0.2",
    "@typescript/typescript6": "6.0.2",
  },
}
```

Pattern A is what the 7.0 announcement describes for API consumers such as typescript-eslint 8.x, which resolve `typescript` by package name. Type-check with 7.0 in CI (`tsc`), lint with the 6.0 API. Both read the same `tsconfig.json`.

**Failure mode:** with pattern A, a script named `tsc` in `package.json` now resolves to whichever package's `bin` wins the `node_modules/.bin/tsc` link. Call the binaries explicitly (`tsc6` for 6.0, or `npx tsc` / the direct 7.0 binary path) and verify `tsc --version` in CI.

### 5.3 What still needs 6.0 (as of 7.0.2)

| Tool category | Why | 7.x path |
| --- | --- | --- |
| typescript-eslint type-aware rules | Uses the 6.0 program/checker API | Bridge (pattern A) |
| Vue (`vue-tsc`/Volar), Svelte, Astro, MDX | Map non-TS files into virtual TS via the API or plugins | 7.1 `contentMappers` + `--runExternalCode` (beta) |
| Angular template type checking | API | Bridge |
| Language-service plugins (CSS modules, Next.js TS plugin) | `tsserver` plugin system | None in 7.0; content mappers in 7.1 for file-type mapping |
| `ts-morph`, custom transformers, `ttypescript`-style patches | API / transformer hooks | Bridge; transformer hooks are not planned for the native compiler; use the 6.0 bridge |

---

## 6. Executing TypeScript: who strips the types?

```mermaid
flowchart LR
    TS[".ts source"] --> NODE["node file.ts<br/>(strip-only, Node 26)"]
    TS --> TSX["tsx / esbuild<br/>(transform, per file)"]
    TS --> BUNDLER["Vite / Rolldown / esbuild<br/>(bundle, per file)"]
    TS --> TSC["tsc<br/>(check + emit)"]
    TSC --> JS[".js + .d.ts"]
    NODE & TSX & BUNDLER --> RUN["Runs or bundles<br/>WITHOUT type checking"]
    TSC --> CI["CI gate: tsc --noEmit"]
```

### 6.1 Node's built-in type stripping

Node 26 executes `.ts` files directly: `node file.ts`. `process.features.typescript` is `"strip"`. Node replaces type syntax with whitespace (so positions and stack traces stay correct without source maps) and refuses anything non-erasable with `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX` (the test `Node 26 strips types but refuses non-erasable syntax at runtime` runs an `enum` file and asserts the error). Rules that follow from strip-only execution:

- Imports must carry the real extension: `import { x } from "./util.ts"`. Set `allowImportingTsExtensions` (with `noEmit`) or `rewriteRelativeImportExtensions` (when `tsc` emits, it rewrites `.ts` → `.js`).
- Type-only imports must say so (`import type`), otherwise Node tries to import a binding that does not exist at runtime. `verbatimModuleSyntax` enforces this.
- No `enum`, value `namespace`, parameter properties or `import =`. `erasableSyntaxOnly` enforces this at check time.
- `tsconfig.json` is **not read** by Node. `paths` aliases do not work at runtime; use package.json `imports` (`#/…` subpath imports, supported by TS 6.0+ under `nodenext`/`bundler`).

Node 26.12.1 accepts `--experimental-strip-types` as a no-op and `--no-strip-types` to turn stripping off. It **rejects** `--experimental-transform-types` (verified locally: "bad option"). Earlier Node releases (22.7 through 23.5) used that flag to transform enums and namespaces before it was removed in favor of strict stripping. The deep treatment of Node's loader belongs to the [`technologies/nodejs` track](../../../technologies/nodejs/modules/03-modules-and-packages.md#7-typescript-type-stripping).

### 6.2 `tsx` and bundlers

`tsx` (4.23.x) runs TypeScript through esbuild, so it supports non-erasable syntax, `paths` and extensionless imports. It is still useful for scripts in codebases that use `enum`s. Bundlers (Vite, Rolldown, esbuild) transpile per file in the same way.

**Rule:** none of these check types. The only type checker is `tsc` (or the editor's language server, which runs the same checker). Every pipeline needs a `tsc --noEmit` (or `tsc -b`) gate in CI.

### Then vs now: running a TypeScript script

|  | Then (Node ≤ 22.5, TS ≤ 5.7) | Now (Node 26, TS 7) |
| --- | --- | --- |
| Command | `ts-node script.ts` or `tsx script.ts` | `node script.ts` |
| Non-erasable syntax | Supported | Rejected; enforce `erasableSyntaxOnly` |
| Import specifiers | Extensionless or `.js` | `.ts` (with `allowImportingTsExtensions` or `rewriteRelativeImportExtensions`) |
| Type checking | ts-node checked by default (slow); tsx never | Never at runtime; `tsc` in CI |

Migration: enable `erasableSyntaxOnly` and `verbatimModuleSyntax`, fix the reported constructs (enums → `as const` objects, see [Module 05](./05-classes-mutability-and-ts-only-syntax.md)), rename imports to `.ts`, replace `paths` with `imports`. Pitfall: mixing `tsx` locally with `node` in production hides `enum` usage until deploy. Run the same command in both places.

---

## 7. Production failure modes

1. **"Cannot find name 'process'" after upgrading.** `types` defaults to `[]` since 6.0. Add `"types": ["node"]` (plus test globals such as `"vitest/globals"` if you use them). Proven by the `ts7-defaults` fixture.
2. **"Cannot find module or type declarations for side-effect import of './index.css'" (TS2882).** `noUncheckedSideEffectImports` is on by default. Add `declare module "*.css";` in a `.d.ts` that the program includes. 7.1 adds attribute-aware ambient modules: `declare module "*" with { type: "css" } { … }`.
3. **The whole monorepo breaks at once on 7.0.** A shared base config still has `baseUrl` or `moduleResolution: "node"`. These are errors, not warnings.
4. **Emit lands in `dist/src/…` or `tsc` fails with TS5011.** `rootDir` now defaults to the config directory. Set `rootDir` explicitly.
5. **Lint or Vue type-checking silently uses a different compiler.** Those tools import `typescript` and need the 6.0 API. Pin the bridge deliberately and print both versions in CI.
6. **Code works under `tsx`, crashes under `node`.** Non-erasable syntax or extensionless imports. Enforce `erasableSyntaxOnly` + `verbatimModuleSyntax` in `tsconfig.json`.
7. **CI is green but production throws a `TypeError`.** The pipeline transpiles with a bundler and never runs `tsc`. Add the `tsc --noEmit` gate.
8. **Decorator metadata disappears.** `emitDecoratorMetadata` needs type information, so per-file transpilers cannot produce it. 7.0's `tsc` still supports `experimentalDecorators` and `emitDecoratorMetadata` (verified by compiling a fixture), but esbuild/Node stripping do not emit metadata.

---

## 8. Version history (compiler and toolchain)

| Version | Date | Relevant change for practitioners |
| --- | --- | --- |
| 5.0 | 2023-03 | Standard (TC39) decorators, `const` type parameters, `verbatimModuleSyntax`, `moduleResolution: bundler` |
| 5.5 | 2024-06 | Inferred type predicates, `isolatedDeclarations` |
| 5.7 | 2024-11 | `rewriteRelativeImportExtensions` |
| 5.8 | 2025-02 | `erasableSyntaxOnly`, `--module node18` |
| 6.0 | 2026-03-23 | Last JS-based compiler; new defaults (`strict`, `types: []`, `rootDir`, …); deprecations; `stableTypeOrdering` preview; `es2025` target |
| 7.0 | 2026-07-08 (npm publish of 7.0.2) | Native Go compiler; deprecations become errors; no classic API; `--checkers`/`--builders`/`--singleThreaded`; code-point-aware template literal inference |
| 7.1 beta | 2026-10-20 | New API (`typescript/sync` …), `contentMappers`, `es2026`, import attributes in ambient modules, `import source` (preview, not taught as current) |

The 5.x, 6.0, 7.0 and 7.1 rows are verified against official Microsoft TypeScript release announcements and the npm registry.

## Pseudocode: Resolving an `extends` Chain

<!-- algorithm: RESOLVE_TSCONFIG lib=../examples/lib/01-tsconfig-resolution.ts#resolveTsConfig -->

The resolution rule from §2.4 is a recursive fold over the `extends` chain. The reference implementation is [`examples/lib/01-tsconfig-resolution.ts`](../examples/lib/01-tsconfig-resolution.ts) and is covered by [`tsconfig-resolution.test.ts`](../examples/01-toolchain/tsconfig-resolution.test.ts).

```text
RESOLVE_TSCONFIG(config, load)
 1  result ← { compilerOptions: {}, files: [], include: [], exclude: [] }
 2  for each specifier in EXTENDS_LIST(config)   // declaration order, left to right
 3      parent ← RESOLVE_TSCONFIG(load(specifier), load)
        // invariant: every earlier parent is fully flattened into result before the next one is applied
 4      result ← APPLY_LAYER(result, parent)
        // invariant: compilerOptions merge per key, while files/include/exclude are replaced only when the layer defines them
 5  return APPLY_LAYER(result, config)
```

**Invariants and correctness.** The fold invariant holds because each parent is flattened before `APPLY_LAYER` runs, so later parents and finally the leaf config overwrite earlier per-option values; `files`, `include`, and `exclude` are taken from the nearest layer that declares them, matching TypeScript's replacement rule. A `stack` set rejects cycles before the recursive call so the fold terminates.

**Complexity.** $O(P \cdot K)$ time for $P$ configs and $K$ option keys, $O(P \cdot K)$ output space (memoising loaded configs reduces repeated work to $O(C)$ loads).

**Optimizations:** Cache `load(specifier)` results by specifier to turn repeated diamonds from exponential into linear time, trading cache invalidation when a parent config changes on disk; store the option map as a flat object per layer and merge once instead of copying the whole map per parent, trading a mutable builder for fewer allocations.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Node upgrades reject the old type-transform flag before any script runs**

- **Naive assumption / failure mode:** A pipeline that relied on Node 22.7–23.5's `--experimental-transform-types` to execute enums and namespaces assumes the same launch command keeps working after the runtime is upgraded to Node 26.
- **Mechanism and observable signal:** Node 26.12.1 accepts `--experimental-strip-types` as a no-op and `--no-strip-types`, but rejects `--experimental-transform-types` as a bad option, so the process exits during argument parsing before the entry module loads and logs no application startup line.
- **Production practice and trade-off:** Pin the runtime in `mise.toml`, enable `erasableSyntaxOnly`, replace enums with `as const` objects plus derived unions, and run the production command in CI; the rewrite removes an entire runtime mode at the cost of touching legacy syntax.

**Case 2: Single-file smoke checks silently bypass the project configuration**

- **Naive assumption / failure mode:** A developer runs `tsc smoke.ts` next to a `tsconfig.json` expecting the same `strict`, `lib`, and path settings as the project build, and treats a successful run as a project-level check.
- **Mechanism and observable signal:** Since 7.0, passing files on the command line while a `tsconfig.json` is present is refused with **TS5112** unless `--ignoreConfig` is supplied; adding `--ignoreConfig` then checks the file with _default_ options rather than the project's options, so the result differs from `tsc -p .`.
- **Production practice and trade-off:** Keep CI on `tsc -p .` or `tsc --noEmit` and use `--ignoreConfig` only for deliberate isolated probes, accepting that an isolated file check cannot validate project-wide module resolution or path aliases.

**Case 3: `importHelpers` turns lowered syntax into an undeclared runtime dependency**

- **Naive assumption / failure mode:** A library enables `importHelpers: true` to shrink emitted output, assuming the compiler-injected helper imports resolve like ordinary JavaScript and forgetting to declare the runtime package.
- **Mechanism and observable signal:** Lowering for targets below `esnext` imports helpers from `tslib` instead of inlining them; packing the package without a `tslib` dependency makes consumer imports fail with module-not-found errors at runtime even though `tsc` compiled cleanly.
- **Production practice and trade-off:** Either leave helpers inlined per file or declare `tslib` as a runtime dependency and verify the packed artifact; this trades a small bundle-size saving for an extra dependency that must track every consumer's module resolution.

## Expert and Niche Boundary Cases

- **Cross-file `const enum` under `isolatedModules` — Trigger:** Importing a `const enum` declared in another file while `isolatedModules` is enabled. **Observable signal:** The compiler reports **TS2748** ("Cannot access ambient const enums when 'isolatedModules' is enabled") instead of inlining a value. **Blast radius:** Per-file transpilers (esbuild, SWC, Node stripping) and published libraries cannot resolve the member value without checking the declaring file. **Decision/containment rule:** Never export `const enum` across package boundaries; use an `as const` object plus union so every consumer reads a real runtime value. Proof: [`../examples/01-toolchain/toolchain.test.ts`](../examples/01-toolchain/toolchain.test.ts) › `"const enums from another file cannot be used under isolatedModules (TS2748)"` — runs the fixture through `tsc` and asserts the diagnostic list is exactly `['TS2748']`.
- **Node 26 strips types but rejects non-erasable syntax at runtime — Trigger:** Executing a `.ts` file containing an `enum` directly with `node` instead of a transpiler. **Observable signal:** `process.features.typescript` is `'strip'` and the child process exits non-zero with `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`. **Blast radius:** Services that boot from source under Node 26 fail before any handler runs, while the same file may work under `tsx` or a bundler. **Decision/containment rule:** Enforce `erasableSyntaxOnly` in `tsconfig.json` and run the same start command in CI and production. Proof: [`../examples/01-toolchain/toolchain.test.ts`](../examples/01-toolchain/toolchain.test.ts) › `"Node 26 strips types but refuses non-erasable syntax at runtime"` — spawns `node` on the enum fixture and asserts a non-zero exit with that error code in stderr.
- **`lib` and `target` drift admits newer built-ins than the runtime — Trigger:** Type-checking with a newer `lib` while targeting or running on an older JavaScript environment. **Observable signal:** `tsc` reports **TS2550** naming the required `es2023` lib for a missing built-in instead of silently accepting the call. **Blast radius:** Code type-checks in CI but throws at runtime when the deployed runtime lacks the API the lib declaration promised. **Decision/containment rule:** Pin `lib` to the minimum supported runtime and test the emitted output on that runtime; never treat `target` as a polyfill switch. Proof: [`../examples/01-toolchain/toolchain.test.ts`](../examples/01-toolchain/toolchain.test.ts) › `"lib, not target, decides which built-ins exist (TS2550)"` — compiles the lib-mismatch fixture and asserts the exact diagnostic code and the `es2023` hint.

## Continuity

- **Next module:** [Module 02: Essential Types & Functions](02-essential-types-and-functions.md) builds on the erasure model and compiler defaults with the primitive, function, promise, and iterator types used throughout the course.
- **Study path:** Stop 1 and entry point of the core sequence in [STUDY-PATH.md](../STUDY-PATH.md#ordered-route).
- **Cross-track ownership:** [nodejs · Module 03 §7: TypeScript type stripping](../../../technologies/nodejs/modules/03-modules-and-packages.md#7-typescript-type-stripping) owns Node's type-stripping loader mechanics; this track adds compiler flags, `erasableSyntaxOnly`, and TS 7 diagnostic behaviour.
- **Cross-track ownership:** [javascript · Module 08 §6: Package `exports` and conditions at runtime](../../../languages/javascript/modules/08-modules.md#6-package-exports-and-conditions-at-runtime) owns runtime ESM resolution and export conditions; this track adds the compiler's `moduleResolution` and emit semantics.
- **Cross-track ownership:** [javascript · Module 09 §5: Decorators (Stage 2.7, runtime semantics)](../../../languages/javascript/modules/09-metaprogramming.md#5-decorators-stage-27-runtime-semantics) owns decorator runtime order and lowering; this track adds legacy versus standard decorator typing and metadata emit flags.

## Interview Drill

<details><summary>1. Why can esbuild compile TypeScript without type checking, and which constructs break that?</summary>

Because erasure is per-file and syntax-directed: deleting annotations needs no type information. It breaks for constructs whose emit depends on other files or on types: `const enum` (needs the member value from another file), decorator metadata (needs the parameter types), and re-exports where the transpiler cannot tell whether a name is a type. `isolatedModules`/`verbatimModuleSyntax` make the checker reject those cases so per-file transpilation is always correct.
</details>

<details><summary>2. What does <code>erasableSyntaxOnly</code> forbid, and why does it matter now?</summary>

`enum`, value-carrying `namespace`, parameter properties, `import x = require()`/`export =`, and angle-bracket type assertions. Node 26 executes `.ts` by stripping types and throws `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX` on those constructs. The flag moves that runtime failure to compile time.
</details>

<details><summary>3. TypeScript 7 is "10× faster". Where does the speed come from?</summary>

Native ahead-of-time compiled Go instead of JIT-compiled JavaScript, and shared-memory parallelism: parsing/binding per file in parallel, and type checking split across several checker instances (`--checkers`, default 4) that share the immutable program. The reported range is 7.7×–11.9× at four checkers on real repositories.
</details>

<details><summary>4. Your team upgrades to TS 7 and typescript-eslint stops working. Why, and what do you do?</summary>

typescript-eslint uses the compiler API (`ts.createProgram`, the checker). 7.0's `typescript` package has no classic API (only `version` on the main entry). Install the bridge: `"typescript": "npm:@typescript/typescript6@^6.0.2"` so API consumers get 6.0, and retain a distinct package dependency or alias to execute the native 7.0 `tsc` binary directly. Both read the same `tsconfig.json`.
</details>

<details><summary>5. After upgrading, every test file reports "Cannot find name 'describe'". Explain.</summary>

Since 6.0, `types` defaults to `[]`, so global declarations from `@types/*` packages (or `vitest/globals`) are no longer included automatically. List them: `"types": ["node", "vitest/globals"]`, or import the test functions explicitly.
</details>

<details><summary>6. What is the difference between <code>target</code> and <code>lib</code>?</summary>

`target` controls syntax lowering in emitted JavaScript. `lib` controls which built-in API declarations the checker sees. Neither polyfills anything. A mismatch (high `lib`, old runtime) type-checks code that fails at runtime with "x is not a function".
</details>

<details><summary>7. Why does 7.0 need <code>stableTypeOrdering</code>, and what breaks because of it?</summary>

With parallel checkers, the order in which types are created (and therefore their internal IDs) depends on scheduling. Printing unions in ID order would make error messages and `.d.ts` output nondeterministic. 7.0 always orders by a stable key. Snapshot tests of declarations and error text change on upgrade.
</details>

<details><summary>8. Which tool type-checks in a Vite + Node-type-stripping project?</summary>

None of the runtime tools. Vite (esbuild/Rolldown) and Node only strip types. Type checking happens in the editor (language server) and must be enforced with `tsc --noEmit` (or `tsc -b` for project references) in CI.
</details>
