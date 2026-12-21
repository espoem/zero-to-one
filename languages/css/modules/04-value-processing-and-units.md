# Module 04 — Value Processing & Units

CSS property values undergo a multi-stage compilation lifecycle within the browser engine before pixels are rasterized onto the screen. A declaration like `width: calc(100% - 2rem)` cannot be rendered directly; the engine must parse the declared string, resolve cascade precedence, convert relative units into absolute pixel quantities during style calculation, execute layout passes to resolve percentages, and snap floating-point results to device hardware pixels. Understanding the six formal stages of value processing and the modern taxonomy of units is essential for writing resilient layouts and debugging discrepancies between CSS source code and `window.getComputedStyle()`.

---

## 1. The Six Stages of Value Processing

According to the CSS Cascading and Inheritance specification, every CSS property on every element passes through six sequential states:

```mermaid
graph TD
    Declared["1. Declared Value<br/>Raw author/UA declarations matching element"] --> Cascaded["2. Cascaded Value<br/>Single winning declaration after Cascade Sort"]
    Cascaded --> Specified["3. Specified Value<br/>Cascaded value or default (initial/inherited)"]
    Specified --> Computed["4. Computed Value<br/>Unit resolution (rem->px), keywords standardized"]
    Computed --> Used["5. Used Value<br/>Layout-dependent resolution (% widths, auto margins)"]
    Used --> Actual["6. Actual Value<br/>Hardware device pixel snapping (sub-pixel rounding)"]
```

![CSS Formal Cascade Sort and 6-Stage Value Processing Pipeline Animation](../assets/03-04-cascade-and-value-pipeline-animated.svg)

_Step-by-step mechanics:_ Once Cascade Sort selects a single Cascaded declaration, the engine fills missing values via inheritance or initial defaults (Specified), resolves font-relative units like `rem` into pixels (Computed), resolves layout-dependent percentages like `width: 50%` after box sizing (Used), and snaps sub-pixel floats to hardware pixels (Actual).

### 1. Declared Value

The raw property value specified in any matching stylesheet rule, inline `style` attribute, or user-agent style sheet (e.g. `color: red;`, `width: 50%`). An element may have zero, one, or dozens of declared values for a single property.

### 2. Cascaded Value

The single winning declaration chosen by the 8-step cascade sort algorithm (origin, context, inline, layer, specificity, proximity, appearance). If no declarations match, there is no cascaded value.

### 3. Specified Value

The value chosen to proceed into inheritance:

- If a cascaded value exists, the specified value is the cascaded value.
- If no cascaded value exists and the property inherits, the specified value is inherited from the parent element's computed value.
- If no cascaded value exists and the property does not inherit, the specified value is the property's specification **Initial value**.

### 4. Computed Value

The value calculated during the styling phase without performing layout. The browser resolves relative units where the reference is already known:

- Relative font lengths (`em`, `rem`, `ch`, `ex`) are multiplied by the known font metrics and converted to absolute pixels (`px`).
- Relative URLs (`url("../img.png")`) are resolved against the stylesheet's base URI into absolute URLs.
- Keywords like `inherit`, `initial`, and `unset` are resolved to their target values.
- Mathematical functions (`calc()`, `min()`, `max()`) are simplified as far as possible without layout context.

### 5. Used Value

The value calculated after the layout pass (LayoutNG / Box Tree generation) takes place. Some properties cannot be resolved to absolute pixels during styling because their reference point depends on the geometry of containing blocks or sibling elements:

- Percentages on `width`, `height`, `padding`, and `margin` are multiplied against the resolved size of the containing block box.
- `auto` margins (e.g., `margin-inline: auto`) are resolved to exact pixel offsets by dividing leftover space.

### 6. Actual Value

The final value applied to the hardware rasterizer. Displays can only render discrete, integer device pixels. If the used value is a fractional number like `width: 254.667px` on a $1\times$ display, the engine rounds or snaps the value to a physical sub-pixel boundary (e.g. `255px`).

---

## 2. The `window.getComputedStyle()` Resolved Value Ambiguity

Developers frequently assume `window.getComputedStyle(element).width` returns the **Computed Value**. In the CSS Object Model (CSSOM) specification, `getComputedStyle()` technically returns what is termed the **Resolved Value**:

| Property Category | What `getComputedStyle()` Actually Returns |
| :-- | :-- |
| **Most Properties** (`color`, `font-size`, `opacity`, `transform`) | The **Computed Value** (e.g., `font-size` returns `"16px"`, `color` returns `"rgb(255, 0, 0)"`). |
| **Layout Properties** (`width`, `height`, `left`, `right`, `top`, `bottom`) | The **Used Value** (returns the absolute rendered pixel width after layout, e.g. `"420.5px"`, even if author CSS declared `width: 50%`!). |

```javascript
// Demonstrating the resolved value difference
const box = document.querySelector('.card');
box.style.width = '50%';

// Returns "400px" (the used layout width), NOT "50%"!
console.log(window.getComputedStyle(box).width);

// If you want the declared percentage string, read the CSSOM inline declaration:
console.log(box.style.width); // "50%"
```

---

## 3. Mathematical Functions: Values Level 4 & 5

Modern CSS provides a powerful suite of native mathematical expressions evaluated directly in the browser engine without JavaScript.

### Core Comparison & Clamping: `calc()`, `min()`, `max()`, and `clamp()`

```css
/* Fluid Typography without media queries */
/* clamp(MIN, VAL, MAX) -> clamp(1rem, 2.5vw + 0.5rem, 2.5rem) */
h1 {
  font-size: clamp(1.25rem, 4vw + 0.5rem, 3rem);
}

/* Mixed-unit layout calculations */
.sidebar {
  width: min(320px, 100vw - 2rem);
}
```

### Advanced Rounding & Modular Arithmetic

- **`round(strategy, value, interval)`**: Rounds `value` to the nearest multiple of `interval`. Strategies: `nearest`, `up`, `down`, `to-zero`.
- **`mod(A, B)`**: Modulus operator (computes the remainder with standard sign matching the divisor).
- **`rem(A, B)`**: Remainder operator (computes remainder with sign matching the dividend).

```css
/* Snap element width to a rigid 8px design-token grid */
.grid-item {
  width: round(nearest, 33.33vw, 8px);
}
```

### Trigonometric, Exponential & Interpolation Functions

CSS Values Level 4 introduces formal math operations:

- Trigonometry: `sin()`, `cos()`, `tan()`, `asin()`, `acos()`, `atan()`, `atan2()`.
- Exponentials: `pow()`, `sqrt()`, `hypot()`, `log()`, `exp()`.
- Progress: `progress(value, min, max)` computes a 0.0 to 1.0 ratio.
- Extensible Sizing: `calc-size(any, size)` allows smooth animating to and from intrinsic sizes like `auto` and `max-content` in modern Chromium.

```css
/* Circular radial positioning using pure CSS trigonometry */
.orbit-node {
  --angle: 45deg;
  --radius: 120px;
  transform: translate(
    calc(cos(var(--angle)) * var(--radius)),
    calc(sin(var(--angle)) * var(--radius))
  );
}
```

---

## 4. Modern Unit Taxonomy

Modern CSS extends far beyond the traditional `px`, `%`, and `rem`.

```
                        ┌────────────────── Modern CSS Units ──────────────────┐
                        │                                                      │
         ┌──────────────┴─────────────┐                         ┌──────────────┴─────────────┐
         ▼                            ▼                         ▼                            ▼
   Font-Relative               Viewport-Relative         Container-Relative            Sibling
  em, rem, ch, cap,          Small (svh), Large (lvh),   cqi (inline), cqb (block),   sibling-index(),
  ic, lh, rlh                Dynamic (dvh)               cqw, cqh, cqmin, cqmax       sibling-count()
```

### 1. Font-Relative Units

- **`rem`**: Font size of the root element (`<html>`), default 16px.
- **`em`**: Font size of the current element (or parent element if used on `font-size`).
- **`ch`**: Width of the zero glyph (`0`) in the element's current font (ideal for readable line lengths, e.g. `max-width: 65ch`).
- **`cap`**: Cap-height of the font (height of capital letters like `H`).
- **`ic`**: Ideographic count (width of Chinese/Japanese/Korean full-width characters).
- **`lh` / `rlh`**: Current element line-height (`lh`) or root line-height (`rlh`), allowing vertical margins and padding to align to the typographic baseline grid.

### 2. Viewport Variants: Small (`svh`), Large (`lvh`), and Dynamic (`dvh`)

On mobile devices (iOS Safari and Android Chrome), browser navigation bars expand and retract dynamically as the user scrolls. The legacy `100vh` unit was pinned permanently to the largest possible viewport height, causing bottom buttons and navigation bars to sit underneath the mobile browser address bar:

```mermaid
flowchart TD
    subgraph MobileViewport["Mobile Dynamic Viewport Variants"]
        direction TB
        LVH["Large Viewport (100lvh)<br/>Address bar retracted / hidden (Max Height)"]
        SVH["Small Viewport (100svh)<br/>Address bar expanded / visible (Min Height)"]
        DVH["Dynamic Viewport (100dvh)<br/>Adapts in real-time as address bar animates"]
    end
```

- **`svh` / `svw` (Small Viewport)**: Viewport size assuming all browser UI chrome (address bar, toolbars) is fully **expanded**. Guarantees content will never be occluded.
- **`lvh` / `lvw` (Large Viewport)**: Viewport size assuming all browser UI chrome is fully **collapsed/hidden**.
- **`dvh` / `dvw` (Dynamic Viewport)**: Dynamically scales in real-time as browser chrome animates during scrolling.

> [!TIP]
> Use `100svh` for fixed modal dialogues and initial app shells to prevent jarring relayouts while the address bar animates. Use `100dvh` for full-screen hero sections.

### 3. Container Query Units

When an ancestor element declares `container-type: inline-size` or `size`, its children gain access to container query units:

- **`cqi`**: $1\%$ of the query container's inline size (width in horizontal writing modes).
- **`cqb`**: $1\%$ of the query container's block size (height in horizontal writing modes).
- **`cqmin` / `cqmax`**: The smaller or larger of `cqi` and `cqb`.

---

## 5. Then vs. Now: Values & Units

| Dimension | Legacy CSS Era (2010–2018) | Modern CSS Platform (2024–2026+) |
| :-- | :-- | :-- |
| **Mobile Height** | `height: 100vh` caused bottom buttons to be clipped by mobile address bars | `100dvh` / `100svh` adapt cleanly to expanded/retracted mobile browser chrome |
| **Fluid Scaling** | JavaScript `window.onresize` listeners or hundreds of media query breakpoints | Pure CSS `clamp(min, val, max)` provides seamless fluid typography and spacing |
| **Grid Alignment** | Arbitrary pixels without rounding caused sub-pixel visual seams | Native `round(nearest, val, 8px)` enforces pixel-grid alignment |
| **Baseline Grid** | Hardcoded pixel spacing easily desynchronized from changing fonts | Typographic `1lh` / `1rlh` units scale directly with the active font line-height |
| **Component Layout** | Components sized against the entire global viewport (`vw`) | Components size against their parent card using Container Units (`cqi`, `cqb`) |

---

## Algorithm: CSS clamping

<!-- algorithm: CLAMP lib=../examples/lib/04-value-math.ts#clampValue -->

```text
CLAMP(min, val, max)
 1  if val < max then result ← val else result ← max
 2  // invariant: after line 1, result = min(val, max)
 3  if result < min then result ← min
 4  // invariant: after line 3, result = max(min, min(val, max))
 5  return result
```

**Invariants:** Line 1 establishes the upper bound `min(val, max)`; line 3 applies the lower bound, so the returned value always satisfies `min <= result` and `result <= max` whenever `min <= max`, and the minimum wins when `min > max`, matching CSS Values 4 `max(MIN, min(VAL, MAX))`.

**Complexity:** O(1) time and space.

**Optimizations:** Two comparisons avoid allocating an array of arguments or invoking nested `min`/`max` helpers, at the cost of evaluating numeric values only after unit resolution; symbolic CSS units belong to the browser value-processing stage.

The runnable implementation lives in [`../examples/lib/04-value-math.ts`](../examples/lib/04-value-math.ts) (`clampValue`, `roundValue`, `cssMod`, `cssRem`) and is exercised by the kernel tests in `../examples/`.

## Algorithm: CSS rounding

<!-- algorithm: ROUND lib=../examples/lib/04-value-math.ts#roundValue -->

```text
ROUND(strategy, value, interval)
 1  if interval ≤ 0 then raise RangeError
 2  ratio ← value / interval
 3  // invariant: steps is the integer multiple of interval closest to value under the selected strategy
 4  if strategy = nearest then steps ← floor(ratio + 0.5)
 5  else if strategy = up then steps ← ceil(ratio)
 6  else if strategy = down then steps ← floor(ratio)
 7  else if strategy = to-zero then steps ← trunc(ratio)
 8  return steps * interval
```

**Invariants:** Each strategy selects the integer boundary toward the requested direction, so multiplying back by `interval` yields a multiple of the interval that satisfies the strategy's ordering relation to `value`; ties for `nearest` move toward positive infinity.

**Complexity:** O(1) time and space.

**Optimizations:** Branching over the strategy before a single multiplication avoids repeated division and repeated rounding calls; the trade-off is that unit resolution and calc evaluation stay outside this numeric helper.

The runnable implementation lives in [`../examples/lib/04-value-math.ts`](../examples/lib/04-value-math.ts) (`roundValue`, `cssMod`, `cssRem`) and is exercised by the kernel tests in `../examples/`.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: dvh-driven full-height shells relayout on every address-bar frame**

- **Naive assumption / failure mode:** Replacing `100vh` with `100dvh` on the app shell is assumed to be a free upgrade once the page loads.
- **Mechanism and observable signal:** The dynamic viewport unit changes as mobile browser chrome animates during scroll, so layout-dependent content reflows every frame; the Performance panel shows repeated Layout slices and the INP or jank signal rises while scrolling the shell.
- **Production practice and trade-off:** Use `100svh` for stable shells and modal surfaces that must never be clipped, reserving `100dvh` for transient hero sections where real-time resizing is desirable; `svh` leaves unused space when chrome hides, so it is a deliberate trade-off for stability.

**Case 2: Sub-pixel used widths snap differently at fractional device pixel ratios**

- **Naive assumption / failure mode:** Three columns declared as `33.33%` are assumed to stay visually identical across 1x and 3x displays because their computed widths match.
- **Mechanism and observable signal:** The actual value snaps each used width to the device pixel grid, so fractional remainders accumulate into a 1px seam, overlap, or blurred border on one DPR and not another; screenshot diffs show the shift only on affected viewports.
- **Production practice and trade-off:** Round layout dimensions to device-aware intervals with `round(nearest, value, interval)` or use grid tracks that absorb the remainder, and test at multiple DPRs; snapping to a fixed grid can introduce small gutters on unusual widths.

## Expert and Niche Boundary Cases

- **IACVT wins the cascade and becomes unset instead of falling back to the previous declaration — Trigger:** A `.target` rule declares `color: rgb(255, 0, 0)` and then `color: var(--invalid-color)`, where `--invalid-color: 42px` is invalid for `color`. **Observable signal:** The computed color is the parent's green, not the earlier red declaration, because the cascaded declaration becomes `unset` and inherits. **Blast radius:** Component fallbacks written as two declarations of the same property silently lose their safety net whenever a custom property resolves to an invalid token. **Decision/containment rule:** Register variables with `@property` and a valid initial value or use `var(--x, <valid-fallback>)` inside a single declaration so invalid data cannot spend the cascade. Proof: [`../examples/04-value-processing-and-units.test.ts`](../examples/04-value-processing-and-units.test.ts) › `"proves the IACVT (Invalid at Computed-Value Time) unset trap"` — asserts the target inherits green `rgb(0, 128, 0)` from its parent instead of keeping the earlier red rule.
- **clamp() resolves lower, middle, and upper bounds as the viewport changes — Trigger:** A box with `width: clamp(100px, 50vw, 300px)` viewed at 150px, 400px, and 800px viewport widths. **Observable signal:** The resolved width is 100px, 200px, and 300px respectively, proving the minimum and maximum clamps hold around the middle expression. **Blast radius:** Sizing a container with a pure viewport middle term can leave a stable geometric clamp while text stops respecting user zoom, so clamp correctness alone does not guarantee accessibility. **Decision/containment rule:** Verify both clamp bounds in tests and include a font-relative term in fluid middle expressions when text is involved. Proof: [`../examples/04-value-processing-and-units.test.ts`](../examples/04-value-processing-and-units.test.ts) › `"demonstrates mathematical clamp(min, val, max) evaluation"` — asserts widths 100px, 300px, and 200px at narrow, wide, and middle viewports.
- **mod() follows the divisor sign while rem() follows the dividend sign — Trigger:** Evaluating negative operands such as `mod(-1, 3)` and `rem(-1, 3)` in modular grid or animation math. **Observable signal:** `mod(-1, 3)` yields `2` while `rem(-1, 3)` yields `-1`; substituting `rem()` where periodic index wrap is intended produces a negative offset that jumps out of range. **Blast radius:** Carousels and cyclic index formulas computing with the wrong remainder operator land on negative positions or skip the first item. **Decision/containment rule:** Use `mod()` for wrap-around indexing and `rem()` when the remainder must carry the dividend sign, and cover negative inputs with unit properties. Proof: [`../examples/16-algorithm-kernels.test.ts`](../examples/16-algorithm-kernels.test.ts) › `"evaluates clamp, round, mod, and rem with CSS value semantics"` — asserts `cssMod(-1, 3)` is `2`, `cssRem(-1, 3)` is `-1`, and checks clamp bounds.

## Continuity

- **Previous module:** [Module 03: The Cascade, Layers & Scope](03-cascade-layers-and-scope.md) delivers the single cascaded declaration whose value enters this processing pipeline.
- **Next module:** [Module 05: Box Model & Visual Formatting Model](05-box-model-and-visual-formatting-model.md) uses computed and used values to construct boxes and resolve geometry.
- **Study path:** Stop 04 of 15 in the ordered route in [STUDY-PATH.md](../STUDY-PATH.md#ordered-route); mastery ladder row in [Mastery Ladder](../STUDY-PATH.md#mastery-ladder).
- **Cross-track ownership:** pending owning-module gap (see .agents/OWNERSHIP.md) — browser value-processing engine internals have no separate owning track; this track owns the specified-to-actual lifecycle, CSS math semantics, and modern unit taxonomy.

## Interview Drill

<details><summary>1. What is the exact difference between a property's "Computed Value" and its "Used Value"?</summary>

The Computed Value is determined during the style calculation phase prior to layout; relative units like `rem` and `em` are converted to absolute pixels, and keywords like `inherit` are resolved. The Used Value is calculated during the subsequent layout phase when geometry is computed; properties that depend on containing block dimensions (such as percentages on `width`, `height`, or `margin-inline: auto`) can only be resolved to final pixel lengths once the box tree layout is finalized.
</details>

<details><summary>2. Why does `window.getComputedStyle(element).width` return `"300px"` even if the stylesheet declares `width: 50%`?</summary>

According to the CSSOM specification, `getComputedStyle()` does not return the strict Computed Value for all properties. For layout-dependent properties (including `width`, `height`, `left`, and `top`), it returns the "Resolved Value", which is defined as the Used Value (the final pixel width after layout computation). To inspect the author's declared value string, one must read the element's style attribute (`element.style.width`) or inspect the matching CSSOM rule.
</details>

<details><summary>3. On mobile web browsers, what layout bug occurs when using `height: 100vh`, and how do `100svh` and `100dvh` resolve it?</summary>

The legacy `100vh` unit is calculated based on the maximum screen height where browser URL bars and toolbars are completely hidden. When the page initially loads with the toolbar visible, the bottom portion of a `100vh` element is covered by the browser chrome, cutting off call-to-action buttons. `100svh` evaluates the viewport height when the toolbar is fully expanded, ensuring content is never clipped. `100dvh` scales dynamically as the user scrolls and the address bar retracts.
</details>

<details><summary>4. When would an engineer use the `lh` unit instead of `em`?</summary>

The `em` unit is relative to the element's `font-size`, whereas the `lh` unit is relative to the element's computed `line-height`. When implementing a vertical rhythm or baseline grid, sizing icons, vertical margins, or input heights using `1lh` guarantees that the component matches the exact vertical height of a single line of text, preventing misalignments regardless of line-height scaling.
</details>

<details><summary>5. In the calculation `clamp(1rem, 5vw, 3rem)`, under what exact viewport width will the element's size begin to grow larger than `1rem` (assuming `1rem = 16px`)?</summary>

The value `5vw` will exceed `1rem` (16px) when $5\% \times \text{viewport width} > 16\text{px}$. Solving for viewport width: $\text{width} > 16 / 0.05 = 320\text{px}$. Therefore, on viewports narrower than 320px, the clamp clamps to the minimum bound of 1rem (16px); between 320px and 960px ($3 \times 16 / 0.05$), it scales dynamically with `5vw`; above 960px, it clamps to the maximum bound of 3rem (48px).
</details>
