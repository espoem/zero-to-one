# Module 06 — Layout: Flexbox, Grid, Subgrid & Grid-Lanes

Modern web layout is powered by two complementary native formatting engines: **CSS Flexible Box Layout (Flexbox)** for one-dimensional distribution along a primary axis, and **CSS Grid Layout** for two-dimensional coordinate positioning across rows and columns. While both modules have achieved global baseline stability, production layout defects frequently arise from subtle algorithmic defaults—most notoriously the `min-width: auto` overflow trap in Flexbox and the `1fr` blowout trap in Grid. Furthermore, **Subgrid** and the emerging **Grid-Lanes (Masonry)** specification provide unprecedented alignment primitives that eliminate historical reliance on brittle JavaScript layout libraries.

---

## 1. The Flexbox Algorithm & The `min-width: auto` Overflow Trap

Flexbox distributes items along a main axis (`flex-direction: row` or `column`) and aligns them along a perpendicular cross axis.

### Flex Sizing Mechanics: `flex-basis`, `flex-grow`, and `flex-shrink`

The shorthand `flex: <grow> <shrink> <basis>` controls how free space in the flex container is absorbed or subtracted:

- **`flex-basis`**: The initial main-axis size of the flex item before free space is distributed (e.g. `200px`, `auto`, or `0`).
- **`flex-grow`**: The proportion of positive free space (leftover space when items are smaller than the container) allocated to this item: $$\text{Extra Width Allocated} = \text{Remaining Free Space} \times \frac{\text{Item Grow Factor}}{\sum \text{All Grow Factors}}$$
- **`flex-shrink`**: The proportion of negative space (overflow space when items exceed the container) subtracted from this item, weighted by its basis: $$\text{Scaled Shrink Ratio} = \frac{\text{Item Shrink Factor} \times \text{Item Basis}}{\sum (\text{Shrink Factor}_i \times \text{Basis}_i)}$$

### The Number One Flexbox Bug: `min-width: auto`

In normal block flow, an element's minimum width defaults to `0`. However, the CSS Flexible Box Layout specification normatively overrides this for flex items: **a flex item's `min-width` (or `min-height` in column direction) defaults to `auto`**.

Under `min-width: auto`, an item's minimum width is clamped to its **`min-content` size** (the width of its longest unbreakable word, pre-formatted `<pre>` block, or child image). If a flex item contains a long URL, code snippet, or nested flex container, the item **refuses to shrink below that min-content width**, causing the flex container to blow out and trigger horizontal page overflow!

```mermaid
flowchart TD
    Container["Flex Container: width: 500px"] --> Child["Flex Item: flex: 1 1 0px"]
    Child --> LongText["Child Content: Unbreakable long URL (650px wide)"]

    LongText --> DefaulMin["Default min-width: auto clamps item to 650px!"]
    DefaulMin --> Overflow["RESULT: Child expands to 650px, overflowing 500px container!"]

    Child -.->|"THE FIX: min-width: 0"| FixedItem["min-width: 0 overrides min-content clamp"]
    FixedItem --> Success["RESULT: Child shrinks properly to container width"]
```

```css
/* THE PRODUCTION OVERFLOW TRAP */
.flex-card {
  display: flex;
}
.flex-card .content {
  flex: 1; /* Shorthand for flex: 1 1 0% */
  /* BUG: min-width is auto! If content has a long URL, it overflows! */
}

/* THE PRODUCTION FIX: Explicitly allow shrinking */
.flex-card .content {
  flex: 1;
  min-inline-size: 0; /* Or min-width: 0 */
  overflow: hidden; /* Allows text-overflow: ellipsis to function */
}
```

---

## 2. CSS Grid: Track Sizing, Named Areas & The `1fr` Trap

CSS Grid establishes a two-dimensional grid coordinate system with horizontal rows and vertical columns.

### Track Sizing: The Fractional Unit (`fr`) and `minmax()`

The fractional unit (`1fr`) represents one share of the available free space remaining in the grid container.

> [!IMPORTANT]
> By specification, `1fr` is mathematically defined as `minmax(auto, 1fr)`. Just like Flexbox, the `auto` minimum allows large content (like tables or long strings) to force the track wider than its fractional share, blowing out the grid! To guarantee that a grid column will never exceed its equal fraction of the screen, always specify `minmax(0, 1fr)`:

```css
/* HAZARD: 1fr expands if child content is wider than 1 fraction */
grid-template-columns: 1fr 1fr;

/* BULLETPROOF: Columns strictly respect fractional boundaries */
grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
```

### Auto-Placement & The `dense` Algorithm

When items do not explicitly declare `grid-column` or `grid-row` coordinates, the grid auto-placement algorithm slots them into the next available cell. Adding `grid-auto-flow: dense` instructs the engine to backfill earlier empty gaps in the grid if smaller items appear later in the DOM, creating compact mosaic layouts without JavaScript.

```css
.photo-wall {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  grid-auto-flow: dense; /* Backfills holes left by 2x2 featured photos */
  gap: 1rem;
}
.photo-wall .featured {
  grid-column: span 2;
  grid-row: span 2;
}
```

![Flexbox Free-Space Distribution and CSS Grid Dense Auto-Placement Animation](../assets/06-flexbox-and-grid-dense-placement-animated.svg)

_Step-by-step mechanics:_ Flexbox allocates positive free space proportionally by `flex-grow` and subtracts overflow by `flex-shrink * flex-basis` (requiring `min-width: 0` to override `min-content` clamping), while `grid-auto-flow: dense` resets the placement cursor to `(r1, c1)` so later small items backfill earlier gaps.

---

## 3. Subgrid: Nested Two-Dimensional Alignment

CSS Grid Level 2 introduces **Subgrid** (Baseline Widely Available since March 2026). Historically, when a grid item contained child elements (such as an article card containing an image, title, body, and footer), those children could not align with the rows or columns of neighboring cards because the child created an isolated inner formatting context.

With Subgrid, a child grid can inherit the tracks of its parent grid along rows, columns, or both:

```mermaid
graph TD
    subgraph ParentGrid["Parent Grid (Shared Tracks)"]
        direction TB
        Row1["Row 1: Card Headers (Aligned across all cards)"]
        Row2["Row 2: Variable Body Text (Dynamic height)"]
        Row3["Row 3: Action Buttons (Pinned to bottom line)"]
    end

    subgraph CardA["Card A (Subgrid)"]
        direction TB
        HeaderA["Header A"] --> BodyA["Body A (Short)"] --> BtnA["Button A"]
    end

    subgraph CardB["Card B (Subgrid)"]
        direction TB
        HeaderB["Header B"] --> BodyB["Body B (Long multi-line)"] --> BtnB["Button B"]
    end

    HeaderA --- Row1
    HeaderB --- Row1
    BodyA --- Row2
    BodyB --- Row2
    BtnA --- Row3
    BtnB --- Row3
```

```css
/* Parent Grid defining 3 equal columns, and rows that auto-size to content */
.card-deck {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 2rem;
}

/* Card spans 3 rows in the parent, and delegates its row tracks to SUBGRID */
.card {
  grid-row: span 3;
  display: grid;
  grid-template-rows: subgrid; /* Inherits row track sizing from .card-deck */
}

/* All headers across all 3 cards align perfectly to Row 1! */
/* All footers across all 3 cards align perfectly to Row 3! */
```

---

## 4. Masonry Status: The `display: grid-lanes` Architecture

Masonry (waterfall) layouts allow items of varying heights to pack tightly into columns without leaving vertical gaps. For years, browser vendors debated whether masonry belonged inside CSS Grid (`display: grid; grid-template-rows: masonry`) or as an independent display model (`display: masonry`).

In the **CSS Grid Level 3 Editor's Draft** (`unverified` active specification proposal), the CSSWG discussed standardizing masonry via grid-lane models:

- The candidate syntax proposal specifies **`display: grid-lanes`** (with earlier prototypes testing `display: masonry` or `grid-template-rows: masonry`).
- It reuses Grid coordinate systems, line naming, track sizing (`fr`, `minmax`), and alignment properties, but treats the cross-axis as non-rigid lanes where items pack into the shortest available column.
- **Specification Status**: Active Editor's Draft (`unverified`), not yet widely supported across all stable browser release channels. Production systems must use progressive enhancement with standard CSS Grid or CSS multi-column fallbacks.

```css
/* Progressive enhancement for Grid-Lanes Masonry */
.masonry-gallery {
  /* Fallback: Standard CSS Grid for engines without masonry */
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 1.5rem;
}

@supports (display: grid-lanes) {
  .masonry-gallery {
    display: grid-lanes;
    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
    gap: 1.5rem;
  }
}
```

---

## 5. Visual Reordering & Accessibility: `reading-flow`

CSS Flexbox and Grid allow developers to reorder elements visually using `order`, `flex-direction: row-reverse`, or arbitrary `grid-column`/`grid-row` coordinates.

> [!CAUTION]
> Visual reordering alters only the pixel presentation on screen; it **does NOT alter DOM order**. Keyboard Tab navigation and screen readers continue to navigate through the underlying HTML source order. Creating a divergence between visual focus and DOM sequence directly violates **WCAG Success Criterion 1.3.2 (Meaningful Sequence)** and confuses sighted keyboard users.

To solve this disconnect, CSSWG standardized the **`reading-flow`** property (CSS Display Module Level 4). Setting `reading-flow: grid-order` or `flex-visual` instructs the browser's accessibility and focus-traversal engine to follow the visual layout order computed by the CSS engine, reconnecting keyboard navigation to screen presentation:

```css
.mosaic-grid {
  display: grid;
  grid-auto-flow: dense;
  /* Syncs keyboard Tab navigation and screen readers to visual grid coordinates */
  reading-flow: grid-rows;
}
```

---

## 6. Then vs. Now: Layout Primitives

| Dimension | Legacy CSS Era (2010–2018) | Modern CSS Platform (2024–2026+) |
| :-- | :-- | :-- |
| **Two-Dimensional Layout** | Float hacks with explicit clears, table display, or 12-column math frameworks | Native CSS Grid with subgrid track inheritance and `fr` units |
| **Card Deck Alignment** | JavaScript libraries calculating equal-height boxes on window resize | Native `grid-template-rows: subgrid` aligns headers, bodies, and footers |
| **Waterfall Layout** | Heavy JavaScript dependencies (Masonry.js, Packery) measuring DOM offsets | Native CSS `display: grid-lanes` with graceful `@supports` fallbacks |
| **Overflow Debugging** | Struggling with mysterious flexbox overflows caused by `min-width: auto` | Standardized `min-inline-size: 0` and `minmax(0, 1fr)` defensive patterns |
| **Focus Navigation** | Disconnected keyboard navigation whenever `order` was used | Native `reading-flow` syncs accessibility focus to computed visual coordinates |

---

## Algorithm: Flex grow distribution

<!-- algorithm: FLEX_GROW lib=../examples/lib/06-flex-distribute.ts#distributeFlexGrow -->

```text
FLEX_GROW(freeSpace, growFactors)
 1  if freeSpace ≤ 0 then return a list of zeros with length |growFactors|
 2  total ← 0
 3  for each factor f in growFactors do
 4      // invariant: total equals the sum of the non-negative grow factors visited so far
 5      if f < 0 then raise RangeError
 6      total ← total + f
 7  if total = 0 then return a list of zeros with length |growFactors|
 8  shares ← empty list
 9  for each factor f in growFactors do
10      // invariant: each appended share equals freeSpace * f / total, so the sum of appended shares equals freeSpace once all factors are visited
11      append freeSpace * f / total to shares
12  return shares
```

**Invariants:** The first loop preserves the non-negative factor sum; the second loop preserves that each share is proportional to its grow factor and that the running sum is `freeSpace * (sum of visited factors) / total`, so the final shares sum to `freeSpace`.

**Complexity:** O(n) time and O(n) output space for n flex items.

**Optimizations:** Precomputing the factor sum once avoids repeated summation per item, and the zero-sum guard prevents division by zero in a single branch; the trade-off is that min/max clamping and shrink weighting remain separate passes in the layout engine.

The runnable implementation lives in [`../examples/lib/06-flex-distribute.ts`](../examples/lib/06-flex-distribute.ts) (`distributeFlexGrow`, `distributeFlexShrink`) and is exercised by the kernel tests in `../examples/`.

## Algorithm: Flex shrink distribution

<!-- algorithm: FLEX_SHRINK lib=../examples/lib/06-flex-distribute.ts#distributeFlexShrink -->

```text
FLEX_SHRINK(items, overflow)
 1  if overflow ≤ 0 then return a list of zeros with length |items|
 2  scaledTotal ← 0
 3  for each item in items do
 4      // invariant: scaledTotal equals the sum of shrink × basis weights visited so far
 5      if item.shrink < 0 or item.basis < 0 then raise RangeError
 6      weight ← item.shrink × item.basis
 7      scaledTotal ← scaledTotal + weight
 8  if scaledTotal = 0 then return a list of zeros with length |items|
 9  reductions ← empty list
10  for each item in items do
11      // invariant: each reduction is the weighted share capped by the item's room above its minimum
12      share ← overflow × (item.shrink × item.basis) / scaledTotal
13      room ← max(0, item.basis - (item.minimum or 0))
14      append min(share, room) to reductions
15  return reductions
```

**Invariants:** The first loop accumulates the scaled shrink weights; the second preserves that every reduction is proportional to its scaled weight and never exceeds the item's available room above its minimum, so no item collapses below its floor.

**Complexity:** O(n) time and O(n) output space for n flex items.

**Optimizations:** One pass computes the denominator and one pass computes shares, avoiding repeated weight recalculation; clamping at the floor is folded into the share computation, trading a second redistribution pass for a simpler deterministic result.

The runnable implementation lives in [`../examples/lib/06-flex-distribute.ts`](../examples/lib/06-flex-distribute.ts) (`distributeFlexShrink`) and is exercised by the kernel tests in `../examples/`.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Subgrid inherits the parent's row tracks and gap, not an independent row rhythm**

- **Naive assumption / failure mode:** A card with `grid-template-rows: subgrid` is assumed to keep its own internal row spacing and size rows to its own content.
- **Mechanism and observable signal:** The nested grid adopts the parent's row tracks across its span and can inherit the parent gap, so an inner header and footer align with sibling cards but the card's own padding rhythm changes unexpectedly; inspecting grid lines shows rows shared with the parent deck.
- **Production practice and trade-off:** Design the parent row template and gap first, then let subgrid cards opt into those tracks; this gives cross-card alignment at the cost of coupling card internals to the deck layout.

**Case 2: flex-shrink collapse is weighted by flex-basis, not by shrink factor alone**

- **Naive assumption / failure mode:** Two items with `flex-shrink: 1` are expected to shrink by equal pixel amounts when the container overflows.
- **Mechanism and observable signal:** The scaled shrink ratio multiplies each shrink factor by its basis, so a `400px` item loses twice as many pixels as a `200px` item under equal shrink factors; the wide item collapses faster than expected and sidebars or labels truncate unevenly.
- **Production practice and trade-off:** Set explicit `flex-basis` and `min-width` on items that must hold a floor, or use `flex: 0` for fixed rails; explicit floors preserve important labels but let other items absorb the entire overflow.

**Case 3: Grid-lanes masonry is progressive enhancement, not a universal fallback**

- **Naive assumption / failure mode:** Shipping `display: grid-lanes` as the only layout for a gallery is assumed to degrade gracefully on engines that do not support it.
- **Mechanism and observable signal:** Engines without grid-lanes ignore the declaration and leave the gallery in normal block flow or in the plain Grid fallback, producing tall gaps under shorter cards instead of packed lanes.
- **Production practice and trade-off:** Keep a standard Grid fallback before an `@supports (display: grid-lanes)` block and test both layouts; maintaining two layout paths doubles visual QA coverage.

## Expert and Niche Boundary Cases

- **Flex items default min-width to auto and refuse to shrink below min-content — Trigger:** A flex item with `flex: 1` inside a 300px container next to a 100px fixed column, holding a 400px unbreakable child. **Observable signal:** The buggy item remains at least 400px wide and overflows the container; adding `min-width: 0` lets it shrink to the exact 200px remainder. **Blast radius:** Code blocks, long URLs, and tables inside flex layouts blow out cards and trigger horizontal page scrolling. **Decision/containment rule:** Add `min-width: 0` (or `min-inline-size: 0`) plus overflow handling on every shrinkable flex item whose content can exceed its share. Proof: [`../examples/06-flexbox-and-grid.test.ts`](../examples/06-flexbox-and-grid.test.ts) › `"proves the flexbox min-width: auto overflow trap and its min-width: 0 fix"` — asserts the buggy item is at least 400px wide and the fixed item shrinks to 200px.
- **Subgrid aligns footers across cards with different body heights — Trigger:** Two deck cards using `grid-template-rows: subgrid` where one header/body wraps over multiple lines. **Observable signal:** The two footer elements resolve to the same rounded vertical y-coordinate because both consume the parent's row three track. **Blast radius:** Without subgrid, footers drift to different heights and card call-to-action buttons no longer align, while JSON/JS equal-height workarounds reintroduce resize listeners and INP cost. **Decision/containment rule:** Use subgrid when alignment across sibling cards is a layout contract, and keep card internals simple enough to fit the parent track template. Proof: [`../examples/06-flexbox-and-grid.test.ts`](../examples/06-flexbox-and-grid.test.ts) › `"demonstrates Subgrid alignment across nested card rows"` — asserts the two footer boxes share the same rounded y-coordinate.
- **Equal shrink factors still collapse unequal bases proportionally — Trigger:** Two flex items with bases 400px and 200px and `flex-shrink: 1` in a container overflowing by 300px. **Observable signal:** The 400px item loses 200px and the 200px item loses 100px, not 150px each. **Blast radius:** Navigation rails and content columns with equal shrink factors collapse in unexpected ratios when the viewport narrows. **Decision/containment rule:** Compute or reason with scaled shrink factors (`shrink * basis`), and pin critical rails with a floor or zero shrink. Proof: [`../examples/16-algorithm-kernels.test.ts`](../examples/16-algorithm-kernels.test.ts) › `"distributes flex grow and weighted flex shrink space proportionally"` — asserts grow shares, weighted shrink `[200, 100]`, and minimum clamping.

## Continuity

- **Previous module:** [Module 05: Box Model & Visual Formatting Model](05-box-model-and-visual-formatting-model.md) defines the box tree and formatting contexts that Flexbox and Grid arrange.
- **Next module:** [Module 07: Positioning, Stacking Contexts & Top Layer](07-positioning-stacking-and-top-layer.md) takes laid-out boxes into coordinate positioning and z-axis layering.
- **Study path:** Stop 06 of 15 in the ordered route in [STUDY-PATH.md](../STUDY-PATH.md#ordered-route); mastery ladder row in [Mastery Ladder](../STUDY-PATH.md#mastery-ladder).
- **Cross-track ownership:** [panda-css · Module 04 §4.3: Responsive pattern props](../../../technologies/panda-css/modules/04-patterns-and-layout.md#43-responsive-pattern-props) adds framework pattern APIs for responsive props; this track owns Flexbox and Grid track sizing, subgrid, and grid-lanes mechanics.

## Interview Drill

<details><summary>1. Why does a flex item containing a long unbroken string overflow its flex container even when styled with `flex: 1 1 0px`?</summary>

Under the CSS Flexible Box Layout specification, a flex item's `min-width` defaults to `auto` rather than `0`. For flex items, `min-width: auto` calculates the item's minimum size as its `min-content` size (the width of the longest unbreakable word or element). Even though `flex-shrink: 1` and `flex-basis: 0` allow shrinking, the item cannot shrink below its minimum width. The solution is explicitly overriding the minimum size with `min-width: 0` (or `min-inline-size: 0`).
</details>

<details><summary>2. What is the formal difference between `grid-template-columns: 1fr 1fr` and `grid-template-columns: minmax(0, 1fr) minmax(0, 1fr)`?</summary>

By specification, `1fr` is defined as `minmax(auto, 1fr)`. If a child element in that grid column has an intrinsic `min-content` size greater than the fractional space (such as a wide table or unformatted `<pre>` block), the column will expand to fit the content, breaking the equal distribution of tracks. In contrast, `minmax(0, 1fr)` explicitly sets the minimum track bound to zero, ensuring that neither column can exceed its exact 50% share of available container space regardless of content size.
</details>

<details><summary>3. How does Subgrid differ from a standard nested CSS Grid?</summary>

A standard nested CSS Grid creates a completely independent grid coordinate system whose row and column track sizing has no relationship to the parent grid. In contrast, an element using `grid-template-rows: subgrid` or `grid-template-columns: subgrid` adopts the exact row or column tracks of its parent grid across the tracks it spans. This allows child elements inside separate grid items to align with each other across the entire parent layout (e.g. aligning card footers across cards of varying text lengths).
</details>

<details><summary>4. Why is using CSS `order` or `flex-direction: row-reverse` an accessibility risk, and how does `reading-flow` address it?</summary>

CSS visual reordering properties change the rendered position of elements on the screen without updating the underlying DOM node order. Screen readers, search engines, and keyboard Tab key navigation follow DOM order, resulting in focus jumping erratically across the screen in a sequence that contradicts visual presentation (violating WCAG 1.3.2). The modern `reading-flow` property instructs the browser to traverse the accessibility tree and keyboard focus in the order dictated by computed layout coordinates.
</details>

<details><summary>5. What is the architectural consensus regarding native Masonry layout in CSSWG?</summary>

The CSSWG formally integrated masonry layout into the CSS Grid specification (CSS Grid Level 3) under the display value `display: grid-lanes`. It allows grid containers to define rigid tracks along one axis (such as columns defined with `repeat(auto-fill, minmax(200px, 1fr))`), while the cross axis packs items into whichever lane has the shortest accumulated height, reusing standard Grid placement and alignment primitives without JavaScript.
</details>
