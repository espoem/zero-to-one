# Module 15: UI Engineering Vocabulary — Design Systems, Color, Typography, Layout, Components, Motion, Data Display and Accessibility

Interface quality is usually lost in the gap between a design decision and its implementation: a token gets hard-coded, a focus state is forgotten, a dialog traps the wrong element, or a chart lies by truncating its axis. This module is the shared lexicon for that gap. It names each concept, gives the mechanism behind it, and states the failure it prevents; Modules [01](01-css-platform-specs-baseline-and-tooling.md)–[14](14-css-architecture-and-design-tokens.md) teach the CSS mechanics, and the glossary carries the bilingual definitions.

> [!NOTE]
> **Cross-Track Knowledge Ownership.** CSS engine mechanics, cascade and layout algorithms stay in this track's earlier modules. Platform design-system architecture and product vocabulary are cross-linked from [`architecture/system-design` Module 30](../../../architecture/system-design/modules/30-design-vocabulary-ii-product-interface-ux.md); component security (DOM XSS, Trusted Types) from [`architecture/security-identity` Module 15](../../../architecture/security-identity/modules/15-security-vocabulary-primitives.md). This module owns the UI-engineering term and its implementation consequence.

---

## 1. Design-System Principles

| Term | Treatment |
| :-- | :-- |
| **Visual Hierarchy** | Ordering elements by importance using size, weight, color, contrast and position, so the eye lands on the primary action before the secondary ones. Hierarchy that relies on color alone disappears in forced-colors and grayscale. |
| **Optical Alignment** | Adjusting geometry so shapes look aligned even when their bounding boxes are not (round caps and glyphs overshoot). Mathematical centering is not perceptual centering. |
| **8-Point Spatial Grid** | Constraining spacing to an 8 px base (with 4 px half-steps for dense UI), so gaps stay consistent and scale across densities. Arbitrary 13 px margins are how a design system decays. |
| **Loose Coupling** | Components depend on stable contracts (props, slots, tokens) rather than each other's internals, so one component can change without cascading edits. Tight coupling is the reason a button change breaks a checkout page. |
| **Modular Type Scale** | Deriving font sizes from a base and a ratio (or a fluid formula) instead of ad-hoc values, keeping the hierarchy proportional across viewports. |
| **Contrast Ratio** | The WCAG relative-luminance ratio $(L_1 + 0.05)/(L_2 + 0.05)$ between foreground and background; 4.5:1 for normal text, 3:1 for large text and non-text UI. It is a minimum, not a target: low-contrast "elegant" gray is the most common accessibility failure. |
| **Elevation Hierarchy** | Using shadow, surface tint and z-order to communicate which layers float above which. Elevation must be consistent: two elements at the same level with different shadows confuse the mental model. |
| **State Completeness** | Every interactive component defines default, hover, focus, active, disabled, loading, error, empty and selected states, in both light and dark themes. Missing states are found by users, usually in production. |
| **Optimistic UI** | Applying the expected result immediately and reconciling with the server response, rolling back on failure. It needs a reliable rollback path and an error surface, or it lies silently. |
| **Skeleton Screen** | A low-fidelity placeholder preserving the final layout's geometry while data loads, reducing perceived latency and layout shift. A skeleton with the wrong shape is worse than a spinner: it promises a layout that then jumps. |
| **Intrinsic Sizing** | Letting content determine size with `min-content`, `max-content`, `fit-content()` and `auto` grid tracks, instead of hard-coded widths. It is the difference between a layout that adapts and one that clips in another language. |
| **Micro-Interaction** | A small, purposeful response (button press, copy confirmation, validation tick) that gives feedback for an action. Gratuitous animation is not a micro-interaction; feedback is. |
| **Focus Visibility** | A focus indicator that is always perceivable against every background, never `outline: none` without a replacement. Keyboard users navigate by it, and `:focus-visible` should not be used to hide it from everyone. |
| **Touch Target Size (Fitts's Law)** | Pointer targets at least 24×24 CSS px (WCAG 2.2 minimum; 44×44 recommended for touch), because acquisition time depends on distance and target width. Visually small icons can have larger hit areas. |
| **Density Modes** | Explicit comfortable and compact variants backed by the same tokens, for touch versus data-dense desktop workflows. Density must not be achieved by shrinking hit targets below the minimum. |
| **Encapsulation** | Keeping a component's styles and structure private via Shadow DOM, cascade layers, scoping or naming conventions, so external CSS cannot accidentally break it and internals cannot leak out. |
| **Deprecation Lifecycle** | Announcing, documenting, providing codemods and telemetry for a token or component, then removing it after a migration window. Silent removal breaks downstream teams; endless deprecation warnings train people to ignore them. |
| **Tail Latency (P99)** | The 99th-percentile response time: the slow requests users remember, unlike the mean. Rendering and interaction budgets must be set on percentiles, because the average hides janky frames. |
| **Work Stealing** | A scheduling strategy where idle workers pull tasks from busy workers' queues, keeping cores utilized and reducing tail latency. In UI it applies to off-main-thread rendering, layout and data processing; a single main thread cannot steal work. |

---

## 2. Color and Theming

| Term | Treatment |
| :-- | :-- |
| **Perceptually Uniform Color Spaces (OKLCH)** | Interpolating and generating colors in a space where equal numeric steps look equal (OKLCH: lightness, chroma, hue). In sRGB, a "10% lighter" step is not perceptually uniform and palettes get muddy. |
| **APCA (Perceptual Contrast Algorithm)** | An independent perceptual contrast model based on polarity-aware lightness differences rather than WCAG 2's luminance ratio. It predicts perceived contrast better for dark mode and thin text, but its numeric thresholds differ from WCAG 2 AA, so migration means re-measuring every pair. |
| **Semantic vs. Primitive Token Tiers** | Primitives hold raw values (`blue-600`), semantics describe intent (`color-action-bg`), components consume semantics. Skipping the semantic tier hard-codes decisions into components and makes theming a search-and-replace. |
| **Component-Scoped Tokens** | Per-component variables (`--button-bg`) that map to semantic tokens, giving a component a stable customization surface without exposing globals. Too many scopes, and no one knows which token actually wins. |
| **60-30-10 Color Proportion Rule** | Roughly 60% dominant surface, 30% secondary, 10% accent, producing balance without a colorimeter. It is a heuristic, not a law: data-heavy screens and brand moments justify other ratios. |
| **Chromatic Neutrals (Neutral Tinting)** | Adding a small hue to grays (warm, cool, brand-tinted) so surfaces feel intentional rather than dead. Tints must stay low-chroma or text contrast collapses. |
| **Dark-Mode Desaturation** | Reducing saturation and adjusting lightness for accents on dark surfaces, because the same saturated color that looks right on white vibrates and glows on black. |
| **Color-Independent Status Encoding** | Pairing color with icon, label, shape or pattern for success, warning and error. Red/green alone fails color-blind users and monochrome displays. |
| **Forced-Colors Mode Support** | Respecting `forced-colors: active` and system colors so Windows High Contrast users see boundaries, focus and disabled states. Custom backgrounds often disappear entirely in this mode. |
| **Simultaneous Contrast Compensation** | Adjusting a color by its surround: the same gray looks lighter on black than on white, so tokens may need context-specific values to appear equal. |
| **Alpha Compositing vs. Solid Mixing** | Transparent colors composite against whatever is behind them (unpredictable on varied surfaces), while solid mixes resolve to one known value. Use alpha for overlays, solid for text and critical surfaces. |
| **Multi-Layered Shadows** | Composing several low-opacity shadows (ambient, key, contact) to approximate real light falloff instead of one hard blur. A single large shadow reads as a sticker. |
| **Tinted Shadows** | Using a hue derived from the surface or brand instead of pure black, avoiding the dirty gray halo shadows get on colored backgrounds. |
| **Backdrop Blur Discipline** | Using `backdrop-filter` sparingly and with a fallback: it is expensive on large areas, unavailable or degraded in some engines, and can make text unreadable over busy content. |
| **Specular Top-Edge Highlights** | A subtle inner highlight on the top edge of a raised surface to imply a light source. It must follow one consistent light direction across the system. |
| **Dual-Ring Focus Halos** | A focus indicator made of two rings (an `outline` plus a `box-shadow`, or a gap plus ring) so it stays visible on any background. One ring must survive alone: `box-shadow` is stripped in forced-colors mode, so the `outline` ring is the load-bearing one. |
| **Brand Accent Guardrails** | Rules limiting where the brand color may appear (primary action, active state, key data) so it keeps meaning instead of becoming decoration. |
| **Dark-Mode Media Dimming** | Slightly reducing brightness or adding a scrim to images and media in dark mode, because full-brightness media glares against a dark surface. |

---

## 3. Typography

| Term | Treatment |
| :-- | :-- |
| **Optimal Measure (Line Length)** | Roughly 45–75 characters per line for body text (a common target is 66), balancing reading rhythm against line-tracking cost. Full-width prose on a wide monitor is unreadable. |
| **Optical Size Axis (opsz)** | A variable-font axis that adjusts stroke contrast, spacing and x-height for the rendered size, so captions and headlines both stay legible. Ignoring it makes small text too thin or headlines too clunky. |
| **Variable Fonts** | One font file exposing continuous design axes (weight, width, optical size, slant). Prefer the high-level properties `font-weight`, `font-stretch` and `font-optical-sizing`, keeping `font-variation-settings` for custom axes; registered custom properties help animate an axis, they do not select one. They collapse many static files into one request at the cost of a larger file and the need to test every axis range you expose. |
| **Tabular Numerals (tnum)** | Fixed-advance digits for tables, timers and aligned values, preventing the horizontal jitter proportional figures cause when numbers update. Use `font-variant-numeric: tabular-nums` only where alignment matters. |
| **Lining vs. Oldstyle Figures** | Lining figures match cap height (best for UI and tables); oldstyle figures have descenders and ascenders (best for running prose). Mixing them in one row looks broken. |
| **Baseline Grid Alignment** | Snapping text and components to a shared vertical rhythm so paragraphs across columns line up. It is easiest with consistent line-height multiples and breaks with ad-hoc margins. |
| **Cap-Height Trim (text-box-trim)** | Removing the font's internal leading above caps and below the baseline so vertical centering is optical, not accidental. Without it, every icon-text pair is misaligned by a few pixels. |
| **Font Fallback Metric Overrides** | Setting `size-adjust`, `ascent-override`, `descent-override` and `line-gap-override` on fallback fonts so swapping in a webfont does not shift layout. It is one of the cheapest layout-stability fixes available. |
| **x-Height Legibility** | The height of lowercase letters relative to the em: larger x-height reads better at small sizes but can crowd counters; it is a key criterion for UI typefaces. |
| **Open Apertures & Counterforms** | Open shapes (`c`, `e`, `a`) and generous counters stay legible at small sizes and low resolution; closed apertures blur together. |
| **Hanging Punctuation** | Letting quotes, brackets, stops and commas hang into the margin so the text edge looks straight; bullets are a list-positioning concern, not `hanging-punctuation`. Support is limited, so it is often manual. |
| **Widow & Orphan Control** | In fragmentation, `orphans` is the minimum number of lines left before a break and `widows` the minimum carried after it; a single last word is a runt. Use the `orphans` and `widows` properties plus `text-wrap: balance` or `pretty`, or edit the copy. `text-wrap` does not control column breaks; the fragmentation properties do. |
| **Typographic Rhythm & Vertical Cadence** | Consistent spacing between headings, paragraphs, lists and sections, derived from the scale rather than from each author's mood. Rhythm is what makes a page feel calm. |
| **Monospace Calibration for Code & IDs** | Choosing a mono face with distinct `0/O`, `1/l/I` and `rn/m` glyphs for code, hashes and identifiers, and sizing it so code aligns with prose. |
| **Diacritic & Multilingual Headroom** | Reserving vertical and horizontal space for accents, tall glyphs and longer translations (Czech, German, Vietnamese), tested with real strings rather than English placeholders. |
| **Fluid Typography (clamp())** | Interpolating a size between a minimum and maximum with `clamp(min, preferred, max)`, so type scales continuously with the viewport without breakpoint cliffs. Include a `rem` component in the middle term (e.g. `clamp(1rem, 0.9rem + 0.5vw, 1.25rem)`) so text still responds to browser zoom and user font settings, and test both ends. |

---

## 4. Space, Layout and Responsive Design

| Term | Treatment |
| :-- | :-- |
| **Law of Proximity (Inner vs. Outer Spacing)** | Elements closer together are perceived as one group, so the space inside a group must be smaller than the space between groups. Violating it creates false groupings no border can fix. |
| **Active Negative Space** | Treating whitespace as a deliberate element that groups, separates and paces content, not as leftover space to be filled. |
| **Subgrid Alignment** | Using `grid-template-rows: subgrid` or `grid-template-columns: subgrid` so a nested component aligns to the parent's tracks instead of creating its own private grid. It is the fix for cards whose titles do not line up across a row. |
| **Optical & Asymmetric Padding** | Padding adjusted per side so content looks centered (more space below text than above, less on the side with a visual stem). Symmetric padding on asymmetric shapes looks off-center. |
| **Nested Border Radius Harmony** | Inner radius = outer radius − gap, so concentric corners stay visually parallel. Equal inner and outer radii look wrong immediately. |
| **Continuous Curvature (Squircle)** | Corners with a superellipse-like curve instead of a circular arc, avoiding the "pinched" transition on large radii. Implemented with `corner-shape` where available or masks/`clip-path` otherwise. |
| **Aspect-Ratio Reservation** | Declaring `aspect-ratio` or width/height on media and embeds to reserve space before load, eliminating layout shift. It is the cheapest CLS fix that exists. |
| **Safe Area Insets** | Respecting notches, rounded corners and home indicators with `env(safe-area-inset-*)` and `viewport-fit=cover`, so controls are not clipped on devices. |
| **Scroll-Margin Clearance** | `scroll-margin-top` on anchor targets so a sticky header does not cover the heading you just scrolled to. It is the difference between a working table of contents and a broken one. |
| **Scrollbar Gutter Stability** | Reserving the scrollbar's width (`scrollbar-gutter: stable`) so content does not shift horizontally when a page grows tall enough to scroll. |
| **Overscroll Containment** | `overscroll-behavior` to stop scroll chaining from a modal or nested pane to the page behind it, preventing the "scrolled the background" bug. |
| **Sticky Header & Frozen Column Mechanics** | `position: sticky` with correct offsets and stacking contexts, or table-level frozen columns, so headers stay visible without overlapping content or trapping focus order. |
| **Z-Index Layering Scale** | A documented, limited set of z-index tokens (base, dropdown, sticky, modal, toast, tooltip) instead of arbitrary `9999`. Unmanaged z-index is how tooltips end up under modals. |
| **Full-Bleed Breakouts** | Escaping a constrained content column to the viewport edge (grid-column trick or negative margins) for images and bands while keeping text aligned to the measure. |
| **Fluid Gutters & Column Reflow** | Gutters and column counts that respond continuously (`clamp()`, `auto-fit`, `minmax()`) rather than jumping at breakpoints, reducing awkward in-between widths. |
| **Content-Driven Breakpoints** | Choosing breakpoints where the layout actually breaks (container queries, text wrapping) instead of device-width guesses. The component should respond to its container, not to a phone name. |
| **Logical CSS Properties** | Using `margin-inline`, `padding-block`, `border-start-start-radius` instead of physical sides, so layouts mirror correctly for RTL and vertical writing modes. Physical properties are a latent internationalization bug. |

---

## 5. Components and Interaction States

| Term | Treatment |
| :-- | :-- |
| **Complete Interactive State Matrix** | Enumerating hover, focus, active, disabled, loading, error, selected and pressed for every control in every theme. The matrix is a test plan, not a design exercise. |
| **Disabled vs. Read-Only Semantics** | Disabled controls leave the tab order but stay in the accessibility tree, and their values are not submitted. Read-only controls stay focusable and copyable and their values are submitted; `readonly` does not apply to checkboxes, radios or selects. Prefer read-only or `aria-disabled` when the value still matters. |
| **Destructive Action Differentiation** | Visual and interaction separation of irreversible actions (delete, revoke), with confirmation or undo, so a destructive button is never adjacent to a primary one with the same weight. |
| **Button Visual Hierarchy** | Primary, secondary, tertiary and destructive styles with one primary action per region. Two primary buttons in one dialog means no primary action. |
| **Loading-Button Geometry Lock** | Keeping the button's width and height fixed while showing a spinner and guarding the handler, preventing layout shift and accidental double submission. Prefer `aria-disabled` plus a guard and a status announcement over `disabled`, which drops keyboard focus; the server must still enforce idempotency. |
| **Reward Early, Punish Late Validation** | Validating as the user types when it helps (format hints, strength meters) but showing errors on blur or submit, so the form does not scold mid-typing. |
| **Permissive Input Parsing & Formatting** | Accepting flexible input (spaces, dashes, country codes) and normalizing it, instead of rejecting valid user formats with a rigid regex. |
| **Persistent Top Labels over Floating Placeholders** | Labels that remain visible after input, unlike placeholder-as-label, which vanishes on typing and forces users to remember the field. Placeholders are hints, not labels. |
| **Segmented Control vs. Tabs vs. Radios** | Segmented control for compact view modes, tabs for switching panels, radios for form values. Using tabs for a form value breaks form semantics and keyboard expectations. |
| **Toggle Switch vs. Checkbox Semantics** | Switches apply immediately and represent on/off settings; checkboxes are selections submitted later. A switch inside a form that needs a save button is a lie. |
| **Combobox & Typeahead Filtering** | An input with a filtered listbox, full keyboard support (`Arrow`, `Enter`, `Escape`, `Home/End`) and `aria-activedescendant` semantics. Filtering must match what users type, including diacritics and substrings. |
| **Bottom Sheet** | A panel that slides up from the lower edge, within reach of the thumb. A modal sheet is a `<dialog>` opened with `showModal()` and placed with `inset: auto 0 0; margin: 0`, because a dialog is centred by default. Dragging must not be the only way to close it: add a button and support `Escape`. |
| **Tab Bar (Bottom Navigation)** | Three to five main destinations, fixed at the lower edge. On the web these are links in a `<nav>` with `aria-current="page"`, not ARIA tabs. Use `padding-bottom: env(safe-area-inset-bottom)` with `viewport-fit=cover` in the viewport meta tag, so the system bar does not cover them. |
| **Pull to Refresh** | Pulling a list down at its top loads new content. Mobile browsers already reload the page with this gesture; `overscroll-behavior-y: contain` on the root scroller stops that when the application has its own. Offer a refresh button too, because keyboard users cannot pull. |
| **Floating Action Button & Speed Dial** | One round button for the main action; a speed dial opens a few related actions from it. Build the dial as a named button with `aria-expanded`, hide the closed actions with `hidden`, and keep the button from covering the last row of a list. |
| **Modal Dialog vs. Non-Modal Drawer** | Modal blocks interaction and traps focus for decisions; non-modal drawers allow context work and must not steal focus. Choosing modal for everything is how apps become click traps. |
| **Collision-Aware Popover Positioning** | Flipping and shifting a popover within the viewport (the `@floating-ui` problem), so menus do not render off-screen or under the anchor. |
| **Hover-Intent & Safe-Triangle Menus** | Delaying open/close and keeping a triangular path to the submenu so diagonal pointer travel does not close the menu. Without it, submenus are unusable for anyone but slow mice. |
| **Feedback Surface Taxonomy** | Choosing inline, toast, banner, dialog or empty state by urgency, persistence and scope. Everything as a toast means nothing is acknowledged; everything as a dialog means nothing gets done. |
| **Command Palette (Cmd+K) Interface** | A keyboard-first searchable action surface with fuzzy matching, recent items, grouping and visible shortcuts. It is an accelerator, not a replacement for visible navigation. |
| **Master-Detail Split View** | A list and its detail pane sharing selection state, with responsive collapse to one pane on narrow screens and preserved selection on back. Losing scroll position on return is the classic failure. |
| **Keyboard Accelerator Discovery** | Surfacing shortcuts where they apply (menus, tooltips, palette) and keeping them consistent across platforms (`Ctrl` vs. `Cmd`). Hidden shortcuts are only usable by their authors. |
| **Smart Truncation & Full-Value Reveal** | Truncating middle-out for IDs and paths (preserving both ends) with a tooltip, copy action or expand affordance. A hash prefix distinguishes as well as its suffix (short Git SHAs), so choose the split based on where values differ. |
| **Windowed / Virtualized Rendering** | Rendering only visible rows plus overscan for large lists, keeping DOM size bounded. It breaks naive find-in-page, focus management and variable-height items unless handled explicitly. |

---

## 6. Motion

| Term | Treatment |
| :-- | :-- |
| **Spring Physics vs. Duration Easing** | Springs model mass, stiffness and damping and handle interruption naturally; duration curves are simpler and predictable. Use springs for interactive gestures, durations for simple transitions, and never mix the two idioms in one component. |
| **Asymmetric Enter / Exit Curves** | Entrances decelerate (ease-out), exits accelerate (ease-in) and exits are often shorter, matching how attention moves. Symmetric easing feels sluggish on dismissals. |
| **Shared-Element View Transitions** | Animating an element from one route or state into another via `view-transition-name` and the View Transitions API, preserving spatial continuity. Names must be unique per visible element or the transition breaks. |
| **Staggered Choreography** | Delaying siblings slightly so a group reads as a sequence, with a cap on total delay so long lists do not crawl. Stagger is seasoning, not the meal. |
| **Interruptible Animations** | Allowing a new user action to retarget an in-flight animation from its current state instead of snapping to the end. CSS transitions do this naturally; long keyframe animations do not. |
| **Compositor-Only Animation Properties** | Animating `transform` and `opacity` so work stays off the main thread; animating layout properties triggers layout and paint every frame. If you must animate layout, use FLIP or View Transitions. |
| **Reduced-Motion Choreography** | Honouring `prefers-reduced-motion` with a meaningful alternative (instant state change, cross-fade) rather than just disabling everything and losing feedback. |

---

## 7. Iconography, Borders and Imagery

| Term | Treatment |
| :-- | :-- |
| **Optical Icon Grid & Keylines** | Designing icons on a grid with keyline shapes (circle, square, rectangle) so differently shaped icons share an apparent size. Geometric equality is not optical equality. |
| **Stroke Weight & Cap Consistency** | Uniform stroke width, cap and join styles across an icon set, adjusted at small sizes where 1.5 px renders unevenly. Mixed weights make a set look assembled from three libraries. |
| **Pixel-Grid Alignment (Crisp Strokes)** | Aligning 1 px borders and strokes to device pixels (or using half-pixel offsets) so lines are crisp instead of blurred across two pixels at fractional DPRs. |
| **Icon + Label Pairing Discipline** | Using icons alone only for universally understood actions, and pairing ambiguous ones with text. An icon without a label is a guess, especially across cultures. |
| **Drag-and-Drop Ghost & Insertion Cues** | A drag preview plus an explicit insertion indicator showing where the item will land. Without it, users drop into ambiguity. |
| **Visual-Tactile Alignment** | Making the visual affordance match the interaction (a raised button presses down, a slider thumb follows the pointer). Mismatch between look and behaviour erodes trust. |
| **Hairline Borders & DPR Scaling** | Borders that stay 1 physical pixel at any device pixel ratio, using `0.5px` or media-query-adjusted values where needed. A "1px" border at 3× is three pixels thick. |
| **Border-to-Whitespace Replacement** | Replacing dividers and card outlines with spacing, grouping or subtle background shifts when the structure is already clear. Borders add visual noise that spacing does not. |
| **Contrast Scrims Over Imagery** | Gradient or solid scrims between text and images to guarantee contrast regardless of the underlying photo. Measuring contrast against the average image is not enough; test the worst region. |
| **Cohesive Visual Voice (Illustrations & States)** | A consistent illustration style, metaphor and tone across empty, error and success states, so the product sounds like one product. Mixed styles read as outsourced fragments. |
| **Spatial Continuity & Directional Mapping** | Motion and layout that preserve the user's sense of where things came from (forward slides left in LTR, back slides right), matching the navigation model. |

### 7.1 Default Looks of Generated Interfaces

No visual element below is wrong by itself; invented numbers are the exception. An interface reads as generated when an element has no reason in the content or the design system and appears together with the others. The list is one designer's opinion, not a standard. Use it as review questions, not as a ban.

| Group | Typical signs | Question that decides | What to do instead |
| :-- | :-- | :-- | :-- |
| Decoration without information | An arrow on every button, dots between words, sparkle icons, pulsing status dots, dithering, blurred glows behind the hero | Does the user lose information or feedback if it is removed? | Remove it, or tie it to a real state: see Micro-Interaction in [§1](#1-design-system-principles) and Brand Accent Guardrails in [§2](#2-color-and-theming) |
| Labels that repeat the heading | Eyebrows (small labels above a heading), pills above the headline, numbered sections | Does the label add a category, status or order that the heading does not give? | Let the heading carry the hierarchy (Visual Hierarchy, [§1](#1-design-system-principles)); number only real sequences |
| One container for everything | Every block in a card, a row of three icon cards, a colored left border | Does the container mark a real group, object or action? | Group with spacing (Law of Proximity, [§4](#4-space-layout-and-responsive-design); Border-to-Whitespace Replacement, [§7](#7-iconography-borders-and-imagery)) |
| Borrowed style | A cream background, one italic word in the headline, a serif chosen because it is in fashion | Can you give a reason from the brand or the content? | Take color and type from the design system ([§2](#2-color-and-theming), [§3](#3-typography)) |
| Motion without a cause | Sections that fade in on scroll | Which user action or state change does the motion explain? | Show the content at once; keep motion for feedback and continuity ([§6](#6-motion)) |
| Empty copy | Invented numbers, two-word sentences, vague adjectives such as "quiet" or "real" | Can the reader check the claim or act on it? | State what the product does, and publish only numbers with a source |

Invented statistics are a problem of truth, not of taste. Remove them even if the rest of the page stays as it is.

---

## 8. Data Display

| Term | Treatment |
| :-- | :-- |
| **Data-Ink Ratio** | Maximizing the proportion of ink that encodes data, removing gridlines, borders and decoration that do not. Tufte's principle is a reviewer's checklist, not a style fad. |
| **Direct Labeling over Legend Hunting** | Labeling series next to the line or bar instead of a distant legend, cutting the color-matching loop. Legends are acceptable when direct labels would collide. |
| **Small Multiples (Trellis Charts)** | Repeating a small chart per category on shared scales, making comparison across groups easy at the cost of per-chart detail. Shared scales are mandatory or the comparison lies. |
| **Sparklines (Word-Sized Graphics)** | Tiny inline trend lines embedded in tables or text, giving shape without axes. They show direction and variation, not precise values. |
| **Zero-Baseline Integrity** | Bar charts must start at zero because length encodes value; line charts may use a non-zero baseline when the variation is the point, and must say so. Truncated bar axes are the most common deceptive chart. |
| **Colorblind-Safe Data Palettes** | Palettes distinguishable under deuteranopia, protanopia and tritanopia (and in grayscale), preferably paired with shape or direct labels. Rainbow scales fail on almost every count. |
| **Responsive Data Table Patterns** | Deciding per table how to collapse on narrow screens: horizontal scroll with sticky first column, prioritized columns, stacked cards or detail drawer. Squeezing all columns is never the answer. |
| **Right-Aligned Numeric Columns** | Right-aligning numbers (with tabular figures) so digits line up by place value, while text stays left-aligned. Misaligned numbers make comparison impossible. |

### 8.1 Chart Selection by Analytical Intent

Choose a chart by the **question the reader is answering**, then check the encoding's precision and honesty. The FT Visual Vocabulary groups chart families by intent — deviation, correlation, ranking, distribution, change over time, part-to-whole, magnitude, spatial, and flow — and Cleveland & McGill's graphical-perception ranking establishes that position along a common scale and length are read more accurately than angle, area, or color intensity. That ranking, not folklore cutoffs, is the invariant: use position/length for precise comparisons, reserve angle/area for approximate part-to-whole messages, and pair color with labels or shape.

| Analytical intent | Preferred chart classes | Avoid when / trade-off |
| :-- | :-- | :-- |
| Magnitude / compare categories | Bar/column (ordered by value), dot plot, lollipop | Truncated baseline; too many tiny categories without grouping or a table |
| Change over time | Line, column, area (use with care), slope for two-point change | Irregular time spacing without markers; dual-axis charts that invite spurious correlation |
| Part-to-whole | Stacked/proportional bar, treemap for hierarchy, pie/donut only for rough share | Many small slices or precise comparison needed — prefer bars; stacked components are hard to compare |
| Distribution | Histogram, box plot, violin, dot strip, cumulative curve | Box plots alone hide multi-modality; histogram bin width changes the apparent shape |
| Relationship | Scatter plot, connected scatter, bubble for a third variable | Assuming correlation implies causation; overplotting without transparency/small multiples |
| Ranking | Ordered bar, slope, dot strip, lollipop | Unsorted bars or decorative 3D; ranked tables when exact values are the point |
| Spatial | Choropleth for rates/ratios, proportional symbols for counts, flow map | Choropleth of raw totals or basemap choices that distort area; small-area suppression issues |
| Flow | Sankey, waterfall, chord, network | Sankey with unreadable crossing ribbons; waterfall where arithmetic signs are ambiguous |

There is **no universal numeric cutoff** such as "at most five pie slices" or "at most fifteen bars"; those are presentation heuristics whose thresholds depend on labels, audience, and medium — state them as heuristics and do not present unsupported fixed numbers as rules. Use direct labels, consistent zero baselines for bars/length encodings, small multiples on shared scales, and the colorblind-safe and responsive-table rules in §8 above.

- Primary references: [Financial Times Visual Vocabulary](https://github.com/Financial-Times/chart-doctor/tree/main/visual-vocabulary) and Cleveland & McGill, "Graphical Perception: Theory, Experimentation, and Application to the Development of Graphical Methods" (_JASA_, 1984).

---

## 9. Accessibility and Resilience

| Term | Treatment |
| :-- | :-- |
| **ARIA Live Regions (polite vs. assertive)** | Announcing dynamic changes to screen readers: `polite` waits for idle, `assertive` interrupts. Overusing assertive is the accessibility equivalent of shouting; the region must exist before the content changes. |
| **Roving Tabindex** | One tab stop for a composite widget (toolbar, tabs, listbox) with arrow keys moving focus among items, so Tab does not step through every item. It is the standard keyboard model for composite widgets. |
| **Focus Trapping & Restoration** | Trapping focus inside a modal while it is open and restoring it to the trigger on close. Losing focus to `<body>` after closing a dialog is a classic keyboard-user failure. |
| **Skip Links & Semantic Landmarks** | Providing a skip-to-content link and proper `header`, `nav`, `main`, `footer`, `aside` landmarks so keyboard and screen-reader users can jump instead of tabbing through the chrome. |
| **200% Text-Zoom & Dynamic Type Resilience** | Layouts that survive 200% text resize (WCAG 1.4.4) and reflow at 320 CSS px, equivalent to 400% zoom from a 1280 px viewport (WCAG 1.4.10), which requires relative units and flexible containers. |
| **Print Stylesheet Craft** | A `@media print` layer that removes navigation, expands links, controls page breaks and uses ink-friendly colors. Printing is still a real workflow (invoices, tickets, receipts). |
| **Progressive Media Placeholders (LQIP / BlurHash)** | Low-quality image placeholders or blur hashes that fill the media box while the real image loads, improving perceived performance without shifting layout. |
| **Zero-CLS Layout Stability** | Reserving space for images, ads, fonts and embeds so nothing jumps after paint; measured by Cumulative Layout Shift. Every late-loading element without reserved space is a user-visible jump. |
| **Visual Regression Testing** | Snapshotting rendered components and diffing screenshots across changes and browsers to catch unintended visual changes. It must be paired with human review, because it flags intentional changes too. |
| **Headless & Slot-Based Component Composition** | Components that own behaviour and accessibility while the consumer owns markup and styling (render props, slots, `asChild`). It prevents the design system from dictating DOM structure, but requires clear contracts for ARIA and keyboard behaviour. |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Fluid clamp() without a rem term ignores browser zoom**

- **Naive assumption / failure mode:** A heading sized with `clamp(1.5rem, 4vw, 3rem)` is assumed to scale accessibly because its endpoints use rem.
- **Mechanism and observable signal:** Between the bounds the middle `4vw` term depends only on viewport width, so increasing browser text zoom or user font size leaves mid-range text unchanged; a 200% text zoom check shows the heading not growing and possibly crowding following content.
- **Production practice and trade-off:** Include a font-relative component in the middle term such as `clamp(1rem, 0.9rem + 0.5vw, 1.25rem)` and test at 200% zoom; adding rem keeps zoom responsive but slightly narrows the fluid range.

**Case 2: Hairline borders rendered at fractional device pixel ratios thicken or blur**

- **Naive assumption / failure mode:** A `1px` border is assumed to be one crisp physical pixel on every display.
- **Mechanism and observable signal:** At a 3x device pixel ratio a CSS pixel maps to three physical pixels, and fractional borders can be snapped across pixel boundaries; hairlines look thick on high-DPI screens and blurry at fractional DPR, breaking the visual weight of dense tables.
- **Production practice and trade-off:** Use `0.5px` or DPR-aware media-query adjustments for true hairlines where supported and verify at common DPRs; thinner borders can disappear or render inconsistently in older engines.

**Case 3: Loading-button resize shifts layout and invites double submission**

- **Naive assumption / failure mode:** Replacing a button label with a spinner during submission is assumed to be harmless because the control remains visible.
- **Mechanism and observable signal:** The spinner is narrower than the label, so the button shrinks, neighboring controls shift, and the "clicked" state moves the hit target; users click again before the request settles. Locking geometry and guarding the handler with `aria-disabled` and a status announcement prevents both the shift and duplicate submits.
- **Production practice and trade-off:** Fix width and height while loading and keep the control focusable with an explicit guard instead of the `disabled` attribute; geometry locking needs a designed minimum width per button size.

## Expert and Niche Boundary Cases

- **The module table term set and glossary must stay in two-way sync — Trigger:** Adding a new UI term to a module table without a glossary row, or adding a glossary row that the module never teaches. **Observable signal:** The vocabulary invariant reports the missing term as a non-empty diff instead of letting the two documents drift silently. **Blast radius:** Designers and engineers querying different documents receive conflicting definitions and miss concepts during reviews. **Decision/containment rule:** Update both files in the same change and run the vocabulary suite before merging. Proof: [`../examples/15-ui-vocabulary-invariants.test.ts`](../examples/15-ui-vocabulary-invariants.test.ts) › `"indexes every term the module teaches"` — asserts every `| **term** |` row in the module is present in the glossary.
- **Glossary rows must be well-formed and unique — Trigger:** Adding a duplicated term or a row missing Czech equivalent, definition, or source column. **Observable signal:** The invariant reports duplicate normalized terms or a malformed row with its line number. **Blast radius:** Broken table rows corrupt glossary parsing and make the bilingual index unreliable for learners. **Decision/containment rule:** Keep every row four columns with a unique term and a citation, and fix reported lines before continuing. Proof: [`../examples/15-ui-vocabulary-invariants.test.ts`](../examples/15-ui-vocabulary-invariants.test.ts) › `"keeps every glossary row a well-formed 4-column table row"`, `"keeps glossary terms unique"` — asserts no row has an empty term, Czech field, definition, or source and no normalized term appears twice.
- **The module interview drill stays bounded with visible answers — Trigger:** Appending more than ten drill questions or removing `<details>` answer blocks from the module. **Observable signal:** The invariant fails when the count of answer disclosures leaves the 5 to 10 range or the drill heading is missing. **Blast radius:** Unbounded drill banks lose parity with the track standard and hide answers from self-test flows. **Decision/containment rule:** Keep five to ten drill entries with collapsible answers and update them in the same change as the module prose. Proof: [`../examples/15-ui-vocabulary-invariants.test.ts`](../examples/15-ui-vocabulary-invariants.test.ts) › `"ends the module with a bounded Interview Drill with answers"` — asserts the drill heading exists and between 5 and 10 `<details>` answers are present.

## Continuity

- **Previous module:** [Module 14: CSS Architecture & Design Tokens](14-css-architecture-and-design-tokens.md) supplies the token, layer, and component architecture that this vocabulary names and constrains.
- **Study path:** Stop 15 of 15 in the ordered route in [STUDY-PATH.md](../STUDY-PATH.md#ordered-route); mastery ladder row in [Mastery Ladder](../STUDY-PATH.md#mastery-ladder).
- **Cross-track ownership:** [system-design · Module 30 §6: Usability Evaluation, Metrics, Accessibility and Ethical UX](../../../architecture/system-design/modules/30-design-vocabulary-ii-product-interface-ux.md#6-usability-evaluation-metrics-accessibility-and-ethical-ux) owns product and UX vocabulary primitives; this track owns the UI-engineering term lexicon and its implementation consequences in CSS.
- **Cross-track ownership:** [security-identity · Module 15 §3: Web, Browser and API Controls](../../../architecture/security-identity/modules/15-security-vocabulary-primitives.md#3-web-browser-and-api-controls) owns browser security controls and DOM XSS vocabulary; this track owns styling, accessibility, and interface-engineering terms only.

## 10. Interview Drill

<details><summary>1. Why is `outline: none` without a replacement an accessibility defect, even if the design "looks cleaner"?</summary>

The outline is the only indication keyboard users have of where they are. Removing it makes every control indistinguishable while tabbing, effectively locking keyboard and switch users out. The correct fix is a designed focus indicator (`:focus-visible` with an offset outline plus a `box-shadow` halo) visible against every background, not removal. In forced-colors mode the shadow disappears, so the outline must be sufficient by itself. If the default ring is ugly, replace it, do not delete it.
</details>

<details><summary>2. What is the difference between a semantic and a component token, and why keep both tiers?</summary>

Semantic tokens describe intent (`color-action-bg`, `space-inline-md`) and can be remapped per theme or brand. Component tokens (`--button-bg`) scope that intent to one component's customization surface. Keeping both lets a theme change one semantic value and have every component update, while still allowing a single component to deviate deliberately. Collapsing the tiers either hard-codes decisions into components or exposes every global to every component.
</details>

<details><summary>3. Explain why bar charts must start at zero but line charts may not.</summary>

A bar's value is encoded by its length, so truncating the axis makes a 5% difference look like 300%. A line encodes change over a continuous dimension by slope, and a non-zero baseline can be legitimate when the variation around a mean is the question, but it must be labeled. The test is whether the visual encoding is length (zero required) or position/slope (baseline may be shifted with disclosure).
</details>

<details><summary>4. A dialog steals focus on mount but does not restore it on close. What do keyboard users experience, and how do you fix it?</summary>

Focus falls back to `<body>`, so the next Tab starts from the top of the page instead of the trigger, and the user loses their place in a long form. Store the trigger element (or a fallback) before opening, trap focus inside the dialog while open, and restore focus to the trigger on close. Also make Escape close the dialog and keep the dialog's own focus order logical.
</details>

<details><summary>5. Why is a skeleton screen with the wrong geometry worse than a spinner?</summary>

A spinner promises "something will appear" without claiming a shape. A skeleton claims the layout, so if the real content has a different height or structure, the page shifts at exactly the moment the user starts reading, combining the cost of a wait with a CLS penalty and a broken promise. Skeletons must mirror the final layout, ideally rendered from the same component geometry.
</details>

<details><summary>6. What breaks when you animate `height` instead of `transform`, and what are the alternatives?</summary>

Animating `height` triggers layout (and often paint and composite) on every frame on the main thread, causing jank, especially on low-end devices. Compositor-only alternatives: animate `transform: scaleY()` with a corrected transform origin (it distorts children) or measure and FLIP. `grid-template-rows: 0fr → 1fr` and `interpolate-size: allow-keywords` with `height: auto` avoid manual measurement but still run layout every frame - simpler to write, not cheaper to render. Verify with the browser's rendering panel which work actually reaches the compositor.
</details>

<details><summary>7. How do `prefers-reduced-motion` and `prefers-contrast` change your design tokens rather than only your CSS?</summary>

They are user-preference signals that should map to token sets or token modes: reduced-motion swaps durations to near-zero and replaces movement with opacity changes, while increased contrast raises border and text contrast tokens and removes low-contrast decoration. Treating them as one-off media queries scattered through components leads to inconsistent behavior; modeling them as theme variants keeps the system coherent and testable.
</details>

<details><summary>8. What is the failure mode of virtualizing a focusable list, and how do you mitigate it?</summary>

Windowed rendering removes off-screen DOM, so focus on a row can be destroyed when it scrolls out, find-in-page cannot reach unrendered content, and screen readers may see a truncated list. Mitigations: keep the focused item rendered beyond the window, use `aria-setsize` and `aria-posinset` for virtual sets, provide a non-virtualized fallback for print and assistive contexts where feasible, and manage scroll anchoring explicitly.
</details>

<details><summary>9. How do you select a chart from the reader's question rather than from a list of chart names?</summary>

Start from the analytical intent — magnitude comparison, trend, part-to-whole, distribution, relationship, ranking, spatial, or flow — then pick an encoding whose precision fits the task. Position on a common scale and length (bar/dot/line) support precise comparison better than angle/area/color intensity (pie, treemap, choropleth intensity), so reserve the latter for approximate patterns and add direct labels. Keep zero baselines for bar lengths, use rates rather than totals on maps, and treat numeric cutoffs ("five slices", "15 bars") as heuristics rather than universal rules (Financial Times Visual Vocabulary; Cleveland & McGill graphical-perception ranking).
</details>
