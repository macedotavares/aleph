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

---

## Moved 2026-09-29, at the five-phase restructure

The roadmap was reorganised from Parts into five phases on 2026-09-29. What
did not carry forward is kept here verbatim: the status table of 2026-09-26,
the Electron port index (Part 0), the tag layer's opening, cross-cutting
concerns, Stage 5 and order (Part 1), the whole of Part 3, and Part 5's
brief and codebase notes. Parts 2 and 4, and Part 1's Stages 7–9, carry
on in `docs/roadmap.md` under their phases.

### Where things stand (2026-09-26)

| Workstream | State |
|---|---|
| **Part 0 — Electron port** | Part A closed 2026-09-22 (Rust deleted). Part B, the visual overhaul, is ungated; A8 is open. |
| **Tag & property outline program** | Complete 2026-09-24, with its creation follow-on. Plans: [`tag-property-outline.md`](../plans/tag-property-outline.md), [`tag-property-creation.md`](../plans/tag-property-creation.md). |
| **Part 1 — Tag & property layer** | Stages 1–4 and 6 shipped; 5, 7–9 open. |
| **Part 2 — Publishing & MVP** | Not started. |
| **Part 3 — Outliner fundamentals** | Complete 2026-09-26: O1–O8 and O8b shipped. |
| **Part 4 — Semantic search** | Planned 2026-09-26 from a design brief; not sequenced. Five decisions first. |
| **Part 5 — Interaction polish** | Added 2026-09-27 from a design brief; not sequenced. U1, the plan, written 2026-09-28 ([`plans/ui-polish.md`](../plans/ui-polish.md)): six questions before U2. |
| **View-layer consolidation** | [`architecture-audit.md`](../architecture-audit.md). Open: R3, R4, R5, R6, R9, R12. |
| **Design system** | [`design-system.md`](../design-system.md). |
| **Surface consolidation** | Mostly done 2026-09-24; the rest needs design answers. [`plans/surface-consolidation.md`](../plans/surface-consolidation.md). |

When the user asks "what's next?", the answer is the first stage under
**Next up** in `TASKS.md`, unless they name something else. It mirrored
Part 3's queue until that completed; since 2026-09-26 it follows Part 1's
suggested order. Check the audit and design-system ledgers alongside it.

Each stage ships as its own PR with a planning pass first. **Don't batch
stages.**

### Part 0 — Electron port

The full plan, decisions log and risk register live in
[`plans/electron-port.md`](../plans/electron-port.md). This is the index
only; don't duplicate detail here.

**Why**: accumulated WKWebView-specific defects (six structural
workarounds, including an entire parallel rendering path built around a
WebKit caret behaviour), plus ecosystem alignment — every reference
implementation in this category runs on Chromium — and collapsing two
languages into one.

**Part A — parity on a frozen UI.** No intentional visual or feature
change, so the result can be diffed against the Tauri build and the org
file byte-compared.

| Stage | What | Status |
|---|---|---|
| A0 | Scaffold + licensing | ✅ shipped 2026-09-11 |
| A1 | `packages/org` — parser + serializer, differential harness | ✅ shipped 2026-09-11 |
| A2 | Database layer — 18 migrations, seed | ✅ shipped 2026-09-11 |
| A3 | Main-process services + the org fold | ✅ shipped 2026-09-11 |
| A4 | IPC bridge + preload; renderer repointed | ✅ shipped 2026-09-11 |
| A5 | Shell, window, dialogs, icon font, CSP | ✅ shipped 2026-09-11 |
| A6 | Build and packaging | ✅ shipped 2026-09-11 |
| A7 | Parity verification; Rust removal | ✅ closed 2026-09-22 — Rust deleted, differential parity abandoned |
| A8 | Reclaim the WebKit workarounds | open — no longer gated on anything |

**Where it stands.** Part A is closed. The app runs on Electron against a
real workspace, packaged and unpackaged. `src-tauri` and every
oracle-dependent test are deleted, so byte-for-byte parity against the
Rust is no longer measurable and is no longer the standard. 270
TypeScript tests pass.

**What replaced the parity bar** (decided 2026-09-22). The question
Part A was answering — "does the TypeScript behave exactly like the
Rust?" — is retired. The standard now is that **no production path
loses data**. Prior versions of the org file carry no weight; a
one-way format transition that drops something is acceptable, and a
path that can drop something during normal use is not. Guard each one
with a test as it is found. `org-sync/tag-schema-roundtrip.test.ts` is
the pattern: four properties covering loader, serializer, a second
pass, and a dangling reference.

**Part B — the visual overhaul.** Ungated. Executes the existing
`design-system.md` (D1–D5) and `architecture-audit.md` ledgers.
Includes dark mode (`archive/fixes-and-improvements.md:100`) and motion (`:39`).
B0–B3 shipped 2026-09-11/14; window chrome and the icon scale (D11, D12)
shipped 2026-09-22.

**The Schema section** ✅ *(shipped 2026-09-24)* — plan in
[`plans/schema-section.md`](../plans/schema-section.md). One sidebar entry
replaces Tags and Properties, with a segmented switcher as the section's
fixed chrome, and the org file grows a `Schema` anchor that owns both.
Schema blocks stop taking Library placements: `difficulty` and `company`
were listed among the Library's own children, because binding a property
into a tag's `Fields` container runs `convertToClone`. Migration is a
repair pass on load, one-way, verified against the real workspace — the
whole-file diff is the anchor, the depth shift, and those two lines.

**Key decisions already locked** (full log in the plan): `better-sqlite3`;
uniorg for the org read path with a hand-ported serializer; **Aleph is
GPL-3.0-or-later**; org bugs ported faithfully and fixed after parity;
CSS drag regions on inert spacers only; self-hosted 21 KB icon-font
subset; auto-update deferred.

#### Deferred out of the port

- **Distribution and auto-update** — deferred at D6. macOS auto-update
  is hard-gated on a $99/yr Apple signed identity, and there is no
  second user yet. Revisit when someone other than the author needs a
  build; do notify-only first. Keep the zip bundle target so nothing is
  foreclosed.
- **Vite 6/7 + Vitest upgrade** — electron-vite 5 imports a Vite 6+
  type that Vite 5.4 doesn't export, so its build options type as
  unknown. Scheduled into A4, where the renderer retargets anyway.


### Part 1 — Tag & Property Layer

The tag/property layer is the most leveraged surface in Aleph: every
improvement ripples into Search nodes, References, the inline block UI,
and (eventually) the shape of signed published blocks. Today it's
roughly Notion-grade for the basics; the goal is to close the gap to a
Tana-grade structured-graph experience, stage by stage.

Stages 1 and 2 shipped (2026-05-07, 2026-05-08); their write-ups and the
pre-Stage-1 baseline are in the archive.

**Notes on shared definitions** (UX surprise to flag): Property
definitions are workspace-global and matched by name. If `due-date`
is already used by another tag, adding it to a new tag reuses the
existing definition (and its type). Changing the type from any
tag's schema panel changes it everywhere. The current model. If
per-tag type overrides are wanted, that's a separate scope.

#### Cross-cutting concerns (decide once, before Stage 3)

Status 2026-09-26, with Stage 3 shipped: #1 is superseded (options are
blocks in an `Options` container, the declaration a drawer key), #2 is
settled, and #3 and #4 wait for the stages that touch them.

1. **PrimitiveType extension.** Today `PrimitiveType` is one of
   `text|url|image|number|date|location|file|boolean`
   (`packages/shared/src/types/block.ts`). Recommendation: keep
   `PrimitiveType` as is; add structured optional fields to
   `PropertyDefinition` (`options?: string[]`,
   `referenceTagFilter?: string`, `inverseName?: string`,
   `inverseInline?: boolean`). Avoids forking the type enum across
   schema, search, and editors.
2. **Org serialization.** Settled: one `:KEY:` line per value has been
   written since 2026-05-11, and O5 (2026-09-25) added the round-trip test
   through SQLite. The legacy space-joined form still parses. A value that
   holds text beside a pill is written on its line, whole.
3. **Signed-block round-trip.** Whatever shape we land for typed
   values must serialize cleanly to canonical JSON (SPEC §9.3). Keep
   the wire shape on `TypedValue` in
   `packages/shared/src/types/search.ts` and reuse it as the
   "property value over the wire" type. Don't invent a parallel
   published shape later.
4. **Migration discipline.** `electron/main/db/migrations.ts` holds every
   migration in one file. CLAUDE
   rule §6 wants per-version files. Worth splitting before adding
   more tables. Not a hard blocker — call it out in the next
   schema-changing PR if not done by then.

#### Carried over from Stage 1 (open)

- **Datetime variant** of the date editor — needs either a new
  `PrimitiveType` (`'datetime'`, with all the ripples), or a flag on
  `PropertyDefinition`. Recommendation: a flag, but defer the
  decision until users feel the gap.
- **`image` / `file` / `location` editors** — file picker that
  copies into a workspace assets folder. Needs the assets folder
  convention defined first (recommend `assets/` next to the org
  file). Defer to its own micro-stage when needed.
- **Number formatting** — locale-aware *display* (vs. the editing
  representation) on read-only views. Currently both are raw.

#### Stage 5 — Inline inverse relations on the referenced block (S)

**Parked 2026-09-27** (`TASKS.md`, Parked). The feature is general: any
property whose values point at nodes. Planning found the grouping already
there (References → "Appears as company"); what is left is the name and
the placement. The shape is undecided: a search node with a "this node"
clause in the pointed-at tag's Template, or `:INVERSE:` on the
definition feeding a section under Properties. The write-up below
predates both.

**Goal**: when you open a `#project`, its tasks appear *inline* as
a typed backlink section ("Tasks: …"), not buried in a generic
"Appears as property" group.

**Already there**: `PropertyReferenceGroup` already groups by
property. Gap: naming and surfacing.

**Type changes**:
- `PropertyDefinition.inverseName?: string` — display name on the
  referenced side (e.g. property `project` → inverse name `Tasks`).
- `PropertyDefinition.inverseInline?: boolean` — when true, the
  inverse group renders inline near the block's content rather than
  only in the references panel.

**UI**: in `BlockPropertiesSection` (or a sibling), look up
PropertyDefinitions where this block's tag matches
`referenceTagFilter`. Render those groups inline with `inverseName`
as the label. Keep "Appears as property" as the catchall fallback.

**Decision (recommendation)**: render as a list of one-line block
summaries for v1; table view comes in Stage 8 and supersedes this
presentation when reached.

**Verification**: open a `#project` with three tasks pointing at
it; see a "Tasks" section listing the three blocks; click-to-
navigate works.

#### Part 1, suggested order

```
1, 2, 3, 4, 6 (done) → 8 → 7 → 9   (5 parked)
```

Rationale:
- **1 first** — enables comparisons in search and unblocks (8). Pure
  polish, low risk. ✅ Shipped.
- **2 next** — biggest single feel improvement; independent.
- **3 → 4** — enum + reference are the two "data-shape" upgrades.
  Together they make properties feel like a real schema. 3 first
  because it's smaller.
- **6 before 5** — required fields adds discipline that the inline
  inverse view in (5) benefits from (clean data → useful inverse
  views). ✅ Shipped.
- **5 before 8** — inverse relations inline is a small layout
  primitive that table view (8) reuses.
- **8 before 7** — table view is more visible than inheritance and
  lands faster. Inheritance is polish once tag definitions feel
  rich enough to deserve hierarchy.
- **9 last** — it is gated on Part 3 O8 regardless, and it wants 3's
  select type to already exist so the status mapping has real option
  values to point at.

### Part 3 — Outliner Fundamentals

The open items that affect **basic outline features and behaviour**, the
interactions a user touches every session, grouped so each stage is one
coherent pass over a shared surface. `TASKS.md` lists each stage's items
under Next up.

| Stage | What | Shipped | Plan |
|---|---|---|---|
| O1 | Properties panel default state | 2026-08-28 | [`o1-value-field-text-semantics.md`](../plans/o1-value-field-text-semantics.md) |
| O2 | Popover & picker consolidation | 2026-09-25 | [`o2-popover-picker-consolidation.md`](../plans/o2-popover-picker-consolidation.md) |
| O2b | Search node criteria & value picker | 2026-09-25 | [`o2b-search-criteria.md`](../plans/o2b-search-criteria.md) |
| O3 | Selection model & batch operations | 2026-09-25 | [`o3-selection-batch.md`](../plans/o3-selection-batch.md) |
| O4 | Focus continuity & titles as rows | 2026-09-25 | [`o4-titles-as-rows.md`](../plans/o4-titles-as-rows.md) |
| O5 | Value serialization & mixed-content values | 2026-09-25 | [`o5-value-serialization.md`](../plans/o5-value-serialization.md) |
| O6 | Block notes | 2026-09-26 | [`o6-block-notes.md`](../plans/o6-block-notes.md) |
| O7 | Home, and a Library that files itself | 2026-09-26 | [`o7-home-and-library.md`](../plans/o7-home-and-library.md) |
| O8 | Task blocks: checkbox and count | 2026-09-26 | [`o8-task-blocks.md`](../plans/o8-task-blocks.md) |
| O8b | Tasks in search nodes | 2026-09-26 | [`o8b-tasks-in-search.md`](../plans/o8b-tasks-in-search.md) |

#### Suggested order

```
O1 → O2 → O3 → O4 → O5 → O6 → O7 → O8 → O8b
```

Rationale:
- **O1 first** — the only open item that's a *lost* capability rather
  than a missing one, and it lands in files touched by the read-only
  key-pill work (2026-08-27).
- **O2 next** — builds the node picker that O3's batch-move reuses,
  on the popover primitive rewritten 2026-08-27.
- **O2b right after O2** — the new search criteria need a node to point
  at ("descendant of X", "links to X"), and O2 is where that picker is
  built. Split out of O2 on 2026-09-25 so O2 stays one PR.
- **O3 → O4** — one continuous pass over selection, focus and
  keyboard. Splitting them means touching `SelectionContext` and the
  DnD hooks three separate times.
- **O5 whenever Part 1 Stage 3 is picked up** — it is a hard prereq
  for that stage (cross-cutting #2). Jump it up the queue if the
  tag/property workstream moves first.
- **O6 late** — foundational but standalone, and it wants the row
  primitive to have settled after O3/O4.
- **O7** — was the smallest of the set; the 2026-09-26 decisions grew it
  into Home and a Library the app keeps (M).
- **O8 last by number, not by value** — it's the only *new feature* in
  Part 3 and it's gated on O5's serializer work. Everything before it
  repairs or completes behaviour that already exists, which is why they
  sort ahead.

#### Decisions log

Settled questions, kept here so they aren't relitigated:

- **Search query storage** → keep JSON, store property key
  instead of `propertyId` UUID. See O2. *(2026-08-27)*
- **Mixed text+pill values** → written on the value's drawer line, whole,
  and a pill inside a value counts as a reference to its target. Replaces
  "promote mixed content only" (2026-08-27). See
  [`plans/o5-value-serialization.md`](../plans/o5-value-serialization.md).
  *(2026-09-25)*
- **The Library files itself** → it holds tagged nodes, clones (two or
  more other places), link targets with no place, and orphans, which are
  marked and filterable; no manual writes; a new Home section for the
  user's outline. Replaces "orphaned Library copies → keep, make visible"
  (2026-08-27). See O7. *(2026-09-26)*
- **Search results leave out the workspace's structure**: anchors,
  calendar year/month/day nodes, tag blocks, property definitions and
  their containers. Calendar nodes may come back when a criterion needs
  them. The tag list behind pickers and `#` is uncapped. *(2026-09-25)*

#### Parked

**Virtualization** stays deferred on its own stated triggers (thousands of
library items, or slow initial paint despite phase A+B). O3 and O4 both
assume mounted rows, so its foundation work would need redoing after them.
The item and its notes are in `TASKS.md` under Parked.


### Part 5 — Interaction polish

From a design brief the author wrote, added 2026-09-27. Not yet sequenced.

#### Goal

Bring Aleph's feel up to Things, iA Writer and macOS system UI. That kind
of polish lives in micro-animations, layout transitions and small physical
details, such as a text caret that breathes. Today's caret blinks hard. The
pass adds no features.

#### The planning pass the brief asks for

A written plan and no implementation code, in `docs/plans/ui-polish.md`.
It reads `CLAUDE.md` and `spec.md` in full first, §10 (Editor & Interaction
Model) and §11 (Outliner UI) especially, and covers eight things:

1. **Inventory.** Read from the current code, which has moved past the spec
   in places: what each outliner interaction does today (an instant snap, no
   transition, the browser's default) and where it feels mechanical or
   abrupt. Block create, split and merge; indent and outdent; collapse and
   expand; hoist and unhoist; focus and caret movement; drag and drop;
   multi-block selection; the References section; @-mention autocomplete.
2. **Motion language.** A small, named set of principles: what animates and
   what stays instant (typing is never touched, §10.1); durations and
   easing, with spring parameters where they fit; how structural changes
   (create, delete, indent, collapse) differ from ambient state (focus,
   hover, selection).
3. **The caret.** How to make it breathe inside a plain contenteditable: a
   CSS animation on the native caret, or suppressing it and drawing one, and
   what each costs given that contenteditable owns the DOM selection.
4. **Technical approach.** CSS transitions and keyframes with custom
   properties, the Web Animations API, and libraries (motion, react-spring,
   auto-animate), judged against three constraints: nothing interrupts the
   write path (§10.1), the focused row stays mounted (§11.3), and undo
   (§11.6) is never confused by DOM changes an animation makes. One
   recommendation, with what it rules out and why.
5. **A prioritised list.** Quick wins (low risk, high visual payoff) and
   deeper investments (groundwork first), each with its treatment and a
   rough size.
6. **The rules.** The plan checked against `CLAUDE.md` (no business logic in
   components, no orphaned code, and the rest), flagging anything that needs
   an exception.
7. **Reduced motion.** Where `prefers-reduced-motion` gates or simplifies
   each item.
8. **Timing.** Whether this pass is premature, said plainly.

It ends with the questions the author has to decide before any
implementation starts.

#### Notes from the codebase (Claude, 2026-09-27)

The brief was written away from the code, and some of its premises have
moved:

- **Aleph is past its first build.** The brief calls it pre-first-build. The
  outliner it wants polished is complete (Part 3, 2026-09-26), Part 2's
  publishing is the MVP gap, and Next up has been empty since Stage 5 was
  parked. Item 8 weighs this pass against Part 2 and Part 1's stages 7–9.
- **A motion layer exists.** `motion` 12 (what Framer Motion became) is
  installed, and `MotionConfig reducedMotion="user"` wraps the app in
  `main.tsx`. Timing tokens in `lib/motion.ts` mirror `--motion-*` and
  `--ease-*` in `styles/tokens.css`: three durations (120, 180, 280 ms), one
  cubic-bezier, no springs; reduced motion zeroes the CSS durations. Six
  components animate through `motion`. Expand and collapse animate height
  and opacity (`BlockRowShell`), Tab and Shift+Tab slide the row into its
  new parent on a `layoutId` morph, and the hoist title fades. About 40 CSS
  transitions and five keyframes cover the rest. Item 4 starts from this
  layer: keep it, extend it, or replace it, and a replacement has to pay
  for the migration.
- **Two motion principles exist.** `design-system.md` rules 3 and 4: motion
  answers an action, and nothing animates on hover in the outline; a move is
  carried by the thing that moves, and presence animations belong to content
  that appears and disappears. The motion language extends these and lands
  in `design-system.md`, which owns them. Rule 3 also barred hover
  animation in the outline; on 2026-09-27 the author narrowed that to what
  a row's hover changes (the highlight, the reference count), so the motion
  language covers every other hover state.
- **No virtualiser exists.** Virtualization is Parked. §11.3's rule still
  binds animation: exit and layout animations leave the focused row mounted.
- **Undo records service calls.** The stack is a command log over the data
  service (`services/history/`: `RecordedLocalDataService` and the `record*`
  helpers). §11.6 still places it in `useBlockEditor`. DOM changes made by
  an animation never reach it; the risk left is timing, an undo or a fast
  keystroke landing mid-animation.
- **The caret has two halves.** Editors use the browser's native caret. The
  pill's caret is a drawn element (`.pill-caret` in `outliner.css`) on a
  1.1 s ease-in-out opacity loop. The Styling item in `TASKS.md` notes that
  Electron 44's Chromium likely supports `caret-animation: manual`, which
  stops the native blink so a keyframed `caret-color` can fade it. Item 3
  checks that first: it would spare drawing a caret over a contenteditable.
- **There are no tabs.** The brief's "tab switching" has nothing to
  inventory. The nearest surfaces are sidebar navigation and hoisting.
- **Items already filed** that this Part would take in: the caret (Styling),
  the visual bell for a gesture that does nothing on purpose (Outliner),
  dragging pinned nodes with a live reorder (Sidebar, waiting on R4), and
  the hoist morph (Styling; notes at
  `archive/fixes-and-improvements.md:39–58`). Part 0's Part B names motion
  (`:39`); this Part carries that thread.

## Phase 1, W3 — split view (✅ shipped 2026-10-09)

Planned in [`plans/tabs-and-windows.md`](../plans/tabs-and-windows.md). The
queue gave it no rationale of its own: it follows on W1's model.

What shipped (As built): a side pane on the right, a view with its own Back
and Forward, opened by "Open to the side" or a Shift+click on a pill; the
page, the sidebar and the titlebar stay on the left.

## Phase 1, W1 and W2 — tabs and a second window, and quick capture (✅ shipped 2026-10-09)

Planned in [`plans/tabs-and-windows.md`](../plans/tabs-and-windows.md). The
queue's rationale for W1 and W2, moved with the second:

  - **W1 before W2**: the capture window is a second window, drawing one
    real row.

What shipped (As built): tabs, each a view with its own Back and Forward, a
tab bar in the titlebar from two tabs, and File › New Window, whose writes
reach every other window (W1). A global key, Ctrl+Option+Space by default,
opens a small panel over any app holding one real row at the end of today's
day node, drawn by `OutlineItem`; Enter files it, a blank one leaves nothing,
and Settings › Shortcuts gives the key others (W2).

## Phase 1, FD — the fields stage (✅ shipped 2026-10-09)

Planned in [`plans/fields.md`](../plans/fields.md), in five stages, each its
own commit. The queue named it with no rationale of its own (V1's, "V1
before FD", is archived with V1).

What shipped (As built, per stage): FD1, a pill's menu sets one of the
row's fields to its node; FD2, "this node" and "this node's parent" in a
clause, and Template copies that carry a search node's query; FD3, the
Kind clause on what a block's text holds (a date, a link, a number), from
`blocks.type` kept by triggers; FD4, a field's default (`:DEFAULT:`) and
Created and Last edited as system fields; FD5, a value that keeps
children, written as a `:KIND: value` heading under its holder.

## Phase 1, V1 — sort, filter and group (✅ shipped 2026-10-09)

Planned in [`plans/views.md`](../plans/views.md). The queue's rationale,
moved when it shipped:

  - **V1 before FD**: group labels and filters set the view layer the
    fields stage's clauses meet.

What shipped (As built): View… on a row's menu, the title's and the
palette's sets a list's sort (text, created, edited or a field, either
way), its group (a field, headed by the value's node as a row in a
header's dress, or a label) and Hide completed, kept in the file as
`:SORT:`, `:GROUP:` and `:FILTER:`; the file keeps your order, Tab indents
under the row shown above, and a move by hand in a sorted list asks to
turn the sort off. A chip names the view on its row.

## Phase 1, VZ1 — virtualizing the outliner (✅ shipped 2026-10-09)

Planned in [`plans/virtualization.md`](../plans/virtualization.md). The
queue's rationale, moved when it shipped:

  - **VZ1 before VZ2**: continuous scrolling stands on virtualization's
    foundation, and so does live drag. Planned 2026-10-09 in
    [`plans/virtualization.md`](../plans/virtualization.md); its two
    questions answered the same day (the page's top-level rows, with
    `@tanstack/react-virtual`), and its first stage, the typing cost,
    started.

What shipped (As built), in three stages the same day: the save renders
the typed row alone (stage 1); a model of the visible rows, fed by the
renderers and read in place of the DOM by selection, the keyboard, the
marquee and drag and drop (stage 2); and a window over a page's top-level
rows from 200 entries, the rows around the view mounted in flow, the
focused and dragged rows pinned, a hoist to a row off the window fading
its title in (stage 3). A page of 5,000 rows opens in 157 ms on 22 MB of
heap, from 2.1 s on 1 GB.

## Phase 1, ST1 — the sticky trail (✅ shipped 2026-10-09)

Planned in [`plans/sticky-trail.md`](../plans/sticky-trail.md). The queue's
rationale, moved when it shipped:

  - **ST1 before VZ2**: the calendar's sticky day controls are designed
    against the sticky trail, which claims the same top of the view.

What shipped (As built): the page's path holds at the top of the view once
it scrolls, in a band that grows by its line, and grows by the title and
the rows scrolled into, which leave on the way back; the title's crumb
scrolls to the top, a row's to the row. A path that starts at a section
starts with its icon, above a page and in References.

## Phase 1, TV1 — the Trash view, and the sidebar's folded group (✅ shipped 2026-10-09)

Planned in [`plans/trash-view.md`](../plans/trash-view.md). The queue's
rationale, moved when it shipped:

  - **TV1** pairs the Trash view with the sidebar's folded group, the one
    surface they share.

What shipped (As built): a Trash section that lists every trashed block,
newest first, reading each back from history once the next open has dropped
its rows; Restore (one undo step), Delete for good and Empty trash, which
ask first; empty nodes left out and duplicates from one place shown as one.
The Library, Schema and Trash fold at the sidebar's bottom, the profile
menu holds Settings alone, and Cmd+4 and Cmd+5 open the Library and Schema.
An open no longer clears trash rows whose block is gone.

## Phase 1, K2 — custom shortcuts (✅ shipped 2026-10-09)

Planned in [`plans/custom-shortcuts.md`](../plans/custom-shortcuts.md). The
queue's rationale for K1 and K2, moved with the second:

  - **K1 before K2** : the palette builds the list of actions and their
    keys that the Settings section for shortcuts reads.

What shipped (As built): Settings › Shortcuts over one catalog of actions;
recording, conflicts that move keys, Reset and Reset all; a listener ahead
of every other that runs changed keys and silences old ones; the keys in
app data; symbol keys read as the layout types them, so Cmd+[ and Cmd+]
can work on a Portuguese layout (not verified on one).

## Phase 1, K1 — the command palette, and `/` (✅ shipped 2026-10-09)

Planned in [`plans/command-palette.md`](../plans/command-palette.md). The
rationale ("K1 before K2") stays in the roadmap until K2 ships.

What shipped (As built): Cmd+K over Cmd+F's box, the actions on offer by
group with their keys, filtered as you type; the row's own menu as one list
the menu, the palette and `/` share; a row's action run on the row, its
caret and selection given back; `/` where a word starts offering the row's
and the text's actions.

## Phase 1, E1 — inline emphasis (✅ shipped 2026-10-09)

Planned in [`plans/inline-emphasis.md`](../plans/inline-emphasis.md). The
queue's rationale, moved with it:

  - **E1 next**: the gesture a newcomer tries within minutes; it follows
    C2's pattern for markers.

What shipped (As built): bold, italic, underline and strikethrough in Org's
markup, nested, around pills and code; typed closing markers and the four
shortcuts; no markers in the row. Highlight waits for a syntax: Org reads
`==text==` as verbatim.

## Phase 1, DT3 — Org's repeaters (✅ shipped 2026-10-09)

Planned with DT1 and DT2 in [`plans/datetime.md`](../plans/datetime.md).
The queue's rationale for the three, moved with the last of them:

  - **DT1 first** at the author's word: a meeting field that takes only a
    date "already bugs" the author. Every Date value becomes an active Org
    timestamp, so Emacs's agenda reads them (checked in Org 9.8.7). DT2
    (natural-language dates) and DT3 (repeaters) stand on its timestamp
    reading.

What shipped (DT3 as built): a tick on a repeating task moves every
repeating stamp of the task's on (planning line, Date values, note), as
Emacs does, checked against Org 9.8.7 in batch; the task stays to do, with
`:LAST_REPEAT:` recording the tick; one undo puts it back.

## Phase 1, DT2 — natural-language dates (✅ shipped 2026-10-09)

Planned with DT1 in [`plans/datetime.md`](../plans/datetime.md); its
rationale stays in the roadmap until DT3 ships.

What shipped (DT2 as built): dates in words, in English and Portuguese,
through chrono-node with parsers for what its Portuguese lacks; the @ menu
puts a date typed in words first and makes its day when picked; a Date
value's picker takes a date in words above its month, previews it, and
Enter writes it.

## Phase 1, DT1 — Datetime (✅ shipped 2026-10-09)

DT1 had no table row in `docs/roadmap.md`: the decision round's stages are
named in its queue and planned in [`plans/datetime.md`](../plans/datetime.md).
Its rationale ("DT1 first") stays in the roadmap until DT3 ships, since it
also orders DT2 and DT3.

What shipped ([`plans/datetime.md`](../plans/datetime.md), DT1 as built): a
Date field's "Time" setting (`:WITH_TIME: true`); a picker with a start, an
end and a time on each; every Date value an active Org timestamp in the
file, `:hora: <2026-10-08 Thu 14:00-15:30>`, held in the value's own block
and written bare, with the value string `2026-10-08T14:00/2026-10-08T15:30`
in the index; a day link written before DT1 rewritten as the day's stamp at
load, once; a day's References and the graph matching values by date; the
Date criterion comparing by days, which also fixed it comparing the day
block's text; a pick as one undo step.

## Phase 1, H2 — a node's history (✅ shipped 2026-10-08)

Moved from `docs/roadmap.md`'s H table when it shipped:

| H2 | A node's history: the page at a version, read-only through `OutlineItem`, its versions, Restore | L |

The queue's rationale for history, moved with it:

- **History after the queue.** Picked by the author 2026-10-08, with the
  queue done. H1, the store, comes first and shows nothing: every version
  it keeps from then on is one H2 can show, so it should run before the
  views exist. H3, time travel, was parked the same night.

What shipped ([`plans/history.md`](../plans/history.md), H2): "History"
on a row's menu and the title's opens the node's page at its newest
version, read-only, under a bar: Older and Newer, the version's date and
writer opening every version by day, Restore and Close. A read made while
a version is in view carries its scope, and the main process answers it
from a scratch index of that version, so the outline draws the past page
through its own rows, and links stay in the past; writes are refused. A
version marks the rows it added or changed, and puts back the rows it
removed, struck through, under ghost ids. Restore stays inside the page:
rows added since stay, rows removed since come back, and a node that also
lives elsewhere comes back as a copy; one undo step, from a receipt of the
rows before and after.

## Phase 1, H1 — the history store (✅ shipped 2026-10-08)

Moved from `docs/roadmap.md`'s H table when it shipped:

| H1 | The history store: commits with no UI, each naming the blocks and pages it changed and its writer; the bundled git; survival and upkeep | M |

What shipped ([`plans/history.md`](../plans/history.md), H1 as built): a
bare repo per workspace, `history.git` in its index folder, committed by
plumbing from the text Aleph holds, with no work tree. The app ships one
file of git, the 3.4 MB executable from dugite's download, and history is
off without it. Each commit names its writer (Aleph, or an edit outside
it), the build, the blocks whose own lines or child list changed and every
page above them, found by a scan of the file by `:ID:` in `packages/org`.
It commits the file as found at every open, what the open wrote, the saves
30 s after the last one or every 10 minutes of unbroken editing, an outside
edit's two versions in the order the answer leaves them, and everything
still waiting at quit and at a switch, while the process waits. Leaving
the recents keeps the history; a moved folder finds it by the file's last
version. The repo packs itself past 20 loose commits.

## Phase 1, TR3 — Came by and Keep (✅ shipped 2026-10-07)

Moved from `docs/roadmap.md`'s TR table when it shipped:

| TR3 | Came by and Keep: the walk rules as data, a Walks section on each day, the caption line, a kept walk becomes a trail on its day | M |

The queue's rationale for the trails, moved with it:

- **Trails before the exit** (the author's call, 2026-10-07). TR1 first:
  a trail made by hand works on its own, and TR3 needs the kind to keep a
  walk into. TR2 shipped 2026-10-07 with nothing to see. Its plan had two
  weeks of its log set TR3's numbers; the author dropped that wait the same
  day, since sessions while Aleph is being built say nothing about real use.
  TR3's numbers are first guesses, tested on hand-written logs and tuned
  once Aleph is in real use.

What shipped ([`plans/trails.md`](../plans/trails.md), TR3 for the build
and TR3 as built): the walk rules as data in `walk-rules.ts`, a pure
`compressWalk` tested on hand-written logs, and `walks.ts` reading a node's
Came by and a day's walks. Every making has its Came by, counted from the
walk's start (the author's answer). Came by is a caption line under a
node's title that opens the walks framed in the page; a day's page lists
its walks above References; a walk opens to its steps as live rows, the
dropped ones dimmed, each brought in or taken out by a chip. Keep makes a
trail at the end of the walk's day in one undo step, and the walk's row
becomes the trail's, its text selected. The log names the links a save
adds. `pnpm walks --walks` and `--rules` run the app's rules on the log.
The two weeks of walks before TR3 were dropped at the author's word.

## Phase 1, TR2 — recording walks (✅ shipped 2026-10-07)

Moved from `docs/roadmap.md`'s TR table when it shipped:

| TR2 | Recording: walks logged locally, a switch, a replay script; nothing else on screen | S, then two weeks of use |

What shipped ([`plans/trails.md`](../plans/trails.md), TR2 as built): the
walk log, `walks.db` beside the index (a file of its own, by the author's
pick: every new build rebuilds the index, and its writes would have emptied
T7's cache). The renderer reports views with their gesture, peeks, the row
holding the caret, and undo and redo; the IPC dispatcher logs every write
by a map of the channels that fails a test when one is missing; the main
process adds focus, idle stretches, lock and sleep, and opening and
closing. Settings › Trails › Record walks turns it off. `pnpm walks`
prints the log. TR3 waits for two weeks of it.

## Phase 1, TR1 — the trail node (✅ shipped 2026-10-07)

Moved from `docs/roadmap.md`'s TR table when it shipped:

| TR1 | The trail node: `:KIND: trail`, walking it, junctions in References, a tag setting that joins new trails, a Kind criterion, the breadcrumbs' "trail" renamed "path" | M |

What shipped ([`plans/trails.md`](../plans/trails.md), TR1, As built): a
trail is a row of kind `trail`, its children its stops. "Turn into trail"
makes one with every tag whose `:TRAILS: on` says so (V38's `tag_trails`), in
one undo step. A page whose path ends at a trail is a stop on it: a bar under
the path steps to the previous and next stop, Cmd+Opt+↑/↓ too, and a side
trail's last stop leads back to the stop after it on the trail that holds
it. References' Cloned in shows each trail through a node with the stop's
place, which opens the node there. A Kind clause finds trails, search nodes
and code blocks. The breadcrumbs became the page's path.

## Phase 1, C3 — code blocks (✅ shipped 2026-10-06)

Moved from `docs/roadmap.md`'s queue rationale when it shipped:

- **C3 last.** Code blocks (rows of kind `code`, with line breaks,
  highlighting and a copy button), on C1's code face and C2's reading and
  writing of code. The phase ends on it; its exit is a judgement of feel, as
  the polish's is.

What shipped ([`plans/code-and-type.md`](../plans/code-and-type.md), C3):
a code block is a row of kind `code` whose text is its code, written as an
Org source block under an empty heading, its header (`#+begin_src python
:results output`) kept as written in a new column. ``` on an empty row or
"Turn into code block" makes one; Enter adds a line with its indent, Tab and
Shift+Tab indent, Cmd+Enter leaves for a new row, and "Turn into text" or
Backspace in an empty block turns it back. highlight.js colours it through
the browser's highlight API, in sixteen languages, detected or picked from
its label; a button copies the code. Code holds no links: every scanner
that reads links out of text leaves code blocks out, and a code block goes
by its first line where one line names it. A heading with no text kept its
tags only from here (an older parser bug).

## Phase 1, C2 — inline code (✅ shipped 2026-10-05)

Moved from `docs/roadmap.md`'s queue rationale when it shipped:

- **C2 and C3 last.** Inline code, then code blocks (rows of kind `code`,
  with line breaks, highlighting and a copy button), on C1's code face. The
  phase ends on them; its exit is a judgement of feel, as the polish's is.

What shipped ([`plans/code-and-type.md`](../plans/code-and-type.md), C2):
text closed in backticks becomes code as the closing backtick is typed, and
Cmd+E toggles it; the file holds Org's `~code~`, and `=verbatim=` from Emacs
keeps its marker. One scanner reads code by Org's own rule, checked against
`uniorg-parse`, and the writer escapes with zero-width spaces where Org
would read the text otherwise. In the editor the code keeps its two
backticks, hidden and narrowed to its side padding, so the caret stops
inside and outside each edge; the DOM is read in text order and repaired
after each input, and a composition beside a mark starts on an anchor of its
own so it shows.

## Phase 1, U3c — the drawn caret (✅ shipped 2026-10-05)

Moved from `docs/roadmap.md`'s queue rationale when it shipped:

- **U3c next.** The drawn caret (3 px, rounded ends, the accent), one
  component for the caret in text and in pills. Split from U3b on
  2026-10-05: it changes text editing (IME, the end of a wrapped line, a
  selection), where U3b changed rows and views, and each is verified on its
  own.

What shipped ([`plans/u3c-drawn-caret.md`](../plans/u3c-drawn-caret.md),
design-system D47): one drawn caret for every text caret in the app, rows,
titles, pills, the + row, notes and text fields, placed from the selection
(fields from a hidden mirror) by one controller that replaced
`useCaretHold`. It lives beside the focused element, so it rides springs,
the hoist morph and scrolls. At a soft wrap it takes the line the native
caret takes, a rule measured gesture by gesture; the parity spec holds it
within a pixel and a half of the native caret painted red. Number fields
keep the native caret.

## Phase 1, C1 — type tokens and the code face (✅ shipped 2026-10-05)

Moved from `docs/roadmap.md`'s queue rationale when it shipped:

- **C1 before U3c.** Typography as one set of role tokens, and IBM Plex
  Mono as the code face ([`plans/code-and-type.md`](../plans/code-and-type.md)).
  The drawn caret's height and thickness read the type tokens, so they
  settle first. Added 2026-10-05, when Miguel picked the code feature.

What shipped: five roles (caption, body, heading, title, code) on one base,
one ratio and one scale, three weights, and IBM Plex Mono bundled as the code
face (design-system D46). The old names and the 47 literal values went; the
icon sizes among them moved to the icon scale, which follows the type scale.
Today's sizes come out exactly; a section's content sits 2px lower, the
title's line now one height everywhere; a pixel diff of nine screens lists
every other change, all within 3px.

## Phase 1, U3b — rows that arrive and leave, undo that shows, views that cross-fade (✅ shipped 2026-10-05)

Moved from `docs/roadmap.md`'s queue rationale when it shipped:

- **U3b last.** Row entrances and exits, undo showing what it changed, view
  transitions and collapse without the wait animate structure and views.
  After the features, one pass covers every new surface (hybrid search). The
  phase ends on it because its exit is a judgement of feel. Planned
  2026-10-05 in [`plans/u3b-rows-undo-views.md`](../plans/u3b-rows-undo-views.md).

What shipped, on your five answers (collapse at once; the drawn caret as its
own stage, U3c; a removed row's space closes; View Transitions; the accent
wash): a click on a bullet collapses at once, a double click hoists and
puts the row back, and an opening row grows once what it reveals has loaded
(`RevealGate`), so it no longer snaps taller at the end. A row an edit
brings fades in; a row it takes away leaves a stand-in that closes on the
row spring while a picture of the row fades in a closed shadow root, so
focus, blur cleanup and undo didn't change (D43). After an undo or a redo
the rows the step touched take the accent wash for 600 ms, and an undo puts
the caret where it stood when the step began (D44). Section switches, Back
and Forward, and the Calendar's days cross-fade into a view that has loaded,
clipped at the titlebar band; a hoist's rows fade in under the morph (D45).
Found on the way: a sidebar toggle held its first frame 130–170 ms with
2,000 rows open, from the navigation context's value changing on every
`App` render; it is held still now, and `AppContent` memoised.

## Phase 1, S4 — semantic search: meaning in search nodes (✅ shipped 2026-10-04)

Moved from `docs/roadmap.md` when it shipped.

What shipped (`docs/plans/s4-meaning-in-search-nodes.md`): a Meaning
criterion in the search panel — "about <text>, the N closest", default 25,
no Not. The executor asks the worker for a scored candidate pool, compiles
the clause into the one SQL statement, orders the results by score, and the
window cuts after the other clauses have filtered, so `#task` plus meaning
"cooking" reads: the 25 tasks closest to cooking. While the index fills the
panel says how far it has got, and the list fetches again when a pass
settles.

#### S4 — Meaning in search nodes (S)

A criterion that matches by meaning.

## Phase 1, S3 — semantic search: meaning in the search box (✅ shipped 2026-09-30)

Moved from `docs/roadmap.md` when it shipped.

What shipped (`docs/plans/s3-search-box.md`): Cmd+F shows two groups under
one box. Matches reads a trigram index of its own over text and notes
(V31): the phrase, every word, then a typo's closest (47 of 64 typos found,
from 4). By meaning lists what the semantic index finds that Matches
doesn't. Cmd+Enter inserts a link to a result at the caret of the row being
edited. Breadcrumbs stopped loading every placement to draw a row (112 ms to
1 ms at 100,000 blocks).

#### S3 — Hybrid global search (M)

Rank fusion in Cmd+F, as one box or a mode (decided above). Takes in the
open global-search items. **Decide first:** how the box ranks. In S1 every
fused ranking scored below meaning alone (0.497 at best against 0.596), and
meaning found the exact-term queries unaided. Keep one box; settle what
keyword search adds (codes, rare names, quoted phrases) with queries
written for it.

## Phase 1, S2 — semantic search: the model in the app and its index (✅ shipped 2026-09-30)

Moved from `docs/roadmap.md` when it shipped.

What shipped (`docs/plans/s2-semantic-index.md`): granite-embedding-97m-multilingual-r2
in the app (fetched at build time at a pinned revision, checked by
SHA-256), and a utility process per open workspace, at low priority on half
the cores, that keeps every block's vector in `vectors.db` beside the index
and embeds what changed after each save. The model unloads after ten
minutes idle. Search by meaning answers through two IPC channels; the box
is S3's. Every block's document now builds in one pass (0.55 s at 100,000
blocks, from 1.8 s), with the home-placement ordering written once. The
app grew from 329 MB to 537 MB; `showoff.org`'s 2,429 blocks index in about
20 seconds.

#### S2 — The embedding package and its index (M)

`packages/embeddings` behind its interface, in a utility process; the
vector cache keyed by (model, text hash), incremental, usable while it
fills.

## Phase 1, S1 — semantic search: the evaluation and the packaging spike (✅ shipped 2026-09-30)

Moved from `docs/roadmap.md` when it shipped.

What shipped (`docs/plans/s1-semantic-evaluation.md`): `packages/embeddings`
(the `Embedder` interface and an implementation on `onnxruntime-node` with
the pure-JS tokenizer), the document builder
(`services/semantic-documents.ts`) and an on-demand evaluation
(`pnpm test:semantic`) over `showoff.org` and 38 queries. Searching by
meaning, granite-311m scored MRR 0.596, granite-97m 0.477, bekko-a8m 0.459,
e5-small 0.391, keyword search 0.23; every fused ranking scored below
meaning alone. The author picked bekko-a8m for its size and speed. A spike
ran a model in a utility process of the packaged app: 575 MB on disk with
bekko, against 329 MB before.

#### S1 — Evaluation and packaging spike (M)

The script and the query set; both models; hybrid against semantic-only;
FTS5 against Orama for keywords; `onnxruntime-node` unpacked from asar in a
packaged build. Decides the model and the keyword engine.

## Phase 1, P1 — the index outlives the launch (✅ shipped 2026-09-30)

Moved from `docs/roadmap.md` when it shipped, with its queue rationale:

- **P1 before semantic search.** S2's vectors need a store the launch
  leaves alone (S's notes), and P1 is the index that outlives the launch.
  Its goal is a 100,000-block workspace that opens in about a second, where
  it takes ten today.

What shipped (`docs/plans/p1-index-outlives-launch.md`): one index per
workspace in `workspaces/<key>/`, and a record of the text Aleph last wrote
to the file (V30). A launch that finds the file with that hash, from the
same build, opens the index with no load: 59 ms at 100,000 blocks, where a
relaunch took 22 s. What the last write left out (trashed blocks and what
hung under them, empty calendar days) is dropped through the load's passes
5 to 7, and field sources settle as a load would give them;
`kept-index.test.ts` holds the kept index equal to a rebuild. An outside
edit, a new build or File → Rebuild Index rebuilds into a fresh index, 11.5 s
at that size where emptying the full one took 21 s. An edit the file lacked
after a crash is written at the next launch. A workspace switch happens in
the window, with no relaunch.

#### P1 — The index outlives the launch (M–L)

Today `load.ts` empties the index and rebuilds it from the file at every
launch. Keep one index per workspace and, at launch, catch up on what the
file says that the index doesn't: nothing after Aleph's own save; an edit in
Emacs or a `git pull` otherwise. It takes in `TASKS.md`'s "one SQLite index
per workspace", lays the ground for live reload, and gives S2's vectors
their store.

## Phase 1, P3 — tag changes without a row per block (✅ shipped 2026-10-05)

Moved from `docs/roadmap.md` when it shipped, with its queue rationale:

- **P2 and P3 after the features**: saves that write what changed, and tag
  changes that write no row per block. Nothing in phase 1 waits on them,
  and phase 3's imports bring the workspaces that need them.

What shipped (`docs/plans/p3-tag-changes-without-a-row-per-block.md`), on
your three answers: a block's fields are derived from its tags as it is
read, Templates stay real copies written in bulk, and × on a tag field in
one block keeps its detach, now written to the file as the block's
`:HIDDEN:` line. A field's row is stored with its first value, under an id
computed from the block and the definition, so the id the renderer and the
undo steps hold stays valid. Binding a field, unbinding one and changing
Extends write nothing per block: under a millisecond at 25,000 blocks, where
they took 986 ms and 1.3 s. A Template row over 17,500 blocks takes 217 ms,
where it took 5.7 s; the profile found the cost the code didn't show, a
commit and a full-text entry per inserted row (FTS5 pays about 25 µs for a
row a trigger adds, well under one for a row added in bulk), so the
broadcast inserts in two statements with both indexes' triggers at rest and
indexes the new rows in one statement each (V35 gave `blocks_fts` the
pause). Deleting a tag with 7,500 carriers takes 671 ms, where it took
12.2 s and grew with their square: the Library's filing reads the link
index once. A load of 25,000 tagged blocks stores 7,500 field rows where it
stored 37,500, and takes 1.0 s. Found on the way: trashing the definition a
tag's task setting maps the checkbox onto leaves the setting naming options
that are gone, which the file settles only at the second save (filed in
`TASKS.md`).

#### P3 — Tag changes without a row per block (M)

A tagged block's empty field rows are stored (`block_properties`), so a
binding or an Extends change writes to every block the tag reaches.
Deriving a block's fields from its tags as it is read, and storing rows
only for values, makes those one write. It touches the properties table,
search's "is empty" and the Required prompt. With it: set-based SQL for the
per-block work that stays. (Statements prepared once shipped 2026-10-05,
ahead of P3: `db/statements.ts`.)

## Phase 1, P2 — saves write what changed (✅ shipped 2026-10-05)

Moved from `docs/roadmap.md` when it shipped, with its queue rationale:

- **P2 and P3 after the features**: saves that write what changed, and tag
  changes that write no row per block. Nothing in phase 1 waits on them,
  and phase 3's imports bring the workspaces that need them.

What shipped (`docs/plans/p2-saves-write-what-changed.md`): one `.org` file,
your answer to the stage's question. A save renders the headings that
changed: temporary triggers on the index record the ids each write touches,
the writer keeps the serializer's input and every placement's own lines for
the session, and the serializer's walk renders only what its cache lacks.
A one-row edit saves in 45 ms at 50,000 blocks (100,000 headings), where a
full render took 0.5–0.7 s; the rest is the walk, the write and the hash,
which still cover the whole file. Every save equals a full render, held by
`org-writer.test.ts` (a script through each write service and a random walk
of 2,000 steps), checked on every save in e2e, and once at quit and after
30 quiet seconds in the app. An edit made outside Aleph is never loaded or
written over without asking: at launch, at a save and at quit, with the
version not kept in a recovery file. Found on the way: trashing a block
inside its own subtree ran the main process out of memory (fixed the same
day, 7180932).

#### P2 — Saves write what changed (M–L)

The flusher serializes the whole index into the whole file. A writer that
rewrites the headings that changed, or a file split by subtree.

## Phase 1, T9 — tag-driven tasks (✅ shipped 2026-09-30)

Moved from `docs/roadmap.md` when it shipped, with its queue rationale:

- **T9 next**, the former Part 1's order. T9's prerequisites, task blocks
  (O8) and select values (Stage 3), both shipped on 2026-09-26, and T7's
  lineage says which blocks a task-making tag reaches.

What shipped (`docs/plans/t9-tag-driven-tasks.md`): a tag's `◦ Task`,
`◦ Checkbox sets`, `◦ Done` and `◦ Not done` rows, kept as `:TASK:` and three
link keys on the tag, `tag_tasks` in the index (V29). The nearest tag up the
lineage decides. The tag gives O8's box when it reaches a block and takes it
when no tag makes the block a task; in between it is the block's keyword, so
one block can lose it and keep the tag. A tick sets the mapped field (Fixed
options or Boolean) to Done, an untick to Not done, and the field ticks the
box back; after an edit outside Aleph the keyword wins.

#### T9 — Tag-driven tasks + status field mapping (M)

**Goal**: the tag half of the task feature, the part that belongs to the
schema layer.

- A tag can mark every node carrying it as a task, so `#task` turns a plain
  block into a checkbox block.
- The checkbox maps onto one or more values of one of the tag's fields, the
  way Tana does it: ticking the box sets `status = Done`, unticking restores
  the prior value.

**Type changes**: optional fields on the tag definition (`makesTask`,
`taskStatusProperty`, `taskDoneValue`); the `PrimitiveType` enum stays as
it is.

**Open for the planning pass**: what unticking restores when the field had
no prior value, and whether a tag-driven task can be un-tasked on a single
node without removing the tag. **Answered 2026-09-30**, with four more, in
[`plans/t9-tag-driven-tasks.md`](./plans/t9-tag-driven-tasks.md): an untick
always sets the tag's Not done value (the field's first option by default);
one block can lose its box and keep the tag; the nearest tag decides.

**From T7** (`plans/t7-tag-inheritance.md`): a task-making tag makes the
blocks of every tag below it tasks too, read through `tag_lineage`. The
planning pass settles which status field wins when two tags in one lineage
map the checkbox.

**Verification**: define `#task` with `status` options `Todo/Doing/Done`,
mark it task-making, tick a node's box and confirm `status` becomes `Done`
and the org file agrees; untick and confirm the prior value returns.

## Phase 1, T7 — tag inheritance (✅ shipped 2026-09-30)

Moved from `docs/roadmap.md` when it shipped, with its queue rationale:

- **T7 → T9**, the former Part 1's order, which opened with T8 (parked
  2026-09-29). Inheritance is polish once tag definitions are rich enough to
  deserve a hierarchy.

What shipped (`docs/plans/t7-tag-inheritance.md`): `:EXTENDS:` on the tag
block, several parents allowed, keyed by id in the index (V27, the first
migration in a file of its own). A child's blocks get its parents' fields and
templates and count as the parents' in a search's tag clause, "Tagged with
this", the Tags outline's count and the field picker. The nearest binding
decides a field's Required flag. The `◦ Extends` row sets the link, the
child's `Fields` lists the inherited fields first, and a parent's References
list its children under "Extended by". Every seeding site goes through one
reconcile, which also stopped a tag taken off a block dropping a field
another of its tags binds.

#### T7 — Tag inheritance (M)

**Goal**: `#engineering-task` extends `#task` and inherits its fields and
template.

**Schema**: the sketch this stage was filed with (a `tags` table with an
`extends` column) predates tags becoming blocks under the Schema anchor
(2026-09-23). The planning pass redoes it: `extends` is most likely a key on
the tag block, written in its drawer, with the index deriving the rest.

**Resolution rule**: the effective fields of `#X` are its own `Fields`
bindings plus those of the tag it extends, recursively. On a name collision
the child wins. Cycle detection required.

**UI**: a parent selector on the tag's page. The benefit is felt
downstream.

**Verification**: define `#task` with `priority` and `due-date`; define
`#engineering-task` extending `#task` and adding `repo`; apply
`#engineering-task`, and all three fields seed.

## Phase 1, T8 — the table view (parked 2026-09-29)

Moved from `docs/roadmap.md` when it was parked, with its queue rationale:

- **T8 → T7 → T9**, the former Part 1's order. The table view is the most
  visible and lands fastest. Inheritance is polish once tag definitions are
  rich enough to deserve a hierarchy. T9's prerequisites, task blocks (O8)
  and select values (Stage 3), both shipped on 2026-09-26.

#### T8 — Tag-scoped table view in search nodes (M)

**Goal**: results of `tag = #meeting` render as a table, columns =
properties, rows = blocks. Visually the biggest payoff in phase 1.

**Already there**: Search nodes separate query from rendering (CLAUDE.md
rule §7). The list renderer is the only one today.

**Needed**:
- A new renderer that, given a result set and a single inferred tag (from
  the filter), pulls the tag's effective property schema and renders
  columns.
- Cells reuse the value editors, so they are inline editable.
- Sort by column header, with the type-aware comparisons of Stage 1.
- Inline row add at the bottom: a new block, filed by the Library's own
  rules, with the tag applied and the required-fields prompt of Stage 6.

**Verification**: create a search node `tag = #task`, switch its view to
table, edit `priority` inline, sort by `due-date`.

## Phase 1, U3a — one-commit structural edits (✅ shipped 2026-09-29)

Moved from `docs/roadmap.md`'s queue rationale when it shipped:

- **U3a next.** One-commit structural edits fix visible glitches (a merge's
  doubled text, a split's vanishing tail, two live `layoutId`s for a frame),
  and they are the groundwork for row entrances and live drag.

What shipped (`docs/plans/u3a-one-commit-edits.md`): a bump of children
lists fetches them first, in one call, with the lists of rows new to the
screen, and every `useChildren` reads its rows in the render the
notification causes, so a structural edit and its undo land in one commit.
A merge hides its leaving row at the key, and opens the row that takes the
children; a split keeps its tail until the new row is on screen, and text
typed in that wait goes to the new row; undo writes its text in the frame
its lists land. The drop is one undo step and makes a local wrapper under a
clone; a refused merge shakes the row.

## Phase 1, U2 — the polish plan's quick wins (✅ shipped 2026-09-29)

Moved from `docs/roadmap.md`'s queue rationale when it shipped:

- **U2 first.** The quick wins left from U1: CSS and tokens, one PR, and
  every surface built after it inherits them. U1 recommends doing them now.
  Its two questions were answered on 2026-09-29.

What shipped (`docs/plans/ui-polish.md` §5, items 2–5): the motion language
and its tokens in `design-system.md` (Token layers, Motion), with springs for
row travel (`SPRING.row`, `SPRING.view`, `--motion-travel` and
`--ease-spring`); reduced motion that keeps fades at `quick` and stops
travel; every literal duration on a token, and the row-hover fades instant;
overlays that grow from their anchor and leave as an inert copy (D29); and
the task tick drawing in (D23). Measured in the packaged app: a row's spring
starts from rest at each new target, since motion's layout animations take no
velocity, so a held Cmd+Shift+↓ is smoother than the tween (largest change of
speed 3.4 px a frame against 9.9) but still slows at each hand-off.

## Phase 1, MD2 — annotating a PDF (✅ shipped 2026-10-15)

Moved from `docs/roadmap.md`'s queue rationale when it shipped:

- **MD1 before MD2**: the figure brings pdf.js in, and annotation is the
  step on top.

What shipped (`docs/plans/media-figures.md`, MD2): Aleph's own PDF viewer in
the lightbox's place, pdf.js's component viewer under Aleph's chrome (find,
zoom, thumbnails), replacing Chromium's; a selection pops one button that
clips the passage as a quote block (`:KIND: quote`, the passage in a
`#+begin_quote` block, its place as `:NOTER_PAGE:`) under the row holding
the PDF, in page order; the row carries `:NOTER_DOCUMENT:` so org-noter in
Emacs follows the clippings; the quote's page mark opens the viewer there.

## Phase 1, VZ2 — the continuous calendar (✅ shipped 2026-10-16)

Moved from `docs/roadmap.md`'s queue rationale when it shipped:

- **VZ1 before VZ2**: VZ2's design stands on VZ1's window: the days as one
  windowed list.

What shipped (`docs/plans/virtualization.md`, VZ2 as built): Settings ›
Calendar › Continuous scrolling, off by default, makes the Calendar's own
page every date in one list, newest first, opening on today's heading
under the sticky trail. Each day is its own row (the month page's),
dressed as a heading and open, with its fields, rows, a + row, its Walks
and its References; a date with no day shows its heading and a + row, and
writing there makes the day. The days are windowed through `RowWindow`,
the list grows into the past as it nears its end, and the day controls
(Previous day, Today, Next day, the picker) sit on the trail's line.

## Phase 1, LR1 — live reload (✅ shipped 2026-10-19)

Moved from `docs/roadmap.md`'s queue rationale when it shipped:

- **LR1 first** (added 2026-10-19, at the author's word): the backlog
  moves from `TASKS.md` into the workspace, where Claude reads and writes
  it from outside while Aleph runs, so live reload comes first, out of
  phase 2's list. Phase 2's capture filing (M2) builds on its watcher
  ([`plans/live-reload.md`](./plans/live-reload.md); the move,
  [`plans/backlog-in-aleph.md`](./plans/backlog-in-aleph.md)).

What shipped (`docs/plans/live-reload.md`, As built): a watch on the
workspace folder, and the file's size and time read every 5 s, notice an
edit made to the org file outside Aleph while it runs. With nothing
pending, the index is built again from the file in place, keeping its
placements' ids, and every window reads again what it shows, with no
reload, its caret and rows where they were. With an edit Aleph hasn't
saved, the two merge by heading first (`mergeOrg`, `packages/org`), a
heading changed on both sides keeping Aleph's text with the file's beside
it as a copy. A save and quit that find the file changed take the same
merge; a launch loads it with no question. History keeps every version,
an undo never reverts an edit made outside, and a toast (design-system
D103) says what came in. The alert and its recovery files went.

## Phase 1, RB1 — related blocks (✅ shipped 2026-10-19)

Moved from `docs/roadmap.md`'s queue rationale when it shipped:

- **Related blocks after the queue** (added 2026-10-16, at the author's
  word: "include this on the Phase 1 roadmap"). It stands on semantic
  search (S1–S4): the same model, vectors and search, so it waits for
  nothing else. Its Decide first questions were answered the same day
  (RB, below).

It shipped ahead of VZ3, whose attempt the same night stopped on a native
scroll jump for the author to see (`plans/virtualization.md`, VZ3, the
autopilot's attempt); RB1 stands on semantic search alone.

What shipped (`docs/plans/related-blocks.md`, As built): a Related group
at the foot of a hoisted page, under References, listing the ten blocks
nearest it in meaning that nothing ties to it, each a References entry
with Link, which copies the block's link. The worker ranks by the page's
stored vector plus a decayed mean per level of its rows' (`rankVector`),
computed per query; the main process leaves out the page's tree, its
siblings, its links and fields either way, the Trash, the anchors, the
calendar's headings, file-only and short rows, and folds a result into a
nearer one (`services/related.ts`). `pnpm related-eval` prints the dense
ranking beside tf-idf cosine and weighted Jaccard, for RB2's decision.

## Phase 1, TQ0 — the old trails go (✅ shipped 2026-10-19)

Moved from `docs/roadmap.md`'s TR section when it shipped:

**To be removed in TQ0** (2026-10-18, the author's word: "let's completely
remove the current implementation of Trails and start fresh"): walks
measured activity and surfaced routine paths. Everything TR1 to TR3 built
goes, but the log, which stays as the activity log that Recent reads. The
new trail is TQ, below.

What shipped (`docs/plans/trail-queries.md`, TQ0): the trail node and its
walking (the bar, Cmd+Opt+↑/↓, the junction chip, the bullet, the Kind
clause's "a trail", Turn into trail), the trail tag (`:TRAILS: on`,
`tag_trails`, dropped by index migration v9, Settings › Trails), and TR3
(walks, Came by, the day's Walks, Keep and Discard, the rules, `pnpm walks`)
are gone. The walk log is the activity log: `activity.db`, its events in
`activity_events` (log migration v04, which drops `kept_walks` and
`discarded_walks`), its switch Settings › Storage › Record activity
(`recordActivity`). The author's five old trails, their stop lines and the
`trail` tag left `showoff.org` through `pnpm backlog apply`'s `trash` op,
and their `walks.db` moved to `activity.db` by a one-off, with no app code
for the old name.

## Phase 1, TQ1 — explicit paths and Connect… (✅ shipped 2026-10-19)

Moved from `docs/roadmap.md`'s TQ section when it shipped:

| TQ1 | Explicit paths: the edge reader, the search, hubs and costs, Connect… and the answer page | L | Planned |

What shipped (`docs/plans/trail-queries.md`, TQ1 as built): Connect… on
every block's menu but an anchor's, which reaches the title's menu and the
palette, opens the block picker for Y; the answer is a view of its own,
"X → Y", up to five paths of at most six hops, each a group of its stops,
every stop its row through `ListedBlockEntry` with the hop into it read
before its text (a `lead` decoration on the row). The main process reads
the graph from the index per question (`services/trail-graph.ts`) and
searches it (`services/trail-search.ts`), measured on the author's
workspace at 18 to 21 ms for the read and 20 to 84 ms for a question, so
no derived table and no worker. Two answers of the author's settled before
code: the hop reads before the stop's text, and a shared tag pays its size
as a hub stop does.

## Phase 1, TQ2 — meaning hops (✅ shipped 2026-10-20)

Moved from `docs/roadmap.md`'s TQ section when it shipped:

| TQ2 | Meaning hops from RB1's vectors, and the evaluation script | M | After RB1 |

What shipped (`docs/plans/trail-queries.md`, TQ2 as built): per question,
the 300 blocks nearest X and the 300 nearest Y through explicit hops, each
ranked by RB1's rank vector and scored against the other side by the
semantic worker (`similarity`); a meaning hop joins two blocks at 0.88 or
above that nothing ties yet, each among the other's three best, read
"close in meaning" with its score, at 1.5 + 10 × (1 − cos). The answer
page counts a path's meaning hops in its label and draws one's words on a
dashed underline; with no explicit path it says so above the one path by
meaning. `pnpm trail-eval` asks a list of pairs the author names four
ways. Two answers of the author's settled before code: meaning hops join
X's side to Y's side, per question with no table (a workspace-wide top-k
measured 7.6 s to build on 4,719 vectors), and the author names the pairs.

## Phase 1, TQ3 — the trail node and Keep (✅ shipped 2026-10-20)

Moved from `docs/roadmap.md`'s TQ section when it shipped:

| TQ3 | The trail node, its file shape, Keep, Answer again and Dismiss | M | Planned |

What shipped (`docs/plans/trail-queries.md`, TQ3 and its As built): Keep
on a result of Connect… makes a trail last on today's day, "X → Y",
`:KIND: trail` with the question in its drawer (`:FROM:`, `:TO:`, indexed
in `block_trails`, migration v10) and a row per stop reading its hop, all
through the paste of rows, one undo step. The answer page stays, the
result reading Kept; Dismiss on a hop's row asks again without the hops
between its stops; a trail's page asks again under its rows, and Keep there
replaces the path in one undo step. The ends follow renames as mentions do.
A kept trail and its rows are left out of the graph, found by the e2e spec.
Four answers of the author's settled before code, each the recommendation:
the drawer keys following renames, the page staying after Keep, where Keep
and Dismiss sit, and a dismissal lasting the page's session.

## Phase 1, TQ4 — Y found by meaning (✅ shipped 2026-10-20)

Moved from `docs/roadmap.md`'s TQ section when it shipped:

| TQ4 | Y as a concept, and the blocks bridging X and Y | M | Planned in detail after TQ3 |

What shipped (`docs/plans/trail-queries.md`, TQ4): Connect…'s picker reads
Cmd+F's one list, so a phrase finds the block it means though no heading
reads it, and Y stays one block. Measured first on copies of the author's
index and vectors: a phrase's nearest blocks by meaning score within 0.015
of a stray one, and a search run to several ends at once stops at the
best-connected stray; the blocks between X and Y read as a bridge about two
times in eight, the rest hubs or blocks of the ends' own kind. Two answers
of the author's settled before code, each the recommendation: Y found as
Cmd+F finds a block, and the blocks between parked, brought back by RB2's
lexical signal or a stronger model. TQ4 ends TQ.

## Phase 1, TQ5 — the answer in a helper pane, as the trail's rows (✅ shipped 2026-10-20)

Moved from `docs/roadmap.md`'s TQ section when it shipped:

| TQ5 | The answer in a helper pane, a new primitive, its paths as the rows Keep writes (added 2026-10-20 at the author's word, after using Connect…) | M | Planned |

What shipped (`docs/plans/trail-queries.md`, TQ5 and its As built):
Connect… opens in the helper pane, a new primitive for tools (design
system D106), in the side pane's place and over it, with no Back, Forward
or tab; the answer page, its tab and its place in history went with the
`connect` view. Each path shows as the rows Keep writes, from one builder
in the main process, drawn by `OutlineItem` from blocks not written yet,
read-only, so Keep changes only its button; the row primitive's `lead`
decoration went. A link opens its node in the main view and the pane
stays. Three answers of the author's settled before code, each the
recommendation: a helper pane, the tool on top of the side pane, and the
rows as kept. TQ5 ends TQ.

## Phase 2, V2 — the self-contained workspace (✅ shipped 2026-10-20)

Moved from `docs/roadmap.md`'s phase 2 when it shipped:

Decided 2026-10-14 (author): the workspace folder holds everything the
user made or chose, so moving it, syncing it or zipping it loses nothing.
It extends V1's boundary (`docs/plans/workspace-vault.md`), which kept the
trash list, graph positions and image widths machine-local and called the
folder "restorable almost whole".

- **In the folder**, in a hidden `.aleph/` beside the org file, as files
  written whole: Settings (the colours, text and Calendar settings the
  renderer keeps in localStorage today, spellcheck, and the shortcuts and
  the preview answers in `app-preferences.json`; the theme, the global
  keys and Record activity stay this Mac's, the author's answers of
  2026-10-16 and 18), the trash, graph positions and image widths. The
  activity log stays in app data (2026-10-20): a moved folder starts it
  empty.
- **History as one bundle file.** The working repo stays in app data, and
  Aleph rewrites `.aleph/history.bundle`, every version in one file, at
  quit and every half hour. An open whose app data has no history (a new
  Mac, a moved folder) rebuilds the repo from the bundle. A git repo in
  the synced folder stays banned (CLAUDE.md): iCloud syncs its many small
  files one at a time and can evict them to free space. The bundle
  replaces History's adoption of a moved folder by its file's content
  (`docs/plans/history.md`, Survival), which goes.
- **Settings belong to the workspace.** A new workspace starts with the
  open one's settings, then keeps its own.
- **In app data still**: what rebuilds (the index, under a second on
  `showoff.org`; the vectors, about 20 s) and what belongs to the machine
  (recents, window state, recovery files, the lock).
- **Today's state moves by a one-off script**, dry-run on a copy first:
  `showoff`'s settings, History and the SQLite-only conveniences, under
  the standing rule against product code for dev-stage state. How the
  friend's build moves is the plan's question.
- CLAUDE.md's "only local conveniences (the trash list, graph positions)
  live in SQLite alone" changes in V2's commit, with spec §3.2 and §4.2.

What shipped (`docs/plans/v2-self-contained-workspace.md`, and its As
built): `.aleph/settings.json` holds the workspace's settings, read
synchronously as a window boots, the theme, the global keys and Record
activity staying this Mac's; the trash list, graph positions and image
widths keep the index as their working copy, with a copy of each in
`.aleph/`, reconciled at every open by a record of each file's hash; and
`.aleph/history.bundle` carries every version, rebuilt into a repo by an
open that has none, a diverged line kept as `refs/kept/<commit>`. Two
answers of the author's settled before code: today's settings moved by a
one-off script, the friend picking theirs again, and the activity log
staying in app data. Built by three agents at once, one per area.

## Phase 2, M2 — the desktop half (✅ shipped 2026-10-21)

Moved from `docs/roadmap.md`'s phase 2 when it shipped:

3. **M2 — The desktop half** (S–M). The snapshot writer, 10 s after the
   last save and at most a minute behind (the author's answer of
   2026-10-20), every search node's results in it; the service that files
   captures under their day, with no-data-loss tests, on LR1's watcher.
   Buildable and testable before the phone exists, and built ahead of M1's
   phone half at the author's word (2026-10-20), M1's desktop measurement
   in it ([`plans/m2-snapshot-and-captures.md`](./plans/m2-snapshot-and-captures.md)).

What shipped (`docs/plans/m2-snapshot-and-captures.md`, and its As
built): `.aleph/snapshot.json`, the graph as the phone reads it, its shape
in `packages/shared` the contract between the two apps: every live node
with its title, its text as runs the desktop has already read, its rows as
the desktop lists them, its tags, fields, note and task state, and every
search node's results, equal to the snapshot a fresh load of the file
builds. It is written 10 s after the last save, at most a minute after the
first save it hasn't taken, and at quit. On showoff it is 2.78 MB, built
and written in about 65 ms, its 61 searches about half a second spread
over the event loop. A capture is `captures/<id>.json`, filed at the end
of its day with its id and time, the day made in date order if needed, and
its file deleted once the org file holds it; each filing is a version of
its own in History, by the phone. The text reader moved to
`packages/shared` (`row-text.ts`). Two answers of the author's settled
before code: the snapshot's cadence, and every search node's results in
it. Built by two agents at once, the snapshot and the filer.

## Phase 2, M1, M3 and M4 — the phone half (✅ shipped 2026-10-21)

Moved from `docs/roadmap.md`'s phase 2 when they shipped:

2. **M1 — Spike** (S). The snapshot of `showoff.org` read on the phone
   from iCloud Drive (its size and the time to write it measured in M2:
   2.78 MB, built and written in about 65 ms), whether its temporary file
   uploads too, and a capture file written on the phone reaching the Mac.
   Needs Xcode and the Developer Program. Planned 2026-10-21
   ([`plans/m1-spike.md`](./plans/m1-spike.md)): a copy of showoff in
   iCloud Drive, the folder picked in Files, and its code the start of
   `packages/mobile`.
4. **M3 — Read** (M–L). The SwiftUI app over the snapshot: Home, Calendar,
   Library, a node's outline, links, tags, fields and notes, read-only.
   The row checklist.
5. **M4 — Capture, phone half** (S). The capture sheet, and today's day
   with its pending captures.

What shipped, in one session at the author's word (read and capture in
five hours): `packages/mobile`, a SwiftUI app over the workspace folder
picked in Files. M1 measured on an iPhone 15 Pro: `.aleph/` reaches the
phone, an `NSFilePresenter` on it is the change notice (a metadata query
finds nothing for a picked folder), the snapshot decodes in about 70 ms,
its temporary file never uploads, and a capture's round trip took 25 s
(`plans/m1-spike.md`, Measured). M3 opens on Today over a list that
mirrors the desktop's sidebar; a node's page shows its title with its
tags, note, fields, its rows (opened in place from the bullet, the
desktop's disc on a closed row), and the nodes linking to it; links open
their node; the rows were checked against the desktop's by screenshots
taken from the Mac (`plans/m3-read.md`). M4's sheet takes one row, its
`#words` as tags, a note and a box, and each day shows its captures until
a snapshot holds them (`plans/m4-capture.md`). The contract is held by two
fixtures in `packages/shared/fixtures/`. The deferred measurements (ten
writes, cellular, airplane mode, eviction) wait in Diagnostics. showoff
moved into `iCloud Drive/showoff` the same evening, which ended V2.

## Phase 1, P4 — the instant row move (✅ shipped 2026-10-26)

Moved from `docs/roadmap.md`'s queue rationale when it shipped:

- **P4 between EA7 and EA8** (added 2026-10-26): the instant row move, at
  the author's answers of 2026-10-25 and 26 (backlog 90279f8a,
  [`plans/p4-instant-row-move.md`](./plans/p4-instant-row-move.md)). EA6's
  probe found Tab, Enter and a paste painting only after one to four round
  trips, 12 to 81 ms; the author's rule of 2026-10-24 has a row's gesture
  answer at once. Every row gesture paints at its key from the lists the
  window holds, and the main process's answer confirms it.

What shipped (`docs/plans/p4-instant-row-move.md`, As built and Measured):
every row gesture computes its edit from the lists the window shows (the
rules in `@aleph/shared`'s `outline-edits.ts`), lands it in the key's own
commit, and sends one `apply_outline_edit` call, which the main process
runs in one transaction through the services that make each write and
refuses whole when the window's rows were stale; a refused edit travels
back with the bell. Tab, Shift+Tab, Enter, Shift+Enter, a paste of lines,
Backspace and Delete, Cmd+Shift+↑/↓, the tick, a selection's Tab and
Shift+Tab, a drop, a paste of whole rows, Duplicate, and undo and redo of
each. What the window hasn't read is read ahead when the caret settles: a
closed row's rows, an emptied wrapper's node, a move into a list a view
orders. A case a rule can't make exactly keeps the main process's way.
Measured at four sizes (the plan's Measured): each gesture makes one call
and paints before its answer; the time from the key to its first commit is
6 to 14 ms at 6k for Tab, Enter and a merge (3 for the tick), flat to 50k,
and 14 to 52 ms at 100k, where the probe's day page renders more rows (the
other years' same day) on every travel. EA6's probe had those commits 12
to 81 ms after its counters' reset, after one to four round trips.

## Phase 1, P5 — search nodes kept by change (✅ shipped 2026-10-26)

Moved from `docs/roadmap.md`'s queue rationale when it shipped:

- **P5 between EA9 and EA10** (added 2026-10-26, at the author's word):
  the search nodes a pause still runs whole, by meaning and past a block,
  kept by change, and each write's re-tests made to cost what they test
  ([`plans/p5-every-search-node-kept.md`](../plans/p5-every-search-node-kept.md)).
  Measured first: Descendant's cost grows with the rows under its page at
  every pause, a node by meaning runs on the main process, and a typed
  word's re-tests grow with the Calendar, 101 ms at 100k (E17). The clock's
  run read every block, fixed in its first commit, and stays at pauses at
  the author's word. It finishes what EA8 and EA9 built while they are
  fresh, before EA10 turns to the view layer.

What shipped (`docs/plans/p5-every-search-node-kept.md`, As built and
Measured): a time clause's window read by its index; a kept query's
re-test reads its rows alone, the Calendar left out by each row's own
places and a tag's lineage read once as its query compiles (E17); the
relations past a block and the queries by meaning kept by change, run
whole when a write changes what they read of their block, or a pass the
pool of their text. A typed word's re-tests take 5.4 ms at 100k, and a
pause runs only the clock's queries whole.

## Phase 1, S5 — one search (✅ shipped 2026-10-27)

Moved from `docs/roadmap.md`'s queue rationale when it shipped:

- **S5 between EA10 and EA11** (added 2026-10-27, at the author's word):
  one full-text index and one way of matching, wherever a search is typed
  ([S5](../roadmap.md#s--semantic-search)), so search behaves the same everywhere and
  each write keeps one index. Three indexes had grown, each kept on every
  write, with four ways of matching: on 2026-10-27, "pedido da marta"
  found nothing in Move to…, and Cmd+F and a search node's "contains"
  found it. A quick fix for the pickers shipped first, the same day; S5
  replaces it.

And from its stage list, under semantic search:

5. **S5 — One search** (M–L, added 2026-10-27, at the author's word). One
   full-text index, which replaces the three kept today (`blocks_fts`,
   `notes_fts`, `search_fts`), over each block's text as it shows (a link
   by its label, its address left out) and its note. One way of matching,
   which every place a search is typed calls, each keeping its scope: the
   pickers and unlinked mentions read the text; Cmd+F and search nodes read
   the note too; Cmd+F alone adds meaning (the pickers stay keyword only,
   2026-09-30). The phone's search (M6) takes the same rule. Decide first,
   with the four sizes measured: the index's kind (trigrams, words, or
   words with a dictionary of them for a typo); whether a picker finds a
   row by its note; whether the pickers forgive a typo. Its first case is
   the Move to… bug of 2026-10-27 (Search), whose quick fix it replaces.
   Planned and measured in
   [`plans/s5-one-search.md`](../plans/s5-one-search.md); **your answers,
   2026-10-27**, each as recommended: one index of words with their
   dictionary, which finds typos and words inside words when a list has
   room; the pickers read the text and other names; a picker lists rows
   found by a typo under a label, and Enter alone never picks one.

What shipped (`docs/plans/s5-one-search.md`, As built and Measured): one
full-text index, `search_words` (v18; the three old ones dropped in v19),
each row's words as the search rule cuts them, in three columns (text as it
shows, other names, note), with entries for one- and two-letter beginnings,
24 MB at 100k where the three took 68 MB. The rule, in `@aleph/shared`'s
`search-words.ts`: each typed word starts a word of the row, or is one of
its forms (a plural, a singular, a 1990 respelling, S1's fold built at
last), in any order, accents and case aside; named exactly, named from it,
the words in order, then the rest; with room, a typo's neighbours from the
index's dictionary and the words holding a typed one. Every place a search
is typed calls it: Cmd+F, Connect…, the pickers, a field's suggestions,
the tag pickers, a search node's "contains" and "contains exactly",
unlinked mentions, and the lists held in memory (field names, choices, a
clause's values, the palette, the Graph). A picker lists what a typo may
have meant under "Close to what you typed", and Enter alone never picks it.
A short search reads the newest rows it lists (E19): a picker's "p" 10.5 ms
at 100k, 203 ms before; Cmd+F's "de" 29 ms, 111 ms before.

## Phase 1, FX1 — the formula language (✅ shipped 2026-12-01)

From the roadmap's FX table:

| FX1 | The language: a parser and an evaluator in `@aleph/shared`, the essentials' sixteen functions, the operators, the errors, numbers read by a decimal mark; held by tests against LibreOffice headless. No UI, no file, no index ([`plans/fx1-the-formula-language.md`](../plans/fx1-the-formula-language.md), planned 2026-12-01) | M |

What shipped (`docs/plans/fx1-the-formula-language.md`, As built): the
types in `src/types/formula.ts`, and `src/formula/`: the lexer and parser
(spreadsheet syntax, Org links, field reads, `Name =formula`), the
evaluator over a `FormulaWorld` with the read set FX2 recalculates by, the
sixteen functions with their signatures, the strict number reader, and the
canonical and shown text. The oracle: 213 formulas computed by LibreOffice
24.2 headless (`pnpm oracle` in `packages/shared`, run in the cloud) and
held in `oracle.json`; the evaluator agrees with every one but the twelve
where Aleph differs on purpose, each a date that LibreOffice shows as a
serial number. Building it found that LibreOffice reads a boolean as 1 or 0
wherever it compares, counts, matches or joins one (`TRUE>1` is FALSE,
`TRUE&""` is "1", a TRUE row counts in `SUM`), and the evaluator does too,
by the author's rule that LibreOffice's default decides. Nothing in the app
reaches it until FX2.

## Phase 1, EA15 — the budgets, and a run at a million blocks (✅ shipped 2026-12-04)

From the roadmap's queue, where these two paragraphs sat while EA15 built
(the stage's plan is [`plans/ea15-the-budgets.md`](../plans/ea15-the-budgets.md), its numbers
are in the roadmap's EA section and [`efficiency-audit.md`](../efficiency-audit.md)):

**EA15 never pauses** (the author's word, 2026-11-21: "at least one worker on
it at all times, and anything that might interfere waits"). Its next part is
planned while the current one builds. Work that changes what its parts change
(the writer and saves, loads and reloads, the trash file's format, migrations
and `LOAD_VERSION`, the document between devices) waits until EA15b's parts
are done; other work runs beside it, in its own worktree. While an EA15 worker
measures, it holds a lock file, and every other worker's builds and test runs
wait for it to go.

**Paused after part 4b, for the properties refactor** (the author's word,
2026-11-24, which sets the rule above aside for this stretch). EA15b part 4b's
last two runs (steps 7b and 8) finish first, since its plan reads the reload
the refactor rewrites (both done 2026-11-25, `plans/ea15-the-budgets.md`,
"Part 4b, built"). Then the refactor: one type for writing in a field
(`plans/one-field-type-for-writing.md`), then fields written as rows in the
file, the drawer kept for Aleph's own data (backlog, Org file & data
integrity), then its index stage, a field's values read as places in the
index (the author's answer, 2026-11-24, evening; built 2026-11-26,
`plans/values-as-places.md`). Then EA15's remaining parts
(4c, 6, 7) and EA15c's budgets, measured on the new format. Reason: EA15
speeds up how the files are read and written, and the refactor rewrites how
every field value is; budgets measured before it would be measured again
after. The index stage goes before them for the same reason: it changes what
every list, count and the Graph read for a value, and either order reaches
collaboration on the same day.

## Phase 1, CH0 to CH2 — the baseline, the gates and the tools (✅ shipped 2026-12-08)

The stage's plan is [`plans/code-health.md`](../plans/code-health.md), with its CH2
part in [`plans/ch2-readmes-and-repo-map.md`](../plans/ch2-readmes-and-repo-map.md).
Its numbers are in [`code-health-audit.md`](../code-health-audit.md) and
[`quality/gates.md`](../quality/gates.md).

**CH0** measured the code twelve ways into the ledger and its baseline
(`pnpm quality:baseline`), with the security findings filed as items of their
own. **CH1** put in the gates that pass or fail with no one judging: ESLint 10
with typescript-eslint strict-type-checked, knip, dependency-cruiser, jscpd, the
ratchet, lefthook and the Claude Code hooks. **CH2** put in the tools for the next
session: `pnpm find-similar` (2026-12-02), `pnpm repo-map` and `docs/repo-map.md`,
a three-line README in each of 44 code folders held by `pnpm check:readmes`, the
ratchet's scoreboard at session start, and a reminder when a session creates a
file in `lib/`, `utils/` or `services/`. Codebase-Memory's command line is named
in CLAUDE.md for the questions the map can't answer (who calls this). The version
rises to 0.1.68.

## Phase 1, CH3 — the burn-down (✅ shipped 2026-12-09)

The stage's plan is [`plans/code-health.md`](../plans/code-health.md), CH3, with the
duplicate merges in [`plans/merge-duplicates.md`](../plans/merge-duplicates.md). It
ended at the user's answer of 2026-12-08: steps 1 to 4.

**Step 1** took the type-aware rules' correctness findings to zero
(`no-floating-promises`, `no-misused-promises`). **Step 2** took dead code to zero in
every kind knip reports. **Step 3** merged the duplicated helpers: jscpd fell from 36
clones to 6, and the six left are construction lists and prop lists that a helper would
only hide (`document.ts`, `session/copies.ts`, OutlineItem's two row-shell prop lists,
the clause row and the lightbox), held by the jscpd baseline. **Step 4** split the six
files over 2,000 lines (OutlineItem, `workspace-session.ts`, Outliner, `blocks.ts`,
GraphView, `placements.ts`) and `reload.ts` with its test; no source file is over 2,000
lines, and `docs/engine.md` names each area's new files. What stays frozen falls as the
code is worked, and the ratchet holds each number. The version rises to 0.1.69.

## Phase 1, CH4 — the test audit (✅ shipped 2026-12-09)

The stage's plan is [`plans/test-audit.md`](../plans/test-audit.md), its ledger
[`test-audit.md`](../test-audit.md) (backlog #77). Twelve steps: the walk check, the
instruments, org, shared, the main process, the renderer, the end-to-end specs, the join,
and the user's answers to three questions; then the fixes. Of 211 findings, 4 tests were
deleted, 103 of 127 to-fix rows were fixed (8 more in part), and the gaps the audit named
before the cleanup were filled, each fix proved by switching its rule off and seeing it
fail. Mutation testing ran on the org and shared rules, and the desktop's rules were
switched off in a copy and seen to fail (36 switch-offs: 31 caught, 3 passed through, 2
equivalent). What stays open has an issue that owns it: the gates session (the
`valid-expect` counts), #108 and #55 (the devices walk), #175 (the budgets' next `--set`
run), #1325 and #1326 (the e2e clock and keep-page), and the items section 14 files. The
version rises to 0.1.70.

## Phase 1, FX2 — formula rows (✅ shipped 2026-12-09)

From the roadmap's FX table:

| FX2 | Formula rows: `=` alone on an empty row, `:KIND: formula`, the formula bullet, the name and value at rest and the formula while editing, links (made with the @ menu) and `THIS`, `CHILDREN`, `ABOVE`, recalculation by change set, errors in place, the decimal mark and separator in Settings, the phone showing the values the Mac works out (revised 2026-12-02) | L |

What shipped (`docs/plans/fx2-formula-rows.md`, As built; the engine's description is `docs/engine.md`,
Formulas; the spec's is §6.8). `=` typed alone on an empty plain row makes the row a formula at the key, as one
undo step, and its bullet becomes an `=` mark. A formula is a node of kind `formula` whose drawer says
`:KIND: formula` and whose text is kept in one stored form (names in capitals, `;` between a function's values,
numbers with a point, and an Org escape that lets Emacs read the heading as text), whatever the Settings say.
The file never holds a result. At rest the row shows its name and its value (grouped thousands, the workspace's
decimal mark); while the caret is in it, the formula, a faint `→ value` and each link's faint value; an error
shows its token and a few words in place of the value. A node's label goes through `labelOf`, so a link to
`Rent =800` reads `Rent`. A keeper in the main process (`FormulaKeeper`) holds every formula's value and works
it out again at each change set, from the rows it read, in 24 bytes a row and 23 MB at a million rows read,
with no statement for a write that names nothing a formula reads; cycles show `#REF!` on each formula in
them. Settings › Workspace › Numbers holds the decimal mark and the mark between a function's values, from the
Mac's region at the first open. The phone draws each formula row with the value the Mac works out, carried in
the snapshot. `read_node` gives a formula's value and search's Kind choice gains "a formula". Six gestures joined
the efficiency catalogue with budgets, and no ceiling rose. What is left for later is in the plan's "Left for
later". The version rises to 0.1.71.

## Phase 1, FX3 — picking and pointing (✅ shipped 2026-12-10)

From the roadmap's FX table:

| FX3 | Picking and pointing: a word in a formula opens a picker filtered by the slot under the caret, candidates that don't fit hidden, each shown with its value; the function's signature above the caret; a click on a row links it | M |

What shipped (`docs/plans/fx3-picking-and-pointing.md`, As built; the engine's description is `docs/engine.md`,
Formulas, Picking and pointing; the spec's is §6.8). Typing a word in a formula (`=SU`, `=1+Gro`) opens a list
under it of the functions, the words and the nodes that fit the place under the caret, the rest hidden; each
node shows the value it would bring, a list its count and, once highlighted, its sum. ↑ and ↓ move, Enter or Tab
puts the choice in, Esc closes the list and keeps the word; `@` in a formula opens the same list for nodes
alone. While the caret is inside a function's parentheses a label above the line shows its signature with the
argument under the caret in bold. While the caret is at a place that takes a value, a click on another row, a
link in its text or a page's title links that node and keeps the caret in the formula; a bullet folds as ever.
One rule (`@aleph/shared`'s `fit.ts`) decides what fits for the list and the click, and `formulaSlotAt` finds
the place under the caret in text that doesn't yet parse. Three channels serve the window (`formula_candidates`,
`formula_fits`, `formula_preview`); the search reads the rarer side in a formula's place, and a list's sum is
worked out for the highlighted row alone and keeps nothing. A word typed at 60 ms a key makes no call, the row
doesn't draw again as the list changes, and FX2's six formula gestures stayed inside their ceilings after two
cuts to the renders the picker's arrival had raised. Three gestures joined the efficiency catalogue with
budgets. At a million blocks a word half the blocks hold, in a number place, takes 33 ms against a target of 25,
the near rows' read of the dictionary every search shares (macedotavares/aleph-backlog#1504). What is left for
later is in the plan's "Left for later". The version rises to 0.1.72.

## Phase 1, FX4 — formulas in properties (✅ shipped 2026-12-11)

From the roadmap's FX table:

| FX4 | Formulas in fields: a value that is a formula, a field set by a formula for every block with it, `[@Field]` and `list[Field]` | L |

**Decide first** (FX4): a field set by a formula on its definition, for every tag that binds it, or on one
tag's binding, as a calculated column belongs to one Table. Answered in the plan (2.1): on the definition, for
every tag that binds it, since a property is one thing shared by every tag that binds it; a per-binding formula
can come later through one function (`columnFor`).

What shipped (`docs/plans/fx4-formulas-in-fields.md`, As built; the engine's description is `docs/engine.md`,
Formulas, Formulas in properties; the spec's is §6.8, Properties). On a property, Set by · Formula, on every
type, puts a formula row under the setting; its formula, such as Total `=[@Price]*[@Qty]`, works out the value
for every node that has the property, shown read only in the node's Properties and never written to the node;
Set by turned back keeps the formula, hidden. `=` typed in an empty value of a Free or Number property makes
that value a formula. `[@Price]` reads THIS node's property and `list[Total]` a property across a list's rows,
a tag's nodes among them (`=SUM([[#invoice]][Total])`); a property is linked by its definition, so a rename
keeps the formula. The file writes `:SET_BY: formula` and the formula as the definition's first formula row,
and a formula value keeps its kind through a load (`LOAD_VERSION` 38). Inside a property's brackets the picker
lists the properties with their values, and tags join it where a list is taken. Show on a list, `read_node`
and the phone's snapshot show the values worked out; `set_property` and `clear_property` refuse them. The
keeper holds a value as a cell of about 440 bytes and a property across a list as a column of 9 or 17 bytes a
row, read at once by the aggregates: every line of the plan's 2.20 is met at 100,000 and 1,000,000 blocks, the
heap at 61 bytes a row against 68, after three runs of step 7 that rebuilt the cells, the columns and the
lists. The tags' lineage became tables kept by triggers on the way (macedotavares/aleph-backlog#1526, migration
v52), since every reader of the views paid for every live tag. Six gestures joined the efficiency catalogue
with budgets, and no ceiling rose. What is left for later is in the plan's "Left for later". The version rises
to 0.1.73.

## Phase 1, FX5 — formulas in a sentence (✅ shipped 2026-12-11)

From the roadmap's FX table:

| FX5 | Formulas inside a sentence, `{=…}`, showing their value | M |

FX5 was the last stage of FX, so the queue's rationale for FX's place moved with it:

- **FX after EA15, FX1 beside it, ahead of N1 to N3** (added 2026-12-01,
  at the author's word): formulas are local, single-player work, wanted
  before the server, sharing and collaboration. FX1 is pure and touches
  nothing EA15 changes; FX2 to FX5 write to the file, the index and the
  document between devices, which wait for EA15. Phase 4's shared node
  then meets formulas already built, and its planning pass answers what a
  formula reading outside a shared node shows.

What shipped (`docs/plans/fx5-formulas-in-a-sentence.md`, As built; the engine's description is `docs/engine.md`,
Formulas, Formulas in a sentence; the spec's is §6.8, In a sentence). A row's text can hold `{=…}`: "we have
{=[[Left]]} left" reads "we have 1 240 left" at rest, the value in the row's ink over a faint dotted line, and
shows its formula under the caret, with FX3's picker, signature and pointing and a live `→ value`. `=` typed
after `{` makes one; the arrows, Backspace and Delete open and close it beside the caret; a copy gives other apps
the value and Aleph the formula; a page's title takes one too. The file holds the formula in FX2's stored form
and no result, with a zero-width space wherever Org would read a marker as markup, so plain Emacs reads each
heading as text and followable links, measured on Emacs 31.1 and held against uniorg (`LOAD_VERSION` 39). A
label, a crumb, the Graph and search read the formula's text; search never finds a value (the taken default of
2026-12-11). The keeper holds a cell for each formula a reader asks for, keyed by its row and a hash of its body,
under 600 bytes a cell; values reach a window with its list, by a change set's key, or by a read as a chip
closes. `read_node` lists each formula with its value, and the phone draws each as its value, carried in the
snapshot's text runs, which the snapshot reads in 8 ms slices. Every line of the plan's 2.14 is met at 100,000
and 1,000,000 blocks. Five gestures joined the efficiency catalogue with budgets, and no ceiling rose. With FX5,
FX is complete (macedotavares/aleph-backlog#25). What is left for later is in the plan's "Left for later". The
version rises to 0.1.74.
