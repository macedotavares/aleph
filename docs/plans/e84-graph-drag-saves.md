# E84: a drop in the Graph saves what a person placed, and the layout keeps the rest

Planned 2026-11-30 against main at 2687c394. This fixes E84 in `docs/efficiency-audit.md`, on the answer of 2026-11-30 (answer A): a drop saves into the shared record the node dragged, the nodes it pushed out from under it, and the neighbours that already hold a place of their own. The other neighbours the settle moved keep their new places as layout places (`saveLayout`, by chunk). Desktop only. No migration, no new table, no file format change.

## Read and measured

**What a drop does today (from the code).** In `src/components/GraphView.tsx`, the drag's `end` handler saves the dragged node at once (`savePlaces([i])`). It then starts a settle of the neighbourhood with `localRun(loosenedBy(i, wx, wy), 0.3)`. A settle is a short physics run on a thread that moves the nodes around the drop. `loosenedBy` frees up to `LOCAL_MOST` = 2,000 nodes: the hop-1 and hop-2 neighbours and everything within reach of the drop. When the settle ends, `endMoving()` collects every node that moved more than 0.5 units and calls `savePlaces(moved, false)`. In the main process, `saveGraphPlaces` (`electron/main/services/graph-kept.ts`) takes a save without `whole` as "each node's own place". It runs `writeGraphPositions` (`services/graph.ts`), one upsert into `graph_node_positions` per node. The shared document keeps that table, so each place is also written into the document's log.

**What the budgets run measured** (`audit/results/budget-small.json` and `budget-grown.json`, the run of 2026-11-27, gesture `drag a node in the Graph`):

| | Small (9,847 blocks) | Grown (28,397 blocks) |
|---|---|---|
| Places saved | 1,131 | 1,996 |
| Statements (one statement = one SQL call; budget ceiling) | 14,070 | 24,730 |
| Statements a place | about 12 | about 12 |
| Bytes into the folder | 312 KB | 693 KB |
| Of those, the document's log file | 183 KB | 321 KB |
| Of those, the places files (64 files, each rewritten whole) | 129 KB (about 2.0 KB a file) | 372 KB (about 5.8 KB a file) |
| Files written | 65 | 65 |
| `save_graph_places` calls, and the main process's time in them | 2 calls, 34 ms | 2 calls, 59 ms |

About half of the statements a place run in the document's own database (the update's sequence number, the log insert, the outbox insert, the bucket's snapshot, its update count). The rest read each node's record again for the change set. For scale, a frame is 16 ms and the budgets hold every gesture's answer under 250 ms.

**Hand-placed and layout places already differ in the index.** No new record is needed. There are two homes for a node's place:

| | Own place | Layout place |
|---|---|---|
| Table | `graph_node_positions` (keyed by node id) | `graph_layout` (keyed by slot, the node's number in the kept graph) |
| Made by | a drag's save; a settle's moves today | a run of the whole graph's layout (`whole: true`) |
| In the shared document | yes (`document/triggers.ts`, `document/reader.ts`) | never |
| In the folder's copy (`.aleph/graph-places/00.json` to `63.json`) | yes, over the layout's | yes |
| Which one the window sees | `COALESCE(own, layout)` in `nodeRecord`, so the chunk and `renderPlaceGroups` show the own place first | |

So "a neighbour that already holds a place of its own" means: **a node with a row in `graph_node_positions` at the moment of the save.** A run of the whole layout removes the own places of the nodes it places (`saveLayout`'s `unplace`). A node that was only ever laid out has none. The window cannot tell the two apart, because its chunk record merges them. The main process can.

**Two facts that shape the fix.**

1. `PlacesCopy` (`electron/main/graph-places.ts`) marks every one of the 64 groups changed on any `graph_layout` write (`LAYOUT_CHANGED`: "a run moves nearly all"). It writes a group file whole, whenever the group's text changed. A drop's loose neighbours spread over every group, so saving them as layout places the usual way would still write about 64 files at the drop. That is 129 KB at the small size and 372 KB at the grown size, and no gain in bytes. Step 2 fixes it.
2. Written file by file, a place's group file still grows with the graph, because a group holds a 64th of the nodes. After this fix a drop writes a few group files (64 today). Their bytes still grow with the graph, by 2.0 KB and then 5.8 KB a file. That is a property of the places files' format (64 groups, each written whole) and is outside this item. See Risks.

**Checks run once on main (2687c394).**

- `pnpm test:guarded electron/main/services/graph-kept.test.ts electron/main/graph-places.test.ts`: 2 files, 48 tests pass, 2.8 s.
- `pnpm test:guarded electron/main/statement-scans.test.ts electron/main/org-sync/kept-index.test.ts electron/main/open-workspace.test.ts src/lib/graph-settle.test.ts`: 4 files, 159 tests pass, 10.6 s.
- `pnpm typecheck` in `packages/desktop`: clean.
- The working tree stayed clean.

## 1. Goal and non-goals

**Goal.** A drop in the Graph writes into the shared record only what a person placed or already placed:

- the node dragged;
- the nodes the drop pushed out from under it;
- the neighbours that hold an own place.

Every other node the settle moved keeps its new place as a layout place on this computer, written by chunk. At the budgets' two sizes, the drop's statements and the document's log bytes do not grow with the graph. The drop survives a relaunch with every neighbour where it settled.

**A concrete case (invented data).** A graph of 12,000 nodes. The user drags the node "Spring launch" (linked to 40 others) next to "Budget draft".

- Today the settle moves 40 neighbours and a few dozen nodes near the drop. All of them become entries in the shared record, and each is a statement run and a log update. If he drags the tag node "ideas", which 1,900 rows carry, about 1,900 places are written, at about 12 statements each.
- After the fix, "Spring launch" and the 5 or so nodes pushed from under it are saved into the record. A neighbour he dragged last week is saved there too. The other 35 neighbours go into the layout, in one statement.

**What the user sees (states and motion).**

- On this computer nothing changes. The node stays where it is dropped. The neighbours settle as they do today, with the same motion. No new control, label, state or animation.
- The one visible effect is on a second computer. The dragged node and the pushed-out nodes move there as soon as it takes the document's changes, as today. The looser neighbours' new places reach it through the places files, which this computer writes when it quits or switches workspace, no longer a second after the drop. So the looser neighbours stay where they were on the second computer until then, and until its own layout runs. This is the trade-off he accepted on 2026-11-30.
- The states a drop passes through are dragging, released with the neighbourhood settling, at rest, and saved. All stay as they are.

**Non-goals.**

- The other settle that writes own places in bulk: an open that finds up to 2,000 new nodes beside placed ones (`openLocal`, and the open's `localRun(unplaced…)` call in `GraphView.tsx`). It is the same principle but not the decided item. Filed as a follow-up in Risks.
- A drop made during a layout run that is still moving (`moving === 'whole'`). It keeps its path.
- The places files' format: more groups, or appending to a group. See Risks.
- The whole layout run's save path (`saveLayout`'s per-place statements). It is measured at a million and stays.
- The local graph (`localView !== null`), which saves nothing.

## 2. Decisions already made

1. **"Holds a place of its own" means a row in `graph_node_positions`.** Reason: that table is the shared record's, it already separates a person's place from the layout's, and a new column or table would be a migration the item does not need.
2. **The main process decides which neighbours hold one, with a single statement.** The window cannot tell, because its chunks merge both places. `COALESCE(own, layout)` hides the difference. Reason: only the main process reads the table.
3. **The window names the "placed by hand" set; the main process names the rest.** The hand set is the dragged node plus the non-hidden nodes within the drop's reach (`nodeRadius + 34`, scaled by node size, the disc `loosenedBy` already scans), limited to those that moved. Reason: those are the nodes the person placed or the drop pushed. The count follows how many fit under one disc and stays the same as the graph grows.
4. **One save call at the settle's end carries the hand set** in a new optional field `GraphPlaces.hand` (slots). Present, even empty, it selects the settle path. Absent, the save is a drag's: every place is own. The drop-time save of the dragged node stays as it is, so the node is saved the moment it lands. Reason: calls stay at 4 and the window's contract grows by one optional field.
5. **Only a drop's settle takes the new path.** The window sets a `placedByHand` set at a drop. `endMoving` sends `hand` only when that set exists and the movement is not a whole-graph one. Reason: the decision was about a drop. Other settles keep their behaviour until a follow-up is decided.
6. **A drop's layout places are written without a statement a place.**
   - The chunk bytes are patched directly from the places sent. This is a helper extracted from `saveLayout`'s loop.
   - One `json_each` upsert writes all rows into `graph_layout`.
   - Reason: statements stay constant at any size.
   - `saveLayout`'s own per-place `put` stays as it is, because it is measured at a million.
7. **A drop's layout writes do not mark the places files changed. The close writes them.**
   - A module flag in `graph-kept.ts` (`layoutIsQuiet(db)`) is set around the upsert.
   - The `LAYOUT_CHANGED` function in `graph-places.ts` then records `owed = true` and marks no group.
   - `PlacesCopy.flushNow` (the close, a workspace switch, `flushPlacesNow`) marks every group when `owed` is set.
   - The timer's `flush` ignores `owed`.
   - Reason: no gesture pays for 64 files, and a lost index or a second computer still gets the places at the next quit. A relaunch on the kept index reads them from `graph_layout` and the chunks.
   - This is slightly softer than the answer's words ("on this computer only"). Neighbours reach the files at quit. It is a benefit, and it keeps the folder's copy equal to the index's places, which `docs/engine.md`, Copies in `.aleph/`, requires.
8. **Layout places travel to the windows as whole chunks**, as a run's do (`out.chunks`). Reason: his answer says "by chunk", and per-slot records would cost one statement each.
9. **A drop is no undo step and no activity-log row, as today.**
   - `save_graph_places` is `UPKEEP` in `services/activity-channels.ts`, and `recorded-data-service.ts` passes it through.
   - `e2e/graph-drag.spec.ts`, "a drag is no undo step", already holds that.
   - What changes: the document's log gets an update for each own place saved, a handful where it was up to 2,000. History keeps its versions as before.
10. **The shared record's shape does not change.** No new table, column or rule enters the document, so the "Devices in step" tests (`devices.test.ts`, `document.test.ts`, `writer-role.test.ts`) are not touched and not run for this item. `LOAD_VERSION` and `DOCUMENTS_VERSION` stay.
11. **No new audit gesture.** The existing `drag a node in the Graph` step (`audit/gestures.spec.ts`) is the measurement. Its row in `audit/budgets.json` is set again, and its `grows.statements` reason goes.
12. **Executor: fable at medium effort.** Reason: a multi-file engine change, with a flag that crosses two modules and a measured budgets run with its own stop conditions. It needs judgment and little heavy reasoning. About 3 hours at Claude-Code pace, of which about 1 hour is the budgets run. The Mac is needed, because the timings cannot run in the cloud.

## 3. Ordered steps

One commit each, in this order. Message form: `fix(graph): …` with the item named (E84). Run `pnpm typecheck` in `packages/desktop` after each step.

### Step 1. The main process saves a drop's settle

Files: `packages/shared/src/types/graph.ts`, `packages/desktop/electron/main/services/graph-kept.ts`, `packages/desktop/electron/main/services/graph-kept.test.ts`.

Write the tests first and run them. They must fail, by the field not existing or by the places landing as own.

Tests in `graph-kept.test.ts`, with the file's own helpers (`session()`, `check`, `held`, `placesById`):

- **"a drop's settle saves the hand as own places, a neighbour as its layout's, and an own neighbour as its own".**
  - Build the graph. Run a whole layout for every slot with the file's `saveLayout` helper.
  - Give one node an own place with `writeGraphPositions`.
  - Call `saveGraphPlaces(ctx, { seq: 0, slots: [A, B, C], x, y, hand: [A] }, 0)`, with C the own-placed node.
  - Expect:
    - A and C have `graph_node_positions` rows at the new places.
    - B has no own row and a `graph_layout` row at its new place.
    - The chunk bytes in `graph_chunks` carry all three new places.
    - `takeGraphDelta` carries B's chunk in `delta.chunks`.
    - A window's copy (`HeldGraph`, as the 'owes the windows a change set' test builds it) equals the kept graph after the change set.
    - The return value is 3.
- **The same test's second half, for the contract in `saveGraphPlaces`'s comment.** A slot whose node the window's copy had not heard of saves nothing on this path either (`seq` older than the slot's change set). It returns 0 for that slot. Model it on 'saves a place by slot only where the copy held the node the slot holds now'.
- **"a drop's statements do not grow with its neighbours".**
  - Build a graph of about 2,100 nodes (`h(3, 'Row i :t:', id(i))` rows, as `graph-places.test.ts` does).
  - Count every prepared statement's `run`, `get`, `all` and `iterate` by patching `Object.getPrototypeOf(db.prepare('SELECT 1'))`, as `countTagScans` in the same file does.
  - Save a settle with 20 neighbours and one hand slot. Save another with 2,000 neighbours and the same hand.
  - Expect the two counts to be equal, and no more than 40 each.
  - Before the fix the neighbours land as own places and the counts are about 12 a place.
- **A step in the random walk** (the `ops.push(…)` list in 'follows a random walk of … steps'), beside the whole-run op. It saves a drop's settle: a random subset of slots, a random hand drawn from it, and positions from `at.n`. The walk's `check` then holds the kept graph to a projection, and the window's copy to it. The rebuild half of the walk (`placesById` before and after `buildGraph`) holds that no place is lost.

Then the code, in `graph-kept.ts`:

- **`GraphPlaces.hand?: number[]`** in the shared type, with its comment. "A drop's settle: the slots a person placed (the node dragged, the nodes pushed from under it) are saved as own places. Every other slot is a neighbour the settle moved: its own place where it holds one, else its layout place. Absent: a drag's, each an own place."
- **A helper, `patchNodeChunks(db, out, places, byChunk)`, extracted from `saveLayout`'s chunk loop.** It does not change `saveLayout`'s behaviour or its statements.
  - For each chunk it reads the stored bytes.
  - For each index whose slot holds a node (the kind word is not 0) and whose rounded x and y are finite, it writes the floats into the bytes.
  - It writes the chunk and adds it to `out.chunks`.
  - It returns the placed `[slot, x, y]` triples.
  - `saveLayout` then runs its existing per-place `put` over the triples and its `unplace` loop, as today.
- **`saveGraphPlaces`**: `if (places.hand !== undefined && places.whole !== true) return saveSettled(ctx, places, heard)`, after the `heard` filter's definition and before the whole-run branch is taken for `whole`.
- **`saveSettled(ctx, places, heard)`.** It builds the indices that pass `heard`. The hand slots go to the own list. For the rest it runs one statement, through `statement(db, sql)` from `db/statements.ts`:

  ```sql
  SELECT j.value FROM json_each(?) j
   WHERE EXISTS (SELECT 1 FROM graph_nodes n JOIN graph_node_positions p ON p.node_id = n.id WHERE n.slot = j.value)
  ```

  The parameter is the JSON list of the rest's slots. The slots it returns join the own list. The remainder is the layout list.
  - Own list: read each slot's id (`SELECT id FROM graph_nodes WHERE slot = ?`) and call `writeGraphPositions(ctx, rows)`, the existing path.
  - Layout list: group by chunk, call `patchNodeChunks`, then write all triples in one statement:

    ```sql
    INSERT INTO graph_layout (slot, x, y)
    SELECT json_extract(j.value, '$[0]'), json_extract(j.value, '$[1]'), json_extract(j.value, '$[2]')
      FROM json_each(?) j WHERE 1
    ON CONFLICT(slot) DO UPDATE SET x = excluded.x, y = excluded.y
    ```

    The `WHERE 1` is needed: SQLite reads `ON CONFLICT` after a bare `SELECT … FROM` as a join clause. The parameter is `JSON.stringify(triples)`.
  - The chunk patch and the upsert run in one `db.transaction`.
  - Set the quiet flag around the upsert: `quiet.add(db)`, then `try { … } finally { quiet.delete(db) }`.
  - Call `ctx.requestOrgSync()` and return the total saved.
- **Export `layoutIsQuiet(db: Database): boolean`**, over a module-level `WeakSet<Database>`. Step 2 reads it.
- **Update the file's header comment** ("A node's place (EA14d, part 5)…") and `saveGraphPlaces`'s doc comment to describe the settle path.

Check: `pnpm test:guarded electron/main/services/graph-kept.test.ts electron/main/statement-scans.test.ts`. The new tests pass, and the 28 earlier tests in the first file pass. Expect seconds.

### Step 2. The places' files hear a drop's neighbours at the close

Files: `packages/desktop/electron/main/graph-places.ts`, `packages/desktop/electron/main/graph-places.test.ts`.

Tests first, in `graph-places.test.ts`. They fail before the code, because the group files are all written at the drop.

- **In 'the session's places', model on 'writes the groups a second after their change…':**
  - After the first run of the whole layout has been written (the `settle()` helper and the faked timers), save a settle with `hand: [one node]` and 30 neighbours spread over many groups, by `saveGraphPlaces`.
  - Run `c.flushLayout(); await settle()`. Expect only the hand node's group file changed. Every other group's text is as before.
  - Then call `c.flushPlacesNow()` (or `c.close()`). Expect every group holding a neighbour now carries its new place, so `filed()[id]` equals the new place.
- **In 'in a session' (the real session):**
  - Save a settle through `s.getCtx()`, close the session, and read the group file. It holds the neighbour's new place.
  - Open again with `start()`. The index is kept (same app folder). The neighbour's `graph_layout` row equals the new place, and the window's chunk does too.
  - Also assert that the first `flush` after the save wrote nothing for the neighbours' groups. That is the quiet half.
- **Do not edit the existing tests.** 'writes a drag's place into its group a second after, and a run's still waiting at quit' must still pass unchanged.

Then the code in `graph-places.ts`:

- Import `layoutIsQuiet` beside `takeLayoutGroup`.
- Add `private owed = false` to `PlacesCopy`.
- In `install()`, the `LAYOUT_CHANGED` function starts with `if (layoutIsQuiet(this.db)) { this.owed = true; return null }`. The rest is as it is.
- In `flushNow`, before `groups` is read: `if (this.owed) { this.owed = false; for (const g of ALL_GROUPS) this.dirty.add(g) }`.
- Update the header comment ("A run of the whole graph's places reach other computers…") with the drop's rule: its neighbours' layout places mark no group, and the close or a switch writes them.

Check: `pnpm test:guarded electron/main/graph-places.test.ts electron/main/org-sync/kept-index.test.ts electron/main/open-workspace.test.ts`. All pass; `kept-index` and `open-workspace` hold that an open with nothing new writes no row (`written` is 0).

### Step 3. The window sends a drop's places by who placed them, and the docs

Files: `packages/desktop/src/lib/graph-drop.ts` (new), `src/lib/graph-drop.test.ts` (new), `src/components/GraphView.tsx`, `packages/desktop/e2e/graph-drag.spec.ts`, `docs/engine.md`, `docs/spec.md`.

First, the e2e spec, against a scratch build of the current HEAD (steps 1 and 2 done, the window still sending everything as own). Build into the scratchpad as `docs/testing.md`, The user's Aleph, says (`electron-vite build`, then `electron-builder --mac --dir … --config.directories.output=$SCRATCH/release`). Never package into `release/`. Run the new spec with `env -u ELECTRON_RUN_AS_NODE E2E_APP=…`. It must fail at the "file still holds the old place" step. Name it **"a drop saves its dragged node and what lies under it, leaves a neighbour's place out of the files until the close, and loses no place across a relaunch"**. Use `launchWith(ORG)`, `graphNode`, `worldPositions` and `savedPlaces`, with `dragNode`'s motion, in `graph-drag.spec.ts`:

1. Go to the Graph. Wait about 2.5 s for the first layout to settle and write its files. Record `before = worldPositions` and `filedBefore = savedPlaces(dir)`.
2. Drag N1 about 160 px, as `dragNode` does. Wait until N1's entry in the files changes by more than 60 units, then another 2.5 s for the settle.
3. Record `after = worldPositions`. Pick the nodes other than N1 that moved more than 1 unit. At least one must exist, as the existing drop test also expects.
4. For each of them, `savedPlaces(dir).get(id)` still equals `filedBefore.get(id)`. The neighbour's place is not in the files yet.
5. `await ws.relaunch()`. Go to the Graph and wait for it to settle. Every node's `worldPositions` is within 1 unit of `after`, so no place is lost.
6. `savedPlaces(dir)` now holds each moved neighbour's new place within 1 unit of `after`, because the close wrote it.

Then `src/lib/graph-drop.ts`, with its test in `graph-drop.test.ts`:

- `nodesUnder(x, y, count, skip, from, atX, atY, reach): number[]` returns every node `i` below `count` that is not `from` and not skipped, with `(x[i]-atX)² + (y[i]-atY)² ≤ reach²`. It is `loosenedBy`'s existing loop, moved out and pure.
- The test checks the disc's edge, that `from` and skipped nodes are left out, and that the count follows the points inside the disc. A grid of 100 nodes and a grid of 10,000 nodes around the same disc give the same answer.

Then `GraphView.tsx`:

- `loosenedBy` returns `{ freed, under }`. `under` is `nodesUnder(...)` over `scene.x`/`scene.y`, skipping `isHidden`. `loosenedBy` frees them with `ANCHOR_LOOSENED` as before.
- Add `let placedByHand: Set<number> | null = null` beside `wholeMovement`.
- In the drag's `end` handler, in the `else` branch (the neighbourhood settle):

  ```ts
  const { freed, under } = loosenedBy(i, wx, wy)
  placedByHand = new Set([...(placedByHand ?? []), i, ...under])
  localRun(freed, 0.3)
  if (moving !== 'local') placedByHand = null
  ```

  The union keeps an earlier drop's set if a new drag interrupts its settle (`holdLayout` stops it with no `endMoving`). The reset covers a settle that ended at once or never began. Leave the `moving === 'whole'` branch alone.
- In `endMoving`: take `const hands = placedByHand; placedByHand = null` before `savePlaces`. Call `savePlaces(moved, wholeMovement, wholeMovement ? undefined : hands ?? undefined)`.
- `savePlaces(nodes, whole = false, hand?: ReadonlySet<number>)` adds `hand: batch.filter(i => hand.has(i)).map(i => shape.slots[i]!)` to each batch's payload when `hand` is given, even if the list comes out empty. It never sends `hand` with `whole`.
- Update the comments above `loosenedBy`, `savePlaces` and `endMoving` to say what a drop saves.

Docs, in the same commit as the behaviour:

- `docs/engine.md`, section "The Graph": a paragraph.
  - A drop saves the node dragged and the nodes pushed from under it as own places, plus any neighbour that already holds one.
  - The other neighbours the settle moved are layout places, by chunk, one statement.
  - Their layout writes mark no group; the close writes them (`layoutIsQuiet`, `PlacesCopy.owed`).
- `docs/spec.md` near line 841: add that a drop's neighbours travel as layout in the 64 files. Keep the spec's tone.
- `CLAUDE.md` gains nothing: the Graph rule already says a new write by slot names the change set its copy held, and `saveSettled` does.

Check:

- `pnpm test:guarded src/lib/graph-drop.test.ts` passes.
- `pnpm typecheck` is clean.
- Rebuild the scratch build and run `env -u ELECTRON_RUN_AS_NODE E2E_APP=… node_modules/.bin/playwright test e2e/graph-drag.spec.ts --workers=1`. All 7 earlier tests and the new one pass. Expect a minute, plus the build's 1 to 3 minutes.
- Also run `e2e/graph-rest.spec.ts` and `e2e/graph-layout-shape.spec.ts` the same way. They pass as before.

### Step 4. The budgets and the ledger

Files: `packages/desktop/audit/budgets.json`, `docs/efficiency-audit.md`.

1. Take the measuring lock (`/private/tmp/claude-501/aleph-ea15-measuring.lock`, one line, taken with `set -o noclobber`, removed by a trap). Keep the build and the run in commands of their own. Check with the main session that nothing else is measuring.
2. Build into the scratchpad with the model moved out of the bundle, as `docs/testing.md` says (The budgets and The user's Aleph).
3. Run `env -u ELECTRON_RUN_AS_NODE AUDIT_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph pnpm test:budgets`. It takes about 55 minutes. Counts below their ceilings print as notes. Exit 0 is expected for every row.
4. Expect for `drag a node in the Graph`. These are estimates from the measured sizes above; the run gives the numbers.

   | Count | Today (small, then grown) | Expect |
   |---|---|---|
   | Statements | 14,070 and 24,730 | well under 1,000 at both sizes: about 12 for each node the drop places, plus about 60 fixed |
   | Files | 65 | well under 65: the log, plus one group file for each own place's group |
   | Bytes | 312 KB and 693 KB | under 200 KB at the grown size |
   | Calls | 4 | 4 |

5. Write the numbers into the budgets:
   - Copy the file `--set` would write: `pnpm test:budgets --read --set` re-sets from the last two runs and takes seconds.
   - Compare with `git diff audit/budgets.json`.
   - Keep the changes of `drag a node in the Graph` only, and any other ceiling that fell. Restore every other row from HEAD. If another row's ceiling rose, stop and report (Risks).
6. Reasons in the drag row:
   - Delete `grows.statements`, which `--read` notes as no longer growing.
   - If `grows.bytes` is still flagged, replace its text with: "A place's group file is written whole (EA14d, part 5) and a group holds a 64th of the nodes, so the grown copy's three times the nodes make each group about three times larger. The drop writes a few groups: the node dragged and the nodes pushed from under it."
   - If statements are flagged as growing, write: "The drop saves the nodes pushed from under it, about 12 statements each. How many lie under the drop follows each copy's layout."
7. If the drag's `files` differs between the small and grown runs, or between two runs of one size, the ceiling takes the larger count seen. The cause is named: the pushed-out set follows the layout each run began with. Say so in the commit message. A reason is not needed for `files`.
8. `ledger`: in `docs/efficiency-audit.md`, under E84, add a paragraph "**Fixed 2026-MM-DD by …**" with the commit hashes of steps 1 to 3, the new numbers at both sizes beside 14,070 and 24,730 statements, and what stays: the group files' growth. Change the E84 title's "*(medium, grows with the graph)*" to "*(fixed, group files still grow)*". The table row at line ~3215 ("the Graph … its places saved (E84)") needs a check: see below.
9. Commit message names each ceiling that moved and why.

Check:

- `pnpm test:budgets --read` exits 0.
- `pnpm test:guarded test-support/audit-budgets.test.ts` passes.
- No gesture other than the drag row changed its ceiling.

## 4. Verification

**Tests written with the change, and how each fails before it.**

| Test | File | Fails before because |
|---|---|---|
| A settle saves hand as own, a neighbour as layout, an own neighbour as own | `electron/main/services/graph-kept.test.ts` | `hand` is ignored and every place lands as own |
| A settle's statements equal at 20 and at 2,000 neighbours | same | the count is about 12 a place |
| Kept graph equals a projection after a settle, and a window's copy equals it; a rebuild keeps every place | same, in the random walk | the op does not exist; written with the code, it holds the walk to the kept graph |
| A drop's neighbours mark no group; the close writes them; a relaunch on the kept index and a read of the file hold them | `electron/main/graph-places.test.ts` | the groups are all written a second after |
| `nodesUnder` follows the disc and ignores the count of nodes | `src/lib/graph-drop.test.ts` | the file does not exist |
| A drop keeps no neighbour out of a relaunch, and leaves a neighbour out of the files until the close | `e2e/graph-drag.spec.ts` | the neighbour's file entry changes within the session |

The e2e spec's "fails before" is shown against the step-2 scratch build.

**Commands, run the project's way** (`packages/desktop`, from `docs/testing.md`):

| Command | Expect | Takes |
|---|---|---|
| `pnpm test:guarded electron/main/services/graph-kept.test.ts electron/main/graph-places.test.ts src/lib/graph-drop.test.ts electron/main/statement-scans.test.ts electron/main/org-sync/kept-index.test.ts electron/main/open-workspace.test.ts src/lib/graph-settle.test.ts` | all pass (before the change: 48 tests in the first two files and 159 in the other four, all passing; the new tests add to these) | about 15 s |
| `pnpm typecheck` | clean | about 1 min |
| `env -u ELECTRON_RUN_AS_NODE E2E_APP=… node_modules/.bin/playwright test e2e/graph-drag.spec.ts e2e/graph-rest.spec.ts e2e/graph-layout-shape.spec.ts --workers=1` | all pass | about 3 min with the build |
| `env -u ELECTRON_RUN_AS_NODE AUDIT_APP=… pnpm test:budgets` | exit 0; the drag row far under the ceilings above | about 55 min |
| `pnpm test:budgets --read` | exit 0 | seconds |
| `pnpm test:guarded test-support/audit-budgets.test.ts` | passes | seconds |

No full unit suite: the stage ends with the user's call on it (`docs/testing.md`, The routine). The document's tests (`devices.test.ts`, `document.test.ts`) are untouched, because the record's shape does not change. The main session rebuilds and relaunches the user's Aleph, and ticks the backlog item with `pnpm backlog` after step 4's commit. The executor does neither.

## 5. Risks and stop conditions

Stop and report in each of these cases.

- **A step-1 or step-2 test fails after the code** and the cause is not in the new code. In particular the walk in `graph-kept.test.ts` or `kept-index.test.ts`: they hold the kept graph and the index's places. Do not edit an existing test to make it pass.
- **`ON CONFLICT` after the `json_each` select fails to parse** in the bundled SQLite. Keep the `WHERE 1` and report the error text. Do not fall back to a statement a place.
- **The statement count at 2,000 neighbours is not equal to the count at 20.** The helper or `settleGraph` runs something a place.
- **The e2e spec passes against the step-2 build.** The spec does not prove the fix. Report; do not change it to fail.
- **The new e2e step 4 fails on the fixed build.** Report with the saved and shown places.
- **Any other budgets row fails or its ceiling rises.** That is outside this item. Report the row and the numbers.
- **The grown run's drag statements or bytes are not far under today's.** For example, statements above 2,000 at the grown size. Read the activity log for the run (`activity.db`) before guessing.
- **The two sizes' drag statements differ by more than 25%.** Count the own places each saved. If 12 statements a place explains it, write the reason above. If not, stop.
- **Group file bytes.** The group files' bytes still grow with the graph: each own place rewrites a whole group file, 2.0 KB at the small size and 5.8 KB at the grown size, and a group holds a 64th of the nodes. At a million nodes a group is much larger, and a drop that pushes ten nodes writes ten of them. Fixing it means a places-file format of more groups, or appending to a group, with the "Devices in step" and `CopyRules` upkeep. It is its own item, filed by the main session as a follow-up. This item cuts a drop from 64 files to a few.
- **A drop's neighbours span many chunks.** At the budgets' sizes the graph has 1 or 2 chunks (16,384 nodes each, 256 KB each). At a million, a drop's 2,000 neighbours could span many chunks and send up to 15 MB to the windows at once. Not measured here. Report if the grown run's `aleph:graph-changed` send for the drag is past 600 KB, or if the main process's longest hold passes 250 ms.
- **Old workspaces hold many own places** from the time every settle move was saved as own. A neighbour that already holds one keeps being saved as own, by the answer. A workspace dragged many times keeps writing more own places per drop until its layout is reset. Nothing here migrates them: there is no way to tell a hand place from a settle's afterwards. The budgets' copies start with few.
- **Quit without a close** (a crash): the index keeps the layout and the chunks, and the folder's files lack the neighbours' new places. The next open's check of every group (`install` marks all changed) writes them. This is the accepted looser state, bounded by one launch.
- **A second drag during a settle.** `placedByHand` unions the sets. If an interrupted drop leaves the set alive after a settle that never ends, the next `endMoving` sends its nodes as hand. This is harmless: they are nodes a person placed.
- **Follow-up to file (the main session):** the open's settle that saves up to 2,000 new nodes as own places (`localRun(unplaced…)`) is the same kind of write. Under the from-scratch rule those nodes belong in the layout. It needs his word because it is a product-visible choice about what travels in the record.

## 6. Open questions

None.
