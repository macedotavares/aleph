# Restore puts back the links, and a value's Trash entry names where it came from (backlog 01a1e1d4-e53c, 01a1fb96-ca21)

Planned 2026-11-21 by the autopilot's planner (opus, high), from your answer of 2026-11-20. You approved it on 2026-11-21, with rule 1's sentence and its calls. **Amended 2026-11-21 for 01a1fb96-ca21:** by your answer the same day, a value's Trash entry naming its row and field is built in the same change, so the trash file changes once and the index rebuilds once. It waits behind EA15b's remaining parts (your rule of 2026-11-21, "EA15 never pauses"), because it changes the trash file's format, adds a migration and raises LOAD_VERSION. With the second item it is about 4 to 5 hours on Opus.

Backlog items:
- 01a1e1d4-e53c (Outliner, bug, App: Desktop).
- 01a1fb96-ca21 (Properties & tags, improvement, App: Desktop).

Paths in the steps are relative to the repo root, /Users/migueltavares/Documents/claude/aleph. Absolute links to the main files are at the end. Line numbers were read at main 1daf0269. Check each one again at build time, since EA15b lands first.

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

**Goal, the value's entry.** *Added 2026-11-21 for 01a1fb96-ca21.* A value taken out of its field goes to the Trash when its node lived only there and held something. That happens two ways:
- it is removed (`removeValue`);
- a pick replaces it after you typed it (`rebindValue` with `entered`).

Today its entry's line shows the Library, where the node is filed so the Trash can list it. From now on the removal also writes down the row and the field it came from, on the node's trash row:
- in the index as a second new column, `trash.value_from`;
- in `.aleph/trash.org` as one new drawer line on the entry, `:TRASHED_FIELD:`;
- on the other devices through the document, as `unlinked` goes;
- it goes away when the entry is restored, deleted for good or emptied, and an undo of the Trash's Restore puts it back.

The Trash then draws that entry's line as the row's path, ending at the row, then the field's name as one more crumb. Both names are read by id each time the Trash reads, so a rename shows at the next read.

**Non-goals.**
- Keep plain copies writes no record. Its Restore stays as it is today.
- Undo of Delete everywhere is unchanged. It still uses the receipt.
- The phone gets no code change. It reads the rows' new text from the snapshot.
- The delete dialog's copy is unchanged.
- Restores from other paths (an undo of a trash, take-away's bring-back, P4's outline edit) ignore the record. They keep calling `restoreBlock` and `bringBack`.
- *Added 2026-11-21 for 01a1fb96-ca21:* Restore of a value's entry still files the node in the Library, as your answer of 2026-11-20 asked ("Restore brings it back as a removed value's does"). It doesn't put the value back in its field. It shows no toast.
- *Added 2026-11-21 for 01a1fb96-ca21:* Other paths that trash a value's node write no row and field: Delete everywhere's stand-ins, a task's field (`tag-tasks.ts`), a rebind with no text typed before it.

## 2. Decisions already made

1. **Where the record lives in the index:** a nullable TEXT column `trash.unlinked` holding JSON, set only on the entry's row (`root_id IS NULL`). *Revised 2026-11-21:* it goes in the next free migration (v43 today: the list ends at v42), which also adds decision 13's column.
   - Reason: the document's `trash` settings table, both trash triggers (`whenChanged`), restore's `DELETE FROM trash` and `deleteForGood` all handle a new column with no new code. Read again on 2026-11-21: the reader's `columnsOf`, the applier's `writeSettings` and the triggers' `whenChanged` all read the table's columns from `pragma_table_info`.
2. **Where it lives in the file:** on the entry's heading in `.aleph/trash.org`, after the `:TRASHED_FROM:` lines (and after decision 14's line when there is one).
   - `:TRASHED_MENTION: [[id:<row>]] <the row's text before the delete>`, with `:TRASHED_MENTION+:` for the second and later.
   - `:TRASHED_VALUE: [[id:<holder>]] [[id:<plain node>]]`, with `:TRASHED_VALUE+:` likewise.
   - The links carry no label. Reason: a labelled link would make the trash file render again whenever one of those rows changes. The row's text is already there to read in Emacs.
3. **What the record holds:**
   - `{ mentions: [{ blockId, before }], values: [{ holderId, plainId }] }`.
   - The JSON is built in that key order by one helper (`unlinkedColumn`). It is NULL when both lists are empty.
   - Reason: measured at 3bfab728, a plain value node is written as `:book: [[id:<plain>][Alpha]]`, so its id survives a save and load, a rebuild and another device. The field isn't needed to find it.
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
7. **A new service and new channels:** `services/trash-relink.ts` (`restoreFromTrash`, `unrestoreFromTrash`) behind new IPC channels `restore_from_trash` and `unrestore_from_trash`. `restoreBlock` and `bringBack` are unchanged. Reason: only the Trash view's Restore and its redo relink, and every other restore path keeps its behaviour. *Revised 2026-11-21 for 01a1fb96-ca21:* `unrestoreFromTrash` takes `{ blockId, relinked, from }` (decision 20).
8. **Undo:** the history command `restoreFromTrash` gains an optional `relinked`. When it is present, undo calls `unrestoreFromTrash` and redo calls `restoreFromTrash` again, keeping the fresh receipt. When it is absent, the code paths stay as they are. Reason: this follows the redo pattern of `dissolveLibraryNode` and `hideBlockField`. *Revised 2026-11-21 for 01a1fb96-ca21:* the command also gains an optional `from`, and either one being present takes the new path.
9. **Toast:** shown only when the entry carried a record of a Delete everywhere (`relinked` non-null). The counts treat mentions and values together as "links". There is no toast on undo or redo. Reason: your own example counted links. The toast exists to say what changed elsewhere (D103).
10. **LOAD_VERSION rises by one** (26 to 27 today), and the corpus's trash file gains the new keys. Reason: a load now builds something new from a given file. The corpus rule asks for this. *Revised 2026-11-21:* written as "LOAD_VERSION + 1", since EA15b may raise it first. One raise covers both items.
11. **The shared writer walk gains two ops,** and `SCENARIOS` gains one case. Reason: docs/testing.md says a write path joins the walk tests. *Revised 2026-11-21 for 01a1fb96-ca21:* three ops and two cases (step 10).
12. *Revised 2026-11-21 at your answer:* **CLAUDE.md rule 1 gains the approved sentence, naming the value's line too** (step 13). The mechanism goes in `docs/engine.md`, The trash. Reason: since 2026-11-21 CLAUDE.md keeps the rules and `docs/engine.md` the engine's description. You approved the sentence the same day.
13. *Added 2026-11-21 for 01a1fb96-ca21.* **Where the row and field live in the index:** a second nullable TEXT column, `trash.value_from`, added by the same migration as `unlinked`. It is set only on the entry's row. It holds JSON: `{"holderId":…,"fieldId":…}` for a defined field, or `{"holderId":…,"key":…}` for an ad hoc key.
    - Reason, a column of its own: its writer (the value's removal) and its reader (the Trash's line) are different from `unlinked`'s, so each column keeps its own null rule and parse, and its name says what it holds.
    - Reason, JSON in one column: no row can hold half a record, and decision 1's machinery carries it with no new code.
14. *Added 2026-11-21 for 01a1fb96-ca21.* **Where it lives in the file:** one line on the entry's heading in `.aleph/trash.org`, after the `:TRASHED_FROM:` lines and before `:TRASHED_MENTION:`.
    - `:TRASHED_FIELD: [[id:<row>]] [[id:<field>]]` for a defined field;
    - `:TRASHED_FIELD: [[id:<row>]] <key>` for an ad hoc key (a drawer key no definition names, which Org writes with no spaces or colons).
    - The links carry no label, for decision 2's reason. In Emacs the ids open the row and the field with `org-open-at-point`.
    - There is one line and no `+` form. Reason: `removeValue` and `rebindValue` list a node only when nothing else holds it (`livesNowhere`), so it left exactly one field.
15. *Added 2026-11-21 for 01a1fb96-ca21.* **What it names:** the row (`block_properties.block_id`) and the field's definition (`block_properties.property_id`), or the key (`block_properties.key`) when `property_id` is NULL. The names are read by id when the Trash reads. Reason: the night's recommendation, so a rename of the row or the field shows at once. A field's key changes with its name, and its id doesn't.
16. *Added 2026-11-21 for 01a1fb96-ca21.* **Who writes it:** one helper, `keepValueFrom(db, nodeId, from)` in `services/value-removal.ts`, which runs `UPDATE trash SET value_from = ? WHERE block_id = ? AND root_id IS NULL` with `valueFromColumn(from)`. It has three callers:
    - `removeValue`, right after its `trashBlock(ctx, node)`;
    - `rebindValue`, right after its `trashBlock(ctx, old)` on the replaced path;
    - `unrestoreFromTrash`, when its argument carries `from`.
    - Nothing else writes the column. A restore, Delete for good and Empty drop it with the trash row. An undo of the removal or of the pick drops it through `restoreBlock`, and its redo writes it again.
    - Reason: the JSON a session writes and the JSON a load builds must match byte for byte, or the document and the kept index read a difference. One helper builds both.
17. *Added 2026-11-21 for 01a1fb96-ca21.* **The Trash's line for such an entry:**
    - The crumbs are the row's path, ending at the row (`buildAncestorPaths(ctx, [holderId])`), then the field's name as a last crumb.
    - The row's crumbs open what they open today. The field's crumb opens the row's page, where the field shows.
    - Reason: the line already says "where it was deleted from" by a path (your answer of 2026-11-15). A path that ends at the row and its field says it the same way, with no new words, no new primitive and the same fold.
18. *Added 2026-11-21 for 01a1fb96-ca21.* **When what it names is gone:**
    - The row is in the Trash too: the line names it. The row's crumb and the field's crumb are drawn as places they can't open (`CrumbItem` with no `onClick`, `crumb--static`).
    - The row is gone for good (no `blocks` row): today's line, the Library.
    - The field is gone for good: the row's path alone.
    - Reason: a trashed page opens nowhere, and the static crumb is the existing look for that. A record naming nothing falls back to what is true today.
19. *Added 2026-11-21 for 01a1fb96-ca21.* **Grouping:** `trashGroups` keys an entry that carries `value_from` by its record too, so two values of one text from different rows stay two entries. Reason: the line names one row, and a group of two would name the other one wrongly.
20. *Added 2026-11-21 for 01a1fb96-ca21.* **Undo of the Trash's Restore keeps the row and field:**
    - `restoreFromTrash` reads `value_from` with `unlinked` before it brings the node back, and returns it as `from`.
    - The history command keeps `from`. Its undo calls `unrestoreFromTrash({ blockId, relinked, from })`, which trashes the node and writes both records back.
    - Reason: today's undo calls `trashBlock`, whose `INSERT OR REPLACE` would come back with no record.
21. *Added 2026-11-21 for 01a1fb96-ca21.* **No new string, so no copy-audit row:** the crumbs are your own names. Reason: `docs/copy-audit.md` lists the strings the code writes. The line adds none, and no tooltip either: a crumb's tooltip is its own label (D26).
22. *Added 2026-11-21 for 01a1fb96-ca21.* **The Trash reads again when the row or the field changes:** `TrashView` adds each shown entry's `from` row id and field id to `useShowBlocks`' `links`. Reason: a rename writes the node's row alone (EA15b part 2). Without the ids, the window's check (`useShownCheck`) would hold an old name.

## 3. Ordered steps

**Step 0, before starting.**
- If another agent is building, work in a worktree, following docs/testing.md "Working in a worktree": start from main, then run `bash packages/desktop/scripts/worktree-deps.sh`.
- *Added 2026-11-21:* before every build and every test run, check for the EA15 lock file (today `/private/tmp/claude-501/aleph-ea15-measuring.lock`). While it exists, wait for it to go, checking every 30 s in a background loop.
- Check `vm_stat` before each walk run.
- Read `docs/voice-and-words.md` before step 9.
- *Added 2026-11-21:* read `docs/engine.md`'s sections The trash, The write path and saves, Devices in step, and Launch, reload and the kept index.
- *Added 2026-11-21:* note the next free migration (`ls packages/desktop/electron/main/db/migrations`, and the end of `MIGRATIONS` in its `index.ts`) and `LOAD_VERSION` (`org-sync/load-version.ts`). Today they are v43 and 26. Use those numbers below wherever the plan says "the next free migration" and "LOAD_VERSION + 1".
- *Added 2026-11-21:* baseline. Run `pnpm test:guarded electron/main/services/trash-view.test.ts electron/main/services/value-removal.test.ts electron/main/services/value-rebind.test.ts electron/main/org-sync/trash-render.test.ts electron/main/org-sync/load-version.test.ts electron/main/org-sync/kept-index.test.ts` in `packages/desktop`. All pass. If one fails before any change, stop and report it.

**Step 1. Write the plan file.** *Done 2026-11-21: this file, saved by the session from the planner's report, and amended the same day for 01a1fb96-ca21.*
- File: `docs/plans/restore-puts-links-back.md`.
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
  ```
  `total` is `record.mentions.length + record.values.length`. `back` is the number of mentions put back plus the number of values put back.
- *Added 2026-11-21 for 01a1fb96-ca21:* in the same file:
  ```ts
  /** The row and the field a value's node left for the Trash (`trash.value_from`): the field's definition, or an ad hoc key. */
  export interface TrashValueFrom { holderId: string; fieldId: string | null; key: string | null }
  export interface RestoredFromTrash { joinedInto: string | null; relinked: RelinkedFromTrash | null; from: TrashValueFrom | null }
  /** What an undo of the Trash's Restore puts back. */
  export interface TrashRestoreUndo { blockId: string; relinked: RelinkedFromTrash | null; from: TrashValueFrom | null }
  /** Where a value's entry came from, as the Trash shows it: the row's path, ending at the row, and the field's name now. */
  export interface TrashFrom {
    ancestors: AncestorEntry[]
    /** The field's name, or the ad hoc key; null when the field is gone for good. */
    field: string | null
    /** False while the row is in the Trash too. */
    rowLive: boolean
  }
  ```
  Exactly one of `fieldId` and `key` is non-null. `TrashEntry` (line 1195 today) gains `from: TrashFrom | null`.
- Check: `cd packages/shared && pnpm typecheck` is clean.

**Step 3. The failing tests first.**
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
- Create `services/trash-relink.ts` with a skeleton `restoreFromTrash(ctx, blockId): RestoredFromTrash` that returns `{ ...bringBack(ctx, blockId), relinked: null, from: null }`.
- Check: `pnpm test:guarded electron/main/services/trash-relink.test.ts` fails on the mention assertion: the text stays `see Alpha here`. That is the bug, measured at 3bfab728.
- *Added 2026-11-21 for 01a1fb96-ca21:* in `services/trash-view.test.ts`, add a `describe('a value taken out of its field')`.
  - Its own source, written with the file's `h`: Home holding "Draft" (`ae…0011`) with `:participantes: [[id:ae…0012][Ana]]`, Ana (`ae…0012`) on Home, and Properties holding the definition `participantes` (`ae…0013`, `:TYPE: free\n:MULTI: true\n`).
  - Make a value the way `value-removal.test.ts`'s `madeInField` does: `createBlock(ctx, 'Second thoughts', null, null, '')`, then `addPropertyValue` on Draft's field.
  - Test A: "names the row and the field a removed value came from, after a relaunch and from the trash file in a fresh index".
    - Call `removeValue(ctx, value, true)`.
    - Read the entry with `readTrashWindows`. Expect `from.ancestors.map(a => a.blockId)` to end with `[HOME, DRAFT]`, `from.field === 'participantes'` and `from.rowLive === true`.
    - Then `s.flush()`, `relaunch()`, and expect the same.
    - Then `pruneWorkspaceIndexes` as "lists, restores and empties from the folder's trash file" does, `start()`, and expect the same.
  - Test B: "shows a rename of the row and of the field at the next read". Update Draft's text and rename the definition (`updatePropertyDefinition(ctx, WHO, { name: 'people' })`). Expect the new names in `from`.
  - Test C: "names them for a typed value a pick replaced". Use `rebindValue(ctx, value, ANA, 'Ana', false, { entered: 'Second thoughts' })`, then expect the same `from`.
  - Test D: "keeps two values of one text from two rows as two entries". Remove a "4" from Draft and a "4" from a second holder. Expect two entries, each naming its row.
  - Test E: "names a row in the Trash with its crumbs closed, and the Library once the row is gone for good". `trashBlock(ctx, DRAFT)`: expect `rowLive === false`. Then `deleteForGood(ctx, [DRAFT])`: expect `from === null` and `entry.ancestors` holding the Library.
- Check: `pnpm test:guarded electron/main/services/trash-view.test.ts` fails on Test A's first assertion: `from` is undefined. That is today's behaviour: the entry names only the Library.

**Step 4. The format in `@aleph/org`.** Files: `packages/org/src/types.ts`, `parse.ts`, `fragment.ts`, `trash.ts`, `trash.test.ts`, `index.ts`.
- **types.ts:**
  - `OrgBlock` gains `trashedMentions: string[]` and `trashedValues: string[]`, documented like `trashedFrom` (line 228 today).
  - *Added 2026-11-21 for 01a1fb96-ca21:* `OrgBlock` gains `trashedField: string | null`, the `:TRASHED_FIELD:` line as written.
  - `RESERVED_KEYS` (line 294 today) gains `'TRASHED_MENTION'` and `'TRASHED_VALUE'`, and *(added 2026-11-21 for 01a1fb96-ca21)* `'TRASHED_FIELD'`.
- **parse.ts and fragment.ts:**
  - Default the list fields to `[]`, and `trashedField` to `null`. Copy them where `trashedFrom` is copied (parse.ts lines 245 and 343, fragment.ts line 125 today).
  - In the drawer chain, next to `:TRASHED_FROM:` (parse.ts line 449 today), match `:TRASHED_MENTION:` or `:TRASHED_MENTION+:`, and likewise `_VALUE`.
  - For those two, push the text after the key's closing colon, dropping only its first character when that character is a space. **Do not trim**: a row's text may end in spaces, and LOAD_VERSION 12 keeps them.
  - *Added 2026-11-21 for 01a1fb96-ca21:* match `:TRASHED_FIELD:` and set `cur.trashedField` to the text after it, trimmed. It holds only ids and a key. None of the three keys starts with `:TRASHED:` or `:TRASHED_FROM:`, so the existing branches don't catch them.
- **trash.ts:**
  - `formatTrashUnlinked(u: TrashUnlinked): string[]` returns the drawer lines, mentions first, `+` on the second and later of each key.
  - `parseTrashUnlinked(mentions: string[], values: string[]): TrashUnlinked | null`.
    - A mention line matches `/^\[\[id:([^\]\s]+)\]\] (.*)$/u`. The text after `]] ` is taken whole.
    - A value line matches `/^\[\[id:([^\]\s]+)\]\] \[\[id:([^\]\s]+)\]\]\s*$/u`.
    - Lines that don't match are skipped. The function returns null when nothing is left.
  - `unlinkedColumn(u: TrashUnlinked | null): string | null` returns `JSON.stringify({ mentions: [...{blockId, before}], values: [...{holderId, plainId}] })`, or null when both lists are empty.
  - `readUnlinked(column: string | null): TrashUnlinked | null` is a `JSON.parse` inside a try. A malformed value reads as null.
  - *Added 2026-11-21 for 01a1fb96-ca21:*
    - `formatTrashField(f: TrashValueFrom): string` returns `:TRASHED_FIELD: [[id:<holderId>]] [[id:<fieldId>]]`, or `:TRASHED_FIELD: [[id:<holderId>]] <key>` when `fieldId` is null.
    - `parseTrashField(raw: string): TrashValueFrom | null` matches `/^\[\[id:([^\]\s]+)\]\] (?:\[\[id:([^\]\s]+)\]\]|([^\s:]+))\s*$/u`. It returns null for anything else.
    - `valueFromColumn(f: TrashValueFrom | null): string | null` returns `JSON.stringify({ holderId, fieldId })` when `fieldId` is non-null, else `JSON.stringify({ holderId, key })`, in that key order. Null for null.
    - `readValueFrom(column: string | null): TrashValueFrom | null` is a `JSON.parse` inside a try. It returns `{ holderId, fieldId: fieldId ?? null, key: key ?? null }` when `holderId` is a string and one of the other two is. Anything else reads as null.
  - `GraftedTrash` gains `unlinked: Map<string, TrashUnlinked>` and *(added 2026-11-21 for 01a1fb96-ca21)* `from: Map<string, TrashValueFrom>`.
    - Both are filled where `trashed` is filled (the loop that sets `trashed.set(b.id, b.trashedAt)`), so an entry the org file holds again drops its records with it.
    - The early return for an empty trash returns both maps empty.
  - Export the new functions and types from `packages/org/src/index.ts` (line 21 today).
- **trash.test.ts:**
  - Format then parse gives back the same lines, for: a text ending in two spaces, a text holding `]]` and `:END:`, and two of each key.
  - `graftTrash` returns the record for an entry and for a block trashed inside one.
  - An entry the org file holds again carries no record.
  - The org file's own drawer with these keys is ignored.
  - *Added 2026-11-21 for 01a1fb96-ca21:* `:TRASHED_FIELD:` round trips for a defined field and for an ad hoc key (`mood`). A malformed line reads as no record. `graftTrash` returns it in `from`. `valueFromColumn(readValueFrom(x)) === x` for both shapes.
- Check: `cd packages/org && node_modules/.bin/vitest run src/trash.test.ts` passes. `pnpm typecheck` in packages/org is clean.

**Step 5. Migration.**
- *Revised 2026-11-21:* add `packages/desktop/electron/main/db/migrations/v<N>.ts`, where N is the next free migration from step 0 (v43 today).
  - It runs `ALTER TABLE trash ADD COLUMN unlinked TEXT` and *(added 2026-11-21 for 01a1fb96-ca21)* `ALTER TABLE trash ADD COLUMN value_from TEXT`.
  - Its header comment names this plan and both backlog items.
- Append it to `MIGRATIONS` in `db/migrations/index.ts`. Never edit `schema.ts`.
- Check: `trash-relink.test.ts` still runs (`openDatabase` migrates) and is still red.

**Step 6. The delete writes the record.**
- File: `services/library-dissolve.ts`.
  - Export `unlink` (line 78 today).
  - Change the values query (line 188 today) to `SELECT v.id AS id, bp.block_id AS holder FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE v.ref_block_id = ?`.
  - After the stand-ins' `trashBlock` calls and before `requestOrgSync`, when `everywhere` is set: build `{ mentions: receipt.mentions, values: [{ holderId, plainId }] }`. If `unlinkedColumn` gives non-null, run `UPDATE trash SET unlinked = ? WHERE block_id = ? AND root_id IS NULL`.
  - The receipt type and undo are unchanged. Undo's `restoreBlock` deletes the row, and the record with it.
- File: `services/library-filing.test.ts`. Add two tests:
  - "Delete everywhere keeps what it changed on the node's trash row; Keep plain copies keeps nothing".
  - "undo of Delete everywhere leaves no record".
- Check: `pnpm test:guarded electron/main/services/library-filing.test.ts` passes.

**Step 6b. The value's removal writes its row and field.** *Added 2026-11-21 for 01a1fb96-ca21.* File: `services/value-removal.ts`.
- Add the exported `keepValueFrom(db, nodeId, from)` from decision 16.
- Add a private `valueFromOf(db, valueId): TrashValueFrom | null` that reads `SELECT bp.block_id AS holder, bp.property_id AS field, bp.key AS key FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id WHERE v.id = ?`. It returns `{ holderId: holder, fieldId: field, key: field === null ? key : null }`, or null when there is no row. Prepare it through `statement()`.
- **`removeValue`:** call `valueFromOf` first, before `removePropertyValue`, which deletes the value's row. After `trashBlock(ctx, node)`, call `keepValueFrom(ctx.db, node, from)` when `from` is non-null.
- **`rebindValue`,** on the branch that lists the replaced node (the one past `if (fromTrash && back !== null)`): call `valueFromOf(db, valueId)` before the rebind. The value's row stays, and its row and field are the same before and after. After `trashBlock(ctx, old)`, call `keepValueFrom`.
- The header comment gains a sentence: the Trash names the row and the field the node left, from `trash.value_from`, which the trash file keeps as `:TRASHED_FIELD:`.
- Tests:
  - `services/value-removal.test.ts`: add "keeps the row and the field on the node's trash row, and its undo leaves none". Read `SELECT value_from FROM trash WHERE block_id = ?` and expect `{"holderId":"<MEETING>","fieldId":"<WHO>"}`. After `restoreRemovedValue`, there is no trash row.
  - `services/value-rebind.test.ts`: add "keeps the row and the field the replaced value left, and the redo writes them again" to `describe('a typed value a pick replaces')`.
- Check: `pnpm test:guarded electron/main/services/value-removal.test.ts electron/main/services/value-rebind.test.ts` passes.

**Step 7. File, load, reload and the kept-index snapshot.**
- **`org-sync/trash-render.ts`:**
  - Read `unlinked` and *(added 2026-11-21 for 01a1fb96-ca21)* `value_from` in the `trashedAt` query. That is today's `SELECT block_id, trashed_at FROM trash WHERE root_id IS NULL AND block_id IN (…)`. Keep both in maps beside `trashedAt`.
  - After the `:TRASHED_FROM:` marks of a node (the `places.forEach` loop), push `formatTrashField(readValueFrom(col))` when that is non-null *(added 2026-11-21 for 01a1fb96-ca21)*. Then push `formatTrashUnlinked(readUnlinked(col))`. Add nothing to `reads`.
- **`org-sync/load.ts`** (line 180 today): the seed becomes `INSERT INTO trash (block_id, trashed_at, unlinked, value_from) VALUES (?, ?, ?, ?)`, with `unlinkedColumn(grafted.unlinked.get(id) ?? null)` and `valueFromColumn(grafted.from.get(id) ?? null)`.
- **`org-sync/reload.ts`:**
  - The read struct (line 155 today, set at line 208) gains `unlinked` and `from` from the graft.
  - `trashChanged` (line 407) is also true when any id's `unlinkedColumn` or `valueFromColumn` reads differently between `a` and `b`.
  - The seed (lines 430–431) becomes `INSERT OR REPLACE INTO trash (block_id, trashed_at, unlinked, value_from) VALUES (?, ?, ?, ?)`. It runs for each id whose time **or** either record differs.
  - `trashMoved` (line 649) stays on times alone: a record changes no place.
- **`org-sync/test-support.ts`** (lines 151–153 today): the trash snapshot selects `unlinked` and `value_from` too and appends each, when non-null, to each line, so `kept-index.test.ts` compares them.
- **`org-sync/trash-render.test.ts`:** add "an entry deleted everywhere writes what the delete changed after its places, loads back to the same record, and renders the same text".
  - *Added 2026-11-21 for 01a1fb96-ca21:* add "a value taken out of its field writes its row and field after its places, for a field and for a loose key, loads back to the same record, and renders the same text".
- **`org-sync/kept-index.test.ts`:** add "after a node deleted everywhere, opened twice: its record kept, and a rebuild reads the same from the trash file". Use `session(...)`, `expectSame`, and expect `kept.trashFile` to contain `:TRASHED_MENTION:`.
  - *Added 2026-11-21 for 01a1fb96-ca21:* in the existing "after a field value that held text, made in its field, removed to the Trash, and another one undone (2026-11-14)" (line 260 today), add `expect(kept.trashFile).toContain(`:TRASHED_FIELD: [[id:${PROJECT}]] [[id:${WHO}]]`)`.
- Check: `pnpm test:guarded electron/main/org-sync/trash-render.test.ts electron/main/org-sync/kept-index.test.ts electron/main/services/trash-view.test.ts` passes, except the trash-view describe from step 3, which turns green in step 9b.

**Step 8. Restore and its undo.** File: `services/trash-relink.ts`.
- **`restoreFromTrash(ctx, blockId)`:**
  - Before anything else, read `unlinked` and `value_from` from the entry's trash row, and the node's content.
  - Then, in one `db.transaction`:
    - Call `bringBack(ctx, blockId)`.
    - *(Added 2026-11-21 for 01a1fb96-ca21.)* Set `from` to `readValueFrom(value_from)` when `joinedInto === null`, else null.
    - If `joinedInto !== null` or there is no `unlinked` record, return `relinked: null` with that `from`.
    - Otherwise apply the rules in decisions 4 and 5. Live means "not in `trash`". Prepare every statement through `statement()`.
    - Call `reconcileLibraryFiling(ctx, blockId)` and `ctx.requestOrgSync()`.
  - Return the receipt, with each mention's `linked` (= before) and `plain` (= its text at restore), and `from`.
- **`unrestoreFromTrash(ctx, u: TrashRestoreUndo)`** *(argument revised 2026-11-21 for 01a1fb96-ca21)*, in one transaction:
  - When `u.relinked` is set: for each mention, set `content = plain`. For each value, set `ref_block_id = plainId`, then `DELETE FROM trash WHERE block_id = plainId AND root_id IS NULL`.
  - Call `trashBlock(ctx, u.blockId)`, once.
  - When `u.relinked` is set, run `UPDATE trash SET unlinked = unlinkedColumn(u.relinked.record) WHERE block_id = ? AND root_id IS NULL`.
  - When `u.from` is set, call `keepValueFrom(ctx.db, u.blockId, u.from)` *(added 2026-11-21 for 01a1fb96-ca21)*.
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
  - A trashed node with no record restores as `restoreBlock` does, with `relinked: null` and `from: null`.
  - Two nodes deleted everywhere from one row: restoring the later one first relinks the row for both, and restoring the earlier one first counts the row as changed. This pins Claude's call 2.
  - *Added 2026-11-21 for 01a1fb96-ca21:* "a removed value's Restore files it in the Library and returns its row and field; its undo puts the node back in the Trash with them, and a second Restore takes them again". Expect `relinked === null`, the node placed in the Library alone, `value_from` back after the undo, and `readTrashWindows`' `from` naming the row again.
- Check: `pnpm test:guarded electron/main/services/trash-relink.test.ts` passes.

**Step 9. The channels and the renderer.**
- **`ipc/registry.ts`** (near `restore_block`, line 315 today):
  - `restore_from_trash: (c, x) => trashRelink.restoreFromTrash(c, a(x, 'blockId'))`.
  - *Revised 2026-11-21 for 01a1fb96-ca21:* `unrestore_from_trash: (c, x) => trashRelink.unrestoreFromTrash(c, { blockId: a(x, 'blockId'), relinked: a<RelinkedFromTrash | null | undefined>(x, 'relinked') ?? null, from: a<TrashValueFrom | null | undefined>(x, 'from') ?? null })`.
- **`services/activity-channels.ts`:** `restore_from_trash: on('blockId')`, and *(revised 2026-11-21: the argument now names its block)* `unrestore_from_trash: on('blockId')`.
- **`src/lib/ipc.ts`:** `restoreFromTrash(blockId): Promise<RestoredFromTrash>` and `unrestoreFromTrash(undo: TrashRestoreUndo): Promise<void>`.
- **`src/services/local-data-service.ts`** (lines 332 and 638 today):
  - The interface's `restoreFromTrash` returns `Promise<RestoredFromTrash>` and calls `ipc.restoreFromTrash`.
  - Add `unrestoreFromTrash`.
- **`src/services/history/recorded-data-service.ts`, `restoreFromTrash`** (line 139 today):
  - Call `flushTextEdit()`.
  - Await `raw.restoreFromTrash`.
  - When `relinked` is non-null, mirror the `linked` texts as `record.ts`'s `recordDissolveLibraryNode` mirrors its rows today: `mirrorBlockTexts(relinked.mentions.map(m => ({ id: m.blockId, content: m.linked })), (id, content) => historyStore.rebaseText(id, content))`. If 89be55ce's editors fix has since made `recordDissolveLibraryNode` drop its mirror, drop this one too and say so in As built.
  - When `joinedInto` is null, run `historyStore.run({ kind: 'restoreFromTrash', blockId, ...(relinked ? { relinked } : {}), ...(from ? { from } : {}) }, blockId)`.
  - Return the result.
- **`history/types.ts`** (line 61 today): add `relinked?: RelinkedFromTrash` and *(added 2026-11-21 for 01a1fb96-ca21)* `from?: TrashValueFrom` to the command.
- **`history/history-store.ts`, case `restoreFromTrash`** (line 892 today):
  - Undo: when `relinked` or `from` is present, call `svc.unrestoreFromTrash({ blockId: cmd.blockId, relinked: cmd.relinked ?? null, from: cmd.from ?? null })`. With `relinked`, mirror the `plain` texts (`(id, c) => historyStore.rebaseText(id, c)`, as `restoreVersion` does). With neither, call `trashBlock` as today.
  - Redo: when either is present, run `const r = await svc.restoreFromTrash(cmd.blockId); cmd.relinked = r.relinked ?? undefined; cmd.from = r.from ?? undefined`, then mirror the `linked` texts when `r.relinked` is set. With neither, call `restoreBlock` as today.
- **`history/touched.ts`:** for `restoreFromTrash`, also add `relinked.mentions[].blockId` and `relinked.values[].holderId`.
- **Toast text:** new file `src/lib/relinked-toast.ts` with `relinkedText({ back, total }): string` (strings in section 5), and `src/lib/relinked-toast.test.ts` covering the four forms and `1,200`.
- **`src/components/TrashView.tsx`, `restore`:**
  - `const restored = await localDataService.restoreFromTrash(id);`
  - `if (restored.relinked !== null) showToast(relinkedText(restored.relinked));`
  - then `bump()`.
  - Import `showToast` from `../lib/toast.js`.
- *Added 2026-11-21 for 01a1fb96-ca21:* in `src/services/history/history-store.test.ts`, add "undo of a Restore that carried a value's row and field calls unrestoreFromTrash with them; redo takes the fresh ones".
- Check:
  - `pnpm test:guarded electron/main/services/activity-channels.test.ts src/lib/relinked-toast.test.ts src/services/history/history-store.test.ts` passes.
  - `cd packages/desktop && pnpm typecheck` is clean.

**Step 9b. The Trash's line names the row and the field.** *Added 2026-11-21 for 01a1fb96-ca21.*
- **`services/trash-view.ts`, `trashGroups`:**
  - The facts query gains a fifth column, `(SELECT value_from FROM trash WHERE block_id = j.value AND root_id IS NULL)`. That is one primary-key lookup per entry, in a read that already makes four.
  - The group key for an entry with no rows under it becomes `${f.parent}\u0000${f.content}\u0000${f.from ?? ''}` (decision 19).
- **`services/trash-view.ts`, `readTrashWindows`:**
  - Prepare `SELECT value_from FROM trash WHERE block_id = ? AND root_id IS NULL` (pluck) and `SELECT content FROM blocks WHERE id = ?` (pluck) through `statement()`, beside `blockOf`.
  - For each shown group, read `readValueFrom(fromOf.get(g.ids[0]))`. Keep it only when the holder has a `blocks` row.
  - Call `buildAncestorPaths` once, with the heads' parent ids and those holder ids together.
  - Each row's `from` is `{ ancestors: paths.get(holderId) ?? [], field, rowLive }`, or null.
    - `field` is the definition's content when `fieldId` is set and its block exists; the key when `key` is set; else null.
    - `rowLive` is "the holder is not in `trash`".
  - `entry.ancestors` stays as it is, since the row underneath still stands in the Library.
- **`src/components/Crumbs.tsx`, `EntryPath`:** two optional props, decorations of the one crumb primitive.
  - `field?: string`: one more crumb after the path, keyed `field:<name>`. It opens what the path's last crumb opens.
  - `closedFrom?: number`: crumbs whose `index` is at or past it, and the field's crumb, draw with no `onClick` (`crumb--static`).
  - `named` stays true only for a lone crumb with no `field`.
  - It draws nothing only when there are no crumbs and no field.
- **`src/components/TrashView.tsx`:**
  - The entry line passes `ancestors={t.from?.ancestors ?? t.entry.ancestors}` and `field={t.from?.field ?? undefined}`.
  - It passes `closedFrom={t.from !== null && !t.from.rowLive ? t.from.ancestors.length - 1 : undefined}`.
  - `onNavigate` builds its path from those same ancestors.
  - `useShowBlocks`' `links` gains each shown entry's `from` row id and field id (decision 22), merged with `linkTargetsOf(...)`, sorted and deduplicated.
  - The header comment gains a sentence on the value's line.
- Check:
  - `pnpm test:guarded electron/main/services/trash-view.test.ts src/lib/paths.test.ts` passes, step 3's describe included.
  - `pnpm typecheck` in packages/desktop is clean.

**Step 10. The walk tests.** File: `packages/desktop/test-support/writer-workspace.ts`.
- Add a `SCENARIOS` case: "after a node deleted everywhere, a mention edited, its Restore from the Trash, undone and done again".
  - Create two mention rows of SHARED under HOME, and run `addPropertyValue(ctx, { id: fieldRowId(WRITE, DIRECTOR), blockId: WRITE, propertyId: DIRECTOR }, 'A shared node', SHARED)`. Call `check`.
  - `dissolveLibraryNode(ctx, SHARED, true)`, then `check`.
  - `updateBlock` on one mention row, then `check`.
  - `const r = restoreFromTrash(ctx, SHARED)`, then `check`.
  - `unrestoreFromTrash(ctx, { blockId: SHARED, relinked: r.relinked, from: r.from })`, then `check`.
  - `restoreFromTrash` again, then `check`.
- *Added 2026-11-21 for 01a1fb96-ca21:* add a `SCENARIOS` case: "after a value made in its field and removed to the Trash, its Restore undone and done again, and a typed value a pick replaced".
  - `const node = createBlock(ctx, 'A director who went', null, null, '').block.id`, then `const value = addPropertyValue(ctx, { id: fieldRowId(PROJECT, DIRECTOR), blockId: PROJECT, propertyId: DIRECTOR }, 'A director who went', node).id`. Call `check`.
  - `removeValue(ctx, value, true)`, then `check`.
  - `const r = restoreFromTrash(ctx, node)`, then `check`.
  - `unrestoreFromTrash(ctx, { blockId: node, relinked: r.relinked, from: r.from })`, then `check`.
  - `restoreFromTrash(ctx, node)`, then `check`.
  - A second value made the same way on STEP, "Typed before a pick". Call `check`.
  - `rebindValue(ctx, thatValue, PERSON, 'Ana', false, { entered: 'Typed before a pick' })`, then `check`.
- Append ops at the **end** of `ops`, in this order:
  - Dissolve everywhere a pick of the live top-level Library rows (`SELECT block_id FROM placements WHERE parent_id = LIBRARY AND block_id NOT IN (SELECT block_id FROM trash) ORDER BY rowid`), when there are any.
  - `() => restoreFromTrash(ctx, pick(trashed()))`.
  - *Added 2026-11-21 for 01a1fb96-ca21:* a value made in DIRECTOR on `pick(live())`, as the case above makes one, then taken out: `removeValue(ctx, value, true)` when `random() < 0.5`, else `rebindValue(ctx, value, PERSON, 'Ana', false, { entered: <its text> })`.
  - Throws are already caught by the walks.
- Check: run these through the guard:
  - `electron/main/org-sync/org-writer.test.ts electron/main/change-sets.test.ts electron/main/document/document.test.ts electron/main/document/devices.test.ts electron/main/org-sync/reload.test.ts electron/main/org-sync/kept-index.test.ts`;
  - then `electron/main/semantic/indexer.test.ts electron/main/semantic/vector-store.test.ts electron/main/semantic/kernel.test.ts electron/main/services/search-kept.test.ts electron/main/services/places.test.ts`.
  - All pass.

**Step 11. LOAD_VERSION and the corpus.**
- `org-sync/corpus/trash.org`, on the entry "Gone with its child" (ff763c95…), after its `:TRASHED_FROM:` line, add:
  ```
  :TRASHED_MENTION: [[id:e96a57e8-2ac0-4cbf-a27a-9c37456eb0a6]] new Ana and [[id:ff763c95-ab3f-4ea5-bca6-9606d9f33e6d][Gone with its child]]
  :TRASHED_VALUE: [[id:44444444-0000-4000-a000-000000000001]] [[id:fc000000-0000-4000-a000-000000000001]]
  ```
- *Added 2026-11-21 for 01a1fb96-ca21:* append two entries to the same file. The first names "TODO Disagrees" (11111111-…-0005) and its `status` field (fb000000-…-0001). The second names "A row with a loose key" (11111111-…-0001) and its ad hoc key `mood`. Neither id is used in the corpus today.
  ```
  * Undecided
  :PROPERTIES:
  :ID: 44444444-0000-4000-a000-000000000004
  :CREATED: [2026-11-21 Sat 09:00]
  :TRASHED: [2026-11-21 Sat 10:00]
  :TRASHED_FROM: [[id:00000000-0000-0000-0000-000000000002][Library]]
  :TRASHED_FIELD: [[id:11111111-0000-4000-a000-000000000005]] [[id:fb000000-0000-4000-a000-000000000001]]
  :END:
  * Cloudy
  :PROPERTIES:
  :ID: 44444444-0000-4000-a000-000000000005
  :CREATED: [2026-11-21 Sat 09:00]
  :TRASHED: [2026-11-21 Sat 10:00]
  :TRASHED_FROM: [[id:00000000-0000-0000-0000-000000000002][Library]]
  :TRASHED_FIELD: [[id:11111111-0000-4000-a000-000000000001]] mood
  :END:
  ```
- *Revised 2026-11-21:* `org-sync/load-version.ts`: `LOAD_VERSION` + 1 (27 today).
- `load-version.test.ts`:
  - Add a comment: "Version <N> reads a trash entry's `:TRASHED_MENTION:` and `:TRASHED_VALUE:`, what a Delete everywhere changed, and `:TRASHED_FIELD:`, the row and field a value left, which a load before it read as fields of the entry (docs/plans/restore-puts-links-back.md)."
  - Set `RECORDED` (line 72 today) to that version and the digest the test prints.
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
- *Added 2026-11-21 for 01a1fb96-ca21:* in `packages/desktop/e2e/property-value-editing.spec.ts`, after "a value deleted from its field goes to the Trash, and undo brings it back", add Test C: "a value deleted from its field is listed under the row and the property it came from, after Restore's undo and with the app's data gone too".
  1. `launchWith(VALUE_EDITING)`, `openDraft(page)`, `addValueTo(page, 'status')`, type `Second thoughts`, click the title, wait 700 ms.
  2. Click the value's editor and press Meta+Shift+Backspace.
  3. `gotoSection(page, 'Trash')`. Find the entry with `page.locator('.trash-entry').filter({ has: page.locator('.block-editor-input', { hasText: /^Second thoughts$/ }) })`. Expect `entry.locator('.trash-entry-line .crumb')` to have texts `[/Library/, 'Draft', 'status']`.
  4. Poll `.aleph/trash.org` for `/:TRASHED_FIELD: \[\[id:[^\]]+\]\] \[\[id:[^\]]+\]\]/`.
  5. Hover the entry, click its Restore button (`getByRole('button', { name: 'Restore' })`). Expect the entry gone.
  6. Press Meta+z. Expect the entry back with the same three crumbs.
  7. `ws.reopen()`, then `gotoSection(page, 'Trash')`. Expect the same three crumbs.
- Check:
  - At HEAD, Test A fails at step 6, and Test C fails at step 3 (the crumbs read the Library alone).
  - Both pass after the change.

**Step 13. Docs, in the same commit.**
- `docs/spec.md` §8.3, after "Both ways, … and the node is trashed.", add: "Delete everywhere keeps what it changed with the node's entry in the Trash. Restore, days later or on another computer, points each mention and each value back where it still reads what the delete left, leaves the ones changed since as text, and says how many in a toast. Undoing the Restore undoes them too."
- `docs/spec.md`, the Trash section's file paragraph ("with `:TRASHED:` (when it went, to the minute) and a `:TRASHED_FROM:` line"): name `:TRASHED_MENTION:` and `:TRASHED_VALUE:`, and *(added 2026-11-21 for 01a1fb96-ca21)* `:TRASHED_FIELD:`, the row and the field a value's entry came from. The Restore bullet gets §8.3's sentence.
- *Added 2026-11-21 for 01a1fb96-ca21:* `docs/spec.md`, three more places:
  - The Trash section, after "an entry whose only place was the Library names it, "Library", since 2026-11-15;": add "a value taken out of its field, removed or replaced by a pick, names the row it came from by that row's path, then the field's name, read as they are now (since <the commit's date>); a row in the Trash too is named with its crumbs closed;".
  - "A value you delete whose node lived only in its field …": after "filed in the Library, so the Trash lists it", add "under the row and the field it came from".
  - "A value typed in the cell that a pick replaces goes to the Trash …": add the same words after "as a removed value does".
- *Added 2026-11-21:* `docs/engine.md`, The trash, a new paragraph: "An entry can carry two records of what its going changed, each a column of the trash table and drawer lines in the trash file, which a load and a reload read with its other lines (`@aleph/org`'s `graftTrash`). A value taken out of its field keeps the row and the field it came from (`value_from`, `:TRASHED_FIELD:`), which the Trash shows as the entry's path. A node Delete everywhere took keeps each mention and value it made plain (`unlinked`, `:TRASHED_MENTION:`, `:TRASHED_VALUE:`), which the Trash's Restore points back (`services/trash-relink.ts`). Their links carry no label, so a rename of a row they name renders no trash file; the Trash reads the names by id. Both reach the other devices as columns of the document's `trash` settings, and go with the entry's trash row. A statement that trashes a block again (`INSERT OR REPLACE INTO trash`) drops them."
- *Revised 2026-11-21 at your answer:* `CLAUDE.md`, rule 1 (line 257 today). Replace "The trash file alone closes a drawer with `:TRASHED:` and its `:TRASHED_FROM:` lines (EA4); the org file never writes them, and a load ignores them there." with: "The trash file alone closes a drawer with `:TRASHED:` and its `:TRASHED_FROM:` lines (EA4), then, on a value taken out of its field, a `:TRASHED_FIELD:` line naming the row and the field it came from, and, on a node Delete everywhere took, a `:TRASHED_MENTION:` line for each row whose link it made text and a `:TRASHED_VALUE:` line for each value it gave a plain node (`docs/plans/restore-puts-links-back.md`); the org file never writes them, and a load ignores them there."
- `docs/copy-audit.md`: row #398 (section 5). Item 2 adds no row (decision 21).
- The plan file's "As built".
- Check: grep the spec, `docs/engine.md` and `CLAUDE.md` for `TRASHED_FIELD` and `TRASHED_MENTION`.

**Step 14. Commit** locally as one commit: `fix(trash): Restore puts back the links and values a Delete everywhere left, and a value's entry names the row and field it came from (01a1e1d4-e53c, 01a1fb96-ca21)`. Include the attribution lines. Never push. The main session ticks both items in the backlog.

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
- *Added 2026-11-21 for 01a1fb96-ca21:* **A value's entry:** its line above the row reads the row's path, then the field's name, in the compact crumbs every entry has, folding as today, with no motion of its own. Its states:
  - the row live: every crumb opens, the field's crumb opening the row;
  - the row in the Trash too: the row's and the field's crumbs in `--ink-faint` with no hover (`crumb--static`);
  - the row gone for good: the Library, as today;
  - the field gone for good: the row's path alone.
  - A rename of the row or the field changes the crumb's text in place at the next read, with no motion, as a crumb's label change does today.
  - Restore, its undo and redo move the entry as today's entries move.
- No new primitive and no new token, so `docs/design-system.md` is unchanged. The new crumb is text in an existing row of crumbs, so it adds no mark beside text and needs no pixel check of its ink.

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

copy-audit row, in "Calendar, Library, Tags, Properties, Trash, History", after row 230 (398 is still the next free number on 2026-11-21):

`| 398 | Trash | TrashView · Restore of a node deleted everywhere | toast | {back} of {total} links put back. {left} changed since and stays as text. | [relinked-toast:NN](../packages/desktop/src/lib/relinked-toast.ts#LNN) | all back: "{n} links put back"; none back: "{n} links changed since and stay as text"; "link" and "stays" with 1 |`

*Added 2026-11-21 for 01a1fb96-ca21:* the value's entry adds no string. Its crumbs are the row's and the field's own names, and a crumb's tooltip is its label. So it adds no copy-audit row.

## 6. Verification

Run from `packages/desktop` unless noted. Unit tests only through `pnpm test:guarded <files>`. Before each run, wait for the EA15 lock to go (step 0).

| Command | Expect |
|---|---|
| `cd packages/org && node_modules/.bin/vitest run src/trash.test.ts` | passes, under 1 s |
| `pnpm test:guarded electron/main/services/trash-relink.test.ts electron/main/services/library-filing.test.ts electron/main/services/trash-view.test.ts electron/main/org-sync/trash-render.test.ts electron/main/org-sync/load-version.test.ts electron/main/services/activity-channels.test.ts src/lib/relinked-toast.test.ts src/services/history/history-store.test.ts electron/main/services/value-removal.test.ts electron/main/services/value-rebind.test.ts src/lib/paths.test.ts` | all pass, about 6 s (the last three added 2026-11-21 for 01a1fb96-ca21) |
| The six walk and writer files from step 10 | pass; about 105 s and 0.85 GB peak at 3bfab728 (248 tests), a little more with the third op and the second case |
| The five other walk importers from step 10 | pass; about 12 s at 3bfab728 |
| `pnpm typecheck` in packages/shared, packages/org, packages/desktop | clean |
| Scratch build: `node_modules/.bin/electron-vite build && node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=$SCRATCH/release` | builds in about 1 min. **Never into `release/`.** |
| `env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph node_modules/.bin/playwright test e2e/home-and-library.spec.ts e2e/trash-view.spec.ts e2e/property-value-editing.spec.ts --workers=1` | all pass, about a minute (property-value-editing added 2026-11-21 for 01a1fb96-ca21) |

- No full unit suite and no full e2e: these are items. The full suites run once a stage.
- Stop test apps by pid.
- Remove the scratch release and any worktree afterwards.
- The user's Aleph is relaunched by the main session.

## 7. LOAD_VERSION

It rises by one, 26 to 27 today (*revised 2026-11-21*: one more than whatever it is at build time). A load now builds `trash.unlinked` from `:TRASHED_MENTION:` and `:TRASHED_VALUE:`, and *(added 2026-11-21 for 01a1fb96-ca21)* `trash.value_from` from `:TRASHED_FIELD:`. A load before this read those lines as fields of the entry, and the corpus gains the shapes.

Cost: one rebuild behind the window at your next launch (E14's known cost), one for both items. No file written today holds the keys, so nothing is lost.

## 8. Risks and stop conditions

Stop and report in any of these cases:
- A mention's text changes in the round trip through the trash file: trailing spaces, `]]`, `:END:`, Unicode. The parse must keep the text whole.
- `kept-index.test.ts`, `document.test.ts` or `devices.test.ts` differ on anything beyond the new columns. That would mean the document's reader or applier special-cases `trash`, against what is read here (`columnsOf`, `writeSettings`).
- *Added 2026-11-21 for 01a1fb96-ca21:* `document.test.ts` or `kept-index.test.ts` differ on `value_from` alone, as two JSON texts of one record. That means a writer skipped `valueFromColumn`. Find the writer. Don't loosen the comparison.
- A walk test fails with the new ops on something these changes don't touch. Report the seed and step; don't fix around it.
- A load mints a fresh id for a dissolve's plain value node. It didn't at 3bfab728: the file wrote `:book: [[id:<plain>][Alpha]]` and the load kept that id.
- `load-version.test.ts` moves for any reason besides the columns and the corpus lines.
- *Added 2026-11-21:* the next free migration or `LOAD_VERSION` moves while you build (EA15b landing). Take the new numbers, and report it in As built.
- *Added 2026-11-21 for 01a1fb96-ca21:* the e2e harness's shown check (`useShownCheck`) flags the Trash after a rename of a value's row or field. That means decision 22's ids miss a write. Report it.
- *Added 2026-11-21 for 01a1fb96-ca21:* `removeValue` or `rebindValue` turns out to be reached with the value's row already gone, so `valueFromOf` reads nothing. Report the caller.

Known limits, said in the plan file:
- A node mentioned by thousands of rows writes a line per row into `trash.org`, and the document holds one row with the JSON. It is about 160 KB at 2,000 mentions, rewritten only when the trash file renders.
- An older Aleph on another Mac reads the new keys as fields. *(Added 2026-11-21:)* Its applier also writes only the trash columns it knows, so a trash record it writes back drops `unlinked` and `value_from` for that entry.
- Every `INSERT OR REPLACE INTO trash` in the services would wipe both columns if one ever re-trashed an entry. By reading, none reaches a trashed Library node or a trashed value's node today. The undo of the Trash's Restore is the one such path a user reaches, and decision 20 covers it.
- *Added 2026-11-21 for 01a1fb96-ca21:* the Trash re-reads on a rename of the row or the field (decision 22). It doesn't re-read on a rename of a page above the row, the same as every entry's path today.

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
10. The new ops join the shared walk, which every walk test runs.
11. *Added 2026-11-21 for 01a1fb96-ca21.* A value's entry says where it came from as a path of crumbs: "Library › Draft › status". That keeps the line every entry has. A sentence such as "from status on Draft" would add a string and a second way of saying where.
12. *Added 2026-11-21 for 01a1fb96-ca21.* Restore of such an entry still files the node in the Library, per your answer of 2026-11-20. So the line names where it came from, and Restore puts it in the Library. The rule of 2026-11-15 ("where it was deleted from, and where Restore puts it back") holds for every other entry.
13. *Added 2026-11-21 for 01a1fb96-ca21.* The field's crumb opens the row's page, where the field shows, so every crumb on a live line opens something.
14. *Added 2026-11-21 for 01a1fb96-ca21.* A row in the Trash too is still named, with its crumbs closed. A row gone for good falls back to the Library line.
15. *Added 2026-11-21 for 01a1fb96-ca21.* Two values of one text from two rows are two entries. Today they show as one with "2 copies".
16. *Added 2026-11-21 for 01a1fb96-ca21.* A value under an ad hoc key, a key no definition names, is recorded by its key, which shows as the field's crumb.
17. *Added 2026-11-21 for 01a1fb96-ca21.* Only the two removals your answers named write a row and field: a value removed, and a typed value a pick replaced.

## 10. Open questions

None. The one this plan had, rule 1's sentence on the trash file, was answered on 2026-11-21: approved as proposed, naming the value's line too. Step 13 writes it.

## Main files

*Added 2026-11-21: the header promised this list.*
- /Users/migueltavares/Documents/claude/aleph/packages/org/src/trash.ts
- /Users/migueltavares/Documents/claude/aleph/packages/org/src/parse.ts
- /Users/migueltavares/Documents/claude/aleph/packages/shared/src/types/block.ts
- /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/library-dissolve.ts
- /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/value-removal.ts
- /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/trash-view.ts
- /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/org-sync/trash-render.ts
- /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/org-sync/load.ts
- /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/org-sync/reload.ts
- /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/org-sync/corpus/trash.org
- /Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/TrashView.tsx
- /Users/migueltavares/Documents/claude/aleph/packages/desktop/src/components/Crumbs.tsx
- /Users/migueltavares/Documents/claude/aleph/packages/desktop/src/services/history/history-store.ts
- /Users/migueltavares/Documents/claude/aleph/packages/desktop/test-support/writer-workspace.ts

## As built

Not built yet.

