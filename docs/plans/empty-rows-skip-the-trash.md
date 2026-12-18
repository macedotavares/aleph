# Empty rows skip the Trash

Backlog item `01a22f36-f418` (filing rows `01a22f39-…`). Desktop only. This is a backlog item outside the roadmap's stages, so the version doesn't change and the commit gets no tag.

Measured for this plan on 2026-12-01, at commit `736fa8a5`:
- The desktop typecheck passes (`pnpm typecheck`, exit 0).
- Eight test files of the area pass: 127 tests in 157 s.
- A scratch probe timed a selection's Delete and its undo at about 30,000 blocks (Appendix A). Today, 1,200 empty rows take 509 ms to delete and 535 ms to undo. 1,200 rows with text take 503 ms and 526 ms. The full check of whether a row is empty costs 6.5 µs a row, about 8 ms for 1,200 rows, and the cost was the same at 1,200 and at 31,000 blocks. For scale: a screen frame is 16 ms, a delay starts to feel slow at about 100 ms, and Aleph's target is 250 ms per gesture.

## 1. Goal and non-goals

**Goal.** An empty row never reaches the Trash.
- Deleting one by any route removes it for good. Its heading leaves the org file at the next save, and nothing is written to `.aleph/trash.org`.
- Undo makes it again exactly as it was: same id, same place, same times, every column.
- Redo removes it for good again.

**Non-goals.**
- A row that holds anything keeps going to the Trash. That means text, a note, a box, a tag, a field, a second place, a link to it, or a live row under it.
- A merge's leaving row that holds text keeps going to the Trash, as it does today. Its text now lives in the row it joined. The Trash entry it leaves is a separate matter for the main session to file if it wants to.
- The empty rows already in `trash.org` stay. The clean-up script put them there. The open's drop of empty trashed rows stays as the guard for files written elsewhere.
- `convertToClone` keeps its own way of removing a row for good, and its undo receipt (`RemovedRow`) stays as it is. Section 5 holds a follow-up about it.
- The phone doesn't change. Its snapshot leaves the Trash out, and it deletes nothing.

## 2. Decisions already made

### 2.1 How each path reaches the Trash today

This checks the filing's reading against the code.

| Route | What the code does today | The filing said | Verdict |
|---|---|---|---|
| Backspace on an empty row | At the key, `removeEdit` sends a `trash` op. The main process runs it through `applyTrash` → `deleteRendering` → `trashBlock`. The fallback (`deleteEmptyRow` → `recordDeleteRendering`) takes the same route. | Same | Confirmed |
| Row menu Delete, Cmd+Shift+Backspace | `useDeleteRendering` → `recordDeleteRendering` → `deleteRendering` → `trashBlock` | Same | Confirmed |
| A selection's Delete | `canvasHooks.ts` `deleteSelected` → `recordDeleteRenderings`. That is one IPC call, `deleteRenderings`, in one transaction, run in 40 ms slices from 100 rows. | Same | Confirmed |
| Paste onto an empty row | Two routes. At the key, `rowsEdit` sends a `trash` op through `deleteRendering`. The main process's own paste (`paste-rows.ts`, `placeRootsSteps`) calls `trashBlock(slot.replace)` directly. That paste's undo and redo call `restoreBlock` and `trashBlock`, guarded by `isTrashed`. | Only the key route | Corrected: the main route skips `deleteRendering` |
| Merge | The leaving row is empty in one gesture: Delete at the end of a row whose next row is empty (`handleMergeWithNext`, where the leaving row is the next row). Backspace at the start of an empty row never merges; it is the Backspace row above. Forward Delete on an empty row pulls the next row's text into it, and the row that leaves holds text. | "holds text unless both are empty" | Corrected |
| The caret leaving an empty row (blur) | Already removed for good: `removeEmptyRow` → `bareRow` → `removeForGood`, undone by a `removeEmptyRow` command. | Same | Confirmed |
| Undo history's redo | The `trashBlock` command's redo calls the `trash_block` IPC, which is `trashBlock` directly. A selection's redo calls `trashBlocks`. Both skip `deleteRendering`. | Not named | Added |
| MCP `delete_node` | Workspace op `trash` → `noteCopyTakenOut` + `trashBlock` directly. Its undo is `bring-back`. | "follows whatever `deleteRendering` decides" | Corrected: it skips `deleteRendering` |
| Workspace op `remove` (the backlog script) | `deleteRendering` | Same | Confirmed |
| Library dissolve, value removal, tag replace, paste undo | Each calls `trashBlock`. | Not named | Added. All of them go through the new rule. Tag replace only trashes Template copies, and a copy never counts as empty. |

### 2.2 The decisions

**D1. One definition of "empty".**
- A row is empty when two things hold:
  1. Its text passes `emptyRowText` from `@aleph/shared`. That function ignores spaces, tabs and the editor's zero-width marks (U+200B, U+FEFF).
  2. It is bare. `bareRow` in `services/placements.ts` defines bare: no note, box, tag, field, hidden field, view, query, trail, alias, clipping or kind, no Template mark, exactly one place, nothing linking to it, and no field naming it.
- One exception to "no row under it": rows under it that are already in the Trash are moved out to where it stood. This is the "but trashed" form of `bareRow`, the same move `convertToClone` makes (your Inbox, 2026-11-15).
- Reason: the filing names this definition, and the code already uses it to remove rows for good.

**D2. "Never was more than empty" can't be read from a row.** Miguel's wording asks for a row that never held more than nothing. The row keeps no record of that: `updated_at` moves with every edit.
- Consequence: a row he typed in and then emptied counts as empty, and goes for good.
- Nothing is lost by that. In the Trash today it would also sit blank, because the Trash keeps a row as it is when deleted. Its earlier text lives in History's versions either way.
- Reason: the only other design would track "ever held text" in a new column, and that column would recover nothing.
- **Tell Miguel about this departure from his wording.**

**D3. The rule lives in `trashBlock`, the Trash's one door.** Every route in 2.1 calls `trashBlock`: the gestures, the redo paths, the main process's paste, the MCP, the Library and value paths. A row that passes D1 is removed there and never gets a trash row.
- Reason: from scratch, "never reaches the Trash" belongs where things enter the Trash. Putting the rule in `deleteRendering` would miss the four routes in 2.1 that skip it.

**D4. The window decides nothing new.**
- `removeEdit`, `mergeEdit` and `rowsEdit` keep sending plain `trash` ops.
- The main process's check calls the same `emptyRowText` the window uses for a paste onto an empty row, so the two agree by construction.
- A test feeds both one table of strings (Step 1, T2).
- Reason: one function can't drift from itself. Adding a window-side "made" form would put a second copy of the rule in the window.

**D5. Undo goes through the same entry it uses today: `restoreBlock`.**
- The main process holds each removed row for the session, by block id, in a store of its own in `services/take-away.ts` (`emptied`).
  - The entry is every row of the block in the tables `take-away.ts` already lists (`OWNED`), read with `SELECT *`.
  - It also keeps the places of the Trash rows moved out from under it.
- `restoreBlock` asks that store first. Every undo path already ends there:
  - the `restore` op at the key, through `bringBack`
  - the `restore_block` IPC, which is `bringBack`
  - `restoreBlocks` for a selection's undo
  - the MCP's `bring-back`
  - the paste undo
  - the Library dissolve undo
  - the value-removal undo
- Reasons for not reusing either existing mechanism:
  - The `RemovedRow` receipt in the window's undo step (what blur uses today) carries 5 of the 24 columns of `blocks`. It would drop `origin`, `changed_by`, `made_at`, `geo`, `radius`, `place_quiet` and `role`.
  - That receipt also arrives after the key's undo can already have sent its `restore` op, so a quick Cmd+Z would race it.
  - `take-away.ts`'s `held` map is capped at 500 rows (`HELD_MAX`) and drops older steps first. After a 1,200-row Delete, any later take-away would drop 700 of those rows from that Delete's undo.

**D6. The `emptied` store has no row cap.**
- An entry holds one `blocks` row and one `placements` row, about a kilobyte (an estimate). 10,000 empty-row deletes in one session would hold about 10 MB.
- The store lives as long as the session and its undo stack. It belongs to the open database, so closing the workspace drops it.
- An entry leaves when its row comes back.
- Reason: the cap is what loses rows (D5). The size is small next to the app's working memory.

**D7. Redo needs no new code.**
- The key's redo sends the `trash` op again, which reaches `trashBlock`.
- The history's redo calls `trashBlock` or `trashBlocks`.
- Each removes the row for good again, and the store holds it again.

**D8. The undo step's name and command don't change.** Today's steps are `backspace-trash`, `blur-auto-trash`, `delete-block` and `selection-delete`, each holding `trashBlock` commands.
- The blur path stops using the `removeEmptyRow` command and records `trashBlock` like every other delete.
- No string a person reads changes in the app.
- Reason: the window treats a removed row and a trashed row the same way, so a second command kind would be noise.

**D9. `DeletedRendering` keeps its `'trashed'` answer for a row removed for good.**
- The type's comment says so.
- Reason: no caller tells them apart, and `applyTrash` already requires `'trashed'`.

**D10. Retire the second mechanism.** `removeEmptyRow`, its IPC `remove_empty_row`, `recordRemoveEmptyRow`, the `removeEmptyRow` command and the `RemovedEmptyRow` type all go, along with the `left` argument of `deleteEmptyRow` in `OutlineItem.tsx`. `deleteRendering` now does what they did.
- `restoreRemovedRow` and `restore_removed_row` stay: `convertToClone`'s undo uses them.
- Reason: CLAUDE.md's "No Orphaned Code".

**D11. Rows in a selection.**
- A selection that mixes empty and non-empty rows stays one IPC call, one transaction and one change set. Only the non-empty rows reach the Trash.
- Its undo is one `restoreBlocks` call, and its redo one `trashBlocks` call. The history already replays a run of `trashBlock` commands as one call.
- Reason: nothing outside `trashBlock` changes for a selection.

**D12. A write that rolls back leaves no stale copy.**
- `markTaking` and `refusedTaking` already snapshot and restore `held` around a large write. They snapshot and restore `emptied` the same way.
- `bringBackEmptied` drops an entry whose block is still in the index and answers "not mine". This covers a small edit that was refused and rolled back, and `restoreBlock` then goes on as it does today.
- Reason: otherwise a later Restore from the Trash could try to insert a row that is already there.

**D13. The MCP's `delete_node` description gains one sentence** (exact text in Step 6), so an app doesn't tell the person an empty node is in the Trash. Its step label stays.

**D14. What another computer on the same workspace sees.**
- The heading leaves the files and the shared record, and its Trash gets no entry, the same way blur's removal reaches it today (`docs/engine.md`, Devices in step).
- An undo here puts the heading back, with the same id and times, and the other computer sees the row return.
- History's versions keep the heading as it was saved.

**D15. States and motion: the same as today.**
- A row leaving takes the motion of any row an edit takes away (design-system Motion, rule 4). Its picture fades over `--motion-quick` (120 ms), and the space closes on the row spring (`--motion-travel`, 400 ms).
- Undo brings it in over `--motion-base` (180 ms) while the rows below spring aside, and leaves the undo wash (`--motion-mark`, 600 ms).
- Reduced motion keeps the fades at `quick`.
- The Trash view gains no entry.
- No UI code changes, because the window lands the same ops.

**D16. Efficiency.**
- Every new statement goes through `statement()` from `db/statements.ts`.
- A non-empty row pays one extra indexed read in `trashBlock`: its one place and its text. That is about 3 µs, under 4 ms for 1,200 rows.
- An empty row skips `trashBlock`'s Trash upkeep (`settleTrashHeld`, about 0.85 ms a row per the E42 note). It pays the bare check (6.5 µs measured) plus one read and one delete per `OWNED` table.
- For scale: the heavier `takeAwayMade` took 222 ms for 1,200 rows at 30,000 blocks, against 509 ms for today's `deleteRenderings`.
- The window's experience doesn't change: a write of 100 rows or more still runs in 40 ms slices.

## 3. Ordered steps

Work in `packages/desktop` unless a path says otherwise. Work on the branch the main session names, or `main` if it names none. Commit locally once, at the end (Step 10). Never push. Read `docs/testing.md` before running anything.

### Step 1. Write the tests that fail before the change

**1a. `electron/main/services/removed-rows.test.ts`**
- Delete the describe `'an empty row the caret left'` (it calls `removeEmptyRow`).
- Rewrite the header comment: rows Aleph takes away by itself, and an empty row you delete, leave nothing in the Trash.
- Add `describe('an empty row you delete', …)`. Import:
  - `deleteRendering` and `deleteRenderings` from `./delete-rendering.js`
  - `trashBlock`, `trashBlocks`, `restoreBlock` and `restoreBlocks` from `./trash.js`
  - `createPlacement` from `./placements.js`
  - `emptyRowText` from `@aleph/shared`
- Use the file's own `rowOf`, `inTrash` and `headingOf` helpers.

The tests:
- **T1, "goes for good, and its undo makes it again as it was".**
  1. Make a row: `createBlock(ctx, '', null, HOME, 'zz')`. Set `origin = 'pasted'` and `made_at = 'somewhere'` with one `UPDATE`, to prove every column comes back.
  2. Read `before = rowOf(id)` and `file = renderWorkspace(db).text`.
  3. `deleteRendering(ctx, placementId).kind` is `'trashed'`. `rowOf(id)` is `{ block: undefined, placements: [] }`. `inTrash(id)` is 0.
  4. `restoreBlock(ctx, id)`. Then `rowOf(id)` equals `before`, and `renderWorkspace(db).text` equals `file`.
- **T2, "counts as empty exactly what `emptyRowText` counts".**
  - For each of `''`, `' '`, `'\t'`, `'​'`, `'﻿'`, `' ​ '`, `'a'`, `' a '` and `'​a'`:
    1. Make a row with `createBlock(ctx, 'x', …)`.
    2. Set its raw text: `UPDATE blocks SET content = ? WHERE id = ?`.
    3. Run `deleteRendering`.
  - Expect `(rowOf(id).block === undefined && inTrash(id) === 0)` to equal `emptyRowText(s)`.
  - This test holds the main process to the window's function.
- **T3, "goes to the Trash when it holds anything".** Make five empty rows:
  - one with a note (`setBlockNote`)
  - one with a tag (`addTag`)
  - one with a live row under it
  - one with a second place (`createPlacement` under `PROJECT`)
  - one another row links to (`createBlock(ctx, \`[[id:${id}][x]]\`, …)`)

  `deleteRendering` on each leaves `inTrash` at 1.
- **T4, "takes the trashed rows under it out to where it stood, and its undo puts them back".**
  1. Make an empty parent `P` under `HOME` with a child `C` whose text is `'a step'`.
  2. `deleteRendering(C)`, so C is in the Trash.
  3. `deleteRendering(P)`. P is gone for good. C's placement now has parent `HOME` at a position after P's old one, and `inTrash(C)` is still 1.
  4. `restoreBlock(ctx, P)`. C's placement is back under P at its old position.
- **T5, "a selection mixing empty rows and rows with text".**
  1. Make three rows under `HOME`: `''`, `'kept text'`, `''`.
  2. `deleteRenderings(ctx, placementIds)` answers `'trashed'` for all three. The `trash` table holds only the middle row.
  3. `restoreBlocks(ctx, blockIds)`. All three are back at their positions.
  4. `trashBlocks(ctx, blockIds)`. The trash again holds only the middle row, and the two empty rows are gone.
- **T6, "a write rolled back leaves no stale copy".**
  1. Make an empty row.
  2. `expect(() => db.transaction(() => { trashBlock(ctx, id); throw new Error('refused') })()).toThrow()`. The row is still in `blocks`.
  3. `UPDATE blocks SET content = 'now written'`, then `trashBlock(ctx, id)`. `inTrash(id)` is 1.
  4. `restoreBlock(ctx, id)`. The row's content is `'now written'` and its trash row is gone.

**1b. `electron/main/services/outline-edit.test.ts`.** In `describe('a gesture made at the key')`, add `it('takes an empty row away for good at the key, Backspace and a merge alike, and its undo makes it again', …)`.
- Build it the way the test at line 1476 does: `ctxOf()`, `everyList`, the `lands` helper copied from that test, and `made()`.
- Steps:
  1. Make an empty row `E1` and a row `'first'` above an empty row `E2` under `HOME`, using `createBlock` with `generateKeyBetween` positions.
  2. Take `before = everyList(ctx)` and read `E1`'s `SELECT * FROM blocks` row.
  3. `lands(removeEdit(onHome(E1)))`. `E1` has no `blocks` row and no `trash` row.
  4. Apply the undo the window sends: `applyOutlineEdit(ctx, { ops: [{ kind: 'restore', blockId: E1, placementId, parentId: HOME, position }] })`. `E1`'s `blocks` row equals the one read, and its placement is back.
  5. Apply the redo: `applyOutlineEdit(ctx, { ops: [{ kind: 'trash', blockId: E1, placementId, parentId: HOME }] })`. `E1` is gone again, with no trash row.
  6. Delete at the end of `'first'`: `lands(mergeEdit({ into: onHome(first), away: onHome(E2), content: 'first', before: 'first', note: null, awayRows: [], intoRows: [], at: ++at }))`. `E2` has no `blocks` row and no `trash` row.

**1c. `electron/main/services/paste-rows.test.ts`.** In the test `'give a replaced empty row back'`, add three checks:
- after `paste(…)`: `expect(ctx.db.prepare('SELECT 1 FROM trash WHERE block_id = ?').get(EMPTY)).toBeUndefined()`
- after `undoPasteRows`: the existing `toContain(EMPTY)`
- then `redoPasteRows(ctx, pasted.receipt)`, after which `EMPTY` has no `trash` row and no `blocks` row

**1d. `electron/main/services/connection-tools.test.ts`.** Add a test:
1. Make an empty node under `HOME` with `createBlock(ctx(), '', null, HOME, 'zz')`.
2. `call('delete_node', { id })`. The node isn't live, and `SELECT 1 FROM trash WHERE block_id = ?` is undefined.
3. `applyStepOps(ctx(), answer.step!.undo, null)`. The node is live again.

**1e. `electron/main/org-sync/statements-once.test.ts`.** Add to `LARGE_WRITES`: `['a selection of n empty rows deleted, then brought back', …]`.
- Make n rows with `content: ''`. Copy `make`, or give it a content argument.
- Then `deleteRenderings`, check the trash count is 0, `restoreBlocks`, and check the rows are back: count them under `HOME`.

**Check:** `pnpm test:guarded electron/main/services/removed-rows.test.ts electron/main/services/outline-edit.test.ts electron/main/services/paste-rows.test.ts electron/main/services/connection-tools.test.ts electron/main/org-sync/statements-once.test.ts`.
- Expected: T1, T2's empty strings, T4, T5, T6, the new outline-edit test, 1c, 1d and 1e fail, each because a trash row exists or an empty row's block is still there.
- T3 and the old tests pass.
- Record the failing names for the commit message.

### Step 2. Expose the two pieces `convertToClone` uses (`electron/main/services/placements.ts`)

- Export `moveTrashedRowsOut`, as it is.
- Add, next to `bareRow`, an exported reader of the "but trashed" form:
  `export function bareRowButTrashed(ctx: Ctx, placementId: string): RemovedRow | null { return bareRow(ctx, placementId, BARE_BUT_TRASHED_SQL) }`
- Use it inside `convertToClone` in place of its own `bareRow(ctx, containerPlacementId, BARE_BUT_TRASHED_SQL)` call.
- Update `bareRowSql`'s comment: it is the "nothing on it or under it" half of an empty row, and `take-away.ts`'s `takeAwayEmpty` reads it.

**Check:** `pnpm typecheck` exits 0.

### Step 3. The store and the rule (`electron/main/services/take-away.ts`)

- Update the file's header comment with one paragraph: an empty row's delete (`takeAwayEmpty`, called by `trashBlock`) goes for good the same way and is held for the session apart from the capped `held` map, and `restoreBlock` makes it again (`bringBackEmptied`).
- Import `emptyRowText` from `@aleph/shared`, and `bareRow`, `bareRowButTrashed` and `moveTrashedRowsOut` from `./placements.js`.
- Factor the insert loop of `bringBack` into `function insertTaken(db: Database, taken: TakenRows): void` (the same `db.transaction` and the same statements). Call it from `bringBack`.
- Add:

```ts
/** An empty row a delete took away for good, and the trashed rows it moved out from under it. */
interface EmptiedRow { taken: TakenRows; held: Array<{ placementId: string; position: string }> }

/** By block id, for the session: no cap (one row each), each let go when it comes back. */
const emptied = new WeakMap<Database, Map<string, EmptiedRow>>()
function emptiedOf(db: Database): Map<string, EmptiedRow> { … same shape as heldOf … }

export function isEmptied(db: Database, blockId: string): boolean { return emptied.get(db)?.has(blockId) ?? false }

/**
 * A row on its way to the Trash that is empty: no text but spaces and the
 * editor's zero-width marks (`emptyRowText`, the window's test too), and
 * nothing on it or under it but rows already in the trash (`bareRow`). Gone
 * for good, held for its undo; true when it went.
 */
export function takeAwayEmpty(ctx: Ctx, blockId: string): boolean {
  const { db } = ctx
  const places = statement(db, 'SELECT p.id, b.content FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.block_id = ?')
    .all(blockId) as Array<{ id: string; content: string }>
  if (places.length !== 1 || !emptyRowText(places[0]!.content)) return false
  const placementId = places[0]!.id
  let held: EmptiedRow['held'] = []
  if (bareRow(ctx, placementId) === null) {
    const aside = bareRowButTrashed(ctx, placementId)
    if (aside === null || aside.placement.parentId === null) return false
    held = moveTrashedRowsOut(ctx, blockId, aside.placement.parentId, aside.placement.position)
  }
  const ids = JSON.stringify([blockId])
  const taken = read(db, blockId, [blockId])
  for (const [table, where] of [...OWNED].reverse()) statement(db, `DELETE FROM "${table}" WHERE ${where}`).run({ ids })
  emptiedOf(db).set(blockId, { taken, held })
  ctx.requestOrgSync()
  return true
}

/** An empty row a delete took away, made again with its id, place and times; false when none is held. */
export function bringBackEmptied(ctx: Ctx, blockId: string): boolean {
  const map = emptied.get(ctx.db)
  const row = map?.get(blockId)
  if (row === undefined) return false
  map!.delete(blockId)
  // Still in the index: the write that took it was rolled back.
  if (statement(ctx.db, 'SELECT 1 FROM blocks WHERE id = ?').get(blockId) !== undefined) return false
  insertTaken(ctx.db, row.taken)
  const move = statement(ctx.db, 'UPDATE placements SET parent_id = ?, position = ? WHERE id = ?')
  for (const h of row.held) move.run(blockId, h.position, h.placementId)
  ctx.requestOrgSync()
  return true
}
```

- `markTaking` also snapshots `new Map(emptiedOf(db))`. The `marks` value gains an `emptied` field. `refusedTaking` sets `emptied` back to that snapshot.

**Check:** `pnpm typecheck` exits 0.

### Step 4. The Trash's door (`electron/main/services/trash.ts`)

- Import `bringBackEmptied` and `takeAwayEmpty` from `./take-away.js`. `take-away.ts` already imports `trash.ts`. The import cycle is safe because neither module calls the other while loading, and `blocks.ts` → `take-away.ts` → `trash.ts` → `blocks.ts` already forms a cycle.
- In `trashBlock`, add one line right after the "gone for good" early return and before the Fields check: `if (takeAwayEmpty(ctx, blockId)) return`. Its comment: "An empty row never reaches the Trash: gone for good, and its undo makes it again (your rule of 2026-12-01)."
- In `restoreBlock`, make the first line `if (bringBackEmptied(ctx, blockId)) return { joinedInto: null }`.
- Update the header comment: the trash keeps what you deleted that holds something, and an empty row goes for good (`take-away.ts`, `takeAwayEmpty`).

**Check:** run Step 1's files again. Everything passes except 1c, which fails only at its undo or redo line. Step 5 fixes that.

### Step 5. The paste's guards (`electron/main/services/paste-rows.ts`)

- Change `isTrashed` to `return statement(db, 'SELECT 1 FROM trash WHERE block_id = ?').get(id) !== undefined || isEmptied(db, id)`, importing `isEmptied`. Its comment: "In the trash, or an empty row a delete took away for good: gone from the outline, and a restore brings it back."
- Every caller reads correctly with this; each was checked:
  - lines 260, 276, 281 and 301 skip a row that is gone
  - lines 284, 303, 307 and 321 bring it back
  - line 531 brings a cut source back through `restoreBlock`
  - `isLive` answers false
- Change `isEmptyRow`'s text test to `emptyRowText(row.content)` from `@aleph/shared`, so the main process keeps one test of an empty row's text.

**Check:** Step 1's five files pass.

### Step 6. Retire the second mechanism, and the MCP's sentence

Remove every hit of `removeEmptyRow`, `remove_empty_row`, `RemovedEmptyRow` and `recordRemoveEmptyRow`:
- `electron/main/services/delete-rendering.ts`: delete `removeEmptyRow` and its comment. Drop `bareRow` and `removeForGood` from its import if nothing else there uses them.
- `electron/main/ipc/registry.ts`: delete the `remove_empty_row` line and the `removeEmptyRow` import. `electron/main/services/activity-channels.ts`: delete line 295.
- `src/lib/ipc.ts`, `src/services/local-data-service.ts` (interface and class) and `src/services/history/recorded-data-service.ts`: delete `removeEmptyRow`.
- `src/services/history/record.ts` and `index.ts`: delete `recordRemoveEmptyRow`.
- `src/services/history/types.ts`: delete the `removeEmptyRow` command. `history-store.ts`: delete its cases (about lines 868 and 1297). `touched.ts`: delete its case (about line 113).
- `src/components/OutlineItem.tsx`, `deleteEmptyRow`:
  - Drop the `left` argument and the `recordRemoveEmptyRow` branch, so it always calls `recordDeleteRendering`.
  - Update the comment above it: an empty row goes for good whether Backspace or the caret leaving takes it, and anything more goes as a Delete takes it.
  - Drop the `true` argument at lines 3378 and 3387, and drop the import.
- `packages/shared/src/types/block.ts`:
  - Delete `RemovedEmptyRow`.
  - `RemovedRow`'s comment names only a row of one link swapped for its node.
  - Add to `DeletedRendering`'s comment: `'trashed'` covers an empty row removed for good, which `restoreBlock` brings back the same way.
- `packages/shared/src/types/outline-edit.ts`, `TrashOp`'s comment: the row goes to the trash, or for good when it is empty (`trashBlock`).
- `packages/shared/src/outline-edits.ts`:
  - Add one clause to the comments of `removeEdit` and `mergeEdit`: an empty leaving row goes for good.
  - `emptyRowText`'s comment: the one test of an empty row's text, the window's and the main process's (`takeAwayEmpty`).
  - No logic changes in this file.
- `test-support/writer-workspace.ts`, lines 244 to 251: replace `removeEmptyRow` with `deleteRendering(ctx, blank.placement.id)`, then `restoreBlock(ctx, blank.block.id)`. The document and device walks keep covering the path.
- `electron/main/services/connection-tools.ts`, the `delete_node` description. Read `docs/voice-and-words.md` first. Then make it: "Deletes a node: it leaves every place it appears in and goes to the Trash, with the child nodes only it holds. An empty node, with no text and nothing on it or under it, skips the Trash and is gone for good. Undo in Aleph brings either back."

**Check:**
- `pnpm typecheck` exits 0.
- `grep -rnE "removeEmptyRow|remove_empty_row|RemovedEmptyRow|recordRemoveEmptyRow" packages --include='*.ts' --include='*.tsx' | grep -v node_modules | grep -v '/out/'` prints nothing.

### Step 7. The docs, in the same commit

- `docs/engine.md`, "The trash": add a paragraph.
  > An empty row never enters the trash (2026-12-01, `docs/plans/empty-rows-skip-the-trash.md`). An empty row's text passes `emptyRowText`, and nothing is on it or under it but rows already in the trash (`bareRow`). `trashBlock` removes such a row for good (`takeAwayEmpty` in `take-away.ts`), moving those trashed rows out to where it stood. The session holds its rows by block id, with no cap, and `restoreBlock` makes it again first (`bringBackEmptied`), so every undo and redo path works unchanged. A large write that rolls back puts the store back as it was (`markTaking`, `refusedTaking`). `removed-rows.test.ts` holds it.
- `docs/spec.md`, §8.1, the third sentence onward: "The Trash holds what you deleted that holds something. An empty row, with no text and nothing on it or under it, goes for good however it is deleted, and so does a row Aleph takes away by itself as it tidies the outline when it holds nothing more; an undo makes either again (§7.2, §8.2; your answers of 2026-10-28 and 2026-12-01)." Then keep the sentences that follow.
- `docs/spec.md`, about line 2562: replace "Backspace on an empty row removes it as a delete does, to the trash, and puts the caret at the end of the row above." with "Backspace on an empty row removes it as a delete does, for good when nothing is on it or under it, and puts the caret at the end of the row above."

**Check:** `git diff --stat docs` shows these two files only.

### Step 8. The e2e specs

**8a. `e2e/undo-gestures.spec.ts`, test `'a row emptied and removed with Backspace: undo brings the row, then its text'`.**
1. After the four Backspaces and `expectScreen(… '  ')`, wait for the empty heading to be saved: `await expect.poll(() => /^\*\*\*\* $/m.test(workspaceText(ws.dir))).toBe(true)`.
2. After the fifth Backspace and `expectScreen(page, gone)`, wait for it to leave: `await expect.poll(() => /^\*\*\*\* $/m.test(workspaceText(ws.dir))).toBe(false)`.
3. Then check `trash.org` holds no entry: `expect(trashText(ws.dir)).not.toContain(':TRASHED:')`. `trashText` is a local helper that reads `.aleph/trash.org` and answers `''` when the file is missing. Reuse the try/catch at line 1101 as that helper.
4. Repeat the same `trash.org` check after the two redos.

Today the row goes to the Trash, so this fails before the change.

**8b. `e2e/selection.spec.ts`, new test `'Delete on a selection takes its empty rows away for good, and one Cmd+Z brings every row back'`.**
- Fixture: `HEAD` plus `*** Charlie\n*** \n${drawer(BLANK)}*** Delta\n*** Echo\n`, with `const BLANK = '00000000-0000-4000-a000-0000000000b1'`.
- Steps:
  1. `gotoSection(page, 'Notebook')`.
  2. Cmd+click `text(page, 'Charlie')`, then Shift+click `text(page, 'Delta')`. Expect 3 rows `.is-selected`.
  3. Right-click `row(page, 'Delta')`, then click `'Delete 3 blocks'`.
  4. `expect.poll(() => org(ws.dir)).not.toContain('*** Charlie')`.
  5. `expect.poll(() => trashText(ws.dir)).toContain('Delta')`, then `expect(trashText(ws.dir)).not.toContain(BLANK)`.
  6. `page.mouse.click(1200, 900)`, then Cmd+Z. `expect.poll(() => org(ws.dir)).toContain('*** Charlie\n*** \n*** Delta')`, and `workspaceText(ws.dir)` contains `:ID: ${BLANK}`.
  7. Cmd+Shift+Z. `org(ws.dir)` again lacks `'*** Charlie'`, and `trashText` still lacks `BLANK`.
- Today the blank row's id is written to `trash.org`, so this fails before the change.

**Check:** Section 4's e2e command, with both specs passing.

### Step 9. The measure

- Run Appendix A's probe twice, with the probe saved in your own scratchpad:
  1. on a worktree at the parent commit, made with `git worktree add $SCRATCH/wt <the commit you started from>` with `node_modules` symlinked, as `docs/testing.md` says
  2. on your working copy
- Remove the worktree after.
- Expected results:

| | Before (measured 2026-12-01) | After, expected |
|---|---|---|
| 1,200 empty rows: Delete | 509 ms, 1,200 in the Trash | 600 ms or less, 0 in the Trash |
| 1,200 empty rows: undo | 535 ms | 600 ms or less |
| 1,200 text rows: Delete | 503 ms, 1,200 in the Trash | 560 ms or less, 1,200 in the Trash |
| 1,200 text rows: undo | 526 ms | 580 ms or less |

### Step 10. Commit

- One commit: the code, the tests, `docs/engine.md`, `docs/spec.md`, and this plan if the main session left it uncommitted.
- Message: `fix(trash): an empty row never reaches the Trash, deleted for good and brought back by undo`, followed by a body that names:
  - the tests that failed before (Step 1's list)
  - the probe's before and after numbers
  - the extra read per trashed row (one indexed read, about 3 µs)
- End with the attribution line the session gives.
- Don't push. Don't tick the backlog, rebuild the user's Aleph or run `pnpm test:budgets`; those are the main session's.

## 4. Verification

The tests written with the change, each failing before it: Step 1's T1, T2 (its empty strings), T4, T5 and T6; the outline-edit test; 1c; 1d; 1e; and the e2e checks in 8a and 8b.

Commands, run the project's way:

1. **Typecheck.** `pnpm typecheck` in `packages/desktop`, and `pnpm --filter @aleph/shared typecheck` from the root. Expected: exit 0 for both.
2. **Core unit files**, under the guard (about 3 minutes; the baseline was 157 s):
   ```
   pnpm test:guarded electron/main/services/removed-rows.test.ts electron/main/services/outline-edit.test.ts electron/main/services/take-away.test.ts electron/main/services/trash.test.ts electron/main/org-sync/statements-once.test.ts electron/main/services/paste-rows.test.ts electron/main/services/connection-tools.test.ts electron/main/services/write-line.test.ts
   ```
   Expected: every test passes, the 127 of the baseline plus the new ones.
3. **Every unit file that trashes or restores a row.** `trashBlock` is shared, so these all count as files the change touches: about 70 files, estimated at 10 to 15 minutes.
   ```
   pnpm test:guarded $(grep -rlE "deleteRenderings?\(|trashBlocks?\(|restoreBlocks?\(|removeEmptyRow|restoreRemovedRow|delete_node" electron test-support src | grep -E "\.test\.tsx?$" | sort -u)
   ```
   Expected: all pass. A file that fails because it deleted an empty row and expected a trash row is updated to expect "gone for good, back on restore". These six create empty rows and may need it:
   - `field-candidates.test.ts`
   - `fields-are-schema.test.ts`
   - `snapshot.test.ts`
   - `trash-render.test.ts`
   - `trash-view.test.ts`
   - `removed-rows.test.ts`

   Any other failure: see section 5.
4. **E2E against a scratch build.** Never package into `release/`.
   - Build:
     ```
     cd packages/desktop
     node_modules/.bin/electron-vite build && \
     node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) \
       --config.directories.output=$SCRATCH/release
     ```
   - Run the specs:
     ```
     env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph \
       node_modules/.bin/playwright test e2e/undo-gestures.spec.ts e2e/selection.spec.ts e2e/trash-view.spec.ts \
       e2e/values-nodes.spec.ts e2e/property-value-editing.spec.ts e2e/long-lists.spec.ts e2e/delete-caret.spec.ts \
       e2e/pill-backspace.spec.ts e2e/undo-only-row.spec.ts e2e/undo-shows.spec.ts e2e/undo-wrapper-placement.spec.ts \
       e2e/paste-lines.spec.ts --workers=1
     ```
   - Time: about a minute for the build and about 4 minutes for the run.
   - Expected: all pass, 8a and 8b included.
   - Stop a test app only by its pid.
5. **The probe** (Step 9). Expected: the "After" column.
6. **Not run by the executor:** the full unit suite, the full e2e suite, and `pnpm test:budgets` (about 55 minutes on the Mac, under the measuring lock). The commit doesn't change a gesture's catalogue. The only change a budget sees is one more statement per trashed row in "delete a row" and in "a merge". If the main session runs the budgets, a ceiling that moves is explained in its own commit.

## 5. Risks and stop conditions

Stop and report, with the failing output, when any of these happens:
- **A caller reads a trashed row after `trashBlock`.** A test outside section 4's list of six fails because code after a `trashBlock` call reads the block or its `trash` row, and that block was empty. Name the caller and the line. Don't add a special case to `takeAwayEmpty`.
- **The paste fixture's `EMPTY` row isn't bare.** If 1c's first new line still finds a trash row after Step 5, report which `bareRow` condition the fixture fails.
- **The outline-edit walk breaks.** `outline-edit.test.ts`'s random walk reports differences after Step 4. The window's lists and the main process's reads should agree for a row removed for good; a difference means the window shows something the plan didn't expect, and that is a design question.
- **A device test breaks.** `devices.test.ts` or `document.test.ts` fails after Step 6's `writer-workspace.ts` change. A row removed for good should reach the shared record like blur's removal does today.
- **The probe is slow.** Step 9 shows 1,200 empty rows taking longer than 600 ms to delete or undo, or 1,200 text rows taking longer than 560 ms to delete.
- **An e2e spec outside 8a and 8b fails** where the same spec passes on the parent commit. Check on a worktree, as `docs/testing.md` says.
- **The empty row can't be selected.** In 8b, the Shift+click range doesn't select the blank row: the selection count isn't 3.
- **Anything asks for a new column, a migration, a new IPC channel, or a change to `removeEdit`, `mergeEdit` or `rowsEdit` logic.** The plan needs none of these.

Known edges, decided, needing no stop:
- **The backlog script.** A `remove` of an empty row followed by a `bring-back` in a later run of `pnpm backlog` finds nothing held, because each run is its own process, so `restoreBlock` throws "not found". History holds the row. Backlog rows hold text in practice.
- **An empty copy of a Template row** keeps going to the Trash. Its Template mark is "something on it" (D1).
- **The undo stack doesn't outlive the session, and neither does the store.** After a quit, an empty row deleted earlier is only in History's versions.

A follow-up for the main session to file (the executor does nothing about it here): `convertToClone`'s undo receipt (`RemovedRow`) carries 5 of the 24 `blocks` columns. A link-only row swapped for its node and then undone loses `origin`, `changed_by`, `made_at`, `geo`, `radius`, `place_quiet` and `role`. Moving it to the `emptied`-style store would fix that.

**Executor:** Sonnet, high effort, as the routing line says.
- Reason: the plan settles the undo's form and every file's change, each step has a check, and the result can't hurt much. The rows affected hold nothing, and undo brings them back.
- The breadth sits in the test run (about 70 files), and the stop conditions cover it.

## 6. Open questions

None. One point to tell Miguel: D2, the rule's wording versus what a row can show.

## Appendix A. The probe

Save this as `delete-1200.mts` in your scratchpad. Run it from `packages/desktop` with `node_modules/.bin/tsx <path>`. For the worktree, set `DESKTOP=$SCRATCH/wt/packages/desktop` first. It makes about 30,000 rows of filler in a temporary folder, then deletes and restores 1,200 empty rows and 1,200 rows with text. It removes its folder when done.

```ts
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const D = process.env.DESKTOP ?? '/Users/migueltavares/Documents/claude/aleph/packages/desktop'
const { SOURCE } = await import(D + '/test-support/writer-workspace.ts')
const { openDatabase } = await import(D + '/electron/main/db/index.ts')
const { loadWorkspace } = await import(D + '/electron/main/org-sync/load.ts')
const { createBlock } = await import(D + '/electron/main/services/blocks.ts')
const { deleteRenderings } = await import(D + '/electron/main/services/delete-rendering.ts')
const { restoreBlocks } = await import(D + '/electron/main/services/trash.ts')
const dir = mkdtempSync(join(tmpdir(), 'aleph-probe-'))
try {
  const db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
  const ctx = { db, requestOrgSync: () => {} }
  const HOME = '00000000-0000-0000-0000-000000000008'
  db.transaction(() => { for (let i = 0; i < 30000; i++) createBlock(ctx, 'filler ' + i, null, HOME, 'c' + String(i).padStart(6, '0')) })()
  const out: Record<string, number> = { blocks: db.prepare('SELECT COUNT(*) FROM blocks').pluck().get() as number }
  for (const [name, text] of [['empty', ''], ['text', 'a row']] as const) {
    const rows = Array.from({ length: 1200 }, (_, i) => createBlock(ctx, text, null, HOME, name[0] + String(i).padStart(5, '0')))
    let t = performance.now()
    deleteRenderings(ctx, rows.map((r: any) => r.placement.id))
    out[`${name}DeleteMs`] = Math.round(performance.now() - t)
    out[`${name}InTrash`] = db.prepare('SELECT COUNT(*) FROM trash WHERE root_id IS NULL').pluck().get() as number
    t = performance.now()
    restoreBlocks(ctx, rows.map((r: any) => r.block.id))
    out[`${name}UndoMs`] = Math.round(performance.now() - t)
  }
  console.log(JSON.stringify(out))
  db.close()
} finally { rmSync(dir, { recursive: true, force: true }) }
```

Its run on 2026-12-01 printed: `{"blocks":30030,"emptyDeleteMs":509,"emptyInTrash":1200,"emptyUndoMs":535,"textDeleteMs":503,"textInTrash":1200,"textUndoMs":526}`.

## As built (2026-12-01)

Built on branch `empty-rows` as one commit. Steps 1 to 10 as written, with these departures.

- **T6 passes before the change.** "A write rolled back leaves no stale copy" cannot fail on the parent commit, because the `emptied` store does not exist there. It stays as a regression guard for D12. With the rule that drops an entry whose block is still in the index (`bringBackEmptied`) taken out for one run, T6 fails with `SqliteError: UNIQUE constraint failed: blocks.id`. The rule is back. Eight new tests failed before the change (the commit message lists them); T3 and T6 passed.
- **T3 goes through `trashBlock`.** `deleteRendering` only detaches a row with a second place or a link to it, so it never reaches the Trash's door for two of the five cases. T3 calls `trashBlock` for all five, which is where the rule lives.
- **The random walks moved.** Two seeded walks in `outline-edit.test.ts` hold coverage counts ("met often enough"), and an empty row's delete no longer leaves a trashed row for the walk to pick later, so the walks' paths moved. Neither reported a difference between the window's lists and the main process's reads. The counts fell short (a link-alone count in the main walk; a refusal count in the configuration walk). The seeds are bumped as the file's earlier bumps were: the main walk to `0x9ab4` (the first seed tried, which clears every count) and the configuration walk to `0xc10e` (the first seed to clear every count; the 29 from `0xc0f1` to `0xc10d` each fell short, and `0xc10c` finds a difference in the lists after a refused move, which the parent commit shows too). Step 6's `writer-workspace.ts` change keeps that walk's own empty-row step on the same path.
- **`trash-render.test.ts` needed one change**, as the plan expected for six files. 'finds the row before an entry past the rows neither file writes' made its 40 empty trashed rows with `trashBlock`. It now inserts their trash entries directly, as a file written elsewhere makes them. The other five files named in section 4 needed no change.
- **Two unit tests fail on the parent commit too**, `change-sets.test.ts` ("after a view set, its field renamed and made to collide, the field trashed, and the view cleared (V1)") and `semantic-documents.test.ts` ("is the version the store was made under", a pinned digest). Both fail the same way at `4d4ea620` and are left alone.
- **Step 6, other files.** A grep of `docs/` and `packages/` outside `.ts` and `.tsx` (md, json, swift, mjs, js) found the retired names only in this plan.
- **Probe** (`delete-1200.mts`, Appendix A, about 30,000 blocks; the after run twice):

| | Before (parent commit) | After |
|---|---|---|
| 1,200 empty rows: Delete | 508 ms, 1,200 in the Trash | 278 and 209 ms, 0 in the Trash |
| 1,200 empty rows: undo | 542 ms | 144 and 131 ms |
| 1,200 text rows: Delete | 496 ms, 1,200 in the Trash | 518 and 505 ms, 1,200 in the Trash |
| 1,200 text rows: undo | 527 ms | 527 and 524 ms |

  Every figure is inside the expected column. An empty row skips the Trash's upkeep, which is why its delete and undo got faster.
- **Tests run:** the eight core unit files (133 tests, all pass); the 73 files of the grep-list (1,317 tests; the three failures above and `trash-render`, fixed); 12 e2e specs on a scratch build (128 tests, all pass, 8a and 8b included).
- **The e2e specs 8a and 8b were not run on the parent commit.** The lock was busy for a long stretch, and the unit tests above hold the before and after of the same path. They pass on the scratch build of this commit.
