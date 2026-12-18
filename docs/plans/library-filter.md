# Plan: a Filter section in the Library's View panel

Item: "The Library's View panel has the Filter section every other list has, combined with its All and Orphans choice, and stays within the quarter-second budget at the Library's largest sizes" (01a20992-cec5, Outliner), answered 2026-11-23 ("add it, with a plan first"). Planned 2026-11-24 on Opus. **Status:** answered by the author 2026-11-24 (end of section 6): build it as written.

The plan below is complete and needs no answer before work starts. Two questions are for Miguel. Neither blocks the work, because the code this plan builds stays whichever way he answers.

**What I checked myself.** I changed no project file. The lock file `/private/tmp/claude-501/aleph-ea15-measuring.lock` was not there when I worked (23:10–23:30). So I took one measurement on SQLite alone. I loaded a made-up Library into a throwaway index, at 28,000 and 84,000 nodes, each node with one row under it, and timed the costs. The script lived in the session scratchpad; its index was deleted after the run. The numbers are under Budget.

---

## 1. Goal and non-goals

**Goal.** The Library's View panel gets the Filter section every other list has. It uses the same editor, the same `SearchSetupPanel`, in the same panel component.
- The filter works together with the panel's All / Orphans choice.
- It is kept in the workspace's settings, so it survives a relaunch and reaches the phone.
- Keeping it current costs each write a few milliseconds at any size.
- At the Library's real sizes (1,805 nodes today; about 28,000 in a 100,000-block workspace) every step stays under the quarter-second budget.

**Non-goals.**
- The Page View options opening in line under a page's title. That is a separate item. Here the panel's contents stay one component (`ViewPanel`), so that item can move them into another container.
- Saving the All / Orphans choice. It stays the window's own state, as today.
- Making the first ask for orphans faster (E62).
- The million-block first-build case (E68 below, Open question 2).
- Filters on other lists. Their behaviour is unchanged.
- Fixing the lag that list filters share with each other. A clause whose answer changes without any row being named (the clock, a relation reaching past the row) lags on every list today; the Library's filter shares that.

## 2. Decisions already made

**D1. Scope: the Library's filter tests the Library's own nodes only.** It shows each node that matches. Opening a node in place shows all of its rows, unfiltered.
- Why: the Library is a list of nodes. Walking everything under it means walking most of the workspace: 99 ms at 28,000 nodes and 590 ms at 84,000, with one row each.
- The general keeper also walks it all again after every write that adds or moves a row anywhere under the Library, so every Enter inside any page. Open question 1 asks Miguel to confirm this scope.

**D2. All / Orphans combines with the filter as "both".** With Orphans on, the list shows the orphans that match. Orphans stays unsaved and resets to All, as today.
- Why: the item asks the two to work together, and Orphans is session state today.

**D3. What the chip under the title says.**

| Set | Chip |
|---|---|
| Filter alone | "Filtered: 40 of 1,805" (of the Library's nodes) |
| Orphans and the filter | "Orphans · Filtered: 2 of 12" (of the orphans) |
| Orphans alone | "Orphans" (unchanged) |

- The Library's chip never names its resting sort (Created ↓). A sort you choose is named as today: "Orphans · Text ↑ · Filtered: 2 of 12".
- The chip's numbers get thousands separators on every list.
- Why: the line counts what the list shows. The voice guide asks for separators. The Library already leaves its resting view unnamed (2026-11-13).

**D4. Where the filter is stored.** In `.aleph/settings.json`, under `library.view.where`. The value is the `:FILTER_QUERY:` text as one JSON string.
- `DrawerViewLines` gains `where: string | null`.
- Why: `viewDrawerValues` already returns this name and `setBlockView` already passes those lines into the settings.
- One string is one leaf in the document shared between devices (`settingsLeaves`). Two devices editing it at once keep the later edit whole, never a mix of the two.

**D5. How it reaches the kept filter.** No new route is needed.
- `applyLibraryView` gains `viewWhere`, and `setBlockView` stops stripping `where` for the Library.
- So `getBlockView(LIBRARY)` carries `where`, and from there every existing reader follows: the Outliner's `filtered`, `filteredListsOf` for the snapshot, the View button's dot and Clear.

**D6. The keeper.** The Library's filter is a kept set of matching node ids. It lives in a new file, `services/library-filter.ts`, class `LibraryFilter`, owned by `ListFilters` (`filters.library`). It is never a `KeptFilter`.
- Its query is the user's filter joined with `{ kind: 'relation', relation: 'child-of', target: LIBRARY_BLOCK_ID }`.
- Built whole on the search thread (`SearchRuns.run`). Writes made during the run are caught up afterwards. Without the thread it is built on the main process.
- After that, each change set re-tests only the ids it names.
- Why: the build stays off the main process. The upkeep grows with the size of the write, never with the Library. This is the direction E62 already names: on the search thread, as a sort is.

**D7. The window.** Under the filter, a window is cut from the Library's kept order (`ListKeeper.kept`) by skipping nodes the filter doesn't show. Without a kept order, the read takes `only` with the shown ids.
- Why: the kept order already exists while the Library is open. The cut costs 0.5 ms at 28,000 and 1.4 ms at 84,000, and needs no second sort.

**D8. Typing.** A Library node you are typing in stays shown until you leave it (the hold). Unlike other lists, no node "new to the list" is held.
- Why: the Library takes no rows typed into it (spec §6.3). Nodes reach it only by filing.

**D9. The phone.**
- The snapshot carries `filter: { matched, total, shown: { [LIBRARY]: [...matched ids] }, ownRows: true }`.
- The phone stops passing a filter marked `ownRows` down to the rows under the list.
- No Orphans on the phone.
- Why: Orphans isn't saved. Without the flag, the phone would hide a node's rows when it is opened in place.

**D10. Unchanged.** No schema migration, no `LOAD_VERSION` change, no change to any `.org` file. Emacs is unaffected. No version bump.
- Why: only settings and the index's own row change, and this is a backlog item, not a stage.

**D11. Empty states.**
- Filter alone: the existing "No nodes match the filter. Clear it to see them all."
- Orphans alone: the existing "No orphans…" line.
- Both on: a new line, "No orphans match the filter. Clear it to see them all."
- Only one of these shows at a time.

**D12. Where to work.** In a worktree, `.claude/worktrees/library-filter`, on branch `library-filter`. One commit at the end. The main session cherry-picks it, ticks the backlog item, rebuilds Miguel's Aleph and installs the phone build.
- Why: `docs/testing.md`, Working in a worktree. The brief also forbids the executor touching the live workspace, which `pnpm backlog` writes.

**D13. Large writes.** While a large write runs, the Library filter's whole runs wait, exactly as `searches`' and `lists`' do (`filters.holdRuns()` and `filters.unholdRuns()`).
- Why: the thread reads only committed rows.

## 3. Ordered steps

Paths are relative to the worktree root. "Check" is what proves the step worked.

### Step 0: set up, and respect the lock
1. If `/private/tmp/claude-501/aleph-ea15-measuring.lock` exists, run no build, test, typecheck or probe while it exists. Write the code (steps 1–8), then stop and report (section 5).
2. Make the worktree and its links:
   ```
   git worktree add .claude/worktrees/library-filter -b library-filter main
   cd .claude/worktrees/library-filter && git merge --ff-only main
   bash packages/desktop/scripts/worktree-deps.sh
   ```
   **Check:** `git log -1` shows main's head. `ls -l packages/desktop/node_modules/@aleph/shared` points into the worktree.

### Step 1: shared types (rule 3)
**[library-settings.ts](../../packages/shared/src/types/library-settings.ts)**
- `DrawerViewLines` gains `where: string | null`. Comment: the `:FILTER_QUERY:` text, the query's JSON, kept as one string so the document between devices keeps it whole.
- `DEFAULT_LIBRARY_SETTINGS.view` gains `where: null`.
- `readLibrarySettings` reads `where: line(v['where'])`, and its "all null" test includes `where`.

**[snapshot.ts](../../packages/shared/src/types/snapshot.ts)**
- `SnapshotFilter` gains `ownRows?: true`. Doc: the filter picks the list's own rows alone and the rows under each show whole, the Library's; `shown` then names the list alone.
- `SnapshotNode.filter`'s doc gains: "…until a list with a filter of its own, and no further than the list's own rows when `ownRows`".

**[workspace-leaves.test.ts](../../packages/shared/src/types/workspace-leaves.test.ts)**
- Add: settings whose `library.view.where` holds a query string give exactly one leaf, `['library','view','where']`, whose value is that string.

**Check:** `pnpm --filter @aleph/shared typecheck` reports 0 errors. `pnpm --filter @aleph/shared exec vitest run src/types/workspace-leaves.test.ts` passes.

### Step 2: the view in settings
**[views.ts](../../packages/desktop/electron/main/services/views.ts)**
- In `setBlockView`, delete the stripping (the comment "The Library filters by its orphans alone…" and the `own` line). Write `view` as given.
- In `applyLibraryView`, pass `viewWhere: lines.where` to `readDrawerView`.

**[library-view.test.ts](../../packages/desktop/electron/main/services/library-view.test.ts)**
- Add: "keeps a filter in the folder's settings, in the drawer's words, and brings it back at an open".
  - `setBlockView(ctx, LIBRARY, { ...LIBRARY_RESTING_VIEW, where: { filter: { kind: 'text', text: 'saga' } } })` writes `readWorkspaceSettings(folder).library.view.where` equal to `formatViewWhere` of that query.
  - No file text holds `FILTER_QUERY`.
  - `applyLibraryView` given those settings gives `getBlockView(LIBRARY).where` equal to the query.
  - `setBlockView(ctx, LIBRARY, LIBRARY_RESTING_VIEW)` leaves `where` null.
- Update the existing literals to carry `where: null`.
- This test fails before the change, because of the stripping.

**Check:** `pnpm test:guarded electron/main/services/library-view.test.ts` (in `packages/desktop`) passes.

### Step 3: the keeper, `LibraryFilter`
Create [library-filter.ts](../../packages/desktop/electron/main/services/library-filter.ts). Its header comment states D1, D6 and D8, and names its test.

**Exports**
- `libraryQuery(filter: FilterNode): FilterNode`. If `filter.kind === 'all'`, return `{ kind: 'all', children: [...filter.children, CHILD_OF_LIBRARY] }`. Otherwise return `{ kind: 'all', children: [filter, CHILD_OF_LIBRARY] }`. The query stays flat, so a clause by meaning sits where `meaningCut` reads it.
- `class LibraryFilter`, with `constructor(runs: WholeRuns | null, notify: (lists: ReadonlyArray<string | null>) => void)`. `WholeRuns` comes from `search-kept.ts`.

**State**
- `kept: { query: string; compiled: CompiledQuery | null; matched: Set<string> } | null`
- `held: string | null` (a block id)
- `running` (as in `ListKeeper`): `{ query, since: Set<string>, again: boolean, done: Promise<…> }`
- `generation`, `heldRuns` and `unheld`, as `ListKeeper.hold` and `unhold`

**`get()`** returns `kept`.

**`shows(block)`** returns `kept.matched.has(block) || block === held`.

**`shownIds()`** returns `[...matched]` plus `held` when it is set and not already in `matched`.

**`async ready(ctx)`**
1. `query = formatViewWhere(getBlockView(ctx.db, LIBRARY_BLOCK_ID)?.where)`.
   - If it is null: set `kept = null` and return null.
   - If `kept?.query === query`: return `kept`.
   - If a run is out for this query: await it.
2. Otherwise run, up to 3 tries:
   1. Wait while runs are held.
   2. Return null if `generation` moved.
   3. Clear `since`. Set `again = false`.
   4. `compiled = await compileQuery(ctx, libraryQuery(structuredClone(parseViewWhere(query)!.filter!)))`.
   5. If `compiled === null`, keep `{ query, compiled: null, matched: new Set() }`.
   6. Else `limit = countChildRows(ctx, LIBRARY_BLOCK_ID, {}) + 1024`.
   7. `matches = runs ? await runs(compiled.filter, limit, compiled.meaning) : null`.
   8. If `matches` is null (no thread, or it failed): `matches = matchBlocks(ctx, compiled, new Set(), limit, { kept: true })` on the main process.
   9. Return null if `generation` moved.
   10. If `again`, try again.
   11. If the view's query is no longer `query`, return the current `kept`.
   12. `matched = new Set(ids)`.
   13. Catch up: for the ids in `since`, delete each from `matched` and add the ones `retestBlocks(ctx, compiled, [...since])` matches.
   14. Keep it and return it.

**`take(ctx, body, names)`**
1. If `body.all`, call `clear()` and return.
2. Return if nothing is kept and nothing is running.
3. `unsure` = `body.globals` includes `definitions`, `tag-settings` or `meaning`.
4. `query` = the view's query now.
5. `candidates` = the unique ids of `blocks`, `tags`, `fields`, `refs` and `places`, plus every non-null id in `lists` other than the Library.
6. If a run is out: add `candidates` to its `since`. If `unsure`, or `query` differs from the run's, set `again = true`.
7. If kept and (`unsure` or `query !== kept.query`): set `kept = null`, call `names(LIBRARY)`, return.
8. If kept and `candidates` is not empty:
   - Note for each candidate whether `shows(id)` was true.
   - Delete the candidates from `matched`.
   - Add back the ones `retestBlocks(ctx, kept.compiled, candidates)` matches. With a null `compiled`, add none.
   - If any candidate's `shows` changed, or `matched.size` changed, call `names(LIBRARY_BLOCK_ID)`.

**`hold(ctx, placement)`**
- `block` = `SELECT block_id FROM placements WHERE id = ? AND parent_id = LIBRARY` (null for none).
- If unchanged, return `[]`.
- Note whether the old or the new held block is unmatched. Set `held`.
- If either was unmatched and the filter is kept, call `notify([LIBRARY])` and return `[LIBRARY]`. Otherwise return `[]`.

**`holdRuns()` / `unholdRuns()` / `clear()`**
- As `ListKeeper.hold`, `unhold` and `clear`. `clear()` raises `generation` and drops `kept`, `running` and `held`.

**[list-filter.ts](../../packages/desktop/electron/main/services/list-filter.ts)**
- Constructor: `constructor(notify = () => {}, { runs = null }: { runs?: WholeRuns | null } = {})`, with `readonly library = new LibraryFilter(runs, notify)`.
- `ready(ctx, list)`: if `list === LIBRARY_BLOCK_ID`, `await this.library.ready(ctx)` and return null. Comment: the Library's filter is read through `library`.
- `get(list)`: unchanged. It never holds the Library.
- `take`: move the `names` helper above the early return. Call `this.library.take(ctx, body, names)` first, then keep `if (this.kept.size === 0) return`.
- `hold`: the signature becomes `hold(ctx: Ctx, list: string, row: string | null)`. For the Library, return `this.library.hold(ctx, row)`. `holdFilterRow` passes `ctx`. Update the two calls in `list-filter.test.ts`.
- `clear()` also clears `library`. Add `holdRuns()` and `unholdRuns()`, which forward to `library`.
- `listFilterCounts(ctx, list, orphansOnly = false)`: Library branch below.
- `listFilterShown(ctx, list)`: Library branch below.

`listFilterCounts`, Library branch:
1. `await filters.ready(ctx, LIBRARY)`, where `filters` is `ctx.filters ?? new ListFilters()`.
2. `kept = filters.library.get()`. Return null if it is null.
3. `orphans` = `ctx.lists?.orphans(ctx) ?? libraryOrphans(ctx.db)`, asked only when `orphansOnly`.
4. `total` = `orphansOnly ? orphans.size : countChildRows(ctx, LIBRARY_BLOCK_ID, {})`.
5. `matched` = `orphansOnly ?` the count of the intersection (walk the smaller set) `: kept.matched.size`.

`listFilterShown`, Library branch:
- Return `{ matched: kept.matched.size, total: countChildRows(ctx, LIBRARY_BLOCK_ID, {}), shown: { [LIBRARY_BLOCK_ID]: [...kept.matched] }, ownRows: true }`.

**Check:** `pnpm typecheck` in `packages/desktop` reports 0 errors. If the lock allows, run step 8's unit files for the keeper now.

### Step 4: windows under the Library's filter
**[list-kept.ts](../../packages/desktop/electron/main/services/list-kept.ts)**
- `kept(ctx, parentId, view, orphansOnly, shows?: (block: string) => boolean)`.
- When `shows` is given, return `this.orderOf(ctx, { ...kept, entries: kept.entries.filter((e) => shows(e.block)) })`.
- `byBlock` stays whole. `indexOf` then answers -1 for a hidden node.

**[list-window.ts](../../packages/desktop/electron/main/services/list-window.ts)**, in `readChildrenWindow`:
- `library` = when `read.within === LIBRARY_BLOCK_ID && parentId === LIBRARY_BLOCK_ID`, `ctx.filters?.library` if its `get()` isn't null; else null.
- `filter` = `ctx.filters.get(read.within)` only when `read.within` is set and is not the Library. A read under the Library at any other depth reads unfiltered, as D1 says.
- Pass `library ? (b) => library.shows(b) : undefined` to `ctx.lists?.kept(...)`.
- In the base: with `orphansOnly`, `base.only = orphans.filter(shows)`. Without it, `base.only = library.shownIds()`.
- Rows' `facts.children` keep their own counts under the Library. The override stays for `filter` alone.

**Check:** `pnpm typecheck` reports 0 errors.

### Step 5: the session and the IPC
**[workspace-session.ts](../../packages/desktop/electron/main/workspace-session.ts)**
- `new ListFilters(sendLists, { runs: searchRuns === null ? null : (filter, limit, meaning) => searchRuns.run(filter, limit, meaning) })`.
- In `WriteLine`'s `begin`, add `filters.holdRuns()` beside `lists.hold()`.
- In `end`, add `filters.unholdRuns()` beside `lists.unhold()`.

**[registry.ts](../../packages/desktop/electron/main/ipc/registry.ts)**
- `get_list_filter_counts: (c, x) => listFilter.listFilterCounts(c, a(x, 'list'), a<boolean | undefined>(x, 'orphansOnly') === true)`.

**Check:** `pnpm typecheck` reports 0 errors.

### Step 6: the window's side (renderer)
**[ipc.ts](../../packages/desktop/src/lib/ipc.ts)**
- `getListFilterCounts(list, orphansOnly = false)` sends `{ list, orphansOnly }`.
- The same parameter goes into the interface and implementation in [local-data-service.ts](../../packages/desktop/src/services/local-data-service.ts) and the passthrough in [recorded-data-service.ts](../../packages/desktop/src/services/history/recorded-data-service.ts).

**[ViewPanel.tsx](../../packages/desktop/src/components/ViewPanel.tsx)**
- The Filter row's condition becomes `!isSearch`.
- The header comment says the Library has it too, combined with Show.

**[ViewChip.tsx](../../packages/desktop/src/components/ViewChip.tsx)**
- `useFilterCounts(blockId, filtered, orphansOnly)` passes `orphansOnly` and re-reads when it changes.
- The sort part and sentence are skipped when `blockId === LIBRARY_BLOCK_ID` and the sort is `created` / desc.
- The chip part reads ``Filtered: ${matched.toLocaleString('en')} of ${total.toLocaleString('en')}``.
- On the Library, the tooltip uses `libraryFilterSentence(counts, orphansOnly)` with the strings in step 9.

**[Outliner.tsx](../../packages/desktop/src/components/Outliner.tsx)**
- The read's options: `{ ...(orphansOnly ? { orphansOnly } : {}), ...(filtered !== null ? { within: filtered } : {}) }`, or `undefined` when neither is set.
- Empty states (D11): both set gives the new line. Orphans alone gives the orphans line. Filter alone gives the filter line.

**[OutlineItem.tsx](../../packages/desktop/src/components/OutlineItem.tsx)**, line 744:
- `filterHere` = the row's own filter, else `filterAbove === LIBRARY_BLOCK_ID ? null : filterAbove`.
- Comment: the Library's filter picks its nodes alone; the rows under one show whole.
- The Library's own rows keep `filterAbove = LIBRARY`, so their hold still goes out.

**[LibraryFilter.tsx](../../packages/desktop/src/components/LibraryFilter.tsx)**
- Header comment: Show works with the panel's Filter, the list showing what both keep.

**Check:** `pnpm typecheck` reports 0 errors.

### Step 7: the phone
**[Snapshot.swift](../../packages/mobile/Aleph/Snapshot.swift)**
- `SnapshotFilter` gains `var ownRows: Bool? = nil`. Use `var` with a default so the existing memberwise init in the tests still compiles.

**[Outline.swift](../../packages/mobile/Aleph/Outline.swift)**, in `rows(of:in:open:)`:
- `let below = within?.ownRows == true ? nil : within`.
- Use `below` for the recursive `walk(... above:)` and for the `holds` check, as `filter(of: child, above: below)`.

**[RowView.swift](../../packages/mobile/Aleph/RowView.swift)** `FilterLine`
- When `ownRows`, the accessibility label leaves out "each shown under its parents".

**[OutlineTests.swift](../../packages/mobile/AlephTests/OutlineTests.swift)**
- Add: a snapshot whose Library has `filter` with `ownRows: true` and `shown: [library: [matchedNode]]`.
- `Outline.rows(of: library, …, open: [the matched node's key])` lists the matched node and both its rows. The unmatched node is absent.

**Check:** the simulator test run from `docs/testing.md`, The phone, shows `✔ Test run with N tests` with no failure.

### Step 8: the tests that hold it (desktop)
**[list-filter.test.ts](../../packages/desktop/electron/main/services/list-filter.test.ts)**: a new `describe("the Library's filter")`.
- **Matches and rows:** "keeps the Library's nodes its query matches, and leaves their rows whole". On `SOURCE`, file two rows with `addTag(…, 'task')`. Set a text filter matching one Library node. After `await filters.ready(ctx, LIBRARY)`:
  - `filters.library.get().matched` equals that node alone.
  - A window `{ parentId: LIBRARY, within: LIBRARY }` lists it alone.
  - A window of that node's own list with `within: LIBRARY` equals the same window without `within`.
- **Typing:** "keeps a node typed out of it until it's left", with `filters.hold(ctx, LIBRARY, placementOf(node, LIBRARY))`. Mirror the existing generic case.
- **The walk:** `describe.each` over four Library filters: text `'a'`, tag `has-any ['task']`, `not` of that tag, `shape: 'children'`. Each follows a random walk of `STEPS`, built as the generic walk is, slices included. After every step:
  - `matched` equals a fresh `new ListFilters().library` build's `matched`.
  - `LIBRARY` was named in a change set whenever the shown set or the count changed.
- **The thread's catch-up:** a fake `runs` computes its matches, then makes a write (`addTag` on a Home row) and drains its change set into `filters.take` before resolving with the older matches. After `ready`, the newly filed node is in `matched`.

**[list-kept.test.ts](../../packages/desktop/electron/main/services/list-kept.test.ts)**
- Extend the walk's lists with the Library read under its filter, with and without `orphansOnly`.
- Both ctxs carry a `ListFilters`, and a tag filter is set on the Library at setup.
- The kept cut must equal the read sorted whole, after every step.

**[list-window.test.ts](../../packages/desktop/electron/main/services/list-window.test.ts)**
- Add an `it` for the Library under a filter, with a `ListFilters` in ctx.
- Every window `{ parentId: LIBRARY, within: LIBRARY }` (and with `orphansOnly`) equals its slice of `wholeShown(LIBRARY)` filtered to `filters.library.shows`, after each walk step.

**[statement-scans.test.ts](../../packages/desktop/electron/main/statement-scans.test.ts)**
- Add, in the style of "a kept order …, moving the rows a write changed": "the Library's filter, taking a write and cutting a window, reads no table whole".
- Record `filters.take` of a one-row write and a `readListWindows` under the filter.
- Expect no `wholeScans` and no `listWalks(…, LIBRARY_BLOCK_ID)`.

**[snapshot.test.ts](../../packages/desktop/electron/main/org-sync/snapshot.test.ts)**
- Add: with a Library filter, the snapshot's Library node carries `filter` with `ownRows: true`, `shown` naming only the Library, and `matched` and `total` equal to the keeper's.

**Check:**
```
pnpm test:guarded electron/main/services/list-filter.test.ts electron/main/services/list-kept.test.ts electron/main/services/list-window.test.ts electron/main/services/library-view.test.ts electron/main/statement-scans.test.ts electron/main/org-sync/snapshot.test.ts
```
All pass.

### Step 9: strings, then the e2e spec
**Strings**
- **Tooltip, Library, counts known** (`libraryFilterSentence`):
  - "{m} of the Library's {t} nodes match the filter."
  - "1 of the Library's {t} nodes matches the filter."
  - "None of the Library's {t} nodes match the filter."
  - "The Library's one node matches the filter." / "The Library's one node doesn't match the filter."
  - "The Library holds no nodes."
- **With Orphans:**
  - "{m} of the {t} orphans match the filter."
  - "1 of the {t} orphans matches the filter."
  - "None of the {t} orphans match the filter."
  - "The one orphan matches the filter." / "The one orphan doesn't match the filter."
  - "The Library has no orphans."
- **Counts unknown:** "Only the Library's nodes that the filter matches." / "Only the orphans that the filter matches."
- **Empty state:** "No orphans match the filter. Clear it to see them all."
- **Mechanics:** ’ for apostrophes; numbers through `toLocaleString('en')`.

**[view-filter.spec.ts](../../packages/desktop/e2e/view-filter.spec.ts)**: a new test, "the Library's filter keeps its matching nodes, with Orphans, in the settings and after a relaunch".
- **Fixture:** a Library of five made-up nodes, two tagged `:saga:` (one of them with two rows under it) and two orphans. The id prefix is `lf…`.
- **The panel:** open the Library and its View button (`.section-title-wrapper .page-view-button`). Add `+ Text` "saga" in the panel, or a tag criterion.
  - The Library lists the matching nodes alone.
  - The chip reads "Filtered: 2 of 5" with its tooltip.
  - The View button shows its dot.
  - `.aleph/settings.json` → `library.view.where` holds the query.
- **Orphans:** turn Orphans on. The list shows the orphans that match, and the chip reads "Orphans · Filtered: …".
  - With none matching, the new empty state shows.
- **Opening in place:** opening a matching node in place shows both its rows.
- **Typing:** a matching node retyped so it no longer matches stays until Escape, then leaves.
- **Relaunch:** `ws.relaunch()` keeps the filter (Orphans back on All).
- **Clear:** the chip's Clear brings all five back and takes the dot off.
- Use `ControlOrMeta`. Write a local `libraryRows` helper like the one in `home-and-library.spec.ts`.

Build into the scratchpad, never `release/`:
```
cd packages/desktop
node_modules/.bin/electron-vite build && npm_config_user_agent="pnpm/9.0.0 npm/? node/$(node -v) darwin arm64" node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=$SCRATCH/release
```
Check that `app.asar` is about 116 MB (`docs/testing.md`).

**Check:**
```
env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph node_modules/.bin/playwright test e2e/view-filter.spec.ts e2e/home-and-library.spec.ts e2e/views.spec.ts e2e/view-panel-layout.spec.ts --workers=1
```
All pass, about 1–2 minutes. Stop the test app by its pid only.

### Step 10: the probe
Create [library-filter.spec.ts](../../packages/desktop/audit/library-filter.spec.ts), modelled on `long-lists.spec.ts`: the same hold observer, `invoke` and `readWindow` helpers.

**Filters (structural, so the grown copy's notes are never named):**
- (a) `shape: 'children'` (broad)
- (b) text `'e'` (broad prefix)
- (c) `time created within 30 days` (narrow)

**For each filter, record the main process's longest hold and the call's time for:**
1. `set_block_view` on the Library with the filter, then the first `read_children_windows` `{ parentId: LIBRARY, within: LIBRARY, at: { index: 0 }, count: 50 }` (the build)
2. the same read again
3. a read at `index: length - 50`
4. `get_list_filter_counts`, with and without `orphansOnly`
5. a read with `orphansOnly` and `within`
6. `add_tag` of a made-up tag `probe-filter` on a Home row, which files it into the Library, followed by a window read
7. an `update_block` of a Library node's text

Write the results to `audit/results/<label>.json`.

**Run:** grow 28,000- and 56,000-block folders into the scratchpad with `pnpm grow-workspace --from ~/Documents/evalspace --blocks <n> --out <dir>`. The script only reads its source. Run with the model set aside, as the long-lists probe does:
```
AUDIT_INDEX_MINUTES=0 AUDIT_SPEC=library-filter.spec.ts AUDIT_APP=<scratch build> AUDIT_WORKSPACE=<folder> AUDIT_LABEL=lf-28k pnpm efficiency
```
About 3 minutes each.

**Check:** every main-process hold is 250 ms or less at both sizes. The take of a write and the window cut are 50 ms or less. The first filtered window lands within 250 ms for all three filters.

### Step 11: the docs (same commit)
- **[view-filter.md](view-filter.md):** a new section "The Library (<commit date>)" holding D1–D9, D11, D13, the states table (section 4) and the tests. Mark the line "The Library's view keeps no filter" as replaced on that date.
- **[spec.md](../spec.md):**
  - §6.3: the panel's Filter, combined with Show, kept in the settings.
  - The Filter bullet near line 3760: "the Library filters by its orphans" becomes the Library's filter picking its nodes, combined with Orphans, its query in the settings.
- **[engine.md](../engine.md):**
  - Views in the files: the `library` section holds the filter's query too.
  - Filters: a paragraph on `LibraryFilter`, which keeps a set of matches, is built on the search thread, re-tests the named ids, and cuts its windows from the kept order.
- **[efficiency-audit.md](../efficiency-audit.md):**
  - Update E36 with the subtree walk's numbers and the Library's own path.
  - Add E68 (section 5).
  - Add the probe's results under the Library's sizes.
  - Add the probe to `docs/testing.md`'s table with its run time.
- **[copy-audit.md](../copy-audit.md):** rows for the new tooltip sentences and the empty state, and a note on #106 about the chip's separators.
- **[design-system.md](../design-system.md):** D125 and D22 each gain a line: the Library's panel has Filter, with no new primitive.

**Check:** `git diff --stat` lists only the files named in this plan. Commit once on `library-filter` with the attribution lines your session gives:
```
feat(library): the View panel's Filter on the Library, with All and Orphans
```

## 4. Verification

**States and motion.** All follow D125: a filter puts rows in place without travel.

| State | What shows | Motion |
|---|---|---|
| No filter | as today | none |
| Editing | the Library answering each criterion | rows leave and arrive as a re-read brings them, no travel |
| Filtered | "Filtered: 40 of 1,805", the View button's dot | the chip changes in place |
| Filtered with Orphans | "Orphans · Filtered: 2 of 12" | the same |
| None match | the filter's empty state, or the new orphans one | as the other empty states |
| Typing a node out of the filter | it stays | it leaves when you go, without travel |
| A node opened in place | all its rows | as any row's opening |
| On the phone | the matching nodes, the line under the title, each node's rows whole | none |

**Commands, in order** (each after checking the lock, all in `packages/desktop` of the worktree unless named):

| # | Command | Expected |
|---|---|---|
| 1 | `pnpm --filter @aleph/shared typecheck`, then `pnpm typecheck` | 0 errors each |
| 2 | `pnpm --filter @aleph/shared exec vitest run src/types/workspace-leaves.test.ts` | pass |
| 3 | `pnpm test:guarded` with step 8's six files | all pass, about a minute with the walks |
| 4 | the scratch build and step 9's e2e command | 4 spec files pass |
| 5 | the phone tests in the simulator | `✔ Test run with N tests`, none failing |
| 6 | the probe at 28k and 56k | step 10's thresholds met; a 100k run only on a quiet Mac with the memory free |

Not run: the full unit suite and the full e2e suite. Both wait for Miguel's word.

**Budget.** Measured 2026-11-24 on SQLite alone, on a made-up Library with one row under each node. The last column is projected from 84,000 to 280,000 (×3.33), a million-block workspace's Library.

| Cost | 28,000 nodes | 84,000 | ~280,000 |
|---|---|---|---|
| The Library's own rows read | 7.9 ms | 30.6 ms | ~100 ms |
| Walk of everything under the Library (the general keeper, rejected) | 99 ms | 590 ms | ~2,000 ms, at every write under it |
| First build by matches, narrow (a tag) | 1.8 ms | 11 ms | ~40 ms |
| First build by matches, text "alpha" | 10 ms | 43 ms | ~140 ms |
| First build, broad (not a tag) | 59 ms | 221 ms | ~740 ms |
| First build, broad (has rows) | 68 ms | 229 ms | ~770 ms |
| Re-test of a write's 20 named rows | ≤ 0.4 ms | ≤ 1.2 ms | ~4 ms |
| Window cut from the kept order, at the far end | 0.5 ms | 1.4 ms | ~5 ms |

The builds were measured without the `child-of` join. With it, a broad filter starts from the Library's own nodes, half the blocks here, so the build should take at most what is shown.

**Verdict:**
- At 28,000 nodes every path fits the quarter second, even on the main process.
- At ~280,000, the upkeep, the cut and the counts fit.
- The first build fits for a narrow filter. A broad one takes about 0.75 s on the search thread. The main process holds none of it, but the filtered list arrives that late. That is E68, and Open question 2.

## 5. Risks and stop conditions

Stop and report in each of these cases:
- **The lock exists** at any check. Report what is written and which checks are left.
- **A refactor file needs a change:** `blocks.ts`, `placements.ts`, `workspace-ops.ts`, the writer (`org-writer.ts`) or the load (`load.ts`), for the typecheck or for any step. Only reading `countChildRows` from `placements.ts` is expected.
- **A walk finds the Library's `matched` apart from a fresh build** after a kind of step the four filters cover, and the fix needs `search-kept.ts`'s past-reads machinery.
- **Both read options need more than a few lines in `DataVersion.tsx`.** The Outliner's read now passes `orphansOnly` and `within` together. If the held list's key or the merge at `DataVersion.tsx` line 520 needs more than a few lines to carry both, stop.
- **The probe misses its thresholds** at 28k or 56k. Report the numbers. The likely culprits:
  - receiving the thread's answer: more than 50 ms once it lands
  - the counts with Orphans
- **A failure the change doesn't explain.** Run it on `HEAD` in a scratch worktree (`docs/testing.md`) before touching it. Report it if it fails there too.
- **Anything to file goes in the report, for the main session.** The executor never runs `pnpm backlog`; the brief forbids touching the live workspace. This includes the lag every list's filter shares (the clock, relations past a row).

**Phone build.** Until Miguel's phone runs the new build, an older build hides a node's rows when he opens one in place under the filtered Library. The main session installs the build.

**E68, for the ledger.** The Library filter's first build at a million-block Library: about 0.75 s for a broad filter, on the search thread. It happens at the first filtered open, at each change to the criteria, and after a change to a field's definition or a tag's settings. Direction: fill the first window from the kept order's head as the build goes, with E62. Test: the first filtered window at 100k lands in 250 ms for a broad filter.

**Merge overlap.** `OutlineItem.tsx` may take edits from the fields refactor branch. This plan changes one line there (744), so a merge conflict would be small.

## 6. Open questions (for Miguel; neither blocks the work)

**Q1. Does the Library's filter look only at the Library's own nodes, or inside them too?**
- **What it changes:** on other pages a filter also finds matching rows deep inside and shows them under their parents. Example: a filter for "budget" on the Library would also show the node "Trip to Lisbon" because one of its rows mentions a budget.
- **What this plan builds:** the Library's own nodes alone. "Trip to Lisbon" shows only if its own text says "budget". When you open a node, all of its rows show.

| | Own nodes (built) | Inside too |
|---|---|---|
| For you | Finds nodes by their own text, tags, properties and dates | Also finds nodes by their contents |
| Cost | A typed word costs about 1 ms of upkeep at any size | Every Enter inside any node walks the Library again: about 0.6 s at an 84,000-node Library (a frame is 16 ms; slow from 100 ms) |
| Work | This plan | A new kind of keeper first |

- **Recommendation:** own nodes. The inside-too version makes every keystroke slow on a large Library. A search node already finds rows inside nodes.

**Q2. Accept a broad filter's first build at a million blocks (about 0.75 s), filed as E68?**
- **What he sees today:** nothing; a million blocks don't open yet (E28).
- **The scenario:** a Library of 280,000 nodes and the filter "has rows under it". After each change to the filter, the list lands about three quarters of a second later. The app stays responsive meanwhile, and typing works.
- **The options:**
  - Accept and file now: no more work in this item.
  - Fix it here: the first window fills from the top of the sorted list as the build runs. That roughly doubles this item, and the window code it touches needs its own tests.
- **Recommendation:** accept and file. The fix belongs with E62 among EA15's remaining parts, which come after the fields refactor.

**Model note:** opus/medium for the executor, as the routing line says. The keeper's catch-up and the walks need care.

### The author's answers, 2026-11-24

- Q1: the Library's own nodes, as built (D1).
- Q2: accepted for now; E68 is filed in `docs/efficiency-audit.md` (step 11) for EA15's remaining parts, with E62.
