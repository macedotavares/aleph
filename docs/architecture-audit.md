# Aleph Architecture Audit — Block Rendering

> **Reference since 2026-12-13** (`docs/plans/lighter-process.md`, item 8): its open findings are backlog items labelled `ledger:architecture`, and "what's next?" reads the backlog alone. This file keeps what was measured and how. R12 is #1600.

> **Living document.** This audit catalogs every place where Aleph's UI
> renders block-shaped entities, marking which surfaces honor CLAUDE.md
> rule §10 ("decorate, don't duplicate") and which drift into parallel
> renderers. It is the authoritative ledger of structural debt in the
> view layer.
>
> **For future Claude sessions:** when the user asks "what's next?" or
> when about to add a feature that touches block rendering, **read this
> file first**. The "Remediation backlog" section is prioritized and
> status-tracked. Update it as items ship — never delete shipped items;
> mark them `(✅ shipped <date> <commit>)`.

## Rule §10 in practice

Moved here from `CLAUDE.md` on 2026-12-13 (`docs/plans/lighter-process.md`, item 6), where
the rule itself stays.

- Before writing a new component for a "special case," look for the
  existing row primitive (`OutlineItem`, `BlockRowShell`, etc.) and
  check whether a decoration on the existing row, keyed off block kind
  or context, is sufficient.
- If yes (default): extend the row primitive. The affordance surfaces
  automatically wherever that block kind appears.
- If genuinely no (functionally impossible — e.g. a chart over a
  result set): document the exception in the commit message and keep
  the deviation local.
- When touching code near a duplicated renderer, consolidate it (or
  file a concrete follow-up) rather than building next to it.
- Specializations are wrappers/decorators, not replacements.

This applies just as strongly to references sections, value fields,
embeds, and any surface that displays blocks. They are
outline-everything candidates by default.

Last full audit: 2026-05-08. Targeted re-audit + remediation
2026-05-21 (V10 / R11: clone-pill rendering cascade) — pill logic
extracted to `usePillModeEditor`, both `OutlineItem` and
`PropertyValueOutlineItem` consume it, sidebar pinned tree fixed,
non-editable surfaces (`BreadcrumbBar`, `GraphView`,
references-section listings) recorded as acceptable deviations.

**2026-09-24 — the second row renderer is gone.**
`PropertyValueOutlineItem` folded into `OutlineItem`
([`plans/property-value-fold.md`](./plans/property-value-fold.md)). The
app has ONE row renderer now. What made it possible: `item.placement`
became nullable, `RowGestures` lets a surface own Enter / Backspace /
move / delete / blur, `RowContext` hands that surface what the row
already knows, and `Decoration.contentCell` swaps the editable for a
typed one. `belowSlots` is read rather than merely declared.

---

## Why this exists

Spec principle (verbatim): *"Everything is a block. Every block is
addressable. All instances of a block are identical clones."*

CLAUDE.md rule §10 makes this load-bearing in the UI layer: every block
has **one** rendering primitive; affordances vary by decoration, not by
parallel components. The spec has been honored at the data layer since
day one. The view layer keeps drifting under local-optimization
pressure (smaller-feels-cheaper-than-refactor). This document is the
counterweight.

---

## Current row primitives

The canonical layer. All three are real today.

| Primitive | File | Purpose |
|---|---|---|
| `BlockRowShell` | `packages/desktop/src/components/BlockRowShell.tsx` | Pure layout. Bullet + content + actions + extras + below. No semantic logic. |
| `OutlineItem` | `packages/desktop/src/components/OutlineItem.tsx` | Feature-complete outline row. Accepts `calendarMeta`, `informational`, etc. as decorations. |
| `PropertyValueOutlineItem` | `packages/desktop/src/components/PropertyValueOutlineItem.tsx` | A wrapper since 2026-09-24. Renders `OutlineItem` with `propertyValueRow()` decoration and the field's own gestures. Was a 1,220-line second renderer. |

`OutlineItem`'s context-driven branching (calendarMeta, isCalendarBlock)
is **clean** — pure data flow, no hardcoded block-kind checks. A value
cell's `propertyType` branching now goes through `Decoration.contentCell`,
so the swap is declared by the surface and performed by the primitive. The
parallel renderers listed below are what's NOT clean.

---

## Violations — ordered by severity

### V1 — `PropertyDefinitionsList` reconstructs row mechanics from scratch *(critical)*

**Status:** ✅ shipped 2026-05-08 (R0 + R1 paired refactor in commit
`bf58156`). Replaced by `TagSchemaList` rendering each property def
via `OutlineItem` with the `property-definition` role default
surfacing TypeChip + MultiFlag everywhere.

**Location:** `packages/desktop/src/components/TagView.tsx:99–234`.

**Symptom:** A property definition is a real block under the Properties
anchor. In the tag's schema panel it renders with a name editor, a
type chip (`<select>`), and a remove button — but the row itself is
hand-built (`<div className="outline-item-row tag-schema-row">` with
inline custom-SVG bullet, lines 137–144), not delegated to
`BlockRowShell` or `OutlineItem`. The same property def, encountered
anywhere else in the outliner (e.g. hoisted to its own page or shown
under the Properties anchor), shows none of those affordances.

**Why it's critical:** This is the user-facing complaint that triggered
this audit ("properties listed in a tag's schema have a select for
property type; properties listed in the Properties section don't").

**Remediation:** Render property defs through `OutlineItem` with a
property-def decoration set (type chip, multi flag, optional inverse
name). The decoration must surface wherever the def is rendered, not
just in TagView.

---

### V2 — `DatePropertyValue` and `DateClauseValue` are parallel date renderers *(critical, partly self-inflicted)*

**Status:** ✅ visual primitive unified 2026-05-08. Both now render
the date as an `.inline-link` pill (the same primitive every other
block clone uses) plus a small calendar-icon trigger button. Click
the pill in a property cell → navigate to the day block; click the
trigger → picker. In search clauses the pill is read-only (no
navigate target). Further consolidation into a single shared
component folds into design-system D1 (`<Chip>` primitive).

**2026-10-11, half resolved:** the property cell's date is now
`PillWidget`, the one pill primitive, with the calendar trigger in the
widget's `after` slot (design-system D83). A press selects it, the
caret stands beside it, Backspace takes it; the diamond bullet opens the
day. The search clause's date still draws its own `.inline-link` pill:
the half left.

**Locations:**
- `packages/desktop/src/components/DatePropertyValue.tsx` — bare
  `<button className="date-property-value">` (line ~50).
- `packages/desktop/src/components/SearchClauseRow.tsx:524–603`
  (`DateClauseValue`) — separate component, same CSS class, same
  `formatIsoDateLabel`, different interaction model.

**Symptom:** Two components rendering "a date as a clickable
chip/button." Same visual, parallel implementation. The property cell
*is* wrapped in `BlockRowShell` (so the row exists) but the date pill
inside it doesn't share a primitive with the search clause version.

**Remediation:** Define a `DateValueDecoration` (or absorb into a
`TypedValueDecoration` system) used by both the property-cell content
slot and the search-clause value slot. One component, one CSS.

---

### V3 — Day-block label formatting drift across surfaces *(cross-cutting, moderate)*

**Status:** shipped (2026-06-02). `formatBlockLabel(content, ancestors)`
added in `lib/calendar.ts`; wired into `MentionAutocomplete`,
`SelectionMentionAutocomplete`, `GlobalSearch`, and `SidebarPinnedTree`.
Backend enriched `BlockBreadcrumbs` with `ancestorEntries` (id + content)
so the sidebar can detect day blocks without an N+1 fetch. Also fixed a
related bug in `OutlinerInner` where top-level children received
`ancestorIds={[hoistedBlockId]}` (the hoisted block only) — hoisting to a
month meant day children lost `DAYS_BLOCK_ID` from their ancestor chain
and `getBlockRole` failed to detect them as calendar nodes, so they
rendered with raw `"1"` content. Now plumbs the full `hoistStack` through.

**Symptom:** A day block's `content` is just the day number (`"8"`).
The human-readable form (`"Friday, 8 May"`) is computed from ancestors
via `formatDayLabel` / `formatDayNodeLabel`. Surfaces that have
calendar context format correctly; surfaces that don't show raw `"8"`.

**Correctly formatted:**
- `OutlineItem` rendering with `calendarMeta` (calendar tree, references
  via `ListedBlockEntry`/`ClonedBlockEntry`).
- `BreadcrumbBar.tsx:23–51` (uses `formatDayLabel` directly).
- `Outliner.tsx`'s hoist title (line ~480, formats based on calendar
  context).

**Drift — shows "8" instead of formatted label:**
- `AutocompletePopups.tsx` — `MentionAutocomplete` result rows (~104–112,
  159–172). Day blocks in @-mention results render as raw content.
- `GlobalSearch.tsx:106–122` — global search results.
- `SidebarPinnedTree.tsx` — `PinnedNode` uses `contentToPlainText` (line
  ~120) with no calendar context.
- Any surface that calls `contentToPlainText(block.content)` without
  ancestor awareness.

**Remediation:** Single helper `formatBlockLabel(block, ancestors)` that
returns the formatted day label when applicable, otherwise the
plain-text content. Surfaces that today fall back to
`contentToPlainText` switch to this. Requires the surfaces to have
ancestor-chain access; some don't (autocomplete results) and may need
a server-side helper that returns label-resolved blocks.

---

### V4 — `SidebarPinnedTree.PinnedNode` is a parallel row renderer *(moderate; arguably acceptable)*

**Status:** open — needs a decision on scope.

**Location:** `packages/desktop/src/components/SidebarPinnedTree.tsx:50–143`.

**Symptom:** Pinned-block tree nodes render as
`<div className="sidebar-pinned-node">` with manual `BlockBullet` +
plain-text label button. No tags, no references badge, no clone
warning, no property surfacing. Custom collapse logic, custom context
menu (unpin-only).

**Tension:** This is *intentionally* lightweight — a sidebar shouldn't
carry the full editing surface. But a pinned `#task` doesn't show its
priority chip, an embedded clone doesn't show its diamond bullet, a
day block shows raw "8". So "lightweight" has slid into "missing
information."

**Remediation options:**
- **Minimal:** Adopt a "compact decoration set" pattern on
  `OutlineItem` and use it here. The row primitive learns a `compact`
  mode that strips heavy decorations (no portal, no references panel)
  but keeps cheap ones (formatted labels, clone bullet, tags chips).
- **Maximal:** Accept the divergence as a designed choice, but
  promote enough decorations (formatted labels, clone bullets) into the
  current parallel renderer that the visual identity is the same. The
  rule §10 violation persists at the structure level but not the
  perception level.

Recommend the minimal/structural fix once the decoration contract from
the consolidation work below exists.

---

### V5 — Two breadcrumb primitives *(moderate)*

**Status:** ✅ resolved 2026-10-06 (R5), with the Library out of paths
(`plans/library-out-of-paths.md`). `components/Crumbs.tsx` is the one
primitive: `CrumbTrail` (full above a page, where it carries
`.breadcrumb-bar`; compact above a References entry) and `CrumbItem`.
`BreadcrumbBar` and both entry renderers draw through it, and
`EntryPath` is the entry path. What a path names is one rule in
`lib/paths.ts`, which `SuggestionRow`'s one-line path reads too. One CSS
set (`.crumbs`, `.crumb`, `.crumbs--compact`); the
`references-entry-breadcrumb` rules went.

**Locations:**
- `packages/desktop/src/components/BreadcrumbBar.tsx` — full breadcrumb
  (`.breadcrumb-bar`, `.breadcrumb-crumb`).
- `packages/desktop/src/components/ListedBlockEntry.tsx:81–105` — a
  separate breadcrumb (`.references-entry-breadcrumb-crumb`) used in
  references and tag listings.

**Symptom:** Same conceptual element (ancestor path), two CSS rule
sets, two render paths. Both call `formatDayLabel` so the *output* is
consistent — but the structure is duplicated.

**Remediation:** Extract a single breadcrumb component (probably from
`BreadcrumbBar`) that accepts a `compact` flag and use it in both
places. CSS folds together.

---

### V6 — `block-tag` vs `search-clause-chip` are parallel chip patterns *(minor; dual-listed in design-system D1)*

**Status:** open.

**Locations:**
- `OutlineItem.tsx` — block-tag chip (`.block-tag`, with name + remove
  buttons, navigates to tag view on name click).
- `SearchClauseRow.tsx` — search-clause-chip (`.search-clause-chip`,
  remove only). `DateClauseValue` constant chip
  (`.search-clause-chip-constant`) extends this.

**Symptom:** Same visual primitive (rounded chip with text + remove
button), two CSS rule sets. Affordances differ (block-tag is
clickable to navigate; search chip is read-only).

**Remediation:** A shared `<Chip>` primitive with optional
`onNavigate`. The CSS unifies. Each call site decides its decorations.

---

### V8 — `TagView` reimplements `Outliner`'s shell ad-hoc *(critical; recurring source of "works there, not here" bugs)* — ✅ RESOLVED 2026-09-23

`TagView` is deleted. A tag page is the tag block, hoisted in the ordinary
outliner, and both routes to a tag (clicking a pill, hoisting from the Tags
outline) go to the same view. R8's `OutlinerShell` extraction was the
half-measure this violation warranted at the time; the whole component has
now gone, along with `TagSchemaList`, `DraftPropertyRow`,
`TagTemplateOutliner` and `PropertyNameSuggestAutocomplete`. See
`plans/tag-property-outline.md` decision #5.

Original report follows.

**Status:** ✅ shipped 2026-05-09. `OutlinerShell` now bundles the five
providers, the four canvas hooks, and the marquee + DnD overlay in one
component (`packages/desktop/src/components/outliner/OutlinerShell.tsx`).
`Outliner` and `TagView` both wrap their body in it; future top-level
views inherit shell behavior by construction. Row-drag DnD stays opt-in
via `hoistedBlockId` (`Outliner` opts in, `TagView` opts out for v1 —
drop semantics in tag-scoped views aren't designed yet). Canvas-level
hooks moved out of `Outliner.tsx` into a sibling
`components/outliner/canvasHooks.ts`.

**Locations:**
- `packages/desktop/src/components/Outliner.tsx` — wraps in
  `SelectionProvider` + `ReferencesProvider`, runs `useMarqueeSelection`
  + `useSelectionActions` + `useOutlinerDnD`, renders the marquee
  shield/rect overlay. All bundled inside `OutlinerCanvas` (private to
  this file).
- `packages/desktop/src/components/TagView.tsx` — own top-level shell.
  Re-creates the provider stack and canvas-hook calls **manually**.
  Adding a new provider/hook to `Outliner` does NOT propagate.

**Symptom:** A drift where shared row primitives (`OutlineItem`,
`ListedBlockEntry`) work fine in `Outliner` but silently no-op in
`TagView` because a context they consume defaults to a no-op when
unprovided. In one session this surfaced four times:
1. Selection: rows not selectable → `SelectionProvider` missing.
2. Drag-selection: marquee never started → `useMarqueeSelection` /
   `useSelectionActions` not wired.
3. Reference-count badge: clicks were inert → `ReferencesProvider`
   missing.
4. Link portals: alt-click on inline links did nothing →
   `PortalProvider` missing (compounded by an over-broad
   `informational` guard inside `OutlineItem` that disabled portals on
   any informational row, killing the badge in references-section
   entries even when the parent Outliner *did* provide the context).

**Why it happens:** the row component is shared (good), but the **shell
that surrounds the rows** (provider stack + canvas-level event hooks +
overlay rendering) is hand-rolled per top-level view. Each new context
or hook the Outliner gains is a fresh latent bug in `TagView` — and in
any future top-level view (graph view, published-block view) that
follows the same pattern.

**Remediation:** extract `<OutlinerShell>` (or `OutlinerCanvasContainer`)
that bundles, in one place:
- The full provider stack (`SelectionProvider`, `ReferencesProvider`,
  any future ones).
- `useMarqueeSelection` / `useSelectionActions` / `useOutlinerDnD`.
- The `outliner-marquee-shield` + marquee-rect overlay.
- A `containerRef` slot exposed to children (so each view can still own
  its layout above the shell).

`Outliner.tsx`'s current `OutlinerCanvas` is the natural skeleton —
extract it to its own file, generalize over the children, and have both
`Outliner` and `TagView` (and future views) wrap with it. After that:
- Adding a new context to the shell propagates everywhere by
  construction.
- The rule-§10 lapse is gone — no parallel scaffolding to keep in sync.
- Future top-level views inherit the right behavior with one wrapper.

This is rule §10 applied at the **shell** level, not just the row
level. The row consolidation is in good shape (R1 shipped); the shell
consolidation is the next frontier.

---

### V7 — `UsedByTagsSubsection` mirrors row DOM without using primitives *(minor; tags aren't blocks today)*

**Status:** open — depends on whether tags become first-class block
entities (Stage 7 of the tag/property roadmap turns this on, via the
`tags` registry table).

**Location:** `packages/desktop/src/components/ReferencesSection.tsx:283–320`.

**Symptom:** Renders tag entries by hand with `BlockBullet` + plain
text in `outline-item-row`. Tags are strings today, so this is
defensible, but the structure mimics a row primitive.

**Remediation:** When Stage 7 (tag inheritance) lands, tags become
first-class blocks under a Tags anchor. At that point, this rendering
should switch to `OutlineItem` with a tag-decoration set. Until then,
flag and watch.

---

### V10 — Clone-pill rendering doesn't cascade beyond `OutlineItem` *(critical; user-facing inconsistency)*

**Status:** ✅ shipped 2026-05-21 (R11 — `usePillModeEditor` extracted,
both `OutlineItem` and `PropertyValueOutlineItem` consume it; sidebar
pinned tree now derives `isClone` from the block's rendering count).
Reference-section rows (`ListedBlockEntry`, `ClonedBlockEntry`,
`TagView` schema rows) keep `informational: true` suppression as an
accepted deviation — see the "Acceptable deviations" section below.
Original problem statement and contract preserved for context.

**The contract.** When a block has `placementCount + propValueRefCount
> 1`, `OutlineItem` (the canonical row) decorates it with the full
clone-pill behavior:

1. Visual atomic pill — content wrapped in
   `<span class="clone-pill" contenteditable="false">…</span>` (caret
   can't enter).
2. `is-pill-mode` class on the row (via `BlockRowShell`'s `pillMode`).
3. Double-click on pill → `isEditingPill=true` swaps into edit mode.
4. **Reify-on-type:** caret-adjacent printable char triggers
   `recordReifyPlacementToWrapper` so the typed char lands in a new
   wrapper instead of mutating the canonical.
5. Pill-selected state via ArrowLeft / ArrowRight when caret-adjacent,
   mirrored as `data-selected="true"` for CSS.
6. **Two-step Backspace / Delete:** first press selects, second press
   detaches via `handleDeleteBlock`. Cmd+Backspace detaches at once
   from the pill's right, Cmd+Delete from its left, Cmd+Shift+Backspace
   from either side (2026-09-28).
7. Arrow Left/Right on a selected pill un-selects + places caret on
   the corresponding side.
8. **"Editing in N places" badge** (`.clone-edit-warning`,
   `OutlineItem.tsx:1860`) appears briefly when the user starts
   editing a clone.
9. Clone-shaped bullet via `BlockBulletSmart isClone={count > 1}`
   (diamond instead of round).
10. Reference count badge to the right of the content.
11. Content sync — when the canonical's content changes elsewhere,
    the pill's inner HTML refreshes (`OutlineItem.tsx:1342–1349`).
12. Auto-exit of edit mode when `renderingCount` drops back to 1
    (`OutlineItem.tsx:1286–1289`).

**Per-surface compliance:**

| Surface | Bullet | Pill chrome | Reify-on-type | Two-step Delete | Arrow selection | "Editing in N" badge | Ref badge | Notes |
|---|---|---|---|---|---|---|---|---|
| `OutlineItem` | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | Canonical implementation. |
| `PropertyValueOutlineItem` (`packages/desktop/src/components/PropertyValueOutlineItem.tsx:815–836,848,859,1046`) | ✅ | ⚠️ partial — `pillMode` class on row + `contentEditable={!pillModeActive}` gate, but **no `.clone-pill` atomic span** and content stays as regular inline text | ❌ | ❌ — `handlePillKeyDown` immediately calls `handleDeleteInstance` on first Backspace/Delete (no select-then-detach) | ❌ — no `isPillSelected` state, no `setCaretAtPillSide` | ❌ | ✅ | The user-visible complaint that triggered this audit entry. Value fields ARE editable, so the missing pill semantics matter here — they're not a "read-only context" excuse. |
| `SidebarPinnedTree.PinnedNode` (`SidebarPinnedTree.tsx:99–102`) | ❌ — `isClone={false}` hardcoded | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | Read-only navigation tree, but should still surface clone status visually (diamond bullet, optional badge). |
| `ListedBlockEntry` (`ListedBlockEntry.tsx:108–129`) | ✅ via nested `OutlineItem` | ❌ (suppressed by `informational: true` in `OutlineItem.tsx:202`) | ❌ | ❌ | ❌ | ❌ | ✅ | Referenced-from-elsewhere row in a reference section. `informational` mode is a deliberate suppression because the row isn't the primary content; the diamond bullet still surfaces clone status. |
| `ClonedBlockEntry` (`ClonedBlockEntry.tsx:111–122`) | ✅ via nested `OutlineItem` | ❌ (informational) | ❌ | ❌ | ❌ | ❌ | ✅ | Same shape as `ListedBlockEntry`. |
| `TagView` schema row (`TagView.tsx:206–238`) | ✅ via nested `OutlineItem` | ❌ (informational) | ❌ | ❌ | ❌ | ❌ | ✅ | Property defs under a tag — same `informational` suppression. |
| `GlobalSearch` result row (`GlobalSearch.tsx:121–138`) | ❌ — no bullet | ❌ | n/a | n/a | n/a | n/a | n/a | Now renders the `SuggestionRow` with title + tag chips + breadcrumb path. Acceptable popover (no inline editing), but no clone signal at all today. |
| `MentionAutocomplete` / `SelectionMentionAutocomplete` (`AutocompletePopups.tsx:91–263`) | ❌ | ❌ | n/a | n/a | n/a | n/a | n/a | Same `SuggestionRow` shape. Linking a clone gives the user no warning that the target is a clone. |
| `BreadcrumbBar` crumbs (`BreadcrumbBar.tsx`) | ❌ | ❌ | n/a | n/a | n/a | n/a | n/a | Pure navigation chrome. Acceptable deviation — clones up the hoist stack are still clones, but flagging each crumb would clutter. |
| `GraphView` node labels (`lib/graph-canvas.ts`, since 2026-10-15 drawn on a canvas) | ❌ — a label painted under the disc, no bullet | ❌ | n/a | n/a | n/a | n/a | n/a | Force-directed visualization. Acceptable deviation; clone status could surface via a small painted glyph if desired. That is design scope. |

**Why this is critical.** The atomic pill plus "editing in N places"
warning exists precisely because editing a clone's text propagates to
every rendering of that block. In `OutlineItem` the protection is in
place; in `PropertyValueOutlineItem` it isn't, despite value fields
being one of the most common places a clone appears (every tagged
block, every property reference). A user can type into a
property-value clone without the visual gate that exists everywhere
else, and silently mutate the canonical content. The reify-on-type
path doesn't fire here either, so even when intent is "just append a
character," the canonical changes.

**Structural cause.** `PropertyValueOutlineItem` was built as a
sibling of `OutlineItem` (not a wrapper or decoration of it). When
clone-pill behavior shipped in `OutlineItem`, the same logic didn't
get ported because the two row components live in different files
with no shared "pill-mode editor" primitive. This is the same general
pattern as V8 (`TagView` reimplementing the outliner shell) — sibling
implementations stay in sync only by manual policing.

**Remediation.** See R11 (the pill hook, 2026-05-21) and the stage-4
fold (2026-09-24), which removed the sibling itself. The row table above
is now one row deep: `BlockRowShell` for layout, `OutlineItem` for
everything semantic, and specializations that decorate it.

---

### V9 — `'Home'` fallback label in `BreadcrumbBar` is a tell *(minor; correctness smell)*

**Status:** shipped (2026-06-02). Replaced with a derive-from-content
fallback plus an unconditional `console.warn('[BreadcrumbBar] Unknown
root anchor:', rootId)` so any future routing bug shows up loudly
instead of rendering the meaningless `'Home'` string. The condition
shouldn't fire in normal operation; if it does, the warn signals a real
upstream bug and the UI degrades gracefully to the block's own content.

### Original report

**Status:** open. Surfaced 2026-05-12 by a global-search routing bug
where searching the tag name `task` landed the user on a block view
rooted at `TAGS_BLOCK_ID` and the breadcrumb crumb rendered as `Home`.

**Location:** `packages/desktop/src/components/BreadcrumbBar.tsx:29` —

```ts
label = ROOT_LABELS[rootId] ?? 'Home'
```

`ROOT_LABELS` covers `DAYS_BLOCK_ID`, `LIBRARY_BLOCK_ID`,
`PROPERTIES_BLOCK_ID`. Any other anchor at the root position of a hoist
stack falls through to the literal `'Home'`, which appears nowhere else
in the UI and tells the user nothing useful.

**Why it matters:** the fallback only fires when navigation has put the
view in a state we didn't design for (e.g. rooting at `TAGS_BLOCK_ID`,
or some future anchor we haven't taught the breadcrumb about). The
right answer in those cases is to fix the navigation, not patch the
breadcrumb — but if the fallback ever has to render, `'Home'` is the
wrong choice. A hardcoded fallback like this is a tell that something
upstream went off-script.

**Remediation:** decide between (a) removing the fallback entirely and
treating an unknown root as a programmer error (assert / Sentry-style
breadcrumb), or (b) deriving the label from the block's content — the
same path other crumbs already take. Option (b) is more forgiving but
hides routing bugs; option (a) surfaces them. The 2026-05-12
global-search fix routed the symptomatic case (tag-anchor blocks) to
`navigateToTag` so this fallback no longer fires in practice, but it
remains latent for any future anchor-rooted view.

---

## Acceptable deviations

These look like parallel renderers but are intentional. Re-evaluate if
the underlying constraint changes.

- **Autocomplete popups** (`AutocompletePopups.tsx`) — transient
  popovers, not block surfaces. Lightweight `<button>` rows are
  appropriate. *(Caveat: still needs day-label formatting per V3.)*
- **GlobalSearch results** (`GlobalSearch.tsx`) — same rationale.
  *(Same V3 caveat.)*
- **`BlockContextMenu`** — not a block renderer; it's an action panel.
- **`CalendarDatePicker`** — UI for picking a date. Renders day
  density dots, not block rows. Acceptable.
- **References-section rows** (`ListedBlockEntry`, `ClonedBlockEntry`,
  `TagView` schema rows) — pass `informational: true` to `OutlineItem`
  which suppresses pill chrome. The rows aren't directly editable in
  place — the user has to hoist or click into the listed block to
  modify it — so the atomic pill / "editing in N places" warning
  /reify-on-type aren't load-bearing here. Clone status remains
  visually communicated via the diamond bullet + reference badge. If
  inline editing ever lands for these surfaces, revisit. *(V10
  resolution, 2026-05-21.)*
- **`BreadcrumbBar` crumbs** — pure navigation chrome. Adding clone
  signaling to each crumb would clutter the bar. *(V10 resolution.)*
- **`GraphView` node labels / tooltips** — force-directed visualization,
  drawn on a canvas since 2026-10-15 (`docs/plans/graph-canvas.md`).
  Atomic-pill markup has no place in a painted label. Clone status could
  surface via a small node glyph if desired. That is design-level scope.
  *(V10 resolution.)*

---

## What's healthy

To balance the violations: significant infrastructure already honors
the principle. Don't accidentally regress these.

- **References panels** (`ReferencesSection`, `ListedBlockEntry`,
  `ClonedBlockEntry`) all wrap `OutlineItem` with thin decorations
  (breadcrumb, "Link this" button). Same primitive, scoped extras.
- **Tag-view tagged-blocks list** routes through `ListedBlockEntry`.
- **Search-node results** render via recursive `OutlineItem`.
- **Calendar tree** — day/month/year render as `OutlineItem` with
  `calendarMeta` decoration. Branching at `OutlineItem.tsx:1325–1378`
  is context-driven (full conditional render with same primitive),
  not parallel.
- **`BlockRowShell`** is genuinely layout-only. Good shape.
- **Hoist titles**: `HoistTitle` in `Outliner.tsx` is the only one
  (`TagView` is deleted). Since O4 (2026-09-25) it shares the row's menu
  (`BlockMenu`), tag input (`BlockTagInput`) and delete
  (`useDeleteRendering`), and sits in the row arrow order. It is still its
  own renderer; see R12.
- **Property values** route through `PropertyValueOutlineItem` →
  `OutlineItem` → `BlockRowShell` since 2026-09-24. The wrapper supplies
  the field's gestures and a decoration; everything else is the primitive.
- **A formula in a sentence** (FX5, 2026-12-11) is a chip of the row's own
  text (`.inline-formula`, `lib/inline-formula-dom.ts`), drawn and read by
  the editor's own walk as a link pill is: a decoration of the row's text,
  with no renderer of its own. Every surface that draws a row's editor, a
  page's title among them, shows it through `useInlineFormulas`.

---

## The 2026-09-24 definition-surface sweep

Four lenses over every surface that can render a property definition, each
finding adversarially verified: 21 confirmed, 9 refuted. They collapsed
into one root cause and two parallel renderers.

**Root cause, fixed.** `getBlockRole` decided "property definition" from
POSITION — placement parent is the Properties anchor, or the parent's kind
is `fields`. Being a definition is a fact about the block, so seven paths
rendered one as `role: 'regular'` and lost its settings rows and bullet: a
references entry, a "Cloned in" entry, a portal, the hoisted title, and a
clone that acquired a Library placement through the sole-link conversion.
`PropertyDefinitionsContext` now answers it from the block, once for the
app.

**Two surfaces could not be fixed that way**, because they never entered
the decoration contract at all: `SidebarPinnedTree.PinnedNode` (R4 below)
and `PropertyValueOutlineItem`. A flag cannot help a surface that never
asks. The value cell folded into `OutlineItem` the same day (stage 4), and
a property definition rendered as a property VALUE now keeps its settings
rows — pinned by `e2e/property-value-editing.spec.ts`. R4 remained, and
shipped 2026-11-16: the sidebar's rows are `OutlineItem`s.

**Method worth repeating.** Two of the findings were comments in the
codebase asserting something false — "a listing entry shows the row and
nothing beneath it" — which the verifiers disproved by reading
`OutlineItem` rather than trusting the comment. A justification is not
evidence.

## Remediation backlog (prioritized)

| Item | Severity | Status | Sketch |
|---|---|---|---|
| **R0**. Define the decoration contract on `OutlineItem` | foundational | ✅ shipped 2026-05-08 | `BlockRole` (shared types) + `getBlockRole(block, placement, ancestors)` (pure fn, 9 unit tests) + `Decoration` shape + `defaultsFor(role)` + `useBlockDecoration` hook. `OutlineItem` consumes decoration internally; legacy props (`informational`, `disableMorph`, `calendarMeta`-derived label) preserved as shorthand. |
| **R1**. Fix V1: property defs render via `OutlineItem` everywhere | critical | ✅ shipped 2026-05-08 | TypeChip + MultiFlag as standalone components in `components/decorations/`. `defaultsFor({role:'property-definition'})` populates `trailingChips` so chips surface in TagView schema, Properties anchor, references, hoisted view, and search results. `TagSchemaList` replaces `PropertyDefinitionsList`; rename via OutlineItem editor → `update_block` cascades into `block_properties.key` + server-side collision check. | **Completed 2026-09-22** by stage 3 of the tag & property outline program (`plans/row-capability-fields.md`): the `informational` boolean had been stripping `trailingChips`, so the tag schema panel rendered property defs through `OutlineItem` with none of their editors. Capability fields let a configuration surface keep them.
| **R2**. Fix V2: unify `DatePropertyValue` + `DateClauseValue` | critical | ✅ visual unified 2026-05-08; the property cell on `PillWidget` 2026-10-11, the clause left | Both render `.inline-link` pill + calendar-icon trigger. Day-block clone semantics in property cells (click pill = navigate); read-only pill in search clauses. Further consolidation into one component → D1. |
| **R3**. Fix V3: `formatBlockLabel(block, ancestors)` everywhere | cross-cutting | ✅ shipped 2026-06-02, with V3 (this row was found still "not started" on 2026-10-08 and corrected) | One helper, replace `contentToPlainText` calls in autocomplete, global search, sidebar. Read from the code 2026-10-08: `formatBlockLabel` names a day in the mention list, Cmd+F, the pinned tree, the pickers (`picker/blockItems.tsx`) and paths. The two `contentToPlainText` labels left in `AutocompletePopups.tsx` list a Search result field's choices, which come from a search, and search results leave out calendar nodes (decisions log, 2026-09-25), so no day reaches them. |
| **R4**. Fix V4: `SidebarPinnedTree.PinnedNode` is a parallel row renderer | moderate | ✅ shipped 2026-11-16, with the pinned drag — sharpened 2026-09-24; planned 2026-10-19, [`plans/r4-pinned-rows.md`](./plans/r4-pinned-rows.md), its questions answered 2026-11-13 and 2026-11-16. `PinnedNode` is gone: Pinned and Recent are outline shells with `sidebar` set, which gives every row under them `sidebarRow()` (a listing's capabilities, the children slot alone, the name a button that opens the node). Four pieces under a row that ignored its decoration now read it: the search panel and the view chip follow `editors`, the inverse relations the `references` slot, the image previews the content cell. | A sweep of every surface that can render a property definition confirmed it builds its own row (`BlockBullet` + `button.sidebar-pinned-title`) and never touches `getBlockRole`, `useBlockDecoration`, `listingRow` or `OutlineItem`. So a pinned property definition shows none of its affordances, and — unlike the six other paths the sweep found — this one cannot be fixed by threading a flag, because the surface never asks the primitive anything. Same shape as `TagsSection`, `TagView` and `.hoist-title`, all since deleted. |
| **R5**. Fix V5: extract single breadcrumb primitive | moderate | ✅ shipped 2026-10-06 | `components/Crumbs.tsx` (`CrumbTrail` with a compact form, `CrumbItem`, `EntryPath`) draws the page's trail and every References entry's path; `lib/paths.ts` is the one rule for what a path names. Shipped with `plans/library-out-of-paths.md`. |
| **R6**. Fix V6: shared `<Chip>` primitive | minor | ✅ closed 2026-12-13: nothing parallel left to merge (D85, below); the chip component is design-system D8, #1601 | Use in `block-tag`, `search-clause-chip`, date constant chip. Claude, 2026-10-11, autopilot: looked at, not started. The tag chip is `TagChip` now, its remove cross over its icon (design-system D27), tinted by its tag; `.search-clause-chip` is left on one surface, a date clause's constant (`SearchClauseRow.tsx`), with a trailing cross in the warning tone. One component would change one of the two looks, a call for you, or take a mode per caller. Update 2026-10-11: your call came the other way (design-system D85): the constant chip is gone, every chosen value one `.search-clause-chip`, a tag in a clause included (your look of 2026-10-12), and `TagChip` is the tag on a row or a title. Two chips for two jobs, nothing parallel left for R6 to merge. |
| **R7**. Fix V7: `UsedByTagsSubsection` mirrors row DOM | conditional | ✅ shipped 2026-09-23 | Its premise ("tags are not blocks") stopped being true when tags became blocks under the Tags anchor. `BlockReferences.usedByTags` returns `ReferenceEntry[]` and the panel renders it through `ReferenceSubsection` like every other group. |
| **R8**. Fix V8: extract `<OutlinerShell>` so top-level views share the provider stack + canvas hooks | critical | ✅ shipped 2026-05-09 | New `components/outliner/OutlinerShell.tsx` owns Collapse/Portal/References/Selection/Outliner providers, marquee + selection-actions + outliner-shortcuts hooks, and (opt-in via `hoistedBlockId`) the row-drag DnD hook + overlay. Canvas hooks moved to sibling `canvasHooks.ts`. `Outliner` and `TagView` both wrap with it; TagView gains marquee, selection actions, references, portal, and keyboard shortcuts that were previously missing. DnD opt-out for TagView until tag-scoped drop semantics are designed. |
| **R9**. Fix V9: remove or replace `BreadcrumbBar`'s `'Home'` fallback | minor | ✅ shipped 2026-06-02, in 6d983c4 (this row was found still "not started" on 2026-10-08 and corrected 2026-10-09, at your word: shipped as built) | Built as derive-and-warn: an unknown root anchor warns in the console on every render and shows the block's own text (`BreadcrumbBar.tsx`, `Crumb`), so the UI degrades and the routing bug still shows. Original note: decide between asserting on unknown root (surfaces upstream routing bugs immediately) and deriving the label from block content (forgiving, but hides bugs). Either way the literal `'Home'` should not ship. Tag-anchor case already routed away in `GlobalSearch.tsx` (2026-05-12); this is the residual latent path. |
| **R10**. Tag schema bindings should be child placements of the tag block | moderate | ✅ shipped 2026-09-22 | Done as stage 5 of the tag & property outline program (`plans/fields-template-containers.md`). Each binding is now a `ref:` clone under the tag's `:KIND: fields` container, so reorder and DnD move the binding placement itself and the `reorder_tag_properties` shim moves both in step. `tag_properties` remains as the derived index, which is CLAUDE.md's own division: the org file is the truth, SQLite is rebuilt from it. Original note follows. — Today `tag_properties.position` drives schema order, but TagSchemaList rows render OutlineItems whose canonical placement is under `PROPERTIES_BLOCK_ID`. The canvas-level reorder hooks (Cmd+↑/↓, DnD) move the *Properties* placement, not the tag's schema order, so a shim handler in `TagView.tsx` (2026-05-13) wires Cmd+↑/↓ to a new `reorder_tag_properties` command. Proper fix: represent each schema binding as an `is_reference=1` placement under the tag block — the existing reorder mechanism then "just works" and `tag_properties` becomes a derived index (or drops entirely). Same pattern as Stage 3's options-as-children redesign. Ship-ready follow-up to retire the shim. |
| **R11**. Fix V10: extract a "pill-mode editor" decoration that any editable block surface can opt into | critical | ✅ shipped 2026-05-21 | `packages/desktop/src/hooks/usePillModeEditor.ts` owns the full contract (atomic-pill seed, `isPill` / `isEditingPill` / `isPillSelected` state, data-selected DOM mirror, double-click to edit, two-step Backspace/Delete + arrow-key pill selection, reify-on-type via consumer-supplied `onReifyOnType` callback, "editing in N places" badge state, canonical-content sync, auto-exit edit mode when count drops). Both `OutlineItem` and `PropertyValueOutlineItem` consume it; the surface-specific bits (placement-detach vs property-value-unbind, reify via `recordReifyPlacementToWrapper` vs library-placed-wrapper + `recordRebindPropertyValueRef`) live in the consumer and pass in as callbacks. Sidebar pinned tree now derives `isClone` from `placementCount + propValueRefCount > 1` instead of hardcoding false. Reference-section rows (`ListedBlockEntry`, `ClonedBlockEntry`, `TagView` schema rows) still pass `informational: true` to `OutlineItem`, which suppresses pill mode — recorded as an acceptable deviation. The pending instant pill ⇄ link transition rework (`project_pill_caret_revisit.md`) now has a clear extraction point: the hook is the natural home for both the focus-preservation and the auto-space refinements when that work lands. |
| **R12**. `HoistTitle` is its own renderer of the hoisted block | moderate | filed 2026-09-25; backlog #1600 since 2026-12-13 | O4 gave the title the row's menu, tag input and delete through shared components (`BlockMenu`, `BlockTagInput`, `useDeleteRendering`), so those can no longer drift. The title still draws its own editor, tags and chips, so any row affordance added to `OutlineItem` alone (a new trailing decoration, a keyboard gesture) skips it. O6 (2026-09-26) gave notes the same treatment as the menu: one `BlockNote` component and one `useNoteSlot` rule, mounted by both, with Alt+Enter wired in each editor. The full fix renders the title through `OutlineItem` with a title decoration. What that decoration has to switch off, found while planning O4: blur auto-trash of an empty row and sole-link → clone conversion (an emptied or link-only title would be deleted or turned into a pill), Enter-split, Tab/Shift+Tab, Backspace-merge and delete-on-empty, Cmd+Shift+↑/↓, drag, marquee selection, the bullet, the children / properties / references slots (the shell renders those below the title), and pill mode. It also has to keep the hoist morph (`BlockTitleText`), the search placeholder and single-line paste. C3 (2026-10-06) is the drift this predicts: a code block's editing (Enter, Tab, Cmd+Enter, paste as typed) lives in the row's editor alone, so a hoisted code block shows its code read-only, through the shared `useCodeBlock` and `CodeBlockTools`, and is edited as its row. Since 2026-11-21 the title takes a write's text through the row's own hook (`useOutsideText`), so that path can't drift. The menu drifted all the same (backlog #1550, 2026-12-11): `BlockMenu` is shared, but each surface builds the callbacks it passes, and Put under a new row and Unwrap (#143, #150) reached the row's alone. Both now come from one hook, `useWrapEntries`, that the row and the title call; Duplicate's and the rest of the title's props are still built apart in `HoistTitle`. |

**Recommended sequencing:**
- **R0 → R1 → R2** is the critical path. R0 is foundational; R1 closes
  the critical-priority user complaint; R2 retires self-inflicted debt
  before it spreads.
- **R3** can run in parallel — it's cross-cutting and doesn't depend on
  R0.
- **R4 → R5 → R6** are polish on top of R0; do them after the contract
  exists.
- **R7** is gated on roadmap Part 1 Stage 7.
- **R8** shipped 2026-05-09. `<OutlinerShell>` is now the canonical
  wrapper for outline-style top-level views; new providers and canvas
  hooks added to it propagate to every consumer by construction. Future
  top-level views (graph, published-block, tags-section consolidation)
  should adopt it on day one rather than reinventing the shell.
- **R9** shipped 2026-06-02 (6d983c4), derive-and-warn; the ledger
  caught up 2026-10-09.
- **R10** retires the per-tag reorder shim. Land it before Stage 7
  (tag inheritance) — that stage adds more `tag_properties` semantics,
  which would all need migrating once schema bindings become real
  placements.
- **R12** is worth doing once the row's decoration contract settles after
  O5/O6; each new row affordance until then is a place to check the title.
- **R11** shipped 2026-05-21. `usePillModeEditor` is now the canonical
  home for pill behavior. Future surfaces that need pill semantics
  (e.g. future editable contexts that today fall back to the simpler
  "informational" listing path) should consume this hook rather than
  reimplement. The pending instant pill ⇄ link transition rework
  (`project_pill_caret_revisit.md`) targets this hook directly.

---

## How this document plugs into other plans

- **`CLAUDE.md` rule §10** is the principle this document enforces.
- **`docs/roadmap.md`** Part 1 (tag/property layer) and Part 2
  (publishing) are about *adding* features. This document is about
  *consolidating* the rendering layer, which runs alongside both. When
  the user asks "what's next?", check this audit's backlog **and** the
  roadmap stages. Both are real work; both belong on the agenda.
- **Roadmap cross-cutting concern §1** ("PrimitiveType extension") and
  this audit's R0 (decoration contract) are linked: extending property
  shapes (select, reference) needs the decoration system to exist or
  it'll spawn another wave of parallel editors.
- **`docs/design-system.md`** is the visual counterpart to this
  document. Audit items R5 (single breadcrumb) and R6 (shared `<Chip>`)
  are also design-system items — same item, dual home. Marking shipped
  in one mirrors to the other.

---

## Audit hygiene

When making any change that adds, removes, or refactors a block
rendering surface:

1. Open this file. Find the affected items.
2. If shipping a fix: mark `(✅ shipped <YYYY-MM-DD> <short commit>)`
   in the status column. Don't delete; the trail is useful.
3. If introducing a new violation: add a new V-row in "Violations" and
   a corresponding R-row in "Remediation backlog" with a sketch. Don't
   silently accept drift.
4. If accepting drift as designed: add it to "Acceptable deviations"
   with rationale. Re-audit later.
5. If you uncover a new healthy surface: add it to "What's healthy" so
   future refactors don't accidentally regress it.

This document is the durable counterweight to local-optimization
pressure. Use it.
