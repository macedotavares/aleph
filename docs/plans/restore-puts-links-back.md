# Restore puts back the links (backlog 01a1e1d4-e53c)

Planned 2026-11-21 by the autopilot's planner (opus, high), from your answer of 2026-11-20. It waits for your go-ahead before any code: it changes the trash file's format and raises LOAD_VERSION.

Backlog item 01a1e1d4-e53c (Outliner, bug, App: Desktop). Paths in the steps are relative to the repo root, /Users/migueltavares/Documents/claude/aleph. Absolute links to the main files are at the end.

## 1. Goal and non-goals

**Goal.** Delete everywhere (`dissolveLibraryNode(ctx, id, true)`) does two things to text:
- every mention of the node becomes its plain label;
- every field value naming the node is pointed at a new plain node that holds its name.

From now on the delete also writes down what it changed, on the node's own trash row. That record:
- is stored in the index as a new column, `trash.unlinked`;
- is written in `.aleph/trash.org` as two new drawer keys on the entry;
- reaches the other devices through the document, because the `trash` table is already one of the document's settings tables;
- goes away when the entry is restored, deleted for good or emptied.

Restore from the Trash view reads the record and does four things:
- points back each mention row that still reads exactly what the delete left;
- points back each value that still names its plain node, where that plain node is unchanged;
- leaves everything else as text;
- shows a toast with the counts.

Undo of the Restore puts the text back, the node back in the Trash, and the record back on its trash row. Redo restores and relinks again.

**Non-goals.**
- Keep plain copies writes no record. Its Restore stays as it is today.
- Undo of Delete everywhere is unchanged. It still uses the receipt.
- The phone gets no code change. It reads the rows' new text from the snapshot.
- The delete dialog's copy is unchanged.
- Restores from other paths (an undo of a trash, take-away's bring-back, P4's outline edit) ignore the record. They keep calling `restoreBlock` and `bringBack`.

## 2. Decisions already made

1. **Where the record lives in the index:** a nullable TEXT column `trash.unlinked` (migration v43) holding JSON, set only on the entry's row (`root_id IS NULL`).
   - Reason: the document's `trash` settings table, both trash triggers (`whenChanged`), restore's `DELETE FROM trash` and `deleteForGood` all handle a new column with no new code.
2. **Where it lives in the file:** on the entry's heading in `.aleph/trash.org`, after the `:TRASHED_FROM:` lines.
   - `:TRASHED_MENTION: [[id:<row>]] <the row's text before the delete>`, with `:TRASHED_MENTION+:` for the second and later.
   - `:TRASHED_VALUE: [[id:<holder>]] [[id:<plain node>]]`, with `:TRASHED_VALUE+:` likewise.
   - The links carry no label. Reason: a labelled link would make the trash file render again whenever one of those rows changes. The row's text is already there to read in Emacs.
3. **What the record holds:**
   - `{ mentions: [{ blockId, before }], values: [{ holderId, plainId }] }`.
   - The JSON is built in that key order by one helper (`unlinkedColumn`). It is NULL when both lists are empty.
   - Reason: measured at HEAD, a plain value node is written as `:book: [[id:<plain>][Alpha]]`, so its id survives a save and load, a rebuild and another device. The field isn't needed to find it.
4. **Mention rule:** a recorded row counts as unchanged when all of these hold:
   - it is live;
   - `content === unlink(before, nodeId)` exactly, using `unlink` exported from `library-dissolve.ts`.
   - Then its content is set to `before`. Otherwise the row is left alone and counted as changed. Reason: this is your answer of 2026-11-20. An exact match can't damage a note.
5. **Value rule:** a recorded value counts as unchanged when all of these hold:
   - the holder is live;
   - a value on the holder still names `plainId`;
   - the plain node is live and its content equals `stripOrgLinks(node.content)`;
   - it has no rows under it, no place, no tags and no fields.
   - Then every such value on that holder is repointed to the node. Otherwise it is counted as changed.
   - After repointing, the plain node goes to the Trash only when nothing else names it: no value, no link, no place.
   - Reason: Claude's note of 2026-11-20 ("still holds the name with nothing added under it"). A plain node someone picked elsewhere keeps living there.
6. **Writes are raw SQL inside one transaction,** as `undissolveLibraryNode` does: `content`, `ref_block_id`, `updated_at = now`. Reason: this mirrors the delete's own undo. The v40 label triggers and the block-link and search triggers fire on their own.
7. **A new service and new channels:** `services/trash-relink.ts` (`restoreFromTrash`, `unrestoreFromTrash`) behind new IPC channels `restore_from_trash` and `unrestore_from_trash`. `restoreBlock` and `bringBack` are unchanged. Reason: only the Trash view's Restore and its redo relink, and every other restore path keeps its behaviour.
8. **Undo:** the history command `restoreFromTrash` gains an optional `relinked`. When it is present, undo calls `unrestoreFromTrash` and redo calls `restoreFromTrash` again, keeping the fresh receipt. When it is absent, the code paths stay as they are. Reason: this follows the redo pattern of `dissolveLibraryNode` and `hideBlockField`.
9. **Toast:** shown only when the entry carried a record. The counts treat mentions and values together as "links". There is no toast on undo or redo. Reason: your own example counted links. The toast exists to say what changed elsewhere (D103).
10. **LOAD_VERSION goes from 26 to 27,** and the corpus's trash file gains the new keys. Reason: a load now builds something new from a given file. The corpus rule asks for this.
11. **The shared writer walk gains two ops,** and `SCENARIOS` gains one case. Reason: docs/testing.md says a write path joins the walk tests.
12. **CLAUDE.md is not edited.** The line it needs is under Open questions. Reason: CLAUDE.md changes need your approval.

## 3. Ordered steps

**Step 0, before starting.**
- If another agent is building, work in a worktree, following docs/testing.md "Working in a worktree": start from main, then run `bash packages/desktop/scripts/worktree-deps.sh`.
- Check `vm_stat` before each walk run.
- Read `docs/voice-and-words.md` before step 9.

**Step 1. Write the plan file.** *Done 2026-11-21: this file, saved by the session from the planner's report.*
- File: `docs/plans/restore-puts-links-back.md`.
- Content: this plan's sections 1, 2, 4 and 5, in the project's register, with an empty "As built" section at the end.
- Check: the file exists and has the decisions above.

**Step 2. Shared types first.**
- File: `packages/shared/src/types/block.ts`. Add, next to `DissolvedLibraryNode`:
  ```ts
  export interface TrashUnlinked {
    mentions: Array<{ blockId: string; before: string }>
    values: Array<{ holderId: string; plainId: string }>
  }
  export interface RelinkedFromTrash {
    blockId: string
    record: TrashUnlinked
    mentions: Array<{ blockId: string; linked: string; plain: string }>
    values: Array<{ valueId: string; holderId: string; plainId: string }>
    back: number
    total: number
  }
  export interface RestoredFromTrash { joinedInto: string | null; relinked: RelinkedFromTrash | null }
  ```
  `total` is `record.mentions.length + record.values.length`. `back` is the number of mentions put back plus the number of values put back.
- Check: `cd packages/shared && pnpm typecheck` is clean.

**Step 3. The failing test first.**
- Create `packages/desktop/electron/main/services/trash-relink.test.ts`.
  - Build its workspace the way `library-filing.test.ts` does (`withCtx`).
  - Source: Home holding Alpha (an untagged node, which the Library files), a row Holder with `:book: [[id:ALPHA][Alpha]]` in its drawer, and the Library.
  - In the test: create two mention rows on Home, `see [[id:ALPHA][Alpha]] here` and `ask [[id:ALPHA][Alpha]] later`, then `dissolveLibraryNode(ctx, ALPHA, true)`.
  - Test 1: "puts back every mention and value a Delete everywhere left, when none changed since".
    - Call `restoreFromTrash(ctx, ALPHA)`.
    - Expect both mentions back to their linked text.
    - Expect Holder's value to name ALPHA.
    - Expect `relinked.back === 3` and `relinked.total === 3`.
    - Expect the plain node in the trash.
    - Expect `withoutPropertyDrawers(serializeWorkspace(db))` to equal what it was before the delete.
- Create `services/trash-relink.ts` with a skeleton `restoreFromTrash(ctx, blockId): RestoredFromTrash` that returns `{ ...bringBack(ctx, blockId), relinked: null }`.
- Check: `pnpm test:guarded electron/main/services/trash-relink.test.ts` fails on the mention assertion: the text stays `see Alpha here`. That is the bug, measured at HEAD (below).

**Step 4. The format in `@aleph/org`.** Files: `packages/org/src/types.ts`, `parse.ts`, `fragment.ts`, `trash.ts`, `trash.test.ts`.
- **types.ts:**
  - `OrgBlock` gains `trashedMentions: string[]` and `trashedValues: string[]`, documented like `trashedFrom`.
  - `RESERVED_KEYS` gains `'TRASHED_MENTION'` and `'TRASHED_VALUE'`.
- **parse.ts and fragment.ts:**
  - Default both new fields to `[]` and copy them where `trashedFrom` is copied.
  - In the drawer chain, next to `:TRASHED_FROM:`, match `:TRASHED_MENTION:` or `:TRASHED_MENTION+:`, and likewise `_VALUE`.
  - Push the text after the key's closing colon with only its first character dropped when that character is a space. **Do not trim**: a row's text may end in spaces, and LOAD_VERSION 12 keeps them.
- **trash.ts:**
  - `formatTrashUnlinked(u: TrashUnlinked): string[]` returns the drawer lines, mentions first, `+` on the second and later of each key.
  - `parseTrashUnlinked(mentions: string[], values: string[]): TrashUnlinked | null`.
    - A mention line matches `/^\[\[id:([^\]\s]+)\]\] (.*)$/u`. The text after `]] ` is taken whole.
    - A value line matches `/^\[\[id:([^\]\s]+)\]\] \[\[id:([^\]\s]+)\]\]\s*$/u`.
    - Lines that don't match are skipped. The function returns null when nothing is left.
  - `unlinkedColumn(u: TrashUnlinked | null): string | null` returns `JSON.stringify({ mentions: [...{blockId, before}], values: [...{holderId, plainId}] })`, or null when both lists are empty.
  - `readUnlinked(column: string | null): TrashUnlinked | null` is a `JSON.parse` inside a try. A malformed value reads as null.
  - `GraftedTrash` gains `unlinked: Map<string, TrashUnlinked>`. It is filled where `trashed` is filled (the loop that sets `trashed.set(b.id, b.trashedAt)`), so an entry the org file holds again drops its record with it.
  - Export the new functions from the package index.
- **trash.test.ts:**
  - Format then parse gives back the same lines, for: a text ending in two spaces, a text holding `]]` and `:END:`, and two of each key.
  - `graftTrash` returns the record for an entry and for a block trashed inside one.
  - An entry the org file holds again carries no record.
  - The org file's own drawer with these keys is ignored.
- Check: `cd packages/org && node_modules/.bin/vitest run src/trash.test.ts` passes. `pnpm typecheck` in packages/org is clean.

**Step 5. Migration.**
- Add `packages/desktop/electron/main/db/migrations/v43.ts`: `ALTER TABLE trash ADD COLUMN unlinked TEXT`, with a header comment naming this plan.
- Append `v43` to `MIGRATIONS` in `db/migrations/index.ts`. Never edit `schema.ts`.
- Check: `trash-relink.test.ts` still runs (`openDatabase` migrates), still red.

**Step 6. The delete writes the record.**
- File: `services/library-dissolve.ts`.
  - Export `unlink`.
  - Change the values query to `SELECT v.id AS id, bp.block_id AS holder FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE v.ref_block_id = ?`.
  - After the stand-ins' `trashBlock` calls and before `requestOrgSync`, when `everywhere` is set: build `{ mentions: receipt.mentions, values: [{ holderId, plainId }] }`. If `unlinkedColumn` gives non-null, run `UPDATE trash SET unlinked = ? WHERE block_id = ? AND root_id IS NULL`.
  - The receipt type and undo are unchanged. Undo's `restoreBlock` deletes the row, and the record with it.
- File: `services/library-filing.test.ts`. Add two tests:
  - "Delete everywhere keeps what it changed on the node's trash row; Keep plain copies keeps nothing".
  - "undo of Delete everywhere leaves no record".
- Check: `pnpm test:guarded electron/main/services/library-filing.test.ts` passes.

**Step 7. File, load, reload and the kept-index snapshot.**
- **`org-sync/trash-render.ts`:**
  - Read `unlinked` in the `trashedAt` query.
  - After the `:TRASHED_FROM:` marks of a node with a record, push `formatTrashUnlinked(readUnlinked(col))`. Add nothing to `reads`.
- **`org-sync/load.ts`** (around line 180): the seed becomes `INSERT INTO trash (block_id, trashed_at, unlinked) VALUES (?, ?, ?)` with `unlinkedColumn(grafted.unlinked.get(id) ?? null)`.
- **`org-sync/reload.ts`:**
  - The read struct (around line 155, set around 208) gains `unlinked` from the graft.
  - `trashChanged` (line 407) is also true when any id's record reads differently.
  - The seed (lines 430–431) becomes `INSERT OR REPLACE INTO trash (block_id, trashed_at, unlinked) VALUES (?, ?, ?)`. It runs for each id whose time **or** record differs.
- **`org-sync/test-support.ts`** (line 151): the trash snapshot selects `unlinked` too and appends it to each line, so `kept-index.test.ts` compares it.
- **`org-sync/trash-render.test.ts`:** add "an entry deleted everywhere writes what the delete changed after its places, loads back to the same record, and renders the same text".
- **`org-sync/kept-index.test.ts`:** add "after a node deleted everywhere, opened twice: its record kept, and a rebuild reads the same from the trash file". Use `session(...)`, `expectSame`, and expect `kept.trashFile` to contain `:TRASHED_MENTION:`.
- Check: `pnpm test:guarded electron/main/org-sync/trash-render.test.ts electron/main/org-sync/kept-index.test.ts electron/main/services/trash-view.test.ts` passes.

**Step 8. Restore and its undo.** File: `services/trash-relink.ts`.
- **`restoreFromTrash(ctx, blockId)`:**
  - Read `unlinked` from the entry's trash row, and the node's content, before anything else.
  - Then, in one `db.transaction`:
    - Call `bringBack(ctx, blockId)`.
    - If `joinedInto !== null` or there is no record, return `relinked: null`.
    - Otherwise apply the rules in decisions 4 and 5. Live means "not in `trash`". Prepare every statement through `statement()`.
    - Call `reconcileLibraryFiling(ctx, blockId)` and `ctx.requestOrgSync()`.
  - Return the receipt, with each mention's `linked` (= before) and `plain` (= its text at restore).
- **`unrestoreFromTrash(ctx, r)`:** in one transaction:
  - For each mention, set `content = plain`.
  - For each value, set `ref_block_id = plainId`, then `DELETE FROM trash WHERE block_id = plainId AND root_id IS NULL`.
  - Call `trashBlock(ctx, r.blockId)`.
  - Run `UPDATE trash SET unlinked = unlinkedColumn(r.record) WHERE block_id = ? AND root_id IS NULL`.
  - Call `requestOrgSync`.
- Complete `trash-relink.test.ts` with these tests:
  - Test 1 (from step 3).
  - A mention edited since stays and is counted.
  - A mention row trashed since stays and is counted.
  - A row typed after the delete with the same plain text is untouched.
  - A value whose plain node was renamed, or given a row, stays and is counted.
  - A plain node another value names keeps living after its value points back.
  - After a save and a load into a fresh index (`renderWorkspace` plus `renderTrash`, then `loadWorkspace(fresh, text, { trash })`), the same three come back.
  - Undo brings the plain text, the node back in the Trash and the record back; a second Restore relinks again.
  - A trashed node with no record restores as `restoreBlock` does, with `relinked: null`.
  - Two nodes deleted everywhere from one row: restoring the later one first relinks the row for both, and restoring the earlier one first counts the row as changed. This pins Claude's call 2.
- Check: `pnpm test:guarded electron/main/services/trash-relink.test.ts` passes.

**Step 9. The channels and the renderer.**
- **`ipc/registry.ts`:**
  - `restore_from_trash: (c, x) => trashRelink.restoreFromTrash(c, a(x, 'blockId'))`.
  - `unrestore_from_trash: (c, x) => trashRelink.unrestoreFromTrash(c, a(x, 'relinked'))`.
- **`services/activity-channels.ts`:** `restore_from_trash: on('blockId')` and `unrestore_from_trash: RECEIPT`.
- **`src/lib/ipc.ts`:** `restoreFromTrash(blockId): Promise<RestoredFromTrash>` and `unrestoreFromTrash(relinked): Promise<void>`.
- **`src/services/local-data-service.ts`:**
  - The interface's `restoreFromTrash` returns `Promise<RestoredFromTrash>` and calls `ipc.restoreFromTrash`.
  - Add `unrestoreFromTrash`.
- **`src/services/history/recorded-data-service.ts`, `restoreFromTrash`:**
  - Call `flushTextEdit()`.
  - Await `raw.restoreFromTrash`.
  - When `relinked` is non-null, call `mirrorBlockTexts(relinked.mentions.map(m => ({ id: m.blockId, content: m.linked })), rebaseTextEdit)`.
  - When `joinedInto` is null, run `historyStore.run({ kind: 'restoreFromTrash', blockId, ...(relinked ? { relinked } : {}) }, blockId)`.
  - Return the result.
- **`history/types.ts`:** add `relinked?: RelinkedFromTrash` to the command.
- **`history/history-store.ts`, case `restoreFromTrash`:**
  - Undo: with `relinked`, call `svc.unrestoreFromTrash(cmd.relinked)` and mirror the `plain` texts (`(id, c) => historyStore.rebaseText(id, c)`, as `restoreVersion` does). Without it, call `trashBlock` as today.
  - Redo: with `relinked`, run `const r = await svc.restoreFromTrash(cmd.blockId); cmd.relinked = r.relinked ?? undefined`, then mirror the `linked` texts. Without it, call `restoreBlock` as today.
- **`history/touched.ts`:** for `restoreFromTrash`, also add `relinked.mentions[].blockId` and `relinked.values[].holderId`.
- **Toast text:** new file `src/lib/relinked-toast.ts` with `relinkedText({ back, total }): string` (strings in section 5), and `src/lib/relinked-toast.test.ts` covering the four forms and `1,200`.
- **`src/components/TrashView.tsx`, `restore`:**
  - `const restored = await localDataService.restoreFromTrash(id);`
  - `if (restored.relinked !== null) showToast(relinkedText(restored.relinked));`
  - then `bump()`.
  - Import `showToast` from `../lib/toast.js`.
- Check:
  - `pnpm test:guarded electron/main/services/activity-channels.test.ts src/lib/relinked-toast.test.ts src/services/history/history-store.test.ts` passes.
  - `cd packages/desktop && pnpm typecheck` is clean.

**Step 10. The walk tests.** File: `packages/desktop/test-support/writer-workspace.ts`.
- Add a `SCENARIOS` case: "after a node deleted everywhere, a mention edited, its Restore from the Trash, undone and done again".
  - Create two mention rows of SHARED under HOME, and run `addPropertyValue(ctx, { id: fieldRowId(WRITE, DIRECTOR), blockId: WRITE, propertyId: DIRECTOR }, 'A shared node', SHARED)`. Call `check`.
  - `dissolveLibraryNode(ctx, SHARED, true)`, then `check`.
  - `updateBlock` on one mention row, then `check`.
  - `const r = restoreFromTrash(ctx, SHARED)`, then `check`.
  - `unrestoreFromTrash(ctx, r.relinked!)`, then `check`.
  - `restoreFromTrash` again, then `check`.
- Append two ops at the **end** of `ops`:
  - Dissolve everywhere a pick of the live top-level Library rows (`SELECT block_id FROM placements WHERE parent_id = LIBRARY AND block_id NOT IN (SELECT block_id FROM trash) ORDER BY rowid`), when there are any.
  - `() => restoreFromTrash(ctx, pick(trashed()))`.
  - Throws are already caught by the walks.
- Check: guarded run of `electron/main/org-sync/org-writer.test.ts electron/main/change-sets.test.ts electron/main/document/document.test.ts electron/main/document/devices.test.ts electron/main/org-sync/reload.test.ts electron/main/org-sync/kept-index.test.ts`, then `electron/main/semantic/indexer.test.ts electron/main/semantic/vector-store.test.ts electron/main/semantic/kernel.test.ts electron/main/services/search-kept.test.ts electron/main/services/places.test.ts`. All pass.

**Step 11. LOAD_VERSION and the corpus.**
- `org-sync/corpus/trash.org`, on the entry "Gone with its child" (ff763c95…), after its `:TRASHED_FROM:` line, add:
  ```
  :TRASHED_MENTION: [[id:e96a57e8-2ac0-4cbf-a27a-9c37456eb0a6]] new Ana and [[id:ff763c95-ab3f-4ea5-bca6-9606d9f33e6d][Gone with its child]]
  :TRASHED_VALUE: [[id:44444444-0000-4000-a000-000000000001]] [[id:fc000000-0000-4000-a000-000000000001]]
  ```
- `org-sync/load-version.ts`: `LOAD_VERSION = 27`.
- `load-version.test.ts`:
  - Add a comment: "Version 27 reads a trash entry's `:TRASHED_MENTION:` and `:TRASHED_VALUE:`, what a Delete everywhere changed, which a load before it read as fields of the entry (docs/plans/restore-puts-links-back.md)."
  - Set `RECORDED` to version 27 and the digest the test prints.
- Check: `pnpm test:guarded electron/main/org-sync/load-version.test.ts electron/main/org-sync/kept-index.test.ts` passes.

**Step 12. E2E.** File: `packages/desktop/e2e/home-and-library.spec.ts`.
- Source `USED`: SHELF with these rows inserted before `*** Ideas`:
  - `*** Read [[id:DUNE][Dune]] next` (drawer `ab…021`);
  - `*** Lend [[id:DUNE][Dune]] to Ana` (drawer `ab…022`);
  - `*** A shelf` with a drawer holding `:book: [[id:DUNE][Dune]]` (`ab…023`).
- Test A, "Restore puts back the links Delete everywhere left, leaves a row changed since, says how many, and one undo takes them out again":
  1. Library, right-click Dune, Delete block, Delete everywhere.
  2. Poll until the org text doesn't contain DUNE.
  3. Check `.aleph/trash.org` contains `:TRASHED_MENTION:`.
  4. Click "Lend Dune to Ana", press End, type " soon", and poll until the org text shows it.
  5. Trash, Restore.
  6. `.toast` shows `2 of 3 links put back. 1 changed since and stays as text.`
  7. `workspaceText` contains `Read [[id:DUNE][Dune]] next`, `Lend Dune to Ana soon` and `:book: [[id:DUNE][Dune]]`.
  8. Meta+z, then poll: the org text has `Read Dune next` and no DUNE.
- Test B, "with the app's data gone, Restore still puts back every link from the trash file": Delete everywhere, `ws.reopen()`, Trash, Restore. The toast shows `3 links put back` and both links and the value are back.
- Check: at HEAD, Test A fails at step 6. It passes after the change.

**Step 13. Docs, in the same commit.**
- `docs/spec.md` §8.3, after "Both ways, … and the node is trashed.", add: "Delete everywhere keeps what it changed with the node's entry in the Trash. Restore, days later or on another computer, points each mention and each value back where it still reads what the delete left, leaves the ones changed since as text, and says how many in a toast. Undoing the Restore undoes them too."
- `docs/spec.md`, the Trash section's file paragraph: name `:TRASHED_MENTION:` and `:TRASHED_VALUE:`. The Restore bullet gets the same sentence.
- `docs/copy-audit.md`: row #398 (section 5).
- The plan file's "As built".
- Check: grep the spec for `TRASHED_MENTION`.

**Step 14. Commit** locally as one commit: `fix(trash): Restore puts back the links and values a Delete everywhere left, where nothing changed since`. Include the attribution lines. Never push. The main session ticks the backlog.

## 4. States and motion the user sees

- **The entry carried no record** (an ordinary delete, Keep plain copies, a Delete everywhere that changed nothing): Restore behaves as today. No toast.
- **Everything came back, some back, none back:** the existing toast (D103), one line, bottom centre, with no actions. Its motion:
  - it rises 8 px and fades in over `base`;
  - it holds for 3 s (`TOAST_HOLD_MS`);
  - it fades out over `slow`;
  - under reduced motion it fades with no rise;
  - a second Restore during the hold replaces the text in place and holds again.
- **Relinked rows on other pages:** their text changes in place with no motion, as an undo's text change does. The entry leaves the Trash list as it does today.
- **Undo and redo:** the D44 mark on the relinked rows and holders, as every undo leaves. No toast.
- No new primitive and no new token, so `docs/design-system.md` is unchanged.

## 5. Strings

All in `src/lib/relinked-toast.ts`. `n.toLocaleString('en')` formats every number.

| Case | Text |
|---|---|
| all back, 1 | `1 link put back` |
| all back, n | `12 links put back` |
| none back, 1 | `1 link changed since and stays as text` |
| none back, n | `3 links changed since and stay as text` |
| some back, 1 left | `11 of 12 links put back. 1 changed since and stays as text.` |
| some back, more left | `10 of 12 links put back. 2 changed since and stay as text.` |

The one-phrase forms take no full stop. The two-sentence forms take one on each sentence (guide, Mechanics).

copy-audit row, in "Calendar, Library, Tags, Properties, Trash, History", after row 230:

`| 398 | Trash | TrashView · Restore of a node deleted everywhere | toast | {back} of {total} links put back. {left} changed since and stays as text. | [relinked-toast:NN](../packages/desktop/src/lib/relinked-toast.ts#LNN) | all back: "{n} links put back"; none back: "{n} links changed since and stay as text"; "link" and "stays" with 1 |`

## 6. Verification

Run from `packages/desktop` unless noted. Unit tests only through `pnpm test:guarded <files>`.

| Command | Expect |
|---|---|
| `cd packages/org && node_modules/.bin/vitest run src/trash.test.ts` | passes, under 1 s |
| `pnpm test:guarded electron/main/services/trash-relink.test.ts electron/main/services/library-filing.test.ts electron/main/services/trash-view.test.ts electron/main/org-sync/trash-render.test.ts electron/main/org-sync/load-version.test.ts electron/main/services/activity-channels.test.ts src/lib/relinked-toast.test.ts src/services/history/history-store.test.ts` | all pass, about 5 s |
| The six walk and writer files from step 10 | pass; about 105 s and 0.85 GB peak at HEAD (248 tests) |
| The five other walk importers from step 10 | pass; about 12 s at HEAD |
| `pnpm typecheck` in packages/shared, packages/org, packages/desktop | clean |
| Scratch build: `node_modules/.bin/electron-vite build && node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=$SCRATCH/release` | builds in about 1 min. **Never into `release/`.** |
| `env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph node_modules/.bin/playwright test e2e/home-and-library.spec.ts e2e/trash-view.spec.ts --workers=1` | all pass, under a minute |

- No full unit suite and no full e2e: this is an item. The full suites run once a stage.
- Stop test apps by pid.
- Remove the scratch release and any worktree afterwards.
- The user's Aleph is relaunched by the main session.

## 7. LOAD_VERSION

It rises from 26 to 27. A load now builds `trash.unlinked` from `:TRASHED_MENTION:` and `:TRASHED_VALUE:`. A load before this read those lines as fields of the entry, and the corpus gains the shape.

Cost: one rebuild behind the window at your next launch (E14's known cost). No file written today holds the keys, so nothing is lost.

## 8. Risks and stop conditions

Stop and report in any of these cases:
- A mention's text changes in the round trip through the trash file: trailing spaces, `]]`, `:END:`, Unicode. The parse must keep the text whole.
- `kept-index.test.ts`, `document.test.ts` or `devices.test.ts` differ on anything beyond the new column. That would mean the document's reader or applier special-cases `trash`, against what is read here (`columnsOf`, `writeSettings`).
- A walk test fails with the new ops on something these changes don't touch. Report the seed and step; don't fix around it.
- A load mints a fresh id for a dissolve's plain value node. It didn't at HEAD: the file wrote `:book: [[id:<plain>][Alpha]]` and the load kept that id.
- `load-version.test.ts` moves for any reason besides the column and the corpus lines.

Known limits, said in the plan file:
- A node mentioned by thousands of rows writes a line per row into `trash.org`, and the document holds one row with the JSON. It is about 160 KB at 2,000 mentions, rewritten only when the trash file renders.
- An older Aleph on another Mac reads the new keys as fields.
- Every `INSERT OR REPLACE INTO trash` in the services would wipe the column if one ever re-trashed an entry. By reading, none reaches a trashed Library node today.

## 9. Claude's calls, to overturn

1. Only Delete everywhere keeps a record. Keep plain copies chose plain copies, so its Restore stays as it is.
2. Mentions match on exact text. Two cases count as "changed since" even though you never edited the row:
   - a row whose only change is another node's label following a rename;
   - a row a second Delete everywhere unlinked: restoring the earlier delete first finds the row changed. Restoring the later one first relinks both.
3. Values are found by the plain node's id. That id survives a save and load, a rebuild and other devices. The field isn't recorded.
4. A plain value node goes to the Trash after its value points back only when nothing else names it.
5. Mentions and values count together as "links", following your example. The toast shows only when there was a record. Undo and redo show none.
6. The delete dialog's copy stays as it is.
7. The relinks are written the way the delete's own undo writes, and they move `:UPDATED:` on those rows.
8. The new drawer lines carry links with no label. The trash file doesn't re-render when those rows change. Emacs shows ids there.
9. LOAD_VERSION rises, which costs one rebuild behind the window at the next launch.
10. Two walk ops join the shared walk, which every walk test runs.

## 10. Open questions

1. CLAUDE.md, rule 1's last sentences on the trash file. Proposed: "The trash file alone closes a drawer with `:TRASHED:` and its `:TRASHED_FROM:` lines (EA4), and, on a node Delete everywhere took, a `:TRASHED_MENTION:` line for each row whose link it made text and a `:TRASHED_VALUE:` line for each value it gave a plain node (docs/plans/restore-puts-links-back.md)." The executor leaves CLAUDE.md alone; this needs your word.

## As built

Not built yet.
