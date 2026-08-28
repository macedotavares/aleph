# O2 — Popover & picker consolidation

Roadmap: Part 3, Stage O2 (M). Source items:
`fixes_and_improvements.md` [126], [151], [161]–[163], [190].
Carries decision [130].

Ships as its own PR.

---

## Goal

One searchable node/tag picker, used everywhere one is needed. Today the
search-clause tag selector is a bare text input with is/is-not, while the
property clause next to it is a chip picker — two components doing the
same job, side by side in the same row. Rule §10.

## Foundation already in place

`PortaledAutocomplete` (`components/AutocompletePopups.tsx`) was rebuilt
on `@floating-ui/dom` on 2026-08-28: portaled to `<body>`, `flip`/`shift`
/`size` for viewport edges, `autoUpdate` for anything that resizes after
placement, and anchoring to a trigger character via `anchorOffset`.

**Build the picker on it, not beside it.** Every popover bug this stage
could reintroduce — clipping, viewport cut-off, full-width blowout,
scroll reset — was fixed there and should not be re-solved locally.

## Order of work

Types → service → hook/UI (CLAUDE §3). Within the stage:

### 1. [130] — property key instead of UUID in stored queries

**Decided 2026-08-27.** Queries stay JSON in the `:QUERY:` drawer, but
reference the property *key* rather than `propertyId`.

Touches, in order:
- `packages/shared/src/types/search.ts` — `FilterNode`'s `property`
  variant. Contract first.
- `packages/desktop/src-tauri/src/commands/search.rs:80–92` — the mirror
  `FilterNode` enum, `#[serde(rename = "propertyId")]`, and the AST→SQL
  compiler that resolves it.
- The `:QUERY:` drawer round-trip (`QUERY` is already a reserved key in
  `org/mod.rs:77`).

**Forward-only.** The parser must keep accepting UUID-keyed queries;
existing files must not break (CLAUDE §6). Resolution is by key, falling
back to UUID for legacy rows.

**Rename hazard — treat as part of this step, not a follow-up.**
Property keys are mutable where the UUID was not, so renaming a property
silently breaks every stored query naming the old key. Renaming already
rewrites pill labels (`hooks/useAutoRenamePills.ts`); extend that pass to
rewrite `block_search_queries` too. If that proves messy, the fallback is
storing both (`key` for humans, `propertyId` for resolution) — raise it
before coding rather than shipping silent breakage.

### 2. The shared picker

Extract the property clause's chip picker (`MultiValuePicker` in
`SearchClauseRow.tsx`) into a reusable searchable picker, then adopt it:

- **[190] tag clause** — `+ tag` pill button opening the same searchable
  list, populated with every tag on file. Replaces the free-text input.
  Also replaces the is/is-not toggle with the property-style op set:
  `is one of` / `is all of` / `is not set`, mapping onto the existing
  `has-any` / `has-all` / `not-exists` `PropertyOp` values — no new op
  vocabulary needed for tags.
- **[126] `move to…`** — context-menu entry opening the picker over all
  blocks, plus a few fixed destinations (today, library).
- **[151] editable link labels** — the odd one out; it edits a pill's
  label rather than picking a node. Included because it is the last
  inline-editing affordance missing from the pill, and it shares the
  popover primitive. Split it out if the stage runs long.

### 3. [161]–[163] New search criteria

- **`matches text`, with an "exactly" option.** `blocks_fts` (FTS5, with
  insert/delete/update triggers) already exists at `db/schema.rs:125`, so
  the substring case is a `MATCH`; "exactly" is a plain equality on
  `blocks.content`.
- **`links to`, via the node picker.** No edge table exists — links live
  as `[[id:…]]` inside `blocks.content`, which is why mention counts go
  through FTS.

  **Open — decide when planning the criterion**: does "links to" mean
  inline links only, or also clones (a placement under the target) and
  property-value refs (`block_property_values.ref_block_id`)? The three
  are distinct relationships that the References panel already
  distinguishes, and picking silently would make the criterion mean
  something the user can't see. Match the References panel's vocabulary
  rather than inventing a fourth.

## Verification

- Every picker in the app is the same component: search-clause tag,
  search-clause value, `move to…`, link label
- A tag clause with `is one of` returns the same rows the old is/is-not
  clause did for the single-tag case
- Save a query, rename the property it references, reopen the search —
  it still resolves
- Open an existing `.org` file with UUID-keyed queries — still parses
- A long picker list near the window bottom flips above its anchor and
  scrolls (the floating-ui path, not a new one)
- Round-trip the org file: `:QUERY:` lines readable, no drawer noise

## Risks

- **The `:QUERY:` migration is the risky half.** It rewrites persisted
  user data in the source-of-truth file. Land it behind the
  accepts-both-shapes parser and verify against a copy of `ACME.org`
  before touching the real one.
- Replacing the tag clause's editor changes a component that has its own
  validation path (`onValidate` rejecting unknown tags). Preserve the
  rejection behaviour or move it into the picker.
- `SearchClauseRow` is where the popover-clipping saga started; its two
  popovers now carry `anchorEl` and outside-click exemptions. Consolidate
  onto the picker rather than leaving a third variant behind.

## Follow-on

O3 (selection & batch operations) reuses this picker for batch-move.
Nothing else in the queue depends on O2.
