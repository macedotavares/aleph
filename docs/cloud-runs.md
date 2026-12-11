# Runs in the cloud

What Claude Code sessions in the cloud ran, newest first, so the Mac's session
can join their results to its own (`docs/testing.md`, In the cloud). A run
holds for its commit: after a merge or a change, run it again. Times here are
the cloud's and say nothing of the Mac's; counts and pass or fail carry over.
Since 2026-12-02 a run changes the backlog itself, the issues of
`macedotavares/aleph-backlog` (`docs/backlog.md`), and names what it changed,
leaving nothing of the backlog for the Mac. Entries before that date stay as
they were.

Each run: the date, the branch and commit, the machine, what ran, how long it
took, and every failure sorted three ways:

- **Any machine.** It fails on the Mac too: the test or the code is wrong.
  These are the run's findings.
- **The cloud's.** It fails for a reason only the container has (a timing on
  a slower machine, root, no model, Linux's key names or drawing). Nothing to
  change; the Mac's run covers it.
- **To check on the Mac.** Linux behaves otherwise and the cause isn't known.
  Run the spec on the Mac before changing anything for it.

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
  (e1faf0d8).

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

- **At d8d5f5e** (before #111): `devices.test.ts -t "another device"` with
  `DEVICES_SEEDS=6`, five runs: 20 passed each, the two walks at six seeds
  (60 walks), about 2 min a run. #169's walk had failed about one run in
  ten, and #109 at seed 4; neither failed. `document.test.ts`, 71 passed.
  Their cause was fixed by 71eb423d (#1406): #108, #169 and #109 are closed
  by hand, with no commit of their own.
- **At 2fd456f** (#111): `devices-waiting.test.ts`, 5 passed; its first case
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

- **At 9258fd5** (#1380): `startup-layers.test.ts` and the style tests it
  touches (`surface-ratchet`, `building-blocks`, `primitive-classes`) and the
  two screens' own tests, 47 passed. E2E on a package of the change:
  `startup-screens.spec.ts` (6), `welcome.spec.ts`, `opening-card.spec.ts`
  and `opening-base.spec.ts`, 16 passed in all. The fade-out read by frame
  took 267 ms, and 118 ms under reduced motion.
- **At 339e0d3** (#72): `first-run.test.ts` (8, the two new cases among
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

- **At 1cc7ea6** (#1521), e2e on a Linux package of the change:
  `field-content-disc.spec.ts`, `required-fields.spec.ts`,
  `field-defaults.spec.ts` and `properties-anchor.spec.ts`, all passed once
  two cases were brought to the change. Then the specs that tag rows and
  open them: `at-key`, `drawn-caret`, `fields-picker`, `formula-rows`,
  `library-home`, `tag-menu`, `tag-names`, `title-row`, `undo-gestures`,
  `adhoc-properties`, `tag-authoring`, `tag-page` and `bullet-halo`: 171
  passed, 5 failed, 16.7 min. The three not explained by the list below,
  run again alone: failed again, each for its key.
- **At 77e6250** (#1477): `search-queries.test.ts` (2, and both fail with the
  check taken out), the shared check's own test (4), and twelve files that
  read searches, 139 passed; `search-unreadable.spec.ts` on a package of
  the change, passed.
- **At 2e5efdd** (#93): the companion's code in Emacs 29.3, run without a
  window over an agenda of a node with a Date value: the line reads the
  time, then "A film › screening"; with a `%b` prefix of the user's, the
  prefix stays and the name follows it; without the new code the line
  holds the time alone.
- **At 702d027** (#66): `alfred-log-search.spec.ts`, passed (3.1 s), with
  Python 3 from the container.

Sorted:

- **Any machine:** `title-row.spec.ts`, "the title's menu is the row's
  menu": the row's menu has Put under a new row and Unwrap (#143, #150,
  merged at 38bb081) and the title's has neither. Main's own, not this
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

- **At a6d6f0d** (#1237), e2e on a Linux package of the change:
  `bullet-click.spec.ts` (6), `collapse-all.spec.ts`,
  `collapse-others.spec.ts`, `bullet-halo.spec.ts`, `row-presence.spec.ts`
  and `one-commit-edits.spec.ts`: 30 passed, 1 failed, 2.1 min. The new
  case alone, three runs of three. On a package without the change, the new
  case failed twice (161 and 174 ms against 220), and a first open after a
  launch showed its rows in one frame in two of three runs (34, 35 and
  172 ms), which is why the case opens the row once first.
- **At 94d035b** (#179): the site's suite, 82 passed; astro check, 0 errors.
  The reader against the real backlog: 1,521 issues in about 21 s.
- **At cdae252** (#5): WorkspaceMenu, WorkspaceSetup, paste-step and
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

- **At 21e1266** (#1481): `paste-rows.test.ts` and `take-away.test.ts`,
  44 passed; then the 18 files that reach the paste and the clipboard
  (long-write, kept-index, org-writer, clippings, field-from-parent,
  file-nodes, origin, outline-edit, removed-rows, tag-children, trail-keep,
  write-line and the six History files): 452 passed, 1 expected fail (the
  listed `it.fails` case in kept-index, there before the change).
- **At eb015bd** (#80): asset-widths, trash-view, asset-links,
  reader-columns, document, devices, kept-index, workspace-files,
  walk-paths, workspace-index and writer-role: 314 passed, 1 expected fail,
  1 failed (writer-role's #1435 case, #1489, before its fix), about 3.7 min.
- **At 4ae460e** (#1489): the #1435 case alone three times, 3 passed; then
  writer-role, role, base-wait and devices-seeded-apart: 71 passed. A bisect
  of the case alone, in a second checkout, from 29e71269 to eb015bd: first
  failing commit 58a02013, every run.

Sorted:

- **Any machine:** writer-role's #1435 case, fixed in the test at 4ae460e
  (the case checked a passing moment of the role; macedotavares/aleph-backlog#1489).
- **To check on the Mac:** the #1435 case and #80's new case, on the Mac's
  FSEvents watch, after the merge.

## 2026-12-10, the rows' toolbar (#112) and new since you last looked (#132)

Branch `claude/ecstatic-hamilton-n6gj8c`. The machine: the cloud's
container, Linux, Node 24 first on the `PATH`, Electron 44.12.1, Linux
packages of the working tree as committed at dc3d66f and at 05e8204. What
ran: the two new spec files and the specs beside what they touch, 51 tests
in 18 files, about 6 min, with the unit test `lib/new-results.test.ts`
(7 passed).

- **At dc3d66f** (the rows' toolbar): `rows-toolbar.spec.ts` (3),
  `selection.spec.ts` (10), `selection-toolbar.spec.ts` (3),
  `rows-clipboard.spec.ts` (8), `quick-look.spec.ts` (2),
  `selection-indent-frames.spec.ts` (1), `collapse-others.spec.ts` (1):
  27 passed, 1 failed.
- **At 05e8204** (new since you last looked):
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

Branch `claude/ecstatic-hamilton-n6gj8c`, at cdc2b01 (macedotavares/aleph-backlog#141,
the window's tabs and the side pane back at launch). The machine: the
cloud's container, Linux, Node 24 first on the `PATH`, Electron 44.12.1, a
Linux package of cdc2b01. What ran: the 61 spec files that relaunch, open a
tab or walk a section, 357 tests, in 47.0 min: 322 passed, 35 failed. Each
failure not on the whole suite's list (2026-11-24, below) ran again on a
package of 6cd13ed, the commit before, and on one of 501cf4f.

Sorted:

- **Any machine, #141's, fixed in the specs here:** `history-view.spec.ts`,
  "a page as it was"; `leaner-files.spec.ts`, "a day's drawer holds its id
  alone"; `spellcheck.spec.ts`, "the editors check spelling only once the
  switch is on"; `undo-gestures.spec.ts`, "a tag typed into a hoisted title
  comes off". Each relaunched on a hoisted page or another section and then
  read the section's top: the window's tab now comes back on the page it
  showed, so each goes to the page it reads first. All four pass with the
  fix, on a package of 501cf4f with #146's change beside it.
- **On the whole suite's list already:** 26 of the 35.
- **Fail at 6cd13ed too, before #141:** `graph-drag.spec.ts`, "a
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
macedotavares/aleph-backlog#1465), on 8b188ec and 6052a51, then 101e525. The
machine: the cloud's container, Linux, Node 24 first on the `PATH`, Electron
44.12.1. The specs ran against a Linux package of a08ca84, whose app code is
the commits': the change is the specs' and their harness's alone. They ran in
four chunks, a log each, after a container restart stopped the first attempt.
Each spec file with a failure not on the list below ran again as it was at
0d3f135, without the change, against the same package.

What ran:

- **Type check and lint:** `tsc -p e2e`, eslint and knip over the changed
  specs and the harness's new files: clean.
- **E2E (79.3 min):** the 158 specs of parts 2 and 3 the change touched, 644
  of 687. Without the change (2.8 min): seven files, 16 of 28. The two new
  files alone (1.7 min): 8 of 14. With 101e525: keep-page's and map's first
  failing cases, twice each, 4 of 4.

Failures, 43:

- **Any machine.** Two, the change's, fixed in 101e525: keep-page.spec.ts's
  "a page kept from its link…" and map.spec.ts's "every place is a pin…".
  8b188ec had given both the harness's default date, since their own showed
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
macedotavares/aleph-backlog#1464), on f1f8392. The machine: the cloud's
container, Linux, Node 24 first on the `PATH`, Electron 44.12.1. The specs
ran against a Linux package of a08ca84, whose app code is the commit's: the
change is the specs' and their harness's alone. The five spec files with a
failure not on the list below ran again as they were at 0d3f135, without the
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
macedotavares/aleph-backlog#1463), on 2e47d7d. The machine: the cloud's
container, Linux, Node 24 first on the `PATH`, Electron 44.12.1. The e2e
specs ran against a Linux package of the change, and the four that failed
ran again against ce52d45's package, without it.

What ran:

- **Unit tests:** settings-layout.test.ts and SettingsPane.test.tsx, 50 of
  50. With a hand-written fold put back in a section, the layout test fails
  again (1 of 38), as RA5 asks.
- **E2E (1.7 min):** where-made, sidebar-recent and command-palette, the
  specs that open the two folds: 10 of 14.

Failures:

- **Any machine.** None found.
- **The cloud's.** All four fail the same way on ce52d45, and each is listed
  in an earlier run: command-palette.spec.ts's "Cmd+K lists the actions with
  their keys, and runs one" and "every command with keys is in the palette"
  (Linux's key names), where-made.spec.ts's "a row made with Places on links
  to where it was made" (words that name the Mac) and "Settings says when the
  system can't tell where you are" (macOS's own).
- **To check on the Mac.** None.

## 2026-12-08, #1452: Electron 44.12.1

Branch `claude/dazzling-lovelace-ms6ju3` (the working note
macedotavares/aleph-backlog#1461), on 1cf4bf9. The machine: the cloud's
container, Linux, Node 24 first on the `PATH`. The e2e specs ran against a
Linux package on Electron 44.12.1, built in the session's scratchpad; the one
that failed was run again on it and on group N's package, on 44.3.0.

What ran:

- **Unit tests:** none. Vitest runs under Node, not Electron, so the bump
  doesn't reach them.
- **Audits:** `pnpm audit:deps` and `pnpm audit:osv` each find 5 known
  advisories no longer reported (Electron 44.3.0's four, and one the list held
  already), and 7 the list doesn't hold, in tar and glob under
  electron-builder and Vitest's coverage, the same on 1cf4bf9's lockfile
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
macedotavares/aleph-backlog#1460), on e7fa0e6. The machine: the cloud's
container, Linux, Node 24 first on the `PATH`. The e2e specs ran against a
Linux package of the change, built in the session's scratchpad, and the three
that failed were run again against a package of e7fa0e6 without it.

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
- **The cloud's.** All three fail the same way on e7fa0e6, and each is
  listed under 2026-12-02's run: undo-gestures.spec.ts's "a deleted word
  comes back" and "a value's text edited is put back" (the Mac's text keys),
  and block-notes.spec.ts's "a row's note starts where its text starts, past
  a task's box" (drawing measured in pixels).
- **To check on the Mac.** None.

## 2026-12-08, CH3 group M: the request threads' one supervisor

Branch `claude/dazzling-lovelace-ms6ju3` (the working note
macedotavares/aleph-backlog#1458), on main's cb55c8d. The machine: the
cloud's container, Linux, Node 24 first on the `PATH`. The e2e specs ran
against a Linux package of the change, built in the session's scratchpad, and
the one that failed was run again against a package of cb55c8d without it.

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
  three times of three with the change and twice of two on cb55c8d without
  it, so the change doesn't cause it. Filed as
  macedotavares/aleph-backlog#1459.

## 2026-12-03, #1299's five items: the fused build and the new tests

Branch `claude/optimistic-clarke-7d2xpd` (the hand-off
macedotavares/aleph-backlog#1299, the working note #1300), on main's
d3e7003. The machine: the cloud's container, Linux, Node 24 first on the
`PATH`; the e2e specs ran against a Linux package of 7c8c0dd built with
`scripts/cloud-build.sh` in the session's scratchpad, under `xvfb-run`.

What ran:

- **#122, the fuses (7c8c0dd).** The package's fuse wire, read with
  `getCurrentFuseWire`, holds each fuse in the state electron-builder.yml
  sets. welcome.spec.ts 2 of 2, opening-card.spec.ts 2 of 2 (its first case
  takes 1.1 min by design), packaged-app.spec.ts 3 of 4. A build with
  `enableNodeCliInspectArguments` off as well: welcome.spec.ts and
  packaged-app.spec.ts time out at 90 s at launch; that build with the one
  fuse flipped back on passes welcome.spec.ts 2 of 2.
- **#1278 (b012939):** connections.test.ts and connection-tools.test.ts, 36
  of 36.
- **#1288 (120f76f):** `vitest run` in packages/embeddings, 15 of 15.
- **#1283 (a337ef2):** its 21 test files, 385 of 385.
- **#1284 (9d47243):** its 15 test files, 189 of 189.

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
the working note #1270): the trace on main's e69ee46, the check on f58fd64.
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
walk's first yield. f58fd64 turns the loop after every test, and the run on it
had no unhandled error and no call timed out. Its one failure is #169's, whose
cause is #108's, on any machine. e54e0ab makes the two walks that still held a
worker past half a minute yield.

**The backlog, changed by this run:** #1268 (`in-progress`, its `Status:`;
closed by the merge); the working note #1270, closed; comments on #169 and on
the hand-off #1269.

| What | Time | Result |
|---|---|---|
| The desktop suite, whole, on e69ee46, instrumented | 31 min (1,835 s) | 3,971 tests: 3,949 passed, 2 failed, 20 skipped; 1 unhandled error, the timeout (40 calls) |
| The same on f58fd64 | 31 min (1,834 s) | 3,973 tests: 3,952 passed, 1 failed, 20 skipped; no unhandled error, no call timed out |
| devices' "write apart" (seed 0) alone, 8 times with the turn after each test and 8 without | about 20 s each | failed once in 8, either way |

**Any machine.**

- `electron/main/document/devices.test.ts` › another device (EA13b) › write
  apart and take each other's, and read the same (seed 0), on f58fd64: round
  27, b's own document lacks a director's value line that b's index holds.
  This is #169, traced on 2026-12-02 to #108's cause. It fails about one run in
  eight, the turn after each test or not, since the ids hold the time and
  random bits.

**The cloud's**, on e69ee46, each fixed on the branch:

- `electron/main/services/value-labels.test.ts` › the catch-up's 50 ms
  bounds: on the Mac alone since 811a858 (`onTheMac`).
- `electron/main/services/place-pins.test.ts` › keeps its counts equal to a
  count from scratch over a walk of writes: past its 20 s bound beside a
  second worker; a minute since f58fd64.
- The unhandled `Timeout calling "onTaskUpdate"`: f58fd64.

The longest a worker's loop was held on f58fd64, the tests that fake the clock
left out (their clock moves the monitor's): row-facts' walk 55 s and reload's
"after random edits, a few at a time" 37 s (both yield since e54e0ab),
place-pins' walk 23 s, org-writer's large save 16 s.

## 2026-12-03, the full desktop unit suite, a trial for test checks' option A

Branch `claude/unit-run-trial`, on main's 5eec71b, changing nothing but this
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

Branch `claude/awesome-allen-2r5a7j`, on main's 6b08588: the plan in e73f413,
step 1 in e83dd0d. The machine: the cloud's container, Node 24, GNU Emacs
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

Branch `claude/blissful-mendel-3zlgml`, on main's c3ccb1e: part 1 in bc70d60,
part 3 in b637135, part 2 in b94d77b. The machine:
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
in 6 to 10 s here; it does the same at main's c3ccb1e. Nothing to change.

**To check on the Mac.** None.

## 2026-12-02, the tests that failed on main

Branch `claude/fervent-pascal-qaxm74`, on main's faa3c50: 68f1f2d, 342ccb2,
1c73363, 1983c15, b6a6d6c and this commit. The machine: the cloud's
container, Node 24 for the unit tests, the Linux build packaged by
`cloud-build.sh`.

**For the Mac's session, in short:** five backlog items closed by these
commits (#165, #171, #153 with #170, #154), one found done already (#161,
by e5710bc), and #169 reproduced and traced to #108's cause, which needs
its plan (below). One fix is in the app:
a view settled by Delete for good now names its row in the change set
(1983c15). The rest are tests. Nothing to rebuild for the user's Aleph
beyond the next ordinary rebuild.

**The backlog, changed by this run:** `Status:` comments on #165, #171,
#153, #170 and #154 (each closes with the merge); #161 closed by hand;
findings on #169 (left open) and #108; on the board, the cautions #1218
(a read-only attach reads a stale list) and #1219 (no gitleaks in the
cloud), and the report #1220.

| What | Time | Result |
|---|---|---|
| `e2e/connections.spec.ts` | 21 s | 2 passed; the port test fails as listed under 2026-12-01 ("this computer") |
| `e2e/continuous-calendar.spec.ts`, before and after 1c73363 | 60 s | before: "ahead, every day for a week" failed (-1); after: 16 passed |
| `change-sets.test.ts`, before and after 1983c15 | 36 s | before: V1 failed at "its group field deleted for good"; after: 36 passed |
| The 24 files that read change sets or write views, and `document.test.ts` with `org-writer.test.ts` | ~6 min | all passed but one (below) |
| `semantic-documents.test.ts`, bisected along main's first parents from e36dab6 | ~3 min | first bad 6310e66; 33 passed after the re-pin |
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
  1983c15. A timing, the Mac's to judge.

## 2026-12-01, FX1, the formula language

Branch `claude/brave-wright-d12wop`, the tree of the commit that ships FX1
(it adds this entry), on main's 47effd7. The machine: the cloud's container,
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

Branch `claude/wonderful-pascal-of8xsq`: 420674700 (D143) and this commit,
on main at 47effd7 with the overlay's c3350558e before them. The machine:
as the first run's, Node 24 for the unit tests; the builds packaged by
`cloud-build.sh`'s steps, c3350558e's in a worktree, to compare.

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
  items: the window's controls on Windows and Linux (c3350558e) and the
  chrome off the Mac (420674700). Neither was in the backlog.
- One finding on any machine, not this work's: `connections.spec.ts` ›
  "an AI app reads the guide…" counts 21 tools; there are 22 since
  b0c94c17d (`workspace_guide`). It fails on c3350558e too.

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
- **The cloud's** (each fails the same on c3350558e):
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

Branch `claude/wonderful-pascal-of8xsq`, on main at 47effd7: the Ports
workflow's screenshots (421397a), then `windowControls` (this commit). The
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

## 2026-11-24, fields-as-rows Part 2

Branch `claude/properties-outline`, main merged at 67084d8, then Part 2's
steps 5 to 10 (4f3544b to b6854a2), the specs that read values from the
outline (7b62899), and main's c49bd85 merged (e767785). The machine: as
the first run's, Node 24 for the unit tests.

**For the Mac's session, in short:**

- Part 2 passes every check the cloud can run but its known failures: the
  unit files each step touched and the held walks, the value specs (323
  tests) and the three of Verification 2, and Verification 3 in Emacs 29.3
  on the corpus as Part 2 writes it.
- One failure on any machine that isn't Part 2's: `search-criteria.spec.ts`,
  "a property clause picks from the options and the values in use", fails
  on the merge commit's build too: the picker lists "This node" and "This
  node's parent" before the options, which the spec doesn't expect.
- Main's c49bd85 is merged here: with it `reload.test.ts` passes whole, its
  "retitle" failure the test's.
- Left for the Mac: Verification 4 to 7 (efficiency, the conversion's dry
  run, the phone, bytes and timings), Verification 3 on a grown copy of the
  workspace, and every timing below.

### Unit tests and type checks

| Run | Code | Result |
|---|---|---|
| After the merge: `@aleph/org`, load-version, reload, kept-index, org-writer, document, live-reload, found-reload, long-reload, property-values-roundtrip, open-workspace | 67084d8 | org 273 passed; desktop 291 passed, 2 failed |
| Steps 5 and 6: the 61 files they touch | 026309c | 787 passed, 5 failed |
| Step 7: labels-catch-up, labels-steps, kept-index, load-version, save-away, save-job, value-labels | 6338a0f | 97 passed, 1 failed |
| Step 7: org-writer, labels-catch-up, labels-steps, reload | 6338a0f | 144 passed, 2 failed |
| Step 8: devices, document, role, store, writer-role, value-times, load-version, kept-index | a47987b | 150 passed |
| Step 9, its corpus with a shape since dropped: load-version, kept-index, properties-outline, snapshot-format, folder, clone-repairs, semantic-eval, reload | 61bd629's first version | 129 passed, 1 failed, 1 skipped (no model) |
| `@aleph/org`, the whole package | b6854a2 | 278 passed |
| `pnpm typecheck`: org, shared, desktop | b6854a2 | clean |
| The held walks, three files a run: org-writer, change-sets, document | b6854a2 | 130 passed |
| save-job, reload, kept-index | b6854a2 | 138 passed, 1 failed |
| labels-catch-up, labels-steps, devices | b6854a2 | 52 passed |
| The corpus's: properties-outline, snapshot-format, folder, clone-repairs, load-version | b6854a2 | 17 passed |
| reload, main's c49bd85 merged | e767785 | 76 passed |

Every failure is known:

- **The test's, fixed on main:** `reload.test.ts`, "by file, after one
  edit: retitle" (seed 1, then seed 6 once the corpus grew), and the deeper
  walk's seed 290 while it lasted. Part 1 filed it apart as an older fault
  of the reload; main's c49bd85 shows it was the walk's fresh copy, loaded
  without the note of renames behind. Merged, `reload.test.ts` passes
  whole.
- **The cloud's:** `value-labels.test.ts`, a catch-up step under 50 ms (89 ms
  here); `open-workspace.test.ts` and `workspace-trash.test.ts`, root reads a
  file `chmod 000` made unreadable.

### E2E

| Run | Build | Result |
|---|---|---|
| The value specs before they read the outline: a first look | 026309c | 137 passed, 32 failed |
| The same 9 files' failures on the merge commit's build, to sort them | 67084d8 | 50 passed, 7 failed |
| Every spec that reads values or fields from the files, and row-consistency, tags-and-properties, emacs-file and task-repeat: 46 files | 6338a0f | 289 passed, 34 failed |
| The 34 again, after the specs' fixes (by title where a spec's lines moved) | b6854a2 | 8 pass, 26 fail |
| keep-page's first test, 3 times on each build | 67084d8, b6854a2 | 2 of 3, 3 of 3 |

The three of Verification 2 are `properties-outline.spec.ts` (a value's edit
time through a rebuild from the files; a property renamed, its holders'
headings catching up) and `live-reload.spec.ts`, "a value heading typed into
a Properties outline by hand is read as the row's value".

The 34, sorted:

- **Fixed in the specs since (8):** keep-page's Address and the address it
  keeps as its value's own heading; live-reload's and properties-outline's
  new tests (a key the table shows capitalized, a node's fields opened in
  place); undo-gestures' values and outline read from the file (3);
  value-children's rows under a value and where-made's place, by their
  levels.
- **On the merge commit's build too, not Part 2's (7):** row-consistency
  (2) and values-nodes (4; the Mac's run of the merge's branch failed two of
  them, so two may be the cloud's), and search-criteria (above).
- **The cloud's, on the first run's lists (19):** keys the two systems read
  otherwise (attachments 4, undo-gestures 2, value-children's Shift+Tab),
  macOS's own (attachments' Clean up, where-made's Location Services), no
  model for search by meaning (connect-trail 2, related-blocks 2), what the
  container can't fetch (the Map 3), drawing measured in pixels
  (inverse-relations, the Map's names, pill-row-box).
- keep-page's page line, waited for 10 s while the picture is captured,
  missed once in three on the merge commit's build under load: the cloud's.

### Emacs (Verification 3)

`emacs -Q` 29.3, installed in the container, on the corpus loaded and
rendered by Part 2's writer (9 files, 138 headings): every file opens and
parses; the agenda lists a Date value on its day, at its time, with no words
(its title is the stamp alone); with the companion of
`docs/plans/emacs-org-file.md`, `rating>3` and `crew={Lena}` match and Org's
column view lists the screening's properties, loaded with and without
`lexical-binding`. The appendix's helper as written recursed without
`lexical-binding`; the companion advises `org-cached-entry-get` as
`org-entry-get` is. A grown copy of the workspace is the Mac's.

## 2026-11-24, the first run

Branch `claude/laughing-faraday-ckuyyi`. The code under test is main's
b5cb7da: the branch's commits change specs, docs and the build script, not
the app. The machine: 4 cores of a 2.1 GHz Xeon, 16 GB, Linux, as root.

**For the Mac's session, in short:**

- Three failures on any machine, each a test left behind by a change:
  `take-away.test.ts` and `list_rows` (a13d682), the site's halo test and
  928e1ad, `adhoc-properties.spec.ts` and 38db98d's "node".
- Four e2e failures to run on the Mac (E2E, To check on the Mac).
- Two findings for a port to Linux or Windows, nothing to do for the Mac:
  the semantic kernel's relaxed SIMD sums wrongly on x86, and a binding of
  Ctrl alone never matches where Ctrl is the command key.
- Before the branch reaches main, on the Mac: a few specs that press Cmd
  (`at-key`, `undo-gestures`), and `welcome` and `workspace-vault`, which
  launch the app their own way; and after a `pnpm package`,
  `app.asar.unpacked/node_modules/onnxruntime-node/bin/napi-v6/` holding
  `darwin` alone, since the exclusions moved under `mac.files`.

**Checked on the Mac, 2026-11-24 evening** (main at a901e60e, a scratch build):

- The Mac's build packed the whole folder once the exclusions moved under
  `mac.files` (src, electron, e2e, audit and scripts: 1,407 files, 12.6 MB
  more in `app.asar`): a platform's list holding exclusions alone packs
  everything. a089be9a repeats the top-level list in `mac.files`; the bundle
  then holds main's files exactly, onnxruntime's `darwin` alone.
- Fixed: `take-away.test.ts` (94350314) and `adhoc-properties.spec.ts`
  (a901e60e). The site's halo test is open, with the site.
- Pass on the Mac: `at-key`, `undo-gestures`, `selection`, `rows-clipboard`,
  `mac-text-keys`, `custom-shortcuts`, `history`, `progressive-expand`
  (126 tests), then `welcome`, `workspace-vault`, `adhoc-properties` and the
  four below (36). The four are the cloud's.

### Unit tests and type checks

| Run | Took | Result |
|---|---|---|
| Desktop, `pnpm test:guarded --full`, Node 22 | 37 min, one worker | 3,144 passed, 51 failed, 18 skipped, of 3,213 |
| The 9 failing files again, Node 24 | | 113 passed, 11 failed |
| `@aleph/org` | 7 s | 264 passed |
| `@aleph/shared` | 9 s | 278 passed |
| `@aleph/api` | 1 s | 1 passed |
| `@aleph/embeddings` | | no test files (vitest exits 1 when it finds none) |
| `@aleph/site` | 9 s | 79 passed, 1 failed |
| `pnpm typecheck`, every package | 24 s for the desktop | clean |

40 of the desktop's 51 failures were Node 22's: it has no `Float16Array`,
which the semantic store uses (`indexer.test.ts`, `vector-store.test.ts`).
Under Node 24, the Node Electron 44 runs, they pass. The setup script says
so. The other 11:

**Any machine (2):**

- `services/take-away.test.ts`, "reads every table of the index it must":
  `list_rows`, added by a13d682 (2026-11-22), is in none of the test's three
  lists of tables (owned, kept from those, elsewhere).
- `packages/site`, `test/glyphs.test.ts`, "draws the halo as the app does":
  928e1ad made the app's halo a `<span>` with a conic gradient, and the test
  still reads an SVG circle from `BulletShape.tsx`. The site's halo follows
  the app's, or the test goes.

**The cloud's (9):**

- Timings on a slower machine, with the e2e suite running beside them:
  `services/value-labels.test.ts` (a step under 50 ms: 85 and 99 ms here),
  `services/place-pins.test.ts` and `src/lib/map/clusters.test.ts` (seeds 1
  to 3; walks past vitest's 5 s). A unit test that asserts milliseconds is
  the Mac's.
- Root: `workspace-trash.test.ts`, "replaces an unreadable file", and
  `open-workspace.test.ts`, "unreadable: the index stands". Both make a file
  unreadable with `chmod 000`, which root reads anyway.
- x86: `semantic/kernel.test.ts`, "the relaxed build", and two of
  `semantic/vector-store.test.ts` (the index's rows, a search ranked as a
  float search). The kernel's relaxed SIMD dot product is one the standard
  lets differ by processor, and on x86 it gives other sums (-63,314 for
  -7,762). On Apple silicon it's right. **For a port:** search by meaning on
  an Intel or AMD machine would rank wrongly until the kernel picks the
  standard build there.

### E2E

| Run | Took | Result |
|---|---|---|
| The whole suite at 09c2930, one runner, a second beside it for the last 81 files | 1 h 31 min | 869 passed, 117 failed, 13 skipped, of 999 |
| The 117 again at 5358305, the Graph's WebGL and History's git found | 41 min | 44 of them pass |
| **The result** | | **913 passed, 73 failed, 13 skipped** |

About 7 s a test on one runner. Three fixes went into the specs on the way,
none of which changes the Mac's run: the Cmd key as `ControlOrMeta`
(2a795b9), the window shown on Linux (09c2930: hidden, it painted no frame
and every screenshot timed out), and software WebGL on Linux with History's
git where a Linux build keeps it (5358305: without WebGL the Graph and the
Map never drew).

The 73, by why they fail. The Mac's own last full e2e run isn't recorded
here; its next one confirms the calls.

- **Any machine, 1.** 38db98d's copy says "on 1 task node", and
  `adhoc-properties.spec.ts` still expects "task block".
- **To check on the Mac, 4.** The cause isn't known: a tooltip in the Graph's
  corner 41 px out, a text drag past a line's start (`selection.spec.ts`,
  already flaky on the Mac: EA15b part 2d, one failure in four), the Graph's
  search field not taking focus from the keyboard, and the Trash's scroll.
- **The cloud's, 68.**
  - Linux's key names, 9: the app shows "Ctrl+Alt+Space" for "⌃⌥Space".
  - Keys the two systems read otherwise, 16: Cmd+arrows go to a line's ends
    on the Mac and by word on Linux; Option+arrows, Alt+Backspace, a
    character typed with Option, Ctrl's Emacs keys. Each of these specs
    presses such chords; not each failure was traced to its chord.
  - Ctrl+Tab, 3. **A finding for a port:** on Linux and Windows Ctrl is the
    command key, so `eventMatches` (`src/lib/keymap.ts`) never matches a
    binding of Ctrl alone, and Ctrl+Tab steps no tab there.
  - No model for search by meaning, 7: huggingface.co is refused.
  - macOS's own, 3: `chflags`, Location Services' settings, the global key of
    quick capture.
  - What the container can't fetch, 4: the Map's built-in world (3) and the
    spell checker's dictionaries.
  - Timings, 6: over their bounds on a slower machine drawing WebGL in
    software (the Graph's frames and levels, a theme's fade, the accent strip
    warmed in idle time, the emoji panel).
  - Drawing measured in pixels, 20: the virtual display draws at 1× where the
    Mac draws at 2×, with Linux's fonts and software WebGL (caret, ink,
    corners, halo, a row's layout).

**For the next cloud run:** a failure on the list below is known; one that
isn't is new, and is the run's to report.

#### Any machine

- adhoc-properties.spec.ts › is offered as Create property from …, and picking it binds (fixed, a901e60e: a later run that shows it reports it)

#### The cloud's: checked on the Mac, where they pass

- graph-drag.spec.ts › a tooltip over a node at the bottom-right corner stays inside the window
- graph-drag.spec.ts › a drop saves its dragged node and what lies under it, leaves a neighbour’s place out of the files until the close, and loses no place across a relaunch (#1459, not yet checked)
- graph-preview.spec.ts › Alt over a node shows its first level, the pointer in the preview keeps it, Escape closes it, and its bullet opens the node (not yet checked)
- selection.spec.ts › a text drag past its line's start stays the text's, and one into the next row sweeps rows
- text-fields.spec.ts › the corner holds when the keyboard focuses a control: the Graph's field and a title bar button
- trash-scroll.spec.ts › scrolling up the Trash moves only up, and reaches its top

#### The cloud's: Linux's key names

- command-palette.spec.ts › Cmd+K lists the actions with their keys, and runs one
- command-palette.spec.ts › every command with keys is in the palette: a level of the outline expands from it
- custom-shortcuts.spec.ts › new keys for Bold run it, the old ones do nothing, and a relaunch keeps them
- custom-shortcuts.spec.ts › keys another action had move, and it says so
- expansion-guard.spec.ts › a step past 1,000 rows asks, and Cmd+Opt+→ again takes it
- expansion-guard.spec.ts › Hoist into this row opens the caret's row as its page
- open-elsewhere.spec.ts › Shift inside the side pane opens the node in the main view, and the pane’s menu offers it with ⇧
- open-elsewhere.spec.ts › a result in Cmd+F opens to the side with Shift, in a new tab with Cmd, and the panel lists the keys
- quick-capture.spec.ts › the global key is held, and Settings › Shortcuts gives it others

#### The cloud's: keys the two systems read otherwise

- attachments.spec.ts › copying a chip keeps the link, and pasting it lands live
- attachments.spec.ts › Enter on a selected chip is the click, and a split between chips never duplicates
- attachments.spec.ts › two chips traverse left to right and back, and both dress while open
- attachments.spec.ts › a text selection lays its band over the chips and links it covers, and Cmd+A selects a pill
- cut-links.spec.ts › cutting text that holds a pill keeps the link, undoes, and pastes live
- mac-text-keys.spec.ts › ↓ at the end of a two-line row's first line goes to its second line, and ↑ from there leaves it
- mac-text-keys.spec.ts › Opt+↑/↓ go by paragraph, a row being one
- mac-text-keys.spec.ts › Ctrl keeps the Mac text keys: Ctrl+F moves the caret, Ctrl+K and Ctrl+Y cut and paste back
- pill-backspace.spec.ts › Delete from the start takes a leading space before the pill
- progressive-expand.spec.ts › Cmd+←/→ move the caret to the ends of the line and expand nothing
- readier-input.spec.ts › @ typed with Option on an empty day's + row opens the mention list in a new row
- selection-toolbar.spec.ts › a mouse selection brings the toolbar, its buttons style it, and highlight splits around a pill
- title-format-keys.spec.ts › in a hoisted title Cmd+B and Cmd+E style the selection, and Clear formatting takes both off
- title-paste.spec.ts › a multi-line paste into a title joins its lines with spaces and drops leading spaces
- typing-survives-switch.spec.ts › a hoisted title typed and left by Cmd+1 keeps its text
- undo-gestures.spec.ts › a deleted word comes back
- undo-gestures.spec.ts › a value's text edited is put back
- value-children.spec.ts › Shift+Tab on a value in the Properties table rings and stays; ← at its start goes to the field's name

#### The cloud's, and a finding for a port: Ctrl+Tab

- tabs-and-windows.spec.ts › a row opens in a new tab; each tab keeps its view; Ctrl+Tab steps; × closes
- tabs-and-windows.spec.ts › a tab fades in as it comes, and the tabs after a closed one move up as it fades
- tabs-and-windows.spec.ts › a tab drags to a new place, and the drag is no click

#### The cloud's: no model for search by meaning

- connect-trail.spec.ts › a path by meaning beside what you wrote; once that is gone, Answer again shows the closest by meaning, marked
- connect-trail.spec.ts › Connect…’s picker finds Y by meaning, as Cmd+F does
- global-search.spec.ts › meaning finds a note that shares no word with the query
- global-search.spec.ts › a result marks the words it shares with the query, and a result by meaning alone marks none
- related-blocks.spec.ts › a page lists what is near it in meaning and tied to it by nothing, and Copy Link copies a link
- related-blocks.spec.ts › a page filed in the Library lists a tagged item filed beside it, and leaves out the row beside it under the Notebook
- search-meaning.spec.ts › a meaning clause finds the closest block, and the list completes as the index does
- semantic-index.spec.ts › indexes the workspace, finds by meaning, keeps up with an edit, and outlives a relaunch

#### The cloud's: macOS's own

- attachments.spec.ts › Clean up moves every file it can, counts again, and offers Finder for a file the system kept
- quick-capture.spec.ts › a draft lands at the end of today on Enter, and nothing of it before
- where-made.spec.ts › Settings says when the system can’t tell where you are, and where to allow it
- where-made.spec.ts › a row made with Places on links to where it was made, shown on its page

#### The cloud's: what the container can't fetch

- map.spec.ts › the Map draws the built-in world, asks once, and reaches the web only after a yes
- map.spec.ts › the credit unfolds and folds, its words centred on its glass, in both themes
- map.spec.ts › with no network, an area never seen draws its coast cut from the built-in world, and the credit says Offline
- tag-wave.spec.ts › a word the spell checker marks takes the band as the words around it do

#### The cloud's: timings

- graph-frames.spec.ts › a zoom burst and hover hops on 300 nodes keep their frames in budget
- graph-levels.spec.ts › a large first layout shows its summary first, names its progress, and ends with every node placed and kept
- graph-levels.spec.ts › a switch flipped during the levels lays out every node it shows, and the layout ends
- settings-appearance.spec.ts › the first opening after launch paints at once: the accent strip is warmed in idle time
- tag-chip-hover-motion.spec.ts › under reduced motion the travel and the scale stop and the fades stay at quick
- theme-switch.spec.ts › a theme switch fades the whole window at once over slow, and the native theme follows under its cover
- workspace-settings.spec.ts › the emoji panel opens whole at the first click, with Recent, its tabs and the tone you picked

#### The cloud's: drawing measured in pixels

- block-notes.spec.ts › a row's note starts where its text starts, past a task's box
- bullet-halo.spec.ts › a folded row's halo is a seamless oklab gradient through its tags' colours
- button-ink.spec.ts › the small buttons stand on the centre of their neighbour, both themes
- caret-look.spec.ts › is drawn 2.5px and rounded in the accent, breathes, and holds still while you type
- caret-look.spec.ts › a pill draws the same caret
- caret-look.spec.ts › is 3px at 1×, and re-centres on its boundary when the density changes
- corners.spec.ts › a field, a button, a chip, a menu and the Cmd+F modal are squircles; a switch and a clear wash stay round
- drawn-caret.spec.ts › is as tall as the selection band, on a row, beside a pill, in code, a note, the title and a field
- device-take-line.spec.ts › a large change from another device shows a quiet line while the window stays editable (a key typed lands; no Cancel, no bar; the capital on the pill’s middle in both themes; the pill rises and leaves by frame)
- graph-glass.spec.ts › the graph's panel is frosted from the first frame of each opening, in the light theme
- graph-glass.spec.ts › the bars frost the Graph from the first frame of a fade into it and out of it, and every step of the way out, in the dark theme
- graph-glass.spec.ts › the bars frost the Map from the first frame of a fade into it and out of it, and every step of the way out, in the dark theme
- graph-glass.spec.ts › the graph's panel is frosted from the first frame of each opening, in the dark theme
- inverse-relations.spec.ts › a field on two tags sets each one’s heading and switch apart, and the value lists them apart
- map.spec.ts › a name the map writes under a pin hides while the pin covers it, and shows once it has room
- pill-row-box.spec.ts › a one-line pill row's box sits centred on its bullet and on its text: a field's name, a row, a tagged row
- pill-row-box.spec.ts › with the caret beside a pill row, no ring: its text breathes, and right of it the caret stands after its tags
- row-layout.spec.ts › the caret stands as far from the first tag in an empty row as after text, emptied by typing too
- row-layout.spec.ts › the caret centres on its chip and its bullet in a tagged row, with text, empty, and a task
- side-pane-tabs.spec.ts › the × and the names sit on their marks, light
- side-pane-tabs.spec.ts › the × and the names sit on their marks, dark
- sidebar-sections.spec.ts › the Notebook row draws a notebook icon centred on its label
- tag-chip-hover-motion.spec.ts › the fill, the icon and the cross animate between the two states, in and out (light)
- tag-chip-hover-motion.spec.ts › the fill, the icon and the cross animate between the two states, in and out (dark)
- tag-name.spec.ts › the # menu lists each tag by its icon and name, the icon on the name’s line
- text-fields.spec.ts › fields of one size cut the same corner, read from the pixels
- today-marker.spec.ts › today's marker stands centred on its date's line, on the page and on the Calendar's heading
- web-embeds.spec.ts › a web link's pill shows its site's icon once a preview has shown from its site, and none is read before
- workspace-settings.spec.ts › a name and an emoji set in Settings show in the switcher and the title, and outlive a relaunch
- workspace-menu.spec.ts › the tick lines up with the remove button, and Show in Finder reveals the file
