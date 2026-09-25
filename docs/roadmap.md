# Aleph Roadmap

This document is the durable, forward-looking work plan for Aleph. It
complements `SPEC.md` (which is the *what*) by laying out *what's next*
and *in what order*. Update it as work lands.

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

**Seven workstreams live here.** Six are runnable in parallel; the
seventh (the port) gates one of them.

0. **Electron port** — Part 0 below. Replaces the Tauri shell and its
   11,290-line Rust backend with an Electron main process in
   TypeScript. Two phases: **Part A** ports to parity against a frozen
   UI, **Part B** is the visual overhaul. In progress; A0 shipped
   2026-09-11. See [`plans/electron-port.md`](./plans/electron-port.md).
1. **Tag & Property Layer** — most leveraged surface. Active. Stage 1
   shipped 2026-05-07.
2. **Publishing & MVP** — single largest remaining body of work to
   reach the spec's MVP scope (§1.5 in `SPEC.md`). Not yet started.
3. **View-layer consolidation** — see
   [`architecture-audit.md`](./architecture-audit.md). Cross-cutting
   debt at the *behavior* layer: parallel renderers, decoration
   drift, formatting inconsistency. R0 + R1 shipped 2026-05-08.

   **The standing invariant, and how it is held.** The same block shows
   the same affordances on every surface that renders it. This has been
   broken five separate times and found five times by screenshot, never
   by a test: `TagsSection`, `TagView`, the hoisted title, the value
   cell's context menu, and a tagged block's properties pane (which
   rendered a definition's `Options` container while hiding its settings
   rows). Two mechanisms now hold it:
   - `packages/desktop/e2e/row-consistency.spec.ts` drives the packaged
     app and asserts a property definition offers the same settings under
     the Properties anchor, hoisted, in a block's properties pane, and
     inside a tag's `Fields` container.
   - `listingRow({ editors })` takes the decision as a REQUIRED argument,
     so the compiler asks at every call site. A test only covers the
     surfaces someone remembered; this reaches the one nobody thought of,
     which is always the one that breaks.

   When adding a surface that renders blocks, add its case to that spec.
   That is the cheapest place to keep this promise.
4. **Surface consolidation** — one definition of a floating panel.
   Ten rules across three stylesheets each painted their own background,
   border and shadow, in three token names resolving to the same two
   colours. That is why a popover shipped with no background at all and
   why the date picker rendered at a radius it never asked for. The
   mechanism is `:where(.overlay-surface)`, and
   `src/styles/surface-ratchet.test.ts` fails if a new hand-painted
   surface appears — or if the allow-list names one that no longer
   exists, which is how the mechanism it replaced rotted into fiction.
   **Mostly done 2026-09-24**: four genuine duplicates consolidated
   pixel-identically, three documented as deliberate exceptions (frosted
   glass, an inverted tooltip, a dragged row), two found not to be
   floating surfaces at all. What remains needs a design answer rather
   than a refactor — chiefly whether the global search dialog should
   animate in, and how the property tray should look. Plan:
   [`plans/surface-consolidation.md`](./plans/surface-consolidation.md).
5. **Design system** — see [`design-system.md`](./design-system.md).
   Cross-cutting debt at the *visual* layer: design tokens, primitive
   components, ad-hoc CSS, magic numbers. D0 (token extraction)
   planned at `plans/extract-design-tokens.md`.

6. **Outliner fundamentals** — Part 3 below. The open items from
   `fixes_and_improvements.md` that affect basic outline features and
   behaviour, grouped into an ordered queue (O1 → O8). Not started.

When the user asks "what's next?", check **all six** — every one is a
live agenda, but while the port's Part A is open it is the answer
unless the user says otherwise. The forward roadmaps below add features; the audits
consolidate what already exists.

Each roadmap stage, audit item, and design-system item ships as its own
PR with a focused planning pass before each. **Don't batch stages.**

---

## Part 0 — Electron port *(in progress)*

The full plan, decisions log and risk register live in
[`plans/electron-port.md`](./plans/electron-port.md). This is the index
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
Includes dark mode (`fixes_and_improvements.md:100`) and motion (`:39`).
B0–B3 shipped 2026-09-11/14; window chrome and the icon scale (D11, D12)
shipped 2026-09-22.

**The Schema section** ✅ *(shipped 2026-09-24)* — plan in
[`plans/schema-section.md`](./plans/schema-section.md). One sidebar entry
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

### Deferred out of the port

- **Distribution and auto-update** — deferred at D6. macOS auto-update
  is hard-gated on a $99/yr Apple signed identity, and there is no
  second user yet. Revisit when someone other than the author needs a
  build; do notify-only first. Keep the zip bundle target so nothing is
  foreclosed.
- **Vite 6/7 + Vitest upgrade** — electron-vite 5 imports a Vite 6+
  type that Vite 5.4 doesn't export, so its build options type as
  unknown. Scheduled into A4, where the renderer retargets anyway.

---

## Part 1 — Tag & Property Layer

The tag/property layer is the most leveraged surface in Aleph: every
improvement ripples into Search nodes, References, the inline block UI,
and (eventually) the shape of signed published blocks. Today it's
roughly Notion-grade for the basics; the goal is to close the gap to a
Tana-grade structured-graph experience, stage by stage.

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

### Cross-cutting concerns (decide once, before Stage 3)

1. **PrimitiveType extension.** Today `PrimitiveType` is one of
   `text|url|image|number|date|location|file|boolean`
   (`packages/shared/src/types/block.ts`). Recommendation: keep
   `PrimitiveType` as is; add structured optional fields to
   `PropertyDefinition` (`options?: string[]`,
   `referenceTagFilter?: string`, `inverseName?: string`,
   `inverseInline?: boolean`). Avoids forking the type enum across
   schema, search, and editors.
2. **Org serialization.** Multi-values currently join with single
   spaces (`org/mod.rs:808–831`). Lossy for any select option
   containing a space, ambiguous for free text. Switch to one
   `:KEY:` line per value (org-mode supports repeated drawer keys)
   **before Stage 3 lands**. Forward-only migration; existing files
   keep parsing.
3. **Signed-block round-trip.** Whatever shape we land for typed
   values must serialize cleanly to canonical JSON (SPEC §9.3). Keep
   the wire shape on `TypedValue` in
   `packages/shared/src/types/search.ts` and reuse it as the
   "property value over the wire" type. Don't invent a parallel
   published shape later.
4. **Migration discipline.** `db/schema.rs` is monolithic. CLAUDE
   rule §6 wants per-version files. Worth splitting before adding
   more tables. Not a hard blocker — call it out in the next
   schema-changing PR if not done by then.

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

**Carry-over (deliberately deferred)**:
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

**Notes on shared definitions** (UX surprise to flag): Property
definitions are workspace-global and matched by name. If `due-date`
is already used by another tag, adding it to a new tag reuses the
existing definition (and its type). Changing the type from any
tag's schema panel changes it everywhere. The current model. If
per-tag type overrides are wanted, that's a separate scope.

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

### Stage 3 — Select / multi-select property type (S)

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
[215]/[216] were reporting. It doesn't reproduce today only because no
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

### Stage 4 — Reference property type, scoped to a tag (M)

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

### Stage 5 — Inline inverse relations on the referenced block (S)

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

### Stage 6 — Required fields + apply-tag prompt (S)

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

### Stage 7 — Tag inheritance (M)

**Goal**: `#engineering-task` extends `#task` and inherits its
property schema and template.

**Schema**: add `extends TEXT NULL` column to a new `tags` registry
table (today there's no first-class tag entity — tags are just
strings in `block_tags` and `tag_properties`). The new `tags`
table: `(name TEXT PRIMARY KEY, extends TEXT NULL, description TEXT, created_at)`.

**Resolution rule**: the effective property schema for `#X` is its
own `tag_properties` rows ∪ the schema of `extends`, recursively.
Override by `name` collision: child wins. Cycle detection
required.

**No new UI surface** beyond a parent selector in TagView. The
benefit is felt downstream.

**Verification**: define `#task` with `priority` and `due-date`;
define `#engineering-task extends #task` adding `repo`; apply
`#engineering-task`, all three fields seed.

### Stage 8 — Tag-scoped table view in Search nodes (M)

**Goal**: results of `tag = #meeting` render as a table, columns =
properties, rows = blocks. Visually the biggest payoff in this
roadmap.

**Already there**: Search nodes already separate query from
rendering (SPEC §3.7). The list renderer is the only one today.

**Needed**:
- New renderer `TableSearchResults` that, given a result set and a
  single inferred tag (from the filter), pulls the tag's effective
  property schema and renders columns.
- Cell rendering reuses `TypedValueEditor` from Stage 1 → cells are
  inline editable.
- Sort by column header (uses Stage 1's type-aware comparisons).
- Inline row add at the bottom (creates a new block under Library,
  applies the tag, prompts for required fields per Stage 6).

**Verification**: create a search node `tag = #task`, switch view
mode to table, edit `priority` inline, sort by `due-date`.

### Stage 9 — Tag-driven tasks + status field mapping (M)

**Prereqs**: Part 3 Stage O8 (the checkbox and its persistence must
exist first) and Stage 3 (select/multi-select, for the field values a
checkbox maps onto).

**Goal**: the tag half of the task feature — the part that belongs to
the schema layer rather than to outline behaviour.

- A tag can mark every node carrying it as a task automatically, so
  `#task` turns a plain block into a checkbox block
- Checkbox state maps onto one or more values of one of the tag's
  fields (see how Tana does it): ticking the box sets
  `status = Done`, unticking restores the prior value

**Type changes**: follows cross-cutting #1 — add optional fields to the
tag definition (`makesTask?: boolean`, `taskStatusProperty?: string`,
`taskDoneValue?: TypedValue`) rather than forking an enum.

**Open for the planning pass**: what unticking restores when the field
had no prior value, and whether a tag-driven task can be un-tasked on a
single node without removing the tag.

**Verification**: define `#task` with `status` options
`Todo/Doing/Done`, mark it task-making, tick a node's box and confirm
`status` becomes `Done` and the org file agrees; untick and confirm the
prior value returns.

### Suggested order

```
1 (done) → 2 → 3 → 4 → 6 → 5 → 8 → 7 → 9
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
  views).
- **5 before 8** — inverse relations inline is a small layout
  primitive that table view (8) reuses.
- **8 before 7** — table view is more visible than inheritance and
  lands faster. Inheritance is polish once tag definitions feel
  rich enough to deserve hierarchy.
- **9 last** — it is gated on Part 3 O8 regardless, and it wants 3's
  select type to already exist so the status mapping has real option
  values to point at.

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

### Verification template (every stage)

- **Round-trip test**: edit via UI → org file matches expected
  text → reload app → SQLite rebuild from org → state preserved.
- **Search test**: at least one search-node query exercising the
  new capability.
- **Backlinks/references test**: where applicable, the references
  panel reflects the new property values correctly.

---

## Part 2 — Publishing & MVP

The private graph is roughly 90% of MVP scope (SPEC §1.5). The
single biggest remaining gap is **publishing** — without it,
"Aleph is a local PKM clone" (SPEC §1.5). This roadmap drives
toward thin publishing per SPEC §9.2.

This work is **not started**. Scope is large enough to need its
own dedicated planning pass when picked up; the phases below are
the skeleton, not a full plan.

### Why this is the MVP gap

`packages/api` is a one-procedure tRPC skeleton (Express + tRPC
with a `blocks.health` query, Supabase client init, no schema, no
auth, no signatures). `packages/shared` has no signed-block types.
`packages/desktop` has no key pair, no publish UI, no tRPC client,
no resolver. Roughly 60–70% of remaining MVP effort lives here.

### Sequencing rationale

Build in the order the spec data model demands, surfacing visible
progress as soon as feasible:

1. Identity (UI: keypair generation flow)
2. Shared signed-block types (no UI, but unblocks API and desktop)
3. API rebuild (DB schema, signature verification, write
   procedures)
4. Desktop publish UX (right-click → Publish, end-to-end smoke)
5. Resolver + remote @mention rendering (cross-workspace block
   resolution)
6. Tests for the four critical paths

Each stage produces something demoable as soon as (4) lands.

### Phase A — Identity (M)

**Scope**: ed25519 key pair generated on first launch, stored
encrypted (passphrase-protected) in the user's app data directory.

**Files**:
- New: `packages/desktop/src-tauri/src/identity/mod.rs` —
  ed25519 keygen, passphrase-encrypted at-rest format.
  Recommend Tauri Stronghold or a hand-rolled aes-gcm + scrypt KDF.
- New: `packages/desktop/src/components/IdentitySetup.tsx` —
  first-launch flow: passphrase prompt, public key display, "save
  recovery phrase" affordance (post-MVP can be just
  "back up this file: …").
- New: `packages/desktop/src/services/identity-service.ts` —
  desktop-side identity API.

**Spec**: §4 (tech stack), §9.3, §14.

### Phase B — Shared signed-block types (S)

**Scope**: define the canonical-JSON shape that signatures cover.
Per SPEC §9.3, signed over `{ id, content, type, parent_id,
created_at, updated_at }`.

**Files**:
- `packages/shared/src/types/published.ts` — `SignedBlock`,
  `Signature`, `Pubkey`, `Handle`, canonical-JSON serializer
  signature (the function lives in api/desktop, but the *contract*
  is in shared).
- Cross-cutting concern from Part 1 §3 applies: typed property
  values must serialize cleanly into this canonical JSON. Add
  property-value handling to the canonical-JSON spec **here**, not
  later, so Stage 4 / Stage 8 of Part 1 don't need to re-design.

### Phase C — API rebuild (L)

**Scope**: replace the Supabase scaffolding. Real schema + real
auth-by-signature. SPEC §18.5.

**Files**:
- `packages/api/migrations/` — new directory; per-version files
  (CLAUDE rule §6). Tables: `published_blocks`, `handles`.
- `packages/api/src/services/blocks.ts` — replace stub with: store
  signed block, verify signature, return signed block.
- `packages/api/src/services/handles.ts` — register/resolve handles.
- `packages/api/src/middleware/verify-signature.ts` — every write
  procedure goes through this.
- `packages/api/src/routers/blocks.ts` — `publish`, `unpublish`,
  `update`, `getBlock`, `listByAuthor`.
- `packages/api/src/routers/handles.ts` — `register`, `update`,
  `lookup`.
- `packages/api/src/well-known.ts` — `GET /.well-known/aleph.json`
  (NIP-05 style; SPEC §4.6).
- `packages/api/src/public-routes.ts` — `GET /@handle/block-uuid`
  returning HTML + JSON (SPEC §17.3).

**Decision points**:
- Postgres for hosted, SQLite for self-hosted (SPEC §18.5). Pick a
  migration tool that supports both, or settle for one and document.
- Handle rendering: HTML page + JSON content negotiation, vs.
  separate routes. Recommend content negotiation per Accept header.

### Phase D — Desktop publish UX + tRPC client (M)

**Scope**: right-click block → Publish. First-time setup flow for
handle + instance choice (SPEC §9.2 step 1). Updates manual via
explicit re-push.

**Files**:
- `packages/desktop/src/services/published-data-service.ts` —
  tRPC client; mirrors the local-data-service interface for the
  remote subset. Components/hooks should not know which they're
  talking to (CLAUDE rule §3.3 / SPEC §3.3).
- New: `packages/desktop/src/components/PublishDialog.tsx`,
  `InstanceSetup.tsx`, sidebar "Published" badge.
- `packages/desktop/src/components/BlockContextMenu.tsx` — add
  Publish/Unpublish/Update actions.

### Phase E — Resolver + remote @mention rendering (M)

**Scope**: `@alice@her-aleph.com/uuid` form. Resolve via well-known
endpoint, fetch signed block, render as live read-only embed.
Required for MVP item #7 (cross-workspace block resolution).

**Files**:
- `packages/desktop/src/services/resolver.ts` — given
  `@handle@domain`, fetch and cache pubkey from
  `https://domain/.well-known/aleph.json`.
- `useBlockEditor.ts` — autocomplete already handles local
  `[[id:uuid]]`; add a parallel path that produces a `pubkey:uuid`
  reference when the user types `@alice@…`.
- New: `RemoteEmbed.tsx` — read-only renderer for fetched signed
  blocks. Shows tombstone when source is unreachable.

### Phase F — Tests for the four critical paths (M)

Per CLAUDE rule "Critical Paths That Must Have Tests" / SPEC §3.x:
- Publishing / unpublishing
- Block signing / verification (positive + negative)
- Handle resolution (well-known endpoint parsing, including malformed inputs)
- All tRPC procedures that write to the database

### Open decisions deferred until this work begins

- Storage backend split (Postgres vs SQLite for hosted vs self-hosted).
- File storage for image/file primitives (instance-local vs
  S3-compatible). SPEC §4 marks both viable; TBD.
- Migration tool choice (recommend `node-pg-migrate` or `kysely`).
- Recovery story for lost passphrase — post-MVP per SPEC §14.

### Effort estimate (Claude-Code-paced)

| Bucket | Effort |
|---|---|
| A — Identity | M |
| B — Shared signed-block types | S |
| C — API rebuild | L |
| D — Desktop publish UX | M |
| E — Resolver + remote @mention | M |
| F — Critical-path tests | M |
| Polish, error states, network UX | S–M |

Net: a focused multi-week push in Claude-Code time. Nothing
requires undoing what's built — the architecture is on rails.

---

## Part 3 — Outliner Fundamentals

> The queue was frozen during the Electron port's Part A, which closed
> 2026-09-22. O1 and O2 shipped. O2 stayed out of Part B's primitive pass
> (decided 2026-09-25): it is behaviour, and D8 is extraction with no
> visual change.

Sourced from `fixes_and_improvements.md` (line numbers in brackets
refer to that file). These are the open items that affect **basic
outline features and behaviour** — the interactions a user touches
every session. Grouped so each stage is one coherent pass over a
shared surface rather than repeated visits to the same files.

Everything not listed here is either cosmetic, already deferred with
explicit trigger conditions (virtualization), or belongs to another
part. See "Deliberately out of scope" at the end of this part.

### Suggested order

```
O1 → O2 → O3 → O4 → O5 → O6 → O7 → O8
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
- **O7** — smallest of the set, and its "what does visible mean"
  question is easier to answer once the Library has been lived with
  through the earlier stages.
- **O8 last by number, not by value** — it's the only *new feature* in
  Part 3 and it's gated on O5's serializer work. Everything before it
  repairs or completes behaviour that already exists, which is why they
  sort ahead.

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

### Stage O5 — Value serialization & mixed-content values (M)

**Three related problems, one concern: values that are more than a bare
reference.** (1) and (2) share a region of `org/mod.rs` (≈808–831); (3)
is the UI half of the same story and can't ship correctly without (2).

1. **Multi-value serialization** — values currently join with single
   spaces, which is lossy for any value containing a space and
   ambiguous for free text. Switch to one `:KEY:` line per value
   (org-mode supports repeated drawer keys). This is cross-cutting
   concern #2 in Part 1 and a **hard prereq for Stage 3**.
2. **Orphan value blocks lose pills across restart** [81] — the org
   file encodes only `[[id:VALUE][label]]`, and an orphan value block
   has no heading of its own to carry mixed text+pill content, so the
   resurrect pass rebuilds it as plain text.
3. **A value can't hold a pill *and* text** [215]/[216], moved here
   from O1 on 2026-08-28. Picking a suggestion calls
   `rebindPropertyValueRef`, which points the value's `ref_block_id` at
   the target — the value *becomes* the reference and has no content of
   its own, so nothing can be typed alongside the resulting clone pill.
   A normal outline row has no such limit ("Directed by @Chen Ka-wing"),
   and [216] asks for exactly that parity.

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

**[81] decided 2026-08-27 — promote mixed content only.** A value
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

### Stage O6 — Block notes / descriptions (M)

**Goal**: Workflowy-style notes / Tana-style descriptions [20–21].

- Org representation is plain body text under the node heading
- Rendered under the node's main text at a smaller size (~12px) in a
  subdued colour, always visible regardless of collapsed state
- Added via shortcut (e.g. Shift+Enter) or the context menu

Particularly useful for adding instructions and context to
configuration nodes.

**Why last**: it touches org serialization *and* the row primitive
together, so it wants O3/O4 to have settled the row's focus and
selection behaviour first.

### Stage O7 — Orphaned Library copies made visible (S)

**[159] decided 2026-08-27 — keep the copy, surface it.** Tagging
auto-clones a node into the Library; deleting every tagged instance
*outside* the Library leaves that copy behind. The copy stays —
deletion remains explicit, consistent with the precedent already set
for tags ("tags should only be explicitly deleted by the user").

**Goal**: remove the *surprise*, not the node. The Library copy should
read as orphaned rather than looking identical to a live clone, so the
user can find and delete it deliberately.

**Open for the planning pass**: what "visible" is — a decoration on
the row, a filter or section in the Library, or a count surfaced
somewhere. Decide when planning; don't invent a new visual primitive
without checking `design-system.md` first.

### Stage O8 — Task blocks: checkbox + completion rollup (M)

**Goal**: any block can be a task with persisted state. The half of the
task feature that is outline behaviour rather than tag behaviour.

- A checkbox on the block, state persisted across restarts
- Parents display aggregate child completion (e.g. `3/7`)
- Toggle by click and by keyboard

**Org representation**: use org's own TODO keywords on the heading
(`** TODO Buy milk` / `** DONE Buy milk`), not a bespoke property.
Blocks already serialize as headings, so this is the idiomatic mapping
and keeps the file meaningful in Emacs — the same "leverage org where
org already has an answer" reasoning that settled [130] the other way.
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

### Decisions log

Settled questions, kept here so they aren't relitigated:

- **[130]** Search query storage → keep JSON, store property key
  instead of `propertyId` UUID. See O2. *(2026-08-27)*
- **[81]** Orphan value pills → promote mixed text+pill content only.
  See O5. *(2026-08-27)*
- **[159]** Orphaned Library copies → keep, make visible. See O7.
  *(2026-08-27)*
- **Search results leave out the workspace's structure**: anchors,
  calendar year/month/day nodes, tag blocks, property definitions and
  their containers. Calendar nodes may come back when a criterion needs
  them. The tag list behind pickers and `#` is uncapped. *(2026-09-25)*

### Deliberately out of scope for Part 3

Not outline-fundamental; revisit independently: dark mode [99], tag
tint customisation [104], tooltip styling [158], transition
animations and the hoist FLIP [39–41] (third attempt, deferred),
workspace picker [122] (✅ shipped 2026-09-24 as the workspace switcher), random node [202], duplicate-merge
brainstorm [204–206], link portals in references [184], Tier 3 editor
tests [179], natural-language date handling [70].

**Virtualization [176]** stays deferred on its own stated triggers
(thousands of library items, or slow initial paint despite phase
A+B). Note that O3 and O4 both assume mounted rows, so its listed
foundation work would need redoing after them — another reason not to
pull it forward.

---

## Cross-roadmap conventions

- Every stage ships as its own PR. Don't batch.
- Every schema change is a new migration file (CLAUDE rule §6),
  forward-only.
- Shared types first (CLAUDE rule §3), service second, hook/UI
  last.
- Mark items here `(✅ shipped <date>)` as they land. Don't delete
  shipped items — they're useful provenance.
- When picking up a stage, plan it in
  `docs/plans/<stage-name>.md` before coding. The plan is for that
  PR; this roadmap is for the program.
