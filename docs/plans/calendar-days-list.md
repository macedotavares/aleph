# E110: the Calendar's list of days is read again only when the days change, and the main process keeps it

Planned 2026-12-02 against main at 78ca58e8. This plan covers the backlog item 01a23466-83bd-72 (Performance): "After a note is typed on a day, the calendar's day list holds the main process 1.1 to 2.4 seconds at 500,000 and a million blocks, on both computers; it should stay under a quarter of a second." For scale: a frame is 16 ms, a wait starts to feel slow at about 100 ms, and the project's target for a gesture is 250 ms or less.

Desktop only. Nothing changes in what you see. The files keep the same bytes. Two things change: when a window reads the Calendar's list of days again, and where that list comes from.

Words used below:
- **The days list** is every Calendar day in date order, each with its block, its place under its month, its date, its month and its year (`CalendarDay`). Two hooks in every window read it through the IPC channel `list_calendar_days`: the continuous calendar (`useCalendarDays`, mounted by `DayStream`) and the stylesheet that adds a year after a link to a day from another year (`useDayYearCss`, mounted by `DayYears` in `App` and `CaptureApp`).
- **A change set** is the message each write sends every window, saying by kind what it changed (EA6). A window reads a list again only when a change set names something that list shows (`src/lib/land-changes.ts`).
- **A global** is a word in a change set that names a whole list, such as `days`.
- **A kept list** is a list the main process holds in memory and updates from each change set, so it can answer without reading the database again (`list-kept.ts`, `holders-kept.ts`, `unlinked-kept.ts`).
- **The search thread** is the worker thread that runs whole reads away from the main process (`search-worker.ts`, started by `services/search-runs.ts`).

## Read and measured

**The numbers from the ledger and the raw runs.** The raw files are `audit/results/1m-ea15b.json` and `500k-ea15b-found.json`, read with Python.
- E103's runs (2026-12-01 and 02, `docs/efficiency-audit.md`, E103): after a note typed on a day, `list_calendar_days` took 539 to 2,394 ms per run at 500k and a million, on both computers, and 1,107 to 2,431 ms before E103.
- At a million, one read of the list costs 57 to 215 ms of SQL when the database pages are already in memory ("warm"). That is the range over the 20 gestures of `1m-ea15b` that read it.
- When the pages are cold, one read costs 255 to 420 ms:
  - E104's relaunch: 255 and 324 ms;
  - a second computer joining: 741 ms over two reads;
  - pasting three rows: 822 ms over two reads.
- At 500k, one read costs 25 to 56 ms warm and about 180 ms cold (the join: 360 ms over two reads).
- How many days there are:
  - a million: 27,757 (the ledger, EA15b);
  - the budgets' grown copy at 28k: 771, counted in its files;
  - the small copy: 257, counted.
  - The grow repeats the calendar into earlier years, so the count rises with size: about 1,540 at 56k, 2,750 at 100k and 13,900 at 500k, estimated from the grow's factor.

**What makes one note cost a whole read, twice on each computer.**
1. `set_block_note` writes the day's own `blocks` row, its `note` column. The `blocks` trigger names any column change, so the change set names the day in `blocks` (`change-sets.ts`, `WATCHED`).
2. Part 19 of EA15b (`docs/plans/ea15-the-budgets.md`) stopped a write *under* a day from reading the days again. It kept the day's own row as a trigger: `useShowDays` (`src/hooks/useCalendarDays.ts`) registers every day shown as `own`. `landingFor` (`src/lib/land-changes.ts`, about line 249) then notifies `days` for any change set that names a shown day in `blocks` or `places`.
3. Both hooks register, and both read the whole list 400 ms later. `listCalendarDays` (`services/calendar-blocks.ts`) runs one statement that walks the year, month and day placements and reads each day's block, then sorts the result in a temporary B-tree. At a million that is 27,757 rows, with three index lookups per row.
4. The second computer does the same when it takes the note: the applier writes the day's note there too.
5. In E103's runs History's git work came just before each read. It had pushed the database pages out of memory, so every read was a cold one.
6. The same trigger fires for every other write to a day's own row, and for a row that holds a link to the day and nothing else. Such a row is one of the day's places, so its change set names the day in `places`.

**What the list needs and what changes it.**
- A day's entry depends on four things: its heading (the date is read from the text `2026-09-30 Wednesday`), its place under a month, that month's place under a year, and whether the day is in the trash.
- A note, the times and a mention change none of these.
- Every change to them already names a list of the Calendar, a year or a month in the change set:
  - a day, month or year made, moved, trashed, restored or deleted;
  - a day reordered by `sortCalendar`.
- The drain is the step that turns the raw trigger records into a change set (`nameWhatChanged`). It already names `days` for those lists (`change-sets.ts`, about line 439).
- One change names no list: a day's heading changing its date. Aleph refuses that edit (`updateBlock`: "A date's heading is the calendar's own"). Only an edit outside Aleph, such as Emacs, makes it, and it then arrives through a reload.
- Since EA13, day ids encode the date (`dayBlockId`). A day that has a drawer id of its own, or a copy made outside Aleph, keeps another id. So the list still reads each heading.

**Benches**, run in the scratchpad on an in-memory index of 1.01 million blocks holding 28,068 days (warm and synthetic, so the times are a lower bound):
- The whole statement takes 37 ms.
- One month's days take 0.07 to 0.16 ms, once the statement starts from the month (`CROSS JOIN` order). With SQLite's own join order the same read takes 19 ms, because SQLite walks every year, month and day first.
- 27,757 `CalendarDay` objects serialise to 5.86 MB in 4.4 to 7.9 ms, and deserialise in 5.6 to 12.9 ms. That is the cost of sending the list once to a window, or once from the search thread.
- Kept in memory, the days take about 16.8 MB. That bench held three extra strings per day, so the keeper's shape below holds less. The main process's headroom at a million is 93 MB (E85).

**The from-scratch design.**
- A window reads the days again when, and only when, a change set says the days changed.
- The main process keeps the list as the change sets arrive. It reads again only the year a change touches, which is 366 days at most.
- The first read of a session runs on the search thread.
- That is the project's pattern for any whole read that is past its budget. It is what this plan builds.

## What you see

Nothing new: no new state and no new motion (`docs/design-system.md`, Motion, asks for nothing here).
- The Calendar shows the same days in the same order, as the same objects.
- Before the first read the continuous calendar shows nothing, as it does today. At a million that first read now runs on the search thread, so the window stays responsive while it runs.
- The one visible difference is a fix. If an edit outside Aleph moves a month to another year, the links to its days now show their new year. Today the window keeps the old one: `sameDays` ignores the year.

## 1. Goal and non-goals

**Goal.**
- After a note typed on a day, no window reads the days list, on either computer, at 28k, 56k, 100k, 500k and a million blocks.
- When the days do change (a day made, trashed or moved, a heading edited outside), or a window opens, a read of `list_calendar_days` holds the main process for at most:
  - 20 ms at a million;
  - 10 ms at 500k;
  - 5 ms at 100k and below.
- The first read of a session holds the main process for none of its SQL. It runs on the search thread.
- The work a day made costs does not grow with the calendar: it is the same at 2 years and at 40 years.
- The list a window shows always equals a whole read. The tests hold this after every write of the writer's walk, and the e2e check holds it in the running app.

**Non-goals.**
- The other holds in the same windows. Each is reported with its numbers, and the main session files any that is past 250 ms and has no entry yet:
  - the `document` scope, about 0.4 s;
  - `execute_search_query`, about 0.5 s;
  - the first saves around the take (`org-save`, up to 388 ms, E75 and E77).
- The year stylesheet's own cost in the window. `lib/day-years.ts` writes one CSS selector for each day of every other year, about 27,000 at a million, and rebuilds it at each read. This was seen in the code and not measured. The from-scratch direction is one rule per year, matched on the date the id holds. Step 4 reports the window's longest task, and the main session files the item if it passes 100 ms.
- The phone's snapshot. It reads the days whole (`org-sync/snapshot.ts`), inside a build that reads the whole workspace anyway.
- History's past versions. They keep reading the list whole from the version's index.
- A windowed read of the days (decision 6).

## 2. Decisions already made

1. **Windows read the days again on the `days` global alone. `ShownEntries.own`, `useShowDays` and every use of `own` go.** Reason: the list shows a day's date and place, and a day's own row holds its note, times and text. Only the main process knows exactly when the date or place changes. The days were the only users of `own`.
2. **The drain names `days` for two cases.** The first is a list of the Calendar, a year or a month changing, as today. The second is a day's heading changing its date. For that case a new raw kind, `dayText`, is recorded only when a block's text changes from or to something that looks like a date (`GLOB '*[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] *'`). Reason: that is the one change to the list that names no list. The shape test makes a rename's catch-up pay nothing for it.
3. **The drain also says which years' days to read again: `daysIn: { calendar, years }`.** Like `followers`, this field belongs to the main process alone, and the session removes it before the windows hear the change set. Reason: the keeper reads a year (366 days at most) where the whole read covers 27,757. Classifying the named lists into years is the query the drain already runs.
4. **The main process keeps the days: `DaysKeeper` in `services/days-kept.ts`.** It holds the years in the Calendar's order, each with its days in the order the whole read gives. `list_calendar_days` answers from it. Reason: an answer is then a copy, about 5 ms at a million, and this is the pattern for every kept list.
5. **The first read runs on the search thread (`SearchRuns.days`). After that, the keeper reads again on the main process, a year at a time.** Reason: the first read is the whole one, up to 420 ms cold at a million (E104 left this). A year's read is about a millisecond.
6. **A window still receives every day in one answer.** Reason: the continuous calendar lays out every date from a week ahead to a year before the oldest day and keys each one (`useRowList`), and the year stylesheet names each day. A windowed read would rewrite both for a gain of about 5 ms per read at a million.
7. **The two hooks keep their own reads, and both are answered from the keeper.** Reason: each read is a copy of one answer the keeper builds once per change. Merging them would mean a new provider in `App` and `CaptureApp` for 5 ms.
8. **`listCalendarDays` stays the reference** for past versions, the phone's snapshot and the tests. Its `ORDER BY` gains tie-breaks: `y.block_id`, `m.block_id` and `d.id`. The keeper's per-year read sorts by the same keys. Reason: SQLite leaves equal positions in any order, and the tests compare the kept list with the whole read exactly.
9. **`CalendarYear` is a shared type in `@aleph/shared`.** `Ctx.days` is typed by a small interface written in `context.ts` (`{ list(db): Promise<CalendarDay[]> }`), and `days-kept.ts` takes a `Database` and imports nothing from `context.ts`. Reason:
   - Rule 3 of `CLAUDE.md`: shared types come first.
   - dependency-cruiser counts type imports, so `days-kept.ts` must stay outside the import cycles that already run through `context.ts`. A new cycle edge fails the commit hook.
10. **With `ALEPH_VERIFY_CHANGES`, the keeper checks itself against a whole read after each update and after each first read.** A difference goes to `change-set-misses.log`. Reason: the e2e harness already fails a spec on that log. This brings the keeper's session wiring under the calendar specs, which the unit tests can't reach. The probes run with it off.
11. **The keeper follows the other keepers in every session path:**
   - it is cleared when the index is rebuilt, when a large write rolls back, and when a large take lands;
   - during a large write of your own, its first read waits before starting on the thread;
   - during a large take it gets no change sets.

   Reason: one rule for every kept view.
12. **`workspace-session.ts` must not grow past its line ceiling.** The file is at it: 3,985 lines. The five keepers' `clear`, `hold` and `unhold` become one loop each, plus `clearKept`, which also covers `snapshots.searchesChanged('all')`. Reason: the ratchet refuses a longer file, and the executor edits no frozen file.
13. **No migration, no `LOAD_VERSION` change, no change to the file format, no version bump.** Reason: this is a ledger fix with no stage, as E103 was.
14. **The work happens in the worktree `.claude/worktrees/calendar-days`, on the branch `calendar-days`, from main.** Reason: the executor builds the app for the probes while other sessions may commit on main (`docs/testing.md`, Working in a worktree).
15. **The ledger number is the next free one when the docs commit is made: E110 on 2026-12-02.**
16. **The executor runs no `pnpm test:budgets --set`, no `pnpm check:ratchet --tighten` and no `pnpm lint:prune`.** Reason: the files they rewrite are frozen and belong to the main session. The executor reports the counts that fell.
17. **The executor runs on Sonnet at high effort, as the item's routing line says.** Reason:
   - This plan names every file, function, statement and test.
   - The mistakes it could make (a year left unread, a tie in the wrong order, a keeper left out of a clear) are caught by walk tests that compare the kept list with a whole read after every write, and by the e2e self-check.
   - The probes check by count.

   Two stop conditions in a row send the item back to the main session.

## 3. Ordered steps

Paths are under `packages/desktop/` unless they say otherwise. `$SCRATCH` is the executor's own scratchpad. Hold the measuring lock for every test run, typecheck, build and probe, each in a command of its own:

```
LOCK=/private/tmp/claude-501/aleph-ea15-measuring.lock
( set -o noclobber; echo "calendar-days $$" > $LOCK ) || exit 1
trap 'rm -f $LOCK' EXIT
```

If another run holds the lock, wait for it, and never remove another holder's lock.

The commit hook (`docs/quality/gates.md`) runs eslint, prettier, the typecheck, knip, dependency-cruiser, jscpd and the ratchet on each commit. Keep every one passing.
- Never use `--no-verify`.
- Never edit `eslint-suppressions.json`, `docs/quality/*.json`, `.dependency-cruiser-known-violations.json`, `.jscpd-baseline.json` or `knip.json`.
- New SQL is a plain string literal with `?` or `@name` parameters. Never use a template with `${}` (`no-sql-interpolation`).
- A new `catch` carries a `// why:` comment.
- A new file is formatted from the start: `pnpm exec prettier --write <file>` on files you wrote, and only on those.
- End each commit message with the attribution lines your session gives.

### Step 0: the worktree

The plan is on main before this starts; the main session saves it.

```
cd /Users/migueltavares/Documents/claude/aleph
git worktree add .claude/worktrees/calendar-days -b calendar-days main
cd .claude/worktrees/calendar-days
bash packages/desktop/scripts/worktree-deps.sh
```

Check: `pnpm typecheck` in `packages/desktop` passes. In the worktree root, `pnpm check:ratchet` passes and reports `workspace-session.ts` at 3,985 lines and `src/contexts/DataVersion.tsx` at 1,773, which are their ceilings.

### Step 1: the days come by their own global alone

Write the tests first, run them on the unchanged code to see them fail, then change the code.

**1a. Tests.**
- **New file `src/hooks/useCalendarDays.test.tsx`.** Model it on `src/contexts/DataVersion.test.tsx`: `DataVersionProvider`, `bridgeHear` and `resetHeard` from `services/data-version-bridge.js`, and a `changeSet(seq, names)` helper like the one there.
  - Mock `localDataService` with `listCalendarDays: vi.fn()`, plus `getChildren` and `getChildrenOf` answering `[]`.
  - Render one component that calls both `useCalendarDays()` and `useDayYearCss()`.
  - Use invented days such as `dayBlockId(2026, 3, 14)` under `monthBlockId(2026, 3)` and `yearBlockId(2026)`.

  Cases:
  1. "a note on a day, or a row that links to the day alone, reads no days again". Wait for the two first reads. Hear `changeSet(1, { blocks: [day] })` and `changeSet(2, { places: [day] })` with `own` false. Wait 1,000 ms. Expect 2 calls in all. **Before: 4 or more.**
  2. "the days global reads them again, once per hook". Hear `{ globals: ['days'] }` and expect 4 calls within `waitFor`.
  3. "a month moved to another year shows its new year". The second answer differs only in one day's `yearId`. After `{ globals: ['days'] }`, the hook's `days` carries the new `yearId`. **Before: the old one stays** (`sameDays`).
- **`src/lib/land-changes.test.ts`.** Replace the test "notifies blocks shown by their own row… (EA15b part 19)" with "a day named in blocks or places notifies no days; the days global does". It uses a screen with no entries:
  - `land({ blocks: [B(3)] })` and `land({ places: [B(3)] })` do not contain `'days'`;
  - `land({ globals: ['days'] })` contains `DAYS_TOPIC`.
- **`electron/main/change-sets.test.ts`.**
  - Tighten the rule at about line 406 to `if (before.days.shown !== after.days.shown && !global('days')) out.push('the calendar days')`, and rewrite the comment above it: the days arrive by their own global alone.
  - Add three cases in `describe('a change set names what each write changed')`, each using `session()` and `checking()` as the cases there do:
    1. "a day's heading written into the table, as a reload of a file edited outside writes it, names the days". Run `ctx.db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run('2026-09-29 Tuesday', DAY)` and then `check(...)`. **Before: "the calendar days" is missed.**
    2. "a note on a day and a row under it name no days": `setBlockNote(ctx, DAY, 'Bring the blue folder')` and `createBlock` under `DAY`. Each drain's `globals` does not contain `'days'`.
    3. "a row whose text holds a date names no days": `updateBlock` on a row under `HOME` to `Met on 2026-09-30 Wednesday`. No `'days'`.

Run `pnpm test:guarded src/hooks/useCalendarDays.test.tsx electron/main/change-sets.test.ts` on the unchanged code. Expect hook cases 1 and 3 and the heading case to fail. Stop if any of them passes (section 5).

**1b. The drain: `electron/main/change-sets.ts`.**
- In `RawKind`, after `'label'`, add:
  ```ts
  /** A block whose text changed from or to a date's shape (`2026-09-30 …`): a day's date may change with it. */
  | 'dayText'
  ```
- In `WATCHED`'s `blocks.update`, add:
  ```ts
  { kind: 'dayText', id: 'new.id', when: "old.content IS NOT new.content AND (old.content GLOB '*[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] *' OR new.content GLOB '*[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] *')" },
  ```
- Add a module constant beside `IN`:
  ```ts
  /** The years whose days a change set touches: a year named, a named month's year, a day's year when its text changed. */
  const YEARS_NAMED = `
    SELECT y.block_id FROM json_each(@lists) j CROSS JOIN placements y ON y.block_id = j.value WHERE y.parent_id = @days
    UNION SELECT y.block_id FROM json_each(@lists) j CROSS JOIN placements m ON m.block_id = j.value
      CROSS JOIN placements y ON y.block_id = m.parent_id WHERE y.parent_id = @days
    UNION SELECT y.block_id FROM json_each(@texts) j CROSS JOIN placements d ON d.block_id = j.value
      CROSS JOIN placements m ON m.block_id = d.parent_id CROSS JOIN placements y ON y.block_id = m.parent_id WHERE y.parent_id = @days`
  ```
- Replace the block that starts "The calendar's days: a list of the Calendar, a year or a month changed" (about lines 439 to 453) with:
  ```ts
  // The calendar's days (`listCalendarDays`): a list of the Calendar, a year or a
  // month changed (a day, month or year came, went or moved), or a day's heading
  // changed its date, which only an edit outside Aleph makes. The years whose
  // days to read again; the Calendar named says its years changed.
  const named = [...lists].filter(id => id !== '')
  const texts = get('dayText')
  const calendar = lists.has(DAYS_BLOCK_ID)
  const years =
    named.length === 0 && texts.size === 0
      ? []
      : (statement(db, YEARS_NAMED, { pluck: true }).all({ lists: list(named), texts: list(texts), days: DAYS_BLOCK_ID }) as string[])
  if (calendar || years.length > 0) globals.add('days')
  ```

**1c. The window.**
- `src/hooks/useCalendarDays.ts`:
  - delete `useShowDays` and its call, and drop the `useShowBlocks` import;
  - the doc comment says the days are read again once a change set names `days` (a day, month or year came, went or moved, or a day's date changed);
  - `sameDays` compares `d.yearId === e.yearId` as well.
- `src/hooks/useDayYearCss.ts`: delete the `useShowDays` import and call.
- `src/lib/land-changes.ts`:
  - delete `ShownEntries.own` and its comment;
  - in `landingFor`, delete `const own = …` and the `own` clause of the entries test;
  - `DAYS_TOPIC`'s comment says the days arrive by their own global alone.
- `src/contexts/DataVersion.tsx`. Delete `own` from:
  - the `showBlocks` type (about line 186);
  - the implementation at about lines 1178 and 1179;
  - the merge in `onScreen` (about lines 902, 907 and 909);
  - `useShowBlocks` (about lines 1694 to 1700: the parameter, the key's fourth part, the split and the call).

**Check.**
- `pnpm test:guarded src/hooks/useCalendarDays.test.tsx src/lib/land-changes.test.ts src/contexts/DataVersion.test.tsx electron/main/change-sets.test.ts` all pass.
- `pnpm typecheck` passes.
- `grep -rn "useShowDays\|\.own\b" src` finds nothing of the days.

Commit: `fix(calendar): the days list is read again only when a day comes, goes, moves or changes its date (E110)`.

### Step 2: the main process keeps the days

**2a. `packages/shared/src/types/calendar-day.ts`.** After `CalendarDay`, add:

```ts
/** A year of the Calendar with its days, as the main process keeps them (`days-kept.ts`): its place's position among the years, and its days in the order the whole read gives. */
export interface CalendarYear {
  id: string
  position: string
  days: CalendarDay[]
}
```

**2b. `electron/main/services/calendar-blocks.ts`.**
- In `listCalendarDays`, change `ORDER BY` to `y.position, y.block_id, m.position, m.block_id, d.position, d.id`. Take its date sort out into a module constant, `const byIso = (a: CalendarDay, b: CalendarDay) => (a.iso < b.iso ? -1 : a.iso > b.iso ? 1 : 0)`, and use it.
- Add these functions, each with a doc comment:
  - `calendarYears(db): Array<{ id: string; position: string }>` runs `SELECT block_id AS id, position FROM placements WHERE parent_id = ? ORDER BY position, block_id` with `DAYS_BLOCK_ID`.
  - `yearDays(db, yearId): CalendarDay[]` runs `SELECT d.block_id AS id, d.id AS placementId, dd.content AS content, m.block_id AS monthId FROM placements m CROSS JOIN placements d ON d.parent_id = m.block_id CROSS JOIN blocks dd ON dd.id = d.block_id WHERE m.parent_id = ? AND d.block_id NOT IN (SELECT block_id FROM trash) ORDER BY m.position, m.block_id, d.position, d.id`. It keeps the rows whose `dayIso` is not null, with `yearId: yearId`.
  - `readCalendarYears(db): CalendarYear[]` returns `calendarYears(db).map(y => ({ ...y, days: yearDays(db, y.id) }))`.
  - `daysOfYears(years: readonly CalendarYear[]): CalendarDay[]` returns `years.flatMap(y => y.days).sort(byIso)`. The sort is stable, which makes it equal to `listCalendarDays`.
  - `calendarDays(ctx: Ctx): Promise<CalendarDay[]>` answers `ctx.days === undefined ? listCalendarDays(ctx.db) : ctx.days.list(ctx.db)`, and is `async`. Import `type Ctx` from `./context.js`, beside the `AppError` import already there.

**2c. `electron/main/change-sets.ts`.**
- Add to `ChangeSetBody`:
  ```ts
  /** The years whose days the Calendar's kept list reads again (`services/days-kept.ts`); the main process's alone, taken off before the windows hear the rest. */
  daysIn?: { calendar: boolean; years: string[] }
  ```
- In the returned object, add `...(calendar || years.length > 0 ? { daysIn: { calendar, years } } : {})`.

**2d. New file `electron/main/services/days-kept.ts`.**
- Imports: `node:fs` `appendFileSync`; the types `Database` from `better-sqlite3` and `CalendarDay`, `CalendarYear` and `ChangeSet` from `@aleph/shared`; and `calendarYears`, `daysOfYears`, `listCalendarDays`, `readCalendarYears` and `yearDays` from `./calendar-blocks.js`. Nothing from `context.ts` or `change-sets.ts`.
- The header comment says what it keeps, why (the numbers above, E110), how each change set updates it, and which test holds it.

The core:

```ts
/** The years a change set says to read again: the Calendar's own list changed, or these years' days did. */
type DaysIn = { calendar: boolean; years: readonly string[] }

interface Build {
  since: { calendar: boolean; years: Set<string> }
  done: Promise<void>
}

export class DaysKeeper {
  private years: CalendarYear[] | null = null
  private answer: CalendarDay[] | null = null
  private build: Build | null = null
  private generation = 0
  private held: Promise<void> | null = null
  private unheld: (() => void) | null = null
  private readonly read: (() => Promise<CalendarYear[] | null>) | null
  private readonly verifyLog: string | null

  constructor({ read = null, verifyLog = null }: { read?: (() => Promise<CalendarYear[] | null>) | null; verifyLog?: string | null } = {}) {
    this.read = read
    this.verifyLog = verifyLog
  }

  /** No first read starts on the search thread until a large write of your own ends. */
  hold(): void {
    this.held ??= new Promise((resolve) => (this.unheld = resolve))
  }

  unhold(): void {
    const go = this.unheld
    this.held = this.unheld = null
    go?.()
  }

  /** Every day in date order: kept, or read first (on the thread when there is one). */
  async list(db: Database): Promise<CalendarDay[]> {
    for (let tries = 0; tries < 3 && this.years === null; tries++) {
      this.build ??= this.start(db)
      await this.build.done
    }
    this.years ??= readCalendarYears(db)
    return (this.answer ??= daysOfYears(this.years))
  }

  /** What a change set changed: the years it names read again in place. */
  take(db: Database, changes: Pick<ChangeSet, 'all'>, daysIn: DaysIn | undefined): void {
    if (changes.all === true) return this.clear()
    if (daysIn === undefined) return
    if (this.build !== null) {
      if (daysIn.calendar) this.build.since.calendar = true
      for (const id of daysIn.years) this.build.since.years.add(id)
    }
    if (this.years !== null) this.move(db, daysIn)
  }

  /** Nothing kept: the index was built again, a large write rolled back, or a take landed. */
  clear(): void {
    this.generation++
    this.years = this.answer = this.build = null
  }

  private start(db: Database): Build {
    const generation = this.generation
    const build: Build = { since: { calendar: false, years: new Set() }, done: Promise.resolve() }
    build.done = (async () => {
      while (this.read !== null && this.held !== null) await this.held
      if (generation !== this.generation) return
      build.since = { calendar: false, years: new Set() }
      const read = this.read === null ? null : await this.read()
      if (generation !== this.generation) return
      this.years = read ?? readCalendarYears(db)
      this.answer = null
      const { since } = build
      if (read !== null && (since.calendar || since.years.size > 0)) this.move(db, { calendar: since.calendar, years: [...since.years] })
      else this.verify(db)
    })().finally(() => {
      if (this.build === build) this.build = null
    })
    return build
  }

  private move(db: Database, { calendar, years }: DaysIn): void {
    const kept = this.years ?? []
    const named = new Set(years)
    const known = new Map(kept.map((y) => [y.id, y]))
    this.years =
      calendar || years.some((id) => !known.has(id))
        ? calendarYears(db).map((y) => ({ ...y, days: known.has(y.id) && !named.has(y.id) ? known.get(y.id)!.days : yearDays(db, y.id) }))
        : kept.map((y) => (named.has(y.id) ? { ...y, days: yearDays(db, y.id) } : y))
    this.answer = null
    this.verify(db)
  }

  /** With ALEPH_VERIFY_CHANGES: the kept days against a whole read, a difference written where the e2e harness reads it. */
  private verify(db: Database): void {
    if (this.verifyLog === null || this.years === null) return
    const kept = JSON.stringify((this.answer ??= daysOfYears(this.years)))
    const whole = JSON.stringify(listCalendarDays(db))
    if (kept !== whole) appendFileSync(this.verifyLog, `[days] the kept days differ from a whole read\n  kept  ${kept.slice(0, 600)}\n  whole ${whole.slice(0, 600)}\n`)
  }
}
```

Never change `answer` or a year's `days` array in place: the IPC copies the arrays the keeper hands out. If the lint rejects `known.get(y.id)!`, write the lookup with a local `const was = known.get(y.id)`. Keep `move` under the complexity limit.

**2e. The search thread.**
- `electron/main/services/search-runs.ts`:
  - `SearchRunsRequest` gains `| { type: 'days'; id: number }`, with the comment "The Calendar's days, read whole by year (E110)".
  - `SearchRunReply` gains `days?: CalendarYear[]`, with the type from `@aleph/shared`.
  - `SearchRuns` gains `days(): Promise<CalendarYear[] | null>`, implemented as `return (await ask((id) => ({ type: 'days', id }), 'search:days'))?.days ?? null`.
  - Name the days in the header comment.
- `electron/main/search-worker.ts`:
  - Add `case 'days': answer(message.id, () => ({ days: readCalendarYears(db) })); break`.
  - Add one helper:
    ```ts
    /** Posts what `read` reads, or why it couldn't. */
    function answer(id: number, read: () => Omit<SearchRunReply, 'id'>): void {
      try {
        port.postMessage({ id, ...read() } satisfies SearchRunReply)
      } catch (err) {
        // why: the main process reads the days itself when the thread answers an error.
        port.postMessage({ id, error: err instanceof Error ? err.message : String(err) } satisfies SearchRunReply)
      }
    }
    ```
  - Import `readCalendarYears` from `./services/calendar-blocks.js`, and name the days in the header comment.

**2f. `electron/main/services/context.ts`.** Add `CalendarDay` to the `@aleph/shared` import, and add this to `Ctx` after `unlinked`:

```ts
/**
 * The open workspace's Calendar days, kept in date order as the writes come
 * (`days-kept.ts`, E110); absent in tests and in a past version, where a read
 * reads them whole.
 */
days?: { list(db: Database): Promise<CalendarDay[]> }
```

**2g. `electron/main/ipc/registry.ts`.** Change the `list_calendar_days` line to `list_calendar_days: c => calendarBlocks.calendarDays(c),`.

**2h. `electron/main/workspace-session.ts`.** The file must end up at 3,985 lines or fewer. Expect about 3,975.
- Import `DaysKeeper` from `./services/days-kept.js`.
- After `const unlinked = new UnlinkedKeeper(…)` (about line 1044), add:
  ```ts
  // And the Calendar's days, read first on the same thread (E110).
  const days = new DaysKeeper({ read: searchRuns === null ? null : () => searchRuns.days(), verifyLog: changesLog })
  ```
- In `keeping`'s `drain`, replace the two lines `const followers = body.followers` / `delete body.followers` with:
  ```ts
  const { followers, daysIn } = body
  delete body.followers
  delete body.daysIn
  ```
  After `unlinked.take(current.ctx, body)`, add `days.take(current.ctx.db, body, daysIn)`.
- Right after the `const snapshots = new SnapshotWriter({ … })` statement ends (about line 1160), add:
  ```ts
  // The kept views read everything again: the index built again, a large write rolled back, or a take landed.
  const clearKept = () => {
    for (const kept of [searches, lists, holders, unlinked, days, filters]) kept.clear()
    snapshots.searchesChanged('all')
  }
  ```
- Replace each of the three runs of six lines (`searches.clear()` … `snapshots.searchesChanged('all')`, at about lines 1245, 2883 and 3266) with `clearKept()`.
- In the `WriteLine`'s `begin`, replace the four `.hold()` lines with `for (const kept of [searches, lists, holders, unlinked, days]) kept.hold()`. `filters.holdRuns()` stays.
- In `end`, do the same with `.unhold()`. `filters.unholdRuns()` stays.
- In the session's `ctx` (about line 3805), add `days,` after `unlinked,`.

**2i. Tests.**
- **New file `electron/main/services/days-kept.test.ts`.** Model it on `services/unlinked-kept.test.ts`: a temporary index loaded from `SOURCE`, `ChangeSets` installed, and a `step()` that runs `changes.drain()` and gives the body to `keeper.take(db, body, body.daysIn)`. With `late`, the `read` answers `readCalendarYears(db)` on `setImmediate`, as the thread does.
  - **"equal a whole read after every write of a 300-step walk"**, for seeds `0x401d` and `0x5eed`, each read once at once and once late. Use `walkOps` plus these operations:
    - `getOrCreateDate` for a random date from 2024 to 2027, with a new year now and then;
    - `trashBlock` and `restoreBlock` of a random day;
    - `setBlockNote` on a random day;
    - a day's heading written straight to the table, as a reload writes it (`UPDATE blocks SET content = ?` with `dayHeading` of another date);
    - a day's place moved straight to another month (`UPDATE placements SET parent_id = ? WHERE id = ?`);
    - a month's place moved straight to another year.

    After each step, `await keeper.list(db)` deep-equals `listCalendarDays(db)`. In the late runs, call `list` before the step and await it after, so writes land while the read is out. Call `letGo()` (`test-support/let-go.ts`) every 10 steps.
  - **"a note on a day or a row under it reads nothing"**: `counted(db, () => step())` after `setBlockNote` and after `createBlock` under a day. No statement of `calendar-blocks.ts` runs, and `list` answers the same array object.
  - **"a day made reads its year alone"**: after `getOrCreateDate(ctx, 2026, 11, 3)`, the statements counted in the take are one `yearDays`. After a new year, they are one `calendarYears` and one `yearDays`.
  - **"a day made costs as much at 40 years as at 2"**: `flatBetween` (`test-support/counted.ts`) on `keeper.take(db, { all: false }, { calendar: false, years: [yearBlockId(2026)] })`, with calendars of 2 and 40 years of days made by `getOrCreateDate`.
  - **"a change set naming everything clears it, and a clear drops a read that is out"**: `take` with `all` and `clear()` during a late build. The next `list` reads again.
  - **"a held keeper starts no read on the thread until it is let go"**: the thread `read` is not called while held, and is called after `unhold()`.
  - **"the verify log stays empty over the walk, and catches a kept list made wrong"**: use a temporary `verifyLog` file. Corrupting the keeper's list in a test through a `take` that names no years after a direct table write must write a `[days]` line.
- **`electron/main/services/search-runs.test.ts`.** Add "reads the Calendar's days as the main process does": `await runs.days()` equals `readCalendarYears(db)`.
- **`electron/main/statement-scans.test.ts`.** In `describe("the statements a gesture's services run")`, add "a day made, its change set drained and the days kept read no table whole". Follow the pattern of the case at about line 311: `getOrCreateDate`, a `ChangeSets` drain, `DaysKeeper.take` and `list`, recorded, then held to `wholeScans` and `builtLists`.

**Check.**
- `pnpm test:guarded electron/main/services/days-kept.test.ts electron/main/services/search-runs.test.ts electron/main/services/calendar-order.test.ts electron/main/change-sets.test.ts electron/main/statement-scans.test.ts electron/main/long-write.test.ts electron/main/live-reload.test.ts electron/main/rebuild-behind.test.ts electron/main/nothing-for-nothing.test.ts electron/main/writer-role.test.ts src/hooks/useCalendarDays.test.tsx` all pass.
- `pnpm typecheck` passes in `packages/desktop`, and `pnpm --filter @aleph/shared typecheck` passes.
- In the worktree root: `pnpm check:ratchet`, `pnpm knip`, `pnpm depcruise` and `pnpm jscpd` pass.
- `workspace-session.ts` is at 3,985 lines or fewer.

Commit: `perf(calendar): the Calendar's days kept in the main process, a year read again where a change names it, the first read on the search thread (E110)`.

### Step 3: the calendar's e2e specs on a scratch build

Build in a command of its own:

```
cd packages/desktop
npm_config_user_agent="pnpm/9.0.0 npm/? node/$(node -v) darwin arm64" \
  node_modules/.bin/electron-vite build && \
  node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) \
  --config.directories.output=$SCRATCH/release
```

Check that `app.asar` is about 116 to 120 MB. Then run:

```
env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph \
  node_modules/.bin/playwright test e2e/continuous-calendar.spec.ts e2e/day-year.spec.ts e2e/today-marker.spec.ts \
  e2e/pinned-day.spec.ts e2e/calendar-title-menu.spec.ts e2e/day-bars.spec.ts e2e/live-reload.spec.ts --workers=1
```

This takes about 3 to 5 minutes. Check: every test passes, and no spec fails on `change-set-misses.log` or `window-change-misses.log`.

### Step 4: measure after

Move the model out of the build: `mv $SCRATCH/release/mac-arm64/Aleph.app/Contents/Resources/models $SCRATCH/models-out`.

**Grow the folders, once each.** Use the budgets' fixed copy, read only, with no History:

```
pnpm grow-workspace --from ~/.aleph-budgets/small --blocks <25000|50000|100000|500000|1000000> --out $SCRATCH/grown-<28k|56k|100k|500k|1m>
```

These folders hold the user's notes. They stay in the scratchpad and are deleted at the end. History is left out because the check here is a count of reads, which a warm or cold cache can't change.

**The take probe**, at each size, each in a command of its own:

```
env -u ELECTRON_RUN_AS_NODE AUDIT_INDEX_MINUTES=0 AUDIT_OPEN_MINUTES=30 AUDIT_SPEC=take.spec.ts \
  PROBE_ONLY=note,role-there,role-back AUDIT_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph \
  AUDIT_WORKSPACE=$SCRATCH/grown-<size> AUDIT_LABEL=days-after-<size> pnpm efficiency
```

Read each result with:

```
python3 - <<'EOF'
import json
for size in ['28k', '56k', '100k', '500k', '1m']:
    d = json.load(open(f'audit/results/days-after-{size}-takes.json'))
    for t in d['takes']:
        sides = {'second': t} if 'scopes' in t else {'giving up': t['yielder'], 'taking': t['taker']}
        for name, s in sides.items():
            days = {k: v for k, v in (s.get('scopes') or {}).items() if 'calendar_days' in k}
            calls = (t.get('calls') or {}).get('list_calendar_days')
            longest = s['before']['longest'] if 'before' in s else t.get('longestHold')
            print(size, t['slug'], name, 'days scope', days, 'calls', calls, 'longest hold', longest, 'scopes over 100 ms',
                  {k: v for k, v in (s.get('scopes') or {}).items() if v['ms'] > 100})
EOF
```

**The relaunch probe at a million, quiet launches only.** This measures the first read on the search thread:

```
env -u ELECTRON_RUN_AS_NODE AUDIT_INDEX_MINUTES=0 ALEPH_AUDIT_PROFILE=1 AUDIT_OPEN_MINUTES=30 AUDIT_SPEC=relaunch.spec.ts \
  PROBE_ONLY=quiet AUDIT_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph \
  AUDIT_WORKSPACE=$SCRATCH/grown-1m AUDIT_LABEL=days-relaunch-1m pnpm efficiency
```

Read each launch's:
- `main.scopes['ipc:list_calendar_days']`, which is its synchronous time on the main process;
- `main.calls.list_calendar_days.ms` and its `bytesOut`. The `ms` includes the wait for the thread, which holds nothing;
- `held`, the main heap, and `window.longTasks.longest`.

**The budgets** (about 55 minutes):

```
env -u ELECTRON_RUN_AS_NODE AUDIT_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph pnpm test:budgets
```

Write down each run's wall time.

### Step 5: the documents

**`docs/engine.md`, Change sets and what windows show.**
- After the paragraph on how a window lands change sets, add: "The Calendar's days arrive by their own global alone (E110, `docs/plans/calendar-days-list.md`). The drain names `days` when a list of the Calendar, a year or a month changed, or when a day's heading changed its date (`dayText`, which only an edit outside Aleph makes). It says which years' days to read again (`daysIn`), and the session takes that off for the days' kept list before the windows hear the rest. A write to a day's own row (its note, its times, a row that links to it alone) reads no list of days."
- Add to the area's rules: "The Calendar's days: a write that changes a day's date or place without naming the Calendar, a year or a month in `lists` joins the drain's `daysIn` (`change-sets.ts`). `change-sets.test.ts` holds the `days` global to every change of the list."

**`docs/engine.md`, Long lists.**
- Add the paragraph: "The Calendar's days are kept in the main process (`services/days-kept.ts`, E110). They are read once on the search thread, as the years in the Calendar's order, each with its days in the order the whole read gives (`readCalendarYears`). After that, each change set that names `days` reads again in place the years its `daysIn` names, at most 366 days a year, or the list of years when the Calendar's own list changed. `list_calendar_days` answers from the kept list (`calendarDays`), and a past version reads whole. With `ALEPH_VERIFY_CHANGES`, each update is held to a whole read, and a difference goes to `change-set-misses.log`. `days-kept.test.ts` holds the kept list to a whole read after each write of the walk, read at once and read late."
- Add to the rules: "The Calendar's days are kept in `services/days-kept.ts` (`days-kept.test.ts`)."

**`docs/efficiency-audit.md`.**
- Add a new entry, `### E110 — After a note typed on a day, both computers read the Calendar's 27,757 days again *(fixed <date>)*`. It holds:
  - the cause, as in Read and measured;
  - the commits;
  - the table of section 4 filled in from step 4;
  - the relaunch's first read at a million;
  - the budgets' verdict;
  - the other holds still in those windows, with their numbers.
- Where E103 and E104 name `list_calendar_days`, add "(E110)".

**`docs/plans/calendar-days-list.md`.** Add a Built section: the commits, the measured table, what passed, each hold still past 250 ms with the item it belongs to, and the year stylesheet's longest task.

Commit: `docs: E110 fixed, the Calendar's days read only when they change and kept in the main process`.

**After the commit, the main session:**
- carries the branch onto main, then removes the worktree and deletes the branch (`docs/testing.md`, Working in a worktree);
- deletes the `grown-*` folders;
- ticks the item, and files what Built reports;
- rebuilds and relaunches the user's Aleph.

## 4. Verification

**Tests written with the change. Each one marked "before" fails on main's code; run each once there to see it fail.**

| Test | File | Before the fix |
|---|---|---|
| A note on a day, or a row that links to it alone, reads no days again | `src/hooks/useCalendarDays.test.tsx` | 4 or more reads, two per hook |
| A month moved to another year shows its new year | same | the old year stays (`sameDays`) |
| The days global reads them again, once per hook | same | passes (a guard) |
| A day's heading written into the table names the days (with the tightened check) | `electron/main/change-sets.test.ts` | "the calendar days" missed |
| A note on a day, a row under it, and a row's text holding a date name no days | same | passes (a guard) |
| A day named in blocks or places notifies no days | `src/lib/land-changes.test.ts` | the old test asserts the reverse |
| The kept days equal a whole read after every write of the walk, at once and late | `electron/main/services/days-kept.test.ts` | no keeper |
| A note reads nothing; a day made reads its year alone; flat from 2 years to 40 | same | no keeper |
| The thread reads the days as the main process does | `electron/main/services/search-runs.test.ts` | no such request |
| A day made, drained and kept reads no table whole | `electron/main/statement-scans.test.ts` | no such statements |

**Commands, run the project's way** (`docs/testing.md`): in `packages/desktop` of the worktree, under the lock.
- `pnpm test:guarded <the files of steps 1 and 2>`: all pass, in seconds to a few minutes.
- `pnpm typecheck` passes, and so does `pnpm --filter @aleph/shared typecheck`.
- In the worktree root, `pnpm check:ratchet`, `pnpm knip`, `pnpm depcruise` and `pnpm jscpd` pass. The commit hook runs them too.
- The full unit suite is not run. It waits for the stage's end, after asking the user.
- The seven e2e specs of step 3 pass, with no verify log written.
- The take probe at five sizes. Estimates without History: about 6 to 10 minutes at 28k to 100k, 12 to 18 at 500k, and 25 to 35 at a million. Write down the real times.
- The relaunch probe at a million, quiet launches only: about 10 minutes.
- `pnpm test:budgets` exits 0, in about 55 minutes.

**Targets, as the probes check them.**

| Blocks | Days | Reads after a note on a day, today | Target, both computers | One read's main-process time when the days change, today (warm / cold) | Target (`ipc:list_calendar_days`) |
|---|---|---|---|---|---|
| 28k | 771 (counted) | read on both computers, time not split out | none | not split out | 5 ms or less |
| 56k | about 1,540 | same | none | not split out | 5 ms or less |
| 100k | about 2,750 | same | none | not split out | 5 ms or less |
| 500k | about 13,900 | 539 to 2,394 ms per run, with a million (E103) | none | 25 to 56 / about 180 ms | 10 ms or less |
| A million | 27,757 | same | none | 57 to 215 / 255 to 420 ms | 20 ms or less |

The probes also check:
- **Take probe**, cases `note`, `role-there` and `role-back`: no `ipc:list_calendar_days` scope and no `list_calendar_days` call on either side, at every size. The other scopes over 100 ms are listed and attributed. Any hold past 250 ms before the taker's line that is none of the document, `execute_search_query`, `org-save` or E77 is reported (section 5).
- **Relaunch at a million, quiet launches**:
  - `ipc:list_calendar_days` is 20 ms or less on the main process;
  - the call's wall time, including the read on the thread, is at most E104's 255 to 324 ms plus 200 ms;
  - the main heap is at most E104's 15.4 MB plus 20 MB;
  - `bytesOut` is about 5.9 MB.
- **Budgets**: exit 0. No count rises; counts that fell are listed for the main session's next `--set`.

Times are read on a quiet Mac. Before calling a time past its line a regression, run that size again.

## 5. Risks and stop conditions

Stop and report, with the test's output or the run's file and log lines, when any of these happens:
- A test the table marks as failing before the fix passes on main's code. It proves nothing: find another observable before going on.
- The tightened check in `change-sets.test.ts` fails on a walk step that is not a day's heading. Report the step and its write before widening the drain's rule. It may be another change to the days that names no list.
- The kept list and the whole read differ only in the order of two days of one date. Report it. Never loosen the comparison.
- `workspace-session.ts` passes 3,985 lines, or any gate asks for a frozen file to change: a suppression, a ceiling, a known violation, a clone baseline, or a knip severity. Report it. Never use `--no-verify`.
- jscpd reports a new clone in the new code. Rewrite the new code's shape once. If it still reports, stop.
- dependency-cruiser reports a new cycle. Check that `days-kept.ts` imports nothing from `context.ts` or `change-sets.ts`, and that `search-runs.ts` takes `CalendarYear` from `@aleph/shared`. If it still reports, stop.
- An e2e spec fails on `change-set-misses.log` with a `[days]` line, or on `window-change-misses.log` naming the calendar days. Report the change sets named before it.
- The take probe still shows `list_calendar_days` in a note's window. Find the change set that named `days` in the run's log, and report it.
- The relaunch's call wall time at a million passes 1,000 ms (the thread was busy with other runs), or the main heap rises by more than 20 MB. Report both. The first means the Calendar would appear later at an open. The second eats into E85's 93 MB of headroom.
- A grow at a million fails, or the Mac runs low on memory. Report the size and the free memory, and measure 500k alone.
- The measuring lock is held by another run. Wait, and never run a probe beside another.
- Work on main has changed `workspace-session.ts`, `change-sets.ts`, `land-changes.ts` or `DataVersion.tsx` meanwhile. Merge. Stop if the merge changes this plan's behaviour or the line count.
- Two stop conditions in a row: hand the item back to the main session to reroute (decision 17).

## 6. Open questions

None. Nothing here changes what Aleph does for you. Every choice follows rules already set: a list is read again only where a change set names what it shows (EA6); a whole read past its budget becomes a list kept as the change sets come (EA10, EA15b); a large first read runs away from the main process (EA8).

No open question remains for Miguel.

## Built

Built 2026-12-02 on the branch `calendar-days`, from main at 9e0857ab, by the steps above in order.

**Commits.**
- `2bca7b06`, step 1: the days list is read again only when a day comes, goes, moves or changes its date.
- `9735156b`, step 2: the Calendar's days kept in the main process, a year read again where a change names it, the first read on the search thread.
- The documents' commit, step 5: `docs/engine.md`, `docs/efficiency-audit.md` (E110) and this section.

**What differs from the plan.**
- `statement-scans.test.ts` holds `wholeScans` on every statement of a day made, and `builtLists` on the days' own statements (the drain's year naming, `calendarYears` and `yearDays`). The drain's other statements (stand-ins, dated property values) build lists from the tables by design, once a drain, and fail `builtLists` at every write.
- `change-sets.ts` names the days through a helper, `daysNamed`: the first form made `nameWhatChanged` pass its cognitive-complexity limit.
- `calendarDays` awaits the keeper's answer, since the lint refuses an `async` function with no `await`.
- The relaunch's `ipc:list_calendar_days` scope times an asynchronous handler until it settles, so it reads 128 ms at a million with the wait for the thread in it. The plan took it for the main process's synchronous time.

**Measured.** In the take probe's `note`, `role-there` and `role-back` cases, no `list_calendar_days` call and no `ipc:list_calendar_days` scope at 28k, 56k, 100k, 500k and a million, on either computer. The relaunch at a million (quiet launches): one call, 126 ms of wall time, 6.1 MB out, the main heap live at 22.5 MB (E104: 15.4), no window long task. The profile puts the main process's JavaScript for the call at 0.8 ms. The table is in `docs/efficiency-audit.md`, E110.

**What passed.**
- Unit tests: `useCalendarDays.test.tsx`, `land-changes.test.ts`, `DataVersion.test.tsx`, `change-sets.test.ts`, `days-kept.test.ts` (10 tests, the walks among them), `search-runs.test.ts`, `calendar-order.test.ts`, `statement-scans.test.ts`, `long-write.test.ts`, `live-reload.test.ts`, `rebuild-behind.test.ts`, `nothing-for-nothing.test.ts` and `writer-role.test.ts`, with the one failure below. The keeper's walk was run against two deliberately broken keepers and failed on each.
- The typecheck of the desktop package and `@aleph/shared`; the commit hook's gates (eslint, prettier, typecheck, knip, dependency-cruiser, jscpd, the ratchet) on both commits. `workspace-session.ts` ends at 3,975 lines.
- The seven calendar e2e specs: 31 of 32 pass, no verify log written.
- `pnpm test:budgets` exits 1 with 10 failures, none on the days (E110 in the ledger).

**What failed, and not through this work.**
- `change-sets.test.ts`, scenario V1 ("its group field deleted for good"): fails the same way on main's test file at 9e0857ab.
- `continuous-calendar.spec.ts`, "ahead, every day for a week": fails on a build of main as well. The day a month ahead, 1 January 2027 at the time of the run, is not in the list: the spec depends on today's date.
- The budgets' 10 failures, as listed in E110.

**Holds still past 250 ms, and the year stylesheet.**
- `execute_search_query`: 401 to 421 ms at 500k and 842 to 2,441 ms at a million, once per case. It has no entry in the ledger yet.
- The `document` scope and `org-save` did not pass 100 ms in these runs. The taking side's `snapshot` and `history-read` scopes reach 0.5 to 3.6 s (28k to 100k) and 2.1 s (a million) with a longest hold of 0 ms: asynchronous work, E109's among it.
- The year stylesheet's longest task: 0 ms in the quiet launches at a million.

