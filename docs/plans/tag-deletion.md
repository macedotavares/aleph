# Plan: deleting a tag

> Stage 8 of the tag & property outline program
> ([`tag-property-outline.md`](./tag-property-outline.md)), decision #9.
>
> Written 2026-09-24.

---

## The decision, already locked

> **9 — Deleting a tag warns, then strips.** Deleting the tag block removes
> the tag from every block carrying it, after a confirmation naming the
> count ("#album is on 12 blocks"). Property values those blocks hold are
> kept as ad-hoc.

## What happens today

Nothing, twice over.

There is no delete-tag operation in the codebase — `addTag`, `removeTag`
and `renameTag` exist; no counterpart deletes one. And deleting the tag
BLOCK, which the Tags anchor now lets you do since it became an ordinary
outline, does not delete the tag: `block_tags` still names it on every
carrier, so the loader's pass 4 (`syncTagTemplate` over
`SELECT DISTINCT tag FROM block_tags`) calls `findOrCreateTagBlock` and
the row is back after the next org sync.

So a user can delete a tag, watch it disappear, and find it again later.
That is worse than not offering the gesture.

## Where a tag's name is written down

`renameTag` is the existing census, and it is the one to match — a delete
that misses a table is a rename that misses a table, with no way to spot
it afterwards.

| Table | What it holds | On delete |
|---|---|---|
| `block_tags` | one row per carrier | deleted |
| `tag_properties` | the schema binding, per property | deleted |
| `block_properties` (`source = 'tag'`) | the per-block property rows the binding seeded | **see below** |
| `blocks` / `placements` | the tag block under the Tags anchor, with its `Fields` and `Template` containers | trashed |
| `block_search_queries.query_json` | `{"kind":"tag","tag":"…"}` filter nodes | **left alone — see below** |

### The property rows are the interesting case

"Kept as ad-hoc" already has a spelling in this codebase.
`removeTagProperty` does exactly this when a single binding goes away:

```sql
DELETE FROM block_properties WHERE … AND id NOT IN (SELECT property_id FROM block_property_values)
UPDATE block_properties SET source = 'trashed' WHERE … source = 'tag'
```

A property with no value is noise once its schema is gone, so it goes. A
property the user typed a value into is theirs, so it stays and stops
claiming to come from a schema. `'trashed'` is a poor name for "orphaned
from schema" but it is the established one, and the only reader —
`OutlineItem`'s `properties.filter(p => p.source === 'tag' || …)` — treats
anything that is not `'tag'` as ad-hoc. Same semantics, same spelling, no
third vocabulary for one idea.

Deleting a tag is that, for every binding at once.

### Saved queries are left alone, and counted

A rename can rewrite a saved query because the tag still exists under a
new name. A delete has nothing to rewrite to. The options were to strip
the filter node, or to leave it naming a tag that no longer exists.

**Leave it, and say so in the confirmation.** Stripping a node silently
edits a query the user wrote, and a two-clause filter would quietly widen
to a one-clause filter returning far more than it did — the kind of change
nobody notices until the results are wrong. A filter naming a dead tag
returns nothing, which is visible and fixable in the search node itself.

So the confirmation names both numbers:

> Delete **#album**?
> It is on **12 blocks**, and **2 search nodes** filter on it.
> The tag is removed everywhere. Property values are kept.

When a count is zero its clause is dropped; a tag on nothing at all gets a
plain confirm, not a sentence about zero blocks.

## Undo comes for free, and that is the design

Decision #11 asks for undo across everything this program touches. A tag
delete needs no new `Command` kind, because the store already inverts
every piece of one:

| Pushed | Inverse the store already has |
|---|---|
| `removeTagProperty` × bindings | `addTagProperty` — re-seeds the block rows, flipping `'trashed'` back to `'tag'`, values intact |
| `removeTag` × carriers | `addTag` |
| `trashBlock` (the tag block) | `restoreBlock` |

Pushed in that order, so the reverse replay runs restore → re-tag →
re-bind. The order is load-bearing: `addTagProperty` seeds rows on
*currently tagged* blocks, so the tags have to be back before the
bindings are.

The work happens in one service call and one transaction; the commands are
pushed afterwards as already-applied, which is the same shape
`recordDeletePlacementOrTrash` uses.

## Shape

**`packages/shared`** — `TagUsage { blockCount: number; searchNodeCount: number }`.

**Service** (`electron/main/services/blocks.ts`):
- `getTagUsage(ctx, tag): TagUsage` — for the confirmation.
- `deleteTag(ctx, tag): { carriers: string[]; bindings: string[]; tagBlockId: string | null }`
  — one transaction, returns what the caller needs to record the inverse.

**UI**: deleting a row whose placement parent is the Tags anchor routes to
a confirm dialog and then to `deleteTag`, instead of to
`recordDeletePlacementOrTrash`. Everywhere else is untouched.

## Tests

Unit, in `services/blocks.test.ts`:

- a tag on three blocks: all three lose it, the tag block is trashed, and
  `SELECT DISTINCT tag FROM block_tags` no longer names it — so the
  loader's pass 4 cannot resurrect it.
- a bound property with a value survives with `source = 'trashed'`; one
  without a value is gone.
- `tag_properties` rows for the tag are gone; another tag's binding to the
  same property definition is untouched.
- the property DEFINITION itself survives — it lives under the Properties
  anchor and may be bound elsewhere.
- `getTagUsage` counts carriers and search nodes.

End-to-end, in a new `e2e/tag-deletion.spec.ts`:

- delete a tag from the Tags page: the confirmation names the count, the
  tag disappears from the carrying block's row, and it does not come back
  after the workspace reloads. The reload is the assertion that matters —
  it is the half that is broken today.
- undo puts the tag back on every block it was on.

## Acceptance

- A tag deleted from the Tags page stays deleted across a reload.
- Cmd+Z restores it, with its schema bindings and its blocks' values.
- The org file loses the `:album:` markers on every carrier and the
  `*** album` heading under Tags, and nothing else moves.

---

## Replace with another tag (planned 2026-10-18, autopilot)

TASKS.md, Properties & tags: "When a tag in use is deleted, the warning
offers to replace it with another tag." Your answers settle what a replace
does: it merges as a rename does (2026-10-08), the old tag's Template
copies nobody edited go with it and the new tag's Template is copied on
(2026-10-18), and the rest as a rename does it (Claude's note of
2026-10-18).

### What it does, in one write

`replaceTag(ctx, old, next)` in `services/blocks.ts`, one transaction:

1. **Carriers.** Each block carrying `old` carries `next` in its place,
   its `block_tags` row kept where it lacked `next` (its time stays), and
   dropped where it had both.
2. **Template copies.** A copy of `old`'s Template under a carrier
   (`template_tag = old`) whose text still equals its source's (the
   "unedited" test template sync already uses, `blocks.ts`) is trashed; an
   edited one stays, its `template_tag` cleared, the row's own now. Then
   each carrier that lacked `next` gets `next`'s Template seeded, as
   `addTag` seeds it (`broadcastTemplate`).
3. **Fields.** Values are kept by definition. For each field `old` binds,
   by name: where `next` binds a definition of that name, each carrier's
   values move to it (`block_property_values` re-keyed to the carrier's
   row for the new definition); a definition both tags bind needs no
   move. A field `next` lacks keeps its values as ad-hoc keys, as a
   delete leaves them (`source = 'trashed'`, Ad-hoc keys).
4. **Saved queries**: rewritten as a rename rewrites them
   (`rewriteSavedQueries(db, 'tag', 'tags', old, next)`), a list that held
   both keeping one.
5. **Lineage.** A tag that extends `old` extends `next` (`tag_extends`
   re-pointed), unless that is `next` itself or would close a loop, which
   drops the link; `next` keeps the tags it extends.
6. **Links.** A link to `old`'s block, in any block's text or a value's
   ref, points at `next`'s block, its label `next`'s name.
7. **Marks.** `:TRAILS:`, `:CLIPPINGS:` and a tag's `:CHILDREN:` naming
   `old` move to `next` (a mark is one tag at most, so `old` holding it
   means no other tag does); `old`'s own `:CHILDREN:` setting goes to
   `next` unless `next` has one. `old`'s colour and task setting go with
   it, and the boxes reconcile (`reconcileBoxes`, T9).
8. **The old tag's block** is trashed with its `Fields` and `Template`, as
   `deleteTag` trashes them, and the carriers are refiled
   (`reconcileLibraryFiling`).

### Undo

One step. The call returns a receipt of every row it changed, as they
were (the carriers' tag rows, the copies trashed and the ones cleared,
the seeded copies' ids, the values re-keyed, the queries' JSON, the
lineage and mark rows, each relinked text, the trash rows), and
`undoReplaceTag(receipt)` puts them back; `redoReplaceTag(receipt)`
replays with the same ids, as a paste's receipt does
(`docs/plans/rows-on-the-clipboard.md`). A new command kind,
`replaceTag`, in the history store.

### The warning

The delete's dialog gains **Replace with…** beside Delete: a press opens
the tag picker (D21) anchored to it, the tags but `old`, typing a new
name offering "Create #name"; a pick turns the dialog's confirm into
"Replace with #name" and its text into what the replace does ("Its 12
blocks take #name; 2 search nodes filter on #name instead"). Cancel
keeps everything.

### Questions before code

1. **A field of the same name and another type** (a `date` that is a Date
   on `old` and Text on `next`): move the values as they are written,
   which a Text field shows as typed and a Date field reads where it can;
   or leave them as ad-hoc keys, as for a field `next` lacks.
   Recommended: leave them ad-hoc, since a value read under another type
   can change meaning.
2. **A copy of `old`'s Template on a block that also carries `next`**,
   unedited: trashed as any other (recommended, your answer read
   literally), or kept because the block keeps a tag it had.

**Your answers, 2026-10-18**: (1) a field of the same name and another
type leaves its values as ad-hoc keys, as for a field `next` lacks;
(2) an unedited copy of `old`'s Template is trashed on a block that also
carries `next`, as on any other.

### Tests

`blocks.test.ts`: each step on its own (carriers with and without
`next`, copies edited and not, a field moved, one left ad-hoc, a query
rewritten, a lineage link re-pointed and one dropped, a link relabelled,
a mark moved), the receipt's undo equal to the state before and its redo
to the state after; `org-writer.test.ts`'s random walk gains a replace.
`e2e/tag-deletion.spec.ts`: Replace with… from the Tags page, the file
and the outline after, one undo back.

### Replace with another tag, as built (2026-10-19, autopilot)

- **One write**: `replaceTag(ctx, old, next)` in `services/tag-replace.ts`,
  one transaction through the services each part has (`addTag`,
  `trashBlock`, `setSearchQuery`, `setTagExtends`, `updateBlock`,
  `rebindPropertyValueRef`, the marks' setters, `deleteTag`). A name typed
  in the picker makes the tag first.
- **The undo, built differently**: the plan named a receipt with its own
  undo and redo. The receipt here says what each part did in the shapes
  the history's existing commands take, and `recordReplaceTag` records
  them as applied, in order, as `recordDeleteTag` records a delete, so one
  undo runs them back in reverse and a redo replays them. One new command
  kind, `clearTemplateMarks`, for the edited copies kept as their rows'
  own (`clear_template_marks`, `restore_template_marks`).
- **Fields**: a definition is one per name, so a field of the same name on
  both tags is one definition and its values stay where they are; a field
  `next` doesn't bind keeps its values as ad-hoc keys, as the delete leaves
  them. Your first answer (a field of the same name and another type) has
  no case to meet while names are unique.
- **An unedited copy**: its text its source's, no row of yours under it,
  one place, no value pointing at it, through its whole copied subtree, as
  the cascade from a Template judges a copy.
- **The dialog**: `ConfirmDialog` gains `other`, an action at its left, as
  a Mac dialog keeps an alternative apart. "Replace with…" (shown when the
  tag is in use) opens the shared picker (D21) on the tags but this one,
  with "Create #name" for a name typed; a pick turns the title, the
  sentences and the confirm into the replace's ("Replace #album with
  #disco?", "Its 2 blocks take #disco", "Replace with #disco", the
  accent's button where the delete's is red), and the button into "Another
  tag…". A popup anchored in a dialog stacks above its backdrop
  (`PortaledAutocomplete`). States and motion: the picker opens and closes
  as every picker does (D15's pop); the dialog's words and buttons change at
  once (motion rule 6).
- **Tests**: `tag-replace.test.ts` (each part, a new name, the file loading
  back to itself, the refusals); `org-writer.test.ts` (a replace in the
  tag sequence and in the random walk); `e2e/tag-deletion.spec.ts`
  (Replace with… from the Tags page, the file after, one undo back).
