# P3 — Tag changes without a row per block

`docs/roadmap.md`, phase 1, P3: "A tagged block's empty field rows are
stored (`block_properties`), so a binding or an Extends change writes to
every block the tag reaches. Deriving a block's fields from its tags as it
is read, and storing rows only for values, makes those one write." With it:
set-based SQL for the per-block work that stays. `TASKS.md` adds deleting a
tag, which scans every block's text once per carrier. The phase's goal: "a
read or a write costs what it touches." Planned 2026-10-05.

**Status: shipped 2026-10-05.** As planned, with what the build found:

- The template broadcast's growth was the full-text index. Each inserted
  row was a commit of its own and an FTS5 entry through a trigger, about
  25 µs each, against well under one for rows indexed in bulk. The
  broadcast (`services/template-broadcast.ts`) runs in one transaction,
  inserts in two statements with both indexes' triggers at rest, and
  indexes the new rows in one statement per index (`services/full-text.ts`);
  V35 gave `blocks_fts`'s triggers the pause V31 gave Cmd+F's, and fires its
  update trigger on `content` alone. A new copy goes right after the copy
  of the Template row before it, or first: the same place as before for a
  row added at the top, the middle or the end.
- An Extends change and a deletion asked each block for its box even when
  no tag sets tasks; with no `tag_tasks` row they ask nothing, and an
  Extends change seeds Templates only when some tag up the lineages has one.
- Trashing the definition a task setting maps onto leaves the setting naming
  options that are gone, settled only at the second save. It predates P3
  (filed in `TASKS.md`); `kept-index.test.ts`'s trashed-definition case uses
  a field of its own.

At 25,000 blocks (`pnpm test:perf`, 2026-10-05): binding a field and an
Extends change under a millisecond at N and 2N, their saves as cheap as a
one-row edit's; a Template row over 17,500 blocks 217 ms (5.7 s before);
deleting a tag with 7,500 carriers 671 ms (12.2 s), linear; a load 0.96 s; a
block's properties read 26 µs.

## Answered (Miguel, 2026-10-05)

1. **A block's fields are derived from its tags when it is read.** Stored
   rows hold values. Binding a field, unbinding one and changing Extends are
   one write each, and nothing per block.
2. **Templates stay real copies**, written set-based. A Template row is a
   heading on every block that carries the tag, as live templates mean, and
   the file shows what the outline shows.
3. **× on a tag's field in one block keeps its detach, and the file records
   it.** Today the detach lives only in the index: the next rebuild, or any
   tag change that reaches the block, brings the field back.

## Measured

`pipeline-perf.test.ts`'s tagged workspace (twenty tags, four blocks in ten
tagged `t0`, three `t1`), 2026-10-05, in Node on the author's Mac, one run.
The save is `OrgWriter.render()` right after the operation.

| Operation | 10,000 blocks | 25,000 blocks |
| --- | --- | --- |
| Bind a field to `t0` (0.4 N blocks) | 406 ms, save 93 ms | 986 ms, save 233 ms |
| `t1` extends `t0` (0.3 N) | 524 ms, save 48 ms | 1,311 ms, save 156 ms |
| A Template row on `t0` (0.7 N, `t1` below it) | 1,826 ms, save 132 ms | 5,740 ms, save 355 ms |
| Delete `t1` (0.3 N carriers) | 2,456 ms, save 53 ms | 12,207 ms, save 180 ms |

- At 25,000 blocks the index holds 37,500 field rows, and 30,000 of them
  are empty.
- Binding and Extends are linear, at 0.1 and 0.17 ms a block reached. At
  100,000 blocks that is about 4 s and 5 s; the roadmap's "2.5 s over
  30,000" for Extends is about 5 s today. Each save after one re-renders
  every heading reached, since an inserted row marks its block, and the
  text comes out the same.
- A Template row is slightly superlinear: 2.5 times the
  blocks took 3.1 times as long. About 25 s at 100,000.
- Deleting a tag is quadratic. 2.5 times the carriers in a workspace 2.5
  times the size took five times as long, so 100,000 blocks would take
  minutes. `reconcileLibraryFiling` asks `standIns` for each carrier with no
  link index, and each ask reads every block's text.

## What it is

Four changes, in one PR:

1. **Derived fields.** No empty rows. A block's fields are read from its
   tags' bindings, and a row is stored when a value is.
2. **The hidden mark.** A tag field hidden on one block is a row of
   `block_hidden_fields` and a `:HIDDEN:` line in the block's drawer.
3. **The template broadcast, set-based.** It does the same work in bulk,
   with the same result.
4. **Deleting a tag reads the link index once.**

## The model

**A block's fields, as read.** For each tag of the block, in the order the
block got them, the tag's effective fields: inherited ones first, farthest
ancestor first, then its own in `Fields` order. Each field counts once, and
the fields the block hides are left out. Each one joins its stored row when
there is one. Then come the stored rows no tag of the block binds, in the
order they were created. The order is the tag's on every block, so
reordering a tag's `Fields` reorders every block's fields. Today a block
keeps the order its rows were seeded in.

The tag graph cache (`tag-lineage.ts`, `cached`) already gives each tag's
effective fields without the recursive view. The read stays near today's
64 µs, and the perf case "a block's properties read costs the same with
inheritance" holds it there.

**A field's row.** An empty field has no row. Its id, as the read hands it
out, is computed from the block and the definition (a name-based UUID,
`fieldRowId(blockId, propertyId)`), and the first value written creates the
row with that id. So the id the renderer holds, and every undo step that
names it, stays valid whether the row exists or not. Writing a value takes
the field's address (`{ id, blockId, propertyId }`, which a `BlockProperty`
already carries). Every other write names a value or a row that holds one,
and keeps its signature.

A row whose last value goes stays for the session, so an undo finds it,
and the next open drops it. That's `settleFieldSources`, which already
settles a `trashed` row that way. `kept-index.test.ts` holds the kept index
equal to a rebuild after it.

**A row's source, as read.** A field a tag of the block binds is `tag`. A
stored row no tag binds is `trashed` when it was stored as `tag`, because
it came through a tag that has since stopped binding it, and `adhoc`
otherwise. The next open turns such a `tag` row into `adhoc`, as a load of
the file would read it. So "No longer in tag schema" lasts the session, as
today. Unbinding writes nothing per block. `claimBoundFields` goes, because
the read decides the source.

**What stops writing per block.** `reconcileBlockFields` goes, and so do
its calls: applying and removing a tag, binding and unbinding
(`reconcileTagFields`, `addTagProperty`, `removeTagProperty`,
`removeSchemaProperty`), `setTagExtends`, `deleteTag`, and the load's
seeding pass (step 8). What stays per block is what the file holds: T9's
boxes and the Template copies.

**Readers.** `getBlockProperties` builds the list as above. Three other
readers change:

- `semantic-documents.ts` drops its `source != 'trashed'` filter. The next
  open already reads those values as ad hoc.
- `settleFieldSources` and `compact.ts` follow the new rules.
- `properties-anchor.ts`'s "in use" reads bindings and stored rows as
  today. Its meaning doesn't change.

Search doesn't change. Every field clause reads values
(`FILLED_VALUES_SQL`), and "is empty" means "no filled value", which a block
with no row already satisfies. The roadmap expected P3 to touch it; the
code shows it doesn't. The field picker's counts and the graph read values
too.

## The hidden mark

`block_hidden_fields (block_id, property_id, created_at)`, keyed by the
pair, in a new migration (`db/migrations/v34.ts`).

- × on a tag field deletes its values and its row, and writes the mark.
  The tray's "+ field" deletes the mark, and the field shows again, empty.
  × on an ad-hoc key works as today.
- A mark hides the field on that block whichever tag binds it. It stays
  until the field is added back, or until the block or the definition goes.
  While no tag of the block binds the field, the mark hides nothing and is
  still written, so a tag taken off and put back keeps the field hidden.
- **In the file**: `:HIDDEN:` in the block's drawer, the fields' keys
  space-separated as the value lines key them (`status`, or `status@<id>`
  when two names share a slug). It comes after `:REQUIRED:` and before the
  value lines. Reserved keys are upper case and property slugs lower case,
  so no property can collide with it. A key that names no definition is
  dropped at load, and a rename moves it as it moves a value's key (the
  writer's `keyHolders`).
- A mark on a trashed definition isn't written, since the definition isn't.
  The next open drops it, as a load would.
- The writer gets a trigger on the new table (`org-writer.ts`) and cases in
  `org-writer.test.ts`. `kept-index.test.ts` gets the trashed-definition
  case.
- The read returns hidden fields too, marked `hidden`, with no values.
  `BlockPropertiesSection`'s tray lists those, and its own computation from
  `useTagSchemas` goes. That one reads the tags' own bindings, so an
  inherited field removed from a block never reached the tray.
- A field hidden before P3 exists only in the index. It shows again once,
  at the first open, as it would at any rebuild today.

Undo for × stays out (`TASKS.md`, the undo-coverage entry: "the row and its
values, value blocks included, need a snapshot to come back"). The mark
makes the field's half of that one write; the values are the open part.

## The template broadcast

`syncTagTemplate` walks each tagged block, and for each one walks the
source subtree, looks up each copy, and places the new ones first among the
children (`ensureTemplateSeeded`, `promoteTemplateChildrenToTop`). The load
runs it for every tag in use.

The build profiles it first, because the superlinear growth has a
cause the code doesn't show. The set-based shape, for one source subtree:

1. One query finds the copies missing: the blocks at or below the tag,
   crossed with the source rows, minus the copies that exist (matched by
   `template_source_id`).
2. The blocks, placements and template marks go in bulk, with ids from a
   function registered on the connection.
3. Each block's positions for the new copies come from one read of every
   block's first child.

The result is the same rows in the same places, held by the existing
template tests. Editing a Template row (`blocks.ts:1615`) is one UPDATE
already. Deleting one (`cascadeTrashTemplateCopies`) gets profiled with the
rest and made set-based if it turns out to be per block.

The file still grows by about 200 bytes per block per Template row. That's
what the answer to question 2 keeps.

## Deleting a tag

`reconcileLibraryFiling` builds the link index once (`readLinkIndex`) when
it is given more than one block, and hands it to each `reconcileOne`. One
read of every block's text, where today there's one per carrier. With
`reconcileBlockFields` gone, the rest of `deleteTag` is a few statements
and the boxes.

## Left out

- Copying a Template row onto a block when it is first edited there
  (answered: real copies).
- Undo for × (above).
- An ad-hoc key with no value yet is left as it is today.
- Virtualizing the outline, the renderer's half of a Library this size
  (Parked in `TASKS.md`).

## Files

- `packages/shared/src/types/block.ts`: `BlockProperty.hidden`, the field
  address type, the renamed calls. Types first (rule §3).
- `packages/org/src/`: `:HIDDEN:` in `types.ts` (`RESERVED_KEYS`, the
  block's field), `parse.ts` and `serialize.ts`, with their tests.
- `electron/main/services/tag-fields.ts`: `reconcileBlockFields` goes; the
  derived read, `fieldRowId` and the row's creation come in.
- `electron/main/services/blocks.ts`: `getBlockProperties`,
  `addPropertyValue`, `addBlockProperty` and `removeBlockProperty` become
  `showBlockField` and `hideBlockField`, plus `addTag`, `removeTag`,
  `deleteTag`, the binding writes and `syncTagTemplate`.
- `electron/main/services/tag-extends.ts`, `tag-lineage.ts`
  (`claimBoundFields`), `library-filing.ts`, `semantic-documents.ts`,
  `tag-tasks.ts` (a value into a mapped field creates its row by the same
  rule).
- `electron/main/org-sync/`: `load.ts` (step 8 goes, `:HIDDEN:` read),
  `compact.ts` (`settleFieldSources`), `serialize-data.ts`, `org-writer.ts`
  (the trigger).
- `electron/main/db/migrations/v34.ts`, called from `index.ts`.
- `electron/main/ipc/registry.ts`, `src/lib/ipc.ts`,
  `src/services/local-data-service.ts`, `history/recorded-data-service.ts`,
  `history/history-store.ts`: the address and the renames.
- `src/hooks/useBlockProperties.ts`, `src/components/BlockPropertiesSection.tsx`,
  `src/components/outliner/useOutlinerDnD.tsx` (a value dropped on a field).
- Docs, in the same commit: `docs/spec.md` (binding, the detach, the
  drawer), `CLAUDE.md` serialization rule 1 (`:HIDDEN:` in the key order),
  `docs/roadmap.md` (P3 shipped, the P table), `TASKS.md`.

## Tests

- **Derived fields** (`tag-fields.test.ts`, replacing the reconcile cases):
  a tagged block reads its fields with no rows stored. Binding, unbinding
  and Extends leave `block_properties` untouched. The first value creates
  the row under the id the read gave out. An emptied row is gone after the
  next open. A field unbound with a value reads `trashed`, then `adhoc`
  after an open. The order follows `Fields` after a reorder.
- **The hidden mark**: × and "+ field" round-trip. The mark survives a
  load of the written file. It moves with a rename and with a slug
  collision. A tag taken off and put back keeps it. A trashed definition's
  mark is gone after the next open.
- `org-writer.test.ts`: the new table's cases, and a binding whose save
  renders the tag's own headings alone. `kept-index.test.ts`: the emptied
  row and the trashed definition's mark. `statements-once.test.ts` still
  holds.
- The tests that pinned per-block rows (`tag-inheritance`, `tag-deletion`,
  `tag-tasks`, `history-store`) move to the read.
- `pipeline-perf.test.ts` gains the four operations above, with these
  floors: a binding and an Extends change cost the same at N and 2N (under
  1.5 times), and their save stays under a one-row edit's three times. A
  Template row grows linearly and takes under a tenth of today's time.
  Deleting a tag grows linearly.
- e2e: a tagged block shows its fields. × hides one and the tray brings it
  back, and the hidden field stays hidden after a relaunch (today it comes
  back). The fields follow a reorder of the tag's `Fields`.

## Verification in the packaged app

`pnpm package`, relaunched (`pkill`, then `open`) against a copy of a real
workspace, never the live `~/Documents/evalspace/`. Tag a block and fill a
field. Bind a field on a busy tag and time the save in the log. Change a
tag's Extends. Hide a field, quit, relaunch, and check it stayed hidden. Add
a Template row on a busy tag. Delete a tag with many carriers. After each
step, the quit and idle full-render checks write no
`org-write-divergence.log`.
