
# The continuous calendar's reach: it ends at its oldest day, and long empty runs fold into one line

Planned 2026-12-12 against main at b563c2e0. It covers backlog item macedotavares/aleph-backlog#1351 ("Scrolling back in the continuous calendar stops at the first day with something in it, with a way to reach earlier days"). It also covers the continuous calendar's half of #1502 ("Day Previous and Next take you to the day at once, and the transitions never hold a click back"). The day page's half of #1502 stays open on its issue.

Desktop only, and only the continuous mode (Settings › Calendar › Continuous scrolling). The paged Calendar, the files, the index and the change sets are untouched.

For scale:
- A screen frame is 16 ms, and a wait starts to feel slow at about 100 ms.
- The project's target for a gesture is 250 ms.
- A day in the list stands 120 px tall before it is measured (its heading and its + row), about a seventh of a screen.

**Words used below**

- **The list**: the continuous calendar, `DayStream` (`packages/desktop/src/components/DayStream.tsx`), its entries windowed by `RowWindow`.
- **A made day**: a day the index holds (`listCalendarDays`, kept in the main process since E110). Since #1350 (commit eb47044d), a day emptied of its rows that nothing links, names or holds as a value leaves the index at the next open. After an open, the made days are the days with something in them or pointing at them. A day made during a session stays until the next open.
- **A date never made**: a date with no made day. The list shows it as a muted heading and a + row (`EmptyDay`). Writing there makes the day, with its date's id (`dayBlockId`).
- **The near fortnight**: every date from a week before today to a week after it.
- **A fold**: one line standing for a run of three or more dates never made, older than a week back.
- **The end**: the list's last entry, the button "Pick an earlier day…", under the oldest date the list shows.
- **Revealing a date**: adding it to the dates the list shows for this session. A date never made gets its own entry, and nothing is written anywhere.
- **A step**: Previous day or Next day on the trail. **A pick**: a date chosen in a date picker.

## What is there today, read and measured

**How the list is built and grows**

- `lib/day-stream.ts` builds the list as every date from a week ahead down to a year before the oldest made day (`initialRange`, `RANGE_MARGIN_DAYS` 365). The made days further ahead come above them (`far`).
- Within 30 entries of the bottom, the list grows by another year (`rangeGrownDown`, `GROW_DAYS` 365, `GROW_WITHIN` 30).
- Scrolling back never ends. Each year adds 365 entries of about 120 px, about 44,000 px, so the scrollbar's thumb shrinks to a sliver. That is the screenshot on #1351.
- A workspace with ten years of days lists about 4,000 entries, most of them dates never made, and grows by a year each time the view nears the end.

**Dates the list doesn't show yet**

- A date picked past the week ahead calls `getOrCreateDate` (`makeDay`). The view waits a round trip to the main process, and a day is made in the index. #1350's rule drops that day at the next open if it stays empty.
- Next day from the week's last date grows the range by a day (`rangeHolding`).

**Moving to a day** (where #1502 meets the list)

- `jump` glides (280 ms, `MOTION.flow`) to an entry that is mounted.
- To an entry that is not mounted, it cross-fades (`crossFade`): a view transition that waits for the view gate, then fades over `slow`.
- A step takes the same path. When the day at the line is taller than the screen plus 1,000 px (`DAY_OVERSCAN_PX`), the next day is not mounted, and one press of Previous day runs a view transition. That is one place #1502's "waits for the page crossfade" comes from.
- `current()` counts a press from the day a jump under way aims at, for 480 ms (`aimRef`), so presses already chain.

**How old the oldest day can be**

- An @ mention of a date makes its day (`useMentionTagPopups`, `getOrCreateDate`), and a linked day stays.
- So one mention of a birthday in a person's node can put the oldest made day decades back. With a stop at the oldest day alone, every date between it and the next made day would still be listed.

**Measured**

- Building the new list, prototyped in Node on this Mac with day numbers and the algorithm in step 3:
  - 0.13 ms for 400 made days (a year);
  - 1.2 ms for 3,900 (ten years);
  - 10.7 ms for 36,000 (a century of daily notes).
- The same build with ISO date arithmetic at each date took 2.7 ms for ten years.
- The new list holds at most twice the made days plus 17 entries.
- At 1,000,000 blocks the Calendar holds about 380 blocks a year of use (E17), so its size follows the years of use, not the block count.

**Checks run once, at b563c2e0**

- `pnpm test:guarded src/lib/day-stream.test.ts src/hooks/useCalendarDays.test.tsx`: 9 tests pass.
- ESLint (`scripts/quality/hooks/lint-files.mjs`) on `DayStream.tsx`, `day-stream.ts`, `RowWindow.tsx` and `DayControls.tsx`: clean.
- `pnpm exec jscpd --baseline .jscpd-baseline.json --fail-on-new-clones`: clean. jscpd ignores `e2e/` and spec files.
- Prettier: `day-stream.ts`, `day-stream.test.ts` and `empty-days.spec.ts` match it now and must keep matching. A new file must match too.
- The planner did not run the e2e specs: a build writes `packages/desktop/out`, which a peer session's build may be using.

## 1. Goal and non-goals

**Goal**

- Scrolling back through the continuous calendar ends at the oldest made day. Under it, "Pick an earlier day…" opens the date picker.
- Between that day and a week ago, a run of three or more empty dates shows as one line, "19 days with nothing written, 11–29 November", with "Pick a day…" beside it.
- The scrollbar's track ends where the list ends. At the end, the oldest day stands under the trail, as every day a jump lands on does.
- A date picked or stepped to that the list does not show appears as a date never made. Nothing is written until a row is.
- Previous day and Next day never cross-fade. A step glides to a day already drawn and lands at once on one that isn't.

**Non-goals**

- The paged Calendar's day page and its buttons (`CalendarTitle.tsx`, `useCalendarDayNav.ts`). #1502 keeps that half, which wants a frame-probe recording first.
- Arrow keys inside the date picker's grid. Tab, Enter and Escape work there. Arrows are a follow-up for every date picker.
- The files, the index, `listCalendarDays`, the change sets and History. Nothing of theirs changes.
- The week ahead's rule and its "In 4 weeks" lines.
- What the list keeps across a workspace switch (`kept`, a module variable). It carried the range and now carries the revealed dates, with the same lifetime.

## 2. Decisions already made

1. **Both proposals ship, as one model.** A stop at the oldest made day alone fails a workspace whose oldest day is a mention decades back: every date between would still be listed. A fold alone leaves the list with no end. Past the near fortnight, the list holds the made days and the empty dates between them: a run of one or two as days, a run of three or more as one fold. The end follows the oldest of them.
2. **The near fortnight always shows every date.** The week ahead already does (the user's answer, 2026-10-16), and the week back mirrors it. Writing on a recent day he skipped needs no picker. It also keeps `e2e/empty-days.spec.ts` true as written: its emptied day, two days back, still shows as a date never made.
3. **A run folds from three dates.** One or two empty dates stay as days, so a weekend keeps its two headings. Three take about 360 px, a third of a screen, and fold into a line of about 48 px.
4. **A fold opens a date picker. It never unfolds whole.** A fold can stand for years, and unfolding it would bring the endless scroll back. The picker opens on the fold's newest date. A date picked there is revealed and splits the fold around it.
5. **The stop is the oldest date the list shows.** That is the oldest made day, or a week back when no made day is older, or a date revealed below either. It follows `listCalendarDays` as it is read: after #1350's rule, an emptied oldest day moves the end up at the next open.
6. **The end leaves room for the oldest day to stand under the trail.** A spacer after the end is sized so the furthest scroll puts the oldest day's heading at the trail's line, where every jump lands a day. Previous and Next count from the day at the line, and the trail names it. A list that ended short would count from a newer day than the one on screen.
7. **Revealing writes nothing, ahead and behind.** A date picked past the week ahead stops calling `getOrCreateDate` (`makeDay` goes). Next day past the week ahead reveals the date (`rangeHolding` goes). Every date the list doesn't show takes one path, with no round trip before the view moves and no day made for #1350's rule to remove. A revealed date ahead takes its "In a week" line, as the made days ahead do.
8. **Previous and Next step one date, into a fold too.** Their names say a day. A step into a fold reveals that date, and the fold shrinks by one. The fast ways past a fold are its picker and the scroll.
9. **A step never cross-fades** (#1502).
   - Target mounted: the glide, 280 ms.
   - Target not mounted: placed at once, with the settle frames that already exist.
   - Reduced motion: at once.
   - A pick keeps the cross-fade for a target not mounted, as today: it may be far away, and its days load as it shows.
10. **A pick of a date the list doesn't show cross-fades to it** (D45). Its reveal and its landing run inside one fade. A step's reveal lands at once, or glides when its entry is drawn in the same commit.
11. **Revealed dates last the session.** They are kept in `kept` with the measurements and the anchor, so Back and Forward find them. At the next launch an unwritten date folds again.
12. **One button for the three pickers** (rule §10). "Pick a later day…" at the top, "Pick a day…" in a fold and "Pick an earlier day…" at the end are one component, `PickDayButton`, which replaces `LaterDays`. The fold's and the end's buttons are row stops: ↑ and ↓ reach them, as they reach an empty day's + row. The top's button stays outside the arrows, as now.
13. **A picker opened from the keyboard focuses its selected day.** `CalendarDatePicker` gains `focusOnOpen`, set when the press has `e.detail === 0` (Enter or Space). Escape closes it and focus returns to the button.
14. **The entries are built from day numbers** (days since 1970-01-01 UTC). The ISO string is made once per entry.
15. **`RowWindow` takes an estimate per entry** and answers an entry's measured height (`sizeOf`). A fold and the end are about 48 px and a day 120. With one estimate for all, the scrollbar's thumb would drift as folds are measured.
16. **The copy**, written with the `ux-writing` skill against `docs/voice-and-words.md`. The user's word of 2026-12-07 says no approval of wording is needed.
    - A fold reads "{n} days with nothing written, {range}", with thousands separators ("1,204 days…").
    - The range reads "3–14 September", "28 August – 14 September" or "30 December 2025 – 2 January 2026". It reads "3–14 September 2024" when the year is not this one.
    - The fold's button: "Pick a day…". Its tooltip: "Pick one of these days". Its accessible description is the fold's line (`aria-describedby`).
    - The end: "Pick an earlier day…" (the Inbox's "Pick and earlier day…", read as a typo).
    - The top keeps "Pick a later day…".
17. **No new gesture joins the efficiency catalogue.** The list reads nothing new, and the pickers read one month's bars, the catalogue's "the calendar picker". The budgets run before a release (`docs/testing.md`, The budgets); this item doesn't run them.
18. **The tests.**
    - The model goes in `lib/day-stream.test.ts`.
    - The behaviour goes in a new `e2e/calendar-reach.spec.ts`.
    - The helpers it shares move into `e2e/calendar-days.ts`, which `continuous-calendar.spec.ts` and `empty-days.spec.ts` import, so the new spec copies nothing.
19. **The commit closes #1351 and names its part of #1502.** The message ends with `Closes macedotavares/aleph-backlog#1351`. #1502 gets no Closes line: after the push, the session posts on it what shipped and what is left.

## 3. Steps

Paths are from the repo root. Commands run from `packages/desktop` unless the step says the root. `$SCRATCH` is your scratchpad.

**Step 0. The files are yours.**
Run `git status`. If any file this plan names shows a change you didn't make, stop (section 5).

**Step 1. The e2e helpers move into one module.**
Files: new `packages/desktop/e2e/calendar-days.ts`, `e2e/continuous-calendar.spec.ts`, `e2e/empty-days.spec.ts`.

- From `continuous-calendar.spec.ts`, move these into `calendar-days.ts` as written and export them: `DAYS`, `MONTHS`, `pad`, `dated`, `dayName`, `calendar` (exported as `datetree`, body unchanged), `dayAtLine`, `headings`, `press`, `continuous`.
- `continuous-calendar.spec.ts` imports them and loses its copies. `ORG` and `settingsFile` stay in the spec.
- Rename that spec's test "Next day from the week’s last day grows the list by a day" to "Next day from the week’s last day shows the day after it".
- From `empty-days.spec.ts`, move `madeDay` and `neverMade` into `calendar-days.ts`.
- `empty-days.spec.ts` imports `DAYS`, `MONTHS`, `pad`, `dated`, `dayName`, `madeDay` and `neverMade`. It keeps its own `heading`, `calendar` and `continuous`, which differ from the moved ones.
- `await awayFromMidnight()` stays at the top of each spec file.

Check:
- `pnpm exec tsc --noEmit -p e2e` passes.
- From the root, `node_modules/.bin/prettier --check packages/desktop/e2e/calendar-days.ts packages/desktop/e2e/empty-days.spec.ts` passes.

**Step 2. The new spec, written before the change.**
File: new `packages/desktop/e2e/calendar-reach.spec.ts`, with `await awayFromMidnight()` at its top, imports from `./calendar-days.js`, `./workspace.js`, `./ink.js` and `../test-support/org-headings.js`, and `dayBlockId` from `@aleph/shared`.

Fixture `REACH` (with `datetree` and `drawer`): Home with one row, and the Calendar holding:
- today, with the row "today one";
- 10 days back, with "ten days back";
- 30 days back, with "thirty days back";
- 31 days back, with "thirty-one days back".

The list the fixture should give, below the week back: −8 and −9 as dates never made (a run of two), −10 made, one fold for −11 to −29 (19 dates), −30, −31, then the end.

Fixture `STEPS` for the #1502 test: today with 100 rows ("row 0" to "row 99"), and one row on each of the three days before.

The tests are listed in section 4.

Build HEAD's app into the scratchpad, then run the spec:
```
node_modules/.bin/electron-vite build && \
node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) \
  --config.directories.output=$SCRATCH/release
env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph \
  node_modules/.bin/playwright test e2e/calendar-reach.spec.ts --workers=1
```
About a minute for the build and under a minute for the spec.

Check:
- Every test fails at HEAD.
- The #1502 test fails on its count of fades, which is at least 1.
- Keep the failure lines for the commit message.

**Step 3. The list's model.**
Files: `packages/desktop/src/lib/day-stream.ts` and `day-stream.test.ts`.

Add:
```ts
/** How far back every date shows: a week before today, as a week ahead does. */
export const PAST_DAYS = 7
/** A run of this many dates never made, older than a week back, folds into one line. */
export const FOLD_FROM = 3

export interface DayDate { kind: 'date'; iso: string; ahead: boolean }
export interface DayFold { kind: 'fold'; newest: string; oldest: string; count: number }
export interface DayEnd { kind: 'end' }
export type DayEntry = DayDate | DayFold | DayEnd
export interface DayList {
  entries: readonly DayEntry[]
  /** Each date entry's index, by its date. */
  indexOfDate: ReadonlyMap<string, number>
  /** The folds' indexes, in the list's order. */
  folds: readonly number[]
}
export function dayList(today: string, days: readonly string[], shown: ReadonlySet<string>): DayList
export function dayIndex(list: DayList, iso: string): number | null        // indexOfDate's, else null
export function entryHolding(list: DayList, iso: string): number | null    // its date entry, else the fold whose oldest ≤ iso ≤ newest, else null
export function entryDate(list: DayList, index: number): string            // a date: its iso; a fold: its newest; the end: entryDate of the entry above it
export function dateRangeLabel(from: string, to: string, thisYear: number): string
export function foldLabel(fold: DayFold, thisYear: number): string         // `${fold.count.toLocaleString('en')} days with nothing written, ${dateRangeLabel(fold.oldest, fold.newest, thisYear)}`
export function isoOfParts(year: number, month: number, day: number): string // '0987-01-02'
```

`dayList`, in day numbers:
- `dates` = the unique dates of `days` and `shown`, as day numbers, newest first.
- `top` = today + `FUTURE_DAYS`. `back` = today − `PAST_DAYS`.
- Ahead entries: every date in `dates` later than `top`, as `{ kind: 'date', ahead: true }`.
- Near entries: every day from `top` down to `back`, as `{ kind: 'date', ahead: false }`.
- Past entries: `prev = back`. For each date `n` in `dates` earlier than `back`:
  - `run = prev − n − 1`;
  - when `run >= FOLD_FROM`, push `{ kind: 'fold', newest: prev − 1, oldest: n + 1, count: run }`;
  - otherwise push each day from `prev − 1` down to `n + 1` as a date entry;
  - then push the date `n`, and set `prev = n`.
- Then `{ kind: 'end' }`.
- Fill `indexOfDate` and `folds` while pushing.
- Split the build into three helpers (`aheadEntries`, `nearEntries`, `pastEntries`), each under 100 lines with cognitive complexity 15 or less, as ESLint requires.

`dateRangeLabel` uses `MONTH_NAMES` from `@aleph/shared`:
- Same year and month: `${d1}–${d2} ${month}`.
- Same year: `${d1} ${month1} – ${d2} ${month2}`.
- Either form gets ` ${year}` at its end when that year is not `thisYear`.
- Different years: `${d1} ${month1} ${y1} – ${d2} ${month2} ${y2}`.
- The dash between days is an en dash. Between full dates it is an en dash with a space on each side.

Before writing the two labels, run `pnpm find-similar day range label`. The planner's run found no formatter for a range of dates without weekdays. `dateValueLabel` names weekdays and suits a single value.

Remove: `RANGE_MARGIN_DAYS`, `GROW_DAYS`, `GROW_WITHIN`, `DayRange`, the old `DayList` and `dayList`, `initialRange`, `rangeCount`, `listCount`, `dateAt`, the old `entryDate` and `entryIndex`, `rangeHolding`, `rangeGrownDown`.

Keep: `isoOf`, `addDays`, `daysBetween`, `dateParts`, `FUTURE_DAYS`, `aheadLabel`.

Rewrite the file's header comment to say what the list holds.

Tests: section 4's unit list. Remove the tests of the removed functions. Keep the leap-day case, RA4's case ("reads a local date as the user’s clock shows it") and the `aheadLabel` case.

Check:
- `pnpm test:guarded src/lib/day-stream.test.ts` passes.
- From the root, `node_modules/.bin/prettier --check packages/desktop/src/lib/day-stream.ts packages/desktop/src/lib/day-stream.test.ts` passes.

**Step 4. `RowWindow` takes an estimate per entry.**
File: `src/components/outliner/RowWindow.tsx`.

- The prop becomes `estimate?: number | ((index: number) => number) | undefined`. The default `ROW_ESTIMATE_PX` stays in the destructuring.
- Add `const estimateOf = useCallback((index: number) => (typeof estimate === 'function' ? estimate(index) : estimate), [estimate])`. Use it for `estimateSize`, for `sizeRef`'s first value and for `sizeRef.current`'s fallback.
- `RowWindowHandle` gains `sizeOf: (index: number) => number`, returning `virtualizer.measurementsCache[index]?.size ?? estimateOf(index)`, with a doc comment.

Check: `pnpm exec tsc --noEmit` passes. The other eight callers pass numbers and compile unchanged.

**Step 5. The trail's line, exported.**
File: `src/hooks/useStickyTrail.ts`. Export `trailLine` as it is, with its comment.

Check: typecheck passes.

**Step 6. The picker focuses its day when opened from the keyboard.**
File: `src/components/CalendarDatePicker.tsx`.

- Add the prop `focusOnOpen?: boolean`.
- In a `useLayoutEffect` on mount, when it is set, focus with `{ preventScroll: true }` the first match of:
  1. `.calendar-date-picker-cell.is-selected:not(:disabled)`;
  2. `.calendar-date-picker-cell.is-today:not(:disabled)`;
  3. `.calendar-date-picker-cell:not(.is-empty):not(:disabled)`.

Check: typecheck passes. Section 4's keyboard test holds it.

**Step 7. The list in `DayStream`.**
File: `src/components/DayStream.tsx`.

1. **State.** Drop `range`, its effect, `rangeRef`, `makeDay`, and the growth in `onShown`. Add `const [shown, setShown] = useState<ReadonlySet<string>>(() => kept?.shown ?? new Set())` and a `shownRef`. `kept` becomes `{ shown, measurements, anchor }`.
2. **The list.** `top = useMemo(() => addDays(today, FUTURE_DAYS), [today])`. `list = useMemo(() => (days === null ? null : dayList(today, days.map((d) => d.iso), shown)), [days, shown, today])`.
3. **Keys and blocks.**
   - A date entry's key: `byDate.get(iso)?.placementId ?? emptyDayKey(iso)`.
   - A fold's key: `` `stop:fold:${fold.oldest}` ``. The end's key: `'stop:days-end'`.
   - `blockIds`: the made day's block, or null.
   - `useRowList([RANK.children], keys)` as now.
4. **Lookups.**
   - `indexOf` (used by `place`, `settle`, `glide`) calls `entryHolding`.
   - `readAhead` walks `list.entries` and preloads date entries that have a made day.
   - `readAnchor` uses the new `entryDate`.
5. **Estimates.** `EDGE_ESTIMATE_PX = 48`. `estimateAt = useCallback((i: number) => (list?.entries[i]?.kind === 'date' ? DAY_ESTIMATE_PX : EDGE_ESTIMATE_PX), [list])`, passed as `estimate={estimateAt}`.
6. **Pending landing.** `pending` becomes `useRef<{ iso: string; how: 'step' | 'pick' } | null>(null)`. Its layout effect, with deps `[list, place, glide, entryOf]`:
   - take the pending date and clear it;
   - `index = dayIndex(list, iso)`;
   - when `how === 'step'`, `index !== null`, `entryOf(index) !== null` and reduced motion is off, call `glide(iso)`;
   - otherwise call `place(iso, 0)`.
7. **`jump(index, iso, step: boolean)`.** Set the aim as now.
   - Mounted: `glide`, or `place` under reduced motion.
   - Not mounted, with `step`: `place(iso, 0)`.
   - Otherwise: `crossFade(() => { place(iso, 0) })`.
8. **`reveal(iso, how)`.** Set `aimRef` as `jump` does. Then:
   ```ts
   const apply = () => {
     pending.current = { iso, how }
     setShown((s) => (s.has(iso) ? s : new Set(s).add(iso)))
   }
   ```
   When `how === 'pick'`, call `crossFade(apply)`; otherwise call `apply()`.
9. **`goTo(iso, opts)`.** `index = dayIndex(listRef.current, iso)`.
   - Not null: `jump(index, iso, opts?.step === true)`.
   - Null: `reveal(iso, opts?.step === true ? 'step' : 'pick')`.
10. **First landing.** Drop the branch that grew the range for `land < range.bottom`: every made day is an entry now. Use `entryHolding` where `entryIndex` was. Guard on `list === null || days === null`.
11. **`render(index)`.**
    - A date entry renders as now: `StreamDay` or `EmptyDay`, with the "In 4 weeks" line when `entry.ahead`.
    - A fold renders `<FoldLine fold={entry} onPick={goTo} />`.
    - The end renders `<EndOfDays oldest={entryDate(list, index)} onPick={goTo} />`.
12. **The top.** `<div className="day-stream-later"><PickDayButton className="day-stream-later-btn" label="Pick a later day…" selected={addDays(top, 1)} onPick={goTo} /></div>`.
13. **The room after the end.**
    - Add state `endRoom` and a `measureEnd()` callback:
      ```ts
      // s: the scroller, l: the list, w: the window's handle
      const last = l.entries.length - 1
      const trail = s.querySelector<HTMLElement>('.sticky-trail')
      const line = trail === null ? scrollPadding(s) : trailLine(trail, s).line - s.getBoundingClientRect().top
      const room = Math.max(0, s.clientHeight - line - w.sizeOf(last - 1) - w.sizeOf(last))
      // set endRoom only when it differs by more than 0.5 px
      ```
    - Call it in four places: in the scroll handler's frame when `spanRef.current.last >= last - 1`; in `onShown` under the same condition; from a `ResizeObserver` on the scroller and on the `.day-stream` element (a ref), set up in an effect on `[scroller, measureEnd]`; and in an effect on `[list]`.
    - Render `<div className="day-stream-end-room" style={{ height: endRoom }} aria-hidden="true" />` after `RowWindow`.
14. **New components, in this file, each under 100 lines.**
    - `PickDayButton({ label, className, selected, onPick, stopKey?, describedBy?, title? })`:
      - `useRowStop(stopKey, ref)`, and `data-row-stop` when `stopKey` is given;
      - the 16 px `calendar_ltr` icon, then the label;
      - the class `day-stream-pick` beside `className`;
      - the picker toggled as `LaterDays` toggled it, with `focusOnOpen` when `e.detail === 0`;
      - `onEscape` closes it and calls `ref.current?.focus({ preventScroll: true })`;
      - a pick goes to `onPick` through `isoOfParts`.
    - `FoldLine({ fold, onPick })`, wrapped in `memo`:
      - a `useId()` at its top;
      - `<div className="day-stream-fold">` holding `<span id={id} className="day-stream-fold-text">` with `foldLabel(fold, new Date().getFullYear())`;
      - then a `PickDayButton` with `className="day-stream-fold-btn"`, `label="Pick a day…"`, `title="Pick one of these days"`, `describedBy={id}`, `selected={fold.newest}` and the fold's key as `stopKey`.
    - `EndOfDays({ oldest, onPick })`: `<div className="day-stream-end">` holding a `PickDayButton` with `className="day-stream-earlier-btn"`, `label="Pick an earlier day…"`, `selected={addDays(oldest, -1)}` and `stopKey="stop:days-end"`.
    - Remove `LaterDays`.
15. **Comments.** Update the file's header comment and `DayStreamHandle.goTo`'s comment to say what the list holds and how a date it doesn't show is revealed.

Check:
- `pnpm exec tsc --noEmit` passes.
- From the root, `node scripts/quality/hooks/lint-files.mjs packages/desktop/src/components/DayStream.tsx packages/desktop/src/lib/day-stream.ts packages/desktop/src/components/outliner/RowWindow.tsx packages/desktop/src/components/CalendarDatePicker.tsx packages/desktop/src/hooks/useStickyTrail.ts` exits 0.
- `wc -l src/components/DayStream.tsx` is under 1,000.

**Step 8. The trail's picker.**
File: `src/components/DayControls.tsx`. Its picker's `onPick` builds the date with `isoOfParts`, and its own `pad` goes.

Check: typecheck passes, and lint-files on the file exits 0.

**Step 9. The styles.**
File: `src/styles/outliner.css`, in the continuous calendar's block after `.day-stream-later`, under a comment naming D157:

- `.btn.day-stream-later-btn` and its hover rule become `.btn.day-stream-pick`, with the same declarations.
- `.day-stream-fold { display: flex; align-items: center; gap: var(--space-3); padding-top: var(--space-7); font-size: var(--type-caption-size); color: var(--ink-faint); }`
- `.day-stream-end { padding-top: var(--space-7); }`

Check: `pnpm test:guarded src/styles` passes (the style tests the commit hook runs).

**Step 10. Build and run the specs.**
Build as in step 2, then:
```
env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph \
  node_modules/.bin/playwright test e2e/calendar-reach.spec.ts e2e/continuous-calendar.spec.ts \
  e2e/empty-days.spec.ts e2e/collapse-all.spec.ts e2e/progressive-expand.spec.ts \
  e2e/serif-titles.spec.ts e2e/settings-across-windows.spec.ts e2e/today-marker.spec.ts --workers=1
```
About a minute for the build and three for the specs.

Check: every test passes.

**Step 11. Look at it.**
The alignment test writes screenshots of the fold, the fold's picker open and the end, in both themes, to `test.info().outputPath(...)`. Look at them before the commit.

**Step 12. Docs.**

- `docs/spec.md`, Calendar, the "Continuous scrolling" item. Replace it whole with:

  "**Continuous scrolling** (VZ2, 2026-10-16; its end and folds, #1351, <date>), a switch in Settings › Calendar, off by default and kept in the workspace's settings: the Calendar's own page is its days in one list, newest first, opening with today's heading under the trail. Every date shows from a week before today to a week after it. Past that week ahead the list holds only the days that exist, each under a line saying how far ahead it is ("In 4 weeks"), and its top offers "Pick a later day…". Before the week back it holds the days that exist and the empty dates between them; a run of three or more empty dates shows as one line, "12 days with nothing written, 3–14 September", with "Pick a day…" beside it. The list ends at its oldest day, with "Pick an earlier day…" under it, and its scroll ends with that day under the trail. A date the list doesn't show, picked or stepped to, shows as a day never made, and nothing is written until a row is. Every way to a day shows it in the list: a link or a mention, a Date value, a crumb, a day on a month's page, a pin, the graph, the sidebar's Calendar and Cmd+Shift+1 (today), and Back and Forward into a day's view; one list serves them, so a way to another day only scrolls it. Each day is its row, open, in a heading's dress: its name (a click brings it under the trail), its fields, its rows, a + row and its References. A date with no day shows its heading, muted, and a + row; writing there makes the day. Previous day, Today, Next day and the picker sit on the sticky trail's line and count from the day at it, Previous and Next as their chevrons alone, so the path has the room. A step glides to a day already drawn and lands at once on one further off; a date picked far away fades in. The trail names the day once its heading has scrolled under. A past version (H2) keeps the day's page. Select All covers the day the caret is in, every row of it, and no other day; with no caret it selects nothing (§11.4, Cmd+A)."

- `docs/design-system.md`: a row after D156:

  "| **D157**. The continuous calendar's end and its folds | ✅ shipped <date> | #1351, [`plans/continuous-calendar-reach.md`](./plans/continuous-calendar-reach.md). No new token or primitive. **A fold** (`.day-stream-fold`): one line where a run of three or more empty dates stood, `--space-7` above it as a day has, its words at the caption size in `--ink-faint` ("19 days with nothing written, 11–29 November"), then "Pick a day…" (`.btn.day-stream-pick`, the picker's 16px `calendar_ltr`, `--ink-muted`, `--color-text` under the pointer), `--space-3` apart, centred on one line. **The end** (`.day-stream-end`): "Pick an earlier day…" in the same button, `--space-7` above it, under the oldest day's rows; below it, the room (`.day-stream-end-room`) that lets the oldest day stand under the trail. The top's "Pick a later day…" is the same button (`PickDayButton`). **States and motion**: a fold and the end arrive and leave with the list, at once, and a fold splits around a date picked in it at once, with no travel (motion rule 2); hover tints the button's ink over `quick` and focus shows at once (rule 6); the picker pops and leaves as every date picker does; a pick lands by the list's glide or cross-fade (D45), a step by the glide or at once, with no fade; the room changes height at once and moves nothing on screen. Reduced motion: the glide lands at once and the fade runs at `quick`. **Measured from the pixels** (`e2e/calendar-reach.spec.ts`, <date>), light and dark: the fold's count against its button's capital <n> px and <n> px, the button's glyph against that capital <n> and <n>, the end's glyph against its capital <n> and <n> (bound 0.75). |"

- `docs/copy-audit.md`: a section after "Formulas in a sentence (FX5)":

  "## The continuous calendar's end and folds (#1351)

  Added <date> with #1351 (`docs/plans/continuous-calendar-reach.md`), written with the UX copy skill against the guide. Row 178's "Pick a later day…" moves into the same button and keeps its words.

  | # | Where in the app | Kind | String | Component | Source | Notes |
  | --- | --- | --- | --- | --- | --- | --- |
  | CR1 | Calendar › continuous list › a folded run | label | {n} days with nothing written, {range} | DayStream (`foldLabel`) | [day-stream.ts](../packages/desktop/src/lib/day-stream.ts) | n is 3 or more, with thousands separators; the range "3–14 September", "28 August – 14 September", "30 December 2025 – 2 January 2026", the year only outside this one |
  | CR2 | same | prompt | Pick a day… | DayStream (`FoldLine`) | [DayStream.tsx](../packages/desktop/src/components/DayStream.tsx) | opens the date picker, so it ends in … |
  | CR3 | same | tooltip | Pick one of these days | DayStream (`FoldLine`) | [DayStream.tsx](../packages/desktop/src/components/DayStream.tsx) | a phrase naming the action |
  | CR4 | Calendar › continuous list › its end | prompt | Pick an earlier day… | DayStream (`EndOfDays`) | [DayStream.tsx](../packages/desktop/src/components/DayStream.tsx) | the Inbox's words; "Pick and earlier day…" read as a typo |"

- `docs/engine.md`, the paragraph on emptied days (#1350). Replace "The Calendar's list then shows its date as a day never made." with: "The continuous calendar then shows its date as a day never made, folds it into a run of empty dates, or ends above it when it was the oldest (`docs/plans/continuous-calendar-reach.md`)."

- `docs/test-audit.md`:
  - The row for `lib/day-stream.test.ts`: "It holds the continuous calendar's dates and its range" becomes "It holds the continuous calendar's dates, its entries (the near fortnight, the folds, the end) and the folds' words".
  - Add a row for `e2e/calendar-reach.spec.ts` beside `continuous-calendar.spec.ts`'s, with its line count, its test count and the seconds from step 10, verdict keep.

- Save this plan as `docs/plans/continuous-calendar-reach.md` if the session has not.

**Step 13. The gates and the commit.**
From the root:
- `node scripts/quality/hooks/lint-files.mjs <every .ts and .tsx file changed>` exits 0.
- `node_modules/.bin/prettier --check packages/desktop/src/lib/day-stream.ts packages/desktop/src/lib/day-stream.test.ts packages/desktop/e2e/empty-days.spec.ts packages/desktop/e2e/calendar-days.ts packages/desktop/e2e/calendar-reach.spec.ts` passes.
- `pnpm exec jscpd --baseline .jscpd-baseline.json --fail-on-new-clones` passes.
- `pnpm --dir packages/desktop typecheck` passes.
- `pnpm check:ratchet --skip-rises` passes.

Commit with the hooks, never with `--no-verify`. The message:
- subject: `feat(calendar): the continuous calendar ends at its oldest day, folds long empty runs, and a step never fades`;
- a body naming the folds, the end and its room, revealing without writing, and the step rule;
- the step 2 failure lines;
- `Closes macedotavares/aleph-backlog#1351`;
- the co-author line.

Don't push. The session pushes, posts `Status:` on #1351, posts on #1502 what shipped and what is left, and rebuilds the user's Aleph.

## 4. Verification

**Unit tests**, `src/lib/day-stream.test.ts`, with today `2026-10-16`:

1. `dayList(today, [], new Set())`: 15 date entries from `2026-10-23` down to `2026-10-09`, then the end. `dayIndex(list, '2026-10-16')` is 7.
2. `dayList(today, ['2026-10-01', '2026-09-30', '2026-09-20', '2026-09-18'], new Set())` gives 23 entries:
   - after `2026-10-09`, a fold `{ newest: '2026-10-08', oldest: '2026-10-02', count: 7 }`;
   - then `10-01` and `09-30`;
   - a fold `{ '2026-09-29' to '2026-09-21', count: 9 }`;
   - then `09-20`, `09-19` (no made day), `09-18`, and the end at index 22.
   - `entryHolding(list, '2026-10-05')` is 15. `entryHolding(list, '2026-09-17')` is null.
   - `entryDate` of index 15 is `2026-10-08`. `entryDate` of index 22 is `2026-09-18`.
3. Folding starts at three: `['2026-10-06']` gives two dates before it. `['2026-10-05']` gives one fold of 3.
4. Ahead: `['2026-12-25', '2026-11-11', '2026-11-11', '2026-10-20']` gives `12-25` and `11-11` first, both `ahead: true`, then `10-23` down to `10-09` with `10-20` once, then the end at 17.
5. Revealed dates:
   - `shown {'2026-10-05'}` with `['2026-10-01']`: a fold of 3, `10-05`, a fold of 3, `10-01`, the end.
   - `shown {'2026-09-01'}` with `['2026-10-01']`: a fold of 7, `10-01`, a fold `09-30` to `09-02` of 29, `09-01`, the end.
   - `shown {'2026-11-30'}`: an entry ahead.
6. Bounded: `['1986-10-16']` gives 18 entries, with one fold from `1986-10-17` to `2026-10-08`.
7. Labels:
   - `dateRangeLabel('2026-09-03', '2026-09-14', 2026)` is `3–14 September`;
   - `('2026-08-28', '2026-09-14', 2026)` is `28 August – 14 September`;
   - `('2025-12-30', '2026-01-02', 2026)` is `30 December 2025 – 2 January 2026`;
   - `('2024-09-03', '2024-09-14', 2026)` is `3–14 September 2024`;
   - `('2024-08-28', '2024-09-14', 2026)` is `28 August – 14 September 2024`;
   - `foldLabel({ kind: 'fold', count: 1204, oldest: '2023-01-01', newest: '2026-04-18' }, 2026)` is `1,204 days with nothing written, 1 January 2023 – 18 April 2026`.
8. `isoOfParts(987, 1, 2)` is `0987-01-02`, and `isoOfParts(2026, 3, 9)` is `2026-03-09`.
9. Kept as they are: the leap day and the change of clocks, RA4's case, `aheadLabel`.

**E2E tests**, `e2e/calendar-reach.spec.ts`. Each launches with `launchWith`, switches to the continuous calendar with `continuous` and closes in `finally`.

1. **"Past the week back, the list holds the days that exist and folds a run of empty dates into one line."** (REACH)
   - Scroll to the end: `scrollTop = 1e9`, then wait 800 ms.
   - `dayName(-8)` and `dayName(-9)` are `.day-stream-day.is-empty`.
   - One `.day-stream-fold` whose text starts `19 days with nothing written, ` and holds `${dated(-11).d} ${MONTHS[dated(-11).m - 1]}`.
   - No heading reads `dayName(-20)` or `dayName(-32)`.
   - `.day-stream-earlier-btn` reads `Pick an earlier day…`.
2. **"The scroll ends with the oldest day under the trail, ‘Pick an earlier day…’ under its rows."** (REACH)
   - `scrollTop = 1e9`, then `dayAtLine` polls to `dayName(-31)`.
   - The end button's top is below the last row of the day 31 days back.
   - `scrollTop += 500`, then `dayAtLine` is still `dayName(-31)`.
3. **"A date picked in a fold shows as never made and writes nothing; writing there makes the day with its date’s id."** (REACH)
   - `tapInvokes(ws.app, 'reach', { record: ['get_or_create_date', 'create_block'] })`.
   - Click `dayName(-10)`'s `.day-heading-label`, then `.day-stream-fold-btn`.
   - Press Previous month when `dated(-20).m !== dated(-11).m`, then click the cell `^${dated(-20).d}$`.
   - `dayAtLine` is `dayName(-20)`, and `neverMade(page, -20)` is visible.
   - Two folds, each text starting `9 days`.
   - `invokedCalls(ws.app, 'reach')` is `[]`, and `workspaceText` lacks `-20`'s datetree heading.
   - Then click its `.outline-item-add-row` and type `written on a picked day`. `madeDay(page, -20)` holds it, and the file polls to the heading with `:ID: ${dayBlockId(y, m, d)}`.
4. **"‘Pick an earlier day…’ opens a date before the oldest day as never made, and the list ends under it."** (REACH)
   - Record the calls as in test 3, then `scrollTop = 1e9`.
   - Click `.day-stream-earlier-btn`, step back months until `dated(-45)`'s month shows, and pick it.
   - `dayAtLine` is `dayName(-45)`; it is never made.
   - A fold's text starts `13 days with nothing written`.
   - `scrollTop = 1e9` gives `dayAtLine` `dayName(-45)`.
   - No `get_or_create_date` call.
5. **"Previous day steps into a fold one date at a time, and Next day comes back."** (REACH)
   - Click `dayName(-10)`'s label, then `press(page, 'Previous day')`.
   - `dayAtLine` is `dayName(-11)`; it is never made; the fold's text starts `18 days`.
   - `press(page, 'Next day')` gives `dayName(-10)`.
6. **"A date picked past the week ahead shows among the days ahead and makes no day."** (REACH, with the call recording)
   - The trail's `.calendar-nav-pick`, Next month three times, then the cell `^1$`.
   - `dayAtLine` is that date's name, and it is `.day-stream-day.is-empty`.
   - One `.day-stream-ahead` matches `/months/`.
   - No `get_or_create_date` call.
7. **"The arrows reach a fold’s button; Enter opens its picker on a day, Escape brings the focus back."** (REACH)
   - Click at the end of `ten days back`'s text, then ArrowDown: the focused element has the class `day-stream-fold-btn`.
   - Enter: `.calendar-date-picker` is visible, and the focused element is a `.calendar-date-picker-cell` inside it.
   - Escape: the picker is gone, and focus is on the fold's button.
   - ArrowDown: focus is in a `.block-editor-input` inside the day 30 days back.
8. **"Previous day never fades, and three quick presses land on the third day back (#1502)."** (STEPS)
   - After `continuous` and a 600 ms wait, install a `MutationObserver` on `document.documentElement`'s `class` that counts each time `view-fading` is added.
   - `press(page, 'Previous day')` three times, 40 ms apart.
   - `dayAtLine` polls to `dayName(-3)`, and the count is 0.
   - This test fails at HEAD.
9. **"A fold’s line, its button and the end’s button stand on one line, from the pixels, in both themes."** (REACH) For `light` and `dark`, with `emulateMedia` and 300 ms to settle:
   - `centreBelow(textInk(page, foldText, '19'), textInk(page, foldButton, 'P'))` is within 0.75 px;
   - `centreBelow(elementInk(page, foldButton.locator('svg')), textInk(page, foldButton, 'P'))` is within 0.75;
   - the same check for the end button's `svg` against its `P`;
   - write screenshots of the fold, the fold's picker open and the end to `test.info().outputPath(...)`.

**Commands for the whole item, the project's way** (`docs/testing.md`, The routine):

- `pnpm test:guarded src/lib/day-stream.test.ts src/hooks/useCalendarDays.test.tsx src/styles`: all pass, in seconds.
- `pnpm typecheck` in `packages/desktop`: exit 0.
- The scratch build and the eight e2e specs of step 10: all pass, about four minutes with the build.
- From the root: lint-files, Prettier on the five files, jscpd and `pnpm check:ratchet --skip-rises`: each exits 0.
- Not run: the full unit suite (once a stage, after asking) and the budgets (before a release).

## 5. Risks and stop conditions

Stop and report in each of these cases:

- A file this plan names shows changes you didn't make, or the board's notes name it.
- A test outside `calendar-reach.spec.ts` fails after the change. Read its row in `docs/test-audit.md` first, and never loosen a test. The likely one is "a day mounts at its full height from its first frame, scrolling either way", whose `mounts.length > 40` counted mounts over a list that ran a year past its days: report its count. The only planned edit to existing tests is the one rename in step 1.
- An alignment is off by more than 0.75 px. Make one fix derived from the line's metrics (the line and the button share the caption size and are centred). If a second measurement still misses, stop with the numbers and the screenshots.
- At the list's end the view moves by itself (`dayAtLine` changes with no input over 2 s), or the end's picker closes as it opens. Either means the room's measurement is feeding back into the scroll.
- A reveal moves what is on screen: the day at the line changes when a date is revealed above or below it, other than the landing itself.
- `useDismiss` closes the picker when a cell takes focus.
- ESLint's frozen `max-lines-per-function` count for `DayStream.tsx` (1) rises, or a new violation appears that splitting along this plan's functions doesn't clear.
- `DayStream.tsx` would pass 1,000 lines (the file-size gate).
- A gate's number rises. The `ratchet:` commit belongs to the gates session.
- The change would reach `CalendarTitle.tsx` or `useCalendarDayNav.ts`, which are outside this item.
- Never package into `release/`. Stop a test's app by its pid.

## 6. Open questions

Each is a choice about what the user sees. The plan builds the recommended answer to each. A different answer changes the plan as noted.

1. Do both proposals ship (folding long empty runs, and an end at the oldest day with "Pick an earlier day…")? Recommended: both. With the end alone, one mention of a date decades back keeps every date between in the list. With folding alone, the list has no end.
2. Does every date of the last week always show? Recommended: yes, mirroring the week ahead. If no, `PAST_DAYS` is 0, and `empty-days.spec.ts`'s date two days back sits below the end, so that spec reaches it with "Pick an earlier day…".
3. How many empty dates in a row fold? Recommended: 3 or more (`FOLD_FROM`). An empty weekend keeps its two headings.
4. Does pressing a folded line open a picker or unfold every date? Recommended: the picker. Unfolding a fold of years brings the endless scroll back. If he wants unfolding, the design reopens: stop.
5. Do Previous and Next step one date into a fold, or jump to the next day with something in it? Recommended: one date. If he wants the jump, `DayControls`' step goes to the entry above or below in the list, and test 5 changes.
6. Does the end leave room for the oldest day to stand under the trail, with blank below "Pick an earlier day…"? Recommended: yes. If no, step 7.13 goes, and at the end Previous and Next count from the day at the trail's line, which is newer.
7. Does a date picked past next week show as never made (muted) until he writes there? Recommended: yes. Today it is made at once and dropped at the next launch if left empty. If no, `makeDay` stays for dates ahead, and test 6's call check goes.

## Status

Planned 2026-12-12. The seven choices of the planner's list are taken as recommended (the from-scratch design), at the author's word "it belongs in this stage"; each is his to change.
