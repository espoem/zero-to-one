# Module 04 — Control Flow and Composition

> **Executable proof:** [`examples/typescript/04-control-flow-and-composition.test.tsx`](../examples/typescript/04-control-flow-and-composition.test.tsx) (25 tests, jsdom, real `solid-js@2.0.0-rc.19`).
>
> Async boundaries (`<Loading>`, `<Errored>`, `<Reveal>`) are control flow too, but they only make sense with async data, so they live in [Module 06](./06-colorless-async.md).

Because a component body runs once ([Module 03](./03-components-props-and-dom.md)), `if` and `array.map` in a body cannot react to later changes. Conditional and repeated structure is expressed with **control-flow components**: `<Show>`, `<Switch>/<Match>`, `<For>`, `<Repeat>`, plus composition tools (`dynamic`, `children`, `Portal`, context). They are not magic syntax. Each is an ordinary component built from memos and owners, and understanding that construction explains every rule in this module.

---

## 1. The anatomy of a control-flow component

A control-flow component is a memo over its condition (or list) plus a set of **owned sub-trees** (branches or rows):

```mermaid
flowchart TD
  P["parent owner"] --> M["memo: condition / list mapping"]
  M -->|"creates / disposes"| B1["branch or row owner #1"]
  M -->|"creates / disposes"| B2["row owner #2"]
  B1 --> J1["JSX bindings of row 1"]
  B2 --> J2["JSX bindings of row 2"]
```

Three consequences:

1. **Branches and rows have lifetimes.** When a row leaves the list or a `<Show>` turns falsy, its owner is disposed: its effects stop, its cleanups run, its DOM is removed.
2. **The callback you pass runs once per branch/row creation.** Its body is the setup function of a small component.
3. **The callback body is an owner, not a tracking scope.** Reads at the top of the callback are untracked, exactly like a component body. Only reads inside JSX, memos or effect computes track.

Rule 3 is the most common control-flow bug in 2.0. Proved in the suite: with `const frozen = item()` at the top of a non-keyed `<For>` callback, after the list changes the row renders `a|b`, the frozen half stuck on the initial value, and the dev build emits `STRICT_READ_UNTRACKED`. The same holds for `<Show>` and `<Match>` function children.

### 1.1 What `<Show>` actually is

`<Show when fallback keyed>` is a memo over `when` with an equality chosen by the mode:

- **non-keyed**: the memo compares **truthiness** (`!!when`). While it stays truthy, the branch owner lives and the child receives an accessor that tracks the current `when` value. Falsy → the branch owner is disposed and the fallback is created.
- **keyed**: the memo compares **identity**. Any new value disposes the branch and creates a new one with the raw value.

```mermaid
stateDiagram-v2
  [*] --> Fallback: when falsy
  [*] --> Branch: when truthy (create owner, run children(accessor))
  Branch --> Branch: non-keyed — when changes but stays truthy (accessor updates)
  Branch --> Branch2: keyed — new identity (dispose, recreate)
  Branch --> Fallback: when becomes falsy (dispose branch owner)
  Fallback --> Branch: when becomes truthy
  Branch2 --> Fallback: falsy
```

`<Switch>` is one memo over the ordered list of `<Match>` conditions that yields the index of the first truthy one; the selected `<Match>` behaves like a `<Show>` branch.

## 2. `<For>`: one list primitive, three keying modes

2.0 merges 1.x `<For>` and `<Index>` into one `<For>` with a `keyed` prop. The callback's _shape_ depends on the mode, and each argument is an accessor exactly when it can change for a preserved row:

| Mode | When to use | `item` | `index` | A row is preserved when… | Proved |
| --- | --- | --- | --- | --- | --- |
| default / `keyed={true}` | lists of objects with stable identity | **raw value** | **accessor** `i()` | the same object (===) is still in the list; it may move | rows move with their item; DOM node identity preserved; a new object with equal data re-creates the row |
| `keyed={false}` | primitives, or data replaced wholesale where slot reuse is cheaper | **accessor** `item()` | **number** `i` | the slot index exists | slots reused, item accessors updated |
| `keyed={(t) => t.id}` | data re-fetched as new objects with stable ids | **accessor** | **accessor** | the extracted key is still present | new object with the same key keeps the row |

```tsx
<For each={todos()}>{(todo, i) => <Row todo={todo} index={i()} />}</For>
<For each={names()} keyed={false}>{(name, i) => <Row name={name()} index={i} />}</For>
<For each={todos()} keyed={(t) => t.id} fallback={<Empty />}>{(todo) => <Row todo={todo()} />}</For>
```

Avoid a _dynamic_ boolean `keyed` (`keyed={mode()}`): the callback shape is mode-specific. Use a literal or a key function.

### 2.1 How keyed mapping works

`<For>` is a thin wrapper over `mapArray(list, mapFn, { keyed, fallback })`, exported for custom list components (proved: `mapArray` maps `[1,2] → [10,20]` and re-maps after a change). A keyed mapping is a classic _list reconciliation_ problem. The model below is a simplified version of the algorithm family Solid uses (prefix/suffix trimming plus a key→index map); it is not a transcription of the rc.19 source.

<!-- algorithm: KEYED-MAP lib=../examples/lib/04-keyed-list.ts#KeyedList -->

```text
KEYED-MAP(oldKeys, newKeys, rows)
 1  start ← 0
 2  while start < |oldKeys| and start < |newKeys| and oldKeys[start] = newKeys[start]
 3      start ← start + 1                               // common prefix stays in place
 4  endOld ← |oldKeys| - 1
 5  endNew ← |newKeys| - 1
 6  while endOld ≥ start and endNew ≥ start and oldKeys[endOld] = newKeys[endNew]
 7      endOld ← endOld - 1; endNew ← endNew - 1       // common suffix stays in place
 8  for each old row in the middle window:
 9      if its key is not in newKeys[start..endNew]: DISPOSE(row)
10  for i ← start to endNew
11      k ← newKeys[i]                                   // invariant: rows[0..i-1] match newKeys with indexes
12      if k is in the middle old window: r ← matched row; UPDATE-INDEX(r, i)
13      else: r ← CREATE-ROW(k); rows[newKeys[i]] ← r
14      if position(r) changed: queue DOM move for r
15  shift suffix rows to their new indexes
16  return rows ordered as newKeys
```

The middle-loop invariant (line 11) says every position before $i$ already has exactly one live row whose index accessor equals its position; reusing a matched row before creating new ones is what preserves DOM identity, and disposing only rows absent from the remaining new window prevents stale owners from leaking. The runnable model is `KeyedList` in [examples/lib/04-keyed-list.ts](../examples/lib/04-keyed-list.ts), exercised by the Module 04 model tests and the bounded spec `04-keyed-map`.

**Optimizations:** Prefix and suffix trimming skip the unchanged ends in $O(\text{common boundary})$ time so appends, removals and single swaps avoid building a key map; matched rows are reused and only their index accessor changes, keeping DOM node identity and avoiding `createRow` cost; in the rc.19 fast paths a no-structural-change result keeps the mapped array identity (so downstream consumers do not re-run) and a small-move window bypasses the general map at the cost of an extra probe. **Complexity:** general path $O(n + m)$ time and $O(m)$ auxiliary space for the key map, where $n$ and $m$ are the old and new list lengths; prefix/suffix-trimmed updates are $O(\Delta + 1)$ when only boundaries change; DOM reordering costs $O(\text{moves})$ after reconciliation.

The loop invariant (middle loop): every key in `new[start..i-1]` has exactly one live row whose index accessor equals its position. Prefix/suffix trimming makes the common cases (append, remove one, swap two) O(n) with few DOM moves; the DOM side then reorders existing nodes (`reconcileArrays` in `@solidjs/web`) instead of re-creating them. That is why the test can assert the _same_ `<li>` node moved.

#### The real rc.19 `updateKeyedMap`, annotated

The model above is the textbook version. The shipped implementation (`@solidjs/signals`, `updateKeyedMap`) adds several production details worth knowing in an interview:

1. **Prefix skip** — walk from the start while old and new items are `===` (or equal by key). In custom-key mode the matched row's item accessor is updated (`write(rows[start], newItems[start])`).
2. **Suffix skip** — walk from the end the same way; matched rows are only _counted_ and land at commit, to avoid copying twice.
3. **No structural change** — if every position matched at equal length (the usual result after `reconcile`), the mapped array **keeps its identity**, so downstream consumers do not re-run at all.
4. **Small-move fast path** — for large changed windows (> 64 items) that shrank or kept length, it probes whether the middle item moved by at most ±32 positions; if so, a specialised routine handles "drag one row" moves without building a key map. (The source notes it is a separate function so it does not deoptimise the general path; "measured 2x on reverse".)
5. **Pure removal** — a shrinking update is first tried as a removal-only pass (no key map).
6. **General path** — build `key → first new index` with a `next` chain for duplicate keys (scanned backwards so duplicates match in order: proved, two references to the same object get two rows and a shrink keeps the first), stage surviving rows at their new positions, queue the rest for disposal.
7. **Create, with strong abort** — each new row runs your callback under a fresh owner (`createOwner()` + `runWithOwner`). If any callback throws, only the rows created _in this pass_ are disposed and the error propagates; nothing live was touched yet.
8. **Commit** — prefix and suffix copied, the window written in place, a fresh mapped array assigned (its new identity is the change signal), then removed rows' owners are **disposed** (proved: removing `"b"` runs `b`'s cleanup; disposing the list disposes the rest).

```mermaid
flowchart TD
  U["new list"] --> P["skip common prefix"] --> S["skip common suffix"]
  S --> N{"all matched, same length?"}
  N -->|yes| K["keep mapped array identity — done"]
  N -->|no| M{"large window, small move?"}
  M -->|yes| SM["small-move fast path"]
  M -->|no| R{"pure removal?"}
  R -->|yes| PR["stage survivors"]
  R -->|no| G["key → index map (+dup chain), stage survivors"]
  PR --> C
  G --> CR["create new rows under new owners (abort-safe)"] --> C["commit window, dispose removed owners"]
```

**Identity is the key.** In the default mode a fresh object with identical data is a different key, so the row is torn down and rebuilt (proved: `created` goes from 2 to 3). Re-fetched JSON arrives as fresh objects: use `keyed={(t) => t.id}` or reconcile the data into a store ([Module 05](./05-stores-and-projections.md)) so identities survive. The attribution engine flags the problem in dev as `UNSTABLE_LIST_IDENTITY`.

## 3. `<Repeat>`: ranges without diffing

`<Repeat count from fallback>` renders a callback `count` times. The child receives a **plain number**, because a slot's index never changes. There is no list to diff; changing `count` adds or removes slots at the end, and `from` shifts a window (proved: `012` → `567` → fallback `none`).

```tsx
<Repeat count={10}>{(i) => <Skeleton />}</Repeat>
<Repeat count={visible()} from={start()}>{(i) => <Row data={store.rows[i]} />}</Repeat>
```

Its intended partner is a **store**: the index is a stable lookup key and reactivity comes from fine-grained store reads (`store.items[i].name`), not from the index. That makes `<Repeat>` the natural primitive for skeletons and virtualised windows.

### 3.1 `repeat()` and windowing

`<Repeat>` is a thin wrapper over `repeat(count, map, { from, fallback })` from `solid-js`. When only `count` changes, existing entries are reused and only the tail is created or disposed; when `from` changes, the window shifts (proved: `012 → 567`). Because the index is a plain number, a row never needs to be told "your index changed"; the row's _data_ changes through store reads.

A virtualised list is therefore three pieces:

```tsx
const [scrollTop, setScrollTop] = createSignal(0);
const first = createMemo(() => Math.floor(scrollTop() / ROW_HEIGHT));
const visible = createMemo(() => Math.ceil(viewportHeight() / ROW_HEIGHT) + 1);

<div
  style={{ height: `${store.rows.length * ROW_HEIGHT}px`, position: 'relative' }}
  onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
>
  <Repeat count={Math.min(visible(), store.rows.length - first())} from={first()}>
    {(i) => <Row style={{ top: `${i * ROW_HEIGHT}px` }} name={store.rows[i].name} />}
  </Repeat>
</div>;
```

Scrolling changes `from`; rows whose index leaves the window are disposed and new ones are created at the other end. With `<For>` over a sliced array, every scroll step would run the keyed diff over the slice.

## 4. Conditionals: `<Show>` and `<Switch>/<Match>`

`<Show when fallback keyed?>` renders its children while `when` is truthy.

- **Non-keyed function child** receives a **narrowed accessor**. The branch is kept while `when` stays truthy, even if the value changes (proved: `Ada → Grace` updates text with `mounts === 1`).
- **Keyed** (`keyed`) function child receives the **raw value**, and a change of identity remounts the branch (proved: `mounts === 2`). Use it when the branch must be rebuilt per entity (resetting local state), for example remounting an uncontrolled form.

`<Switch fallback>` renders the first `<Match when>` that is truthy (proved: a later `Match` whose condition is also true is never reached). `<Match>` children follow the same keyed/non-keyed rules as `<Show>`.

Early returns do not work in Solid: `if (!user()) return <Login />` runs once at setup. Use `<Show>`.

## 5. Dynamic components: the `dynamic()` factory

```tsx
import { dynamic } from '@solidjs/web';

function Field() {
  const Active = dynamic(() => (editing() ? Editor : Viewer)); // hoisted once per instance
  return <Active value={value()} />;
}
```

`dynamic(source)` returns a **stable `Component`** whose rendered implementation follows a reactive source. The source may return a component or a tag name (proved: `input` ↔ `textarea`). Props, children and refs flow through the normal JSX path.

Why a factory: the returned component's identity is stable, so it composes with `lazy()`, routers and polymorphic components, and the lifetime of the internal memo is explicit (where you call `dynamic` is where it lives). The source evaluation is shared by every mounted instance of the returned component.

**Then vs now.** 1.x had `<Dynamic component={…}>` and `createDynamic`. In 2.0 `createDynamic` is removed, and RFC 03 marks `<Dynamic component>` as **deprecated** (still exported, no runtime warning; the package cheatsheet calls it the "convenience form"). It works (proved), but every instance merges `component` into props, omits it again and builds a fresh factory. New code should hoist a `dynamic()`.

**Async sources** (a promise of a component) flow through `<Loading>` like any async read, with an SSR caveat: a client component function cannot be serialized for hydration (`DYNAMIC_ASYNC_COMPONENT`). Resolve the async data upstream and keep the source synchronous, or use `lazy()` when what you await is code ([Module 08](./08-ssr-and-start-mode.md)).

`dynamicComponent(source)` (exported by `solid-js`) is the same primitive for sources that only ever return components; it avoids retaining the element runtime that tag names need.

### 5.1 How `dynamic()` works

`dynamic(source)` creates a memo over `source` and returns a component. Each instance renders the current answer: a component is called under a fresh owner, a tag name goes through the element runtime (`spread`, namespace tables). When the answer's identity changes, the previous instance's owner is disposed and the new one created; props flow through unchanged.

Options from the rc.19 type docs:

| Option | Effect |
| --- | --- |
| `{ static: true }` | the source is called once, untracked, at `dynamic()` time; instances render it with no computation and no owner (hydration keys stay aligned). Use for constants |
| `isStatic(props, "as")` | true when the caller wrote a literal (`as="button"`, a data property) and false for an expression (a getter). Feed it to `static` so a polymorphic component pays nothing for the literal case (proved: `[true, false]` and both render correctly) |
| `{ deferStream: true }` | under SSR, hold the shell until an async source settles |

A tag that exists in both HTML and SVG (`a`, `title`, `style`, `script`) is created as HTML unless the instance passes `xmlns`.

### 5.2 Hydration-safe ids

`createUniqueId()` returns an id that is unique per instance and identical between the server render and the hydrating client, which is what `<label for>` / `aria-labelledby` need under SSR (proved: two instances, two ids, label wired). Do not use `Math.random()` or a module counter: the server and client would disagree and the hydrated DOM would point at the wrong element.

## 6. Composition helpers

### 6.1 `children()`

`props.children` is a getter: every read evaluates the children expression again, creating DOM again. `children(() => props.children)` resolves once into a memo and returns an accessor with `toArray()`. Proved: rendering `resolved()` twice still created each child once, and `toArray().length` drove an attribute. Use it whenever a component inspects, counts, wraps or re-orders its children.

### 6.2 `lazy()`

`lazy(() => import("./Heavy"))` returns a component that loads its code on first render and participates in `<Loading>` while the chunk loads. Pass `{ export: "Name" }` for a named export. Under SSR a `lazy()` load always holds the shell until the code has run ([Module 08](./08-ssr-and-start-mode.md)).

`lazyModule(() => import("./admin/routes"))` is the module-level sibling: a cached loader with `.preload()` (start the request on hover/intent) and `.peek()` (synchronous read of an already-loaded module, also during hydration). Preloading on intent is the cheapest latency win for code-split routes.

### 6.3 `Portal`

`<Portal mount={el}>` renders its children into another DOM node (default `document.body`) while keeping them in the _owner_ tree of the place they were written: context, cleanup and event delegation follow the owner, not the DOM position (proved: a click inside a portal mounted outside the root still reaches its handler, because the portal registers its mount point as a listener container for its render root). `Portal` throws during SSR.

## 7. Context

Context passes values down the **owner tree**, not the DOM tree.

```tsx
const TodosContext = createContext<TodosCtx>(); // default-less: canonical
<TodosContext value={createTodos()}>
  <TodoList />
</TodosContext>; // the context IS the provider
const [todos, actions] = useContext(TodosContext); // typed TodosCtx (no | undefined)
```

Semantics (proved):

- The context object is its own provider component (`<Ctx value>`); `Ctx.Provider` is gone.
- **Default-less form**: `useContext` outside a provider throws `ContextNotFoundError` (exported by `@solidjs/signals`). The type of `useContext` is `T`, so the 1.x `useX()` wrapper that throws on `undefined` is boilerplate now.
- **`undefined` means "not provided"** on both sides. `createContext<T | undefined>(undefined)` is still default-less, and `<Ctx value={undefined}>` counts as no provider; both throw. (Proved; note that under a provider the throw surfaces wrapped, with the `ContextNotFoundError` as its `cause`.) For an optional context use `null`: `createContext<T | null>(null)`.
- **Default form** `createContext("light")` returns the default outside any provider. Reserve it for primitive fallbacks: theme, locale, frozen config.

### 7.0 How lookup works

A provider stores its value on its **owner** (`setContext` on the owner record); `useContext` walks up the owner chain from the current owner and returns the first value it finds, or the default, or throws `ContextNotFoundError`. Consequences, all proved:

- Lookup follows the **owner tree, not the DOM tree**: a component rendered through a `Portal` into `document.body` still sees the provider it was written under.
- Nested providers **shadow** outer ones for their subtree only (`cs de cs`).
- Lookup cost is $O(\text{owner depth})$ per `useContext` call; call it once in the component body, not inside a hot binding.
- Context is captured by **owner**, so code that creates primitives after an `await` (no owner) cannot read context: capture the value (or the owner) before awaiting.

### 7.1 Context, not module scope, for state

RFC 02 and the package cheatsheet are explicit: _module scope is shared by every request in the same process_. A store created at module scope becomes shared server state the day SSR is turned on, leaking one user's data into another's render. Create state inside a provider component (one instance per request on the server) and pass it through context. Module scope is for constants and the `createContext` call itself. [Module 08](./08-ssr-and-start-mode.md) proves the leak with a server-side test.

## 7.2 Worked example: a headless Tabs component

Composition in Solid combines the pieces above: context for shared state (created per instance, so SSR-safe), `children()` to inspect slots, `<For>` keyed by id, and `dynamic()` for a polymorphic element.

```tsx
type TabsCtx = { active: () => string; select: (id: string) => void };
const Tabs = createContext<TabsCtx>(); // default-less: <Tab> outside <TabList> throws

export function TabList(props: { initial: string; as?: ValidComponent; children: Element }) {
  const [active, setActive] = createSignal(untrack(() => props.initial));
  const Root = dynamic(() => props.as ?? 'div', { static: isStatic(props, 'as') });
  return (
    <Tabs value={{ active, select: setActive }}>
      {' '}
      {/* state lives in the instance, not module scope */}
      <Root role="tablist">{props.children}</Root>
    </Tabs>
  );
}

export function Tab(props: { id: string; children: Element }) {
  const tabs = useContext(Tabs); // read once in the body: O(depth) lookup
  return (
    <button
      role="tab"
      aria-selected={tabs.active() === props.id} // binding: tracked
      class={{ active: tabs.active() === props.id }}
      onClick={() => tabs.select(props.id)} // stable handler; decision inside
    >
      {props.children}
    </button>
  );
}
```

Imports: `createContext`, `useContext`, `createSignal`, `untrack`, `isStatic` and the `Element` type from `solid-js`; `dynamic` and the `ValidComponent` type from `@solidjs/web`.

Review checklist for the example: no destructured props; `props.initial` read with `untrack` (intentional one-time read, no `STRICT_READ_UNTRACKED`); the handler is stable; the selected state is per-`TabList` instance; `aria-selected` is a boolean attribute (presence/absence). With 10 000 tabs the `active() === id` comparison would be the O(n) selection problem from [Module 05 §4.1](./05-stores-and-projections.md#41-o1-selection); swap in a selection projection.

### 7.3 Failure modes proved by negative tests

| Failure | Test (`04-control-flow-and-composition.test.tsx`) |
| --- | --- |
| reading an accessor at the top of a row callback | "the callback body is an owner, not a tracking scope" (`STRICT_READ_UNTRACKED`) |
| new identities rebuild rows | "default (keyed by identity)…" (`created` 2 → 3) |
| missing provider | `ContextNotFoundError` (default-less form) |
| `undefined` as a provider value | "undefined means 'not provided'…" |
| resources left behind by removed rows | "a removed row's owner is disposed: its cleanups run" (shows the mechanism you must hook into) |

## 8. Then vs now

| 1.x (≤ 1.9) | 2.0 RC | Migration notes |
| --- | --- | --- |
| `<For>` (keyed by reference) + `<Index>` (by index) | `<For>` with `keyed`; `<Index>` removed | `<Index>` → `<For keyed={false}>`; callback args swap accessor-ness |
| `indexArray` | `mapArray(…, { keyed: false })` |  |
| — | `<Repeat count from>` | replaces `Array.from({length})` + `<Index>` |
| `<Show keyed>` gave raw value | same; non-keyed gives an accessor | call `u()` in non-keyed children |
| callback body reads "usually worked" | callback body is an owner: dev warns `STRICT_READ_UNTRACKED` | move reads into JSX / memos |
| `<Dynamic component>` / `createDynamic` | `dynamic()` factory; `<Dynamic>` deprecated, `createDynamic` removed | hoist `dynamic()` per component |
| `Ctx.Provider` | `<Ctx value>` |  |
| `useContext` typed `T \| undefined` | `T`; throws `ContextNotFoundError` | delete throwing wrapper hooks |
| `<Suspense>`, `<SuspenseList>`, `<ErrorBoundary>` | `<Loading>`, `<Reveal>`, `<Errored>` | Module 06 |
| `clientOnly` in SolidStart | `clientOnly` in `@solidjs/web` | Module 08 |

### 8.1 Then vs now: list rendering internals

|  | 1.x `<For>` / `<Index>` | 2.0 `<For>` |
| --- | --- | --- |
| Mapping helpers | `mapArray` (keyed), `indexArray` (by index) | one `mapArray` with `keyed: true \| false \| fn` |
| Row callback args | `<For>`: raw item + index accessor; `<Index>`: item accessor + number | same shapes, now selected by `keyed`; custom key gives two accessors |
| Unchanged-list result | new mapped array each update | identity kept when nothing moved (downstream does not re-run) |
| Large moves | general key-map path | small-move fast path for ±32 shifts in large windows |
| Error in a row callback | could leave partially created rows | strong abort: only this pass's new rows are disposed |
| Counting/range lists | `<Index each={Array(n)}>` workarounds | `<Repeat count from>`, no diffing |

## 9. Production failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| Subscriptions from removed rows keep firing | resources opened in a row without `onCleanup`/returned cleanup; or rows rendered outside `<For>` with manual `.map` in a memo | register cleanup in the row; use `<For>`/`mapArray` so rows own their lifetime |
| `useContext` fails after an `await` in a helper | no owner after the await | read context before awaiting |
| Rows flash / lose focus on every refetch | default keyed `<For>` over fresh objects | `keyed={(t) => t.id}` or reconcile into a store |
| Row text frozen | read at the top of the callback | read inside JSX |
| Wrong row updated after sorting a non-keyed list | `keyed={false}` reuses slots by index; row-local state stays in the slot | keyed mode for stateful rows |
| Form keeps previous entity's local state | non-keyed `<Show>` keeps the branch | `keyed` on `<Show>` (remount) |
| Children rendered twice / effects duplicated | `props.children` read twice | `children()` helper |
| `ContextNotFoundError` in tests | component rendered without its provider | wrap in the provider; or use `null`-default context |
| One user's cart appears in another's SSR page | module-scope store | create state in a provider |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: An imperative third-party portal breaks the owner chain**

- **Naive assumption / failure mode:** A team mounts a Solid subtree into a third-party modal or tooltip container with the library's own DOM append helper instead of Solid's `Portal`, assuming DOM nesting decides where context and disposal come from.
- **Mechanism and observable signal:** Context lookup follows the owner tree, so a subtree created outside the provider's owner receives the default value or throws `ContextNotFoundError`, and navigating away does not dispose its effects; the same component worked when rendered through Solid's `Portal`.
- **Production practice and trade-off:** Use Solid's `<Portal>` for DOM relocation so ownership stays under the provider, or pass the needed context values explicitly into a new root; explicit passing avoids hidden owner coupling but duplicates provider plumbing and leaves disposal to the caller.

**Case 2: Window shifts in `<Repeat>` with stateful rows**

- **Naive assumption / failure mode:** A virtualised list puts an uncontrolled input or local row signal inside `<Repeat count={visible()} from={first()}>` and assumes the row follows the record at its new index, as a keyed list would.
- **Mechanism and observable signal:** `<Repeat>` passes a plain numeric index and does not diff identities; when `from` shifts, the slot at index `i` now points at a different record while the row instance and its local state can persist, so typed text or focus appears on the wrong row and the row's parent scroll container jumps.
- **Production practice and trade-off:** Keep `<Repeat>` rows stateless and read record data from a store by index, or use a keyed `<For>`/`mapArray` when row-local state must follow identity; stateless rows keep windowing cheap, while keyed reconciliation adds diffing cost per scroll step.

**Case 3: Earlier `<Match>` shadows a later condition**

- **Naive assumption / failure mode:** A `<Switch>` lists a broad condition first and a narrower condition later, assuming the more specific match is evaluated first or both contribute.
- **Mechanism and observable signal:** `<Switch>` renders only the first truthy `<Match>`; when both conditions are true the later branch never mounts, observable as missing UI and no diagnostic, and a fallback only appears when every condition is falsy.
- **Production practice and trade-off:** Order `<Match>` conditions from most specific to most general and keep an explicit fallback; explicit ordering is predictable and cheap, but reordering branches is a semantic change that needs tests for each overlap.

## Expert and Niche Boundary Cases

- **Duplicate references in a keyed list — Trigger:** A keyed `<For>` or `mapArray` receives the same object reference twice and later shrinks the list to one copy. **Observable signal:** Creation runs twice with indexes `0` and `1`, and after shrinking the surviving duplicate keeps its row while the other is disposed. **Blast radius:** Key-based DOM reconciliation must match duplicates in order rather than collapsing them to one map entry, or row count and DOM nodes diverge. **Decision/containment rule:** Keep duplicate references intentional; if one row is expected, deduplicate before rendering and use unique keys for entities. Proof: [`../examples/typescript/04-control-flow-and-composition.test.tsx`](../examples/typescript/04-control-flow-and-composition.test.tsx) › `"duplicate references in a keyed list get one row each, matched in order"` — asserts indexes `[0, 1]`, then `[0]`, with creation count 2.
- **`undefined` as an explicit provider value — Trigger:** A component writes `<Ctx value={undefined}>` for a default-less or defaulted context. **Observable signal:** `useContext` treats the value as not provided and throws `ContextNotFoundError`; a provider that passes `undefined` cannot satisfy consumers, and the error surfaces wrapped with the core error as its `cause`. **Blast radius:** Optional-looking props or store reads that resolve to `undefined` silently remove a provider, breaking descendants far from the attribute that produced it. **Decision/containment rule:** Use `null` for optional contexts and only place a provider when the value is defined; explicit `undefined` should be treated as absent by callers. Proof: [`../examples/typescript/04-control-flow-and-composition.test.tsx`](../examples/typescript/04-control-flow-and-composition.test.tsx) › `"undefined means 'not provided'; use null for an optional context"` — asserts the throw and inspects its `ContextNotFoundError` cause.
- **`dynamic()` with `isStatic` for a literal tag — Trigger:** A polymorphic component writes `<Box as="article">` versus `<Box as={tag()}>` and passes `{ static: isStatic(props, 'as') }` to `dynamic()`. **Observable signal:** `isStatic` reports `[true, false]`; the literal case renders a plain `article` element and the reactive case updates from `ARTICLE` to `ASIDE` after `tag` changes. **Blast radius:** Choosing `static: true` unconditionally freezes a reactive tag, while omitting it creates a memo for every literal instance; the wrong choice either breaks updates or pays per-instance computation. **Decision/containment rule:** Feed `isStatic` from the same prop path passed to `dynamic()` and test both literal and expression call sites. Proof: [`../examples/typescript/04-control-flow-and-composition.test.tsx`](../examples/typescript/04-control-flow-and-composition.test.tsx) › `"dynamic(…, { static: isStatic(props, 'as') }) skips the memo when the tag was written as a literal"` — asserts `isStatic` returns `[true, false]` and the reactive instance updates to `ASIDE`.

## Continuity

- **Previous module:** [Module 03: Components, Props and DOM Templating](03-components-props-and-dom.md) explains compiled components and getter props that control-flow components build on.
- **Next module:** [Module 05: Stores, Reconcile and Projections](05-stores-and-projections.md) moves from component tree structure to fine-grained application state.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 4 of 10, completing the component and composition layer.
- **Cross-track ownership:** [languages/typescript · Module 12 §4: Solid 2.0 (release candidate): primitives and components](../../../languages/typescript/modules/12-typing-ui-frameworks.md#4-solid-20-release-candidate-primitives-and-components) owns typing for control-flow components and `dynamic()`; this track adds keying, ownership and context lookup semantics.
- **Cross-track ownership:** [languages/javascript · Module 03 §4: Closures](../../../languages/javascript/modules/03-execution-contexts-scope-closures.md#4-closures) owns lexical closures; this track adds the rule that a control-flow callback body is an owner rather than a tracking scope.

---

## Interview Drill

<details><summary>1. Why do control-flow components exist at all in Solid?</summary>

Components run once, so an `if` or `.map` in the body is evaluated once and never again. Control-flow components are memos over a condition or list that create and dispose owned sub-trees as the data changes, so structure can react while everything else stays fine-grained.
</details>

<details><summary>2. Explain the three `<For>` keying modes and their callback shapes.</summary>

Default: rows keyed by object identity; the item is a raw value (it can't change for a preserved row) and the index is an accessor (rows move). `keyed={false}`: slots keyed by index; the item is an accessor and the index a plain number. `keyed={fn}`: rows keyed by an extracted key; both are accessors because the object and position can both change for a preserved row.
</details>

<details><summary>3. Your list re-creates every row on each poll even though the data is identical. Why, and what are two fixes?</summary>

The default mode keys by identity and each poll returns new objects. Fix with `keyed={(t) => t.id}`, or reconcile the response into a store (`reconcile(data, "id")`) so existing objects keep their identity.
</details>

<details><summary>4. What does "the callback body is an owner, not a tracking scope" mean in practice?</summary>

Code at the top of a `<For>`/`<Show>`/`<Match>` callback runs once when the row/branch is created, untracked. `const x = item().name` freezes `x`. Read inside JSX, a memo or an effect compute. Dev warns `STRICT_READ_UNTRACKED`.
</details>

<details><summary>5. When is `<Repeat>` the right tool?</summary>

When rendering is driven by a count, not by list identity: skeletons, ranges, virtualised windows (`from`), or store-backed rows where the index is a stable lookup and store reads provide fine-grained updates. No diffing is performed.
</details>

<details><summary>6. Keyed vs non-keyed `<Show>`?</summary>

Non-keyed keeps the branch while `when` stays truthy and passes an accessor, so changes update in place. Keyed treats identity as the switch: a new value remounts the branch and passes the raw value, useful for resetting per-entity local state.
</details>

<details><summary>7. Why is `dynamic()` preferred over `<Dynamic component>`?</summary>

The factory returns a stable component created once per instance (or module), making the memo's lifetime explicit, sharing source evaluation across instances, and composing with `lazy`, routers and polymorphic APIs. `<Dynamic>` rebuilds a factory per render site and has to merge and omit `component` through props; RFC 03 deprecates it.
</details>

<details><summary>8. How does 2.0 context behave without a provider, and how do you model an optional context?</summary>

Default-less contexts throw `ContextNotFoundError` from `useContext`, and the type is `T`. `undefined` counts as "not provided", even as an explicit provider value. For optional contexts, use `null` as the default and as the empty provider value.
</details>

<details><summary>9. Why should application state live in a context provider rather than a module-level store?</summary>

On the server, module scope is shared by every request in the process, so a module-level store leaks data between users. A provider creates the state once per render (per request) and disposes it with the owner.
</details>

<details><summary>10. How does `useContext` find a value, and why does it work through a Portal?</summary>

The provider stores the value on its owner; `useContext` walks up the owner chain. A portal moves DOM, not ownership, so its children still sit under the provider's owner.
</details>
