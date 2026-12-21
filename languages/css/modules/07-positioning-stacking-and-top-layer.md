# Module 07 — Positioning, Stacking & The Top Layer

Positioning elements in CSS spans two distinct spatial dimensions: coordinate placement within the two-dimensional viewport layout, and three-dimensional depth layering along the $z$-axis. Historically, third-party libraries (such as Popper.js and Floating UI) and arbitrary z-index escalation wars (`z-index: 999999`) were required to render tooltips, dropdown menus, and modal dialogs. Modern web architecture solves these challenges natively through three foundational primitives: strict containing-block mechanics, the browser's hardware-managed **Top Layer**, and native **CSS Anchor Positioning**.

---

## 1. Positioning Schemes & The Transformed Ancestor Trap

CSS Positioned Layout Module Level 3 defines five positioning schemes:

- **`static`**: Normal document flow; top/bottom/left/right/z-index properties have no effect.
- **`relative`**: In normal document flow, but offset from its normal position without altering the layout of surrounding siblings.
- **`absolute`**: Removed from normal flow; positioned relative to its nearest **containing block** that has a position other than `static` (or that establishes a transformed containing block).
- **`fixed`**: Removed from normal flow; conventionally positioned relative to the viewport window.
- **`sticky`**: Hybrid positioning; treated as `relative` until the scroll position of its nearest scrollable ancestor reaches a defined threshold, after which it behaves as `fixed` within the bounds of its parent box.

### The Transformed Ancestor Trap

> [!CAUTION]
> A `position: fixed` element is NOT always positioned relative to the browser viewport! According to the CSS Transforms and Filter specifications, if any ancestor of a fixed element has any of the following properties, that ancestor becomes the **containing block** for all descendants, including fixed elements:
>
> 1. `transform` or `translate` other than `none` (e.g. `transform: translateZ(0)`).
> 2. `filter` other than `none` (e.g. `filter: blur(0px)`).
> 3. `perspective` other than `none`.
> 4. `will-change: transform` or `will-change: filter`.
> 5. `contain: paint`, `contain: layout`, or `container-type: size`.

When this occurs, a fixed modal dialog inside a transformed card will scroll with the card and be clipped by the card's boundaries, completely breaking full-screen overlay behavior!

```mermaid
graph TD
    Body["document.body"] --> Card[".card (transform: scale(1.02))"]
    Card -->|"Transformed Ancestor Trap!"| Modal[".modal (position: fixed)"]

    Modal -.->|"Expected: Bound to Viewport"| Viewport["Browser Viewport (Ignored!)"]
    Modal ==>|"ACTUAL: Trapped inside .card bounds"| Card

    style Card stroke:#dc2626,stroke-width:2px
    style Modal stroke:#2563eb,stroke-width:2px
```

---

## 2. Stacking Contexts & The Painting Order

The $z$-axis depth of elements is governed by **Stacking Contexts**. A stacking context is an isolated three-dimensional layering group within which child elements are painted in strict sequence.

### Why `z-index: 999999` Fails

Child elements inside a stacking context are sorted along the $z$-axis _only relative to other elements in that same stacking context_. An element with `z-index: 999999` inside a stacking context that has an effective level of `z-index: 1` can **never** appear above an element in a sibling stacking context with `z-index: 2`!

```mermaid
graph TD
    Root["Root Stacking Context (HTML)"] --> SC1["Stacking Context A (z-index: 1)"]
    Root --> SC2["Stacking Context B (z-index: 2)"]

    SC1 --> ChildSuper["Child Element: z-index: 999999"]
    SC2 --> ChildNormal["Child Element: z-index: 1"]

    ChildNormal ==>|"WINS! (Belongs to parent SC2 which beats SC1)"| RenderedTop["Rendered on Top"]
    ChildSuper -.->|"LOSES! (Trapped in low-priority SC1)"| RenderedBottom["Trapped Underneath"]

    style SC1 stroke:#dc2626
    style SC2 stroke:#16a34a
```

### What Establishes a Stacking Context?

A new stacking context is created by any of the following conditions:

1. Root element of the document (`<html>`).
2. Positioned element (`relative`, `absolute`, `fixed`, `sticky`) with a `z-index` value other than `auto`.
3. `opacity` with a value strictly less than `1`.
4. `transform`, `filter`, `perspective`, `clip-path`, or `mask` other than `none`.
5. `isolation: isolate` (the explicit, modern property for creating an isolated stacking context without visual side effects).
6. `mix-blend-mode` other than `normal`.
7. `will-change` specifying any property that would create a stacking context on its own.

### The Formal Painting Order (CSS 2.1 Appendix E)

Within a single stacking context, elements are painted from back to front in seven mandatory layers:

1. **Background and Borders** of the element establishing the context.
2. **Negative $z$-index child stacking contexts** (sorted lowest to highest).
3. **Non-inline, non-positioned in-flow block-level descendants**.
4. **Non-positioned floating descendants**.
5. **Non-positioned inline-level descendants** (including text runs and line boxes).
6. **Positioned descendants with `z-index: auto` or `z-index: 0`**.
7. **Positive $z$-index child stacking contexts** (sorted lowest to highest).

---

## 3. The Top Layer: Escaping the Stacking Context

Modern web platforms solve the containing block and z-index trap permanently via the **Top Layer** (standardized in WHATWG HTML and CSS Position 4).

The Top Layer is an internal browser rendering plane that sits entirely above the document tree. Elements rendered in the Top Layer:

- Render **above all other elements on the page**, completely ignoring parent z-index values and ancestor stacking contexts.
- Escape all parent containing blocks, clipping regions (`overflow: hidden`), and ancestor transforms.
- Provide a native **`::backdrop`** pseudo-element for full-screen dimming.
- Automatically manage **light dismiss** (closing when clicking outside or pressing the <kbd>Escape</kbd> key) and focus trapping.

```mermaid
graph TD
    subgraph DocumentDOMTree["Document Tree (Subject to Stacking Contexts & Overflows)"]
        HTML["html"] --> Body["body"]
        Body --> Main["main (overflow: hidden; transform: scale(1))"]
        Main --> Card[".card"]
    end

    subgraph BrowserTopLayer["Hardware-Managed Top Layer (Above All z-indexes)"]
        direction TB
        DialogNode["dialog.showModal() / [popover] Element"]
        BackdropNode["::backdrop Pseudo-Element"]
        BackdropNode --- DialogNode
    end

    Card -.->|"Escapes DOM constraints into Top Layer"| DialogNode
    style BrowserTopLayer stroke:#16a34a,stroke-width:2px
```

### The Native Popover API & `<dialog>`

Modern applications use two primary primitives to leverage the Top Layer:

1. **Modal Dialogs (`<dialog>` + `showModal()`)**: Modal overlays that disable background interactions and enforce focus containment.
2. **The Popover API (`popover="auto"` or `"manual"`)**: Non-modal overlays (dropdowns, tooltips, action menus) declared purely in HTML with native light dismiss:

```html
<!-- Trigger Button -->
<button popovertarget="user-menu" popovertargetaction="toggle">Account Settings</button>

<!-- Native Popover (Renders in Top Layer with Zero JS!) -->
<nav id="user-menu" popover="auto">
  <a href="/profile">Profile</a>
  <a href="/billing">Billing</a>
  <button popovertarget="user-menu" popovertargetaction="hide">Close</button>
</nav>
```

```css
/* Styling top layer popovers */
[popover] {
  border: 1px solid #cbd5e1;
  border-radius: 8px;
  padding: 1rem;
  box-shadow: 0 10px 25px rgba(0, 0, 0, 0.15);
}

[popover]::backdrop {
  background: rgba(0, 0, 0, 0.4);
  backdrop-filter: blur(2px);
}
```

---

## 4. CSS Anchor Positioning: Declarative Tethering

CSS Anchor Positioning Level 1 connects an absolutely positioned top-layer element (like a tooltip or dropdown menu) to an anchor element in the DOM tree, resolving coordinates dynamically without JavaScript resize listeners.

### The Core Anchor Primitives

1. **`anchor-name`**: Declares an element as an anchor using a dashed identifier (e.g. `--menu-button`).
2. **`position-anchor`**: Links a positioned element to its designated anchor.
3. **`position-area`**: Declarative 9-region placement shorthand (`top`, `bottom`, `left`, `right`, `top span-left`, `center`).
4. **`anchor()` and `anchor-size()`**: Functional expressions to read anchor edges and dimensions.
5. **`@position-try` / `position-try-fallbacks`**: Automatic collision detection and fallback repositioning when an anchored element collides with viewport boundaries.

```mermaid
flowchart TD
    AnchorButton["Anchor Element:<br/>anchor-name: --my-anchor"] --> Positioning["position-area: bottom span-right"]
    Positioning --> PopoverMenu["Anchored Popover Menu:<br/>position-anchor: --my-anchor"]

    PopoverMenu -.->|"Collision with bottom viewport edge?"| Fallback["@position-try --flip-top:<br/>position-area: top span-right"]
    Fallback ==>|"Reroutes dynamically above anchor!"| ScreenTop["Renders Safely Above Button"]
```

```css
/* 1. Define the anchor button */
.dropdown-trigger {
  anchor-name: --nav-anchor;
}

/* 2. Define fallback rules for viewport edge collision */
@position-try --flip-to-top {
  position-area: top span-right;
}

/* 3. Tether the popover to the anchor */
.dropdown-menu {
  position: fixed;
  position-anchor: --nav-anchor;
  position-area: bottom span-right;
  position-try-fallbacks: --flip-to-top;
  margin-block-start: 6px;
}
```

---

## 5. Then vs. Now: Positioning & Overlays

| Dimension | Legacy Web Era (2010–2020) | Modern CSS Platform (2024–2026+) |
| :-- | :-- | :-- |
| **Overlays & Modals** | Custom `<div>` overlays placed at `<body>` root; manual focus trapping and z-index ladders | Native `<dialog>.showModal()` or `popover="auto"` in the hardware-managed Top Layer |
| **Tethered Menus** | JavaScript calculation libraries (Popper.js, Floating UI) recalculating coordinates on scroll | Native CSS Anchor Positioning (`anchor-name`, `position-area`, `position-try-fallbacks`) |
| **Stacking Isolation** | Obscure hacks like `opacity: 0.999` or `transform: translateZ(0)` | Clean, semantic `isolation: isolate` |
| **Backdrop Shading** | Inserting dedicated full-screen overlay divs behind modals | Native `::backdrop` pseudo-element managed directly by the browser |
| **Dismiss Behavior** | Listening for `keydown` (Escape) and window `click` events to close menus | Native browser "light dismiss" built into the Popover specification |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: isolation: isolate contains a component's z-index but also traps its tooltip**

- **Naive assumption / failure mode:** Adding `isolation: isolate` to every card root is assumed to limit z-index conflicts without affecting overlays rendered inside the card.
- **Mechanism and observable signal:** The isolated card becomes a stacking context, so a tooltip positioned inside it with any internal z-index cannot paint above a sibling card's stacking context; hit-testing at the tooltip location returns the sibling overlay instead of the tooltip.
- **Production practice and trade-off:** Use `isolation: isolate` for component boundaries that contain decorative layers, and render tooltips or menus in the Top Layer with popover or dialog where they must outrank siblings; Top Layer rendering adds light-dismiss and focus-management considerations.

**Case 2: Anchored popover without a fitting @position-try fallback clamps off-screen**

- **Naive assumption / failure mode:** Declaring one `position-area: bottom span-right` with no fallback is assumed to keep an anchor-positioned menu visible near the bottom edge.
- **Mechanism and observable signal:** When the preferred position collides with the viewport, the browser tries declared `position-try-fallbacks`; with none that fit, the menu remains clipped or placed off-screen, and the user cannot reach its last items.
- **Production practice and trade-off:** Declare a fallback chain such as `@position-try --flip-to-top` and verify at the viewport edges; each fallback needs a layout and focus-order check, and too many fallbacks can make placement jumpy.

**Case 3: Light-dismiss auto popovers close on outside interaction, manual ones do not**

- **Naive assumption / failure mode:** A popover menu with `popover="auto"` is assumed to stay open while the user clicks a control inside a parent panel or presses Escape once.
- **Mechanism and observable signal:** Auto popovers participate in light dismiss and the popover stack, so an outside click or Escape dismisses them; if a trigger is outside the popover and the click also toggles state, the menu closes unexpectedly.
- **Production practice and trade-off:** Use `popover="auto"` for transient menus that should light-dismiss and `popover="manual"` for persistent panels that need explicit close controls; manual popovers require wiring Escape and focus handling yourself.

## Expert and Niche Boundary Cases

- **A transformed ancestor becomes the containing block for position: fixed descendants — Trigger:** A `position: fixed` modal with `top: 0; left: 0` nested inside a `.card` with `transform: scale(1)` at offsets 100px. **Observable signal:** The modal's bounding box starts at x=100 and y=100 relative to the page, not at the viewport origin, and it scrolls with the card. **Blast radius:** Full-screen overlays and sticky headers placed inside animated or transformed containers become trapped and clipped, breaking modal behavior across the app. **Decision/containment rule:** Render modal surfaces at the document root or in the Top Layer, and audit ancestors for `transform`, `filter`, `perspective`, `will-change`, or containment properties that create containing blocks. Proof: [`../examples/07-stacking-and-top-layer.test.ts`](../examples/07-stacking-and-top-layer.test.ts) › `"proves the transformed ancestor trap on position: fixed"` — asserts the fixed modal's box coordinates are x=100 and y=100 due to the transformed card.
- **Top Layer popovers outrank arbitrarily high document z-index values — Trigger:** A `popover="auto"` element opened over a `position: fixed; z-index: 999999` full-viewport blocker. **Observable signal:** `showPopover()` makes the element match `:popover-open` and hit-testing at point (60, 60) finds the popover rather than the blocker. **Blast radius:** Any component that implements menus as ordinary positioned divs loses to unrelated high z-index layers, and raising z-index further escalates the conflict. **Decision/containment rule:** Use native popover or modal dialog in the Top Layer for overlays, and rely on `::backdrop` rather than hand-built full-screen blockers. Proof: [`../examples/07-stacking-and-top-layer.test.ts`](../examples/07-stacking-and-top-layer.test.ts) › `"demonstrates that native Popovers render in the Top Layer above high z-indexes"` — asserts the popover is `:popover-open` and is the element returned by `elementFromPoint` above the blocker.
- **Anchor fallback lists resolve viewport collisions only through declared @position-try rules — Trigger:** An anchored dropdown near the bottom viewport edge whose preferred `position-area` overflows and whose fallback list is empty or does not fit. **Observable signal:** The dropdown remains clipped or off-screen because no fallback position satisfies the collision constraints. **Blast radius:** Menus opened near edges hide actions and make keyboard focus disappear off-screen. **Decision/containment rule:** Declare a small ordered set of fallback positions and test open states at all four viewport edges. Proof: non-executable — the suite has no anchor-positioning or `@position-try` coverage; see [§4](#4-css-anchor-positioning-declarative-tethering).

## Continuity

- **Previous module:** [Module 06: Layout: Flexbox, Grid, Subgrid & Grid-Lanes](06-layout-flexbox-grid-subgrid-and-lanes.md) produces the laid-out boxes that positioning offsets and layers here.
- **Next module:** [Module 08: Containment & Container Queries](08-containment-and-container-queries.md) constrains layout and paint scope for components whose overlays and geometry were established here.
- **Study path:** Stop 07 of 15 in the ordered route in [STUDY-PATH.md](../STUDY-PATH.md#ordered-route); mastery ladder row in [Mastery Ladder](../STUDY-PATH.md#mastery-ladder).
- **Cross-track ownership:** [react · Module 11 §3: Portals](../../../technologies/react/modules/11-animation-and-dom-platform.md#3-portals) owns framework portal DOM placement; this track owns containing-block mechanics, stacking contexts, and the HTML Top Layer.

## Interview Drill

<details><summary>1. Why does setting `transform: scale(1)` on a parent element prevent child elements with `position: fixed` from adhering to the browser viewport?</summary>

According to the CSS Transforms Module, applying any `transform` other than `none` causes the element to act as the containing block for all its descendants, including elements with `position: fixed` or `position: absolute`. Instead of positioning relative to the initial containing block (the viewport), the fixed child is positioned relative to the transformed parent's padding box and moves along with the parent when the page scrolls.
</details>

<details><summary>2. An element has `z-index: 1000000`, yet it appears visually beneath an element with `z-index: 5`. What structural mechanism explains this?</summary>

The two elements belong to different stacking contexts. The element with `z-index: 1000000` is nested inside an ancestor that created a stacking context with an effective z-index lower than the second element's stacking context (e.g. parent has `z-index: 1` vs `z-index: 5`). Because the parent stacking context is painted beneath the second stacking context, all of its internal children—regardless of how high their local `z-index` values are—are flattened into that parent layer and rendered underneath.
</details>

<details><summary>3. What is the operational advantage of the browser's "Top Layer" compared to rendering modal overlays at the root of the standard DOM tree?</summary>

Elements in the Top Layer (such as `<dialog>` and `[popover]`) are rendered on an independent internal display plane managed directly by the browser's compositing engine. They render above all elements in the document tree, completely bypassing parent stacking contexts, clipping boundaries (`overflow: hidden`), and transformed containing blocks. The Top Layer also provides native backdrop dimming (`::backdrop`), accessibility focus trapping, and light-dismiss handling without JavaScript.
</details>

<details><summary>4. When should an engineer use `isolation: isolate`?</summary>

`isolation: isolate` is used to establish a new, isolated stacking context on an element without applying arbitrary visual side effects (such as lowering `opacity` or adding dummy `transform` values). It is standard practice in component-based architectures to apply `isolation: isolate` to the root container of a component (such as a card or navigation bar) to guarantee that internal z-index layering inside the component never bleeds out to interfere with other components on the page.
</details>

<details><summary>5. How does CSS Anchor Positioning handle viewport collision without JavaScript?</summary>

CSS Anchor Positioning uses the `@position-try` at-rule combined with the `position-try-fallbacks` property. The author defines preferred positions using `position-area` (e.g. `bottom span-right`) and lists fallback configurations (e.g. `@position-try --top { position-area: top span-right; }`). When the browser's layout engine detects that the anchored element would overflow the viewport bounds, it automatically evaluates and applies the first fallback rule that fits cleanly on screen.
</details>
