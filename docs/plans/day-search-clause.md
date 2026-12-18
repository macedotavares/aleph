# "Due on this day": a search clause that reads the day it sits on

Backlog macedotavares/aleph-backlog#1587, filed 2026-12-12 from your answers on #59. It builds on #1586, parts 3 and 4: Template rows drawn on days (28af4a11), and a Template search that runs while its day is on screen (be06e99a). Planned 2026-12-16.

## 1. Goal and non-goals

**Goal.** A search clause can compare a date with "this day": the date of the Calendar day the search sits on. Two cases count as done:
- A search on a day's page with "Due is this day" lists the nodes whose Due holds that day.
- The same search in the Template of the tag for every day shows each day its own list.

Example (invented data):
- #daily is the tag for every day. Its Template holds a search "Due today": open tasks whose Due is this day.
- Wednesday 16 December lists "Renew the library card".
- Thursday 17 December lists "Water the ferns".
- The same search with "Due < this day" lists what is overdue as of that day.

**Non-goals.**
- A list's filter in a view (`:FILTER_QUERY:`) doesn't offer "this day".
- Years and months: their Template rows aren't built (#1586). Rows can't sit under a year or a month either.
- The phone (part 5 of #1586).
- Moving a drawn search's run to the search thread. That is the finding of part 4 in `docs/efficiency-audit.md` and stays open.
- The budgets entry for a day with a Template search. #1586 owes it.

## 2. Decisions already made

Each one is the design a fresh build would take.

### 2.1 The stored form

- **D1. "This day" is a live date value, stored like Today.**
  - Reason: Today already works with every Date comparison (is, is not, <, ≤, >, ≥) and with Created, Edited and Done. "This day" then works with all of them too. A clause kind of its own would duplicate the Date field clause.
  - A Date field clause stores `{"type":"date","raw":"","dateConstant":"this-day"}`.
  - The Date clause (Created, Edited, Done) stores `"date":"this-day"`.
  - Example `:QUERY:` line, readable in plain Emacs:
    `{"filter":{"kind":"all","children":[{"kind":"task","state":"todo"},{"kind":"property","key":"Due","op":"eq","values":[{"type":"date","raw":"","dateConstant":"this-day"}]}]}}`
- **D2. The token is `this-day`.** It joins `this` and `this-parent` (FD2), the words a query already uses for "where the search sits".
- **D3. Rule 12 has nothing to cover.** The clause makes no tag, property or value. It names the user's own property by its name, as every property clause does. The day is found by its place under the Calendar.

### 2.2 The words

Write them as given. Then read them against the `ux-writing` skill and `docs/voice-and-words.md`. Change one only where it breaks a written rule of the guide, and say so in the report.

| Where | Words |
|---|---|
| The picker's button, beside Today and Now | `This day` |
| Words typed in "Type a date" that take it | `this day`, `este dia` (the way `hoje` and `agora` work) |
| The line under the field while those words are typed | `This day, where the search sits` |
| The clause's chip once taken | `this day` (lowercase, like the `today` and `now` chips) |
| The panel's note when the search sits on no day | `“This day” reads the date of the day a search sits on. This one sits on no day, so it lists nothing here.` |
| The MCP guide, a property's values | `"this-day" (the date of the day the search node sits on)` |
| The MCP error for a property value | `“{text}” is no date: write YYYY-MM-DD, YYYY-MM-DDTHH:MM, today, now or this-day.` |
| The MCP error for a Date clause | `“{date}” is no date: write YYYY-MM-DD, YYYY-MM-DDTHH:MM with before and after, today with on, or this-day.` |

- **D4. The typed-words line stays short.** `copy-audit.md` row 80 says this line sets the picker's width. If the e2e (step 8) finds the picker wider while it shows, use `This day, where it sits`.

### 2.3 Where the day comes from

- **D5. A search's day is the nearest Calendar day at or above the block the search sits under.**
  - The walk starts at the block "This node" names: the parent of the search's first place.
  - It goes up through first places (`ORDER BY rowid LIMIT 1`, as `thisNodesOf` does today), at most 100 steps, and never visits a block twice.
  - It stops at the first block for which `calendarDayDate(db, id)` returns a date. That function is in `services/calendar-blocks.ts`; `pnpm find-similar` found it, so no new date reader is written.
  - Reason: a search nested under a row inside a day still reads its day. So does a copy of a Template search on a node that sits in a day.
- **D6. A drawn search reads its day from the drawn row.**
  - The drawn read gets the day (`entry.nodeId`) beside `under`.
  - Reason: a search drawn under another drawn row has an `under` with no block yet, so a walk from it finds nothing.
- **D7. With no day above, the clause matches nothing.**
  - It is replaced by an empty Any, `{"kind":"any","children":[]}`, before the query compiles. The SQL for that is `1=0`.
  - Under a Not it matches everything, the same way a missing "This node" does.
  - Reason: this keeps the rule FD2 already has.
- **D8. An unresolved `this-day` that reaches the SQL anyway matches nothing.**
  - That can only be a view filter edited outside Aleph.
  - `dateComparisonSql` returns `1=0` for it. `timeComparisonSql` already returns `1=0`, because `localDayStart('this-day')` is null.

### 2.4 Where it is offered

- **D9. Search nodes offer "This day"; a view's filter panel doesn't.**
  - It is offered on every search node, wherever the search sits. Reason: the Template search is built on the tag's page, which is no day.
  - In code, `SearchSetupPanel` offers it when it has no `source`. A view's filter passes `source`.
- **D10. The Date clause takes it with on, before and after.**
  - Reason: Today goes with "on" alone because those times never lie in the future. A day on a page can be in the past, so "created before this day" means something.
  - Switching between these ops keeps "this day". "Today" keeps its own rule.
  - "in the last N days" takes no date.

### 2.5 States and motion

Every piece of new UI names its motion (`docs/design-system.md`, Motion).

| State | What shows | Motion |
|---|---|---|
| A search node's Date field clause, picker open | Live buttons `Today`, `Now`, `This day` on one line; Done on the line below, at the right | The picker opens and closes as today; the line breaks are static |
| Date clause, op "on" | `Today`, `This day` | as above |
| Date clause, op before or after | `This day` | as above |
| "this day" or "este dia" typed | The line under the field reads `This day, where the search sits`; Enter or Done takes it | Instant (motion rule 1) |
| Taken | Chip `this day`, with its ×, styled like today's chip (D85) | Instant (rule 6) |
| A search on a day, or under a row in it | Its results | List arrival rules as today, no travel (rule 2) |
| A drawn Template search on a day | That day's results; a new match about a second after writing pauses (part 4) | as today |
| A search on no day (the tag's Template on its own page, a page outside the Calendar) | No results. The note sits under the clauses as an `EmptyState size="list"` (`.search-setup-empty`, like `SemanticIndexNote`) | Appears and leaves at once with the answer (rules 2 and 6) |
| A view's filter panel | No `This day` button | none |

- **D11. In a search clause's picker the bottom row wraps inside the month grid.**
  - CSS: `.date-value-picker-actions.is-single { flex-wrap: wrap; row-gap: var(--space-1); contain: inline-size; }`.
  - `DateValuePicker` puts `is-single` on the actions `div` when `single` is set. Only search clauses set `single`.
  - Reason: Today, Now, This day and Done measure about 264 px against a 208 px grid. Without this, the picker would grow about 56 px and the grid would sit off-centre.
  - Other pickers keep their layout.
- **D12. The design-system entry is D161** (or the next free number when written): the third live button, the wrap, and the note.

### 2.6 How kept searches stay correct

- **D13. "This day" is resolved where "This node" is resolved, before the query is keyed and compiled.**
  - The kept key then holds the day's literal date. Two days' copies of one Template search are two kept queries, and nothing is shared wrongly.
  - The resolved clause is a plain date comparison, so `keptByRetest` keeps it by re-testing the rows each write names, as any literal date is kept.

| What changes | What keeps the list right |
|---|---|
| A node's Due is set, changed or cleared | The change set names the node in `fields`; the loose query re-tests it (existing path) |
| A node ticked, moved, trashed or restored | The re-test, as today |
| The search moves to another day, or a row above it moves | `nameWatchedNodes` already names the nodes below a moved block (`nodesBelow` includes the node itself). The re-ask resolves the new day, so the key is new |
| The day's heading rewritten outside Aleph (Aleph refuses it in the app, `block-edits.ts:260`) | New: the keeper records each asking node's day and names it when the change set's `blocks` holds that day (D14) |
| Midnight | Nothing to do: "this day" doesn't move with the clock. `readsClock` is false for it |
| The search's own query edited | `changes.queries` names it, as today |
| A drawn search | Runs whole at each read, again after writing pauses (part 4). Nothing is kept |
| The day's own fields (from its level's tag) | Play no part: the date comes from the day's heading |

- **D14. The day is recorded per asking node.**
  - `SearchKeeper` keeps `dayOfNode: Map<node, dayId>` and `nodesOnDay: Map<dayId, Set<node>>`.
  - They are set in `ids()` from the resolution, the same way `placeNode` sets the blocks above.
  - `nameWatchedNodes` adds `for (const id of changes.blocks) for (const n of this.nodesOnDay.get(id) ?? []) now.add(n)`.
  - The maps are left alone at `clear()`, as `aboveOf` is.
  - Cost: one Map lookup for each block a write names.

### 2.7 Efficiency

- **D15. "Is" on a Date field starts from the values covering that day.**
  - In `propertyCandidate`, an `eq` clause with one date value (a literal day or moment, a resolved this day, Today or Now) gets a candidate source: the holders of the field's values that cover that day.
  - It reuses `DATE_VALUES_COVERING_DAY_SQL` (migration v38's two indexes), the query a day's "Appears as" already reads.
  - SQL, checked with EXPLAIN on a fresh database:
    `SELECT hp.block_id AS id FROM (${DATE_VALUES_COVERING_DAY_SQL}) d CROSS JOIN block_property_values dv ON dv.id = d.id CROSS JOIN block_properties hp ON hp.id = dv.property_id WHERE hp.property_id = ?`
    Bindings: `[day, day, day, propertyId]`. The plan searches `idx_bpv_date_day` and `idx_bpv_date_range`.
  - Reason: without it, "Due is this day" walks every holder of Due, and that number grows with the years. A day's drawn search runs on the main process each time the day is on screen. With it, the run reads the few values on that day.
- **D16. The efficiency line** is a new step of `audit/day-template-search.spec.ts`: "a day with a due-on-this-day Template search, opened", at 100,000 blocks, with a Date field that 2,000 rows hold. Section 4.3 gives the numbers to expect.

### 2.8 Placement in files

- **D17. Two moves first, as their own commit.**
  - `thisNodesOf` moves from `search.ts` into a new `services/search-here.ts`.
  - `DateClauseValue` moves from `SearchClauseRow.tsx` into a new `components/DateClauseValue.tsx`.
  - Reason: both old files sit at their size ceilings (1,600 of 1,604, and 1,254 of 1,254). Moving parts of a file out needs no ceiling change and no `ratchet:` commit.
- **D18. The day the panel reads goes through a small read of its own, `search_day_of`, in `src/lib/calendar-ipc.ts`.**
  - The hook calls it directly, as `useFormulaValue` and others call their IPC modules.
  - Reason: `local-data-service.ts` is at exactly 1,000 lines, the limit, and has no ceiling to grow under.
  - A drawn row never asks: it sits on a day by construction (`drawnEntry(blockId) !== undefined`).
- **D19. The MCP takes `this-day`** for property values and for the Date clause's date. `queryForApp` already returns `dateConstant` as is.
  - Reason: a connection writes the same `:QUERY:` the panel writes.

## 3. Ordered steps

Work in `/Users/migueltavares/Documents/claude/aleph`, on main.

### Step 0. Before code

- Save this plan as `docs/plans/day-search-clause.md`.
- Read `docs/engine.md`: Kept searches; The Calendar's level tags, and its subsection on the Template rows a day draws.
- Run `pnpm test:inventory` from the repo root and keep its output for step 9.
- If no `working` note for #1587 is on the session board (issue 1215), post one naming the files this plan touches.

**Check.** The plan file exists. The note is up.

### Step 1. Shared types: `packages/shared/src/types/search.ts`

Add:

```ts
/** "This day" (#1587): the date of the Calendar day a search node sits on, resolved by its place before the query compiles (desktop services/search-here.ts). */
export const THIS_DAY = 'this-day'
export type DateConstant = 'now' | 'today' | typeof THIS_DAY
```

Add `holdsThisDay(node: FilterNode): boolean`:
- It walks all, any and not.
- A property clause holds this day when one of its values has `dateConstant === THIS_DAY`.
- A time clause holds it when `date === THIS_DAY`.

Add `resolveThisDay(node: FilterNode, iso: string | null): FilterNode`:
- It recurses through all, any and not.
- With `iso` null, each this-day clause becomes `{ kind: 'any', children: [] }`.
- Otherwise a property value becomes `{ type: v.type, raw: iso }` with no `dateConstant`, and a time clause's `date` becomes `iso`.

Change two predicates:
- `keptByRetest`, property case: `node.values.every((v) => v.dateConstant === undefined || v.dateConstant === THIS_DAY)`.
- `readsClock`, property case: `node.values.some((v) => v.dateConstant === 'today' || v.dateConstant === 'now')`.

Tests, in `packages/shared/src/types/search-query.test.ts`:
- `holdsThisDay` for a property clause, a time clause, nested under not and all, and a query without it.
- `resolveThisDay` with a date (property and time) and with null (the empty Any).
- `keptByRetest` is true and `readsClock` is false for a this-day property clause and a this-day time clause.

**Check.** From `packages/shared`:

```
pnpm exec vitest run src/types/search-query.test.ts src/search-query-check.test.ts
```

All pass. Before the change: 14 tests in 0.2 s.

### Step 2. Moves only (commit 1)

**`thisNodesOf`.**
- Move it from `packages/desktop/electron/main/services/search.ts` (lines 1217–1235) into the new `services/search-here.ts`, unchanged.
- Import it there in `search.ts` and in `search-kept.ts`.
- `search-here.ts` imports nothing from `search.ts`, so the imports form no cycle.

**`DateClauseValue`.**
- Move it from `packages/desktop/src/components/SearchClauseRow.tsx` (lines 1176–1254, with its imports) into the new `components/DateClauseValue.tsx`, unchanged.
- Import it in `SearchClauseRow.tsx`.

Before moving, grep callers and tests: `thisNodesOf` is used in `search.ts` and `search-kept.ts`; `DateClauseValue` only in `SearchClauseRow.tsx`.

Add the new files to their area in `docs/repo-map.md`.

**Check.**
- `pnpm typecheck` in `packages/desktop`: clean (about 13 s).
- `pnpm test:guarded electron/main/services/this-node.test.ts electron/main/services/search-kept.test.ts src/components/search-query-roundtrip.test.ts`: all pass.
- From the root: `pnpm check:readmes`, then `pnpm check:ratchet`. No rise, and both shrunk files are under their ceilings.
- Commit: `refactor(search): where a search sits, and a clause's date, in files of their own (backlog #1587)`.

### Step 3. Resolve "this day" in the main process

**In `services/search-here.ts`:**
- `export interface DrawnAt { under: string; day: string }`.
- `thisDayOf(ctx, from: string | null): { id: string; iso: string } | null`, the walk of D5.
  - The parent lookup goes through `statement(ctx.db, 'SELECT parent_id FROM placements WHERE block_id = ? AND parent_id IS NOT NULL ORDER BY rowid LIMIT 1', { pluck: true })`.
  - Each step calls `calendarDayDate`.
- `searchHere(ctx, blockId, query, drawn?: DrawnAt): { query: SearchQuery; dayId: string | null }`. It does what `thisNodesOf` did, with `here = drawn?.under ?? parentOf(blockId)`. Then, only when `holdsThisDay(filter)`:
  - the day is `drawn ? { id: drawn.day, iso: calendarDayDate(db, drawn.day) } : thisDayOf(ctx, here)`;
  - the filter becomes `resolveThisDay(filter, day?.iso ?? null)`.
- `thisNodesOf(ctx, blockId, query, drawn?)` returns `searchHere(...).query`.
- `searchDayOf(ctx, blockId): string | null` returns the iso of `thisDayOf(ctx, <first place's parent of blockId>)`.

**In `services/search.ts`:**
- `executeSearchQuery(ctx, blockId, query, drawn?: DrawnAt)` and `readSearchResults(ctx, blockId, query, drawn?: DrawnAt)` replace `drawnUnder?: string`.
- Inside: `drawn === undefined` decides whether the keeper is asked, and the run is `matchSearchQuery(ctx, drawn?.under ?? blockId, thisNodesOf(ctx, blockId, query, drawn))`.
- `dateComparisonSql` starts with `if (v.dateConstant === THIS_DAY) return '1=0'` (D8).

**Drawn reads:**
- `services/drawn-template.ts`: `drawnSearchResults(ctx, sourceId, under, day, query)` calls `readSearchResults(ctx, sourceId, query, { under, day })`.
- `ipc/registry.ts`: `execute_drawn_search` passes `a(x, 'day')` before the query. Add `search_day_of: (c, x) => searchHere.searchDayOf(c, a(x, 'blockId'))`.
- `services/activity-channels.ts`: `search_day_of: READ`.
- `src/lib/calendar-ipc.ts`:
  - `executeDrawnSearch(sourceId, under, day, query)` sends `{ sourceId, under, day, query }`.
  - Add `searchDayOf(blockId): Promise<string | null>`.
- `src/services/drawn-writes.ts`: `drawnSearchRead` passes `entry.nodeId` as `day`.

**Update two existing tests to the new arguments:**
- `electron/main/drawn-template.test.ts` line 446.
- `src/services/drawn-edits.test.ts` line 267: the expected call gains the day, `('third', DAY, <the entry's day>, QUERY)`.

**New test file `electron/main/services/this-day.test.ts`**, written the way `this-node.test.ts` is (a fixture string, `loadWorkspace`, fixed answers). Fixture:
- a Date field `due`;
- rows due on the day (a day value, a moment, a range covering the day, a range ending on it), on the day before and on the day after;
- two Calendar days;
- a tag with a Template holding a this-day search;
- a node tagged with that tag inside a day.

Cases:
1. A search on a day with "due is this day" lists exactly the day's four rows.
2. The same search under a row inside the day lists the same.
3. "due < this day" and "due > this day" on the day.
4. On Home it lists nothing. In the tag's Template on its page it lists nothing. The Template's copy on the tagged node inside a day reads that day.
5. `drawnSearchResults` with `under` set to an id no block has and `day` set to the day lists the day's rows.
6. The Date clause, Created on, before and after this day.
7. `searchDayOf` gives the day's date for a nested search and null on Home.

**Check.**

```
pnpm test:guarded electron/main/services/this-day.test.ts electron/main/drawn-template.test.ts src/services/drawn-edits.test.ts electron/main/services/this-node.test.ts electron/main/services/search-runs.test.ts
```

All pass. Then `pnpm typecheck`.

### Step 4. Kept searches

Write the failing test first, in `electron/main/services/search-kept.test.ts`.

**Session set-up.** After `PART_OF` is made, add:
- `DUE = createPropertyDefinition(ctx, 'due', 'date', false).id`;
- values through `addPropertyValue(ctx, { id: fieldRowId(holder, DUE), blockId: holder, propertyId: DUE }, value, null)`: STEP `2026-09-30`, DETAIL `2026-09-29/2026-10-01`, PROJECT `2026-10-01`, DAY_ROW `2026-09-30T09:00`.

**Three entries in `QUERIES`, each with `under` set to `DAY`:**
- `['due on this day', {kind:'property',key:'due',op:'eq',values:[{type:'date',raw:'',dateConstant:'this-day'}]}, undefined, DAY]`
- `['due before this day', {...op:'lt'...}, undefined, DAY]`
- `['created on this day', {kind:'time',field:'created',op:'on',date:'this-day'}, 3, DAY]`

**A new case:** "a search reading this day follows its day's heading changed outside Aleph, and its node moved to another day".
- `check('asked')`.
- `db.prepare("UPDATE blocks SET content = '2026-09-29 Tuesday' WHERE id = ?").run(DAY)`. This stands in for a reload's write of the heading; the change sets' triggers record it in `blocks`.
- `check('heading changed')`. It fails before D14: "its results changed, and the change set named it nowhere".
- Move the "due on this day" node under `getOrCreateDate(ctx, 2026, 10, 1).dayId` with `movePlacement`.
- `check('moved')`.

Add `this-day.test.ts` to the file's header comment, where it lists the fixed-answer tests.

**Then build D14** in `services/search-kept.ts`:
- `ids()` calls `searchHere` and records `dayId` (`placeDay`).
- `register(node, null)` clears the node's day.
- `nameWatchedNodes` names the nodes on a changed day.

**Check.**

```
pnpm test:guarded electron/main/services/search-kept.test.ts
```

The new case fails before the keeper change and passes after. Every case passes, the random walk included.

### Step 5. The day's candidate (D15)

**In `services/date-values.ts`:**
- Export `DATE_HOLDERS_ON_DAY_SQL`, the statement of D15.
- Export `clauseDay(values: readonly TypedValue[], today: string): string | null`. It answers:
  - for one date value with no `refBlockId`: `today` for Today and Now, `raw.slice(0, 10)` when `raw` starts `YYYY-MM-DD`;
  - null for `this-day` (unresolved) and for anything else.

**In `search.ts` `propertyCandidate`,** after the `passesEmpty` line:

```ts
const day = node.op === 'eq' ? clauseDay(node.values, formatLocalDate(new Date())) : null
if (day !== null) return { sql: DATE_HOLDERS_ON_DAY_SQL, params: [day, day, day, node.propertyId] }
```

**Tests in `this-day.test.ts`:**
- **(h)** For each value form — a day, a moment, a range covering the day, a range ending on it, a range starting on it, a value on another day, and the malformed `2026-12-01/garbage` — the clause's results equal those of the same clause wrapped in a one-arm Any. Any takes no candidate, so the wrapped clause walks the rows: it is the oracle.
- **(i)** `EXPLAIN QUERY PLAN` of the candidate reads `idx_bpv_date_day` and `idx_bpv_date_range`, and shows no `SCAN` of `block_property_values` or `block_properties`.

**Check.**
- `pnpm test:guarded electron/main/services/this-day.test.ts electron/main/services/date-values.test.ts electron/main/services/search-kept.test.ts`: all pass.
- `wc -l electron/main/services/search.ts` is at most 1,604.

### Step 6. The renderer

**`src/components/DateValuePicker.tsx`:**
- `LiveDate = 'today' | 'now' | 'this-day'`.
- `LIVE_WORDS['this-day'] = /^(this day|este dia)$/i`.
- `LIVE_LABELS` `This day`.
- `LIVE_GUESSES` `This day, where the search sits`.
- The actions `div` gets `is-single` when `single`.

**`src/styles/outliner.css`:** after `.date-value-picker-actions`, add the rule of D11, with the comment "A search clause's picker (single): its actions wrap inside the month's width, so a third live value never widens it (#1587)."

**`src/components/DateClauseValue.tsx`:**
- The chip reads `CHIP_LABELS: Record<LiveDate, string> = { today: 'today', now: 'now', 'this-day': 'this day' }`.
- `constants` defaults to `['today', 'now']`.

**`src/components/SearchClauseRow.tsx`:**
- New prop `offersThisDay?: boolean`. Pass it to `TimeClauseEditor` and `PropertyClauseEditor`, then on to `SingleValueEditor` and `DateClauseValue`.
- Date field clause: constants `['today', 'now', ...(offersThisDay ? ['this-day'] : [])]`.
- `TimeClauseEditor`:
  - the value is `{ type: 'date', raw: '', dateConstant: clause.date }` when `clause.date` is `'today'` or `'this-day'`;
  - its `onChange` keeps either constant;
  - `onSetConstant` writes `{ date: c }`;
  - constants: `on` takes `['today', ...thisDay]`; before and after take `[...thisDay]`;
  - the op switch clears only `'today'` when moving to before or after (D10).
- `SingleValueEditor`'s `setDateConstant` takes a `LiveDate`.

**`src/lib/search-draft.ts`:** add `draftHoldsThisDay(draft: PanelDraft): boolean`. A time clause with `date === 'this-day'`, or a property clause with a value whose `dateConstant` is `'this-day'`.

**New `src/hooks/useThisDayNote.ts`:** `useThisDayNote(blockId: string, holds: boolean): boolean`.
- It returns false when `!holds` or when `drawnEntry(blockId) !== undefined`.
- Otherwise it calls `searchDayOf(blockId)` again at each `useTopicVersion(`search:${blockId}`)` and returns true once the answer is null.
- It returns false while the answer is pending, so the note never flashes.

**`src/components/SearchSetupPanel.tsx`:**
- `const offersThisDay = source === undefined`.
- `const thisDayNote = useThisDayNote(blockId, offersThisDay && draftHoldsThisDay(draft))`.
- Pass `offersThisDay` to each `SearchClauseRow`.
- Render the note (the words of 2.2) as `<EmptyState size="list" className="search-setup-empty">` after the clause rows, beside `SemanticIndexNote`.

**Tests:** `src/components/search-query-roundtrip.test.ts`. A this-day property value and a this-day time date survive query → draft → query, and `draftHoldsThisDay` answers both.

**Check.**
- `pnpm test:guarded src/components/search-query-roundtrip.test.ts src/components/SearchSetupPanel.save.test.tsx`: all pass.
- `pnpm typecheck`.
- From the root, ESLint on every edited file: `node --max-old-space-size=8192 node_modules/eslint/bin/eslint.js <files>`. No new violation.
- `wc -l src/components/SearchClauseRow.tsx` is at most 1,254.

### Step 7. The MCP

**`electron/main/services/connection-query.ts`:**
- `dateValue` accepts `this-day` as `{ type, raw: '', dateConstant: 'this-day' }`.
- `time()` accepts `date === 'this-day'` with on, before and after.
- Both error strings as in 2.2.

**`electron/main/services/connection-tools.ts`:** edit the `QUERY` description's property line and Date clause line in place, with no new lines (the file is at 980 lines, limit 1,000).

**Tests:** `electron/main/services/connection-query.test.ts`. this-day is taken for a property value and a Date clause. `within` with a date is refused. `queryForApp` gives back `"this-day"`.

**Check.** `pnpm test:guarded electron/main/services/connection-query.test.ts electron/main/services/connection-tools.test.ts` passes.

### Step 8. E2E

**New helper `e2e/day-tag.ts`:**
- Export `chooseDayTag(page, tag)`, moved out of `e2e/calendar-template.spec.ts`, which imports it.
- Reason: two specs need it, and jscpd flags a copy.

**New spec `e2e/search-this-day.spec.ts`.** It starts with `await awayFromMidnight()`. Its fixture is built from `test-support/org-headings.ts`, with invented rows:
- on Home: "Renew the library card" `:due: <today>`, "Water the ferns" `:due: <tomorrow>`, "Post the parcel" `:due: <yesterday>`;
- a Calendar datetree for yesterday and today, grouped by year and month, so the fixture holds at a month or year boundary. Each day holds one row; today also holds a search node "Due on this day" with the this-day query;
- a `due` Date field;
- a tag `daily` whose Template holds a search "Due today" with the same query.

Test 1, "a search on a day lists the nodes due that day":
- Open the Calendar and open the search (Cmd+↓). Its rows include "Renew the library card" and leave out the other two.
- Open its clause's picker. `.date-value-picker-live` reads `['Today', 'Now', 'This day']`.
- With `textInk` (`e2e/ink.ts`), the three buttons' capitals `T`, `N`, `T` centre within 0.75 px of each other, in both themes (`data-theme` light and dark, as `button-ink.spec.ts` sets it).
- The picker's box is as wide as its month grid's box plus its padding, within 1 px. The three live buttons share one line, and Done sits below at the right.
- Type `este dia`. The guess reads `This day, where the search sits`, and the picker's width is unchanged.
- Press Enter. The chip reads `this day`, and the workspace text holds `"dateConstant":"this-day"`.

Test 2, "the tag for every day's Template search lists each day its own":
- `chooseDayTag(page, 'daily')`.
- Today's page: open "Due today". It lists "Renew the library card".
- Press Previous day. Yesterday's "Due today" lists "Post the parcel".
- The workspace text holds no `:TEMPLATE_SOURCE:`.

Test 3, "a search on no day lists nothing and says why":
- On the tag's page, open the Template search's panel.
- The note's words show, and the search lists no row.

**Changes to existing specs:**
- `e2e/search-clause-dates.spec.ts`:
  - line 47 becomes `['Today', 'Now', 'This day']`;
  - line 95 `toHaveCount(0)` becomes `toHaveText(['This day'])`;
  - line 106 becomes `['Today', 'This day']`.

  These follow the new behaviour; no case is dropped.
- `e2e/search-clause-look.spec.ts`: add `{ kind: 'property', key: 'due', op: 'eq', values: [{ type: 'date', raw: '', dateConstant: 'this-day' }] }` to the query. `offsets` then has length 4, each at most 0.5 px.

**Run, from `packages/desktop`, with `$SCRATCH` your scratchpad:**

```
node_modules/.bin/electron-vite build && \
node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=$SCRATCH/release
env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph \
  node_modules/.bin/playwright test e2e/search-this-day.spec.ts e2e/search-clause-dates.spec.ts e2e/search-clause-look.spec.ts e2e/calendar-template.spec.ts --workers=1
```

The build takes about 1 minute and the four specs about 3. All pass. Stop each test app by its pid only.

### Step 9. The efficiency line

**Extend `audit/day-template-search.spec.ts`.** After its six steps, unchanged so part 4's numbers stay comparable:
- **Set-up, not measured:**
  - make a Date field `audit-due` (`create_property_definition`);
  - make 2,000 rows under a new page "Audit due rows" (`create_block`);
  - give each a value through `add_property_value`, its field address made with `fieldRowId` from `../electron/main/services/tag-fields.js`, spread over the 400 days around the measured day, 5 of them on it;
  - add a third Template row, a search "Audit due" with `audit-due` is this day.
- **Step 7,** "a day with a due-on-this-day Template search, opened": open the measured day.
- **Step 8,** "the same search kept on the day, opened": a search node of the day's own with the same query, made through `create_block`, `set_block_kind` and `set_search_query`, then the day opened.

**Run under the measuring lock**, with the scratch build's `Contents/Resources/models` moved out of the bundle:

```
pnpm grow-workspace --from ~/Documents/evalspace --blocks 100000 --out $SCRATCH/dsc-100k
env -u ELECTRON_RUN_AS_NODE AUDIT_INDEX_MINUTES=0 AUDIT_SPEC=day-template-search.spec.ts \
  AUDIT_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph AUDIT_WORKSPACE=$SCRATCH/dsc-100k AUDIT_LABEL=dsc-100k pnpm efficiency
```

The grow takes seconds. The probe was about 5 minutes for part 4; expect about 7 with the set-up.

**Write the results** as a new entry in `docs/efficiency-audit.md`, "A day that lists what is due on it (#1587)", in the shape of part 4's table: felt, longest hold, statements, `execute_drawn_search` ms. Update `docs/testing.md`'s table row for this probe with its new duration.

**Check.** Numbers within section 4.3's expectations, or stop (section 5).

### Step 10. Documents

- **`docs/spec.md`:**
  - §6.7, Property criterion: the Date picker takes "the live Today or the live Now, or This day, the date of the Calendar day the search sits on, the nearest day above it".
  - §6.7, Date criterion: "This day goes with on, before and after".
  - §6.7, a sentence on a search outside any day.
  - §6.4, the Template-search bullet: "a clause on This day lists each day its own".
- **`docs/engine.md`:**
  - Kept searches: a paragraph on D13 and D14. Add the rule: "A clause value read from where the search sits resolves in `services/search-here.ts` before the query is keyed". Add `this-day.test.ts` to its tests.
  - The Template rows a day draws, its drawn-search bullet: a drawn search reads its day from `DrawnAt.day`.
- **`docs/design-system.md`:** D161 (D12).
- **`docs/copy-audit.md`:** new rows for the guess line (Date picker section) and the note (Search node › setup), numbered after the highest row at the time. Update row 426's API error.
- **`docs/plans/mcp-guide.md`:** lines 249, 275 and 337 name this-day.
- **`docs/repo-map.md`:** add the new files.

**Check.** `pnpm check:readmes` and `pnpm test:inventory`. The inventory shows only added tests, none removed.

### Step 11. Commit 2

Run section 4.2's commands. Then commit:

```
feat(search): a clause reads the date of the day it sits on, and each day's Template search lists its own (backlog #1587)
```

Follow it with a body naming D1, D7, D13 to D15, the measured numbers, and the tests. End the message with `Closes macedotavares/aleph-backlog#1587` and the session's co-author line.

The `Status:` comment on the issue follows the push, done the project's way (`docs/backlog.md`). Packaging and relaunching the user's Aleph is for the session that briefed you (`docs/testing.md`, item 6).

## 4. Verification

### 4.1 Tests written with the change

| Kind | File | Holds |
|---|---|---|
| Unit, shared | `packages/shared/src/types/search-query.test.ts` | `holdsThisDay`, `resolveThisDay`, `keptByRetest` true and `readsClock` false |
| Unit, fixed answers | `electron/main/services/this-day.test.ts` (new) | the walk, nested, no day, Template and its copy, drawn with a day, Date clause, `searchDayOf`, the candidate against its oracle, the candidate's query plan |
| Walk | `electron/main/services/search-kept.test.ts` | three this-day queries held to a whole run after every scenario step and 300 random steps; a heading changed outside Aleph and a move to another day (fails before D14) |
| Unit | `electron/main/drawn-template.test.ts`, `src/services/drawn-edits.test.ts` | the drawn read's new arguments |
| Unit | `src/components/search-query-roundtrip.test.ts` | the stored form through the draft |
| Unit | `electron/main/services/connection-query.test.ts` | the MCP's `this-day` |
| E2E | `e2e/search-this-day.spec.ts` (new) | a day's search, each day's Template search, the note, the picker's buttons and width from pixels in both themes, the typed words, the file |
| E2E | `e2e/search-clause-dates.spec.ts`, `e2e/search-clause-look.spec.ts` | the new live lists; the this-day chip centred on its selects |
| E2E, regression | `e2e/calendar-template.spec.ts` | part 3 and 4 unchanged |

### 4.2 Commands for the whole item, and what to expect

| Command (where) | Expect |
|---|---|
| `pnpm exec vitest run src/types/search-query.test.ts src/search-query-check.test.ts` (`packages/shared`) | all pass (14 before, plus the new) |
| `pnpm test:guarded electron/main/services/this-day.test.ts electron/main/services/this-node.test.ts electron/main/services/search-kept.test.ts electron/main/services/date-values.test.ts electron/main/services/search-runs.test.ts electron/main/services/connection-query.test.ts electron/main/services/connection-tools.test.ts electron/main/drawn-template.test.ts src/services/drawn-edits.test.ts src/components/search-query-roundtrip.test.ts src/components/SearchSetupPanel.save.test.tsx` (`packages/desktop`) | all pass, about 1.5 min. Five of them took 45 s together before the change |
| `pnpm typecheck` (`packages/desktop`), and `pnpm typecheck` at the root | clean (desktop about 13 s) |
| ESLint on the edited files (root) | no new violation; none added to the suppressions |
| `pnpm check:ratchet` (root) | exit 0: no counter or file size rises |
| `pnpm knip`, `pnpm depcruise`, `pnpm check:readmes`, `pnpm test:inventory` (root) | no new finding; READMEs in place; no test removed |
| The scratch build and the four e2e specs (step 8) | all pass, about 4 min |
| The probe (step 9) | within 4.3 |

Never plain `pnpm test`. The full unit suite is once a stage, after asking the user, and this item is no stage.

### 4.3 The efficiency line

"A day with a due-on-this-day Template search, opened", at about 100,000 blocks, with 2,000 holders of `audit-due`. Expect:
- `execute_drawn_search` for the due search at most 10 ms. It reads the day's values by the date index, a handful of rows.
- The day's longest hold of the main process at most 32 ms, part 4's figure.
- The felt time within one frame (16 ms) of part 4's 177 ms.
- The slowest statements show `idx_bpv_date_day`.

For scale: a frame is 16 ms, a wait reads as slow from about 100 ms, and the budgets' ceiling for one hold is 250 ms.

"The same search kept on the day, opened" should cost what any kept search node's first open costs: its whole run on the search thread.

The resolution walk runs only for a query holding this day: about two indexed lookups per level above the search, measured in microseconds. The keeper's naming (D14) is one Map lookup per block a write names. Neither needs a probe of its own.

### 4.4 Steps for the user to try, once his Aleph is rebuilt

Walk them on the scratch build before they go in the recap.
1. In Settings › Calendar, choose a tag for every day.
2. On that tag's page, add a search to its Template: + Property, Due, is, and in the picker press This day. The panel says the search sits on no day.
3. Give one task a Due of today and another a Due of yesterday.
4. Open today: the drawn search lists the first task.
5. Press Previous day: it lists the second.

## 5. Risks and stop conditions

Stop and report, with what you saw, when:
- `search.ts` or `SearchClauseRow.tsx` would pass its ceiling after step 2's moves. Raising a ceiling is a `ratchet:` commit, and that call belongs to the user and the gates session.
- Any change would touch `local-data-service.ts`. It is at the 1,000-line limit.
- Step 4's new case still fails after D14, after one informed retry. Report the change set the case drained.
- `this-day.test.ts`'s oracle case (h) differs for any value form. The candidate must then not ship.
- The picker's line breaks don't hold: the three live buttons wrap onto two lines, or the picker turns narrower than its month grid with `contain: inline-size`. Report a screenshot. Leave the CSS untried beyond D11.
- The guess line widens the picker with both the words of 2.2 and the shorter ones of D4.
- The probe's due search exceeds 29 ms (part 4's text search), a hold passes 250 ms, or a statement scans `block_property_values` or `block_properties` whole.
- `e2e/calendar-template.spec.ts` or `drawn-template.test.ts` fails on a case this plan didn't change.
- A test would need deleting or loosening beyond the three expected lists of step 8.
- A board note or `git status` shows a peer session holding one of these files. Message it first (global CLAUDE.md, Working as a team).

## 6. Questions

No open questions. Each choice above follows the design a fresh build would take, and none changes what the product does beyond what #1587 asks.

## As built (2026-12-16)

Where the code differed from what the plan assumed, its intent was followed:

- **The moves (step 2).** The moved code carried two lint findings its old files held frozen (`query.filter === undefined` on a type with no undefined, and `value?.raw || 'Pick a date'`). They were fixed in the moved code, since the frozen list is the gates' to change. `docs/repo-map.md` is written by the commit hook, so the new files reach it there.
- **`searchHere` (step 3)** returns the query and the day it read; `thisNodesOf` wraps it. `searchDayOf` walks from the search's first place's parent.
- **`clauseDay` (step 5)** also takes no value of a type other than date, and no value naming a node.
- **The kept test (step 4)** names its Date field "deadline": a scenario of the walk makes a field named "due" of its own, which the session's would clash with.
- **`this-day.test.ts`** holds, beside the plan's cases, a range starting on the day, a Not over the clause on a day and on no day, and a day with its own search (the next day).
- **The words (2.2).** Checked with the UX copy skill against `docs/voice-and-words.md`. One changed: the note's second sentence ended "so it lists nothing here.", which says nothing of what to do next (Voice, rule 4; the empty-state pattern). It reads: "“This day” reads the date of the day a search sits on. This one sits on no day, so it lists nothing until it, or a copy of it, sits on one." The guess line kept its words: the picker's width held with them (D4's shorter words were not needed).
- **The MCP's Date clause error** changed in `copy-audit.md` row 438 too, beside row 426.
- **The design-system row** is D161, the next free number.
- **The probe (step 9).** Before step 7, the text search of part 4's Template is turned into a plain row, so the drawn run step 7 counts is the due search's alone.
- **Measured** (section 4.3): the due search's drawn run 5.4 ms, the day's longest hold 30 ms, felt 148 ms; kept on the day, its run 1.5 ms. The candidate's statement is among no step's five slowest; its plan is held by `this-day.test.ts`. Part 4's step "a row written on the day" held the main process 523 ms in this run, and 518 ms on the commit before the feature: older than this item, written up in `docs/efficiency-audit.md`.
- **Not walked on a build**: section 4.4's steps 2 and 3 as typed by hand (a clause made with + Property, Dues given in cells). The e2e walks the same states from a fixture.
