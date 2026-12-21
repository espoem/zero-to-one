# 05 · Concurrency: Lanes, Transitions, Deferred Values & `<Activity>`

> **Track:** `technologies/react` · **React:** 19.3.1 · **Proofs:** [`examples/05-concurrency/concurrency.test.tsx`](../examples/05-concurrency/concurrency.test.tsx), [`examples/05-concurrency/lane-model.ts`](../examples/lib/05-lane-model.ts)
>
> **Cross-links.** Tasks, microtasks, `MessageChannel` and where rendering steps happen in the event loop are owned by [languages/javascript](../../../languages/javascript/README.md). Typing `useTransition`/`useDeferredValue` is in [TypeScript M12](../../../languages/typescript/modules/12-typing-ui-frameworks.md).

"Concurrent React" does not mean threads. JavaScript on the main thread is single-threaded; React is concurrent in the operating-systems sense of **interleaving**: it can start rendering one update, pause, handle something more urgent, and come back — or throw the first render away. This module defines the priority model (**lanes**), the cooperative **scheduler** that slices work, the user-facing APIs (`startTransition`, `useTransition`, `useDeferredValue`, `<Activity>`), and the 19.3 change that made transitions **independent** of each other.

---

## 1. The model

> **Definition 5.1 (Lane).** A lane is a bit position $\ell \in \{0, \dots, 30\}$ in a 31-bit integer. A **lane set** $L$ is a 31-bit mask. Lower bit = higher priority. Every update carries exactly one lane; every fiber and root carries the set of lanes of its pending updates.

> **Definition 5.2 (Render).** A render works on a lane set $R$ (the _render lanes_). It processes exactly the updates whose lane $\in R$ (skipped updates are rebased later, Module 03 §3.3) and commits a tree that reflects those and all previously committed updates.

> **Definition 5.3 (Urgency classes).** Updates are **blocking** (must be reflected in the next frame: typing, clicking) or **non-blocking** (transitions: may be shown later, may be interrupted, must never show a worse UI than the current one).

Bitmasks make the scheduler's set operations single CPU instructions:

| Operation        | Expression                  | Meaning                                   |
| ---------------- | --------------------------- | ----------------------------------------- |
| merge            | $A \mid B$                  | union of pending work                     |
| remove           | $A \mathbin{\&} \sim B$     | mark $B$ as done                          |
| intersects       | $(A \mathbin{\&} B) \neq 0$ | does this fiber have work in this render? |
| subset           | $(A \mathbin{\&} B) = B$    |                                           |
| highest priority | $A \mathbin{\&} -A$         | lowest set bit (two's complement)         |

The test "lowest set bit = highest priority" exercises these with the model in [`lane-model.ts`](../examples/lib/05-lane-model.ts).

### 1.1 The lanes of react-dom 19.3.1

Lane values are **internal** and have changed in most minors; the table below is the shipped 19.3.1 layout, and the property test "the model equals react-dom 19.3.1's getHighestPriorityLanes for random lane sets" extracts the real function from the installed build and compares it with the model on 2,000 random lane sets.

| Bits | Lanes | Source of updates |
| --- | --- | --- |
| 0, 2, 4 | `SyncHydration`, `InputContinuousHydration`, `DefaultHydration` | Hydrating with the matching priority |
| 1 | `SyncLane` | Discrete events (click, keydown, input), `flushSync` |
| 3 | `InputContinuousLane` | Continuous events (pointermove, scroll, wheel) |
| 5 | `DefaultLane` | Updates outside events: timers, network callbacks, `root.render` |
| 6 | `GestureLane` | Gesture-driven transitions (experimental API) |
| 7 | `TransitionHydrationLane` |  |
| 8–17 | 10 × `TransitionUpdateLanes` | `startTransition`, `useTransition`, Actions — assigned round-robin |
| 18–21 | 4 × `TransitionDeferredLanes` | The background render of `useDeferredValue` |
| 22–25 | 4 × `RetryLanes` | Retrying a suspended Suspense boundary after its data resolved |
| 26 | `SelectiveHydrationLane` | Prioritising hydration of a boundary the user interacted with (Module 06) |
| 27–28 | `IdleHydrationLane`, `IdleLane` | Idle work |
| 29 | `OffscreenLane` | Hidden `<Activity>` content and pre-rendering |
| 30 | `DeferredLane` | Placeholder for deferred work, never rendered on its own |

Two non-obvious rules in `getHighestPriorityLanes` (both tested):

1. **Blocking lanes batch together.** If any of `Sync`, `InputContinuous` or `Default` is pending, the next render takes all of them (`lanes & 42`) — test "blocking lanes … are batched into one render".
2. **Since 19.3 each transition lane renders alone** (`return lanes & -lanes` for bits 8–17). In 19.2.x the same case returned `lanes & TransitionUpdateLanes` — every pending transition together (verified against the 19.2.9 build). See §4.3.

<!-- algorithm: GET-HIGHEST-PRIORITY-LANES lib=../examples/lib/05-lane-model.ts#getHighestPriorityLanes -->

```text
GET-HIGHEST-PRIORITY-LANES(lanes)
1   // invariant: lanes is a 31-bit mask and a lower set bit means higher priority
2   pendingSync ← lanes & SyncUpdateLanes
3   if pendingSync ≠ 0 then
4       return pendingSync                      // blocking lanes batch into one render
5   lowest ← lanes & (−lanes)                   // lowest set bit = highest priority
6   if lowest ∈ TransitionUpdateLanes then
7       return lowest                           // 19.3: each transition renders on its own lane
8   if lowest ∈ TransitionDeferredLanes then return lanes & TransitionDeferredLanes
9   if lowest ∈ RetryLanes then return lanes & RetryLanes
10  if lowest = DeferredLane then return NoLanes
11  return lowest
```

**Optimizations:** the priority decision uses word-sized bit operations (`&`, `−lanes`, range masks), so it is O(1) time and O(1) space regardless of how many updates are pending; batching the blocking lanes into one mask avoids one render per urgency class, and the 19.3 per-lane transition rule removes cross-transition entanglement at the cost of committing separate transitions separately. **Complexity.** O(1) time and O(1) space.

### 1.2 From lanes to work

```text
ENSURE-ROOT-IS-SCHEDULED(root)                           ▷ after every update
  next ← GET-NEXT-LANES(root)                             ▷ highest-priority pending set, minus suspended lanes
  if next = ∅ then cancel callback; return
  if root has a callback for an equal priority then return ▷ reuse it (batching)
  cancel the existing callback                             ▷ a more urgent lane preempts
  if next ∩ SyncUpdateLanes ≠ ∅ then
       schedule PERFORM-SYNC-WORK at the end of the current task (microtask)
  else
       SCHEDULER.scheduleCallback(LANE-TO-PRIORITY(next), PERFORM-CONCURRENT-WORK)

PERFORM-CONCURRENT-WORK(root)
  lanes ← GET-NEXT-LANES(root)
  if lanes ≠ the lanes of the in-progress render then
       PREPARE-FRESH-STACK(root, lanes)                    ▷ restart: throw away the WIP tree
  WORK-LOOP-CONCURRENT()                                   ▷ Module 02 §3.1, yields on SHOULD-YIELD
  if work remains then return PERFORM-CONCURRENT-WORK      ▷ continuation: resume later
  COMMIT-ROOT(root)
```

The two outcomes that make React "concurrent":

- **Resume.** If nothing more urgent arrived, the next slice continues from the saved `workInProgress` pointer.
- **Restart.** If a higher-priority update arrived, `getNextLanes` returns different lanes, React handles the urgent work first (from the _current_ tree), and later **restarts** the transition from scratch, because its partial WIP tree was computed against a state that is no longer current. The interrupted work is simply discarded — possible only because render is pure (Module 01 §5).

![React 31-Bit Lanes Priority Scheduler](../assets/05-lanes-bitmask-scheduler-animated.svg)

_Animated trace of the 31-bit Lanes priority scheduler isolating `SyncLane` via `lanes & -lanes` to preempt a 5 ms concurrent `TransitionLane` slice, commit the urgent update, and resume the transition against the newly committed tree._

---

## 2. The scheduler

`scheduler` is a separate package (0.28.0 with React 19.3) implementing a **cooperative, priority-based task queue** for the main thread:

- a **min-heap** of tasks ordered by `expirationTime = startTime + timeout(priority)`, where the timeouts are: Immediate −1 ms (already expired), UserBlocking 250 ms, Normal 5 s, Low 10 s, Idle 2³⁰−1 ms (effectively never);
- one host callback at a time, posted via `MessageChannel` (or `setImmediate` in Node) so it runs as a new task without the 4 ms clamping of nested `setTimeout`;
- `shouldYield()` returns true when the current slice has run longer than `frameInterval` (**5 ms**);
- a task that returns a function is a **continuation**: it stays at the head of the queue with the same priority and is resumed in the next slice.

The deterministic `scheduler/unstable_mock` build (still shipped in 0.28.0, resolving the brief's re-verify item) replaces the clock with a counter: `shouldYield()` becomes true after N values have been passed to `Scheduler.log()`. Tests:

| Property | Test |
| --- | --- |
| Priority order then FIFO | "callbacks run by priority, then by insertion order" |
| Yield + continuation resumes where it stopped | "a task yields when shouldYield() is true and resumes via a returned continuation" |
| Urgent work is interleaved between slices of a long task | "an urgent task scheduled while a long task has yielded runs before it resumes" → `long 0, long 1, click, long 2 …` |
| Expired tasks run regardless (no starvation) | "starvation guard: an expired low-priority task runs…" |

**Why 5 ms?** At 60 Hz a frame is 16.7 ms; leaving most of it to the browser for input handling, style, layout and paint keeps the page responsive while React makes progress. It is a heuristic, not a guarantee: a single component that takes 50 ms to render still blocks for 50 ms, because React can only yield _between_ fibers. Concurrency hides _many small_ costs, never _one big_ one — split expensive components or move the work off the main thread.

---

## 3. Transitions

### 3.1 API

```tsx
import { startTransition, useTransition } from 'react';

startTransition(() => setTab('photos')); // anywhere, no pending flag

const [isPending, start] = useTransition(); // in a component
start(() => setTab('photos'));
start(async () => {
  // React 19: async "Actions"
  const data = await save(form);
  startTransition(() => setResult(data)); // updates after await need their own wrapper (see below)
});
```

> **Definition 5.4 (Transition).** A transition is a set of updates enqueued inside a `startTransition` scope, assigned one transition lane. React renders it in the background, may interrupt and restart it, and **does not commit a state in which already-visible content is replaced by a Suspense fallback**; instead it keeps the current UI (and reports `isPending = true`) until the new UI is ready.

### 3.2 What transitions guarantee — tested

| Behaviour | Test |
| --- | --- |
| While a transition is suspended, the **old content stays** visible and `isPending` is `true` | "useTransition: isPending is true while the transition is outstanding" (`<em>pending</em><i>old</i>`) |
| Without a transition, the same update **replaces content with the fallback** | "NEGATIVE: the same update without a transition replaces content with the fallback" |
| Urgent updates (typing) commit while a transition is pending | "urgent updates are not blocked by a pending transition" |
| 19.3: an unrelated transition commits while another is suspended | "19.3 untangled transitions…" |

The fallback rule has a precise scope: a transition avoids hiding **already-revealed** boundaries. A _new_ Suspense boundary that appears for the first time during a transition can still show its fallback — that is how you deliberately show a skeleton for a new section.

### 3.3 Async transitions (React 19)

React 19 lets `startTransition` take an `async` function. All updates made **synchronously inside the scope, and inside the awaited function before the first `await` returns**, share the transition; `isPending` stays true until the returned promise settles. Because of a JavaScript limitation (no async context propagation across `await` in browsers yet — the TC39 `AsyncContext` proposal), **updates after an `await` lose the transition context** and must be wrapped in `startTransition` again:

```tsx
start(async () => {
  await updateName(name);
  startTransition(() => setName(name)); // without this wrapper, this would be a Default-lane update
});
```

Internally, while an async action is outstanding, React keeps an "entangled action lane" (`currentEntangledLane` in the build) so that transitions started _inside the same action scope_ share one lane and commit together. Actions, `useActionState` and `useOptimistic` build on this (Module 08).

### 3.4 Then vs now: transition scheduling

|  | Then | Now |
| --- | --- | --- |
| ≤17 | No transitions; everything sync or batched-sync | — |
| 18.0 | `startTransition`/`useTransition`, sync callbacks only | — |
| 19.0 | Async functions in transitions ("Actions") | — |
| 19.0–19.2 | All pending transition lanes rendered **together** ("entangled"): a transition suspended on slow data held back every other transition until it resolved | — |
| 19.3 | — | Each transition renders on **its own lane** ([react#37290](https://github.com/react/react/pull/37290)); a slow transition no longer blocks unrelated ones |

**Migration and pitfalls.** This changed in a _minor_ release, so test against the version you pin:

- UI that _accidentally_ relied on two transitions committing together (e.g. a tab switch and a filter change that should appear atomically) may now show them separately. If two updates must commit together, enqueue them in the **same** `startTransition` call.
- Tests that asserted "B is still old while A suspends" now fail on 19.3; they were asserting the old entanglement.
- Async actions are unaffected: updates in one action scope still share a lane.

---

## 4. `useDeferredValue`

```tsx
function Search({ query }: { query: string }) {
  const deferredQuery = useDeferredValue(query); // or useDeferredValue(query, initialValue)
  const isStale = query !== deferredQuery;
  return <Results query={deferredQuery} dim={isStale} />;
}
```

> **Definition 5.5.** `useDeferredValue(v)` returns, during an urgent render, the value from the previous commit; it then schedules a background render (on a `TransitionDeferredLane`) in which it returns `v`. If `v` changes again before that render finishes, the background render is restarted with the newest value.

Test "renders first with the stale value, then again with the new value in the background" logs exactly `query=ab deferred=a` then `query=ab deferred=ab`. With an **initial value** (React 19), the very first render uses it and the real value is rendered in the background — test "initialValue (React 19)…" logs `""` then `"react"`. This is the pattern for "show a cheap placeholder on mount, then the expensive version".

**Transition vs deferred value.** Use a transition when you own the `setState` call; use a deferred value when you only receive the value (a prop) or when the urgent and non-urgent consumers of the _same_ state differ (the input shows `query` instantly; the list renders `deferredQuery`). Neither debounces: React does no work for skipped values only because it restarts; it does not wait a fixed time. To avoid network requests per keystroke you still need a debounce or a cache.

For the deferred render to be cheap to interrupt, the expensive child must **bail out** when the deferred value is unchanged — wrap it in `memo` or let the React Compiler memoise it. Otherwise the urgent render re-renders the expensive list with the old value anyway, and nothing is gained.

19.3 fixed a bug where `useDeferredValue` could get stuck on an old value ([react#36134](https://github.com/react/react/pull/36134)).

---

## 5. `<Activity>`: hidden, not unmounted

[`<Activity mode="visible" \| "hidden">`](https://react.dev/reference/react/Activity) (stable since **19.2**, internally `ActivityComponent`, tag 31; legacy Suspense offscreen uses `OffscreenComponent`, tag 22) is a third option between rendering and not rendering:

|  | `{cond && <Page/>}` | `<Activity mode={cond ? "visible" : "hidden"}>` |
| --- | --- | --- |
| State when hidden | Destroyed | **Kept** |
| DOM when hidden | Removed | Kept, styled `display: none !important` |
| Effects when hidden | Cleaned up (unmounted) | **Cleaned up** (Module 04 §8) |
| Updates when hidden | n/a | Processed at `OffscreenLane` (idle-like) priority, after everything else |
| Coming back | Mount from scratch | Re-run effects; state and DOM already there |

Tests: "hidden content keeps state and DOM, unmounts effects, and resumes when visible"; "NEGATIVE: conditional rendering destroys the state…"; "content that starts hidden is pre-rendered (state exists) but effects do not run" — the **pre-rendering** use case: render the likely next screen at idle priority so navigation is instant, without running its effects (no subscriptions, no fetch-in-effect) until it becomes visible.

**Data fetching caveat.** Pre-rendering helps only with data loaded during render (Suspense-enabled sources, `use`, Server Components). Data fetched in effects will not load while hidden, because effects do not run.

**19.3 fixes worth knowing:** errors thrown inside a hidden `<Activity>` no longer escape to boundaries outside it ([react#35074](https://github.com/react/react/pull/35074), Module 10); portals inside a hidden `<Activity>` are now hidden too; `useSyncExternalStore` no longer misses store mutations made while hidden; `<title>` inside a hidden `<Activity>` is no longer hoisted; and `<Activity>` is supported in Server Components (Flight). If you depended on the old behaviour (e.g. an error boundary _outside_ the Activity catching errors of hidden content), it changed in a minor.

> **Then vs now.** Before 19.2 the only way to "keep state while hidden" was CSS hiding (`style={{display: cond ? "" : "none"}}`), which keeps effects running (timers, subscriptions on invisible UI), or lifting state out of the hidden component. Both remain valid; `<Activity>` gives the effect semantics and priority that CSS hiding cannot. The unstable `unstable_Offscreen`/`unstable_Activity` names from canary builds are gone.

---

## 6. What concurrency cannot do

1. **It cannot interrupt a single slow component.** Yielding happens between fibers.
2. **It cannot make commits cheaper.** Commit is synchronous (Module 02 §6); 10,000 DOM mutations block regardless of lanes.
3. **It does not apply to external stores.** Updates from `useSyncExternalStore` are always synchronous (Module 03 §7).
4. **It does not reduce total work.** It reorders work for responsiveness and may _increase_ total work (restarts).
5. **It does not debounce.** See §4.

When the Performance panel shows long tasks, the fix is usually smaller components, memoisation (Compiler), virtualisation, or moving computation off the main thread — Module 12 shows how to read **Performance Tracks** (19.2), which label each render by lane group (_Blocking_, _Transition_, _Suspense_, _Idle_ tracks).

---

## 7. Production failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| Typing lags while a big list re-renders | The list re-renders in the urgent update | Render the list with `useDeferredValue` and memoise it, or put its update in a transition |
| Content flashes to a spinner on tab switch | The update is not a transition | Wrap in `startTransition` |
| A transition never finishes (`isPending` stuck) | A promise used in render is never resolved, or a new one is created each render (Module 06) | Cache promises; add timeouts |
| State update after `await` in an action is not part of the transition | Lost transition context across `await` | Wrap post-`await` updates in `startTransition` |
| After upgrading to 19.3, two related updates appear one after the other | Untangled transitions | Put them in the same `startTransition` |
| Hidden tab still polling/subscribed | CSS hiding instead of `<Activity>` | `<Activity mode="hidden">` |
| Hidden pre-rendered page shows empty data when revealed | Data fetched in effects | Fetch during render (Suspense) or in a loader |
| UI shows mixed versions of global store | Store read without `useSyncExternalStore` | Module 03 |

---

## 8. Executable proofs

| Claim | Test (`concurrency.test.tsx`) |
| --- | --- |
| Lane algebra; model = shipped 19.3.1 function (property test, 2,000 runs) | "lanes: a bitmask algebra…" (4 tests) |
| 19.3 untangled lanes vs 19.2 entangled (model) | "19.3: two pending transition lanes are rendered separately" |
| Scheduler priority, yield/continuation, interleaving, expiry | "the scheduler…" (4 tests) |
| Transitions keep old UI; non-transition shows fallback; urgent updates proceed; untangled commit | "transitions" (4 tests) |
| `useDeferredValue` double render and `initialValue` | "useDeferredValue" (2 tests) |
| `<Activity>` keeps state/DOM, cleans effects, pre-renders | "<Activity>…" (3 tests) |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Five-millisecond slices cannot interrupt one large component render**

- **Naive assumption / failure mode:** Putting a heavy chart or table update inside `startTransition` is expected to keep typing responsive because the scheduler yields every 5 ms.
- **Mechanism and observable signal:** `shouldYield()` is checked only between fibers, so a single component whose render takes 80 ms still occupies one long task; the Performance panel shows a long blocking task, dropped input frames, and an INP spike even though the update was a transition.
- **Production practice and trade-off:** Split the heavy component into smaller parts, virtualise long lists, or move pure computation off the main thread; the trade-off is more fibers and commit overhead against genuinely interruptible rendering.

**Case 2: `useDeferredValue` without a memoised child re-renders the expensive list urgently**

- **Naive assumption / failure mode:** Passing `deferredQuery` to a result list is expected to make keystrokes cheap even though the list component is not wrapped in `memo` and the React Compiler is not enabled.
- **Mechanism and observable signal:** The urgent parent render still creates a fresh element and props object for the child, so the child renders with the old deferred value on every keystroke; the Profiler shows the expensive list rendering twice per keypress and typing latency does not drop.
- **Production practice and trade-off:** Make the expensive child bail out when its props are unchanged with `memo` or the React Compiler, or move the list behind a separate component reading a stable external store; the trade-off is comparison overhead and memoisation discipline.

**Case 3: An expired low-priority scheduler task preempts newer normal work**

- **Naive assumption / failure mode:** Background analytics work scheduled at low scheduler priority is expected never to run ahead of fresh normal-priority interaction work.
- **Mechanism and observable signal:** Scheduler tasks are ordered by `expirationTime = startTime + timeout(priority)`; once the low-priority task's 10 s timeout expires it runs ahead of newer tasks, which can surface as a sudden long frame from background work after an idle period.
- **Production practice and trade-off:** Keep individual scheduler tasks short and yield inside long work, or schedule truly optional work at idle priority; the trade-off is background-task latency against a starvation guard that prevents indefinite postponement.

## Expert and Niche Boundary Cases

- **Blocking lanes batch together even when their urgency classes differ — Trigger:** the pending lane mask contains `SyncLane`, `DefaultLane`, and a transition-update lane at the same time. **Observable signal:** the shipped react-dom function extracted from the installed build returns `SyncLane | DefaultLane` as one render lane set, leaving the transition lane pending. **Blast radius:** one blocking update can process another blocking lane in the same render and commit, so code expecting separate commits per blocking priority misreads render counts and intermediate DOM. **Decision/containment rule:** treat blocking updates as one batch when reasoning about tearing and render order, and use transitions or external stores where separation is required. Proof: [`../examples/05-concurrency/concurrency.test.tsx`](../examples/05-concurrency/concurrency.test.tsx) › `"blocking lanes (Sync, InputContinuous, Default) are batched into one render"` — extracts the shipped function and asserts both pending blocking lanes are returned together while the transition lane is excluded.
- **A suspended transition no longer holds back an unrelated transition in 19.3 — Trigger:** transition A suspends on a pending promise while an unrelated transition B updates a sibling inside the same Suspense boundary. **Observable signal:** B commits `<b>b1</b>` while A still renders `<i>a0</i>`; resolving A later updates only A's slot. **Blast radius:** UIs or tests relying on two separate transitions committing atomically now observe an intermediate mixed state, while a shared transition still holds both updates together. **Decision/containment rule:** enqueue updates that must commit together in one `startTransition` call, and test transitions individually rather than assuming entanglement. Proof: [`../examples/05-concurrency/concurrency.test.tsx`](../examples/05-concurrency/concurrency.test.tsx) › `"19.3 untangled transitions: a suspended transition does not hold back an unrelated one"` — asserts B's value commits while A is still suspended and A resolves later without reverting B.
- **Content that starts hidden is pre-rendered without running effects — Trigger:** mount `<Activity mode="hidden">` around a component that logs render and registers a `useEffect`. **Observable signal:** the container contains `prerendered` HTML and the log contains only `render`, with no `effect` entry. **Blast radius:** a hidden pre-rendered route has state and DOM ready but no subscriptions or effect-based data loading when revealed, so widgets depending on effects render empty until visible. **Decision/containment rule:** load data through Suspense-enabled sources or Server Components for pre-rendered content, and start subscriptions only when the Activity is visible. Proof: [`../examples/05-concurrency/concurrency.test.tsx`](../examples/05-concurrency/concurrency.test.tsx) › `"content that starts hidden is pre-rendered (state exists) but effects do not run"` — asserts the hidden tree renders its HTML without running the passive effect.

## Continuity

- **Previous module:** [Module 04: Effects & Synchronization](04-effects-and-synchronization.md) defines when effects run and how hidden Activity trees tear them down.
- **Next module:** [Module 06: Suspense, Streaming SSR & Hydration](06-suspense-streaming-ssr-and-hydration.md) shows how suspension, retry lanes and streaming reveal interact with transitions and the server.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) places this module at route stop 05 of 12, the scheduling core before Suspense and server rendering.
- **Cross-track ownership:** [languages/javascript · Module 06 §4: The HTML event loop processing model](../../../languages/javascript/modules/06-agents-realms-job-queue.md#4-the-html-event-loop-processing-model) owns event-loop scheduling and rendering steps; this track adds React's lane bitmask, cooperative 5 ms slices and priority batching.
- **Cross-track ownership:** [architecture/distributed-systems · Module 12 §4: Formal Methods: TLA+ and PlusCal](../../../architecture/distributed-systems/modules/12-verification-testing-and-fault-injection.md#4-formal-methods-tla-and-pluscal) owns formal specification and bounded model checking theory; this track adds the bounded TLA-ts lane-selection model (`examples/tla/05-lanes.tla.ts`).

## Interview Drill

<details><summary>1. What is a lane and why a bitmask?</summary>

A lane is one bit in a 31-bit mask representing a priority/batch; each update has one lane, fibers and roots carry the union of their pending lanes. Bitmasks make union, removal, intersection and "highest priority" (`lanes & -lanes`) single instructions, and allow batching several priorities into one render — something the earlier single `expirationTime` number could not express.
</details>

<details><summary>2. How does React yield, and what happens to an interrupted render?</summary>

The concurrent work loop checks `shouldYield()` (5 ms slices) between fibers and returns a continuation to the scheduler. If no more urgent work arrived, the next slice resumes from the saved `workInProgress`. If a higher-priority update arrived, React renders and commits it first and later restarts the transition from scratch; the partial work is discarded.
</details>

<details><summary>3. What exactly does <code>startTransition</code> change in the UI?</summary>

Its updates get a transition lane: they render in the background, can be interrupted, and React will not replace already-visible content with a Suspense fallback — it keeps the old UI and reports `isPending` until the new UI is ready. Urgent updates (typing) are processed in between.
</details>

<details><summary>4. What changed with transitions in React 19.3?</summary>

Transitions became independent: each transition lane renders on its own, so a transition suspended on slow data no longer blocks unrelated transitions. Before (19.0–19.2), all pending transition lanes were rendered together. Updates that must appear together should be in one `startTransition`.
</details>

<details><summary>5. Why must updates after an <code>await</code> inside an async transition be wrapped again?</summary>

React tracks the current transition in a synchronous scope; JavaScript has no async context propagation across `await` (AsyncContext is still a proposal), so code after the `await` runs outside the scope and its updates would get a default lane. Wrap them in `startTransition`.
</details>

<details><summary>6. <code>useDeferredValue</code> vs debouncing?</summary>

`useDeferredValue` renders immediately with the old value and then in the background with the new one, restarting if the value changes again; no fixed delay and no work for values that are skipped, but it does not reduce network requests. Debouncing delays the update by a fixed time and reduces requests but adds latency even on fast devices. They are often combined: debounce the fetch, defer the rendering.
</details>

<details><summary>7. How is <code>&lt;Activity mode="hidden"&gt;</code> different from <code>display: none</code> and from conditional rendering?</summary>

Conditional rendering destroys state and DOM. CSS hiding keeps state, DOM and running effects. `<Activity>` keeps state and DOM but unmounts effects and processes updates at the lowest (offscreen) priority, enabling pre-rendering without side effects.
</details>
