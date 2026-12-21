# Module 12 — Responsive & Accessible CSS

Accessibility (a11y) and responsive design are not afterthoughts or defensive patches applied at the end of a software development cycle; they are foundational architectural constraints baked directly into the CSS specification. Modern web design goes beyond rigid screen-width breakpoints to support diverse human sensory capabilities, assistive devices, and user hardware configurations. This includes managing **Forced Colors Mode (Windows High Contrast)**, eliminating hazardous `outline: none` focus anti-patterns via **`:focus-visible`**, native auto-sizing inputs via **`field-sizing`**, and responsive image resolution switching using **`image-set()`**.

---

## 1. Modern Media Queries & User Preferences

Media Queries Level 4 & 5 replace clunky `min-width` and `max-width` syntax with mathematical range operators, and introduce media features that directly mirror operating system accessibility preferences.

### Range Syntax Comparison

```css
/* LEGACY MEDIA QUERY SYNTAX */
@media (min-width: 600px) and (max-width: 1024px) {
  .container {
    padding: 2rem;
  }
}

/* MODERN RANGE SYNTAX (Baseline Widely Available) */
@media (600px <= width <= 1024px) {
  .container {
    padding: 2rem;
  }
}
```

### System User Preference Queries

- **`prefers-color-scheme`**: Detects OS-level dark/light mode (`light` or `dark`).
- **`prefers-reduced-motion`**: Detects if the user has requested minimal non-essential motion (`reduce` or `no-preference`).
- **`prefers-contrast`**: Detects high-contrast accessibility settings (`more`, `less`, `custom`).
- **`prefers-reduced-transparency`**: Detects if the user prefers opaque UI surfaces over translucent frosted-glass blurs.

```css
/* Adapting frosted glass to user transparency preference */
.modal-overlay {
  background-color: oklch(100% 0 0 / 70%);
  backdrop-filter: blur(12px);
}

@media (prefers-reduced-transparency: reduce) {
  .modal-overlay {
    background-color: #ffffff; /* 100% solid opaque background */
    backdrop-filter: none;
  }
}
```

---

## 2. Forced Colors Mode (High Contrast): Gotchas & Hardening

**Forced Colors Mode** (commonly known as Windows High Contrast Mode) is a hardware-enforced accessibility mode utilized by millions of users with visual impairments. When active (`@media (forced-colors: active)`), the browser enforces a restricted, high-contrast system color palette and overrides author styles.

```mermaid
graph TD
    AuthorStyles["Author CSS Stylesheet"] --> ForcedColorsEngine["Browser Forced Colors Engine"]

    subgraph EngineOverrides["Automatic Overrides in Forced Colors Mode"]
        direction TB
        StripColors["text and background colors OVERRIDDEN by system palette"]
        StripBGImage["background-image STRIPPED completely!"]
        StripShadow["box-shadow and text-shadow STRIPPED completely!"]
        PreserveOutline["outline PRESERVED!"]
        PreserveBorder["border PRESERVED!"]
    end

    ForcedColorsEngine --> EngineOverrides
    EngineOverrides --> HighContrastDisplay["Rendered Accessible Surface"]
```

### The Three Critical Forced Colors Gotchas

1. **The CSS Background Icon Trap**: Icons implemented using CSS `background-image` (e.g. SVG icons set via `background: url(...)`) are **completely stripped and rendered invisible**!
   - _Fix_: Use inline SVGs or `mask-image` with `currentColor`, which inherits the system's `CanvasText` color.
2. **The Box-Shadow Focus Ring Trap**: Custom focus indicators created using `box-shadow: 0 0 0 3px blue` are **completely stripped**, leaving keyboard users with zero visual feedback on interactive elements!
   - _Fix_: Always use CSS `outline` for focus indicators (e.g. `outline: 3px solid transparent`), which is preserved by the engine.
3. **Loss of Semantic Badges**: Colored status pills (e.g. green for "Active", red for "Error") lose their distinct colors.
   - _Fix_: Use explicit system color keywords (`Canvas`, `CanvasText`, `LinkText`, `Highlight`, `ButtonText`) or pair color with icons and text labels.

```css
/* HARDENING AN INTERACTIVE BUTTON FOR FORCED COLORS */
.accessible-button {
  background: var(--brand-color);
  color: white;
  border: 2px solid transparent; /* Transparent border turns into visible contrast border in high contrast! */
}

.accessible-button:focus-visible {
  /* Outline is PRESERVED in Forced Colors Mode! */
  outline: 3px solid CanvasText;
  outline-offset: 2px;
}
```

---

## 3. Focus Indicator Architecture: `:focus` vs. `:focus-visible`

The greatest accessibility regression in web history was the careless reset `outline: none;` applied to remove the default browser blue halo on mouse clicks. Removing focus rings completely disables keyboard navigation for sighted users.

### The `:focus-visible` Solution

The `:focus-visible` pseudo-class (Baseline Widely Available) matches an element only when the browser heuristic detects that an intentional keyboard or assistive input is driving focus:

- Clicking a button with a mouse or tap does **not** trigger `:focus-visible`.
- Tabbing to that same button with a keyboard **does** trigger `:focus-visible`.

```css
/* THE ANTI-PATTERN: NEVER DO THIS */
button:focus {
  outline: none; /* Destroys keyboard accessibility! */
}

/* THE PRODUCTION STANDARD: Seamless mouse, clear keyboard indicator */
button:focus {
  outline: none; /* Safe to suppress for mouse clicks ONLY because :focus-visible follows: */
}

button:focus-visible {
  outline: 3px solid oklch(0.65 0.25 250);
  outline-offset: 2px;
  border-radius: 4px;
}
```

---

## 4. Responsive Images & Typographic Controls

### The `image-set()` Function

CSS Images Module Level 4 standardizes `image-set()` (Baseline Widely Available since March 2026), providing resolution switching directly in CSS without JavaScript:

```css
.hero-banner {
  /* Automatically fetches standard image for 1x screens, high-res for Retina/OLED */
  background-image: image-set(
    url('/img/banner.avif') type('image/avif') 1x,
    url('/img/banner@2x.avif') type('image/avif') 2x,
    url('/img/banner.webp') type('image/webp') 1x,
    url('/img/banner@2x.webp') type('image/webp') 2x
  );
}
```

### Auto-Sizing Form Inputs: `field-sizing: content`

Historically, creating an auto-expanding `<textarea>` or `<input>` that grows as the user types required messy JavaScript measuring scroll height on every keystroke.

CSS Basic User Interface Module Level 4 introduces **`field-sizing: content`** (Baseline Newly Available since June 2026):

```css
/* The textarea expands vertically and horizontally to fit user text natively! */
textarea.auto-expanding {
  field-sizing: content;
  min-block-size: 3lh; /* Minimum height of 3 lines */
  max-block-size: 15lh; /* Maximum height before scrolling occurs */
}

input.auto-width {
  field-sizing: content;
  min-inline-size: 10ch; /* Sized to fit text content without trailing whitespace */
}
```

```mermaid
flowchart LR
    UserInput["User Types Long Text into <textarea>"] --> EngineCalc["Browser evaluates field-sizing: content"]
    EngineCalc --> AutoResize["Automatically expands block-size to fit text runs<br/>(Zero JavaScript, Zero Layout Thrashing)"]
```

---

## 5. Then vs. Now: Responsive & Accessible CSS

| Dimension | Legacy Web Era (2010–2020) | Modern CSS Platform (2024–2026+) |
| :-- | :-- | :-- |
| **Media Queries** | Verbose `@media (min-width: 600px) and (max-width: 900px)` | Clean range syntax `@media (600px <= width <= 900px)` |
| **Focus Rings** | Dangerous `outline: none` removed rings for all users | Native `:focus-visible` shows focus rings exclusively for keyboard users |
| **High Contrast** | Ignored; custom designs completely broke in Windows High Contrast Mode | Proactive hardening via system colors and transparent border placeholders |
| **Auto-Expanding Inputs** | Fragile JavaScript event handlers measuring `scrollHeight` on `input` | Pure CSS native `field-sizing: content` |
| **Form Accent Colors** | Re-implementing checkboxes and radio buttons with custom styled SVG divs | Native `accent-color: oklch(...)` styles native browser controls |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Forced Colors strips background-image icons and leaves buttons blank**

- **Naive assumption / failure mode:** SVG icons implemented as `background-image` on controls are assumed to remain visible when users enable Windows High Contrast Mode.
- **Mechanism and observable signal:** Forced Colors removes author background images and shadows; the control renders as text or an empty rectangle unless an outline or border carries meaning, and the icon disappears in the accessibility capture.
- **Production practice and trade-off:** Use inline SVG or `mask-image` with `currentColor` so icons inherit system colors, and keep a text label or border affordance; inline SVG increases markup and styling surface.

**Case 2: field-sizing: content grows a textarea without bounds and pushes actions off-screen**

- **Naive assumption / failure mode:** Enabling `field-sizing: content` on a message composer is assumed to expand safely as the user types.
- **Mechanism and observable signal:** The textarea grows to fit every typed line with no ceiling, so the send button moves below the viewport and the page gains scroll; typing a long note makes the primary action unreachable without scrolling.
- **Production practice and trade-off:** Pair `field-sizing: content` with `min-block-size` and `max-block-size` using `lh` units so scrolling starts inside the control at a sensible height; bounding the field keeps actions visible but adds an internal scroll region.

**Case 3: Range media queries and transparency preferences need explicit fallbacks**

- **Naive assumption / failure mode:** A frosted-glass overlay with `backdrop-filter` is assumed to be accessible once `prefers-reduced-transparency: reduce` is mentioned in documentation.
- **Mechanism and observable signal:** Engines or user settings that do not match the reduced-transparency condition keep the translucent blur, and text contrast drops over busy page content; the same risk applies when range syntax is mistranslated to legacy min/max pairs.
- **Production practice and trade-off:** Start from an opaque or high-contrast base fallback, layer enhancement behind media queries, and test both the reduced and no-preference paths; an opaque base sacrifices some visual polish for predictable contrast.

## Expert and Niche Boundary Cases

- **:focus-visible shows the focus ring for keyboard navigation but not mouse clicks — Trigger:** Clicking a button with a pointer and then tabbing to the next button in Chromium. **Observable signal:** The clicked button's outline is not the focus-visible blue, while the tabbed button's outline color becomes `rgb(0, 0, 255)`. **Blast radius:** Removing outlines to hide mouse rings eliminates keyboard indicators unless `:focus-visible` supplies the replacement. **Decision/containment rule:** Keep a visible `:focus-visible` outline on every interactive control and never rely on `:focus` suppression alone. Proof: [`../examples/12-responsive-and-accessibility.test.ts`](../examples/12-responsive-and-accessibility.test.ts) › `"demonstrates :focus-visible matching keyboard navigation"` — asserts mouse click does not produce the blue outline and Tab navigation does.
- **field-sizing: content expands a textarea as typed lines are added — Trigger:** A `textarea` with `field-sizing: content` filled with five lines of text. **Observable signal:** Its bounding-box height grows relative to the empty initial height, without scripted height changes. **Blast radius:** Unbounded growth breaks sticky composers and fixed dialogs; removing the property returns to fixed UA sizing. **Decision/containment rule:** Use `field-sizing: content` with explicit min/max block sizes and test the long-input state. Proof: [`../examples/12-responsive-and-accessibility.test.ts`](../examples/12-responsive-and-accessibility.test.ts) › `"demonstrates field-sizing: content expanding textarea with typed text"` — asserts the filled textarea is taller than its initial box.
- **Forced Colors removes box-shadow focus rings and background images — Trigger:** Emulating `forced-colors: active` on a button whose focus indicator is only `box-shadow` or whose icon is `background-image`. **Observable signal:** The focus ring and icon vanish while the outline and border remain; the user loses both affordance and state. **Blast radius:** Keyboard and low-vision users cannot locate focus or recognize icon-only controls in high-contrast mode. **Decision/containment rule:** Always use an `outline` focus indicator with a transparent border placeholder and inline or mask icons that follow system colors. Proof: non-executable — the suite does not emulate `forced-colors: active` or inspect stripped paint properties; see [§2](#2-forced-colors-mode-high-contrast-gotchas--hardening).

## Continuity

- **Previous module:** [Module 11: Motion: Transitions, Animations & View Transitions](11-motion-transitions-animations-and-view-transitions.md) supplies the motion layer that this module constrains for reduced-motion and high-contrast users.
- **Next module:** [Module 13: Rendering Pipeline & Performance](13-rendering-pipeline-and-performance.md) turns the interactive states and media queries here into pipeline work that must stay off the main thread.
- **Study path:** Stop 12 of 15 in the ordered route in [STUDY-PATH.md](../STUDY-PATH.md#ordered-route); mastery ladder row in [Mastery Ladder](../STUDY-PATH.md#mastery-ladder).
- **Cross-track ownership:** pending owning-module gap (see .agents/OWNERSHIP.md) — assistive-technology and forced-colors platform behavior have no separate owning module; this track owns CSS media features, focus architecture, and high-contrast hardening.

## Interview Drill

<details><summary>1. Why is replacing `outline` with `box-shadow` for focus rings considered a critical accessibility defect in Windows High Contrast Mode?</summary>

In Windows High Contrast Mode (Forced Colors Mode), the operating system strips all CSS `box-shadow` and `text-shadow` declarations from the page to ensure clarity and high-contrast rendering. If an author removes `outline` and relies exclusively on `box-shadow` for focus rings, keyboard users in Forced Colors Mode receive zero visual indicator when tabbing through links and inputs. Authors should always use CSS `outline` (or `outline: 2px solid transparent` paired with a high-contrast fallback) for focus indicators, as outlines are explicitly preserved by the engine.
</details>

<details><summary>2. What is the operational distinction between `:focus` and `:focus-visible`?</summary>

`:focus` fires whenever an element receives focus through any mechanism, including mouse clicks, touch gestures, and keyboard navigation. This often results in unwanted focus halos when mouse users click on buttons. `:focus-visible` matches only when the browser's heuristic determines that visual focus is helpful—primarily when the user navigates using a keyboard (e.g. Tab key) or assistive input device, providing accessible navigation for keyboard users while maintaining clean visuals for pointer users.
</details>

<details><summary>3. How does `field-sizing: content` eliminate legacy JavaScript input-resizing scripts?</summary>

By default, `<input>` and `<textarea>` elements have fixed, UA-defined dimensions. In legacy CSS, expanding a textarea dynamically as a user typed required JavaScript listening to the `input` event, querying `scrollHeight`, and setting inline pixel heights. `field-sizing: content` instructs the browser's layout engine to treat the form control's contents as intrinsic sizing constraints, allowing the input or textarea to automatically expand and shrink in both inline and block directions to fit the user's typed text natively.
</details>

<details><summary>4. In responsive design, why is using `min-width: 0` on flex items a prerequisite for responsive text truncation?</summary>

Flex items have an implicit default of `min-width: auto`, which clamps their minimum size to their `min-content` width. If a flex item contains a long text element styled with `text-overflow: ellipsis; white-space: nowrap; overflow: hidden;`, the flex item refuses to shrink below the natural width of the text string, causing the flex item to overflow its parent rather than truncating. Setting `min-width: 0` removes the `min-content` restriction, allowing the flex item to shrink to fit the container and triggering text truncation.
</details>

<details><summary>5. What does the `image-set()` function achieve, and how does it optimize bandwidth across different device screens?</summary>

`image-set()` allows authors to define a list of alternative image sources directly within CSS background properties, annotated with display pixel densities (e.g. `1x`, `2x`) and format mime-types (e.g. `image/avif`, `image/webp`). The browser inspects the user's hardware device pixel ratio (DPR) and network conditions, and fetches only the single most appropriate image file, preventing high-density devices from showing blurry images while sparing standard devices from downloading oversized 4K image assets.
</details>
