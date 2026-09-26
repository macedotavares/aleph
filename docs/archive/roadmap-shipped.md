# Roadmap — shipped write-ups

Moved out of `docs/roadmap.md` verbatim on 2026-09-25, when the roadmap was
slimmed to the work still ahead. Kept for provenance: nothing here is current
guidance, and file paths in the older entries predate the Electron port
(`src-tauri/…` is now `packages/desktop/electron/main/…` and `packages/org`).
Bracketed numbers like `[81]` are line numbers in
[`fixes-and-improvements.md`](./fixes-and-improvements.md), which moved here
unchanged, so they still resolve.

## Program log, to 2026-09-24

> ⚠️ **Part A of the Electron port closed 2026-09-22** — Rust deleted,
> differential parity abandoned, replaced by a no-data-loss-in-production
> standard. Plan: [`plans/electron-port.md`](./plans/electron-port.md).
>
> 🔜 **The active program is the tag & property outline rebuild**:
> [`plans/tag-property-outline.md`](./plans/tag-property-outline.md).
> Eleven decisions are locked there. It supersedes audit item R10,
> reshapes Part 1's Stages 3/4/6, and dissolves `TagView`. Part 3's
> O-queue stays frozen while it runs. Stage 1 of its breakdown —
> property options persisting through the org file — shipped 2026-09-22.
> Stages 2, 3 and 5 shipped 2026-09-22 too: the value-mode declaration
> ([`plans/property-value-modes.md`](./plans/property-value-modes.md)),
> row capability fields
> ([`plans/row-capability-fields.md`](./plans/row-capability-fields.md))
> and the `Fields`/`Template` containers
> ([`plans/fields-template-containers.md`](./plans/fields-template-containers.md)).
> Stages 6 and 7 shipped 2026-09-23: `TagView` dissolved (a tag page is
> the tag block, hoisted) and a property's settings became rows in the
> outline ([`plans/settings-as-rows.md`](./plans/settings-as-rows.md)).
> Stage 4, the `PropertyValueOutlineItem` fold, shipped 2026-09-24
> ([`plans/property-value-fold.md`](./plans/property-value-fold.md)): the
> 1,220-line parallel row renderer is a 582-line wrapper around
> `OutlineItem`. Nine characterisation cases written before the refactor
> passed unchanged through all four commits. Tag deletion shipped the same
> day ([`plans/tag-deletion.md`](./plans/tag-deletion.md)) — deleting a tag
> now deletes the tag, where before the heading was trashed and the loader
> put it back. Undo coverage closed the program the same day
> ([`plans/undo-coverage.md`](./plans/undo-coverage.md)): an audit of all 39
> mutations found five gaps, every one on a screen this program had added.
> **The tag & property outline program is complete.**
>
> 🔜 **Follow-on: creating and configuring tags and properties**
> ([`plans/tag-property-creation.md`](./plans/tag-property-creation.md)).
> The program built configuration for tags and definitions that already
> existed; nothing in the app could create a `Fields` container, and a
> property added under Properties was never saved. Four decisions locked
> 2026-09-24. Five stages; S1 and S2 are integrity fixes and run first.
> S1 shipped 2026-09-24: a row added under Properties is a definition from
> the moment it exists and survives the file; the bullet no longer lies.
> S2 shipped 2026-09-24: `#tag` seeds only Template content, new siblings get
> their own positions, Fields edits reach tagged blocks at once, and
> containers keep their kind.
> S3 shipped 2026-09-24: a tag page offers + Add field and + Add template
> content, typing "Fields" makes the container, and tag rows rename tags.
> S4 shipped 2026-09-24: a row in Fields lists the properties the tag's blocks
> already use, and binds the one picked.
> S5 shipped 2026-09-24: an ad-hoc key can become a property, and a block's
> property can join its tag's Fields. **The follow-on is complete.**

## Part 1 — Tag & Property Layer

### Baseline (as of 2026-05-07, pre-Stage-1)

- Typed editors existed for `date` / `url` / `boolean`
  (`packages/desktop/src/components/PropertyValueOutlineItem.tsx`,
  `TypedValueEditor`). Other types fell through to `contentEditable`.
- Reference-typed values worked at the data layer via
  `block_property_values.ref_block_id` (`db/schema.rs`). Org round-trip
  parsed and serialized `[[id:uuid][label]]` correctly
  (`org/mod.rs:1851–1879`, `754–835`).
- Inverse relations existed as `PropertyReferenceGroup` surfaced in the
  "Appears as property" tab (`commands/placements.rs:1257–1289`,
  `ReferencesSection.tsx:106–120`).
- Multi-value storage solid: `block_property_values` rows with
  sequential `position`. CRUD fully wired in `commands/blocks.rs`.
- `tag_properties` table bound property defs to tags; `add_tag()`
  seeded empty property rows.
- **Missing**: no UI to set a property's *type*. Properties were always
  text. Closed in Stage 1.

### Stage 1 — Finish typed editors + type-aware search ✅ (shipped 2026-05-07)

**What shipped**:
- `PropertyOp` extended with `eq | neq | lt | lte | gt | gte`
  (`packages/shared/src/types/search.ts`).
- `DateConstant` (`now`/`today`) on `TypedValue` — resolves at SQL
  compile time so saved searches stay live as time advances.
- Type-aware comparison in the SQL compiler
  (`packages/desktop/src-tauri/src/commands/search.rs`):
  numbers `CAST AS REAL`, dates lex-compared, refs compared on
  `ref_block_id`. New unit tests (6) cover the helper.
- Number editor in `PropertyValueOutlineItem.tsx`
  (`<input type="number">`, tabular numerals).
- Op selector in `SearchClauseRow`:
  `has any | is | < | ≤ | > | ≥ | exists`. Comparison ops collapse
  to single-value editing; multi-chip picker preserved for
  `has-any`/`has-all`. `Today`/`Now` quick-chips appear for
  date-typed clauses.
- **Property type setter in `TagView`'s schema editor**: type select
  on the "+ Add property" row (creates the def with the chosen
  type), and a clickable type chip on each existing property row
  (re-types via `update_property_definition`).
- Rust `add_schema_property` accepts optional `propType`; honored
  only for fresh defs — existing defs matched by name keep their
  current type, change explicitly via the chip.

### Stage 2 — Tag templates: default child blocks ✅ (shipped 2026-05-08)

**What shipped:** applying `#meeting` auto-creates the children
authored under that tag's block. The killer Tana feature.

**Architecture (chose B-shape, "everything is a node"):**

Tag templates live as **children of the tag's own block under the
Tags anchor**, not in a separate metadata table. This promotes tags
to first-class blocks (one block per distinct tag, lazily created
on first use). Sets up Stage 7 (tag inheritance) for free — tag
blocks already exist, Stage 7 just extends them with an `extends`
field.

- Tag block under `Tags` anchor: content = tag name (canonical
  lowercase-kebab), siblings under `TAGS_BLOCK_ID`.
- Template = tag block's children (real blocks, real placements,
  edited via the standard outliner).
- `add_tag` lazy-creates the tag block, then deep-copies its
  children onto the target block when target has no children of
  its own. Skipping on non-empty targets matches Tana semantics.

**Files (Rust):**
- `commands/blocks.rs` — `find_or_create_tag_block` helper,
  `deep_copy_subtree` helper (recursive — copies block + placement
  with fresh UUIDs, preserves order). `add_tag` extended to call
  both. New `get_or_create_tag_block` Tauri command for TagView's
  authoring outliner to resolve the tag's block id.

**Files (TypeScript):**
- `lib/tauri.ts`, `services/local-data-service.ts`,
  `services/history/recorded-data-service.ts` — `getOrCreateTagBlock`
  threaded through.
- `components/TagView.tsx` — new `TagTemplateOutliner` subcomponent,
  rendered as the "Default content" section between Schema and
  Tagged blocks. The outliner *is* the editor — no parallel
  renderer. Reuses `OutlineItem` directly with the existing
  `OutlinerProvider` + `CollapseProvider`.

**Decision applied:** seeding skipped on already-populated targets.
Tag templates are one-shot — editing the template later doesn't
retroactively update existing tagged blocks.

**Stage 7 implication:** tag blocks now exist as a registry. Stage 7
becomes "add `extends` field + resolution logic," not "introduce tag
blocks AND inheritance."

### Stage 3 — Select / multi-select property type (S) ✅ (shipped 2026-09-26)

**Built** ([`plans/select-property-picker.md`](../plans/select-property-picker.md)):
what was left was the picker. A fixed property keeps only a pick: typing
filters its options and Enter picks the first match; a name that is not an
option is offered as `+ Add "…" to options`; typing on a pick replaces it,
and leaving without a pick puts it back; other text is dropped when the
cell is left. A pick is one undo step. The write-up below is as planned.

**Prereq**: org serialization migration (see cross-cutting #2).

**Goal**: properties can declare a fixed set of options; values
picked from a chip dropdown.

**Type changes**: add `options?: string[]` to `PropertyDefinition`
(don't extend `PrimitiveType`). When `options` is non-empty, the
editor switches to a chip picker. `multi: true` + `options` =
multi-select.

**Must also fix the inferred-options trap** (moved here from O1,
2026-08-28). Today `PropertyValueOutlineItem` derives the constraint
from data rather than from a declaration:

    const optionsConstrained = resolvedOptions.length > 0

`resolveOptions` treats a def's *child placements* as its option set, so
any `text` property whose def happens to gain a child silently becomes a
constrained picker, with no way to declare the opposite. This is what
the value-field reports of 2026-08 were describing. It doesn't reproduce today only because no
def in the workspace currently has children — the symptom vanished with
the data, it was never fixed. **Why the data vanished is now known**: the
org file could not hold a def's children in either direction, so every
option was destroyed on the next launch. Fixed 2026-09-22.

**The trap is closed** (✅ 2026-09-22, `plans/property-value-modes.md`).
`:VALUES:` on the definition declares `freeform` or `fixed`, options live
only inside a `:KIND: options` container, and `optionsConstrained` reads
the declaration. A definition that gains a child is no longer constrained
by it, and `text` stays free-form regardless of its children. The
`options?: string[]` / `options TEXT` design below is superseded —
options are blocks, the declaration is a drawer key. What is left of this
stage is the chip-picker editor itself.

**Schema**: add `options TEXT` column to `property_definitions`
storing a JSON array. Forward-only migration.

**UI**: new `SelectValueEditor` in `PropertyValueOutlineItem.tsx` —
chip + dropdown, keyboard-navigable. Reuse `TagAutocomplete`
styling.

**Search**: existing `has-any` / `has-all` already work because
options are stored as plain strings.

**Verification**: define `status` on `#task` with options
`Backlog/Todo/Doing/Done`, set values across a few tasks, filter by
`status has-any [Doing, Todo]`.

### Stage 4 — Reference property type, scoped to a tag (M) ✅ (shipped 2026-09-26)

**Built** ([`plans/tagged-reference-values.md`](../plans/tagged-reference-values.md)):
the column, the field and the new editor were superseded. A value was
already a node, and a search in the `Options` container already scoped the
options to a tag. What shipped is a third Values mode, Nodes tagged
(`:VALUES: tagged`), that writes that search for you and reads "Values ·
Nodes tagged #project"; and `+ New #project "…"` for a name that matches no
node. The write-up below is as planned.

**Goal**: a property's value can be a block link, optionally
constrained to blocks carrying a particular tag (`task.project`
must be `#project`). Turns properties from form fields into typed
graph edges.

**Already there**: `block_property_values.ref_block_id` storage;
org serialization; `PropertyReferenceGroup` for inverse lookup.

**Needed**:
- `PropertyDefinition.referenceTagFilter?: string` — when set, the
  picker scopes to blocks carrying that tag.
- Schema: add `reference_tag_filter TEXT NULL` column to
  `property_definitions`. Forward-only migration.
- New `ReferenceValueEditor` — inline picker, fuzzy search over
  blocks carrying the configured tag (or all blocks if
  unconfigured). On select, writes the value with `ref_block_id`
  set. Reuses `@`-mention's autocomplete machinery.

**Search**: `has-any [refBlockId]` already works. Comparison ops
also already work via the Stage 1 ref-id branch.

**Verification**: define `project` on `#task` with
`referenceTagFilter: project`, pick a `#project` block, jump from a
task's project property to the project page.

### Stage 6 — Required fields + apply-tag prompt (S) ✅ (shipped 2026-09-26)

**Built** ([`plans/required-fields-prompt.md`](../plans/required-fields-prompt.md)):
the flag, its storage and the marker were already there. `required` is a
word on the binding row in a tag's `Fields` (`:REQUIRED:` on the
container), and an empty required field says "Required" in the block's
Properties. A May prompt, a strip of inputs under the row, had been
removed as the wrong shape. What shipped: a tag that leaves a required
field empty opens the row it was applied on and sends the caret to the
field's + row; Escape hands it back. A selection opens its rows and
leaves the caret. The Properties pane is the prompt. The write-up below is
as planned.


**Goal**: when you tag a block, missing required fields prompt for
input immediately.

**Schema**: add `required INTEGER DEFAULT 0` column to
`tag_properties`.

**UI**:
- TagView's property schema editor gets a "required" checkbox per
  row.
- `add_tag()` flow: after seeding, the desktop client checks for
  required fields with empty values; opens a small inline prompt
  *under* the block (not a modal — modals interrupt outliner flow).
- Visual indicator on missing required fields in `PropertyField`
  (red dot or italicized "required").

**Decision (recommendation)**: non-blocking. Yellow strip under the
block until required fields are filled. Blocking modals fight the
outliner's flow.

**Verification**: mark `due-date` required on `#task`, apply
`#task` to a block, see the prompt appear; fill it; prompt
disappears.

### Files most touched (reference)

- `packages/shared/src/types/block.ts` — PropertyDefinition,
  BlockProperty, PropertyValue extensions.
- `packages/shared/src/types/search.ts` — PropertyOp extensions,
  TypedValue reuse.
- `packages/desktop/src-tauri/src/db/schema.rs` — migration entries
  v15+.
- `packages/desktop/src-tauri/src/commands/blocks.rs` —
  tag/template/property CRUD.
- `packages/desktop/src-tauri/src/commands/search.rs` — type-aware
  op compilation.
- `packages/desktop/src-tauri/src/org/mod.rs` — serializer/parser
  updates (one-line-per-value, options, references).
- `packages/desktop/src/components/PropertyField.tsx`,
  `PropertyValueOutlineItem.tsx`, `BlockPropertiesSection.tsx` —
  editors.
- `packages/desktop/src/components/TagView.tsx` — schema editor,
  template authoring.
- New: `TableSearchResults.tsx` (Stage 8),
  `ReferenceValueEditor.tsx` (Stage 4),
  `SelectValueEditor.tsx` (Stage 3).

## Part 3 — Outliner Fundamentals

### Stage O1 — Properties panel default state (S) ✅ (shipped 2026-08-28)

**Plan**: [`plans/o1-value-field-text-semantics.md`](./plans/o1-value-field-text-semantics.md)

**Re-scoped 2026-08-28 after verification.** This stage was going to
restore free-text entry in value fields [215]/[216]. Checked against the
running app first: free text already works, and the suggestion list is
advisory — those entries are prior values for the same property
(`get_property_value_suggestions`), not a configured option set. The
reported regression does not reproduce.

Two real defects came out of that check and both moved elsewhere:
- A value can hold a pill *or* text, never both — picking a suggestion
  binds the value to the target so it has no content of its own. That's
  the genuine content of [215]/[216], and it went to **O5**, since mixed
  content can't persist until O5's serializer work lands.
- The options constraint is inferred from a def's children rather than
  declared, so any `text` property can silently become a picker. That
  went to **Part 1 Stage 3**, where the declaration belongs.

**What remains**: properties panel expanded by default when a node
expands, persisting the user-set state afterwards [218]. ✅

**Shipped**: the main outliner runs `defaultCollapsed`, so the
`${blockId}:props` key fell through to the generic branch and inherited
*block* collapse semantics. `searchpanel:` already had the opposite
default, so the fix was to give `:props` the same treatment — but the
set-semantics mapping was written out separately in `isCollapsed`,
`ensureExpanded` and `setManyCollapsed`, so it moved into one
`tracksExpandedKeys()` helper first. That also fixed a latent bug where
`ensureExpanded` collapsed a `searchpanel:` key it was asked to expand,
under a defaultCollapsed view.

**Files**: `PropertyField.tsx`, `PropertyValueOutlineItem.tsx`,
`BlockPropertiesSection.tsx`, `useBlockCollapse`.

**Verification**: type free text into a value field on an untagged
node and on a tagged one; reload and confirm both survive. Expand a
node with properties — panel open; collapse the panel, expand another
node, confirm the choice persisted.

### Stage O2 — Popover & picker consolidation (M) ✅ (shipped 2026-09-25)

**Shipped**: one picker (`components/picker/`) behind the search clause's
values and tags and behind `move to…`. A tag clause stores an op and a
list (`{"kind":"tag","op":"has-any","tags":[…]}`); the legacy single-tag
shape still parses. `move to…` sends a row to the end of any block's
children, Today and the Library first; `movePlacement` now refuses a
move into the block's own subtree. A link pill's label is edited from
its right-click menu. [130] had already shipped with the 2026-09-24/25
search work.

**Plan**: [`plans/o2-popover-picker-consolidation.md`](./plans/o2-popover-picker-consolidation.md)

**Goal**: one searchable node/tag picker component, used everywhere
one is needed. Rule §10 consolidation.

- Search-clause tag selector becomes the same component used for
  properties: a `+ tag` pill button opening the searchable list of
  all tags on file, with `is one of` / `is all of` / `is not set`
  rather than a bare is/is-not toggle [190]
- New search criteria moved to Stage O2b (2026-09-25) [161–163]
- `move to…` in the context menu — pop-over with search plus a few
  default destinations (today, library) [126]
- Editable link labels [151]

**Foundation already in place**: `PortaledAutocomplete`
(`AutocompletePopups.tsx`) was rewritten 2026-08-27 — portaled to
`<body>`, viewport-aware (flips above the anchor, clamps, scrolls),
and placement writes straight to the DOM rather than through React
state. New pickers should build on it, not beside it.

**[130] decided 2026-08-27 — keep JSON, drop the UUIDs.** Queries stay
JSON in the `:QUERY:` drawer, but store the property *key* rather than
`propertyId`. Org's native match syntax (`+album+RATING>=4`) was the
readable alternative but cannot express `matches text` or `links to`,
which is exactly what this stage adds.

Implementation notes for the plan:
- Forward-only. The parser must keep accepting UUID-keyed queries;
  existing files must not break (CLAUDE §6).
- **Rename hazard**: property keys are mutable, `propertyId` was not.
  Renaming a property silently breaks every stored query referencing
  the old key. Renaming already rewrites pill labels
  (`useAutoRenamePills`) — extend the same pass to rewrite stored
  queries, and treat it as part of this stage rather than a follow-up.
  If that proves messy, the fallback is storing both (`key` for
  humans, `propertyId` for resolution) — raise it before coding.

**Verification**: every picker in the app (search clause tag, search
clause value, `move to…`, link label) is the same component; a long
result list near the window bottom flips above its anchor and scrolls.

### Stage O2b — Search node criteria & value picker (M) ✅ (shipped 2026-09-25)

**Plan**: [`plans/o2b-search-criteria.md`](./plans/o2b-search-criteria.md)

**Shipped**: node clauses (child / parent / descendant / ancestor of,
links to, linked from, references), text clauses (every word as a prefix,
or the exact phrase), date clauses (created / edited before, after, in the
last N days), and a value picker listing a property's options and values
in use with counts, matched by text so each count is what picking it
returns. Links are read through the FTS index the backlinks already use;
the sketched `block_links` table was not needed.

**Goal**: search nodes can ask about structure, links, text and time,
and a property clause offers the values a property has instead of a
blank box. Decided 2026-09-25.

- **Structure**: `child of X`, `parent of X`, `descendant of X`,
  `ancestor of X`. A clone has several parents: it matches if any of
  its placements qualifies. Descendant/ancestor need a recursive CTE
  (none exists outside the calendar query yet).
- **Links**: `links to X`, `linked from X`, and `references X` (links,
  clones and property values together, the set the References section
  shows). There is no links table today: backlinks are an FTS phrase
  match on the UUID. Add a derived `block_links` table, filled at index
  time from the org file, so queries join it.
- **Text**: `matches text`, with an "exactly" option, over the existing
  `blocks_fts` index [161–162].
- **Time**: `created` / `edited` before, after, or in the last N days.
  `created_at` / `updated_at` are already stored; "last N days" is a
  new relative date form alongside `today` / `now`.
- **Value picker** for property clauses: one list per property, made of
  its Options plus every value in use, each with its usage count,
  searchable, uncapped (today's picker stops at 8 and only sees
  ref-backed values). Used for `is` / `is not` / `is one of` /
  `is all of`. Range ops (`<`, `>`, dates) keep free entry, with values
  in use offered as suggestions. Options nobody uses yet stay in the
  list, dimmed. A clause whose value falls out of use keeps it and
  marks it.
- X is picked with O2's node picker.

**Decided 2026-09-25: a clone counts.** A clone is the block itself, so
every placement is a real position: a block cloned under X is a child of
X, and `descendant of X` reaches the block's children through the clone.
`is_reference` placements count exactly like the rest.

**Deferred** (in `fixes_and_improvements.md`): X relative to the search
node ("this node's parent", "the page this sits on"), and the shape
criteria (has no tags, has children, placed in more than one spot).

### Stage O3 — Selection model & batch operations (M) ✅ (shipped 2026-09-25)

**Plan**: [`plans/o3-selection-batch.md`](./plans/o3-selection-batch.md)

**Shipped**: Cmd+click toggles a row, Shift+click takes the visible range
from the anchor, Cmd+drag adds a marquee, and a marquee near the top or
bottom edge scrolls the view and keeps selecting. Tab, Shift+Tab, the
menu's "Move N blocks to…" and "Delete N blocks" act on the top-most
selected rows, each as one undo step. DnD and the marquee share one
edge-scroll helper (`lib/edge-scroll.ts`).

**Goal**: discrete selection, not just marquee. The most-used
interaction in the app is currently half-built.

- Cmd+click to select nodes one by one [198]
- Click, then Shift+click, to select everything between [199]
- Cmd+drag to marquee-select non-consecutive rows [197]
- Auto-scroll while drag-selecting [172]
- Batch operations on a multi-selection: delete, move, indent,
  outdent [127–128] — `move` reuses O2's picker

**Files**: `SelectionContext.tsx`, the marquee/DnD hooks,
`OutlinerShell.tsx`, `OutlineItem.tsx`.

**Note**: batch tagging already shipped, so the batch-op plumbing has
a working precedent to follow rather than invent.

**Verification**: build a mixed selection with cmd+click and
shift+click across nesting levels, then indent, outdent, move and
delete it; confirm undo restores the whole batch as one step.

### Stage O4 — Focus continuity & titles as rows (S) ✅ (shipped 2026-09-25)

**Plan**: [`plans/o4-titles-as-rows.md`](./plans/o4-titles-as-rows.md)

**Shipped**: the hoisted title is a row focusable, first in the arrow order:
ArrowUp from the first row reaches it, ArrowDown leaves it, and a keyboard
hoist or deleting the first row lands the caret in it. Merges never reach it.
Under a childless title, ArrowDown lands on the + row, where typing starts
the first child.
Its right-click menu is the row's, through one new `BlockMenu` component
(menu, Move to… picker, link-label editor) that rows and titles both mount.
The title's entries act on the block's row in the parent view: Add tag opens
the same `BlockTagInput`, Delete runs the same `useDeleteRendering` (a tag
asks first) and returns to the parent, Move to… keeps the view and moves the
breadcrumbs. Turning a search node plain keeps its results on every surface.
Calendar titles are unchanged; the full §10 fix (the title rendered by
`OutlineItem`) is audit item R12.

**Goal**: keyboard navigation never dead-ends, and the hoisted title
is a first-class row.

- Something is always focused when viewing an outline — after
  deletion, hoisting, or any structural change [214]
- Hoisted node titles reachable by arrow up/down [212]
- Titles get the same right-click context menu component as any row,
  so changes propagate to both (except main sections) [213]

**Rule §10**: [213] is view-layer debt — the title currently can't
surface row affordances. Cross-check `architecture-audit.md` when
planning; this may close an existing audit item.

**Verification**: delete the last row in a view, hoist from a
keyboard-only flow, and confirm focus lands somewhere sensible every
time. Right-click a hoisted title and a normal row — same menu.

### Stage O5 — Value serialization & mixed-content values (M) ✅ (shipped 2026-09-25)

**Plan**: [`plans/o5-value-serialization.md`](../plans/o5-value-serialization.md)

**Shipped**: item 1 had already shipped (one `:KEY:` line per value since
2026-05-11); O5 added its round-trip test. A drawer label ending in `]` no
longer splits into a stray value on every restart: labels are written the way
Org writes them, and the older unescaped form still reads. A value holding
text beside a pill is written on its drawer line, whole, and reloads with its
pill, unplaced and editable. This replaced the 2026-08-27 "promote mixed
content only" decision (user, 2026-09-25). A pill inside a value now counts as
a reference to its target: the badge, "Appears as <Prop>", and search clauses
(`references`, `is`) all see it, which undid a drop live since 2026-09-25.
A hand-written free-text value is no longer filed in the Library on load.

**Three related problems, one concern: values that are more than a bare
reference.** (1) and (2) share the value-writing code in `packages/org`; (3)
is the UI half of the same story and can't ship correctly without (2).

1. **Multi-value serialization** — values currently join with single
   spaces, which is lossy for any value containing a space and
   ambiguous for free text. Switch to one `:KEY:` line per value
   (org-mode supports repeated drawer keys). This is cross-cutting
   concern #2 in Part 1 and a **hard prereq for Stage 3**.
2. **Orphan value blocks lose pills across restart** — the org
   file encodes only `[[id:VALUE][label]]`, and an orphan value block
   has no heading of its own to carry mixed text+pill content, so the
   resurrect pass rebuilds it as plain text.
3. **A value can't hold a pill *and* text**, moved here
   from O1 on 2026-08-28. Picking a suggestion calls
   `rebindPropertyValueRef`, which points the value's `ref_block_id` at
   the target — the value *becomes* the reference and has no content of
   its own, so nothing can be typed alongside the resulting clone pill.
   A normal outline row has no such limit ("Directed by @Chen Ka-wing"),
   and the backlog item asks for exactly that parity.

   Likely shape: picking a suggestion inserts a *pill into the value's
   own orphan content* (as `insertPillAtCursor` does in a normal row)
   rather than hard-rebinding. A sole-link value still collapses to a
   clone via the existing `handleBlur` ladder, so the common case is
   unchanged; a value with text alongside stays an orphan with mixed
   content — which is why this belongs with (2) rather than in O1: mixed
   content doesn't survive a restart until (2) lands.

   **Open for the planning pass**: the current hard rebind is what makes
   a value count as a clone of its target (reference counts, "cloned in"
   listings). Establish whether routing through pill-content preserves
   those counts before changing the pick behaviour.

**Decided 2026-08-27 — promote mixed content only.** A value
block whose content is *mixed* text+pill gets a Library placement so
its content survives serialization. Sole-link values are left exactly
as they are — the rebind logic already round-trips those correctly, so
promoting them would add Library noise for no fidelity gain.

    "Directed by @Chen Ka-wing"  -> promoted (mixed)
    "@Chen Ka-wing"              -> unchanged (sole link)

The detection lives wherever the value block's content is parsed for
pills; plan where the promotion fires (on write, not on read) so a
reload can't create placements as a side effect.

**Found 2026-09-25 — a Library placement makes the value a pill.** A
row rests as a pill when its block has more than one rendering, and a
promoted value has two: the Library placement and the value itself. So
the promoted value would come back to its cell as an atomic pill that
can't be typed into. The reify-on-type path did exactly this until
2026-09-25: each keystroke beside a pill value made a Library wrapper,
the cell showed the new wrapper as a pill, and the next key reified
again. The planning pass has to settle this first: give mixed content
a home that doesn't count as a rendering, or stop counting a value's
own promotion in the pill rule.

**Migration**: forward-only, existing files keep parsing (CLAUDE §6).

**Verification**: round-trip a value containing spaces, a multi-value
property, and a mixed text+pill value through a full app restart.

### Stage O6 — Block notes / descriptions (M) ✅ (shipped 2026-09-26)

**Plan**: [`plans/o6-block-notes.md`](../plans/o6-block-notes.md)

**Shipped**: a note is plain text under a block's row, 12px in `--ink-muted`,
shown whether the row is open or collapsed, on every surface that shows the
row (references entries and search results included; value cells, property
key cells and a clause's target leave it out). Alt+Enter opens a note and
goes back to the row, on rows, pills and the hoisted title (the user chose
Alt+Enter; Shift+Enter keeps creating a first child). "Add note" / "Edit
note" in the block menu. In the org file the note is body text after the
drawer, with Org's comma escape, and earns no drawer of its own. A note is
content: an empty row holding one is not trashed, a sole-link row holding one
is not folded into a clone, and a merge joins the two notes. Notes stay out
of search, hold plain text only, and the arrows skip them, as decided.

**Goal**: Workflowy-style notes / Tana-style descriptions.

- Org representation is plain body text under the node heading
- Rendered under the node's main text at a smaller size (~12px) in a
  subdued colour, always visible regardless of collapsed state
- Added via shortcut (e.g. Shift+Enter) or the context menu

Particularly useful for adding instructions and context to
configuration nodes.

**Why last**: it touches org serialization *and* the row primitive
together, so it wants O3/O4 to have settled the row's focus and
selection behaviour first.

### Stage O7 — Home, and a Library that files itself (M) ✅ (shipped 2026-09-26)

**Plan**: [`plans/o7-home-and-library.md`](../plans/o7-home-and-library.md)

**Shipped**: Home is a new anchor, Root's first child and first in the
sidebar; the app still opens on Today. The Library files itself through one
main-process module (`library-filing.ts`): tagged nodes, clones (two or more
places outside it), link targets with no place, and orphans, which carry a
muted "Orphan" chip and can be listed alone ("All · Orphans (N)"). The rule
re-runs on every placement, tag, trash and link change, and once over the
whole file on load. Nothing is written into the Library by hand: no `+` row,
and create, move, drag, Tab, Shift+Tab, merge and paste all stop at its top
level; Move to… takes a row out, to Home. Deleting a row is decided in the
main process (`deleteRendering`). Deleting a top-level Library row deletes
the node, after a warning with counts when anything uses it, and leaves plain
text behind: a copy with its own children at each place, labels for
mentions, plain blocks for values. Undo puts everything back, byte for byte.
Two serializer bugs found in planning shipped first (`29f516a`).

**Decided 2026-09-26 (user), replacing 2026-08-27's "keep the copy, make
it visible".** The Library stops being a place the user writes to and
becomes a registry the app keeps. It holds four kinds of node:

- **Tagged nodes**, filed on tagging as today. Alone there, a node is
  simply a node, no longer a clone.
- **Clones**: untagged nodes in two or more places outside the Library.
  Down to one, the Library placement goes and the node lives on where it is.
- **Link targets with no place of their own**: nodes created from an
  @-mention, and link targets the loader rebuilds. A node has to hang under
  Root to be written to the file, and the Library is where these hang.
- **Orphans**: untagged nodes with no place outside the Library that
  nothing links to. They read differently and the Library can filter to
  them, so the user can delete them or move them to Home. A node becomes one
  when its last link or its tag is removed, or it is an old note written
  straight into the Library. Nothing moves to Home by itself.

Deleting a node's last place outside the Library sends it to the trash, as
any delete does. **No manual writes to the Library**: no new rows in it,
nothing moved, dragged, pasted or indented into it as a direct child;
editing a Library node's text, tags, note and children stays allowed.
**Home**, a new main section first in the sidebar, is where the user builds
a permanent outline; the app still opens on Today.

Replaced SPEC §7.2–7.3 (promotion and demotion) and §6.2's Library as "the
universal registry of promoted blocks" (now §6.2 Home, §6.3 Library). The orphan marker and the Library
filter are shown to the user before they are built. Plan:
[`plans/o7-home-and-library.md`](./plans/o7-home-and-library.md).

### Stage O8 — Task blocks: checkbox + completion rollup (M) ✅ (shipped 2026-09-26)

**Plan**: [`plans/o8-task-blocks.md`](../plans/o8-task-blocks.md)

**Shipped**: any content block can be a task, kept as Org's `TODO` / `DONE`
keyword on the heading and a `task_state` column in the index. The checkbox
sits between the bullet and the text on every rendering of the row (outline,
references, search results, the hoisted title). Cmd+Enter adds a box and then
ticks it; a click ticks it; the menu adds or removes it; "[] " or "TODO "
typed first on a row makes one; Cmd+Enter on a selection works on every
row. A finished task is struck through and muted, and any row with tasks
under it shows "2/5" right after its text. Structure (anchors, calendar
nodes, schema, search nodes, value cells) takes no box. The four questions
were answered with the recommended options.


**Goal**: any block can be a task with persisted state. The half of the
task feature that is outline behaviour rather than tag behaviour.

- A checkbox on the block, state persisted across restarts
- Parents display aggregate child completion (e.g. `3/7`)
- Toggle by click and by keyboard

**Org representation**: use org's own TODO keywords on the heading
(`** TODO Buy milk` / `** DONE Buy milk`), not a bespoke property.
Blocks already serialize as headings, so this is the idiomatic mapping
and keeps the file meaningful in Emacs — the same "leverage org where
org already has an answer" reasoning that settled search-query storage
the other way.
Note `KIND`/`TYPE` are already reserved drawer keys; a TODO keyword sits
outside the drawer entirely.

**Rule §10**: the checkbox is a *decoration on the existing row*, keyed
off task-ness — not a parallel `TaskRow` component. It must surface
automatically wherever a block appears (outline, references, search
results, value fields).

**Depends on O5** for serializer discipline; pull it forward directly
after O5 if tasks become urgent, since O6/O7 don't block it.

**Verification**: check a task, restart, confirm state survives in the
org file as a TODO keyword; nest tasks and confirm the parent rollup
counts only direct children; confirm the checkbox appears on the same
block rendered in a references panel.

### Stage O8b — Tasks in search nodes (M) ✅ (shipped 2026-09-26)

**Plan**: [`plans/o8b-tasks-in-search.md`](../plans/o8b-tasks-in-search.md)

**Shipped**: a Task criterion in search nodes ("is open", "is done", "is a
task", "is not done", "is not a task") and a "Done" field on the Date
criterion. When a task is ticked, Aleph writes Org's `CLOSED:` line under
its heading, in local time as Emacs does, and takes it away on unticking. A
ticked result stays in its list until the view reloads.


**Asked for 2026-09-26 (user), the day O8 shipped**, as O2b followed O2: a
task that can't be found is half a feature. A search node gains a Task
criterion ("Task is any / open / done", with Not), and Aleph records when a
task was done, as Org's `CLOSED:` line, so the Date criterion can ask for
"Done within 7 days". A ticked result stays in its list until the view
reloads. All three decisions are in the plan:
[`plans/o8b-tasks-in-search.md`](../plans/o8b-tasks-in-search.md).
