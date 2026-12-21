# Module 09 — Custom Properties, `@property` & CSS Functions

CSS Custom Properties (informally termed "CSS variables") represent the web platform's dynamic runtime styling API. Unlike static preprocessor variables (such as Sass `$brand-color`), which are baked into static strings at build time, CSS custom properties are live reactive nodes in the CSS Object Model: they inherit down the DOM tree, respond dynamically to media queries and user state, and re-evaluate at computed-value time. However, unchecked custom properties harbor dangerous subtle failure modes—most notably the **Invalid at Computed-Value Time (IACVT)** cascade trap. With the standardization of the **CSS Properties and Values API (`@property`)**, custom properties become strongly typed, animatable, and strictly validated runtime primitives.

---

## 1. Custom Property Mechanics & The IACVT Trap

### Declaration, Inheritance & Substitution

Custom properties are declared with a double-hyphen prefix (`--property-name`) and retrieved via the `var(--property-name, [fallback])` functional notation. Custom properties are not evaluated during parsing; they store a raw token stream that undergoes **computed-time substitution**.

### The Invalid at Computed-Value Time (IACVT) Trap

> [!CAUTION]
> In standard CSS, if a declaration has a syntax error during parsing (e.g. `color: 42px`), the browser discards it and falls back to a previously declared rule. **Custom properties DO NOT WORK THIS WAY.** Because a custom property can hold any token sequence, the browser cannot know whether `var(--brand)` is valid for `color` until the computed-value phase. If the substituted value is invalid for that property (e.g. `--brand: 42px`), the cascade has already been "spent". The browser CANNOT roll back to an earlier CSS rule! Instead, the property becomes **Invalid at Computed-Value Time (IACVT)**, which the specification normatively mandates is treated as **`unset`**!

```css
/* THE IACVT DISASTER */
.button {
  color: blue; /* Author intended fallback */
  color: var(--undefined-or-invalid); /* If this variable is invalid, color BECOMES UNSET! */
}
```

If `--undefined-or-invalid` resolves to an invalid token (or is missing with no fallback), `color` does **not** remain `blue`. It becomes `unset`. Because `color` is an inherited property, it inherits the text color of its parent element (usually black). If applied to `background-color` (a non-inherited property), it resets to `initial` (transparent), completely breaking component contrast!

```mermaid
flowchart TD
    RuleMatch["Browser Matches .button Rule"] --> ParseCheck["Parse-Time: var(--brand) syntax is valid tokens"]
    ParseCheck --> CascadeWin["color: var(--brand) WINS Cascade over color: blue"]

    CascadeWin --> ComputedPhase["Computed-Value Phase: Substitute --brand"]
    ComputedPhase --> IsValid{"Is substituted value valid for color?"}

    IsValid -->|Yes| ApplyColor["Render resolved color"]
    IsValid -->|No: IACVT| Invalidate["Treated as UNSET!<br/>Inherits parent color or reverts to initial.<br/>CANNOT fall back to color: blue!"]
```

---

## 2. Strongly Typed Variables: The `@property` API

The **CSS Properties and Values API Level 1 (`@property`)** (Baseline Newly Available since July 2024) turns untyped custom properties into strongly typed, registered browser primitives.

### Defining Registered Custom Properties

A registered custom property explicitly specifies its grammar syntax, inheritance behavior, and initial fallback value:

```css
@property --gradient-angle {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}

@property --brand-color {
  syntax: '<color>';
  inherits: true;
  initial-value: oklch(0.65 0.25 140);
}
```

```mermaid
graph LR
    PropDef["@property --gradient-angle"] --> Syntax["syntax: '<angle>'<br/>Rejects invalid types at parse time"]
    PropDef --> Inherits["inherits: false<br/>Prevents child pollution"]
    PropDef --> Init["initial-value: 0deg<br/>Guaranteed IACVT fallback"]

    Syntax --> Animate["Enables Smooth GPU Transitions<br/>(0deg -> 360deg interpolation)"]
```

### Supported Type Syntaxes

The `syntax` descriptor accepts formal CSS data types:

- `<color>`
- `<length>` (e.g. `px`, `rem`, `vw`)
- `<percentage>`
- `<length-percentage>`
- `<number>` and `<integer>`
- `<angle>` (e.g. `deg`, `rad`, `turn`)
- `<time>` and `<resolution>`
- `<custom-ident>` and enum strings (e.g. `"primary" | "secondary" | "accent"`)
- Combinators: `<length>+` (space-separated list), `<length>#` (comma-separated list)

### Animating Custom Properties & Gradients

Standard custom properties are treated as discrete strings; browsers cannot interpolate intermediate values between `0deg` and `360deg`. By registering `--angle` as `<angle>`, the browser's animation subsystem understands how to interpolate numbers frame-by-frame, unlocking pure CSS gradient rotations:

```css
@property --spin-angle {
  syntax: '<angle>';
  inherits: false;
  initial-value: 0deg;
}

.rotating-card {
  background: conic-gradient(
    from var(--spin-angle),
    oklch(0.65 0.25 140),
    oklch(0.65 0.25 280),
    oklch(0.65 0.25 140)
  );
  animation: spin-gradient 4s linear infinite;
}

@keyframes spin-gradient {
  to {
    --spin-angle: 360deg; /* Smooth, hardware-accelerated 60fps interpolation! */
  }
}
```

### Critical `@property` Gotchas

1. **Global Registration & Last Rule Wins in CSS**: Registered properties share a flat document-wide namespace. When multiple `@property --theme-color` at-rules are declared in CSS stylesheets, standard cascade ordering applies: the last valid `@property` declaration in document order wins. In contrast, the imperative JavaScript API `window.CSS.registerProperty()` throws a DOMException `InvalidModificationError` if an already registered property name is registered a second time.
2. **`inherits: false` Breaks Root Custom Property Patterns**: If a developer registers `--theme-spacing` with `inherits: false` and sets `--theme-spacing: 2rem` on `:root`, child components in the `<body>` will NOT inherit `2rem`. They will receive the property's `initial-value`!

---

## 3. Dynamic Logic: Space Toggles & The `if()` Function

Historically, developers implemented boolean logic in CSS using an obscure hack called the **CSS Space Toggle** (leveraging whitespace token substitution). Modern CSS replaces this hack with **Style Queries** and the emerging **`if()` inline condition function** (CSS Values Level 5).

### The Inline `if()` Function

The `if()` function evaluates conditions inline within a declaration:

```css
/* Inline conditional assignment */
.button {
  background-color: if(
    style(--variant: danger): oklch(0.55 0.25 25); style(--variant: success): oklch(0.65 0.22 140);
      else: oklch(0.5 0.05 250)
  );
}
```

---

## 4. CSS Custom Functions: `@function`

The **CSS Functions and Mixins Module Level 1** standardizes custom author-defined CSS functions via `@function`. Instead of precompiling arithmetic or repeating complex calculations, custom functions execute directly in the browser's style engine:

```css
/* Defining a reusable fluid-sizing function in pure CSS */
@function --fluid-size(--min-size <length>, --max-size <length>) {
  result: clamp(var(--min-size), calc(var(--min-size) + 2vw), var(--max-size));
}

/* Consuming the function */
.hero-title {
  font-size: --fluid-size(1.5rem, 3.5rem);
}
```

---

## 5. Then vs. Now: Styling State & Variables

| Dimension | Legacy Web Era (Sass & Preprocessors) | Modern CSS Platform (2024–2026+) |
| :-- | :-- | :-- |
| **Variable Evaluation** | Build-time static strings (`$brand: #00f`); dead during runtime | Dynamic runtime CSSOM properties (`--brand: oklch(...)`) responding to DOM state |
| **Variable Typing** | Completely untyped; invalid values caused silent broken styles | Strongly typed `@property` with syntax validation and guaranteed fallbacks |
| **Gradient Animation** | Impossible without JavaScript canvas or complex SVG rotation hacks | Native keyframe interpolation of `@property` registered `<angle>` |
| **Logic & Conditionals** | Sass `@if` compiling duplicate classes into final CSS bundles | Native `@container style(...)` and inline `if()` expressions |
| **Reusable Math** | Sass mixins and custom Sass functions requiring build-time compilation | Native `@function` executing directly within the browser's style engine |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: A derived custom property poisons every downstream consumer when its source is missing**

- **Naive assumption / failure mode:** `--surface: var(--brand, transparent)` is assumed to guarantee a usable value for elements that later read `var(--surface)`.
- **Mechanism and observable signal:** If the fallback is invalid for the consuming property or the derived property itself resolves to a guaranteed-invalid token, every declaration substituting it becomes invalid at computed-value time and resolves to unset, producing unexpected inherited or initial colors across the component tree.
- **Production practice and trade-off:** Put fallbacks at the consumption point or register the variable with `@property` and a valid `initial-value`, and avoid chaining untrusted values without validation; explicit registration adds setup rules but turns silent poisoning into deterministic fallback.

**Case 2: An invalid registered property assignment snaps to initial-value instead of a previous declaration**

- **Naive assumption / failure mode:** Assigning a runtime token such as `--brand: 42px` is assumed to fall back to the earlier `--brand` declaration or to the inherited parent value.
- **Mechanism and observable signal:** Registered syntax validation rejects the invalid assignment at parse time, so the property uses its registered `initial-value`; the element visibly flashes to the initial color or length instead of preserving the component theme.
- **Production practice and trade-off:** Validate theme inputs before writing custom properties and choose an initial value that matches the neutral state rather than an accent; validation code adds a boundary layer but avoids surprising resets.

**Case 3: Animating a registered angle to 360deg restarts with a visible seam**

- **Naive assumption / failure mode:** A conic-gradient angle animated from `0deg` to `360deg` in a looping keyframe is assumed to wrap seamlessly because the endpoints look equivalent.
- **Mechanism and observable signal:** The registered property interpolates smoothly to 360deg and then jumps back to the initial 0deg at iteration restart; any gradient that is not identical at both endpoints shows a one-frame color snap at each loop boundary.
- **Production practice and trade-off:** Match the gradient stop colors at both endpoints or alternate the animation direction; matching endpoints constrains palette design, while alternating direction changes the perceived motion.

## Expert and Niche Boundary Cases

- **Invalid syntax assigned to a registered property falls back to initial-value — Trigger:** Registering `--typed-color` as `<color>` with a green initial value and then assigning `--typed-color: 42px` to an element. **Observable signal:** The computed text color is the registered green `rgb(0, 128, 0)`, not the invalid assignment and not an IACVT unset. **Blast radius:** Theme values arriving from user content or unvalidated CMS data snap to initial tokens instead of failing loudly. **Decision/containment rule:** Validate or sanitize registered custom properties at the boundary and pick neutral initial values; keep fallbacks at the consumer only for unregistered properties. Proof: [`../examples/09-registered-properties.test.ts`](../examples/09-registered-properties.test.ts) › `"demonstrates @property type enforcement and initial-value fallback under invalid syntax"` — asserts the target color equals `rgb(0, 128, 0)` from the registered initial value.
- **Registered length custom properties compute relative units to pixels — Trigger:** A `--box-width` registered as `<length>` with a `15rem` assignment used as `width` in a 16px root context. **Observable signal:** The computed width is 240px, proving the registered property participates in normal computed-value resolution. **Blast radius:** Treating registered lengths as raw strings breaks transitions and `calc()` composition that depend on resolved typed values. **Decision/containment rule:** Register custom properties that carry dimensions or angles and let the engine compute them; keep purely tokenized strings unregistered only when they are not animated or arithmetically combined. Proof: [`../examples/09-registered-properties.test.ts`](../examples/09-registered-properties.test.ts) › `"proves that registered length property resolves to computed pixel units"` — asserts the box width is 240px from `15rem`.
- **Registration scope is document-global and behaves differently across @property rules versus registerProperty() — Trigger:** Two libraries register the same `@property --accent` name with different syntax or initial values, or one calls `CSS.registerProperty()` for an already registered name. **Observable signal:** Stylesheet `@property` conflicts resolve by document order while the JavaScript registration call throws `InvalidModificationError`, leaving one component styled with unexpected syntax. **Blast radius:** Third-party component bundles collide inside the flat document namespace and fail at runtime or silently change token behavior. **Decision/containment rule:** Namespace registered property names per design system and register each property once at the application entry point. Proof: non-executable — the suite tests only single-property registration and does not load duplicate registrations; see [§2](#critical-property-gotchas).

## Continuity

- **Previous module:** [Module 08: Containment & Container Queries](08-containment-and-container-queries.md) used untyped custom properties for style queries; this module adds validation, typing, and animation.
- **Next module:** [Module 10: Color, Theming & Typography](10-color-theming-and-typography.md) builds wide-gamut color systems and theming on these dynamic custom properties.
- **Study path:** Stop 09 of 15 in the ordered route in [STUDY-PATH.md](../STUDY-PATH.md#ordered-route); mastery ladder row in [Mastery Ladder](../STUDY-PATH.md#mastery-ladder).
- **Cross-track ownership:** [panda-css · Module 05 §5.4: Registered variables](../../../technologies/panda-css/modules/05-design-tokens.md#54-registered-variables-property-and-propertyfallback) adds framework `@property` and `propertyFallback` conventions; this track owns custom-property substitution, IACVT semantics, and typed registration mechanics.

## Interview Drill

<details><summary>1. What is the "Invalid at Computed-Value Time" (IACVT) rule, and why does `color: var(--missing, bad-value)` cause an element to inherit its parent's color instead of using a previous CSS rule?</summary>

Because CSS custom property syntax allows arbitrary token streams, the browser cannot validate whether a variable is semantically valid for a property during initial parsing. The declaration containing `var()` wins the cascade based on normal specificity. During the computed-value phase, when the variable is substituted and found to be invalid, the cascade has already executed; the engine cannot backtrack to earlier declarations. By specification, the declaration is treated as `unset`, which causes inherited properties (like `color`) to inherit from their parent, or non-inherited properties (like `background`) to revert to their initial value.
</details>

<details><summary>2. Why is it impossible to animate a standard custom property `--angle: 0deg` to `--angle: 360deg` without using the `@property` API?</summary>

Without `@property`, the browser treats custom properties as raw, untyped strings of CSS tokens. The animation and transition subsystem has no knowledge that `"0deg"` represents an angular geometric quantity rather than arbitrary text; it cannot calculate intermediate mathematical interpolation frames between string tokens. Registering the property with `syntax: "<angle>"` provides the engine with semantic type metadata, enabling the interpolation engine to compute smooth numerical transitions from 0 to 360 degrees.
</details>

<details><summary>3. What happens if two different third-party component libraries declare an `@property` rule for the same variable name `--accent` with conflicting syntax?</summary>

Registered custom properties share a single global registration namespace in the document. For declarative `@property` rules, conflicts resolve by document order: the last valid `@property --accent` rule in the stylesheet wins and earlier rules are overridden. By contrast, the imperative `CSS.registerProperty()` API throws an `InvalidModificationError` on a duplicate name. This can cause the second component library to malfunction if it expected a different syntax or initial value.
</details>

<details><summary>4. If an `@property` definition sets `inherits: false`, how does that affect child elements accessing that custom property?</summary>

When `inherits: false` is declared, the custom property behaves like a non-inherited property (similar to `border` or `padding`). It is only available directly on the specific element where it is explicitly declared. Child descendants will NOT inherit the value from parent elements; if a child accesses `var(--prop)`, it receives the registered `initial-value` rather than the parent's value.
</details>

<details><summary>5. How does a native `@function` differ from a Sass function?</summary>

A Sass function executes once during the build step on a development machine or CI pipeline, baking a static evaluated value into the output CSS file. It cannot inspect runtime variables, viewport sizes, or dynamic user states. In contrast, a native CSS `@function` executes dynamically inside the browser engine during the style computation phase; it can accept runtime custom properties, calculate dynamic viewport-relative math, and react in real-time to DOM changes.
</details>
