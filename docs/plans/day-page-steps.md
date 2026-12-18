# The day page's Previous and Next: a press lands at once, and a fade never holds the next one

Planned 2026-12-14 against main at e251266. It covers the day page's half of backlog item macedotavares/aleph-backlog#1502 ("Day Previous and Next take you to the day at once, and the transitions never hold a click back"). The continuous calendar's half shipped in 3215516d (`docs/plans/continuous-calendar-reach.md`, decision 9). This plan finishes the item.

Desktop only, and only the paged Calendar: a day's page, hoisted, with "Previous day", "Today", "Next day" and the picker under its title. The files, the index, the change sets, History and the continuous calendar are untouched.

For scale:
- A screen frame is 16 ms, and a wait starts to feel slow at about 100 ms (`docs/efficiency-audit.md`, E19; `docs/plans/ea15-the-budgets.md`).
- The project's budget for a gesture, and for the main process's longest hold, is 250 ms.
- A view fade runs `slow`, 280 ms (D45), and the view gate waits at most 300 ms (`VIEW_WAIT_MS`).

**Words used below**

- **A step**: a press of Previous day or Next day on a day's page. **A jump**: Today, or a date picked.
- **The aim**: the date the last step or jump asked for, while it has not landed yet.
- **Landing**: the commit that shows the day's page: its title, its rows' first window and its properties.
- **A chain**: a step that comes while a fade runs, or within `slow` of the last step's landing.
- **The fade**: `crossFade` (`src/contexts/NavigationContext.tsx`), a view transition over `.app-main`.

## What is there today, read

Paths are from `packages/desktop/`.

**One press of Previous day**

1. `CalendarTitle` (`src/components/outliner/CalendarTitle.tsx:173-176`; the filing's path missed `outliner/`) calls `navigateByOffset(-1)`.
2. `navigateByOffset` (`src/hooks/useCalendarDayNav.ts:15-24`) adds the offset to `currentDate`, the date the title's block reads (`useDayDate`, `CalendarTitle.tsx:18-22`). It awaits `getOrCreateDate` over IPC (`:20`). The main process finds the day, or makes it and asks for a save (`electron/main/services/calendar-dates.ts:76-97`, the save at `:94`). Until the answer, the press shows nothing but the button's `:active` look.
3. It calls `navigateToDate` (`src/hooks/useHoistNavigation.ts:245-256`), which wraps the hoist's state and `navigateToBlock` in `crossFade`. Nothing reads the page ahead: no `prefetchPage`, unlike a hoist (`:188`).
4. `crossFade` (`NavigationContext.tsx:394-424`) calls `document.startViewTransition`. The browser waits a frame to take the old view's picture. Then the callback arms the view gate, applies the switch in `flushSync`, and awaits the gate (`:410-415`). The gate (`src/contexts/RevealGate.tsx:109-161`) waits until the new page's lists and properties stop holding it (`useChildren.ts:107`, `useBlockProperties.ts:109`), at most 300 ms.
5. While the callback runs, the browser paints nothing. The old picture stays on screen, and the button's own press can't paint either.
6. Then the old picture fades out over the live page for 280 ms (`src/styles/outliner.css:5057-5076`). `::view-transition` takes no clicks, so the page under it does.
7. The title's block is not part of the gate. `useBlock` keeps the last block until its read lands (`src/hooks/useBlock.ts:72-75`), so for a few frames after the flip the title, and `currentDate`, can still be the day before.

**Three quick presses**

- Each press counts from `currentDate`, the day the title shows, not from where the last press aimed. A press before the last one has landed asks for the same day again. `pushView` then finds the same view and does nothing (`NavigationContext.tsx:452-456`), but `crossFade` still runs a fade of an unchanged page.
- A press during a fade calls `crossFade` again. That skips the running fade (`:400`), so the page snaps to its end, then takes a new picture, waits on the gate with nothing painted, and fades again.
- So the last day is fully shown no sooner than one IPC, one frame, the gate's wait and 280 ms after the last press. Presses can be lost along the way, and how many depends on how the IPC, the gate and the block read happen to fall.

**Every place a press waits**

| Wait | Where | How long |
|---|---|---|
| `getOrCreateDate`'s round trip | `useCalendarDayNav.ts:20` | a few ms when the main process is idle; up to its longest hold (a save, up to 250 ms) when it is busy |
| The picture of the old view | the browser, `startViewTransition` | one frame |
| The view gate, painting held | `NavigationContext.tsx:410-415`, `RevealGate.tsx:98` | until the page's lists load, at most 300 ms |
| The fade | `outliner.css:5063-5076` | 280 ms (`quick` under reduced motion) |
| The title's block | `useBlock.ts:72-75` | its own read, after the flip |
| The button | `primitives.css:48-65` | nothing: `:active` tweens over `quick` and holds nothing, but can't paint while the gate holds painting |

**Other ways to a day's page**

- Today and the picker on the same page (`useCalendarDayNav.ts:26-39`) take the same path, a jump. They keep their fade in this plan, and share the aim.
- A past version's steps (`goToPastDay`, `:67-74`) read the version's days, with no IPC, and fade the same way. They count from the shown day too (`pastPrev`, `pastNext`, `:64-65`).
- The sidebar's "Go to Today" (`src/App.tsx:259-263`), Cmd+Shift+1 (`goToday`, `App.tsx:683-692`), a link to a day, Back and Forward reach a day's page by `navigateToBlock`, `jumpToBlock` or `navigateBack`. Only Back and Forward fade. None of them goes through `navigateToDate`, so none is changed here.
- The continuous calendar's steps (`DayControls.tsx`, `DayStream.goTo`) never call `crossFade` for a step since 3215516d. A pick there still does (`DayStream.tsx:438`, `:466`), and keeps doing so.
- No keyboard shortcut steps a day. `src/lib/keymap.ts` and `src/lib/actions.ts` name none.

**Suspects for "flaky and inconsistent", and what would confirm each**

1. **A press counted from the shown day** (above). Confirmed by e2e test 2: with `get_or_create_date` answered 150 ms late (`tapInvokes`' `delay`), three presses 40 ms apart land one day back at HEAD.
2. **The title a step behind the page** (`useBlock` keeps the last block). The probe records, frame by frame, the title against the page's rows.
3. **A fade cut and restarted at each press.** The probe counts `startViewTransition` calls for three presses: three at HEAD.
4. **Frames held while the gate waits.** The probe records the longest gap between animation frames from a press to its landing.
5. **A press waiting behind a save.** Each step onto a day never made makes it and asks for a save, so the next press's `get_or_create_date` can wait behind that save. The probe's run through days never made records each call's time and the main process's holds (`ALEPH_AUDIT=1`).
6. **A late answer landing after a newer press.** Nothing orders the answers today. Fixed by the aim's sequence; e2e test 3 holds it with Today.
7. **Focus moved by the landing.** The probe records `document.activeElement` after each landing. If it is not the pressed button, a held Space or Enter goes elsewhere. Only a probe finding makes this part of the fix.
8. **The first press after the Calendar opens.** Before the title's block is read, `currentDate` is null and a press does nothing (`useCalendarDayNav.ts:17`). It is unlikely at a person's speed. The probe's first press checks it, and only a finding makes it part of the fix.

## 1. Goal and non-goals

**Goal**

- A step lands the day it asks for in the frame after the main process answers, with its title, its rows' first window and its properties together. Nothing holds painting for more than a frame.
- Presses count from the aim, so three presses take you three days back, whatever the IPC and the fades are doing.
- A single step still fades (D45, the user's word of 2026-10-18). A step that follows within the fade, or within `slow` of the last step's landing, cuts the fade and lands at once. A chain shows one fade at most, its first press's.
- An answer that a newer press or jump has overtaken never lands.

**Non-goals**

- Showing a day never made on a day's page without making it. That page is a hoisted block: its title, its outline, its crumbs and Back all need one. The continuous calendar does it with an entry of its own (`EmptyDay`), and the day page would need the same design. The probe's run through days never made decides whether to file it (step 1).
- Back, Forward, a section switch, a tab's switch, and the continuous calendar's pick. They keep `crossFade` as it is. The priority rule below fits them too; the session files Back and Forward as a follow-up after the push if the user wants them chained.
- Today and the picker on a day's page keep their gated fade. A jump can be far, and its page may hold more than the prefetch reads.
- The files, the index, `getOrCreateDate`, the efficiency catalogue and its budgets.

## 2. The priority rule

**A navigation lands as soon as its data is read, and no animation waits in front of it. An animation decorates a view already there, and a press that comes while one runs ends it and lands at once. A press counts from where the last press aimed, not from what the screen shows.**

It goes in `docs/design-system.md`, Motion rule 2, with the spec that holds it (step 9).

## 3. Decisions

1. **The day is still made before its page shows.** `getOrCreateDate` stays on the step's path. Its round trip is a few ms when the main process is idle, so the step still lands in a frame or two. The waits that make the page feel slow are the gate, the held painting and the fade, and they go.
2. **The step reads its page ahead, as a hoist does.** After `getOrCreateDate` answers, `prefetchPage(path.dayId)` primes the block, the rows' first window and the properties (`src/hooks/usePrefetchPage.ts`). The page lands whole in one commit. The old page stays live and painted while the reads run. No `arrive` option: the rows don't fade in under a view fade.
3. **A step's fade waits for nothing.** `crossFade(update, { step: true })` with no fade running starts a view transition whose callback applies the switch in `flushSync` and returns. It never arms the view gate. What the prefetch doesn't read (References, an open row's children) arrives live under the fade, as it does under a hoist's morph.
4. **A step chains when a fade runs, or within `slow` of the last step's landing.** Then `crossFade` skips the running transition, removes `view-fading`, and applies the switch at once with no new transition. The window is `MOTION.flow` (280 ms) from the last step's landing, read with `performance.now()`. Without it, the third of three quick presses would start a fade of its own, since the second cut the first.
5. **Order is kept when a fade is cut before its callback ran.** A skipped transition's callback still runs later, so it could apply an older switch over the newer one. Each `crossFade` call's update is kept in a list until it has run. A chained step first applies any update still waiting, in order, and marks it done. A callback whose update is done applies nothing. This matters for every caller: two quick Backs still apply both.
6. **The aim lives in `useCalendarDayNav`**, as `DayStream`'s `aimRef` does in the continuous calendar.
   - A step counts from the aim, or from the shown day when there is none.
   - Every step and jump takes the next sequence number. An answer lands only if its number is still the latest.
   - The aim clears when the shown day reaches it, or when the shown day changes with nothing in flight (Back, a link).
   - A failed answer clears the aim if it is still the latest, and logs `[calendar]` with the error (CH3's catch-explains rule).
7. **Today and a pick share the aim and the sequence.** A step answered after a later Today never lands. A step pressed right after Today counts from today.
8. **A past version's steps count from the aim too.** They read the version's days (`pastDays`), with no IPC, and land through the same path with the prefetch. `pastPrev` and `pastNext` stay, for the buttons' disabled state only.
9. **Back walks the days that landed.** Each step that lands pushes its view, as today. An answer overtaken before it landed pushes none.
10. **The button's look is unchanged.** `.btn:active` shows the press over `quick` (motion rule 6). With painting no longer held, it paints at once. No pending state: a step lands within a frame or two.
11. **No new string, token or primitive.**

## 4. States and motion

| State | What shows | Motion (rule, token) |
|---|---|---|
| Idle | the day's page | none |
| A step in flight (IPC and prefetch, a few ms) | the page before, live; the button pressed | the press tweens over `quick` (rule 6). Nothing else |
| Arriving, a single step | the new page lands whole; the old page's picture fades out over it | the view fade over `slow`, 280 ms (D45, rule 2); one frame held for the picture, none for the gate |
| Steps chained | the running fade is cut, and each step's page lands at once | none: the new view is the answer (rule 4) |
| Arriving at the chain's end | the last day's page, whole | none |
| A jump (Today, a pick) | as today: picture, gate, fade | the view fade over `slow`, its gate capped at 300 ms |
| A step during a jump's fade | the jump's fade is cut, the step lands at once | none |
| Reduced motion | as above | the fade at `quick` (rule 7); the chain window stays 280 ms |

## 5. Steps

Commands run from `packages/desktop` unless a step says the root. `$SCRATCH` is your scratchpad.

**Step 0. The files are yours.**
Run `git status` and read the session board. If a file this plan names shows a change you didn't make, or a note names it, stop.

**Step 1. The probe, and the numbers before (on the Mac).**
This cloud cannot measure the user's app. No frame probe exists in the repository (the only mentions are plans), so this step adds one beside the other probes.

File: new `audit/day-steps.spec.ts`, built like `audit/long-lists.spec.ts`. Its header comment gives its command:
```
env -u ELECTRON_RUN_AS_NODE AUDIT_INDEX_MINUTES=0 AUDIT_SPEC=day-steps.spec.ts \
  AUDIT_APP=<build> AUDIT_WORKSPACE=~/.aleph-budgets/small AUDIT_LABEL=steps-<before|after> pnpm efficiency
```
- Open with `openSession(label, sourceFolder(), { measure: false })`.
- Set the paged Calendar with `window.aleph.setWorkspaceSettings({ calendar: { continuous: false } })`, then reload, as `e2e/calendar-days.ts`' `continuous` does the other way.
- Open the catalogue's day (`findTargets`' `day`, opened as `gestures.spec.ts`' step "a day" opens it).
- Install a recorder with `page.evaluate`:
  - wrap `document.startViewTransition` to count its calls;
  - stamp each `pointerdown` with `performance.now()`, in the capture phase;
  - on every animation frame, record the time, `.app-main .section-title`'s text, whether `html` has `view-fading`, the count of `.app-main .outline-item-row[data-placement-id]`, and `document.activeElement`'s text.
- Run each case 10 times, alternating Previous and Next so the runs stay near the day. Each run goes in `s.measure(...)`, which gives its IPC calls and the main process's longest hold.
  - **A**: one press, onto a made day.
  - **B**: one press, onto a day never made (more than a week ahead of the latest day).
  - **C**: three presses 80 ms apart.
  - **D**: three presses 40 ms apart.
  - **E**: case C through days never made.
  - Press with `page.mouse.click` at the button's centre.
- For each run, write:
  - from each press to the first frame whose title reads its day;
  - from the last press to the first frame with that title and no `view-fading`;
  - the longest frame gap between the first press and that frame;
  - the count of frames over 33 ms;
  - the count of fades;
  - the day it landed on against the day expected;
  - the title against the rows in each frame;
  - the focused element after the landing;
  - each `get_or_create_date` call's time and the main process's longest hold.
- The results go to `audit/results/<label>-day-steps.json` (ignored by git) and a summary to the console. Report medians and the worst of the 10.

**The numbers that count** (the "after" run):
- A step on a made day lands within 33 ms of its press at the median, and within 100 ms at the worst.
- No frame gap over 50 ms from a press to its landing.
- One fade or none in a chain.
- Every run lands on the day expected.
- The title matches the rows in every frame.

Build HEAD into the scratchpad (`docs/testing.md`, The user's Aleph) and run it with `AUDIT_LABEL=steps-before` on `small`, then on `grown`. About 5 minutes each, estimated. Put the table in the commit message.

If case E shows a `get_or_create_date` call over 100 ms behind a save, file "a day's page shows a day never made without making it" after the push, with those numbers.

If the executor runs in the cloud, write the probe here, post a hand-off on the board for the Mac to run it on a build of e251266, and go on: the "before" numbers come from that build whenever they are taken. The commit waits for both runs.

**Step 2. The e2e spec, written before the change.**
File: new `e2e/day-page-steps.spec.ts`, with `await awayFromMidnight()` at its top. It imports `dated`, `dayName`, `datetree` from `./calendar-days.js`, `launchWith`, `gotoSection`, `tapInvokes` and `invokedCalls` from `./workspace.js`, and `drawer` from `../test-support/org-headings.js`. Invent the rows' text.

Fixture `STEPS`: Home with one row, and the Calendar (`datetree`) holding today with "a row today", and one row on each of the four days before ("a row one day back" … "four days back").

Helpers in the spec:
- `nav(page, label)`: `page.locator('.calendar-nav .calendar-nav-btn', { hasText: label })`.
- `pressAt(page, label)`: `page.mouse.click` at its `boundingBox()` centre.
- `title(page)`: `.app-main .section-title`'s text. A day's title reads like `dayName` ("Friday, 16 October"); assert `toContain(dayName(n))`.
- `countFades(page)`: wrap `document.startViewTransition` so it counts its calls in `window`, then read the count.
- `recordFrames(page, ms)`: on every frame, the time, the title, `view-fading` on `html`, and the row count; and each `pointerdown`'s time, stamped in the capture phase. Shape it after `e2e/view-fade.spec.ts`' `record`.

The tests are listed in section 6. Build HEAD's app into the scratchpad and run the spec:
```
env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph \
  node_modules/.bin/playwright test e2e/day-page-steps.spec.ts --workers=1
```
Check: tests 1, 2 and 3 fail at HEAD. Test 4 passes. Keep the failure lines for the commit message.

**Step 3. `crossFade` takes a step.**
File: `src/contexts/NavigationContext.tsx`.

- The type (`:88`) becomes `crossFade: (update: () => void | Promise<void>, opts?: { step?: boolean }) => void`. Its doc comment adds that a step fades with no wait, and lands at once while a fade runs or within `slow` of the last step's landing (decision 4).
- Add `const waiting = useRef<Array<{ update: () => void | Promise<void>; done: boolean }>>([])` and `const lastStep = useRef(-Infinity)`.
- In `crossFade`, after the early return for no fade:
  - `const step = opts?.step === true`.
  - When `step && (fading.current !== null || performance.now() - lastStep.current < MOTION.flow * 1000)`:
    - take the list's entries not done, in order, mark each done, and `flushSync` each update;
    - empty the list;
    - `fading.current?.skipTransition()`, set `fading.current = null`, remove `view-fading` from the root;
    - `flushSync(update)`, set `lastStep.current = performance.now()`, and return.
  - Otherwise, as today, with an entry `{ update, done: false }` pushed onto `waiting` before `startViewTransition`. Its callback:
    - returns at once if the entry is done;
    - marks it done and removes it from the list;
    - for a step, runs `flushSync(update)`, sets `lastStep.current = performance.now()`, and returns, never arming the gate;
    - otherwise runs the gated path as now.
- The comment above `crossFade` (`:379-391`) gains two sentences: the priority rule, and that a day's step fades with no gate and is cut by the next one.
- `MOTION` comes from `../lib/motion.js`; the root is `document.documentElement`.
- Before writing, run `pnpm find-similar fade chain skip transition` from the root.

Check: `pnpm exec tsc --noEmit` passes, and `pnpm test:guarded src/contexts/NavigationContext.test.tsx` passes with section 6's new tests.

**Step 4. `navigateToDate` passes the step on.**
File: `src/hooks/useHoistNavigation.ts:243-256`.

- Its signature becomes `(path: CalendarPath, opts?: { step?: boolean }) => void`, with `CalendarPath` from `@aleph/shared`.
- It calls `crossFade(update, opts?.step === true ? { step: true } : undefined)`. The update is unchanged.
- Its comment says a step's page is read ahead by the caller and fades with no wait.

**Step 5. The aim, in `useCalendarDayNav`.**
File: `src/hooks/useCalendarDayNav.ts`.

- `OnNavigateToDate` becomes `(path: CalendarPath, opts?: { step?: boolean }) => void`.
- Add `const prefetchPage = usePrefetchPage()`, and the refs `aim` (`{ iso: string; seq: number } | null`), `seq` (number) and `inFlight` (number).
- Add one private `go(iso: string, step: boolean, resolve: () => Promise<CalendarPath>)`:
  - `const mine = ++seq.current`, `aim.current = { iso, seq: mine }`, `inFlight.current++`;
  - in a `try`: `const path = await resolve()`; when `step`, `await prefetchPage(path.dayId)`; when `seq.current !== mine`, return; then `onNavigateToDate(path, step ? { step: true } : undefined)`;
  - in a `catch`: when `seq.current === mine`, clear the aim; `console.error('[calendar] a day could not be opened', e)`;
  - in a `finally`: `inFlight.current--`.
- `step(offset: number)`, returned in place of `navigateByOffset`:
  - `from` = `aim.current?.iso ?? currentIso`; with none, return;
  - outside a past version: `const target = addDays(from, offset)`, then `go(target, true, () => localDataService.getOrCreateDate(...dateParts(target)))`;
  - in a past version: the nearest of `pastIsos` before or after `from`. With none, return. Otherwise `go(target, true, async () => pathOf(pastDays.get(target)))`, where `pathOf` gives `{ dayId: d.blockId, monthId: d.monthId, yearId: d.yearId }`.
- `navigateToToday` becomes `go(isoOf(new Date()), false, () => localDataService.getOrCreateToday())`.
- `navigateToDate(y, m, d)` becomes `go(isoOfParts(y, m, d), false, () => localDataService.getOrCreateDate(y, m, d))`.
- `goToPastDay(iso)` (Today and a pick in a past version) goes through `go(iso, false, …)` too.
- An effect on `currentIso`: when there is an aim and (`currentIso === aim.current.iso` or `inFlight.current === 0`), clear it.
- `addDays`, `dateParts`, `isoOf` and `isoOfParts` come from `../lib/day-stream.js`.
- Rewrite the hook's doc comment: the buttons count from the aim, and an answer a later press overtook doesn't land.
- Before writing, run `pnpm find-similar pending day aim step` from the root. `DayStream`'s `aimRef` is time-based and lives in the list, so it is not shared.

**Step 6. The buttons.**
File: `src/components/outliner/CalendarTitle.tsx`.

- The `onNavigateToDate` prop takes the new type.
- Previous day: `onClick={() => { void step(-1) }}`. Next day: `step(1)`. Both branches for `inPast` move into `step`.
- Today and the picker call as now. `goToPastDay` keeps its use there.
- Nothing else changes: no class, no style.

Check: `pnpm exec tsc --noEmit` passes. `Outliner.tsx:119` passes `navigateToDate` unchanged.

**Step 7. Unit tests.**
Files: `src/hooks/useCalendarDayNav.test.tsx` and `src/contexts/NavigationContext.test.tsx`, section 6's lists.

Check: `pnpm test:guarded src/hooks/useCalendarDayNav.test.tsx src/contexts/NavigationContext.test.tsx` passes.

**Step 8. Build and run the specs.**
Build into the scratchpad, then run with `--workers=1`:
- `e2e/day-page-steps.spec.ts`;
- `e2e/view-fade.spec.ts`;
- `e2e/history-view.spec.ts`;
- `e2e/section-shortcuts.spec.ts`;
- `e2e/calendar-reach.spec.ts`;
- `e2e/continuous-calendar.spec.ts`;
- `e2e/document-view.spec.ts`;
- `e2e/page-layouts.spec.ts`;
- `e2e/map.spec.ts`.

About a minute for the build, and 3 to 4 minutes for the specs. Then run the probe again on the Mac with `AUDIT_LABEL=steps-after`, on both workspaces.

**Step 9. Docs.**
- `docs/design-system.md`:
  - Motion rule 2: after "A switch of view cross-fades the main column into a view that has loaded (D45).", add the priority rule's three sentences, and "(`e2e/day-page-steps.spec.ts`, #1502)".
  - D45's row: a **Revised 2026-12-…** (#1502) note. A day's step fades with no gate, its page read ahead. A step within the fade, or within `slow` of the last one, cuts it and lands at once, so a chain shows one fade at most. Today and a pick keep the gate. Give the probe's before and after numbers.
- `docs/spec.md`, "Moving about" (about line 1847): "Previous day and Next day land the day at once and count from the day the last press asked for. A press while the page fades ends the fade."
- `docs/test-audit.md`: a row for `e2e/day-page-steps.spec.ts`. The two unit files' rows get their new counts, after `pnpm test:inventory` from the root.
- `docs/efficiency-audit.md`: if the "after" run changes a step's IPC calls, note it in one line under the gesture's nearest entry. The expected change is the prefetch's reads before the flip in place of the hooks' after it.
- `docs/engine.md`: nothing. Navigation has no area there, and this changes no store.

**Step 10. The gates and the commit.**
- From the root: `node scripts/quality/hooks/lint-files.mjs` on every changed file. Prettier `--check` on the new and changed files. `pnpm exec jscpd --baseline .jscpd-baseline.json --fail-on-new-clones`. `pnpm check:ratchet --skip-rises`. Each exits 0.
- `pnpm typecheck` in `packages/desktop` exits 0.
- The commit message gives the e2e failures at HEAD and the probe's before and after table. It ends with `Closes macedotavares/aleph-backlog#1502`.

## 6. Verification

**Unit tests, `src/hooks/useCalendarDayNav.test.tsx`.**
Make the file's `useHistoryInView` mock read a hoisted flag, so one file runs both cases, and mock `./usePrefetchPage.js` with a resolved `vi.fn()`. `getOrCreateDate` and `getOrCreateToday` answer with deferred promises the test settles. The shown day is 2026-03-14 unless a test says otherwise.
1. Three `step(-1)` calls before any answer ask for 03-13, 03-12 and 03-11.
2. Answered in order, only 03-11's path is navigated to, once, with `{ step: true }`.
3. Answered 03-11 first, then 03-13 and 03-12: still only 03-11.
4. After a rerender with the shown day 03-11, `step(-1)` asks for 03-10.
5. With nothing in flight, a rerender to 2026-05-01 (Back), then `step(1)`, asks for 05-02.
6. `step(-1)`, then `navigateToToday()`; both answer: only today's path lands, with no `step` option.
7. A failed answer logs `[calendar]` with the error, and the next `step(-1)` counts from the shown day.
8. In a past version holding 03-14, 03-10 and 03-01, two `step(-1)` calls land 03-01, and only 03-01 is navigated to.
9. Kept: "a read that fails is logged, and no day is offered".

**Unit tests, `src/contexts/NavigationContext.test.tsx`**, a new `describe('crossFade')`.
Use the file's `mount()`, with `document.startViewTransition` stubbed in `beforeEach` and removed in `afterEach`. The stub records each call, returns `{ finished, skipTransition: vi.fn() }`, and runs the callback when the test says so (a fake frame). Mock `./RevealGate.js` with `importOriginal`, so `createViewGate`'s `arm` is a spy.
1. A step with no fade running starts one transition. When its callback runs, the update has run and `arm` has not been called.
2. A plain `crossFade` still calls `arm` (today's path).
3. A step while a fade runs calls the fade's `skipTransition`, runs the update at once, starts no transition, and leaves no `view-fading` on `html`.
4. A step whose callback has not run, then a second step: the updates run in the order 1, 2. When the first callback runs later, it runs nothing.
5. A step 100 ms after a step's landing, with no fade running, lands at once with no transition. At 300 ms it starts one. Stub `performance.now`.
6. Two plain `crossFade` calls in a row (two Backs): the second skips the first, and both updates run, in order.

**E2E, `e2e/day-page-steps.spec.ts`** (STEPS). Each test launches with `launchWith`, opens the Calendar with `gotoSection(page, 'Calendar')`, waits for "a row today", and closes in `finally`.
1. **"Three quick presses of Previous day land three days back, with one fade at most."**
   - Install `countFades` and `recordFrames(page, 1500)`.
   - `pressAt` Previous day three times, 60 ms apart.
   - The title polls to `dayName(-3)`, and "a row three days back" is visible.
   - At most one fade.
   - From the third press's stamp, the first frame with `dayName(-3)` and no `view-fading` comes within 200 ms.
   - Fails at HEAD on the count and the time.
2. **"Presses count from the day the last one asked for, while the main process is slow to answer."**
   - `tapInvokes(ws.app, 'steps', { record: ['get_or_create_date'], delay: { channels: ['get_or_create_date'], ms: 150 } })`.
   - `pressAt` Previous day three times, 40 ms apart.
   - The title polls to `dayName(-3)`. No recorded frame's title held `dayName(-1)` or `dayName(-2)`.
   - The calls asked for −1, −2 and −3, in that order.
   - Fails at HEAD: it lands on `dayName(-1)`.
3. **"Today after a step still waiting stays on today."**
   - Press Previous day twice with no delay, and wait for `dayName(-2)`.
   - Tap the delay as in test 2. `pressAt` Previous day, then Today 40 ms later.
   - The title polls to today's. After 500 ms more it still reads today's.
   - Fails at HEAD: the late answer lands on `dayName(-3)`.
4. **"A single press still fades, and the day arrives whole."**
   - Install `countFades` and `recordFrames(page, 700)`, then `pressAt` Previous day once.
   - One fade. Every frame has a title and at least one row.
   - The last frame reads `dayName(-1)` with no `view-fading`.
   - The focused element is the Previous day button.
   - Passes at HEAD, and must keep passing.

**Existing tests that guard the shared code, all to pass unchanged:**
- `src/contexts/NavigationContext.test.tsx`: tabs, kept views, the path rules.
- `src/hooks/useCalendarDayNav.test.tsx`.
- `src/hooks/useCalendarDays.test.tsx` and `src/lib/day-stream.test.ts`: the helpers the aim uses.
- `e2e/view-fade.spec.ts`: D45. "the Calendar's next day fades in whole" is the single step's fade; "section switches, Back and Forward" holds the plain path.
- `e2e/history-view.spec.ts`: a past version's Previous day passes over a day it lacks.
- `e2e/section-shortcuts.spec.ts`: Cmd+1 returns to the day a step left.
- `e2e/calendar-reach.spec.ts` and `e2e/continuous-calendar.spec.ts`: the continuous calendar's picks still fade, and its steps never do.
- `e2e/document-view.spec.ts` and `e2e/page-layouts.spec.ts`: `ViewPanel`'s async `crossFade`.
- `e2e/map.spec.ts` and `e2e/workspace.ts`' `sectionShows`: every spec waits for `view-fading` to go, so a class left behind would hang them.

**Commands for the whole item** (`docs/testing.md`, The routine):
- `pnpm test:guarded src/hooks/useCalendarDayNav.test.tsx src/contexts/NavigationContext.test.tsx src/hooks/useCalendarDays.test.tsx src/lib/day-stream.test.ts`: all pass, in seconds.
- `pnpm typecheck`: exit 0.
- The scratch build and step 8's nine specs: all pass, about five minutes with the build.
- The probe, before and after, on both workspaces (the Mac): about 20 minutes, estimated.
- Not run: the full unit suite (once a stage, after asking), the full e2e suite and the budgets (before a release).

## 7. Risks and stop conditions

**What else shares the code, and what holds it**

- **`crossFade` runs every view switch**: sections, Back, Forward, tabs, View…'s layout, the continuous calendar's picks. Only the `step` option takes the new path. The plain path changes in one way, the `waiting` list, and that only stops a callback from running an update twice. Unit test 6, `view-fade.spec.ts` and the specs in step 8 hold it.
- **`view-fading` left on `html`** would keep `.app-main` named and hang every spec's `sectionShows`. Unit test 3 and e2e test 1 hold that it goes.
- **A skipped transition's callback, run late**, could put an older day back over the newer one. Decision 5 and unit test 4 hold it.
- **`navigateToDate`** has one caller, `CalendarTitle` through `Outliner.tsx:119`.
- **`usePrefetchPage`** gets a new caller, with no change. A past version's reads go through its `historyScope` check. `history-view.spec.ts` holds the past version's steps.
- **More reads before the flip.** Each step adds the prefetch's four reads before landing, where the page's hooks read after it. `useBlock` still reads its block once more. The probe's `s.measure` shows the counts. A rise beyond the prefetch's four reads is a finding to report.
- **Days made by a chain.** A step through days never made still makes each day it lands on, as today. #1350's rule drops them at the next open if they stay empty. An answer overtaken before landing may still have made its day.

**Stop and report**

- A file this plan names shows changes you didn't make, or the board names it.
- A test outside `day-page-steps.spec.ts` fails after the change. Read its row in `docs/test-audit.md`, and never loosen a test.
- The "after" probe misses a number in step 1's list. Report it with the frames. Don't tune the chain window or the fade's length: they are design decisions.
- The browser does not clear held painting when a transition is skipped mid-callback (a frame gap over 50 ms in the chained cases). Report it before working around it.
- `NavigationContext.tsx` would pass 1,000 lines (the file-size gate), or an ESLint frozen count rises for it or `useCalendarDayNav.ts`. A gate's number never rises here: the `ratchet:` commit is the gates session's.
- The change would reach `DayStream.tsx`, `DayControls.tsx`, `getOrCreateDate` or the view gate itself.
- Never package into `release/`. Stop a test's app by its pid.

## 8. Open questions

None that block the work. The design follows the user's report: transitions kept, navigation first, presses that chain. Two choices are the user's to change after trying it:

1. **The chain window is `slow`, 280 ms, from the last step's landing.** A press later than that gets its own fade. If the user wants a fade only on the first press after a pause of a second or more, the window becomes a setting of the plan, not a token.
2. **Back and Forward keep their fade and gate.** The same rule would chain them, but their pages aren't read ahead, so a chained Back could show a page before its rows. The session files it as a follow-up if the user wants it.

## Status

Planned 2026-12-14. Built the same day in the cloud: the e2e and unit tests pass on Linux, and the probe's before and after numbers are owed by the Mac (step 1), so the item stays open.

Where the build differs from what is written above:

- **A press during a fade is lost, so the plan's "the page under the fade takes clicks" (and `outliner.css`'s and `NavigationContext.tsx`'s comments) was wrong.** Measured on the Linux build: the column named `main-view` is left out of hit testing for the fade's whole length, whatever `pointer-events` it or the pictures carry. A day's buttons hand such a press to the button under it (`useFadeHandOver` in `useCalendarDayNav.ts`), and only one the layout itself took (an overlay's press is its own: the Settings window). Unit tests hold both. The Mac's probe says whether the column is dead there as well.
- `useCalendarDayNav.ts` holds two helpers beside the hook, `usePastDays` and `useFadeHandOver`, so the hook stays under the 100-line gate.
- E2e test 3 waits for each fade to end (`faded`) between its first two presses, since at HEAD a press in the frames after the title flips counts from the day before and is lost.
- `docs/quality/test-inventory.json` is not regenerated here: the cloud's clone is shallow and its dates would be wrong. The Mac runs `pnpm test:inventory`.
