# Aleph Design System

> **Living document.** The authoritative inventory of visual primitives
> in Aleph, plus the structural-debt ledger for ad-hoc CSS, magic
> numbers, and duplicated styling patterns. Visual counterpart to
> `architecture-audit.md`.
>
> **For future Claude sessions:** when the user asks "what's next?" or
> when about to add a visual primitive (chip, button, empty state,
> color, spacing decision), **read this file first**. The "Remediation
> backlog" is prioritized and status-tracked. Update it as items
> ship — never delete shipped items; mark them `(✅ shipped <date>)`.

Last full inventory: 2026-05-08 (D0 shipped same day).

---

## Why this exists

Same logic as `CLAUDE.md` rule §10 ("decorate, don't duplicate") —
applied to styling rather than behavior. Local-optimization pressure
produces parallel CSS classes for the same conceptual primitive
(chips, buttons, empty states) and hardcoded color/spacing magic
numbers scattered across stylesheets.

The architecture audit enforces single-renderer-per-block at the
behavior layer. This document enforces single-primitive-per-visual-
concept at the styling layer. Both are the same principle, applied at
different altitudes.

---

## Token layers

Status legend: ⚪ not extracted · 🟡 partial · ✅ extracted.

Tokens are defined in `packages/desktop/src/styles/tokens.css` and
imported once at app entry (`src/main.tsx`).

### Colors ✅ (D0, partial — load-bearing tokens; long-tail deferred)

Extracted in D0 (2026-05-08). Most-used semantic tokens shipped;
long-tail one-off greys / shadows / niche reds remain as literals
and are tracked under "Duplicates inventory" for a follow-up sweep.

| Token | Hex | Used as |
|---|---|---|
| `--color-accent` | `#6366f1` | Primary accent (links, active chips, focus borders) |
| `--color-accent-strong` | `#4f46e5` | Hover / active variant |
| `--color-accent-deep` | `#4338ca` | On tinted background |
| `--color-accent-bg` | `#eef2ff` | Default chip / pill background |
| `--color-accent-bg-hover` | `#e0e7ff` | Tinted bg hover |
| `--color-accent-bg-strong` | `#ddd6fe` | Multi-flag active |
| `--color-accent-bg-faint` | `#f5f3ff` | Faintest tint (hover-only) |
| `--color-accent-border-focus` | `#c7d2fe` | Focused input/select border |
| `--color-text-strong` | `#111` | Strong primary text |
| `--color-text` | `#333` | Default body text |
| `--color-text-muted` | `#6b7280` | Subdued text |
| `--color-text-subdued` | `#9ca3af` | More subdued (greyer) |
| `--color-text-faint` | `#aaa` | Faintest hint / placeholder |
| `--color-bg` | `#fff` | Page background |
| `--color-surface-2` | `#f0f0f0` | Secondary surface |
| `--color-surface-3` | `#fafafa` | Tertiary surface |
| `--color-border` | `#e5e7eb` | Default border |
| `--color-border-soft` | `#e0e0e0` | Softer variant |
| `--color-border-strong` | `#d1d5db` | Stronger variant |
| `--color-error` | `#b91c1c` | Error |
| `--color-error-text` | `#c0392b` | Error text variant |
| `--color-warning-bg` | `#fef3c7` | Warning chip bg (today/now date constants) |
| `--color-warning-text` | `#92400e` | Warning chip text |

**Long-tail deferred** (in "Duplicates inventory"): `#999`, `#888`,
`#666`, `#bbb`, `#ccc`, `#ddd`, `#1a1a1a`, `#007aff`, `#ef4444`,
`#1f2937`, various `rgba()` blends.

### Spacing 🟡 (defined; replacements deferred)

Tokens defined in `tokens.css`. Bulk replacement in `outliner.css`
deferred — context-dependent (same `4px` is used as padding,
margin, gap, top/left positioning, transforms). A future sweep will
replace with semantic context.

| Token | Value |
|---|---|
| `--space-1` | 2px |
| `--space-2` | 4px |
| `--space-3` | 6px |
| `--space-4` | 8px |
| `--space-5` | 12px |
| `--space-6` | 16px |
| `--space-7` | 24px |
| `--space-8` | 32px |
| `--space-gutter` | 28px (outliner indentation step) |

In use today: `paddingLeft: 'var(--space-gutter)'` for the
"+ Add property" row in TagView.

### Radii ✅

| Token | Value | Where |
|---|---|---|
| `--radius-sm` | 6px | Chips, inline-link pills |
| `--radius-md` | 10px | Inputs, icon buttons, default rounded surfaces |
| `--radius-lg` | 14px | Larger panels, popovers |
| `--radius-pill` | → `--radius-lg` | Panels that were "pills" before the rebuild |
| `--radius-round` | → `--radius-full` (999px) | Circular avatars / dots |

### Typography ✅ (rebuilt 2026-10-05, D46)

One set of tokens by role, in `tokens.css`, and nothing in the CSS writes a
size, weight, line height, tracking or face of its own
(`type-tokens.test.ts` fails when one comes back). Rebuilt in C1
(`docs/plans/code-and-type.md`): before it, every size had two names, 47
values bypassed the tokens, and one weight in use was never defined.

**Three numbers drive every size.** `--type-base-size` (15px) and
`--type-ratio` (1.25) give the steps, each rounded to a whole pixel so text
stays crisp; `--type-scale` (1) multiplies the base, and the icon scale with
it, for a text-size setting later. Change one and everything follows in
proportion: at a scale of 1.2 the body is 18px and the title 31px
(measured).

| Role | Size | Line height | Tracking | For |
|---|---|---|---|---|
| `--type-caption-*` | base ÷ ratio = 12px | 1.4 | 0.006em | Counts, chips, metadata, breadcrumbs. The floor: nothing is smaller. |
| `--type-body-*` | base = 15px | 1.5 | −0.004em | Rows, controls, all UI |
| `--type-heading-*` | base × ratio = 19px | 1.3 | −0.013em | Section headings, the search box |
| `--type-title-*` | base × ratio^2.5 = 26px | 1.385 (a 36px line) | −0.021em | The one page title, hoisted or a section's |
| `--type-code-*` | 0.92em of its line | 1.5 (inline: `--leading-none`) | — | Code, inline and in blocks |

**Inline code** (C2): the code face at `--type-code-size` on `--code-ground`
(ink at 7%, so it reads on any ground and in both themes from one
declaration), `--radius-xs`, its ground repeated on each line it wraps to.
Its two backticks stay in the text, transparent, and `--tracking-code-mark`
(−0.38em) narrows each to about 3px: they are its side padding, and the
caret stops inside and outside each edge. Its line is its glyphs'
(`--leading-none`), so a row with code keeps a plain row's height (26.5px,
measured), and it takes the line's weight from the bundled faces, never a
synthesized bold.

**Code blocks** (C3): the code face at `--type-code-size` and
`--type-code-leading` on `--code-ground`, `--radius-sm`, padded
`--space-3` by `--space-4`, lines wrapped. The bullet and the row's badges
sit on the first code line: the row's `--row-first-line-center` is the
code's, and the bullet's toggle drops by the padding. Eight colours,
`--code-keyword`, `-string`, `-number`, `-comment`, `-title`, `-type`,
`-attr` and `-meta`, each a `light-dark()` pair from GitHub's Primer syntax
hues, three light ones darkened (measured on the code ground: 4.5:1 and up
in both themes, the comment the quietest at 4.6), painted over the text by
the browser's highlight API
(`::highlight(code-*)`). The language and the copy button sit at the
ground's top right on hover, at the caption size in `--ink-faint`, on a
ground of their own over a long first line. A hoisted code block's code
takes the title's place at the body size.

Weights: `--weight-regular` (400), `--weight-medium` (500),
`--weight-semibold` (600), chosen per use, with any role. Two line heights
have no role: `--leading-none` (1) for a box sized to its glyph (a chip, a
button, a tick) and `--leading-label` (1.2) for a one-line label in a row of
fixed height. `--tracking-caps` (0.04em) opens up small-capitals labels.

**Faces.** `--font-ui`, the platform's own UI font (SF on macOS), for
everything; `--font-code`, IBM Plex Mono, for code, bundled with the app
(`@fontsource/ibm-plex-mono`, regular and medium, loaded in `main.tsx`; the
browser loads only the character ranges a page uses, the Latin regular being
15KB, and makes no network request). These two tokens are the only places a
face is named.

Floors, set 2026-09-25: node text is 15px; secondary UI (breadcrumbs,
calendar navigation, controls, metadata) may go to 12px and nothing goes
below. Buttons and selects (`primitives.css`) sit at the caption size,
beside the outline, never at its size. Form controls inherit the page font
(`global.css`); Chromium's default for them is 13.33px Arial.

**Note text** (added 2026-09-26, O6): a block's note is user content set
below its row at the caption size in `--ink-muted`, the one place user
content sits at 12px. It reads as a caption to the row above it, and it
stays legible: `--ink-muted` measures 7.1:1 on light and 6.6:1 on dark,
where `--ink-faint` is 3.3:1 on light, below the 4.5:1 12px text needs.
Under a hoisted or calendar title it takes the body size. `.block-note` in
`outliner.css`.

### Icons ✅ (added 2026-09-15, Fluent since 2026-09-29)

Every UI icon is a **Fluent UI System Icon**, drawn by `<Icon name size
filled?>` (`components/Icon.tsx`) from a committed set of path data
(`src/assets/icons/fluent-icons.ts`). The manifest beside it names each icon
with the sizes and variants in use; `pnpm icons` regenerates the set from
`@fluentui/svg-icons` at the pinned version, and `fluent-icons.test.ts` fails
when the two disagree. `name` and `size` are typed off the set, so an icon it
lacks fails the typecheck. Regular is the default; **Filled** marks the
sidebar's current section. Outliner bullets are not icons (`BulletShape`,
D30); the tag chip and the graph's tooltip draw the tag bullet's glyph
(`TagIcon`).

**Size.** An icon draws at 1em, so the surrounding `font-size` sizes it, from
the scale below. Fluent draws each icon per size, 12, 16, 20 and 24px, and
`size` picks the drawing nearest the pixels it gets: 16 for `--icon-sm` and
`--icon-md`, 20 for `--icon-lg`, 12 in a chip or a disclosure. Where Fluent
has no drawing at that size (the half-filled circle for Auto), the
next one up.

**Disclosure and selects.** A disclosure is a chevron pointing right that
turns down as it opens (`DisclosureToggle`, over `--motion-quick`), never a
solid triangle. A select shows Fluent's chevron down (`Select`), drawn over
its right padding, since a select can't hold an icon. The select fills
`Select`'s wrapper, so a layout that stretches the wrapper (a grid column,
as in View…) stretches the box, and the chevron stays inside it. A breadcrumb's
separator is a 12px chevron right in `--ink-faint` (the bar's and a
References entry's); the suggestion rows' crumb stays one string with a
text `›`, since it is cut short with an ellipsis.

**Optical centring.** In a tag chip the tag and the remove cross sit 1px
below the chip's middle, where the lowercase name's letters are.

Icons are square and sized by `font-size`, which is how every icon in the app
came to be sized off the **type** ramp. `--text-lg` was a 17px literal that no
text used and five icons did — a type token in name only. When the ramp
moved, the window chrome moved with it, and the titlebar ended up rendering
its icons at body-text size: smaller than the sidebar's.

Icons now have their own scale. It is not an alias of the text scale, and
sizes step up with the **surface's** importance, not with its text.

| Token | Value | Where |
|---|---|---|
| `--icon-xs` | 12px | Inside a chip or beside a caption: a chevron, a dismiss, a task's tick (2026-10-05) |
| `--icon-sm` | 15px | Sits on a line of text — the workspace chevron |
| `--icon-md` | 17px | Sidebar rows, menu steppers, panel headers |
| `--icon-lg` | 20px | Window chrome, where the glyph *is* the control; the search box's magnifier |
| `--icon-xl` | 24px | A button its icon carries, on the setup screen (2026-10-05) |

Each is multiplied by `--type-scale` (2026-10-05), so a larger text size
takes the icons along; the values above are at a scale of 1.

`--text-lg` is gone; nothing referenced it but icons.

Two invariants worth keeping:
- `.sidebar-item-action` ≤ `.sidebar-item-icon`. The Today button's vertical
  padding is cancelled by a negative margin, so its **font-size** is what it
  contributes to the row. Let it exceed the section icon and the Calendar row
  changes height when the button appears — the defect `sidebar-metrics.test.ts`
  exists for.
- Titlebar controls are square. `.titlebar-btn` is declared in
  `primitives.css`, which loads last; a size set in `outliner.css` loses
  silently, which is how the original 17px declaration there became fiction.

### Motion ✅ (added 2026-09-29)

The motion language from the polish plan (`docs/plans/ui-polish.md` §2),
taken with its questions 3 and 4 on 2026-09-29. Seven rules; the second and
third are the direction's rules 3 and 4 below. Code cites them as "motion
rule N".

1. **Typing is still.** Nothing animates because of a keystroke inside a
   row's text: characters, caret moves within the row, text selection, a
   row growing as its text wraps, a link turning into a pill.
2. **Motion answers an action.** A user action or an arriving result starts
   motion. Nothing loops except the caret. Whatever an outline row's hover
   changes switches instantly. A row travels only in the commit of an edit
   (`useRowTravel` in `DataVersion.tsx`, the row's `layoutDependency`), and
   so does the References section, as one piece; a view loading, a list
   arriving after its rows, a filter or a navigation puts rows in place
   without travel. A collapse moves no row either: what collapses (a row's
   children, a disclosure's panel) shrinks and grows on a tween and pushes
   what is below (`CollapsibleBody`, 2026-09-29); opening, it grows once
   what it reveals has loaded (`RevealGate`, 2026-10-05). A switch of view
   cross-fades the main column into a view that has loaded (D45).
3. **The moved thing carries the move.** A structural change animates the
   row that moved; the container it lands in appears at full size, silent.
4. **Arrive at base, leave at quick.** Entrances take `base`; exits take
   `quick`. Something the next view replaces has no exit: the new view is
   the answer. A row an edit brings fades in while the rows below spring
   aside; a row it takes away leaves a space that closes on the row spring,
   pushing the rows below, while its picture fades (D43).
5. **Travel springs, state tweens.** Anything that goes somewhere (position,
   size) moves on a spring; opacity and colour tween on the tokens. A spring
   from rest starts gently and settles without an edge, so a held Tab or
   Cmd+Shift+↓ flows from move to move, where the `ease-out` tween leapt to
   full speed at each press. Measured 2026-09-29, five presses 110 ms apart:
   the largest frame-to-frame change of speed fell from 9.9 px to 3.4 px, and
   the top speed from 10.4 to 5.8 px a frame. motion starts every layout
   animation from rest (`velocity: 0` in its projection code), so a row
   still slows at each hand-off: velocity is not carried from one press to
   the next, as the plan had assumed. At a fast key repeat (40–70 ms) both
   curves show single frames of 11–14 px as the commits land.
6. **Ambient is quick or instant.** Focus, selection, press and hover change
   instantly or over `quick`. No springs, no travel.
7. **Reduced motion keeps the meaning.** Travel and scale stop. Fades stay,
   at `quick`, since a dissolve still says what changed.

| Token | CSS | JS (`lib/motion.ts`) | For |
|---|---|---|---|
| quick | `--motion-quick` 120ms | `MOTION.quick` | Ambient state, exits, fades |
| base | `--motion-base` 180ms | `MOTION.base` | Entrances, fades |
| slow | `--motion-slow` 280ms | `MOTION.flow` | Slow fades: the graph's backdrop, the clone warning leaving |
| row spring | `--motion-travel` 400ms with `--ease-spring` | `SPRING.row`: `visualDuration` 0.18, no bounce | A row that moves; in CSS the sidebar, the drop line, the graph's toggle knob |
| view spring | none | `SPRING.view`: 0.22, no bounce | The hoist title's morph |
| mark | `--motion-mark` 600ms | none | The wash undo and redo leave on what they changed (D44); kept whole under reduced motion |

`visualDuration` is when a spring looks finished; its tail runs on unseen.
`--ease-spring` is `SPRING.row` sampled into a `linear()` curve, and the
400ms is its run to rest, so the pair is always written together:
`var(--motion-travel) var(--ease-spring)`. JS fades take `tween()`, which
caps them at `quick` under reduced motion.

**Reduced motion.** `--motion-base` and `--motion-slow` fall to `quick`, and
`--motion-travel` to 0. Keyframes that move as they fade (`aleph-pop`,
`aleph-leave`, `aleph-expand`, the tooltip's and the clone warning's) are
redefined as fades under the same query, beside their definitions. In JS,
`MotionConfig reducedMotion="user"` stops transforms and layout, and
`tween()` keeps the fades short.

**No literal durations.** Three stay, each for its reason: the drawn caret's
blink under reduced motion (1.06 s, the system caret's rate), the bell's
320 ms (D25), and the caret's breath, on its own tokens (D24).

### Tag colours ✅ (D33, added 2026-09-29; Carbon palette 2026-10-01)

Twelve named colours, one per tag ([`plans/tag-colours.md`](./plans/tag-colours.md)).
Since 2026-10-01 the swatches are IBM Carbon's categorical palette, entries
01–12, as fixed hexes per theme: the first palette's OKLCH wheel (twelve
hues at one lightness) left cyan, blue and indigo hard to split in small
areas, and Carbon separates same-hue entries by lightness grade instead.
The name is written into the user's file (`:COLOR: teal`); the six retired
names (orange, amber, lime, indigo, violet, rose) read as their Carbon
replacement at load (`normalizeTagColorName`, a bijection: maroon, yellow,
aqua, navy, purple, pink) and the next save writes the current name.

| Token | Light | Dark | Used as |
|---|---|---|---|
| `--tag-purple` … `--tag-navy` | `#6929c4 #1192e8 #005d5d #9f1853 #fa4d56 #570408 #198038 #002d9c #ee538b #b28600 #009d9a #012749` | `#8a3ffc #33b1ff #007d79 #ff7eb6 #fa4d56 #b05551 #6fdc8c #4589ff #d12771 #d2a106 #08bdba #4671b7` (each token is one `light-dark()` pair, resolved by the reading element's colour scheme; the tooltip, D26's inverted surface, flips its scheme and with it the whole palette) | The swatches, in Carbon's order 01–12 (purple, cyan, teal, magenta, red, maroon, green, blue, pink, yellow, aqua, navy). In the dark set, maroon and navy are Aleph's own (2026-10-07): Carbon pairs them with its palest tints, Red 10 and Cyan 20, which read as a near-white pink and a pale sky, and its deep reds and blues fall to 2.2:1 on the dark surface. They take the lightness of purple, teal and pink and a low chroma, `oklch(0.56 0.12 24)` and `oklch(0.55 0.12 260)`, which keeps them apart from red, pink and blue by at least the gap between cyan and blue, the set's closest pair. Contrast on the surface: seven hold 4.5:1 and up per theme; the rest sit at Carbon's graphics floor (light: cyan, red, pink, yellow, aqua at 3.2:1; dark: purple, teal, pink, maroon and navy at about 3:1) — the lightness spread that buys distinctness costs the old uniform text floor. The fixed hexes no longer rise with `--chrome-s`. |
| `--tint-soft` | 32% | 42% | A solid bullet glyph at rest: the tint mixed this far into `--surface` (lands on `--accent-edge`'s lightness). |
| `--tint-press` | 22% | 26% | A line glyph on hover or on the focused row: the tint mixed this far toward `--ink` (lands on `--accent-hover`'s step). |
| `--tag-wash-mix` | 10% | 14% | The chip's wash: the tint this far into `--surface` (lands on `--accent-wash`). |

Every derived step is a `color-mix(in oklab, …)` toward `--surface` or
`--ink`: oklab holds the hue against the dark surface's own cast, and a
blend of several tags desaturates toward the ink ramp at the tag lightness,
so two tags can't impersonate a third (an oklch mix of red and cyan lands on
violet). No mix toward the accent: the palette adapts to the chrome's tint
through the surface every step is mixed with. Each rule reads
`var(--tag-tint, var(--accent))`, so a surface with no tint keeps the
accent's look.

---

### Attachments ✅ (A1+A2, added 2026-10-02)

`--attachment-preview-max-height: 280px` bounds the inline image preview
under a row and the sole-image row's default size (`.attachment-preview`,
`.attachment-image`, `docs/plans/attachments.md`, decided 2026-10-02).
The chip in the text is `.file-chip` (see the `<Chip>` inventory below),
on `--color-accent-bg` with `--radius-xs`, its thumbnail 14px. Image
corners are `--radius-sm` with a `--color-border-soft` hairline. A2's
surfaces ride the existing tokens: the hover menu's buttons
(`.attachment-image-btn`, 24px, `--overlay-glass` + `--overlay-blur`
like every frosted surface, D38; two of them — the image itself is the
lightbox trigger, `cursor: zoom-in`), the resize thumb
(`.attachment-image-thumb`, 6×36px, `--radius-full`, shown on hover over
`--motion-quick`), the figure's open and close through `CollapsibleBody`
(the portal's motion), and the lightbox (`.attachment-lightbox`, the
frosted pair over the whole window at z-index 1200, one step above
`.overlay-surface`'s 1100). The unsized figure floors its image at 96px
so the menu always fits. File-drop targeting reuses row DnD's
`.outliner-dnd-indicator` rule and `.outliner-dnd-drop-on` box, so the
two drags read as one system. Settings › Storage (A3) adds
`.settings-storage-row` and `.settings-storage-note` on the existing
settings-field grammar, no new tokens. A selected chip
(`.file-chip[data-selected]`, 2026-10-04) wears the pill's selected
dressing — `--color-accent` fill, `--surface` text, the caret hidden
beside it — so the two atomic inlines read as one selection model. A
chip whose figure is open (`data-open`) wears the same fill for as long
as the figure shows, several at once; only the keyboard's traversal
selection hides the caret.

## Primitives (catalogued, not implemented)

Each primitive consolidates 2–6 parallel CSS rule sets. Sketches what
the unified API looks like; consolidation tracked in the remediation
backlog.

### `<Chip>` ⚪ — biggest single consolidation

Today's parallel rule sets, all rendering "small rounded pill with
text + optional remove/click affordance":

| Class | Where | Notes |
|---|---|---|
| `.block-tag` | Outliner rows, hoist titles | Icon + remove + name; the whole chip opens the tag (D27) |
| `.search-clause-chip` | Search filter value chips, a date's among them (D85) | Read-only, with remove |
| `.property-decoration-chip` | Type chip + multi flag on property defs | Read-only or click |
| `.search-clause-quick-chip` | Today/now quick-add buttons | Outline-only style |
| `.tag-schema-add` | "+ Add property" button | Half-chip, half-button |
| `PillWidget` + `.date-property-trigger` | Date value in property cells (D83) | The pill every pill is; the trigger in its `after` slot opens the picker |
| `.file-chip` | Attachment links in row text (A1, 2026-10-02) | Mini thumbnail (images) + file name; atomic in the editor like a pill; click/expand is A2 |

Proposed variants on a single `<Chip>`:
- `tone`: tinted | outlined | warning | muted
- `removable`: yes/no
- `interactive`: navigate-on-click | open-on-click | static
- `icon`: optional leading icon

This is **R6** in the architecture audit. Closing R6 = consolidating
all of the above.

### `<EmptyState>` ⚪

Today's parallel placeholders:
- "Pick a date" (date property cell and search date clause — the words inside `DatePickerTrigger`, `.date-property-trigger--empty`) Since 2026-10-09 (review) an empty Date field's add-row carries the same words as its placeholder (`AddBlockRow`, `.outline-item-add-placeholder`), unless the definition's note gives it a line, and the click that makes the value opens the picker on it.
- "no properties yet" (search clause property select)
- "No values yet" (search clause value picker)
- "No blocks tagged X yet" (tag view, `.outliner-empty`)
- "(unknown)" / "(empty)" sentinels scattered in PropertyValue rows

Each is a one-off `<div>` or `<button>` with bespoke styling
(sometimes italics, sometimes muted color, sometimes both).

Proposed: `<EmptyState>` primitive — subdued text, never italics,
optional CTA. One rule set.

### `<Button>` ⚪

Today: ad-hoc styling per call site. The hoist-title save button,
clause-add buttons, "Add" property submit, "+ Tag", "+ Property",
"Today" / "Tomorrow" navigation buttons (calendar nav), the bullet's
own click-target — each is its own treatment.

Proposed variants: `primary` | `secondary` | `ghost` | `icon-only`.

### `<TextInput>` ⚪

`.block-tag-input`, `.search-clause-input`, the contentEditable
hoist-title and outline rows. The contentEditable pattern is its own
beast (already partially primitive via `block-editor-input`); plain
`<input>` patterns drift more.

### `<Select>` ⚪

`.search-clause-property-select`, `.search-clause-op-select`,
`.tag-schema-type-select` (now `.property-decoration-chip` for the
type chip), the boolean `true/false/—` select in search clauses.
Native `<select>` with shared styling.

### `<ConfirmDialog>` 🟡 *(added 2026-09-24)*

Exists as a component (`ConfirmDialog.tsx`). The app's first modal — tag
deletion is the first gesture that destroys data the user cannot see from
where they are standing (deleting `#album` on the Tags page strips it from
twelve blocks elsewhere). The second caller (O7, 2026-09-26) is deleting a
top-level Library row that something uses: its places, mentions and values
turn to plain text elsewhere. Same shape — a title, the counts in
sentences, one destructive button — so it stayed a component and did not
grow into a modal system. **Revised 2026-10-14**: a default set on a field
in use asks "Fill 2 empty idade fields with 13?" (TASKS.md, Properties &
tags), the first caller that writes rather than deletes, so its button is
`.btn--primary` (`destructive` off); still a title, counts in a sentence
and one button.

Paints through `.overlay-surface`, so it is not an eleventh hand-painted
panel; its own CSS says only what makes it a dialog rather than a popover —
a backdrop, centring, a width, and a `transform-origin: center` so the pop
does not lurch in from a corner. Its buttons are `.btn` / `.btn--danger`;
it has no opinion about what a button looks like.

Deliberately NOT a modal system: no stacking, no focus trap beyond the
initial focus, no promise-returning `confirm()`. When a second caller turns
up, that is the moment to decide what a dialog means here — on the evidence
of two, not one.

### `<SegmentedControl>` ✅ *(added 2026-09-24)*

`components/buttons/SegmentedControl.tsx`. Its first two callers were the
Tags / Properties switcher, which replaced two sidebar entries with one,
and the Library's "All · Orphans (N)" filter (O7). The switcher went on
2026-10-14, when Tags and Properties became two sections.

Generic on the option id, so a caller keeps its own union type through
`value` and `onChange`. ARIA radiogroup: one tab stop for the group,
arrows move the selection, `aria-checked` carries the state.

Labels only, no icons, until a caller asks for them. `Icon`'s names are
typed, so a segment could carry one; the icon font's scanner, which could
not see a name passed through a prop, is gone.

Paints a sunken track (`--surface-sunken`) with the selected option
raised by surface colour alone. No `box-shadow`: a lift would read as a
floating panel, which is what `surface-ratchet.test.ts` reserves for
`.overlay-surface`.

Keeps its own width in any layout (`width: fit-content`). A column's
children and a grid's cells stretch by default, which spread the track
with the options huddled at its left: the theme switch in Settings, fixed
there alone, then View…'s Completed (2026-10-09). The rule lives on the
primitive now, and the Settings-only rule is gone.

### `<Switch>` ✅ *(added 2026-10-14, D92)*

`components/buttons/Switch.tsx`. A yes-or-no: the graph options' toggle
made the one switch, used there and everywhere in Settings. A `button` with
`role="switch"`: Space flips it, a wrapping `<label>` passes its clicks on.
A two-option `SegmentedControl` over on/off or show/hide is a switch.

### Settings layout ✅ *(added 2026-10-14, D92)*

`components/settings/SettingsLayout.tsx`: `SettingsPage` › `SettingsGroup`
› `SettingsRow` (and `SettingsEmpty`). Every Settings section is built from
these and draws no row, label or note of its own; `settings-layout.test.ts`
fails a section that does. The rules, in D92: label and description on the
left, the control on the right; a yes-or-no a `Switch`, two to four choices
a `SegmentedControl`, a row's own remove a trash icon with a tooltip; a
wide control stacks under its label; a group's actions sit under it. A new
section is an entry in `SECTIONS` (`SettingsPane.tsx`) and a component.

### `<DisclosureToggle>` 🟡

Already exists as a component (`DisclosureToggle.tsx`). Stays —
consolidates a real pattern. Documented here so it doesn't get
re-implemented.

---

## Duplicates inventory (today's reality)

Beyond the primitive duplications above, miscellaneous drift caught
during inventory:

- ~~**Two breadcrumb components**~~ — ✅ one since 2026-10-06:
  `Crumbs.tsx`, with a compact form for References entries. Audit V5/R5.
- **Border-radius bias** — pills use 12px, inputs use 4px, chips use
  3px. Inconsistent visual language.
- **Inline `style={{...}}`** — scattered throughout (e.g.
  `style={{ paddingLeft: '28px' }}`). These bypass the stylesheet
  entirely; a token sweep needs to find and replace them too.
- **Italic for "subdued/placeholder"** — used once
  (`.date-property-value.is-empty`, removed on inventory). Pattern
  not used anywhere else; flagged and corrected before adoption
  could spread.
- **Long-tail color one-offs** (post-D0): `#999` (9), `#888` (5),
  `#666` (5), `#bbb` (3), `#ccc` (6), `#ddd` (2), `#1a1a1a` (6),
  `#007aff` (5), `#ef4444` (3), `#1f2937` (3) — additional grey
  shades and niche colors not folded into the D0 token set. Many
  could collapse into existing tokens (`#999` ↔ `--color-text-muted`?)
  or warrant new tokens. Defer to a follow-up sweep that decides
  case-by-case.
- **Inline-style spacing literals** (post-D0): 15 occurrences of
  `style={{...}}` in `.tsx` files; most are dynamic (positioning,
  transforms, computed widths), but a few are static spacing values
  that could use tokens. Worth a focused pass after token coverage
  expands beyond colors/typography/radii to spacing.
- **Two menu-item rule sets** — `.block-context-menu-item`
  (`outliner.css:298`) and `.app-menu-item` (`primitives.css`) describe
  the same row: flex, full width, left-aligned, base type, rounded, a
  hover wash. They differ only in padding, gap, radius and which
  generation of token they name — the older one still says
  `--color-text` and `--color-surface-2` where the newer says `--ink`
  and `--surface-hover`. The *container* was consolidated when the
  profile menu landed (D9); the row was not, because the block menu's
  full range — icons, labels, shortcuts, dividers, destructive and
  disabled states — could not be brought on screen to compare before
  and after, and a shared row is not worth an unverified change to the
  menu every right-click opens. Consolidate into one `.menu-item` in
  `primitives.css` with the two as thin decorations, and note that
  `primitives.css` loads *after* `outliner.css`, so the per-menu deltas
  have to move with it or they will lose on equal specificity.
- **Compound color values** (`rgba()` blends): not extracted in D0.
  E.g. `rgba(99, 102, 241, 0.15)` is "accent at 15% alpha" — needs
  either dedicated tokens (`--color-accent-glow`, `--color-accent-fade`)
  or `color-mix()` with the base token. Decide when D1 (`<Chip>`)
  forces consolidation.

---

## Remediation backlog (prioritized)

| Item | Status | Sketch |
|---|---|---|
| **D0**. Extract design tokens | ✅ shipped 2026-05-08, **rebuilt 2026-09-11** | Rebuilt as a SEMANTIC layer with the old literal names kept as aliases. That is what made dark mode possible without rewriting 3,145 lines: every `var(--color-text)` already in the codebase now resolves through the theme. Zero raw colour literals remain outside the token definitions — the long tail of `#999`/`#888`/`#1a1a1a`/`rgba()` blends is gone. |
| **D1**. `<Chip>` primitive (= audit R6) | ✅ shipped 2026-09-11 (CSS layer) | One definition with `muted` / `warning` / `outline` tones; the seven parallel rule sets alias onto it. Component consolidation can follow with no further visual change. |
| **D2**. `<EmptyState>` primitive | ✅ shipped 2026-09-11 (CSS layer) | Subdued, never italic, optional CTA. |
| **D3**. `<Button>` primitive | ✅ shipped 2026-09-11 (CSS layer) | Default / primary / ghost / danger / icon. Every control presses half a pixel and darkens when held. |
| **D4**. `<TextInput>` primitive | ✅ shipped 2026-09-11 (CSS layer) | Sunken at rest, raised on focus, with an accent ring. contentEditable stays the editor primitive. |
| **D5**. `<Select>` primitive | ✅ shipped 2026-09-11 (CSS layer) | Native `<select>` with a hand-drawn arrow in `currentColor`, since the platform one cannot be themed. |
| **D6**. Dark mode | ✅ shipped 2026-09-11, **toggle added 2026-09-14** | `docs/archive/fixes-and-improvements.md:100`. Follows the OS, overridable per `[data-theme]`. The override is now reachable: Appearance in the profile menu, with three states rather than two so "Auto" (named "Match system" until 2026-10-05) stays selectable — a binary switch silently opts the user out of their machine's own light/dark schedule the first time they touch it, with no way back. `useTheme` owns the preference; `main.tsx` applies the stored one before React mounts so the window never paints light for a frame on a dark desktop. |
| **D7**. Typeface | ✅ revised 2026-09-25 | The platform UI face (SF on macOS), named once in `--font-ui`. Instrument Sans was set on `body` on 2026-09-11 but never rendered in the app: `.app-layout` still set `system-ui`, which won everywhere under it. Only portaled popovers sit outside `.app-layout`, and their buttons took Chromium's own button font (also SF) until 97485cd made controls inherit, at which point the `#` popup showed Instrument Sans alone. The override and the self-hosted font files are gone; SF is what the app has always looked like. |
| **D8**. Component extraction | open | The CSS layer above establishes the system; the React primitives can now be extracted one at a time with no visual delta. |
| **D9**. Menu surface (`.app-menu`) | ✅ shipped 2026-09-14 | The profile menu joins the shared "surfaces that appear" rule for border, background, shadow and the pop, and declares only what genuinely differs: its width, padding, right-hand transform origin and stacking. `ContextMenu` owns behaviour and not looks — it *replaces* its class rather than composing one — so a caller's class is the whole surface, and restating the treatment there is exactly the drift this ledger exists to catch. |
| **D11**. Window chrome — one frosted band, content beneath it | ✅ shipped 2026-09-22 | The titlebar's material hung off the button row, so it stopped at the sidebar and again 12px short of the right edge: two seams in what should read as one surface. It is now `position: fixed`, spanning the window, and `.app-main` runs the full `100vh` with the chrome offset as *padding* rather than a margin — content genuinely scrolls under the glass instead of being clipped 8px below it, which is the only thing that gives the material something to frost. The band fades in only once something is under it. Its height is one variable, `--chrome-band` on `.app-layout`, registered via `@property` so `src/lib/chrome.ts` reads a length and not a `calc()` string; the five places that must keep clear of the bar — marquee hit-testing, DnD autoscroll, the expand/collapse viewport heuristic, popup flipping, the graph's fit — read it from there rather than restating the arithmetic. `chrome-metrics.test.ts` pins the derivations. |
| **D12**. Icons get their own scale | ✅ shipped 2026-09-22 | Material Symbols are sized by `font-size`, so every icon in the app was sized off the *type* ramp. `--text-lg` was a 17px literal that no text used and five icons did — a type token in name only — so when the ramp moved the window chrome moved with it and the titlebar rendered its glyphs at body-text size, smaller than the sidebar's. `--icon-sm/md/lg` now step up with the *surface's* importance, not with its text, and `--text-lg` is gone. See the Icons table for the two invariants this leaves behind. |
| **D15**. Overlay floor — a portal primitive paints its own surface | ✅ shipped 2026-09-24 | `:where(.overlay-surface)` gives background, border, shadow, `z-index: 1100` and the pop to every overlay `ContextMenu` or `PortaledAutocomplete` renders. Zero specificity, so a caller that paints itself (`.block-context-menu`) still wins on every property it sets. Both primitives used to do `className={className}` — a REPLACEMENT — which left `.settings-popover` as unpainted, unstacked geometry with the outline showing through it. Guarded by `e2e/overlay-surface.spec.ts`, which asserts computed style rather than markup. |
| **D16**. Surfaces that still paint themselves by hand | mostly resolved 2026-09-24 | Audited nine candidates, one agent each, adversarially verified. FOUR were genuine duplicates and are consolidated: `.block-context-menu`, `.search-clause-suggestions`, `.mention-autocomplete`, `.calendar-date-picker` — each had declared the floor's own values under alias token names (`--color-bg` IS `var(--surface)`; `--color-border-soft` IS `var(--rule)`), so the deletions were pixel-identical and are pinned by computed-style assertions. THREE differ on purpose and are documented exceptions: frosted glass (`.graph-controls`, `.clone-edit-warning`), an inverted tooltip (`.graph-tooltip`), a dragged row (`.outliner-dnd-ghost`). TWO are not floating surfaces (`.workspace-setup-card`, `.property-tray`); the tray is resolved 2026-09-25 — a bare row of dashed chips aligned with the property table, off the legacy surface list. What is left needs a decision rather than a refactor — see [`plans/surface-consolidation.md`](./plans/surface-consolidation.md). Enforced by `src/styles/surface-ratchet.test.ts`. |
| **D13**. Settings rows + the `◦` settings bullet | ✅ shipped 2026-09-23 | A property definition's Type / Multi / Values / Suggest saved, as rows inside the outline instead of chips on the right. Synthesised rows take a distinct hollow bullet (custom SVG, like every outliner bullet — never a Material Symbol) and muted label, and offer none of a block's affordances; the `Options` container below them is real and keeps the ordinary bullet. The value is a word you click, opening a `ContextMenu` popover — no new surface primitive, D9's menu container covers it. Deleted five chip components in exchange. **Revised 2026-10-12** (TASKS.md, Properties & tags): a value typed in place, a text or number field's Default, is `.settings-row-input`, drawn as the word: no border or ground, the row's face, `--ink`, as wide as it holds (`field-sizing: content`), "None" as its placeholder; the word's `--accent-wash` under the pointer and while it holds the caret, and no focus ring, the caret saying it, as in a row. |
| **D14**. `required` as a word on the binding row | ✅ shipped 2026-09-23 | Replaces a right-aligned `!` / `∘` chip. Quiet until the row is hovered, warn-coloured when required. Nothing is right-aligned on a property row any more, which was the program's opening complaint. |
| **D17**. The sidebar is a region of the window, not a card on it | ✅ shipped 2026-09-24 | `docs/archive/fixes-and-improvements.md:27`, revisited against macOS 26. The sidebar was a 12px-inset card with a 14px radius and `--shadow-lg`, floating over a window painted edge to edge by `.app-layout`. It is now full bleed — corner to corner down the left edge, one hairline on its right — and translucent for real: the window is created with `vibrancy: 'sidebar'` and a transparent `backgroundColor`, so what shows through is the desktop, blurred by macOS. CSS cannot do that; `backdrop-filter` can only reach page content, and there was none behind the sidebar, so the old `--glass` was a flat tint pretending. Three consequences worth keeping straight: (1) `.app-layout` no longer paints — the opaque page moved to `.app-layout::before`, a fixed layer starting at the sidebar's right edge, because a background on the layout itself is the one thing a translucent sidebar cannot have behind it; (2) `body` is transparent for the same reason, so every region that must be opaque now paints itself; (3) `.sidebar-titlebar` takes `--chrome-band` rather than `--titlebar-height`, which is what keeps the first row where it was once the panel's top edge moved up by 12px. The rows follow the platform too: the accent moved from the *selected* row to *every* icon, and selection is a mono fill (`--surface-selected`) plus a semibold label. That sets aside "the accent is rare" in one place on purpose — a fixed list of four destinations, where colour is identity and not state — and it is the reading that survives the window losing focus, when macOS greys the material out under it. New tokens: `--glass-thin` (the third and thinnest glass, for the one surface with a native material behind it) and `--surface-selected`. `.sidebar` left the `surface-ratchet` allow-list, since it no longer paints a shadow. |
| **D18**. Workspace switcher rows | ✅ shipped 2026-09-24 | The sidebar trigger's menu reuses D9's `.app-menu` surface through `ContextMenu`, so it adds no popup primitive. What it adds: `.workspace-menu` (300px, grows from the top-left under a left-hand trigger), a two-line `.app-menu-item` variant for name over folder, a hover/focus remove button (`.recent-workspace-forget`), and `.app-menu-separator`. Revised 2026-09-28: the rows carry no path tooltip, since the folder under the name tells two files apart; the open workspace's tick sits in the remove button's slot, so the two line up; and a Show in Finder button (`.recent-workspace-reveal`, the `folder_open` glyph) sits just before that slot, on hover or focus, for every file still there. `RecentWorkspaceRow` is the one row for both the menu and the "Workspace not found" screen. The separator restates `.block-context-menu-divider`'s values; it joins the `.block-context-menu-item` / `.app-menu-item` pair in the duplicates inventory until the block menu moves onto `.app-menu`. |
| **D19**. Labelled add row | ✅ shipped 2026-09-24 | `AddBlockRow` gains an optional `label`: words beside the `+`, where a list has more than one place a row can go (a tag page's "Add field" / "Add template content"). The same row primitive, no new component; `.outline-item-add-label` takes the editor's top padding and leading so it sits where a row's text sits, in `--ink-faint`, darkening with the `+` on hover. `docs/plans/tag-property-creation.md`, S3. |
| **D20**. Fields picker entries | ✅ shipped 2026-09-24 | On the mention popup's surface and item rules. Name left; type (and "on N #tag blocks") as a muted `--ink-faint` word on the right, never a chip — the revived `.property-name-suggestion` layout. A bound entry is greyed and inert (`.field-candidate.is-bound`); Create sits last in the accent. `docs/plans/fields-property-picker.md`. |
| **D21**. The shared picker | ✅ shipped 2026-09-25 | `components/picker/`: `PickerPopover` (a search box over a list, on `PortaledAutocomplete`, so D15's floor paints it) and `ChipPicker` (chips plus a `+ <noun>` trigger). Search-clause values and tags use it, and so does `move to…`. `.search-clause-suggestions` / `.search-clause-suggestion` became `.picker-popover` / `.picker-item`; O2b added `.is-muted` entries (an option nobody uses), `.picker-item-row` / `.picker-item-meta` for a count on the right in `--ink-faint` (a word, never a chip), `single` mode, and `chip--muted` for a stale chip. Inside `.search-clause-values` a chip grows downward and breaks inside its text (a value can be a paragraph); a clause row keeps grip, clause and remove on one line and wraps inside the clause; clause fields and a clause's date pill sit at `--text-small`, like the selects beside them; a chosen entry takes a check mark, and the keyboard row is `.is-active`, so the two states no longer share one background. The empty line lost its italic. `docs/plans/o2-popover-picker-consolidation.md`. |
| **D22**. Home, and the Library's orphans | ✅ shipped 2026-09-26 | O7, `docs/plans/o7-home-and-library.md`. No new primitive. **Home** is a sidebar destination, first, with Material Symbols `home`. **The orphan marker** is a trailing "Orphan" chip on the row (`chip chip--muted row-inline-chip`, class hook `.library-orphan-chip`), through the row's `trailingChips` decoration like the type-mismatch chip; the tooltip says why ("Nothing links here, and it has no place outside the Library"), and the row's text stays at full strength. **The filter** is `SegmentedControl` in `.library-filter` under the Library title; it scrolls with the list. An empty Orphans list is one `.outliner-empty` line, "No orphans.". **Revised 2026-10-14** (your Inbox): the filter is the first row of the Library's View… panel, Show, All · Orphans (N) (`LibraryFilterRow`, a `.view-panel-row`), and `.library-filter` is gone; while Orphans is on, the View button carries its dot and the view chip under the title reads "Orphans". **The Library root has no `+` row**, since the Library files itself. **Move to…** offers Today and Home by default and never the Library. Deleting a used Library row asks through `ConfirmDialog`. |
| **D23**. Task checkbox and the count of finished tasks | ✅ shipped 2026-09-26 | O8, `docs/plans/o8-task-blocks.md`. **The checkbox** (`TaskCheckbox`, `.task-checkbox`) is a new control: a 14px box with a `--ink-faint` 1.5px edge and `--radius-xs` corners, the accent edge on hover, filled `--accent` with the `check` glyph in `--accent-on` when ticked. It sits between the bullet and the text, its centre on the row's first text line (`--row-first-line-center`), and is 18px beside a hoisted title. The bullet beside it stays the custom SVG. **A finished task** is struck through (`--ink-faint` line) and drawn in `--ink-muted`. **The count** ("2/5") is a word in `--ink-faint` at `--text-small`, drawn as `::after` on the row's text from `data-task-count` (a row's text cell passes it down as `--task-count`), so it follows the last word and wraps with it; inline-block, so a struck row doesn't strike it. No chip. **The tick** (U2, 2026-09-29): the check draws in, left to right, over `base` once the fill's `quick` fade is in, as a `clip-path` transition on a glyph that is always rendered, so a row that loads already done doesn't replay it. The strike-through and the muted ink fade in over `quick`; an open task (`.has-task`) carries no line, only a transparent line colour, so the tick draws the line and fades its colour in from there, and the transition sits on the done state alone, so a row becoming a task never fades a line out of its text colour. (Until 2026-10-10 the open task carried the line itself in transparent ink, and a text selection and the tag wave, which both ignore that ink, showed it struck through.) Unticking takes the check and the line at once, and under reduced motion the check appears at once. |
| **D24**. The caret | ✅ shipped 2026-09-28 | `docs/plans/ui-polish.md` §3. Every caret is the accent (`--caret-color`) and breathes: it fades to `--caret-floor` (12 %) and back over `--caret-breath` (1.2 s), ease-in-out. Since 2026-10-06 the breath is iA Writer's and the hold 350 ms (D47). The native caret does it with `caret-animation: manual` and a keyframe on `caret-color` (`aleph-caret-breathe`, global.css), on the focused editor only, since a `caret-color` loop on every row would restyle the outline each frame. The drawn caret (`.pill-caret`) breathes on opacity with the same tokens. Typing or moving the caret holds it solid for 600 ms (`useCaretHold`, `data-caret-hold`), as the system caret does. Under reduced motion both blink as the system draws it. A rule that hides the caret says `animation: none` beside `caret-color: transparent`, because an animation beats a declaration. The open item, a 3 px rounded caret, shipped as D47: the caret is drawn everywhere now, and the colour, breath and hold above carry over. |
| **D25**. The visual bell | ✅ shipped 2026-09-28 | `docs/plans/ui-polish.md` §5, U2 item 6. A gesture refused on purpose (Tab on a first row, Enter, Backspace or Delete at the top of the Library, Shift+Tab at the root, a move past the end of a list, Shift+Enter under a value that is no node; since your third look of 2026-10-09, every no-op indent, outdent and move: Tab or Shift+Tab on a value, Shift+Tab on a value's first row, a move past the ends of a field's values, Tab, Shift+Tab or a move on a listing row, and a move the main process refuses, such as out of a tag's Template) shakes its row: `aleph-bell`, 320 ms on the `ease-in-out` curve, on the CSS `translate` property so it composes with the `transform` motion writes during a layout animation. `lib/row-bell.ts` sets `data-bell` on the row (a data attribute, so a re-render's `className` can't strip it) and lets a running shake finish, so a held key shakes once per cycle. Under reduced motion, a brief `--accent-wash` on the row. The boundary at the very top of the outline stays silent, so holding Backspace doesn't shake the first row. No message: a toast or status line is a new primitive and waits for its own entry. |
| **D26**. The tooltip | ✅ shipped 2026-09-28 | Every `title` in the app shows in one tooltip, the graph's inverted one: `--ink` behind `--color-surface-3` text, `--radius-lg`, `--text-sm`, 280px at most, `--shadow-md`. One rule in primitives.css serves `.app-tooltip` and `.graph-tooltip` (the ratchet's inverted-tooltip exception now names both). `TooltipLayer`, mounted once, takes over native tooltips with no change at the call sites: while the pointer is on a titled element, that title and every title around it move to `data-tip`, so Chromium has nothing to show, and they come back when the pointer leaves. A title that repeats the element's own text, shown in full, is not shown (a breadcrumb crumb that fits; one cut short still shows its whole label). It shows after 600 ms of rest, at once for 400 ms after the last one closed (moving along a row of controls), below the element or above it near the window's foot, clamped 8px from the edges. It fades in over `--motion-quick` with a 2px drop and closes at once on a press, a key, a scroll or the pointer leaving; above every overlay (z-index 1200). |
| **D27**. The tag chip on hover | ✅ shipped 2026-09-28 | `TagChip`, one component for a row's tags and a hoisted title's. The whole chip opens the tag, and its name takes no underline. On hover the remove cross takes the icon's slot outside the fill, and the fill shrinks to the name: the chip's own background goes, and a `::before` layer paints `--accent-wash` from after the cross, since a background can't start partway into its box with rounded ends. The left padding moves to the cross's right (`--space-3`), so the chip keeps its width and the name stays put. The read-only chip in suggestion rows is unchanged. `e2e/tag-chip.spec.ts`. **Revised 2026-09-29:** the tag icon and the cross share one slot, 4px from the chip's edge and 4px before the name (`--space-2` both), so the cross takes the icon's exact place and neither the name nor the slot moves; the tag's ink is 5px from the name and the cross's 6px, where they were 3px and 10px. The fill starts at the slot's end. The cross is `--danger`, `--danger-hover` under the pointer. The read-only chip takes the same slot, scaled (3px, 3px). **Revised 2026-10-07:** the cross is `--ink-muted` while the chip is hovered and `--danger` under the pointer, so a pass over a chip no longer flashes red. |
| **D28**. Chrome takes no selection | ✅ shipped 2026-09-28 | `body` sets `user-select: none`, and `:where([contenteditable]:not([contenteditable='false']), input, textarea)` sets it back to `text`, at zero specificity so a rule that turns selection off on one editor (a pill row) still wins. A drag or Cmd+A selects only what a person types into; labels, headings, breadcrumbs, menus and portaled overlays never show a selection, as in a Mac app. The two dozen per-element `user-select: none` rules that predate it still stand and are now redundant outside editors. `e2e/chrome-selection.spec.ts`. |
| **D29**. Overlays arrive and leave | ✅ shipped 2026-09-29 | `docs/plans/ui-polish.md` §5, U2 item 4. Every overlay grows from the point it was summoned from (the click, the caret, the trigger's edge) and leaves back towards it: its host sets `transform-origin` there and `--pop-dy` to the side it opened on (`popFrom`, `lib/overlay-motion.ts`), so a menu clamped at the window's edge or an autocomplete flipped above the caret still comes out of its anchor. In, `aleph-pop` over `base`; out, `aleph-leave` over `quick` (a fade and a 0.97 scale). **Leaving is an inert copy.** When an overlay primitive unmounts (`useOverlayLeave`, in `ContextMenu`, `PortaledAutocomplete`, `CalendarDatePicker`, `ConfirmDialog`, `GraphNodePreview` and `GlobalSearch`), a clone of it plays the leave and removes itself, while React removes the live overlay at once as before. No call site changed, and focus, blur cleanup and outside clicks behave as they did. The clones play in one closed shadow root in `<body>`, inert and hidden from assistive tech, which carries a copy of the page's rules; every overlay is `position: fixed`, so a clone computes the same styles and sits where its overlay sat (measured against the live overlay: no difference but the live one's focus ring). No lookup reaches into a closed root, so `document.querySelector`, the focus keeper and Playwright see the overlay gone at once: the first build kept the clone beside the overlay, and a spec that reopened a picker while its clone faded failed on two `.picker-search` inputs. A clone keeps its scroll offsets and starts no animation of its own. The search scrim and the confirm backdrop fade in and out; the blur's radius never animates. Under reduced motion both directions are fades at `quick`. |
| **D30**. The bullet glyphs | ✅ shipped 2026-09-29 | From the Figma sheet "Aleph node bullets" (node 2004:50), shapes only. One table, `BulletShape`, draws every glyph in a 16px box in `currentColor`, so the bullet keeps its inks: `--ink-ghost`, `--ink-faint` on hover, the tag and template tints. **Line glyphs draw one ink step up** (`.is-line`, `isLineGlyph`): the tag, the magnifier and the field icons are 1px strokes where the dot and the diamond are solid, and in `--ink-ghost` they read faint, most in the dark theme. They take `--ink-faint`, `--ink-muted` on hover, and on a tinted row `--accent`, `--accent-hover` on hover. `bulletGlyphFor` (`lib/bullet-glyph.ts`) picks the glyph from what the block is: a dot, a diamond for a clone, a magnifier for a search node, a tag outline for a tag, and a field's type icon. Tags, fields and search nodes show no clone form. The field icons are Fluent UI's 12px Regular set placed as the sheet places them; Number, which Fluent has at 16px only, is redrawn at the same 1px weight. Revised 2026-09-29 (`docs/plans/property-types.md`): URL, Image, File and Location left with their types, and Search result draws Fluent's `filter-12-regular`, three narrowing lines, moved by (2, 2.5); it must not read as the magnifier of the search node that sits under its definition. Not in the Figma sheet yet. The sheet's Email icon (`mention-12-regular`) stays unused: an email is text, linked by the renderer. **Collapsed with hidden content**, a 16px disc sits behind the glyph (`.outline-item-bullet-halo`, `currentColor` at 30%), in place of the 14px ring; a tinted bullet tints its disc. The bullet names its drawing in `data-glyph` and `data-collapsed`, which the drag layer and the specs read in place of the SVG's geometry. The settings rows' `◦` (D13), the add row's `+` and the drag ghost's dot are unchanged. Revised 2026-10-10 (Miguel's answers of 2026-10-09 and 10): the states are one ladder, `--bullet-rest` and `--bullet-active` on the toggle, read by every glyph and picked by the hover and focus rules alone; a tinted line glyph rests one step lighter and stands at the tint, as the dot does, so a tagged search node's magnifier is the colour of a tagged row's dot (it rested at the full tint, far more vivid, and stood pressed toward ink, duller than its rest). **Revised 2026-10-11** (TASKS.md, Styling, your Inbox: tagged bullets read far fainter than plain ones): a tinted glyph takes the plain ladder's steps, each step's lightness from `--ink-ghost-l`, `--ink-faint-l` and `--ink-muted-l` (the inks' own numbers, held equal by `tokens.test.ts`) and only its hue and chroma from the tint (`oklch(from var(--tag-tint) var(--ink-ghost-l) c h)`): a dot rests at `--ink-ghost`'s lightness and stands at `--ink-faint`'s, a line glyph one step up, tagged as plain, in both themes. **Revised 2026-10-13** (your ask): the disc says a folded row hides *content*: children, a field holding a value (on a row, and on a value whose node holds one), a search, a definition's settings. A tag's empty fields are no content: the bullet still folds and opens their tray, without the disc (`BlockBullet`'s `hasContent`, apart from `hasHiddenContent`). |
| **D31**. Fluent icons | ✅ shipped 2026-09-29 | Every UI icon moved from Material Symbols Rounded to Fluent UI System Icons, at Miguel's request. The font, its subset script, manifest and drift test are gone; `Icon` draws a committed set of path data (12 KB for 29 icons against the font's 27 KB), generated from `@fluentui/svg-icons` 1.1.343 (MIT) by `scripts/build-icons.mjs` from `src/assets/icons/icons.manifest.json`. See the Icons section for sizes and variants. The mapping, Material → Fluent: `left_panel_close/open` → `panel_left_contract/expand`; `arrow_back/forward` → `arrow_left/right`; `account_circle` → `person_circle`; `home`; `calendar_today` → `calendar_ltr` (the section, a date field's trigger, the calendar's picker); `today` → `calendar_today` (Go to Today); `library_books` → `library`; `schema` → `flowchart`; `hub` → `molecule`; `contrast`, `light_mode`, `dark_mode` → `dark_theme`, `weather_sunny`, `weather_moon`; `check` → `checkmark`; `close` → `dismiss`; `add`; `delete`; `folder_open`; `create_new_folder` → `folder_add`; `restart_alt` → `arrow_counterclockwise`; `unfold_more` → `chevron_up_down`; `expand_less/more` → `chevron_up/down`; `options` (the sliders, the page title's View button, 2026-10-09); `chevron_left/right`; `drag_indicator` → `re_order_dots_vertical`; `center_focus_strong` → `zoom_fit`; `search`; `sell` → the tag bullet's glyph. **No solid triangles**: `DisclosureToggle` (Properties, a search node's Search, the References headers) turns a chevron, and the selects' gradient triangle became `Select`'s chevron. Fluent's Regular strokes are 1px, lighter than the Material weights they replace. The same day, three fixes: the generator keeps each path as written (writing a relative opening `m` as `M` had turned the coordinates after it into absolute lines, and `dismiss` and `panel_left_contract` drew a stray line to the corner); the chip's tag and cross drop 1px to the name's letters; the breadcrumb `›` became a chevron icon in `--ink-faint`, from a text glyph in `--rule-strong` that barely showed. |
| **D32**. Rows take no hover highlight | ✅ shipped 2026-09-29 | At Miguel's request, as in Tana, Workflowy and Logseq. An outline row under the pointer paints nothing (the `--surface-hover` wash on `.outline-item-row:hover` is gone, the add row's too); what hover reveals on a row stays: the reference count brightening, the `required` word, the add row's `+` darkening, a chip's cross. The selection keeps the accent at 12% behind the row's box. `AddBlockRow`'s hand-off, which carried the wash from the `+` to the row it had just added while the `+` slid down, went with it. **The active row** (the one holding focus: its text, a pill, its tag input, its note) paints no background either. It marks itself in the gutter: its bullet takes the ink hover gives it, one step up (`--ink-faint`; a line glyph `--ink-muted`; tinted, `--accent` and `--accent-hover`), by `:focus-within` on the row, which holds the bullet and not the children. The add row's `+` keeps its own focus style. |
| **D33**. Tag colours | ✅ shipped 2026-09-29 | [`plans/tag-colours.md`](./plans/tag-colours.md). The twelve swatches and their step tokens are in the Tag colours table above. **Where it shows.** The tag chip (`TagChip`, now the one chip: `SuggestionRow`'s hand-rolled read-only chip became its `readOnly` variant) sets `--tag-tint` on itself from the tag's name and reads it in its text and in both fills, the resting background and D27's hover layer, through `--tag-wash`; the cross stays neutral, red under the pointer (D27). A tagged row's bullet takes a `tint` prop on `BlockBullet`, the one bullet, as `--tag-tint` on the toggle; the `.tag-tinted` and `.template-tinted` rules read it at D30's weights (each step at the plain ladder's lightness in the tint's hue and chroma, D30 as revised 2026-10-11; one step up on hover and on the focused row, D32) and fall back to the accent tokens. Several tags blend in oklab (`blendTagTints`); a template-seeded row takes its source tag's colour unless it has tags of its own. The tag's own row draws the tag glyph in its colour. **The graph** reads `--node-tint` / `--edge-stroke` (rest) and their `-hi` pair (highlight) with the accent as the fallback: a disc at 70% (light) / 63% (dark) of the tint into `--surface`, a ring at the full tint, an edge's stops at 26% (on `--rule-strong`'s lightness), opaque mixes throughout since `stroke-opacity` made edges vanish; an edge whose ends differ is a `userSpaceOnUse` gradient the tick keeps aligned with the line. **Choosing** is a `◦ Colour` settings row (D13's synthesised rows, sharing `SettingRow`), a swatch dot before the word, a popover of twelve. The chip's dead colour pair in `outliner.css` went. Revised 2026-10-10: the bullet's states read through D30's ladder; a tinted line glyph (the tag's own row, a tinted field icon, a tagged search node) rests one step lighter and stands at the tint, as the dot does. Revised 2026-10-11: they take the plain ladder's lightness, the tint lending hue and chroma alone (D30). **Revised 2026-10-11** (TASKS.md, Styling, your answer of 2026-10-09): navy (Carbon 12) is retired for a neutral of Aleph's own, `--tag-neutral`, a slate at the chrome's hue (`oklch(0.45 0.035 h)` light, `oklch(0.68 0.035 h)` dark, about 7:1 and 6:1 on the surface), first in the palette and the picker, so a file's first tag takes it and later tags walk the colours. `:COLOR: navy`, and `indigo`, which read as navy, read as the neutral; the session's first save, a whole render, writes its name. Its one known cost, filed when the item was: a neutral bullet at rest sits close to an untagged one's grey. **Revised 2026-10-14** (TASKS.md, Properties & tags, your answers of 2026-10-13): a field's name in a block's Properties table draws its glyph, and the disc behind it, in the colour of the tag that brings the field (`BlockProperty.fromTag`: the first tag the block got whose fields hold it, an inherited field its own tag's), through a `bulletTint` decoration on the row; the name, its selected fill and the values keep their look. |
| **D34**. Inherited fields and the Extends row | ✅ shipped 2026-09-30 | [`plans/t7-tag-inheritance.md`](./plans/t7-tag-inheritance.md). No new primitive. **An inherited field**, at the top of a tag's `Fields`, is the definition's own row through `OutlineItem`: a read-only pill (`asClonePill`) with `listingRow({ editors: false })`, its name in `--ink-muted`, set on `.pill-widget` since a resting pill inherits its colour. A mark follows it at the Required word's size and place: `required` in `--warn` when it is, then "from" and a read-only `TagChip`, one button that opens the tag and takes `--accent-wash` on hover, as a settings value does. **The Extends row** is a D13 settings row whose value is the parents' read-only chips (`.settings-row-value--tags`, wrapping at `--space-1`), or "None"; it opens D21's `PickerPopover` in toggle mode, a tag below muted with "extends this" as its meta. The CSS sits beside the Required word's in `primitives.css`. |
| **D35**. Cmd+F's group labels | ✅ shipped 2026-09-30 | [`plans/s3-search-box.md`](./plans/s3-search-box.md). No new primitive: `.global-search-group-label` ("Matches", "By meaning") takes the sidebar's section-title treatment (`.sidebar-pinned-section-title`): `--text-xs`, `--weight-bold`, 0.04em, `--ink-faint`, sentence case. The indexing line under By meaning and the key hints in the box's footer are `--text-sm` in `--ink-faint`, the keys in `--ink-muted`, the footer ruled off with `--rule`. Follow-up: the two section titles are one treatment written twice (and `.sidebar-section-label`, a third copy, has no user); fold them into one class. **Revised 2026-10-14**: Cmd+F is one list (TASKS.md, Search), so its labels went; the class stays for the command palette's groups, and the indexing line sits above the list. |
| **D36**. The appearance knobs and the Settings pane | ✅ shipped 2026-10-01 | [`plans/appearance-settings.md`](./plans/appearance-settings.md). Every chromatic token in tokens.css now derives, as `oklch()`, from four custom properties on `:root`: `--chrome-h` / `--chrome-s` (the tinted neutrals: each token keeps its measured lightness, takes `chroma × --chrome-s` at `--chrome-h`; the inks cap their share at 2×, light `--surface` stays paper-white) and `--accent-h` / `--accent-c` (per-token L, fixed fractions of the accent's chroma; the dark blocks scale by 0.749 and rotate +6°, as measured). At the defaults the derivation reproduces the designed palette within a JND (`appearance-color.test.ts` pins it against the old hexes). `--tag-c` rose `0.012 × (--chrome-s − 1)` past the designed tint so the twelve tags kept standing apart from a saturated chrome (gone 2026-10-01 with the Carbon palette: the swatches are fixed hexes, and only their derived steps follow the chrome through `--surface`). **The pane** (`SettingsPane`, Cmd+, or "Settings…" in the profile menu, which gave up its theme radios for it) is an `.overlay-surface` with a section rail — Appearance alone for now — and NO scrim: the app behind it is the preview. **The pad** (`ColorPad`, `.color-pad`) is the one 2D control, hue × saturation on a canvas at the token's own lightness per theme, pointer and arrow keys; the accent pad dims the saturations the guardrails exclude (never grey, ≥ 3 JNDs from the chrome-tinted muted ink in both themes, `lib/appearance-color.ts`), and an edit that invalidates the pair pulls the other value's saturation to the nearest valid point. Stored in localStorage (`aleph.appearance`), applied before first paint beside the theme. `settings-appearance.spec.ts` drives the pixels. **Revised the same day, on Miguel's word** (the plan's revision section): the pane is a WINDOW — 720×560, dragged by its header, resized by the native grip, a click outside does nothing, and edits persist only on **Save**, with every close path discarding the unsaved preview (the theme stays immediate). The pull-the-other guardrail went with it: the inks keep their designed chroma whatever the tint (only the hue follows), so the accent pad's saturation axis is a mutually-safe strip per hue — floor max(0.05, ink-separation ΔEok 0.03 ≈ 0.0766, conceded where the gamut is tight) to the two-theme gamut ceiling — and the pads never constrain each other. The menu item's icon is the `settings` gear. |
| **D37**. The graph's node paints | ⏪ reverted 2026-10-01, same day | Glow (dark) and glass spheres (light) as shared gradient defs, built and then reverted at Miguel's word — he didn't like the look. The flat discs stand. Worth keeping from it: a gradient fill measured equal to a flat fill on zoom frames (copy of showoff.org), the hover-fade-without-layers pattern (a second paint at `fill-opacity: 0` inside the raised layer), and that SVG blur filters per node stay off the table. Commit 27353c8 holds the whole implementation if a new node look is wanted later. |
| **D38**. The overlay material is frosted glass | ✅ shipped 2026-10-01 | Every popup, popover and picker is Apple-like glass: two tokens in tokens.css, `--overlay-glass` (`--surface` at 50% over transparent since 2026-10-10, the sidebar's veil's share, 78% before: Miguel's look, more of the page should show through, and the strong blur keeps 13px menu text legible, so each theme tints its own) and `--overlay-blur` (`saturate(180%) blur(24px)`), carried by the D15 floor, so every `ContextMenu` and `PortaledAutocomplete` overlay — menus, pickers, the date picker, the confirm dialog, the graph preview, the settings window — got it in one rule. The self-painting surfaces restate the same pair by hand: `.global-search-modal` (off the floor for its shadow and entrance), `.graph-controls` and `.clone-edit-warning` (off it for geometry), so all glass is one material and `--glass-strong` (94%) left with its last two users. The legibility trade the filing recorded resolves the way macOS resolves it: at 78% the small text behind a menu is already a blurred wash, so the items stay crisp over the busiest outline (screenshots both themes, packaged app). **The `.app-menu` paint rule went with it** — it restated the floor's own values, D16's last floating-surface debt, and the ratchet's allow-list shrank by one. The tooltip stays opaque: it is the inverted surface, and ink has no material. `e2e/overlay-surface.spec.ts` now asserts the glass (a veil at alpha 0.5–0.95 plus a backdrop blur) instead of opacity. **Revised the same day, on Miguel's eye** (the Cmd+F glass looked weaker than a menu's): an element with a backdrop-filter is the backdrop root for its descendants, so the search scrim's own 2px blur on `.global-search-backdrop` cut the modal inside it off from the page and capped its glass at 2px. The scrim's wash moved to `.global-search-backdrop::before` (z-index −1 under the backdrop's stacking context), the container carries no filter, and the modal's 24px reaches the page. The rule to keep: a scrim that blurs must be a sibling layer, never the container of a glass surface. **Revised 2026-10-06**, filed by Miguel (the scrim darkened, then blurred): opacity under 1 makes an element a backdrop root too, so the container's fade-in still cut the scrim's blur and the modal's glass off from the page until it ended. The fades moved onto the scrim layer and the modal themselves, in and out. The rule grows by one: nothing that contains a blur fades; the blurring layer fades itself. `e2e/overlay-surface.spec.ts` holds it. |
| **D39**. Text selection is a translucent accent band | ✅ shipped 2026-10-04 | Miguel's report, with screenshots: a selection was barely noticeable, especially inside inputs. The old `::selection` fill was `--accent-wash-hover` — in dark mode an oklch 0.31 wash one shade over the row's ground — with the text forced to `--ink`. One new token, `--selection`, the accent mixed to a band over transparent (22% in light, 38% in dark, in oklab), carried by the one global `::selection` rule. Translucent, it reads on any ground — the page, an input, a chip — and the rule no longer sets `color`, so the text keeps its own inks and a link stays a link inside a selection, as on macOS. Checked by screenshot in both themes, in a row and in Cmd+F's box, in the packaged app. The row selection's own 12% accent fill (D32) is untouched: that one is ambient state, this one is the active gesture. |
| **D40**. An open chip is tinted, a selected one filled | ✅ shipped 2026-10-04 | Miguel's report, with a screenshot: once an image chip's figure was open, the chip wore the same solid accent fill as a selected one, so nothing told you whether it was selected. His pick among three options: **tinted when open**. Open is the stronger wash (`--color-accent-bg-hover`), a 1px inset `--accent-edge` ring (an outline at offset −1px, since a shadow beside a background trips the surface ratchet) and the label in `--accent`, like a toggle switched on, for as long as the figure shows. Selected stays the solid `--color-accent` fill every atomic inline wears, a link pill's too, open or not, and it wins: the figure under the row already says the chip is open. Rejected: a disclosure chevron in every image chip (about 12px wider each) and selection as a ring (it would have split the chip's selection look from the pill's). Two fixes went with it. The caret hides beside a selected chip as beside a selected pill: the chip's rule had `caret-color: transparent` without `animation: none`, and the breathing loop animates `caret-color`, which beats a declaration. And chips carry `margin-inline: calc(var(--space-1) / 2)`, so two glued with no character between show a 2px gap. Checked in `e2e/attachments.spec.ts` (computed background, caret and gap) and by screenshot in both themes. |
| **D41**. A tag that lands sweeps its colour over the text | ✅ shipped 2026-10-04 | Miguel's eyecandy entry: when a tag is added, a gradient wave of the tag's colour washes over the characters, left to right, and a multi-line block takes it as one block. `lib/tag-wave.ts` paints the text's fill as one gradient clipped to the glyphs (`background-clip: text`, `-webkit-text-fill-color: transparent`): the row's ink, one soft band of `--tag-<colour>` mixed in oklab, ink again. The gradient is three text-widths wide and slides across by a Web Animation of `background-position`, so the band starts clear of the first character and ends clear of the last. Because it is one background on the whole text box, every line of a wrapped block takes the band at the same horizontal position at the same moment, the column the user asked for. 600 to 1000ms by the text's width, on a symmetric curve, `cubic-bezier(0.45, 0, 0.55, 1)`: `--ease-in-out` is front-loaded and spent its second half past the last character. A Web Animation, so the breathing caret's `animation` rules and `[data-caret-hold]` never cancel it. Off under reduced motion. `color` stays, so a done task keeps its strike-through; a chip and a selected pill keep their own fill, or their labels would vanish into their own backgrounds. **Where it fires:** every add through the data service (`announceTagAdded`, `services/tag-added-signal.ts`): the `#` menu, the row menu, a selection, the hoisted title, a link's target, and undo or redo putting a tag back. Every row and title showing the block plays it, clones included. A tag made by that very add has no colour until the colour map's next fetch, so the wave waits up to 30 frames for it before falling back to the accent. In light mode the dark swatches (magenta, maroon, navy, blue) make a quieter band against near-black ink: the palette keeps its light swatches dark for the 3:1 text floor, a trade of the palette. `e2e/tag-wave.spec.ts`. |
| **D42**. The light theme carries the chrome tint | ✅ shipped 2026-10-04, revised the same night | Miguel's report: most of the app stayed white in light mode whatever the tint, while dark mode showed it everywhere. The outline page paints `--color-bg`, which is `--surface`, and the light `--surface` was a fixed `#ffffff` by a recorded rule ("cards stay paper", direction rule 3, `plans/appearance-settings.md`), so the tint reached only the strips of `--ground` around the page. **Rule 3 is reversed for the light surface.** A first pass tinted the surface near white on a steeper chroma curve; Miguel's screenshots at 51° and full saturation showed it still a whisper beside dark mode's deep brown, since near white sRGB has almost no room for colour (orange and violet least). **What shipped:** the light theme spends saturation past the default on lightness. `--chrome-over` is 0 up to the default and 3 at the top of the pad (`chromeOver`); `--light-drop` is 0.02 per step, 0.06 at the top. Every light chrome token (ground, surface, sunken, hover, active, both rules) and the two faint inks give up `--light-drop` of lightness together, so the steps between them hold and faint text keeps its ~3.4:1 on the tinted page. `--surface` gains 0.01 of chroma per step, 0.03 at the top, what the tightest hues have room for at L 0.94; the other tokens keep their linear `--chrome-s` chroma, which fits the gamut at every hue once they sit lower. At the default nothing moves. At full saturation 51° reads as a tan paper beside dark's brown, 282° a clear lavender, and halfway a blush. Popovers, menus and the glass derive from `--surface` and follow. `appearance-color.test.ts` holds the accent's contrast against the tinted page and ground, and ink and faint ink against the page, at every hue and saturation. |
| **D43**. Rows arrive and leave | ✅ shipped 2026-10-05 | `docs/plans/u3b-rows-undo-views.md`, item 2 (the polish plan's deeper item 3). **Which rows** is decided where an edit lands: `DataVersion` compares the lists an edit fetched with what they showed (`lib/row-presence.ts`). A row now in a list that was on screen, and on screen nowhere before, arrives; a row that was in a refetched list and is in none after leaves. A row an edit moved keeps its placement and its `layoutId` morph; the rows of a list that wasn't on screen (a host Tab opened) appear silent (rule 3); a view, a collapse and typing's autosave produce neither. **Arriving**: `BlockRowShell`'s `motion.div` fades from 0 over `base` while the rows below spring aside, as they did. A split's new row shows the tail its row held, so the split names it `still` and it arrives at full opacity. **Leaving**: the live row goes from React at once, and `lib/row-leave.ts` puts a stand-in in its place in the list, in flow, at its height: nothing moves in that commit, then the stand-in closes on the row spring (`--motion-travel`, `--ease-spring`) and pushes the rows below up, the way a collapse pushes them, while a picture of the row fades over `quick` inside it (Miguel's pick, 2026-10-05; the option he left was the picture fading while the rows rise across it). The picture plays in a closed shadow root carrying the page's rules (`lib/page-sheet.ts`, shared with D29), wrapped in `display: contents` boxes that repeat the classes of the row's ancestors so ancestor selectors match; inherited values come through the stand-in. No lookup finds it, so the focus keeper, the marquee and Playwright see the row gone at once, and nothing about focus, blur cleanup or undo changed. A row inside a leaving row goes with its picture. A merge's leaving row, hidden at the key (U3a), closes its line's space with no picture, since its children moved into the surviving row in the same commit. Under reduced motion a removed row goes at once (travel is 0, and a picture over the rows that moved up would cover them); an arrival keeps its fade at `quick`. Lists that don't come from `useChildren` (search results, References, a field's values) refresh as before. Deleting a row's only child takes its children container with it in the same commit, and the stand-in with it: that row goes as before, with the rows below springing up. `row-presence.test.ts`, `e2e/row-presence.spec.ts`. |
| **D44**. Undo marks what it changed | ✅ shipped 2026-10-05 | `docs/plans/u3b-rows-undo-views.md`, item 3 (the polish plan's deeper item 5). After an undo or a redo lands, every row on screen that shows a block the step touched, the row of each placement it touched, and the hoisted title when the step touched its block take the accent wash (`--accent-wash`, the selection's) at once and lose it over `--motion-mark`, 600 ms, on `--ease-out` (`lib/undo-mark.ts`; Miguel's pick, 2026-10-05; the option he left was the row's text turning accent). What a step touched is one function over the command kinds, exhaustive so a new kind has to say (`services/history/touched.ts`): a tag's settings mark the tag's rows and none of its carriers; a placement put back gets a new id, so its block names it. A Web Animation with one keyframe, where it starts: it ends on whatever background the element has, a selected row's included, and leaves the CSS animations on the same element alone (the breathing caret on a focused title, the bell). A colour fade with no travel, so reduced motion keeps it whole: at `quick` it would be gone before the eye found it. `data-undo-mark` is set while it plays, for the specs. With it, an undo puts the caret where it stood when the step began (an undone Tab at the offset you tabbed from, an undone split at the split, an undone paste where it went in), and a redo where the text changed, as before. `touched.test.ts`, `e2e/undo-shows.spec.ts`. |
| **D45**. Views cross-fade, and arrive whole | ✅ shipped 2026-10-05 | `docs/plans/u3b-rows-undo-views.md`, item 4 (the polish plan's deeper item 6). A section switch (the sidebar and its folded group, Cmd+1–6), Back and Forward, and the Calendar's days (Previous, Next, Today, the picker) fade a picture of the old view into the new one over `base` (`crossFade` in `NavigationContext.tsx`, through View Transitions: Miguel's pick, 2026-10-05; the option he left was a DOM copy of the old view). The new view waits for its lists, its rows' properties and, for the Calendar, today's page, through a view-level gate fed by the same holds as an opening row (`createViewGate`, `contexts/RevealGate.tsx`), so it arrives whole: the frame with no rows, or with nothing at all, is gone. The wait is IPC and timers; no frames run during it, and it gives up at 300 ms. Only `.app-main` takes part, named `main-view` while a fade runs (`.view-fading`); the root is unnamed, so the sidebar's highlight and the titlebar switch at once, as ambient state does. The pictures draw above the whole window, so the group is clipped at `--chrome-band` (moved to `:root` for it): a scrolled view's rows never show crisp over the frosted band, which blurs nothing for those 180 ms. `::view-transition` takes no clicks. Naming `.app-main` leaves its fixed children (the graph, the ⌘F overlay) anchored to the window, scrolled or not (measured). A hoist and an unhoist keep the title's morph and run no fade. A hoist's rows fade in over `base` under the morph, by its prime (`primeChildren(…, { arrive: true })`). The graph keeps its own fade, so a switch into or out of it runs none. A switch under the Settings window runs none either (2026-10-08): the pictures covered the window for the fade, and its frosted glass can't blur a picture of its own, so the view behind it switches at once. Under reduced motion the fade is at `quick`. `e2e/view-fade.spec.ts`. |
| **D46**. Typography is one set of role tokens; code has its own face | ✅ shipped 2026-10-05 | `docs/plans/code-and-type.md`, C1, from Miguel's answer: "tokenize typography as well. I want it flexible, scalable and efficient." Five roles (caption, body, heading, title, code), each a size, line height and tracking, on one base, one ratio and one scale (the Typography section above); three weights; `--leading-none`, `--leading-label`, `--tracking-caps`; IBM Plex Mono as `--font-code`, bundled. The old names went (`--text-xs`, `--text-small`, `--text-md`, `--weight-bold` and the rest; 172 uses renamed), and so did the 47 literal values: 13 font sizes, 12 of them sizing icons, now on the icon scale (which gained `--icon-xs` and `--icon-xl` and follows `--type-scale`); 3 weights; 24 line heights; 7 trackings. `--weight-regular`, used once and never defined, now is. The search chips' typed "×" became Fluent's dismiss icon, as the tag chip's is. `--control-height` (28px) names the one-line control's height that a clause's label lines up with. What moved, by a pixel diff of nine screens before and after: a section title's line is 36px, the hoisted title's, where it was 33.8, so a section's content sits 2px lower; the search box's text is 19px (was 18) and its magnifier 20px (22); the date picker's weekday row is 3px shorter; the References heading's tracking is 0.04em (0.06), the graph controls' title's too (0.02); the tag input is 1.5px shorter. Elsewhere nothing moved by more than a screen pixel (the search setup panel's contents grew by about half a CSS pixel). `type-tokens.test.ts`. **C2, inline code (2026-10-05)**: `--code-ground` (ink at 7%) and `--tracking-code-mark` (−0.38em, the hidden backticks narrowed to the code's side padding), inline code on `--leading-none` with no synthesized bold (the Typography section). **C3, code blocks (2026-10-06)**: the eight `--code-*` colours as `light-dark()` pairs, the code block on the code role and the code ground, its language and copy button on hover, and Fluent's `copy` icon (the Typography section). |
| **D47**. The caret is drawn | ✅ shipped 2026-10-05 | `docs/plans/u3c-drawn-caret.md`, U3c (the polish plan's question 5, option B), from Miguel's entry: "3px wide, fully rounded corners, accent colour". **One element for every caret**: rows, titles, pills, the + row, notes and every text field. `useDrawnCaret` (mounted once in `App`, in place of `useCaretHold`) makes the focused text's native caret transparent (`data-caret-drawn`) and places one `.drawn-caret` where it would be: `--caret-width` wide: `calc(2.5px * var(--type-scale))` on a 2× display and `calc(2px * …)` at 1× (`@media (min-resolution: 2dppx)`), a whole number of device pixels on each, since 2.5px at 1× is two pixels and a half-covered third (3px until 2026-10-06); fully rounded, as tall as the selection band, in `--caret-color`, centred on the boundary and snapped to device pixels. The band is the line box (Chromium paints a selection over the whole line, half the leading above the glyphs and half below), so the caret grows its glyph box to the line height of the block its text sits in, onto that block's lines, which keeps a run in another face (inline code) on the row's line; an input's band is its glyph box, since Chromium lays an input's one line out at a normal line height, and there the caret stays the glyph box. It lives as the last child of the focused element's parent, so it rides whatever moves the text (a row's spring, the hoist morph's scale, a popover's entrance, a scroll), and `:focus ~ .drawn-caret` shows it only beside the focused element, so U3b's leaving rows and D29's leaving overlays, copies taken as they go, never show one. Text is measured from the selection (`lib/drawn-caret.ts`), fields in a hidden mirror with their font, width and wrapping, and a pill or the + row from a slot marker (`.caret-slot`, the caret's width, where `.pill-caret` was). **At a soft wrap** a line's end and the next line's start are one offset; measured against the native caret, a click on the upper line, Cmd+→ and an arrow landing at a line's end put it on the upper line, and everything else on the next, and the controller keeps that rule. Its width is read unrounded (`offsetWidth` reads 2.5px as 3), and a change of display density (`matchMedia` on the current `resolution`) measures it again, so a window moved to the other display re-centres it at once. It breathes on opacity, compositor-run (D24's `caret-color` loop ran on the main thread), as iA Writer's caret does, measured frame by frame from Miguel's recording (2026-10-06): over `--caret-breath` (1 s), an ease out over 130 ms to `--caret-floor` (0), 220 ms gone, an ease back over 130 ms and 520 ms solid. A move holds it solid for 350 ms (`CARET_HOLD_MS`, `[data-caret-hold] ~ .drawn-caret`; D24's 600 ms, with the breath's solid half second after it, read as a long pause), and the breath then starts on its fade; a number field's native caret takes the same shape; under reduced motion it blinks at 1.06 s. It hides for a text selection, beside a selected pill or chip (`:focus:has([data-selected='true']) ~ .drawn-caret`, which replaced two `caret-color` rules), and while the window is in the background. A number field keeps the native caret with D24's breath: Chromium gives no caret offset there. `e2e/drawn-caret.spec.ts` compares its centre with the native caret painted red, gesture by gesture and surface by surface, and its ends with the selection band painted green; `e2e/caret-look.spec.ts` checks the look. |
| **D48**. A node's other names | ✅ shipped 2026-10-06 | [`plans/other-names.md`](./plans/other-names.md). No new primitive. **The "Also" line** under a hoisted title (`.hoist-title-also`) is caption-size text, "Also" and its `·` separators in `--ink-faint`, the names in `--ink-muted`, the names going to `--ink` on hover; one button, tucked 8px into the title's bottom margin; hidden when there are none. **The names editor** (`OtherNamesEditor`, `.other-names-editor`) is a `PortaledAutocomplete`, so D15's floor and D38's glass paint it: the main name at the caption size in `--ink` with "main name" as a word in `--ink-faint` (never a chip), lined up with the fields' text, then one row per name and one that adds a name, every field the same `.input` at full width with `--space-3` between them and `--space-4` around. On the row under the pointer or holding the caret, a text button, "Make main", in `--ink-muted` (accent on `--accent-wash` on hover), and a `RemoveButton` sit inside the field's right end, which makes room for them; the fields take no width of their own, so the popover keeps its width (revised 2026-10-06, on Miguel's eye: the add field had come out squashed and wider than the name fields beside their reserved buttons). **The link label editor** takes the same measures (2026-10-06, filed by Miguel: its padding was too small and uneven, with a wide gap on the right): 8px around, 6px between, a field at full width with no width of its own, and a reset button inside the field's right end while the label differs from the target's name (Fluent's `arrow_counterclockwise` in `--ink-faint`, `--ink` on `--surface-hover` on hover). **"Add as another name"** under its field is the same text button as Make main, full width, its text lined up with the field's. **An other name's row** in the @ menu shows the node's main name after it in `--ink-faint` (`.suggestion-row-aside`). |
| **D49**. Popovers close by one rule | ✅ shipped 2026-10-06 | From Miguel's entry, "Every popover closes on a click outside it" (TASKS.md, 2026-09-30). `useDismiss` (`hooks/useDismiss.ts`) is the one closing rule, and every popover takes it: `ContextMenu` (so every menu), `CalendarDatePicker`, `PickerPopover` (the searchable pickers and Move to…), `LinkLabelEditor` and `OtherNamesEditor`. **A press anywhere outside** closes the popover. It is heard in the capture phase, so a control that stops a press from propagating (a row's ×, a note) can't leave one open; the calendar listened in the bubble phase and missed those. Inside is the whole surface, its padding and scrollbar included (`PortaledAutocomplete`'s `surfaceRef`): the pickers and the two editors measured an inner body, so a press on a picker's scrollbar closed it. **The title bar** too: while a popover is open, `:root[data-popover-open]` makes the window's drag regions take clicks (outliner.css), since macOS hands a drag region's press to the window and the page never heard it. The window drags from the next press, as it does after a native menu. **Escape** closes it, except while an input method is composing. **Its trigger** toggles it: a press on the trigger closes it like any press outside, and the click that follows is kept from the trigger, so no trigger needs a toggle of its own to close it. **One at a time**: opening a popover closes the open one through its own close. A popover placed at fixed coordinates (menus, the calendar) also closes on a scroll outside it or a resize; the others follow their anchor. **Typed text survives a close.** The label editor saves on a press outside or another popover opening, and Escape leaves the label as it was; the names editor saves on every close. A picker's search box is a filter, and goes with the picker. **Outside the rule**: the typing menus (@, #, the field-name list, the tag input), which belong to the caret and close when it leaves; the Settings pane, a window where a click outside does nothing (D36); and the modals (Cmd+F, the confirm dialog), which close on a press on their backdrop. Checked by `useDismiss.test.tsx`, and in the packaged app with real clicks on the title bar. |
| **D50**. A focused pill's ring is a hairline | ✅ shipped 2026-10-06 | From Miguel's entry, "The outline around node pills is too strong" (TASKS.md, 2026-10-06), the ring on a focused clone pill by his answer. The ring was 1.5px in `--color-accent-strong`; it is 1px in `--accent-edge`, the step a mention's underline uses, on the widget's pill (`.clone-pill`, its width the `--pill-edge` token) and on the virtual pill alike. The margins that give the border and padding back move with it, so the text sits where a plain row's does. A selected pill's ring is transparent, so the fill reaches the edge: a pale ring around a solid fill read as a halo. Plan: [`plans/clones-pills-links.md`](./plans/clones-pills-links.md). |
| **D51**. A selected pill fills with its tag's colour | ✅ shipped 2026-10-06 | From Miguel's entry, "Make the clone pill's fill match the node's tag" (TASKS.md, 2026-09-30); his answer, 2026-10-06: the selected fill, nothing at rest. A clone pill whose node has tags fills, while selected, with the colour its bullet takes (D33: the tag's tint, the oklab blend for several), passed as `--pill-tint` on `.clone-pill[data-tinted]`; an untagged node's stays the accent. The label on the fill is white or near-black by the fill's lightness (`oklch(from var(--pill-tint) …)`, the threshold at L 0.6, where the accent's own label sits in each theme), since several tag colours are pale in the dark theme. The virtual pill, a sole-link row while it is typed, keeps the accent: its row doesn't know its target's tags. Plan: [`plans/clones-pills-links.md`](./plans/clones-pills-links.md). |
| **D52**. A link takes its target's tag colour | ✅ shipped 2026-10-06 | Miguel's ask, 2026-10-06, after D51: "tint the links to tagged items with the tag color as well, not just pills." A mention of a tagged node reads in the colour its bullet takes (D33: the tag's tint, the oklab blend for several; a tag block's own links by its colour). The ink is the tint mixed `--tint-press` toward `--ink` and the line the tint mixed `--tint-soft` into `--surface`, the steps a tinted glyph uses, so the pair mirrors the accent's (`--color-accent-strong` over `--accent-edge`); hover fills the line with the tint. A link is drawn from its text alone, so the tint is a stylesheet, `LinkTints` (`lib/link-tints.ts`): one rule per colour naming the links to every node that takes it, setting `--link-tint`, read again from `list_tagged_blocks` once a run of writes settles (400 ms). `.inline-link` derives `--link-ink`, `--link-edge` and `--link-on` from it; with no tint they are invalid and the accent pair stands, so an untagged node's link is unchanged. The virtual pill reads the same tint for its selected fill, which closes D51's one gap. The clone pill at rest stays plain text (D51). Checked in the packaged app in both themes, and live: tagging a node recolours its links. **Revised 2026-10-11**: the neutral lends a link no colour. Links to people, meetings and companies, whose tags were navy, read as grey text all through their References ("self-referential links … are grey instead of accent", your Inbox); a link to a node tagged only with the neutral keeps the accent, and in a blend the neutral stands aside (`lib/link-tints.ts`). **Revised again 2026-10-11** (Miguel's looks): a link to the page you are on, inside that page, whichever of the node's names labels it, keeps the colour any link to the node takes, so each row shows at a glance where it mentions the page, and drops its underline (the line kept, transparent, so nothing moves). A first take drew it in `--ink-muted`; the other links then grabbed the eye, which hid the mentions you look for. One rule per page, scoped by the shell's `data-page-id` (`SelfLinkStyle`, `OutlinerShell.tsx`). It goes nowhere, so it has no hover and no pointer: the cursor is the text's, and a press on it is the text's (`useLinkClickHoist`). |
| **D53**. A file node shows as its chip, and its page as its name | ✅ shipped 2026-10-06 | Miguel's entry (TASKS.md, 2026-10-04): an @-mention of an image row wrapped the chip inside a pill, or drew a text link. No new primitive. **A mention** of a file node (a row whose whole text is one file link) draws as the file's chip (`fileChipHtml`, carrying the link's `data-link-id`), the same chip and figure as every other place of the file, through a registry the renderer reads while drawing (`lib/file-nodes.ts`). **A clone** of one is the chip with the pill's ring, room and fill taken away (`.clone-pill[data-chip]`, its `--pill-pad` and `--pill-edge` at 0); selected, the chip takes D40's solid fill. **The page's title** is the file's name in the title's type: the stem typed over, the extension in `--ink-faint` and out of reach (`.hoist-title--file`), no thumbnail; the figure sits under it with `--space-5` below (`.file-node-body`), its hover menu without Delete. Plan: [`plans/clones-pills-links.md`](./plans/clones-pills-links.md). |
| **D54**. A pill holding a chip wraps the chip | ✅ shipped 2026-10-06 | Miguel's screenshot, 2026-10-06 ("padding is wrong"): a clone pill whose text holds an image chip drew its selected fill, and its focus ring, around the text's height alone, and the chip, a line tall, stuck out of it. Such a pill (`.clone-pill:has(.file-chip)`, a chip pill aside, D53) is an inline block: its box is its whole line, the chip included, padded 2px above and below inside the 1px ring, so the fill shows 3px around the chip on both sides. Negative block margins of the same size give the room back: the line keeps its height and baseline, and the ring bleeds past the line, by Miguel's call ("make the pills container bleed over a bit"). The first version padded 1px less below to make up for the chip's baseline being off (D55), and was evened out with it. Checked in `e2e/attachments.spec.ts` (the same room above the chip as below) and by screenshot. |
| **D55**. A chip sits on its row's baseline | ✅ shipped 2026-10-06 | Miguel's report, 2026-10-06: "adding an image to a row makes its baseline shift. That is a big no-no," and the chip's label sat off the row's text. The chip is a flex box, and a flex box takes its baseline from its first item, the thumbnail, whose baseline is its bottom edge: the chip rose to put that edge on the line, its label sat 1.25px above the text beside it, and the line grew by as much, so the row went from 26.5px to 27.75px and its text moved down. The chip aligns its items by baseline now (`align-items: baseline`), so its baseline is its label's; the thumbnail is centred on its own (`align-self: center`), out of the baseline. The chip's box is then exactly the line's box, and a row with a chip, with or without a thumbnail, is the height of a plain row with its text in the same place. No line-height or offset is tuned for it. Checked in `e2e/attachments.spec.ts` (row height, text and label positions against a plain row) and in the packaged app. |
| **D56**. A text selection covers its chips and links | ✅ shipped 2026-10-06 | Miguel's report, 2026-10-06: "node pills, image pills and links keep their appearance when selected via mouse or Cmd+A." Chips and links are `user-select: none`, which keeps the caret out of them, and `::selection` paints nothing there, so the band D39 meant to read "over a chip alike" stopped at every atom: Cmd+A or a drag read as a band with holes. `useSelectionAtoms` (`lib/selection-atoms.ts`), mounted once at the app's root, marks the chips and links a selection covers whole with `data-in-selection` on each `selectionchange`; an atom holding an end of the range (a chip's label being renamed) isn't covered. The band is D39's `--selection`, the atom keeping its own inks. **A chip** takes it as a layer over its fill; its box is the line's (D55), so the band is the text's height. **A link** has no box of its own: its band is a `::before` under its text, `1lh` tall and set from the link's own box (`top: calc((100% - var(--link-pad) - 1lh) / 2)`), so it lands on the line exactly (measured: the chip's top and height to the pixel). A link that wraps takes the band line by line over its own box, about 2.5px short of the line at the top, since a positioned band would span every line it is on. **A virtual pill** takes it over its own box, as a chip. **A selected row** (D32) lays its 12% fill, now `--row-selection`, over its chips too, which had read as holes in it. **A node pill** at rest is a widget with no text to select, and Cmd+A on it did nothing: it selects the pill now, which fills (D51), as Cmd+A selects a row's text in the editor. Rejected: the solid fill a lone selected atom wears (D40), which would shout inside a Cmd+A; and letting links take the native selection (`user-select: text` while covered), which broke the band on the text after the link. Checked in `e2e/attachments.spec.ts`, `selection-atoms.test.ts`, and by screenshot in both themes. |
| **D57**. Trails: the bullet, the walking bar, the junction | ✅ shipped 2026-10-07 | TR1, [`plans/trails.md`](./plans/trails.md). No new primitive. **The bullet** is a line glyph in D30's table, `trail`: three 1.5px-radius stops on a 1px line rising left to right through the 16px box, drawn one ink step up like the magnifier, with no clone form. A first drawing; Miguel may redraw it. **The walking bar** (`TrailBar`, `.trail-bar`) sits under a stop's path at the crumbs' caption size and `--ink-faint`: the `.btn` primitive for Previous and Next, as the calendar's Previous day and Next day (they step the same way), between them the trail's glyph and name as a crumb (`--ink-muted`, the crumb's hover wash) and the place ("2 of 5", tabular figures). On a side trail's last stop, Next reads "Back to <trail>". **The junction** on a References entry for a trail is a `chip chip--muted row-inline-chip` button among the row's trailing chips, its hover the `--surface-hover` wash. Checked in the packaged app in both themes. |
| **D58**. A path stays on one line | ✅ shipped 2026-10-07 | Miguel's word, 2026-10-07, with a screenshot of a day's path wrapping onto a second line: "I don't want multiple-line breadcrumbs." No new primitive: `CrumbPath`, the one breadcrumb primitive (R5), folds for the page's path and a References entry's alike. `.crumbs` no longer wraps; it clips across only (`overflow-x: clip`, a 4px `overflow-clip-margin` so a focused crumb's ring shows whole). When the crumbs don't fit, the ones after the first fold into a `…` (`more_horizontal`, added to the Fluent set), styled as a crumb and classed apart (`.crumb-more`), since it names no place; as many of the last as fit stay (`lib/crumb-fold.ts`). A folded crumb stays in the row, absolutely placed and unseen, so every width is read whatever is folded and the fold can't oscillate; a ResizeObserver on the row and each crumb folds again before paint. The `…` opens a `ContextMenu` with `.app-menu`, the folded crumbs as its items (`.crumb-menu .crumb` aliased onto `.app-menu-item`, the chevrons hidden). Checked in the packaged app in both themes; `e2e/crumb-fold.spec.ts`. |
| **D59**. Settings › Trails, and the pane under its popovers | ✅ shipped 2026-10-07 | Miguel's word, 2026-10-07: the trail tag is one choice for the workspace, not a row in every tag's settings. A third rail entry, Trails (Fluent `directions`, added to the set), holds one field, "Default tag": a `.btn` holding the tag's own chip, or "None", opening the shared picker (D21) with the tags, None, and "Create #…" for what is typed; a caption in `.settings-storage-note` says what it does. Storage's row class became `.settings-control-row`, aliased. **The pane's layer**: it was at 1100 with the menus, over the pickers and floating editors at 1000 it opens, so a picker opened from it drew underneath. It is a window, under every popover: 990, over the app's own layers. The drag indicators (999) draw over it during a drag. |
| **D62**. A node's history: its bar, and what a version changed | ✅ shipped 2026-10-08 | H2, `docs/plans/history.md`. The bar sits under the path, as the trail bar does (TR1), in its caption type and faint ink: Older, the version's date (`Today, 14:32`, a day's name past yesterday) over its writer and what it changed, which opens every version by day in an `.app-menu` (`.app-menu-label` per day, the version in view `is-selected`), Newer, then Restore and Close, all `.btn`. A row the version added or changed rests on undo's wash (D44), held for as long as the version is in view (`is-history-added`, `is-history-changed`); a row it removed is put back where it was at half opacity, struck through (`is-history-removed`). The page shows no + rows, and its task boxes take no clicks. |
| **D60**. The app icon, light and dark | ⏪ reverted 2026-10-07, same day | Miguel's light and dark icons, 2026-10-07, on Apple's grid (an 824 px body centred on a 1024 px canvas): `icon.png` (dark) and `icon-light.png` at the repo root are the masters, and `build/` holds the `.icns`, `.ico` and 256 px `.png` made from the dark one, the bundle's icon in every theme. A Dock icon set from the theme while Aleph ran (`app.dock.setIcon`) was built and taken out at his word: macOS draws an icon a running app sets as it is, 4% smaller than the icons it reads from bundles (100 px against 104, measured in his screenshot) and without the highlights and shadows it adds to those. The work is kept on the branch `icon-follows-theme` (fbe42d1). Light and dark come back as an Icon Composer `.icon`, which electron-builder 26 compiles with Xcode 26's `actool` and macOS renders with its own effects in each appearance, everywhere. |
| **D61**. Walks: Came by, the walk's row, the day's Walks | ✅ shipped 2026-10-07 | TR3, [`plans/trails.md`](./plans/trails.md). No new primitive. **Came by** is the other names' caption line (`.hoist-title-also`), "Came by" in `--ink-faint` and what follows in `--ink-muted`, under the Also line when both show; open, its walks sit in the inline References panel's frame (1px `--color-surface-2`, `--radius-lg`, 8px 12px), so their rows read apart from the page's. **The walk's row** is a `.disclosure-toggle`: the ends at the caption size, semibold, `--ink-muted`, an arrow between in `--ink-faint`, then "· 5 stops · 10:42" in `--ink-faint` with tabular figures, and Fluent `edit` (16, added to the set) when it made something. Its steps are `OutlineItem` rows under the chevron, as a References subsection's; a dropped step's row is at 0.4, the drag source's dim, lifted to 0.75 under the pointer. **The toggle** is an outline chip (`chip chip--outline row-inline-chip`) with Fluent `add` or `subtract` (16, added), shown while the pointer is on its row. **Keep as trail** is the `.btn` primitive at the text column, and **Discard** beside it the `btn--ghost`, the quieter of the two. A kept walk is the trail's own row, its stops and time trailing in the meta style. **The day's Walks** is a `.references-section` with its own heading, "Walks", above References. Checked in the packaged app in both themes. |
| **D63**. The date picker's start, end and times | ✅ shipped 2026-10-09 | DT1 and DT2, [`plans/datetime.md`](./plans/datetime.md). No new primitive. A Date value's picker is `CalendarDatePicker` with a field above the month (a `.input`, the date in words, what it reads under it in the accent, "No date in that" in `--ink-faint`) and a footer under it, over a hairline (`--color-surface-2`): a row each for Start and End, the label in `--ink-faint` (the active one's label and day in the accent), the day as a text button with the hover wash, a time field (`.input`, 64px) beside each day, flag or not, empty for a day with no time, masked as it is typed (digits, the colon placed as the hour completes, `13` → `13:00` on leaving; `2pm` and `14h30` still read; third look, 2026-10-09, which took "+ Time" away), and the end's ✕ (Fluent's `dismiss`). The rows are a grid, `1fr 64px 20px`, so the two times line up whether or not the end's ✕ shows. "+ End" is a text button in `--ink-faint`. The days inside a range take `--accent-wash` (`.calendar-date-picker-cell.is-in-range`); its two ends are selected. **Revised 2026-10-11, the fourth look** (a day's click closed a day-only field's picker before its time field showed): the picker holds its draft on every field, the "with time" setting gone with its one job, and a day's click puts the caret in that end's time field. A last row (`.date-value-picker-actions`) carries "+ End" at its left while there is no end and a Done button at its right, the `.btn--primary` primitive, one per surface; Enter anywhere and a press outside write as Done does. |
| **D64**. Inline emphasis | ✅ shipped 2026-10-09 | E1, [`plans/inline-emphasis.md`](./plans/inline-emphasis.md). A run is a `span.em` with a class per style; no markers, no ground. `.em-bold` takes `--weight-emphasis` (new, `bolder`: a step bolder than its line, so a semibold title's bold still shows; a role token beside the three weights, which the type test requires); `.em-italic` is italic; `.em-underline` and `.em-strike` draw `text-decoration-line` in the text's own colour, both together when both apply, and carry into a pill inside the run. Code inside bold keeps its own face and weight (`font-synthesis-weight: none`). Highlight waits for its syntax. |
| **D65**. The command palette and the `/` menu | ✅ shipped 2026-10-09 | K1, [`plans/command-palette.md`](./plans/command-palette.md). No new primitive. **The palette** is Cmd+F's box (`.global-search-backdrop`, `-modal`, `-input-row`, `-results`, `-group-label`), its field "Type an action", its rows `.global-search-item.palette-item`: the name on the left, ellipsised, and the key on the right (`.palette-item-keys`, a `kbd` in the UI face at the caption size, `--ink-faint`), written as the Mac writes keys (`⇧⌘↑`). Group labels show while nothing is typed. **The `/` menu** is the @ menu's surface (`PortaledAutocomplete`) and rows (`.mention-autocomplete-item.action-autocomplete-item`), the key on the right as in the palette. |
| **D66**. Settings › Shortcuts | ✅ shipped 2026-10-09 | K2, [`plans/custom-shortcuts.md`](./plans/custom-shortcuts.md). No new primitive. A group per `.settings-field`, its label the group's name; an action per `.settings-control-row.shortcut-row` (`--control-height`): the name in `--ink` on the left, on the right Reset (`.btn--ghost`, once changed) and the keys as a `.btn.shortcut-keys` (72px at least, centred): ⌘B, or None in `--ink-faint`; while it records, "Type the keys" in `--accent` (`aria-pressed`). A line under the title (`.settings-storage-note.shortcut-notice`) says which action lost its keys. Reset all, a `.btn`, closes the list. Fluent's `keyboard` (20, regular) in the pane's list. |
| **D67**. The sidebar's folded group, and the Trash | ✅ shipped 2026-10-09 | TV1, [`plans/trash-view.md`](./plans/trash-view.md). No new primitive. **The folded group** (`.sidebar-folded`) sits at the sidebar's bottom: the Library, Tags, Properties and Trash as the sidebar's own `.sidebar-item` rows, with their section icons (Trash is Fluent's `delete`, 16, regular and filled), shown while the group is open or one of them is in view; under them a `.titlebar-btn.sidebar-fold-toggle` in `--ink-faint`, a chevron (up to fold, down to open). **The Trash** is a section: its title (`.section-title`) and Empty trash (`.btn`) on one line (`.trash-header`), then each trashed block as a references entry (`.references-entry.trash-entry`): its path above (`EntryPath`, starting at the bullet column's edge, review 2026-10-09; a References entry's path keeps lining up with the text), its row an `OutlineItem` with `listingRow` in the shell's `readOnly` mode (review 2026-10-09: the row's own editor, not editable, in place of a text span; its rows open under it the same way, with no menu of their own), and at the row's right, on its first line (`.trash-entry-extras`, review 2026-10-09: the trash row doesn't wrap, its text cell gives way instead), when it went (`.trash-entry-when`, the caption size in `--ink-faint`) then Restore and Delete for good as `.references-entry-link-button`. Empty reads in the caption style, `--ink-faint`; while the list is read, `.trash-reading` in the same dress says "Reading the trash…", then "Reading N of M back from history…" as blocks come back (third look, 2026-10-09), and the empty words wait for the list. Delete for good and Empty trash confirm in `ConfirmDialog`, destructive. **Revised 2026-10-14**: Tags and Properties are two rows of the group, Tags drawing Fluent's `tag` and Properties `text_field`, 16, regular and filled. `tag` is the tag bullet's drawing at the sidebar's size, taken from Fluent for its filled form, which marks the current section; `flowchart` went with the switcher. |
| **D68**. The sticky trail, and a section's crumb as its icon | ✅ shipped 2026-10-09 | ST1, [`plans/sticky-trail.md`](./plans/sticky-trail.md). No new primitive: `CrumbPath` and `CrumbItem` (R5). **The trail** (`.sticky-trail`) is one line, `--trail-height` (28px, new, beside the chrome's measures on `:root`), sticky at the band's bottom edge, above the band (z 21) and under the sidebar (22); its crumbs as the page's path. While it holds (`data-stuck`), the band (`.main-titlebar::before`) grows by its line, at once, and `.app-main`'s `scroll-padding-top` grows with it. Content passes under both, frosted, as under the band. **A section's crumb** (`.crumb--icon`) draws `SectionIcon` at `--icon-sm`, `--icon-xs` in a compact path, the name kept in `.crumb-label-hidden` (visually hidden) and the tooltip. Checked in the packaged app in both themes. |
| **D69**. A list's view: the chip, the group heads, View… | ✅ shipped 2026-10-09 | V1, [`plans/views.md`](./plans/views.md). One decoration added to the row primitive, `header` (rule §10). **A group's head** is the value's node as its `OutlineItem` (`.outline-item-row.is-group-header`): its text a `.view-group-head` button at the caption size, `--weight-semibold`, `--ink-muted` (`--color-text` on hover), its bullet hidden with its column kept so the text lines up with the rows under it, `--space-4` above. A value that isn't a node, and "No <field>", is a `.view-group-label` in the same dress, 24px in to meet the text. **The chip** (`.view-chip`) is `chip chip--muted row-inline-chip` as a button, the junction chip's hover (`--surface-hover`, `--ink`), on a line of its own right above the list, under the Properties (2026-10-11): `.row-view` while a row is open, at its children's left edge, 4px under the row's text or 12px under its Properties and 2px over the first child; `.hoist-title-view` on a page, 16px under the title, its tags or its Properties and 4px over the list. **Revised 2026-10-11** (your look): in `.block-decoration-chips` after the text, at the row's right, it read as the page's on the first row under a title and pushed the row's tags onto a line of their own. Beside it, **Clear** (`.view-chip-clear`, review 2026-10-09): the word alone at the caption size in `--ink-faint`, `--ink` on hover, in the chip's box (19px, the inline chip's 4px above) so the two centre together (third look, 2026-10-09); it takes the view off, one undo step. **View…** (`.view-panel`) is the names editor's surface (`PortaledAutocomplete`, D38's glass), a label column (84px, caption, `--ink-faint`) beside its control: `Select` with `.select` for Sort and Group, `SegmentedControl` for the direction and Completed; while a view is on, **Clear** (`btn btn--ghost`, right-aligned in `.view-panel-footer`, review 2026-10-09). The question before a move in a sorted list is `ConfirmDialog`. Checked in the packaged app in both themes. **The title's View button** (`PageViewButton`, `.page-view-button`, review 2026-10-09): View… one click away. A `btn btn--ghost` sized as the window's chrome buttons (32px square, `--radius-md`, `--icon-lg`), Fluent's `options` (the sliders), absolute at the top right of the title's first line, which keeps clear of it (`max-width`). Hidden at rest; shown over `--motion-quick` while the pointer is over the title, while it has focus, while its panel is open, and all the time while the list has a view (`.is-on`, review 2026-10-09). **The dot** (`.page-view-button-dot`): 6px, `--accent`, 4px in from the button's top-right corner, while the list has a view (`isNoView` false). It opens the same `ViewPanel` as the chip and the menu, with the button as the panel's trigger (D49), so a click toggles. A code block's page keeps its corner for its tools, and the anchors (Home, the Library, Tags, Properties) have no menu and no button. **Revised 2026-10-11** (autopilot; TASKS.md, "No View options in Library, Home, or Calendar nodes"): Home's and the Library's section titles and a day's title carry the same button, in `.section-title-wrapper`, which takes the hoisted title's placement rules, with the view's chip under the title (`.hoist-title-view`). |
| **D70**. Figures for PDFs, audio and video | ✅ shipped 2026-10-09 | MD1, [`plans/media-figures.md`](./plans/media-figures.md). No new primitive: the image's figure (`.attachment-image`, now `AttachmentFigure`) with a kind class (`.attachment-figure--pdf`, `--audio`, `--video`). **A PDF** is its first page on a canvas (`.attachment-figure-pdf`), paper white (`#fff`, the page's own colour in either theme), the image's radius and soft border, the zoom-in pointer. **Audio and video** are the platform's players at the figure's width, the image's radius. Until resized: PDF 420px, audio 360px, video 480px, each `max-width: 100%`. **The whole PDF** opens in Chromium's viewer in an iframe on the lightbox's backdrop (`.attachment-lightbox--pdf`, `.attachment-lightbox-pdf`: 960px at most, the window's height less 48px, the image's shadow; the viewer paints its own ground), with a close button (`.titlebar-btn`, Fluent's `dismiss`) where the profile button sits. |
| **D71**. Web embeds and Settings › Previews | ✅ shipped 2026-10-09 | MD3, [`plans/media-figures.md`](./plans/media-figures.md). No new primitive. **The question** (`.web-embed-ask`) is a caption line in `--ink-muted` under the row, indented to its text as the figures are, with a `.btn` (Show) and a `.btn--ghost` (Don't show). **A player** is a 16:9 frame, 480px wide at most, `--color-border-soft` and `--radius-sm`. **A card** (`.web-embed-card`), a bookmark: a button 480px wide at most, the same border and radius, no fill (`--surface-hover` under the pointer); its title semibold on one line, its description at the caption size in `--ink-muted` clamped to two lines, its site at the caption size in `--ink-faint`; the image 96×64, cover, `--radius-xs`, on the right. **Settings › Previews** lists each site as a `.settings-field` row (`.preview-site-row`): its name, a `SegmentedControl` (Show, Don't show) and Forget (`.btn--ghost`); Fluent's `globe` (20, regular) in the rail. **Revised 2026-10-14 (D92)**: each site is a row of the Settings layout, its name on the left, a `Switch` and a trash icon button (`delete`, its tooltip naming the site) on the right; the column of centred name, segmented control and Forget is gone. |
| **D72**. Text settings | ✅ shipped 2026-10-09 | E2, [`plans/text-settings.md`](./plans/text-settings.md). Three tokens, each set by an attribute on the root from Settings › Appearance: `--font-text`, the face of rows, titles and notes (`--font-ui` by default; `--font-serif`, new, `ui-serif` and New York first; or `--font-code`); `--type-scale` (D46's own multiplier) at 14/15 or 17/15, so the body is 14 or 17px and every size and icon follows; `--page-width` (new), 720px, 960px or 100%, the page column's max-width. Three `SegmentedControl`s under Theme. |
| **D73**. The tab bar | ✅ shipped 2026-10-09 | W1, [`plans/tabs-and-windows.md`](./plans/tabs-and-windows.md). No new primitive. In the titlebar's row, after Back and Forward, from two tabs (`.titlebar-tabs`, `--space-4` in). A tab (`.titlebar-tab`): 28px tall, 64–200px wide, `--radius-sm`, its page's name at the caption size in `--ink-muted`, ellipsised; under the pointer the hover wash (`--surface-hover`); the active one the sidebar's selected fill (`--surface-selected`) and `--ink`, no weight change, so the tabs never move. Its × (Fluent's `dismiss` 12, 18px square, `--radius-xs`, `--ink-faint`, `--color-surface-2` under the pointer) shows on the tab under the pointer and the active one. + is a `.titlebar-btn` (Fluent's `add` 16). No drag region over them. |
| **D74**. Quick capture's window | ✅ shipped 2026-10-09, revised 2026-10-11 | W2, [`plans/tabs-and-windows.md`](./plans/tabs-and-windows.md). No new primitive: the row is `OutlineItem` in an `OutlinerShell`. A frameless panel, its box 600 wide, centred a fifth of the way down the pointer's screen; its top holds the box (`.capture-window`): `--surface`, `--color-border-soft`, `--radius-lg`, as tall as its row and scrolling past the window's height. Its first line (`.capture-where`), at the caption size: the Calendar's icon, "Today" in `--ink`, the day in `--ink-muted`; it moves the window. **Revised 2026-10-11** (Miguel's look on a real screen): padding `--space-5` `--space-6`, `--space-3` between the line and the row; the icon centred over the row's bullet and "Today" lined up with its text (the icon in a box as wide as the bullet's column, 20px, then the column's 4px); the box draws `--shadow-lg` itself, in 32px of clear room the window keeps around it (`CAPTURE_SHADOW_ROOM`), since macOS's shadow for a see-through window traced the box and its menus with a jagged dark rim (the box joins the surface ratchet's allow-list: it holds a row, so it can't carry `overlay-surface`, which marks a popover that owns the keys); an Add button at the end of the row's last line, `.btn--primary` `.btn--icon` (28px) with Fluent's `arrow_enter_left` at `--icon-md` (`.capture-add`, the row and it in `.capture-entry`, bottom-aligned, `--space-4` apart); the menus in the window (`.capture-mode .overlay-surface`) opaque `--surface` with no blur, the glass as it reads over a blank page, since their backdrop filter can't reach the app behind the window. `TooltipLayer` is mounted there too. The rest of the window is clear, room for the row's menus, and lets clicks through. In Settings › Shortcuts, a line under Quick capture's row (`.shortcut-unheld`, `.settings-storage-note`) when another app holds its keys. Keys show `Space` by name (`⌃⌥Space`). |
| **D75**. The side pane | ✅ shipped 2026-10-09 | W3, [`plans/tabs-and-windows.md`](./plans/tabs-and-windows.md). No new primitive: the page column's own scroller (`.app-main`, with `.app-main--side`) and `ViewBody`. Fixed on the right (`.side-pane`), `--side-pane-width` (new, `clamp(320px, 42vw, 640px)`), on `--color-bg` with a `--color-border-soft` left edge; the page column, the titlebar, its band and the graph end at its edge. Its bar (`.side-pane-bar`) on the titlebar's line: `.titlebar-btn` Back and Forward (Fluent's `arrow_left`, `arrow_right` 20), the page's name at the caption size in `--ink-muted`, ellipsised, and × (`dismiss` 16); it moves the window. Inside, the chrome's measures are zero: the stuck trail sits at the pane's top on `--color-bg`. |
| **D76**. The year after a link to a day outside this year | ✅ shipped 2026-10-10 | Miguel's answer of 2026-10-09 (TASKS.md, Calendar & dates): a date mention's label names no year ("Friday, 25 September"), since the label is written into the file and one naming the year would change meaning with the calendar; on screen, a link to a day outside this year shows the year after its label, "Saturday, 25 September 2027". No new primitive: a stylesheet (`DayYears`, `lib/day-years.ts`), one rule per year naming the links to every day of it, drawing the year as the link's `::after` in the label's own ink and line, as the link tints are a stylesheet (D52). The row's text stays the label as written, so a copy carries no year. The days are read again once a run of writes settles, as the tints are, since a mention of a new date makes its day; the year is this one at that read, so a year that turns while Aleph runs takes the next write to show. `e2e/day-year.spec.ts`. |
| **D77**. Menus hover in translucent ink | ✅ shipped 2026-10-10 | Miguel's answer of 2026-10-09 (TASKS.md, Styling): the workspace picker's hover, `--surface-hover`, an opaque grey tinted by the chrome's hue, clashed with the sidebar's colours seen through it; every menu now takes one neutral, translucent hover, so menus stay alike. One token, `--menu-hover`, ink at 6% over whatever is behind (`color-mix(in srgb, var(--ink) 6%, transparent)`), declared once for both themes as `--surface-selected` is; on `.app-menu-item` (the app menus, the workspace picker, the history menu, the settings rail), the crumb fold's crumbs, the row's menu (`.block-context-menu-item`, which had the older `--color-surface-2`) and the settings popovers. `--surface-hover` stays on buttons, chips, selects and the pickers' rows. Measured in the packaged app in both themes. |
| **D78**. The settings window is one surface of glass | ✅ shipped 2026-10-10 | Miguel's answer of 2026-10-09 (TASKS.md, Styling): the section rail (`.settings-pane-nav`) painted `--surface-sunken`, opaque, over the window's glass (D38), like a source list; it paints nothing now, so the rail and the content are the one frosted surface, with the `--rule` divider between them. Checked in the packaged app in both themes. |
| **D79**. A bullet's tooltip: when the block was made and last edited | ✅ shipped 2026-10-10 | Miguel's design of 2026-10-08 (TASKS.md, Outliner). No new primitive: a `title` on the bullet's column (`.outline-item-toggle`), drawn by D26's tooltip layer after its 600 ms rest, so a click or a drag never raises it. The text (`lib/block-times.ts`): "Created 3 Oct 2026 · Edited 8 Oct, 14:03", the day and month short, the year always on Created and on Edited only when it isn't this one (as a date link's, D76); a block not edited since its making says "Created 3 Oct 2026, 09:15" alone. "Edited" is the block's own text and fields, from `:UPDATED:`; a row under it leaves it alone, and a clone shows its node's times. Every bullet through `BlockBullet`: the rows, the calendar's, the sidebar's pins. `e2e/bullet-tooltip.spec.ts`. |
| **D80**. Spellcheck, a switch in Settings › Appearance | ✅ shipped 2026-10-10 | Miguel's design of 2026-10-08 (TASKS.md, Outliner): off by default, a switch in Settings; the system's text replacements apply either way. No new primitive: a `settings-field` under Page width, D5's `SegmentedControl` (On, Off) with a `settings-storage-note` under it, as Record walks is. Kept on this machine (`lib/spellcheck.ts`, `localStorage`), read by every content editor (a row, its note, a hoisted title, a file's name) and applied at once; code, the search boxes and the pickers stay unchecked. `e2e/spellcheck.spec.ts`. **Revised 2026-10-14 (D92)**: a `Switch` on its row, as every yes-or-no in Settings is now (Record walks too). |
| **D81**. A menu over the sidebar backs the strip it covers | ✅ shipped 2026-10-10 | The workspace picker had no blur over Home and Calendar (filed 2026-10-02; found 2026-10-07): Chromium blurs nothing behind a popover where the window is see-through, and under the sidebar's veil (`--glass-thin` on the native material, D17) it is, while Graph's opaque canvas gave the blur something to work on. Miguel's answer of 2026-10-09, the first of three fixes: while a menu is open, `ContextMenu` paints `.overlay-backing`, the page's floor (`--color-bg`) in the menu's own shape, its corners rounded as the menu's and cut where the sidebar ends (Miguel's look of 2026-10-10: a plain strip showed its square corners past the menu's round ones), below the sidebar (z 21 under its 22), so the veil rests on pixels and the menu's glass (D38) blurs them; through the glass the strip reads as the sidebar does over Graph. Every overlay the primitive draws gets it; over Graph it changes nothing, and with the sidebar hidden there is none. `e2e/overlay-backing.spec.ts`; checked by screenshot in the packaged app. |
| **D82**. The @ menu's Ignore row | ✅ shipped 2026-10-10 | Miguel's ask of 2026-10-10: a typed `@` could not be dismissed, since every key after it reopened the menu. The menu's last row, `.mention-autocomplete-ignore`, set after the list, which scrolls in a box of its own (`.mention-autocomplete-scroll`), so the row is in view from the start and nothing passes under it (Miguel's look, the same day: it sat under the list, out of sight until the list was short): "Ignore" as a muted word at the caption size (`--ink-muted`, `--ink` on the menu hover) with "Esc" in `--ink-faint` at its right, over a `--rule`; it does what Escape does (`lib/ignored-triggers.ts`). No new primitive: the create row's box, muted. |
| **D83**. A Date value is a pill | ✅ shipped 2026-10-11 | The fifth look, [`plans/datetime.md`](./plans/datetime.md), from Miguel's ask: a date already in a field could be emptied only by the row's menu. No new primitive. The value is `PillWidget`, the widget every pill is, labelled with the date, and its row's bullet is the diamond (`cloneGlyph`, a decoration: the value stands for its day). The calendar trigger rides inside the widget after the pill, through the widget's new `after` slot (`.pill-widget-after`, `--space-1` from the pill, its own press kept), so the room right of both still places the caret. A press on the pill selects it, Backspace from the caret selects it and a second takes the value, typing beside it does nothing, Enter or a double press opens the picker, a double press on the diamond opens the day. An empty value keeps the trigger alone with "Pick a date". The outline's marquee now leaves a press on any pill widget to the widget (`[data-pill-widget]`), which only rows in pill mode had. Checked in the packaged app in both themes. **Revised 2026-10-11** (Miguel's look): the calendar icon is attached to the pill, with no room between, and the caret right of the date stands after the icon (`data-has-after` on the widget; the caret slot follows the control). |
| **D84**. The graph's far plane: a dot grid and a glow | ⏸ stashed 2026-10-11 | Built 2026-10-11 (ea12af0) from the graph backdrop item: 1px dots every 32px and a faint accent glow at the graph's centre of mass, a quarter as fast as a pan, by transform alone. Taken out the same day at Miguel's word ("not a fan"); the item is Parked in TASKS.md, and `git cherry-pick ea12af0` brings it back whole. |
| **D85**. A search clause's chips: what looks alike, and what differs | ✅ shipped 2026-10-11 | Your look of 2026-10-11. A chosen value is one chip, whatever its type: `.search-clause-chip`, the accent's wash with the cross after the label, muted when stale; a date's, a day or the live "today", included, which were the warning's yellow (`.search-clause-chip-constant`, gone) and a date pill. A tag in a clause is one too, its label alone (your look of 2026-10-12; it was the rows' `TagChip` for a day). One exception: a node clause's node, its own pill (everything is a node). The adds stay dashed (`+ tag`, `+ value`, the clause adds). The quick picks (today, now), outlined round pills beside the chip, went on 2026-10-12: the live Today and Now are buttons in the clause's picker, the Date value's picker in its single-point mode (`.date-value-picker-live`, styled as its "+ End"), and `.search-clause-quick-chip` is gone. Every part of a clause centres on its selects (`.search-clause-single-value` takes their 28px, as `.search-clause-values` has), and a chip's cross on its label's x-height (2026-10-12). |
| **D93**. What a list shows: a row's details, a result's path | ✅ shipped 2026-10-14 | TASKS.md, Outliner and Search, your answers of 2026-10-13 and 14 (`:SHOW:`, [`plans/views.md`](./plans/views.md)). No new token or primitive. **A row's details** (`.row-details`, `RowDetails`): the values of the fields its list shows, at the caption size in `--ink-muted`, tabular numbers, centred on the first text line as the tag pills are (20px), one line cut with an ellipsis (half the row at most), the field names in the tooltip. Last in the row's flow, after the tags and inside their group (`.block-tags`), so a sorted list's values end on the reference count's column and wrap with the tags as one group, pushed right; with no tags, its own `margin-left: auto` does the same. **A result's path** (`.row-path`): the References entry's compact `EntryPath` (D-entry of the crumbs, V5), above the row in `BlockRowShell`'s new `above` slot, its labels lined up with the row's text (21px). **View…**: Show is a row of the panel, each field a `.search-clause-chip` with its × (D85's look, beside the search setup that uses it), then a `Select` ("Nothing" or "Add a field"), the row left out when no field applies; Paths a `Switch` (D92), on a search node alone. The chip adds "Paths" and "Shows tempo, data". Checked by screenshot in the packaged app. |
| **D92**. Settings is one form: page, groups, rows; the `Switch` | ✅ shipped 2026-10-14 | Miguel's Inbox of 2026-10-14: Settings › Previews centred each site's name, a Show/Don't show segmented control and a Forget link in a column ("amateurish"), and he asked that later settings work follow good practice by a framework, a written rule, or both. Both. **Why it happened**: each section laid out its own rows from loose classes (`.settings-field`, a column; `.settings-control-row`; `.settings-storage-note`), and Previews' `.preview-site-row` put `display: flex; align-items: center` on that column, centring it. **The layout** (`components/settings/SettingsLayout.tsx`, primitives.css): `SettingsPage` (the heading-size title, a caption lead in `--ink-faint`, 62ch at most) › `SettingsGroup` (an optional title, the caption semibold in `--ink-muted`; an optional note under its rows; optional actions, right-aligned under it) › `SettingsRow`: the label at the body size in `--ink`, its description under it at the caption size in `--ink-faint`, the control on the right, centred on the line, `--space-7` between them; a row is at least `--control-height` plus `--space-4` above and below; rows of a group are parted by a `--rule` hairline; a narrow pane wraps the control under the text, still on the right. `stacked` puts a wide control (the colour pads) under its label, full width. `SettingsEmpty` stands for a list with nothing in it. A readout in place of a control is `.settings-item-value`. **The controls**: a yes-or-no is a `Switch`; two to four choices a `SegmentedControl`; more, a picker; an action a `.btn`; removing the row's own thing a `.btn--ghost.btn--icon` with Fluent's `delete` (16) and a tooltip that names it. A description sits under its label. **The `Switch`** (`components/buttons/Switch.tsx`, `.switch` in primitives.css): the graph options' toggle made the one switch, 28×16, the track `--rule-strong` off and `--color-accent` on, a 12px knob in `--color-bg` with `--shadow-sm` sliding on `--motion-travel` and `--ease-spring`; a `button` with `role="switch"`, so Space flips it and a wrapping `<label>` passes clicks on; `--focus-ring` on keyboard focus. The graph's three options use it; `.graph-toggle*` is gone. **The sections**: the rail is one list (`SECTIONS` in `SettingsPane.tsx`), so a section is an entry and a component; Appearance moved to `AppearanceSection.tsx`, its draft still held by the pane so it outlasts a visit to another section. Appearance groups Theme; Text (Font, with a line on what it sets, Text size, Page width, Spellcheck as a switch); Colours (the two pads stacked, a note that Save keeps them, Use defaults · Revert · Save as the group's actions, so Save's reach is the group's). Storage: Attachments, "In the workspace folder" with its count, "Unused" with what is unused and Clean up…. Trails: Default tag and Record walks (a switch). Shortcuts: a lead on how to record keys, which a lost key's notice takes over in `--ink`; each group of actions a group, Reset all as the last group's action; an unheld global key's line in `--warn` under its label. Previews: the lead, then Sites. **The guard**: `settings-layout.test.ts` holds every `*Section.tsx` to a `SettingsPage` with `SettingsRow`s, no layout class of its own, and no on/off or show/hide segments. Checked by screenshot in the packaged app, both themes, at the pane's default and narrowest widths. |
| **D91**. A task's repeat: the picker's row and the icon | ✅ shipped 2026-10-14 | DT4, [`plans/datetime.md`](./plans/datetime.md). No new token. **The row** (`.date-value-picker-repeat-row`, a `.date-value-picker-row` whose controls span the day's and the time's columns, its × in the end's): "Repeat" in the label's dress (`--ink-faint`, its width its own), "every" in the text's ink, the count a `.input` 44px wide at the caption size, centred, and the unit a `Select` (day, week, month, year, singular for 1). A repeater Aleph doesn't set (`++`, `.+`, hours, from Emacs) shows as its Org form in the day's dress, "Set in Emacs: …" as its tooltip, with the × alone. **+ Repeat** is "+ End"'s dress, beside it, on a task's value alone. **The icon** after the pill and its calendar icon: Fluent's `arrow_repeat_all`, 16, regular, in the calendar trigger's own dress (`.date-property-trigger`: `--color-text-faint`, the accent on hover), the repeat in words in its tooltip ("Every 2 weeks (+2w)"); a click opens the picker. The guess line under "Type a date" adds " · every 2 weeks", or "… needs a task" where none can be set. Checked by screenshot in the packaged app. |
| **D90**. The thread to the active row | ✅ shipped 2026-10-14 | TASKS.md, Outliner, your answers of 2026-10-08 and 13 (Logseq's bullet-threading plugin as the reference). No new token: the thread is `--accent`, 1px, as wide as the guide it lies on. **Where**: from each ancestor's bullet down its guide to the child on the path, then a curve (`border-bottom-left-radius: 8px`) into that child's bullet, ending 3px short of the dot, under a folded row's disc. The path is the rows holding focus (`:focus-within`): the caret, a pill, a note, a field being edited; a row selection takes focus out of the editors, so it draws none, and nor does focus outside the outline. A page's top-level rows have no bullet above them, and the Properties table no guide (D-entry of the table), so neither draws one. **How**: CSS alone. Each `.outline-item-children` scopes `anchor-name: --thread` (`anchor-scope`), the toggle of its child on the path takes the name, and the list's `::after` runs from its top to that toggle's centre (`bottom: anchor(--thread center)`), so its length is the layout's whatever the rows above hold; the ancestor's row draws the stretch from 8px under its bullet (clear of the widest glyph) to its children as its `::after`. It switches instantly, ambient state (motion rule 6). `e2e/active-path.spec.ts`. |
| **D89**. The Mac's modifier keys in code | ✅ shipped 2026-10-14 | TASKS.md, Styling, your answer of 2026-10-13. IBM Plex Mono has no ⌃ ⌘ ⌥ ⇧, and they fell back to Menlo, whose drawings stand about half a letter high. They come from JetBrains Mono now: a four-glyph subset (`src/styles/fonts/jetbrains-mono-keys.woff2`, 3 KB, OFL 1.1 beside it) as `'Aleph Keys'`, a `@font-face` with that `unicode-range` at the top of tokens.css, second in `--font-code`, so Plex draws everything else and every surface that reads the code face (inline code, code blocks, Mono text) takes them. Measured against Plex (caps 0.698em, column 0.600em): JetBrains Mono's advance is 0.600em, so a code block's columns hold (four ⌘ as wide as four H, `e2e/inline-code.spec.ts`), and ⇧ 0.79em, ⌥ 0.73em, ⌘ 0.60em tall; DejaVu Sans Mono's are Menlo's own small drawings (⇧ 0.36em wide, 0.56em tall), so it wasn't taken. A font is never inlined as a data: URI (`assetsInlineLimit` in `electron.vite.config.ts`): the CSP's `font-src` is `'self'`. |
| **D88**. Cmd+F marks the shared words | ✅ shipped 2026-10-14 | TASKS.md, Search, your answer of 2026-10-13. No new token. A result's title marks each word it shares with what was typed, accents, case and a plural aside (`sharedWordRanges`, `packages/shared/src/word-match.ts`: a light stemmer of Aleph's own, plurals only, Portuguese and English, so "reuniões" marks for "reunião" and "notes" never for "not"), as `mark.suggestion-row-hit`: `--color-accent`, at the title's weight, no ground, so it reads on the selected row's `--color-surface-2` as on the rest and never as a selection or D86's highlight. Only the title; the path and the tags stay as they are. A result found by meaning alone shares no word and marks nothing. **Revised 2026-10-14** (your look): the first build marked them in the title's ink, semibold, which read as no highlight at all. |
| **D87**. Long menus: one placement, a scrolling list, its fade | ✅ shipped 2026-10-13 | Your report of 2026-10-13 (the Source list of 27 tags cut off with no scroll). No new primitive. **One placement**: `lib/floating.ts` (`float`) places every overlay, the autocompletes and pickers (`PortaledAutocomplete`), the menus (`ContextMenu`) and the date picker (`CalendarDatePicker`): under its anchor or at its point, above when there's no room below, held 8px inside the window and clear of the titlebar (`chromeInset`), no taller than the room it has. `ContextMenu` measured itself during the pop's first frame (`scale(0.97)`), so a menu up to 3% taller than the window measured as fitting and ran off its bottom; floating-ui measures the layout box. A menu opened from a button takes the button (`anchorRef`, `placement`, `gap`), and re-places as its content changes. **The list** (`.overlay-scroll`, inside `.overlay-menu`, a flex column) scrolls, the surface keeping its glass; each edge fades over `--space-6` while there's more past it, a scroll-driven animation on two registered lengths, so a list that doesn't scroll stays sharp. **A list that grows with the workspace** opens as the searchable picker (`ChoiceButton`'s `searchable`): a fixed-options field's Default, a tag's Checkbox sets, Done and Not done. |
| **D86**. The selection toolbar, and highlight's yellow | ✅ shipped 2026-10-12 | [`plans/selection-toolbar.md`](./plans/selection-toolbar.md), from your entry of 2026-10-11 and answers of 2026-10-12. No new primitive. **The toolbar** (`SelectionToolbar`, `.selection-toolbar`) is the overlay floor (D15, D38's glass, `aleph-pop` from the selection's edge it stands on, D29), one row of buttons with `--space-1` between them and `--space-2` around, centred `--space-4` above the selection and flipping below near the top of the view. A button (`.selection-toolbar-btn`) is the ghost button (`btn btn--ghost`), 28px square, a 16px Fluent glyph at `--icon-md` (its size takes two classes, `.selection-toolbar > .selection-toolbar-btn`: primitives.css loads after outliner.css, and `.btn`'s caption size and padding had drawn the glyphs at 12px until your look of 2026-10-12): `text_bold`, `text_italic`, `text_underline`, `text_strikethrough`, `code`, `highlight`, `link`, `text_clear_formatting`, `search`. One that shows on (`aria-pressed`, the whole selection has its style) is tinted as an open chip is (D40): `--accent` on `--accent-wash`, `--accent-wash-hover` under the pointer. A 1px `--rule` (`.selection-toolbar-rule`, `--space-2` short of each edge) parts the styles, Link and the tools. The tooltip names the action and its keys, the person's own (K2). It leaves at once, since a key or a click already moved on. **Highlight** (`.em-highlight`) is a new token, `--highlight`: a yellow marker's wash as a `light-dark()` pair, translucent (`oklch(0.92 0.15 100 / 0.8)` light, `oklch(0.8 0.15 95 / 0.32)` dark) so it reads on any ground and the selection band (D39) lays over it, the text keeping its ink: 14.8:1 in light and about 7:1 in dark. Yellow so it is never taken for the selection or the undo mark (D44), which are the accent's. Square, as tall as the selection band and the caret (your look of 2026-10-12, which took off its `--radius-xs` ends): the glyph box grown by half the leading either side, by `padding-block: calc((1lh - 1em * var(--font-text-box)) / 2)`, an inline box's padding, which moves no text. `--font-text-box` is a new token, the text face's glyph box in ems as measured in the packaged app: SF 1.178, New York 1.358, Plex Mono 1.17, set with the face (E2). Wrapped lines meet, as a selection's do. Checked by screenshot in the packaged app in both themes, and within half a pixel of the line in all three faces (`e2e/selection-toolbar.spec.ts`). |
| **D10**. Collapse the duplicated dark palette | ✅ shipped 2026-10-10 | The dark tokens are written twice: once under `[data-theme='dark']` and once under the `prefers-color-scheme` block, because a media condition cannot join a selector list. They are identical today and `src/styles/tokens.test.ts` fails if they drift. The real fix is the CSS `light-dark()` function, which states both values in the light block and collapses the other two, leaving one place to edit. Chromium has supported it since 123, so Electron can take it whenever this is worth the churn. Claude, 2026-10-08, autopilot: left, a call for you. `light-dark()` takes colours only, and 73 of the dark block's 185 declarations are not colours (the hue and chroma inputs, `--light-drop`, the tint mixes, the blur, shadows, the focus ring, the fonts), so they stay written twice; and it reads `color-scheme`, which `:root` would set per theme and which also turns native controls and scrollbars dark. So it halves the duplication, and the test stays for the other half. Worth it? Your answer, 2026-10-09: do it. Every colour token becomes a `light-dark()` pair, as the tag swatches and code colours already are; the declarations that aren't colours stay in the two dark blocks, held equal by the test. Shipped 2026-10-10 (autopilot): the 26 colour tokens the dark blocks redeclared (the grounds and surfaces, the inks, the rules, the accent family, the selection, the scrim, the status colours) are `light-dark()` pairs in the light block; the dark blocks keep the tint steps and the shadows, held equal by the test, which now also fails on a colour written back into them. Every token's computed value in both themes was dumped before and after in the packaged app and compared equal. |

### The direction

Recorded in full at the top of `src/styles/tokens.css`. In short: Aleph's
substance is plain text in a file the user owns, so the interface is set like
a page — the user's own words carry the only real contrast and everything else
recedes until asked for.

Three rules fell out of that and are worth restating, because each one
overturned something the app was doing:

1. **Ink, not grey.** The neutral ramp is tinted toward the accent rather than
   pure grey, so the accent reads as native to the surface instead of applied
   on top of it.
2. **The accent is rare.** The Properties view had two accent chips on every
   row — fifty-odd lavender objects with nowhere for the eye to rest. Those
   are information, not actions, so they sit quiet and only the *notable*
   state (multi-valued) keeps the accent.
The motion language (Token layers, Motion) builds on 3 and 4.

3. **Motion answers an action.** Expanding, opening and pressing animate,
   because they show what changed. Whatever an outline row's hover changes
   switches instantly: the reference count brightening, the `required` word.
   The row itself takes no highlight (D32).
   The pointer crosses dozens of rows on its way anywhere, and a transition
   on each reads as lag. Other hover states may animate, such as pointing at
   the bullet itself; Part 5 of the roadmap sets how. *(Narrowed 2026-09-27
   from "nothing animates on hover in the outline".)*
4. **A move is carried by the thing that moves.** Tab indent slides the row
   into its new parent through one shared-layout morph, and the container it
   lands in appears at full size, silent. A presence animation on that
   container wins the pixels: growing from `height: 0` under
   `overflow: hidden`, it clipped the arriving row away for the first frame
   and then faded it in through a growing window. Presence animations belong
   to content that appears and disappears, which is collapse and expand.

Two defaults were deliberately not taken. The accent is a deep lapis rather
than the framework indigo it replaces, which was bright enough to pull the eye
off the text on every tagged row. And the all-caps tracked-out section labels
are gone — `PINNED` is now `Pinned` — because that treatment is harder to read
than the sentence case it replaces and appears in every generated interface.

**Sequencing:**
- D0 first — small, contained, high leverage. Single PR.
- D1 next — pairs with audit R2; visible payoff.
- D2 thereafter — small, visible.
- D3–D5 as items in the audit force consolidation. No pre-emptive
  complete library.

Items in this backlog interleave with `architecture-audit.md`'s
backlog. When picking up "what's next," consult both.

---

## How this plugs into other plans

- **`CLAUDE.md` rule §10** is the parent principle (behavior layer);
  this doc is its visual counterpart.
- **`docs/architecture-audit.md`** R5 (single breadcrumb) and R6
  (shared `<Chip>`) live in both ledgers — same item, dual home.
  Marking shipped in one mirrors to the other.
- **`docs/roadmap.md`** Part 1 stages and Part 2 phases occasionally
  need new visual primitives. When they do, the primitive lands here
  before being used; no inline-CSS one-offs.
- **`docs/plans/extract-design-tokens.md`** is the focused plan for
  D0.

---

## Hygiene

When making any change that adds, removes, or refactors visual styling:

1. Open this file. Find the affected primitive or token.
2. If shipping a fix: mark `(✅ shipped <YYYY-MM-DD> <commit>)` in the
   status column. Don't delete; the trail is useful.
3. If introducing a new ad-hoc pattern: add it to "Duplicates
   inventory" with a remediation sketch. Don't silently accept drift.
4. If proposing a new primitive: add a section under "Primitives"
   with the variants and a list of existing patterns it would
   replace.
5. New tokens: add to the appropriate token table; update the count.

This document is the durable counterweight to local-optimization
pressure on the visual layer. Use it.
