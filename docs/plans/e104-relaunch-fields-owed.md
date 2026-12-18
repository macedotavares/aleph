# E104: a relaunch settles the fields the last session owed in turns, and the Map's pins stop hearing them

Planned 2026-12-01 against main at e2ae6870. Ledger fix, no stage: no version raise, no tag, no `LOAD_VERSION` change, no change to the files.

## The cause, from the ledger and the code

The million's relaunch (`audit/results/1m-ea15b.json`, record `open, index kept`) held the main process 2,579 ms. For scale: a frame is 16 ms, a wait feels slow from about 100 ms, and the target for a hold is 250 ms or less. The longest statements in that record:

| Statement | Where it ran | ms | Rows changed |
|---|---|---|---|
| `UPDATE block_properties SET source = 'adhoc' … fields_owed …` | the open, before the window | 1,014 | 144,722 |
| `DELETE FROM block_properties WHERE block_id IN (… fields_owed …) AND NOT EXISTS (… values …)` | the open | 537 | 0 |
| `UPDATE block_properties SET source = 'tag' … fields_owed …` | the open | 207 | 0 |
| `COMMIT` (5 of its 6 in the open) | the open | 381 | |
| the pins' grouped read, 46 times | `get_inverse_relations`, the first page | 706 | |
| `SELECT id FROM blocks WHERE geo IS NOT NULL AND id IN (…)`, 46 times | the same call | 78 | |
| `SELECT block_id, MAX(place) FROM pin_changes GROUP BY block_id` | the same call | 64 | |

**Half one: the fields' settle runs whole, inside the open.** `fields_owed` is the log of nodes whose field rows the last session may have left in a state a fresh read of the files would not build (EA15b part 6). Earlier in the catalogue a tag was deleted from 45,901 rows. Each of those rows keeps its fields marked "given by a tag" for the rest of that session, so the field shows "No tag gives this field any more" and an undo still finds it. The next open turns those 144,722 field rows into plain fields. `settleOwedFields` (`services/tag-fields.ts`) does this in one transaction, called from `settleFieldSources` (`org-sync/compact.ts`) inside `openWorkspaceIndex` (`open-workspace.ts` ~417). It runs before `createWindow()` (`index.ts` ~572 to 582). The work grows with what the last session changed: about 38 µs a logged node at a million (1,758 ms over 45,901 nodes), and 32 µs at 100k (part 6: 148 ms for 4,598).

**Half two: the Map's pins log is written by that same settle.** `pin_changes` is the Map's log of notes whose pins may have moved. Migration v37's trigger `pin_changes_field_row` fires on every change of a field row's `source`, and logs the row's node twice:

```sql
CREATE TRIGGER pin_changes_field_row AFTER UPDATE OF source, block_id ON block_properties
  WHEN OLD.source IS NOT NEW.source OR OLD.block_id IS NOT NEW.block_id BEGIN
  INSERT INTO pin_changes (block_id, place) VALUES (OLD.block_id, 0), (NEW.block_id, 0);
END;
```

The pins read a field's source only as `bp.source != 'trashed'` (`place-pins.ts` `pairsSql`, v37's `PAIRS`). A change between `tag` and `adhoc` cannot move a pin. No code writes `'trashed'` into the column; only the schema's CHECK allows it. So the open's 144,722 row changes logged 289,444 pins rows naming 45,901 nodes. The first page's `settlePins` then settled them in 46 chunks of 1,000 (part 15), 872 ms in `get_inverse_relations`, and found nothing to change.

A small in-memory bench confirms the count (scratchpad, deleted after). 144,722 rows over 45,901 nodes, turned from `tag` to `adhoc`, log 289,444 pins rows naming 45,901 distinct nodes. With the narrowed trigger below they log 0, and the update took 42 ms in memory against 61 ms.

## 1. Goal and non-goals

**Goal.** A relaunch holds the main process 250 ms or less at every size, whatever the last session wrote. After a large write, the fields the last session owed are settled before the workspace serves, a chunk of nodes at a time, while the window shows its existing opening card. The first page read after a relaunch settles no pins the open logged.

**Non-goals.**
- An index from before migration v46 (the `all` mark) still settles every row once, whole, inside the open. It happens once per old index, and his has passed it.
- The `DELETE` of rows with no value reads the logged nodes' rows and finds none after a tag delete (537 ms at a million). After this fix that cost is spread over the turns, about 12 ms a turn. Logging such rows one by one is a change of its own.
- Whether a field's source needs storing at all, and the `!= 'trashed'` filters no stored value meets (findings below).
- E103's role hand-over and E107's catch-up memory. Other holds of the million's relaunch: the search nodes (E89), `list_calendar_days`, `list_file_nodes` (E106).
- The phone.

## 2. Decisions already made

1. **The pins hear a field's source only when it turns to or from `trashed`, or when the row moves to another node.** Migration v49 replaces `pin_changes_field_row`. Reason: this is the one test of a source the pins make. The log then names what can move a pin, and the 706 ms disappears where it starts.
2. **More than a turn of owed fields is settled before the open, in turns on the main process, behind the existing opening state.** Reason: the index the session serves stays what a rebuild makes (`kept-index.test.ts`), and the main process answers between turns. The hard rule (no half-usable state: block, and show progress) points here.
3. **The turns run on the main process.** The jobs process is left out. Reason: a turn is three statements on an otherwise idle process, about 40 ms at a million. A job forks a process for each run and opens the 2 GB index a second time. Staying out of the jobs process also leaves `open-job.ts` to E103.
4. **The settle is done before the window serves the workspace.** Reason: settling after the window appears would leave rows showing "No tag gives this field any more" for up to 2 s at a million. It would also need the log split by session: a node this session logs must not be settled by the last session's turn, or its own orphan label goes.
5. **The `tag`/`adhoc` rewrite stays at the next open. It is never done during the session.** Reason: the stored source is the "given by a tag when this session began" mark that the orphan label and undo read. Rewriting it in the session erases that. The writer's triggers watch `source`, so every file holding those rows would also be rendered again.
6. **A turn settles 1,000 logged nodes (`OWED_CHUNK`).** Reason: about 3.15 field rows a node, 38 µs a node at a million, so about 40 ms a turn. That is under the 100 ms budget for a slice.
7. **The gate is a read-only look at the log before the open (`owedWaiting`).** It answers yes when the log holds more than 1,000 nodes or any logged tag (`t`) or tag node (`x`). It answers no for `all`, for no log table, and for an index newer than this build. The first turn then runs inside the open, reading the logged tags in as their carriers and settling one chunk. The opening state appears only when nodes remain after that turn. Reason: a session that bound a field to a small tag never shows the card, and a quiet launch pays one read.
8. **One settle at two speeds.** `settleOwedFields` becomes "read the tags in, then chunks until none, in one transaction". The turns call the same two functions, each turn in its own transaction. `OWED`, `OWED_BLOCKS`, `BOUND_OWED_SQL` and the `OWED` branch of `settleStoredSources` are removed. Reason: one code path, held by one walk.
9. **A chunk's statements start from the chunk's ids with `CROSS JOIN`, as `BOUND_OWED_SQL` started from the log.** `settleStoredSources`' whole and `among` forms (reload, document) stay as they are. Reason: the plan cannot drift to reading a large tag's carriers whole, and the change stays local.
10. **No count is sent with the opening state.** The card reads "Getting the workspace ready…", its existing default. Reason: no new string; EA15d gives a count its unit.
11. **`opening` goes to the windows at once, on a switch too.** Reason: a window left on the closed workspace would call into nothing.
12. **A turn that fails is logged, and the open goes on and settles the rest inline, as today.** A switch or quit stops the turns. The connection closes, chunks already done stay done, and the rest stays logged for the next open.
13. **No `LOAD_VERSION` raise and no new digest.** Reason: `load-version.test.ts` digests tables only (`sqlite_master` tables), and v49 changes one trigger.
14. **One worktree, `.claude/worktrees/e104`.** Reason: E107 builds in `.claude/worktrees/e107`.
15. **The e2e spec reads the fields through IPC (the window's own call into the main process) after `ws.relaunch()`.** Reason: 1,100 rows put the target row outside the Library's rendered window. The call is what the window renders from.

## 3. Ordered steps

Paths are under `packages/desktop/electron/main/` unless a step says otherwise. Run every command in the worktree's `packages/desktop`.

**Step 0. Worktree.** `git worktree add .claude/worktrees/e104 -b e104 main`, then `bash packages/desktop/scripts/worktree-deps.sh`. Check: `pnpm typecheck` is clean. Before each step's check, merge main.

**Step 1. The pins' trigger (migration v49).** Executor: opus, effort high.
- Test first, in `services/place-pins.test.ts`:
  - New case `'a field’s source turned between tag and adhoc logs nothing for the pins'`. Make a note with a field value naming a place (as case 4 of the walk does), call `settlePins(db)`, then `UPDATE block_properties SET source = CASE source WHEN 'tag' THEN 'adhoc' ELSE 'tag' END WHERE id = ?`. Expect `SELECT COUNT(*) FROM pin_changes` to be 0, and `kept(db)` to equal `fromScratch()`. It fails before the migration (2 rows).
  - New case `'a field turned to or from trashed still logs its note'`. The same note: `source = 'trashed'`, then back. After each, `pin_changes` is above 0, and after `settlePins` `kept(db)` equals `fromScratch()`.
  - The walk gains a tenth write. `Math.floor(r() * 9)` becomes `Math.floor(r() * 10)`. `case 9` sets the note's field row (`fieldRowId(n, field)`) to `'tag'`, `'adhoc'` or `'trashed'` by `r()`. The walk gets an explicit timeout of `20_000` as its third argument. Reason: on 2026-12-01 it ran 5.06 and 5.25 s against vitest's 5 s default and failed by timeout alone on main.
- `db/migrations/v49.ts` (new), listed last in `db/migrations/index.ts`. Its header says why (the text of half two above, shortened):
  ```ts
  export function v49(db: Database): void {
    db.exec(`
      DROP TRIGGER IF EXISTS pin_changes_field_row;
      CREATE TRIGGER pin_changes_field_row AFTER UPDATE OF source, block_id ON block_properties
        WHEN OLD.block_id IS NOT NEW.block_id OR (OLD.source = 'trashed') IS NOT (NEW.source = 'trashed') BEGIN
        INSERT INTO pin_changes (block_id, place) VALUES (OLD.block_id, 0), (NEW.block_id, 0);
      END;
    `)
  }
  ```
- `place-pins.ts` header: one sentence that a field's source is heard only as it turns to or from `trashed` (v49).
- Check: `pnpm test:guarded electron/main/services/place-pins.test.ts electron/main/db/index.test.ts electron/main/org-sync/load-version.test.ts electron/main/services/fields-owed.test.ts` passes. `load-version.test.ts` passes with no new digest. `pnpm typecheck` is clean.
- Commit: `fix(pins): a field's source logs the Map's pins only when it turns to or from trashed (E104, migration v49)`.

**Step 2. The settle by chunks.** Executor: opus, effort high.
- Tests first:
  - `services/fields-owed.test.ts`:
    - The walk's `settleOwedFields(db)` becomes `settleOwedFields(db, 1 + (step % 3))`. This uses no `random()`, so the walk's writes stay as they are.
    - New case `'the log settled a turn at a time, each its own transaction, leaves what one settle leaves'`. Load `source()`. Delete a tag carried by several rows (`deleteTag`), bind a field to another tag (`addTagProperty`), and change an Extends (`setTagExtends`). Then `expandOwedFields(db)`. Expect `logged()` to hold only `b` rows. Then `while (settleOwedChunk(db, 2)) {}`. Expect `logged()` to be `[]` and `left()` to be 0.
    - Both fail before the code: `expandOwedFields` and `settleOwedChunk` do not exist, and `settleOwedFields` takes one argument.
  - `org-sync/kept-index.test.ts`: new case `'after a tag is deleted from more rows than a turn of the open settles'`. In the first session, inside one `ctx.db.transaction`: a definition (`createPropertyDefinition(ctx, 'stage', 'text', false)`), bound to `project` (`addTagProperty`). Then 1,100 rows under Home (`createBlock`), each given `project` (`addTag`) and a value (`addPropertyValue` with `fieldRowId`). Then `deleteTag(ctx, 'project')`. Expect `path` `kept` and `expectSame(kept, rebuilt)`. It passes before; it is a guard.
  - `statement-scans.test.ts`, in `describe('an open on the kept index')`: new case `'a turn of the owed fields reads no large table whole'`. On the describe's fixture, take a tag off two rows, call `expandOwedFields(db)`, then `settleOwedChunk(db, 1)` until false, under the describe's recorder. Expect no whole read. It fails before (no such export).
- `services/tag-fields.ts`:
  - Add `export const OWED_CHUNK = 1_000`, with a comment: the logged nodes a turn settles; about 40 ms at a million.
  - Add `BOUND_CHUNK_SQL`: `BOUND_OWED_SQL` with its first table `json_each(@chunk) o` and its join `bp.block_id = o.value`. Remove its `WHERE o.kind = 'b'`.
  - Add `export function expandOwedFields(db)`: `readInTagCarriers(db)`, then `DELETE FROM fields_owed WHERE kind IN ('t', 'x')`. In the caller's transaction when there is one, its own otherwise.
  - Add `export function settleOwedChunk(db, max = OWED_CHUNK): boolean`, in the caller's transaction or its own:
    - `ids` = `SELECT id FROM fields_owed WHERE kind = 'b' LIMIT ?` (pluck). Empty: return false.
    - `chunk = JSON.stringify(ids)`.
    - `DELETE FROM block_properties WHERE block_id IN (SELECT value FROM json_each(@chunk)) AND ${NO_VALUE}`.
    - The two source updates of today's `OWED` branch, with `block_id IN (SELECT value FROM json_each(@chunk))` and `BOUND_CHUNK_SQL`.
    - `DELETE FROM fields_owed WHERE kind = 'b' AND id IN (SELECT value FROM json_each(@chunk))`.
    - Return `EXISTS (SELECT 1 FROM fields_owed WHERE kind = 'b')`.
    - Comment: the chunk's writes find their node still logged, so they log nothing new.
  - `settleOwedFields(db, chunk = OWED_CHUNK)`: the same early return. In its transaction: with `all`, `settleEveryField(db)`. Otherwise `expandOwedFields(db)`, then `while (settleOwedChunk(db, chunk)) {}`. Then `DELETE FROM fields_owed`, as today.
  - Remove `OWED`, `OWED_BLOCKS`, `BOUND_OWED_SQL`, and the `OWED` branch and type of `settleStoredSources`.
- Check: `pnpm test:guarded electron/main/services/fields-owed.test.ts electron/main/org-sync/kept-index.test.ts electron/main/statement-scans.test.ts electron/main/services/tag-deletion.test.ts electron/main/org-sync/reload.test.ts electron/main/document/document.test.ts` passes. `FIELDS_SEEDS=300 pnpm test:guarded electron/main/services/fields-owed.test.ts` passes (about 25 s). `pnpm typecheck` is clean.
- Commit: `refactor(fields): the fields the last session owed settle a chunk of nodes at a time (E104)`.

**Step 3. The turns before the open.** Executor: opus, effort high.
- Test first, `open-settle.test.ts` (new). Copy `sessionOn` and `ready` from `open-offload.test.ts`, passing `undefined` for the jobs host. The fixture helper `owe(s, rows)`: in the first session's ctx, the step 2 kept-index fixture with `rows` rows, then `deleteTag`, then `s.close()`. Cases:
  1. `'a relaunch owing more nodes than a turn answers at once with the opening state, and serves once the turns have settled them'`. 1,100 rows. A new session's `open` returns with `getStatus().status === 'opening'` and `getCtx()` null. After `ready`: `fields_owed` is empty, `pin_changes` is empty, and a row's field reads source `adhoc` through `getBlockProperties`. `settleEveryField` in a transaction that is rolled back changes 0 rows (`total_changes()`). The heard statuses go `opening`, then `ready`, with no `progress`. Fails before (ready on return).
  2. `'a relaunch owing a turn or less opens in one go'`. 900 rows: ready on return, never `opening`, and the log empty. A guard.
  3. `'a switch during the turns stops them and lets the lock go; the next open settles the rest'`. 1,100 rows. `open` the first folder, then at once `open` another folder (built as `open-offload.test.ts` builds `other`). A second session then opens the first folder: ready, and the log empty. Fails before (no `opening`).
  4. `'owedWaiting reads the log alone'`. On an index from `openDatabase`, with straight inserts into `fields_owed`: empty gives false; 1,001 `b` gives true; 1,000 `b` gives false; one `t` gives true; `all` with 5,000 `b` gives false. A folder with no index gives false.
- `open-settle.ts` (new). Header: E104, this plan, and what the turns keep. It exports:
  - `owedWaiting(dir: string): boolean`, as `rebuildNeeded` reads: `join(dir, DB_FILENAME)` read-only, `fileMustExist`, every error false, closed in `finally`. False when `user_version > INDEX_VERSION`, when `fields_owed` is not in `sqlite_master`, or when `kind = 'all'` exists. True when `kind IN ('t','x')` exists, or when `SELECT COUNT(*) FROM (SELECT 1 FROM fields_owed WHERE kind = 'b' LIMIT OWED_CHUNK + 1)` exceeds `OWED_CHUNK`.
  - `startOwedSettle(dir: string): RunningJob | null`:
    - `openDatabase(dir)` (a throw goes to the caller).
    - First turn, timed: `expandOwedFields(db)`; `total` = count of `b`; `more = settleOwedChunk(db)`.
    - When `!more`: `db.close()`, log, return null.
    - Otherwise return `{ done, stop }`. `done` is a `Promise<JobResult>`. Each later turn runs on `setImmediate`. A turn that returns false closes the db, logs, and resolves `{ ok: true }`. A throw closes the db and resolves `{ ok: false, error: stack }`. `stop()` marks it stopped, closes the db at once (no turn runs between turns), and resolves `{ ok: false, error: 'stopped' }`.
    - The one log line, printed whenever it ran: `` [startup] the fields the last session owed: ${total} nodes settled in ${turns} turns over ${ms} ms, the longest ${longest} ms ``.
- `workspace-session.ts`, in `open()`, after the jobs branch's closing `}` (~line 600) and before `const load = …`:
  - When `handed === null && request.rebuild !== true && owedWaiting(dir)`: `try { run = startOwedSettle(dir) } catch (err) { console.error('[startup] the fields the last session owed could not be settled before the open; the open settles them:', err) }`.
  - When `run !== null`, mirror the job branch:
    - `const token = {}; opening = { token, run, lock, folder }; status = { path: homePath, dir: next.dir, status: 'opening' }; onStatus(statusNow())`.
    - `void run.done.then(result => { … })`, in this order:
      - token check;
      - `const o = opening; opening = null`;
      - on `!result.ok && result.error !== 'stopped'`, `console.error('[startup] the turns of the fields owed failed; the open settles the rest:', result.error)`;
      - on `'stopped'`, return;
      - `heldLock = { folder, release: o.lock.release }`;
      - `try { open(next, {}) } catch (err) { console.error('[startup] the workspace failed to open after the turns of the fields owed:', err) }`;
      - release a `heldLock` still held;
      - `onStatus(statusNow())`.
    - `return`.
  - Comment: the continuation re-enters with the lock (`handed`), which skips both gates, and the open finds the log empty.
- `packages/desktop/e2e/relaunch-owed-fields.spec.ts` (new). The text is `ONE_PROPERTY_ONE_TAG` with its `*** Write the thing  :task:` heading and drawer repeated 1,100 times. Each copy gets its own `:ID:` (`aa000000-0000-4000-a000-0002${String(i).padStart(8, '0')}`) and title `Write the thing ${i}`. All of them name the one `in progress` node. Flow:
  - `launchWith(text)`;
  - `delete_tag` `task` through `window.aleph.invoke`, then a wait for the save (the 900 ms pattern of `tag-deletion.spec.ts`);
  - `get_block_properties` on row 1 reads `status` as `trashed`;
  - `ws.relaunch()`;
  - the sidebar is up, and `get_block_properties` on row 1 reads `status` as `adhoc`.
  - A guard of the outcome through the turns.
- Check: `pnpm test:guarded electron/main/open-settle.test.ts electron/main/open-offload.test.ts electron/main/open-workspace.test.ts electron/main/open-heap.test.ts electron/main/workspace-jobs.test.ts` passes. `pnpm typecheck` is clean.
- Commit: `perf(open): a relaunch owing more than a turn of fields settles them in turns behind the opening state (E104)`.

**Step 4. The probe reads the turns and the pins.** Executor: opus, effort medium.
- `packages/desktop/audit/relaunch.spec.ts`. `Launch` gains:
  - `owed: { nodes, turns, ms, longest } | null`, parsed from the last `[startup] the fields the last session owed:` line in `s.run.log` after the relaunch (null when the launch printed none);
  - `pins: number`, the ms of every statement on `index.db` in the open's record whose SQL holds `pin_changes` or `place_notes`, in any scope;
  - `heap: m.memory?.live?.main`.
- The header's usage line names the two larger sizes.
- Check: `pnpm typecheck` is clean.
- Commit: `chore(audit): the relaunch probe reads the owed fields' turns, the pins' settle and the heap`.

**Step 5. Build, e2e, probes, docs.** Executor: opus, effort medium.
- Run Verification below.
- `docs/efficiency-audit.md`: E104's heading gets *(fixed 2026-12-…)*, with the cause, the fix and the measured table. The rows `open, index kept (a relaunch)` in the two EA15b tables get "since E104" notes.
- `docs/engine.md`, Launch, reload and the kept index, after "…holds each trigger by its own write.":
  > When the log holds more than a turn's nodes (`OWED_CHUNK`, 1,000) or a tag to read in, the session settles it before the open, in turns (`open-settle.ts`, E104). The first turn reads the logged tags in as their carriers and settles a chunk, inside the open. The rest go a chunk a turn, each in its own transaction, the window showing the opening state, and the open then finds the log empty. A turn settles a node's rows or leaves it logged, so a switch or a quit between turns leaves the rest for the next open. The Map's pins hear a field's source only when it turns to or from `trashed`, the one source they read (migration v49).

  In the rules list's "Tests for what a load can't rebuild", add: "`open-settle.test.ts` holds the turns: a relaunch owing more than a turn shows the opening state, then serves an index the settle of every row leaves alone."
- `docs/testing.md`: the relaunch probe's row gains 500k and a million, with their times.
- This plan: a "Built" section with the measured table and what differed.
- Commit: `docs(e104): a relaunch settles the fields owed in turns; measured`.
- File for the main session (never in code): the findings below.

## 4. Verification

**Tests written with the change, and which fail before it:**

| Test | Before the fix |
|---|---|
| `place-pins.test.ts`, source tag/adhoc logs nothing | fails (2 rows logged) |
| `place-pins.test.ts`, to or from trashed still logs; the walk's tenth write | passes (guards) |
| `fields-owed.test.ts`, the walk in chunks; a turn at a time | fails (functions missing) |
| `statement-scans.test.ts`, a turn reads no large table whole | fails (function missing) |
| `kept-index.test.ts`, 1,100 rows after a tag delete | passes (guard) |
| `open-settle.test.ts` cases 1 and 3 | fail (ready on return, no opening) |
| `open-settle.test.ts` cases 2 and 4 | 2 passes (guard), 4 fails (missing) |
| `e2e/relaunch-owed-fields.spec.ts` | passes (guard of the outcome) |

**Commands, the project's way** (`docs/testing.md`; in the worktree's `packages/desktop`; nothing else heavy running):

| Run | Command | Expect | Takes |
|---|---|---|---|
| Unit | `pnpm test:guarded electron/main/services/place-pins.test.ts electron/main/services/fields-owed.test.ts electron/main/open-settle.test.ts electron/main/org-sync/kept-index.test.ts electron/main/statement-scans.test.ts electron/main/open-offload.test.ts electron/main/open-workspace.test.ts electron/main/open-heap.test.ts electron/main/org-sync/load-version.test.ts electron/main/db/index.test.ts electron/main/services/tag-deletion.test.ts electron/main/services/take-away.test.ts electron/main/services/write-line.test.ts electron/main/org-sync/reload.test.ts electron/main/document/document.test.ts electron/main/document/devices.test.ts electron/main/workspace-jobs.test.ts electron/main/change-sets.test.ts` | all pass | about 4 min, estimated |
| The walk, longer | `FIELDS_SEEDS=300 pnpm test:guarded electron/main/services/fields-owed.test.ts` | passes | about 25 s |
| Types | `pnpm typecheck` | clean | about 1 min |
| Scratch build | `node_modules/.bin/electron-vite build && node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=$SCRATCH/release`, then move `Contents/Resources/models` out of the bundle and check it is gone (the harness refuses a build that holds it) | `Aleph.app` in the scratchpad | about 2 min |
| E2E | `env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph node_modules/.bin/playwright test e2e/relaunch-owed-fields.spec.ts e2e/index-outlives-launch.spec.ts e2e/tag-deletion.spec.ts e2e/tag-removal.spec.ts e2e/adhoc-properties.spec.ts e2e/derived-fields.spec.ts --workers=1` | all pass; a failure that fails alike on main's build is reported and left | about 4 min |
| Probe 28k, 56k, 100k | under the measuring lock (`/private/tmp/claude-501/aleph-ea15-measuring.lock`): `AUDIT_INDEX_MINUTES=0 ALEPH_AUDIT_PROFILE=1 AUDIT_SPEC=relaunch.spec.ts AUDIT_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph AUDIT_WORKSPACE=<grown> AUDIT_LABEL=e104-28k pnpm efficiency`; folders grown from `~/.aleph-budgets/small` with `pnpm grow-workspace --from ~/.aleph-budgets/small --blocks 25000` / `56000` / `100000 --out $SCRATCH/…` | the targets below | about 5.5 min each |
| Probe 500k, 1M | the same, grown to `500000` and `1000000`, each alone on the Mac with 4 GB or more free | the targets below | about 20 and 40 min, estimated |

**Targets, read from each probe line.** "Today" is the last measure after a large tag delete. "Turns, est." is the time the opening card can show, estimated from 38 µs a node; it is an estimate until measured.

| | 28k | 56k | 100k | 500k | 1M |
|---|---|---|---|---|---|
| Today, the hold | 218 ms | 275 ms | 327 ms | 1,174 ms | 2,579 ms |
| Target, the hold, every launch | 250 ms or less (restated, below) | 200 or less | 200 or less | 250 or less | 250 or less |
| `owed` at the launch after the tag's delete: nodes; turns | about 1,250; 2 | about 2,900; 3 | about 4,600; 5 | about 23,000; 23 | about 46,000; 46 |
| Turns, est. | under 50 ms | about 0.1 s | about 0.2 s | about 1 s | about 2 s |
| `owed.longest` (a turn, the first included) | 100 ms or less at every size | | | | |
| `pins` at every launch | under 5 ms (872 ms today at 1M) | | | | |
| `heap` (main, live after a collection) | within 5 MB of the quiet launch's at each size; under 20 MB at 1M (14.5 MB today) | | | | |
| Quiet launches | 0 rows written, 0 large tables read whole, `owed` null, hold as part 6 (171 to 190 ms) | | | | |

**The 28k target, restated 2026-12-02** (the coordinator's word, after the executor's stop): 250 ms or less, the project's line. This plan had 200. The quiet open holds about 170 ms at 28k, and decision 7 runs the first turn inside the open, so about 200 ms cannot be reached there by design. The sizes that decide are 100k and up.

Hold the lock for every build, test and probe, each in its own command. Read the counts first. A hold taken while another worker ran is taken again.

## 5. Risks and stop conditions

Stop and report on any of these:
- **A seed of the fields walk leaves a row to settle**, at any chunk size or seed count. Report the line it prints. Do not widen a trigger to pass it.
- **The pins walk fails for a seed** with the tenth write. Report the seed and step. If it fails by timeout alone at 20 s, report the time.
- **`kept-index.test.ts`, `reload.test.ts`, `document.test.ts`, `devices.test.ts`, `write-line.test.ts` or `open-offload.test.ts` fails.** Change no existing assertion.
- **`load-version.test.ts` asks for a new digest.** The plan assumed triggers are outside the digest. Report.
- **`statement-scans.test.ts` reports a large table read whole** in a turn, or in the open's inline settle. Report the plan line. A `json_each` start that the planner reorders counts.
- **A turn passes 100 ms in the probe**, or the hold passes its target on a quiet Mac. Report the profile's stretch: a turn's commit that runs SQLite's own checkpoint can cost tens of ms at a million.
- **`open-settle.test.ts` case 3 leaves the lock held**, or a second session cannot open the folder.
- **Main moved `workspace-session.ts`'s `open()`, `open-workspace.ts`, `tag-fields.ts` or the migrations list.** Merge, and run the step's check again. If main gained a `v49`, take the next number and rename the file, the function and every mention.
- **E103's or E107's work lands on main and conflicts in `workspace-session.ts`.** Merge; stop if the merge changes either plan's behaviour.
- **The measuring lock is held by another run.** Wait; never run a probe beside another.
- **The first open of a probe keeps the window working for minutes on a quiet Mac.** The model is still in the build: move it out and run again.

Files the three runs share:
- `packages/desktop/electron/main/workspace-session.ts`. E104 adds a branch in `open()` (~line 600). E103 changes `roleHooks` (~617 to 697) and `requestOrgSync` (~3516). E107 changes `logStep` (~1936).
- `docs/engine.md`, `docs/efficiency-audit.md`: all three.
- `docs/testing.md`: E103 and E104.
- `open-job.ts` is E103's alone; E104 leaves it untouched.
- Neither E103 nor E107 adds a migration; E104 takes v49. The empty-rows build adds none either.

## 6. States and motion

Nothing new is drawn, and no string is added or changed.
- **A launch or a switch whose last session owed a turn or less** (most sessions): as today.
- **A launch whose last session owed more** (a tag deleted from more than about 1,000 rows, or a field bound to such a tag): the window appears at once, with the existing card ("Opening <name>…", "Getting the workspace ready…"), then the workspace.
  - At 28k to 100k the turns end within about 0.2 s, usually before the window's first paint, so the card is rarely seen.
  - At a million the card shows for about 2 s, where today nothing appears for 2.6 s.
- **A switch to such a workspace:** the card replaces the workspace for the turns' time, as a rebuild's does. At 28k it is a brief card, under 50 ms.
- **Motion:** none. The card's text is static (`WorkspaceOpening.tsx`), and the swap to the workspace is the existing one.

## 7. Executor model and effort

Opus at high effort for steps 1 to 3, medium for steps 4 and 5. Reason: the open's re-entry with the lock, the stop on a switch, and the chunked settle's equivalence each break without a visible symptom when slightly wrong. The walks catch the settle; only careful reading catches the lock.

## 8. Findings for the main session to file

- `place-pins.test.ts`'s walk took 5.06 and 5.25 s against vitest's 5 s default on 2026-12-01 (load average 2 to 3.5) and failed by timeout alone on main. Step 1 gives it 20 s.
- No code writes `'trashed'` into `block_properties.source`. The reads `source != 'trashed'` in the pins, `document/applier.ts`, `document/reader.ts` and `trail-graph.ts`, and the schema's CHECK, may be dead. To verify, then clean up as an item of its own.
- The settle's `DELETE` of rows with no value reads every logged node's rows (537 ms at a million, deleting none). A log of rows that may have lost their last value would read only those.

## 9. Open questions

None. No option here changes what Miguel's workspace holds. The one visible change, the opening card for about 2 s at a million after a large tag delete, follows his rule on blocking with progress.

## Built (2026-12-02)

Built on branch `e104` in `.claude/worktrees/e104`, from main at 3c22b14f: 0bb4192e (step 1, migration v49), 93c21368 (step 2), 067ff6bb (step 3), 6df46c52 (the open after the last turn a task later), b42914c4 and 2d6490c7 (step 4), aca1cc32 (`docs/engine.md`), and this commit. E104 is improved: the million's hold is past 250 ms.

**Measured** with `audit/relaunch.spec.ts` on a scratch build with the model set aside, each size alone on the Mac, its folder grown from `~/.aleph-budgets/small` and deleted after its run. The launch after the largest tag's delete:

| | 28k | 56k | 100k | 500k | 1M |
|---|---|---|---|---|---|
| The hold, before → after, ms | 218 → 159 | 275 → 195 | 327 → 213 | 1,174 → 249 | 2,579 → 804 |
| Target, the hold | 250 (restated) | 200 | 200 | 250 | 250 |
| Met | yes | yes | no, by 13 ms | yes | no |
| `owed`: nodes; turns | 1,276; 2 | 2,551; 3 | 4,676; 5 | 22,951; 23 | 45,901; 46 |
| The turns, ms | 38 in their statements | 75 in their statements | 144 in their statements | 1,632 | 4,814 |
| `owed.longest`, ms (target 100) | not read | a turn 50 in the profile | a turn 59 in the profile | 82 | 271, the first, cold |
| `pins`, ms (target under 5) | 0 | 0 | 0 | 0.2 | 0.2 (872 before) |
| `heap`, MB (main, live) | 43.2 to 43.4 | 71.1 to 71.6 | 117.4 to 118.4 | 15.3 | 15.3 to 15.4 |
| Quiet launches: hold, ms | 163 to 168 | 166 to 172 | 169 to 174 | 178 to 212 | 192 to 507 (507 the first, cold) |

Every quiet launch wrote no row and read no large table whole, `owed` null; the launch after the delete read no large table whole. The heap after the delete is within 1 MB of the quiet launches' at each size.

**What differed from the plan.**
- **The 28k target** was restated from 200 to 250 ms (above, after the targets). Before the open after the last turn was given a task of its own, the 28k hold was 225 and 228 ms in two runs.
- **The open after the last turn runs a task later** (6df46c52, the coordinator's word after the first stop). The turns answered in the task of their last turn, and the session's continuation ran in that task's microtasks, so the last turn and the whole open held the main process as one stretch, 81 ms at 28k. `open-settle.test.ts` holds a task between them.
- **The probe reads the turns from the open's statements** when their line is missing (2d6490c7). The turns print their line during the open, before Playwright hands the probe the app's output, so at 28k to 100k, where the turns end before the window, the log never holds it. The nodes and turns then come from the log's chunk delete, and the longest turn is not read. At 500k and a million the line arrived.
- **The kept-index guard's values name a node.** As written, each row held a text value with no node (`addPropertyValue(…, 'step i', null)`); the file writes it as a bare heading under the field, which a load builds as a node, so the kept index differed from a rebuild on main already, with or without the tag delete. The fixture's values name one node, as the e2e fixture's do. The definition's type is `free`: `text` is no type in the code.
- **`open-settle.test.ts`'s fixture settles the first session's pins** before it closes: its 1,100 values left 2,200 rows in `pin_changes`, which "the log of pins is empty" would have read as the open's.
- **The turns log through `console.warn`**: the lint allows a new file warn and error alone. The session's branch is a helper, `settleOwedFirst`, so `open()` gains no branch of its own.
- `settleOwedChunk` runs its statements through the statement cache.

**What it leaves** (for the backlog).
- At 100k the hold is the quiet open (about 170 ms) and the first turn inside it.
- At a million the 804 ms hold is the window's first reads after the open, cold after the turns' writes: `list_calendar_days` 324 ms and `list_file_nodes` 264 ms (E106). A warm quiet launch reads them in 78 and 25.
- A turn at a million takes about 105 ms, past decision 6's estimate of 40: its `COMMIT` about 26 ms, the `DELETE` of rows with no value about 28 ms, the source update about 33. The card shows about 4.8 s at a million. This plan estimated 2.
- `deviceIdentity` runs a process for the computer's name at every open (about 11 ms at 28k).
- `open-workspace.ts` still settles the log inline after the compaction of unwritten blocks (`settleOwedFields(kept)`), by design of part 6.
- The quiet launch at a million reads `DELETE FROM block_search_queries WHERE block_id NOT IN (…)` for 104 ms cold and 7 to 30 warm.
- `change-sets.test.ts`'s case "after a view set, its field renamed and made to collide, the field trashed, and the view cleared (V1)" fails on main at 3c22b14f too.
- `addPropertyValue` with a text and no node leaves a kept index that differs from a rebuild.
- The audit harness loses the app's lines printed before `electron.launch` returns, every relaunch's `[startup] … index kept` among them.
- Section 8's findings stand.
