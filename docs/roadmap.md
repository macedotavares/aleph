# Aleph Roadmap

The program-level plan: which stages come next, in what order, and why.
It complements `spec.md` (the *what*) and `TASKS.md` at the repo root (every
bug, idea and queued item, and the one file the user writes in). This file
holds no item lists. Shipped stage write-ups are archived verbatim in
[`archive/roadmap-shipped.md`](./archive/roadmap-shipped.md).

## Where things stand (2026-09-26)

| Workstream | State |
|---|---|
| **Part 0 — Electron port** | Part A closed 2026-09-22 (Rust deleted). Part B, the visual overhaul, is ungated; A8 is open. |
| **Tag & property outline program** | Complete 2026-09-24, with its creation follow-on. Plans: [`tag-property-outline.md`](./plans/tag-property-outline.md), [`tag-property-creation.md`](./plans/tag-property-creation.md). |
| **Part 1 — Tag & property layer** | Stages 1–4 and 6 shipped; 5, 7–9 open. |
| **Part 2 — Publishing & MVP** | Not started. |
| **Part 3 — Outliner fundamentals** | Complete 2026-09-26: O1–O8 and O8b shipped. |
| **Part 4 — Semantic search** | Planned 2026-09-26 from a design brief; not sequenced. Five decisions first. |
| **Part 5 — Interaction polish** | Added 2026-09-27 from a design brief; not sequenced. U1, the plan, written 2026-09-28 ([`plans/ui-polish.md`](./plans/ui-polish.md)): six questions before U2. |
| **View-layer consolidation** | [`architecture-audit.md`](./architecture-audit.md). Open: R3, R4, R5, R6, R9, R12. |
| **Design system** | [`design-system.md`](./design-system.md). |
| **Surface consolidation** | Mostly done 2026-09-24; the rest needs design answers. [`plans/surface-consolidation.md`](./plans/surface-consolidation.md). |

When the user asks "what's next?", the answer is the first stage under
**Next up** in `TASKS.md`, unless they name something else. It mirrored
Part 3's queue until that completed; since 2026-09-26 it follows Part 1's
suggested order. Check the audit and design-system ledgers alongside it.

Each stage ships as its own PR with a planning pass first. **Don't batch
stages.**

### The standing invariant

The same block shows the same affordances on every surface that renders
it. This has been broken five separate times and found five times by screenshot, never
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

---

## Part 0 — Electron port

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
Includes dark mode (`archive/fixes-and-improvements.md:100`) and motion (`:39`).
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

Stages 1 and 2 shipped (2026-05-07, 2026-05-08); their write-ups and the
pre-Stage-1 baseline are in the archive.

**Notes on shared definitions** (UX surprise to flag): Property
definitions are workspace-global and matched by name. If `due-date`
is already used by another tag, adding it to a new tag reuses the
existing definition (and its type). Changing the type from any
tag's schema panel changes it everywhere. The current model. If
per-tag type overrides are wanted, that's a separate scope.

### Cross-cutting concerns (decide once, before Stage 3)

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

### Carried over from Stage 1 (open)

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

### Stage 5 — Inline inverse relations on the referenced block (S)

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

> File paths in Part 2 were written against the Tauri backend. Main-process
> code now lives in `packages/desktop/electron/main/`.

---

## Part 3 — Outliner Fundamentals

The open items that affect **basic outline features and behaviour**, the
interactions a user touches every session, grouped so each stage is one
coherent pass over a shared surface. `TASKS.md` lists each stage's items
under Next up.

| Stage | What | Shipped | Plan |
|---|---|---|---|
| O1 | Properties panel default state | 2026-08-28 | [`o1-value-field-text-semantics.md`](./plans/o1-value-field-text-semantics.md) |
| O2 | Popover & picker consolidation | 2026-09-25 | [`o2-popover-picker-consolidation.md`](./plans/o2-popover-picker-consolidation.md) |
| O2b | Search node criteria & value picker | 2026-09-25 | [`o2b-search-criteria.md`](./plans/o2b-search-criteria.md) |
| O3 | Selection model & batch operations | 2026-09-25 | [`o3-selection-batch.md`](./plans/o3-selection-batch.md) |
| O4 | Focus continuity & titles as rows | 2026-09-25 | [`o4-titles-as-rows.md`](./plans/o4-titles-as-rows.md) |
| O5 | Value serialization & mixed-content values | 2026-09-25 | [`o5-value-serialization.md`](./plans/o5-value-serialization.md) |
| O6 | Block notes | 2026-09-26 | [`o6-block-notes.md`](./plans/o6-block-notes.md) |
| O7 | Home, and a Library that files itself | 2026-09-26 | [`o7-home-and-library.md`](./plans/o7-home-and-library.md) |
| O8 | Task blocks: checkbox and count | 2026-09-26 | [`o8-task-blocks.md`](./plans/o8-task-blocks.md) |
| O8b | Tasks in search nodes | 2026-09-26 | [`o8b-tasks-in-search.md`](./plans/o8b-tasks-in-search.md) |

### Suggested order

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

### Decisions log

Settled questions, kept here so they aren't relitigated:

- **Search query storage** → keep JSON, store property key
  instead of `propertyId` UUID. See O2. *(2026-08-27)*
- **Mixed text+pill values** → written on the value's drawer line, whole,
  and a pill inside a value counts as a reference to its target. Replaces
  "promote mixed content only" (2026-08-27). See
  [`plans/o5-value-serialization.md`](./plans/o5-value-serialization.md).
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

### Parked

**Virtualization** stays deferred on its own stated triggers (thousands of
library items, or slow initial paint despite phase A+B). O3 and O4 both
assume mounted rows, so its foundation work would need redoing after them.
The item and its notes are in `TASKS.md` under Parked.

---

## Part 4 — Semantic search

From a design brief written in a planning conversation, added 2026-09-26.
Not yet sequenced against Parts 1 and 2. Model names, model-card details
and library APIs below come from that conversation: check them against
current documentation before implementing.

### Goal

Natural-language search over the private graph that matches on meaning.
A node reading "i'm beat. off to bed" comes back for "tired", and for
"cansado".

### Constraints

- **No generative models.** Retrieval by embeddings only; no LLM calls.
- **Fully local.** No server and no API calls. It runs on the user's
  machine and works offline.
- **Ships inside the Electron app.** Nothing to install separately, so
  Ollama, LM Studio and similar tools are out.
- **Multilingual.** The author writes Portuguese and English, often mixed,
  and Aleph should serve as many languages as it can. Cross-lingual
  matching is expected: a Portuguese query finds an English note, and the
  reverse.
- **The future iOS app.** A SwiftUI app will reuse the JS parser through
  JavaScriptCore. No platform-specific embeddings (Apple's `NLEmbedding`);
  prefer a model available as ONNX, so iOS can run the same model through
  ONNX Runtime for iOS or a Core ML conversion.

### Approach

**Runtime.** Transformers.js (Hugging Face) runs a quantized ONNX
sentence-embedding model inside the app, in a utility process or worker
thread, never on the main or renderer thread, so indexing never freezes
the UI. In Node it uses `onnxruntime-node`, a native module: it has to be
unpacked from asar (`asarUnpack` in `electron-builder.yml`) and built for
arm64, and for x64 if that is shipped. The fallback is the WASM backend,
slower and free of native binaries. Whether the model ships in the app or
downloads on first run is open (below); either way the app works offline
once the model is present.

**Model**, chosen by the evaluation below:

- **EmbeddingGemma-300M** (onnx-community build), the recommended default.
  100+ languages, strong at multilingual and cross-lingual retrieval, made
  for on-device use; about 200 MB quantized. Matryoshka truncation keeps
  the first 256 or 128 of its 768 dimensions at a modest cost, and 256 is
  the starting point. It needs task prefixes, one for queries and another
  for documents: take the exact strings from the model card, since wrong
  ones degrade results silently. **License:** the Gemma Terms of Use. It is
  a custom license that allows commercial use and redistribution, provided
  the terms and the prohibited-use policy are passed on. To be accepted by
  the author before shipping.
- **multilingual-e5-small**, the alternative. About 100 languages, about
  120 MB quantized, MIT licensed; retrieval a step below EmbeddingGemma. It
  needs the `"query: "` and `"passage: "` prefixes.
- Larger models (bge-m3, Qwen3-Embedding, jina-embeddings-v3) are too heavy
  to bundle.

**Keep the model swappable**: embedding sits behind a small interface, and
the model ID and dimension count are stored with the vectors. A new model
means a full background re-index.

**Storage and indexing.** A node is the unit of text, so no chunking unless
nodes get very long. Vectors live outside the org file. Only nodes whose
text changed are re-embedded; the first index builds in the background,
and partial results are usable. No vector database at first: brute-force
cosine similarity over 10k nodes at 256–384 dimensions takes milliseconds.
Past that scale, sqlite-vec or Orama's vector index.

**Hybrid search.** Embeddings miss exact terms: names, acronyms, codes,
dates. Keyword search (BM25) and semantic search run side by side, and
reciprocal rank fusion merges the two lists. Orama (pure JS) does
full-text, vector and hybrid search, and is worth evaluating as the one
dependency for both halves. No language-specific stemming, since a node's
language is unknown and nodes mix languages: `Intl.Segmenter`, built into
Electron, segments words across scripts (CJK and Thai included), and the
embeddings absorb morphology ("cansado", "cansada").

### Notes from the codebase (Claude, 2026-09-26)

- **Key vectors by content, never by `:ID:`.** A plain block gets a fresh
  UUID on every load (the lazy-ID rule in `CLAUDE.md`), and giving blocks
  IDs to make them stable is ruled out there. The cache key is (model ID,
  hash of the text), and a lookup joins blocks to it by hash.
- **The cache must outlive the index.** `load.ts` empties `blocks`,
  `placements` and the rest and rebuilds them from the org file at every
  launch. Vectors in those tables would be re-embedded at every start.
  They need their own store the rebuild leaves alone, per workspace,
  which ties in with the "one SQLite index per workspace" item.
- **The keyword half exists.** The index has an FTS5 table (`blocks_fts`),
  which offers `bm25()`. It may make Orama unnecessary for keywords; the
  catch is that FTS5's `unicode61` tokenizer doesn't segment CJK or Thai,
  so `Intl.Segmenter` would need a pre-segmented shadow column. The
  evaluation compares both.
- **A new package.** `CLAUDE.md` adds capabilities as new packages
  (`packages/embeddings`: the model interface and the worker), run by the
  main process in an Electron `utilityProcess`.
- **Conflicts with SPEC §16.** The spec lists semantic search as Tier 3 of
  "AI Features", under a cloud provider layer with user-supplied keys, and
  plans three LLM tiers beside it (inline AI, graph chat, agentic
  functions). This brief keeps semantic search local and generative-free.
  Open: does "no generative models" hold for Aleph as a whole, dropping
  §16's Tiers 1, 2 and 4, or for this feature only?
- **It overlaps open Search items**: global search's fuzziness, weighting
  and grouping, and finding text in notes (`TASKS.md`, Search), and SPEC
  §6.7's "semantic vector matching mode" for search nodes.

### Evaluation (before choosing the model)

A small evaluation script, kept in the repo so it can be rerun as better
models come out:

1. The author writes 20–30 queries against the real graph, each with the
   node or nodes that should come back.
2. They include Portuguese, English, cross-language pairs, slang and
   idioms, and very short notes (the weakest case for embedding models).
3. It runs both models, hybrid and semantic-only, and reports recall@5,
   recall@10 and MRR, with indexing time and memory.

### Decide first

- Ship the model in the installer, or download it on first run?
- Is the EmbeddingGemma license acceptable for how Aleph is distributed?
- In the UI: a separate semantic mode, or one hybrid search box? The brief
  suggests one box.
- The scope of "no generative models" (SPEC §16, above).
- Where Part 4 goes in the order.

### Proposed stages

1. **S1 — Evaluation and packaging spike** (M). The script and the query
   set; both models; hybrid against semantic-only; FTS5 against Orama for
   keywords; `onnxruntime-node` unpacked from asar in a packaged build.
   Decides the model and the keyword engine.
2. **S2 — The embedding package and its index** (M). `packages/embeddings`
   behind its interface, in a utility process; the vector cache keyed by
   (model, text hash), incremental, usable while it fills.
3. **S3 — Hybrid global search** (M). Rank fusion in Cmd+F, as one box or a
   mode (decided above). Takes in the open global-search items.
4. **S4 — Meaning in search nodes** (S). A criterion that matches by
   meaning, SPEC §6.7's semantic mode.

---

## Part 5 — Interaction polish

From a design brief the author wrote, added 2026-09-27. Not yet sequenced.

### Goal

Bring Aleph's feel up to Things, iA Writer and macOS system UI. That kind
of polish lives in micro-animations, layout transitions and small physical
details, such as a text caret that breathes. Today's caret blinks hard. The
pass adds no features.

### The planning pass the brief asks for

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

### Notes from the codebase (Claude, 2026-09-27)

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

### Decide first

- Where Part 5 goes in the order. The plan's item 8 informs it.

The rest are the planning pass's own closing questions.

**Settled** *(2026-09-27)*:
- What an outline row's hover changes stays instant: the highlight and the
  reference count's brightening. Other hover states, in the outline or
  anywhere else, may animate (`design-system.md` rule 3).
- The hoist morph comes back from Parked. Its three attempts ran in May
  2026 on Tauri's WKWebView, and it has never been tried on Chromium.

### Proposed stages

1. **U1 — The plan** (S) *(written 2026-09-28, awaiting review)*. The
   brief's eight items in [`plans/ui-polish.md`](./plans/ui-polish.md),
   measured in the running app. The motion language moves into
   `design-system.md` once approved. No code.
2. **U2 — Quick wins** (S–M), chosen by U1. Likely: the caret, if
   `caret-animation` holds up, and the visual bell's row wiggle (its toast
   half is a new primitive and starts in `design-system.md`).
3. **U3 — Deeper investments** (M–L), chosen by U1. Likely: the hoist morph,
   and live drag reorder of pinned nodes once R4 has made them
   `OutlineItem`s.

---

## Cross-roadmap conventions

- Every stage ships as its own PR. Don't batch.
- Every schema change is a new migration file (CLAUDE rule §6),
  forward-only.
- Shared types first (CLAUDE rule §3), service second, hook/UI
  last.
- Mark stages here `(✅ shipped <date>)` as they land, in the same commit
  as the implementation. Move a shipped stage's write-up to
  `archive/roadmap-shipped.md` and leave its one-line row here.
- Items (bugs, ideas, small fixes) live in `TASKS.md`, never here. A stage
  names the items it takes; `TASKS.md` lists them under Next up.
- When picking up a stage, plan it in
  `docs/plans/<stage-name>.md` before coding. The plan is for that
  PR; this roadmap is for the program.
