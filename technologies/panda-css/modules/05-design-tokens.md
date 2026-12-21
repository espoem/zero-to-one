# Module 05 · Design Tokens and Semantic Tokens

> **Verified against** `@pandacss/dev` 2.4.0, `@pandacss/preset-panda` 2.4.0 on 2026-10-29. **Executable proof:** [`examples/system/tokens.ts`](../examples/system/tokens.ts), [`semantic-tokens.ts`](../examples/system/semantic-tokens.ts); fixtures [`05-tokens.ts`](../examples/fixtures/positive/05-tokens.ts) and [`05-property-registration.ts`](../examples/fixtures/positive/05-property-registration.ts) with snapshots; [`configs/property-fallback.config.ts`](../examples/fixtures/configs/property-fallback.config.ts); the strict-mode type tests in [`examples/react/src/type-tests.ts`](../examples/react/src/type-tests.ts); `panda codegen --spec` test in [`cli.test.ts`](../examples/tests/cli.test.ts); the token-chain test in [`e2e-fixtures.test.ts`](../examples/tests/e2e-fixtures.test.ts).

Design-token theory (tiers, naming, the W3C Design Tokens Community Group format and its tooling) is owned by [`languages/css`](../../../languages/css/README.md) (module "CSS architecture & design tokens at scale"). Custom properties and `@property` semantics are owned by the same track (module "Custom properties, `@property` & CSS functions"). This module covers Panda's token model: how tokens are declared, referenced, compiled to custom properties, typed, and shipped.

---

## 5.1 Formal model

A Panda **token** is a pair `(path, value)` where `path` is `category.segment(.segment)*` (for example `colors.brand.600`) and the category is one of Panda's token categories. A token dictionary _D_ maps paths to values. Values may contain **references** `{path}` to other tokens, so _D_ induces a directed graph _G = (paths, references)_. Panda requires _G_ to be acyclic and every reference to resolve:

| Violation | Diagnostic |
| --- | --- |
| `{colors.brand}` points at nothing | `config_token_missing_reference` |
| Reference cannot be resolved | `config_token_unknown_reference` |
| Token refers to itself | `config_token_self_reference` |
| Cycle `a → b → a` | `config_token_circular_reference` (message shows the chain) |
| `red: '#f00'` instead of `{ value: '#f00' }` | `config_token_missing_value` |

Two kinds of tokens:

- **Core (primitive) tokens**, `theme.tokens`: unconditional values (`brand.600 = #4f46e5`).
- **Semantic tokens**, `theme.semanticTokens`: values that reference other tokens and **may vary by condition** (`accent.default = brand.600` in light, `brand.500` in dark).

Compilation maps each token to a CSS custom property named from its path, `--<category>-<path-with-dashes>`, declared on `cssVarRoot` (default `:where(:root, :host)`) in `@layer tokens`. A reference compiles to `var(--…)`, so the **reference chain survives into CSS** and is resolved by the browser at computed-value time. That is what makes theme switching a pure-CSS operation.

```css
/* 05-tokens snapshot (abridged) */
@layer tokens {
  :where(:root, :host) {
    --colors-ink-900: #18181b;
    --colors-fg-default: var(--colors-ink-900);
    --spacing-gutter: var(--spacing-4);
  }
  :where(.dark, [data-color-mode='dark']) {
    --colors-fg-default: var(--colors-ink-50);
  }
  @media (width >= 48rem) {
    :where(:root, :host) {
      --spacing-gutter: var(--spacing-6);
    }
  }
}
```

The Playwright test `semantic token chain resolves through var() references` renders `.c_fg.default` and reads `rgb(24, 24, 27)` (= `ink.900`).

---

## 5.2 Declaring tokens

```ts
// examples/system/tokens.ts
export const tokens = defineTokens({
  colors: {
    brand: { 50: { value: '#eef2ff' }, 600: { value: '#4f46e5' } /* … */ },
  },
  radii: { control: { value: '{radii.md}' } }, // a core token may reference another
  durations: { snappy: { value: '120ms' } },
});

// examples/system/semantic-tokens.ts
export const semanticTokens = defineSemanticTokens({
  colors: {
    fg: { default: { value: { base: '{colors.ink.900}', _dark: '{colors.ink.50}' } } },
    accent: { default: { value: { base: '{colors.brand.600}', _dark: '{colors.brand.500}' } } },
  },
  spacing: {
    gutter: { value: { base: '{spacing.4}', md: '{spacing.6}' } }, // a breakpoint condition
  },
});
```

Rules worth memorising:

- Every leaf is an object with `value` (plus optional `description`, `deprecated`, and `type` for some categories). `description` documents the token (Studio, spec); `deprecated: true` produces `deprecated_token_used` when `token('…')` references it.
- `DEFAULT` gives a group its own value: `bg: { DEFAULT: {…}, muted: {…} }` lets you write both `bg: 'bg'` and `bg: 'bg.muted'`.
- Semantic-token conditions are restricted to **at-rule and parent-selector conditions** (`_dark` = `.dark &`, `md`, `_osDark`). A condition that targets the element itself (`_hover`) cannot change a custom property declared on the root.
- Put everything under `theme.extend` unless you mean to replace a preset's entry ([Module 06](./06-color-mode-and-theming.md#then-vs-now-overriding-theme-keys)).

### Categories

`preset-panda` populates these categories, and utilities bind properties to them: `colors`, `gradients`, `sizes`, `spacing`, `fonts`, `fontSizes`, `fontWeights`, `letterSpacings`, `lineHeights`, `radii`, `borders`, `borderWidths`, `shadows`, `blurs`, `easings`, `durations`, `animations`, `opacity`, `zIndex`, `aspectRatios`, `cursor`, `assets`. `panda doctor` reports `token categories: 17` for the fixture project (those with at least one token defined).

Category binding is what makes `p: '4'` mean `var(--spacing-4)` and `w: '4'` mean `var(--sizes-4)`. Spacing tokens are also merged into `sizes`, and negative spacing (`mx: '-4'`) compiles to `calc(var(--spacing-4) * -1)` (visible as `translate-y_-1` in the `05-property-registration` snapshot).

### Then vs now: `sizes.prose`

`preset-panda` 2.x changed `sizes.prose` from `65ch` to `60ch` (visible in the React build CSS: `--sizes-prose:60ch`). It is a silent visual change that only screenshot tests catch. To keep v1 measure: `theme.extend.tokens.sizes.prose = { value: '65ch' }`.

---

## 5.3 Five ways to reference a token

| Form | Example | Compiles to | Theme-aware? |
| --- | --- | --- | --- |
| Category value | `color: 'brand.600'` | `var(--colors-brand-600)` | Yes |
| Curly reference in a string | `boxShadow: '0 0 0 2px {colors.brand.100}'` | `0 0 0 2px var(--colors-brand-100)` | Yes |
| `token()` inside a string | `border: '1px solid token(colors.danger, crimson)'` | `var(--colors-danger, crimson)` | Yes, with fallback |
| Opacity modifier | `bg: 'brand.500/40'` | `color-mix(in oklab, var(--colors-brand-500) 40%, transparent)` | Yes |
| `token()` **function call** | `borderColor: token('colors.brand.700')` | `#4338ca` (the raw value) | **No** |

The last row is a trap shown in the [`05-tokens`](../examples/fixtures/__snapshots__/05-tokens.css) snapshot: the compiler folds the generated `token()` function to the token's raw value at build time, so the class is `.bd-c_\#4338ca` and it will **not** follow a theme or dark-mode switch. Use `token.var('colors.brand.700')` (folds to `var(--colors-brand-700)`) or a category value instead. Reserve the JS `token()` for places that need a literal: canvas, chart libraries, `<meta name="theme-color">`.

The opacity modifier accepts a number (`/40`) or an `opacity` token (`/half`); anything else warns `invalid_color_opacity_modifier`. `color-mix()` in OKLab needs Baseline 2023 browsers (see `languages/css`).

---

## 5.4 Registered variables: `@property` and `propertyFallback`

Composed utilities (`translate`, `scale`, `filter`, `backdropFilter`, gradients, rings) work by setting internal variables (`--translate-y`) that one composing declaration reads (`translate: var(--translate-x) var(--translate-y)`). The axis utility alone only sets the variable; opt in with the composer:

```ts
css({ translate: 'auto', translateY: '-1', filter: 'auto', blur: 'sm' });
```

### Then vs now: universal variable reset → `@property`

|  | v1 | v2 |
| --- | --- | --- |
| Defaults for internal variables | A reset of about 34 variables on `*, ::before, ::after, ::backdrop` shipped in every build | Each variable is registered with `@property` (syntax, `inherits: false`, `initial-value`) in `@layer base`, **only when used** |
| Cost | Every element carries the variables; style recalcs touch them | Only used registrations ship |
| Browser floor | Any browser with custom properties | `@property`: Chrome 85+, Safari 16.4+, Firefox 128+. Older browsers drop the affected utilities rather than render them wrongly |
| Escape hatch | — | `optimize.propertyFallback: true` emits the plain reset too |

The [`05-property-registration`](../examples/fixtures/__snapshots__/05-property-registration.css) snapshot shows `@property --translate-y { syntax: '<length-percentage>'; inherits: false; initial-value: 0; }` and no universal reset. With [`property-fallback.config.ts`](../examples/fixtures/configs/property-fallback.config.ts) the test finds `*, ::before, ::after, ::backdrop { … --translate-y: 0; }` in addition. Old Safari itself cannot be tested here; the snapshot of the fallback declarations is the proof we can run.

---

## 5.5 Strict modes

Panda's types are generated from the dictionary, so the type checker can enforce token usage.

| Option | Effect | Escape hatch |
| --- | --- | --- |
| `strictTokens: true` | Token-bound properties accept only token names (`color: '#ff0000'` is a type error) | `'[#ff0000]'` |
| `strictPropertyValues: true` | Keyword-only properties (`display`, `position`, `flexDirection`, border styles…) accept only their keywords | `'[var(--x)]'` |

The React app enables both. [`type-tests.ts`](../examples/react/src/type-tests.ts) holds `@ts-expect-error` lines for `color: '#ff0000'`, `p: '13px'`, `display: 'abc'`, an unknown `token('colors.brand.650')`, and an unknown recipe variant; `npm run typecheck` fails if any of them stops being an error. The escape hatch `'[18rem]'` is used for real in [`App.tsx`](../examples/react/src/App.tsx) and compiles to `width: 18rem`.

Strictness is **type-level only**. The compiler still emits CSS for a raw value in a `.js` file or behind `as any`. Treat it as a review signal: bracket values are greppable.

Cost: `strictTokens` turns every token-bound property into a large string-literal union, which increases type-check time in big apps (see [Module 09](./09-jsx-factory-and-style-props.md) on `jsxStyleProps`).

---

## 5.6 Shipping fewer tokens: `optimize.removeUnusedTokens`

By default every token in the dictionary is emitted. `optimize.removeUnusedTokens: true` emits only tokens reachable from used styles **including references** (in the `07-recipes` snapshot, `--radii-md` is kept because the used `--radii-control` references it). The fixture config in this track enables it, which is why each snapshot is a few hundred bytes. `removeUnusedKeyframes` does the same for `theme.keyframes`. Turn these off if other code reads variables by name (third-party CSS, `token.var()` in a non-scanned file).

Other knobs: `cssVarRoot` (selector for declarations), `prefix: 'acme'` or `prefix: { cssVar: 'acme', className: 'acme' }` (namespacing emitted class and variable names), `hash` (hashed variable names).

---

## 5.7 Tokens outside Panda

- **JSON spec.** `panda codegen --spec` writes `<outdir>/specs/design-system.json` (`schemaVersion: 1`) with categories, tokens, conditions, themes, recipes and patterns. Token entries keep `originalValue` (`{colors.brand.600}`) and the `cssVar`; the CLI test asserts both. Use it to feed docs sites, Figma sync or Storybook. `--spec=<path>` must be a relative path inside the project (an absolute temp path is rejected with `artifact output path must be a contained relative path`, observed while writing the test).
- **W3C DTCG files.** The Panda docs say its token format "follows" the W3C Design Tokens spec, but the shape differs (`value`/`description` vs DTCG `$value`/`$type`/`$description`), and Panda 2.4.0 has no DTCG importer (no DTCG reader in the package source as of 2026-10-29). Convert DTCG files with Style Dictionary or Terrazzo into a `defineTokens` module. Do not claim DTCG compliance.
- **Panda Studio.** `panda studio` (2.4.0) opens the hosted Studio, live-connected to your config, to browse tokens.

---

## 5.8 Production failure modes

| Symptom | Cause | Fix / proof |
| --- | --- | --- |
| A color does not switch in dark mode | `token('…')` function call folded to a raw value | `token.var()` or a category value; 05-tokens snapshot |
| Utilities vanish on old Safari | `@property` floor | `optimize.propertyFallback`; fallback test |
| `translateY` does nothing | Composer not enabled | `translate: 'auto'` |
| Variables missing for third-party CSS | `removeUnusedTokens` | Turn off or reference the token in scanned code |
| Prose width changed after upgrade | `sizes.prose` 65ch → 60ch | Override the token |
| Hover-dependent token value ignored | Semantic tokens accept only at-rule/parent conditions | Use a utility condition instead |
| Circular reference warning | Token graph cycle | Break the cycle |

---

## 5.9 Reference procedure: token-graph resolution

<!-- algorithm: RESOLVE_TOKEN_GRAPH lib=../examples/lib/05-token-graph.ts#resolveTokenGraph -->

```text
RESOLVE_TOKEN_GRAPH(dict)
1  leaves ← FLATTEN_TO_LEAVES(dict)   // path -> raw value
2  resolved ← empty map; errors ← empty list
3  for each path in keys(leaves) do
4    // invariant: VISIT descends only through the current reference stack, detecting a back edge before recursing
5    result ← VISIT(path, empty stack, leaves, errors)
6    if result ≠ null then resolved[path] ← {cssVar(path), result.value, result.chain}
7  return (resolved, errors)

VISIT(path, stack, leaves, errors)
1  if path ∈ stack then record self or circular reference with the closing chain; return null
2  raw ← leaves[path]; if raw is missing then record missing reference; return null
3  if raw contains no reference then return (raw, [path])
4  chain ← [path]; out ← raw
5  for each referenced path r in raw do
6    if r ∉ leaves then record missing reference; return null
7    target ← VISIT(r, stack + [path], leaves, errors)
8    if target = null then return null
9    replace "{r}" in out with target.value; chain ← chain + target.chain
10 return (out, chain)
```

**Complexity:** O(V + E) time with memoisation of resolved targets across a DAG (the implementation resolves each path by DFS over the flattened dictionary); O(V × depth) space for chain records and the recursion stack in the worst case.

**Optimizations:** Flattening the nested dictionary once avoids repeated path traversal, and resolving references during the same DFS that detects cycles avoids a second pass; the trade-off is keeping a chain array per resolved token so diagnostics can print the closing cycle, which costs O(depth) extra space per token.

Implementation: [`examples/lib/05-token-graph.ts`](../examples/lib/05-token-graph.ts).

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: A semantic alias to a primitive freezes the shade in dark mode**

- **Naive assumption / failure mode:** A team defines `accent.default = {colors.brand.600}` as a semantic token and assumes the semantic tier makes it switch automatically under `_dark`.
- **Mechanism and observable signal:** The token compiles to a custom property whose value is `var(--colors-brand-600)`; the reference chain is resolved by the browser, but nothing redeclares `--colors-accent-default` under the dark selector, so the computed accent stays at brand.600 while palette primitives switch. The signal is an unchanged computed color in dark mode when only primitive tokens were made conditional.
- **Production practice and trade-off:** Define conditional values on the semantic token itself (or reference a condition-aware semantic token) and assert both modes in a computed-style test; explicit semantic declarations add CSS declarations and duplication in exchange for predictable theming.

**Case 2: `strictTokens` is bypassed by JavaScript files and casts**

- **Naive assumption / failure mode:** Teams enable `strictTokens` and treat typechecking as a hard guarantee that no raw colors or spacing values ship.
- **Mechanism and observable signal:** Strict token checking exists only in generated TypeScript types; the extractor still emits CSS for a raw value in a `.js` module or behind `as any`, so a CSS snapshot contains a literal hex or `13px` while `tsc` passes on the typed files. The signal is raw values in compiled CSS with a green typecheck.
- **Production practice and trade-off:** Run the typecheck over every source file, add a lint rule or grep for bracket values, and review CSS snapshot diffs; this adds CI steps and review attention in exchange for keeping strictness beyond the typed surface.

**Case 3: The opacity modifier relies on `color-mix()` beyond older browsers**

- **Naive assumption / failure mode:** A design system applies `/40` opacity to semantic colors everywhere assuming it is a simple alpha multiplication supported wherever CSS variables work.
- **Mechanism and observable signal:** The modifier compiles to `color-mix(in oklab, var(...) 40%, transparent)`; in browsers without `color-mix()` the declaration is invalid and the element falls back to its inherited or initial background, producing visibly transparent or wrong-colored surfaces.
- **Production practice and trade-off:** Use the modifier for decorative states and provide a solid fallback token for critical surfaces when older browsers are in the support matrix; fallbacks cost extra declarations but keep legibility on old engines.

## Expert and Niche Boundary Cases

- **Token graph rejects cycles and preserves reference chains — Trigger:** A token dictionary contains chained references, a self-reference, a two-token cycle, or a reference to a missing path. **Observable signal:** Acyclic tokens resolve to a concrete raw value with a chain and `--category-path` variable name, while cycles and missing targets produce diagnostics and no resolved value. **Blast radius:** A cycle in a shared preset breaks every token depending on the cycle and can leave variables undefined at computed-value time. **Decision/containment rule:** Fail config validation on token diagnostics and keep primitive references acyclic; test the resolved chain rather than only the generated CSS. Proof: [`../examples/tests/procedures.test.ts`](../examples/tests/procedures.test.ts) › `"resolveTokenGraph resolves chained references and reports missing references and cycles"` — asserts `colors.fg.default` resolves to `#18181b` through `colors.ink.900`, produces `--colors-fg-default`, and reports missing, self and circular diagnostics while leaving cyclic tokens unresolved.
- **`@property` registrations ship only when used, with fallback as opt-in — Trigger:** A build uses a composed utility such as `translateY` or `filter` and must support browsers before `@property` was available. **Observable signal:** By default the sheet contains `@property --translate-y { … }` and no universal reset; enabling `optimize.propertyFallback` adds the plain `*, ::before, ::after, ::backdrop` initial-value declarations. **Blast radius:** Older Safari and Firefox drop the affected composed utilities unless the fallback is enabled, while enabling it increases every build's base CSS. **Decision/containment rule:** Enable `propertyFallback` only while the support matrix includes pre-`@property` browsers and remove it after the floor advances. Proof: [`../examples/tests/negative-extraction.test.ts`](../examples/tests/negative-extraction.test.ts) › `"@property registrations ship only when used; propertyFallback re-adds plain initial values"` — asserts the `@property --translate-y` registration, absence of the universal reset by default, and presence of the fallback reset with `--translate-y: 0`.
- **Machine-readable spec keeps token references and CSS variable names — Trigger:** A project exports the design-system spec with `panda codegen --spec` while semantic tokens reference primary tokens. **Observable signal:** The generated spec records the semantic token's `originalValue` as `{colors.brand.600}`, its `cssVar` as `--colors-accent-default` and `semantic: true`, proving the reference survives as a reference rather than a folded value. **Blast radius:** Downstream docs or design-tool sync that reads a folded literal loses the ability to rewrite semantic references when the palette changes. **Decision/containment rule:** Consume the spec for documentation and tooling, and keep semantic tokens as references instead of raw literals. Proof: [`../examples/tests/cli.test.ts`](../examples/tests/cli.test.ts) › `"writes a machine-readable design-system spec that keeps token references"` — asserts `schemaVersion: 1` and the exact semantic entry with `category`, `cssVar`, `originalValue` and `semantic` fields.

## Continuity

- **Previous module:** [Module 04: Patterns and Layout](04-patterns-and-layout.md)
- **Next module:** [Module 06: Color Mode and Theming](06-color-mode-and-theming.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) — ordered route stop 5 of 12 (token model).
- **Cross-track ownership:** [css · Module 09 §2: Strongly Typed Variables: The `@property` API](../../../languages/css/modules/09-custom-properties-registered-and-functions.md#2-strongly-typed-variables-the-property-api) owns `@property` registration semantics and browser behaviour; this track adds Panda's per-utility registrations, `optimize.propertyFallback` and the v1 universal-reset history.
- **Cross-track ownership:** [css · Module 14 §3: The W3C Design Tokens Standard (DTCG 2025.10)](../../../languages/css/modules/14-css-architecture-and-design-tokens.md#3-the-w3c-design-tokens-standard-dtcg-202510) owns DTCG token theory and build pipelines; this track adds Panda's `defineTokens` shape, token categories and the absence of a direct DTCG importer in 2.4.0.

## Interview Drill

<details><summary>1. Why do semantic tokens make dark mode a pure-CSS operation in Panda?</summary>

Each token compiles to a custom property, and references compile to `var()`. A semantic token's conditional values become redeclarations of the same variable under a parent selector or media query (`:where(.dark, …) { --colors-fg-default: var(--colors-ink-50) }`). Toggling a class changes which declaration applies; every utility that reads the variable updates without JavaScript or new classes.
</details>

<details><summary>2. `css({ borderColor: token('colors.brand.700') })` does not follow the theme. Why?</summary>

The extractor folds the generated `token()` call to the token's raw value at build time, producing `border-color: #4338ca`. Use `borderColor: 'brand.700'`, `'{colors.brand.700}'` or `token.var('colors.brand.700')`, which keep `var(--colors-brand-700)`.
</details>

<details><summary>3. What does `strictTokens` guarantee, and what doesn't it?</summary>

It makes the generated types reject non-token values for token-bound properties (with `[raw]` as an explicit escape hatch). It is type-level only: the compiler still emits CSS for raw values it extracts, so JS files, `any` casts or disabled type-checks bypass it.
</details>

<details><summary>4. Explain the v2 move from a universal variable reset to `@property`. What is the risk?</summary>

v1 set defaults for ~34 internal variables on every element. v2 registers only the variables actually used with `@property` (typed syntax, `inherits: false`, initial value), so less CSS ships and the cascade does less work. Browsers without `@property` (Safari < 16.4, Firefox < 128) drop the affected utilities; `optimize.propertyFallback: true` re-adds the plain declarations.
</details>

<details><summary>5. Which conditions can a semantic token use, and why that restriction?</summary>

At-rule conditions (`md`, `_osDark`) and parent-selector conditions (`_dark` = `.dark &`, themes). The variable is declared on `cssVarRoot` or a themed ancestor; a self-targeting state like `_hover` would have to redeclare the variable on the hovered element, which does not fit the root-declaration model.
</details>

<details><summary>6. Can you import a W3C DTCG token file into Panda 2.4?</summary>

Not directly. Panda's format uses `value`/`description` rather than `$value`/`$type`, and 2.4.0 ships no DTCG importer. Transform the DTCG file with Style Dictionary or Terrazzo into a `defineTokens` object, or write a small conversion script in the config.
</details>

<details><summary>7. What does `removeUnusedTokens` keep, exactly?</summary>

Tokens referenced by used styles and, transitively, tokens they reference (e.g. `--radii-control` keeps `--radii-md`). It drops everything else, which can break external code that expects a variable by name.
</details>

## References

- Tokens: https://panda-css.com/docs/theming/tokens
- Token categories: https://panda-css.com/docs/theming/token-categories
- Color opacity modifier: https://panda-css.com/docs/styling/color-opacity-modifier
- Writing styles (strictTokens, strictPropertyValues): https://panda-css.com/docs/styling/writing-styles
- JSON spec: https://panda-css.com/docs/theming/json-spec
- Optimization: https://panda-css.com/docs/styling/optimization
- W3C Design Tokens Format Module 2025.10: https://www.designtokens.org/tr/2025.10/format/
