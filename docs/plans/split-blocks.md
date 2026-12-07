# Splitting `services/blocks.ts` (CH3 step 4, backlog #78)

The fourth of CH3's large files, in the hotspot order of
[`../code-health-audit.md`](../code-health-audit.md) (The sizing):
[`services/blocks.ts`](../packages/desktop/electron/main/services/blocks.ts),
4,081 lines, 154 commits, hotspot 94,402, the largest file in the codebase.
Planned 2026-12-06 in a cloud session, read-only, for the Mac to run: a split
rewrites `eslint-suppressions.json`, `.jscpd-baseline.json`,
`.dependency-cruiser-known-violations.json` and `file-size-ceilings.json`,
which needs a session started with `ALEPH_GATES_OVERRIDE`, and a number that
rises needs the user's word (a `ratchet:` commit). The pattern is the
workspace-session split, `c57ff14`: code moved as it is, by script, each name
another module needs rewritten by the type checker's symbols, then formatted,
since a new file must match Prettier. Line numbers are on `main` at `7b80687`.

Nothing a person sees changes: no state, no motion, no string, no gesture.
**The SQL moves verbatim.** The statement cache (`db/statements.ts`) keys on
the statement's text, and the file's header says why its ordering clauses are
load-bearing (sibling order, the canonical placement's choice), so no
statement is reworded, joined or given a constant, even where
`sonarjs/no-duplicate-string` asks for one. The budgets in `audit/budgets.json`
count statements per gesture, which a move doesn't change; the Mac runs them
once after the last step to see them unchanged.

## What the file holds

Fifteen concerns, one after another, behind one header that lists six of them:

| Lines | Concern | Size | Over a gate |
|---|---|---|---|
| 130–141 | `scalar`, `rawRows`: a pluck and a raw read through the statement cache | 12 | |
| 148–430 | Tag blocks and their templates: `getBlockTags`, `findTagBlock`, `findOrCreateTagBlock`, `getTagContainer`, `ensureTagContainer`, `resolveTagForTemplateBlock`, `syncTagTemplate`, `seedLineageTemplates`, `deepCopySubtree`, `copiesUnder` | 280 | |
| 437–846 | A tag on rows: `addTag`, `removeTag`, `removeTagFromBlocks(Steps)`, `putTagBack(OnBlocks/Steps)`, `renameTag`, `getTagUsage`, `deleteTag(Steps)`, `tagCarrierCount` | 410 | |
| 863–1002 | A rename's rewrite of saved searches' filters: `rewriteFilterField`, `filterNamesField`, `visitFilterNodes`, `stringifyStable`, `rewriteSavedQueries` | 140 | `visitFilterNodes`, cognitive 20 |
| 1021–1136, 1389–1392, 1439–1559 | A result row's shape: `SEARCH_ROW_SELECT`, `toSearchItem`, `canonicalizeSearchHits`, `inOutline`, `decorateSearchItems`, `valueHolders`, `getBlockRow(s)` | 280 | `decorateSearchItems`, cognitive 20 |
| 1143–1432 | The link picker's search and the recent rows: `searchBlocks`, `nearPickerRows`, `tagsNamed`, `pickerHits`, `carriersOf`, `searchRowsFor`, `recentBlocks`, the `PICKER_*` constants | 280 | |
| 1570–1681 | Reads and counts: `getBlock`, `getRenderingCount`, `getPlaceCount`, `getPlacementCount`, `getReferenceCount`, `findPropertyOwner`, `existingBlocks` | 110 | |
| 1690–2095, 4071–4081 | A block's writes: `setBlockNote`, `setTaskState`, `createBlock`, `updateBlock`, `markTextEdit` | 420 | `createBlock` 114 lines; `updateBlock` 222 lines, complexity 49, cognitive 39; `setTaskState` cognitive 16 |
| 2102–2308 | Linking a mention: `createLinkTarget`, `linkUnlinkedMention`, `spliceFirstWholeWord` and its whole-word helpers | 210 | `findFirstWholeWord`, cognitive 23 |
| 2316–2415 | A tag's window of rows: `readTaggedWindow`, `taggedRows` | 100 | |
| 2421–2701 | A tag's schema: `getTagSchema`, `getTagFieldIds`, `addTagProperty`, `removeTagProperty`, `removeSchemaProperty`, `updateTagPropertyRequired`, `reorderTagProperties`, `getMissingRequiredProps`, `searchTags`, `getTagsWithProperties` | 280 | |
| 2723–3227 | A node's values: `getBlockProperties`, `addPropertyValue`, `rebindPropertyValueRef`, `show/hide/unhideBlockField`, `removePropertyValue`, `reorderPropertyValues`, the value suggestions | 500 | `getBlockProperties` 155 lines, complexity 23, cognitive 36 |
| 3233–3477, 3812–3900 | Property definitions: `findOrCreate/create/update/deletePropertyDefinition`, `getPropertyDefinition(s)`, `getOptionsContainer`, `ensureOptionsContainer`, `readDeclaration`, `liveVariable`, `assertFieldNameFree` | 330 | `updatePropertyDefinition` complexity 25, cognitive 16 |
| 3492–3809 | Typed field rows under a `Fields` block: `reconcileTagFields`, `bindTypedFieldRow`, `unbindTypedFieldRow`, `searchFieldCandidates`, `fieldsParentOf(Placement/sParentsOfBlock)` | 320 | |
| 3912–4062 | The Calendar's dates: `getOrCreateToday`, `peekToday`, `getOrCreateDate`, `findDate`, `findOrCreateCalendarChild` and their helpers | 150 | |

## The seams

One module per concern, flat under `electron/main/services/` beside the ones
`blocks.ts` already imports. No name is taken: each file below is new.

| # | New file | Moves | Lines, about | Uses, of these |
|---|---|---|---|---|
| 1 | `sql-rows.ts` | The read helpers, once for this file, `placements.ts` and `clone-rule.ts` (below, The read helpers) | 50 | |
| 2 | `query-rewrite.ts` | The rename's rewrite of saved searches | 160 | 1 |
| 3 | `calendar-dates.ts` | The Calendar's dates | 165 | |
| 4 | `mention-links.ts` | Linking a mention | 215 | 1 |
| 5 | `block-reads.ts` | Reads and counts | 125 | 1 |
| 6 | `result-rows.ts` | A result row's shape, with the row clone's `blockOfRow` and `placementOfRow` | 280 | 1 |
| 7 | `block-search.ts` | The picker's search and the recent rows | 285 | 1, 6 |
| 8 | `tagged-window.ts` | A tag's window of rows | 110 | 1, 6 |
| 9 | `property-definitions.ts` | Property definitions; `readDeclaration` and `liveVariable` exported for 11 | 330 | 1, 2 |
| 10 | `typed-field-rows.ts` | Typed field rows | 335 | 1, 9 |
| 11 | `block-properties.ts` | A node's values, with `valueRowSource` | 545 | 1, 6, 9 |
| 12 | `tag-blocks.ts` | Tag blocks and their templates | 290 | 1 |
| 13 | `tag-schema.ts` | A tag's schema | 290 | 1, 12 |
| 14 | `block-edits.ts` | A block's writes, with `markTextEdit` | 435 | 1, 12 |
| 15 | `tag-edits.ts` | A tag on rows | 420 | 1, 2, 11, 12 |

The last column is acyclic, so the order below moves leaves first: a moved
module never imports `blocks.ts`. From seam 3 on, `blocks.ts` re-exports
nothing of what has left: each seam's commit points the importers of its names
at the new module (The cycles, the note of 2026-12-07). Internal helpers another module now needs are
exported: `scalar`'s and `rawRows`' replacements, `SEARCH_ROW_SELECT`,
`toSearchItem`, `canonicalizeSearchHits`, `decorateSearchItems`, `inOutline`,
`blockOfRow`, `placementOfRow`, `readDeclaration`, `liveVariable`,
`rewriteSavedQueries`. Each has an importer, so knip stays quiet.
`PICKER_SCOPE`, what a picker reads, went to `search-match.ts` beside the
`SearchScope` it names (2026-12-07): the value suggestions use it too, and
from `result-rows.ts` it kept `blocks.ts` importing that module until seam 11,
three cycles through `placements.ts` and `context.ts`.

Each new file opens with a header of two or three lines naming its concern.
The old header's note on the SQL (carried over verbatim from the Tauri port,
ordering clauses load-bearing) goes into each file that holds a `SELECT` with
an `ORDER BY`.

### The importers

196 files import `blocks.ts`: 39 modules, 154 tests and 3 under
`test-support/`. 107 of them take names from more than one of the new
modules. Each seam's commit rewrites the imports of its own names by script
(since 2026-12-07, The cycles), the same way `c57ff14` rewrote its names: each
specifier goes to its new module, one import line a module, `import type` kept
as written. `ipc/registry.ts` imports the file as a namespace (`import * as
blocks`) and calls `blocks.getBlock` and the rest; it gets one namespace a
module it calls (`blockReads.getBlock`), added in that seam's commit, and every
channel keeps its name. No test mocks `blocks.ts` by its path (`vi.mock`,
`doMock`), so no mock goes quietly stale.

The rewrite touches files other sessions may hold: `document/applier.ts`,
`document/document.ts`, `document/merge-upkeep.ts`, `org-sync/reload.ts` and
`org-sync/load-files.ts`, the save path's, and the walks
`document/document.test.ts` and `document/devices.test.ts`. Each change there
is one import line. Before a seam edits one, `git status --short -- <file>`: a
clean file takes its line. A file another session has modified or staged keeps
its import on `blocks.ts`, and the seam waits for it, since a re-export of the
names it needs adds a cycle (The cycles). Seam 3 waits so since 2026-12-07:
`document/document.test.ts` and `document/devices.test.ts` take
`getOrCreateDate` from `blocks.ts`, and both were held. (Later on 2026-12-07,
once the loop opened, a re-export for held files made no cycle, and seam 3
landed with one, Order, step 6.)

### The cycles

dependency-cruiser holds 27 known `no-circular` paths through `blocks.ts`,
most of them long chains through it as a hub (`placements.ts` → `blocks.ts` →
`node-sources.ts` → …). After the split one direct cycle is left:
`tag-containers.ts` takes `createBlock` from `block-edits.ts`, and
`createBlock` takes `routeUnderTag` from `tag-containers.ts`. It was a cycle
through `blocks.ts` before; it stays as it is, a follow-up of its own. The
direct edges between `blocks.ts` and `placements.ts` go: `placements.ts`
takes `resolveTagForTemplateBlock`, `syncTagTemplate` and `getTagContainer`
from `tag-blocks.ts` and `fieldsParentOfPlacement` and `reconcileTagFields`
from `typed-field-rows.ts`, neither of which imports `placements.ts`.
(2026-12-07: the direct cycle went with seam 14, Order, step 6.) `field-defaults.ts`, `field-from-parent.ts` and `tag-join.ts`
lose theirs the same way. The longer chains are measured, not estimated:
`pnpm depcruise` before and after each step, the commit naming the count.

**2026-12-07: the re-export hub dropped.** The first draft's claim (The
seams) that a re-export from `blocks.ts` is a one-way edge that makes no cycle
missed the loop through
`services/context.ts`: `context.ts` → `history/version-indexes.ts` →
`db/index.ts` → `db/migrations/index.ts` → `db/query-functions.ts` →
`services/value-labels.ts` → `placements.ts` → `blocks.ts`. A moved module
that imports `context.ts` (for `Ctx`, `AppError` or `nowMs`) joins that loop
once `blocks.ts` re-exports it, and each loop it closes is a new known
violation. With re-exports, seams 3 to 5 measured 263 known violations → 266,
268 and 269. Seam 2's module imports nothing from `context.ts` and kept its
re-export of `rewriteFilterField` at 263. So from seam 3 on each seam is its
own commit: `blocks.ts` re-exports nothing of it, and every importer (modules,
tests, `test-support/`, `ipc/registry.ts` with a namespace a module) takes the
names from the new module in that commit. Without the hub, seams 3 to 5
measured 263 → 260 with no new violation; seam 4 landed at 262, and seam 5
measured 262 → 260 (it waited on a size ceiling, The numbers the split moves,
until it landed in step 6 with none raised).
Every later seam, 6 to 15, holds a
function that names `Ctx`, `AppError` or `nowMs`, so each moves its importers
the same way. Step 7 shrinks to what is left (Order, below).

**2026-12-07: step 5 waits, and the split as a whole raises the count.**
Measured on `dc76225d`, with 261 known violations:

- No seam of step 5 lands clean alone. Seam 9 leaves `blocks.ts` importing
  `readDeclaration`, `liveVariable`, `findOrCreatePropertyDefinition` and
  `getPropertyDefinitions` back for seams 10 and 11; seam 10 needs seam 9;
  the three together leave it importing `removePropertyValue` back for
  `putTagBackSteps` (seam 15). The three together reported 35 new
  violations and 23 stale ones, a net rise of 12. Cycles that ran through
  `blocks.ts` now run through the new modules as well
  (`property-definitions.ts` with `node-sources.ts` and `search.ts`,
  `tag-join.ts` with `typed-field-rows.ts` and `block-properties.ts`).
- The whole split, seams 3 to 15 moved and every importer pointed at its
  module (in a scratch worktree, nothing committed), reported 77 new and 68
  stale: about 261 → 271. The count tracks how many modules and edges sit in
  the one large loop around `placements.ts`, `context.ts` and `search.ts`, so
  splitting a module inside that loop raises it. The first draft's "fewer"
  (The numbers the split moves) does not hold.
- Cutting the db layer's import of `services/value-labels.ts`
  (`db/query-functions.ts`), the edge that puts `context.ts` on the loop, was
  measured too: 261 → about 258 on `main` as it is, and about 273 at the
  split's end. That one edge does not open the loop.

So the split cannot keep the known-violation count from rising, step by step
or at its end. Going on needs the user's word on a `ratchet:` rise for the
count, beside the size ceilings below, or a plan that opens the loop first.

**2026-12-07: the loop opened first, and step 5 resumes.**
[`open-services-loop.md`](open-services-loop.md) took `context.ts` out of the
loop with ports (Cut A), `stripOrgLinks` to a leaf (Cut B) and the search
query store to a leaf (Cut D): 162 known cycles to 51. Step 5 then measures
a fall. A seam may re-record a known loop in a `ratchet:` commit when the
total falls or stays, every edge of the loop was already known, and the
message names it (that plan, Re-recording a known loop). The save path's
files hold their import on `blocks.js`: `document/devices.test.ts` and every
file under `org-sync/` and `document/` that takes a moved name keep it, and
`blocks.ts` re-exports those names, one way, until step 7. Each seam's commit
names them.

**Two fixes ride along, each a commit of its own and named in it**, since
each touches lines the move rewrites anyway and neither changes what the app
does:

### The read helpers, written once

`blocks.ts`'s `scalar(db, sql, params[])` and `rawRows(db, sql, params[])`,
`placements.ts`'s `pluckGet`, `rawGet`, `rawAll` and `pluckAll` (each
`(ctx, sql, ...params)`), and `clone-rule.ts`'s `rawAll(db, sql, ...params)`
are one pair of reads through `statement()` written three times in three
shapes, each under jscpd's size (`pnpm find-similar --like` lists them).
`sql-rows.ts` holds them once in one shape, `(db, sql, ...params)`:
`pluckGet`, `pluckAll`, `rawGet`, `rawAll`, with `countOr` and `requireRow`
from `placements.ts`. The calls change by script: `scalar<T>(db, sql, [a, b])`
becomes `pluckGet<T>(db, sql, a, b)` and `rawRows` becomes `rawAll`, about 75
calls here; `placements.ts`'s four take `ctx.db` where they took `ctx`, about 45
calls and `countOr`'s 7. The statements and their cache entries are the same,
so the budgets don't move. This step is shared with
[`split-placements.md`](./split-placements.md): whichever split runs first
does it.

### The row clone

`toSearchItem` (1038–1053) and `taggedRows`' mapping (2370–2381) build the
same `Block` and `Placement` from the same first thirteen columns: the file's
one jscpd clone. `result-rows.ts` gains `blockOfRow(row)` and
`placementOfRow(row)` (`isReference` false in both: neither list reaches the
reify rule), both use them, and the clone goes. `toSearchItem` keeps its own
reads of the columns after the thirteenth (the task, the note, the code
header, the template's tag, a clipping's place and PDF), which `taggedRows`'
statement doesn't select. It landed in `blocks.ts` first, a commit of its own
before step 4 (2026-12-07), so the seams carried the two builders and the
clone's fingerprints left the jscpd baseline with no swap.

## Order, one commit each

Each step leaves the app working, `tsc`, lint and the tests below green, and is
a commit of its own (`ratchet:` where a number rises), so a bisect lands on one
seam:

1. The tests the gaps below name, on `main` as it is.
2. The read helpers, written once (seam 1; shared with `split-placements.md`).
3. The leaves: `query-rewrite`, `calendar-dates`, `mention-links`,
   `block-reads` (2 to 5).
4. The rows and the search: `result-rows` with the row clone, `block-search`,
   `tagged-window` (6 to 8). One commit for the three since 2026-12-07:
   seam 6 alone leaves `blocks.ts` importing it back for the search and the
   tag's window, a cycle through `placements.ts`.
5. The fields: `property-definitions`, `typed-field-rows`, `block-properties`
   (9 to 11). Resumed 2026-12-07 after the loop opened (The cycles): one
   commit a seam, the held files' names re-exported by `blocks.ts`, and
   `services/outline-edit.test.ts` one line longer a seam, its ceiling
   raised in a `ratchet:` commit on the user's word. Seam 9's move put
   `createPropertyDefinition` and `findOrCreatePropertyDefinition` side by
   side in a formatted file, where jscpd found their two statements written
   twice: they write them through one helper, `insertDefinitionBlock`.
   Seam 10 leaves the known list as it was. Seam 11 takes it from 50
   cycles to 48 and re-records two loops of old edges, named in its commit.
6. The tags and the writes: `tag-blocks`, `tag-schema`, `block-edits`,
   `tag-edits` (12 to 15). `blocks.ts` then holds seam 2's re-export and any
   seam that waited for a held file.
   Run 2026-12-07 under step 5's rules. Seam 12 takes the known list from 48
   cycles to 45, re-records three loops of old edges, and raises two
   ceilings by a line each (`audit/crdt/measure.ts`,
   `services/outline-edit.test.ts`).
   Seam 13 leaves the known list as it was and raises
   `services/outline-edit.test.ts` a line. Seam 14 would have kept the
   direct loop of The cycles, `tag-containers.ts` with `block-edits.ts`, on
   two new edges; the reads a block's write asks of a tag (`isTagBlock`,
   `isTagContainerOnTag`, `routeUnderTag`) move to the leaf `tag-routing.ts`
   in the seam's commit, and `tag-containers.ts` keeps `addTagSlotRow`, the
   one gesture that writes through `createBlock`. The loop goes: 45 cycles
   to 40, none re-recorded, and `blocks.ts` is 800 lines.
   Seam 15 would have kept three loops through `own-roles.ts`, two of them
   on new edges: it took `addTag` from the new file, and `place-pins.ts`
   read a field's role from it. The reads of which tag or field carries a
   role (`ownTagBlock`, `ownTagName`, `ownFieldId`) move to the leaf
   `own-role-reads.ts` in the seam's commit, and `own-roles.ts` keeps the
   writes that give roles. The three loops go: 40 cycles to 37, none
   re-recorded. `blocks.ts` is 359 lines: the re-exports for the held
   files, the reads and counts of seam 5, and the Calendar's dates of
   seam 3.
   Seams 3 and 5 then land, one commit each, under the same rules. Seam 3
   moves the Calendar's dates to `calendar-dates.ts`, and `blocks.ts`
   re-exports `getOrCreateDate` for the held files that take it. The known
   list stays at 37 cycles. Seam 5 moves the reads and counts to
   `block-reads.ts`, with no line more in `outline-edit.test.ts`, whose every
   name from `blocks.ts` had left by then: its import changes path. The
   known list stays at 37 cycles. `blocks.ts` is then 59 lines of one-way
   re-exports, each comment naming the files that still take it: the held
   files of every seam, and seam 2's two importers.
7. What is left, since each seam moves its own importers (2026-12-07): a seam
   that waited for a held file, the importers of seam 2's `rewriteFilterField`,
   `blocks.ts` gone, and the docs that link its lines pointed at the new files: `docs/test-audit.md` (15 links),
   `docs/efficiency-audit.md` (1), and 4 comments in the code.
   Run 2026-12-07, once the save path's session released its files: the
   held files and seam 2's importers take each name from its module (45
   files, `document/document.test.ts`'s dynamic import by hand),
   `blocks.ts` goes, `docs/test-audit.md`'s 26 links to its lines point at
   the declarations' files and lines today, and the efficiency audit's E5
   names `calendar-dates.ts`. The known list stays at 136 entries and 37
   cycles. A file that took a dozen names from `blocks.ts` in one line now
   takes them from their modules, a line each: `document/devices.test.ts`
   rises 6 lines, `org-sync/org-writer.test.ts` 3 and
   `org-sync/reload.test.ts` 2, past their ceilings.

## What holds each seam

154 test files import `blocks.ts` (`docs/quality/test-inventory.json`), so the
file is held where few are. The step's own tests are the files that take its
names; the full list runs at steps 2 and 7. Counts are of files.

| Seam | Tests that take its names (files) |
|---|---|
| Read helpers (1) | every file below: the step changes calls in all three source files |
| Query rewrite (2) | `blocks.test.ts` directly; the renames through `renameTag` (`search-kept`, a kept search's filter across a rename; `rename-undo`, `tag-replace`, `kept-counts`) |
| Calendar dates (3) | 20: `calendar-today`, `calendar-order`, `calendar-times`, `days-kept`, `trail-keep`, `open-workspace`, `writer-role`, `nothing-for-nothing` |
| Mention links (4) | 6: `unlinked-mentions`, `unlinked-kept`, `blocks`, `library-filing`, `other-names`, `library-home` |
| Reads (5) | 20: `reference-count`, `asset-links`, `emacs-roundtrip`, `notes-roundtrip`, `task-blocks`, `value-parity`, `properties-outline` |
| Result rows, search, window (6 to 8) | 16: `picker-hits`, `picker-order`, `picker-matches`, `recent-blocks`, `search-placement`, `canonical`, `blocks-reads`, `list-window`, `row-facts`, `change-sets`, `statement-scans` |
| Definitions, field rows, values (9 to 11) | 80: `inverse-relations`, `part-of`, `property-value-modes`, `options-from-search`, `field-candidates`, `fields-are-schema`, `tag-integrity`, `adhoc-properties`, `value-children`, `value-labels`, `value-parity`, `field-mentions`, `workspace-ops` |
| Tag blocks, schema, edits (12, 13, 15) | 90: `tag-inheritance`, `tag-deletion`, `tag-containers`, `tag-children`, `tag-colours`, `tag-library-clone`, `fields-owed`, `long-lists`, `write-line`, `keep-page`, `places` (rule §12's renames) |
| Block edits (14) | 117: nearly every test makes rows with `createBlock` or types with `updateBlock` |

The walks hold the whole at steps 2 and 7: `document/document.test.ts` (the
index against a seed of the saved files after each write of a walk) and
`document/devices.test.ts`. The critical paths CLAUDE.md lists that run
through this file (promotion and demotion, orphan detachment on trash, embed
edit propagation, the org file to the index) are among the 154.

## Gaps to fill first

Step 1 adds these, each passing on `main` before anything moves:

- **`removeSchemaProperty`** (2516) is an IPC write (`remove_schema_property`)
  that no test names. One case: a field added to a tag, then taken off its
  schema, leaves the tag's schema without it and its holders' values as the
  remove leaves them.
- **`getTagSchema`** (2421) is the IPC read beside it (`get_tag_schema`), held
  only through the writes that call its inner read. The same case reads it
  after the add and after the remove.

The other exports no test names are held through their callers, which the
move keeps together: `resolveTagForTemplateBlock` and `seedLineageTemplates`
through `createBlock` and `addTag`, `searchRowsFor` and `getBlockRows` through
the search runs, `reconcileTagFields` and `fieldsParentsOfBlock` through
`bindTypedFieldRow`.

## The numbers the split moves

Measured on `7b80687` with ESLint over the file and an empty suppressions
file (87 findings, all frozen today); the figures after are estimates, and
each commit gives the measured ones (`pnpm lint`, `pnpm depcruise`, `pnpm
jscpd` before and after).

| Gate | Today | After, about | Why |
|---|---|---|---|
| `max-lines` | 1 | 0 | no file over 1,000 lines; the largest is `block-properties.ts`, about 545 |
| `max-lines-per-function` | 3 | 3 | `createBlock`, `updateBlock` and `getBlockProperties` move whole; Prettier's breaks in a new file can add a line or two, as `save` gained two in `c57ff14` |
| `complexity` | 3 | 3 | they move with their functions |
| `sonarjs/cognitive-complexity` | 7 | 7 | as above |
| `sonarjs/no-duplicate-string` | 8 | 4 to 9 | counted per file: a statement repeated across the file (the `INSERT INTO placements` nine times, `AND b.id NOT IN (SELECT block_id FROM trash)` five) falls under three in most new files, but one repeated in two may count in both. The statements stay as written |
| Other rules (`no-non-null-assertion` 13, `restrict-template-expressions` 12, `no-unnecessary-condition` 10, `aleph/no-prepare-in-loop` 6, `aleph/no-sql-interpolation` 5, and the rest) | as frozen | the same totals | they move with their lines; a new file may hold them, a file that stood may not gain a rule it lacked |
| dependency-cruiser known violations | 27 through this file | fewer, measured | the hub goes; `tag-containers.ts` with `block-edits.ts` stays |
| jscpd clones | 1 | 0 | the row clone |
| `file-size-ceilings.json` | `blocks.ts`: 4,081 | the entry goes; ten importers at their ceiling gain lines (below) | |
| Ratchet counters (`asUnknownAs` and the rest) | as they are | the same | nothing is cast anew |

So the split should raise nothing but possibly `sonarjs/no-duplicate-string`
by one, and lowers `max-lines`, the clones and the cycles. It still rewrites
the four protected files, so the session needs `ALEPH_GATES_OVERRIDE`, and a
commit that raises any number starts with `ratchet:` on the user's word.

**2026-12-07: the size ceilings.** The estimate above missed the importers'
lengths. A file that takes names from a seam and keeps others from
`blocks.ts` gains an import line, and a file that ends the split taking names
from k new modules is k − 1 lines longer, whichever step rewrites it. Ten
files that import `blocks.ts` stand at their ceiling in
`docs/quality/file-size-ceilings.json`, with no line of room:
`services/outline-edit.test.ts`, `audit/crdt/measure.ts`,
`document/devices.test.ts`, `document/document.ts`, `org-sync/load.ts`,
`org-sync/org-writer.test.ts`, `org-sync/reload.test.ts`,
`org-sync/reload.ts`, `services/graph-kept.ts` and `services/search.ts`. Each
line one of them gains is a `ratchet:` raise, the user's call. Seam 5 waited on
the first: `outline-edit.test.ts` took `getPlaceCount` beside eleven other
names, so it would have gone from 1,848 lines to 1,849. By the time it landed
(step 6) the other eleven had left with their seams, and the line only
changed its path.

## Checks before the commit that ends it

`tsc` for the main process and the tests (`pnpm typecheck`), `pnpm lint` (then
`pnpm lint:prune` and the new files' suppressions), `pnpm depcruise`, `pnpm
jscpd`, `pnpm knip` (a moved export nothing imports), `pnpm check:ratchet`;
the 154 test files that import `blocks.ts` with the walks, as `pnpm
test:guarded` takes them (`grep -rl "blocks.js'" electron src test-support`,
before the last step rewrites them); the whole e2e suite once on a scratch
build, since every gesture writes through this file; on the Mac, the budgets
(`pnpm test:budgets`) to see them unchanged; the user's Aleph rebuilt and
relaunched.

## Routing

The cleanup's executor tier (`code-health.md`, Routing: opus/medium
executors), one sub-agent a step, the briefing session holding the board's
`working` note and the gates override. The moves are mechanical and the type
checker catches a name sent to the wrong module; the risk is a statement's
text changed on the way (a reflowed concatenation is the same string, a
reworded one is a new cache entry and maybe a new plan), so each step's diff
is read for SQL that differs from the lines it came from.
