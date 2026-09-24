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
