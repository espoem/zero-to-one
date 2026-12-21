# Module 06 — Colorless Async: Async Computations, Boundaries and Pending State

> **Executable proof:** [`examples/typescript/06-colorless-async.test.tsx`](../examples/typescript/06-colorless-async.test.tsx) (23 tests). Every promise in the suite is a hand-settled deferred, so the tests contain no timers and no races.
>
> Promise and job-queue semantics, async functions and async iteration are owned by `languages/javascript`. This module covers how Solid's graph treats them.

"Function colouring" is the observation that `async` spreads: once a function returns a Promise, every caller must become `async` or handle the Promise. UI frameworks inherited the problem as loading flags: `T | undefined` in every type, `isLoading` branches in every component. Solid 2.0 removes the colour at the reactive layer: **any computation may return a Promise or an AsyncIterable**, and consumers read it with the same accessor call as a synchronous value. "Not ready yet" travels through the graph, and boundaries turn it into UI.

---

## 1. The model

### 1.1 Definition

Extend the value domain of a computation $c$ from $V$ to $V \cup \{\bot\}$, where $\bot$ means "not ready". A computation returning a Promise is $\bot$ until the Promise settles; an AsyncIterable is $\bot$ until its first yield.

- **Reading $\bot$ in a tracking scope** throws `NotReadyError` internally. The runtime catches it at the nearest consumer that can wait: a `<Loading>` boundary, a held transition, or an effect that defers its apply.
- **Reading $\bot$ outside any tracking scope** throws `NotReadyError` to you (proved: `untrack(user)` throws). The dev diagnostic is `PENDING_ASYNC_UNTRACKED_READ`.
- **Propagation.** A computation that reads $\bot$ is itself $\bot$ for that run. So `fullName = first() + last()` over an async `first` is not ready without being declared async: that is the "colourless" part.

```ts
const user = createMemo(() => fetchUser(id())); // async memo — no createResource
const title = createMemo(() => `${user().name}!`); // sync code over async data
```

You can also throw `new NotReadyError(...)` yourself to mark a derived value not ready (proved: `derived` throws until its source is set). That is a library-author tool.

### 1.2 Tracking stops at the first `await`

Dependencies are recorded while the computation runs synchronously. After the first `await`, the code runs in a later microtask with no current observer, so reads there are **not dependencies**. Proved: a memo that reads `q()` after `await` never re-runs when `q` changes, and the dev build warns `UNTRACKED_READ_AFTER_AWAIT` (V8-only check, based on async stack traces). Read every input before the first `await`:

```ts
const items = createMemo(async () => {
  const q = query(); // ✅ tracked
  const res = await fetchItems();
  return res.filter((i) => i.tag === q);
});
```

### 1.3 Streams

A computation that returns an AsyncIterable updates its value on every yield (proved: `1 → 2 → 3`). When the computation re-runs, the runtime closes the old iterable (`return()`). For push sources, `from()` adapts a subscribe function `(next, error, complete) => unsubscribe`, an Observable, or an AsyncIterable; the subscription closes on re-run and on disposal (proved: the listener set empties on `dispose()`).

```ts
const price = createMemo(() => from(ticker(symbol())));
const label = createMemo(() => format(price())); // transform downstream, not in a for-await
```

### 1.4 How "not ready" travels: the rc.19 mechanics

The public contract is "pending reads go to the nearest boundary". The engine (`@solidjs/signals`, `core/async`, `boundaries`) does it with a status bit, a set of pending sources, and a walk on settle:

1. **A computation returns a thenable or async iterable.** `handleAsync` subscribes to it, marks the node `STATUS_PENDING` (and `STATUS_UNINITIALIZED` on the first flight), and records an in-flight token. If the node re-runs before the flight lands, the old token is superseded: its result is **dropped** and a returned iterable is closed (proved: the stale answer for id 2, arriving after id 3's, never reaches the screen).
2. **Status propagates to dependents** (`propagateStatus`): every subscriber is marked so that its next read sees "pending" without re-running your code.
3. **A tracked read of a pending node throws `NotReadyError`** inside the reader's compute. The reader's `recompute` catches it, registers the source in its own pending set (`addPendingSource`) and becomes pending too. This is how `title = user().name + "!"` is "not ready" without being async itself.
4. **Boundaries catch frame readers.** A `<Loading>` keeps the set of render effects (frame readers) under it that carry pending status. If it has not shown content yet, its output switches to the fallback; if it has, the write that caused the pending state is **held** (the old frame stays). User effects whose run came due behind a fallback are parked and re-queued at reveal.
5. **On settle** (`settlePendingSource`), the runtime walks the nodes that registered the source, re-runs them, clears their status, commits the held writes of the transaction (if nothing else holds it), and the boundary reveals.
6. **Untracked reads have no catcher.** Outside a tracking scope the `NotReadyError` reaches your code: `untrack(user)` throws it; at the top of a component body the dev build throws `PENDING_ASYNC_UNTRACKED_READ` and, because nothing contains it, the system halts (proved: even with a `<Loading>` around the component, the body read happens outside any frame reader the boundary could see).

```mermaid
sequenceDiagram
  participant M as user = createMemo(fetch)
  participant D as title = memo(user().name)
  participant R as render effect <p>{title()}</p>
  participant B as <Loading>
  M->>M: returns Promise → STATUS_PENDING
  M-->>D: propagateStatus
  D->>M: read → NotReadyError (caught), addPendingSource(M)
  D-->>R: pending
  R->>B: frame reader pending → fallback (first load) or hold (revalidation)
  Note over M: promise resolves
  M->>D: settlePendingSource walk → recompute
  D->>R: value
  R->>B: ready → reveal / commit held writes
```

**Root without a boundary.** If an async read happens during mount with no `<Loading>` above it, the dev build warns `ASYNC_OUTSIDE_LOADING_BOUNDARY` and the **root mount is deferred** until the value lands (proved: the container stays empty, then shows `late`). It is not an error, but the user sees nothing at all until the slowest top-level read resolves. Put boundaries where partial UI makes sense.

### 1.5 `from()` in detail

`from(source)` turns a push source into a value a computation can return:

| Source shape | Example | Lifecycle |
| --- | --- | --- |
| subscribe function `(next, error, complete) => unsubscribe` | WebSocket wrapper, event emitter | subscribed when the computation runs; unsubscribed when it re-runs or is disposed (proved) |
| Observable (`Symbol.observable`, RxJS) | `from(rx$)` | same |
| AsyncIterable | `from(stream)` | iterated; `return()` called on re-run/disposal |

Keep the latest value only: a subscription is a _signal over time_, not a log. Transform downstream in another memo (`const label = createMemo(() => format(price()))`), not inside the subscription callback. Under SSR a subscription renders its first value, then the client resubscribes after hydration (`ssrSource: "hybrid"` behaviour for streams).

## 2. `<Loading>`: branch readiness, not "is fetching"

```tsx
<Loading fallback={<Spinner />}>
  <Profile />
</Loading>
```

`<Loading>` shows its fallback while its subtree _has not yet produced content_ because something it reads is $\bot$. Once the branch has shown content, **revalidation keeps the content visible**: a changed input is answered in the background and the new value replaces the old one when it lands (proved: `Ada` stays on screen while id 2 loads, then `Grace` appears; the fallback never comes back).

Why: a spinner replacing content the user was reading is worse UX than slightly stale content plus an "updating" hint. That hint is `isPending`.

### 2.1 Holds

When a write makes something on screen $\bot$ (id changes, the profile refetches), the runtime **holds** that write: the screen keeps showing the old, consistent frame, then commits everything together when the new data lands. It does not show the new `id` next to the old profile. That is how 2.0 implements transitions: there is no `startTransition`; every write that leads to async is a transition, and several can be in flight. [Module 07](./07-actions-and-optimistic-state.md) covers how actions and optimistic values interact with holds.

### 2.2 `on`: show the fallback again

```tsx
<Loading on={id()} fallback={<Spinner />}>
  <Comments />
</Loading>
```

`on` is a **dependency list**, not a key: its value is never compared, only what it reads matters. When something it reads changes, the boundary stops holding its current content and shows the fallback while its subtree is pending (proved: `c1 → spinner → c2`). Use `on={[a(), b()]}` for several dependencies. `on` takes a value: `on={() => id()}` hands the boundary a function that nothing calls, so it never notifies.

The fallback **follows the frame**: it appears together with the change that caused it, not beside a page that does not yet reflect the change.

**Gotcha: `LOADING_ON_OUTSIDE_HOLD`.** If the same data is also read _outside_ the boundary (a header showing `comments().length` under a different `<Loading>`), that outside read holds the frame until the data lands, so the boundary's fallback can never be seen. Proved: no `spinner` ever appears, and dev warns `LOADING_ON_OUTSIDE_HOLD`. Fix the structure: move the outside read under the boundary so one hold owns the data. (Upstream note dated 2026-10-06: how a re-armed boundary treats data an earlier change still holds is "deferred to a separate change". Re-check this after each RC bump.)

### 2.3 `<Reveal>`: coordinating siblings

`<Reveal>` (replaces `<SuspenseList>`) orders the reveal of sibling `<Loading>` boundaries:

| `order` | Behaviour | Proved |
| --- | --- | --- |
| `"sequential"` (default) | reveal in DOM order; a later boundary waits until every earlier one has revealed | B resolved first but stayed on its fallback until A resolved |
| `"together"` | all keep their fallbacks until every one is ready | yes |
| `"natural"` | each reveals on its own; useful when nested as one slot of an outer group | — |

`collapsed` (sequential only) hides fallbacks past the frontier so only one skeleton shows. A nested `<Reveal>` is one composite slot of its parent, and the parent's hold is absolute: an inner `<Loading>` cannot escape it. Under SSR, `together` and `collapsed` need `renderToStream` ([Module 08](./08-ssr-and-start-mode.md)).

## 3. Pending state: `isPending`, `latest`, `createDeferred`

### 3.1 `isPending(fn)`

`isPending(() => x())` is `true` while **a change to `x` is in flight**: an input of `x` changed and the new answer has not landed, or in-flight work declared it will change `x` (`affects`). It performs the read, so place it under the same `<Loading>` that owns `x`'s first load.

**`isPending` is not 1.x `.loading`.** A re-ask of the _same_ question is silent:

| Situation | `isPending` |
| --- | --- |
| first load (boundary shows fallback) | `false` (the boundary owns it) |
| input changed, refetch in flight | **`true`** (proved) |
| bare `refresh(x)` / polling | **`false`** — the shown data still answers the question (proved) |
| `affects(x); refresh(x)` | **`true`** (proved) |
| first flight of a memo with `loadingValue` | `false` (proved) |

For process affordances ("saving…", a disabled reload button), use an optimistic flag co-written in an action, not `isPending` ([Module 07](./07-actions-and-optimistic-state.md)).

### 3.2 `latest(fn)`

`latest(id)` reads the **in-flight** value during a hold. Proved: while id 2 loads, the frame shows `committed 1 / latest 2`. Use it for a fallback or indicator that names _what_ is loading. `latest` escapes the transaction but not its own lane: a `latest()` view still waits for any _rendered_ async derived from it, so it is never shown beside a half-computed derivation of itself.

### 3.3 `createDeferred(fn)`

A memo that **may lag but never leads** (React's `useDeferredValue`): after its first answer, a refetch keeps the previous value on screen instead of holding the change, and `isPending(() => rows())` reports the refetch (proved: `day-rows*` while week loads). Use it for search-as-you-type results under a fast-changing input.

### 3.4 `loadingValue`: declared first paint

`createMemo(fetchFeed, { loadingValue: placeholder })` makes the memo born committed with a placeholder. Its first flight never suspends, never shows a `<Loading>` fallback and never holds a transition; `isPending` is `false` during it (proved). Encode provisional-ness in the data (`provisional: true`), never impersonate real data. Store-family sources use `seedLoadingValue: true`. If a placeholder cannot be shaped like a real answer, you wanted a `<Loading>` boundary.

### 3.5 Imperative waiting: `resolve` and `until`

- `await resolve(() => user())` resolves with the first settled value (proved), rejects on error. Call it outside tracking scopes: tests, imperative code.
- `await until(() => predicate(), { timeout, signal })` resolves the first time the predicate settles **truthy** ([Module 07](./07-actions-and-optimistic-state.md)).

## 4. Cancellation

Solid drops a superseded run's _result_ automatically. Stopping the _work_ is the run's job:

```ts
const results = createMemo(async () => {
  const ac = new AbortController();
  onCleanup(() => ac.abort()); // must be registered BEFORE the first await
  return (await fetch(`/search?q=${query()}`, { signal: ac.signal })).json();
});
```

Rules (RFC 05):

1. **A run that never committed is cleaned up when it is superseded.** So the `abort` fires for a stale request (proved: the first request's signal is aborted when the query changes).
2. **Cleanup must be registered while the owner is current**, i.e. before the first `await`. After the `await` there is no owner; `onCleanup` is a no-op that warns `NO_OWNER_CLEANUP`, and the stale request runs to completion (proved by the negative test).
3. **The run on screen stays live until its replacement lands.** Its subscriptions and timers keep running because it is what the user sees.
4. **Deadlock trap:** never wait on that on-screen run's cleanup from inside the transition that replaces it (for example an action awaiting a promise resolved in a memo's `onCleanup`). The cleanup only runs after the replacement lands, and the replacement waits for you.

An iterable _returned_ from the compute is closed on re-run. An iterable you `for await` _inside_ an async compute is yours; wrap it in `from()` so a re-run stops it.

### 4.1 Races, formally

Let a computation $c$ start flights $f_1, f_2, \ldots$ as its inputs change, each flight tagged with the run that started it. Solid's rule is **last-run-wins**: when $f_i$ settles, its value is accepted only if the run that started it is still the current run of $c$; otherwise it is discarded. Responses may arrive in any order, but the committed value always corresponds to the latest inputs. That removes the classic "search results for an old query overwrite the new ones" bug without any user code (proved by the out-of-order test). Cancellation (above) is the _efficiency_ half: dropping the result does not stop the network request; aborting does.

Two places where the rule does **not** protect you:

- **Effects that fetch** (`createEffect(() => q(), async (q) => setResults(await search(q)))`): the effect's apply runs for every value and each `await` continuation writes whenever it resolves, so the oldest response can land last. Use an async memo.
- **Shared caches outside the graph** keyed by input: the graph discards a stale _result_, but a cache you wrote from inside the flight is already polluted. Write caches only from the value that landed.

### 4.2 `refresh` as a settle point

`refresh(x)` returns a promise of `x`'s next quiescent value (proved: resolves to `2` after the refetch lands). In imperative code (`await refresh(todos); navigate(...)`) it replaces polling for "has it reloaded yet?". Its semantics are quiescence, not flight identity: if another invalidation supersedes it, it resolves with whatever finally lands.

#### 4.2.1 Bounded flight-settlement procedure

<!-- algorithm: SETTLE-FLIGHT lib=../examples/lib/06-async-flights.ts#FlightTracker -->

```text
SETTLE-FLIGHT(tracker, runId, value)
 1  if runId ≠ tracker.latestRunId
 2      tracker.staleSettlements ← tracker.staleSettlements + 1
 3      return false                                    // stale flight's answer is discarded
 4  tracker.committed ← value                           // invariant: accepted run = latest run
 5  tracker.acceptedRunId ← runId
 6  return true
```

`begin()` increments `latestRunId` and returns it; the state invariant on line 4 holds by induction because only a settlement with `runId = latestRunId` reaches line 5, and every new `begin()` raises `latestRunId` without changing the committed value until that new run settles. This is why out-of-order responses cannot overwrite newer data, while a new run that has not settled yet leaves the previous committed value visible. The runnable model is `FlightTracker` in [examples/lib/06-async-flights.ts](../examples/lib/06-async-flights.ts), covered by the Module 06 model tests and the bounded spec `06-async-flights`.

**Optimizations:** Comparing the flight token before touching committed state makes the common success path $O(1)$ with no cancellation bookkeeping; stale settlements only increment a diagnostic counter and return, so late responses cost neither a rerun nor a cache write. Not aborting the underlying request is a deliberate trade-off: it saves work in user code but leaves the network cost to the explicit `onCleanup(() => ac.abort())` hook. **Complexity:** $O(1)$ time and $O(1)$ extra state per settlement, plus $O(\text{runs})$ for the launches; memory is one run id, one committed value and two counters.

## 5. Errors

Async errors flow through the graph like values and are caught by **`<Errored>`** (replaces `<ErrorBoundary>`):

```tsx
<Errored
  fallback={(err, reset) => <button onClick={() => reset()}>Retry: {String(err().message)}</button>}
>
  <Loading fallback={<Spinner />}>
    <Page />
  </Loading>
</Errored>
```

- The fallback receives an **error accessor** (`err()`) and a `reset` action.
- **`reset()` retries** the errored branch: the failing computation re-runs (proved: a second request is made, and its success replaces the fallback).
- **Boundaries heal automatically.** When an input of the failed computation changes and the new run succeeds, the boundary returns to content without `reset` (proved). 1.x `resetErrorBoundaries` is gone.
- There is one error path. 1.x `resource.error` let code branch inline and bypass the boundary (invisible to SSR). In 2.0 handle async errors with `<Errored>` or an effect's `error` arm ([Module 02](./02-effects-and-lifecycle.md)).
- Report caught errors to monitoring with `configureClientErrors({ onError(error, { ownerPath, boundaryPath }) { … } })` (or per root via `render`'s options). An error that escapes every boundary halts the system (`REACTIVITY_HALTED`) and goes to `reportError`/`window.onerror`.

## 5.1 Designing boundary placement

Boundaries are UX decisions. The engine gives three answers to "something under here is not ready", and you choose per subtree:

| Want | Tool |
| --- | --- |
| show a placeholder until the subtree first has data | `<Loading fallback>` around it |
| keep the old content, hint that it is updating | nothing extra (holds) + `isPending(() => x())` |
| replace content with a placeholder when _this_ input changes | `<Loading on={input()}>` |
| show provisional real UI | `loadingValue` / `seedLoadingValue` |
| reveal several placeholders in a controlled order | `<Reveal>` |
| contain failures | `<Errored>` (outside the `<Loading>` it protects, so a failed first load shows the error, not an eternal spinner) |

Start the fetches **high** (create the async memos in a route or layout component so independent requests start in parallel) and put boundaries **low** (around the parts that render the data), so the shell and unrelated panels are interactive while each panel loads. Creating each memo inside the component that renders it serialises requests behind parents' boundaries: the attribution engine reports that shape as `ASYNC_WATERFALL`.

```mermaid
flowchart TD
  Route["<UserPage> — creates user(), posts(), stats() memos (requests start in parallel)"]
  Route --> Shell["header / nav (no async reads: interactive immediately)"]
  Route --> E1["<Errored>"] --> L1["<Loading on={id()}> → <Profile user={user()}/>"]
  Route --> E2["<Errored>"] --> R["<Reveal order='sequential'>"]
  R --> L2["<Loading> → <Posts posts={posts()}/>"]
  R --> L3["<Loading> → <Stats stats={stats()}/>"]
```

## 5.2 Worked example: search as you type

```tsx
function Search() {
  const [query, setQuery] = createSignal('');
  const results = createDeferred(async () => {
    // lags but never leads: no flashing
    const q = query(); // read before the first await
    if (q.length < 2) return [] as Hit[];
    const ac = new AbortController();
    onCleanup(() => ac.abort()); // abort superseded keystrokes
    const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: ac.signal });
    if (!res.ok) throw new Error(`search failed: ${res.status}`);
    return (await res.json()) as Hit[];
  });
  return (
    <>
      <input value={query()} onInput={(e) => setQuery(e.currentTarget.value)} />
      <Errored
        fallback={(err, reset) => (
          <p>
            {err().message} <button onClick={() => reset()}>retry</button>
          </p>
        )}
      >
        <Loading fallback={<p>Searching…</p>}>
          <p class={{ dim: isPending(() => results()) }}>
            {results().length} hits for “{latest(query)}”
          </p>
          <For each={results()} keyed={(h) => h.id}>
            {(h) => <Row hit={h()} />}
          </For>
        </Loading>
      </Errored>
    </>
  );
}
```

What each line buys: `createDeferred` keeps the last results on screen while the next keystroke's request runs (no fallback flash after the first load); the read-before-await keeps `query` a dependency; `onCleanup` before the `await` aborts superseded requests (stale ones that do complete are discarded anyway by last-run-wins); `isPending` dims the stale list; `latest(query)` labels it with the text being searched; the `<Errored>` sits outside the `<Loading>`; keyed `<For>` keeps rows that appear in consecutive results.

## 6. Sequence: a navigation with a held write

```mermaid
sequenceDiagram
  participant U as User
  participant G as Graph
  participant L as Loading (no on)
  participant S as Screen
  U->>G: setId(2)
  G->>G: user = fetch(2) → ⊥ #59; write held
  G-->>S: keep frame [id 1, Ada] (isPending(user) = true)
  Note over S: optional "(updating)" via isPending, latest(id) = 2
  G->>G: fetch(2) resolves "Grace"
  G-->>S: commit [id 2, Grace] together
```

## 7. Then vs now

| 1.x (≤ 1.9) | 2.0 RC | Why it changed | Migration |
| --- | --- | --- | --- |
| `createResource(id, fetcher)` → `[data, { refetch, mutate }]`, typed `T \| undefined` | `createMemo(() => fetcher(id()))`, typed `T` | one model for sync and async | wrap reads in `<Loading>` |
| `data.loading` | `<Loading>` for first load; `isPending(() => data())` for in-flight changes | loading is structural | note: bare `refresh` is not pending |
| `data.error` / inline branching | `<Errored>` / effect `error` arm | one error path, SSR-visible |  |
| `refetch()` | `refresh(data)` (returns a promise of the next quiescent state) | standalone, works on any derived source | `affects(x); refresh(x)` to read as pending |
| `mutate(v)` | `createOptimisticStore` + `action` | granular, reconciled, race-safe | Module 07 |
| `<Suspense>` / `<SuspenseList>` | `<Loading>` / `<Reveal>` | names match the role | revalidation no longer re-suspends |
| `<ErrorBoundary>` + `resetErrorBoundaries` | `<Errored>`; boundaries self-heal |  |  |
| `startTransition` / `useTransition` | built in (holds), multiple in flight | transitions are scheduling | delete; use `isPending` / optimistic APIs |
| `createResource({ initialValue })` | `loadingValue` / `seedLoadingValue` | honest placeholders |  |
| `ssrLoadFrom`, `deferStream` on resources | `ssrSource`, `deferStream` on any computation | per-primitive SSR policy | Module 08 |

### 7.1 Then vs now: the async machinery

|  | 1.x | 2.0 RC |
| --- | --- | --- |
| Where async lives | a separate primitive (`createResource`) wrapping a fetcher; readers got `T \| undefined` | any computation; readers get `T` or "not ready" |
| Suspension mechanism | reading a resource inside `<Suspense>` incremented the boundary's counter (`SuspenseContext`) | `NotReadyError` thrown through computations, status propagated, boundaries track frame readers |
| Race handling | resource kept the latest fetch, earlier promises ignored | last-run-wins for every computation, plus iterator close / `onCleanup` abort on supersede |
| Transitions | `startTransition` kept old UI while new resources loaded | every write that leads to async is held by default; several transactions in flight |
| Streams | not supported by resources | AsyncIterable return values and `from()` |
| SSR | `ssrLoadFrom`, `deferStream` on resources | `ssrSource`, `deferStream`, `loadingValue` on any computation |

**Pitfall when mixing:** code ported from 1.x often keeps `<Show when={!data.loading}>` style branches. In 2.0 there is no `.loading`, and porting it to `isPending` makes the first-load case render nothing (first load is the boundary's job, `isPending` is `false`). Restructure around `<Loading>`.

### 7.2 Failure modes proved by negative tests

| Failure                          | Test (`06-colorless-async.test.tsx`)                   |
| -------------------------------- | ------------------------------------------------------ |
| input read after `await`         | `UNTRACKED_READ_AFTER_AWAIT`                           |
| cleanup registered after `await` | stale request not aborted                              |
| fallback that can never show     | `LOADING_ON_OUTSIDE_HOLD`                              |
| pending read in a component body | `PENDING_ASYNC_UNTRACKED_READ` → halt                  |
| no boundary above async UI       | `ASYNC_OUTSIDE_LOADING_BOUNDARY`, mount deferred       |
| out-of-order responses           | stale answer dropped (positive proof of the guarantee) |

## 8. Production failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| Results never update when the filter changes | input read after `await` (`UNTRACKED_READ_AFTER_AWAIT`) | read inputs before the first `await` |
| Stale requests pile up while typing (`ABANDONED_FLIGHTS` in attribution) | no cancellation, or cleanup registered after `await` | `onCleanup(() => ac.abort())` before the first `await`; `createDeferred` |
| "Updating" indicator never shows on reload | bare `refresh` is quiet | `affects(x); refresh(x)` or an optimistic flag |
| Spinner never appears on navigation | same data read outside the `on` boundary (`LOADING_ON_OUTSIDE_HOLD`) | move the read under the boundary |
| UI frozen after an error | no `<Errored>`; `REACTIVITY_HALTED` | boundary near the root plus local ones |
| App hangs on a mutation | awaiting an on-screen run's cleanup from the replacing transition | signal from the input, not the cleanup |
| `NotReadyError` thrown in an event handler | reading a pending value untracked | `await resolve(() => x())`, or read in JSX |
| SSR projection frozen | `NotReadyError` swallowed by try/catch in a derive | never catch it (Module 05) |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Head-of-line delay in a sequential `<Reveal>`**

- **Naive assumption / failure mode:** A page wraps two independent loading panels in the default `<Reveal>` and assumes each panel reveals as soon as its own data arrives.
- **Mechanism and observable signal:** Sequential order reveals boundaries in DOM order, so a ready second boundary stays on its fallback until every earlier boundary reveals; the network panel may show both requests completed while the second region still shows a skeleton.
- **Production practice and trade-off:** Use `order="natural"` for independent panels or `"together"` when the whole group should appear atomically, and reserve sequential order for a deliberate top-to-bottom reveal; natural order improves perceived latency but gives up a single coordinated reveal.

**Case 2: `loadingValue` placeholder treated as confirmed data**

- **Naive assumption / failure mode:** A feed uses `loadingValue` to paint immediately and the UI enables destructive actions on the placeholder rows or hides the provisional marker.
- **Mechanism and observable signal:** The placeholder is born committed, its first flight never suspends and `isPending` stays false, so the screen shows provisional items without a pending hint or fallback; actions taken on those items target placeholder keys until real data replaces them.
- **Production practice and trade-off:** Encode provisional-ness in the payload (`provisional: true`) and disable or label actions until real data lands; honest provisional UI avoids a spinner flash but costs extra data fields and UI conditionals.

**Case 3: A shared cache poisoned by a superseded flight**

- **Naive assumption / failure mode:** An async memo writes each response into a module-level cache keyed by query before the graph's last-run-wins check, assuming the graph protects the cache as it protects the screen.
- **Mechanism and observable signal:** The runtime discards a stale flight's committed value, but the cache write already happened inside that flight; a later read of the same query returns the older response and the screen shows data that never corresponds to the latest inputs.
- **Production practice and trade-off:** Write caches only from the value that actually lands (for example inside a settled projection) or key them by run identity; that indirection adds a layer but keeps stale work from leaking into future reads.

## Expert and Niche Boundary Cases

- **`latest()` during a held transition — Trigger:** `id` changes from 1 to 2 while the async `user` memo is still fetching, and a template renders both `id()` and `latest(id)`. **Observable signal:** The held frame reads `A / committed 1 / latest 2`; after the second request resolves it becomes `B / committed 2 / latest 2`. **Blast radius:** Status labels that read the committed accessor name the old entity while the new one is loading; reading `latest` names the in-flight input without escaping the hold for the committed data. **Decision/containment rule:** Use `latest` only for indicators or labels describing what is loading, and keep committed rendering on the normal accessor. Proof: [`../examples/typescript/06-colorless-async.test.tsx`](../examples/typescript/06-colorless-async.test.tsx) › `"latest(id) peeks at the in-flight input while the frame is held"` — asserts the held text `A / committed 1 / latest 2` and the settled `B / committed 2 / latest 2`.
- **`createDeferred` keeps previous data while refetching — Trigger:** A fast-changing input drives an async memo wrapped in `createDeferred`, and a new request starts before the previous data is replaced. **Observable signal:** The previous results stay rendered during the refetch while `isPending` reports the change, instead of holding the whole frame or flashing a fallback. **Blast radius:** Using a plain async memo here holds the entire transition; using `createDeferred` lets committed UI lag behind input, so consumers must tolerate stale rows paired with a pending indicator. **Decision/containment rule:** Use `createDeferred` for search-like result lists where lagging beats blocking, and keep the indicator driven by `isPending` on the deferred source. Proof: [`../examples/typescript/06-colorless-async.test.tsx`](../examples/typescript/06-colorless-async.test.tsx) › `"createDeferred lags but never leads: the last value stays while the refetch runs"` — asserts the last value remains while the next flight is pending.
- **Boundary heals on a later successful input — Trigger:** An `<Errored>` boundary shows its fallback after the first request rejects, then the input changes and the new fetch resolves without calling `reset()`. **Observable signal:** The boundary returns from its error fallback to the resolved content when the input changes. **Blast radius:** Recovery logic that relies only on explicit `reset()` would leave a permanently failed region after a transient error even though the input that caused it is gone. **Decision/containment rule:** Model retries as input changes where possible and keep `reset()` for retrying the same input; automatic healing avoids a stale error screen but means error UI can disappear without a user action. Proof: [`../examples/typescript/06-colorless-async.test.tsx`](../examples/typescript/06-colorless-async.test.tsx) › `"a later success heals the boundary without reset (input changed)"` — asserts the fallback text is replaced by the recovered content after the id change and resolution.

## Continuity

- **Previous module:** [Module 05: Stores, Reconcile and Projections](05-stores-and-projections.md) introduces projections that can also be async and carry the same pending rules.
- **Next module:** [Module 07: Actions, Transactions and Optimistic UI](07-actions-and-optimistic-state.md) builds on holds and transactions for mutating server state.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 6 of 10, the async half of the reactive model.
- **Cross-track ownership:** [languages/javascript · Module 06 §4: The HTML event loop processing model](../../../languages/javascript/modules/06-agents-realms-job-queue.md#4-the-html-event-loop-processing-model) owns microtasks and promise-job ordering; this track adds how Settled reads, holds and streaming iterables ride on them.
- **Cross-track ownership:** [languages/javascript · Module 07 §4: Cancellation: AbortController and AbortSignal](../../../languages/javascript/modules/07-async-in-depth.md#4-cancellation-abortcontroller-and-abortsignal) owns cancellation and abort signals; this track wires cleanup callbacks into computation lifetimes before the first `await`.

---

## Interview Drill

<details><summary>1. What does "colorless async" mean in Solid 2.0?</summary>

Any computation (memo, projection, writable derived) may return a Promise or AsyncIterable, and consumers read it with the same accessor as a sync value. "Not ready" propagates through the graph as an internal `NotReadyError`, so derived code stays synchronous and types stay `T` instead of `T | undefined`. Boundaries (`<Loading>`, `<Errored>`) turn the state into UI.
</details>

<details><summary>2. Why doesn't `<Loading>` show its fallback again when data refetches?</summary>

It covers branch readiness: once a branch has shown content, a change that makes it pending is held, and the old consistent frame stays until the new data lands. That avoids replacing content with spinners. Use `isPending` for an "updating" hint, or `on={dep()}` when you do want the fallback back for a dependency change.
</details>

<details><summary>3. Contrast `isPending` with 1.x `resource.loading`.</summary>

`.loading` was true for every fetch. `isPending` is true only while a value _change_ is in flight: an input changed or `affects()` declared one. A bare `refresh()` or poll is quiet. First load is `false` too, because the boundary owns it. For "saving…" use an optimistic flag.
</details>

<details><summary>4. Why must reads happen before the first `await` in an async memo?</summary>

Tracking is synchronous: the observer is current only during the synchronous part of the run. After an `await` the continuation runs later with no observer, so reads are not recorded and changes never re-run the memo. Dev warns `UNTRACKED_READ_AFTER_AWAIT`.
</details>

<details><summary>5. How do you cancel a superseded fetch?</summary>

Create an `AbortController` and register `onCleanup(() => ac.abort())` before the first `await`. A run that never committed is cleaned up when superseded, so the abort fires. Registered after the `await`, there is no owner and it never runs.
</details>

<details><summary>6. What is `latest()` for?</summary>

Reading the in-flight value of a source while the frame is held, for example to label a spinner with the id being loaded while `id()` still returns the committed one.
</details>

<details><summary>7. `createDeferred` vs a plain async memo?</summary>

A plain async memo holds a change until the new value lands (transition semantics). `createDeferred` lags but never leads: after the first answer it keeps the previous value on screen during refetches instead of holding the write, and `isPending` reports the refetch. Good for results under fast-changing input.
</details>

<details><summary>8. How do errors from async data reach the UI, and how do boundaries recover?</summary>

A rejection makes the computation errored; reads propagate the error to the nearest `<Errored>`, whose fallback gets `err()` and `reset`. `reset()` re-runs the failing branch; a successful re-run after an input change heals the boundary automatically. Uncaught errors halt the system.
</details>

<details><summary>9. When is `loadingValue` appropriate?</summary>

When the real loading UI is the real component with provisional data (placeholder rows, default chart), marked as provisional in the data. It commits the placeholder, never suspends, and keeps `isPending` false during the first flight. If the placeholder can't be shaped like a real answer, use `<Loading>`.
</details>

<details><summary>11. Two searches race and the older response arrives last. What does the user see, and why?</summary>

The newer result. Each computation accepts a flight's value only if the run that started it is still current (last-run-wins); the older response is discarded. Aborting via `onCleanup` additionally stops the wasted request.
</details>
