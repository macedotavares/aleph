# Plan: Decoration contract + property-def decoration (R0 + R1)

## Context

This plan executes audit items **R0** (foundational) and **R1**
(critical user-visible) from `docs/architecture-audit.md`. They ship
together because R0 alone is invisible; R1 alone perpetuates drift.

- **R0** — Define an explicit decoration contract on the row primitive.
  Today, `OutlineItem` accepts ~14 context-shaped props
  (`calendarMeta`, `informational`, `disableMorph`,
  `belowSlotAppend`, `rowExtrasAppend`, `parentIsCalendarBlock`, …)
  added ad-hoc as features arrived. There's no central concept of
  "what affordances does this block expose, and how are they
  configured?"
- **R1** — Property definitions render via the row primitive
  *everywhere*. Today `TagView`'s schema panel hand-builds rows
  (`PropertyDefinitionsList`, `TagView.tsx:99–234`) with a type chip
  the rest of the app never sees. The same property def under the
  Properties anchor renders as a plain `OutlineItem` with no type chip
  at all. This is the violation the user flagged that triggered the
  audit.

**Spec / rule alignment:** CLAUDE.md §10 ("decorate, don't
duplicate"). The audit's V1 (PropertyDefinitionsList) and V2 sketch
the symptoms; this plan attacks the cause.

---

## Goal

After this PR:

1. There is **one** row primitive (`OutlineItem`) for every block
   surface in the outliner-shaped views, with affordances driven by an
   explicit, typed `Decoration` value.
2. Block-kind detection is centralized in **one** helper
   (`useBlockKind`).
3. Property definitions surface the type chip + multi flag everywhere
   they appear — Properties anchor, TagView schema panel, references
   panels, hoisted view, search results.
4. `TagView`'s `PropertyDefinitionsList` is gone, replaced by
   `OutlineItem` calls with a property-def decoration set.
5. The "+ Add property" affordance is preserved (it's a creation row,
   not a block row — handled separately).

Out of scope (deferred to later items):
- R2 (date-pill unification) — depends on R0 but independent of R1.
- R3 (formatBlockLabel cross-cutting) — no dependency.
- R4–R7 — later.
- Tag inheritance (tag/property roadmap Stage 7) — no dependency.

---

## Design — the decoration model

### Block kind, computed once

A new helper, `getBlockKind(block, placement, ancestors)` →
`BlockKind`:

```ts
type BlockKind =
  | { kind: 'regular' }
  | { kind: 'search' }
  | { kind: 'property-definition' }
  | { kind: 'calendar-year' | 'calendar-month' | 'calendar-day' }
  | { kind: 'anchor', anchor: 'root' | 'library' | 'days' | 'tags' | 'properties' }
```

Detection rules:
- `block.id` matches an anchor UUID → `'anchor'`.
- `block.kind === 'search'` → `'search'`.
- Any ancestor ID equals `DAYS_BLOCK_ID` → calendar variant by depth
  (year/month/day).
- `placement.parent_id === PROPERTIES_BLOCK_ID` → `'property-definition'`.
- Default → `'regular'`.

Live in `packages/desktop/src/lib/block-kind.ts`. Pure function;
ancestor chain comes from the same source the references panel uses.

### Decoration shape

```ts
interface Decoration {
  // Bullet variant — drives the BlockBullet rendering.
  bullet: 'block' | 'calendar-readonly' | 'anchor'
  // Override the displayed content. When set, the row renders a
  // read-only label instead of contentEditable. Used for calendar
  // blocks (Friday, 8 May) and anchor titles.
  contentLabel: string | null
  // Trailing chips rendered after the content, before tags. Each chip
  // is a self-contained component; ordering is the array order.
  trailingChips: ReactNode[]
  // What to expand under the row when collapsed=false. Empty array
  // means no inline expansion at all (sidebar lightweight mode in
  // future); ordering is render order.
  belowSlots: Array<'children' | 'properties' | 'references' | 'portal'>
  // Whether the row participates in motion (shared layoutId etc.).
  // False for informational copies (references panel entries).
  motion: boolean
  // Whether the bullet is hoist-clickable. False for anchors that
  // shouldn't be hoisted away from their canonical location.
  hoistable: boolean
}
```

Three sources combine into the final `Decoration`:

1. **Default for kind** — `defaultsFor(blockKind)` returns the
   per-kind base. Same block in any context starts here.
2. **Context overrides** — pass a partial `Decoration` to override
   per-call needs (`informational: true` → `motion: false`,
   `belowSlots: []`).
3. **Block-specific computation** — e.g. property-def trailing chips
   need the property's type, fetched from `usePropertyDefinition`.

A new hook `useBlockDecoration(block, ancestors, overrides?)` does the
combine. Inside, it calls `useBlockKind`, `useBlockProperties` (for
property defs), etc., and assembles the final `Decoration`. Pure
React, no async.

### Defaults (initial set)

| Kind | bullet | contentLabel | trailingChips | belowSlots | motion | hoistable |
|---|---|---|---|---|---|---|
| `regular` | `block` | null | tags-driven | children, properties, references, portal | true | true |
| `search` | `block` | null | (search-node config affordance) | search-config, children, references | true | true |
| `property-definition` | `block` | null | **TypeChip, MultiFlag** | children, references | true | true |
| `calendar-year/month/day` | `calendar-readonly` | formatted label | none | children | true | true |
| `anchor` | `anchor` | block.content | none | children | true | false |

The `property-definition` row is the heart of R1: the type chip is
declared on the kind's default decoration, so any place that renders
this kind via `OutlineItem` gets it for free.

### Trailing chip components

- **`<TypeChip propertyId>`** — the existing `<select>` pattern from
  `TagView`'s `PropertyDefinitionsList`, extracted as a standalone
  component. Reads the property's current type via
  `usePropertyDefinitions`; on change, calls
  `localDataService.updatePropertyDefinition`.
- **`<MultiFlag propertyId>`** — toggle for the `multi` field. Today
  there's no UI for this anywhere; this PR introduces it via the
  decoration. Tiny pill: `[1]` or `[*]`.

Both live in `packages/desktop/src/components/decorations/`.

### What `OutlineItem` becomes

`OutlineItem`'s prop signature shrinks:

```ts
interface OutlineItemProps {
  item: BlockWithPlacement
  parentBlockId: string
  parentPlacementId?: string | null
  grandparentBlockId: string | null
  siblings: BlockWithPlacement[]
  selfIndex: number
  ancestorIds: string[]
  onHoist: (...) => void
  // New: optional per-call overrides. Defaults derive from block kind.
  decorationOverrides?: Partial<Decoration>
  // collapseKey, rowExtrasAppend, belowSlotAppend, informational →
  // either fold into Decoration or keep as-is for one PR; see "Phasing"
}
```

The body uses `useBlockDecoration(item.block, ancestors,
decorationOverrides)` and renders by reading the resulting
`Decoration` instead of the scattered props. The calendar-block
rendering branch (currently lines 1325–1378) becomes the natural
output of `bullet: 'calendar-readonly' + contentLabel: …`.

The `informational` flag becomes a shorthand override that sets
`motion: false, belowSlots: []`. `disableMorph` folds into `motion`.
`belowSlotAppend` / `rowExtrasAppend` stay as-is (they're append-only
slots, not affordances).

---

## Phasing

Three phases in one PR. Each phase compiles + typechecks + tests pass
before the next starts.

### Phase A — Land the contract (R0 plumbing)

1. **Define `BlockKind`** in `packages/shared/src/types/block.ts` and
   `getBlockKind` in `packages/desktop/src/lib/block-kind.ts`.
2. **Define `Decoration`** in `packages/desktop/src/lib/decoration.ts`
   along with `defaultsFor(kind)`. No runtime use yet.
3. **Implement `useBlockDecoration`** in `packages/desktop/src/hooks/`.
   No callers yet.
4. **Add `decorationOverrides?` to `OutlineItem`** but don't consume
   it yet — type-only addition.

At the end of Phase A: types + helpers exist; nothing renders
differently. Verifiable via typecheck.

### Phase B — `OutlineItem` consumes the decoration internally

5. **Inside `OutlineItem`**, compute `decoration =
   useBlockDecoration(...)`. Don't change rendering yet — assert in a
   dev-only check that the decoration agrees with the existing
   prop-driven rendering for known kinds (regular + calendar). One
   `console.error` if they diverge.
6. **Rewire calendar branching** to use
   `decoration.bullet === 'calendar-readonly' && decoration.contentLabel`
   instead of `isCalendarBlock` / `calendarLabel`. The
   `calendarMeta` prop stays for now (call sites still pass it; we
   don't migrate consumers in this phase).
7. **Refactor decoration-shaped flags** (`informational`,
   `disableMorph`) into `decorationOverrides` semantics inside
   OutlineItem. Keep the legacy props as accepted shorthand:
   `informational ? { motion: false, belowSlots: [] } : {}`.

At the end of Phase B: `OutlineItem` is decoration-driven internally.
External API unchanged. Existing call sites work as before.

### Phase C — Property-def decoration + TagView migration (R1)

8. **Implement `<TypeChip>` and `<MultiFlag>`** as standalone
   components in
   `packages/desktop/src/components/decorations/TypeChip.tsx` and
   `MultiFlag.tsx`. Pull the existing logic from
   `TagView.tsx:155–170` (the `<select>` block). Wire to
   `useTagProperties.updatePropertyType` / new
   `updatePropertyMulti`.
9. **Default for `property-definition`** in `defaultsFor` returns
   `trailingChips: [<TypeChip propertyId={block.id} />, <MultiFlag
   propertyId={block.id} />]`.
10. **Replace `TagView`'s `PropertyDefinitionsList`** with a
    `<TagSchemaList>` that maps each `tagProperty` to an `<OutlineItem>`
    plus a remove-from-schema button. The remove button is the only
    *schema-context-specific* affordance; it goes through
    `rowExtrasAppend` (existing slot). The `+ Add property` row stays
    as a separate creation surface (it's not a block row; it's an
    `AddBlockRow`-style affordance with a type select).
11. **Property-def hoisted view** — when a user hoists into a
    property def, the type chip + multi flag should appear in the
    hoist title context. The hoisted-row render path also goes
    through `OutlineItem` for body, so trailingChips flow naturally;
    the title (`HoistTitle` in `Outliner.tsx`) needs a parallel
    decoration application — call `useBlockDecoration` and render
    `decoration.trailingChips` next to the title.
12. **Verify** the type chip surfaces in:
    - TagView schema panel (post-migration).
    - Properties anchor outline (hoist into Properties — every child
      property def has the chip).
    - References panels (when a property def appears as a reference).
    - Hoisted view of an individual property def.
    - Search results that include a property def.

At the end of Phase C: V1 closed. Audit's `R1` marks
`(✅ shipped <date> <commit>)`.

---

## Files most touched

New:
- `packages/shared/src/types/block.ts` — add `BlockKind` discriminant
  type.
- `packages/desktop/src/lib/block-kind.ts` — `getBlockKind` pure fn.
- `packages/desktop/src/lib/decoration.ts` — `Decoration`,
  `defaultsFor`.
- `packages/desktop/src/hooks/useBlockDecoration.ts`.
- `packages/desktop/src/components/decorations/TypeChip.tsx`.
- `packages/desktop/src/components/decorations/MultiFlag.tsx`.

Touched:
- `packages/desktop/src/components/OutlineItem.tsx` — internal
  consumption; calendar branching rewritten on top of the
  decoration; legacy props mapped into overrides.
- `packages/desktop/src/components/TagView.tsx` — remove
  `PropertyDefinitionsList`, `PropertyNameEditor`; add a thin
  `TagSchemaList` that emits `OutlineItem`s plus the +Add row.
- `packages/desktop/src/components/Outliner.tsx` — `HoistTitle` reads
  `useBlockDecoration` for trailingChips on the title.

Removed:
- `PropertyDefinitionsList` and the `PropertyNameEditor` subcomponent
  in `TagView.tsx`. The contentEditable name editing comes from
  `OutlineItem`'s default content area — same DOM, same caret
  behavior, fully consolidated.

CSS:
- Drop `.tag-schema-row`, `.tag-schema-name`, `.tag-schema-rename-error`,
  `.tag-schema-type-select`, `.tag-schema-add` (where unused after
  migration). Audit before deleting — `+ Add property` may still want
  some.

---

## Verification

### Typecheck / build
- `pnpm -r typecheck` clean after each phase.
- `cargo check` clean (no Rust changes expected).
- Existing Rust tests still pass.

### Manual end-to-end
1. **Property defs in TagView** show type chip + multi flag as
   trailing chips on each row. Renaming via inline contentEditable
   still works (it's the standard `OutlineItem` content edit).
   Removing from schema (the wrapper button) still works.
2. **Properties anchor**: hoist into Properties. Every child shows
   the type chip. Editing a chip changes the type for the property
   wherever it appears (just like before).
3. **References**: reference a property def from somewhere; open the
   def's references panel; the entries render with the type chip in
   the listed-block path too.
4. **Calendar tree** still renders day/month/year as read-only
   formatted labels — proves the calendar refactor in Phase B
   didn't regress. Density dots, expand/collapse all work.
5. **Search node** still works (`block.kind === 'search'` is
   detected via `getBlockKind`, decoration default is the search
   variant).
6. **Type chip cross-tag effect** — already documented from V1: a
   property def is workspace-global. Changing its type from any
   tag's schema row changes it everywhere. After this PR, the same
   is true from any *other* surface (Properties anchor, references
   panel). Confirm explicitly so it's not a regression surprise.

### Org file round-trip
- Edit a property def's name via the `OutlineItem` content
  editor → org file rewrites the def block's heading. Re-load app →
  state preserved.
- Change a property def's type via the chip → no change to the org
  file's property-def block content (type lives in
  `:TYPE:` drawer property on the def block) → confirm drawer
  rewrites correctly.

### New tests
- `getBlockKind` unit tests — one per kind, including edge cases
  (anchor IDs, day blocks at depth 3, property defs by parent_id).
- `defaultsFor` snapshot of trailing-chip identity per kind (don't
  assert React tree; assert types/marker presence).

---

## Risks & rollback

**Risk:** `OutlineItem` is large; rewiring calendar branching has
non-zero regression risk (cursor handling, motion, the tags-input
overlay). Phase B's dev-only assertion (step 5) catches kind/decoration
divergence early.

**Risk:** TagView migration might miss subtle behaviors of
`PropertyNameEditor` (the contentEditable + collision-check for name
collisions). The collision check belongs on the underlying
`updatePropertyDefinition` path, not the editor — verify that path
preserves the user-facing collision error.

**Rollback:** the change is structural but per-phase reversible. Each
phase compiles independently. If Phase C surfaces a regression, revert
to end of Phase B (decoration system landed but no consumer
migrated); land R1 as a follow-up.

---

## What this unblocks

After this PR, R2 (date pill unification) becomes a small change: a
`DateValueDecoration` registered for the `propertyType: 'date'` case
on property-value rendering, plus reuse from search-clause editors.
R3 (`formatBlockLabel`) becomes natural too — it's the
`contentLabel` field of the calendar decoration generalized.

The decoration system is the missing primitive that makes the rest of
the audit's backlog tractable.

---

## Estimated effort

Claude-Code-paced, single PR:
- Phase A: S
- Phase B: M (calendar rewrite is the riskiest piece)
- Phase C: M (TagView migration + HoistTitle update + verification)

Plan-to-merge: one focused multi-step session.
