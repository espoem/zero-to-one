# CSS Platform & Modern Engine Mechanics Bilingual Terminology Glossary

This glossary provides authoritative English ↔ Czech definitions of core CSS platform standards, cascade mechanics, layout algorithms, visual formatting models, color science, and rendering pipeline internals. All definitions and explanations are written in English, pairing canonical W3C/WHATWG English nomenclature with established Czech technical equivalents.

---

## 1. CSS Platform Specs, Baseline & Tooling

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **CSS Snapshot** | **CSS Snapshot (souhrnná specifikace)** | A periodic W3C Working Group document aggregating stable CSS specifications and modules defining the official current state of CSS. | W3C CSS WG Snapshot |
| **Baseline (Web Platform)** | **Baseline (standard webové platformy)** | A cross-browser initiative (W3C, Google, Apple, Mozilla, Microsoft) categorizing web features as "Newly available" or "Widely available" across major browser engines. | WebDX Community Group |
| **Living Standard** | **Živý standard (Living Standard)** | A continuously maintained and updated technical specification without fixed version numbers, standard for WHATWG HTML and DOM. | WHATWG Process |
| **Abstract Syntax Tree (AST)** | **Abstraktní syntaktický strom (AST)** | A tree representation of CSS source code parsing rules, selectors, declarations, and values used by compilers and linters. | CSS Parser Architecture |
| **CSS Bundler / Minifier** | **Slučovač a minifikátor CSS** | A build tool (such as Lightning CSS or PostCSS) that parses CSS, rewrites syntax, inlines `@import`, tree-shakes unused declarations, and minimizes byte size. | Lightning CSS / CSS Specs |
| **Polyfill** | **Polyfill (funkční záplata pro zpětnou kompatibilitu)** | Client-side script code replicating modern platform APIs or behaviors in older browsers lacking native implementation. | Web Engineering Standards |

---

## 2. Syntax, Selectors & Specificity

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Specificity** | **Specificita (váha selektoru)** | A three-component vector `(A, B, C)` calculating selector weight: ID selectors ($A$), class/attribute/pseudo-class selectors ($B$), and type/pseudo-element selectors ($C$). | W3C Selectors Level 4 |
| **Pseudo-class** | **Pseudotřída** | A state or structural selector prefixed by a single colon (`:`) targeting elements based on user interaction, state, or DOM position (e.g., `:hover`, `:checked`, `:nth-child`). | W3C Selectors Level 4 |
| **Pseudo-element** | **Pseudoprvek** | An abstraction prefixed by double colons (`::`) representing a sub-part or generated cosmetic element not directly present in DOM source (e.g., `::before`, `::backdrop`). | W3C Selectors Level 4 |
| **Forgiving Selector List** | **Tolerantní seznam selektorů** | A selector parsing mode used by `:is()` and `:where()` where an invalid or unrecognized selector in the list is dropped rather than invalidating the entire rule. | W3C Selectors Level 4 § 4.2 |
| **Specificity Forgiveness Zero** | **Nulová specificita (:where)** | The behavior of `:where()` pseudo-class which always assigns `(0, 0, 0)` specificity to its entire selector argument regardless of contents. | W3C Selectors Level 4 |
| **Relational Selector (:has)** | **Relační selektor (:has)** | A parent/ancestor/previous-sibling selector pseudo-class evaluating conditions against descendants or adjacent siblings relative to the matched element. | W3C Selectors Level 4 § 3.4 |
| **Structural Pseudo-class** | **Strukturální pseudotřída** | Selectors matching elements based on document tree relationships (e.g., `:nth-child(An+B of selector)`, `:only-child`, `:root`). | W3C Selectors Level 4 |

---

## 3. Cascade, Cascade Layers & Scope

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Cascade Priority Algorithm** | **Algoritmus kaskády (prioritní řazení pravidel)** | The deterministic multi-step process resolving conflicting CSS declarations by origin & importance, context, layers, specificity, scope proximity, and order of appearance. | W3C CSS Cascading & Inheritance Level 5 |
| **Origin & Importance** | **Původ a důležitost (Origins & Importance)** | The highest cascade criteria ordering: Transition, User-Agent `!important`, User `!important`, Author `!important`, Animation, Author normal, User normal, User-Agent normal. | W3C CSS Cascading Level 5 § 6.1 |
| **Cascade Layer (@layer)** | **Kaskádová vrstva (@layer)** | A structured declaration grouping mechanism where unlayered styles defeat layered styles in normal declarations, and layer order inverts for `!important` declarations. | W3C CSS Cascading Level 5 § 6.4 |
| **Scoping Root** | **Kořen oboru platnosti (scoping root)** | The DOM element defining the upper boundary of an `@scope` rule where declarations begin matching. | W3C CSS Scoping Level 1 § 3 |
| **Scoping Limit (Donut Scope)** | **Hranice oboru platnosti (scoping limit / donut scope)** | The DOM selector defining the lower boundary slot where an `@scope` rule ceases to apply to descendants. | W3C CSS Scoping Level 1 § 3.2 |
| **Scope Proximity** | **Blízkost oboru platnosti (scope proximity)** | Cascade tie-breaker preferring declarations originating from the scoping root with the shortest generational DOM tree distance to the target element. | W3C CSS Cascading Level 5 § 6.5 |

---

## 4. Value Processing & Units

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Specified Value** | **Zadaná hodnota (specified value)** | The value of a property resulting from cascade resolution or inherited/default fallback before conversion. | W3C CSS Values and Units Level 4 |
| **Computed Value** | **Vypočtená hodnota (computed value)** | The value resolved during inheritance and initial layout preparation (converting relative lengths like `em` or percentages to absolute pixels where possible without layout). | W3C CSS Values and Units Level 4 |
| **Used Value** | **Použitá hodnota (used value)** | The final absolute value resulting from running full layout algorithms (e.g., percentage widths converted to exact pixels based on container width). | W3C CSS Values and Units Level 4 |
| **Actual Value** | **Skutečná hodnota (actual value)** | The used value adjusted for device hardware constraints such as integer pixel snapping and antialiasing. | W3C CSS Values and Units Level 4 |
| **Dynamic Viewport Units (dvh / dvw)** | **Dynamické jednotky viewportu (dvh / dvw)** | Viewport units that adapt dynamically as mobile browser browser chrome/toolbars expand or collapse. | W3C CSS Values and Units Level 4 § 6.1 |
| **Small / Large Viewport Units (svh / lvh)** | **Malé a velké jednotky viewportu (svh / lvh)** | Fixed viewport units representing the smallest (chrome expanded) and largest (chrome retracted) possible screen viewports. | W3C CSS Values and Units Level 4 § 6.1 |
| **Mathematical Functions** | **Matematické funkce CSS** | CSS functions performing evaluation, clamping, and math (`calc()`, `min()`, `max()`, `clamp()`, `round()`, `mod()`, `sin()`). | W3C CSS Values and Units Level 4 § 10 |

---

## 5. Box Model & Visual Formatting Model

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Box Sizing** | **Model dimenzování rámečku (box-sizing)** | Property determining whether width and height apply to `content-box` (excluding padding/border) or `border-box` (including padding/border). | W3C CSS Box Model Level 3 |
| **Margin Collapsing** | **Slučování vnějších okrajů (margin collapsing)** | The visual formatting rule where adjoining vertical margins of in-flow block boxes combine into a single margin equal to the maximum positive margin. | W3C CSS2 § 8.3.1 |
| **Block Formatting Context (BFC)** | **Blokový formátovací kontext (BFC)** | An isolated layout environment wherein block boxes are laid out vertically, margins do not collapse outside the boundary, and floats are cleared internally. | W3C CSS Display Module Level 3 |
| **Inline Formatting Context (IFC)** | **Řádkový formátovací kontext (IFC)** | An environment where inline-level boxes are arranged horizontally into line boxes, wrapping across lines when exceeding container width. | W3C CSS Display Module Level 3 |
| **Intrinsic Size** | **Přirozená velikost (intrinsic size)** | Size determined by content rather than external styling (`min-content`, `max-content`, `fit-content`). | W3C CSS Sizing Level 3 |
| **Replaced Element** | **Nahrazovaný prvek (replaced element)** | An element whose visual representation and dimensions are provided externally rather than formatted by CSS rules (e.g., `<img>`, `<video>`, `<canvas>`). | W3C CSS2 § 3.1 |

---

## 6. Layout: Flexbox, Grid, Subgrid & Lanes

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Flexible Box Layout (Flexbox)** | **Pružné rozvržení (Flexbox)** | A 1D layout model distributing space and aligning items along a main axis and cross axis within a container. | W3C CSS Flexible Box Layout Level 1 |
| **Flex Factor & Fractional Growth** | **Koeficient roztažení a smrštění (flex-grow / flex-shrink)** | Unitless factors determining how remaining positive space or negative overflow is proportionally distributed among flex items. | W3C CSS Flexible Box Layout Level 1 § 7 |
| **Grid Layout** | **Mřížkové rozvržení (CSS Grid)** | A 2D layout model dividing a container into rows and columns defined by grid lines, tracks, and areas. | W3C CSS Grid Layout Module Level 2 |
| **Flexible Length Unit (fr)** | **Zlomková jednotka mřížky (fr)** | A dimension representing a fraction of the leftover free space in the grid container after allocating non-flexible tracks. | W3C CSS Grid Layout Level 2 § 7.2 |
| **Subgrid** | **Podmřížka (subgrid)** | A grid item whose nested grid tracks inherit and align directly with the row or column track definitions of its parent grid container. | W3C CSS Grid Layout Level 2 § 2 |
| **Auto-fill vs Auto-fit** | **Automatické vyplnění vs přizpůsobení (auto-fill / auto-fit)** | Track repetition keywords where `auto-fill` creates empty tracks if space permits, while `auto-fit` collapses empty tracks to zero pixels. | W3C CSS Grid Layout Level 2 § 7.2.2 |

---

## 7. Positioning, Stacking Contexts & Top Layer

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Stacking Context** | **Kontext vykreslování v ose Z (stacking context)** | A three-dimensional conceptual layering of HTML elements along the z-axis relative to the user, created by specific CSS properties. | W3C CSS2 Appendix E |
| **Painter's Algorithm** | **Malířův algoritmus vykreslování** | The layer rendering order from back to front: background/borders, negative z-indexes, in-flow blocks, non-positioned floats, in-flow inlines, `z-index: 0`, and positive z-indexes. | W3C CSS2 Appendix E |
| **HTML Top Layer** | **Vrchní systémová vrstva (HTML Top Layer)** | A specialized browser viewport stacking plane rendered entirely outside document stacking contexts, hosting `<dialog>`, popovers, and fullscreen elements. | WHATWG HTML Standard § 6.13 |
| **Popover API** | **Rozhraní pro vyskakovací prvky (Popover API)** | Native browser capability enabling non-modal or modal overlay presentation in the Top Layer with automated light-dismiss and keyboard dismissing. | WHATWG HTML Standard § 6.12 |
| **Backdrop Pseudo-element (::backdrop)** | **Pseudoprvek podkladu (::backdrop)** | A full-viewport pseudo-element rendered immediately below a Top Layer element, blocking or dimming the underlying document. | WHATWG HTML Standard / CSS Fullscreen |
| **CSS Anchor Positioning** | **Kotevní pozicování (Anchor Positioning)** | CSS specification allowing an absolutely positioned element to anchor its placement, tethering, and sizing to an independent DOM element without shared parents. | W3C CSS Anchor Positioning Level 1 |

---

## 8. Containment & Container Queries

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **CSS Containment** | **Izolace podstromu (CSS Containment)** | The performance optimization allowing developers to isolate a subtree's layout, style, paint, or size from the rest of the document tree. | W3C CSS Containment Level 3 |
| **Size Containment** | **Velikostní izolace (size containment)** | Containment guaranteeing that an element's sizing can be computed without examining its child contents. | W3C CSS Containment Level 3 § 2.1 |
| **Inline-Size Container** | **Kontejner v řádkové ose (container-type: inline-size)** | An established query container that isolates and measures its dimension along the inline (horizontal in western typography) axis for container queries. | W3C CSS Containment Level 3 § 3 |
| **Container Query (@container)** | **Kontejnerový dotaz (@container)** | A style rule conditional upon the evaluated size, aspect ratio, or computed style of an ancestor query container rather than the global viewport. | W3C CSS Conditional Rules Level 5 |
| **Container Query Units (cqw, cqh, cqi)** | **Jednotky kontejneru (cqw, cqh, cqi)** | Units representing 1% of a query container's width, height, or inline-size. | W3C CSS Containment Level 3 § 4 |
| **Container Style Query** | **Dotaz na styl kontejneru (style query)** | An `@container style(...)` query applying styles conditionally based on the computed custom properties of an ancestor query container. | W3C CSS Conditional Rules Level 5 |

---

## 9. Custom Properties, Registered Properties & Functions

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **CSS Custom Property** | **Uživatelská vlastnost (CSS proměnná)** | An author-defined property prefixed with `--` whose value is substituted via `var()` and undergoes late token substitution during computed value time. | W3C CSS Custom Properties Level 1 |
| **Guaranteed-Invalid Value** | **Zaručeně neplatná hodnota (guaranteed-invalid)** | The initial fallback state of a custom property during cycle evaluation causing declarations referencing it to become invalid at computed-value time. | W3C CSS Custom Properties Level 1 § 3.1 |
| **Invalid at Computed-Value Time** | **Neplatnost v době výpočtu hodnot** | The CSS rule stating that if a custom property substitution yields an invalid property syntax, the property reverts to `unset` (or `initial`/`inherit`), never cascade fallback. | W3C CSS Custom Properties Level 1 § 3.2 |
| **CSS Houdini Properties & Values (@property)** | **Registrace vlastností (@property)** | W3C specification allowing typed registration of custom properties with syntax validation (`<color>`, `<length>`), inheritance control, and initial values. | W3C CSS Properties and Values API Level 1 |
| **Interpolable Custom Property** | **Interpolovatelná uživatelská vlastnost** | A registered property with defined syntactic type allowing CSS transitions and animations to smoothly interpolate between states. | W3C CSS Properties and Values API Level 1 |

---

## 10. Color Spaces, Theming & Typography

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **OKLCH Color Space** | **Barevný prostor OKLCH** | A cylindrical representation of the perceptually uniform Oklab color space specifying Lightness ($L \in [0, 1]$), Chroma ($C \ge 0$), and Hue angle ($H \in [0, 360^\circ]$). | W3C CSS Color Module Level 4 § 10 |
| **Perceptual Uniformity** | **Vjemová rovnoměrnost (perceptual uniformity)** | The mathematical characteristic where an identical Euclidean distance between two colors in color space corresponds to an identical perceived change in human vision. | Ottosson (2020) / CIE |
| **Color Gamut** | **Barevný gamut** | The complete subset of visible colors reproducible by a specific display device or defined within a mathematical color model (e.g., sRGB, Display P3). | W3C CSS Color Module Level 4 § 3 |
| **Gamut Mapping** | **Mapování gamutu (gamut mapping)** | The algorithmic transformation mapping an out-of-gamut color coordinate to the nearest perceptible boundary reproducible inside a destination display gamut. | W3C CSS Color Module Level 4 § 13 |
| **Relative Color Syntax** | **Relativní barevná syntaxe (RCS)** | CSS syntax allowing color derivation and channel mutation from an existing source color (e.g., `oklch(from var(--base) l c h / 0.5)`). | W3C CSS Color Module Level 5 § 3 |
| **Variable Fonts** | **Variabilní písma (OpenType Variable Fonts)** | A font format encoding continuous design axes (weight `wght`, width `wdth`, slant `slnt`, optical size `opsz`) in a single compact file. | OpenType 1.8 / CSS Fonts Level 4 |

---

## 11. Motion: Transitions, Animations & View Transitions

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Discrete Property Transition** | **Přechod diskrétní vlastnosti** | Transitioning discrete properties (like `display` or `overlay`) using `transition-behavior: allow-discrete` to delay flip until transition duration expires. | W3C CSS Transitions Level 2 § 2.2 |
| **Starting Style (@starting-style)** | **Výchozí styl (@starting-style)** | A CSS rule defining initial property values when an element is first rendered in the DOM or enters from `display: none` to enable entry transitions. | W3C CSS Transitions Level 2 § 2.3 |
| **View Transition API** | **Rozhraní zobrazení přechodů (View Transition API)** | A browser mechanism capturing snapshots of old and new DOM states, animating between them via specialized pseudo-element pseudo-trees. | W3C CSS View Transitions Module Level 1 |
| **View Transition Pseudo-tree** | **Pseudostrom přechodu zobrazení** | The temporary pseudo-element hierarchy (`::view-transition`, `::view-transition-group`, `::view-transition-image-pair`, `::view-transition-old/new`). | W3C CSS View Transitions Level 1 § 3 |
| **Cubic Bézier Timing Function** | **Kubická Bézierova časovací funkce** | A mathematical parametric curve $P(t)$ defined by four control points determining acceleration and easing across animation time. | W3C CSS Easing Functions Level 1 |

---

## 12. Responsive & Accessible CSS

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Prefers Reduced Motion** | **Uživatelská preference omezení pohybu** | A user-preference media query (`prefers-reduced-motion: reduce`) detecting operating system accessibility settings requesting minimized animations. | W3C Media Queries Level 5 § 11.1 |
| **Forced Colors Mode** | **Režim vynucených barev (vysoký kontrast OS)** | Operating system accessibility mode overriding author colors with system colors; queried via `forced-colors: active` and managed via `system-color`. | W3C Media Queries Level 5 § 11.4 |
| **Accessible Color Contrast** | **Přístupný barevný kontrast (WCAG 2.2 / APCA)** | The relative luminance ratio between text foreground and background (minimum 4.5:1 for normal text under WCAG AA, or APCA lightness contrast criteria). | W3C WCAG 2.2 / APCA |
| **Focus-Visible (:focus-visible)** | **Viditelné zaměření klávesnicí (:focus-visible)** | Pseudo-class matching only when an element receives focus through keyboard or non-pointer modality, suppressing cosmetic focus rings on click. | W3C Selectors Level 4 § 8.5 |
| **Visually Hidden (Screen-Reader Only)** | **Vizuálně skrytý obsah (pro čtečky obrazovky)** | An accessible CSS pattern clipping elements to 1x1 pixel while maintaining full accessibility tree exposure for assistive technology. | WebAIM / W3C Accessibility Guidelines |

---

## 13. Rendering Pipeline & Performance

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Critical Rendering Path** | **Kritická cesta vykreslování** | The sequence of stages from raw HTML/CSS parsing to pixels on screen: DOM & CSSOM $\rightarrow$ Render Tree $\rightarrow$ Layout $\rightarrow$ Paint $\rightarrow$ Composite. | Browser Architecture Standards |
| **Style Invalidation & Recalculation** | **Neplatnost a přepočet stylů (Recalculate Style)** | The browser engine phase resolving selector matches and re-evaluating computed property values following DOM or class mutations. | Blink / WebKit Engine Internals |
| **Reflow / Layout Thrashing** | **Znovuvyčíslení rozvržení a zahlcení (layout thrashing)** | The performance bottleneck caused by interleaving JavaScript DOM writes and layout-measuring reads (e.g. `offsetWidth`), forcing synchronous reflows. | High Performance Browser Networking |
| **Paint & Compositing** | **Vykreslení a kompozice vrstev (Paint & Composite)** | The process of rasterizing visual display lists into bitmaps and orchestrating independent GPU texture layers without repainting the document. | GPU Accelerated Compositing in Chrome |
| **Content Visibility (content-visibility)** | **Viditelnost obsahu (content-visibility: auto)** | A CSS property instructing the engine to skip layout and painting for offscreen subtrees until they approach the viewport. | W3C CSS Containment Level 2 § 3 |

---

## 14. CSS Architecture & Design Tokens

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Design Token** | **Návrhový token (Design Token)** | A technology-agnostic primitive key-value pair capturing a design decision (color, spacing, duration) shared across design tools and codebases. | W3C DTCG Specification |
| **Design Tokens Community Group (DTCG)** | **Komunitní skupina pro návrhové tokeny (DTCG)** | The W3C community group standardizing token JSON exchange formats, types (`$type`), values (`$value`), and aliasing syntax (`{color.primary}`). | W3C DTCG Format Specification |
| **Token Tiering (Global, Semantic, Component)** | **Úrovně tokenů (globální, sémantické, komponentní)** | A three-tier design token architecture: raw values (Global) $\rightarrow$ intent-based aliases (Semantic) $\rightarrow$ scoped component variables (Component). | Design Systems Architecture |
| **Zero-Runtime CSS** | **Nulový runtime CSS (Zero-Runtime CSS)** | Architecture where styles are extracted, validated, and statically compiled into atomic or grouped stylesheets at build time (e.g., Lightning CSS, Panda CSS). | Modern CSS Tooling |
| **BEM Methodology** | **Metodika BEM (Block, Element, Modifier)** | A CSS naming convention standardizing classes into independent Blocks, constituent Elements (`__`), and state/variant Modifiers (`--`). | Yandex BEM Standard |

---

## 15. UI Engineering Vocabulary

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Visual Hierarchy** | **Vizuální hierarchie** | Ordering elements by importance through size, weight, color, contrast and position so attention lands on the primary action first; color-only hierarchy vanishes in forced-colors and grayscale. | Refactoring UI (Wathan & Schoger) |
| **Optical Alignment** | **Optické zarovnání** | Adjusting geometry so shapes appear aligned when their bounding boxes are not, compensating for glyph overshoot and round caps; mathematical centering is not perceptual centering. | Material Design 3 |
| **8-Point Spatial Grid** | **Osmibodová prostorová mřížka** | Constraining spacing to an 8 px base with 4 px half-steps for dense UI, keeping gaps consistent across densities. | Material Design 3 |
| **Loose Coupling** | **Volná vazba** | Components depending on stable contracts (props, slots, tokens) rather than each other's internals, so a change stays local. | Parnas (1972); Component design practice |
| **Modular Type Scale** | **Modulární typografická škála** | Deriving font sizes from a base and a ratio or fluid formula, keeping hierarchy proportional across viewports. | Bringhurst (The Elements of Typographic Style) |
| **Contrast Ratio** | **Kontrastní poměr** | The WCAG relative-luminance ratio $(L_1+0.05)/(L_2+0.05)$ between foreground and background: 4.5:1 for normal text, 3:1 for large text and non-text UI. | WCAG 2.2 SC 1.4.3, 1.4.11 |
| **Elevation Hierarchy** | **Hierarchie elevace** | Using shadow, surface tint and z-order consistently to communicate which layers float above which. | Material Design 3 |
| **State Completeness** | **Úplnost stavů** | Defining default, hover, focus, active, disabled, loading, error, empty and selected states for every component in every theme; missing states are found by users. | Component design practice |
| **Optimistic UI** | **Optimistické UI** | Applying the expected result immediately and reconciling with the server, with a reliable rollback and error surface on failure. | Nielsen Norman Group |
| **Skeleton Screen** | **Skeletová obrazovka** | A low-fidelity placeholder preserving the final layout geometry during load; a wrong-shaped skeleton promises a layout that then jumps. | Nielsen Norman Group |
| **Intrinsic Sizing** | **Vnitřní dimenzování (intrinsic sizing)** | Letting content drive size with `min-content`, `max-content`, `fit-content()` and `auto` tracks instead of hard-coded widths. | CSS Sizing Module Level 3 |
| **Micro-Interaction** | **Mikrointerakce** | A small, purposeful feedback response to an action (press, copy confirmation, validation tick); animation without feedback is decoration. | Saffer (Microinteractions) |
| **Focus Visibility** | **Viditelnost fokusu** | An always-perceivable focus indicator against every background, never `outline: none` without a replacement. | WCAG 2.2 SC 2.4.7, 2.4.11, 2.4.13 |
| **Touch Target Size (Fitts's Law)** | **Velikost dotykového cíle (Fittsův zákon)** | Pointer targets of at least 24×24 CSS px (WCAG minimum; 44×44 recommended for touch), since acquisition time depends on distance and width. | Fitts (1954); WCAG 2.2 SC 2.5.8 |
| **Density Modes** | **Režimy hustoty** | Explicit comfortable and compact variants backed by the same tokens for touch versus data-dense desktop work, never shrinking hit targets below the minimum. | Material Design 3 |
| **Encapsulation** | **Zapouzdření** | Keeping a component's styles and structure private via Shadow DOM, cascade layers, scoping or naming conventions so external CSS cannot break it and internals cannot leak. | Parnas (1972); CSS Scoping |
| **Deprecation Lifecycle** | **Životní cyklus deprecace** | Announcing, documenting, codemodding and instrumenting a token or component before removal, so downstream teams can migrate and warnings stay meaningful. | Semantic Versioning; Design-system practice |
| **Tail Latency (P99)** | **Dlouhá latence (P99)** | The 99th-percentile response time, the slow requests users remember; interaction and rendering budgets must be set on percentiles because the mean hides jank. | Dean & Barroso (The Tail at Scale) |
| **Work Stealing** | **Kradení práce (work stealing)** | A scheduler strategy where idle workers pull tasks from busy workers' queues, improving utilization and tail latency; in UI it applies to off-main-thread rendering and data processing. | Blumofe & Leiserson (1999) |
| **Perceptually Uniform Color Spaces (OKLCH)** | **Percepčně uniformní barevné prostory (OKLCH)** | Generating and interpolating colors in a space where equal numeric steps look equal (OKLCH: lightness, chroma, hue), avoiding muddy palettes from sRGB interpolation. | CSS Color Module Level 4; Ottosson (2020) |
| **Semantic vs. Primitive Token Tiers** | **Sémantické vs. primitivní úrovně tokenů** | Primitives hold raw values, semantics describe intent, components consume semantics; skipping the semantic tier turns theming into search-and-replace. | Design Tokens Community Group |
| **Component-Scoped Tokens** | **Tokeny s rozsahem komponenty** | Per-component variables mapped to semantic tokens, giving a stable customization surface without exposing globals. | Design Tokens Community Group |
| **60-30-10 Color Proportion Rule** | **Pravidlo barevných proporcí 60-30-10** | Roughly 60% dominant surface, 30% secondary, 10% accent for visual balance; a heuristic, not a law for data-dense or brand moments. | Interior-design heuristic; Material Design |
| **Chromatic Neutrals (Neutral Tinting)** | **Chromatické neutrály (tónování neutrálů)** | Adding a low-chroma hue to grays so surfaces feel intentional; too much chroma collapses text contrast. | Refactoring UI |
| **Dark-Mode Desaturation** | **Desaturace v tmavém režimu** | Reducing saturation and adjusting lightness of accents on dark surfaces, where the same saturated color vibrates and glows. | Material Design 3 |
| **Color-Independent Status Encoding** | **Kódování stavu nezávislé na barvě** | Pairing color with icon, label, shape or pattern for success, warning and error, since red/green alone fails color-blind users and monochrome displays. | WCAG 2.2 SC 1.4.1 |
| **Forced-Colors Mode Support** | **Podpora forced-colors režimu** | Respecting `forced-colors: active` and system colors so boundaries, focus and disabled states survive Windows High Contrast, where custom backgrounds disappear. | CSS Forced Colors Mode; WCAG 2.2 SC 1.4.3 |
| **Simultaneous Contrast Compensation** | **Kompenzace simultánního kontrastu** | Adjusting a color for its surround, since the same gray appears lighter on black than on white; tokens may need context-specific values to look equal. | Albers (Interaction of Color) |
| **Alpha Compositing vs. Solid Mixing** | **Alfa kompozice vs. plné míchání** | Transparent colors composite against whatever is behind them (unpredictable on varied surfaces) while solid mixes resolve to one known value; use alpha for overlays, solid for text. | Compositing and Blending Level 1 |
| **Multi-Layered Shadows** | **Vícevrstvé stíny** | Composing several low-opacity shadows (ambient, key, contact) to approximate light falloff instead of one hard blur that reads as a sticker. | Material Design 3 |
| **Tinted Shadows** | **Tónované stíny** | Deriving shadow hue from the surface or brand instead of pure black, avoiding dirty halos on colored backgrounds. | Refactoring UI |
| **Backdrop Blur Discipline** | **Disciplína rozostření pozadí** | Using `backdrop-filter` sparingly with a fallback: it is expensive on large areas, unevenly supported and can make text unreadable over busy content. | Filter Effects Level 2 |
| **Specular Top-Edge Highlights** | **Spekulární highlighty horní hrany** | A subtle inner top highlight implying a light source, applied with one consistent light direction across the system. | Material Design 3 |
| **Dual-Ring Focus Halos** | **Dvoukruhové halo fokusu** | A two-ring focus indicator (gap plus ring, or light plus dark) that stays visible on any background, unlike a single-color outline. | WCAG 2.2 SC 2.4.13 |
| **Brand Accent Guardrails** | **Ochranné meze značkové barvy** | Rules limiting brand color to primary actions, active states and key data so it keeps meaning instead of becoming decoration. | Design-system practice |
| **Dark-Mode Media Dimming** | **Ztlumení médií v tmavém režimu** | Slightly reducing media brightness or adding a scrim in dark mode, since full-brightness images glare against dark surfaces. | Material Design 3 |
| **Optimal Measure (Line Length)** | **Optimální míra (délka řádku)** | Roughly 45–75 characters per line for body text (often 66), balancing reading rhythm against line-tracking cost. | Bringhurst (The Elements of Typographic Style) |
| **Optical Size Axis (opsz)** | **Osa optické velikosti (opsz)** | A variable-font axis adjusting stroke contrast, spacing and x-height for the rendered size, keeping captions legible and headlines graceful. | OpenType Font Variations |
| **Tabular Numerals (tnum)** | **Tabulkové číslice (tnum)** | Fixed-advance digits for tables, timers and aligned values, preventing horizontal jitter when proportional figures update. | OpenType `tnum` feature |
| **Lining vs. Oldstyle Figures** | **Liningové vs. oldstyle číslice** | Lining figures match cap height (UI and tables) while oldstyle figures have ascenders and descenders (running prose); mixing them in one row looks broken. | Bringhurst (The Elements of Typographic Style) |
| **Baseline Grid Alignment** | **Zarovnání na účařovou mřížku** | Snapping text and components to a shared vertical rhythm so columns line up, easiest with consistent line-height multiples. | Müller-Brockmann (Grid Systems) |
| **Cap-Height Trim (text-box-trim)** | **Ořez podle výšky velkých písmen (text-box-trim)** | Removing the font's internal leading above caps and below the baseline so vertical centering is optical rather than accidental. | CSS Inline Layout Level 3 |
| **Font Fallback Metric Overrides** | **Přepisy metrik záložního písma** | Setting `size-adjust`, `ascent-override`, `descent-override` and `line-gap-override` on fallbacks so a webfont swap does not shift layout. | CSS Fonts Module Level 5 |
| **x-Height Legibility** | **Čitelnost přes výšku x** | The lowercase height relative to the em: larger x-height reads better small but can crowd counters, a key UI-typeface criterion. | Bringhurst (The Elements of Typographic Style) |
| **Open Apertures & Counterforms** | **Otevřené apertury a vnitřní prostory písmen** | Open letter shapes and generous counters that stay legible at small sizes and low resolution; closed apertures blur together. | Hochuli (Detail in Typography) |
| **Hanging Punctuation** | **Předsazená interpunkce** | Letting quotes, bullets and hyphens hang into the margin so the text-block edge looks straight; support is limited, so it is often manual. | Bringhurst (The Elements of Typographic Style) |
| **Widow & Orphan Control** | **Kontrola vdov a osiřelých řádků** | In fragmentation, `orphans` is the minimum number of lines left before a break and `widows` the minimum carried after it; a single last word is a runt. Control them with the `orphans` and `widows` properties plus `text-wrap: balance` or `pretty`, or by editing copy. | CSS Fragmentation Level 3 |
| **Typographic Rhythm & Vertical Cadence** | **Typografický rytmus a vertikální kadence** | Consistent spacing between headings, paragraphs, lists and sections derived from the scale rather than per-author whim. | Müller-Brockmann (Grid Systems) |
| **Monospace Calibration for Code & IDs** | **Kalibrace monospace pro kód a ID** | Choosing a mono face with distinct `0/O`, `1/l/I` and `rn/m` glyphs and sizing it to align with prose. | Bringhurst (The Elements of Typographic Style) |
| **Diacritic & Multilingual Headroom** | **Prostor pro diakritiku a vícejazyčnost** | Reserving vertical and horizontal space for accents, tall glyphs and longer translations, tested with real Czech, German or Vietnamese strings. | W3C Internationalization |
| **Fluid Typography (clamp())** | **Fluidní typografie (clamp())** | Interpolating a size between minimum and maximum with `clamp(min, preferred, max)` so type scales continuously without breakpoint cliffs. | CSS Values and Units Level 4; web.dev |
| **Law of Proximity (Inner vs. Outer Spacing)** | **Zákon blízkosti (vnitřní vs. vnější odsazení)** | Elements closer together are perceived as a group, so inner spacing must be smaller than outer spacing; violating it creates false groupings no border can fix. | Gestalt psychology (Wertheimer) |
| **Active Negative Space** | **Aktivní negativní prostor** | Treating whitespace as a deliberate element that groups, separates and paces content rather than leftover space to fill. | Müller-Brockmann (Grid Systems) |
| **Subgrid Alignment** | **Zarovnání subgrid** | Using `subgrid` so a nested component aligns to the parent's tracks instead of creating a private grid, fixing cards whose titles do not line up. | CSS Grid Layout Level 2 |
| **Optical & Asymmetric Padding** | **Optické a asymetrické odsazení** | Per-side padding adjusted so content looks centered, with more space below text and less beside a visual stem. | Material Design 3 |
| **Nested Border Radius Harmony** | **Harmonie vnořených poloměrů** | Inner radius equal to outer radius minus the gap, keeping concentric corners visually parallel. | Refactoring UI |
| **Continuous Curvature (Squircle)** | **Spojitá křivost (squircle)** | Superellipse-like corners avoiding the pinched transition of a circular arc at large radii, via `corner-shape`, masks or `clip-path`. | Apple Human Interface Guidelines; Figma |
| **Aspect-Ratio Reservation** | **Rezervace poměru stran** | Declaring `aspect-ratio` or width and height on media and embeds to reserve space before load, eliminating layout shift. | CSS Sizing Level 4; web.dev CLS |
| **Safe Area Insets** | **Bezpečné oblasti (safe area)** | Respecting notches, rounded corners and home indicators with `env(safe-area-inset-*)` and `viewport-fit=cover`. | CSS Environment Variables Level 1 |
| **Scroll-Margin Clearance** | **Odstup scroll-margin** | `scroll-margin-top` on anchor targets so a sticky header does not cover the heading just scrolled to. | CSS Scroll Snap Level 1 |
| **Scrollbar Gutter Stability** | **Stabilita místa pro scrollbar** | Reserving scrollbar width with `scrollbar-gutter: stable` so content does not shift when a page becomes scrollable. | CSS Overflow Level 4 |
| **Overscroll Containment** | **Omezení overscrollu** | `overscroll-behavior` stopping scroll chaining from a modal or nested pane to the page behind it. | CSS Overscroll Behavior Level 1 |
| **Sticky Header & Frozen Column Mechanics** | **Mechanika přilehlé hlavičky a zmrazených sloupců** | `position: sticky` with correct offsets and stacking contexts, or table-level frozen columns, keeping headers visible without overlap or focus-order traps. | CSS Position Level 3 |
| **Z-Index Layering Scale** | **Škála z-index vrstev** | A documented token set (base, dropdown, sticky, modal, toast, tooltip) instead of arbitrary `9999`, which is how tooltips end up under modals. | CSS Positioned Layout Level 3 |
| **Full-Bleed Breakouts** | **Průniky na plnou šířku** | Escaping a constrained content column to the viewport edge for images and bands while text stays on its measure. | CSS Grid Layout Level 1 |
| **Fluid Gutters & Column Reflow** | **Fluidní mezery a přeskládání sloupců** | Gutters and column counts responding continuously with `clamp()`, `auto-fit` and `minmax()` rather than jumping at breakpoints. | CSS Grid Layout Level 1 |
| **Content-Driven Breakpoints** | **Breakpointy řízené obsahem** | Choosing breakpoints where the layout actually breaks, using container queries, rather than device-width guesses. | CSS Containment Level 3 (container queries) |
| **Logical CSS Properties** | **Logické vlastnosti CSS** | Using `margin-inline`, `padding-block` and `border-start-start-radius` instead of physical sides so layouts mirror for RTL and vertical writing modes. | CSS Logical Properties Level 1 |
| **Complete Interactive State Matrix** | **Kompletní matice interaktivních stavů** | Enumerating hover, focus, active, disabled, loading, error, selected and pressed for every control in every theme; the matrix is a test plan. | Component design practice |
| **Disabled vs. Read-Only Semantics** | **Sémantika disabled vs. read-only** | Disabled controls leave the tab order but stay in the accessibility tree, and their values are not submitted. Read-only controls stay focusable and copyable and their values are submitted; `readonly` does not apply to checkboxes, radios or selects. Prefer read-only or `aria-disabled` when the value still matters. | WCAG 2.2; HTML Living Standard |
| **Destructive Action Differentiation** | **Odlišení destruktivních akcí** | Visual and interaction separation of irreversible actions with confirmation or undo, never adjacent to primary actions at equal weight. | Material Design 3 |
| **Button Visual Hierarchy** | **Vizuální hierarchie tlačítek** | Primary, secondary, tertiary and destructive styles with one primary action per region; two primaries mean no primary. | Refactoring UI |
| **Loading-Button Geometry Lock** | **Geometrický zámek načítacího tlačítka** | Keeping width and height fixed while showing a spinner and disabling the button, preventing shift and double submission. | Nielsen Norman Group |
| **Reward Early, Punish Late Validation** | **Validace: odměňuj brzy, trestej pozdě** | Validating helpfully while typing but showing errors on blur or submit, so the form does not scold mid-entry. | Nielsen Norman Group |
| **Permissive Input Parsing & Formatting** | **Permisivní parsování a formátování vstupu** | Accepting flexible input (spaces, dashes, country codes) and normalizing it instead of rejecting valid user formats with a rigid regex. | GOV.UK Design System |
| **Persistent Top Labels over Floating Placeholders** | **Trvalé popisky nad plovoucími placeholdery** | Labels that remain visible after typing, unlike placeholder-as-label which vanishes and forces recall. | Nielsen Norman Group |
| **Segmented Control vs. Tabs vs. Radios** | **Segmentovaný ovládací prvek vs. taby vs. radio** | Segmented control for compact view modes, tabs for switching panels, radios for form values; tabs as form values break form semantics. | Apple Human Interface Guidelines |
| **Toggle Switch vs. Checkbox Semantics** | **Sémantika přepínače vs. checkboxu** | Switches apply immediately as on/off settings, checkboxes are selections submitted later; a switch inside a save-button form lies about immediacy. | Material Design 3 |
| **Combobox & Typeahead Filtering** | **Combobox a typeahead filtrování** | An input with a filtered listbox, full keyboard support and `aria-activedescendant`; filtering must handle diacritics and substrings. | ARIA Authoring Practices Guide |
| **Bottom Sheet** | **Panel vysouvaný zdola (bottom sheet)** | A panel that slides up from the lower edge; a modal one is a `<dialog>` with a close button. | Material Design 3; HTML `dialog` element |
| **Tab Bar (Bottom Navigation)** | **Spodní navigační lišta** | Three to five main destinations as links in a `<nav>` at the lower edge. | Material Design 3; WAI-ARIA `aria-current` |
| **Pull to Refresh** | **Obnovení stažením** | Pulling a list down at its top loads new content; `overscroll-behavior-y` controls the gesture of the browser. | CSS Overscroll Behavior Module Level 1 |
| **Floating Action Button & Speed Dial** | **Plovoucí tlačítko akce a rychlá volba** | One round button for the main action, which can open a few related actions. | Material Design; ARIA Authoring Practices Guide (disclosure) |
| **Modal Dialog vs. Non-Modal Drawer** | **Modální dialog vs. nemodální panel** | Modal blocks interaction and traps focus for decisions; non-modal drawers allow context work and must not steal focus. | ARIA Authoring Practices Guide |
| **Collision-Aware Popover Positioning** | **Umístění popoveru s ohledem na kolize** | Flipping and shifting a popover inside the viewport so menus never render off-screen or under the anchor. | Floating UI documentation |
| **Hover-Intent & Safe-Triangle Menus** | **Menu s úmyslem hoveru a bezpečným trojúhelníkem** | Delaying open/close and accepting a triangular pointer path to the submenu so diagonal travel does not close it. | Nielsen Norman Group |
| **Feedback Surface Taxonomy** | **Taxonomie zpětnovazebních ploch** | Choosing inline text, toast, banner, dialog or empty state by urgency, persistence and scope; everything as a toast means nothing is acknowledged. | Nielsen Norman Group |
| **Command Palette (Cmd+K) Interface** | **Rozhraní palety příkazů (Cmd+K)** | A keyboard-first searchable action surface with fuzzy matching, recents, grouping and visible shortcuts; an accelerator, not a replacement for navigation. | Linear; Raycast design practice |
| **Master-Detail Split View** | **Rozdělené zobrazení master-detail** | A list and detail pane sharing selection state, collapsing responsively and preserving selection and scroll on return. | Apple Human Interface Guidelines |
| **Keyboard Accelerator Discovery** | **Objevování klávesových zkratek** | Surfacing shortcuts where they apply (menus, tooltips, palette) with cross-platform consistency (`Ctrl` vs. `Cmd`); hidden shortcuts serve only their authors. | Apple Human Interface Guidelines |
| **Smart Truncation & Full-Value Reveal** | **Chytré zkrácení a odhalení plné hodnoty** | Middle-out truncation for IDs and paths with tooltip, copy or expand for the full value; truncating a hash's end hides what distinguishes it. | Nielsen Norman Group |
| **Windowed / Virtualized Rendering** | **Okenní / virtualizované vykreslování** | Rendering only visible rows plus overscan to bound DOM size, at the cost of breaking naive find-in-page, focus management and variable-height items. | TanStack Virtual documentation |
| **Spring Physics vs. Duration Easing** | **Pružinová fyzika vs. časové easing křivky** | Springs model mass, stiffness and damping and interrupt naturally; duration curves are simpler and predictable; never mix idioms in one component. | Apple Human Interface Guidelines; Material Motion |
| **Asymmetric Enter / Exit Curves** | **Asymetrické křivky vstupu a výstupu** | Entrances decelerate, exits accelerate and are often shorter, matching attention; symmetric easing feels sluggish on dismissal. | Material Motion |
| **Shared-Element View Transitions** | **View transitions sdíleného prvku** | Animating an element between routes or states via `view-transition-name` and the View Transitions API, preserving spatial continuity; duplicate names break it. | CSS View Transitions Level 1 |
| **Staggered Choreography** | **Kaskádová choreografie** | Slightly delaying siblings so a group reads as a sequence, with a cap on total delay so long lists do not crawl. | Material Motion |
| **Interruptible Animations** | **Přerušitelné animace** | Letting a new action retarget an in-flight animation from its current state instead of snapping to the end; CSS transitions do this, long keyframes do not. | CSS Transitions Level 1 |
| **Compositor-Only Animation Properties** | **Vlastnosti animované pouze na kompozitoru** | Animating `transform` and `opacity` so work stays off the main thread; layout properties trigger layout and paint every frame, so prefer FLIP or View Transitions. | web.dev (High-performance animations) |
| **Reduced-Motion Choreography** | **Choreografie při omezeném pohybu** | Honouring `prefers-reduced-motion` with a meaningful alternative (instant change, cross-fade) instead of removing feedback entirely. | WCAG 2.2 SC 2.3.3 |
| **Optical Icon Grid & Keylines** | **Optická mřížka ikon a keylines** | Designing icons on a grid with keyline shapes so different silhouettes share an apparent size; geometric equality is not optical equality. | Material Design 3 (iconography) |
| **Stroke Weight & Cap Consistency** | **Konzistence tloušťky tahu a zakončení** | Uniform stroke width, caps and joins across an icon set, adjusted at small sizes where 1.5 px renders unevenly. | Material Design 3 (iconography) |
| **Pixel-Grid Alignment (Crisp Strokes)** | **Zarovnání na pixelovou mřížku (ostré tahy)** | Aligning 1 px borders and strokes to device pixels so lines are crisp instead of blurred across two pixels at fractional DPRs. | MDN (device pixel ratio) |
| **Icon + Label Pairing Discipline** | **Disciplína párování ikony a popisku** | Icons alone only for universally understood actions, paired with text otherwise; an unlabeled icon is a guess across cultures. | Nielsen Norman Group |
| **Drag-and-Drop Ghost & Insertion Cues** | **Duch při drag-and-drop a vkládací indicie** | A drag preview plus an explicit insertion indicator showing where the item will land; without it users drop into ambiguity. | Nielsen Norman Group |
| **Visual-Tactile Alignment** | **Vizuálně-hmatové zarovnání** | Making the visual affordance match the interaction (a raised button presses down, a slider thumb follows the pointer); mismatch erodes trust. | Norman (The Design of Everyday Things) |
| **Hairline Borders & DPR Scaling** | **Vlásenkové bordery a škálování DPR** | Borders that stay one physical pixel at any device pixel ratio, using `0.5px` or media-query-adjusted values; a "1px" border at 3× is three pixels thick. | MDN (device pixel ratio) |
| **Border-to-Whitespace Replacement** | **Nahrazení borderů prázdným prostorem** | Replacing dividers and card outlines with spacing, grouping or subtle background shifts when structure is already clear. | Refactoring UI |
| **Contrast Scrims Over Imagery** | **Kontrastní scrimy přes obrázky** | Gradient or solid scrims between text and images to guarantee contrast regardless of the photo, tested against the worst region rather than the average. | WCAG 2.2 SC 1.4.3 |
| **Cohesive Visual Voice (Illustrations & States)** | **Koherentní vizuální hlas (ilustrace a stavy)** | A consistent illustration style, metaphor and tone across empty, error and success states so the product sounds like one product. | Design-system practice |
| **Spatial Continuity & Directional Mapping** | **Prostorová kontinuita a směrové mapování** | Motion and layout preserving where things came from (forward slides left in LTR, back slides right), matching the navigation model. | Material Motion |
| **Data-Ink Ratio** | **Poměr datového inkoustu** | Maximizing the share of ink that encodes data by removing non-data gridlines, borders and decoration. | Tufte (The Visual Display of Quantitative Information) |
| **Direct Labeling over Legend Hunting** | **Přímé popisky místo hledání v legendě** | Labeling series next to the mark instead of a distant legend, removing the color-matching loop; legends remain when direct labels collide. | Tufte (The Visual Display of Quantitative Information) |
| **Small Multiples (Trellis Charts)** | **Malé násobky (trellis grafy)** | Repeating a small chart per category on shared scales for easy cross-group comparison at the cost of per-chart detail; shared scales are mandatory. | Tufte (Envisioning Information) |
| **Sparklines (Word-Sized Graphics)** | **Sparklines (grafika velikosti slova)** | Tiny inline trend graphics embedded in tables or text, showing direction and variation without axes or precise values. | Tufte (Beautiful Evidence) |
| **Zero-Baseline Integrity** | **Integrita nulové základny** | Bars must start at zero because length encodes value; lines may use a non-zero baseline when variation is the point, and must disclose it. | Tufte (The Visual Display of Quantitative Information) |
| **Colorblind-Safe Data Palettes** | **Palety bezpečné pro barvoslepost** | Palettes distinguishable under deuteranopia, protanopia, tritanopia and grayscale, ideally paired with shape or direct labels; rainbow scales fail almost everywhere. | Okabe & Ito (2008) |
| **Responsive Data Table Patterns** | **Responzivní vzory datových tabulek** | Deciding per table how to collapse on narrow screens: horizontal scroll with sticky column, prioritized columns, stacked cards or a detail drawer. | Nielsen Norman Group |
| **Right-Aligned Numeric Columns** | **Pravě zarovnané číselné sloupce** | Right-aligning numbers with tabular figures so digits line up by place value while text stays left-aligned. | Tufte (The Visual Display of Quantitative Information) |
| **ARIA Live Regions (polite vs. assertive)** | **ARIA live regiony (polite vs. assertive)** | Announcing dynamic changes to screen readers: `polite` waits for idle, `assertive` interrupts; overusing assertive is the accessibility equivalent of shouting. | WAI-ARIA 1.2 |
| **Roving Tabindex** | **Putující tabindex** | One tab stop for a composite widget with arrow keys moving focus among items, the standard keyboard model for toolbars, tabs and listboxes. | ARIA Authoring Practices Guide |
| **Focus Trapping & Restoration** | **Uvěznění a obnovení fokusu** | Trapping focus inside a modal while open and restoring it to the trigger on close; losing focus to `<body>` is a classic keyboard-user failure. | ARIA Authoring Practices Guide |
| **Skip Links & Semantic Landmarks** | **Skip linky a sémantické landmarky** | A skip-to-content link plus `header`, `nav`, `main`, `footer` and `aside` landmarks so users can jump instead of tabbing through chrome. | WCAG 2.2 SC 2.4.1 |
| **200% Text-Zoom & Dynamic Type Resilience** | **Odolnost při 200% zoomu a dynamické velikosti písma** | Layouts surviving 200% zoom and font-size increases without clipping or horizontal scrolling, requiring relative units and flexible containers. | WCAG 2.2 SC 1.4.4, 1.4.10 |
| **Print Stylesheet Craft** | **Tvorba tiskových stylů** | A `@media print` layer removing navigation, expanding links, controlling page breaks and using ink-friendly colors; printing remains a real workflow. | CSS Paged Media Level 3 |
| **Progressive Media Placeholders (LQIP / BlurHash)** | **Progresivní placeholdery médií (LQIP / BlurHash)** | Low-quality placeholders or blur hashes filling the media box during load, improving perceived performance without shifting layout. | BlurHash (Oetiker) |
| **Zero-CLS Layout Stability** | **Stabilita layoutu s nulovým CLS** | Reserving space for images, ads, fonts and embeds so nothing jumps after paint, measured by Cumulative Layout Shift. | web.dev (Cumulative Layout Shift) |
| **Visual Regression Testing** | **Testování vizuálních regresí** | Snapshotting rendered components and diffing screenshots across changes and browsers, paired with human review because it also flags intentional changes. | Playwright documentation |
| **Headless & Slot-Based Component Composition** | **Headless a slotová kompozice komponent** | Components owning behaviour and accessibility while consumers own markup and styling via render props, slots or `asChild`, with clear ARIA and keyboard contracts. | Headless UI; Radix Primitives |
| **APCA (Perceptual Contrast Algorithm)** | **APCA (algoritmus percepčního kontrastu)** | An independent perceptual contrast model based on polarity-aware lightness differences rather than WCAG 2's luminance ratio; it predicts perceived contrast better for dark mode and thin text, but its thresholds differ from WCAG 2 AA. | WCAG 3 drafts; Siegel (APCA) |
