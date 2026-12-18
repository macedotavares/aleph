# Runs in the cloud

What Claude Code sessions in the cloud ran, newest first, so the Mac's session
can join their results to its own (`docs/testing.md`, In the cloud). A run
holds for its commit: after a merge or a change, run it again. Times here are
the cloud's and say nothing of the Mac's; counts and pass or fail carry over.
Since 2026-12-02 a run changes the backlog itself, the issues of
`macedotavares/aleph-backlog` (`docs/backlog.md`), and names what it changed,
leaving nothing of the backlog for the Mac. Entries before that date stay as
they were.

This file holds the current month's runs. At a month's first run, the session
moves the month before to `docs/archive/cloud-runs/<month>.md` (since
2026-12-13, `docs/plans/lighter-process.md`, item 9): November 2026 is
[`archive/cloud-runs/2026-11.md`](./archive/cloud-runs/2026-11.md).

Each run: the date, the branch and commit, the machine, what ran, how long it
took, and every failure sorted three ways:

- **Any machine.** It fails on the Mac too: the test or the code is wrong.
  These are the run's findings.
- **The cloud's.** It fails for a reason only the container has (a timing on
  a slower machine, root, no model, Linux's key names or drawing). Nothing to
  change; the Mac's run covers it.
- **To check on the Mac.** Linux behaves otherwise and the cause isn't known.
  Run the spec on the Mac before changing anything for it.

## 2026-12-17, a card's picture on the card, drawn small (#1649, part 4b of the icons and covers)

Branch `claude/trusting-bell-j2qh2p`, from dedcf439 to the commit that
carries this row (366989c8 and the docs after it). The machine: the cloud's
container, Linux, 4 cores, software drawing under `xvfb`, Node 24 first on
the `PATH`; e2e against a build in the scratchpad.

- Unit: `card-thumbs` (5: a small picture and an SVG served as they are, a
  copy wanted then served, a changed picture wanting a new one, nothing
  outside `assets/`, only a WebP kept, the trim), `card-pictures`, `views`,
  `render-links`; `@aleph/shared`'s `view.test.ts` (None writes no `fit`).
  All pass.
- E2E: `card-pictures.spec.ts` (3, new), `page-layouts.spec.ts` (6) and
  `page-covers.spec.ts` (3): 12 passed, 1.6 minutes.
- The probe, `audit/card-pictures.spec.ts` (300 cards, each a 12-megapixel
  photo): with plain images the second scroll held 147 long tasks, frames up
  to 117 to 167 ms, and memory peaked at 1.8 GB; with the copies, no long
  task and no frame over 33 ms in either scroll, a peak of 1.3 GB, and the
  window's 796 MB at rest falling to 243 MB at a pressure signal. The
  numbers: `docs/efficiency-audit.md`, A card's picture.
- **To check on the Mac.** The probe's frames and the copies' first
  drawing time (3.2 s for the first screen, about 45 s for 300 here), on
  the GPU's drawing and with `PROBE_PHOTOS` naming real photos.
- Backlog: #1649 named by the commit's `Closes` line and its `Status:`
  posted, closed by the session that merges the branch; `in-progress` off
  #12, #94 and #1649; the working note #1651 closed and a hand-off note
  filed for the Mac (part 5, the phone, and the branch's merge).

## 2026-12-17, a card's picture in the file and the index (#1649, part 4a of the icons and covers)

Branch `claude/trusting-bell-j2qh2p`, from 751ee355 to the commit that
carries this row. The machine: the cloud's container, Linux, Node 24 first on
the `PATH`. No e2e: 4a draws nothing yet.

- Unit: `card-pictures` (9, its statements flat from 50 cards to 500),
  `views`, `kept-index` (a card's picture from a field in the trash, and
  one deleted for good), `document`, `devices`, `org-writer`,
  `saved-files-load`, `change-sets`, `row-facts`, `walk-paths`,
  `list-window`, `list-kept`, `load-version` (42), `restore`,
  `reload-files`, `snapshot`, `statement-scans`, `registry-arguments`,
  `activity-channels` and `trash-view`; `packages/org`'s `drawer-keys` and
  `drawer-key-names`; `@aleph/shared`'s `view.test.ts`: all pass.
- Found on the way: the first build kept the picture's field inside its
  words (`field <id> fit`), and a field deleted for good left the kept index
  holding a picture the files didn't (the shared walk's seed of the saved
  files); the field's id now has a column of its own, cleared as a sort's
  is.

## 2026-12-17, a cover's Reposition (#94, part 3b of the icons and covers)

Branch `claude/trusting-bell-j2qh2p`, from 325becb3 to the commit that
carries this row. The machine: the cloud's container, Linux, Node 24 first on
the `PATH`, the Linux build in the scratchpad under xvfb.

- `e2e/page-covers.spec.ts`: 3 of 3 pass. The new test covers Reposition. Dragged up,
  the picture follows the pointer to the place its crop works out; Esc and
  Cancel put it back at once; the arrow keys move it, Shift by ten, and Enter
  saves. Save position after a drag keeps the place out of the drawer and in
  `.aleph/cover-positions.json` a second later, a press outside cancels, and
  a relaunch shows the place saved. `e2e/page-icons.spec.ts`: 2 of 2 pass.
  The build these ran on held temporary logs in `workspace-files.ts`'s
  writer, since taken out; the code otherwise as committed.
- Unit: `node-looks`, `workspace-files`, `kept-index`, `walk-paths`,
  `reader-columns`, `writer-role` (a cover's place set alone reaches the
  other computer and the file, beside the width's case), `trash-view`,
  `take-away`, `asset-links`, `lib/cover-position`, `document`, `devices`,
  `open-workspace` and `statement-scans`: all pass.
- Found on the way, **any machine**: one more step in `layoutOps` (a cover's
  place) reshuffles `document.test.ts`'s walk, and seed 1 then fails at step
  329. A field value pointing at a formula row loses its label
  `=IF(x="203";1;0)` between a save and a load. That's not this change's
  (caution #1652, with the step that reproduces it). The step was taken back
  out, and the cover's place is held by `writer-role.test.ts` instead.
- The spec's first ids (`cv000000-…`) were no UUIDs, and the `.aleph/` copies
  leave out any id that isn't one: the place reached the index and never
  its file. The spec now uses hex ids.

## 2026-12-16, a page's cover (#94, part 3a of the icons and covers)

Branch `claude/trusting-bell-j2qh2p`, on main at 902f9109, to the commit that
carries this row. The machine: the cloud's container, Linux, Node 24 first on
the `PATH`, the Linux build in the scratchpad under xvfb.

- `e2e/page-covers.spec.ts`: 2 of 2 pass. With no cover, the page's place
  for one takes no room, its top at the bar's edge. A cover from Add cover's chooser (stubbed) opens
  flush against the title bar's bottom edge, the bar clear above it, its
  picture decoded, from the sidebar's edge to the main column's right
  edge, 30% of the window's height, the page's path under it and directly
  above the title, and is in the drawer; the path is back where it was
  once it goes; Change cover and Remove under the pointer; undo and redo, one
  step each; a page under it has none. An image dropped on the title sets
  it, one on the band replaces it, a text file is refused with its toast,
  and the palette's "Remove cover" and "Add cover…" act on the page.
- `e2e/page-icons.spec.ts`: 2 of 2 pass again, with Add icon now in the
  title's group beside Add cover.
- Unit: `walk-paths` (the shared walk now sets, changes and clears a
  cover), `services/node-looks.test.ts`, History's `history-store` and
  `touched`, `row-facts` (61), and the 64 files that import the shared
  walk (`test-support/writer-workspace.ts`): 57 pass; `row-facts` failed
  for the icon's scenario and the cover's, since part 2 (a listing's row
  carries no look, which the test now leaves out as it does a view), and
  `search-kept`, `tag-lineage-kept` and `outline-edit` time out at 5 s
  in this container, as they do on the last commit without this change.
- Found on the way: the cover and the page's View card both keyed on the
  page's id among one list of siblings, which left stale covers behind
  that the window's check caught (`lib/shown-check.ts`); the cover's key is
  its own.

## 2026-12-16, a node's icon (#12, part 2 of the icons and covers)

Branch `claude/trusting-bell-j2qh2p`, on main at 902f9109, to the commit that
carries this row. The machine: the cloud's container, Linux, Node 24 first on
the `PATH`, the Linux build in the scratchpad under xvfb.

- `e2e/page-icons.spec.ts`: 2 of 2 pass. An icon picked from Add icon shows
  before the title (not in its text, the caret at its start), in the page's
  crumb below it, its row, a link to it, its pin and Recent, ⌘F's result and
  a window tab; Remove takes it away everywhere; undo and redo, one step
  each. Icon… in a row's menu and the palette's "Add icon…" open the panel;
  an image node, a tag and a day offer none.
- Unit: `lib/link-icons.test.ts` (4), `services/node-looks.test.ts`,
  `BlockContextMenu`, History's `recorded-data-service` and `history-store`,
  `land-changes`, `activity-channels`, the IPC registry's four,
  `change-sets` and `change-sets-made-at`, and `walk-paths`, which asked for
  `set_node_icon` in the shared walk: the walk now sets, changes and clears
  an icon, and `org-writer`, `saved-files-load`, `change-sets`,
  `devices-cases` and `document` pass with it (452). `@aleph/shared`'s
  `node-look.test.ts` (8). The renderer's and main's typecheck.
- Seen on Linux in screen captures: the icon before the title on its first
  line, a 32 px ghost button as View is, and before the name in a row, a
  link, the pin and Recent.
- The commit's gates: the title's icon is a ghost `Button`, pressed while
  its panel is open (no new `<button>` role); `lib/ipc.ts` and
  `services/local-data-service.ts` stay at their ceilings, the icon's calls
  in `lib/looks-ipc.ts` and `services/node-icons.ts`; the emoji panel stays
  in `components/settings/`.

**To check on the Mac.** The icon's middle against its name's capitals,
measured from the pixels: 1.5 px low in a row and 2 px at the title on
Linux, whose Noto draws its picture lower than Apple Color Emoji, for which
the drop is set. The spec holds it within 1 px on the Mac and 2.5 px
elsewhere: run it there once.

## 2026-12-16, a layout's switch froze the window for 4 s (#1646)

Branch `claude/trusting-bell-j2qh2p`, on main at 902f9109, to the commit that
carries this row. The machine: the cloud's container, Linux, Node 24 first on
the `PATH`, the Linux build in the scratchpad under xvfb, a build before the
fix and one after.

- **The probe** (a scratch spec, not kept: a page of 1,000 rows, a third of
  them tasks, each with a field, a quarter with a row under it; each View…
  change timed from the press to the end of its fade, with the renderer's
  long tasks and the main process's holds). Before: every Layout change
  (Cards, Document, Tabs, Outline) held the window 4,064 to 4,107 ms, while
  the work in it was 64 to 244 ms of long tasks; Sort and Group, which run no
  fade, settled in 137 to 500 ms. After: Layout 592 to 717 ms, fade
  included; Sort and Group unchanged. The main process held 30 to 90 ms at
  most, before and after.
- **The cause:** a view transition draws no frame while its update runs, and
  the layout's wait for its rows' new dress looked on animation frames
  (`layoutShown`, then in `ViewPanel.tsx`). Measured alone in the build: a
  frame asked for inside the update came at 4,025 ms, when Chromium gave the
  transition up; a 50 ms timer came at 52 ms.
- **At the build before the fix:** the new test of `e2e/page-layouts.spec.ts`
  fails, "Document: the window held for 4044 ms". Unit: the new
  `layout-shown.test.ts` 4 of 4 fail, and the new `NavigationContext.test.tsx`
  case "lets the window go at FADE_HOLD_MS…" fails without the bound.
- **After the fix:** unit `layout-shown.test.ts` and `NavigationContext.test.tsx`
  49 passed. E2E, one worker, 5.1 min (`page-layouts`, `document-view`,
  `view-fade`, `views`, `view-panel-layout`, `view-options-in-line`): 53
  passed, 2 failed, both the cloud's.

Sorted:

- **Any machine:** none.
- **The cloud's:** `document-view.spec.ts` › "a paragraph is its row's
  editor…" (`Meta+ArrowLeft`, listed above); `view-options-in-line.spec.ts` ›
  "the grow and the shrink…" (it leaves pages with `Meta+Shift+.`, which Linux
  reads otherwise, so the long list's row is not on the Notebook to open).
- **To check on the Mac:** the new test of `page-layouts.spec.ts` on the
  Mac's build, and a layout's switch in your Aleph on a long page.

## 2026-12-16, the row menu in two columns (#1625)

Branch `claude/trusting-bell-j2qh2p`, from 3c8241a8 to the commit that
carries this row. The machine: the cloud's container, Linux, Node 24 first
on the `PATH`, the Linux build in the scratchpad under xvfb, and a second
build of 3c8241a8 beside it.

- **At 3c8241a8's build:** the new test of `e2e/row-menu-groups.spec.ts`
  fails at its first check (no columns); the groups test, with its list
  brought up to date, passes. A plain row's menu at 1280 × 720 is 200 × 702
  px and scrolls, 565 px of its 692 shown.
- **After the change:** `row-menu-groups.spec.ts` 2 of 2, 7 s. The same
  menu is 373 × 451 px with nothing to scroll, at 1280 × 720 and at
  1440 × 900. Unit: `BlockContextMenu.test.ts` 8 passed. `pnpm typecheck`
  exit 0.
- **The specs that open the row menu**, one worker, 7.9 min (`open-elsewhere`,
  `overlay-surface`, `corners`, `calendar-title-menu`, `title-row`,
  `tag-page`, `right-click-caret`, `disabled-hover`, `features`,
  `tags-and-properties`, `property-value-editing`, `trash-view`,
  `quick-capture`, `wrap-rows`, `sidebar-pins`): 86 passed, 5 failed.
  Each of the 5 is listed under 2026-11 as the cloud's, and `corners`
  fails the same way at 3c8241a8's build.

Sorted:

- **Any machine:** none.
- **The cloud's:** `open-elsewhere.spec.ts` › the two of Linux's key names;
  `quick-capture.spec.ts` › "a draft lands at the end of today on Enter…"
  (the Mac's Dock) and "the global key is held…" (key names);
  `corners.spec.ts` › "a field, a button, a chip, a menu…" (drawing at 1×:
  the row menu's corner cuts 5.00 px against 4.14, at 3c8241a8 too).
- **To check on the Mac:** `row-menu-groups.spec.ts` and `corners.spec.ts`
  on the Mac's build, with a look at the menu in both themes.

## 2026-12-14, the day page's Previous and Next land at once and a press counts from the day the last one asked for (#1502)

Branch `claude/trusting-bell-j2qh2p`, from ff62d61 (the plan) to the commit
that carries this row. The machine: the cloud's container, Linux, Node 24
first on the `PATH`, the Linux build in the scratchpad under xvfb. The
probe (`audit/day-steps.spec.ts`) was written and typechecked here and not
run: its numbers are the Mac's.

- **At HEAD (ff62d61's build), `e2e/day-page-steps.spec.ts`**, 42 s: 3 of 4
  fail, the single press passes as the plan says. Test 1 (three presses 60
  ms apart) lands on the day before, "Sunday, 13 December" for "Friday, 11
  December"; test 2 (the answers 150 ms late) fails on the same
  landing; test 3 (Today after a step still waiting) fails with the late
  answer landing on the third day back, "Friday, 11 December", after Today.
  The millisecond bound (`onTheMac(200)`) is Infinity here, so test 1 fails on
  the day landed, not on the time, and its count of fades was not reached.
  Test 3's set-up needed a wait for the fade to end between its first two
  presses (`faded`): without it, a press in the 56 ms after the title flips
  counts from the day before and is lost at HEAD too (suspect 1).
- **Unit, at HEAD:** `useCalendarDayNav.test.tsx` 9 of its new step cases (the two hand-over cases came later) and
  `NavigationContext.test.tsx` 4 of its 6 `crossFade` cases fail (the two
  that hold today's plain path pass), 13 failed and 40 passed in all.
- **After the change:** the new spec 4 of 4, 13 s. Unit: the four files
  the plan names (`useCalendarDayNav`, `NavigationContext`, `useCalendarDays`,
  `day-stream`) 69 passed, in seconds. `pnpm typecheck` exit 0. The nine
  guard specs of the plan's step 8 (the new one with `view-fade`,
  `history-view`, `section-shortcuts`, `calendar-reach`, `continuous-calendar`,
  `page-layouts`, `document-view`, `map`), one worker, 5.9 min: 59 passed, 5
  failed, the same 5 at HEAD's build.
- **A finding the plan did not have:** a press during a fade is lost,
  on this Chromium, because the column named for the fade is left out of
  hit testing (`elementFromPoint` at the Previous day button returns the
  layout beneath from 50 ms to 340 ms after the press; no `pointer-events`
  on the column or the pictures changes it). The first change failed e2e
  test 1 on it. `useCalendarDayNav` now hands such a press to the day button
  under it. A first version of that hand-over also took presses aimed at the
  Settings window while a fade ran, and failed
  `continuous-calendar.spec.ts` › "turned on from a day's page" 2 runs in 3
  (passing 3 of 3 at HEAD); it now takes only a press the layout itself took,
  and the spec passes 5 of 5. The Mac checks whether the column is dead
  there too (the probe's first run).

Sorted:

- **Any machine:** none.
- **The cloud's:** `document-view.spec.ts` › "a paragraph is its row's editor…"
  (`Meta+ArrowLeft` goes by word on Linux, the key names Linux reads
  otherwise); `map.spec.ts` › the four listed under 2026-11 (the built-in
  world is not in the cloud's build). All five fail the same at HEAD's build.
- **To check on the Mac:** the probe, before (a build of e251266) and after,
  on `small` and `grown`; and that the main column takes no pointer during a
  fade there as here.

## 2026-12-11, a value's node the open makes again keeps its name (#64)

Branch `claude/keen-knuth-g075y8`. The machine: the cloud's container,
Linux, Node 24 first on the `PATH`. Unit tests only, under `test:guarded`.

- **At the #64 commit:** `kept-index.test.ts`'s new case (a node two
  values name, with no row of its own, sent to the Trash) fails without the
  change, the kept index naming the node "" where a rebuild names it, and
  passes with it. The 18 files that reach the open's compaction or Delete
  for good: 440 passed, 1 expected to fail (#1323's case).
  `document/devices.test.ts`: 62 passed.

Sorted:

- **Any machine:** none.
- **The cloud's:** none.
- **To check on the Mac:** none.

## 2026-12-11, Search's Descendant of passes through a field to a node with no row of its own (#97)

Branch `claude/keen-knuth-g075y8`. The machine: the cloud's container,
Linux, Node 24 first on the `PATH`. Unit tests only, under `test:guarded`.

- **At the #97 commit:** the three new cases (`value-parity.test.ts`'s
  Search group, `search-kept.test.ts`'s value typed under the project) fail
  on the old walks and pass with the change. `statement-scans.test.ts`'s
  re-test of Ancestor of failed with the field arm's lookups until the check
  counted them as a walk up, and still fails with a table scan planted in
  the walk. The 51 files that reach `search.ts` or `search-kept.ts`, with
  `statement-scans`: 1,371 passed and 2 failed, `search-kept`'s "follow the
  writes" scenarios past vitest's 5 s.

Sorted:

- **Any machine:** none.
- **The cloud's:** `search-kept.test.ts`'s "follow the writes" scenarios
  (after tags added…, audit W5, audit W6, a view set…) pass 5 s on this
  machine, two or three a run, at HEAD as with the change: the tag
  scenario took 5.8 and 6.5 s at HEAD, 5.5 and 6.0 s with it.
- **To check on the Mac:** `pnpm efficiency`, Descendant of X at the four
  sizes, after the merge.

## 2026-12-11, a cancelled undo or redo puts back all of its step or none (#1243)

Branch `claude/keen-knuth-g075y8`. The machine: the cloud's container,
Linux, Node 24 first on the `PATH`. Unit tests only, under `test:guarded`.

- **At the #1243 commit:** `src/services/history/history-cancel.test.ts`'s
  four new cases fail on the old `replay` and pass with the change: an undo
  cancelled at its third unit, a redo at its last, a cancel while putting
  back, a skipped unit left alone. With every test file under
  `src/services/history` and every test that undoes or redoes through the
  history store: 11 files, 167 passed.

Sorted:

- **Any machine:** none.
- **The cloud's:** none.
- **To check on the Mac:** an e2e of a tag's delete undone and cancelled
  after its first call, on a build, with `ALEPH_SLICE_PAUSE_MS` (the plan's
  Left for the Mac). The waiting screen shows the putting back's own large
  writes with their Cancel.

## 2026-12-11, the reload's walks by file at 150 seeds: a row that is one link, and two fields of one name (#1512)

Branch `claude/keen-knuth-g075y8`. The machine: the cloud's container,
Linux, Node 24 first on the `PATH`. Unit tests only, under `test:guarded`.

- **The walk by file, every edit at 150 seeds** (scratch files, deleted, two
  at once, 885 s): 26 of the 28 edits clean. `retitle` fails at seeds 19 and
  114 (a calendar heading retitled outside Aleph), left to the FX session,
  whose FX4 fixes are on no branch the cloud reads (#1543). `copyElsewhere`
  failed at seeds 29, 70, 79 and 148, the corpus's row that is one link
  copied into another file; fixed here. Seed 114's two Venue fields were the
  comparison's; fixed here. The formula edit's seed 66 passes on this
  branch.
- **At the #1512 commit:** `org-sync/reload-files.test.ts`'s two new cases
  each fail without their change and pass with it. With the rest of
  `reload-files`, `reload-plan`, `reload-parts`, `reload-drawer-keys`,
  `clone-repairs`, `long-reload`, `live-reload`, `found-reload`,
  `labels-catch-up`, `rebuild-behind` and `reload-rebuild`: 11 files, 202
  passed and 1 failed, `long-reload`'s million-character case, as the #105
  entry below records.
- **reload-plan's walk of each edit at 40 seeds** (a scratch edit of
  `oneEditAtSixSeeds`, reverted, 494 s): 27 of the 28 edits clean, `copy`
  (the item's seed 19) among them; `retitle` fails at seed 19, the same
  calendar heading as by file.

Sorted:

- **Any machine:** none.
- **The cloud's:** none.
- **To check on the Mac:** `long-reload.test.ts`'s million-character case,
  as below. `retitle` at seeds 19 and 114 by file once FX4's fixes are
  merged, and with it the device record's `inDateOrder` (#1512's last part).
  `pnpm efficiency` after the merge: the reload's sole-link pass now also
  looks at the rows that are one link to what the rows read link to.

## 2026-12-11, a page the reload files with no heading in the read stands where a load files it (#102)

Branch `claude/keen-knuth-g075y8`. The machine: the cloud's container,
Linux, Node 24 first on the `PATH`. Unit tests only, under `test:guarded`.

- **At the #102 commit:** `org-sync/reload-files.test.ts`'s new case fails
  without the change (the home.org row the field gains and the page made in
  its minute stand in the Library in the other order than a load's) and
  passes with it, in two tries, home.org read in part, no file whole, in one
  go and in steps. With the rest of `reload-files` (its walks by file
  included), `reload-plan`, `reload-parts`, `reload-drawer-keys`,
  `live-reload`, `found-reload`, `labels-catch-up`, `rebuild-behind`,
  `reload-rebuild` and `long-reload`: 10 files, 191 passed and 1 failed,
  `long-reload`'s million-character case, as the #105 entry below records.

Sorted:

- **Any machine:** none.
- **The cloud's:** none.
- **To check on the Mac:** `long-reload.test.ts`'s million-character case,
  as below. `pnpm efficiency` after the merge: the filing pass now looks, for
  each page it may place with no heading in the read, at its Library place
  and its file before it runs (`unfiledOutside`), nothing for the pages read.

## 2026-12-11, a value's node the reload makes again takes the label a load takes (#103)

Branch `claude/keen-knuth-g075y8`. The machine: the cloud's container,
Linux, Node 24 first on the `PATH`. Unit tests only, under `test:guarded`.

- **At the #103 commit:** `org-sync/reload-files.test.ts`'s new case fails
  without the change (the reload names the node with the old name its other
  holder's empty label stood for, a load with the label of the line it reads
  first) and passes with it, in two tries, the other holder's heading asked
  of the month in part. With the rest of `reload-files` (its walks by file
  included), `reload-plan`, `reload-parts`, `reload-drawer-keys`,
  `live-reload`, `found-reload`, `labels-catch-up`, `rebuild-behind` and
  `reload-rebuild`: 9 files, 182 passed. `load-version`: passed.
  `long-reload`: 8 passed and 1 failed, the case the #105 entry below
  records, which fails the same without either change.

Sorted:

- **Any machine:** none.
- **The cloud's:** none.
- **To check on the Mac:** `long-reload.test.ts`'s million-character case,
  as below.

## 2026-12-11, Trash entries of one minute keep the file's order through a reload (#105)

Branch `claude/keen-knuth-g075y8`. The machine: the cloud's container,
Linux, Node 24 first on the `PATH`. Unit tests only, under `test:guarded`.

- **At the #105 commit:** `org-sync/reload-files.test.ts`'s new case fails
  without the change (the entry gained outside stands first in its minute in
  the reloaded index's trash file, last in a load's) and passes with it. With
  the rest of `reload-files` (its walks by file included), `reload-plan`,
  `reload-parts`, `reload-drawer-keys`, `trash-render`, `workspace-trash`,
  `long-reload`, `live-reload`, `found-reload` and `reload-rebuild`: 10
  files, 198 passed and 1 failed, the one below.

Sorted:

- **Any machine:** none.
- **The cloud's:** none.
- **To check on the Mac:** `long-reload.test.ts`, "a try whose texts pass a
  million characters reads its files in one task and compares in the next",
  fails here with and without the change, three runs: the large write's log
  line counts 0 at line 385, though the run logs it ("a large write
  (outside, 31) ran in 80 slices over 400 ms"). Run it on the Mac at this
  branch; it may be the cloud's timing, or vitest 4's fake timers
  (ea0061ee).

## 2026-12-11, a node whose last row a merge deletes goes with the trashed holder (#98)

Branch `claude/keen-knuth-g075y8`. The machine: the cloud's container,
Linux, Node 24 first on the `PATH`. Unit tests only, under `test:guarded`.

- **At the #98 commit:** `services/value-parity.test.ts`, 38 passed; its new
  case fails without the change (the node stays out of the Trash until the
  next settle). With `services/trash`, `services/trash-view`,
  `workspace-trash`, `services/tag-deletion`, `services/library-filing`,
  `services/outline-edit`, `services/write-line`, `services/kept-counts` and
  `live-reload`: 10 files, 257 passed.
- **The cost, a measure of the cloud's alone:** a delete of 100,000
  placements in one statement, the watch installed, five runs each: 1,383 to
  1,520 ms with the new clause, 1,380 to 1,664 ms without it. The clause is
  inside the run's noise here; the Mac's `pnpm efficiency` holds the timing.

Sorted:

- **Any machine:** none.
- **The cloud's:** none.
- **To check on the Mac:** none.

## 2026-12-11, the redo of an app's place brings the place back (#83)

Branch `claude/keen-knuth-g075y8`. The machine: the cloud's container,
Linux, Node 24 first on the `PATH`. Unit tests only, under `test:guarded`.

- **At the #83 commit:** `services/connection-tools.test.ts`, 27 passed;
  its two place cases fail without the change (the redo leaves a node
  holding the link, and the undo after it can't take it out). With
  `connections.test.ts` and `services/connection-formula.test.ts`: 3 files,
  43 passed.

Sorted:

- **Any machine:** none.
- **The cloud's:** none.
- **To check on the Mac:** none.

## 2026-12-11, an app's child node that is one link becomes a place (#82)

Branch `claude/keen-knuth-g075y8`. The machine: the cloud's container,
Linux, Node 24 first on the `PATH`. Unit tests only, under `test:guarded`.

- **At the #82 commit:** `services/connection-tools.test.ts`, 27 passed;
  its new case fails without the change (the child stays a node holding the
  link). With `connections.test.ts` and `services/connection-formula.test.ts`:
  3 files, 43 passed.

Sorted:

- **Any machine:** none.
- **The cloud's:** none.
- **To check on the Mac:** none.

## 2026-12-11, a save that lands at once asks again before it writes (#90)

Branch `claude/keen-knuth-g075y8`. The machine: the cloud's container,
Linux, Node 24 first on the `PATH`. Unit tests only, under `test:guarded`.

- **At the #90 commit:** `save-at-once.test.ts`, 4 passed; three of its
  cases fail without the change (the debounced save, a quit and History
  opening each write over a file saved outside during their render), and
  the History case fails too without `settleVersion`'s second run. With
  `save-pool`, `save-away`, `save-job`, `found-reload`, `live-reload`,
  `long-reload-save`, `labels-catch-up`, `rebuild-behind`, `writer-role`,
  `workspace-files`, `session/asset-hold`, `history/session-history`,
  `history/restore` and `org-sync/org-writer`: 15 files, 304 passed.
- **For the Mac:** `pnpm test:budgets` after the merge; the ask is held to
  saves of 100 ms or more, so no gesture's count of files should move.

Sorted:

- **Any machine:** none.
- **The cloud's:** none.
- **To check on the Mac:** none.

## 2026-12-11, a large save that meets an outside edit while a take lands (#88)

Branch `claude/keen-knuth-g075y8`. The machine: the cloud's container,
Linux, Node 24 first on the `PATH`. Unit tests only, under `test:guarded`.

- **At the #88 commit:** `save-away.test.ts`, 14 passed; its new case fails
  without the change (the large save's landing reloads the file edited
  outside while another computer's large change is still landing in ticks).
  `found-reload`, `long-reload-save`, `open-offload` and `live-reload`:
  4 files, 58 passed.

Sorted:

- **Any machine:** none.
- **The cloud's:** none.
- **To check on the Mac:** none.

## 2026-12-11, a file edited outside during the swap behind the window (#89)

Branch `claude/keen-knuth-g075y8`. The machine: the cloud's container,
Linux, Node 24 first on the `PATH`. Unit tests only, under `test:guarded`.

- **At the #89 commit:** `rebuild-behind.test.ts`, 5 passed; its new case
  fails without the change (the swap's save writes the new load's change
  over the file edited outside, and the edit is lost). With `live-reload`,
  `found-reload`, `long-reload-save`, `snapshot-reopen`, `save-away` and
  `labels-catch-up`: 7 files, 66 passed. `labels-catch-up.test.ts`'s two
  quit-path cases that #1529 names passed here.

Sorted:

- **Any machine:** none.
- **The cloud's:** none.
- **To check on the Mac:** none.

## 2026-12-11, what the open drops reaches the shared record (#114)

Branch `claude/keen-knuth-g075y8`. The machine: the cloud's container,
Linux, Node 24 first on the `PATH`. Unit tests only, under `test:guarded`.

- **At the #114 commit:** `open-drops.test.ts`, 2 passed; both fail without
  the change (the record keeps the dropped row's block and trash row, and
  the block of a row taken out of its file while Aleph was closed). With the
  open's, the session's and the reload's suites (`open-workspace`,
  `writer-role`, `long-write`, `kept-index`, `snapshot-reopen`,
  `rebuild-behind`, `open-offload`, `live-reload`, `workspace-trash`,
  `trash-view`, `long-reload-save`, `found-reload`, `asset-hold`): 14 files,
  269 passed and 1 expected to fail, 2.8 min. `long-write.test.ts`'s "a quit
  in the middle of it finishes it first", which #1529 names, passed here.

Sorted:

- **Any machine:** none.
- **The cloud's:** none.
- **To check on the Mac:** the open's time at the next launch with files
  changed while Aleph was closed: the open's passes now fire the document's
  triggers.

## 2026-12-11, a rebuild behind the window leaves unchanged files alone (#100)

Branch `claude/keen-knuth-g075y8`. The machine: the cloud's container,
Linux, Node 24 first on the `PATH`. Unit tests only, under `test:guarded`.

- **At the #100 commit:** `rebuild-behind.test.ts`, 4 passed; its new case
  fails without the change (the swap's first save wrote all four files of
  the folder, their text unchanged). With `snapshot-reopen.test.ts` and
  `open-workspace.test.ts`, 46 passed. The save tests (`org-writer`,
  `save-away`, `asset-hold`, `workspace-files`), 129 passed.

Sorted:

- **Any machine:** none.
- **The cloud's:** none.
- **To check on the Mac:** at the next `LOAD_VERSION` raise, the log's
  swap line, and no org file's time moving but those the new load changes.

## 2026-12-11, a text typed again while a take lands (#110)

Branch `claude/keen-knuth-g075y8`. The machine: the cloud's container,
Linux, Node 24 first on the `PATH`. Unit tests only, under `test:guarded`.

- **At the #110 commit:** `devices-lost-text.test.ts`, 1 passed; it fails
  without the change (the row reads this computer's earlier text, where the
  typing should stand). The document folder's 18 files, 394 passed. The
  walks, `devices.test.ts -t "another device"` with `DEVICES_SEEDS=6`, 20
  passed, 2.6 min.

Sorted:

- **Any machine:** none.
- **The cloud's:** none.
- **To check on the Mac:** none.

## 2026-12-10 and 11, the devices' walks (#108, #169, #109) and a list entry waiting for its block (#111)

Branch `claude/keen-knuth-g075y8`. The machine: the cloud's container,
Linux, Node 24 first on the `PATH`. Unit tests only, under `test:guarded`.

- **At 15556ac** (before #111): `devices.test.ts -t "another device"` with
  `DEVICES_SEEDS=6`, five runs: 20 passed each, the two walks at six seeds
  (60 walks), about 2 min a run. #169's walk had failed about one run in
  ten, and #109 at seed 4; neither failed. `document.test.ts`, 71 passed.
  Their cause was fixed by 9f06bd58 (#1406): #108, #169 and #109 are closed
  by hand, with no commit of their own.
- **At 4ab9afa** (#111): `devices-waiting.test.ts`, 5 passed; its first case
  fails without the translator's change, its second without the store's
  meta. The document folder's 17 files with `long-write.test.ts` and
  `writer-role.test.ts`, 424 passed, 4.5 min. The walks with
  `DEVICES_SEEDS=6`, twice, 20 passed each.

Sorted:

- **Any machine:** none.
- **The cloud's:** none.
- **To check on the Mac:** none needed for the walks; GitHub's first green
  unit run since 2026-12-07 confirms #169 there (#1456, #1457).

## 2026-12-10, the startup screens without a card (#1380), the tips again (#72)

Branch `claude/keen-knuth-g075y8`. The machine: the cloud's container,
Linux, Node 24 first on the `PATH`, Electron 44.12.1, Linux packages of the
working tree.

- **At ac179f8** (#1380): `startup-layers.test.ts` and the style tests it
  touches (`surface-ratchet`, `building-blocks`, `primitive-classes`) and the
  two screens' own tests, 47 passed. E2E on a package of the change:
  `startup-screens.spec.ts` (6), `welcome.spec.ts`, `opening-card.spec.ts`
  and `opening-base.spec.ts`, 16 passed in all. The fade-out read by frame
  took 267 ms, and 118 ms under reduced motion.
- **At f2edd73** (#72): `first-run.test.ts` (8, the two new cases among
  them) and `SettingsPane.test.tsx`, 20 passed. E2E on a package of the
  change: `tips-again.spec.ts`, passed (5.1 s); `welcome.spec.ts`, both
  passed; `workspace-settings.spec.ts`, 3 of 6 passed. The package was
  built one step before the commit, with the tips' text read through the
  data service; the commit reads it through the workspace service, the same
  channel, which the type check holds.

Sorted:

- **Any machine:** none.
- **The cloud's:** `workspace-settings.spec.ts` at :36, :182 and :280 fail
  the same on a package without either change (Linux: the window's title,
  the emoji panel's first paint, the zone's name); `workspace-menu.spec.ts`
  at :21 likewise.
- **To check on the Mac:** #1380 in the hand, launch and a workspace switch,
  each screen fading out over what comes next; #72 in the hand, and its
  words in the copy pass (`docs/copy-audit.md`, rows 459 and 460).

## 2026-12-10, improvements: a tag's fields open its row (#1521), an unreadable search (#1477), the agenda's values (#93), the Alfred script (#66)

Branch `claude/keen-knuth-g075y8`. The machine: the cloud's container,
Linux, Node 24 first on the `PATH`, Electron 44.12.1, Linux packages of the
working tree.

- **At 4a706e9** (#1521), e2e on a Linux package of the change:
  `field-content-disc.spec.ts`, `required-fields.spec.ts`,
  `field-defaults.spec.ts` and `properties-anchor.spec.ts`, all passed once
  two cases were brought to the change. Then the specs that tag rows and
  open them: `at-key`, `drawn-caret`, `fields-picker`, `formula-rows`,
  `library-home`, `tag-menu`, `tag-names`, `title-row`, `undo-gestures`,
  `adhoc-properties`, `tag-authoring`, `tag-page` and `bullet-halo`: 171
  passed, 5 failed, 16.7 min. The three not explained by the list below,
  run again alone: failed again, each for its key.
- **At e402589** (#1477): `search-queries.test.ts` (2, and both fail with the
  check taken out), the shared check's own test (4), and twelve files that
  read searches, 139 passed; `search-unreadable.spec.ts` on a package of
  the change, passed.
- **At 77e2835** (#93): the companion's code in Emacs 29.3, run without a
  window over an agenda of a node with a Date value: the line reads the
  time, then "A film › screening"; with a `%b` prefix of the user's, the
  prefix stays and the name follows it; without the new code the line
  holds the time alone.
- **At 961b1dd** (#66): `alfred-log-search.spec.ts`, passed (3.1 s), with
  Python 3 from the container.

Sorted:

- **Any machine:** `title-row.spec.ts`, "the title's menu is the row's
  menu": the row's menu has Put under a new row and Unwrap (#143, #150,
  merged at 6699a5e) and the title's has neither. Main's own, not this
  branch's; handed to the Mac on the board (#1520).
- **The cloud's:** `undo-gestures.spec.ts`, "a deleted word comes back" and
  "a value's text edited is put back", press Alt+Backspace, which deletes a
  word on the Mac and nothing on Linux. `formula-rows.spec.ts`, "a formula's
  page title, with a comma mark…", presses Ctrl+Right for the line's end,
  which on Linux moves one word. `bullet-halo.spec.ts`, as before.
- **To check on the Mac:** #1521 in the hand (a tag that brings fields opens
  the row, and the disc on a row whose fields are empty); #1477's new line
  in the copy pass (`docs/copy-audit.md`, row 458).

## 2026-12-10, quick wins: a row's collapse at `slow` (#1237), the site's facts from the issues (#179), #5's last words

Branch `claude/keen-knuth-g075y8`. The machine: the cloud's container,
Linux, Node 24 first on the `PATH`, Electron 44.12.1, Linux packages of the
working tree.

- **At 4ef89a5** (#1237), e2e on a Linux package of the change:
  `bullet-click.spec.ts` (6), `collapse-all.spec.ts`,
  `collapse-others.spec.ts`, `bullet-halo.spec.ts`, `row-presence.spec.ts`
  and `one-commit-edits.spec.ts`: 30 passed, 1 failed, 2.1 min. The new
  case alone, three runs of three. On a package without the change, the new
  case failed twice (161 and 174 ms against 220), and a first open after a
  launch showed its rows in one frame in two of three runs (34, 35 and
  172 ms), which is why the case opens the row once first.
- **At 6d697b9** (#179): the site's suite, 82 passed; astro check, 0 errors.
  The reader against the real backlog: 1,521 issues in about 21 s.
- **At 7a25749** (#5): WorkspaceMenu, WorkspaceSetup, paste-step and
  recorded-data-service, 46 passed; the type check.

Sorted:

- **Any machine:** a row's first open after a launch can show its rows in
  one frame, with and without #1237's change (macedotavares/aleph-backlog#1523,
  filed; not yet seen on the Mac).
- **The cloud's:** `bullet-halo.spec.ts`, "a folded row's halo is a seamless
  oklab gradient through its tags' colours", on the list of drawing
  measured in pixels already.
- **To check on the Mac:** #1237's case, and how the slower collapse feels.

## 2026-12-10, three bugs: Duplicate's value nodes (#1481), a width alone (#80), the #1435 case (#1489)

Branch `claude/keen-knuth-g075y8`. The machine: the cloud's container,
Linux, Node 24 first on the `PATH`. Unit tests only, under `test:guarded`;
no e2e ran.

- **At 28f708f** (#1481): `paste-rows.test.ts` and `take-away.test.ts`,
  44 passed; then the 18 files that reach the paste and the clipboard
  (long-write, kept-index, org-writer, clippings, field-from-parent,
  file-nodes, origin, outline-edit, removed-rows, tag-children, trail-keep,
  write-line and the six History files): 452 passed, 1 expected fail (the
  listed `it.fails` case in kept-index, there before the change).
- **At d39ddfc** (#80): asset-widths, trash-view, asset-links,
  reader-columns, document, devices, kept-index, workspace-files,
  walk-paths, workspace-index and writer-role: 314 passed, 1 expected fail,
  1 failed (writer-role's #1435 case, #1489, before its fix), about 3.7 min.
- **At 3a33eac** (#1489): the #1435 case alone three times, 3 passed; then
  writer-role, role, base-wait and devices-seeded-apart: 71 passed. A bisect
  of the case alone, in a second checkout, from 7dfcb1b3 to d39ddfc: first
  failing commit e8490bc4, every run.

Sorted:

- **Any machine:** writer-role's #1435 case, fixed in the test at 3a33eac
  (the case checked a passing moment of the role; macedotavares/aleph-backlog#1489).
- **To check on the Mac:** the #1435 case and #80's new case, on the Mac's
  FSEvents watch, after the merge.

## 2026-12-10, the rows' toolbar (#112) and new since you last looked (#132)

Branch `claude/ecstatic-hamilton-n6gj8c`. The machine: the cloud's
container, Linux, Node 24 first on the `PATH`, Electron 44.12.1, Linux
packages of the working tree as committed at f90e27a and at 434500f. What
ran: the two new spec files and the specs beside what they touch, 51 tests
in 18 files, about 6 min, with the unit test `lib/new-results.test.ts`
(7 passed).

- **At f90e27a** (the rows' toolbar): `rows-toolbar.spec.ts` (3),
  `selection.spec.ts` (10), `selection-toolbar.spec.ts` (3),
  `rows-clipboard.spec.ts` (8), `quick-look.spec.ts` (2),
  `selection-indent-frames.spec.ts` (1), `collapse-others.spec.ts` (1):
  27 passed, 1 failed.
- **At 434500f** (new since you last looked):
  - `new-since-you-looked.spec.ts` (2), `live-search.spec.ts` (5),
    `search-task-rows.spec.ts` (1), `history-view.spec.ts` (4),
    `rows-toolbar.spec.ts` (3), `search-result-gestures.spec.ts` (1):
    16 passed;
  - `history.spec.ts` (2), `search-node-open.spec.ts` (1),
    `search-page-motion.spec.ts` (2), `search-node-title.spec.ts` (2):
    7 passed.

Sorted:

- **On the whole suite's list already:** `selection-toolbar.spec.ts`, "a
  mouse selection brings the toolbar, its buttons style it, and highlight
  splits around a pill". It fails the same way on a package of the
  branch's base, before this branch's work.
- **Any machine:** none.

## 2026-12-09, the window's tabs kept (#141): the specs that relaunch or navigate

Branch `claude/ecstatic-hamilton-n6gj8c`, at 836924b (macedotavares/aleph-backlog#141,
the window's tabs and the side pane back at launch). The machine: the
cloud's container, Linux, Node 24 first on the `PATH`, Electron 44.12.1, a
Linux package of 836924b. What ran: the 61 spec files that relaunch, open a
tab or walk a section, 357 tests, in 47.0 min: 322 passed, 35 failed. Each
failure not on the whole suite's list (2026-11-24, below) ran again on a
package of 0fa17c9, the commit before, and on one of e9e15bd.

Sorted:

- **Any machine, #141's, fixed in the specs here:** `history-view.spec.ts`,
  "a page as it was"; `leaner-files.spec.ts`, "a day's drawer holds its id
  alone"; `spellcheck.spec.ts`, "the editors check spelling only once the
  switch is on"; `undo-gestures.spec.ts`, "a tag typed into a hoisted title
  comes off". Each relaunched on a hoisted page or another section and then
  read the section's top: the window's tab now comes back on the page it
  showed, so each goes to the page it reads first. All four pass with the
  fix, on a package of e9e15bd with #146's change beside it.
- **On the whole suite's list already:** 26 of the 35.
- **Fail at 0fa17c9 too, before #141:** `graph-drag.spec.ts`, "a
  middle-button drag pans the graph", and `tag-colours.spec.ts`, "the graph
  fills a tagged disc with the tint". Both draw the Graph in software WebGL:
  to check on the Mac.
- **The cloud's:** `attachments.spec.ts`, "Settings › Storage counts the
  attachments" (Linux names the trash otherwise than "Finder's Trash"), and
  `workspace-settings.spec.ts`, "Settings › Workspace names the zone" (Linux
  says "your computer" where the spec reads "your Mac").
- **Passed when run again:** `graph-drag.spec.ts`, "a press moves nothing,
  a drag moves its node alone".

## 2026-12-09, the test audit's EB11 and EC12: parts 2 and 3's specs build with the harness

Branch `claude/dazzling-lovelace-ms6ju3` (hand-off
macedotavares/aleph-backlog#1465), on b4baecd and 89c4a1d, then aeabd32. The
machine: the cloud's container, Linux, Node 24 first on the `PATH`, Electron
44.12.1. The specs ran against a Linux package of 3bf3f48, whose app code is
the commits': the change is the specs' and their harness's alone. They ran in
four chunks, a log each, after a container restart stopped the first attempt.
Each spec file with a failure not on the list below ran again as it was at
aa51705, without the change, against the same package.

What ran:

- **Type check and lint:** `tsc -p e2e`, eslint and knip over the changed
  specs and the harness's new files: clean.
- **E2E (79.3 min):** the 158 specs of parts 2 and 3 the change touched, 644
  of 687. Without the change (2.8 min): seven files, 16 of 28. The two new
  files alone (1.7 min): 8 of 14. With aeabd32: keep-page's and map's first
  failing cases, twice each, 4 of 4.

Failures, 43:

- **Any machine.** Two, the change's, fixed in aeabd32: keep-page.spec.ts's
  "a page kept from its link…" and map.spec.ts's "every place is a pin…".
  b4baecd had given both the harness's default date, since their own showed
  nowhere else in the file; each failed twice with it and passed with the
  spec as it was, and passes twice with its own date back.
- **The cloud's.** 31 are on the list below (related-blocks' second by its
  old title, Home where it now says the Notebook). Three more were sorted by
  earlier runs and join it: text-fields.spec.ts's "fields of one size cut the
  same corner…" and workspace-menu.spec.ts's tick (drawing measured in
  pixels), and where-made.spec.ts's "a row made with Places on…" ("The system
  asks" where the Mac says macOS). Seven fail the same without the change and
  join it: sidebar-sections.spec.ts's Notebook icon, tag-name.spec.ts's #
  menu and tag-chip-hover-motion.spec.ts's two themes (a pixel off, in ink);
  tag-chip-hover-motion.spec.ts's reduced motion (a frame late); and
  title-format-keys.spec.ts and title-paste.spec.ts, whose ControlOrMeta+→
  is Cmd+→, the line's end, on the Mac and Ctrl+→, a word on, here.
- **Flaky here.** sidebar-sections.spec.ts's "a pinned row opens and closes
  its rows on a tween…" failed on the spec without the change and passed
  with it.
- **To check on the Mac.** None.

## 2026-12-08, the test audit's EA13: part 1's specs build with the harness

Branch `claude/dazzling-lovelace-ms6ju3` (the working note
macedotavares/aleph-backlog#1464), on 57c07fd. The machine: the cloud's
container, Linux, Node 24 first on the `PATH`, Electron 44.12.1. The specs
ran against a Linux package of 3bf3f48, whose app code is the commit's: the
change is the specs' and their harness's alone. The five spec files with a
failure not on the list below ran again as they were at aa51705, without the
change, against the same package.

What ran:

- **Type check and lint:** `tsc -p e2e`, eslint and knip over the changed
  specs and the harness's new files: clean.
- **E2E (45.9 min):** the 76 specs of part 1 the change touched, 302 of 336.
  Without the change (5.9 min): the five files, 22 of 31.

Failures, 34:

- **Any machine.** None found.
- **The cloud's.** 25 are on the list below. Seven more fail the same without
  the change, and join it: device-take-line.spec.ts's "a large change from
  another device shows a quiet line…" and graph-glass.spec.ts's light panel
  and its bars over the Graph and the Map, dark (drawing measured in pixels);
  global-search.spec.ts's "a result marks the words it shares with the
  query…" (no model for search by meaning); graph-drag.spec.ts's "a drop saves
  its dragged node…" (#1459, already to check on the Mac); and
  graph-preview.spec.ts's "Alt over a node shows its first level…", whose
  hover tooltip never shows here, as graph-drag's tooltip case doesn't.
- **Flaky here.** graph-drag.spec.ts's "a press moves nothing…" and "a
  middle-button drag pans the graph…" failed in the long run and passed with
  and without the change when their file ran alone (the change twice).
- **To check on the Mac.** graph-preview.spec.ts's "Alt over a node shows its
  first level…", above.

## 2026-12-08, the test audit's RA5: Settings' fold a primitive

Branch `claude/dazzling-lovelace-ms6ju3` (the working note
macedotavares/aleph-backlog#1463), on 388f65c. The machine: the cloud's
container, Linux, Node 24 first on the `PATH`, Electron 44.12.1. The e2e
specs ran against a Linux package of the change, and the four that failed
ran again against c4525ec's package, without it.

What ran:

- **Unit tests:** settings-layout.test.ts and SettingsPane.test.tsx, 50 of
  50. With a hand-written fold put back in a section, the layout test fails
  again (1 of 38), as RA5 asks.
- **E2E (1.7 min):** where-made, sidebar-recent and command-palette, the
  specs that open the two folds: 10 of 14.

Failures:

- **Any machine.** None found.
- **The cloud's.** All four fail the same way on c4525ec, and each is listed
  in an earlier run: command-palette.spec.ts's "Cmd+K lists the actions with
  their keys, and runs one" and "every command with keys is in the palette"
  (Linux's key names), where-made.spec.ts's "a row made with Places on links
  to where it was made" (words that name the Mac) and "Settings says when the
  system can't tell where you are" (macOS's own).
- **To check on the Mac.** None.

## 2026-12-08, #1452: Electron 44.12.1

Branch `claude/dazzling-lovelace-ms6ju3` (the working note
macedotavares/aleph-backlog#1461), on 6b46fe8. The machine: the cloud's
container, Linux, Node 24 first on the `PATH`. The e2e specs ran against a
Linux package on Electron 44.12.1, built in the session's scratchpad; the one
that failed was run again on it and on group N's package, on 44.3.0.

What ran:

- **Unit tests:** none. Vitest runs under Node, not Electron, so the bump
  doesn't reach them.
- **Audits:** `pnpm audit:deps` and `pnpm audit:osv` each find 5 known
  advisories no longer reported (Electron 44.3.0's four, and one the list held
  already), and 7 the list doesn't hold, in tar and glob under
  electron-builder and Vitest's coverage, the same on 6b46fe8's lockfile
  (macedotavares/aleph-backlog#1387).
- **E2E (6.6 min):** packaged-app, quit, welcome, workspace-vault,
  window-state, tabs-and-windows, index-outlives-launch, live-reload,
  long-lists, live-search, phone-snapshot, at-key and settings-across-windows:
  78 of 79. The packaged-app spec passes whole: the windows' settings, the
  page's policy, the asar and the fuses.

Failures:

- **Any machine.** None found.
- **The cloud's.** tabs-and-windows.spec.ts's "a row opens in a new tab; each
  tab keeps its view; Ctrl+Tab steps; × closes", listed under 2026-12-02's
  run: a click on the second tab left the first active. Run alone it passes 4
  of 4 on 44.12.1 and 4 of 4 on 44.3.0.
- **To check on the Mac.** None.

## 2026-12-08, CH3 group N: the appliers of outline-edits.ts take one object for the lists

Branch `claude/dazzling-lovelace-ms6ju3` (the working note
macedotavares/aleph-backlog#1460), on 0255774. The machine: the cloud's
container, Linux, Node 24 first on the `PATH`. The e2e specs ran against a
Linux package of the change, built in the session's scratchpad, and the three
that failed were run again against a package of 0255774 without it.

What ran:

- **Unit tests:** shared's outline-edits.test.ts and
  outline-edits-gestures.test.ts, 90 of 90; the desktop's
  outline-edit.test.ts (its random walks among them), DataVersion.test.tsx
  and held-list.test.ts, 44 of 44 (5.3 min). The type check and lint pass;
  jscpd finds 6 clones, from 10.
- **E2E (9.8 min):** block-notes, task-blocks, undo-gestures,
  windowed-outline and at-key, the specs whose gestures land at the key
  through the appliers: 129 of 132.

Failures:

- **Any machine.** None found.
- **The cloud's.** All three fail the same way on 0255774, and each is
  listed under 2026-12-02's run: undo-gestures.spec.ts's "a deleted word
  comes back" and "a value's text edited is put back" (the Mac's text keys),
  and block-notes.spec.ts's "a row's note starts where its text starts, past
  a task's box" (drawing measured in pixels).
- **To check on the Mac.** None.

## 2026-12-08, CH3 group M: the request threads' one supervisor

Branch `claude/dazzling-lovelace-ms6ju3` (the working note
macedotavares/aleph-backlog#1458), on main's 5e3c100. The machine: the
cloud's container, Linux, Node 24 first on the `PATH`. The e2e specs ran
against a Linux package of the change, built in the session's scratchpad, and
the one that failed was run again against a package of 5e3c100 without it.

What ran:

- **Unit tests:** threads.test.ts (new), search-runs.test.ts,
  graph-places.test.ts, save-bytes.test.ts, snapshot-thread.test.ts,
  snapshot.test.ts and save-pool.test.ts, 81 of 81. The type check, lint,
  knip and dependency-cruiser pass; jscpd finds 10 clones, from 12.
- **E2E (4.4 min):** the specs that reach the five threads.
  - graph-drag.spec.ts, 8 of 9 (the places thread);
  - phone-snapshot.spec.ts, 1 of 1 (the snapshot thread);
  - map.spec.ts, 7 of 11 (the map's cuts);
  - long-lists.spec.ts, 8 of 8, and live-search.spec.ts, 5 of 5 (the search
    thread);
  - quit.spec.ts, 1 of 1 (the save thread at a quit).

Failures:

- **Any machine.** None found.
- **The cloud's.** map.spec.ts's four, each listed under 2026-12-02's run:
  "draws the built-in world", "the credit unfolds", "with no network" (what
  the container can't fetch) and "a name the map writes under a pin"
  (drawing measured in pixels).
- **To check on the Mac.** graph-drag.spec.ts:319, "a drop saves its dragged
  node and what lies under it": a neighbour's place is in the files right
  after the drop (`aa000000-…-902 in the files after the drop`). It fails
  three times of three with the change and twice of two on 5e3c100 without
  it, so the change doesn't cause it. Filed as
  macedotavares/aleph-backlog#1459.

## 2026-12-03, #1299's five items: the fused build and the new tests

Branch `claude/optimistic-clarke-7d2xpd` (the hand-off
macedotavares/aleph-backlog#1299, the working note #1300), on main's
b3c137a. The machine: the cloud's container, Linux, Node 24 first on the
`PATH`; the e2e specs ran against a Linux package of 851dcbf built with
`scripts/cloud-build.sh` in the session's scratchpad, under `xvfb-run`.

What ran:

- **#122, the fuses (851dcbf).** The package's fuse wire, read with
  `getCurrentFuseWire`, holds each fuse in the state electron-builder.yml
  sets. welcome.spec.ts 2 of 2, opening-card.spec.ts 2 of 2 (its first case
  takes 1.1 min by design), packaged-app.spec.ts 3 of 4. A build with
  `enableNodeCliInspectArguments` off as well: welcome.spec.ts and
  packaged-app.spec.ts time out at 90 s at launch; that build with the one
  fuse flipped back on passes welcome.spec.ts 2 of 2.
- **#1278 (d8452dd):** connections.test.ts and connection-tools.test.ts, 36
  of 36.
- **#1288 (c7c3690):** `vitest run` in packages/embeddings, 15 of 15.
- **#1283 (c342770):** its 21 test files, 385 of 385.
- **#1284 (27d1ed8):** its 15 test files, 189 of 189.

Each new test was run with its rule switched off and failed; the commits
name the edits.

Failures:

- **Any machine.** packaged-app.spec.ts:169 fails on its `gained` check, as
  its table asks: EnableCookieEncryption, EnableNodeOptionsEnvironmentVariable,
  EnableEmbeddedAsarIntegrityValidation and OnlyLoadAppFromAsar reached their
  `wanted` state, and their `today` is the Mac's to set (e2e/ stayed
  untouched).
- **The cloud's.** None.
- **To check on the Mac.** Cookie encryption and the asar integrity check act
  on the Mac alone: packaged-app.spec.ts once its table is set,
  connections.spec.ts (the MCP command runs the binary as Node, which
  `runAsNode` keeps; port 7316 free), and a spec that relaunches, on a fused
  Mac build. Whether the shipped app turns `enableNodeCliInspectArguments`
  off is the user's call.

The backlog: a Status on #122, #1278, #1288, #1283 and #1284, their
`in-progress` labels taken off, a report note for the Mac, #1300 closed.

## 2026-12-03, the unit job's onTaskUpdate timeout, traced and fixed

Branch `claude/optimistic-clarke-7d2xpd` (macedotavares/aleph-backlog#1268,
the working note #1270): the trace on main's fdf653e, the check on d63df6a.
The machine: the cloud's container, 4 cores and 16 GB, the tests run as a
user other than root with the unit job's flags (two workers,
`--testTimeout=60000`, a 2 GB heap), Node 24 first on the `PATH`. vitest's
calls to the main process were instrumented in that clone's own copy, put
back after: each worker's event-loop lag past 5 s with the file and test
running, each call's start and timeout, and the main process's slow answers.

**For the Mac's session, in short:** vitest's `Timeout calling
"onTaskUpdate"` came from `reload.test.ts`'s 27 tests "after one edit", about
3.5 s of synchronous work each, run back to back with the walk after them:
one worker held 144 s with no turn of the loop, and 40 calls timed out at the
walk's first yield. d63df6a turns the loop after every test, and the run on it
had no unhandled error and no call timed out. Its one failure is #169's, whose
cause is #108's, on any machine. d22d86b makes the two walks that still held a
worker past half a minute yield.

**The backlog, changed by this run:** #1268 (`in-progress`, its `Status:`;
closed by the merge); the working note #1270, closed; comments on #169 and on
the hand-off #1269.

| What | Time | Result |
|---|---|---|
| The desktop suite, whole, on fdf653e, instrumented | 31 min (1,835 s) | 3,971 tests: 3,949 passed, 2 failed, 20 skipped; 1 unhandled error, the timeout (40 calls) |
| The same on d63df6a | 31 min (1,834 s) | 3,973 tests: 3,952 passed, 1 failed, 20 skipped; no unhandled error, no call timed out |
| devices' "write apart" (seed 0) alone, 8 times with the turn after each test and 8 without | about 20 s each | failed once in 8, either way |

**Any machine.**

- `electron/main/document/devices.test.ts` › another device (EA13b) › write
  apart and take each other's, and read the same (seed 0), on d63df6a: round
  27, b's own document lacks a director's value line that b's index holds.
  This is #169, traced on 2026-12-02 to #108's cause. It fails about one run in
  eight, the turn after each test or not, since the ids hold the time and
  random bits.

**The cloud's**, on fdf653e, each fixed on the branch:

- `electron/main/services/value-labels.test.ts` › the catch-up's 50 ms
  bounds: on the Mac alone since d2b5899 (`onTheMac`).
- `electron/main/services/place-pins.test.ts` › keeps its counts equal to a
  count from scratch over a walk of writes: past its 20 s bound beside a
  second worker; a minute since d63df6a.
- The unhandled `Timeout calling "onTaskUpdate"`: d63df6a.

The longest a worker's loop was held on d63df6a, the tests that fake the clock
left out (their clock moves the monitor's): row-facts' walk 55 s and reload's
"after random edits, a few at a time" 37 s (both yield since d22d86b),
place-pins' walk 23 s, org-writer's large save 16 s.

## 2026-12-03, the full desktop unit suite, a trial for test checks' option A

Branch `claude/unit-run-trial`, on main's e439bc3, changing nothing but this
entry (macedotavares/aleph-backlog#1248, the hand-off #1252). The machine: the
cloud's container, 4 cores and 16 GB, the tests run as root, Node 24.22.3 first
on the `PATH`.

**For the Mac's session, in short:** the two gate tests that fail on the Mac
fail here too, and nothing else fails on any machine. The eight other failures
are the container's: six on a bound in time, two that rely on `chmod` against
root. The 23 tests more than the Mac counted are the two files that fail to load
a pdfjs worker on the Mac: here they load and pass, `SearchSetupPanel.save.test.tsx`
(7) and `search-query-roundtrip.test.ts` (16). `scripts/quality/supply-chain.test.ts`,
failing on the Mac, passes here (21 of 21). What a job on every push would need
is in the comment on #1252.

**The backlog, changed by this run:** the working note #1253 and the hand-off
#1252, both closed; a comment on #1252; a report on the board.

| What | Time | Result |
|---|---|---|
| Readying the container (`cloud-build.sh`) | 74 s | passed, no warning of its own; gitleaks and osv-scanner installed |
| The desktop unit suite, whole: `pnpm test:guarded --full`, one worker, no coverage | 48 min (2,873 s) | 366 files: 356 passed, 7 failed, 3 skipped; 3,951 tests: 3,921 passed, 10 failed, 20 skipped; 2 unhandled errors |
| `clusters.test.ts` and `open-settle.test.ts` alone, then with `--testTimeout=60000` | 36 s, 34 s | 5 of 12 timed out; then 12 passed |
| `packages/org` | 9 s | 325 passed (29 files, 1 skipped) |
| `packages/shared` | 9 s | 543 passed |
| `packages/api` | 2 s | 1 passed |

**Any machine.** Both fail on the Mac at the same commit.

- `src/styles/type-tokens.test.ts` › no sheet writes a size, weight, line
  height or tracking of its own: `primitives.css:2055 font-size: 16px` and
  `primitives.css:2088 font-size: 13px`.
- `scripts/quality/knip-gate.test.ts` › passes on the repo and reports no more
  of any kind than the baseline holds: "exports: 190 found, 188 in the
  baseline".

**The cloud's.**

- Over vitest's 5 s bound in the whole run and alone, passing given 60 s:
  `src/lib/map/clusters.test.ts` › never lets two markers touch… (seeds 1, 2
  and 3, about 7 s each); `electron/main/open-settle.test.ts` › a switch during
  the turns stops them and lets the lock go…, and › the last turn and the open
  after it are two tasks (the second listed under 2026-12-02 too).
- `electron/main/services/value-labels.test.ts` › a rename's catch-up at
  10,000 holders…, each step under 50 ms: 103 ms here (72 to 79 ms on
  2026-12-02). A timing.
- Root reads a file `chmod 000` closes to everyone else, so the unreadable
  file never fails: `electron/main/open-workspace.test.ts` › unreadable: the
  index stands, the failure is logged, and the index's trash replaces it;
  `electron/main/workspace-trash.test.ts` › the write › replaces an
  unreadable file.
- Unhandled: `SqliteError: disk I/O error` (`SQLITE_IOERR_FSTAT`) at
  `open-settle.test.ts:219`, a tick that outlives its timed-out test's folder.
  It comes back with the file alone, and goes with the timeouts.

**To check on the Mac.**

- Unhandled: `[vitest-worker]: Timeout calling "onTaskUpdate"`, naming no file
  and failing no test. Whether the Mac's full run printed it too.

## 2026-12-02, FX2's plan revised and its step 1, the formula kind and its stored text

Branch `claude/awesome-allen-2r5a7j`, on main's e9614c6: the plan in 18f1d5f,
step 1 in 815dc05. The machine: the cloud's container, Node 24, GNU Emacs
29.3 with Org 9.6.15; the app built and packaged by `scripts/cloud-build.sh`,
which installed gitleaks 8.30.1 and osv-scanner through the proxy.

**For the Mac's session, in short:** FX2's plan now has the Mac work out each
formula's value and the snapshot carry it to the phone (the user's word,
2026-12-02); step 1 touches `packages/shared` and one line of
`org-sync/snapshot.ts`, and passes everything run here. Nothing reaches the
app yet: no formula row can be made until step 7. Merge the branch whenever
suits; steps 2 to 5 follow beside EA15 on this branch or another, and steps
6 to 13 wait for EA15 to ship. The user's Aleph needs no rebuild for it.

| What | Time | Result |
|---|---|---|
| `scripts/cloud-build.sh` (install, build, Linux package, the two Go tools) | ~5 min | built; gitleaks and osv-scanner installed |
| `stored.test.ts` before `stored.ts` existed | <1 s | failed, as it should |
| `vitest run src/formula` and `src/row-text.test.ts` in `packages/shared` | 1 s | 288 passed |
| `vitest run src` in `packages/shared`, the package's whole suite | 9 s | 566 passed |
| `pnpm typecheck` in shared, desktop, org and api | ~1 min | passed |
| `pnpm test:guarded` `snapshot-format.test.ts` `snapshot.test.ts` in `packages/desktop` | 11 s | 23 passed |
| `pnpm check:ratchet` | ~15 s | passed |
| The commit hooks on both commits: gitleaks, jscpd, prettier, knip, depcruise, eslint, typecheck, the ratchet | ~25 s | passed; gitleaks scanned (board note 1219) |
| Emacs, `org-element-parse-buffer` over ten formula headings escaped by `escapeFormulaMarkup`, and the same ten unescaped | 1 s | escaped: no markup, every link read; unescaped: verbatim, bold, italic and code, two links lost |

No failure to sort.

## 2026-12-02, EA15d parts 1 to 3, the waiting screens

Branch `claude/blissful-mendel-3zlgml`, on main's d83e20c: part 1 in 07705a0,
part 3 in c683c02, part 2 in d16e989. The machine:
the cloud's container, Node 24, Electron's Linux build packaged into the
session's scratchpad (`scripts/cloud-build.sh`), the specs under `xvfb-run`.

**For the Mac's session, in short:** the three parts pass everything run
here but one unit test that times out in this container at main's commit
too. EA15d stays open for parts 4 (Cancel) and 5 (the arriving change's
line). What the cloud couldn't do, left for the Mac:

- **The timings.** The opening card's thresholds (0.3, 1, 5, 15 and 60 s) and
  the pill's (5 s, 15 s left) ran on the container's clock; the card's fade
  was sampled frame by frame here, and is worth a look on the Mac's display.
- **Search by meaning's bar in Settings** (part 1): the container has no
  model, so the row is held by a component test with its status stubbed, and
  `e2e/search-meaning.spec.ts`, whose one changed line reads the new words,
  was not run.
- **The settle's count on the card** (part 2): it needs a workspace that owes
  more than 1,000 nodes' fields at an open, which no spec makes; a relaunch
  after a tag deleted from a few thousand rows shows it.
- **No version raised, no tag:** EA15d is one stage, and its version and tag
  come with its last part.
- **The user's Aleph** is rebuilt by the Mac's session once the branch is
  merged.

| What | Time | Result |
|---|---|---|
| A probe of the first open on a folder grown to 25,000 blocks (2,942 files): each phase timed, and the load and the join profiled | ~1 min | the load ~10 s (reading the files 42 ms), the join ~10 s (9.6 s comparing every node); why the job's phases send no count (the plan's Built section, part 2) |
| Unit and component tests of parts 1 and 3 on the final tree (`status-words`, `ProgressBar`, `meaning-status`, `SemanticIndexGroup`, `toast`, `ToastLayer`, `write-line`) | ~10 s | 45 passed |
| Unit and component tests of part 2 (`status-words`, `opening-words`, `WorkspaceOpening`, `WorkspaceSetup`, `open-offload`, `WorkspaceMenu`, `fluent-icons`, `meaning-status`, `useLongWrite`) | ~35 s | 62 passed |
| `open-settle.test.ts` | ~35 s | 5 passed, 1 timed out (below) |
| `pnpm typecheck` in desktop and shared | ~1 min | passed |
| `e2e/large-write.spec.ts` and `e2e/live-reload.spec.ts`, after part 3 | ~3 min | 16 passed |
| `e2e/large-write.spec.ts`, `e2e/opening-card.spec.ts`, `e2e/welcome.spec.ts` and `e2e/workspace-vault.spec.ts` on the final build | ~2 min | 10 passed |

**Any machine.** None.

**The cloud's.** `open-settle.test.ts` › *the last turn and the open after it
are two tasks*: it times out at 5 s, making 2,100 rows' worth of owed fields
in 6 to 10 s here; it does the same at main's d83e20c. Nothing to change.

**To check on the Mac.** None.

## 2026-12-02, the tests that failed on main

Branch `claude/fervent-pascal-qaxm74`, on main's a0926bb: 684a9b2, 4b40194,
7a5b592, 34dc5b8, f27c832 and this commit. The machine: the cloud's
container, Node 24 for the unit tests, the Linux build packaged by
`cloud-build.sh`.

**For the Mac's session, in short:** five backlog items closed by these
commits (#165, #171, #153 with #170, #154), one found done already (#161,
by 0bb4192), and #169 reproduced and traced to #108's cause, which needs
its plan (below). One fix is in the app:
a view settled by Delete for good now names its row in the change set
(34dc5b8). The rest are tests. Nothing to rebuild for the user's Aleph
beyond the next ordinary rebuild.

**The backlog, changed by this run:** `Status:` comments on #165, #171,
#153, #170 and #154 (each closes with the merge); #161 closed by hand;
findings on #169 (left open) and #108; on the board, the cautions #1218
(a read-only attach reads a stale list) and #1219 (no gitleaks in the
cloud), and the report #1220.

| What | Time | Result |
|---|---|---|
| `e2e/connections.spec.ts` | 21 s | 2 passed; the port test fails as listed under 2026-12-01 ("this computer") |
| `e2e/continuous-calendar.spec.ts`, before and after 7a5b592 | 60 s | before: "ahead, every day for a week" failed (-1); after: 16 passed |
| `change-sets.test.ts`, before and after 34dc5b8 | 36 s | before: V1 failed at "its group field deleted for good"; after: 36 passed |
| The 24 files that read change sets or write views, and `document.test.ts` with `org-writer.test.ts` | ~6 min | all passed but one (below) |
| `semantic-documents.test.ts`, bisected along main's first parents from 767396a | ~3 min | first bad 4090091; 33 passed after the re-pin |
| `place-pins.test.ts`'s walk, alone, twice | 11.4 s, 11.8 s | passed under its 20 s bound |
| `devices.test.ts` › write apart and take each other's (seed 0), alone, 25 times | 11 to 37 s each | 23 passed, 2 failed (rounds 36 and 47) |
| The same, with a check after every step (in a worktree, not committed), until it failed | 3 runs | caught at round 49, step 248 |

- **Any machine**: `devices.test.ts` › write apart and take each other's
  fails about one run in ten, at "a's own" (the document against the index,
  before any take): a block "Directed by [[id:…]]" in the index, absent
  from the document. Caught with a check after every step: the step is
  `deleteRendering` of a row of "In the Mood for Love", whose node goes to
  the Trash; its director value's block, written as its own line, goes with
  it (`trash.root_id` the film). The index then names the block from the
  film's field and holds it; the document keeps the line and no record of
  the block. This is #108's cause (`settleTrashHeld`, `DocumentReader.ownLine`,
  the translator hearing only `s:trash`): #169 stays open until #108 ships,
  with this walk as its test. Its ids vary run to run (UUIDv7 and the
  values' own), so seed 0 alone doesn't repeat it.
- **The cloud's**: `value-labels.test.ts` › a rename's catch-up at 10,000
  holders… each step under 50 ms: 72 to 79 ms here, with and without
  34dc5b8. A timing, the Mac's to judge.

## 2026-12-01, FX1, the formula language

Branch `claude/brave-wright-d12wop`, the tree of the commit that ships FX1
(it adds this entry), on main's 9ed4e67. The machine: the cloud's container,
Node 24, LibreOffice 24.2.7.

**For the Mac's session, in short:** FX1 touches `packages/shared` alone and
passes everything run here, from a fresh clone of the pushed branch too
(`pnpm install --frozen-lockfile`, then the package's suite and typecheck).
The oracle needs no LibreOffice on the Mac. What the cloud couldn't do,
left for the merge:

- **The version.** The branch raises it to 0.1.66 from main's 0.1.65. If a
  phase-1 stage shipped on the Mac meanwhile, FX1 takes the next number,
  and the roadmap's rule counts it.
- **The tag** `v0.1.66` (or the number FX1 ends with) was made in the
  container only: tag the merge on the Mac.
- **The backlog** (`pnpm backlog`, the workspace is the Mac's): Next Up's
  queue gains FX1 to FX5 after EA15, FX1 ticked as shipped 2026-12-01 with
  its commit; the item "formulas and rollups", parked 2026-10-08, leaves
  Parked for FX (`docs/roadmap.md`, FX).
- **The user's Aleph** needs no rebuild for FX1 (nothing in the app reaches
  the language); the next rebuild shows 0.1.66 in About.

| What | Time | Result |
|---|---|---|
| `pnpm oracle` in `packages/shared`: 213 formulas through LibreOffice headless | ~20 s | written to `src/formula/oracle/oracle.json` |
| A fresh clone of the pushed branch: install with the frozen lockfile, the package's suite, its typecheck | ~30 s | 543 passed |
| `vitest run src/formula` in `packages/shared` | 1 s | 261 passed |
| `vitest run` in `packages/shared`, the package's whole suite | 4 s | 543 passed |
| `pnpm typecheck` in shared, desktop, org and api | ~1 min | passed |
## 2026-12-01, the window's chrome off the Mac (D143)

Branch `claude/wonderful-pascal-of8xsq`: 5e69f14e1 (D143) and this commit,
on main at 9ed4e67 with the overlay's db9ceb304 before them. The machine:
as the first run's, Node 24 for the unit tests; the builds packaged by
`cloud-build.sh`'s steps, db9ceb304's in a worktree, to compare.

**For the Mac's session, in short:**

- Merge: `git fetch origin claude/wonderful-pascal-of8xsq && git merge
  FETCH_HEAD`. Five commits: the Ports workflow's screenshots, the overlay,
  D143, this row with two spec fixes, and the keys written for every
  system (the first-run tips name each key for the Mac and then for
  Windows and Linux, ~⌘K~ / ~Ctrl+K~; Shift is ⇧ everywhere, so off the
  Mac `formatKeys` writes Ctrl+⇧↑). After it: `first-run.test.ts`,
  `actions.test.ts`, `keymap.test.ts`, `keymap-platform.test.ts` pass, and
  `welcome.spec.ts` on Linux.
- Run on the Mac before anything else: `e2e/window-controls.spec.ts` (its
  Mac side: no overlay, the lights' strip and 96px gap kept, the settings
  window's lights at the rail's top left, Back's tooltip ⌘[),
  `serif-titles.spec.ts` (its Geist twin now on `--color-bg`, below),
  and the settings and sidebar specs this run lists, whose Mac side the
  cloud can't see: `settings-appearance`, `settings-resize-corner`,
  `settings-across-windows`, `workspace-settings`, `workspace-menu`,
  `corners`, `overlay-surface`, `tooltip`.
- Windows: run Actions › Ports on the branch with screenshots: the
  whole screen light and dark, and Settings with Windows' captions.
- Then rebuild and relaunch your Aleph, and file and tick the backlog's
  items: the window's controls on Windows and Linux (db9ceb304) and the
  chrome off the Mac (5e69f14e1). Neither was in the backlog.
- One finding on any machine, not this work's: `connections.spec.ts` ›
  "an AI app reads the guide…" counts 21 tools; there are 22 since
  fce46c336 (`workspace_guide`). It fails on db9ceb304 too.

**Unit tests**, after the change: `actions.test.ts`,
`WindowControls.test.tsx`, `chrome-metrics.test.ts`,
`building-blocks.test.ts`, `surface-ratchet.test.ts`, `corners.test.ts`,
`tokens.test.ts`, `fluent-icons.test.ts`, `platform.test.ts`: 62 pass.
`pnpm typecheck` clean.

**E2E**, the 38 specs that touch the chrome (182 tests), 17.6 min: 149
passed, 33 failed. 21 are this file's already, the cloud's. The other 12:

- **Fixed here** (they failed after D143 and pass now, on both builds):
  - `window-controls.spec.ts` › the settings window's controls: measured
    while the window grew open (`aleph-pop`); it waits for it now. Linux's
    close then stood 11px from the window's outer edge, made 10.
  - `serif-titles.spec.ts` › titles and day headings…: the spec set its
    Geist twin at the window's top left on the body's ground, which is
    transparent; off the Mac the sidebar's switcher stands there now and
    its ink was counted. The twin takes the page's ground, the title's own.
- **A flake**: `image-viewer.spec.ts` › an image zooms and pans…: passed
  on both builds when run again.
- **The cloud's** (each fails the same on db9ceb304):
  - words that name the Mac, Linux's own by design (`lib/platform.ts`):
    `attachments.spec.ts` › Settings › Storage counts the attachments…
    ("the system's trash"); `connections.spec.ts` › the API on while
    another app holds its port… ("this computer"); `where-made.spec.ts` ›
    a row made with Places on links… ("The system asks");
    `workspace-settings.spec.ts` › Settings › Workspace names the zone…
    ("your computer").
  - drawing measured in pixels: `map.spec.ts` › every place is a pin with
    its notes…; `text-fields.spec.ts` › fields of one size cut the same
    corner… (the same numbers on both builds); `workspace-menu.spec.ts` ›
    the tick lines up with the remove button… (the looking glass's ink).
  - timings: `settings-appearance.spec.ts` › the first opening after
    launch paints at once….
- **Any machine**: `connections.spec.ts` › an AI app reads the guide…,
  above.

Seen on Linux in screen captures, light and dark: the switcher, the
titlebar's buttons and the window's controls on one line, 26px down; the
settings window's round controls at its top right, its rail's first row
on the title's line.

## 2026-12-01, the window's controls on Windows and Linux

Branch `claude/wonderful-pascal-of8xsq`, on main at 9ed4e67: the Ports
workflow's screenshots (a5744d9), then `windowControls` (this commit). The
machine: as the first run's, Node 24 for the unit tests; the Linux build
packaged by `cloud-build.sh`.

**For the Mac's session, in short:**

- `e2e/window-controls.spec.ts` failed on the build before the fix (the
  overlay not visible) and passes after it. On the Mac it asserts only that
  there is no overlay: run it there once.
- Ran after the fix: `electron/main/platform.test.ts` (3),
  `src/styles/chrome-metrics.test.ts` and `surface-ratchet.test.ts` (14),
  `pnpm typecheck`, and `side-pane-tabs.spec.ts`: 5 of 7 pass, the two
  failures already this file's (below), the cloud's.
- Seen on Linux in a screen capture, light and dark: the three controls at
  the band's right end on the titlebar's line, their symbols in the theme's
  ink, the page beneath them. Windows' own is for the Ports run with
  screenshots, light and dark.

**The cloud's:** drawing measured in pixels, as before:
`side-pane-tabs.spec.ts` › the × and the names sit on their marks, light and
dark.
