# Value link rows: Shift+Enter under a value drawn as a clone (backlog 01a1f51d-8414)

Planned 2026-11-21 by the autopilot's planner (opus, high), from your answer of 2026-11-20. It waits for your go-ahead before any code: it changes how a value is written in your files (a value whose whole text is one link keeps a heading of its own).

## 1. Goal and non-goals

**Goal.** Take a field's value drawn as a clone: a pill with the diamond, whose node has two or more places counting this value. Shift+Enter on it turns the value into a link that holds a new, empty row, and the row takes the caret. The node itself is left untouched: it gets no new row and no new text.

The field keeps holding the node in three places, each pinned by a test:
- a search by the field ("participantes is Marta" still lists the meeting);
- Relations, and References' "Appears as", on the node's page;
- the Graph's line between the meeting and Marta.

Shift+Enter under a value that is its node's only place keeps today's behaviour: the row goes inside the node. Undo and redo work across the whole gesture. A link left with no rows folds back, so the value names the node again.

**Non-goals.**
- Tab and Shift+Tab among a field's values. They keep the bell (your answer of 2026-11-20).
- Rows under a value moving at the key (P4). Value gestures call the services directly today, and this item keeps that.
- The phone. The item's App is Desktop.
- Typing beside a value's pill, picks, and the existing rebind when you type a link alone into a value. These stay as they are.
- The older bug found along the way, where a value whose rows all went to the Trash disagrees with the document (section 11). Report it; don't fix it here.

## 2. Decisions already made

*2026-11-24:* "Search result" in this plan reads Values · Nodes on a Free field ([one-field-type-for-writing.md](./one-field-type-for-writing.md)).

1. **How the value is stored.** The value names a new block, W:
   - W has no place in the outline. Its text is `[[id:<node>][<node's name>]]`, and the new row hangs under it.
   - In the file, the holder's drawer line reads `:participantes: [[id:W][Marta]]`. Under the holder sits W's heading, `[[id:Marta][Marta]]` with `:KIND: value`, and its rows under that.
   - Reason: this is FD5's shape (a value that keeps rows) together with O5's (a value whose text holds a link). No format change, no migration, no LOAD_VERSION change.
   - Measured: a save, a load and a second save give byte-identical text.
2. **Search, Relations and the Graph need no code change.**
   - Reason, measured: `VALUE_MENTIONS_SQL` in `search.ts`, `holderRefs` in `placements.ts` (through `VALUE_BLOCKS_MENTIONING_SQL`), and `drawnAs`/folded values in `graph.ts` and `graph-kept.ts` already read W's link as the field holding the node.
   - Probe results: the search listed the meeting; `getInverseRelations` listed it under the field's inverse name; `projectGraph` and the kept graph both had the meeting–Marta line and no node for W.
3. **The node loses this value as a place.**
   - Reason: a link with rows under it is no place (exact-clones decision 1).
   - Effects: Marta's count drops by one, her diamond goes if she is left with one place, and she is refiled. Measured: an untagged Marta with one row left leaves the Library.
4. **Which values wrap: the ones the row draws as a clone.** That is `isCloneRendering` in `OutlineItem.tsx`, which for a value cell is `livePlaceCount > 1`.
   - Reason: you see the diamond, and Tab under a clone row follows the same flag.
5. **The writer writes a value whose whole text is one link as its own heading, even with no rows.** There is one rule, `valueKeepsHeading` in `@aleph/org`, used at six sites.
   - Reason, measured: today such a value is written as `[[id:W][Marta]]` alone, and the next load reads it back as the plain text "Marta". The field loses the node.
6. **A new pair of services, `wrapValue` and `unwrapValue`, in a new file.**
   - Reason: `rebindPropertyValueRef` passes its target through `resolveCanonicalTarget`, which follows a block whose whole text is one link back to that link's node. It can never bind a value to W.
7. **One call makes W and its first row.**
   - Reason: one change set means no frame showing the link without its row, and it gives one undo step. Tab under a clone works the same way (one P4 op).
8. **Undo and redo keep W's id and the row's id.**
   - Reason: later steps, such as typing in the row, are redone by id.
9. **Fold-back.** When the link row is left holding nothing, with its text as the cell found it, the value names the node again, recorded as its own undo step.
   - Reason: a tree wrapper folds back when its last row goes. Recording the step lets an undo bring a deleted row back under the link.
10. **The decision runs in the renderer, from the row; the service checks only what the data needs.**
    - Reason: this matches Tab under a clone row (`item.isClone`).

## 3. Ordered steps

Start: if you work in a worktree, run `git merge --ff-only main` first. This file is the plan, saved by the session on 2026-11-21. Don't run `pnpm backlog`. Ticking the item is the dispatching session's job.

**Step 1. Shared types.**
- File: `/Users/migueltavares/Documents/claude/aleph/packages/shared/src/types/block.ts`, after `RebindText`.
- Add `WrapValueGiven { wrapperId?: string; at?: number; row?: { blockId?: string; placementId?: string } }`.
- Add `WrappedValue { nodeId: string; wrapper: Block; row: BlockWithPlacement | null; at: number }`.
- Add `UnwrappedValue { nodeId: string; wrapperId: string; at: number }`, where `at` is W's `created_at`.
- Give each type a one-line doc comment naming this plan.
- Check: `pnpm -C packages/shared typecheck` is clean.

**Step 2. One rule for a value's heading.**
- File: `/Users/migueltavares/Documents/claude/aleph/packages/org/src/links.ts`, after `parseSolePlacementHeading`:
  ```ts
  /** Whether a value's block is written as a heading under its holder (FD5): it keeps rows, or its whole text is one link, which the holder's line alone would lose (docs/plans/value-link-rows.md). */
  export function valueKeepsHeading(content: string, hasRows: boolean): boolean {
    return hasRows || parseSolePlacementHeading(content) !== null
  }
  ```
- Export it from `/Users/migueltavares/Documents/claude/aleph/packages/org/src/index.ts`, in the `./links.js` block.
- Code blocks need no case: a value row can't become one (`canBecomeCode` requires a placement).
- Check: `pnpm -C packages/org typecheck` is clean.

**Step 3. The writer, the index's file map, the trash file and the document all read that rule.** Each site keeps its own notion of "has rows" and its own "no place" test. Only the rows test changes.
- a. `/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/org-sync/serialize-data.ts`, `setValueHeadings` (around line 948). Replace `if (!this.data.children.has(ref) || !this.rows.has(ref)) continue` with:
  ```ts
  const row = this.rows.get(ref)
  if (row === undefined || !valueKeepsHeading(row.content, this.data.children.has(ref))) continue
  ```
- b. `/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/org-sync/file-scope.ts`, `valueHeading` (around line 896). Replace the condition with `if (this.places(ref).length > 0 || !valueKeepsHeading(this.content(ref), this.children(ref).length > 0)) return`.
- c. Same file, `IndexFiles.findHeading` (around line 308). Use `if (this.places(id).length > 0 || !valueKeepsHeading(this.content(id), this.children(id).length > 0)) return null`.
- d. `/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/org-sync/trash-render.ts`, `valueHeadingsOf` (around line 143):
  - Drop the `EXISTS (… c.parent_id = v.ref_block_id)` condition.
  - Select `v.ref_block_id, vb.content, EXISTS (SELECT 1 FROM placements c WHERE c.parent_id = v.ref_block_id) AS rows`, joining `blocks vb ON vb.id = v.ref_block_id`.
  - Filter in JS with `valueKeepsHeading(content, rows === 1)`.
  - Keep what callers receive: the ids, in the same order.
- e. `/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/document/reader.ts`, `headless` (around line 435). Read the block's content first, and return false when `parseSolePlacementHeading(content) !== null`. Import it from `@aleph/org`. (I prototyped this.)
- f. `/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/org-sync/org-writer.ts`, the second query under "the values a changed holder keeps children of (FD5)" (around line 941):
  - Replace the `EXISTS children` condition with a JS filter by `valueKeepsHeading` on the value block's content and its children flag, as in (d).
- Check: in `/Users/migueltavares/Documents/claude/aleph/packages/desktop/test-support/writer-workspace.ts`, add the scenario from Step 8a. Then `pnpm test:guarded electron/main/org-sync/org-writer.test.ts electron/main/document/document.test.ts -t "value turned into a link"` passes.
  - I prototyped (a), (b), (c) and (e) with a raw-SQL version of that scenario. Without (c), org-writer fails with "the heading of W … is in library/2026-09.org, and the index names null". Without (e), document.test fails on "seed after the value a link alone". With all four, the scenario passed both files and change-sets, kept-counts, row-facts, graph-kept, search-kept and semantic-documents.

**Step 4. The services.** New file: `/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/value-links.ts`. Start it with a header comment on what a value link is and where it is written.

- `wrapValue(ctx, valueId, given: WrapValueGiven = {}): WrappedValue`, inside `ctx.db.transaction`:
  1. `now = given.at ?? nowMs()`.
  2. Read `v.ref_block_id AS node, bp.block_id AS holder, bp.property_id AS def` from `block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE v.id = ?`. If there is no row, throw `AppError.notFound(valueId)`. If `node` is null, throw `AppError.invalidInput('The value names no node.')`.
  3. If `def` is not null, read `type, values_mode` from `property_definitions`. If `keepsOnlyAPick(type, values_mode) && type !== 'search-result'`, throw `invalidInput('A pick from fixed options holds no rows.')`.
  4. Read the node's `content, kind` where it is out of the trash, else `notFound(node)`. If `kind !== CODE_KIND && soleLinkTarget(content) !== null`, throw `invalidInput('The value is a link already.')`.
  5. `label = labelOf(content, kind, flattenOrgLabel)`, as `reifyPlacementToWrapper` does: a code block's title, a formula's name (FX2 step 6), the text otherwise.
  6. `wrapperId = given.wrapperId ?? newBlockId(now)`. If a block with that id exists, throw `invalidInput`.
  7. `INSERT INTO blocks (id, content, type, kind, created_at, updated_at) VALUES (wrapperId, formatOrgLink(node, label), NULL, NULL, now, now)`.
  8. `UPDATE block_property_values SET ref_block_id = wrapperId, value = label, updated_at = now WHERE id = valueId`. The v40 trigger empties a label that follows its node.
  9. If `given.row` is set: `row = createBlock(ctx, '', null, wrapperId, generateKeyBetween(null, null), { id: given.row.blockId, placementId: given.row.placementId, at: now })`.
  10. Call `reconcileLibraryFiling(ctx, node)` and `ctx.requestOrgSync()`.
  11. Return `{ nodeId: node, wrapper: toBlock(row read back), row: row ?? null, at: now }`.
- `unwrapValue(ctx, valueId, rowId: string | null = null): UnwrappedValue`, inside a transaction:
  1. Read the value's `ref_block_id` (W), else `notFound`.
  2. If `rowId` is set and that row is placed under W, call `takeAwayMade(ctx, rowId)` from `take-away.ts`.
  3. Read W's `content, created_at, note` out of the trash. `node = soleLinkTarget(content)`.
  4. Throw `invalidInput('The link holds something, and stays.')` unless all of these hold:
     - `node` is not null, is not W, and is live;
     - W has no placement;
     - no placement has `parent_id = W`, counting live rows and rows in the Trash alike;
     - exactly one value names W;
     - W has no `block_tags`, no `block_properties` and no note.
  5. `UPDATE` the value to `ref_block_id = node, value = label of node` (label as in step 5 of `wrapValue`).
  6. `DELETE FROM blocks WHERE id = W`. The `ON DELETE CASCADE` is safe because nothing hangs under W.
  7. Call `reconcileLibraryFiling(ctx, node)` and `requestOrgSync()`. Return `{ nodeId: node, wrapperId: W, at: created_at }`.
- Imports:
  - from `@aleph/shared`: `newBlockId, formatOrgLink, CODE_KIND, labelOf, keepsOnlyAPick, generateKeyBetween`;
  - from `@aleph/org`: `flattenOrgLabel`;
  - `soleLinkTarget` (`./canonical.js`), `createBlock` (`./blocks.js`), `takeAwayMade` (`./take-away.js`), `reconcileLibraryFiling` (`./library-filing.js`), `AppError, nowMs, toBlock` (`./context.js`).
- Check: `electron/main/services/value-links.test.ts` (Step 8b) passes.

**Step 5. IPC and the activity log.**
- `/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/ipc/registry.ts`, next to `rebind_property_value_ref`:
  - `wrap_property_value: (c, x) => valueLinks.wrapValue(c, a(x, 'valueId'), a<WrapValueGiven | undefined>(x, 'given') ?? {})`
  - `unwrap_property_value: (c, x) => valueLinks.unwrapValue(c, a(x, 'valueId'), a<string | null | undefined>(x, 'rowId') ?? null)`
  - Add `import * as valueLinks from '../services/value-links.js'`.
- `/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/activity-channels.ts`: add `wrap_property_value: about(x => ({ value: x['valueId'] }))` and `unwrap_property_value: about(x => ({ value: x['valueId'] }))`.
- Check: `pnpm test:guarded electron/main/services/activity-channels.test.ts` passes.

**Step 6. The renderer's data path and history.**
- `/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/ipc.ts`:
  - `wrapPropertyValue(valueId, given: WrapValueGiven = {})` → `invoke<WrappedValue>('wrap_property_value', { valueId, given })`
  - `unwrapPropertyValue(valueId, rowId: string | null = null)` → `invoke<UnwrappedValue>('unwrap_property_value', { valueId, rowId })`
- `/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/services/local-data-service.ts`: add both to the interface (near line 374) and the implementation (near line 675).
- `/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/services/history/recorded-data-service.ts`: add both as plain pass-throughs, and add them to the header comment's list of methods that skip auto-recording.
- `/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/services/history/types.ts`, after `rebindPropertyValueRef`:
  - `{ kind: 'wrapPropertyValue'; valueId; nodeId; wrapperBlockId; rowBlockId; rowPlacementId; at }`
  - `{ kind: 'unwrapPropertyValue'; valueId; nodeId; wrapperBlockId; at }`
- `/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/services/history/record.ts`:
  - `recordWrapPropertyValue(valueId)`: calls `svc().wrapPropertyValue(valueId, { row: {} })`, runs the command with the returned ids, and returns the `WrappedValue`.
  - `recordUnwrapPropertyValue(valueId)`: calls `svc().unwrapPropertyValue(valueId)` and runs its command.
- `/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/services/history/history-store.ts`, replay:
  - `wrapPropertyValue`: undo is `svc.unwrapPropertyValue(cmd.valueId, cmd.rowBlockId)`. Redo is `svc.wrapPropertyValue(cmd.valueId, { wrapperId: cmd.wrapperBlockId, at: cmd.at, row: { blockId: cmd.rowBlockId, placementId: cmd.rowPlacementId } })`.
  - `unwrapPropertyValue`: undo is `svc.wrapPropertyValue(cmd.valueId, { wrapperId: cmd.wrapperBlockId, at: cmd.at })`. Redo is `svc.unwrapPropertyValue(cmd.valueId)`.
  - `replayOps`: `return null` for both.
  - `primaryBlockIdForCommand`: `null` for both, as for rebind.
- `/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/services/history/touched.ts`:
  - wrap: `blocks.add(wrapperBlockId)`, `blocks.add(rowBlockId)`, `placements.add(rowPlacementId)`;
  - unwrap: `blocks.add(wrapperBlockId)`.
- Check: `pnpm -C packages/desktop typecheck` is clean. The exhaustive switches name every place the new kinds must join. HEAD was clean in 7.5 s.

**Step 7. The row and the gesture.**
- `/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/lib/row-gestures.ts`, `RowContext`: add `/** The row draws as a clone, a pill with the diamond; a value's cell by its node's places (exact-clones.md, decision 3). */ drawnAsClone: boolean`.
- `/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/OutlineItem.tsx`: set `drawnAsClone: false` in the initial ref (around line 2074), and `drawnAsClone: isCloneRendering` in `rowContextRef.current` (around line 2905).
- `/Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/PropertyValueOutlineItem.tsx`, `handleShiftEnter` (around line 305). After the Date bell and before the existing child-making code:
  ```ts
  // A pick from fixed options holds no rows (docs/plans/value-link-rows.md).
  if (optionsConstrained && !searchResult) { ringRowBell(document.activeElement); return }
  // Drawn as a clone: the value turns into a link holding the new row, its node untouched, as under a clone row.
  if (row.drawnAsClone) {
    try {
      const made = await historyStore.batch('wrap-property-value', () => recordWrapPropertyValue(value.id), value.id)
      ensureExpanded(`propvalue:${value.id}`)
      if (made.row !== null) ctx.requestFocus(made.row.block.id)
      bump()
    } catch { ringRowBell(document.activeElement) }
    return
  }
  ```
  Update its dependency list (`optionsConstrained`, `searchResult`).
- `handleBlur` (around line 386). Inside `if (soleLink && soleLink.id !== blockId) {`, before the existing rebind:
  ```ts
  // A link a Shift+Enter made, its rows gone and its text as the cell found it: the value names its node again, one undo step. A link still holding a row in the Trash stays a link.
  if (entered.current?.blockId === blockId && entered.current.content === content) {
    try { await historyStore.batch('unwrap-property-value', () => recordUnwrapPropertyValue(value.id), value.id); bump() } catch { /* it stays a link */ }
    return
  }
  ```
- Check: typecheck is clean, and the e2e in Step 9 passes.

**Step 8. Unit tests, written with the change.**
- a. `/Users/migueltavares/Documents/claude/aleph/packages/desktop/test-support/writer-workspace.ts`:
  - **SCENARIOS.** Add `'after a value turned into a link holding a row, its row deleted, the link left alone and folded back'`. Its steps, each followed by `check`:
    1. `addPropertyValue(ctx, <WRITE's DIRECTOR field or { id: newBlockId(), blockId: WRITE, propertyId: DIRECTOR }>, 'Ana', PERSON)`.
    2. `wrapValue(ctx, thatValueId, { row: {} })`.
    3. `updateBlock(ctx, row, 'a note', null)`.
    4. `deleteRendering(ctx, placementOf(ctx.db, row, wrapper))`.
    5. `wrapValue` on a second value naming PERSON, with no row.
    6. `unwrapValue` on that second value.
    - Don't write over W's text while its rows are only in the Trash. That reaches the older bug in section 11.
  - **`walkOps`.** Add two ops:
    - wrap: pick from `SELECT DISTINCT v.id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id JOIN placements p ON p.block_id = v.ref_block_id WHERE bp.block_id NOT IN (SELECT block_id FROM trash) AND v.ref_block_id NOT IN (SELECT block_id FROM trash) ORDER BY v.rowid` and call `wrapValue(ctx, id, { row: {} })`.
    - unwrap: pick from values whose block has no placement and whose content starts with `[[id:`, ordered by `v.rowid`. Call `unwrapValue(ctx, id, <first row under it or null>)`.
    - Refusals throw; the walks catch them.
- b. New `/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/value-links.test.ts`.
  - Fixture:
    - Marta, a row on Home.
    - Meeting holding `:participantes: [[id:MARTA][Marta]]` (`:TYPE: search-result`, `:MULTI: true`, `:INVERSE: Reuniões`) and `:estado: [[id:FEITO][feito]]` (`:VALUES: fixed`, with an Options holding feito).
    - Lunch holding `:autor: [[id:MARTA][Marta]]` (`:TYPE: free`, no inverse).
  - Cases:
    1. The write: the value names W; W's text is the link; W has no placement; one empty row under W; Marta has no new rows; her place count is one lower.
    2. Search: `searchResultIds` for `{ filter: { kind: 'property', key: 'participantes', op: 'eq', values: [{ type: 'search-result', raw: 'Marta', refBlockId: MARTA }] } }` gives `[MEETING]`, before and after.
    3. Relations: `getInverseRelations(ctx, MARTA)`'s Reuniões lists MEETING after the wrap. Wrap Lunch's value too: `getBlockReferences(ctx, MARTA, 50, 0, 50, 0, 50, 0, null).appearsAsProperty` still lists Lunch under autor.
    4. Graph: `projectGraph(ctx.db).linkEdges` holds the MEETING–MARTA pair and `blockNodeIds` lacks W. After `settleGraph(ctx.db)`, `readGraph(ctx)` has that edge and no node W.
    5. Round trip: `serializeWorkspace` writes `:participantes: [[id:W][Marta]]` and the `:KIND: value` heading titled `[[id:MARTA][Marta]]` with the row under it. A load reads it back the same, and a second save is byte-identical.
    6. A link with no rows (`wrapValue` with no row) survives a load as the link. **This case fails before Step 3:** the load reads "Marta" as text, which I measured.
    7. The undo: `unwrapValue(id, rowId)` names Marta again; W and the row are gone from `blocks`; Marta's place count and Library entry are as before.
    8. The redo: `wrapValue` with the first call's ids and `at` gives the same ids, and the same text as after the first wrap.
    9. Stays: `unwrapValue` throws with a live row under W, and throws with that row in the Trash (`trashBlock`). The value still names W.
    10. Refused: the estado value, a value naming nothing, a value already a link.
    11. `valueKeepsHeading`: `('[[id:x][x]]', false)` is true, `('x', false)` false, `('x', true)` true, `('Directed by [[id:x][x]]', false)` false.
- c. `/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/org-sync/kept-index.test.ts`, a new `it` titled `'after a value turned into a link holding a row, and another left a link alone'`:
  - Use `sessionOf` on SOURCE extended with a free `people` field (`:TYPE: free\n:MULTI: true\n`) under Properties, and `:people: [[id:PERSON][Ana]]` on PROJECT and on STEP.
  - Act: wrap PROJECT's value with a row and type `'a note'` in it; wrap STEP's value with no row.
  - Expect `path` to be `'kept'` and `expectSame(kept, rebuilt)`.

## 4. States and motion

| State | Bullet | Text | What moves |
|---|---|---|---|
| A value whose node has two or more places | diamond | the pill | nothing new |
| After Shift+Enter | round | the link, in a plain row, opened on its new row | The value swaps from pill to link at once: a field's values refresh with no motion (D43 leaves them out). The new row arrives as D43 has rows arrive, fading in over `base`. If Marta is down to one place, the diamonds on her other rows swap at once (D30 has no motion for a glyph). |
| A pick from fixed options, or a Date, on Shift+Enter | unchanged | unchanged | the bell (`data-bell`), as today |
| The link left with no rows, text untouched | diamond again when the node has another place, round otherwise | the pill, or the node's own text | swaps at once |
| The link left holding a row in the Trash | round | the link | nothing |

No new mark sits beside text, so no new alignment check from pixels is needed.

## 5. Strings

None. The bell has no words, and the history labels (`wrap-property-value`, `unwrap-property-value`) are internal keys like their neighbours.

## 6. Verification

Run everything from `packages/desktop` of the checkout you build in. Check `vm_stat` first: another agent runs tests beside you.

1. Typecheck: `pnpm -C packages/shared typecheck`, `pnpm -C packages/org typecheck`, `pnpm -C packages/desktop typecheck`. Expected: clean.
2. Unit tests, through the guard, in these groups (one call each, three walk files at most per call). I measured all of these green at HEAD before any change. Ten walk files in one call tripped the guard's 2.5 GB watchdog.
   - Group A, fast: `pnpm test:guarded electron/main/services/value-links.test.ts electron/main/services/value-children.test.ts electron/main/services/activity-channels.test.ts electron/main/services/inverse-relations.test.ts electron/main/services/graph-data.test.ts electron/main/org-sync/kept-index.test.ts electron/main/org-sync/trash-render.test.ts electron/main/org-sync/load-version.test.ts src/services/history/history-store.test.ts src/services/history/touched.test.ts`
   - Group B: `electron/main/org-sync/org-writer.test.ts electron/main/document/document.test.ts electron/main/change-sets.test.ts`
   - Group C: `electron/main/services/search-kept.test.ts electron/main/services/graph-kept.test.ts electron/main/services/kept-counts.test.ts`
   - Group D: `electron/main/services/row-facts.test.ts electron/main/services/semantic-documents.test.ts electron/main/semantic/indexer.test.ts`
   - Group E: `electron/main/services/list-filter.test.ts electron/main/services/list-kept.test.ts electron/main/services/list-window.test.ts`
   - Group F: `electron/main/services/outline-edit.test.ts`, alone (about 120 s at HEAD)
   - Group G: `electron/main/document/devices.test.ts electron/main/org-sync/reload.test.ts` (about 16 s and 68 s at HEAD)
   - Group H: `electron/main/services/library-home.test.ts electron/main/services/places.test.ts electron/main/services/value-removal.test.ts`
   - Expected: every file passes. At HEAD, groups A to C together were 16 files and 322 tests in 90 s.
   - The full suite is the dispatching session's, after asking you.
3. E2E. Build to the scratchpad with the recipe in `docs/testing.md`, then run `env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph node_modules/.bin/playwright test e2e/value-children.spec.ts e2e/property-value-pills.spec.ts e2e/inverse-relations.spec.ts e2e/fixed-options-picker.spec.ts --workers=1`. Expected: all pass. Stop the test's app by pid.
   - New tests in `/Users/migueltavares/Documents/claude/aleph/packages/desktop/e2e/value-children.spec.ts`, on a second fixture: Marta (`vc…20`) on Home; Meeting (`vc…21`) with participantes (`:TYPE: search-result\n:MULTI: true\n:INVERSE: Reuniões\n`) naming Marta; estado (`:VALUES: fixed`) with Options holding feito (`vc…25`) picked on Meeting.
   - **Wrap.**
     1. Hoist Meeting with a bullet click. Marta's value row (`.property-field-values .outline-item-row[data-row-block-id=MARTA]`) has `.outline-item-bullet[data-glyph="diamond"]`.
     2. Click its `.clone-pill` and press Shift+Enter. The focused editor is empty. Type `brought the slides`, then Escape.
     3. The file polls to match `:participantes: \[\[id:(?!MARTA)[^\]]+\]\[Marta\]\]` and `\*\*\*\* \[\[id:MARTA\]\[Marta\]\]\n:PROPERTIES:\n[\s\S]*?:KIND: value\n:END:\n\*\*\*\*\* brought the slides\n`. The words occur once.
     4. The value row's block id is no longer MARTA, and its bullet has no diamond.
     5. `ws.relaunch()` shows the same.
   - **Relations.** Go to Home's root: while `.hoist-title` exists, click `.breadcrumb-bar .crumb` first. Double-click Marta's bullet in `.app-main`. Then `.inverse-relations-section .references-subsection` with text "Reuniões" shows Meeting.
   - **Undo.**
     1. After the wrap and typing, Meta+z twice: the file shows `:participantes: [[id:MARTA][Marta]]` and no `:KIND: value` heading, and the value row is MARTA's with the diamond.
     2. Meta+Shift+z twice: the wrap regex matches again.
   - **Fold-back.**
     1. Wrap, type `x`, press Backspace twice. The link row's editor has focus. Press Escape.
     2. The value names Marta again, with the diamond.
     3. Meta+z: the value heading is back, with no rows.
   - **Fixed options.** On feito's pill, Shift+Enter: the row gets `data-bell`, and the file still holds `:estado: [[id:FEITO][feito]]` with no value heading.
   - The five existing tests in this spec still pass. Two of them are the "only place" case.
4. Docs, in the implementation commit:
   - `docs/spec.md` §7.4: replace the paragraph starting "Shift+Enter under a value whose target has a place adds a child to the node itself" with this item's rule, its write, the field still holding the node, the fixed-options bell, and the fold-back.
   - §5.5, "A value keeps children": add that a value whose whole text is one link is written as a heading too.
   - Keyboard table, Shift+Enter row: "Under a clone, a value drawn as one included, the row becomes a local wrapper first."
   - `docs/plans/fields.md`, FD5: a dated "Revised 2026-11-21" line pointing at this plan.
   - No version bump, since this is no stage.

## 7. Risks and stop conditions

- The shared walk ops change every walk's random path (twelve files). If a walk fails at a step that is neither a wrap nor an unwrap, and the same seed passes without the two new ops, stop and report the seed and step. That is an older bug the new path exposed.
- Stop if `load-version.test.ts` asks for a LOAD_VERSION raise. This plan changes no load.
- Stop if any test needs a migration. None is planned.
- E2E build: from a worktree set up by `worktree-deps.sh`, my scratch build packed no node_modules (`app.asar` was 38 MB, with no `app.asar.unpacked/node_modules/better-sqlite3`; the release in packages/desktop is 116 MB). The first two value-children tests then timed out at 90 s. If your build's `app.asar` is under about 100 MB, or lacks that folder, stop and report. Fixing the build tooling is outside this item.
- `takeAwayMade` keeps a record in memory that a rolled-back `unwrapValue` doesn't undo. That's harmless: the row still exists, so restoring it finds it. If an undo of the wrap fails because the row went to the Trash (something else holds it), the history store reports the failure. Leave it.
- Never package into `packages/desktop/release/`, and never touch your running Aleph or the evalspace folder. Rebuilding your Aleph is the session's job.

## 8. Claude's calls, to overturn

1. **Fixed options ring the bell on Shift+Enter.** Today the row goes inside the option node, which shows it under every value naming that option.
   - Reason: a link there would untick a task whose field reads the pick (`fieldIsDone` compares ids), and a tick clears the field's values. That would leave the link's rows written nowhere (`clearValues` trashes only private blocks).
   - Search-result fields such as participantes wrap.
2. **A link that holds a row in the Trash stays a link when you leave it.** A Restore then puts the row back under it.
3. **Fold-back when the node has no other place.** The value names the node again and reads as the node, round, as a value you pick does. Under a row, a link to a node in no other place stays a link (decision 9). A value bound by a link alone has always bound on blur.
4. **The new row appears after one round trip,** as Shift+Enter under a value does today. Value rows have no at-key path (P4). Typing in between is held by `typeHeldKeysInto`.
5. **No `pnpm efficiency` run.** The gesture writes two rows plus the new row, once. The writer adds one string check per value with no place and no rows in a full render. Your index had 598 such values on 2026-11-12, per `graph-values.md`.
6. **The plan is saved as `docs/plans/value-link-rows.md`,** and the walk ops go into the shared `walkOps`, so every walk takes them.

## 9. Open questions

1. CLAUDE.md's serialization rule 3 says a value that keeps children is written under its first holder. After this item, so is a value whose whole text is one link. Proposed addition: "…, and so is one whose whole text is one link (a value turned into a link by Shift+Enter, `docs/plans/value-link-rows.md`)." Your memory lists CLAUDE.md lines as waiting for your word, so the executor leaves CLAUDE.md alone and the session raises it.

## Found while planning

1. **FD5 trash mismatch, already on main.** A value whose text holds no lone link, and whose rows are all in the Trash, gets no heading from the writer. The document reader still counts the trashed row under it, so `document.test.ts` fails against a seed of the files ("seed after the link written over"). The trashed row reloads with the Library as its place. I reached it through a scenario that wrote over the link's text after deleting its only row.
2. **Lost links, already on main.** A value whose block is one link alone with no rows loses the link at the next load. One way to reach it: type @X alone into a value that has rows, then delete those rows while the cell isn't focused. Step 3 fixes this.
3. **Orphaned blocks on rebind, read in code and not run.** `rebindPropertyValueRef` counts rows in the Trash as children. A value block holding only trashed rows is then left with no holder and is written nowhere.
4. **E2E from worktrees.** A scratch build from a `worktree-deps.sh` worktree packs no node_modules, so the e2e app hangs. The recipe in `docs/testing.md` for worktrees doesn't give a working e2e build today.
5. **The phone, unchecked.** It gets a wrapped value as naming W (the snapshot's `ref`). I didn't check how it draws one; it's out of this Desktop item.
6. **Guard limit.** Ten walk files in one guarded call passed the 2.5 GB watchdog. Three per call fit.

## As built

Not built yet.
