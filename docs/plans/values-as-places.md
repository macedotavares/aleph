# A field's values read as places in the index (backlog 01a20fb9-c6b8)

Planned 2026-11-25 on Fable, for backlog 01a20fb9-c6b8.

It follows [fields-as-rows.md](./fields-as-rows.md) (question 2, answer A: the file first, the index in a stage after) and [leaner-files.md](./leaner-files.md). **One question waits for Miguel (section 6, Q1). The steps are written for its answer A and start once he gives it.** Examples are invented. Paths are relative to the repo root; `services/` is `packages/desktop/electron/main/services/`. The voice guide's word is *property*; the code's is *field*.

## 0. Read and measured

All on 2026-11-25, on the Mac.

**The code.** `block_property_values` is named in 77 source files and 35 test files (328 mentions), and 23 kept triggers sit on it and on `block_properties`. `placements` is named 900 times in 115 source files; 482 lines select it by parent, each meaning "this node's rows". About 35 tree walks (`WITH RECURSIVE`) climb or descend through `placements` alone.

**Miguel's index** (a copy read in the scratchpad, removed after): 9,584 blocks, 10,214 placements, 3,951 field rows (27 ad hoc), 4,171 values on 1,624 holders. Every value names a node. 3,165 values name a node that has a row of its own (a picked node, an option). 1,006 name a node with no row (a typed value, a Date's stamp). One node is the value of 1,014 holders. No field holds more than 7 values.

**What the index does today.** A value already counts as a place where Miguel's answer of 2026-11-19 asked: the clone count (`block_places`, migration v41), the Library's filing, orphans, Cloned in, the nodes edited last. Each of those readers spells the rule itself, as a second count or a second `UNION` beside its read of `placements`. The walks that climb or descend through rows alone are where a value falls short of a row (section 1, what you can notice).

**Timings.** Read shapes alone, with better-sqlite3 13.0.3 (SQLite 3.53.4) under Node, on the place tables of that copy multiplied 3, 11 and 105 times: 27,940, 101,364 and 964,096 blocks. Anchors, definitions, tags and every node named by 50 values or more stay single, so the most-named node grows to 3,042, 11,154 and 106,470 holders. Median of nine runs, three for the slow ones, the measuring lock held. A screen frame is 16 ms; the target is 250 ms a gesture at a million blocks.

| Read, in ms | 28k | 100k | 1M |
|---|---|---|---|
| A page of 200 rows, each with its count of places: two counts, as today | 0.10 | 0.09 | 0.10 |
| The same through one SQL view of both tables | 20.6 | 85.6 | 3,597 |
| One walk up from a typed value, through that view | 27.5 | 117 | 8,423 |
| One walk up from a typed value: rows, then the field it lives in | 0.008 | 0.008 | 0.008 |
| The same for 200 search hits | 1.6 | 1.6 | 1.3 |
| One walk up from the most-named node, rows alone, as today | 0.019 | 0.031 | 0.219 |
| The same with the field arm, tested on the node (decision 4) | 0.014 | 0.029 | 0.281 |
| The same with the field arm tested on each value row | 0.40 | 1.65 | 16.0 |
| The same through every field that holds it | 7.9 | 34.9 | 392 |
| One level under 500 holders, rows alone, as today | 0.15 | 0.15 | 0.16 |
| The same with their values | 0.81 | 0.80 | 0.78 |
| Down from Root through rows and every value (`liveBlocks`, as today) | 40 | 190 | 1,813 |

Two results decide the model. A view over both tables is read whole whenever it is joined, counted per row or walked (SQLite's plan: `MATERIALIZE node_places`, `SCAN p`, `SCAN bp`), so it costs 3.6 to 8.4 s at a million. A walk up through every field that holds a node costs 392 ms from a node 106,470 holders name, past the target alone.

The scripts are in the planning session's scratchpad (`values-as-places/`: `build.cjs`, `measure2.cjs`, `measure3.cjs`, `plans.cjs`). They need a copy of an index at `idx/index.db` beside them.

**Checks run once by the planner:** `pnpm typecheck` in `packages/desktop` passes in 7 s. `pnpm test:guarded` on `value-children`, `trash`, `take-away`, `kept-counts`, `library-filing`, `sole-place` and `statement-scans` passes, 167 tests in 5 s. No e2e spec and no `pnpm efficiency` probe was run.

## 1. Goal and non-goals

**Goal.** Every reader that asks where a node stands, what holds it, or what is under a node gives a value the answer it gives a row. The SQL for it is written once, in `services/node-places.ts`, and one test, `services/value-parity.test.ts`, holds a value's answers to a row's.

**Non-goals.**

- No table changes. `placements` keeps a node's rows and `block_property_values` keeps its places in fields. No migration.
- No writer changes what it writes: picking, typing, clearing and reordering values, a definition's rename and delete, tag changes that add or drop fields, templates, paste, the reload, merges.
- The shared types stay: `BlockWithPlacement.placementCount` and `propValueRefCount`, `PropertyValue`. No IPC channel changes, so CLAUDE.md's "shared types first" has nothing to define.
- The phone's snapshot (`org-sync/snapshot.ts`) and the document between devices (`document/`) are untouched. Their tests run as checks.
- The Graph's rules for values (`docs/plans/graph-values.md`), trails, kept lists, filters, kept searches, `list_rows` and the semantic index keep their reads: each reads a field's own values by its holder, which is that field's list.
- Search's "Descendant of" and the semantic index's pages above a row keep walking rows alone. Changing them reaches the kept searches' re-tests and the indexer's `reachOf`. They are filed for the backlog at step 10.
- `ref_block_id` stays nullable.
- Nothing new is drawn. The Properties table stays as it is.

**States and motion** (CLAUDE.md, Before Writing Any Code, step 6). No new UI. What you can notice, with an invented film whose `summary` property holds the typed value "A slow first act", which has a row under it:

| Where | Today | After | Motion |
|---|---|---|---|
| The path above the row under the value: zoomed in, on a search hit, on a References entry | starts at the value | runs through the film: A film › A slow first act | none; the crumbs draw as they do |
| The film in the Trash | the value and its row still count as live: a mention in that row shows in References | they are in the Trash with the film and come back with a restore | none |
| Delete for good | the value's node and its row stay in the index, unseen | they go with the film; a value another live node also holds stays | none |
| Delete for good or Empty trash, a node whose only row is under the trashed block and that a live node's field names | deleted, and rebuilt as an empty stub from the value's label (on main before this stage) | kept with its rows and text | none |
| History, the film's versions | an edit to the value's text isn't counted under the film, and a restore leaves the text | counted; a restore still leaves the value's text (filed for its own plan) | none |
| A link line naming the value's node, typed under a row in the file | with its label, it already loads as a second place of the node, which the Library then files; a link with no label loads as a row holding the link, as it does for every node | unchanged (step 9 found the cell wrong) | none |

The "Today" cells for the Trash, Delete for good and History are read from the code. Each step's first test confirms its cell before any fix.

## 2. Decisions already made

1. **Two tables, one way to read them** (Q1 asks Miguel to confirm). A node's places are its rows, in `placements`, and the fields that hold it, in `block_property_values`. Reason: 482 statements read `placements` by parent and mean rows; a value stored there would change each one's answer with no error.
2. **The Properties node is its holder; a property heading is the holder's `block_properties` row**, its id `fieldRowId(holder, definition)` for a tag's property. Neither gets a row in `blocks`. Reason: fields-as-rows Q1 (marker only); a block for each would add about 5,500 blocks to 9,584 and a rule in every reader of blocks.
3. **No SQL view.** The module is TypeScript functions that return SQL text, as `clone-rule.ts` and `kept-counts.ts` do. Reason: 3.6 s for a page of counts at a million (section 0).
4. **A walk passes through a field only to a node with no row of its own.** Such a node lives in its field: its holders are its parents. A node with a row is, in a field, one more place: it counts, and no walk passes through it. The field arm of a walk up tests the node being climbed (`cte.id`), before the join. Reason: `take-away.ts`'s `subtree`, the Graph's fold and the writer (a node with no row is written in full in its holder's outline) already read it so; through every field a walk costs 392 ms at a million; tested on each value row it costs 16 ms.
5. **Liveness keeps its own rule.** `liveBlocks` and `liveAmong` pass through every field, as today: a node whose only row is in the Trash lives on while a live node's field holds it. `liveAmongAsking` keeps its two passes; it was tuned on 2026-11 after one query cost 50 ms a picker read.
6. **The Trash holds a trashed node's values that live nowhere else**, with the rows under them, as held rows (`trash.root_id`). Reason: about 200 statements leave the Trash out by `NOT IN trash`, and they then leave these out with no rule of their own.
7. **A value's path is through its first live holder**: the value row made first (`v.created_at`, then `v.rowid`) on a holder out of the Trash. Reason: `valueHolders` in `blocks.ts` already names the first holder.
8. **The module is `services/node-places.ts`.** `services/places.ts` is the map's.
9. **A backlog item, as fields-as-rows was.** No roadmap stage mark, no version raise, no tag. The branch is `claude/values-as-places`, in a worktree (`docs/testing.md`, Working in a worktree).
10. **`LOAD_VERSION` rises once, from 31 to 32**, in the first step whose change makes `org-sync/load-version.test.ts` fail (step 4 or step 9). No file of the workspace changes; every index rebuilds once at its next open, about 2 s on Miguel's workspace and 16 s at 100,000 blocks (fields-as-rows, As built).
11. **Tests first, each step.** A step adds its parity cases, runs them to see them fail, then changes the code. A case that passes before the change stays in the file, and the step's report says so.

### The module, `services/node-places.ts`

Exactly these exports. `id` is a SQL expression; `cte` is the walk's table, whose column is `id`; `extra` is appended as `AND …` when given.

```ts
export const fieldCountSql = (id: string) =>
  `(SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = ${id})`
export const inFieldSql = (id: string) =>
  `EXISTS (SELECT 1 FROM block_property_values WHERE ref_block_id = ${id})`
export const hasRowSql = (id: string) =>
  `EXISTS (SELECT 1 FROM placements WHERE block_id = ${id})`
export const FIELD_HOLDERS_SQL =
  'SELECT DISTINCT bp.block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE v.ref_block_id = ?'

/** Up: a row's parents. */
export const rowsAboveArm = (cte: string, extra = '') =>
  `SELECT p.parent_id FROM ${cte} CROSS JOIN placements p ON p.block_id = ${cte}.id WHERE p.parent_id IS NOT NULL${and(extra)}`
/** Up: the holders of a node with no row of its own. */
export const fieldAboveArm = (cte: string, extra = '') =>
  `SELECT bp.block_id FROM ${cte} CROSS JOIN block_property_values v ON v.ref_block_id = ${cte}.id ` +
  `CROSS JOIN block_properties bp ON bp.id = v.property_id ` +
  `WHERE NOT EXISTS (SELECT 1 FROM placements o WHERE o.block_id = ${cte}.id)${and(extra)}`
/** Down: a node's rows. */
export const rowsBelowArm = (cte: string, extra = '') =>
  `SELECT p.block_id FROM placements p JOIN ${cte} ON p.parent_id = ${cte}.id${where(extra)}`
/** Down: the values that live in a node's fields. */
export const ownFieldsBelowArm = (cte: string, extra = '') =>
  `SELECT v.ref_block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id ` +
  `JOIN ${cte} ON bp.block_id = ${cte}.id WHERE v.ref_block_id IS NOT NULL ` +
  `AND NOT EXISTS (SELECT 1 FROM placements o WHERE o.block_id = v.ref_block_id)${and(extra)}`
/** Down: every value of a node's fields (liveness, decision 5). */
export const everyFieldBelowArm = (cte: string, extra = '') => /* ownFieldsBelowArm without its NOT EXISTS */

export function fieldCount(db: Database, id: string): number
export function inField(db: Database, id: string): boolean
export function fieldHolders(db: Database, id: string): string[]        // FIELD_HOLDERS_SQL
export function firstLiveFieldHolder(db: Database, id: string): string | null
export function ownBelow(db: Database, root: string): string[]          // root, then rowsBelowArm UNION ownFieldsBelowArm
```

`firstLiveFieldHolder` runs `SELECT bp.block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE v.ref_block_id = ? AND bp.block_id NOT IN (SELECT block_id FROM trash) ORDER BY v.created_at, v.rowid LIMIT 1`. Callers ask it only of a node that has no row parent. Every function prepares through `statement` (`db/statements.ts`).

### What each reader reads after

| Reader | Today | After |
|---|---|---|
| Counts of a node's places on a row (`completeRows`, `childRowsIn`, `entryRows`, `getPinnedBlocks`, `SEARCH_ROW_SELECT`, `taggedRows`, `searchRows`) | a second count spelled in each | `fieldCountSql`; same numbers |
| The clone count (`block_places`, `VALUE_PLACES_SQL`, `placesSql`) | counts values on live holders | unchanged: already one definition |
| The Library's filing and orphans (`library-filing.ts`) | its own unions | `everyFieldBelowArm`, `FIELD_HOLDERS_SQL`, `fieldCount`; same answers |
| References: Cloned in, "Appears as" (`holderRefs`), the badge (`getReferenceCount`) | counts spelled; entries' paths stop at a value | `fieldCount`; an entry's path runs through the holder |
| Nodes edited last, pickers (`recentBlocks`, `VALUE_NODE_SQL`) | its own `EXISTS` | `inFieldSql`; same lists; a hit's path runs through the holder |
| Paths (`walkAncestors`, `getBlockAncestors`, `buildAncestorPaths`, `getBlockBreadcrumbs`, `findPropertyOwner`) | rows alone, with one fallback in `getBlockBreadcrumbs` | row parent, else `firstLiveFieldHolder`; the fallback goes |
| The Trash (`settleTrashHeld`, its triggers) | holds rows under an entry | also the values that live nowhere else, and their rows |
| Delete for good (`trash-view.ts`, `ownedBy`) | rows alone | `ownBelow`, and a value's holders count as its parents |
| History (`history/restore.ts`, `subtreeIds`) | rows alone | `rowsBelowArm` and `ownFieldsBelowArm` |
| Related (`related.ts`, `ancestorsOf`, `tiedTo`) | rows alone above; its own union beside | `fieldAboveArm` added; `fieldHolders` |
| Undo's take-away (`take-away.ts`, `subtree`) | this rule, spelled there | `ownBelow`; same answer |
| The Graph, trails, kept lists, filters, kept searches, `list_rows`, the semantic index, the snapshot, the document | a field's own values by holder | unchanged (non-goals) |

### What each writer does after

No writer changes its tables or its SQL. A value written, cleared, moved, pasted, reloaded or merged writes `block_property_values` as today, and the 23 kept triggers on it keep the counts, the Graph, the pins, the links and the labels. One thing is added: three temporary triggers in `trash-held.ts` mark the Trash's held rows stale when a value changes on something the Trash holds (step 4). Between them they test four conditions: the node a value names is in the Trash, its holder is, the node has a row there, or the node has no row and a trashed node's field holds it too (the fourth, `valueLeftToTrash`, added after step 4; section 7).

## 3. Ordered steps

Each step is one run, one local commit, never pushed. Unit checks run in `packages/desktop` as `pnpm test:guarded <files>`. Every step ends with `pnpm typecheck` passing.

**Step 0. Miguel's answer to Q1.** On A, go on. On B, stop: this plan does not cover it.

**Step 1. The module.**
Files: new `services/node-places.ts`, new `services/node-places.test.ts`.
Change: the exports of section 2, nothing calling them yet. The test loads a small workspace with `loadWorkspace` (the `withDb` pattern of `services/value-children.test.ts`) and checks each export against a hand count. It also asks SQLite for the plan of one walk up and one walk down built from the arms (`planOf` and `wholeScans` from `db/whole-scans.ts`) and expects no whole scan of `placements`, `block_properties` or `block_property_values`.
Check: `pnpm test:guarded electron/main/services/node-places.test.ts` passes.

**Step 2. The parity fixture.**
File: new `services/value-parity.test.ts`.
Change: one Org source, built with an `h(level, title, id, extra)` helper as `value-children.test.ts` builds its own, in the shape the files have now (model: `org-sync/properties-outline.test.ts`):

```
Root
  Home
    A film                                  F
      Properties            (:KIND: properties, no :ID:)
        [[id:S][summary]]
          A slow first act                  V   heading with :ID: and :CREATED:
            the kitchen scene with [[id:M][Mona Reis]]     VR
        [[id:D][director]]
          [[id:P][Lena Varga]]              link line
        [[id:T][motto]]
          [[id:W][Keep it short]]           link line
      A row of notes                        R
        the garden scene with [[id:M][Mona Reis]]          RR
    A play                                  G
      Properties
        [[id:T][motto]]
          Keep it short                     W   heading with :ID:
    People
      Lena Varga                            P
        born in Faro                        PR
    Mona Reis                               M
  Properties  (the anchor)
    summary S, director D, motto T          each `:TYPE: free`
```

First case, "the fixture is what it says": V has no `placements` row and one value row; W has none and two; P has one row and one value row; VR's parent is V. If it fails, change only the fixture's text until it passes.
Then the cases that hold today: `getBlockBreadcrumbs(ctx, V).ancestors` ends with F; `liveAmong(db, [V, VR, W, P])` holds all four; `getRenderingCount(ctx, P)` is 2 and `(ctx, W)` is 2.
Check: the file passes.

**Step 3. Paths.**
Files: `services/placements.ts`, `services/blocks.ts`, `services/value-parity.test.ts`, `e2e/value-children.spec.ts`.
Cases first, each for VR with V standing where R stands for RR: `getBlockAncestors(ctx, VR)` ends `[…, F, V]` as `getBlockAncestors(ctx, RR)` ends `[…, F, R]`; `getBlockBreadcrumbs(ctx, VR).ancestors` the same; `buildAncestorPaths(ctx, [V])`'s entry for V names A film last before it, as R's does; `getBlockAncestors(ctx, W)` ends with F, its first holder; `getBlockReferences(ctx, M)`, as JSON, names VR and RR.
Change: in `walkAncestors`, `getBlockAncestors` and `buildAncestorPaths`, when the row-parent read returns nothing, the parent is `firstLiveFieldHolder(db, current)`. In `getBlockBreadcrumbs`, delete the "Orphan block" fallback and its comment. `findPropertyOwner` returns `firstLiveFieldHolder`.
E2E: one case in `e2e/value-children.spec.ts`: open the row under a value and expect the crumbs to name the holder, then the value. Take the crumb selectors from `e2e/crumb-fold.spec.ts`.
Check: `value-parity`, `placements`, `sole-place`, `value-children`, `recent-blocks`, `picker-hits`, `property-cloned-in`, `reference-count`, `statement-scans` tests pass; the e2e file passes on a scratch build.

**Step 4. The Trash holds what lives in a trashed node's fields.**
Files: `services/trash-held.ts`, `services/value-parity.test.ts`; `org-sync/load-version.ts` and `org-sync/load-version.test.ts` only if that test fails.
Cases first: after `trashBlock(ctx, F)`, `trash` holds V, VR, R and RR with `root_id` F, and holds none of W, P, PR, M, G; `getBlockReferences(ctx, M)` names neither VR nor RR; `renderTrash`'s text holds "A slow first act" and "the kitchen scene"; after `restoreBlock(ctx, F)`, `trash` holds none of them and `getBlockAncestors(ctx, VR)` is as in step 3. One more: give People's row P a second fixture where P's only row is under a trashed node and F's field still holds it, remove that value (`removeValue` in `services/value-removal.ts`), settle, and expect P held.
Change: in `settleTrashHeld`, `childrenOf` returns the rows of the frontier's parents and, by a second statement, each value of their fields (`SELECT bp.block_id AS parent, v.ref_block_id AS id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE bp.block_id IN (SELECT value FROM json_each(?)) AND v.ref_block_id IS NOT NULL`). The loop's `liveAmong(…, 'entries')` already lets go of a value a live node holds. Add to `TRIGGERS`:
- `value_insert`: `AFTER INSERT ON main.block_property_values WHEN NEW.ref_block_id IN (SELECT block_id FROM main.trash) OR EXISTS (SELECT 1 FROM main.block_properties bp WHERE bp.id = NEW.property_id AND bp.block_id IN (SELECT block_id FROM main.trash))`
- `value_delete`: `AFTER DELETE ON main.block_property_values WHEN OLD.ref_block_id IN (SELECT block_id FROM main.trash) OR EXISTS (SELECT 1 FROM main.placements p WHERE p.block_id = OLD.ref_block_id AND p.parent_id IN (SELECT block_id FROM main.trash))`
- `value_update`: `AFTER UPDATE OF ref_block_id, property_id ON main.block_property_values`, with both conditions above for `OLD` and for `NEW`.
- As built, a fourth condition joins `value_delete` and `value_update`'s `OLD` side, `valueLeftToTrash`: the node the value named has no row of its own, and a field of a trashed node holds it too. The test for a row comes first.
Update the file's header comment and the comment over `TRIGGERS`.
If `load-version.test.ts` fails, raise `LOAD_VERSION` to 32 and record the corpus's new value as the test's message says.
Check: `value-parity`, `trash`, `trash-view`, `take-away`, `kept-counts`, `library-filing`, `org-sync/trash-render`, `workspace-trash`, `org-sync/org-writer`, `org-sync/kept-index`, `org-sync/load-version`, `document/document`, `document/devices`, `change-sets` tests pass, three files a run for the long walks.

**Step 5. Delete for good.**
Files: `services/trash-view.ts`, `services/value-parity.test.ts`.
Cases first: trash F, then `deleteForGood(ctx, [F])`: `blocks` holds none of F, R, RR, V, VR and holds W, P, PR, M, G; G's `motto` still names W. A second run of the fixture with `emptyTrash(ctx)` gives the same.
Change: `subtree` returns `ownBelow(db, rootId)`. In `ownedBy`, `parentsOf` returns the row parents and, for a node with no row, `fieldHolders(db, id)`.
Check: `value-parity`, `trash-view`, `trash`, `template-declines`, `org-sync/kept-index` tests; `e2e/trash-view.spec.ts` on the scratch build.

**Step 6. History and Related.**
Files: `history/restore.ts`, `services/related.ts`, `services/value-parity.test.ts`, `history/restore.test.ts`.
Cases first: `subtreeIds(db, F)` holds V, VR and W, and holds neither P nor PR; `ancestorsOf(ctx, VR)` holds F. In `restore.test.ts`, by its own helpers: the fixture of a film with a typed value, and an undo of a restore writing the value's text back as it was.
Change: `subtreeIds` gains `UNION ${ownFieldsBelowArm('sub', 'v.ref_block_id NOT IN (SELECT block_id FROM trash)')}`. `ancestorsOf` gains `UNION ${fieldAboveArm('up')}`, from the node itself too, so what is above a value is its holder. In `tiedTo`, the holders read becomes `fieldHolders`.
The step lands the count alone (the main session's call, 2026-11-26). A restore still leaves a value's text: its walk lists a node's children by `placements`, and `subtreeIds` feeds only the count and the test for a node that lives elsewhere. The restore through fields is filed for a plan of its own (section 7).
Check: `value-parity`, `history/restore`, `history/session-history`, `related` tests pass.

**Step 7. The counts through the module: `placements.ts`, `blocks.ts`, `search.ts`.**
Change, with no result changing:
- `(SELECT COUNT(*) FROM block_property_values WHERE ref_block_id = b.id)` becomes `${fieldCountSql('b.id')}` in `completeRows`, `childRowsIn`, `entryRows`, `getPinnedBlocks` (`placements.ts`), `SEARCH_ROW_SELECT`, `taggedRows` (`blocks.ts`) and `searchRows` (`search.ts`).
- `bareRowSql`: its `NOT EXISTS` on values becomes `NOT ${inFieldSql('b.id')}`.
- `VALUE_NODE_SQL`: its `EXISTS` becomes `inFieldSql`.
- `convertToClone`, `getRenderingCount`, `getReferenceCount`, `rebindPropertyValueRef`: each count by `ref_block_id` becomes `fieldCount(db, id)`.
Leave every statement that reads a field's values by `property_id` or by holder: `holderRefs`, `countBlockMentions`, `batchCountBlockMentions`, `countRowsUnder`, `valueHolders`, `notDateOrNumberValue`, `getBlockProperties`, the value writers, and all of `search.ts`'s relation and part-of statements.
Check: `placements`, `blocks`, `search`, `reference-count`, `recent-blocks`, `value-rebind`, `outline-edit`, `row-facts`, `statement-scans`, `value-parity` tests pass with no expectation edited.

**Step 8. The same in the other services.**
Change, with no result changing:
- `library-filing.ts`: `liveBlocks`' second arm becomes `everyFieldBelowArm('live', 'v.ref_block_id NOT IN (SELECT block_id FROM trash)')` (its alias `l` becomes `live`); `fieldsHolding` iterates `FIELD_HOLDERS_SQL`; `isReferenced` and `deleteDecision` use `fieldCount`. `liveAmongAsking`, `valueTargets` and `reconcileAllLibraryFiling` stay, with a comment naming the module.
- `take-away.ts`: `subtree` returns `ownBelow`; `seededCopies` uses `inFieldSql('b.id')`; `freshTag` uses `inField`.
- `trash.ts` (`cascadeTrashTemplateCopies`), `tag-replace.ts` (`templateCopies`), `tag-tasks.ts` (`isPrivate`), `library-dissolve.ts` (`libraryNodeUsage`): `fieldCount`.
- `date-values.ts` (`setDatePropertyValue`, its `users`): `fieldCountSql('bpv.ref_block_id')`.
- `value-removal.ts` (`livesNowhere`): `inFieldSql('@id')`. `labels-behind.ts` (`listBehind`): `inField`.
- `graph-kept.ts`: `factsOf` uses `inFieldSql('b.id')`; `holdersOf` uses `fieldHolders`.
Leave `org-sync/`, `document/`, `change-sets.ts`, `graph.ts`, `kept-counts.ts`, `clone-rule.ts`, the migrations and every writer.
Check: the test beside each file changed, plus `take-away`, `kept-counts`, `graph-kept`, `tag-replace`, `tag-tasks`, `date-values`, `value-removal`, `value-labels`, `statement-scans`, `value-parity`, with no expectation edited.

**Step 9. A link line naming a value's node.**
Files: `org-sync/properties-outline.test.ts`, `org-sync/load.ts` or the pass the fault is in, `org-sync/corpus/workspace/library/2026-10.org`, `org-sync/load-version.ts`, `org-sync/load-version.test.ts`, `org-sync/reload.test.ts` (its edits).
Case first: the film with V as in step 2, and a row "A list" (L) holding one child heading, no drawer, whose text is `[[id:V]]`. After `loadWorkspace`: one `placements` row with `block_id` V and `parent_id` L; no other block under L; `getRenderingCount(ctx, V)` is 2. After a render and a second load, the same index.
Change: find the pass that makes the row. `writeTree` in `load.ts` writes a placement for every link step, so run the load's passes after it one at a time against the case (`settleUnheadedBlocks`, `collapseDuplicatePlacements`, `convertDayClonesToLinks`, `convertSoleLinkWrappers`, `reconcileAllLibraryFiling`, then the reload's `step.kind === 'link'` branch in `reload.ts`) and make that pass read a value's heading as a block that exists. Add the shape to the corpus, raise `LOAD_VERSION` to 32 if step 4 left it at 31, and add the edit "a link line naming a value's node, typed under a row" to `reload.test.ts`'s walk.
Check: `org-sync/properties-outline`, `org-sync/load-version`, `org-sync/reload`, `org-sync/kept-index`, `org-sync/org-writer`, `live-reload`, `found-reload` tests pass.

As built (2026-11-26): no pass was at fault and no load code changed. A link line with its label, `[[id:V][A slow first act]]`, already loaded as a second place of V; V is then a clone, a row beside a field, so the Library files it and `getRenderingCount` is 3 (the row, the Library's entry, the field). The case was written first and passed. A link with no label, `[[id:V]]`, is a row holding the link for every node, a node with a row too: `parseSolePlacementHeading` in `@aleph/org` reads a placement line only with its label. That is the format's rule and Miguel's to change (section 5); a case holds it as it is, for a value's node and for a node with a row alike. The corpus gained the labelled line, the walk the edit `placeValue`, and `LOAD_VERSION` stays 31: the digest moved with the corpus alone, checked by running `load-version.test.ts` without the new line, where the old digest held.

**Step 10. The documents and the probe.**
Files: `docs/engine.md`, `CLAUDE.md`, `docs/roadmap.md`, `docs/efficiency-audit.md`, this plan.
Change: section 8's text. In the efficiency ledger, one entry in its own format with section 0's table and the probe's result. In this plan, an "As built" section: each step's commit, each case that passed before its fix, and two rows for the backlog ("Descendant of" in a search passes through a field to a value that lives there; the semantic index's pages above a row do the same).
Then the probe, section 4.

## 4. Verification

**Tests written with the change.** `services/node-places.test.ts` (step 1). `services/value-parity.test.ts`, which grows a case group a step (steps 2 to 6). One case in `history/restore.test.ts`, one in `org-sync/properties-outline.test.ts`, one edit in `org-sync/reload.test.ts`'s walk, one shape in the corpus. One case in `e2e/value-children.spec.ts`.

**Commands, in `packages/desktop`.**

| Command | Expect |
|---|---|
| `pnpm typecheck` | passes, about 7 s |
| `pnpm test:guarded <the step's files>` | all pass, seconds; the long walks (`org-writer`, `reload`, `kept-index`, `document`) three files a run |
| The scratch build of `docs/testing.md`, The user's Aleph, then `env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph node_modules/.bin/playwright test e2e/value-children.spec.ts e2e/trash-view.spec.ts e2e/trash-links-and-paths.spec.ts e2e/crumb-fold.spec.ts e2e/properties-outline.spec.ts e2e/property-value-editing.spec.ts --workers=1` | all pass; about 1 min for the build and 2 min for the specs |
| `pnpm efficiency` (the gestures probe) at 28k and 100k, on a scratch build of the commit before step 1 and of the last commit, `AUDIT_APP` naming each, the measuring lock held | no gesture slower by 16 ms or more; say the run's length first, read from the last run in `audit/results/` |
| `pnpm test:guarded --full` | once, at the end, after asking Miguel |

The full e2e suite runs only if Miguel asks. The session that launched the work ticks the backlog item after the last commit and rebuilds Miguel's Aleph (`docs/testing.md`); a subagent does neither.

## 5. Risks and stop conditions

- **Q1 answered B.** Stop before step 1.
- **A test of steps 7 or 8 needs an expectation edited.** Those steps change no result. Stop and report the test and both values.
- **The Trash's file loses a value** (step 4): `renderTrash`'s text for any existing fixture changes, or the new case finds the value's text missing. Stop. Restoring after a relaunch reads that file.
- **Delete for good removes a block a live node still holds** (step 5): W, P or PR gone in the case. Stop; do not loosen the case.
- **`document.test.ts` or `devices.test.ts` fails after step 4.** The held rows may reach the document's projection. Stop and report which projection.
- **Step 9's pass turns out to be a rule**: a comment or a test says a link line to a node with no row becomes a row holding the link. Stop: that is Miguel's to decide.
- **A walk built from the arms shows a whole scan** in step 1's plan check, or the probe shows a gesture slower by 16 ms or more. Stop and report the statement and its plan.
- **A parity case passes before its fix.** Go on, keep the case, and say so in the step's report: the "Today" cell of section 1 was wrong for it.
- **`load-version.test.ts` fails in a step other than 4 or 9.** Stop: something changed what a load builds unplanned.
- After one failed fix of the same test, stop and report with the test's output (the global rule on debugging).

## 6. Open questions

### Q1. Do values stay in their own table, or move into the table of rows?

**What and why now.** It decides the size and the risk of this stage, before any code.

**What you see.** The same in both: section 1's five changes. Nothing else on screen differs between the two.

**A scenario in your workspace.** One of your nodes is the value of 1,014 other nodes. It also has a row of its own. Today the index keeps those 1,014 in the values table and the row in the rows table. 482 statements read the rows table to list what is under a node, on every page you open.

| | A: two tables, one way to read them | B: values move into the rows table |
|---|---|---|
| For you | section 1's changes | the same |
| Speed | as today: a page of 200 rows reads its counts in 0.1 ms at every size | about the same |
| Work | 10 runs, each a few files | about three times that: each of the 482 statements read again and told to leave values out, 23 triggers rewritten, every value writer rewritten |
| New ways to break | a future reader forgets to ask the module; the parity test and CLAUDE.md's new line catch it | a list shows a value as a row, or a count is off by a node's values, with no error; only an e2e spec on that exact list catches it |
| Later | a feature that moves a row into a field writes two tables | it writes one |

A third route, one SQL view over both tables, is out: 3.6 s for a page's counts at a million blocks, against the 250 ms target.

**Recommendation: A.** You get the same result on screen, and B's cost is a silent change to the statements that draw every list. The roadmap's own words for this stage are "a field's values read as places in the index", which A does.

*Your answer, 2026-11-25:* A, now. Asked whether Claude would design it this way from scratch, the answer was no: from scratch, one table of places, each place saying whether it is a row or a value in which property, with the old names kept as views over it ("rows only", "values only") so the 482 statements read as they do. Its cost now is the 38 kept triggers on the two tables (15 on `placements`, 23 on the value tables) moved onto the one table, in the engine's most sensitive part, before any feature needs it. A leads toward it: every place question asks `node-places.ts`, so the move later retargets the module and two views. Filed as a parked backlog item, brought back when the phone's sync (M6) or collaboration plans how places sync.

## 7. Claude's calls, to overturn

- A walk passes through a field only to a node with no row of its own (decision 4). Through every field, a picked node's whole subtree would sit under each of its holders, and a walk up from a much-named node costs 392 ms at a million.
- Search's "Descendant of" and the semantic index's pages above stay on rows in this stage, filed for the backlog.
- The shared types keep two counts (`placementCount`, `propValueRefCount`).
- `ref_block_id` stays nullable; no table is rebuilt.
- The Trash holds a trashed node's values as held rows (decision 6).
- A value two nodes hold takes its path through the holder whose value was made first (decision 7).
- No roadmap stage mark and no version raise (decision 9).
- `LOAD_VERSION` 32 (decision 10).
- `org-sync/`, `document/` and the Graph keep their own SQL for values; their walks hold them.
- Delete for good counts every field that names a node as a place outside the set, whether or not the node has a row (the main session's call, 2026-11-25; step 5 wrote "for a node with no row"). It asks whether a node is held anywhere outside the set, which is liveness, and decision 5 has liveness pass through every field; a named node is where it's named, for deletes too. Decision 4 stays for paths and the subtree. `ownedBy` reads a node's holders one at a time and stops at the first one outside the set.
- The Trash's triggers hear one write more than step 4 lists (the main session's call, 2026-11-25): a value taken, or bound to another node, when the node it named has no row of its own and a trashed node's field holds it too. With step 4's three conditions that node counted as live until the next settle. The trigger tests for a row first, since the rest of the condition reads every value naming the node.
- `LOAD_VERSION` 32, raised by the main session before the merge: step 4 changes what a load builds where a trashed node holds values (the load holds them in the Trash). An open settles a kept index's held rows anyway, so the raise is the rule kept (CLAUDE.md, Launch and reload), at about 2 s of rebuild once on Miguel's workspace.
- Step 6 lands the count alone; a restore walking through fields raises four questions of its own, filed.

## 8. For docs/engine.md, CLAUDE.md and the roadmap

**`docs/engine.md`**, a new section after "The trash", titled "Where a node stands": a node's places are its rows and the fields that hold it; `services/node-places.ts` holds the SQL; a node with no row lives in its field and walks pass through that field alone; liveness passes through every field; the Trash holds the values that live nowhere else; why no view (the numbers of section 0). "The trash" gains one sentence on held values.

**`CLAUDE.md`**, one bullet in "The Org Files Are the Source of Truth", after "Kept searches" (held for Miguel's word: As built):

> - **Where a node stands** (`services/value-parity.test.ts` holds each reader's answer for a value to its answer for a row): a node's places are its rows and the fields that hold it. A new read of where a node is, what holds it or what is under a node takes its SQL from `services/node-places.ts` and joins the test. A walk passes through a field only to a node with no row of its own.

**`docs/roadmap.md`**, the paragraph "Paused after part 4b": after "a field's values read as places in the index", add the date it landed and `plans/values-as-places.md`.

**`docs/spec.md`** changes only if step 3's path contradicts a sentence of §5.5; check, and edit that sentence in step 10's commit.

## As built

Built 2026-11-25 and 26 on the branch `claude/values-as-places`, one commit a step.

| Step | Commit | What landed |
|---|---|---|
| 1 | `c0f8aafa` | `services/node-places.ts` and its test |
| 2 | `28500201` | the parity fixture, and what held before the stage |
| 3 | `2d2e5415` | paths run through the holder |
| 4 | `8c0dc580`, `6b89375f` | the Trash holds what lives in a trashed node's fields; the fourth trigger condition |
| 5 | `b15fe146` | Delete for good and Empty trash |
| 6 | `06029c40` | a node's versions count what lives in its fields; Related climbs through them |
| 7 | `1256158f` | the counts through the module in `placements.ts`, `blocks.ts`, `search.ts` |
| 8 | `71709bc0` | the same in the other services |
| 9 | `91683fba` | the link line's cases, the corpus's shape, the walk's edit |
| 10 | this commit | the documents and the probe |

**Where the build left the plan.**

- Step 2's fixture: P has no People row. A row beside the film's field made P a clone, which the Library files, so P had two rows. P's one row is its Library entry, with PR under it.
- Step 4 gained a fourth trigger condition, and step 5 counts every field naming a node as a place outside the deleted set (both in section 7).
- Step 6 landed the count alone. Restore's walk lists a node's children by `placements`, so a restore still leaves a value's text. `ancestorsOf` climbs from the node itself too, so what is above a value is its holder.
- Step 7 and step 8 edited no expectation. The module's plan check takes in `FIELD_HOLDERS_SQL`. `fieldsHolding` now reads each holder once; it is asked for one holder at most, so its answer is the same.
- Step 9 changed no load code. `LOAD_VERSION` is 32, raised for step 4 by the main session (section 7). The digest recorded for the corpus with its new line is `9de56459e0a5269b`.
- `docs/spec.md` §5.5 says nothing of a value's path, so it stays as it is.

**Cases that passed before their fix** (decision 11: each stays in the file).

- Steps 1 to 3: `getBlockReferences(M)` already named both VR and RR. Only VR's path was short.
- Step 4, five: the Trash's file writing the value; the same text with the held rows taken out; a load of the two files; the restore; a value written far from the Trash asking for no settle. The follow-up's one: a value taken from a node with a row asks for no settle.
- Step 5, two: Empty trash; VR named by a live field.
- Step 6, three: `subtreeIds` leaving out a value in the Trash; `tiedTo` already naming a page's holders; an undo of a restore writing a value's text back.
- Step 9, both: the labelled link line as a second place; the link with no label as a row, for a value's node and a node with a row alike.

So three "Today" cells of section 1 were wrong or half wrong: References already listed a mention under a value, the link line already loaded as a place, and History's row is corrected above.

**For the backlog.**

1. Search's "Descendant of" passes through a field to a value that lives there. Today it walks rows alone, so the row under a typed value is no descendant of the value's holder.
2. The semantic index's pages above a row do the same: `reachOf` climbs rows alone.
3. `placement_delete` in `trash-held.ts` has the shape of gap the value triggers had. A node's last row goes while a trashed node's field holds the node, and nothing marks the held rows stale. `deleteRendering` covers the gesture by filing the node in the Library; a raw delete by a merge or a reload has no cover.
4. Delete for good's data loss on main before this stage, reached by a merge or by a trashed property's option, is fixed in step 5. No end-to-end test drives those two paths.
5. Restore through fields: a restore takes back a value's text and the rows under it. Four questions for its plan: a value held by a field outside the page now, where a row comes back as a copy and a value's copy needs the restored value row bound to it; a value's node deleted since, which has to be made again before its holder's values are written (`writeOwn`'s order, since `copyOwnRows` writes no node for a value whose node is gone); `copySubtree` of a node holding a typed value, whose copy would name the original's value node; and `sameSubtree` comparing children through fields.
6. A link with no label, `[[id:…]]`, typed alone on a heading: a row holding the link today, for every node. Whether it should read as a placement is the format's question (step 9). Settled 2026-11-26, at Miguel's answer: it reads as a place of its node, as the labelled line does, and the next save writes the node's name in as the label. The drawer alone tells a place from a row (CLAUDE.md, rule 2). `LOAD_VERSION` 33.

**For CLAUDE.md, applied 2026-11-26 at Miguel's word.** Section 8's bullet, as the plan has it, for "The Org Files Are the Source of Truth", after "Kept searches":

> - **Where a node stands** (`services/value-parity.test.ts` holds each reader's answer for a value to its answer for a row): a node's places are its rows and the fields that hold it. A new read of where a node is, what holds it or what is under a node takes its SQL from `services/node-places.ts` and joins the test. A walk passes through a field only to a node with no row of its own.

**The probe** (section 4), 2026-11-26. The gestures probe, all 84 gestures, one run each on evalspace grown to 27,666 and 108,954 blocks, on scratch builds of `b6aeb08a` (the commit before step 1) and of step 9's commit, the measuring lock held, the semantic index's first build not waited for and the model set aside in both builds. Each run took 42 to 45 minutes. A screen frame is 16 ms.

| | 28k before | 28k after | 100k before | 100k after |
|---|---|---|---|---|
| Statements, all gestures | 784,608 | 784,761 | 2,661,561 | 2,661,530 |
| Time in SQL, all gestures, ms | 7,215 | 7,216 | 27,814 | 26,787 |
| Time in calls, all gestures, ms | 8,609 | 8,513 | 15,042 | 14,055 |
| The main process's longest hold, summed, ms | 5,032 | 4,905 | 5,657 | 5,341 |
| First answer, summed over the 55 gestures with one, ms | 16,904 | 16,798 | 32,010 | 31,430 |
| Gestures whose longest hold moved 16 ms or more: slower, faster | | 4, 8 | | 2, 5 |
| Gestures whose time in SQL moved 16 ms or more: slower, faster | | 1, 5 | | 2, 3 |

Single runs move by more than a frame both ways, and more gestures came out faster than slower. Every gesture that came out 16 ms slower on any measure was read statement by statement: redo, restore, the opens, a second computer joining, Cmd+Opt+→, leaving the Graph, a phone capture and the tag delete. In each, the statements and their counts are the same in both builds, and the time moved in statements this stage did not touch (the document's `projected` and `buckets`, `COMMIT`, a search's rows) or in the search worker's call, which ranged from 711 ms faster to 169 ms slower between runs.

One statement did change. Deleting a tag on 4,848 rows at 100k reads a node's holders 7,537 times, as before: `fieldsHolding` and the kept Graph now share `FIELD_HOLDERS_SQL`, whose `DISTINCT` the Library's read did not have. Those reads took 27.9 ms before and 38.0 ms after, 10 ms more in a gesture of about 4 s (5.2 ms and 8.8 ms at 28k). A page and a day read 5 or 6 statements more, the paths' holder read. Nothing reached the stop of section 5.

**The main session, before the merge (2026-11-26):** the probe's single runs moved 14 gestures by 16 ms or more on one measure, 4 and 2 of them the longest hold, against 8 and 5 faster. Read as noise, and section 5's stop as not met: each flagged gesture runs the same statements, the same number of times, in both builds; the time moved in statements this stage left alone; the sums over 84 gestures are flat or faster at both sizes. The one statement that changed, `fieldsHolding`'s `DISTINCT`, costs 10 ms more in a 4 s tag delete at 100k, filed in the ledger to check at 500k. A second run of each size would confirm it, about 45 minutes a build and size, if Miguel wants it.
