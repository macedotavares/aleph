# E105 and E106: the Graph's hold at a million, and the file nodes' list

Planned 2026-12-01 against main at c67e9565. Fixes E105 and E106 in `docs/efficiency-audit.md`. Desktop only. One migration (v50, E106). No `LOAD_VERSION` change, no version raise, no tag (ledger fixes with no stage). Two halves, in this order: E105 (steps 1 to 4), then E106 (steps 5 to 7). One worktree, `.claude/worktrees/e105-e106`.

Scales used below: a frame is 16 ms. A wait feels slow from about 100 ms. The target for a hold of the main process (the process that answers every call from the window) is 250 ms or less. Copying through the pipe between the two processes runs near 1 GB a second, so 11 MB takes about 11 ms and 122 MB would take about 120 ms.

## What the ledger says, and what the code and two small benches say

### E105 (the Graph at a million)

The ledger (`audit/results/1m-ea15b.json`, gesture `the Graph`, 1,002,812 blocks): `open_graph` answers in 19 ms with 125,332,219 "bytes out"; the main process was held 869 ms; `save_graph_places` ran 12 calls, 913 ms in all; the Graph's layout wrote 230,929 places, one statement each (`INSERT INTO graph_layout`, 416 ms).

**The 122 MB is the harness's count of JSON text. The bytes sent are about a tenth of it.** `size()` in `electron/main/audit.ts` is `JSON.stringify(value).length`. The reply holds 53 byte arrays (15 chunks of nodes, 38 of edges, 16,384 slots each). JSON writes every byte of an array as `"123456":255,`, about 11 characters a byte. Check on the numbers: 15 node chunks of 262,144 bytes plus 38 edge chunks of 196,608 bytes is 11,403,264 bytes. A bench in the scratchpad (those 53 chunks with graph-like values) stringified to 123,528,464 characters (ledger: 125,332,219), a ratio of 10.8. The real answer at a million is about 11.4 MB. The call takes 19 ms. Electron carries typed arrays as raw bytes (structured clone) and writes no JSON; `structuredClone` of the same 53 chunks took 2 ms in the bench.

**The same count is part of the hold.** `auditCall` and `patchIpc` each run `size(value)` on the reply, on the main process, inside the gesture: the bench's `JSON.stringify` of the 53 chunks took 514 ms, twice per call. This fits the ledger's holds at each size: 239 ms at 100k (31 M characters), 442 ms at 500k (64 M), 869 ms at a million (125 M). Production never runs it (`auditCall` returns at once with the audit off).

**The rest of the hold is real.** The window sends a layout run's places in batches of 20,000 (`SAVE_BATCH`, `GraphView.tsx`) all at once, with no wait between them (`savePlaces`: `void localDataService.saveGraphPlaces(...)` in a loop). At a million that is 12 calls queued together on the main process, 76 ms each in the audit's count (913 ms in all), so the process cannot answer anything else between them. Inside a call, `saveLayout` (`electron/main/services/graph-kept.ts`) runs one `INSERT … ON CONFLICT` per place (20,000 statements a call, 230,929 at a million). Bench of that loop alone, in memory, 231k places in 12 calls of 20,000: 189 ms in all with the per-row trigger `graph_layout` carries (worst call 18 ms), 100 ms without it. One `json_each` statement per call takes the same time (174 ms with the trigger). So the loop's SQL is cheap on its own. The audit's per-statement timing and bookkeeping make 230,929 statements cost 416 ms plus the unaccounted rest. A constant number of statements a call removes that, and is what E84's plan already does for a drop.

**What this means for EA14's design.** The design keeps the graph as chunks of numbers: 16 bytes a node, 12 bytes an edge. Its own million (1,002,120 nodes, 1,999,840 edges, `docs/plans/ea14-the-graph-at-a-million.md`) is 16 MB plus 24 MB, 40 MB, opened in the window in 24 to 26 ms. The grown million of the catalogue holds fewer nodes (230,929 placed), so 11.4 MB. The send needs no fix: no staging, no parts. Its size is wrongly counted, and that count held the process.

### E106 (`list_file_nodes`)

The ledger: at a second computer's join the call ran 541 ms (595 ms and 544 ms in two later runs), 68 ms at a relaunch (pages warm); at 500k 277 ms; at 100k 2 ms. The window waits for it before it paints anything (`FileNodesProvider` in `src/contexts/FileNodesContext.tsx` returns `null` until `list_file_nodes` and `list_clipping_ids` answer) and reads it again 400 ms after each change to file links, clippings or link nodes.

The plan of the statement was read on 2026-11-29: `idx_block_links_kind` finds the file links, covering, and each one's block is then read by its id to get its text (the label sits inside the text), then the trash is checked by its index. It is the best plan the tables allow. The cost is the count: 7,236 file nodes at a million, each a block read from a page not in memory (75 µs a row cold, 9 µs warm), and each text matched by a regular expression in JavaScript.

The path of each file node is already in the index (`block_links.target`); its label and its "no kind of its own" test need the block row. From scratch, the list of file nodes is a small kept table beside the links, filled by triggers from the same text, as the engine keeps `list_rows` and `value_fields`. The read is then the table whole: a bench with 7,236 rows, in memory, read in 1.4 to 2.0 ms with the trash check. Cold, the table is about 0.8 MB (7,236 rows of about 110 bytes), roughly 200 pages in key order, where today's read touches 7,236 scattered pages.

## 1. Goal and non-goals

**Goal.**
- E105: the Graph gesture holds the main process 250 ms or less at every size, and the ledger counts the Graph's answer by its bytes (about 11 MB at a million).
- E105: a layout run's places are saved in a constant number of statements a call, one call at a time.
- E106: `list_file_nodes` answers in 10 ms or less at every size, cold or warm.

**Non-goals.**
- Staging, compressing or cutting the Graph's open. Reason above: 11.4 MB in 19 ms.
- The layout's table (`graph_layout`) as chunks of bytes with no row a place. It would remove the 231k row writes from the index and rework the places files' joins (`graph-places.ts`) and E84's `saveSettled`. Its cost is a migration and a second rewrite of code E84 is changing. After step 3 the layout costs 100 to 190 ms in all at a million, spread across turns that each hold about 20 ms, so nothing waits on it. It becomes a candidate if a later measure shows the layout's total matters.
- The per-row trigger on `graph_layout` (`LAYOUT_CHANGED`, `graph-places.ts`): E84 owns it.
- The rest of a second computer's join: the Calendar's days (`list_calendar_days`, 741 ms, part 19) and the search nodes (E89). The join as a whole may still pass 250 ms after E106.
- E103's role hand-over, E104's relaunch, E107's catch-up.

## 2. Decisions already made

1. **E84 is on main before step 2.** Reason: E84 rewrites `savePlaces` and `endMoving` in `GraphView.tsx`, `GraphPlaces` in `packages/shared/src/types/graph.ts`, and splits `saveLayout`'s chunk loop into `patchNodeChunks`. This plan builds on those; done first, either plan would be rebased by the other. This plan lifts E84's line "the whole layout run's save path stays" (its non-goals) on the evidence above.
2. **E104's migration v49 is on main before step 5.** Reason: `MIGRATIONS` is a positional list; v50 cannot sit without v49. Steps 1 to 4 do not need it.
3. **The audit counts a typed array or a buffer by its byte length** (`size()` moves to `electron/main/audit-size.ts`, a pure file with a test). Reason: IPC carries binary as binary; counting its JSON text overstates it 11 times and costs the process 0.5 s a reply.
4. **The window's places go up one batch at a time, each waiting for the answer to the one before, in a queue of one per window** (`src/lib/graph-save.ts`, one queue made in `GraphView.tsx`). A drop's save joins the same queue. Reason: the main process answers other calls between batches; the queue keeps the order of the saves, so a run's older place can never overwrite a later drop's (`saveLayout` removes the own place of every node it places). A drop made while a run is still being sent waits for the batches ahead of it: about 1 s at the catalogue's million (12 batches), about 4 s at a million nodes (50).
5. **The batch stays at 20,000 places** (`SAVE_BATCH`, moved into `graph-save.ts`). Reason: about 20 ms a call measured in the bench, 76 ms in the audit's count; under the 100 ms a slice may hold. A rule for the probe is in step 4.
6. **A failed batch is logged and ends that run's remaining batches; the queue goes on to the next call.** Reason: a failure leaves those nodes unsaved, as a failed call did before; later calls must still run.
7. **Places stay `number[]` in `GraphPlaces`.** Reason: the send is a small share of the cost, and a contract change would collide with E84's `hand` field.
8. **`saveLayout` writes a run's places in one `json_each` upsert a call, through the helper E84 adds** (`patchNodeChunks`, and one statement shared with `saveSettled`). Reason: statements stay constant at any size; one code path for both saves.
9. **E106's table is `file_nodes (block_id TEXT PRIMARY KEY, path TEXT NOT NULL, label TEXT NOT NULL) WITHOUT ROWID`, kept by triggers named `block_links_file_node_*`.** Reason: that prefix is the one a load rests (`restLinkTriggers`) and `fillLinks` fills after, so a load builds it as it builds the links. A row is a block whose whole text is one `[[file:…][label]]` link and whose kind is null; the label is unescaped, as `listFileNodes` does today. A trashed block keeps its row and the read leaves it out (`NOT IN (SELECT block_id FROM trash)`), as today. Reason: no trash trigger, and a restore needs nothing.
10. **The read has no `ORDER BY`; its order is by block id.** Reason: the window keeps the first node of a path (`setFileNodes`), and within a path the old order was by block id too, so the choice is the same. Read and window are held to each other by the change sets' check.
11. **The migration fills from `block_links` (the same rows the old read used), and `fillLinks` does too.** Reason: it reads the 7,236 file links and none of the million blocks. The migration's SQL is written whole in v50 and never imported (migrations are never edited).
12. **`LOAD_VERSION` stays.** Reason: as for v47, the migration fills the table at the upgrade and the triggers keep it, so a kept index holds what a load builds. The digest in `load-version.test.ts` moves if the corpus holds a file node; record the new one with a comment line, as v47's.
13. **No new gesture, no new budget row.** Reason: both fixes change existing gestures (`the Graph`, `a second computer joins`, `open, index kept`). Their rows are set again in steps 4 and 7.
14. **Executors: opus. Steps 1 to 4 at medium effort; steps 5 to 7 at high.** Reason: E105's code is small and sits on E84's merged code, which needs a careful read; E106 has triggers, a migration and a walk test that must equal a whole read after every write, where a wrong guard shows as a missing chip. The main session rebuilds and relaunches the user's Aleph at the end; a subagent never does.

## 3. Ordered steps

Paths are under `packages/desktop/` unless a step says otherwise. Run every command in the worktree's `packages/desktop`. Each step ends with one commit. Each commit message ends with the attribution line the session's system reminder gives.

Hold the measuring lock for every test run, typecheck, build and probe, each in a command of its own, as `docs/plans/e107-catch-up-memory.md` section 3 writes it:

```
LOCK=/private/tmp/claude-501/aleph-ea15-measuring.lock
( set -o noclobber; echo "e105 $$" > $LOCK ) || exit 1
trap 'rm -f $LOCK' EXIT
```

If another run holds it (E103's did at planning time), wait. Never remove another holder's lock.

### Step 0: the worktree

- `git worktree add .claude/worktrees/e105-e106 -b e105-e106 main`, then `bash packages/desktop/scripts/worktree-deps.sh` from inside it.
- Check E84 is in: `grep -c "patchNodeChunks" electron/main/services/graph-kept.ts` is 1 or more, and `grep -c "hand" ../shared/src/types/graph.ts` is 1 or more. If either is 0, stop and report: E84 has not landed.
- Check: `pnpm typecheck` is clean.
- Before each step's check, merge main.

### Step 1: the audit counts binary by its bytes

Test first, `electron/main/audit-size.test.ts` (new). Cases:
- `size(undefined)` is 0; `size('abc')` is 5.
- `size(new Uint8Array(1000))` is `1000 + '0'.length`; `size({ n: 1, chunks: [new Uint8Array(1000), new Float32Array(10)] })` is `JSON.stringify({ n: 1, chunks: [0, 0] }).length + 1040`.
- `size(Buffer.alloc(500))` is 501 (a buffer's `toJSON` runs before the replacer, so the replacer reads the raw value as `this[key]`).
- `size` of a circular object is 0.
- The reply of the Graph's open is counted by its bytes: build 53 chunks as the bench did (15 of 262,144 bytes, 38 of 196,608) and expect `size({ nodes, edges })` between 11,403,264 and 11,403,264 + 2,000.
- It fails before: the file does not exist, and the old function counted the 53 chunks at 123 million.

Code: `electron/main/audit-size.ts` exports `size(value: unknown): number`. It runs `JSON.stringify(value, function (key, v) { … })`; where `ArrayBuffer.isView(this[key])` or `this[key] instanceof ArrayBuffer` it adds the byte length to a counter and returns 0; it returns the text's length plus the counter, and 0 on a throw. The header says why (binary is sent as binary). `electron/main/audit.ts` imports it and deletes its own `size`.

Check: `pnpm test:guarded electron/main/audit-size.test.ts` passes (seconds). `pnpm typecheck` clean.

Commit: `fix(audit): an IPC answer's size counts a typed array by its bytes (E105)`.

### Step 2: the window sends a run's places one batch at a time

Test first, `src/lib/graph-save.test.ts` (new), against a fake `save` that records `start k` and `end k` and resolves on a timer:
- `placesSaver(save)` called with three batches: `start 2` never comes before `end 1`; the answers come in order.
- Two calls made at once (a run, then a drop): the drop's batch starts after the run's last batch ends.
- A `save` that rejects on batch 1 of 3: batch 2 and 3 of that call never start, the error is logged once with `console.error`, and the next call's batches run.
- `batchesOf(seq, slots, x, y, whole)` cuts 45,000 places into batches of 20,000, 20,000 and 5,000, each carrying `seq`, its slice, and `whole: true` only when asked.
- There is no earlier version of the module, so nothing here fails "before" in the usual sense. The held time in step 4's probe is the before and after.

Code, `src/lib/graph-save.ts` (new, no import of the data service):
- `export const SAVE_BATCH = 20_000` (moved from `GraphView.tsx`, line ~242).
- `batchesOf(...)`: the cut `savePlaces` makes today (`nodes.slice(at, at + SAVE_BATCH)`, then `slots`, `x`, `y` and the `whole` flag), as a pure function of arrays. Every field E84 added to a batch (`hand`) stays in it: read `savePlaces` on main and move its cut, field for field.
- `placesSaver(save)`: returns `(batches) => Promise<void>`; holds `let tail = Promise.resolve()`; each call appends `async () => { for (const b of batches) { try { await save(b) } catch (err) { console.error('[graph] places could not be saved:', err); return } } }` to `tail`.

`src/components/GraphView.tsx`: a module-level `const saveInTurns = placesSaver(places => localDataService.saveGraphPlaces(places))` (one queue per window, so a view mounted again joins the same line). `savePlaces` builds its batches with `batchesOf` and calls `void saveInTurns(batches)`; its early return for a local graph stays. Delete the loop of `void localDataService.saveGraphPlaces(...)` and the local `SAVE_BATCH`.

Check: `pnpm test:guarded src/lib/graph-save.test.ts src/lib/graph-settle.test.ts` passes. `pnpm typecheck` clean.

Commit: `fix(graph): a layout run's places go up a batch at a time, each waiting for the last (E105)`.

### Step 3: a run's save is a constant number of statements

Test first, in `electron/main/services/graph-kept.test.ts`, with the counting helper E84's test "a drop's statements do not grow with its neighbours" uses (patch `Object.getPrototypeOf(db.prepare('SELECT 1'))`, count `run`, `get`, `all`, `iterate`):
- New case **"a run's statements do not grow with its places"**: a graph of about 2,100 nodes (the file's helpers). Save a whole layout (`whole: true`) of 100 places, then of 2,000. The two counts are equal and 40 or fewer each. It fails before: about 100 and 2,000 statements more.
- The file's existing run tests stay as they are and must pass: the chunks and the change set carry the places, a window's copy equals the kept graph, the own place of a node a run placed goes, a slot the window had not heard of saves nothing, and the random walk's whole-run step with its rebuild half.

Code, `electron/main/services/graph-kept.ts`:
- If E84 left its one-statement upsert inline in `saveSettled`, move it into `writeLayoutRows(db, triples)` (the `json_each` upsert, with the `WHERE 1` E84's plan explains) and call it there.
- `saveLayout`: group the places by chunk as now; `patchNodeChunks` patches the chunk bytes and returns the placed `[slot, x, y]` triples; `writeLayoutRows` writes them in one statement; then, for each triple whose slot is in `own`, `unplace.run(id)`. All in the one transaction it has now. `saved` is the number of triples. Remove the per-place `put.run`.
- Update `saveLayout`'s and the file header's comments: a run's save writes a constant number of statements a call, and the window sends it a batch at a time.

Check: `pnpm test:guarded electron/main/services/graph-kept.test.ts electron/main/graph-places.test.ts electron/main/statement-scans.test.ts` passes (seconds). `pnpm typecheck` clean.

Commit: `fix(graph): a layout run's places are written in one statement a call (E105)`.

### Step 4: measure E105, set the budget, write it down

1. Build in a command of its own, as `docs/testing.md` (The user's Aleph) and its worktree section write it, into your scratchpad subfolder with `npm_config_user_agent` set; check `app.asar` is about 116 to 120 MB; move `Contents/Resources/models` out (E108's guard refuses a build still holding it).
2. Unit tests of the half, each file once: `pnpm test:guarded electron/main/audit-size.test.ts src/lib/graph-save.test.ts electron/main/services/graph-kept.test.ts electron/main/graph-places.test.ts electron/main/statement-scans.test.ts electron/main/open-workspace.test.ts`. Expect all pass, a few minutes.
3. E2E on the scratch build (`env -u ELECTRON_RUN_AS_NODE E2E_APP=… node_modules/.bin/playwright test e2e/graph-rest.spec.ts e2e/graph-drag.spec.ts e2e/graph-layout-shape.spec.ts e2e/graph-show-in-graph.spec.ts --workers=1`). Expect all pass, about 3 min. They hold that a first layout reaches the kept places (a reopen starts with no layout) and that a drag is saved.
4. The budgets: `env -u ELECTRON_RUN_AS_NODE AUDIT_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph pnpm test:budgets` (28k and the small copy). Read the minutes from the last run's log and say them before starting. Expect exit 0 and `the Graph` held 250 ms or less. The gesture's statements fall below 1,000 at both sizes (the grown copy's ceiling was 6,779, mostly one statement a place). If either size stays above 1,000, stop and report: a statement a place is left in the path. Then `pnpm test:budgets --set`. Compare `audit/budgets.json` with its version before `--set` (copy it first into your scratchpad) and write back every row except `the Graph`: other items own their rows. Delete the `grows.statements` entry of `the Graph`: its statements no longer grow with the places. The commit message names each ceiling that moved and why.
5. The probe at 500k and at a million, each in a command of its own, on a folder grown from evalspace:
   ```
   pnpm grow-workspace --from ~/Documents/evalspace --blocks <500000|1000000> --out $SCRATCH/grown-<500k|1m>
   env -u ELECTRON_RUN_AS_NODE AUDIT_INDEX_MINUTES=0 AUDIT_OPEN_MINUTES=30 AUDIT_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph AUDIT_WORKSPACE=$SCRATCH/grown-<500k|1m> AUDIT_LABEL=e105-<500k|1m> pnpm efficiency
   ```
   The whole catalogue ran 58 minutes at a million on 2026-11-28; say the 500k's length from its log before starting (the 500k record is `500k-ea15b-found`). Follow `docs/testing.md`'s row for a million (the phone's snapshot off). Keep `audit/results/e105-*.json`. The E106 half runs its own probes in step 7.
6. Read the `the Graph` record: `held`, `open_graph` bytes out, `save_graph_places` calls and the longest one, the statements. The table in section 4 is what to expect.
7. **Rule on the longest call.** If a single `save_graph_places` call ran longer than 100 ms in the million's record, set `SAVE_BATCH` to 10,000, build again, and run the million once more. If it is still past 100 ms, or `held` is still past 250 ms with the longest call under 100 ms, stop and report with the record (stop condition).
8. Docs, one commit with the budgets: `docs/efficiency-audit.md`, under E105, a paragraph "Found and fixed, <date>": the 122 MB was the audit's JSON text of byte arrays (the 53 chunks, 11.4 MB real, the bench's 514 ms of `stringify` twice per call), the run's 12 queued calls and 230,929 statements, what each fix removed, and the records' numbers. Say that records before this commit count binary by its JSON text, so their `bytesOut` for typed arrays is about 11 times the bytes. `docs/engine.md`, The Graph: a paragraph and a rule line (section 5).

Commit: `perf(graph): the Graph's run saves hold the main process 250 ms or less at a million (E105)`, with the budgets and docs.

### Step 5: the file nodes kept (migration v50)

Test first. All fail before.
- `services/file-nodes.test.ts` (new), on the writer's workspace helpers (as `kept-counts.test.ts` builds one):
  1. **A walk**: after each write of a random walk, `SELECT block_id, path, label FROM file_nodes` equals a whole read made from the texts (every block with a null kind whose trimmed text matches `SOLE_FILE_LINK`, the label unescaped). The writes: a row made with a file link; its text edited to plain text and back; edited to another file; a label with an escaped bracket; its kind set to a quote and back (`setBlockKind`); trashed and restored; deleted; a paste of 50 rows holding file links; `relinkAsset` (a file renamed); a text holding a file link beside other words (no row). Fail before: no table.
  2. **The read**: `listFileNodes(ctx)` equals the whole read, trashed rows left out, by id order.
  3. **A load fills it**: write the walk's file, `loadWorkspace` it, and the table equals the one the walk kept.
  4. **The upgrade fills it**: open an index (`openDatabase`), `DROP TRIGGER` the three `block_links_file_node_*`, `DROP TABLE file_nodes`, insert two file-link blocks with plain SQL, set `PRAGMA user_version = 49`, close, open again: the table holds both.
- `org-sync/test-support.ts`: `graphOf` gains `fileNodes` (`SELECT block_id, path, label FROM file_nodes ORDER BY 1`), so every walk that compares a kept index with a rebuild (`kept-index`, `reload`, `rebuild-behind`, `labels-catch-up`) holds the table too.
- `services/take-away.test.ts` already lists every table of the index: it fails until `file_nodes` is in `KEPT_FROM`.

Code:
- `db/links.ts`: `registerIndexFunctions` registers `aleph_file_node(text)`, deterministic: returns `JSON.stringify([[path, unescapeOrgLabel(label)]])` when `SOLE_FILE_LINK.exec(text.trim())` matches and `'[]'` otherwise (also for a null text). `fillLinks` ends with `DELETE FROM file_nodes` and an `INSERT OR REPLACE INTO file_nodes (block_id, path, label) SELECT b.id, j.value ->> 0, j.value ->> 1 FROM block_links l JOIN blocks b ON b.id = l.source_id, json_each(aleph_file_node(b.content)) j WHERE l.kind = 'file' AND l.sole = 1 AND l.source_kind = 'block' AND b.kind IS NULL`.
- `db/migrations/v50.ts` (new), last in `db/migrations/index.ts`. Header says why: the list of file nodes read every file link's block, 541 ms at a million (E106); the table keeps it. It creates the table and three triggers, then fills it with the SQL above:
  ```sql
  CREATE TRIGGER block_links_file_node_insert AFTER INSERT ON blocks
    WHEN NEW.kind IS NULL AND instr(NEW.content, '[[file:') > 0 BEGIN
    INSERT OR REPLACE INTO file_nodes (block_id, path, label)
      SELECT NEW.id, value ->> 0, value ->> 1 FROM json_each(aleph_file_node(NEW.content));
  END;
  CREATE TRIGGER block_links_file_node_update AFTER UPDATE OF content, kind ON blocks
    WHEN (OLD.content IS NOT NEW.content OR OLD.kind IS NOT NEW.kind)
     AND (instr(OLD.content, '[[file:') > 0 OR instr(NEW.content, '[[file:') > 0) BEGIN
    DELETE FROM file_nodes WHERE block_id = OLD.id;
    INSERT OR REPLACE INTO file_nodes (block_id, path, label)
      SELECT NEW.id, value ->> 0, value ->> 1
        FROM json_each(aleph_file_node(CASE WHEN NEW.kind IS NULL THEN NEW.content END));
  END;
  CREATE TRIGGER block_links_file_node_delete AFTER DELETE ON blocks
    WHEN instr(OLD.content, '[[file:') > 0 BEGIN
    DELETE FROM file_nodes WHERE block_id = OLD.id;
  END;
  ```
  The `WHEN` guards leave a write to a block with no file link untouched: no lookup, no function call.
- `org-sync/load.ts`: `file_nodes` joins the tables a load empties (`...(linksTable ? ['block_links', 'file_nodes'] : [])`, line ~223). Its triggers rest with the links' (the name prefix) and `fillLinks` fills it.
- `services/take-away.ts`: `'file_nodes'` joins `KEPT_FROM`.
- `org-sync/load-version.test.ts`: if the digest moves, record the new one and add the comment lines "Its digest moved without a raise with migration v50 (E106): `file_nodes`, …", as v47's.

Check: `pnpm test:guarded electron/main/services/file-nodes.test.ts electron/main/db/links.test.ts electron/main/db/index.test.ts electron/main/org-sync/load-version.test.ts electron/main/services/take-away.test.ts` passes. Then `pnpm test:guarded electron/main/org-sync/kept-index.test.ts electron/main/org-sync/reload.test.ts electron/main/rebuild-behind.test.ts electron/main/labels-catch-up.test.ts electron/main/long-write.test.ts electron/main/long-reload.test.ts` passes (a few minutes; `long-*` hold the links table through a large write, which now holds `file_nodes` too). `pnpm typecheck` clean.

Commit: `feat(index): the file nodes are kept in a table of their own (E106, migration v50)`.

### Step 6: the list reads the table

Test first:
- In `services/file-nodes.test.ts`: **"the list reads no block rows"**: count the statements `listFileNodes` runs that name `blocks` (patch the prepared statement's prototype, as `statement-scans.test.ts` does): 0. It fails before (the join). And **"the list is one read"**: 1 statement.
- `statement-scans.test.ts`'s gesture `file nodes` (line ~262) stays and must pass: it reads no large table whole.
- `change-sets.test.ts` (it reads `listFileNodes` for `fileNodes`) must pass unchanged.

Code, `electron/main/services/asset-links.ts`: `listFileNodes` becomes one statement, `SELECT block_id, path, label FROM file_nodes WHERE block_id NOT IN (SELECT block_id FROM trash)`, mapped to `{ id, path, label }`. Delete its `SOLE_FILE_LINK` loop and its comment about the links table. `fileNodeFor` stays as it is (it reads one path's nodes by target and wants their order of creation). Header comment of the function: kept in `file_nodes` (v50).

Check: `pnpm test:guarded electron/main/services/file-nodes.test.ts electron/main/statement-scans.test.ts electron/main/change-sets.test.ts` passes. `pnpm typecheck` clean.

Commit: `perf(files): list_file_nodes reads the kept table, no block rows (E106)`.

### Step 7: measure E106, write it down

1. Reuse step 4's scratch build after merging main and rebuilding it (this half changed the main process): build, check `app.asar`, move the models out.
2. E2E on the scratch build: `e2e/image-node.spec.ts e2e/image-viewer.spec.ts e2e/clipping-row.spec.ts e2e/clippings-tag.spec.ts e2e/pdf-annotation.spec.ts --workers=1`. Expect all pass, about 3 min: chips, images and clippings read the list.
3. Budgets: `pnpm test:budgets` then `--set`, restoring every row except `a second computer joins`, `open, index kept` and `open, index built` to its value before `--set`, as in step 4. The statements of those rows should not move (one statement either way); a rise is a stop condition.
4. The probe at 500k and at a million (step 4.5's commands, labels `e106-<size>`) on a scratch build of the last commit. Read `list_file_nodes`: calls, ms, bytes out, in the gesture `a second computer joins` and in `open, index kept`. Expected values are in section 4.
5. Docs, one commit with the budgets: `docs/efficiency-audit.md`, under E106, "Fixed <date>" with the numbers; `docs/engine.md` (section 5).

Commit: `perf(files): the join's list of file nodes reads a kept table, 10 ms or less at a million (E106)`.

## 4. Verification

### Tests written with the change

| Test | Fails before because |
|---|---|
| `electron/main/audit-size.test.ts` (new) | The module does not exist; the old function counted 53 chunks at 123 million |
| `src/lib/graph-save.test.ts` (new) | No earlier module; holds the order, the wait, the failure rule and the cut |
| `graph-kept.test.ts`: "a run's statements do not grow with its places" | One statement a place: about 100 and 2,000 |
| `services/file-nodes.test.ts` (new): the walk, the read, a load, the upgrade, no block rows | No table; the read joins `blocks` |
| `org-sync/test-support.ts` `graphOf` gains `fileNodes` | The walks of `kept-index`, `reload`, `rebuild-behind`, `labels-catch-up` throw: no table |
| `take-away.test.ts` (existing) | Fails if `file_nodes` is not in `KEPT_FROM` |

### The rules these areas keep

- The Graph (`docs/engine.md`): a run's save writes a constant number of statements a call and goes up a batch at a time, `graph-save.ts`; `graph-kept.test.ts` holds both the statements and the places (chunks, change set, a window's copy, a rebuild). A new kind of save joins that test's walk.
- Kept lists (`docs/engine.md`, Long lists): the file nodes are kept in `file_nodes` by triggers a load rests and `fillLinks` fills; `file-nodes.test.ts` holds the table to a whole read after each write of a walk and after a load and an upgrade. A new write path that changes a block's text or kind needs no call of its own: the triggers keep it. A new table of the index joins `KEPT_FROM`.
- The audit counts binary by its bytes (`audit-size.ts`).

### Commands for the whole item, run the project's way

| Command | Expect |
|---|---|
| `pnpm typecheck` in `packages/desktop` | clean |
| Step 4's and step 5 to 6's `pnpm test:guarded` lists | all pass |
| E2E lists of steps 4 and 7, `--workers=1`, scratch build | all pass |
| `pnpm test:budgets`, then `--set` as written | exit 0 on the run; ceilings moved named in the commit messages |
| The probe at 500k and a million (`pnpm efficiency`) | the table below |
| Full unit suite | not run; once at EA15's end, after asking the user |

### Targets and how the probe checks them

The probe is the whole catalogue (`audit/gestures.spec.ts`) with the measuring lock held; the budgets run covers 28k. 56k and 100k are not run: their records before the change sit under the line (the Graph held 51 ms at 28k, 239 ms at 100k; the file nodes 0 and 2 ms), and the budgets run's 28k holds the same shape. "Before" is from the ledger: 25k, 100k, 500k and 1M of `audit/results`. Values for 56k are scaled and marked ~.

| | 28k | 56k | 100k | 500k | 1M |
|---|---|---|---|---|---|
| `open_graph` bytes out, before (JSON text) | 7.1 MB | ~14 MB | 31.4 MB | 64.2 MB | 125.3 MB |
| `open_graph` bytes out, after (real bytes) | ~0.7 MB | ~1.4 MB | ~2.9 MB | ~5.9 MB | ~11.4 MB |
| The Graph's main hold, before | 51 ms | n/a | 239 ms | 442 ms | 869 ms |
| The Graph's main hold, target | 250 ms or less; expected under 100 | same | same | same | same |
| Longest `save_graph_places` call, target | 100 ms or less | same | same | same | same |
| The Graph's statements (the gesture) | under 1,000; before 6,779 at the grown copy | same | same | same | same (about 30 statements a call) |
| `list_file_nodes`, before (join) | 0 ms | n/a | 2 ms | 277 ms | 541 ms |
| `list_file_nodes`, target | 10 ms or less, cold or warm | same | same | same | same |
| Expected warm read | ~0.05 ms | ~0.1 | ~0.2 | ~1 | ~2 ms (bench 1.4 to 2.0 at 7,236 rows) |
| File nodes held (scaled from evalspace's 74 in 9,890 blocks) | ~210 | ~420 | ~750 | ~3,750 | 7,236 |

For scale: a drop's save is a handful of statements; the hold's budget is 250 ms; a join as a whole passed 1,225 ms at a million, of which `list_file_nodes` was 541 ms and the Calendar's days 741 ms (part 19 since).

## 5. States and motion

Nothing the user sees changes. The Graph's states stay as they are: "Loading graph…" (a line of text, `graph-view--loading`, no motion of its own) from the click until the first scene is made; then the scene, with the "laying out" percentage badge while a first layout runs. The open is one call of about 20 ms at a million carrying 11.4 MB, so the send is not staged and the window shows nothing between "Loading graph…" and the scene. The places' upload runs after the layout, with no state of its own. A drop made during it is saved a moment later (decision 4): the node stays where it was dropped.
`FileNodesProvider` still paints nothing until the list answers; the answer now comes in 10 ms or less, so a join's first paint comes about 540 ms sooner at a million. No new state, no motion.

Docs to write in steps 4 and 7:
- `docs/engine.md`, The Graph: after the paragraph on the window's copy, "A layout run's places go up in batches of 20,000, each after the answer to the one before (`src/lib/graph-save.ts`), and each batch is written in a constant number of statements (`saveLayout`)." In the rules: "A run's save writes a constant number of statements a call; held by `graph-kept.test.ts`."
- `docs/engine.md`, Long lists: a paragraph after the holders': "The file nodes are kept in `file_nodes` (E106, migration v50): a row for each block whose whole text is one file link and whose kind is null, kept by triggers named `block_links_file_node_*`, which a load rests and `fillLinks` fills; `list_file_nodes` reads the table, the trash left out." And a rule line: "A table of the index kept by triggers joins `KEPT_FROM` (`take-away.ts`), `graphOf` (`org-sync/test-support.ts`) and its own walk."

## 6. Files both other plans touch

| File | This plan | Other plan |
|---|---|---|
| `electron/main/services/graph-kept.ts`, `graph-kept.test.ts` | `saveLayout`, one new test | E84: `saveGraphPlaces`, `saveSettled`, `patchNodeChunks`, `layoutIsQuiet`, many tests |
| `packages/shared/src/types/graph.ts` | none (decision 7) | E84: `GraphPlaces.hand` |
| `src/components/GraphView.tsx` | `savePlaces`, `SAVE_BATCH` | E84: `savePlaces`, `endMoving` (step 3) |
| `audit/budgets.json` | rows `the Graph`, `a second computer joins`, `open, index kept` | E84: `drag a node in the Graph`; E104: `open, index kept` |
| `docs/efficiency-audit.md`, `docs/engine.md` | E105 and E106 paragraphs, The Graph, Long lists | all three |
| `db/migrations/index.ts` | appends v50 | E104 appends v49 (decision 2) |
| `org-sync/load-version.test.ts` | maybe a digest | E104: none expected |
| `ipc/graph-changed.ts` (E103) | not touched; batches keep `whole: true`, the flag E103 reads | E103 reads `save_graph_places`'s `whole` |

Migration number: v50. E104 takes v49; the empty-rows work added none.

## 7. Risks and stop conditions

Stop and report, with the record or the output, when:
- Step 0: E84 is not on main (no `patchNodeChunks`, no `hand`). Step 5: `db/migrations/v49.ts` is not on main, or the list's last entry is not v49.
- Step 1's test shows `size` of the 53 chunks away from 11.4 MB by more than 2,000: the chunk counts or the counting are not as read here.
- Step 3: `saveLayout`'s existing tests fail in a way the bulk statement explains (a place lost, an own place kept that a run placed): do not edit the test; report.
- Step 4.7: a call over 100 ms after halving the batch, or a hold over 250 ms with every call under 100 ms. The cause is then outside the code read here (suspects: the change set the run's chunks produce, 15 to 62 chunks of 262 KB sent to the window at each call; the places files' flush): report with the profile (`ALEPH_AUDIT_PROFILE=1`) and leave the code as it is.
- Step 5: the walk's table differs from the whole read after any write, or a load's table differs from the walk's: a write path changes `blocks.content` or `kind` in a way `UPDATE OF content, kind` does not see (an `INSERT OR REPLACE`, a raw copy). Report which.
- Step 5: the upgrade's fill at the million takes over 2 s (the migration runs before the window; the old read was 541 ms cold). Report the time.
- Step 7: `list_file_nodes` over 10 ms at any size, or a statement count that rose.
- A budgets run or a probe quits the app at a million: it may be E107 (a catch-up's memory) or E86's snapshot limit; write it down, run again with the snapshot off, and go on only if the quit is in neither the Graph nor the join.
- Any test outside the lists above fails: run it on main (`git worktree add $SCRATCH/wt HEAD`) before calling it caused by this work.

Risks, each held:
- A drop made while a run is still being sent waits for it (decision 4): about 1 s at the catalogue's million. A quit in that second loses the drop's place, as a quit mid-call did before. The queue's order test holds the order; the worst case is a place the user drags again.
- The new triggers add a lookup to every write of a text or a kind that holds `[[file:`; every other write skips them by their `WHEN`. A paste of 1,000 rows with file links adds 1,000 small lookups, a few ms.
- A trashed file node keeps its row: the table grows with trash until the block is deleted for good (the delete trigger removes it).
- Records made before step 1 hold inflated `bytesOut` for typed arrays; the ledger's paragraph says so. Nothing compares them with new ones by bytes.
- The planner ran two benches of a few seconds each (in memory and in the scratchpad) while E103's run held the measuring lock. Their times may be off; their ratios and counts are what this plan rests on, and the records of steps 4 and 7 replace them.

## 8. Open questions

None.
