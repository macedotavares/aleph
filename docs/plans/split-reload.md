# Splitting `org-sync/reload.ts` and `reload.test.ts` (CH3 step 4, backlog #78)

**Shipped 2026-12-08 and 2026-12-09**, steps 1 to 9. Step 9 landed on 2026-12-09, after three hours with no edit to `session/*`: the five importers take their names from the new modules and `reload.ts` is gone. The text below records the state at step 8.

Steps 1 to 8 (2026-12-08), from `40fab8d5` to the commit that adds
this line. Step 9 (the held importers) is parked: `session/*` and
`reload-rebuild.test.ts` are held by the save-path session (board note 1383,
and `docs/plans/folder-reads.md`, which edits `session/reload.ts`,
`session/watch.ts`, `session/outside.ts` and `reload-rebuild.test.ts`), so
`reload.ts` stays, 9 lines of re-exports. What brings step 9 back: that
session's release; then `session/reload.ts` takes `reloadByFiles`,
`reloadByFilesLong`, `textsInPart` and the types from `reload-files.ts`,
`reload-parts.ts` and `reload-types.ts`, `session/watch.ts` takes
`NEVER_IN_PART`, `session/outside.ts` `partStands`, `session/swap.ts`
`reloadByHeading` and `WorkspaceTexts`, `reload-rebuild.test.ts` mocks
`./org-sync/reload-files.js`, and `reload.ts` goes.
Measured: the known dependency-cruiser list stayed at 136 entries and 37
cycles at every step; the suppressions total fell from 2,241 to 2,239 (the two
`max-lines`); both ceiling entries went; jscpd found no new clone; every SQL
literal (41) is as it was. The largest file is `reload-plan.ts`, 716 lines.

The last two source files over 2,000 lines, in the hotspot order of
[`../code-health-audit.md`](../code-health-audit.md) (The sizing):
[`org-sync/reload.ts`](../packages/desktop/electron/main/org-sync/reload.ts),
1,953 lines, and its test file
[`reload.test.ts`](../packages/desktop/electron/main/org-sync/reload.test.ts),
2,018. Planned 2026-12-08 in a Mac session, for the same session to run, after
[`split-blocks.md`](./split-blocks.md) and
[`split-placements.md`](./split-placements.md), with their method: plan first,
one seam per commit, code moved by script, **SQL text verbatim**, each seam's
importers pointed at the new module in its own commit, no re-export hub, and a
one-way re-export only for files another session holds, named in the commit
and removed in a last step. Line numbers are on `main` at `60b46896`.

Nothing a person sees changes: no state, no motion, no string, no gesture, no
statement. The reload's writes, its steps and their `yield` points, the order
of its passes and every SQL literal move as they are. No timing run is needed:
the statement cache keys on the text, which does not change, and the budgets
count statements per gesture. A Mac timing run after the last step would only
confirm that; none is listed.

## What the file holds

The header (lines 1 to 78) describes the reload's modes, one after the other:
by heading, by file, in part, by window, in slices, in turns. The code is seven
concerns, in this order in the file:

| Lines | Concern | Size | Over a gate |
|---|---|---|---|
| 134–238, 1382–1393 | The shapes a reload passes between its parts: `WorkspaceTexts`, `Reloaded`, `ReloadPlan`, `ReloadOptions`, `ReadScope`, `Headings`, `NeedFiles`, `beyond`, `Entry`, `FilesTexts` | 120 | |
| 240–383 | One version read, and what the comparison reads of it: `Read`, `readSteps`, `ownOf`, `defOf`, `bindingsByTag`, `sameFields`, `sameNames`, `keysReadDifferently`, `spansFiles`, `rowsBetween`, `blocksBetween` | 160 | `rowsBetween` and `blocksBetween` build their statement from `from`/`to` (`aleph/no-sql-interpolation`, frozen 2) |
| 385–473, 476–1021, 1023–1042 | The comparison and its writes: `reloadByHeading`, `runPlan`, `planReload`, `drive`, `planReloadSteps` (546 lines, one generator), `placesOf`, the step and piece constants | 640 | `planReloadSteps`: `max-lines-per-function`, `complexity`, cognitive complexity, `max-depth` (12 in the file), `no-prepare-in-loop` 1 |
| 1044–1250, 1252–1380 | The load's repair passes over what a reload wrote: `Touched`, `settleSteps`, `subtree`, `soleLinksTo`, `linksIn`, `settleNamedSteps` | 330 | `settleSteps`, `settleNamedSteps`: cognitive complexity, `max-params` (2) |
| 1395–1508 | A reload's parts of a file: `NEVER_IN_PART`, `partNode`, `partStands`, `textsInPart` | 115 | `textsInPart`: cognitive complexity |
| 1810–1953 | The trash entries a reload by file reads: `DRAWER_ID`, `TRASHED_FROM`, `idsIn`, `trashEntries`, `trashRead` | 145 | `trashRead`: cognitive complexity, `max-depth` |
| 1510–1808 | A reload by file: `FilesReload`, `FilesRead`, `FilesReloaded`, `FilesPlan`, `Turn`, `readTries`, `asTurns`, `outcomeOf`, `paused`, `reloadByFiles`, `reloadByFilesLong`, `withNodes` | 300 | `readTries`: cognitive complexity, `max-depth` |

ESLint holds 40 frozen findings on the file today: `max-depth` 12,
`sonarjs/cognitive-complexity` 11, `complexity` 6, `max-lines-per-function` 3,
`aleph/no-sql-interpolation` 2, `max-params` 2, and one each of
`no-unnecessary-condition`, `prefer-optional-chain`, `aleph/no-prepare-in-loop`,
`sonarjs/no-duplicated-branches`, `max-lines`. They move with their lines.
`max-lines` goes: no new file is over 1,000.

## Who imports each name

14 files import `reload.ts`, all by named import (`test-support/outside-reload.ts` among them, which takes `planReload` and two types for the tests that reload in slices). The names, and the files that
take them:

| Name | Importers |
|---|---|
| `reloadByHeading` | `workspace-session.ts`; `session/swap.ts` (held); tests: `open-workspace`, `statement-scans`, `home-zone`, `change-sets`, `org-sync/value-times`, `org-sync/code-block-links`, `org-sync/reload-drawer-keys`, `org-sync/reload`, `reload-rebuild` (its `vi.mock` of the path, held) |
| `planReload` | `change-sets.test.ts`, `org-sync/reload.test.ts`, `test-support/outside-reload.ts` |
| `planReloadSteps` | `org-sync/reload.test.ts` |
| `WorkspaceTexts` (type) | `session/swap.ts` (held); the tests above that build texts |
| `Reloaded`, `ReloadPlan`, `FilesReload`, `FilesReloaded`, `Turn` (types) | `session/reload.ts` (held: `Reloaded`, `FilesPlan`, `FilesReload`, `FilesReloaded`), `change-sets.test.ts`, `org-sync/reload.test.ts` |
| `reloadByFiles`, `reloadByFilesLong` | `session/reload.ts` (held), `org-sync/reload.test.ts`; `reload-rebuild.test.ts` wraps `reloadByFiles` through `vi.mock('./org-sync/reload.js')` |
| `textsInPart` | `session/reload.ts` (held), `org-sync/reload.test.ts` |
| `partStands` | `session/outside.ts` (held) |
| `NEVER_IN_PART` | `session/watch.ts` (held) |

The held files are `session/*`, which the save-path session keeps, and
`reload-rebuild.test.ts`, which `docs/plans/folder-reads.md` extends. The board
(read 2026-12-08) names no other file of this list as held, and the shared
tree's `git status` shows none of them modified. A file that is modified in the
shared tree when its seam comes keeps its import through a re-export, and the
commit says so.

`reload-rebuild.test.ts` mocks the path `./org-sync/reload.js` and wraps
`reloadByFiles` there; `session/reload.ts` calls it through that path. So
`reload.ts` stays, as re-exports alone, while either file is held: the mock
keeps working because the held importer and the mock name the same module.

## The cycles

dependency-cruiser holds 37 known `no-circular` paths (136 entries in all), and
none passes through `org-sync/reload.ts` (`pnpm exec depcruise packages
--no-ignore-known`, 2026-12-08: 136 violations, 37 of them cycles, none on the
file). Everything `reload.ts` imports is below it: nothing it imports imports
`session/` or `workspace-session.ts`. The new modules import only what
`reload.ts` imports and each other, one way, in the order of the table below,
so the cycle count stays at 37 and the known list needs no entry. A new edge on
a loop, or any count that rises, stops the seam.

## The seams

One module per concern, flat in `electron/main/org-sync/`, beside the files
`reload.ts` imports. No name is taken: `reload-drawer-keys.test.ts` is the one
file with the prefix. The last column is acyclic, and the order below moves the
leaves first.

| # | New file | Moves | Lines, about | Uses, of these |
|---|---|---|---|---|
| 1 | `reload-types.ts` | The shapes: `WorkspaceTexts`, `Reloaded`, `ReloadPlan`, `ReloadOptions`, `ReadScope`, `Headings`, `NeedFiles`, `beyond`, `Entry`, `FilesTexts`, and `Read` (its fields name `TreeBlock`, `DefinitionHeading`, `TagBindings` from `load.ts` as types) | 135 | |
| 2 | `reload-parts.ts` | `NEVER_IN_PART`, `partNode`, `partStands`, `textsInPart` | 130 | 1 |
| 3 | `reload-trash.ts` | `DRAWER_ID`, `TRASHED_FROM`, `idsIn`, `trashEntries`, `trashRead` | 150 | 1 |
| 4 | `reload-read.ts` | `readSteps` and what the comparison reads of a `Read`: `ownOf`, `defOf`, `bindingsByTag`, `sameFields`, `sameNames`, `keysReadDifferently`, `spansFiles`, `rowsBetween`, `blocksBetween` | 160 | 1 |
| 5 | `reload-settle.ts` | The repair passes: `Touched`, `settleSteps`, `subtree`, `soleLinksTo`, `linksIn`, `settleNamedSteps`, with `PASS_STEP`, `SOURCES_STEP`, `STUBS_STEP` | 350 | 1 |
| 6 | `reload-plan.ts` | `reloadByHeading`, `runPlan`, `planReload`, `drive`, `planReloadSteps`, `placesOf`, `OWN_TABLES`, the step and piece constants | 675 | 1, 4, 5 |
| 7 | `reload-files.ts` | A reload by file: `FilesReload`, `FilesRead`, `FilesReloaded`, `FilesPlan`, `Turn`, `readTries`, `asTurns`, `outcomeOf`, `paused`, `reloadByFiles`, `reloadByFilesLong`, `withNodes`, `MOST_READS`, `PLAN_TURN_CHARS` | 320 | 1, 3, 6 |
| 8 | the tests, below | | | |
| 9 | the held importers | | | |

`planReloadSteps` stays one generator. Its closures share the lists it plans,
the sets it drops and the counters its steps yield; cutting it is a rewrite of
the function and its `yield` points, a pass of its own that this split does not
make (the step test in `reload.test.ts`, the one-in-ten walk through steps, is
what would hold such a pass). It moves whole, with its five frozen findings.
`OWN_TABLES` is read by the plan's steps alone and goes with `reload-plan.ts`
in step 6. Each name another module needs is exported, with an
importer, so knip stays quiet. `PASS_STEP`, `SOURCES_STEP` and `STUBS_STEP`
live in `reload-settle.ts`; `LIST_STEP`, `WRITES_SHARE`, `PASSES` and the
`PIECE_*` constants live in `reload-plan.ts`.

Each new file opens with a header of two or three lines naming its concern;
`reload.ts`'s long header, which describes the modes, moves to the modules that
hold each mode (parts and window to `reload-parts.ts`, slices and pieces to
`reload-plan.ts`, turns to `reload-files.ts`), and what no module holds stays
in the last version of `reload.ts`.

### The importers, per seam

Each seam's commit points the importers of its names at the new module, by
script, one import line a module, `import type` kept as written:

- Seam 1: the four tests and `test-support/outside-reload.ts` that take `WorkspaceTexts`,
  `Reloaded` or `ReloadPlan`; `session/swap.ts` and `session/reload.ts` keep
  theirs through `reload.ts` (`export type { WorkspaceTexts, Reloaded, ReloadPlan }`).
- Seam 2: no non-held importer. `session/reload.ts` (`textsInPart`),
  `session/outside.ts` (`partStands`) and `session/watch.ts` (`NEVER_IN_PART`)
  keep theirs through `reload.ts`.
- Seam 3: none; the names are private to the file.
- Seam 4, 5: none.
- Seam 6: `workspace-session.ts`, `test-support/outside-reload.ts` and the tests that take `reloadByHeading` or
  `planReload`; `session/swap.ts` keeps `reloadByHeading` through `reload.ts`.
- Seam 7: the type imports of the held `session/reload.ts` (`FilesPlan`,
  `FilesReload`, `FilesReloaded`) and `reloadByFiles`, `reloadByFilesLong`,
  `Turn` stay on `reload.ts`; `reload.test.ts` is split in step 8.
- Step 9 removes the re-exports when `session/*` and `reload-rebuild.test.ts`
  have been released: each takes its names from the module that owns them, and
  `reload.ts` goes. If they are still held, the split ends with `reload.ts` as
  re-exports, 20 lines, and the report says so.

## The test file

`reload.test.ts` is one harness (lines 59 to 625: the seeded generator, the
heading reader, 27 edits as an editor outside Aleph makes them, the load and
the save, the step runner, the comparison with a fresh load) and three
`describe` blocks that use it. A test goes beside the module it tests:

| New file | Holds | Lines |
|---|---|---|
| `test-support/reload-harness.ts` | The corpus, the generator, the edits, `edit`, `canonical`, `graphText`, `load`, `saved`, `stepped`, `stepThrough`, `oneEditAtSixSeeds`, and the by-file case (`filesCase`, `compareByFiles`, `compareByFilesInSteps`, `reads`) that two files use. Under `test-support/`, where `eslint.config.mjs` exempts the harnesses from the function-length, `catch` and duplicate-string rules a helper in `org-sync/` would answer to (measured: five more frozen findings there) | 680 |
| `reload-plan.test.ts` | `compare`, `withNote`, the by-heading `describe` and the steps `describe`: they call `reloadByHeading`, `planReload` and `planReloadSteps` | 560 |
| `reload-files.test.ts` | The by-file `describe` up to its reads in part, and the pieces case at its end: they call `reloadByFiles`, `reloadByFilesLong` and `planReloadSteps` | 440 |
| `reload-parts.test.ts` | The by-file cases that read a month of 2,000 pages in part and by window, and the trash entries that ask for a page by heading: they hold `textsInPart` and `trashRead` | 515 |

The by-file `describe` was 760 lines, and with its helpers one file passed the
1,000-line limit that a new file may not pass, so its cases from "a word
changed in a month of 2,000 pages of 5 rows reads two headings" to "a page
added to one month and a word changed in another read neither month whole" are
a `describe` of the same title in `reload-parts.test.ts`, with the `describe`-level
helpers they use (`pageDrawer`, `monthOfPages` and the rest) and `idsOf`, which
both files use, in the harness.

`reload-parts.test.ts` is where `textsInPart` and `trashRead` are held: no unit
test names them today and none is added, because each runs in every case of the
by-file walks, which compare the index they leave with a fresh load of the
folder, and a change to what a part reads shows there first (the cases at the
top of that file count what each read). `NEVER_IN_PART` is held by
`session/watch`'s tests. The walk keeps its seeds and counts: 294 tests before
and after; no case is reworded or dropped, and no `it` title changes
(`docs/test-audit.md` names them by line, and its links are repointed in step 8).

The file's 12 frozen findings (`no-conditional-expect` 5,
`no-unnecessary-condition` 2, `max-lines` 1, and one each of four others) move
with their lines to the harness and the three test files, and `max-lines` falls
with the file.

## What holds each seam

Every seam runs three batches with `pnpm test:guarded <files>` in
`packages/desktop`, never plain `pnpm test`:

1. **The reload's own walks:** `org-sync/reload.test.ts` (its new files from
   step 8), `org-sync/reload-drawer-keys.test.ts`,
   `org-sync/value-times.test.ts`, `org-sync/code-block-links.test.ts`,
   `change-sets.test.ts`, `statement-scans.test.ts`, `home-zone.test.ts`.
   Per `docs/engine.md` (Launch, reload and the kept index; Saves) these hold a
   reload equal to a full load over random edits, by heading and by file, in
   steps and in turns.
2. **The session around it:** `reload-rebuild.test.ts`, `long-reload.test.ts`,
   `found-reload.test.ts`, `live-reload.test.ts`, `open-workspace.test.ts`,
   `org-sync/kept-index.test.ts`, `org-sync/load-version.test.ts`, the part
   tests under `org-sync/` and `session/`.
3. **The save-path walks, at seams 6 and 7 and at the end:**
   `document/document.test.ts` and `document/devices.test.ts` (devices in
   step).

The seam also runs `tsc` for each program it touches (`pnpm typecheck`), `pnpm
lint` over the files it changed (the whole run at the end), `pnpm depcruise`,
`pnpm jscpd`, `pnpm knip` and `pnpm check:ratchet`.

Of CLAUDE.md's critical paths, "Org file to SQLite index sync" is the one this
file holds (`docs/test-audit.md`, Part C, row 9). No gap in the list asks for a
test first: the walks above pass on `main` before seam 1 (run once, noted in its
commit), and they are the check at every seam.

## The numbers the split moves

Measured on `60b46896`; the figures after are estimates, and each commit gives
the measured ones.

| Gate | Today | After | Why |
|---|---|---|---|
| `max-lines` | 2 (the two files) | 0 | no file over 1,000; the largest is `reload-plan.ts`, about 660 |
| `max-lines-per-function`, `complexity`, `sonarjs/cognitive-complexity`, `max-depth`, `max-params`, `no-sql-interpolation`, `no-prepare-in-loop` | as frozen | the same totals | they move with their lines; none rises |
| dependency-cruiser known violations | 136 entries, 37 cycles, none through the file | the same | no new edge on a loop |
| jscpd clones | the baseline's, none known to sit in these files | the same | a moved block keeps its tokens; Prettier on a new file can change a known clone's extent, and a duplicate is then removed with a shared helper, with no re-record |
| `file-size-ceilings.json` | `reload.ts`: 1,953; `reload.test.ts`: 2,018 | both entries go | no new file is over the limit |
| ratchet counters (`as unknown as`, `eslint-disable`, and the rest) | | the same | a moved line keeps its counts |

So the split should raise nothing. The writes it makes to the protected files
(`eslint-suppressions.json`: counts moving between files, `max-lines` falling;
`file-size-ceilings.json`: two entries going) are falls and moves, run with
`ALEPH_GATES_OVERRIDE`. If a number rises, the commit is `ratchet:` and names
it, and the seam stops first if the rise is a new edge on a loop, a count that
rises or any other rise the opening rules do not allow.

## Stop conditions

A seam is parked, with its reason on the board and in this file, when:

- a new edge lands on a loop, the cycle count rises, or any gate's number rises
  beyond the import lines a repoint adds;
- a walk of the batches above fails and one informed retry does not explain it;
- jscpd reports a clone the moved code makes, which a shared helper does not
  remove;
- a file the seam must edit is modified in the shared tree or named by an open
  `working` note: the seam keeps that importer on `reload.ts` through a
  one-way re-export, and only parks if the new module would need to import
  `reload.ts` back.

## Order, one commit each

0. This plan, committed by path first.
1. `reload-types.ts` (seam 1).
2. `reload-parts.ts` (seam 2).
3. `reload-trash.ts` (seam 3).
4. `reload-read.ts` (seam 4).
5. `reload-settle.ts` (seam 5).
6. `reload-plan.ts` (seam 6).
7. `reload-files.ts` (seam 7). `reload.ts` is then re-exports alone.
8. The test file split, with the harness, and `docs/test-audit.md`'s links
   repointed.
9. The held importers repointed and `reload.ts` gone, when the board and the
   shared tree show them released; otherwise left, and reported.
