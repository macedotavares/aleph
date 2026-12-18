# Merging the duplicated helpers (CH3 step 3)

Step 3 of the cleanup (`docs/plans/code-health.md`, CH3): "duplicated helpers
merged, the canonical ones written into `docs/engine.md` by area". Written
2026-12-08 in a cloud session, while the Mac's sessions were paused. Backlog 78.

## Where it starts

- `pnpm find-similar --duplicates` finds no function body in two places: the
  nine of CH0 (`headingLevel`, `calendarOrder`, `parseGeo` and the rest) are
  merged already.
- jscpd (50 tokens, 5 lines, tests and harnesses left out) finds **36 clones,
  407 lines, 0.22%** of 181,959 source lines (CH0: 116 clones, 0.72%). The
  clone list `.jscpd-baseline.json` still holds CH0's 57 fingerprints: the gate
  passes, since it fails only on a clone it does not hold.

## The 36, by what to do

Numbers are jscpd's order, largest first, on main at 5e3c100.

### Merge: one helper written twice or more

| Group | Clones | Where | The one helper |
|---|---|---|---|
| A. The formula's comparison | 12 | `shared/src/formula/criteria.ts:33`, `evaluate.ts:44` | `holds(op, c)`, once, in the module both import |
| B. A block from its row | 17, 24, 19 | `services/block-reads.ts:97`, `mention-links.ts:74`, `block-properties.ts:470`; `clones.ts:379`, `:532` | `blockOfRow` in `block-reads.ts`; `clones.ts` one local maker |
| C. A definition from its row | 26, 27 | `services/property-definitions.ts:295`, `:330` | one local maker in the file |
| D. The Trash's walk of copies | 13 | `services/trash.ts:99`, `:200` | one local walk |
| E. The keepers' hold | 3, 4, 6, 8 | `services/holders-kept.ts`, `unlinked-kept.ts`, `list-kept.ts`, `search-kept.ts` | a `SortHold` the four keepers hold, in a module of the services folder |
| F. Holders and unlinked mentions, kept | 20, 25, the rest of 3 and 8 | `holders-kept.ts`, `unlinked-kept.ts` | the splice and the eviction, once; after E, as its own commit |
| G. The org parser's fields | 1, 2 | `org/src/parse.ts:127` and `:208`, `types.ts:87`, `fragment.ts:88` | the parser's accumulator typed from `OrgBlock`, and one maker of a block's empty fields for the parser and the fragment reader |
| H. An id link's label | 10 | `org/src/links.ts:54`, `:225` | one scan of the label's brackets |
| I. The evaluation scripts' index | 5, 9 | `scripts/related-eval.ts:55`, `trail-eval.ts:51` | one reader of a copy of the index and its vectors, in `scripts/` |
| J. The formula's list sums | 22 | `shared/src/formula/functions.ts:273`, `:299` | one local helper |
| K. A suggestion list's arrow keys | 21 | `components/PropertyValueOutlineItem.tsx:877`, `:913` | one local handler |
| L. The search clause's operators | 16 | `components/SearchClauseRow.tsx:41`, `:55` | the number's list built from the shared part |

### Look again before deciding

| Clones | Where | Why |
|---|---|---|
| 23 | `graph-places.ts:218`, `services/search-runs.ts:76` | two workers started and restarted the same way; a shared supervisor may be worth it, or the two may part as they grow |
| 11 | `org/src/serialize.ts:175`, `:280` | two paths that write a heading's drawer; the format contract, so merged only if the two paths are the same by intent |
| 7 | `components/SearchClauseRow.tsx:679`, `:718` | the end of one clause's select and the start of the next: a shared clause select may be the primitive (`docs/design-system.md`) |
| 28 | `AttachmentLightbox.tsx:103`, `PdfViewer.tsx:687` | the two viewers' close button and portal: a viewer frame both use, or nothing |
| 35, 36 | `map/tile-cuts.ts:18` and `save-bytes.ts:47`; `shared/src/org-inline.ts:190`, `:209` | six lines each |

### Left to the lanes that hold them

| Clones | Where | Whose |
|---|---|---|
| 15, 18 | `components/OutlineItem.tsx` | at its size ceiling; its split takes them (the gates session's lane) |
| 14 | `session/copies.ts`, `session/swap.ts` | `session/*` stays with the Mac's sessions (board note 1440) |
| 34 | `document/document.ts` | `document/*`, the same |
| 29, 31 to 33 | `shared/src/outline-edits.ts` | the row gestures' engine (`docs/engine.md`, The row gestures): merged once that area's tests are read, with the walk run after |

### The answers (2026-12-08)

- **23 and 35: merge, as group M.** Five supervisors of a request thread are
  written by hand, in two families. Three answer `null` when the thread
  fails and start it again up to three times: the search thread
  (`services/search-runs.ts`), the places thread (`graph-places.ts`) and the
  snapshot thread (`org-sync/snapshot-builds.ts`, which jscpd misses: its
  names differ). Two reject the waiting answers and leave the thread unref'd:
  the tile cuts (`map/tile-cuts.ts`) and the save's bytes (`save-bytes.ts`).
  One `requestThread` in `electron/main/threads.ts`, its failure mode a
  parameter, serves both: started on the first ask, answers by id, every
  waiting answer settled when the thread fails, `stop`. The search thread is
  the kept lists' hot path, so the merge keeps its message per ask and its
  audit line, and the three restarting threads' e2e specs run after it.
- **11: merge.** Both stretches write what goes under a heading after its
  drawer, or with none: a code block's source block, a quote block's passage,
  then the note's lines. Same by intent; one local writer in `serialize.ts`,
  byte for byte the same, which `serialize.test.ts`'s round trips hold.
- **7: left to the clause row's split.** The clone is the end of the Shape
  editor's select and the start of the Kind editor's. `SearchClauseRow.tsx`
  is 1,254 lines with nineteen `Select`s, several of them a list of
  `{ key, label }` choices picked by key (Relation, Task, Shape); one choice
  select for those is the split's to make, not a merge to do inside a file
  over its ceiling.
- **28: to the design system.** The two viewers share their close button, a
  ghost chrome `Button` around the `dismiss` icon. Twelve components draw a
  dismiss button of their own; whether one close-button primitive serves them
  is `docs/design-system.md`'s question, not a two-file merge.
- **36: merge.** `org-inline.ts` joins neighbouring text pieces of one style
  twice, after a parse and after the highlight settles: one local
  `joinNeighbours`.

## Method

- **Behaviour stays the same.** A merge moves code; the merged helper does
  what each copy did on every input. Where two copies differ by a value, the
  helper takes it as a parameter.
- **One group a commit**, its tests run (`pnpm test:guarded` on the test files
  that import the files touched), its e2e specs where a screen draws the code.
- **Before each new helper, `pnpm find-similar --like <file:function>`**, so
  the merge doesn't add a third copy.
- **Hot paths** (`docs/efficiency-audit.md`): E and F are the kept lists'
  code. The hold adds no call per row; the splice and the eviction keep their
  loops. Their counts are the efficiency catalogue's, run on the Mac.
- **The canonical helpers** go into `docs/engine.md`, in the area each serves,
  in the commit that makes them, where `docs/engine.md` has the area (the
  Trash, the long lists and kept searches). A helper other folders import
  joins its folder README's `Exports:` line. One that stays inside its folder
  is named in this plan's progress line.
- **The gate's files are the gates session's.** After the merges,
  `jscpd --update-baseline` drops the gone fingerprints and the threshold can
  fall to what the tree holds. Both files are protected, so the hand-off goes
  on the board.

## Done when

Every clone under Merge is one helper, each under Look again has its answer
written here, and the lanes' four are handed over on the board.

## Progress

Each commit adds its line here.

- **A** (2026-12-08): `holds(op, c)` and its `ComparisonOp`, in
  `shared/src/formula/values.ts` beside `compareValues`; the criterion and the
  evaluator import it. The formula tests: 283 passed.
- **B** (2026-12-08): `blockOfColumns(row)` in `services/context.ts`, beside
  `toBlock`: the block of a positional row whose first six columns are `id,
  content, type, created_at, updated_at, kind`. `getBlock`, the unlinked
  mention's link, a value's suggestions and the two clone conversions take
  it. The 68 test files that import the four services: 1,548 passed.
- **C** (2026-12-08): `definitionOfRow(ctx, row, tagSettings)`, local to
  `services/property-definitions.ts`: the list of definitions and the one by
  id read their rows through it, each with the per-tag settings it read. The
  93 test files that import the Trash or the definitions: 2,101 passed, and
  one timed out, `search-kept.test.ts`'s "follow the writes: after tags…",
  which takes about 5 s in a cloud container and times out there on main as
  well.
- **D** (2026-12-08): `subtreeOnce(root, childrenOf)`, local to
  `services/trash.ts`: each block of a subtree once, its children asked
  before it is given, which a subtree that holds itself can't send round for
  ever. The cascade of a template's copies and the copies a restore brings
  back walk with it. Tested with C.
- **I** (2026-12-08): `openEvalIndex(workspace, prefix, { related })` in
  `scripts/eval-index.ts`: the copies of the index and its vectors, opened,
  with the semantic index the two scripts read through. Both scripts load and
  reach it; a run against a workspace is the Mac's. Their frozen
  `require-await` findings went with the stubs (`pnpm lint:prune`, with
  `trash.ts`'s from D).
- **E and F** (2026-12-08), one commit, since a change to either keeper alone
  re-cuts their clones into new ones the gate refuses: `WriteHold` in
  `services/write-hold.ts`, the hold the five keepers (lists, searches,
  holders, Unlinked, days) each kept a copy of; and `KeptEntries` in
  `services/kept-entries.ts`, the base the holders' and Unlinked keepers
  extend, with the lists, the reads out, the move and the eviction once. The
  hold adds no call per row; the move keeps its loops, the entry's block read
  by its key (`holder`, `block`), not through a call. A read that runs here
  still ends before its first await. Both stay inside `services/`. jscpd: 20
  clones, none new.
- **G** (2026-12-08): `plainOrgBlock(content, level, task)` moved to
  `org/src/types.ts`, beside `OrgBlock`, the one maker of a block's empty
  fields. The parser starts each heading's block from it and keeps its own
  reading state (the note's lines, the planning line, the code and the
  quote) in a `Reading` apart, so the block it fills is the one it pushes,
  with no copy of fifty fields; the fragment reader and the trash's lines
  make theirs with it. The org tests: 405 passed.
- **H** (2026-12-08): `labelStartOf(bytes, idStart)`, local to
  `org/src/links.ts`: where an `id:` or a `ref:` link's label begins. The
  two walkers still count their labels' brackets apart, as their comment
  asks. Tested with G.
- **J** (2026-12-08): `listTested(call)`, local to
  `shared/src/formula/functions.ts`: a SUMIF's or COUNTIF's list and the test
  its criterion makes. The formula tests: 283 passed.
- **11 and 36** (2026-12-08): `pushBody`, local to `org/src/serialize.ts`,
  what goes under a heading after its drawer or with none; `joinNeighbours`,
  local to `shared/src/org-inline.ts`. The org tests and shared's: 405 and
  699 passed.
- **K** (2026-12-08): `arrowIndex`, local to
  `components/PropertyValueOutlineItem.tsx`: the row ↓ and ↑ highlight in a
  value's suggestions. The typed value's list keeps ↑ from no row at no row;
  the pill's list takes the first; both as before.
- **L** (2026-12-08): the clause operators' lists built from their shared
  parts in `components/SearchClauseRow.tsx`, in the same order.
- **M** (2026-12-08): the five supervisors of a request thread are one, in
  `electron/main/threads.ts`, in two families, `restartingThread` (the
  search, places and snapshot threads) and `rejectingThread` (the map's cuts,
  the save's bytes). Each caller keeps its own messages: the search thread
  its audit line per ask, the places and snapshot threads the work they do
  on the main process. The two families are two functions over one core, not
  one with a parameter: a restarting ask answers null and a rejecting one
  never does, and one function would give the rejecting callers a null they
  can't get. The map's cuts gained what the save had: a thread that exits
  rejects what waits, where it left the cuts waiting for good
  (`threads.test.ts`).
- **N** (2026-12-08): the outline-edits clones (29 and 31 to 33), all in
  `shared/src/outline-edits.ts`'s appliers. `applyOutlineOps` holds its lists
  in one `HeldLists` (the lists given, those changed so far, its `rows`, and
  `read`), and the appliers, `countRow` and `hidesDone` take it in place of
  four parameters each; `listKeys` gives every list's key, and `changeShown`,
  the loop the note's and the text's appliers each wrote, changes the rows of
  a block in each list that shows it in your order. All three stay inside the
  file. `countRow`'s six parameters were the file's sixth `max-params`
  finding, pruned. shared's outline-edits tests: 90 passed; the desktop's
  `outline-edit.test.ts` (with its walk), `DataVersion.test.tsx` and
  `held-list.test.ts`: 44 passed. The outline e2e specs: 129 of 132,
  the three the cloud's (`docs/cloud-runs.md`, 2026-12-08, group N).
- **Where it stands** (2026-12-08, end of the cloud's pass): every group
  under Merge is one helper, A to N, and each clone under Look again has its
  answer above. jscpd finds 6 clones, 60 lines, 0.03% (36, 407 lines and
  0.22% at the start): 7 and 28, kept for the clause row's split and the
  design system, and the lanes' four (OutlineItem 15 and 18, session 14,
  document 34), handed over on the board; and the gates session's `jscpd
  --update-baseline` and lower threshold.
