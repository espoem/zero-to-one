# 07 · Server Components & the Flight Protocol

> **Track:** `technologies/react` · **React:** 19.3.1 · **Proofs:** [`examples/07-rsc/rsc.test.tsx`](../examples/07-rsc/rsc.test.tsx) (client half), [`examples/07-rsc/server.ts`](../examples/07-rsc/server.ts) (server half, run with `--conditions react-server`), [`examples/07-rsc/flight.ts`](../examples/07-rsc/flight.ts)
>
> **Cross-links.** Export conditions and module resolution at runtime: [languages/javascript](../../../languages/javascript/README.md). `structuredClone`-style serialisation limits: languages/javascript. Authorization models, IDOR and OWASP classification: [architecture/security-identity](../../../architecture/security-identity/README.md). The type-level "serialisable props" constraint and typing `"use server"` arguments: [TypeScript M12](../../../languages/typescript/modules/12-typing-ui-frameworks.md). Framework specifics (Next.js App Router, React Router RSC mode, Waku, Parcel): cross-link only.

React Server Components (RSC) split one React tree across two environments. **Server Components** run only on the server (at build time or per request), can be `async`, read databases and files directly, and ship **no JavaScript** to the browser. **Client Components** are the components you know: they ship to the browser and use state and effects. The two halves communicate through **Flight**, a streaming serialisation of a React tree. This module builds RSC from its mechanics — two module graphs, references, the Flight rows — up to the security model, including the December 2025 remote-code-execution vulnerability (CVE-2025-55182) and the series of denial-of-service fixes that followed.

---

## 1. The model

> **Definition 7.1 (Two module graphs).** An RSC application is bundled twice. The **server graph** is resolved with the `react-server` export condition: in it, `react` resolves to a build without client hooks (`useState`, `useEffect` are absent) and `react-server-dom-*/server` provides the Flight encoder. The **client graph** is resolved normally. A module marked `"use client"` is a **boundary**: in the server graph its exports are replaced by **client references**; in the client graph they are the real components.

> **Definition 7.2 (Client reference).** An opaque value `{$$typeof: Symbol.for("react.client.reference"), $$id, …}` that stands for "export _name_ of client module _id_". The server can pass it around and render it as an element type, but cannot call it.

> **Definition 7.3 (Server reference).** A function marked by `"use server"` and registered with an id. When serialised to the client it becomes a **reference**; calling it on the client sends an HTTP request with the encoded arguments to an endpoint that decodes them and calls the function. A Server Function is therefore an **RPC endpoint**.

The examples run exactly this without a bundler: [`server.ts`](../examples/07-rsc/server.ts) runs in a child process with `node --conditions react-server` (the server graph) and calls `registerClientReference`/`registerServerReference` by hand — what a bundler plugin generates for `"use client"`/`"use server"` modules — and the test file is the client graph, with a fake `__webpack_require__` serving the client "bundle".

```mermaid
flowchart LR
    subgraph Server["Server process (react-server condition)"]
      SC["Server Components<br/>async, DB access"] --> ENC["Flight encoder<br/>renderToPipeableStream"]
      CR["client references<br/>(no code)"] --> ENC
      SR["Server Functions<br/>(registered)"] --> ENC
    end
    ENC -- "Flight rows (text/x-component)" --> DEC
    subgraph Client["Browser / SSR process (default conditions)"]
      DEC["Flight decoder<br/>createFromReadableStream"] --> TREE["React elements"]
      BUNDLE["client bundle<br/>__webpack_require__(id)"] --> TREE
      TREE --> RD["react-dom: render / SSR → HTML"]
    end
    RD -. "call Server Function: POST encoded args" .-> SR
```

### 1.1 Directives

| Directive | Placed | Means | Does **not** mean |
| --- | --- | --- | --- |
| `"use client"` | Top of a module | This module and everything it imports are client code; its exports become client references when imported from the server graph | "Render only on the client" — Client Components are still server-rendered to HTML by SSR |
| `"use server"` | Top of a module, or first statement of an async function | These async functions are Server Functions callable from the client | "This is a Server Component" — Server Components need no directive; they are the default in the server graph |
| `import "server-only"` | Any module | Build error if it ends up in the client graph | Runtime protection |

**Server Components are the default; `"use client"` marks the boundary.** Everything imported by a client module is client code, so the boundary should sit as low (as close to the interactive leaves) as possible.

### 1.2 RSC is not SSR

|  | SSR (`react-dom/server`, Module 06) | RSC |
| --- | --- | --- |
| Output | HTML | Flight (a serialised React tree) |
| Runs | All components, once per request, to produce the first paint | Only Server Components |
| Client then | Downloads JS for **all** components and hydrates | Downloads JS only for Client Components; Server Component output is data |
| Re-render | Not possible without reload | Server can re-render a subtree and stream new Flight (navigation, revalidation); client state is preserved by reconciliation |
| Can use state/effects | Client Components do (on the client) | Server Components cannot |

They compose: a framework renders RSC → Flight on the server, then feeds the Flight into SSR (`react-dom/server` running in the client graph) to produce HTML, and inlines the Flight payload into the HTML so the browser does not refetch it.

---

## 2. Server Components

```tsx
// No directive: a Server Component (server graph).
export default async function NotePage({ id }: { id: string }) {
  const note = await db.notes.find(id); // direct data access, no API layer
  return (
    <article>
      <h1>{note.title}</h1>
      <Markdown source={note.body} /> {/* heavy library: never shipped */}
      <LikeButton noteId={id} initialLikes={note.likes} /> {/* "use client" component */}
    </article>
  );
}
```

Rules:

1. **May be `async`** and `await` directly. Only Server Components can be async; an async Client Component is an error.
2. **No state, no effects, no event handlers, no browser APIs.** `useState`/`useEffect` do not exist in the server build of `react`.
3. **Can render Client Components** and pass them props — subject to serialisation (§4).
4. **Cannot be imported by Client Components.** A client module that imports a server module pulls it into the client graph (it becomes client code, or fails). Instead, pass server output **as props/children** to the client component:

```tsx
// Server Component
<ClientTabs>
  {/* rendered on the server, passed as children */}
  <ServerHeavyPanel />
</ClientTabs>
```

The test "the client decodes rows into React elements…" shows the server-rendered `<b>server-rendered label</b>` passed as a `label` prop into the client `Counter` — the client receives a ready element, not code.

### 2.1 Then vs now: Context in Server Components (19.3)

Server Components can **read** no context (there is no client context on the server). Before 19.3 they also could not **provide** one, so a layout that loaded the current user needed a `"use client"` wrapper just to render `<UserContext.Provider>`. Since **19.3** a Server Component can render a context imported from a client module directly as a provider: `<UserContext value={user}>{children}</UserContext>`. Test "19.3: a Server Component renders a client Context as its provider" decodes the tree and renders `hello ada`. Server Components still cannot _create_ contexts.

---

## 3. The Flight protocol

### 3.1 Rows

A Flight response is a stream of **rows**. Each row is `<id>:<tag?><payload>\n` where `id` is a hexadecimal chunk ID and the optional one-letter tag says how to interpret the payload. Rows can arrive out of order; later rows fill holes referenced by earlier ones. This is the production output of the `tree` scenario (`NODE_ENV=production`, 19.3.1):

```text
1:"client/counter.js"                 ← 19.3 outlines repeated strings into their own rows
2:I["$1",[],"Counter"]                ← I = import: client reference (module id, chunks, export name)
3:"$Sreact.suspense"                  ← a well-known Symbol
0:["$","main",null,{"children":[["$","h1",null,{"children":"RSC"}],
   ["$","$L2",null,{"start":3,"label":["$","b",null,{"children":"server-rendered label"}]}],
   ["$","$3",null,{"fallback":["$","i",null,{"children":"loading"}],"children":"$L4"}]]}]
4:["$","p",null,{"children":"loaded on the server"}]   ← the async component, streamed when it resolved
```

An element is encoded as the array `["$", type, key, props]`. String values starting with `$` are **references**:

| Encoding | Meaning |
| --- | --- |
| `"$1"` | Value of chunk 1 |
| `"$L2"` | **Lazy** reference to chunk 2 (a client component or a not-yet-resolved subtree) |
| `"$@5"` | A **Promise** resolved by chunk 5 |
| `"$S…"` | Symbol (`Symbol.for(…)`) |
| `"$D…"`, `"$n…"`, `"$Q…"`, `"$W…"` | Date, BigInt, Map, Set |
| `"$undefined"`, `"$NaN"`, `"$-0"`, `"$Infinity"`, `"$-Infinity"` | Values JSON cannot express |
| `"$h…"` | Server reference |
| `"$$…"` | A literal string that began with `$` (escaped) |
| `N:E{…}` | Error row (with `digest`) |
| `N:o3,<bytes>` | Binary row (typed array, length-prefixed) |
| `N:D…`, `N:J…` | DEV-only debug info (component names, timings, **source file paths**) |

> **Version-specific.** Row tags and encodings change between minors. 19.3 added string outlining/dedupe and other row types; DEV builds add `D`/`J` debug rows that include absolute source paths (another reason to never serve a DEV build). The tests assert on a few rows with a pinned version; do not parse Flight yourself in application code — use the decoder.

### 3.2 Streaming and Suspense across the wire

An async Server Component inside `<Suspense>` becomes a lazy hole (`"$L4"`) in the root row; its row (`4:…`) is written when it resolves. The client renders the fallback for the hole and suspends on the lazy reference until the row arrives — **Suspense works end to end**, and the HTML stream (Module 06) and the Flight stream share the same boundaries. Since 19.3 `<Activity>` is also supported in Flight.

### 3.3 What the client does

`createFromReadableStream`/`createFromFetch` (browser) or `createFromNodeStream` (SSR) parse rows into React elements. For each `I` row the client calls the bundler's runtime (`__webpack_require__(id)[name]`, loading `chunks` first) to get the real component. The result is a normal element tree (test: `isValidElement(tree)`) that the client renders and **reconciles** with what is on screen — which is how a server re-render (navigation, revalidation) can update the page without losing client state such as input text or open dropdowns.

---

## 4. Serialisation: what can cross

Props passed from Server to Client Components, and arguments/return values of Server Functions, must be serialisable by Flight (test "rich values survive the boundary…"):

| Supported | Not supported |
| --- | --- |
| Primitives incl. `undefined`, `NaN`, `-0`, `±Infinity`, `BigInt` | **Functions** (except Server Functions) — test "NEGATIVE: a plain function prop…" (_Event handlers cannot be passed to Client Component props_) |
| Plain objects, arrays, `Map`, `Set`, `Date` | **Class instances**, objects with null prototype — test "NEGATIVE: class instances…" (_Only plain objects, and a few built-ins…_) |
| Typed arrays, `ArrayBuffer`, `Blob`, `FormData` | Symbols not registered with `Symbol.for` |
| **Promises** (streamed; read with `use`) | Closures over server resources (DB connections, file handles) |
| React elements (JSX), client references, Server Functions | DOM nodes, Web streams in some directions (check the version) |
| Iterables/async iterables (version-dependent) |  |

Observed details worth knowing: a property whose value is `undefined` arrives as `undefined` but the key is **absent** after decoding (19.3.1); repeated objects are deduplicated by reference; promises let you **start** data loading on the server and **finish** it on the client (`<Comments commentsPromise={getComments()} />` + `use(commentsPromise)` in a Client Component, without blocking the server render).

> **Security corollary.** Serialisation is also an _exposure_ boundary: every prop you pass to a Client Component is sent to the browser, visible in the page source. Passing a whole `user` row from the database to a client avatar ships the password hash too. Select fields explicitly (a "DTO" per boundary). React's experimental `taintObjectReference`/`taintUniqueValue` APIs (canary/experimental channel only, not in 19.3 stable) aim to make such leaks throw.

---

## 5. Per-request caching: `cache` and `cacheSignal`

```tsx
import { cache, cacheSignal } from 'react';

const getUser = cache(async (id: string) => {
  return db.users.find(id, { signal: cacheSignal() }); // abort when the render no longer needs it
});
```

- `cache(fn)` (Server Components only) memoises by arguments (by `Object.is` per argument) **for the duration of one server request**; two components calling `getUser("1")` share one call — test "cache dedupes within one request…" logs one `db hit`. It is not a cross-request cache; use your data layer or the framework cache for that.
- `cacheSignal()` (**19.2**) returns an `AbortSignal` for the current cache scope: aborted when the render **completes, is aborted, or fails**. Outside a render it returns `null` (tested: `outsideRenderIsNull: true`, `abortedAfterRender: true`). Pass it to `fetch`/DB drivers so abandoned work is cancelled.
- Call `cache` at **module level**: `cache()` inside a component creates a new cache per render (no sharing).

---

## 6. Server Functions (`"use server"`)

```tsx
// actions.ts
"use server";
export async function deleteNote(id: string) { … }

// A Client Component imports it (it becomes a reference) and calls it,
// or a Server Component passes it as a prop / form action.
<form action={deleteNote.bind(null, note.id)}>…</form>
```

On the wire the function is `{"id":"server/notes.js#deleteNote","bound":null}` referenced as `"$h…"` — an **ID, never code** (test "a Server Function crosses as a reference"). Calling it from the client POSTs the arguments encoded with `encodeReply`; the server's endpoint calls `decodeReply` (or `decodeAction` for progressive-enhancement form posts) and invokes the registered function. Module 08 covers the UI side (`useActionState`, `useOptimistic`, ordering).

### 6.1 The security model

> **A Server Function is a public, unauthenticated-by-default HTTP endpoint whose arguments are attacker-controlled.**

The UI deciding _when_ the button is shown is irrelevant: anyone can POST any encoded arguments to the action ID (IDs are discoverable from the client bundle). The tests demonstrate this without any UI:

- "arguments are whatever the request body says": `encodeReply(["n2"])` → `decodeReply` → `["n2"]`.
- "NEGATIVE (IDOR): an action without an authorization check deletes another user's note": the session is Alice, the UI only lists Alice's notes, yet POSTing Bob's ID deletes it.
- "the action re-checks input and ownership on the server": validating the _type_ (rejects `{ $ne: null }`) and the _ownership_ stops both attacks.

Checklist for every Server Function:

1. **Authenticate** (read the session from cookies/headers on the server, never from arguments).
2. **Authorise** the specific object (ownership/permission check) — this is OWASP _Broken Access Control_.
3. **Validate** every argument's shape at runtime (a schema; typing it is [TS M11](../../../languages/typescript/README.md)). TypeScript types do not exist at runtime.
4. **Treat closed-over values as client-supplied** if they were bound on the client (`.bind(null, id)` arguments are serialised and sent back).
5. **Do not return secrets**; return values are serialised to the client like props.
6. **Rate-limit and size-limit** the endpoint (the 2026 DoS advisories below exploit decoding cost).
7. Frameworks add **CSRF** protections (e.g. Origin checks for POSTs); React itself does not authenticate requests.

---

## 7. CVE-2025-55182 and the 2025–2026 RSC advisories

### 7.1 What happened

On **2025-12-03** the React team disclosed **CVE-2025-55182**, CVSS **10.0**: _"an unauthenticated remote code execution vulnerability in React Server Components"_, caused by _"a flaw in how React decodes payloads sent to React Server Function endpoints"_ ([react.dev advisory](https://react.dev/blog/2025/12/03/critical-security-vulnerability-in-react-server-components)). Key properties:

- **Affected:** `react-server-dom-webpack`, `react-server-dom-parcel`, `react-server-dom-turbopack` versions **19.0.0, 19.1.0, 19.1.1, 19.2.0**, and therefore every framework bundling them: Next.js (App Router), React Router RSC, Waku, `@parcel/rsc`, `@vitejs/plugin-rsc`, `rwsdk`.
- **No Server Functions required:** _"Even if your app does not implement any React Server Function endpoints it may still be vulnerable if your app supports React Server Components"_ — the decoding endpoint exists whenever RSC is wired up.
- **Not affected:** apps without a React server, and apps without an RSC-capable framework/bundler (plain SPA, classic SSR without RSC).
- **Fixed in:** 19.0.1, 19.1.2, 19.2.1 (2025-12-03). Reported 2025-11-29 via Meta's bug bounty; fix rolled out with hosting providers before disclosure.

The root cause class is **unsafe deserialisation**: the reply decoder (the inverse of Flight, used for Server Function arguments) could be driven by a crafted payload into resolving references to objects and properties it should never reach, ultimately executing attacker-chosen code. That is the same class as Java deserialisation gadgets or Python `pickle`: a _rich_ serialisation format with references is a powerful attack surface when it parses **untrusted input**.

### 7.2 The follow-up advisories

Hardening the decoder surfaced more issues. All are in the same three packages and are fixed per release line:

| CVE | Published | Type | CVSS | Fixed in (19.0 / 19.1 / 19.2 / 19.3) |
| --- | --- | --- | --- | --- |
| CVE-2025-55182 | 2025-12-03 | **RCE** via Server Function payload decoding | 10.0 | 19.0.1 / 19.1.2 / 19.2.1 |
| CVE-2025-55184 | 2025-12-11 | DoS: infinite loop on deserialisation | 7.5 | 19.0.2 / 19.1.3 / 19.2.2 (incomplete) |
| CVE-2025-55183 | 2025-12-11 | Source code exposure: a Server Function's source returned via stringification | 5.3 | 19.0.2 / 19.1.3 / 19.2.2 |
| CVE-2025-67779 | 2025-12-11/12 | DoS: incomplete fix of 55184 | 7.5 | 19.0.3 / 19.1.4 / 19.2.3 |
| CVE-2026-23864 | 2026-01-26 | DoS: crashes, OOM, CPU | 7.5 | 19.0.4 / 19.1.5 / 19.2.4 |
| CVE-2026-23869 | 2026-04-08 | DoS: CPU for up to a minute | 7.5 | 19.0.5 / 19.1.6 / 19.2.5 |
| CVE-2026-23870 | 2026-05-06 | DoS: OOM / CPU | 7.5 | 19.0.6 / 19.1.7 / 19.2.6 |
| CVE-2026-44907 | 2026-07-21 | DoS: excessive CPU | 7.5 | 19.0.8 / 19.1.9 / 19.2.8 |
| CVE-2026-126187 | 2026-11-10 | **Critical RCE** via crafted RSC payloads | Critical | 19.0.9 / 19.1.10 / 19.2.9 / 19.3.1 (19.3.0 affected) |

Sources: the [12-11 React follow-up post](https://react.dev/blog/2025/12/11/denial-of-service-and-source-code-exposure-in-react-server-components) (55183/55184/67779/23864); GitHub advisories GHSA-479c-33wc-g2pg (CVE-2026-23869), GHSA-rv78-f8rc-xrxh (CVE-2026-23870) and GHSA-wx67-qw84-cm4g (CVE-2026-44907) with their OSV records. 19.3.0 (2026-09-09) was released after all of them. The 2026-10-14 releases (19.3.1 and 19.0.9/19.1.10/19.2.9 on the same day) had no published advisory at the time of verification (2026-10-29), but were later published as the fixes for CVE-2026-126187 (GHSA-xqc2-xf4c-x3h3, critical, published 2026-11-10: unauthenticated RCE via crafted RSC payloads in the rare case where responses transport multiple typed arrays and an attacker-controlled value; affects 19.0.0–19.0.8, 19.1.0–19.1.9, 19.2.0–19.2.8 and 19.3.0) — take the latest patch of your line regardless.

The source-exposure CVE is instructive: _"Only secrets in source code may be exposed"_, i.e. hard-coded keys in Server Function bodies; runtime `process.env` values were not. Never hard-code secrets, even in server-only code.

### 7.3 Then vs now: running RSC in production

|  | Then (pre-patch RSC setups, 19.0.0–19.2.0, until December 2025) | Now |
| --- | --- | --- |
| Version policy | `react-server-dom-*` pinned implicitly by the framework; teams upgraded React by minors only | Patch-level hygiene: subscribe to React/framework advisories; take every patch of your release line; Dependabot/Renovate on `react-server-dom-*` and the framework |
| Threat model | "Server Functions are internal functions with nice ergonomics" | Server Functions and the RSC endpoint are **public deserialisation endpoints**: authN/authZ/validation in every function, request size limits and rate limits at the edge |
| Exposure | RSC endpoint reachable even if the app defines no Server Functions | Same — so _every_ RSC app must patch, not only those using actions |
| Defence in depth | — | Hosting-provider WAF rules can reduce exposure (the advisory mentions coordinating with hosting providers), but **only patching fixes it** |
| Version check in CI | — | A gate test like "the installed react-server-dom-webpack is at or above the patched floor" |

**Migration steps** for an existing RSC app:

1. Identify which `react-server-dom-*` your framework uses (`npm ls react-server-dom-webpack react-server-dom-turbopack react-server-dom-parcel`; Next.js vendors its own copy, so upgrade `next` itself to the patched release for your line).
2. Upgrade `react`, `react-dom` and `react-server-dom-*` **together to the same exact version** (Module 01 §7.3); for Next.js upgrade to the patched `next` for your minor.
3. Redeploy; rotate secrets that were hard-coded in Server Function source (CVE-2025-55183).
4. Add the CI version gate and a dependency-update bot; review every Server Function against §6.1.

**Pitfall when mixing:** in monorepos with React Native or multiple apps, upgrade only the `react-server-dom-*` packages where `react`/`react-dom` must stay put — but then they must still match `react` exactly, or the decoder throws at runtime. The React advisory explicitly recommends updating only the impacted packages in React Native monorepos.

The version-gate tests ("the version gate itself…", "the installed react-server-dom-webpack is at or above the patched floor") encode the table above and also assert that `react`, `react-dom` and `react-server-dom-webpack` are the same version.

---

## 8. Production failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| "Event handlers cannot be passed to Client Component props" | Passing a function from a Server Component | Move the handler into a Client Component, or pass a Server Function |
| "Only plain objects… can be passed to Client Components" | Passing class instances (ORM entities, `Decimal`, `URL`) | Map to plain DTOs |
| `useState is not a function` / "… only works in Client Components" | Hook used in a server-graph module | Add `"use client"` to the interactive component |
| Client bundle suddenly huge | `"use client"` too high (a layout) pulls everything into the client graph | Push the boundary to leaves; pass server content as `children` |
| Secrets in page source | Whole DB rows passed as props; secrets in Server Function return values | Explicit field selection; `server-only` imports |
| Data deleted by an unauthorised user | Server Function trusts arguments (IDOR) | §6.1 checklist |
| Server CPU/memory spikes from small requests | Unpatched RSC decoder DoS | Patch to the floor in §7.2; size limits; rate limits |
| Duplicate DB queries per request | No `cache()` around data access, or `cache()` created inside components | Module-level `cache` |
| Work continues after the client navigated away | No cancellation | Pass `cacheSignal()` to fetch/DB |
| "Incompatible React versions" at runtime | `react-server-dom-*` and `react` differ | Same exact versions |

---

## 9. Executable proofs

| Claim | Test (`rsc.test.tsx`) |
| --- | --- |
| Flight rows: `I` client refs, symbols, lazy holes, late rows; server code not shipped | "a server tree streams as rows…" |
| Client decodes to elements and resolves client components from its own bundle | "the client decodes rows…" |
| Rich serialisation incl. Promise; undefined-key behaviour | "rich values survive the boundary…" |
| Functions and class instances rejected | two `NEGATIVE` tests |
| Server Functions are references | "a Server Function crosses as a reference…" |
| 19.3 Context provider from a Server Component | "19.3: a Server Component renders a client Context…" |
| `cache` dedupe and `cacheSignal` lifecycle | "cache dedupes within one request…" |
| Server Functions are public endpoints; IDOR; fix | "Server Functions are public endpoints" (3 tests) |
| Patched-version gate for CVE-2025-55182 and follow-ups; version lockstep | "security patch level…" (2 tests) |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: A Client Component imports a Server Component module and pulls the server graph into the browser build**

- **Naive assumption / failure mode:** A `"use client"` component imports a data-loading Server Component directly, assuming the server module stays on the server while its rendered output is used on the client.
- **Mechanism and observable signal:** Everything imported by a client module is client code in the server-graph boundary rules, so the server module and its database or Node-only imports are pulled into the client bundle or fail to resolve; the observable signal is a bundler error for a server-only package or server source appearing in the browser bundle.
- **Production practice and trade-off:** Invert the direction: render the Client Component from a Server Component and pass server-rendered content as `children` or serialisable props; the trade-off is explicit composition and prop boundaries instead of direct imports.

**Case 2: `cache(fn)` misses deduplication when called with fresh object arguments**

- **Naive assumption / failure mode:** Two Server Components call a module-level `cache(async (filter) => …)` helper with `{ id: "1" }` object literals and expect one database hit per request.
- **Mechanism and observable signal:** `cache` memoises per request by `Object.is` per argument, so two freshly allocated objects are different cache keys; the observable signal is two `db hit 1` log entries in one request instead of one.
- **Production practice and trade-off:** Pass primitive keys, or normalise objects into a stable key before the cached function, and keep `cache` at module scope; the trade-off is a narrower function signature against per-request deduplication working as intended.

**Case 3: Serving a development Flight build exposes source paths and timings**

- **Naive assumption / failure mode:** A staging server that uses a development build for easier debugging is expected to expose only the same row tags as production Flight output.
- **Mechanism and observable signal:** Flight DEV builds add `D` and `J` debug rows containing component names, timings and absolute source file paths, so the observable stream (and inlined Flight payload) contains internal file paths and server-side structure not present in production rows.
- **Production practice and trade-off:** Serve only `NODE_ENV=production` builds from any reachable server or staging host, and strip inlined Flight debug payloads from public responses; the trade-off is losing owner stacks and debug metadata outside local development.

## Expert and Niche Boundary Cases

- **Rich Flight values survive except that `undefined`-valued keys disappear — Trigger:** send a props object containing `Date`, `Map`, `Set`, `BigInt`, `undefined`, `NaN`, `-0`, `±Infinity`, bytes, and a Promise from a Server Component to a Client Component. **Observable signal:** the raw rows contain `$D`, `$n`, and `$@` reference tags; after decoding, every value keeps its type and sign except `'undef' in v` is false. **Blast radius:** presence checks, default-parameter merges and object spreads diverge between server and client code, while class instances and plain functions still fail serialisation outright. **Decision/containment rule:** design boundary props as explicit DTOs with nullable fields rather than relying on `undefined` keys, and keep class instances on the server. Proof: [`../examples/07-rsc/rsc.test.tsx`](../examples/07-rsc/rsc.test.tsx) › `"rich values survive the boundary: Date, Map, Set, BigInt, undefined, NaN, -0, ±Infinity, bytes, Promise"` — asserts each encoded form and decoded value, including the absent `undef` key and the resolved Promise.
- **A Server Component can provide a client Context directly in 19.3 — Trigger:** a Server Component rendered in the `react-server` process imports a client `UserContext` and renders it as a provider around a client consumer. **Observable signal:** the Flight stream decodes and `renderToString` produces `<p>hello <!-- -->ada</p>`. **Blast radius:** on older React versions this pattern needs a `"use client"` wrapper, so a mix of versions fails or silently pulls the layout into the client graph. **Decision/containment rule:** keep context creation in a client module, provide it from Server Components only when the entire runtime is on 19.3+, and verify with a server-graph test. Proof: [`../examples/07-rsc/rsc.test.tsx`](../examples/07-rsc/rsc.test.tsx) › `"19.3: a Server Component renders a client Context as its provider"` — asserts the server-rendered Flight output decodes to the context value `ada`.
- **Patched-version gates are per release line, not a single floor — Trigger:** run the security version gate over old and new patch versions of every 19.x line. **Observable signal:** the gate rejects `19.2.0`, `19.2.1`, `19.2.5`, `19.2.7`, and `19.0.7`, while accepting `19.2.9`, `19.1.10`, `19.0.9`, and `19.3.1`; and rejects `19.2.8`, `19.1.9`, `19.0.8`, and `19.3.0`; the installed `react-server-dom-webpack` also equals the `react` and `react-dom` versions. **Blast radius:** updating only for CVE-2025-55182 (19.2.1) leaves follow-up DoS and source-exposure fixes missing, while a wrong floor lets a vulnerable patch through CI. **Decision/containment rule:** encode the per-line floor table, bump it with every advisory, and fail CI on any installed version below the floor or any version mismatch across the three packages. Proof: [`../examples/07-rsc/rsc.test.tsx`](../examples/07-rsc/rsc.test.tsx) › `"the version gate itself: vulnerable versions are rejected"` — asserts the vulnerable and patched boundary versions per line.

## Continuity

- **Previous module:** [Module 06: Suspense, Streaming SSR & Hydration](06-suspense-streaming-ssr-and-hydration.md) supplies the streaming shell, Suspense boundaries and hydration model that Flight composes with.
- **Next module:** [Module 08: Actions, Forms & Optimistic UI](08-actions-forms-and-optimistic-ui.md) builds client-side mutations on top of Server Functions, form actions and optimistic state.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) places this module at route stop 07 of 12, the server/client boundary after streaming SSR and before actions.
- **Cross-track ownership:** [languages/javascript · Module 08 §6: Package exports and conditions at runtime](../../../languages/javascript/modules/08-modules.md#6-package-exports-and-conditions-at-runtime) owns export conditions and runtime module resolution; this track adds the `react-server` condition, two module graphs and Flight references.
- **Cross-track ownership:** [architecture/security-identity · Module 11 §2: A01:2025 — Broken Access Control, SSRF & DNS Rebinding](../../../architecture/security-identity/modules/11-web-and-api-vulnerability-classes.md#2-a012025--broken-access-control-ssrf--dns-rebinding) owns access-control and IDOR taxonomy; this track adds the Server Function authorization/validation checklist and the RSC advisory history.

## Interview Drill

<details><summary>1. What is a React Server Component and what can't it do?</summary>

A component that runs only in the server module graph (build time or per request), can be async and access server resources directly, and ships no JavaScript; its output is serialised as Flight. It cannot use state, effects, event handlers, browser APIs or context consumption, and Client Components cannot import it (it must be passed as props/children).
</details>

<details><summary>2. What does <code>"use client"</code> actually do?</summary>

It marks a module boundary between the server and client graphs. When imported from the server graph, the module's exports become client references (id + export name); the bundler puts the module and everything it imports into the client bundle. Client Components are still server-rendered to HTML by SSR; the directive is about module graphs, not "client-only rendering".
</details>

<details><summary>3. Explain RSC vs SSR.</summary>

SSR renders the full tree to HTML for first paint and then hydrates all components on the client. RSC renders only Server Components to a serialised tree (Flight) whose code never ships; it can re-render on the server later and the client reconciles the new tree while preserving client state. Frameworks combine them: RSC → Flight → SSR → HTML plus inlined Flight.
</details>

<details><summary>4. What is in a Flight row?</summary>

`id:tag?payload` lines: element arrays `["$", type, key, props]`, `I` rows for client module references, string references like `$L` (lazy), `$@` (promise), `$S` (symbol), `$D`/`$n`/`$Q`/`$W` for Date/BigInt/Map/Set, `$h` for server references, `E` error rows with digests, binary rows, and DEV-only debug rows. Rows stream out of order and fill holes; the format is version-specific.
</details>

<details><summary>5. What can you pass from a Server Component to a Client Component?</summary>

Serialisable values: primitives (including undefined, NaN, BigInt), plain objects/arrays, Map, Set, Date, typed arrays, FormData, promises, JSX, client references and Server Functions. Not plain functions, class instances, or non-registered symbols. Everything passed is visible to the client.
</details>

<details><summary>6. Why are Server Functions a security risk and what must every one do?</summary>

They are public HTTP endpoints with attacker-controlled arguments; hiding a button prevents nothing. Each must authenticate from the server-side session, authorise the specific resource, validate arguments at runtime, avoid returning secrets, and be rate/size limited. Bound arguments travel through the client and are untrusted too.
</details>

<details><summary>7. Describe CVE-2025-55182 and how you would respond.</summary>

A CVSS 10 unauthenticated RCE in the RSC reply decoder (`react-server-dom-*` 19.0.0–19.2.0), reachable in any RSC app even without Server Functions; fixed in 19.0.1/19.1.2/19.2.1, with follow-up DoS and source-exposure fixes through 2026 (current floors 19.0.9/19.1.10/19.2.9, or 19.3.1+ after CVE-2026-126187). Response: upgrade the framework/`react-server-dom-*` in lockstep with react, redeploy, rotate secrets hard-coded in server functions, add a CI version gate and update bot, and treat the endpoint as untrusted input.
</details>
