# Module 03 — The Cascade, Layers & Scope

The Cascade is the algorithmic engine at the heart of CSS. When multiple style rules match the same DOM element and declare conflicting values for a property, the cascade executes a rigorous, deterministic sorting algorithm to select a single winning declaration. Historically, developers managed the cascade using naming conventions (such as BEM) and artificial specificity inflation. Modern CSS provides explicit structural control over the cascade through **Cascade Layers (`@layer`)** and **Scoped Styles (`@scope`)**, giving authors complete authority over rule prioritization independent of selector specificity.

---

## 1. The Formal Cascade Sort Order

According to CSS Cascading and Inheritance Level 5, the browser resolves conflicting property declarations by evaluating candidate rules through an ordered 8-step precedence hierarchy. Evaluation halts as soon as a criterion breaks the tie:

```mermaid
graph TD
    Step1["1. Origin & Importance<br/>(UA, User, Author, !important Inversion)"] --> Step2["2. Shadow DOM Context<br/>(Light vs Shadow host)"]
    Step2 --> Step3["3. Inline Style Attribute<br/>(style='...')"]
    Step3 --> Step4["4. Cascade Layers (@layer)<br/>(Unlayered beats Layered)"]
    Step4 --> Step5["5. Specificity Tuple<br/>((A, B, C) lexicographical sort)"]
    Step5 --> Step6["6. Scoped Proximity (@scope)<br/>(Closer scope root wins)"]
    Step6 --> Step7["7. Order of Appearance<br/>(Later declaration in stylesheet wins)"]
```

![CSS Formal Cascade Sort and 6-Stage Value Processing Pipeline Animation](../assets/03-04-cascade-and-value-pipeline-animated.svg)

_Step-by-step mechanics:_ Competing declarations are sorted deterministically by Origin & `!important`, Context, Inline Style, `@layer` precedence (where higher layers and unlayered styles beat higher specificity), Specificity `(A, B, C)`, `@scope` proximity, and Source Order, feeding a single winning declaration into the 6-stage Value Processing Pipeline.

### 1. Origin and Importance

The origin determines where the rule came from, and importance determines whether it carries the `!important` annotation. Normal and important declarations have **inverted** hierarchies:

| Precedence (Low to High) | Origin & Importance Level | Description |
| :-: | :-- | :-- |
| **1** (Lowest) | User Agent Normal | Default browser styles (e.g. `display: block` on `<div>`) |
| **2** | User Normal | User custom stylesheets or reader-mode preferences |
| **3** | Author Normal | Styles declared by the website developer |
| **4** | Author Important (`!important`) | Developer styles marked with `!important` |
| **5** | User Important (`!important`) | User overrides (e.g. forced high-contrast preferences) |
| **6** (Highest) | User Agent Important (`!important`) | Built-in browser safety constraints (e.g. popover styles) |

> [!NOTE]
> The inversion of `!important` across origins is intentional: a user's `!important` rule overrides an author's `!important` rule, ensuring accessibility tools and assistive user stylesheets always take precedence over website author styles.

### 2. Context

Declarations from the outer document tree (light DOM) vs. inside a Shadow DOM boundary.

### 3. Element-Attached Styles

Declarations written directly in an HTML `style="..."` attribute take precedence over stylesheet selectors (except when competing against `!important` rules).

### 4. Cascade Layers

Author declarations defined inside `@layer` rules are evaluated by layer priority. **Unlayered author styles always take precedence over layered author styles** for normal declarations.

### 5. Specificity

The lexicographical $(A, B, C)$ tuple comparison derived from the rule's selector.

### 6. Scope Proximity

When comparing rules within `@scope`, declarations whose scoping root is physically closer (fewer DOM hops) to the matched element take precedence.

### 7. Order of Appearance

If all preceding criteria are identical, the rule declared later in document or stylesheet order wins.

---

## 2. Cascade Layers (`@layer`)

Cascade Layers (CSS Cascading Level 5, Baseline Widely Available since September 2024) solve the architectural problem of third-party libraries, resets, and utility classes clashing over specificity.

### Layer Declaration & Order of Precedence

Layers can be declared upfront in a comma-separated list, establishing their priority regardless of when their contents are loaded:

```css
/* Explicit layer order definition */
@layer reset, base, themes, components, utilities;

@layer utilities {
  .hidden {
    display: none; /* Low specificity (0, 1, 0), but high layer priority! */
  }
}

@layer components {
  /* High specificity (1, 1, 1), but component layer is LOWER than utilities! */
  #main-nav .menu-item.active {
    display: flex;
  }
}
```

In the example above, `.hidden` wins over `#main-nav .menu-item.active`. Because `utilities` was declared after `components` in the layer list, its layer priority is higher. **Specificity only compares rules within the same layer.**

```mermaid
flowchart LR
    subgraph LayerPrecedence["Normal Author Declaration Priority (Low to High)"]
        Reset["@layer reset"] --> Base["@layer base"]
        Base --> Components["@layer components"]
        Components --> Utilities["@layer utilities"]
        Utilities --> Unlayered["Unlayered Styles (Highest Normal)"]
    end
```

### The Unlayered Styles Hazard

> [!WARNING]
> Unlayered author declarations (styles not placed inside any `@layer`) sit at the very top of normal author precedence. If you adopt `@layer` for your application, any legacy or third-party stylesheet that is loaded outside of a layer will override your layered styles regardless of specificity. To tame third-party stylesheets, import them into an explicit layer using `@import url(...) layer(vendor)` or wrap them in `@layer vendor { ... }`.

### The `!important` Layer Inversion Rule

When an author rule inside a layer carries the `!important` flag, **the layer precedence order inverts completely**:

- For normal declarations: `utilities` beats `reset`.
- For `!important` declarations: **`reset !important` beats `utilities !important`**.

```css
@layer base, overrides;

@layer base {
  p {
    color: red !important; /* WINS over overrides layer! */
  }
}

@layer overrides {
  p {
    color: blue !important; /* Loses due to layer inversion! */
  }
}
```

This inversion mirrors the origin-importance inversion and ensures that defensive "reset" or foundational constraints cannot be broken by aggressive utility `!important` rules.

---

## 3. Scoped Styles (`@scope`) & Proximity

CSS Scoping Module Level 1 (Baseline Newly Available since March 2026) allows authors to define styles that apply strictly within a subtree, eliminating global class pollution and establishing **donut scope** boundaries.

### Scope Root and Limits

The `@scope` rule defines a scoping root and an optional scoping limit (the "donut hole"):

```css
/* Scopes styles to .card, but stops at any nested .content-slot */
@scope (.card) to (.content-slot) {
  /* Matches <h2> inside .card, but NOT inside an embedded .content-slot */
  h2 {
    color: oklch(0.35 0.15 250);
    margin-block-end: 0.5rem;
  }

  /* The :scope pseudo-class refers directly to the scoping root (.card) */
  :scope {
    border: 1px solid #e2e8f0;
    padding: 1.5rem;
  }
}
```

```mermaid
graph TD
    subgraph DonutScope["Donut Scope Architecture"]
        CardRoot[".card (Scoping Root)"] --> Title["h2 (Styled: Color applied)"]
        CardRoot --> Slot[".content-slot (Scoping Limit)"]
        Slot --> NestedTitle["h2 (Excluded: Unstyled / Foreign)"]
    end
    style CardRoot stroke:#2563eb,stroke-width:2px
    style Slot stroke:#dc2626,stroke-width:2px,stroke-dasharray: 5 5
```

### Scope Proximity Resolution

When two scoped rules have identical specificity and declare conflicting properties, the cascade evaluates **scope proximity**: the rule whose scoping root is physically closer (fewer parent ancestor steps) to the target element in the DOM tree wins:

```html
<div class="light-theme">
  <div class="dark-theme">
    <p>Which color wins?</p>
  </div>
</div>
```

```css
@scope (.light-theme) {
  p {
    color: black;
  }
} /* 2 DOM hops to <p> */
@scope (.dark-theme) {
  p {
    color: white;
  }
} /* 1 DOM hop to <p> (CLOSER!) */
```

Both selectors have specificity `(0, 0, 1)`. In modern CSS, `color: white` wins because `.dark-theme` is closer in proximity to `<p>`.

---

## 4. Resetting Values: `initial`, `inherit`, `unset`, `revert`, and `revert-layer`

When you need to clear or roll back a property value, CSS provides five explicit global keywords:

```
        ┌──────────────── Property Reset Keywords ────────────────┐
        │                                                         │
   [ initial ]       [ inherit ]       [ unset ]     [ revert ]    [ revert-layer ]
        │                 │                │             │                │
Sets to CSS spec   Forces parent    Inherit if naturally Rolls back to    Rolls back to
initial default    computed value   inherited; else      User/UA origin   previous layer
                                    initial
```

1. **`initial`**: Sets the property to its formal specification default (e.g. `color: canvastext` / black, `display: inline`).
2. **`inherit`**: Forces the property to take the computed value of its immediate parent element.
3. **`unset`**: Acts as `inherit` if the property is naturally inherited (e.g., `color`, `font-size`); acts as `initial` if the property is non-inherited (e.g., `border`, `padding`).
4. **`revert`**: Rolls back the cascade to the value that would have existed if the current author origin had not declared it (i.e. reverts to the User stylesheet or User-Agent default).
5. **`revert-layer`**: Rolls back the property to the value declared in the **previous (lower-priority) cascade layer**. If no previous layer declared the property, it behaves as `revert`.

```css
@layer base {
  button {
    background-color: blue;
    color: white;
  }
}

@layer components {
  button.ghost {
    /* Rolls back background-color to the 'base' layer (blue), */
    /* ignoring everything in the 'components' layer */
    background-color: revert-layer;
  }
}
```

---

## 5. Then vs. Now: Cascade Control

| Dimension | Legacy CSS Era (BEM & ITCSS) | Modern CSS Platform (2024–2026+) |
| :-- | :-- | :-- |
| **Cascade Priority** | Controlled via selector specificity games (`.c-card__title--large.is-active`) | Controlled via `@layer` definitions (`@layer reset, base, components, utils`) |
| **Component Encapsulation** | BEM naming conventions to avoid accidental selector leakage (`.block__element--modifier`) | Native `@scope (.component) to (.limit)` with automated donut hole boundaries |
| **Resetting Styles** | Verbose property resets (`all: unset; border: none; background: transparent;`) | Native `all: revert-layer` or `all: revert` to cleanly fall back to base layers |
| **Specificity Battles** | Escalating `!important` markers across utility classes | Utility layers win over component layers naturally at specificity `(0, 1, 0)` |
| **Contextual Overrides** | Long descendant selectors (`.theme-dark .sidebar .widget p`) | Scope proximity resolves the closer theme ancestor automatically |

---

## Algorithm: Cascade comparison

<!-- algorithm: CASCADE_COMPARE lib=../examples/lib/03-cascade-sort.ts#compareCascade -->

```text
CASCADE_COMPARE(a, b)
 1  if originRank(a.origin, a.important) ≠ originRank(b.origin, b.important) then
 2      return originRank(a) - originRank(b)
 3  if a.origin = author then
 4      // invariant: normal declarations rank unlayered > later layer > earlier layer; important declarations invert that order
 5      if layerRank(a) ≠ layerRank(b) then return layerRank(a) - layerRank(b)
 6  if a.inline ≠ b.inline then return a.inline ? +1 : -1
 7  if a.specificity ≠ b.specificity then return lexicographicCompare(a.specificity, b.specificity)
 8  if a.scopeProximity ≠ b.scopeProximity then return b.scopeProximity - a.scopeProximity
 9  return a.order - b.order
```

**Invariants:** Each step applies one cascade criterion in the formal order (origin and importance, layers with important inversion, inline, specificity, scope proximity, source order) and halts on the first difference, so the sign of the result is exactly the higher-priority declaration; transitivity follows because the tuple of criteria is compared lexicographically.

**Complexity:** O(1) per declaration pair, O(n) to pick a winner by one linear scan.

**Optimizations:** Comparing scalar precomputed ranks before specificity avoids tuple allocation and allows early exit; the linear scan avoids sorting all declarations unless diagnostics need a full order.

The runnable implementation lives in [`../examples/lib/03-cascade-sort.ts`](../examples/lib/03-cascade-sort.ts) (`compareCascade`, `pickWinningDeclaration`) and is exercised by the kernel tests in `../examples/`.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: revert-layer drops to the UA default when no earlier layer declared the property**

- **Naive assumption / failure mode:** A component rule using `background-color: revert-layer` is assumed to restore the application's base brand background.
- **Mechanism and observable signal:** `revert-layer` rolls the cascade back to the previous layer that declared that property; if the base layer declared only `color`, the background falls through to the User-Agent default instead of the nearest visual brand value, visible as a gray native button on hover or state change.
- **Production practice and trade-off:** Declare complete base-layer fallbacks for every property a higher layer reverts, or revert only inside components with a documented layer contract; the explicit base rules add duplication but make rollback deterministic.

**Case 2: Scope proximity picks a nearer theme root even when it is declared earlier**

- **Naive assumption / failure mode:** A later `@scope (.light-theme)` override is expected to beat an earlier `@scope (.dark-theme)` rule because source order usually settles ties.
- **Mechanism and observable signal:** With identical specificity, the cascade evaluates scope proximity before order of appearance, so a `<p>` one hop inside `.dark-theme` and two hops inside `.light-theme` stays dark even after the light scope is appended.
- **Production practice and trade-off:** Keep scope roots adjacent to the components they theme, or raise specificity or layer priority when a parent theme must win; moving scope boundaries simplifies reasoning but can add wrapper elements.

**Case 3: Unlayered vendor CSS loaded late overrides every layered utility**

- **Naive assumption / failure mode:** After declaring `@layer reset, tokens, components, utilities`, a utility class is expected to beat any third-party stylesheet because its layer is last.
- **Mechanism and observable signal:** Unlayered author declarations sit above all layered author declarations for normal rules regardless of specificity, so a late unlayered `.btn { display: inline-flex }` wins over `.hidden` in `utilities` and the hidden control stays visible.
- **Production practice and trade-off:** Import vendor CSS into an explicit layer with `@import url(...) layer(vendor)` or wrap it in `@layer vendor { ... }`; this depends on the vendor build not injecting unlayered runtime styles and adds a wrapper for every legacy asset.

## Expert and Niche Boundary Cases

- **Cascade layers beat selector specificity for normal declarations — Trigger:** A low-specificity `.u-blue` utility in a later layer competing with an ID-heavy selector in an earlier layer. **Observable signal:** The computed color is blue from `.u-blue`, because the layer comparison resolves the conflict before specificity is inspected. **Blast radius:** Legacy high-specificity framework rules placed in an early layer silently lose to utilities, changing interactive states across the product. **Decision/containment rule:** Order layers deliberately and keep third-party overrides in their own late layer or unlayered, then verify representative conflicts in computed style. Proof: [`../examples/03-cascade-layers-and-scope.test.ts`](../examples/03-cascade-layers-and-scope.test.ts) › `"proves that layer order beats selector specificity for normal declarations"` — asserts `#main .card.active` in `base` loses to `.u-blue` in `utilities` with computed blue.
- **!important inverts cascade-layer priority — Trigger:** Marking a rule `!important` in both an earlier `base` layer and a later `overrides` layer. **Observable signal:** The earlier `base !important` declaration wins green over the later `overrides !important` red, opposite to the normal layer order. **Blast radius:** Defensive reset layers marked `!important` unexpectedly defeat component-level `!important` fixes, and teams used to normal layer order misdiagnose the override direction. **Decision/containment rule:** Avoid `!important` in layered architecture; when it is unavoidable, document that earlier layers win so the critical constraint belongs in the earliest layer. Proof: [`../examples/03-cascade-layers-and-scope.test.ts`](../examples/03-cascade-layers-and-scope.test.ts) › `"demonstrates the !important layer inversion rule"` — asserts the `base`-layer `!important` green wins over the `overrides`-layer `!important` red.
- **Unlayered author styles defeat every layered rule at equal origin — Trigger:** An unlayered `p` rule with specificity `(0, 0, 1)` competing with a layered `#target` rule in `framework`. **Observable signal:** The unlayered `p` rule wins blue despite lower specificity; the ID selector inside the layer is never reached. **Blast radius:** Dropping a third-party reset or legacy stylesheet outside `@layer` can override the entire layered design system when loaded later. **Decision/containment rule:** Keep all author CSS layered, wrap vendor CSS with `@import ... layer(...)`, and lint for unlayered rules outside the intended entry layer. Proof: [`../examples/03-cascade-layers-and-scope.test.ts`](../examples/03-cascade-layers-and-scope.test.ts) › `"proves unlayered author styles beat all layered author styles"` — asserts the unlayered `p` rule wins blue over the layered `#target` rule.

## Continuity

- **Previous module:** [Module 02: Syntax, Selectors & Specificity](02-syntax-selectors-and-specificity.md) defines the `(A, B, C)` tuple that the cascade consumes after origin, layers, and scope proximity.
- **Next module:** [Module 04: Value Processing & Units](04-value-processing-and-units.md) takes the single cascaded declaration selected here through specified, computed, used, and actual values.
- **Study path:** Stop 03 of 15 in the ordered route in [STUDY-PATH.md](../STUDY-PATH.md#ordered-route); mastery ladder row in [Mastery Ladder](../STUDY-PATH.md#mastery-ladder).
- **Cross-track ownership:** [panda-css · Module 12 §12.1: From runtime CSS-in-JS](../../../technologies/panda-css/modules/12-migration-and-upgrades.md#121-from-runtime-css-in-js-styled-components-emotion-stitches) adds framework migration and layer-coexistence recipes; this track owns the formal cascade sort, `@layer` precedence and inversion, and `@scope` proximity.

## Interview Drill

<details><summary>1. In normal (non-important) author declarations, why does an unlayered rule with specificity `(0, 0, 1)` override a rule inside an `@layer` that has specificity `(1, 0, 0)`?</summary>

According to the formal cascade sort order, Cascade Layers (Step 4) are evaluated before Selector Specificity (Step 5). For normal author declarations, unlayered styles have higher precedence than all layered styles. Because the unlayered rule wins at the layer evaluation step, the cascade algorithm halts and never compares selector specificity. The single element selector `(0, 0, 1)` wins over the ID selector `(1, 0, 0)` in the layer.
</details>

<details><summary>2. How does the presence of `!important` alter the precedence order of Cascade Layers?</summary>

When declarations contain `!important`, the precedence order between cascade layers inverts completely. For normal declarations, later layers override earlier layers (e.g., `utilities` beats `base`). For `!important` declarations, earlier layers override later layers (e.g., `base !important` beats `utilities !important`). This mechanism ensures that foundational constraints or reset rules marked as critical cannot be inadvertently clobbered by downstream utility layers.
</details>

<details><summary>3. What is "donut scoping" in `@scope`, and how does it prevent leaking styles into nested components?</summary>

Donut scoping is achieved using the `@scope (<root>) to (<limit>)` syntax. The first argument defines the scoping root where matching begins, and the `to` argument defines a scoping limit (the donut hole) where matching stops. Any element inside the subtree that matches or sits inside the limit selector is excluded from the scoped rules. This allows a container component (like an article or card) to style its own typography and layout without bleeding styles into embedded sub-components (such as comments or embedded widgets).
</details>

<details><summary>4. What is the exact difference between `unset` and `revert-layer`?</summary>

`unset` resets a property based on its natural inheritance: it inherits from the parent element if the property is naturally inherited (like `color`), or resets to the property's specification initial value if non-inherited (like `padding`). In contrast, `revert-layer` does not look at inheritance or initial values; it rolls back the cascade evaluation to the value declared in the immediate preceding (lower-priority) cascade layer. If no earlier layer exists, it falls back to the user or browser default.
</details>

<details><summary>5. If two conflicting rules inside `@scope` match an element with identical specificity and no `!important` flags, how does the engine break the tie?</summary>

The engine evaluates Scope Proximity (Step 6 of the cascade). It measures the physical distance (number of DOM ancestor hops) between the matched element and the scoping root of each rule. The rule whose scoping root is closer in proximity to the matched element wins. Order of appearance is only evaluated if both scoping roots are at the exact same distance.
</details>
