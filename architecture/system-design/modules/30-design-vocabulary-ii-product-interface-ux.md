# Module 30: Design Vocabulary II — Product, Interface & UX Primitives

A system is only as good as the decisions it lets people make. The vocabulary in this module is the shared language between engineering and product design: it names the cognitive effects, research methods, information-architecture structures, onboarding mechanics, writing rules and evaluation instruments that determine whether a technically correct system is usable, learnable and honest. It complements [Module 29](29-design-vocabulary-i-software-system-architecture.md) (software, architecture and system primitives) and cross-links to the tracks that own the underlying platform mechanics.

> [!NOTE]
> **Cross-Track Knowledge Ownership.** CSS layout, color and motion mechanics are owned by the `languages/css` track; component framework realisations by the `technologies/react` and `technologies/solidjs` tracks; accessibility conformance details live with the web-platform material in `languages/css` and the security/privacy bounds in the `architecture/security-identity` track. This module owns the **product and UX design vocabulary** used when framing requirements ([Module 01](01-framing-requirements-and-delivery.md)) and evaluating a design.

Term entries are grouped by the design activity they support: understanding users, structuring information, shaping flows, writing the interface, and measuring the result.

---

## 1. Cognitive and Behavioural Primitives

These are the human-side "laws" that explain why a design works. They are descriptive tendencies, not commandments: each can be used to reduce effort or abused to manipulate, which is why the ethical entries later in the module matter.

| Term | Definition and design consequence |
| :-- | :-- |
| **Affordance** | A property of an object that suggests how it can be used (a raised button looks pressable), inherited from Gibson's ecological perception and popularized by Norman. Perceived affordance is what matters: a link that looks like plain text is not clickable in the user's model. Flat design often removes affordances and must add signifiers back. |
| **Signifier** | An explicit indicator of where an action should happen (a label, icon, arrow, underline), distinct from the affordance itself. When affordances are ambiguous, signifiers disambiguate; when they are strong, extra signifiers add noise. A drag handle is a signifier for a draggable row. |
| **Mental Model** | The user's internal explanation of how a system works, built from prior experience and feedback, which may differ from the designer's conceptual model. Mismatch produces errors that look like user mistakes: an app that auto-saves but shows no "saved" indicator violates the user's file-save model. Feedback and consistent metaphors align the two. |
| **Progressive Disclosure** | Showing only the information and controls needed for the current step, deferring advanced options to later layers. Reduces initial complexity for forms and settings; the pitfall is hiding something a user needs at the moment of decision, which forces hunting. |
| **Hick's Law** | Decision time grows logarithmically with the number of equally likely choices ($T = b \log_2(n+1)$), not linearly with effort. Trimming menu items, grouping choices and recommending a default reduce decision time; a wall of 50 equal options is worse than 5 groups of 10. |
| **Cognitive Load** | The mental effort required to use an interface, split into intrinsic (task), extraneous (interface), and germane (learning) load. Good design minimizes extraneous load (clutter, inconsistent terms, memory demands) while leaving room for the task itself; multi-step wizards reduce intrinsic load at the cost of context. |
| **Recognition over Recall** | Preferring visible options and recent context over requiring users to remember information from another screen. Autocomplete, recent items, and inline summaries reduce errors; asking a user to retype an order ID from a previous page is a recall tax. |
| **Forgiving Undoability** | Designing for mistakes by offering undo, confirmation for irreversible actions, and recovery paths rather than blame. Undo beats confirmation dialogs for reversible actions (fewer interruptions), while destructive irreversible actions need explicit confirmation and maybe typed names. |
| **Jakob's Law** | Users spend most of their time in other products, so they expect yours to work like them. Reusing platform conventions (command palette, settings location, checkout flow) beats inventing novel navigation; innovation should be spent where it differentiates. |
| **Doherty Threshold** | Productivity rises when system response is under roughly 400 ms, keeping both user and machine engaged. Above it, flow breaks; below it, feedback feels instantaneous. The threshold justifies optimistic UI and skeletons for slower work. |
| **Intentional Friction** | Deliberately adding steps or delays where speed would be harmful (destructive actions, legal consent, impulse purchases). The ethical line is intent: friction that protects the user (confirm delete, cooling-off period) differs from friction that obstructs cancellation (see dark patterns). |
| **System Status Visibility** | The first of Nielsen's heuristics: the system always communicates what is happening, within a reasonable time, through appropriate feedback. Progress indicators for long tasks, save states, connection status, and clear errors; an app that silently retries or silently fails feels broken. |
| **Inclusive Flow (WCAG Operability)** | Designing the primary flow so it remains operable by keyboard, screen reader, switch, voice and zoom, not just pointer and vision. Accessibility retrofits are expensive because they change structure; building the flow for the least-typical input from the start (focus order, labels, contrast) is cheaper and better for everyone. |

| **Default Effect (Status Quo Bias)** | The pre-selected option disproportionately determines the outcome, so defaults are a product decision rather than a detail: opt-in versus opt-out changes enrollment dramatically. |
---

## 2. User Research, Discovery and Synthesis

Research answers questions that opinions cannot. The methods differ in whether they generate hypotheses (what problems exist) or evaluate solutions (does this work), and in how much structure they trade for realism.

| Term | Definition and design consequence |
| :-- | :-- |
| **Contextual Inquiry** | Observing and interviewing users in their real environment while they do real work, asking about what they do rather than what they would like. Catches tacit workarounds that lab studies hide (the spreadsheet glued beside the "real" app); it is qualitative, so findings are hypotheses to validate, not statistics. |
| **Generative vs. Evaluative Research** | Generative research explores needs and opportunities before a solution exists (interviews, diary studies); evaluative research tests an existing or prototype solution (usability tests, A/B tests). Doing evaluative research too early answers the wrong question; doing generative research forever never converges. The method must match the decision at hand. |
| **User Journey Mapping** | Visualizing a user's end-to-end experience across stages, actions, touchpoints, emotions and pain points over time. It forces teams to see cross-channel friction a feature list misses; the map is a diagnostic artifact, not a deliverable to admire. |
| **Service Blueprinting** | Extending the journey map behind the scenes with frontstage actions, backstage processes, systems and support processes, exposing where operations fail the experience. A hotel blueprint links "check-in slow" to the front desk process and the PMS system; it is the bridge between UX and operations. |
| **Empathy Mapping** | A workshop artifact capturing what a user says, thinks, does and feels, used to synthesize observations and align the team. Useful as a thinking tool for a specific persona in a specific scenario; generic empathy maps become fiction that nobody tests. |
| **Behavioral Archetypes over Demographic Personas** | Grouping users by observed goals and behaviours rather than age/location fiction, which rarely predicts product usage. "Loads many tabs and abandons carts" is actionable; "35-44, urban, likes coffee" is not. Archetypes come from data and interviews, not brainstorming. |
| **Diary Studies (Longitudinal Research)** | Having participants record experiences over days or weeks in context, capturing behaviour that a one-hour session cannot. Reveals change over time and rare events (notification fatigue, weekend workflows); attrition and self-report bias are the costs. |
| **Card Sorting (Open vs. Closed)** | Asking users to group and label content (open) or sort items into given categories (closed) to infer mental models for information architecture. Open sorting suggests categories, closed sorting validates them; small samples (15–30) suffice for pattern discovery, not statistics. |
| **Tree Testing (Reverse Card Sorting)** | Testing whether users can find items by navigating a text-only hierarchy, isolating the structure from visual design. It answers "is the IA findable" without confounds of styling; failures point at category naming or placement, not at button color. |
| **Affinity Diagramming** | Clustering observations and quotes into themes by similarity, typically bottom-up, to synthesize qualitative data. The clusters are only as good as the raw notes; keeping verbatim quotes attached preserves evidence and prevents the abstraction from becoming guesswork. |
| **Five-Second Testing** | Showing a screen for five seconds and asking what users remember, measuring first-impression clarity and hierarchy. Cheap and brutal for landing pages; it measures impression, not usability, so it complements rather than replaces task testing. |
| **First-Click Testing** | Measuring whether users' first click leads toward success, since first-click accuracy strongly predicts task completion in navigation tasks. Fast to run on static screens and cheap to iterate; a wrong first click usually means the intended path is visually hidden, not that the user is careless. |
| **Think-Aloud Protocol** | Participants verbalize their thoughts while performing tasks, exposing expectations, confusion and mental-model gaps as they happen. Unmoderated variants lose the richness of probing; moderators must avoid leading. The artifact is observed confusion at a specific moment, not a satisfaction score. |
| **Guerrilla Usability Testing** | Quick, informal tests with nearby or readily available participants in a cafe, lobby or online panel. Finds the worst problems in hours; it is not representative and should not decide nuanced trade-offs, but it kills the obviously broken. |
| **Hierarchical Task Analysis (HTA)** | Decomposing a goal into sub-goals and operations as a hierarchy, documenting plans for ordering and failure paths. It turns "book a flight" into a measurable task tree, showing depth, branch points and where errors can occur; it feeds test scenarios and automation opportunities. |
| **Opportunity Solution Tree** | Mapping a desired outcome to opportunities (user needs/pain), candidate solutions and experiments, keeping discovery aligned to one measurable outcome. Prevents solution-first thinking by making the outcome → opportunity → solution chain explicit; abandoned branches are as valuable as kept ones. |
| **Storyboarding & Scenario Mapping** | Sketching the user's scenario step by step with context, goals and emotions before detailed design. Cheap narrative alignment catches "why would they even open this screen" before pixels; it also produces concrete test tasks. |
| **Outcome-Driven Innovation (ODI)** | Structuring discovery around desired outcomes (jobs + measurable success criteria) rather than features, often with quantitative importance/satisfaction surveys. It ranks unmet needs by Ulwick's Opportunity Score `Importance + max(Importance − Satisfaction, 0)` on 0–10 scales, giving a prioritized opportunity space; the risk is over-relying on a survey instrument and ignoring qualitative context. |
| **Jobs-to-Be-Done (JTBD)** | Framing demand as the job a user hires a product to do, with functional, emotional and social dimensions, independent of the product's category. "Get dinner without deciding" competes across restaurants, meal kits and grocery delivery; the job reframes competitors and requirements. Switch interviews reveal the forces driving adoption. |
| **Information Architecture (IA)** | The structural organization, labeling, navigation and search systems that make content findable and understandable. IA precedes visual design: if the taxonomy does not match the user's questions, no amount of styling recovers it. It is validated with tree tests and card sorts. |

---

## 3. Information Architecture, Navigation and Findability

Findability is the probability that a user can locate what they need without being told where it is. These terms name the structures and the failure modes that lower it.

| Term | Definition and design consequence |
| :-- | :-- |
| **Information Scent** | The cues (labels, snippets, icons) that let users judge whether a link or result leads to their goal, guiding them link by link like foraging. Weak scent causes wandering and abandonment; strong scent means labels are written in the user's words, not the org chart's. Search snippets are the scent. |
| **Wayfinding** | How people orient themselves in an environment, knowing where they are, where the destination is, and how to get there, applied to digital navigation. Consistent landmarks, breadcrumbs, page titles and current-location indicators replace physical cues; a user who does not know "where they are" cannot decide where to go next. |
| **Faceted Navigation & Filtering** | Browsing by combining orthogonal attributes (color, size, price range) with counts and zero-result pruning per facet value. Facets must reflect the content and update counts live; a filter combination that returns nothing should be disabled or explained, not silently empty. |
| **Polyhierarchy (Cross-Categorization)** | Allowing content to belong to more than one category simultaneously, as opposed to a strict tree. Real content is multi-dimensional ("running shoes" is both Sport and Footwear); forcing a single parent produces arbitrary choices and unfindable items. Tags/relations model it better than a tree. |
| **Taxonomy vs. Folksonomy** | Top-down expert-controlled classification versus bottom-up user-generated tagging. Taxonomy gives consistency and governance; folksonomy adapts and reflects real language but is messy and gameable. Most systems need a controlled vocabulary with user synonyms layered on. |
| **Displaying Breadcrumb Trails (Location vs. Attribute)** | Showing the path to the current item, either by hierarchy location, attribute trail, or history, each answering a different question. Location breadcrumbs orient ("Home > Docs > API"), attribute breadcrumbs filter ("Girls > Shoes"), history breadcrumbs undo ("Search results"). Mixing them confuses; pick the one matching the user's question. |
| **Hub-and-Spoke vs. Hierarchical Navigation** | Organizing around central hubs with spokes (home → feature → back) versus deep trees with lateral movement. Hubs suit mobile and focused tasks; hierarchies suit large content. Hybrids are common and must keep "return to where I was" reliable. |
| **Deep Linking & URL-as-State** | Encoding application state (filters, tabs, record IDs) in the URL so it can be shared, bookmarked, reloaded and navigated with back/forward. State in memory only breaks reload, sharing and back; state in the URL makes the browser the navigation engine and enables analytics per view. Keep it canonical and stable. |
| **Zero-Results Recovery** | Designing what happens when a search or filter returns nothing: explain, suggest alternatives, relax filters, show near matches, offer a contact path. A dead end is the worst outcome; a useful empty state converts a failure into a next step. It is also a signal that the query or the index needs work. |
| **Query Reformulation & Synonym Mapping** | Expanding or rewriting user queries against known synonyms, stemming and domain vocabulary to improve recall without hurting precision. "laptop bag" should match "notebook sleeve" if the business says so; synonym dictionaries need curation and observability ("what did users search that returned nothing"). |
| **Search Autocomplete & Instant Scoping** | Suggesting completions and letting users narrow scope (category, person, type) while typing. Suggestions reduce keystrokes but must be ranked by intent and reflect real results; suggesting a query with zero results is worse than no suggestion. Scope tokens ("in:inbox") need clear affordances. |
| **Pogo-Sticking Prevention** | Detecting when users bounce between a result and the results page repeatedly and improving snippets, ranking or previews to stop the oscillation. The metric is a symptom of weak scent; fixes include better snippets, highlighted matches, and previews rather than more results. |
| **F-Pattern & Layer-Cake Scannability** | Observed scanning shapes (F-style on text-heavy pages, layer-cake when headings dominate) that inform content hierarchy and line placement. Users scan more than they read, so front-load headings and key phrases; the pattern is descriptive of text pages, and strong visual hierarchy can change it. |
| **Contextual Cross-Linking** | Linking related content inline where it is relevant (a concept to its reference, an error to its fix) instead of only in a menu. Improves discoverability and time-to-answer; the risk is link soup that distracts. Links should be as few as useful and labeled with destination scent. |
| **Navigation Depth vs. Breadth Balance** | Choosing between shallow wide menus and deep narrow trees, trading clicks against choice overload. Hick's Law argues for fewer choices; click counts matter less than certainty per click. Mobile favours shallow breadth, large content favours depth with search. |
| **Spatial Landmarks & Persistent Chrome** | Keeping stable elements (header, sidebar, logo, position) so users maintain orientation while content changes. Chrome that jumps or re-renders destroys spatial memory; persistence is why a shell layout beats full-page navigation for repeat use. |
| **Global vs. Local Navigation Separation** | Distinguishing navigation of the whole product (global) from navigation within a section (local), usually with different visual weight and placement. Mixing them makes users unsure whether a link leaves the section or the app; the hierarchy should mirror the IA, not the team structure. |
| **Findability vs. Discoverability** | Findability is the ability to locate something you know you want; discoverability is surfacing things you did not know existed. Search and IA serve findability; recommendations, empty states and progressive disclosure serve discoverability. A product needs both, measured separately. |
| **Miller's Law (Chunking)** | Working memory handles about $7 \pm 2$ chunks, so grouping items into meaningful chunks increases effective capacity. Phone numbers and card numbers are chunked for this reason; menus, forms and dashboards should group rather than present flat lists. The "magic number seven" is about chunks, not items. |
| **Tesler's Law (Conservation of Complexity)** | Every system has irreducible complexity; a design decides who absorbs it (user, developer, or system). Hiding complexity from the user moves it into defaults, automation or support; it never disappears. The question is whether the user can handle the part left to them. |
| **Peak-End Rule** | People judge an experience largely by its most intense moment and its ending, not the average. Smoothing a stressful peak (error recovery) and ending well (success confirmation, easy exit) improves memory of the whole flow; optimizing only the average misses what is remembered. |
| **Zeigarnik Effect** | Incomplete tasks are remembered better than completed ones, creating a tension toward completion. Progress indicators, checklists and saved drafts exploit it to bring users back; it also explains why abandoned onboarding lingers as mental debt. |
| **Von Restorff Effect (Isolation Effect)** | An item that stands out from its peers is more likely to be remembered. One primary CTA per view, visually distinct; making everything highlighted destroys the effect and the hierarchy. |
| **Serial Position Effect** | Items at the beginning (primacy) and end (recency) of a list are remembered better than the middle. Put critical actions first or last in menus and flows, and repeat the important summary at the end. |
| **Aesthetic-Usability Effect** | Users perceive attractive designs as more usable and are more tolerant of minor issues. It creates bias in testing: a beautiful prototype can mask real problems. Attractiveness buys patience, not correctness, so behaviour must be measured separately. |
| **Paradox of Choice (Choice Overload)** | Beyond a point, more options reduce satisfaction and can increase decision paralysis, especially for unfamiliar, high-effort choices. The evidence is nuanced (context and expertise matter), but defaults, recommendations and progressive disclosure reliably reduce effort; removing options entirely can remove value. |
| **Loss Aversion & Endowment Effect** | Losses loom larger than equivalent gains, and people value things more once they own them. Trials, saved drafts and "your cart" exploit ownership; the same mechanisms become manipulative when used to make cancellation harder than sign-up (see dark patterns). |
| **Goal-Gradient Effect** | Effort increases as the perceived goal gets closer. Showing "3 of 4 done" and pre-filled progress accelerates completion; resetting progress or showing a long tail discourages. |
| **Labor Illusion (Operational Transparency)** | Showing the work being done increases perceived value of the result, so visible processing (matching, comparing, verifying) can improve trust. A flight search that shows "comparing 300 airlines" feels more valuable than an instant unlabeled list; faking it is deception and erodes trust when discovered. |
| **Banner Blindness** | Users learn to ignore anything that looks like an advertisement, including real content styled like one. Promos styled as banners are skipped; important content must look integrated and relevant, not like a billboard. |
| **Change Blindness** | Large changes in a scene go unnoticed when attention is elsewhere or the change is masked. Dynamic updates (price changes, new validation) must be announced and visually anchored; a silently updated total is a correctness bug the user never sees. |
| **Selective Attention (Tunnel Vision)** | Users focus on the task and ignore other elements, even prominent ones. A modal with a second required field outside the focus area is overlooked; place required elements in the attention path, and use focus management for the rest. |
| **Framing Effect** | Equivalent information presented differently changes judgements ("90% survival" vs. "10% mortality"). Use neutral, complete framing for consequential choices (pricing, consent, risk); deliberate framing of the same facts is persuasion, not clarity. |
| **Anchoring Bias** | The first number or option presented disproportionately influences subsequent estimates. Showing an expensive plan first makes the middle plan seem cheap; for user benefit, anchors should be honest references (market price, prior value), not fabricated ones. |
| **Cognitive Fluency** | Information that is easy to process feels truer, safer and more trustworthy. Clear typography, simple sentences and familiar layouts increase perceived credibility; dense legalese on a consent screen makes it feel less trustworthy, not more. |
| **Flow State** | Deep absorption when challenge matches skill, with clear goals and immediate feedback. Games and creative tools aim for it; interruptions, unclear progress and mismatch (too easy/hard) break it. Notifications and onboarding should be designed not to intrude. |
| **Recurring Habit Loop (Cue-Routine-Reward)** | Behaviour repeating through a trigger, a routine, and a reward (with investment deepening the loop). Products use it for retention (streaks, digests); the ethical version rewards genuine value, while variable rewards engineered for compulsion are dark-pattern territory. Reframe habits as user benefit, not engagement metrics. |

---

## 4. Onboarding, Flows, Forms and Multi-Channel Journeys

Flow design answers: how does a new user reach value, and how does any user complete a task without dropping out? The terms below span first-run experience, form mechanics, editing models, notifications and cross-device continuity.

| Term | Definition and design consequence |
| :-- | :-- |
| **Time-to-Value (TTV)** | The elapsed effort until a user experiences the core benefit for the first time, a better north star than sign-up count. Minimizing TTV argues for doing useful work before asking for payment or configuration; a long mandatory setup delays the only moment that proves the product. |
| **Gradual Engagement (Lazy Registration)** | Letting users experience value before creating an account, deferring registration until it is needed to persist work. Increases activation but complicates state ownership and account linking; asking for an account at the first moment of value ("save your result?") converts better than a wall. |
| **Activation Aha Moment** | The first moment a user genuinely understands the value, identified empirically (a behaviour correlated with retention) and engineered into onboarding. Facebook's "7 friends in 10 days" is the canonical example; the aha is a measurable behaviour, not a marketing slogan, and it should be instrumented. |
| **Interactive Walkthroughs vs. Passive Coachmarks** | Learning by doing with staged, contextual tasks versus static tooltips overlaying a screen. Coachmarks are dismissed reflexively and lost on the next screen; interactive tasks teach and produce real progress. Both should be skippable and never block power users. |
| **Blank-Canvas Mitigation (Starter Templates)** | Replacing an empty first screen with templates, examples, or guessed defaults so users start from something. An empty editor is a decision burden; a template demonstrates the product's shape and produces a first success. The risk is template lock-in, so starting fresh must stay easy. |
| **Multi-Step Wizard Framing** | Breaking a long task into steps with progress, back navigation, and validation at each step. Reduces intrinsic load and abandonment, but each step is a place to quit: keep steps few and meaningful, preserve input, and show the whole shape ("step 2 of 4"). |
| **Step-Level Draft Persistence (Autosave)** | Saving form state automatically per step so a reload, error or return later does not lose work. The difference between losing 20 minutes of input and continuing; drafts need conflict handling and a visible "saved" state to be trusted. |
| **Smart Defaults & Context Pre-Filling** | Deriving field values from context (locale, previous choices, account data) so the user confirms instead of enters. Shipping address from the account, country from locale; defaults must be editable and visible, and wrong defaults are worse than empty fields. |
| **Inline Editing vs. Modal Editing Flows** | Editing content in place versus in a separate dialog or page. Inline is direct and preserves context but is harder to validate and cancel; modals isolate focus but interrupt. Choose by the size and risk of the edit, and keep one editing model per object. |
| **Bulk-Action Choreography** | Designing selection, scoping, confirmation, progress and partial-failure reporting for actions on many items. "Delete 300 items" needs a clear selection count, an undo or confirmation, and a result report (280 deleted, 20 failed); silent partial success is the classic bug. |
| **Keyboard-First Power Flows** | Designing the essential journey with shortcuts, focus order and command entry so expert users never need the pointer. Power users are the retention core; shortcut discoverability (hints, cheat sheet, command palette) matters as much as the shortcuts. Accessibility is a side benefit. |
| **Cross-Device Handoff Continuity** | Preserving task state when a user moves from one device to another (phone → desktop) via links, QR codes, or synced state. The user's task outlives the device; handoff reduces repeated setup. It needs a state model that is serializable and conflict-aware. |
| **Omnichannel Consistency** | Keeping terminology, capabilities and data consistent across web, app, support, email, and physical touchpoints. A support agent seeing different state than the user's app erodes trust; consistency is an architectural data problem, not a copy problem. |
| **Graceful Offline Experience** | Designing for degraded or absent connectivity with local reads, queued writes, honest status, and conflict resolution. Users expect the app to keep working in a tunnel; hiding the network behind silent failures is worse than showing "offline, changes will sync". The sync semantics must be explained. |
| **Notification Hygiene & Fatigue Prevention** | Sending only actionable, timely, user-valued notifications with granular control, frequency caps, and priority tiers. Every notification spends the user's attention and risks the mute switch; batching, categories and quiet hours preserve the channel's value. Transactional vs. marketing must be separated. |
| **Digest Aggregation & Batching** | Combining many low-urgency events into one periodic summary rather than individual pings. A weekly digest keeps engagement without 50 interruptions; digests need good ranking and clear sections, or they become ignored noise. |
| **Interruptibility & Quiet Hours** | Respecting the user's context by deferring non-urgent interruptions and resuming tasks after an interruption. Autosaving and resumable state are the technical enablers; a user interrupted by a call should return exactly where they were. Quiet hours are a respect feature, not a growth sacrifice. |
| **Permission Priming (Pre-Prompting)** | Explaining why a permission is needed right before the OS prompt appears, so the system dialog is granted rather than declined forever. A denied OS permission is sticky and costly to recover; priming ("we need notifications to alert you when your order ships") raises grant rates and is honest when the reason is real. |
| **Collaboration Presence & Awareness Cues** | Showing who is here, what they are doing, and where (cursors, avatars, editing indicators) in shared spaces. Presence prevents edit conflicts and creates social accountability; it must degrade gracefully (offline, many users) and never leak more identity than needed. |
| **Conflict Resolution UX** | The interface and policy for what happens when two people or devices change the same thing: last-write-wins, merge, or explicit choice. Silent overwrite is the worst: show what changed, who changed it, and offer merge/restore. The technical policy (CRDT, version vectors) is only half the design. |

---

## 5. UX Writing, Microcopy and Error Recovery

Interface text is part of the interface: it labels actions, explains errors, and sets tone. These terms are the working rules behind clear product language.

| Term | Definition and design consequence |
| :-- | :-- |
| **Microcopy Clarity** | Short, specific interface text (labels, hints, empty states) that tells the user what happened and what to do next. Every word competes with the user's task; "Something went wrong" is noise, "We couldn't save your draft - the file is 40 MB, the limit is 25 MB" is a fix. |
| **Action-Oriented CTA Labeling** | Naming buttons by the outcome they produce ("Create invoice") rather than generic verbs ("Submit", "OK"). "Submit" forces the user to recall what is being submitted and disappears in a page of buttons; the label should complete "I want to ...". |
| **Constructive Error Messaging (What-Why-Fix)** | Errors that state what failed, why, and how to fix it, in plain language, at the right place and time. Field-level messages next to the field with a concrete remedy; blaming the user ("invalid input") without a reason is the anti-pattern. |
| **Blameless Tone in Failure States** | Phrasing errors around the system's inability or the situation, not around the user's mistake. "That code didn't match - check the email and try again" beats "You entered an invalid code"; tone affects whether users retry or abandon. Never be cute in a serious failure (payment, data loss). |
| **Front-Loading Key Information** | Putting the most important words first in labels, messages, and headings, since users scan. "Payment failed - your card expired" starts with the outcome; "Your card expired, which caused the payment to fail" buries it. |
| **Plain-Language Readability** | Writing at a level and structure that the audience can read once: short sentences, common words, one idea per paragraph. Legalese and jargon slow comprehension and hide decisions; readability metrics are rough guides, and user testing with real users is the check. |
| **Terminology Consistency (UX Glossary)** | Using one term for one concept across UI, docs, errors, and support. Switching between "project", "workspace" and "folder" for the same thing makes users think they are different. Maintain a UX glossary like the domain glossary. |
| **Voice vs. Tone Modulation** | A stable brand voice (who you are) that flexes tone by context (celebratory, serious, error). A playful voice is fine for empty states and wrong for failed payments; tone modulation is what makes a voice feel appropriate rather than flippant. |
| **Contextual Help & Just-in-Time Tooltips** | Help delivered at the moment and place of need (tooltips, inline hints, "learn more"), rather than documentation far away. Reduces recall and tab-switching; the pitfall is overusing tooltips for essential information, which touch users cannot hover. |
| **Empty-State Coaching** | Using the zero-data screen to explain value and offer a first action, rather than showing nothing. A blank table with "No data" wastes the moment; a good empty state says what will appear here and offers "Create your first X" or a template. |
| **Confirmation Dialog Precision** | Making confirmations specific: name the object, the consequence, and the default safe action. "Are you sure?" trains users to click OK; "Delete 12 invoices permanently? [Delete] [Cancel]" with the destructive action demoted prevents accidents. |
| **Humanized Formatting (Relative Dates & Units)** | Presenting machine values in the user's mental units ("2 hours ago", "1.2 GB"), with exact values available on demand. Relative time is scannable, absolute time is auditable; show both where it matters ("2 hours ago · 21:51"). Locale affects formats - don't hard-code them. |
| **Honest Waiting States (Determinate vs. Indeterminate)** | Showing real progress when it is known, an activity indicator when it is not, and an estimate only when it is honest. A fake 90% bar that sticks is worse than an honest spinner; for long jobs show what is happening ("uploading 3 of 12 files") and allow backgrounding. |
| **Dead-End Elimination (Graceful Recovery)** | Ensuring every error, 404, 403, expired link or failed checkout offers a concrete forward path. A 404 with search, a link home, and a report button beats a bare "Not found"; recovery paths are cheap and the alternative is abandonment. |
| **Transparent System Boundaries & Capabilities** | Being explicit about what the system can and cannot do, what it knows, and when it is uncertain, especially for AI features. "I can't access your email from here" prevents false expectations; for AI, stating limits and uncertainty is a trust requirement, not a disclaimer. |
| **Localization-Ready Copy Architecture** | Writing strings so translation works: no concatenation, full sentences with placeholders, context notes, plural and gender handling, room for expansion. `"Delete " + n + " items"` cannot be translated; ICU MessageFormat with plural rules and translator context can. Text expansion (German ~30%) breaks fixed-width layouts. |

---

## 6. Usability Evaluation, Metrics, Accessibility and Ethical UX

A design is a hypothesis. These are the instruments that test it, the numbers that summarise it, and the ethical boundaries that constrain what you may do to reach them.

| Term | Definition and design consequence |
| :-- | :-- |
| **Nielsen's 10 Usability Heuristics** | A checklist for evaluation: visibility of status, match with reality, user control, consistency, error prevention, recognition over recall, flexibility, minimalist design, error recovery, help. Heuristic evaluation is cheap and catches obvious violations, but it is expert judgement: pair it with real user tests. Each heuristic should map to a concrete observed problem. |
| **Cognitive Walkthrough** | Stepping through a task as a novice would, asking at each step: will they try the right action, notice it, interpret feedback correctly, and progress? It predicts learnability failures without users; the perspective must be genuinely novice, not the designer's informed one. |
| **System Usability Scale (SUS)** | A 10-item validated questionnaire scoring perceived usability 0–100 (a composite, not a percentage), benchmarkable across products. Cheap, reliable and comparable (68 is average, 80+ good), but it measures perception, not task success, and cannot diagnose what is wrong. |
| **Task Completion Rate & Time-on-Task** | The fraction of users who complete a task and how long it takes, the core behavioural usability metrics. Completion rate is binary per user (success/partial/failure must be defined), and time-on-task only makes sense for successful attempts; together they expose effort trade-offs. |
| **HEART Framework** | Google's metrics framework: Happiness, Engagement, Adoption, Retention, Task success, each mapped to goals, signals, and metrics for a product area. It forces linking UX goals to measurable signals; the chosen metrics must be leading indicators of user value, not vanity counts. |
| **Rage Clicks & Dead Clicks Telemetry** | Detecting rapid repeated clicks on an element (rage) or clicks on non-interactive elements (dead), signals of affordance and responsiveness failures. Captures real frustration at scale without surveys; it needs de-noising (double-click habits) and should route directly to fixes, not just dashboards. |
| **Funnel Drop-Off & Friction Analysis** | Measuring the conversion between steps of a flow and diagnosing where and why users abandon. Drop-off localizes the problem, but the why needs session context, error rates, and qualitative follow-up; optimizing a step in isolation can move the problem downstream. |
| **Session Replay Ethics & Synthesis** | Recording and reviewing anonymized user sessions, balancing insight against privacy and the sheer noise of raw replays. Mask sensitive fields by default, obtain consent where required, and synthesize patterns rather than watching individuals; replay is a diagnostic tool, not surveillance. |
| **A/B Testing with Guardrail Metrics** | Comparing variants on a primary metric while monitoring guardrails (latency, crashes, revenue, accessibility) so a local win does not hide a systemic loss. A 2% conversion lift with 10% more errors is a loss; guardrails and pre-registered metrics defend against p-hacking and novelty effects. |
| **Novelty Effect & Change Aversion** | Early metric inflation from novelty (or deflation from aversion to change) that fades, biasing short experiments. Measure over weeks, check retention not just clicks, and beware of conclusions from a one-week celebration spike. |
| **Curb-Cut Effect (Universal Design)** | Accommodations designed for one group often benefit everyone (the sidewalk curb cut helps wheelchairs, strollers, and luggage). Captions help in noisy rooms and quiet ones; accessibility investments are general quality investments, not charity. |
| **Disability Spectrum (Permanent, Temporary, Situational)** | Framing disability as a spectrum: permanent (blindness), temporary (eye infection), situational (bright sunlight, noisy train). Everyone is in the spectrum at some point, which justifies designing robustly: high contrast helps everyone in sunlight. It reframes accessibility from "them" to "all of us". |
| **Neuroinclusive Design** | Designing for varied attention, sensory processing, executive function and communication styles (reduced motion, plain language, predictable layouts, no surprise modals). Benefits the majority: predictable structure and fewer distractions help everyone; "inclusive" is the baseline, not a special mode. |
| **Assistive-Tech Parity (Screen Reader Flow)** | Ensuring the primary flow is fully operable and comprehensible via screen reader, keyboard, switch or voice, with correct semantics, focus order, and announcements. Semantic HTML and ARIA only where needed; a visually perfect flow with unlabeled divs is unusable for AT users and fails WCAG. Test with real AT, not just an automated scan. |
| **Deceptive Patterns (Dark Patterns) Rejection** | Recognizing and refusing manipulative patterns: forced continuity, confirmshaming, roach motel, hidden costs, fake urgency, obstruction. They optimize short-term metrics at the cost of trust and often violate law (FTC, EU DSA). The test: would the user still choose this if they understood exactly what it does? |
| **Symmetric Consent & Cancellation Parity** | Consent, sign-up and cancellation should be equally easy and clear: one click to subscribe, one click to leave; no phone-only cancellation. The asymmetry (signed up online, cancel by phone) is a dark pattern and increasingly illegal; parity is the honest default and a retention strategy that relies on friction is not retention. |
| **Calm Technology Principles** | Technology that informs without demanding attention, moving between the periphery and the center only when needed (Weiser & Case). Ambient status (a light, a badge) respects attention; interruptive toasts for everything is the opposite. Calmness is a feature under interruption. |
| **Privacy-by-Design UX (Transparent Control)** | Making data collection visible, purpose-bound, and controllable in the flow, not buried in settings or a policy no one reads. Just-in-time permission reasons, visible indicators, easy revocation, and minimal collection. Consent must be informed and symmetric; hiding the off switch is a dark pattern. |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Optimistic save declares success before the server refuses the write**

- **Naive assumption / failure mode:** An inline-editing flow (§4) paints the change immediately and shows a saved state, assuming the server will accept it because the client validated the same rules locally.
- **Mechanism and observable signal:** The server rejects the write minutes later with a version conflict (another device edited meanwhile), and the silent discard violates system status visibility (§1) — observable as support reports of vanished edits and a conflict-telemetry spike while the client-side save-success rate stays at 100%.
- **Production practice and trade-off:** Queue the mutation with its base version, render saving, saved, and conflict as three distinct persistent states, and resolve conflicts with an explicit merge choice rather than overwrite — the trade-off is visible-state complexity and occasional interruption against losing user work invisibly.

**Case 2: A novelty-driven A/B lift hides an accessibility regression**

- **Naive assumption / failure mode:** A variant showing a 5% conversion lift in week one is shipped, because the guardrail dashboard (latency, errors, revenue) shows no breach.
- **Mechanism and observable signal:** Early lift is partly novelty effect (§6), and the unsegmented guardrails average away a cohort that cannot complete the new mandatory confirmation step by keyboard or screen reader — observable as assisted-technology task completion collapsing in segmented funnel data while aggregate conversion peaks.
- **Production practice and trade-off:** Pre-register segmented guardrails by input modality, run the experiment past the novelty window, and check retention rather than first-week clicks — the trade-off is a slower ship decision against shipping a conversion win that excludes a user cohort and decays anyway.

**Case 3: The permission prompt fires before there is value to justify it**

- **Naive assumption / failure mode:** Asking for notification permission at first launch maximises the chance of reaching users, assuming a declined prompt can simply be re-asked later.
- **Mechanism and observable signal:** The operating-system prompt is sticky — a launch-time request with no demonstrated value is declined and, on most platforms, cannot be re-presented in-app, so even genuinely transactional notifications (shipment, security alerts) never arrive — observable as grant rate by prompt-timing cohort and a permanent delivery-failure segment in telemetry.
- **Production practice and trade-off:** Prime the permission in context at the moment of value (§4 permission priming) and defer registration until work needs persisting, accepting fewer early notifications — the trade-off is a smaller reachable audience on day one against a durable, consenting channel for the messages that matter.

## Expert and Niche Boundary Cases

- **Server-fast, perception-slow flows — Trigger:** the backend answers in 300 ms but mobile round-trip plus render pushes perceived feedback past the roughly 400 ms Doherty threshold (§1) on slow networks. **Observable signal:** abandonment and rage clicks concentrate in the low-bandwidth segment while desktop metrics stay clean. **Blast radius:** the entire mobile funnel, invisible in aggregate latency. **Decision/containment rule:** move feedback to the client with optimistic UI and honest skeletons, and measure perceived latency per network segment. Proof: non-executable — perceived-latency thresholds are human-factors measurements; `../examples/` checks that the terms are taught, not timing behaviour.
- **Choice overload at facet scale — Trigger:** a filter surface presents dozens of equally weighted facets and values flatly, stacking Hick's Law decision cost on Miller's Law chunking limits (§§1, 3). **Observable signal:** first-click accuracy drops and zero-results searches rise in tree-test and funnel data despite a complete index behind the UI. **Blast radius:** findability for the long tail of the catalogue. **Decision/containment rule:** group facets into chunks, recommend a default path, and progressively disclose the remainder. Proof: non-executable — decision-time growth is measured with users and tree tests, not modelled in `../examples/`.
- **Cancellation parity as a legal boundary — Trigger:** sign-up is one click in-app but cancellation requires a phone call, the asymmetry defined in §6 symmetric consent. **Observable signal:** complaint volume and regulator attention rather than product metrics; churn metrics may even improve briefly. **Blast radius:** trust plus exposure under consumer-protection regimes that mandate symmetric cancellation. **Decision/containment rule:** make cancellation the same modality and step count as enrolment, regardless of short-term retention effect. Proof: non-executable — the constraint is normative and legal, with no executable model; `../examples/` verifies the vocabulary only.
- **Locale expansion breaks fixed layouts and plural rules — Trigger:** a launch localisation expands strings by roughly 30% (German) into fixed-width controls, and count strings are built by concatenation instead of ICU plural rules (§5 localisation-ready copy). **Observable signal:** truncated call-to-action labels in screenshot QA and grammatically wrong plural forms for locales with few, many, and other categories. **Blast radius:** every locale beyond the source language, concentrated in the highest-intent controls. **Decision/containment rule:** localise with full-sentence ICU MessageFormat, budget layout room for expansion, and screenshot-test the longest locale before release. Proof: non-executable — truncation and plural correctness are rendering and locale-data properties outside `../examples/`.

## Continuity

- **Previous module:** [Module 29: Design Vocabulary I](29-design-vocabulary-i-software-system-architecture.md) ends at the interface primitives; this module continues into the human-side vocabulary those interfaces must serve.
- **Next module:** [Module 31: Canonical Designs V](31-canonical-designs-v-production-deltas.md) returns to production compositions where the regime, polling, and presence decisions named here become load-bearing.
- **Study path:** [STUDY-PATH.md — Stop 7 practice shelf](../STUDY-PATH.md#stop-7-practice-shelf-by-archetype) places this module on the **Scaling, patterns, and vocabulary** archetype route; its mastery-ladder row is in [§2.2](../STUDY-PATH.md#22-practice-shelf-modules-19).
- **Cross-track ownership:** [css · Module 15 §9: Accessibility and Resilience](../../../languages/css/modules/15-ui-engineering-vocabulary.md#9-accessibility-and-resilience) owns web-platform accessibility mechanics; this module adds only the product-level operability framing in §1.
- **Cross-track ownership:** [css · Module 15 §5: Components and Interaction States](../../../languages/css/modules/15-ui-engineering-vocabulary.md#5-components-and-interaction-states) owns component and state vocabulary; this module adds only the flow, journey, and evaluation language around those components.

## Interview Drill

**Q1. Distinguish affordance, signifier and mental model with a concrete failure.**
<details><summary>Model Answer</summary>

An **affordance** is a possible action suggested by an object's properties (a raised shape can be pressed). A **signifier** is an explicit cue marking where the action happens (a label, an underline, an icon). A **mental model** is the user's belief about how the system works. Failure case: a flat text row that is actually clickable has no signifier, so even though clicking is an affordance of a pointer, the user's mental model ("text is not a button") blocks discovery. The fix is a signifier (hover state, chevron, link styling), not a louder color.
</details>

**Q2. When would you deliberately add friction?**
<details><summary>Model Answer</summary>

When speed would cause irreversible harm or an uninformed decision: destructive actions (type the repo name), payments and consent (review step), impulse commitments (cooling-off), and irreversible sharing. The ethical test is whether the friction protects the user's stated interest. Friction that blocks cancellation, hides pricing or shames a decline is a dark pattern, not intentional friction.
</details>

**Q3. Tree testing vs. card sorting: which question does each answer?**
<details><summary>Model Answer</summary>

**Card sorting** asks users to group/label content, answering "what categories make sense?" - it is generative for IA. **Tree testing** gives users a text-only hierarchy and asks them to find things, answering "can users find X in this structure?" - it is evaluative. You sort first to propose the IA, then tree-test to validate it, and only then build navigation. Testing visual design before this wastes the test on styling confounds.
</details>

**Q4. What is the difference between the Peak-End Rule and averaging satisfaction over a flow, and what does it imply for error handling?**
<details><summary>Model Answer</summary>

Peak-End says remembered experience is dominated by the most intense moment and the ending, not the mean. Implication: a checkout that is average except for one terrifying error and a confusing ending is remembered as bad. So invest in the peak (fast, clear error recovery) and the end (confirmation, receipt, easy exit) rather than polishing the middle. It also warns that a great average cannot compensate for a terrible peak.
</details>

**Q5. Your completion rate is 80% but SUS is 45. What do you investigate?**
<details><summary>Model Answer</summary>

The two disagree because they measure different things: completion is behavioural success (with partial/assisted completions defined?), SUS is perceived usability. Investigate: (1) how completion was defined and measured - assisted completions, retries, time-on-task and error counts; (2) which tasks or steps drove SUS down via item-level analysis; (3) qualitative observations of frustration despite success; (4) segment differences. A common cause is users succeeding after much effort or with anxiety - that is still a usability problem, since retention suffers even when the task completes.
</details>

**Q6. Why is "lazy registration" often better for activation, and what does it cost architecturally?**
<details><summary>Model Answer</summary>

It removes the upfront commitment wall so users experience value first, which raises activation and reduces abandonment (the account request lands at the moment of value: "save your work"). Architecture cost: anonymous state must be persisted and later migrated/merged into an account, with conflict and security handling (session ownership, avoiding account takeover on claim), plus analytics that join anonymous and authenticated identities. The UX benefit has to justify that state complexity.
</details>

**Q7. Give the strongest argument against aggressive notifications and the strongest for them.**
<details><summary>Model Answer</summary>

**Against:** attention is finite and a notification borrows the user's focus; irrelevant or frequent pings cause fatigue, muting, and uninstalls, and optimizing short-term re-engagement degrades long-term trust. **For:** timely, actionable, user-valued events (your order shipped, a teammate mentioned you) are genuinely helpful and are often the only channel that reaches the user in time. The synthesis is not fewer notifications but higher precision plus user control: transactional separated from marketing, frequency caps, quiet hours, and digests for low urgency.
</details>

**Q8. What makes an error message "constructive"?**
<details><summary>Model Answer</summary>

It answers **what happened**, **why**, and **what to do next**, in the user's words, at the point of failure, without blaming. Concrete: "We couldn't save your changes - the file is 40 MB, but the limit is 25 MB. Remove an attachment or upgrade your plan." Fields: specific cause, preserved user input, one clear recovery action, and a technical detail hidden but available. Never discard the user's work, and never make them re-enter it.
</details>

**Q9. A/B test shows a 5% conversion lift but the variant adds a mandatory 2-step confirmation. What guardrails decide whether to ship?**
<details><summary>Model Answer</summary>

Check whether the lift is real and durable: test duration and novelty effect, segment consistency, and guardrails - task time, error rate, support contacts, refund rate, retention, accessibility (can AT users complete it?), and mobile completion. A lift in paid conversion with higher cancellation or more support load may be a mirage. Also ask whether the added friction is honest (confirming a destructive action) or manipulative (obstructing cancellation): the latter should be rejected regardless of the metric.
</details>

**Q10. Explain the Curb-Cut Effect and why it reframes accessibility as quality.**
<details><summary>Model Answer</summary>

Accommodations built for one group benefit many: curb cuts help wheelchairs, but also strollers, luggage and deliveries; captions help deaf users and anyone in a noisy or silent room. The reframing matters because accessibility is often treated as a compliance tax for a minority, when it is actually robustness across the human spectrum (permanent, temporary, situational). Teams that design for the edge tend to produce simpler, more resilient interfaces for everyone, and the legal requirement (WCAG/ADA/EAA) is the floor, not the goal.
</details>
