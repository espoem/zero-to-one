# Module 10 — Migration 1.x → 2.0, Version History, and React vs Solid

> **Executable proof:** [`examples/typescript/10-solid1-vs-solid2.test.ts`](../examples/typescript/10-solid1-vs-solid2.test.ts) installs `solid-js@1.9.17` under the npm alias `solid-js-1` **only for this comparison** and runs the same scenarios on both runtimes. (Two runtimes in one _app_ is the "Multiple Solid instances" bug of [Module 09](./09-testing-debugging-performance.md); in a test that imports them as separate namespaces it is a controlled experiment.)
>
> This module is the single home of the **React vs Solid mental-model comparison** for the whole repository. The React track ([technologies/react](../../react/README.md)) links here and owns React internals (Fiber, lanes, RSC/Flight, the React Compiler).

---

## 1. Version history

| Release | Date (npm) | What changed for practitioners |
| --- | --- | --- |
| 1.0 | 2021-06-28 | stable fine-grained reactivity, JSX compiled to DOM templates, stores, `createResource`, `<Suspense>` |
| 1.1 – 1.7 | 2021-08 → 2023-03 | incremental minors (release dates from npm; per-minor feature notes not re-verified for this track) |
| 1.8 | 2023-10-09 | de-duped streaming promise serialization for nested promises and Islands, and hydration fixes (Solid 1.8.0 changelog) |
| 1.9 | 2024-09-24 | last 1.x minor; `1.9.21` (2026-12-12) is npm `v1-latest`, maintained on the `1.x` branch |
| 2.0.0-experimental.* | 2025-02 → 2025 | `@solidjs/signals` rewrite previewed |
| 2.0.0-beta.0 → beta.33 | 2026-03-03 → 2026-08-11 | API converges: split effects, draft stores, `Loading`/`Errored`/`Reveal`, actions |
| 2.0.0-rc.0 → rc.23 | 2026-08-12 → 2026-11-16 | release candidate line |
| **2.0.0** | 2026-11-17 | first stable release; npm `latest` moves to 2.x |
| 2.0.5 | 2026-12-06 | store engine rebuilt on one signal per touched key ([Module 05 §1.1](./05-stores-and-projections.md#11-inside-the-proxy)); public store API unchanged |
| 2.0.6 | 2026-12-20 | the version this track pins |

Companion packages for the 2.0 line (verified 2026-12-26): `@solidjs/web`, `@solidjs/signals`, `@solidjs/diagnostics` at `2.0.6`; `@solidjs/compiler` and `@solidjs/babel-plugin` at `2.0.5`; `@solidjs/vite-plugin@3.0.1`; `@solidjs/router@2.0.1`; `@solidjs/meta@2.0.0`; `eslint-plugin-solid@0.20.1` ships `configs/v2` and `configs/v2-strict`. `@solidjs/testing-library` is the exception: its Solid 2 version is still `1.0.0-rc.2` on the `next` tag.

**Version discipline.** Patch releases can still change behaviour. For example, 2.0.5 made a store write visible at the flush for every reader, where some reads used to see it earlier. Pin exact versions (`"solid-js": "2.0.6"`), keep `solid-js`, `@solidjs/web` and `@solidjs/signals` on the same version, bump deliberately, and re-run the suite. This track's Module 09 suite asserts the pins.

## 2. Ecosystem compatibility

Peer ranges read from npm on 2026-12-26.

| Package | Solid 1.x line | Solid 2.0 line | Notes |
| --- | --- | --- | --- |
| `@solidjs/start` | `2.2.5` (`latest`) — peers `solid-js ^1.9.15` | **none**; use `@solidjs/vite-plugin` start mode | the 2.x _Start_ major is a Solid **1.9** package |
| `@solidjs/router` | `1.0.3` (`v1-latest`) | `2.0.1` |  |
| `vite-plugin-solid` → `@solidjs/vite-plugin` | `vite-plugin-solid@2.11.x` | `@solidjs/vite-plugin@3.0.1` | renamed |
| `@solidjs/testing-library` | `0.8.10` (`latest`) | `1.0.0-rc.2` (`next`) | install the `next` tag explicitly |
| `@solidjs/meta` | `0.29.8` (`v1-latest`) | `2.0.0` | head tags; `useHead` also in `@solidjs/web` |
| `@tanstack/solid-query` | `5.108.10` (`latest`) | `6.0.0-rc.7` | the Solid 2 line is a release candidate |
| `@tanstack/solid-router` | `1.171.1` (`latest`) | `2.0.0-rc.12` (peers `>=2.0.1 <3.0.0`) | the Solid 2 line is a release candidate |
| `@kobalte/core` | `0.13.x` | `2.1.2` |  |
| `@solid-primitives/*` | per package, e.g. `storage@4.4.3` (`solid-1`) | per package, e.g. `storage@5.0.2` | check each package |
| `@ark-ui/solid` | `5.40.3` | `6.0.0-next.0` still peers `solid-js >=1.6.0` | the open range accepts Solid 2 but does not promise support |
| Panda CSS | `jsxFramework: "solid"` |  | owned by the `panda-css` track |

Before adopting Solid 2 in production, check every dependency's peer range. A package whose `latest` is still the 1.x line (TanStack Query and Router, the testing library) needs an explicit version or tag, and an open range such as `>=1.6.0` installs cleanly without proving that the package works on Solid 2.

### 2.1 Upgrade risk register

| Risk | Likelihood | Mitigation in this track |
| --- | --- | --- |
| a patch release changes behaviour (e.g. store reads in 2.0.5) | medium | exact pins; pin-assertion test; canary job on `latest`; behavioural tests for every documented rule |
| ecosystem lags (libraries still on 1.x or on a release candidate) | high | peer-range audit (§2); overrides only with a test suite |
| docs and code disagree | medium | RFCs + installed package docs + tests as the tie-breaker; disagreements recorded in the track's review file |
| dev-only guards hide prod-only differences | low | Module 09 build-variant tests |

## 3. Migration map

Each row links to the module with the full treatment and is proved either there or in this module's suite.

| Area | 1.x (≤ 1.9) | 2.0 | Module |
| --- | --- | --- | --- |
| Imports | `solid-js/web`, `solid-js/store`, `solid-js/h`, `solid-js/html` | `@solidjs/web`, `solid-js`, `@solidjs/h`, `@solidjs/html` | 03 |
| JSX types | `jsxImportSource: "solid-js"` | `"@solidjs/web"` | 03 |
| Batching | sync writes, `batch()` | microtask commits, `flush()`; `batch` removed (proved) | 01 |
| Read after write | new value (proved) | committed value until flush (proved) | 01 |
| Write-back | `createComputed` (proved working in 1.9) | removed; `createSignal(fn)`, `createStore(fn)`, memo | 01 |
| Writes in scope | allowed | `REACTIVE_WRITE_IN_OWNED_SCOPE` (proved) | 01 |
| Nested roots | detached (proved) | owned by parent (proved) | 01 |
| Effects | one function, body tracked (proved) | `createEffect(compute, apply)`; one-arg form is `MISSING_EFFECT_FN` (proved) | 02 |
| `on()` helper | explicit deps | removed; compute half is the dependency list | 02 |
| Lifecycle | `onMount` + `onCleanup` | `onSettled(() => { …; return cleanup })` | 02 |
| Errors | `onError`, `catchError`, `<ErrorBoundary>`, `resetErrorBoundaries` | effect `error` arm, `<Errored>` (self-healing) | 02, 06 |
| Props helpers | `mergeProps`, `splitProps` | `merge` (`undefined` overrides), `omit` | 03 |
| Classes/directives | `classList`, `use:`, `on:`, `attr:`, `bool:` | `class` object/array, `ref={dir()}`, `onClick`, attributes; old forms are compile errors | 03 |
| Lists | `<For>` + `<Index>`, `indexArray` | `<For keyed>` three modes, `<Repeat>`, `mapArray` | 04 |
| Dynamic | `<Dynamic>`, `createDynamic` | `dynamic()` factory (`<Dynamic>` deprecated) | 04 |
| Context | `<Ctx.Provider>`, `T \| undefined` | `<Ctx value>`, `ContextNotFoundError`, typed `T` | 04 |
| Stores | path setters, `produce`, `createMutable`, `unwrap`, `createSelector` | draft setters, `storePath` helper, `snapshot`, `createProjection` | 05 |
| Async | `createResource`, `.loading`, `.error`, `refetch`, `mutate` | async memos/projections, `isPending`, `<Errored>`, `refresh`, optimistic + `action` | 06, 07 |
| Boundaries | `<Suspense>`, `<SuspenseList>` | `<Loading>` (+ `on`), `<Reveal>` | 06 |
| Transitions | `startTransition`, `useTransition` | built in; holds | 06, 07 |
| Full stack | `@solidjs/start` 1.x (Vinxi) | `@solidjs/vite-plugin` start mode; `@solidjs/web` server APIs | 08 |
| Tooling | `vite-plugin-solid`, `babel-preset-solid` | `@solidjs/vite-plugin`, `@solidjs/compiler` (Oxc) or `@solidjs/babel-plugin` | 03, 09 |

### 3.1 Migration procedure

1. **Inventory.** `npm ls solid-js`; list every Solid-ecosystem dependency and its 2.0 status (§2). Blockers (a UI kit with no 2.0 line) decide the timeline.
2. **Toolchain first.** Replace `vite-plugin-solid` with `@solidjs/vite-plugin`, set `jsxImportSource: "@solidjs/web"`, Node ≥ 22.12, Vite 8/9. Add `eslint-plugin-solid` `configs/v2`.
3. **Mechanical renames.** Imports, `Suspense→Loading`, `ErrorBoundary→Errored`, `SuspenseList→Reveal`, `Index→For keyed={false}`, `mergeProps→merge`, `splitProps→omit`, `unwrap→snapshot`, `onMount→onSettled`, `Ctx.Provider→Ctx`, `classList→class`, `use:x={v}→ref={x(v)}`. The compiler errors on removed namespaces and tells you the replacement.
4. **Semantic rewrites** (where bugs hide): split every effect (move reads to compute); replace `createResource` with async memos under `<Loading>`; replace `.loading` checks (first load is the boundary's job, `isPending` only for changes); move every write out of owned scopes; convert path setters; replace `createComputed`.
5. **Timing audit.** Grep for setter calls followed by reads in the same function (`setX(…); … x()`), and for tests that assert right after a write. Add `flush()` only at real imperative boundaries.
6. **SSR audit.** Remove module-scope state; move to providers and the request event (Module 08).
7. **Run the dev build and fix every diagnostic.** Never silence a code; each one names a real bug.
8. **Pin exact versions** and keep a CI job against `solid-js@latest` that is allowed to fail.

**Pitfalls of a half-migrated codebase:** two Solid versions in the bundle (dead reactivity); 1.x libraries that call `createEffect(fn)` (throws `MISSING_EFFECT_FN`); libraries that rely on synchronous reads after writes; `@solidjs/start@2` pulled in by habit.

### 3.2 Proved side by side

The comparison suite runs each scenario on `solid-js@1.9.17` and `2.0.6`:

| Scenario | 1.9 | 2.0 |
| --- | --- | --- |
| read right after a write | new value | committed value until `flush()` |
| two writes outside `batch` | computation runs per write (3 runs incl. creation + 1 batched) | one run per flush |
| `createComputed` write-back | works (`copy === 4`) | API gone; writes in owned scope throw |
| one-argument effect | tracks its body | `MISSING_EFFECT_FN` |
| nested root disposal | inner root survives | inner root disposed with parent |
| `mergeProps` vs `merge` with `undefined` | default kept (`"md"`) | `undefined` overrides |
| `splitProps` vs `omit` | two objects | one view without the keys |
| selection | `createSelector`: 2 of 100 re-run | projection: 2 of 100 re-run |
| async | `createResource`: `loading === true`, value `undefined` | no `createResource`; async memos |

(1.x **stores** cannot be loaded beside 2.0 in one project: `solid-js@1.9`'s `solid-js/store` entry imports the bare `solid-js` specifier, which resolves to 2.0 here. Store then-vs-now is therefore prose in [Module 05](./05-stores-and-projections.md#8-then-vs-now) plus 2.0-side tests.)

### 3.3 One component, migrated

```tsx
// ── Solid 1.9 ───────────────────────────────────────────────
import {
  createResource,
  createSignal,
  onMount,
  Show,
  Suspense,
  ErrorBoundary,
  mergeProps,
  For,
} from 'solid-js';
import { createStore, produce } from 'solid-js/store';

function Inbox(rawProps: { userId: string; pageSize?: number }) {
  const props = mergeProps({ pageSize: 20 }, rawProps);
  const [page, setPage] = createSignal(0);
  const [mail, { refetch, mutate }] = createResource(
    () => [props.userId, page()] as const,
    ([id, p]) => api.inbox(id, p, props.pageSize),
  );
  const [ui, setUi] = createStore({ selected: [] as string[] });
  onMount(() => (document.title = 'Inbox'));
  const archive = async (id: string) => {
    mutate((m) => m?.filter((x) => x.id !== id));
    await api.archive(id);
    refetch();
  };
  return (
    <ErrorBoundary fallback={(e) => <p>{e.message}</p>}>
      <Suspense fallback={<Spinner />}>
        <Show when={mail.loading}>refreshing…</Show>
        <For each={mail()}>
          {(m) => (
            <Row
              mail={m}
              selected={ui.selected.includes(m.id)}
              onSelect={() => setUi('selected', (s) => [...s, m.id])}
              onArchive={() => archive(m.id)}
            />
          )}
        </For>
      </Suspense>
    </ErrorBoundary>
  );
}

// ── Solid 2.0 ───────────────────────────────────────────────
import {
  createSignal,
  createStore,
  createOptimisticStore,
  action,
  refresh,
  onSettled,
  isPending,
  merge,
  For,
  Show,
  Loading,
  Errored,
} from 'solid-js';

function Inbox(rawProps: { userId: string; pageSize?: number }) {
  const props = merge({ pageSize: 20 }, rawProps); // undefined now overrides: parents must omit
  const [page, setPage] = createSignal(0);
  const [mail, setMail] = createOptimisticStore(
    () => api.inbox(props.userId, page(), props.pageSize),
    [] as Mail[],
    { key: 'id' },
  ); // reads before any await
  const [selectedIds, setSelectedIds] = createStore<Record<string, true>>({});
  onSettled(() => {
    document.title = 'Inbox';
  });
  const archive = action(function* (id: string) {
    setMail((d) => d.filter((x) => x.id !== id)); // optimistic, reverts on failure
    yield api.archive(id);
    refresh(mail);
  });
  return (
    <Errored fallback={(e) => <p>{e().message}</p>}>
      <Loading fallback={<Spinner />}>
        <Show when={isPending(() => mail.length)}>refreshing…</Show> {/* only for real changes */}
        <For each={mail} keyed={(m) => m.id}>
          {(m) => (
            <Row
              mail={m()}
              selected={selectedIds[m().id] === true} // O(1) per row
              onSelect={() =>
                setSelectedIds((d) => {
                  d[m().id] = true;
                })
              }
              onArchive={() => archive(m().id)}
            />
          )}
        </For>
      </Loading>
    </Errored>
  );
}
```

Changes and their reasons: `merge` semantics differ for `undefined`; the resource becomes an optimistic derived store (granular, reconciled by id, race-safe); `mail.loading` becomes `isPending` (true only while a _change_ is in flight — the first load is the boundary's); `onMount` → `onSettled`; path setters and `includes` (O(n) per row) become a keyed map; the manual `mutate` + `refetch` becomes an action that reverts on failure; boundaries are renamed and the error accessor is called (`e()`).

### 3.4 Search patterns for a migration audit

Grep for these in a 1.x codebase; each hit is a decision, not a blind replacement.

| Pattern | Why it matters in 2.0 |
| --- | --- |
| `from "solid-js/web"`, `"solid-js/store"` | import moves |
| `createEffect\(\(\) =>` with no second argument | must become compute + apply; reads move to compute |
| `batch\(` | delete; check reads that follow |
| `set\w+\([^)]*\);\s*\n?.*\b\w+\(\)` (setter then read) | read lags the write now |
| `createResource` / `.loading` / `.error` / `refetch` / `mutate` | async memo + boundaries + `isPending` + actions |
| `onMount` | `onSettled`; check for code that relied on running before async data |
| `mergeProps\(` with optional props | `undefined` now overrides |
| `splitProps\(` | `omit` + direct reads |
| `classList=` / `use:` / `on:` / `attr:` / `bool:` | compile errors in 2.0 |
| `tabIndex`, `readOnly`, `maxLength` … | lowercase attributes |
| `<Index` | `<For keyed={false}>`; callback args swap |
| `Suspense` / `SuspenseList` / `ErrorBoundary` | rename; revalidation no longer re-suspends |
| `\.Provider` | `<Ctx value>` |
| `createSelector` | projection |
| `setStore\("` (path setter) | draft setter or `storePath` |
| `createComputed` / `createMutable` / `produce` | removed |
| module-level `createStore` / `createSignal` in SSR apps | request-shared state: move into providers |
| `@solidjs/start` in package.json | 2.x is Solid 1.9: plan a move to start mode |

### 3.5 Full-stack migration: SolidStart 1 → start mode

```mermaid
flowchart LR
  A["SolidStart 1.x app (Vinxi, app.config.ts, file routes, 'use server')"] --> B["upgrade to solid-js 2 + @solidjs/vite-plugin"]
  B --> C["vite.config: solid({ start: true, ssr: true, serverFunctions: true })"]
  C --> D["router: @solidjs/router 2.0-next (setup hook for per-request router)"]
  D --> E["middleware → start.middleware; event.locals typing via RequestEventLocals"]
  E --> F["entry-server/client → generated entries (or authored ones passing context.nonce)"]
  F --> G["deploy: dist/server/server.js handleRequest / fetch, or start.node"]
```

Notes: `"use server"` functions keep working (compiled by the plugin), but their imports move (`@solidjs/web` response helpers, `getRequestEvent`); `<HttpStatusCode>`/`<HttpHeader>` become `httpStatus()`/`httpHeader()`; SolidStart's `clientOnly` comes from `@solidjs/web`; API routes become middleware or server functions with `GET`. Because the router 2.0 line is still `next`, budget for API changes there.

## 4. React 19 vs Solid 2: the mental models

React (19.3.1 on npm, 2026-10-28) and Solid share JSX, components, context, Suspense-like boundaries and actions, so code _looks_ alike. The execution models are opposites.

### 4.1 Unit of re-execution

|  | React 19 | Solid 2 |
| --- | --- | --- |
| What re-runs on state change | the **component function** (and, by default, its children) | only the **bindings, memos and effects** that read the changed signal |
| Component body | a render function, called many times | a setup function, called **once** |
| Reconciliation | diff a new element tree against the previous one (Fiber) | none for updates; fine-grained bindings write the DOM directly; lists use keyed mapping |
| Dependencies | declared (`useEffect(fn, [a, b])`, `useMemo`) or inferred by the React Compiler | recorded automatically when read |
| Memoisation | needed to stop re-render cascades (`memo`, `useMemo`, `useCallback`, or the React Compiler) | rarely needed; memos are for expensive or shared derivations |
| Stale closures | a classic bug (closures capture one render's values) | not a thing: accessors always read the current value |
| Hooks rules | call order must be stable; no hooks in conditions | primitives can be created anywhere under an owner |
| Props | plain values, destructuring is idiomatic | getters; destructuring breaks reactivity |
| Conditionals/lists | `cond && <X/>`, `array.map` | `<Show>`, `<For>` (body runs once) |

### 4.2 Execution trace of one click

The same counter, `count` → `<p>{count}</p>` plus a sibling `<Expensive />`:

```mermaid
sequenceDiagram
  participant E as click
  participant R as React 19
  participant S as Solid 2
  E->>R: setCount(c + 1)
  R->>R: schedule render (lane), re-run Counter()
  R->>R: re-run children unless memoized (Expensive)
  R->>R: diff new elements vs old (reconcile)
  R->>R: commit: p.textContent = "1"#59; run effects whose deps changed
  E->>S: setCount(c => c + 1)  (staged)
  S->>S: microtask flush: mark p's text binding dirty
  S->>S: re-run that one binding: p.textContent = "1"
  Note over S: Counter() and Expensive() do not run
```

Cost model: React's update cost grows with the size of the re-rendered subtree (bounded by memoisation); Solid's grows with the number of affected bindings. Solid pays more up front per binding (graph nodes) and less per update.

### 4.3 Async, transitions and actions

|  | React 19 | Solid 2 |
| --- | --- | --- |
| Async read | `use(promise)` inside a component, with `<Suspense>`; promise identity must be stable across renders (cache it) | async memo; the accessor is the API; identity handled by the graph |
| Loading UI | `<Suspense fallback>`; a transition keeps old UI, otherwise the fallback re-appears | `<Loading>` covers first load only; revalidation keeps content; `on` re-arms deliberately |
| Pending UI | `useTransition` → `isPending`, `useDeferredValue` | `isPending(() => x())`, `latest`, `createDeferred` |
| Transitions | opt-in (`startTransition`) | every write that leads to async is held (built in) |
| Mutations | Actions (`<form action>`, `useActionState`), `useOptimistic` | `action(function*)`, `createOptimistic`/`createOptimisticStore`, `refresh`, `affects`, `until` |
| Errors | error boundaries (class components or framework wrappers) | `<Errored>` with `reset`; self-healing |
| Server | RSC + Flight protocol, `"use client"` boundaries, Server Functions | server functions (`"use server"`), streaming SSR + hydration; experimental server components without `"use client"` |

### 4.3.1 Same feature, two runtimes: a filtered list

```tsx
// React 19
function Products({ items }: { items: Product[] }) {
  const [q, setQ] = useState('');
  const deferredQ = useDeferredValue(q);
  const visible = useMemo(
    () => items.filter((p) => p.name.includes(deferredQ)),
    [items, deferredQ],
  );
  return (
    <>
      <input value={q} onChange={(e) => setQ(e.target.value)} />
      <List items={visible} stale={q !== deferredQ} />{' '}
      {/* List re-renders; memo(List) to stop children */}
    </>
  );
}

// Solid 2
function Products(props: { items: Product[] }) {
  const [q, setQ] = createSignal('');
  const visible = createMemo(() => props.items.filter((p) => p.name.includes(q())));
  return (
    <>
      <input value={q()} onInput={(e) => setQ(e.currentTarget.value)} />
      <For each={visible()}>{(p) => <Row product={p} />}</For>{' '}
      {/* rows for unchanged products are kept */}
    </>
  );
}
```

In React every keystroke re-renders `Products` and, without memoisation, `List` and its rows; `useDeferredValue` keeps typing responsive by rendering the expensive part at lower priority. In Solid a keystroke re-runs one memo; `<For>` keeps rows for products that stay visible and creates/disposes only the difference, so deferral is rarely needed for this size. For an expensive _async_ filter, `createDeferred` plays `useDeferredValue`'s role.

### 4.3.2 Memoisation, compared

| Concern | React 19 (+ Compiler) | Solid 2 |
| --- | --- | --- |
| avoid recomputing a derived value | `useMemo` / compiler auto-memoisation | `createMemo` (only when expensive or shared) |
| avoid re-rendering a child | `memo(Child)` / compiler | not applicable: children don't re-render |
| stable callbacks | `useCallback` / compiler | not applicable: closures are created once |
| skip effect re-runs | dependency array equality | memo cut-off before the effect |
| list rows | `key` + `memo(Row)` | keyed `<For>`; rows are created once per key |

### 4.3.3 Server rendering models

|  | React 19 (RSC) | Solid 2 |
| --- | --- | --- |
| Server/client split | `"use client"` marks client modules; everything else may be a Server Component | everything is isomorphic by default; `"use server"` marks server functions; server components (experimental) are functions _returned_ from server functions, no `"use client"` |
| Wire format | Flight protocol (serialized element tree + client references) | streamed HTML fragments + seroval data records; server components stream HTML ("single copy": content as HTML, values as data) |
| Hydration | client components hydrate; server output is not re-rendered on the client | whole tree hydrates (components re-run once, DOM claimed by `_hk`); server-component frames are adopted without re-running |
| Mutations | Server Functions / Actions + `useActionState`, `useOptimistic` | server functions + `action()` + optimistic primitives |
| Framework | Next.js and others own routing/serving | `@solidjs/vite-plugin` start mode + router |

React internals (Fiber, lanes, Flight) are owned by the [React track](../../react/README.md); this table is the comparison only.

### 4.4 When each wins

- **Solid** shines when updates are frequent and localized (dashboards, editors, real-time data), when bundle and runtime overhead matter, and when the team accepts its rules (no destructuring, control-flow components, read-lag semantics).
- **React** wins on ecosystem breadth, hiring, mature RSC tooling (Next.js), React Native, and when the React Compiler removes most manual memoisation.

### 4.5 Translation table for React developers

| React habit | Solid 2 equivalent | Trap |
| --- | --- | --- |
| `const [x, setX] = useState(0)` | `const [x, setX] = createSignal(0)` | read with `x()`; reads lag writes |
| `useMemo(() => f(a), [a])` | `createMemo(() => f(a()))` | no dependency array |
| `useEffect(() => { sub(); return unsub }, [a])` | `createEffect(() => a(), (v) => { sub(v); return unsub })` | reads in compute, effects never compare |
| `useEffect(() => {...}, [])` | `onSettled(() => { …; return cleanup })` |  |
| `useRef` | `let el; <div ref={el} />` or a ref callback | refs run before attach |
| `{cond && <X/>}` / early return | `<Show when={cond()}>` | early returns run once |
| `items.map(i => <Row key={i.id} />)` | `<For each={items()} keyed={(i) => i.id}>` | callback body runs once per row |
| `function C({ title })` | `function C(props)` + `props.title` | destructuring freezes |
| `<Ctx.Provider value>` | `<Ctx value>` | default-less context throws |
| `use(promise)` + `<Suspense>` | async memo + `<Loading>` |  |
| `useOptimistic` | `createOptimistic` inside an `action` |  |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: A narrow ecosystem peer blocks the upgrade**

- **Naive assumption / failure mode:** A team upgrades `solid-js` and expects every ecosystem package's peer range to widen with it, or adds an npm override without testing the pinned package on the new version.
- **Mechanism and observable signal:** A peer range that excludes the new version (a library still on `^1.9`, or a prerelease that pins one exact version) conflicts at install time; an override silences the resolver but can leave the package running against behaviour it was not built for, or put two Solid copies in the graph.
- **Production practice and trade-off:** Audit peer ranges before bumping, keep the pins exact, and adopt overrides only with a behavioural test suite covering the pinned package; waiting for the library delays the upgrade but avoids an untested combination.

**Case 2: Textual migration grep misses rewritten effects**

- **Naive assumption / failure mode:** A migration audit relies on a regex such as `createEffect\(\(\) =>` to find every 1.x effect and assumes a clean search means all effects were converted.
- **Mechanism and observable signal:** Effects split across lines, destructured props or helper callbacks do not match the pattern; the surviving one-argument call throws `MISSING_EFFECT_FN` only when that code path renders, or a mechanical rewrite leaves reads in the apply half and tracks nothing.
- **Production practice and trade-off:** Combine textual search with TypeScript errors, compiler output and a dev-build test pass that fails on any diagnostic; the combination costs CI time but catches patterns search misses, while stage-by-stage migration keeps the diff reviewable.

**Case 3: Trying to run the 1.x store beside 2.0 in one test**

- **Naive assumption / failure mode:** A team installs the `solid-js-1` alias and tries to compare 1.x store path setters with 2.0 draft setters in the same test suite alongside the 2.0 runtime.
- **Mechanism and observable signal:** The 1.x `solid-js/store` entry imports the bare `solid-js` specifier, which resolves to the installed 2.0 package, so the 1.x store binds to the wrong runtime and its reactivity does not match either side's expectations.
- **Production practice and trade-off:** Compare core APIs through the alias and verify store migration with 2.0-side tests plus the prose map in Module 05; this leaves some 1.x store behaviour unexecuted in this track but avoids a misleading dual-runtime setup.

## Expert and Niche Boundary Cases

- **`merge` treats an explicit `undefined` as a value — Trigger:** A parent passes `size={maybe()}` where `maybe()` is `undefined`, and the child computes `merge({ size: 'md' }, props)`. **Observable signal:** The merged size reads `undefined` rather than `'md'`, unlike 1.x `mergeProps` which skipped `undefined`; the rendered fallback then comes from a later `??`. **Blast radius:** Shared components that relied on defaults filling absent optional props receive `undefined` and may render missing attributes or wrong branches after migration. **Decision/containment rule:** Either default at the read (`p.size ?? 'md'`) or make the parent omit the prop; audit every optional prop passed from a possibly-undefined source. Proof: [`../examples/typescript/10-solid1-vs-solid2.test.ts`](../examples/typescript/10-solid1-vs-solid2.test.ts) › `"defaults: mergeProps (1.x) skips undefined, merge (2.0) lets it override"` — asserts 1.x keeps `md` while 2.0 yields `undefined`.
- **`createComputed` write-back becomes a dev error — Trigger:** 1.x code calls `createComputed(() => setCopy(src() * 2))` to mirror a source into another signal. **Observable signal:** 1.x allows the write-back and produces the copied value; in 2.0 `createComputed` is gone and a write inside an owned scope throws `REACTIVE_WRITE_IN_OWNED_SCOPE`. **Blast radius:** Any write-back computation left in a codebase either fails to compile or throws at runtime in dev, while a naive mechanical replacement with a memo changes update timing. **Decision/containment rule:** Replace pure derivations with `createMemo` or `createSignal(fn)`, and side effects with split `createEffect`; never move the write into an `ownedWrite` signal to silence the guard. Proof: [`../examples/typescript/10-solid1-vs-solid2.test.ts`](../examples/typescript/10-solid1-vs-solid2.test.ts) › `"writes in a computation: allowed in 1.x (createComputed write-back), a dev error in 2.0"` — asserts 1.x produces `4`, 2.0 throws `REACTIVE_WRITE_IN_OWNED_SCOPE`, and `createComputed` is absent.
- **Nested root disposal changed between 1.9 and 2.0 — Trigger:** A parent root creates a nested `createRoot` with an `onCleanup`, then disposes the parent. **Observable signal:** In 1.9 the inner root survives parent disposal; in 2.0 the inner cleanup runs with the parent and the root is disposed. **Blast radius:** Library singletons and test helpers built with nested roots lose their state or listeners when a component unmounts, while code relying on manual disposal now disposes twice or earlier than expected. **Decision/containment rule:** Audit every nested `createRoot`; wrap intentional module singletons in `runWithOwner(null, …)` and remove disposal work that parent ownership now handles. Proof: [`../examples/typescript/10-solid1-vs-solid2.test.ts`](../examples/typescript/10-solid1-vs-solid2.test.ts) › `"nested roots: detached in 1.x, owned by the parent in 2.0"` — asserts the inner cleanup runs only after parent disposal in 2.0.

## Continuity

- **Previous module:** [Module 09: Testing, Debugging and Performance Attribution](09-testing-debugging-performance.md) supplies the diagnostics, build probes and tests used to verify the migration.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 10 of 10, the migration and comparison capstone.
- **Cross-track ownership:** [technologies/react · Module 02 §1: Why Fiber exists](../../../technologies/react/modules/02-fiber-reconciler-and-commit.md#1-why-fiber-exists) owns React internals such as Fiber and reconciliation; this track owns the written React-vs-Solid comparison and the side-by-side 1.9/2.0 migration proofs.
- **Cross-track ownership:** [technologies/react · Module 08 §4: useOptimistic](../../../technologies/react/modules/08-actions-forms-and-optimistic-ui.md#4-useoptimistic) owns the React optimistic-UI realisation; this track compares it with Solid's action and overlay model.

---

## Interview Drill

<details><summary>1. Name the three Solid 2.0 changes most likely to break a working 1.x app silently.</summary>

(1) Reads lag writes: code that reads right after a write sees the old value. (2) `undefined` in `merge` overrides defaults instead of being skipped. (3) Split effects: a mechanical port that leaves reads in the apply half tracks nothing. Loud breaks (removed APIs, owned writes, one-arg effects) surface as errors.
</details>

<details><summary>2. Why did Solid 2.0 adopt microtask batching?</summary>

So each commit presents one consistent snapshot to all compute halves before side effects run, so writes that start async work can be held as transitions, and so batching is never forgotten. The cost is that reads lag writes until the flush.
</details>

<details><summary>3. Should a team migrate a production app to Solid 2 now?</summary>

Solid 2 has been stable since 2026-11-17, so the decision depends on the dependency audit. SolidStart has no Solid 2 version, and some libraries offer only a release candidate. Start new apps on Solid 2 with exact pins. Migrate an existing app when its libraries have 2.0 lines, with the dev build's diagnostics clean and time planned for the timing and effect rewrites. Solid 1.9 is still maintained, so there is no reason to rush.
</details>

<details><summary>4. Explain why a React component re-renders and a Solid component doesn't.</summary>

React models UI as a function of state and re-executes the component to get a new element tree, then diffs it. Solid runs the component once to build a graph; updates flow along graph edges directly to the DOM bindings that read the changed signal, so there is nothing to re-execute or diff.
</details>

<details><summary>5. Why are stale closures a React problem but not a Solid problem?</summary>

React closures capture the values of one render; a callback created in render N sees render N's state. Solid closures capture accessors, which always read the current value, and the component body never re-runs to create new closures.
</details>

<details><summary>6. Compare `use(promise)` + Suspense with Solid's async memo + Loading.</summary>

React suspends the component on a promise that must be cached for stable identity across re-renders; a non-transition update can show the fallback again. Solid puts async in the graph: the memo owns the promise, readers see "not ready", `<Loading>` covers only first load, revalidation keeps content, and `isPending` reports changes.
</details>

<details><summary>7. What does `@solidjs/start@2.1.0` support?</summary>

Solid 1.9: it peers on `solid-js ^1.9.15` and router `<2`. Solid 2's full-stack story is `@solidjs/vite-plugin` start mode.
</details>

<details><summary>8. How would you plan a 1.x → 2.0 migration for a 50-component app with SSR?</summary>

Audit dependencies (peer ranges; SolidStart has no 2.0 line, so move to start mode); switch tooling (`@solidjs/vite-plugin`, `jsxImportSource`); do mechanical renames guided by compile errors; rewrite effects, resources and stores by hand; audit read-after-write and `undefined` defaults; remove module-scope state; run the dev build until it emits no diagnostics; pin the RC and add a canary CI job.
</details>

<details><summary>9. Why does a React developer reach for `useCallback`/`memo` and why doesn't a Solid developer?</summary>

React re-runs component functions, creating new closures and child elements each render, so stable references and memoised children prevent cascades. Solid runs components once, so closures are created once and children never re-render; memos are only for expensive or shared derivations.
</details>

<details><summary>10. Compare React Server Components with Solid 2's server components.</summary>

React marks client modules with `"use client"` and streams the Flight format; client components hydrate. Solid 2 (experimental) has no `"use client"`: a server component is a function returned from a `"use server"` function, streamed as HTML with values as data records ("single copy"), and adopted at hydration without re-running.
</details>
