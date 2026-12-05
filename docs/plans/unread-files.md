# A file or folder the reload can't read keeps its rows (backlog #1345)

Planned 2026-12-05 by an Opus planner, read-only, from the checks it ran on
`main` at c2840486. Outcome: only a missing file (`code === 'ENOENT'`) is gone.
Any other failure (`EACCES`, `EIO`, an iCloud file that has not downloaded) is
unread: the file keeps its rows, its record and Aleph's copy, is logged once
when it starts failing and once when it reads again, is tried again on later
passes with a growing wait, and no save writes over it.

## What happens today

- `listOrgFiles` (`workspace-folder.ts`) counts a `readdirSync` failure on
  `calendar/` or `library/` as an empty place. A non-ENOENT `statSync` failure
  throws out of the listing.
- The poll sees the listing shorter than the records, calls `watchSoon`;
  `movedIn` counts each recorded path the listing lacks; `reloadFiles` calls
  `changedFiles`, whose last loop gives `null` for each recorded file the
  listing lacks; `reloadFiles` records those as deleted in History, removes
  them from `theirs`, the reload by heading deletes their blocks, `landReload`
  drops their records and Aleph's copies, tells other devices, toasts "Updated
  from the file". Once the place lists again each file reads as new.
- At an open the same `null` feeds the kept index's reload (drops rows), or a
  rebuild builds an index without that place.
- `changedFiles`: a failed read after the listing gives `null` (same path).
- `runFoundJob` (`found-job.ts`): any failed stat or read gives `state: 'gone'`.
  A read that fails while stat works loops today: a forked process about every
  300 ms while the file stays unreadable (rows stay).

## Decisions

1. Missing means `code === 'ENOENT'` alone (the codebase's twelve checks agree).
2. `listOrgFiles` returns `FolderListing { files: Map<string, OrgFileStamp>;
   unread: Map<string, string> }`; `unread` keys are a place (`''`, `calendar`,
   `library`) or a file path, values are error codes. A new return type makes
   the typecheck name every caller.
3. A path is unread when it or its place is in the map (`isUnread`).
4. Whole-folder readers refuse a folder with an unread place or unread named
   file: `listWholeFolder(dir)`, or `wholeListing(dir, listing, only)` at the
   open's rebuild, which throws an error with `code` and `path`.
5. The session holds `s.unread: Map<string, { code; wait; next }>` and
   `s.listFolder()` (`listOrgFiles` with each unread file whose retry is not
   yet due moved from `files` to `unread`). `UNREAD_FIRST_MS = 5_000`, doubling
   to `UNREAD_MAX_MS = 60_000`. Places retry at every listing (a readdir is
   cheap).
6. "The next pass" is anything that lists the folder: the watch, the 5 s poll
   (uses `movedIn` with unread paths left out), every debounced save. A reload
   where nothing readable changed returns `'unchanged'`: no loop.
7. Logging in `s.noteUnread(found, scope)`: `console.error` when an entry is new
   or its code changes, `console.log` when it clears; never repeated. Called
   from `s.outside`, `s.foundAway`, `s.outsideAmong`.
8. Saves never write an unread file: `holdUnread(landing)` in `save.ts`, at the
   top of `landSave` (writer branch) and in `commitNow`. It removes unread
   paths from the landing, drops their staged files, unmarks their copies,
   adds them to `s.held` and to `org_files_ahead` through a new
   `holdBack(db, paths)`.
9. Release: `s.releaseHeld()` runs at the end of `noteUnread` and from the poll
   when `s.held.size > 0`, only while `s.role.writing`. For each held path no
   longer unread: `takeAhead(db, paths)` (extended with an optional list),
   `s.writer.touch(paths)`, `s.markDirty()`, `s.armSave(ORG_FLUSH_DEBOUNCE_MS)`
   so the reload before the save merges the outside edit with Aleph's held edit
   by heading through the existing `mergeOrg` path. No new merge code.
10. The open: the kept index's `changedFiles` gets an `unread` out-map; unread
    recorded files stay out of `changed`; `copies.copyFrom` skips unread paths;
    the three kept-path `writeWorkspaceFiles` calls pass `unread` and skip those
    files (no write, no record; whole mode keeps their copy); a held file found
    changed at an open (`heldChanged`) counts as `state.dirty` (History keeps the
    index's version, the file wins through a rebuild). `OpenedWorkspace` returns
    `unread`, which seeds `s.unread` in `installState`.
11. The close's merge path (`s.flush`) writes no unread file but still gives
    every merged text to `history.recordSync(changes, 'aleph')`.
12. `rebuildBehind` waits (`rebuildOwed`) while `s.role.writing && s.held.size > 0`.
13. The `verifyEverySave` checks in `s.save` and `saveAway` leave unread paths
    out of `apart`.
14. Tests seed failures through `test-support/unreadable-files.ts`, extended
    (chmod does not block root and the cloud runs as root).
15. No e2e spec and no walk: nothing changes on screen; session tests drive the
    real session, watch, poll and files. The commit message says so.
16. One commit, `Closes macedotavares/aleph-backlog#1345`, with the docs.

## Steps (each leaves tsc and its tests green)

Rules throughout: no new `!` assertions; no new nesting deeper than 4 inside
`openWorkspaceIndex` (frozen `max-depth` count 14); `listOrgFiles` and helpers
under complexity 20 and cognitive 15. Functions already over the limits
(`changedFiles`, `runFoundJob`, `foundAway`, `landSave`, `commit`, `reloadFiles`,
`landReload`, `openWorkspaceIndex`) may grow.

**1. Test helper** `test-support/unreadable-files.ts`: `refuseReads(file,
code='EACCES')`; new `refuseList(dir, code)` (readdirSync fails), `refuseStat(file,
code='EIO')`, `readAttempts(file)`; `readEverything()` clears refusals and counts;
`withUnreadable` also wraps `readdirSync` and `statSync` (`Fs` gains them); errors
look like the system's (`Object.assign(new Error(`${code}: …, ${syscall}
'${file}'`), { code, syscall, path })`); rename and rm clear refusals; update the
header comment. Check: `pnpm test:guarded electron/main/open-workspace.test.ts
electron/main/workspace-trash.test.ts`.

**2. Failing tests first, run against today's code.**
(a) New `electron/main/unread-files.test.ts`, on `live-reload.test.ts`'s harness
(in-process session, real watch, `vi.mock('electron')`, `vi.mock('node:fs', …
withUnreadable …)`) and `found-reload.test.ts`'s `ORG` (Home with two notes, a
Library page in `library/2026-10.org`); `readEverything()` in `afterEach`; build
changed text before `refuseReads`.
- C1 (timeout 40 s): refuse the month, then write it with "A page of October"
  edited. Wait for an error line naming the month and "could not be read"; wait
  12 s; the page still reads as before, the month's record keeps its blob, that
  line appears once, `readAttempts(month)` is 2 or 3. `readEverything()`: within
  15 s the edit is in the index and a `console.log` says the month reads again.
- C2: `refuseList(library)`, edit Home outside. After the reload is heard, Home's
  edit is in, the page is still there, the month's record unchanged, the "could
  not be read" line for `library/` once. `readEverything()`, wait 6 s: no second
  reload.
- C3 (timeout 40 s): refuse the month, write it with a second page appended
  (level-1 heading, drawer, invented id). `updateBlock` the page to "A page typed
  in Aleph" and NOTE to "A note typed in Aleph". Wait for home.org to hold the
  note. `SELECT path FROM org_files_ahead` is exactly the month.
  `readEverything()`, read the month at once (no await between): still the outside
  text. Within 15 s the month holds both the typed page and the second page,
  `org_files_ahead` is empty, `serializeWorkspace(db)` equals `readFolderText(folder)`.
(b) `found-reload.test.ts`: wrap its fs mock `withUnreadable({ ...fs, watch: … })`,
`readEverything()` in `afterEach`. C5: with `hostHere()`, refuse the month and write
an edit into it; first answer `toMatchObject([{ path: MONTH, state: 'unread', code:
'EACCES' }])`; after `sleep(2_000)` `jobs.answers` still has length 1 (today's
loop fails this); page unchanged; `readEverything()`: within 15 s the page shows
the edit and the last answer has `state: 'found'`.
(c) `found-job.test.ts`: add the mock. Case B: `refuseReads(path, 'EIO')` on a
recorded file gives states `['unread']` with `code: 'EIO'`; an `rmSync`'d file is
still `'gone'`.
(d) `open-workspace.test.ts`, in "opening a workspace": O1: open and close once,
write home.org with an edit, refuse it: `openWorkspaceIndex` returns `{ ok: true,
path: 'kept' }`, NOTE keeps its old text, `opened.unread` equals `new Map([['home.org',
'EACCES']])`; after `readEverything()` the file still holds the edit. O2: `mkdirSync`
a `calendar/`, `refuseList` it: `options({ rebuild: true })` gives `{ ok: false,
error: { code: 'EACCES' } }`. O4: make an index edit the file lacks (as the case
"writes an edit the file lacks when Aleph stopped before its last write" does),
rewrite home.org with the same text so its time moves, refuse it: result `path:
'recovered'`, `org_files_ahead` holds `home.org`, after `readEverything()` the file
lacks the index's edit.
Check: run the four files; expected failures C1, C2, C3, C5, B, O1, O2, O4 (type
errors on `opened.unread` are fine at this point); every older case passes.

**3. `workspace-folder.ts`.** Add `FolderListing`, `isUnread(unread, path)` (path
and `placeOf(path)`), `unreadError(dir, key, code)`, `wholeListing(dir, listing,
only = () => true)` (throws for the first unread place or unread file passing
`only`), `listWholeFolder(dir)`. Split `listOrgFiles` into `listPlace(dir, place,
out)` and `stampInto(dir, path, out)`, each with a `why:` catch: readdir ENOENT
returns, any other error does `out.unread.set(place, code)`; a statSync throw does
`out.unread.set(path, code)`. `changedFiles`: `listing` becomes `FolderListing`,
gains an 8th parameter `unread?: Map<string, string>`; first copies `listing.unread`
entries that are places or pass `only`; on a read failure ENOENT keeps today's
`null` for a recorded file, any other code does `unread?.set(path, code)` and puts
nothing in the result; the last loop gives `null` only when
`!listing.files.has(path) && !isUnread(listing.unread, path)`. Unit tests in
`workspace-folder.test.ts`, describe "a place or a file the listing can't read
(#1345)": A1 refused `library/`: `unread` has `library` → EACCES, `files` has
home.org, a missing `calendar/` adds nothing. A2 a recorded month under the refused
place is left out of the result, out-map holds `library`. A3 a recorded file whose
read fails with EIO is left out, map has its path → EIO; a removed file still gives
`null`. A4 `refuseStat` on a listed file: path → EIO, kept out of the result. A5
`listWholeFolder` throws `code: 'EACCES'` for the refused place. Check:
`pnpm test:guarded electron/main/workspace-folder.test.ts`; `pnpm typecheck` now
lists the callers for steps 4 to 8.

**4. Whole-folder readers**: `listOrgFiles(x).keys()` becomes `listWholeFolder(x).keys()`
in `org-sync/test-support.ts`, `home-zone.test.ts`, `org-sync/snapshot.test.ts`,
`org-sync/load-version.test.ts`, `scripts/grow-workspace.ts`, `scripts/cmdf-eval.ts`,
`scripts/backlog.ts`, `audit/budgets.ts`, `audit/harness.ts`, `session/reload.ts`
`verifyReload`.

**5. `found-job.ts`**: add `| { path: string; state: 'unread'; code: string }` to
`FoundFile`; in the catch (with a `why:` comment) ENOENT pushes `'gone'` only for a
recorded file; any other error pushes `'unread'` with `code ?? 'unknown'`. Check:
case B passes.

**6. `org-file-state.ts`**: new `holdBack(db, paths): string[]` (one prepared `INSERT OR
IGNORE INTO org_files_ahead` in a transaction, returns paths newly held);
`takeAhead(db, only?)`: with no `only` keep today's single `DELETE` (statement counts
unchanged); with `only`, delete those rows with one prepared statement. Check:
`pnpm test:guarded electron/main/org-file-state.test.ts electron/main/writer-role.test.ts`.

**7. The open** (`open-workspace.ts`, `open-job.ts`): `OpenedWorkspace` (ok) gains
`unread: ReadonlyMap<string, string>`, filled by `done()` from a `const unread = new
Map<string, string>()` next to `left`. After the listing: `rootCode =
listing.unread.get('')` returns `{ ok: false, error: unreadError(folder, '',
rootCode) }`; then `listing.files` replaces `listing` in the home.org check and in
`left`. Kept path: pass `unread` as 8th argument of `changedFiles`; then log each
entry (`[startup] ${key === '' ? 'the workspace folder' : key} could not be read
(${code}): its rows stay as the index holds them, and the session reads it again`);
`heldChanged = !hold && changed.size > 0 && readAheadIfAny(kept).some(path =>
changed.has(path))`; `copyFrom` gets `&& !isUnread(unread, path)`; `if (state.dirty)`
becomes `if (state.dirty || heldChanged)` at the record of ours; the reload's
condition gets `&& !heldChanged`; the three kept-path `writeWorkspaceFiles` calls pass
`unread` as a new 10th parameter. Rebuild path reads
`readOrgTexts(folder, [...wholeListing(folder, listing, namedByLayout).keys()].filter(namedByLayout))`
inside its existing try. `writeWorkspaceFiles(…, unread = new Map())`: `shown` = files
with unread paths left out; `changes` from `shown`; a removal is skipped for an unread
path; the loop that records files left as they were uses `shown`; `stale` leaves out
unread paths; unread paths whose render differs from `onDisk` go to `holdBack(db, …)`;
in whole mode `copies.replaceAll(new Map([...shown, ...copies.readAll(unreadPaths)]))`
and `markRendered(shown.keys())`. Export `readAheadIfAny`. `open-job.ts` passes
`opened.unread`. Check: `pnpm test:guarded electron/main/open-workspace.test.ts
electron/main/open-offload.test.ts`, O1, O2, O4 pass; no older case changes path.

**8. The session**: `session/context.ts` adds `UNREAD_FIRST_MS`, `UNREAD_MAX_MS`,
`UnreadEntry`, the fields `unread`, `held: Set<string>`, `listFolder`, `noteUnread`,
`releaseHeld`; `outside`'s listing becomes `FolderListing`; `foundAway(files,
listing?)`; `movedIn(listing: FolderListing)`. `state.ts` seeds `s.unread` from
`s.opened.unread` (each `wait` = `UNREAD_FIRST_MS`, `next` = now + that) and `s.held =
new Set(readAheadIfAny(s.opened.db))`. `outside.ts`: `s.listFolder`; `s.outside(listing
= s.listFolder(), …)` builds an `unread` map, passes it to `changedFiles`, calls
`s.noteUnread(unread, null)`; `s.outsideAmong` leaves out `isUnread(s.unread, …)`
paths, calls `changedFiles` with `{ files: stampsOf(…), unread: new Map() }` and an
out-map, then `noteUnread(map, new Set(paths))`; `s.foundAway(files, listing)`: an
`'unread'` answer goes into a map and never into `out`, add `listing.unread`, call
`noteUnread(map, listing === undefined ? new Set(files.map(f => f.path)) : null)`;
`s.movedIn` loops over `listing.files` and leaves recorded paths out when
`isUnread(listing.unread, path)`; `s.noteUnread` per decision 7 with lines `[org]
${what} could not be read (${code}): its rows stay as they are, no save writes it, and
it is read again` and `[org] ${what} reads again` (`what` = "the workspace folder",
`calendar/`, `library/`, or the path); a retry that comes due and fails again doubles
`wait` up to `UNREAD_MAX_MS`; not-yet-due entries are left; ends with `s.releaseHeld()`;
`s.releaseHeld` per decision 9. `watch.ts`: the poll does `const found = s.listFolder();
s.noticeLeftOut(s.leftOutBut(found.files)); if (s.movedIn(found).paths.length > 0)
s.watchSoon(0); if (s.held.size > 0) s.releaseHeld()` (drop the `records` line and its
import if unused); `watchSoon` uses `s.listFolder()` and `listing.files`. `save.ts`:
`armSave` uses `s.listFolder()`; add `holdUnread` (returns the landing unchanged when
`s.unread.size === 0`; logs only newly held paths: `[org] not written, since it could
not be read: <paths>; each is written once it reads again`); `landSave((given, at) =>
{ const { changes, blobs, staged } = s.role.writing ? holdUnread(given) : given; … })`
and its `alike` filter adds `&& !isUnread(s.unread, path)`; `commitNow` passes through
`holdUnread` (use `kept.staged ?? { files: new Map(), copies: new Map() }`, no `!`); in
both verify blocks the `apart` filter returns false for unread paths; in `flush`'s merge
path write `new Map([...changes].filter(([p]) => !isUnread(s.unread, p)))`, unmark only
those, keep `recordSync(changes, 'aleph')` whole, log when some were left unwritten.
`role.ts` hand-over: `s.movedIn(s.listFolder())`. `reload.ts`: `s.foundAway(away.files,
listing)`. `swap.ts` `rebuildBehind`: after the `labelsBehind` check, `if
(s.role.writing && s.held.size > 0) { s.rebuildOwed = true; return }`.
`workspace-session.ts` line ~439: `listOrgFiles(folder).files`. Check: `pnpm typecheck`
clean; C1, C2, C3, C5 pass.

**9. `docs/engine.md`** (scan the added text for banned words and shapes):
(a) in "The folder and its files", after the paragraph ending "Files the layout doesn't
name are left out of the load.": "A place or a file Aleph can't read is unread (#1345,
`workspace-folder.ts`): `calendar/`, `library/` or the folder that won't list, a
listed file whose size and time won't read, or a file whose size or time moved that
won't read, with any error but a missing one (`EACCES`, `EIO`, an iCloud file that
couldn't download). Only a missing file is gone. An unread file keeps its rows, its
record and Aleph's copy of it: an open keeps the index's rows of it, and a reload
leaves them alone. Every pass tries it again: the watch, the 5 s poll and each save
list the folder, and a file whose read failed is read again after 5 s, then after
twice the wait each time it fails again, up to a minute (`listFolder`, `noteUnread` in
`session/outside.ts`). Each failure is logged once, and its end once. No save writes an
unread file (`holdUnread` in `session/save.ts`): it leaves the landing and waits in
`org_files_ahead`, as a computer that doesn't write the files holds its own, and once
it reads again the writer renders it, after the reload that merges by heading what
changed in it outside Aleph (`releaseHeld`). A load of the whole folder refuses a place
or a file it can't read (`wholeListing`): a rebuild, the reload's rebuild and the
scripts. A held file found changed at an open is taken as an edit the files lack:
History keeps the index's version, and the index is built again from the files."
(b) in "The write path and saves", rules, end of the **Saves** bullet: "A file the last
pass couldn't read is the exception to the full render: no save writes it, and it is
held until it reads again (`holdUnread`, `unread-files.test.ts`)."
(c) in "Launch, reload and the kept index", a new rules bullet: "- **A file the reload
can't read** (`unread-files.test.ts`, `workspace-folder.test.ts`, `found-job.test.ts`,
`found-reload.test.ts`'s unread case, `open-workspace.test.ts`'s unread cases): only a
missing file is gone. A new place that lists or reads the folder's files takes any other
failure as unread, keeps the rows and joins `noteUnread`. A new path that writes the
folder's org files leaves out the unread ones (`holdUnread`, `writeWorkspaceFiles`'
`unread`)."

**10. Gates**: from the repo root, ESLint on every touched `.ts` file passes with the
suppressions in force. `pnpm lint:prune` (lowers `aleph/catch-explains` 2 to 0 for
workspace-folder.ts and 1 to 0 for found-job.ts) needs `ALEPH_GATES_OVERRIDE` and is the
user's: do not run it, do not edit `eslint-suppressions.json`.

## Verification

Tests with the change: C1, C2, C3, C5, B, O1, O2, O4 (all fail before the fix) and A1
to A5. In packages/desktop: `pnpm typecheck`; `pnpm test:guarded
electron/main/workspace-folder.test.ts electron/main/found-job.test.ts
electron/main/found-reload.test.ts electron/main/open-workspace.test.ts
electron/main/live-reload.test.ts electron/main/unread-files.test.ts`; `pnpm test:guarded
electron/main/writer-role.test.ts electron/main/save-away.test.ts
electron/main/save-pool.test.ts electron/main/idle-check.test.ts
electron/main/workspace-trash.test.ts electron/main/home-zone.test.ts
electron/main/org-sync/snapshot.test.ts electron/main/org-sync/load-version.test.ts
electron/main/org-file-state.test.ts electron/main/open-offload.test.ts`; ESLint on the
touched files from the root. No full suite, no e2e, no `pnpm efficiency`.

## Stop and report if

Any older test in the step 2, 7 or 8 commands fails or an older open case changes path;
C3 loses the outside edit or Aleph's edit (do not write another merge path); C5 still sees
jobs repeating or C1's `readAttempts` goes above 3 in 12 s; a gate needs a number raised
(never commit with `ratchet:`); `s.opened` isn't set before `installState` runs; the
typecheck names a caller of `listOrgFiles` or `writeWorkspaceFiles` not listed here.

## Known risks left open

iCloud on macOS 14 and later may block the main process reading a file not yet
downloaded (backoff makes it rarer). iCloud placeholders before macOS 14
(`.x.org.icloud`) still read as deleted. A rebuild while a place is unread now fails until
it reads (a listed unreadable file already did). A close while a file is held: History
keeps Aleph's version, the next launch rebuilds from the files and fails until the held
file reads. A packaged app's console output goes nowhere, so a persistent failure is
invisible until the window says so (follow-up).

## For the user

1. Should the window say when a file can't be read? Recommendation: yes, as its own
   item (a toast once per file per session, needs the copy guide and an e2e spec).
2. Does Aleph support macOS 12 or 13? Check Electron 44's minimum; if below 14, file an
   item so a placeholder beside a recorded name counts as unread.
