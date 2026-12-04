# Splitting `Outliner.tsx` (CH3 step 4, backlog #78)

The third of CH3's large files, in the hotspot order of
[`../code-health-audit.md`](../code-health-audit.md) (The sizing):
[`Outliner.tsx`](../packages/desktop/src/components/Outliner.tsx), 2,082 lines,
178 commits, hotspot 110,182. Planned 2026-12-04 in a cloud session, read-only,
for the Mac to run: a split raises gate numbers, which needs the user's word
(a `ratchet:` commit) and a session started with `ALEPH_GATES_OVERRIDE`. The
pattern is the OutlineItem split, `3593bb25`: code moved as it is, by script
where it can be, one module per concern, then tidied.

Nothing a person sees changes: no state, no motion, no string, no gesture. So
no entry joins `audit/gestures.spec.ts` and the efficiency ledger is untouched.

## What the file holds

Five concerns in seven functions, each named by its lines on `3593bb25`:

| Lines | Function | What it does | Size |
|---|---|---|---|
| 118–128 | `standInTarget` | The node a one-link row stands for, for the hoist | 11 |
| 130–980 | `HoistTitle` | The hoisted page's title: its editor, its `#` menu, its keys, its menu, its chips, its note, its settings rows | 851, complexity 96 |
| 489–626 | its `handleKeyDown` | The title's keys: the tag menu, emphasis, code, Cmd+Enter, Alt+Enter, Enter, the arrows | 138, complexity 65 |
| 989–1028 | `TitleSettingsRows` | A definition's own rows under its page's title | 40 |
| 1061–1409 | `ResultLayout`, `OutlinerInnerBody` | The page's list: which rows (stored, a search's, a tag's slots, a definition's), the long list's window (EA10, VZ1), the + row and typing into an empty page | 335, complexity 61 |
| 1411–1714 | `useDayDate`, `MadeInLine`, `SectionTitle`, `PageViewLine`, `isoDate`, `CalendarTitle` | The page's other lines: the Calendar's title and its day buttons and picker, "Made in", a section's title, the view's chip | `CalendarTitle` 218, complexity 38 |
| 1719–2082 | `Outliner` | The hoist's state and its navigation (hoist, a crumb, a day, a jump, Cmd+., up a level, a move), and the page's layout | 364, complexity 45; its `hoist` 95, complexity 21 |

## The seams

One module per concern. A hook that reads or writes data and draws nothing goes
under `src/hooks/`, the folder rule §2 gives the bridge between components and
services; a component, or a hook that renders JSX, under
`components/outliner/`, beside `OutlinerShell` and `RowWindow`. The OutlineItem
split put its hooks under `components/`, so every service import became a
known `components-not-services` violation (251 to 268). Here the data hooks
leave `components/`, and the four known violations `Outliner.tsx` holds today
go, rather than multiply.

| # | New file | Moves | Lines, about |
|---|---|---|---|
| 1 | `hooks/useHoistNavigation.ts` | `standInTarget`; the hoist's state, its refs and the view sync (1723–1785); `hoist`, `navigateTo`, `navigateToDate`, `navigateAbsolute`, `hoistFocusedBlock`, `unhoistOneLevel`, `refreshHoistPath` (1787–1985). Takes `rootId`, the initial props, `stream` and `dayStreamRef`; returns the state and the seven callbacks | 290 |
| 2 | `hooks/useTitleTagMenu.ts` | The title's `#` menu: `tagQuery`, `tagWordStart`, `tagAnchorRef`, `selectedTagIndex`, `useSearchTags` (207–215), `closeTag` (326–329), and the menu's keys (491–513) as `menuKey(e): boolean` | 70 |
| 3 | `hooks/useTitleEditor.ts` | The title's text: the paint at load, the save on unmount, the save timer, `saveContent`, `settleLabels`, `useOutsideText`, `handleInput`, the composition listeners, the clear-formatting command, focus and blur (177–182, 244–461). Takes the ref, `blockId`, `isTagTitle`, the tag menu (2) and the task prefix ref | 230 |
| 4 | `hooks/useTitleKeys.ts` | `handleKeyDown` less the menu's keys, cut in three: format keys (emphasis, Cmd+E, Backspace beside code), the Enters (Cmd, Alt, plain), the arrows. Each returns whether it took the key | 120 |
| 5 | `hooks/useTitleRowMenu.ts` | What the title's menu acts on: `useRowUnder`, the rows clipboard, the menu's and the tag input's state, `handleContextMenu`, `handleDelete` (the one `getChildren` read), the checkbox (`useTaskActions`, `useListTasks`) (635–710) | 90 |
| 6 | `outliner/HoistTitle.tsx` | `HoistTitle` itself: the hooks above in order, `applyTagAndAdd` and `createTagFromQuery` (464–487), and the JSX (712–979) | 380 |
| 7 | `outliner/TitleSettingsRows.tsx` | `TitleSettingsRows` as it is | 50 |
| 8 | `hooks/usePageRows.ts` | Which rows the page lists (1071–1119, 1167–1179): stored, a search's results, a tag's slots, a definition's own rows left out, `drawnElsewhere`, `partial`, `tagContext`, `inheritedFields` | 80 |
| 9 | `hooks/usePageAdd.ts` | `lastPosition`, `handleAppendChild`, `handleAttachFiles`, `typeFirstChild`, and the `aleph:start-row` offer (1122–1164, 1192–1208): the two `createBlock` calls | 70 |
| 10 | `hooks/useHeldWindow.ts` | The long list's window (1211–1299): `entries`, `windowed`, `entryFacts`, `fillAll`, the two `useRowList` calls, the window's keys and lookups, `onShown`, the wanted row's read with `WANTED_AGAIN_MS` | 100 |
| 11 | `outliner/OutlinerInner.tsx` | `ResultLayout`, `OutlinerInnerBody` (the hooks above, `renderRow`, `renderHeld`, `renderEntry`, the JSX) and the `memo` | 170 |
| 12 | `hooks/useCalendarDayNav.ts` | A day's buttons and picker: `navigateByOffset`, `navigateToToday`, `navigateToDate`, a past version's days and `goToPastDay` (1506–1553) | 60 |
| 13 | `outliner/CalendarTitle.tsx` | `useDayDate`, `CalendarTitle` (its title text, the picker's anchor, its menu, the JSX) | 170 |
| 14 | `hooks/useMadeIn.ts`, `outliner/PageLines.tsx` | `MadeInLine`'s read (`getMadeIn`, the only `lib/ipc` import) as a hook; `MadeInLine`, `SectionTitle` and `PageViewLine` as components | 15, 60 |
| 15 | `outliner/types.ts` | `OnHoist`, the `(id, ancestors, fullPath?)` callback most of these take, written out three times today | 5 |

`Outliner.tsx` keeps `Outliner`: `useHoistNavigation`, the calendar's depth and
the day stream's flags, the collapse key, and the page's JSX. About 130 lines.

**No module imports `Outliner.tsx`.** The file has no import cycle today
(`.dependency-cruiser-known-violations.json` holds none through it); a module
that took a type or `standInTarget` from it would make one. Shared types go in
`outliner/types.ts`.

**Three fixes ride along, each named in the commit**, since each is a line the
move touches anyway and none changes what the app does:

- **The format step, written once.** Emphasis (516–536), inline code (539–559)
  and clear formatting (399–425) each settle the typing before, run the
  change, ring on a refusal, cancel the timer, serialize, record and save: the
  file's three jscpd clones (410–418 with 526–534 and 549–557; 527–539 with
  550–562). One `formatStep(change)` in `useTitleEditor` replaces them, and
  the clones go.
- **`isoDate` is `isoOf`.** `isoDate` (1493) is `lib/day-stream.ts`'s `isoOf`
  with the year unpadded (`pnpm find-similar isoDate`); `CalendarTitle`
  imports `isoOf`.
- **The `bump` pair.** `hoist`'s list misses `bump` (1882) and `navigateTo`'s
  names it without using it (1907), the file's two `exhaustive-deps` findings.
  `bump` is stable, so listing it in one and dropping it from the other
  changes nothing at run time.

## Order, one commit each

Each step leaves the app working, `tsc`, lint and the specs below green, and is
a commit of its own (`ratchet:` where a number rises), so a bisect lands on one
seam:

1. The specs the gaps below name, on `main` as it is (they must pass before
   anything moves).
2. `useHoistNavigation` and `outliner/types.ts` (seams 1, 15).
3. The page's lines and the Calendar's title (12, 13, 14).
4. The page's list (8, 9, 10, 11).
5. The title (2 to 7), with the format step.

## What holds each seam

`Outliner.tsx` has no unit test: no test file imports it
(`docs/quality/test-inventory.json`), and the one that names its classes,
`building-blocks.test.ts`, reads the stylesheets. The specs hold it, run on a
scratch build ([`../testing.md`](../testing.md)); the Mac runs the ones Linux
can't check (keys shown, Option keys, pixels).

| Seam | Specs (tests) |
|---|---|
| Hoist and navigation (1) | `hoist-return` (4), `bullet-click` (4), `library-out-of-paths` (7), `crumb-fold` (1), `page-lands-whole` (2), `view-fade` (7), `clone-of-clone`, `typing-survives-switch` (2), `history-view` (4), `continuous-calendar` (16, Cmd+. in the day stream) |
| The title's text and `#` menu (2, 3) | `title-row` (14), `trigger-menus` (the title's `#`), `tag-names` (5), `other-names` (5), `live-reload` (a write elsewhere reaching the title), `undo-gestures` (58; the title's typing steps), `spellcheck` |
| The title's keys (4) | `title-enter` (1), `title-row`, `block-notes` (13; Alt+Enter), `drawn-caret`, `task-blocks` (11; Cmd+Enter), `long-page-enter-typing` |
| The title's menu (5, 6) | `title-row` (Move to…, Delete), `home-and-library` (15), `library-home`, `tag-deletion`, `tags-and-properties` (Duplicate), `tag-menu`, `clipping-row` (9), `image-node` (7), `views` (20) |
| Settings rows (7) | `field-own-rows` (7), `values-nodes`, `properties-anchor`, `tag-page` (8) |
| The page's list (8 to 11) | `long-lists` (7), `windowed-outline` (8), `view-filter` (3), `home-and-library` (the orphans), `search-page-motion` (2), `tag-page`, `field-own-rows`, `readier-input` and `add-row-typing` (a key with nothing focused) |
| Calendar and page lines (12 to 14) | `continuous-calendar`, `section-shortcuts` (2), `day-bars` (1), `history-view` (a past version's days), `button-ink`, `disabled-hover`, `where-made` (4), `views` |

## Gaps to fill first

Step 1 adds these, each passing on `main` before the split:

- **The title's format keys.** No spec presses Cmd+B, Cmd+I or Cmd+E in a
  title, and only `selection-toolbar.spec.ts` runs Clear formatting, on a row.
  The format step folds those three paths into one, so a case first: in a
  hoisted title, Cmd+B wraps the selection and is an undo step of its own after
  the typing; Cmd+E makes code; Clear formatting from the toolbar takes both
  off; on a tag's page each rings and leaves the name as it was.
- **A paste into the title.** A multi-line paste joins its lines with spaces and
  drops the leading spaces (`pasteLines`, 797–810); no spec pastes into a
  title. One case.
- **A long list's wanted row.** The read around a row no window holds, asked
  again after `WANTED_AGAIN_MS` while the list is still moving (1281–1299),
  runs in `long-lists`' moves; check that one case lands a focus on a row
  outside the window after a move, and add it if none does.

The composition listeners (380–394) run under an input method, which neither
machine's specs drive; they move verbatim and keep their lines.

## The numbers the split moves

Measured on `3593bb25` with ESLint over the two files and an empty suppressions
file; the figures after are estimates, and the commit gives the measured ones
(`pnpm lint`, `pnpm depcruise`, `pnpm jscpd` before and after).

| Gate | Today | After, about | Why |
|---|---|---|---|
| `max-lines-per-function` | 5 | 5 to 6 | `HoistTitle`'s JSX (about 270 lines), `useHoistNavigation`, `useTitleEditor`, `OutlinerInner` and `CalendarTitle` stay over 100; `handleKeyDown` cut in three falls under |
| `complexity` | 6 | 5 to 8 | `HoistTitle`'s 96 spreads across the hooks; its JSX and `hoist` stay over 20 |
| `sonarjs/cognitive-complexity` | 6 | 5 to 7 | as above; `handleKeyDown`'s 69 goes to three handlers |
| `react-hooks/exhaustive-deps` | 2 | 0, after listing | the `bump` pair fixed; a ref or a setter passed into a hook is not known stable to the rule and is listed, as `3593bb25` did for its +16 |
| `max-lines` | 1 | 0 | no file over 1,000 lines |
| Other rules (`no-misused-promises` 13, `no-confusing-void-expression` 23, `aleph/catch-explains` 7, and the rest) | as frozen | the same totals | they move with their lines; a new file may hold them, a file that stood may not gain a rule it lacked |
| dependency-cruiser known violations | 4 for this file | 0 | its imports of `services/local-data-service`, `services/history`, `services/tag-names` and `lib/ipc` move to hooks under `src/hooks/` |
| jscpd clones | 3 | 0 | the format step |
| `file-size-ceilings.json` | `Outliner.tsx`: 2,082 | the entry goes | |

So the split raises at most `max-lines-per-function` by one and `complexity`
or cognitive complexity by two, and lowers the rest. If the measured numbers
rise further, the commit says which function and why. Whatever rises, the
moved violations rewrite `eslint-suppressions.json` and the fallen ones
`.dependency-cruiser-known-violations.json` and `.jscpd-baseline.json`, all
protected files: the session needs `ALEPH_GATES_OVERRIDE`, and a commit that
raises any number starts with `ratchet:` on the user's word.

## Checks before the commit that ends it

`tsc` for the renderer, `pnpm lint` (then `pnpm lint:prune` and the new files'
suppressions), `pnpm depcruise`, `pnpm jscpd`, `pnpm knip` (a moved export
nothing imports), `pnpm check:ratchet`; the unit tests that name the outliner's
pieces (`pnpm test:guarded src/components/outliner src/hooks`); the specs in the
table above on a scratch build, then the whole e2e suite once at the end, as
`3593bb25` ran its 103; the user's Aleph rebuilt and relaunched.

## Routing

A split is the cleanup's executor tier (`code-health.md`, Routing:
opus/medium executors), one sub-agent a step, the briefing session holding the
board's `working` note and the gates override.
