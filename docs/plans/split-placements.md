# Splitting `services/placements.ts` (CH3 step 4, backlog #78)

The sixth of CH3's large files, in the hotspot order of
[`../code-health-audit.md`](../code-health-audit.md) (The sizing):
[`services/placements.ts`](../packages/desktop/electron/main/services/placements.ts),
3,044 lines, 124 commits, hotspot 48,980. Planned 2026-12-06 in a cloud
session, read-only, for the Mac to run, after
[`split-blocks.md`](./split-blocks.md): the two files import each other, and
this plan names the modules that split leaves. Like it, the split rewrites the
protected gate files, so it needs a session started with
`ALEPH_GATES_OVERRIDE`, and a number that rises needs the user's word (a
`ratchet:` commit). The pattern is the workspace-session split, `c57ff14`:
code moved as it is, by script, then formatted. Line numbers are on `main` at
`7b80687`.

Nothing a person sees changes: no state, no motion, no string, no gesture.
**The SQL moves verbatim**, for the reasons `split-blocks.md` gives (the
statement cache keys on the text; the file's header says its `SELECT`s were
carried over from the Tauri port and are read positionally in raw mode). The
Mac runs the budgets once after the last step to see them unchanged.

## What the file holds

The header says "placement, reference/backlink and breadcrumb services"; the
file holds nine concerns:

| Lines | Concern | Size | Over a gate |
|---|---|---|---|
| 115–173 | The read helpers (`rawAll`, `rawGet`, `pluckGet`, `pluckAll`, `countOr`, `requireRow`, `paginate`), `isAnchorId`, `splitTags` | 60 | |
| 186–540 | A row's facts in a batch: `countBlockMentions`, `batchUnlistedPlacements`, `batchTaggedCounts`, `batchLinkOnlyTargets`, `batchCountBlockMentions`, `isClonePlacement`, `linkRowCloneOf`, `finishRows`, `completeRows`, `isListedClonePlacement` | 355 | |
| 549–856, 2998–3043 | A block's children: `getChildren(Of)`, `getChildUnder`, `childRowsIn`, `childOrderRows`, `countChildRows(UpTo)`, `childPlaces`, `countRowsUnder`, `placementsUnder` | 355 | |
| 861–1109 | Placing a row: `createPlacement`, `removePlacement`, `isInsideItself`, `movePlacement` | 250 | `movePlacement` 143 lines, complexity 37, cognitive 32 |
| 1140–1684 | Clones and wrappers: `cloneTarget`, `convertToClone`, `reifyPlacementToWrapper`, `bareRow(ButTrashed)`, `restoreRemovedRow`, `keepingOwnWrappers`, `moveTrashedRowsOut` | 545 | `cloneTarget` 122 lines, `convertToClone` 130, `reifyPlacementToWrapper` 143 |
| 1696–1726 | `stripOrgLinks`: a link's label in place of the link, in plain text | 31 | |
| 1734–1941 | Where a node stands: `canonicalParents(Of)`, `pageParentsOf`, `pickCanonicalPlacement`, `pathParentId`, `buildAncestorPaths` | 210 | |
| 1945–2464, 2682–2698 | References: `getBlockReferences`, `getInverseRelations`, `placementEntries`, the windows (`readMentionsWindows`, `readFieldWindows`, `readNamedWindows`), `entryRows`, `referenceEntries` | 540 | `getBlockReferences` 376 lines |
| 2473–2674, 2701–2703 | Unlinked mentions: `mentionsUnlinked`, `unlinkedAmong`, `getUnlinkedMentions`, `readUnlinked`, `unlinkedRule`, `compareUnlinked`, `readUnlinkedWindows` | 210 | |
| 2707–2852 | Breadcrumbs: `getBlockAncestors`, `getBlockBreadcrumbs`, `walkAncestors`, `fetchAncestorEntries`, `solePlaceOf` | 150 | |
| 2856–2989 | Favorites: `pinBlock`, `unpinBlock`, `getPinnedBlocks` | 135 | |

## The seams

One module per concern, flat under `electron/main/services/`. No name is
taken; `place-pins.ts` (the Map's pins) is another thing, so the sidebar's
pins go to `favorites.ts`, the word the file's own section uses.

| # | New file | Moves | Lines, about | Uses, of these |
|---|---|---|---|---|
| 1 | `sql-rows.ts` | The read helpers, once for this file, `blocks.ts` and `clone-rule.ts` (`split-blocks.md`, The read helpers); here `rawAll`, `rawGet`, `pluckGet`, `pluckAll`, `countOr`, `requireRow` | 50 | |
| 2 | `link-text.ts` | `stripOrgLinks`, which imports nothing | 35 | |
| 3 | `ancestor-paths.ts` | Where a node stands | 200 | 1 |
| 4 | `breadcrumbs.ts` | Breadcrumbs | 185 | 1 |
| 5 | `complete-rows.ts` | A row's facts in a batch, with `splitTags` | 390 | 1 |
| 6 | `child-rows.ts` | A block's children | 370 | 1, 5 |
| 7 | `references.ts` | References and their windows, with `JoinedRow` and `LISTED_MENTION_SQL` | 580 | 1, 3, 5 |
| 8 | `unlinked-mentions.ts` | Unlinked mentions | 215 | 1, 7 |
| 9 | `favorites.ts` | Favorites, with `isAnchorId` | 140 | 1, 4, 5, 7 |
| 10 | `placement-edits.ts` | Placing a row | 255 | 1 |
| 11 | `clones.ts` | Clones and wrappers | 555 | 1, 5, 10 |

The last column is acyclic, so the order below moves leaves first and
`placements.ts` re-exports what has left until the last step, as in
`split-blocks.md`. Since 2026-12-07 `split-blocks.md` drops that re-export for
every moved module that imports `services/context.ts` (its The cycles, the
note of that day); `placements.ts` sits on the same loop, so each seam here
moves its importers in its own commit too. `paginate` has one caller, `getBlockReferences`, and goes
with it to `references.ts`.

### `stripOrgLinks` alone

Twelve modules import `stripOrgLinks`, and eight of them take nothing else
from `placements.ts`: `document/reader.ts`, `document/applier.ts`,
`org-sync/load.ts`, `views.ts`, `value-labels.ts`, `field-defaults.ts`,
`library-dissolve.ts` and `drawer-fields.ts`. It is a pure text function, and
through it the document's reader and the load import the whole outline's
services. In `link-text.ts`, with no imports, those chains end there. Its
PORT NOTE (a malformed link's text doubled, ported unchanged for the
differential harness) moves with it.

### The importers

113 files import `placements.ts`: 38 modules (`test-support/`'s among them)
and 75 tests. 40 of them take
names from more than one of the new modules. The last step rewrites every
import by script, as `split-blocks.md` does; `ipc/registry.ts`'s namespace
import (`import * as placements`) becomes one namespace a module, and every
channel keeps its name. No test mocks `placements.ts` by its path.

`document/reader.ts`, `document/applier.ts` and the save path's other files
are among the 113, one import line each; the last step runs when the board has
no `working` note on them, or rebases onto theirs.

### The cycles

dependency-cruiser holds 16 known `no-circular` paths through `placements.ts`.
The direct edges with `blocks.ts` go once both are split: `placement-edits.ts`
and `clones.ts` take `resolveTagForTemplateBlock`, `syncTagTemplate` and
`getTagContainer` from `tag-blocks.ts` and `fieldsParentOfPlacement` and
`reconcileTagFields` from `typed-field-rows.ts`, and `blocks.ts`'s modules take
the row facts and ancestor paths from `complete-rows.ts` and
`ancestor-paths.ts`, none of which import the others back. The chains through
`stripOrgLinks` end at `link-text.ts`. Measured at each step with `pnpm
depcruise`, the commit naming the count.

### The clone that stays

The file's one jscpd clone, two 30-line statements inside
`getBlockReferences` (2277–2306 and 2315–2346), moves with it into
`references.ts`: its fingerprint changes file, one removed from
`.jscpd-baseline.json` and one added, the count as it was, as `c57ff14`'s two
did. Merging them means rewriting the 376-line function, a pass of its own.

2026-12-07: the swap could not be made. The permission check refused the
session's write to `.jscpd-baseline.json`, and the write stays with the user.
Measured with seam 7 moved, the swap held two clones under new
fingerprints: the two tag lists' row mapping, and `mentionRow` against the
pins' mapping once they sat in two files. So a commit before seam 7 reads
those rows in one place each: `blockAndPlaceOf` for the twelve columns the
tag lists and the clippings select, `tagEntry` for a tag's row, and
`mentionRow` for the pins as for References. The statements keep their
text; the function's other sections stay as they were. jscpd then finds no
new clone with seam 7 on top, and the baseline is not written.

## Order, one commit each

Each step leaves the app working, `tsc`, lint and the tests below green, and is
a commit of its own (`ratchet:` where a number rises):

1. The test the gap below names, on `main` as it is.
2. The read helpers, written once (seam 1), unless `split-blocks.md` has done
   it. It had, but for `requireRow`, which moved to `sql-rows.ts` on
   2026-12-07, beside the four reads.
3. The leaves: `link-text`, `ancestor-paths`, `breadcrumbs` (2 to 4).
   `stripOrgLinks` had already left for the leaf `org-links.ts`
   ([`open-services-loop.md`](open-services-loop.md), Cut B), so seam 2 is
   done and `link-text.ts` is not made.
   Run 2026-12-07 under `split-blocks.md`'s rules of that day: one commit a
   seam, its importers pointed at the new module in it, the save path's
   files left on `placements.ts` through a one-way re-export named in the
   commit, and a size ceiling raised a line in a `ratchet:` commit on the
   user's word. Seam 3 leaves the known list at 37 cycles and raises
   `services/search.ts` a line. Seam 4 leaves both as they were; no held
   file takes its names.
4. The rows: `complete-rows`, `child-rows` (5, 6).
   Seam 5 leaves the known list at 37 cycles. Formatted in the new file,
   `isClonePlacement` and `isListedClonePlacement` read one placement the
   same way in six lines, a clone jscpd counts; both read it through
   `placementFacts`, the statement written once, its text as it was.
   Seam 6 leaves the known list as it was and raises
   `services/outline-edit.test.ts` a line; twelve held org-sync tests take
   `getChildren` through `placements.ts`.
5. The reading side: `references`, `unlinked-mentions`, `favorites` (7 to 9).
   A commit before seam 7 reads the listed rows in one place each (The
   clone that stays). Seam 7 then leaves the known list at 37 cycles, the
   ceilings and the jscpd baseline as they were; two held org-sync tests
   take `getBlockReferences` through `placements.ts`.
   Seam 8 leaves the known list at 37 cycles and no held file takes its
   names. `placements.ts` falls to 1,000 lines, so its `max-lines`
   suppression goes.
   Seam 9 leaves the known list, the ceilings and the suppressions as they
   were; the held `org-sync/snapshot.test.ts` takes `pinBlock` through
   `placements.ts`.
6. The writing side: `placement-edits`, `clones` (10, 11). `placements.ts` is
   then re-exports alone.
   Seam 10 leaves the known list at 37 cycles and the ceilings as they
   were; its six frozen findings move with `movePlacement` and
   `createPlacement`. Eleven held tests take `createPlacement`,
   `removePlacement` or `movePlacement` through `placements.ts`, and the
   clones take `isInsideItself` from the new module.
   Seam 11 leaves the known list at 37 cycles and the ceilings as they
   were; its five frozen findings move with the clones. `placements.ts` is
   then 43 lines of re-exports: `org-sync/clone-repairs.ts` takes
   `cloneTarget` through it, and four held org-sync tests the clones'
   writes. `take-away.ts`'s frozen counts stand above what it holds today,
   from before this split; the prune is `pnpm lint:prune`'s.
7. The importers rewritten, `placements.ts` gone, and the docs that link its
   lines pointed at the new files: `docs/test-audit.md` (2 links) and the
   comments in the code.
   Run 2026-12-07, after `split-blocks.md`'s step 7 and once the save path's
   session released its files: 27 files take each name from its module,
   `stripOrgLinks` from `org-links.ts` among them (`open-services-loop.md`,
   step 4), and `placements.ts` goes. `docs/test-audit.md`'s four links
   point at `child-rows.ts`; the efficiency audit's E18 and E39, the
   comments in `search.ts`, `taken-rows.ts` and `holders.ts`, and
   `placements.test.ts`'s header name the modules that hold the code today.
   The known list stays at 136 entries and 37 cycles, and no ceiling moves.

## What holds each seam

75 test files import `placements.ts`. Counts are of files that take the
seam's names; many more reach it through `blocks.ts`'s writes.

| Seam | Tests that take its names (files) |
|---|---|
| Read helpers (1) | every file below |
| `stripOrgLinks` (2) | through its twelve importers: the reader reads a value's label with it, which `document/document.test.ts`'s walks hold; `value-labels`, `views` |
| Ancestor paths, breadcrumbs (3, 4) | 7: `ancestor-paths`, `sole-place`, `pin-never-home`, `value-parity`, `placements`, `library-home` |
| Row facts, children (5, 6) | 43: `row-facts`, `statement-scans`, `snapshot`, `tag-inheritance`, `code-blocks`, `trash-view`, `count-rows-under`, `list-rows`, `long-lists`, `clone-repairs`, `reference-count`, `quick-capture` |
| References, unlinked, favorites (7 to 9) | 31: `inverse-relations`, `inverse-by-tag`, `part-of`, `property-references`, `holders-kept`, `place-pins`, `unlinked-mentions`, `unlinked-kept`, `search-runs`, `related`, `list-window`, `library-filing` |
| Placing a row, clones (10, 11) | 43: `placement-cycle`, `calendar-stays`, `day-rows`, `graph-kept`, `list-kept`, `org-writer`, `devices`, `clone-same-parent`, `canonical`, `removed-rows`, `trash-render`, `notes-roundtrip`, `task-blocks` |

The walks hold the whole at steps 2 and 7: `document/document.test.ts` and
`document/devices.test.ts`. Of CLAUDE.md's critical paths, promotion and
demotion (`movePlacement`), orphan detachment on trash and embed edit
propagation (`convertToClone`, `reifyPlacementToWrapper`) run here.

## Gaps to fill first

- **`unpinBlock`** (2919) is an IPC write (`unpin_block`) that no test names.
  One case: a node pinned, then unpinned, leaves Favorites without it and its
  other places as they were. Filled 2026-12-07: `services/favorites.test.ts`,
  beside the module seam 9 makes.

The other exports no test names are held through their callers, which the
move keeps together or in modules the same tests import: `childRowsIn`,
`childOrderRows` and `countChildRowsUpTo` through `getChildren` and the long
lists; `cloneTarget`, `bareRow`, `keepingOwnWrappers` and
`moveTrashedRowsOut` through `convertToClone` and the trash; the four window
readers through `entries-window.ts` (`list-window`, `holders-kept`,
`unlinked-kept`).

## The numbers the split moves

Measured on `7b80687` with ESLint over the file and an empty suppressions
file (37 findings, all frozen today); the figures after are estimates, and
each commit gives the measured ones.

| Gate | Today | After, about | Why |
|---|---|---|---|
| `max-lines` | 1 | 0 | no file over 1,000 lines; the largest is `references.ts`, about 580 |
| `max-lines-per-function` | 5 | 5 | the five move whole: `getBlockReferences`, `movePlacement`, `reifyPlacementToWrapper`, `convertToClone`, `cloneTarget` |
| `complexity`, `sonarjs/cognitive-complexity` | 1, 1 | 1, 1 | `movePlacement` moves whole |
| Other rules (`no-non-null-assertion` 7, `aleph/no-sql-interpolation` 7, `array-type` 4, and the rest) | as frozen | the same totals | they move with their lines |
| dependency-cruiser known violations | 16 through this file | fewer, measured | the hub goes, and `stripOrgLinks`' chains |
| jscpd clones | 1 | 1 | moved, not merged (above) |
| `file-size-ceilings.json` | `placements.ts`: 3,044 | the entry goes | |

So the split should raise nothing. It rewrites the protected files all the
same, so the session needs `ALEPH_GATES_OVERRIDE`.

## Checks before the commit that ends it

`pnpm typecheck`, `pnpm lint` (then `pnpm lint:prune` and the new files'
suppressions), `pnpm depcruise`, `pnpm jscpd`, `pnpm knip`, `pnpm
check:ratchet`; the 75 test files that import `placements.ts` with the walks,
as `pnpm test:guarded` takes them; the whole e2e suite once on a scratch
build, since every row the window draws comes through `getChildren` and
`completeRows`; on the Mac, the budgets; the user's Aleph rebuilt and
relaunched.

## Routing

The cleanup's executor tier (`code-health.md`, Routing: opus/medium
executors), one sub-agent a step, the briefing session holding the board's
`working` note and the gates override. As in `split-blocks.md`, each step's
diff is read for a statement whose text changed on the way.
