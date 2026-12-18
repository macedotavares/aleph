# A Free field turned Search result files its typed values (backlog, Properties & tags)

**Withdrawn 2026-11-24, before any code.** Miguel's word the same day: a type change that puts nodes in the Library without asking is "awful UX". It also broke his rule of 2026-11-14: a value is a place, so a value typed in its field has one already. The item became fix B: the lists of nodes edited last count a value as a place, and nothing is filed. The question of two types doing one job went to a new item, Search result folded into Free's Values row. This plan stays for what it measured and how it read value nodes. Its steps are history, and nothing here is current guidance.

The planner (opus, high) wrote this plan on 2026-11-24, from your answer of the same day (option A of three). Backlog item: Properties & tags, #bug, Phase 1, App: Desktop. Paths are relative to the repo root, `/Users/migueltavares/Documents/claude/aleph`.

**The report, without your notes.** A row's field held two values that looked alike. Only one of them showed up in Connect…'s list. The activity log tells why:
- The field was Free when the first value was typed. That value became a node with no row of its own (FD5, `docs/plans/fields.md`).
- The field then became a Search result.
- The second value was made through the cell's `New "…"`, which files the node it makes in the Library.
- Connect…'s list with nothing typed shows recently edited nodes that have a row (`recentBlocks`). So it skipped the first value.

## 1. Goal and non-goals

**Goal.** When a field's type changes from Free to Search result, Aleph gives each value typed in it a row in the Library, as `New "…"` would have made it:
- Each node keeps its id and its text.
- One Cmd+Z takes back the type change and every filing. Cmd+Shift+Z puts both back.
- After that, Connect…, the Library and every list that reads rows find the value.
- The value you already have, typed before this fix, is filed by a one-off script run with you.

What you see:
- In the field's settings, the Type row reads Search result, as today.
- The Library gains a page for each such value. The value's cell looks the same as before: a Library entry doesn't count as a place (§7.4), so no diamond appears.
- From 100 values on, the status line shows "Changing 412 of 1,000 nodes…" once the write has run 0.3 s, as any large write does.

**Non-goals.**
- Connect…'s picker, `recentBlocks` and `searchAll` stay as they are. Filing the value is the fix, and another agent is changing `recentBlocks` now.
- A Number, Date or Checkbox field turned Search result files nothing. The outcome names Free, and a number, a date stamp or a tick names nothing worth a Library page.
- A field turned to Fixed options files nothing. That isn't a Search result.
- Turning the field back to Free unfiles nothing. You accepted this.
- No rule at load files such values. Values already in your files are handled by the one-off script (your rule: no product code for development-stage files).
- A filed node takes no tag, even if the field's search later asks for one. Today `New "…"` in an empty search makes a plain node too.
- What happens to a filed node when its value is later removed stays as it is for any Library node. See open question 2.
- The phone.
- `docs/plans/value-link-rows.md` (planned, not built). Section 2, decision 6 says how the two meet.

**States and motion** (CLAUDE.md, Before Writing Any Code, step 6). Nothing new is drawn.
- **Fewer than 100 values.** The filing lands in the same frame as the type change's answer. The Library's list gains its rows the way it gains any new page. Nothing moves in the definition's settings ("Filing moves nothing on screen", §7.2).
- **100 values or more.** The existing large-write gate: the status line after 0.3 s, no input until the write ends (`LongWriteGate`, `useLongWrite`). It uses the existing `change` wording, and its motion is the existing one.
- **Undo and redo.** The definition's row takes the undo mark (`touched.ts`). The Type row goes back to Free. The empty source search goes, as it does today. The Library's rows go.
- **Failure.** A refused large write rolls back whole. The renderer's batch then drops its step (`historyStore.batch`, as for any failed batch), and the window reads everything again.

## 2. Decisions already made

1. **Which values are filed.** The nodes of this definition's values that meet all of these:
   - the holder is outside the Trash;
   - the node is outside the Trash;
   - the node has no kind and its text isn't empty;
   - the node has no placement at all;
   - its whole text is something other than one link.

   Reason: these are FD5's value nodes, a value typed in its field. A value whose node has a row elsewhere (an option, a node placed in Home, a node `New "…"` made) already has a place.
2. **A value whose holder is in the Trash is left as it is.** Liveness is checked at each step with `liveAmong`. A value shared with a live holder counts as live. Reason: the Trash keeps a block as it stood. Filing reaches only the live graph.
3. **A value that several holders share is filed once.** Reason: one node, one Library entry. The selection is `DISTINCT`.
4. **A value with rows under it is filed with them.** Its `:KIND: value` heading under the holder goes. The node is then written in full at its Library heading, with its rows under it. Reason: `setValueHeadings` in `org-sync/serialize-data.ts` skips a placed node, and the writer already reaches holders whose value gained a place (`org-writer.ts`, about lines 1207 to 1221).
5. **A value with words beside a mention keeps its text as it is.** For example, `about [[id:P][Ana]] and more`:
   - The node's name is its whole text, and the link to P survives in the Library heading's text.
   - The holder's drawer line changes from the text on its own line to `[[id:<value id>][about Ana and more]]`. The label is the value's plain text.

   Measured on a probe, and stable across a render, a load and a second render.
6. **A value whose whole text is one link is skipped.** Reason: such a block stands in for the node it names. It is also `value-link-rows.md`'s planned wrapper W, which must stay unplaced. The cell already rebinds a value typed as one link to its node. That is how this plan and `value-link-rows.md` meet:
   - A filed node has a Library placement. So `value-link-rows`' "no place" tests skip it, and a value heading is never written for it.
   - Its Library entry doesn't count toward the diamond, so Shift+Enter under it keeps today's behaviour.
7. **Where it lands.** In the Library, at its creation's place (`fileInLibrary`). That puts it in the Library file for the month the value was made. Its id is kept, and a plain value's drawer line stays byte for byte the same. Reason: links, History and the drawer keep naming the same node.
8. **Reuse `fileInLibrary`, the call `createLinkTarget` makes.** Not `createLinkTarget` with a rebind: those make a new id and send the old node to the Trash.
9. **Only Free to Search result files.** The decision sits in `setType` (`src/hooks/usePropertyDefinitions.ts`), beside the existing call that writes the source search. The service refuses a field whose type isn't Search result. Reason: the hook already decides `createSourceSearch` there, from the same two types.
10. **The filing is its own IPC call, `file_typed_values`, inside the type change's history batch.** Reason: the type change stays one call. The filing alone grows with the field's use and can run in slices.
11. **Undo and redo.**
    - The command is `{ kind: 'fileTypedValues', defId, blockIds }`.
    - Undo calls `unfile_values(blockIds)`. That removes a Library entry only when it is the node's one placement and no tag keeps it.
    - Redo calls `file_typed_values(defId, only: blockIds)`, the same rule limited to those nodes.
    - Reason: history is linear, and the guard keeps a later state safe all the same.
12. **A large write from 100 values on** (`LONG_ROWS`), as steps, word `change`, both directions. Reason:
    - CLAUDE.md says a write whose size a tag's use sets runs as steps, and a field's use is that case.
    - Measured in a bare index: 0.05 to 0.16 ms a value at 25k and 50k blocks, 422 ms for 5,000 values. In the app each row costs 0.5 to 1.6 ms at 100k (`write-line.ts`).
13. **No new string.** The status line reuses `change`: "Changing N of M nodes…". The service's refusal never reaches the screen in use.
14. **The activity log records both calls as writes.** `file_typed_values` records the definition with the filed ids. `unfile_values` records the ids. Reason: they write Library rows, and `create_source_search` is logged the same way.
15. **The one-off script.**
    - It lives in the scratchpad and is never committed. Reason: your rule of 2026-10-29.
    - It calls the same service on a field named in its arguments.
    - The executor runs only its dry run.
    - The `--write` run belongs to the main session, after your word, with your Aleph quit and the changed files backed up.
    - By default it files the reported field alone, the field named in the backlog item's filing note. Open question 1 asks about the others.
16. **Tests.**
    - A new service test.
    - A history test.
    - A writer scenario, which the change-sets test shares.
    - Two kept-index cases.
    - A write-line twin.
    - An e2e test in `search-result.spec.ts`.

    No new random-walk op. Reason: the filing writes `placements` alone, which the writer's triggers and the walk already cover, and a new op would reshuffle every seed's walk.
17. **Measure with the large-write probe:** three new steps in `audit/large-write.spec.ts`, at 28k, 56k and 100k. Record them in `docs/efficiency-audit.md`, E48.
18. **No `LOAD_VERSION` bump.** A load builds the same index from a given file.
19. **No version bump or tag.** This is a backlog bug, not a stage.
20. **Names:**
    - service file `packages/desktop/electron/main/services/typed-values-filing.ts`;
    - shared type `FiledValues`;
    - channels `file_typed_values` and `unfile_values`;
    - data-service methods `fileTypedValues` and `unfileValues`;
    - command kind `fileTypedValues`.

## 3. Ordered steps

Don't run `pnpm backlog`. Don't tick the item. Don't package into `release/` or relaunch the user's Aleph. Those belong to the main session.

**Step 0. Worktree.** Another agent is building on main.
- If your directory isn't already a worktree under `.claude/worktrees/`, create one from the repo root:
  ```
  git worktree add .claude/worktrees/typed-values -b claude/typed-values main
  bash .claude/worktrees/typed-values/packages/desktop/scripts/worktree-deps.sh
  ```
  The second command runs from inside the worktree (`docs/testing.md`, Working in a worktree).
- Run `git merge --ff-only main` first.
- If this plan file isn't in the worktree, copy it from the main checkout. It goes in your commit.
- Don't edit `useMentionTagPopups.ts`, `useSearchBlocks.ts`, `OutlineItem.tsx`, `PropertyValueOutlineItem.tsx`, `recentBlocks` in `blocks.ts`, or the spec's @ menu paragraph.
- Check: `git status` is clean in the worktree.

**Step 1. Shared type.**
- In `packages/shared/src/types/block.ts`, after `ReboundValue`, add:
  ```ts
  /**
   * The nodes a Free field turned Search result filed in the Library: the
   * values typed in it that had no row of their own
   * (docs/plans/search-result-files-typed-values.md).
   */
  export interface FiledValues {
    blockIds: string[]
  }
  ```
- Check: `pnpm -C packages/shared typecheck` is clean.

**Step 2. The Library's helper.**
- In `packages/desktop/electron/main/services/library-filing.ts`, after `fileInLibrary`, add:
  ```ts
  /** Its Library entry taken away: the undo of a filing a caller made (`typed-values-filing.ts`). */
  export function unfileFromLibrary(db: Database, blockId: string): void {
    removeLibraryPlacement(db, blockId)
  }
  ```
- In the header comment, change the `link target` line's examples to: `(a node made from an @-mention, a value typed in a Free field that turned Search result, a target the loader rebuilds)`.
- Check: `pnpm -C packages/desktop typecheck` is clean.

**Step 3. The service.** Create `packages/desktop/electron/main/services/typed-values-filing.ts`:
```ts
// A Free field turned Search result files the values typed in it
// (docs/plans/search-result-files-typed-values.md, your answer of 2026-11-24).
//
// A value typed in a Free field is a node with no place of its own (FD5,
// docs/plans/fields.md): the field is its one home, and the Library files
// nothing for it (docs/plans/exact-clones.md, decision 7). A Search
// result's `New "…"` files the node it makes in the Library as a link
// target, so Connect…, the Library and every list find it. When a Free field
// becomes a Search result, each value typed in it is filed the same way,
// keeping its id and its text: a value with words beside a mention is a node
// named by its whole text, the mention a link in it. A value whose whole
// text is one link stands in for its node and is left. Turning the field
// back to Free leaves them filed. The field's use sizes the write, so it
// runs as steps (`write-line.ts`), in slices from `LONG_ROWS` values on.

import { LIBRARY_BLOCK_ID } from '@aleph/org'
import type { FiledValues } from '@aleph/shared'
import { AppError, type Ctx } from './context.js'
import { statement } from '../db/statements.js'
import { soleLinkTarget } from './canonical.js'
import { fileInLibrary, liveAmong, unfileFromLibrary } from './library-filing.js'
import { runSteps, type WriteSteps } from './write-line.js'

const PLUCK = { pluck: true }

/**
 * The nodes of a field's values that have no place of their own, in the
 * order they were made: held by a block outside the Trash, with text and
 * no kind, their whole text more than one link. `only` keeps those ids (a redo).
 */
export function typedValuesOf(ctx: Ctx, defId: string, only: readonly string[] | null = null): string[] {
  const rows = statement(
    ctx.db,
    `SELECT DISTINCT b.id AS id, b.content AS content, b.created_at AS created, b.rowid AS row
       FROM block_properties bp
       JOIN block_property_values v ON v.property_id = bp.id
       JOIN blocks b ON b.id = v.ref_block_id
      WHERE bp.property_id = ?
        AND bp.block_id NOT IN (SELECT block_id FROM trash)
        AND b.id NOT IN (SELECT block_id FROM trash)
        AND b.kind IS NULL
        AND TRIM(b.content) <> ''
        AND NOT EXISTS (SELECT 1 FROM placements p WHERE p.block_id = b.id)
      ORDER BY b.created_at, b.rowid`,
  ).all(defId) as Array<{ id: string; content: string }>
  const kept = only === null ? null : new Set(only)
  return rows.filter((r) => soleLinkTarget(r.content) === null && (kept === null || kept.has(r.id))).map((r) => r.id)
}

/** `fileTypedValuesSteps` in one go, in one transaction. */
export function fileTypedValues(ctx: Ctx, defId: string, only: readonly string[] | null = null): FiledValues {
  return ctx.db.transaction(() => runSteps(fileTypedValuesSteps(ctx, defId, only).steps))()
}

/** Each typed value of a Search result field filed in the Library, a value a step. */
export function fileTypedValuesSteps(ctx: Ctx, defId: string, only: readonly string[] | null = null): WriteSteps<FiledValues> {
  const type = statement(ctx.db, 'SELECT type FROM property_definitions WHERE id = ?', PLUCK).get(defId) as string | undefined
  if (type === undefined) throw AppError.notFound(defId)
  if (type !== 'search-result') throw AppError.invalidInput('Only a Search result field files its values in the Library.')
  const ids = typedValuesOf(ctx, defId, only)
  const unplaced = statement(ctx.db, 'SELECT NOT EXISTS (SELECT 1 FROM placements WHERE block_id = ?)', PLUCK)
  function* steps(): Generator<number, FiledValues, void> {
    const filed: string[] = []
    let done = 0
    for (const id of ids) {
      // Read again at its step: a large write may have waited its turn.
      if (unplaced.get(id) === 1 && liveAmong(ctx.db, [id]).has(id)) {
        fileInLibrary(ctx.db, id)
        filed.push(id)
        ctx.requestOrgSync()
      }
      yield ++done
    }
    return { blockIds: filed }
  }
  return { kind: 'change', total: ids.length, steps: steps() }
}

/** `unfileValuesSteps` in one go, in one transaction: the filing's undo. */
export function unfileValues(ctx: Ctx, blockIds: readonly string[]): void {
  ctx.db.transaction(() => runSteps(unfileValuesSteps(ctx, blockIds).steps))()
}

/** Each node's Library entry taken away, while it is its one placement and no tag keeps it there. */
export function unfileValuesSteps(ctx: Ctx, blockIds: readonly string[]): WriteSteps<void> {
  const filedAlone = statement(
    ctx.db,
    `SELECT (SELECT COUNT(*) FROM placements WHERE block_id = @id) = 1
        AND EXISTS (SELECT 1 FROM placements WHERE block_id = @id AND parent_id = @library)
        AND NOT EXISTS (SELECT 1 FROM block_tags WHERE block_id = @id)`,
    PLUCK,
  )
  function* steps(): Generator<number, void, void> {
    let done = 0
    for (const id of blockIds) {
      if (filedAlone.get({ id, library: LIBRARY_BLOCK_ID }) === 1) {
        unfileFromLibrary(ctx.db, id)
        ctx.requestOrgSync()
      }
      yield ++done
    }
  }
  return { kind: 'change', total: blockIds.length, steps: steps() }
}
```
Check: Step 4's test passes.

**Step 4. The service's test.**
- Create `packages/desktop/electron/main/services/typed-values-filing.test.ts`.
- Fixture: follow `library-filing.test.ts`'s setup (`openDatabase` in a `mkdtempSync` folder that `rmSync` removes, `loadWorkspace`). Invented examples only. The source holds:
  - Root, Library and Home;
  - in Home, a holder row "Rain follows the wind" (`ee…01`) and a person "Ana" (`ee…02`);
  - a second holder "Fog lifts by noon" (`ee…03`);
  - Tags, and Properties with a definition `backs` (`ee…10`, `:TYPE: free`, multi) and a fixed-options definition `status` with an option "Open".
- A typed value is made as the cell makes it: `createBlock(ctx, text, null, null, generateKeyBetween(null, null))`, then `addPropertyValue(ctx, { id: 'f1', blockId: HOLDER, propertyId: BACKS }, plainText, node.block.id)`.
- Each test calls `updatePropertyDefinition(ctx, BACKS, { type: 'search-result' })` before filing.
- The tests:
  1. *A typed value gets a Library row and Connect… offers it.*
     - First assert that `(await connectCandidates(ctx, HOLDER, '', 40)).map(i => i.block.id)` lacks the value. This is today's bug.
     - Then `fileTypedValues(ctx, BACKS)` returns `{ blockIds: [value] }`.
     - The value's one placement has `parent_id` = the Library.
     - `connectCandidates` now lists it.

     Before the fix, the import is missing and the test fails.
  2. *Words beside a mention.*
     - The value's text is `about [[id:ee…02][Ana]] and more`, label `about Ana and more`.
     - After filing, the block's text is unchanged.
     - `serializeWorkspace(ctx.db)` holds a Library heading `*** about [[id:ee…02][Ana]] and more` with `:ID: <value>`.
     - The holder's drawer holds `[[id:<value>][about Ana and more]]`.
  3. *Shared.* The same node is held by both holders (`addPropertyValue` with the same `refBlockId`). It is filed once: one Library placement, and `blockIds` has it once.
  4. *With a row under it.*
     - `createBlock(ctx, 'a row under it', null, value, 'a0')` before filing.
     - After filing, the render shows the value's heading under the Library with that row under it.
     - No `:KIND: value` line remains.
  5. *Left alone:*
     - a value whose node is placed in Home ("Ana");
     - a value whose holder is in the Trash (`trashBlock(ctx, FOG)` after adding);
     - a value whose text is empty;
     - a value whose whole text is `[[id:ee…02][Ana]]`;
     - a value of another field (`status`).

     None gets a Library placement, and `blockIds` is empty.
  6. *Refused.* `fileTypedValues` on a field still Free throws.
  7. *Undo and redo.*
     - `unfileValues(ctx, blockIds)` leaves the value with no placement.
     - `fileTypedValues(ctx, BACKS, blockIds)` files the same node again at the same Library position key as the first time.
     - `unfileValues` leaves a node alone if it was given a row in Home or a tag.
  8. *Round trip.* After filing, render the index, load the text into a fresh index and render again. The two texts are equal, and every filed id is under the Library there.
- Check: `pnpm test:guarded electron/main/services/typed-values-filing.test.ts` (in `packages/desktop`) passes, in seconds.

**Step 5. IPC, the log and the large write.**
- `packages/desktop/electron/main/ipc/registry.ts`: add `import * as typedValuesFiling from '../services/typed-values-filing.js'`. Next to `create_source_search`, add:
  ```ts
  // A Free field turned Search result files its typed values, and the undo takes them back.
  file_typed_values: (c, x) => typedValuesFiling.fileTypedValues(c, a(x, 'defId'), a<string[] | null | undefined>(x, 'only') ?? null),
  unfile_values: (c, x) => typedValuesFiling.unfileValues(c, a(x, 'blockIds')),
  ```
- `packages/desktop/electron/main/services/activity-channels.ts`, after `update_property_definition`:
  ```ts
  // A Free field turned Search result files its typed values; the undo takes them back.
  file_typed_values: { target: (x, r) => ({ block: str(x['defId']), detail: { filed: field(r, 'blockIds') } }) },
  unfile_values: about(x => ({ blocks: x['blockIds'] })),
  ```
- `packages/desktop/electron/main/ipc/index.ts`: import `fileTypedValuesSteps, unfileValuesSteps` from `'../services/typed-values-filing.js'`. Add to `LONG`, after `duplicate_rows`:
  ```ts
  // A Free field turned Search result filing its typed values, and its undo.
  file_typed_values: (c, x) => {
    const steps = fileTypedValuesSteps(c, x['defId'] as string, (x['only'] as string[] | null | undefined) ?? null)
    return steps.total >= LONG_ROWS ? steps : null
  },
  unfile_values: (c, x) => {
    const ids = x['blockIds'] as string[]
    return ids.length >= LONG_ROWS ? unfileValuesSteps(c, ids) : null
  },
  ```
- Check: `pnpm test:guarded electron/main/services/activity-channels.test.ts` passes, and `pnpm -C packages/desktop typecheck` is clean.

**Step 6. The renderer's path and history.**
- `packages/desktop/src/lib/ipc.ts`, after `createSourceSearch`:
  ```ts
  export async function fileTypedValues(defId: string, only: string[] | null = null): Promise<FiledValues> {
    return invoke<FiledValues>('file_typed_values', { defId, only })
  }
  export async function unfileValues(blockIds: string[]): Promise<void> {
    return invoke<void>('unfile_values', { blockIds })
  }
  ```
- `packages/desktop/src/services/local-data-service.ts`:
  - interface, after `createSourceSearch`: `fileTypedValues(defId: string, only?: string[] | null): Promise<FiledValues>` and `unfileValues(blockIds: string[]): Promise<void>`;
  - the Electron class: `fileTypedValues(defId: string, only: string[] | null = null) { return ipc.fileTypedValues(defId, only) }` and `unfileValues(blockIds: string[]) { return ipc.unfileValues(blockIds) }`.
- `packages/desktop/src/services/history/recorded-data-service.ts`, after `createSourceSearch`:
  ```ts
  /** A Free field turned Search result files its typed values: undo takes the entries away, redo files the same nodes again. */
  async fileTypedValues(defId: string, only: string[] | null = null): Promise<FiledValues> {
    const result = await this.raw.fileTypedValues(defId, only)
    if (result.blockIds.length > 0) push({ kind: 'fileTypedValues', defId, blockIds: result.blockIds }, defId)
    return result
  }
  unfileValues(blockIds: string[]) { return this.raw.unfileValues(blockIds) }
  ```
- `packages/desktop/src/services/history/types.ts`, after `updatePropertyDefinition`:
  ```ts
  // A Free field turned Search result filed its typed values in the Library
  // (docs/plans/search-result-files-typed-values.md): undo takes those
  // entries away, redo files the same nodes again.
  | { kind: 'fileTypedValues'; defId: string; blockIds: string[] }
  ```
- `packages/desktop/src/services/history/history-store.ts`:
  - in `primaryBlockIdForCommand`, `case 'fileTypedValues': return cmd.defId`;
  - in the replay switch, after `updatePropertyDefinition`:
    ```ts
    case 'fileTypedValues': {
      if (dir === 'undo') await svc.unfileValues(cmd.blockIds)
      else await svc.fileTypedValues(cmd.defId, cmd.blockIds)
      return
    }
    ```
- `packages/desktop/src/services/history/touched.ts`: `case 'fileTypedValues': blocks.add(c.defId); break`.
- `packages/desktop/src/hooks/usePropertyDefinitions.ts`, `setType`:
  ```ts
  const setType = useCallback(async (id: string, type: PrimitiveType): Promise<BlockWithPlacement | null> => {
    const prior = definitions?.find(d => d.id === id)?.type
    return historyStore.batch(`property-type-${id}`, async () => {
      await update(id, { type })
      const made = type === 'search-result' ? await localDataService.createSourceSearch(id) : null
      // A Free field turned Search result files the values typed in it, as
      // New "…" files the node it makes (docs/plans/search-result-files-typed-values.md).
      const filed = prior === 'free' && type === 'search-result' ? await localDataService.fileTypedValues(id) : null
      if (made !== null || (filed?.blockIds.length ?? 0) > 0) bump()
      return made
    }, id)
  }, [definitions, update, bump])
  ```
  Update the comment above `setType` to say the filing joins the same undo step.
- Check: `pnpm -C packages/desktop typecheck` is clean.

**Step 7. The history test.**
- In `packages/desktop/src/services/history/history-store.test.ts`, add a test.
- Run `{ kind: 'updatePropertyDefinition', id: 'def', before: { type: 'free' }, after: { type: 'search-result' } }` and `{ kind: 'fileTypedValues', defId: 'def', blockIds: ['v1', 'v2'] }` inside `historyStore.batch('property-type-def', …, 'def')`.
- `await historyStore.undo()`. The recorder's calls, filtered to `unfileValues` and `updatePropertyDefinition`, are `[['unfileValues', [['v1','v2']]], ['updatePropertyDefinition', ['def', { type: 'free' }]]]`, in that order.
- Clear the calls and `await historyStore.redo()`. The filtered calls are `[['updatePropertyDefinition', ['def', { type: 'search-result' }]], ['fileTypedValues', ['def', ['v1','v2']]]]`.
- Check: `pnpm test:guarded src/services/history/history-store.test.ts` passes.

**Step 8. The walk tests.**
- **a. Writer and change sets.**
  - In `packages/desktop/test-support/writer-workspace.ts`, import `fileTypedValues, unfileValues` from `'../electron/main/services/typed-values-filing.js'`.
  - Add to `SCENARIOS`, after the FD5 scenario:
  ```ts
  [
    'after a Free field turns Search result: its typed values filed, unfiled as an undo, filed again as a redo (2026-11-24)',
    (ctx, check) => {
      const plain = createBlock(ctx, 'A typed claim', null, null, 'a0').block.id
      const row = getBlockProperties(ctx, WRITE).find(p => p.propertyId === DIRECTOR)
      addPropertyValue(ctx, row ?? { id: 'w', blockId: WRITE, propertyId: DIRECTOR }, 'A typed claim', plain)
      check('a plain value typed in the Free field')
      updatePropertyDefinition(ctx, DIRECTOR, { type: 'search-result' })
      check('the field turned Search result')
      const { blockIds } = fileTypedValues(ctx, DIRECTOR)
      expect(blockIds).toHaveLength(2)
      check("its typed values filed: the film's words beside a mention, and the plain one")
      unfileValues(ctx, blockIds)
      check('unfiled, as an undo')
      fileTypedValues(ctx, DIRECTOR, blockIds)
      check('filed again, as a redo')
    },
  ],
  ```
  - If `expect` isn't imported in that file, assert with `if (blockIds.length !== 2) throw new Error(...)`.
  - Check: `pnpm test:guarded electron/main/org-sync/org-writer.test.ts electron/main/change-sets.test.ts` passes. It takes about 2.5 min (147 s measured today).
- **b. Kept index.** In `packages/desktop/electron/main/org-sync/kept-index.test.ts`, import `updatePropertyDefinition` from `'../services/blocks.js'` and `fileTypedValues, unfileValues` from `'../services/typed-values-filing.js'`. Add two cases:
  - *"after a Free field turns Search result and files its typed values, one with a row under it, one with words beside a mention (2026-11-24)"*, one session:
    1. `createPropertyDefinition(ctx, 'backs', 'free', true)`;
    2. a plain value on PROJECT with a row under it (`createBlock(ctx, 'a row under the claim', null, plain, 'a0')`);
    3. a value `about [[id:${PERSON}][Ana]] and more` on PROJECT;
    4. `updatePropertyDefinition(ctx, def, { type: 'search-result' })`;
    5. `fileTypedValues(ctx, def)`, expecting two ids.

    Then `expect(path).toBe('kept'); expectSame(kept, rebuilt)`.
  - *"after typed values are filed, and a later session unfiles them"*: two sessions on a plain value only. The first files it, and the second calls `unfileValues` with the id kept in a closure. A value with words beside a mention is left out of this case, because a rebuild gives an unplaced value written on its own line a fresh id.
  - Check: `pnpm test:guarded electron/main/org-sync/kept-index.test.ts` passes.
- **c. The twin.** In `packages/desktop/electron/main/services/write-line.test.ts`, import `addPropertyValue, createBlock, createPropertyDefinition, updatePropertyDefinition` from `'./blocks.js'` and the four step functions. Add under "a service as steps leaves what its call in one go leaves":
  1. `const base = project()`.
  2. Make `def = createPropertyDefinition(base.ctx, 'backs', 'free', true).id`.
  3. For `i` from 0 to 59, make `Claim ${i}` with no parent and add it as a value on `row(i)`. When `i % 10 === 9`, add the previous node again to `row(i)`: a shared node.
  4. `updatePropertyDefinition(base.ctx, def, { type: 'search-result' })`.
  5. `twins(base, ctx => fileTypedValues(ctx, def), ctx => fileTypedValuesSteps(ctx, def))`, then `expectSame(t, 50)`. Expect `t.answers[0].blockIds` to have length 54.
  6. Then the undo, as the `restoreBlocks` twin does: `unfileValues` on `t.one`, `unfileValuesSteps` through a `WriteLine` on `t.sliced`, and the tables equal.
  - Check: `pnpm test:guarded electron/main/services/write-line.test.ts` passes.

**Step 9. The e2e test.** In `packages/desktop/e2e/search-result.spec.ts`, add after the existing tests, reusing its helpers (`workspace`, `d`, `row`, `typeRow`, `openDefinition`, `libraryOf`, `launchDrawer`, `projectDef`):
```ts
const TYPED = 'tv000000-0000-4000-a000-000000000050'
/** `project` still Free, Launch holding a value typed in it: a node with no row of its own (FD5). */
const typedWorkspace = () =>
  workspace('text').replace(
    `*** Launch  :task:\n${d('tv000000-0000-4000-a000-000000000010')}`,
    `*** Launch  :task:\n${d('tv000000-0000-4000-a000-000000000010', `:project: [[id:${TYPED}][Mercury plan]]\n`)}`,
  )
async function openConnect(page: Page, from: string) {
  await row(page, from).click({ button: 'right' })
  await page.locator('.block-context-menu-item', { hasText: 'Connect…' }).click()
  await expect(page.locator('.picker-search')).toBeFocused()
}
const connectTitles = (page: Page) => page.locator('.picker-item .suggestion-row-title')
async function closeConnect(page: Page) {
  await page.keyboard.press('Escape')
  await page.locator('.side-pane').getByRole('button', { name: 'Close Connect' }).click()
}

test('a Free field turned Search result files the values typed in it, as New "…" would, in one undo step', async () => {
  const ws = await launchWith(typedWorkspace())
  const { page } = ws
  try {
    // Before: the value has no row, and Connect… from its row leaves it out.
    await gotoSection(page, 'Home')
    await openConnect(page, 'Launch')
    await expect(connectTitles(page).filter({ hasText: /^Mercury plan$/ })).toHaveCount(0)
    await closeConnect(page)
    expect(libraryOf(ws)).not.toContain('Mercury plan')

    await openDefinition(page)
    await typeRow(page).locator('.settings-row-value').first().click()
    await page.locator('.settings-popover').getByText('Search result', { exact: true }).click()
    // Filed in the Library under its own id; Launch's line still names it.
    await expect.poll(() => libraryOf(ws)).toMatch(new RegExp(`^\\*\\*\\* Mercury plan\\n:PROPERTIES:\\n:ID: ${TYPED}\\n`, 'm'))
    expect(launchDrawer(ws)).toContain(`:project: [[id:${TYPED}][Mercury plan]]`)

    // One undo step takes the type and the filing back; redo puts both again.
    await page.keyboard.press('Escape')
    await page.keyboard.press('Meta+z')
    await expect.poll(() => libraryOf(ws)).not.toContain('Mercury plan')
    await expect.poll(() => projectDef(ws)).not.toMatch(/:TYPE: search-result/)
    await page.keyboard.press('Meta+Shift+z')
    await expect.poll(() => libraryOf(ws)).toMatch(/^\*\*\* Mercury plan$/m)
    await expect.poll(() => projectDef(ws)).toMatch(/:TYPE: search-result\n/)

    // The Library lists it, and Connect… offers it with nothing typed.
    await gotoSection(page, 'Library')
    await expect(page.locator('.app-main .outline-item-row .block-editor-input', { hasText: /^Mercury plan$/ })).toBeVisible()
    await gotoSection(page, 'Home')
    await openConnect(page, 'Launch')
    await expect(connectTitles(page).filter({ hasText: /^Mercury plan$/ })).toHaveCount(1)
    await closeConnect(page)

    // Back to Free: the node stays in the Library.
    await openDefinition(page)
    await typeRow(page).locator('.settings-row-value').first().click()
    await page.locator('.settings-popover').getByText('Free', { exact: true }).click()
    await expect.poll(() => projectDef(ws)).not.toMatch(/:TYPE: search-result/)
    expect(libraryOf(ws)).toMatch(/^\*\*\* Mercury plan$/m)
  } finally {
    await ws.close()
  }
})
```
- If `Meta+z` doesn't reach history with the search panel open, click the definition's title row (`row(page, 'project')`) before pressing it. That is the one allowed adjustment.
- Check: the spec fails on the main checkout's build (the Library never gets the row) and passes on yours. Commands are in Verification, item 4.

**Step 10. The probe and the ledger.**
- In `packages/desktop/audit/large-write.spec.ts`, after the tag steps and before the final 35 s pause, add three steps:
```ts
// A Free field holding PROBE_VALUES typed values on one page, turned Search
// result: the values filed in the Library as a large write
// (docs/plans/search-result-files-typed-values.md).
const VALUES = Number(process.env['PROBE_VALUES'] ?? 1000)
const FIELD = 'probe typed values'
const definitionRow = s.page.locator('.outline-item-row', { has: s.page.locator('.block-editor-input', { hasText: new RegExp(`^${FIELD}$`) }) }).first()
const typeRow = s.page.locator('.settings-row').filter({ has: s.page.locator('.settings-row-label', { hasText: /^Type$/ }) }).first()
await step(`a Free field with ${VALUES} typed values turned Search result`, 'retype', async () => {
  await typeRow.locator('.settings-row-value').first().click()
  await s.page.locator('.settings-popover').getByText('Search result', { exact: true }).click()
}, async () => {
  await s.page.evaluate(async ({ name, n, holder }) => {
    const aleph = (window as unknown as { aleph: { invoke<T>(c: string, a?: Record<string, unknown>): Promise<T> } }).aleph
    const def = await aleph.invoke<{ id: string }>('create_property_definition', { name, propType: 'free', multi: true })
    const field = { id: crypto.randomUUID(), blockId: holder, propertyId: def.id }
    for (let i = 0; i < n; i++) {
      const made = await aleph.invoke<{ block: { id: string } }>('create_block', { content: `Typed value ${i + 1}`, blockType: null, parentId: null, position: 'a0' })
      await aleph.invoke('add_property_value', { field, value: `Typed value ${i + 1}`, refBlockId: made.block.id })
    }
  }, { name: FIELD, n: VALUES, holder: t.page.id })
  await gotoSection(s.page, 'Properties')
  await pause(s.page, 1000)
  await definitionRow.locator('.outline-item-bullet').first().click()
  await typeRow.waitFor({ timeout: 60_000 })
})
await step('undo the Search result', 'retype-undo', () => s.page.keyboard.press('Meta+z'), () => s.page.keyboard.press('Escape'))
await step('redo the Search result', 'retype-redo', () => s.page.keyboard.press('Meta+Shift+z'))
```
- Add `PROBE_VALUES` to the header comment's list of variables.
- Run it per Verification, item 5. Write the results into `docs/efficiency-audit.md` under E48: a dated paragraph and a table of the three gestures at 28k, 56k and 100k, with the longest hold, the write's slices, the longest slice and its commit.
- Check: each gesture's longest hold is 250 ms or less, and the log shows `a large write (change, 1000)`.

**Step 11. The documents.** Write in the register CLAUDE.md asks: plain, invented examples.
- `docs/spec.md`:
  - **§5.3**, after "A setting that doesn't apply to a type is kept and not enforced.", add: "A type change rewrites no value, with one exception: a Free field turned Search result files each value typed in it in the Library (§5.5, since 2026-11-24)."
  - **§5.5, Values are nodes**: change "Every value is a block with no placement of its own," to "A value typed in its field is a block with no placement of its own,".
  - **§5.5, Search result**, after "…nothing when the search asks for no tag.", add: "Turning a Free field into a Search result files each value typed in it the same way, as a plain node in the Library (since 2026-11-24, `docs/plans/search-result-files-typed-values.md`). The node keeps its id and its text: a value with words beside a mention becomes a node named by its whole text, the mention a link inside it, and a value with rows under it takes them along. A value shared by several blocks is filed once. A value whose node has a row elsewhere, a value whose whole text is one link, and a value only blocks in the Trash hold are left as they are. One undo step takes the type and every filing back. Turning the field back to Free leaves them in the Library. From 100 values on, the filing runs as a large write, its count in the status line."
  - **§7.2**, after the list, add: "A Free field turned Search result files each value typed in it that has no place (§5.5); the rule then keeps it, as it keeps a node `New "…"` made."
- `docs/engine.md`, "A large write of your own":
  - In the first parenthesis add "a Free field turned Search result filing its typed values" before "the undo and redo of each".
  - At the paragraph's end add: "The filing's call is `file_typed_values`, its undo `unfile_values` (`services/typed-values-filing.ts`)."
- `docs/plans/exact-clones.md`, decision 7: add the line "Refined 2026-11-24 for a Search result field (`search-result-files-typed-values.md`): turning a Free field into a Search result files each value typed in it, as `New "…"` files the node it makes."
- `docs/efficiency-audit.md`, E48: the paragraph from Step 10.
- Check: `git diff --stat` names these four docs and no others. Grep the diff for the words the user's rules ban, and for any name or text from the user's workspace.

**Step 12. Commit.**
- Run Verification, items 1 to 3 again.
- Make one commit on the worktree's branch, holding:
  - the code;
  - the tests;
  - the probe step;
  - the docs;
  - this plan file.
- Message: `fix(fields): a Free field turned Search result files its typed values in the Library`. The body says, in two or three sentences, what the user saw and what the change does, with invented examples only. End it with the attribution line your session gives.
- Don't push. Don't cherry-pick. The main session carries it over.
- Check: `git log -1 --stat` shows the files, and `git status` is clean.

**Step 13. The one-off script, dry run only.**
- Set it up from `packages/desktop` (in the worktree):
  ```
  mkdir -p $SCRATCH/file-typed-values
  ln -sfn "$PWD/node_modules" $SCRATCH/file-typed-values/node_modules
  ```
- Write `$SCRATCH/file-typed-values/run.mts`. It needs the `.mts` extension, or tsx reads it as CommonJS. It does the following, in order, mirroring `scripts/backlog.ts`'s `apply`:
  1. **Arguments.**
     - `--workspace <folder>`, required.
     - `--field <name>`, repeatable, or `--every-search-result-field`.
     - `--write`; without it, the run is a dry run.
     - `R = process.cwd()`, which must end in `packages/desktop`.
     - Bare imports: `joinFolder` and `namedByLayout` from `@aleph/org`, which resolve through the link above.
     - Repo modules by `await import(join(R, '<path>.js'))`:
       - `electron/main/db/index.js` (`openDatabase`);
       - `electron/main/workspace-folder.js` (`listOrgFiles`, `readOrgTexts`, `writeOrgFiles`);
       - `electron/main/workspace-settings.js` (`homeTimeZone`);
       - `electron/main/org-sync/load-files.js` (`loadFiles`);
       - `electron/main/org-sync/sync.js` (`renderFolder`);
       - `electron/main/org-sync/trash-render.js` (`renderTrash`);
       - `electron/main/org-file-state.js` (`readIndexZone`);
       - `electron/main/workspace-trash.js` (`TRASH_FILE`);
       - `electron/main/services/typed-values-filing.js`.
  2. **Read** the files as `backlog.ts`'s `readFiles` does: the org files named by the layout, `.aleph/<TRASH_FILE>`, and the home zone.
  3. **Canonical check.** Load into a throwaway index (`mkdtempSync(join(tmpdir(), 'aleph-typed-'))`, removed in `finally`). Render, and compare with the files. Stop with "the files are not as Aleph writes them" when they differ. Measured today: 0 files differ.
  4. **Find the definitions.** Look up each named definition by its name among the non-trashed definitions. It must be exactly one, of type `search-result`; otherwise stop. With `--every-search-result-field`, take every non-trashed `search-result` definition.
  5. **File.** In one transaction, call `fileTypedValues(ctx, defId)` for each. Print, per field, its name, the count, and each node's id with its first 60 characters. This goes to the terminal only.
  6. **Round trip.** Render the result, load it into a second throwaway index, and render again. The texts must be equal, and every filed id must be under the Library. Stop otherwise.
  7. **Report.** Print the changed file paths. Without `--write`, print "dry run: nothing written" and stop.
  8. **Write.** With `--write`:
     - Read the files again, and stop if any changed meanwhile.
     - Copy each file about to change to `$SCRATCH/file-typed-values/backup/<path>`.
     - Write the trash file first if it changed.
     - Then `writeOrgFiles(folder, staging, changes)`, with a `mkdtempSync` staging folder removed after.
- Dry-run commands, from `packages/desktop`:
  - `node_modules/.bin/tsx $SCRATCH/file-typed-values/run.mts --workspace "$HOME/Library/Mobile Documents/com~apple~CloudDocs/evalspace" --field <the reported field's name, from the backlog item's filing note>`
  - The same with `--every-search-result-field`, to give the main session the counts for open question 1.
- Check: the first run files exactly 1 value, in one changed Library month file, plus the holder's file only if its line changes. The second run reports 57 values across 6 fields (1, 1, 1, 48, 4 and 1, measured read-only on 2026-11-24).
- Report both outputs, ids and counts, to the main session. Keep the texts out of any file in the repo. Leave the script in the scratchpad.

## 4. Verification

The tests written with the change (Steps 4, 7, 8 and 9):

| File | What it holds |
|---|---|
| `electron/main/services/typed-values-filing.test.ts` (new) | the rule, Connect…'s list, words beside a mention, sharing, rows under a value, what is left alone, the refusal, undo and redo, the round trip; fails before the fix |
| `src/services/history/history-store.test.ts` | one undo step: the order of the calls in both directions |
| `test-support/writer-workspace.ts` (run by `org-writer.test.ts` and `change-sets.test.ts`) | every file after each save equals a full render; every change set equals what a window shows |
| `electron/main/org-sync/kept-index.test.ts` | the kept index equals a rebuild after filing, and after a later unfiling |
| `electron/main/services/write-line.test.ts` | the steps equal the call in one go, both directions |
| `e2e/search-result.spec.ts` | what you see: the Library row, Connect…, one undo step, back to Free |

Commands, run the project's way (`docs/testing.md`), from `packages/desktop` in the worktree:

1. `pnpm -C ../shared typecheck` and `pnpm typecheck`. Expect both clean, about 10 s; clean on main today.
2. `pnpm test:guarded electron/main/services/typed-values-filing.test.ts electron/main/services/activity-channels.test.ts src/services/history/history-store.test.ts electron/main/services/write-line.test.ts electron/main/org-sync/kept-index.test.ts electron/main/services/library-filing.test.ts electron/main/services/value-removal.test.ts electron/main/services/value-rebind.test.ts electron/main/services/value-children.test.ts`
   - Expect every test to pass, in about 15 s.
   - Today, the five of these files that exist and that this item touches pass: 150 tests in 7 s.
3. `pnpm test:guarded electron/main/org-sync/org-writer.test.ts electron/main/change-sets.test.ts`. Expect all to pass, about 2.5 min. Today: 86 tests, 147 s.
4. **E2E**, against a scratch build. About 1 min to build and about 1 min for the specs.
   ```
   export npm_config_user_agent="pnpm/9.0.0 npm/? node/$(node -v) darwin arm64"
   node_modules/.bin/electron-vite build && \
   node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=$SCRATCH/release
   ls -l $SCRATCH/release/mac-arm64/Aleph.app/Contents/Resources/app.asar
   env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph \
     node_modules/.bin/playwright test e2e/search-result.spec.ts e2e/large-write.spec.ts --workers=1
   ```
   - The `app.asar` should be about 116 MB for a whole build. If it is about 38 MB, the dependencies weren't packed: fix that and rebuild.
   - Expect every test in both files to pass.
   - To show the new test fails before the fix, run it once against a scratch build of the main checkout. Build into `$SCRATCH/release-main`, or use a `git worktree add $SCRATCH/wt-main main`, removed after. The new test should fail on the Library poll.
   - Stop a test's app by its pid, never by bundle id.
5. **The probe**, per `docs/plans/ea15-the-budgets.md`'s recipe:
   - Copy the live folder: `rsync -a --exclude .aleph/history --exclude devices --exclude document --exclude snapshot.json "<live folder>/" $SCRATCH/evalspace-copy/`.
   - Grow: `pnpm grow-workspace --from $SCRATCH/evalspace-copy --blocks 25000 --out $SCRATCH/ws28k`, and the same with `50000` (ws56k) and `100000` (ws100k).
   - Set the scratch build's model aside: `mv $SCRATCH/release/mac-arm64/Aleph.app/Contents/Resources/models $SCRATCH/models-aside`.
   - Then, for each size: `env -u ELECTRON_RUN_AS_NODE AUDIT_INDEX_MINUTES=0 PROBE_ONLY=retype,retype-undo,retype-redo AUDIT_SPEC=large-write.spec.ts AUDIT_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph AUDIT_WORKSPACE=$SCRATCH/ws28k AUDIT_LABEL=retype-28k TMPDIR=$SCRATCH/tmp pnpm efficiency`.
   - Expect, at every size:
     - each of the three gestures with a longest hold of 250 ms or less;
     - the write logged as `(change, 1000)` in slices of about 40 ms;
     - `apart: 0`.
   - Estimate about 5, 6 and 10 minutes. The probe copies the workspace and never writes the live folder.
   - Remove `$SCRATCH/evalspace-copy` and the grown folders after.
6. **The full unit suite isn't run.** It runs once a stage, after asking, and this is a backlog item.

## 5. Risks and stop conditions

Stop and report in each of these cases. Don't work around any of them.
- `org-writer.test.ts` or `change-sets.test.ts` fails on the new scenario. The writer already reaches the holders of a value whose places changed, so a failure means something this plan didn't foresee. Report the failing file and label, and don't change `org-writer.ts` or `file-scope.ts`.
- `kept-index.test.ts` shows a difference other than an id of a value written on its own line.
- Test 1's "before" assertion fails because Connect…'s list already offers the value. The other agent may have changed `recentBlocks`. Remove that one assertion, keep the rest, and say so.
- Typecheck errors in a file the other agent is editing. Leave them alone and report.
- A probe gesture holds the main process past 250 ms. Record the numbers in the report, write E48's paragraph as a finding with no fix, and stop before committing.
- The dry run's canonical check fails. The main session lets your Aleph save, then the dry run runs again.
- The dry run files a count other than 1 for the reported field.
- Any step would write the live workspace folder. Only the main session's `--write`, after your word, does that.
- A cherry-pick conflict in `docs/spec.md` with the other agent's @ menu edit. The main session keeps both edits.
- **A behaviour change you haven't heard (open question 2).** A filed node whose value is later removed, or replaced by a pick, stays in the Library as an orphan. Today a removed typed value that holds anything goes to the Trash. Nodes made by `New "…"` already behave this way. The executor builds it as planned and reports it.

## 6. Open questions

**1. The other Search result fields' values with no row.**
- **What's being decided.** Whether the one-off script files only the value you reported, or also 56 more values found in five other Search result fields of your workspace.
- **What you see today.** Those values show in their fields, and Cmd+F finds them. Connect…'s list with nothing typed and the Library miss them, as with the claim you reported. Nobody knows when they were typed: before a type change, or picked from another field's suggestions.
- **The counts.**
  - One field holds 48 such values, another 4, three others 1 each, and the reported field 1.
  - The searches of four of the five fields ask for a tag. In those fields, `New "…"` makes a tagged node (`New #project "Mercury"`).

| Option | Gains | Costs |
|---|---|---|
| a. The reported field alone (the plan's default) | 1 Library row; nothing else changes | the 56 others keep missing Connect… and the Library |
| b. Also the other field whose search asks for no tag | 2 rows; both match what `New "…"` makes there | 54 left |
| c. All six fields, plain | 57 rows; Connect… finds every one | 54 nodes land untagged in fields whose search asks for a tag, so the field's own list still won't show them |

  Work is the same for all three: one argument to the script. A tagged filing, the way `New #tag "…"` makes nodes, would be a backlog item of its own.
- **Recommendation: b.** It files every value whose field's `New "…"` would make a plain node. The other 54 wait for a decision on the tag.

**2. A filed value removed later.**
- **What's being decided.** What happens to a filed node when its value is removed from the field, or a pick replaces it.
- **Today**, for a typed value with no row: it goes to the Trash if it holds anything, and Restore brings it back.
- **After this change**, the node has a Library row. So it stays in the Library, marked as an orphan, where you can delete it. This is how nodes `New "…"` made behave already.
- **Scenario.** You pick another claim in a fact's field. The old claim, filed by the switch, stays in the Library list with the orphan mark.

| Option | Gains | Costs |
|---|---|---|
| Keep it (the plan) | one behaviour for every value node filed in the Library; no work | orphans can pile up in the Library until you delete them |
| Send such a node to the Trash | the Library stays tidy | changes `New "…"` nodes too; a small change in `services/value-removal.ts` plus tests in `value-removal.test.ts`; risk of sending a node you meant to keep to the Trash (Restore brings it back) |

- **Recommendation: keep it.** One rule for every value node with a Library row is easier to predict.

