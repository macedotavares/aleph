# Reads of a file kept online only, off the main process, and the `.aleph/` files under iCloud's placeholder (backlog #1399, #1400)

Planned 2026-12-07 by an Opus planner, read-only, from the code on `main` at 3be6b4c2 and the checks it ran
on this Mac (macOS 27.2.1). Both items are follow-ups of #1363 (`docs/plans/icloud-placeholders.md`, shipped
449396b7) and extend its design: `cloudPlaceholder`, `askCloudForFile`, `CLOUD_ONLY_CODE`, and the session's
unread machinery of #1345. Routing: Opus plans and builds both (each issue's routing line). One executor builds
#1400 first and commits it, then builds #1399 and commits it.

## What the code does today

### #1399: a read that downloads holds the main process

Since macOS 14 a file iCloud keeps online only is a "dataless" file under its own name. So is one any service
built on Apple's File Provider keeps online only (Dropbox, OneDrive, Google Drive). `stat` gives its size and time
without a download. A read downloads it and holds the reading thread until it lands, or until it times out
(Apple TN3150). Aleph reads such files on the main process here:

1. **The session's reader of what changed.** `changedFiles` reads each file whose size or time moved with
   `readFileSync` (`workspace-folder.ts:245`). It is called by `s.outside` (`session/outside.ts:107-121`), which
   every watch, poll and save reload goes through (`s.foundHere`). It is also called by `s.outsideAmong`
   (`outside.ts:129-153`) for a large save's landing. Only changed files of 16 MiB or more together go to the
   jobs process (`FOUND_JOB_BYTES`, `session/state.ts:61`; `session/watch.ts:97-99`; `session/save.ts:726-728`).
2. **The open on a kept index.** It runs on the main process (`workspace-session.ts:512`); only rebuilds go to
   the jobs process (`workspace-session.ts:382`). It reads each changed file the same way
   (`open-workspace.ts:377`).
3. **The folder's own files in `.aleph/`.** `readText` reads them whole (`workspace-files.ts:221-229`):
   - at every open: the copies, the 64 places' files and the trash file (`open-workspace.ts:347-350`);
   - in the session's writes, when a copy moved off its record: `writeCopy` (`workspace-files.ts:436`),
     `PlacesCopy.writeOne` (`graph-places.ts:481`), `writeTrashFile` (`workspace-trash.ts:77`);
   - at each reload while another computer writes the files (`s.takeNamed`, `outside.ts:178`).

   The settings file has a reader of its own (`readSettingsFile`, `workspace-settings.ts:100-111`).
4. **The rebuilds on the main process.** An open whose kept index falls through to a rebuild
   (`open-workspace.ts:513-519`) and the reload's rebuild (`session/reload.ts:382`) read every file.

A file whose size and time are as recorded is never read in 1 and 2, which is right. A changed one is read, and
the window freezes for the download, up to the timeout when the Mac is offline. The `.aleph/` files are read at
every open (3): an open whose places' files iCloud evicted downloads up to 66 files one after another, holding
the window.

Measured on this Mac on 2026-12-07:
- **Dataless files are recognisable.** The first three levels of iCloud Drive hold 328 dataless files. Each
  reports `blocks` 0 through Node's `statSync`, with its size, and flags `0x40000060`: `SF_DATALESS`
  (`0x40000000`) with `UF_COMPRESSED` and `UF_TRACKED`. A `statSync` and a `/usr/bin/stat -f %Xf` left each one
  dataless.
- **Zero blocks alone is not proof.** A system file compressed in place (`/usr/bin`, 63 bytes) also reports
  `blocks` 0, with flags `0x80020` and no `SF_DATALESS`. A sparse file made by `truncateSync` reports `blocks` 0
  and flags 0. Every written file of 1 to 3,000 bytes reports 8 blocks. So `blocks` 0 with a size above 0 finds
  every candidate, and only the flag tells a dataless file from a compressed or sparse one.
- **The flag check is cheap.** `execFileSync('/usr/bin/stat', ['-f', '%Xf', file])` takes 1.5 ms from Node
  (median of 20, 2.6 ms at most). A `statSync` takes 0.007 ms.
- **Children download as Aleph does.** `man setiopolicy_np` says "New processes inherit the policy of their
  parent process": a child process of Aleph downloads on read wherever Aleph's main process does.
- **Baseline tests pass.** The 7 test files of #1400's area (`workspace-folder`, `platform`, `workspace-trash`,
  `workspace-files`, `graph-places`, `workspace-settings`, `useWorkspaceReloadToast`) pass: 104 tests in 7 s.
  The 6 files of the session and the open (`unread-files`, `open-workspace`, `workspace`, `unread-notice`,
  `found-reload`, `live-reload`) pass: 110 tests in 223 s.

### #1400: the `.aleph/` files under a macOS 13 placeholder

On macOS 13 iCloud replaces a file it keeps online only with a hidden `.<name>.icloud` beside its name. #1363
taught the org files' listing to read it. The files in `.aleph/` are read by name, so:

- `readText` answers `missing` for `ENOENT` (`workspace-files.ts:227`).
- **The trash file.** `writeTrashFile` writes a missing file (`workspace-trash.ts:89`), beside the placeholder.
  The open on a kept index forgets the trash file's record and writes it again (`open-workspace.ts:495-498`).
  iCloud then holds two versions of one file.
- **The copies** (`image-widths.json`, `settings.json`). The open's `settleCopies` writes a missing copy
  (`workspace-files.ts:402-407`), and so does the session's `writeCopy` (`workspace-files.ts:458`).
- **The places' files** (`.aleph/graph-places/NN.json`). `takePlaces` forgets the record of a missing file
  (`graph-places.ts:146-149`), and `writeOne` writes it (`graph-places.ts:496`).
- **The settings file with no session open.** `readSettingsFile` reads it as missing, and
  `updateWorkspaceSettings` writes it (`workspace-settings.ts:216-221`).

Nothing is lost from the index: each reader keeps the index's copy of a missing file. What goes wrong is the
write beside the placeholder.

## Goal and non-goals

**Goal.** No read on Aleph's main process downloads a file from a sync service. No write lands beside a file
iCloud keeps online only.

- **#1400.** A file in `.aleph/` read through `readText` (the trash file, the image widths, the settings, the 64
  places' files) whose iCloud placeholder stands is `away`. The index's copy stands, its record stays, Aleph asks
  iCloud for it, and no write lands beside it. The settings file's own reader takes it as unreadable, which
  writes nothing.
- **#1399.** A file whose bytes a sync service keeps online only is found before any read: no blocks first, then
  its flag. The session and the kept open treat a changed one as unread with `ONLINE_ONLY`, as #1363 treats a
  placeholder:
  - its rows stay, and nothing writes over it;
  - a `/bin/cat` of its own downloads it;
  - it is read once it is down;
  - the window hears of it after a minute.

  A file in `.aleph/` kept online only is `away`, as in #1400.

**Non-goals.**
- **The rebuilds on the main process** (the reload's, and an open's fall-through to one) still read every file,
  and download one kept online only there. From scratch a rebuild runs in the jobs process; moving these two is
  its own item (follow-up 1).
- **The jobs process.** Its reads (the found job, the open job's rebuild) may download and hold it; that is where
  such reads belong.
- **Other files in `.aleph/`:** `.aleph/devices/` (#1392), the rename's catch-up note, the phone's snapshot, and
  History's month bundles in `.aleph/history/` (follow-up 2).
- **Windows' cloud files** (follow-up 3). Detection here is the Mac's.
- **No window, notice or words for a file in `.aleph/`.** No node of the user's is at stake, and the index holds
  what it holds.
- **No change to earlier behaviour:** #1363's for the org files' placeholders, #1345's for other codes, and
  #1362's once-a-session rule all stay.

## The from-scratch design

Built today with macOS 13 and 14 in scope, Aleph would keep one rule for every file it reads in the folder. A file
a sync service keeps online only is fetched outside the window's process, and nothing writes over it until it is
back. Meanwhile the readers see it as unread (an org file) or away (a file in `.aleph/`), and the index keeps
what it holds.

This plan builds that rule for two cases:

- **#1400, the placeholder beside a `.aleph/` file.** It goes through the one reader most `.aleph/` files use
  (`readText`). A new kind, `away`, is one its writers refuse. One request a turn asks for what the readers met.
- **#1399, the dataless file.** Its stamp (no blocks) finds it and its flag confirms it. The listing carries the
  stamp as a fact (`noBlocks`), so a Mac with no such file pays nothing. The readers of what changed turn it into
  `ONLINE_ONLY` (`withOnlineOnly`), and a read in a process of its own downloads it (`downloadByReading`).

**Why a read in a process of its own, with no iCloud request.** The read is what Aleph's main process does today.
Moved to a child, it downloads wherever today's read does, for iCloud and for every File Provider service, with
no iCloud assumption.

**Why the file is found before it is read, with no read in a worker.** The session's reload runs synchronously
from the listing to the landing. A thread, or the jobs process, would hold every save (`reading`) for the whole
download, and offline that wait has no end Aleph controls. Marked unread, only that file waits, and every other
file saves.

The two pieces left out (the main-process rebuilds and the other `.aleph/` files) reuse `away`, `withOnlineOnly`,
`askAway` and `downloadByReading` when their turn comes.

## Decisions already made

### Order and scope

1. **#1400 ships first, in its own commit; #1399 builds on it in a second commit.** Reason: #1399's step for
   `.aleph/` files reuses #1400's `away` kind, and #1400 needs nothing of #1399.

### #1400: the placeholder beside a `.aleph/` file

2. **`FoundText` and `Found<R>` gain `Away`, an interface `{ kind: 'away'; code: string }`.** Reason: three
   writers already write over an `unreadable` file (the V2 rule for a broken copy), so a file kept online only
   needs a kind of its own that no writer writes. It is an interface because the file's
   `consistent-type-definitions` count is frozen.
3. **`readText` names a file away when its read gives `ENOENT` and `.<name>.icloud` stands beside it**
   (`cloudPlaceholder`, `existsSync`). Reason: one stat on a missing read is the whole cost, and every reader of a
   `.aleph/` file through it gets the rule.
4. **Each writer refuses an away file and keeps its record:**
   - `writeTrashFile` returns false;
   - the open keeps the trash file's record (`open-workspace.ts:495` leaves out `away`);
   - `settleCopies` returns at once;
   - `writeCopy` returns false;
   - `takePlaces` passes the group;
   - `writeOne` writes nothing and leaves the group unmarked.

   Reason: the record says what this Mac last read. Once the file is back as recorded, the next write writes it;
   if another computer changed it meanwhile, the rules for a changed file take it.
5. **No retry loop for an away `.aleph/` file.** The next write after it is back writes it: a save that touches
   the trash, the idle check's trash check, the layout's next flush, or the next open's settle (which checks every
   places group). Reason: the index holds the values. A retry loop would render every second while the file is
   away, because the places' `dirty` set re-arms its own flush.
6. **`askAway(file, code)` in `workspace-folder.ts` asks for an away file at most once a minute**
   (`ASK_AGAIN_MS = 60_000`). The files met in one turn go in one request (a microtask), and each ask is logged
   with `console.warn`. Reason: an open reads the 64 places' files in one turn, and one `osascript` serves them
   all.
7. **`askCloudForFile` takes any number of files** (`...files: string[]`); its script asks for each `argv` entry.
   Reason: decision 6's single request. The existing one-file calls stay as they are.
8. **The settings file's own reader (`readSettingsFile`) reads a placeholder as `unreadable`, with code
   `CLOUD_ONLY`, and asks for it (`askAway`).** Reason: there `unreadable` already means "the defaults serve and
   no write replaces it" (backlog #1346), which is the rule wanted. `fileZone` then falls back to the kept index's
   zone.
9. **No toast or words for a `.aleph/` file.** Reason: see Non-goals.

### #1399: the dataless file

10. **`ONLINE_ONLY_CODE = 'ONLINE_ONLY'`, in `@aleph/shared` beside `CLOUD_ONLY_CODE`.** Reason: the main process
    sets it and the toast's words read it (rule 3, types first). A code of its own keeps "iCloud" out of a toast
    about another service's file.
11. **A file is online only when three things hold:** its size is above 0, its blocks are 0, and
    `/usr/bin/stat -f %Xf` shows `SF_DATALESS`. This is `isOnlineOnly` in `platform.ts`: Mac only, false on any
    failure. Reason: measured above. The blocks test costs nothing and finds every candidate. The flag rules out
    compressed and sparse files, which a false yes would leave unread for good.
12. **The flag is asked once per stamp** (`onlineOnlyAt`: a module map by path, holding the size and time it
    judged). Reason: a changed file stays online only through many 5 s polls while the Mac is offline, and one
    1.5 ms answer is enough.
13. **The listing marks `noBlocks: true` on a stamp whose size takes no blocks** (`OrgFileStamp`, set in
    `stampInto` and `stampsOf`). Reason: the stat is already taken there. `withOnlineOnly` returns the listing
    untouched when no stamp carries the mark, so a Mac with no such file reads no extra record.
14. **`withOnlineOnly(dir, listing, records, only)` marks a file kept online only as unread with `ONLINE_ONLY`.**
    It does this when the file's size or time differs from its record, or when it has no record, and works on a
    copy of the listing. It applies in `s.listFolder`, in `s.outsideAmong`, and in the kept open's `changedFiles`
    call. A file as recorded stays in `files`. Reason: every session reader goes through `s.listFolder` and
    `isUnread`, so these take the new state with no change of their own: the save's hold (`holdUnread`),
    `releaseHeld`, `movedIn`, the checks of #1361, and the jobs process's routing. A file as recorded is read by
    nobody, and downloading it would undo the Mac's eviction.
15. **The kept open passes the converted listing to `changedFiles` alone.** If the open falls through to a
    rebuild, it first clears its `ONLINE_ONLY` entries from `unread`. Reason: the rebuild reads every file (see
    Non-goals), so it must report as unread nothing it read.
16. **`downloadByReading(...files)` in `platform.ts`** runs one `spawn('/bin/cat', files, { stdio: 'ignore',
    timeout: 120_000 })`, unref'd, on the Mac only. A file already being read is left out until its process
    closes. Reason: this is the fetcher chosen above. Two minutes is the wait `waitForCloud` gives
    (`CLOUD_WAIT_MS`), and the session's next due retry starts another read.
17. **Two helpers in `workspace-folder.ts`, `keptOnline(code)` and `fetchKeptOnline(files)`, replace the session's
    `CLOUD_ONLY` tests.**
    - `keptOnline(code)` is true for `CLOUD_ONLY` and `ONLINE_ONLY`.
    - `fetchKeptOnline(files)` takes a map of absolute path to code. It calls `askCloudForFile` for the
      placeholders and `downloadByReading` for the rest.
    - They replace the tests in `listFolder`, `askIfCloud`, `tellable`, `cloudNews`, and the open's first notice
      in `state.ts`.

    Reason: one test of "kept online only" covers both mechanisms. `waitForCloud` keeps its `CLOUD_ONLY` test,
    since the jobs process reads a dataless file itself.
18. **The toast's reason for a run of `ONLINE_ONLY` files names no service.** The executor writes it with the
    `ux-writing` skill, starting from "It’s kept online only." (several: "They’re kept online only."). A mix of
    codes gets no reason, as today. Reason: the words stay neutral about the service. The words are written and
    reported, with no approval round (the user's word, 2026-12-07).

### Tests, commits and measurement

19. **Tests fake a dataless file on disk with a new `test-support/dataless-files.ts`:**
    - the file is left sparse at its new size (blocks 0), with a moved time;
    - it wraps `node:fs`, so a read of the file downloads it first and is counted (`downloadReads`);
    - `isOnlineOnly` is mocked to `isMadeDataless`.

    Reason: no test can make a dataless file. This fake behaves as macOS 14 does (a read downloads), so a
    failing-first test shows the main-process read.
20. **#1400's placeholder cases reuse `test-support/icloud-placeholders.ts`** (`evict`, `download`,
    `placeholderOf`). Reason: macOS 13 can't run on this Mac (macOS 27 writes no placeholders), and #1363 showed
    that a placeholder on disk is exactly what Aleph meets.
21. **One e2e spec for #1399 runs on real iCloud: `e2e/online-only.spec.ts`.**
    - It is declared only with `ALEPH_E2E_ICLOUD=1` and iCloud Drive present, through an `if`, as
      `unread-toast.spec.ts` does for root (the ratchet counts every `test.skip`).
    - Its workspace lives in iCloud Drive for the run. A month is written while Aleph is closed, uploaded, and
      evicted with `NSFileManager`'s `evictUbiquitousItemAtURL:error:`.
    - On relaunch, Aleph must log `library/2026-09.org reads again` and show the month's page.

    Reason: this Mac runs macOS 27, where dataless files are real. The log line separates Aleph's new path from
    a read on the main process, which shows the page too.
22. **No e2e for #1400.** Reason: nothing on screen changes. The `icloud-placeholder`, `workspace-settings` and
    trash specs run as regression checks.
23. **No `audit/gestures.spec.ts` entry and no efficiency-ledger line.** Reason: no gesture is added. On a Mac
    with no file kept online only, the added work is a scan of the listing's stamps for a mark. With one, it is a
    read of the records and one 1.5 ms stat per new stamp. `docs/efficiency-audit.md` was read for this.
24. **The executor commits each item by path, and pushes nothing.** Other sessions have staged and unstaged files
    (`docs/plans/big-file-save.md` and `services/child-rows.ts` staged; `services/*`, `ipc/registry.ts` and the
    gate files unstaged). Reason: a plain `git commit` would take their staged files. The briefing session pushes,
    posts the `Status:` comments, and rebuilds the user's Aleph.

## States and motion

**#1400:** nothing new on screen.

**#1399:** nothing new is drawn. A page from a file kept online only stays as it was until the file is down,
then changes as any reload changes it. A file still online only after a minute raises #1362's failure toast with
decision 18's reason:
- hidden;
- shown: rising 8 px and fading in over `base`;
- holding for 8 s;
- leaving: fading over `slow`;
- replaced in place by a later toast.

With reduced motion it fades with no rise. It shows once a session per file.

## Steps

**Where to work.** In `/Users/migueltavares/Documents/claude/aleph` on `main`, every `pnpm` command in
`packages/desktop` unless named.

**What to leave alone.** Other sessions hold uncommitted files: `electron/main/services/*`, `ipc/registry.ts`,
`search.ts`, `trash-view.ts`, several test files, `eslint-suppressions.json`,
`docs/quality/file-size-ceilings.json`, `docs/plans/split-placements.md`, `docs/plans/big-file-save.md` and
`build/icon.icon`. Touch none of them. Every file this plan edits is named in its steps.

**Runs.** Say how long a run takes before starting it. Never run plain `pnpm test`.

**Lint to keep while writing:**
- `console.log` is an error: use `console.warn` or `console.error`.
- A number in a template string is an error: wrap it in `String()`.
- No new `!` assertion.
- An arrow whose body is a void call needs a block body.
- Each new or changed function stays under complexity 20, cognitive complexity 15, nesting depth 4 and 5
  parameters. The functions that already carry a suppression keep their count when they grow: `openWorkspaceIndex`,
  `writeCopy`, `takePlaces`, `changedFiles`, `foundAway`, `installOutside` and `installState`.
- `writeOne` (graph-places) and `settleCopies` carry none, so keep their additions as written below.

Run `pnpm format:fix <files>` on your own files before staging.

### Part A: #1400

**A1. Failing tests first.** Add to each of `electron/main/workspace-files.test.ts`,
`electron/main/workspace-trash.test.ts`, `electron/main/graph-places.test.ts` and
`electron/main/workspace-settings.test.ts`:
- `import { askCloudForFile } from './platform.js'`;
- `vi.mock('./platform.js', async (original) => ({ ...(await original<typeof import('./platform.js')>()), askCloudForFile: vi.fn() }))`;
- `vi.mocked(askCloudForFile).mockReset()` in its `afterEach` (add one where the file has none);
- `import { download, evict, placeholderOf } from '../../test-support/icloud-placeholders.js'`.

Then write these cases. Each one names #1400 in its title.

- **K6**, in `platform.test.ts`, describe "asking iCloud for a file (#1363)": "asks for several files in one
  request (#1400)". On `darwin`, `askCloudForFile('/w/.aleph/trash.org', '/w/.aleph/settings.json')` calls
  `execFile` once with
  `'/usr/bin/osascript', ['-l', 'JavaScript', '-e', expect.stringContaining('argv.map'), '/w/.aleph/trash.org', '/w/.aleph/settings.json'], expect.any(Function)`.
  Then `askCloudForFile()` with no file calls nothing more.
- **C1**, `workspace-files.test.ts`, describe "the copies’ files": "reads a copy iCloud keeps online only as away,
  and asks iCloud for it once a minute".
  - Set-up: `writeCopyText(folder, WIDTHS.name, '{}\n')`, then `evict(file)`.
  - `readCopy(folder, WIDTHS, 0)` equals `{ kind: 'away', code: 'CLOUD_ONLY' }`.
  - `await vi.waitFor(() => { expect(askCloudForFile).toHaveBeenCalledExactlyOnceWith(file) })`.
  - A second `readCopy`, then `await Promise.resolve()`: still called once.
- **C2**, describe "the session’s copies": "leaves a copy iCloud keeps online only as it is, and writes it at the
  first flush once it is back". Use the set-up of "replaces an unreadable file at its next write".
  - Once the widths file is written: `evict(file)`, change a width, `copies.flushLayout()`.
  - `existsSync(file)` is false and `existsSync(placeholderOf(file))` is true.
  - `download(file)`, then `copies.flushLayout()`: the file holds the new width.
- **C3**, describe "in a session": "a relaunch with the settings file under iCloud’s placeholder keeps the settings
  and its record, and writes nothing beside it". Model it on the relaunch cases at line 268.
  - A session writes a setting and closes; `evict(settingsFile)`.
  - A new session opens. The setting is as before (`settingsFromIndex`).
  - `existsSync(settingsFile)` is false.
  - The `settings.json` row of `aleph_file_state` (`readRecords`) is unchanged.
  - Close; `download(settingsFile)`.
- **T1**, `workspace-trash.test.ts`: "leaves a trash file iCloud keeps online only as it is, writes none beside
  it, and writes it once it is back".
  - Trash A; `writeTrashFile` is true; `evict(trashFile)`.
  - Trash B; `writeTrashFile` is false; `existsSync(trashFile)` is false; the placeholder stands.
  - `download(trashFile)`; `writeTrashFile` is true; the file holds B's entry.
- **T2**: "reads a trash file iCloud keeps online only as away, and the index’s trash stands".
  - `readTrashFile(root)` gives `{ kind: 'away', code: 'CLOUD_ONLY' }`.
  - `trashFileStands(record, found)` is true.
  - `trashToLoad(found, record, own)` is `own().text`.
- **T3**, with the file's session harness: "a relaunch with the trash file under iCloud’s placeholder keeps its
  record and writes nothing beside it".
  - A session trashes A and closes; `evict(trashFile)`; a new session opens.
  - `existsSync(trashFile)` is false.
  - The `trash.org` record (`readRecords`) is unchanged.
  - `download(trashFile)`, then trash B in the session: the file holds both entries within 8 s.
  - This case holds `open-workspace.ts:495`.
- **G1**, `graph-places.test.ts`, describe "a group’s file taken": "keeps the record of a group’s file iCloud keeps
  online only, and takes nothing from it".
  - Record a group's file; `evict` it.
  - `takePlaces(db, readPlaceFiles(folder), undefined, readRecords(db), Date.now())` is `[]`.
  - The group's record stands.
- **G2**, describe "the session’s places": "writes nothing beside a group’s file iCloud keeps online only, and
  writes it once it is back".
  - Move a place in the group; `evict` its file; `flushNow()`.
  - No file at the group's path; the placeholder stands.
  - `download` it, then `taken()` and `flushNow()`: the file holds the place.
- **S1**, `workspace-settings.test.ts`, describe "workspace settings": "a write with no session open leaves a
  settings file iCloud keeps online only as it is, and reads no zone from it".
  - `writeWorkspaceSettings(dir, { timeZone: 'Europe/Lisbon' })`, then `evict(settingsPath(dir))`.
  - `writeWorkspaceSettings(dir, { … })`: `existsSync(settingsPath(dir))` is false; the placeholder stands.
  - `fileZone(dir)` is null.
  - `await vi.waitFor` sees `askCloudForFile` called with `settingsPath(dir)`.

**Check:**
```
pnpm test:guarded electron/main/platform.test.ts electron/main/workspace-files.test.ts electron/main/workspace-trash.test.ts electron/main/graph-places.test.ts electron/main/workspace-settings.test.ts
```
About 15 s, plus any wait for another session's run. K6, C1, C2, C3, T1, T2, T3, G1, G2 and S1 fail; every older
case passes.

**A2. `platform.ts`.** `DOWNLOAD_FROM_ICLOUD` becomes:
```ts
const DOWNLOAD_FROM_ICLOUD =
  'function run(argv) { ObjC.import("Foundation"); const fm = $.NSFileManager.defaultManager; return argv.map(function (p) { return fm.startDownloadingUbiquitousItemAtURLError($.NSURL.fileURLWithPath(p), null) ? "asked" : "refused" }).join(" ") }'
```
- `askCloudForFile(...files: string[]): void` returns when `!IS_MAC || files.length === 0`.
- It passes `...files` after the script.
- Its warning names `files.join(', ')`.
- Its doc comment says "each of `files`, in one request".

**Check:** `pnpm test:guarded electron/main/platform.test.ts` passes, K6 included.

**A3. `workspace-folder.ts`.** After `waitForCloud`:
```ts
/** How often a file kept online only that a reader meets is asked for again (#1400): once a minute at most. */
const ASK_AGAIN_MS = 60_000
/** When each file kept online only was last asked for at a read, by its path. */
const askedAt = new Map<string, number>()
/** The files met in this turn, asked for together once it ends: the open's 64 places' files are one request. */
const asking = new Map<string, string>()

/** Each of `files` (a path and its code) fetched from where it is kept online only: iCloud asked for its placeholders (#1363), in one request. Any other code is left. */
export function fetchKeptOnline(files: ReadonlyMap<string, string>): void {
  const cloud = [...files].filter(([, code]) => code === CLOUD_ONLY_CODE).map(([file]) => file)
  if (cloud.length > 0) askCloudForFile(...cloud)
}

/**
 * A reader met `file` kept online only, with `code` (#1400): it is asked for
 * at most once a minute, with the others met in the same turn, and logged as
 * it is. The reader takes it as away, and nothing writes over it.
 */
export function askAway(file: string, code: string): void {
  const now = Date.now()
  if (now - (askedAt.get(file) ?? -Infinity) < ASK_AGAIN_MS) return
  askedAt.set(file, now)
  console.warn(`[workspace] ${file} is kept online only (${code}): Aleph asked for it, and writes nothing over it until it is back`)
  if (asking.size === 0) queueMicrotask(sendAsking)
  asking.set(file, code)
}

/** The files met in the turn, fetched together. */
function sendAsking(): void {
  const files = new Map(asking)
  asking.clear()
  fetchKeptOnline(files)
}
```
**Check:** `pnpm typecheck` is clean.

**A4. `workspace-files.ts`.**
- Add the interface after `Found`:
  ```ts
  /** A file a sync service keeps online only (#1400, #1399): it stands for the file, unread. The index's copy stands, its record stays, Aleph asks for it, and nothing writes over it until it is back. */
  export interface Away {
    kind: 'away'
    code: string
  }
  ```
  `Found<R>` and `FoundText` each gain `| Away`.
- Import `existsSync` (`node:fs`), `CLOUD_ONLY_CODE` (`@aleph/shared`), and `askAway` and `cloudPlaceholder`
  (`./workspace-folder.js`).
- `readText` becomes:
  ```ts
  /** The file `name` in `folder`'s `.aleph/`, as it is now. One iCloud keeps online only, its `.<name>.icloud` beside it (macOS 13), is away (#1400). */
  export function readText(folder: string, name: string): FoundText {
    const file = join(folder, SETTINGS_DIR, name)
    try {
      const text = readFileSync(file, 'utf8')
      return { kind: 'text', text, sha256: hashText(text) }
    } catch (error) {
      // why: the failure is the answer, 'missing', 'away' or 'unreadable' with its error, which each caller handles by its kind.
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') return { kind: 'unreadable', error }
      return existsSync(cloudPlaceholder(file)) ? away(file, CLOUD_ONLY_CODE) : { kind: 'missing' }
    }
  }

  /** `file` kept online only, asked for (`askAway`). */
  function away(file: string, code: string): Away {
    askAway(file, code)
    return { kind: 'away', code }
  }
  ```
- In `settleCopies`' callback, the line `if (rules?.leave === true || f.kind === 'held') return` becomes
  `if (rules?.leave === true || f.kind === 'held' || f.kind === 'away') return`. Above it goes the comment
  `// A copy kept online only keeps its record, and waits (#1400).`
- In `writeCopy`, right after `const raw = readText(folder, copy.name)`:
  ```ts
  // A copy kept online only is written by the first write once it is back (#1400).
  if (raw.kind === 'away') return false
  ```
- In the header's "At every open, per file" list, add after "unreadable": "- kept online only (#1400, iCloud's
  placeholder beside it): the index stands, its record stays, Aleph asks for it, and nothing writes it until it is
  back;"

**Check:** `pnpm typecheck` is clean. Any `.kind` switch the typecheck names that this plan doesn't is a stop.

**A5. `workspace-trash.ts`.**
- In `writeTrashFile`, right after `const found = readText(folder, TRASH_FILE)`:
  ```ts
  // A trash file kept online only is never written over (#1400): the next write after it is back writes it.
  if (found.kind === 'away') return false
  ```
- In `TrashFile.write`, the error line becomes
  `` `[workspace] .aleph/${TRASH_FILE} changed outside Aleph, or is kept online only: it is left as it is` ``.
- In the header list, add: "- kept online only (#1400): the index stands, its record stays, and nothing writes it
  until it is back."

**A6. `open-workspace.ts`.**
- Line 495 becomes `if (trashFile.kind !== 'text' && trashFile.kind !== 'away' && !hold) {`. Its comment above
  gains "One kept online only keeps its record and waits (#1400)."
- The log at line 617 becomes
  `` `[workspace] .aleph/${TRASH_FILE} changed outside Aleph, or is kept online only, while it opened: left as it is` ``.

**A7. `graph-places.ts`.**
- In `takePlaces`, first in the loop's `try`:
  ```ts
  // Kept online only (#1400): its record stays, and a check or the next open takes it once it is back.
  if (f.kind === 'away') continue
  ```
- In `check()`, the filter line becomes
  `for (const [g, f] of found) if (f.kind === 'missing' || f.kind === 'away') found.delete(g)`, with its comment
  "A file gone or kept online only here is no change to take."
- In `writeOne`, right after `const file = readText(this.folder, name)`:
  ```ts
  // Kept online only (#1400): nothing is written beside it; the group is written at its next change, or the next open, once it is back.
  if (file.kind === 'away') return wrote
  ```

**A8. `workspace-settings.ts`, `readSettingsFile`.** Hoist `const path = settingsPath(dir)`. The `catch` becomes:
```ts
  } catch (err) {
    // why: only a missing file is gone; any other failure is told apart, so no write replaces what it couldn't read. One iCloud keeps online only (#1400) is one it couldn't read.
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') return { kind: 'unreadable', err }
    if (!existsSync(cloudPlaceholder(path))) return { kind: 'missing' }
    askAway(path, CLOUD_ONLY_CODE)
    return { kind: 'unreadable', err: Object.assign(new Error('iCloud keeps it online only'), { code: CLOUD_ONLY_CODE }) }
  }
```
- Import `CLOUD_ONLY_CODE` (`@aleph/shared`), and `askAway` and `cloudPlaceholder` (`./workspace-folder.js`).
- Add one sentence to the header: "A file iCloud keeps online only (#1400) reads as unreadable, and is asked for."

**Check for A2 to A8:**
```
pnpm test:guarded electron/main/platform.test.ts electron/main/workspace-folder.test.ts electron/main/workspace-files.test.ts electron/main/workspace-trash.test.ts electron/main/graph-places.test.ts electron/main/workspace-settings.test.ts electron/main/open-workspace.test.ts electron/main/workspace.test.ts
```
All pass: A1's ten cases, and every older case. About 2 minutes.

**A9. Docs** (scan each new sentence for the banned words and shapes).
- **`docs/engine.md`, "Copies in `.aleph/`".** A paragraph after the settings paragraphs:

  > A file in `.aleph/` that iCloud keeps online only is away (#1400, `readText` in `workspace-files.ts`): on macOS
  > 13 a hidden `.<name>.icloud` stands where the file was, and every read through `readText` that finds it reads
  > the file as `away`. The index's copy stands, its record stays, and Aleph asks iCloud for it (`askAway`, at most
  > once a minute, the files met in one turn in one request). Nothing writes over it: the open's settle, the
  > session's next write and the places' groups leave it, and write it at their next write once it is back. The
  > settings file read with no session open reads it as unreadable, and writes nothing.

  A rules bullet:

  > **A file in `.aleph/` kept online only** (`workspace-files.test.ts`, `workspace-trash.test.ts`,
  > `graph-places.test.ts`, `workspace-settings.test.ts`, their #1400 and #1399 cases): a new reader of a file in
  > `.aleph/` reads it through `readText`, and a new writer writes nothing over a file it read as `away`.
- **`docs/engine.md`, "The trash".** After its first paragraph:

  > A trash file kept online only (#1400) is away: the index's trash stands, its record stays, and nothing writes
  > it until it is back; then the next save that touches the trash, or the idle check, writes it. A rebuild that
  > finds it away loads the index's own trash, or none on a new computer, and the next open joins the file once it
  > is back.
- **`docs/spec.md`, §4.3.** After the #1363 sentence ("…and says so after a minute (#1363)."):

  > The workspace's own files in `.aleph/` that iCloud keeps online only keep the index's copy, and nothing is
  > written beside them until they are back (#1400).

**A10. Gates, e2e and the commit.**
- **Lint.** From the repo root: `node --max-old-space-size=8192 node_modules/eslint/bin/eslint.js <every touched .ts file>`,
  with no error (the frozen counts are applied).
- **Ratchet.** `pnpm check:ratchet --only <every touched file>` passes.
- **Typecheck.** `pnpm --filter @aleph/shared typecheck` and `pnpm typecheck` are clean.
- **Devices set.** The devices, role, take and open set, about 2.5 min:
  ```
  pnpm test:guarded electron/main/document/devices.test.ts electron/main/document/devices-cases.test.ts electron/main/document/devices-joining.test.ts electron/main/document/devices-after-a-take.test.ts electron/main/document/devices-seeded-apart.test.ts electron/main/document/role.test.ts electron/main/writer-role.test.ts electron/main/document/take-line.test.ts electron/main/document/take-progress.test.ts electron/main/services/take-away.test.ts electron/main/open-settle.test.ts electron/main/open-heap.test.ts electron/main/open-offload.test.ts
  ```
  12 files pass and `open-heap` skips: 284 passed and 1 skipped on 2026-12-06.
- **E2E regression.** A scratch build (about 1 minute), then the regression specs (about 4 minutes), as
  `docs/testing.md` says. Never package into `release/`.
  ```
  node_modules/.bin/electron-vite build && node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=$SCRATCH/release
  env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph node_modules/.bin/playwright test e2e/icloud-placeholder.spec.ts e2e/workspace-settings.spec.ts e2e/trash-view.spec.ts e2e/trashed-field-relaunch.spec.ts --workers=1
  ```
  Every test passes.
- **Commit, by path:** `git add <your files>`, then `git commit -F <message file> -- <your files>`. The files are
  this plan, the code and test files above, `docs/engine.md` and `docs/spec.md`. The message:
  `fix(workspace): a file in .aleph/ iCloud keeps online only is read as away, and nothing is written beside it (backlog #1400)`.
  The body says what changed, in the plan's words, then ends with `Closes macedotavares/aleph-backlog#1400` and
  the attribution lines your environment gives.
- **The commit hook** runs ESLint, prettier, tsc, knip, depcruise and jscpd. If a hook fails, fix your own files;
  never `--no-verify`.

### Part B: #1399

**B1. The fake dataless file.** New file `packages/desktop/test-support/dataless-files.ts`:
```ts
// Files whose bytes a sync service keeps online only, as macOS 14 leaves them (#1399,
// docs/plans/icloud-placeholders-reads.md): the file keeps its name, size and time and holds no bytes on disk
// until a read downloads them, holding the reader meanwhile (Apple's TN3150). No test can use a sync service:
// `makeDataless` leaves the file sparse at its size (no blocks on disk, as a dataless file has none) with a moved
// time, and a read of it through the mocked `node:fs` downloads it first, as the system does, and is counted
// (`downloadReads`). Only the system sets the flag `isOnlineOnly` (platform.ts) reads: a test mocks it to
// `isMadeDataless`. A test file mocks `node:fs` with `withDataless`, over `withUnreadable` where it uses both:
//
//   vi.mock('node:fs', async (original) =>
//     (await import('../../test-support/dataless-files.js')).withDataless(await original<typeof import('node:fs')>()),
//   )

import type * as NodeFs from 'node:fs'
import { resolve } from 'node:path'

/** What each dataless file downloads to, by its resolved path. */
const away = new Map<string, { bytes: Buffer; mtime: Date }>()
/** How many reads of each downloaded it. */
const reads = new Map<string, number>()
/** The `node:fs` the mock was made from: what this module writes with. */
let real: typeof NodeFs | null = null

function need(): typeof NodeFs {
  if (real === null) throw new Error('mock node:fs with withDataless first')
  return real
}

/** `file` as macOS 14 leaves a file whose bytes a sync service keeps online only: `text` (a version another computer wrote) or its own bytes kept, the file sparse at their size, its time a second later. */
export function makeDataless(file: string, text?: string): void {
  const fs = need()
  const bytes = text === undefined ? fs.readFileSync(file) : Buffer.from(text)
  const mtime = new Date((fs.existsSync(file) ? fs.statSync(file).mtimeMs : Date.now()) + 1000)
  fs.writeFileSync(file, '')
  fs.truncateSync(file, bytes.length)
  fs.utimesSync(file, mtime, mtime)
  away.set(resolve(file), { bytes, mtime })
}

/** The download: the bytes written, the time kept, as the system's download keeps the file's size and time. */
export function materialize(file: string): void {
  const kept = away.get(resolve(file))
  if (kept === undefined) throw new Error(`${file} was never made dataless`)
  away.delete(resolve(file))
  const fs = need()
  fs.writeFileSync(file, kept.bytes)
  fs.utimesSync(file, kept.mtime, kept.mtime)
}

/** Whether `file` is dataless still. */
export function isMadeDataless(file: string): boolean {
  return away.has(resolve(file))
}

/** How many reads downloaded `file`: each is one a process held for. */
export function downloadReads(file: string): number {
  return reads.get(resolve(file)) ?? 0
}

/** Every file forgotten, and the counts: after each case. */
export function forgetDataless(): void {
  away.clear()
  reads.clear()
}

/** A read of a dataless file downloads it first, and is counted. */
function downloadOnRead(file: unknown): void {
  if (typeof file !== 'string' || !away.has(resolve(file))) return
  reads.set(resolve(file), downloadReads(file) + 1)
  materialize(file)
}

/** `fs` whose reads and copies of a dataless file download it first. */
export function withDataless<T extends { readFileSync: (...args: never[]) => unknown; copyFileSync: (...args: never[]) => unknown }>(fs: T): T {
  real = fs as unknown as typeof NodeFs
  const read = fs.readFileSync as (file: unknown, ...rest: unknown[]) => unknown
  const copy = fs.copyFileSync as (from: unknown, ...rest: unknown[]) => unknown
  return {
    ...fs,
    readFileSync: (file: unknown, ...rest: unknown[]): unknown => {
      downloadOnRead(file)
      return read(file, ...rest)
    },
    copyFileSync: (from: unknown, ...rest: unknown[]): unknown => {
      downloadOnRead(from)
      return copy(from, ...rest)
    },
  }
}
```
**Check:** `pnpm typecheck` is clean.

**B2. Failing tests first.**

**Mocks.** In `workspace-folder.test.ts`, `unread-files.test.ts`, `open-workspace.test.ts`,
`workspace-files.test.ts` and `workspace-trash.test.ts`:
- Mock `node:fs` as `withDataless(withUnreadable(original))`. Where the file mocked no `node:fs` before
  (`workspace-files.test.ts`), use `withDataless(original)`.
- Mock `./platform.js` with `askCloudForFile: vi.fn(), isOnlineOnly: vi.fn(), downloadByReading: vi.fn()` over
  the original.
- In `beforeEach`: `vi.mocked(isOnlineOnly).mockImplementation(isMadeDataless)`.
- In `afterEach`: `forgetDataless()` and `mockReset()` of the three mocks.

**`platform.test.ts`.** `loadOn` also mocks `spawn` in `node:child_process`. The fake returns
`{ once: vi.fn(), unref: vi.fn() }` and keeps its `once` listeners, so a test can fire `'close'`. Then a describe
"files whose bytes a sync service keeps online only (#1399)":
- **K3:** on `darwin`, `isOnlineOnly('/w/a.org')` with `execFileSync` answering `'40000060\n'` is true. It was
  called with `'/usr/bin/stat', ['-f', '%Xf', '/w/a.org'], { encoding: 'utf8', timeout: 2000 }`. With `'20\n'` it
  is false; with a throw it is false.
- **K4:** on `linux` and `win32`, false, and `execFileSync` not called.
- **K5:** on `darwin`:
  - `downloadByReading('/w/a.org', '/w/b.org')` spawns
    `'/bin/cat', ['/w/a.org', '/w/b.org'], { stdio: 'ignore', timeout: 120_000 }` and calls `unref`;
  - a second call with `'/w/a.org', '/w/c.org'` spawns with `['/w/c.org']` alone;
  - once the first child's `'close'` fires, a call with `'/w/a.org'` spawns again;
  - on `linux`, nothing spawns.

**`workspace-folder.test.ts`**, a describe "a file whose bytes a sync service keeps online only (#1399)". Each
case writes `home.org` and `library/2026-10.org` in its folder.
- **D1:** after `makeDataless(month)`, `listOrgFiles(dir).files.get(MONTH)` has `noBlocks: true`, and
  `home.org`'s stamp has no `noBlocks`.
- **D2:** `records` is `listOrgFiles(dir).files` taken before `makeDataless(month, edited)`. Then
  `held = withOnlineOnly(dir, listing, () => records, namedByLayout)`:
  - `held.files.has(MONTH)` is false;
  - `held.unread.get(MONTH)` is `'ONLINE_ONLY'`;
  - the `listing` passed in still has `MONTH` in `files`.
- **D3:** `records` taken after `makeDataless(month)`: `held.files.has(MONTH)` is true and `held.unread` is empty.
- **D4:** `isOnlineOnly` mocked to false. After `makeDataless(month, edited)`, `withOnlineOnly` twice: `MONTH` stays
  in `files`, and `isOnlineOnly` was called once.
- **D5:** `changedFiles(dir, records, namedByLayout, held, undefined, undefined, undefined, out)` has no entry for
  `MONTH`. `out.get(MONTH)` is `'ONLINE_ONLY'`. `downloadReads(month)` is 0.
- **D6:** `fetchKeptOnline(new Map([[a, 'CLOUD_ONLY'], [b, 'ONLINE_ONLY'], [c, 'ONLINE_ONLY'], [d, 'EIO']]))`
  calls `askCloudForFile` once with `(a)` and `downloadByReading` once with `(b, c)`.

**`workspace-files.test.ts`:**
- **C4:** "reads a copy whose bytes a sync service keeps online only as away, reads none of it here, and has it
  downloaded (#1399)". Write the widths file, then `makeDataless(file)`:
  - `readCopy(...)` gives `{ kind: 'away', code: 'ONLINE_ONLY' }`;
  - `downloadReads(file)` is 0;
  - `await vi.waitFor` sees `downloadByReading` called with `file`.

**`workspace-trash.test.ts`:**
- **T4:** "leaves a trash file whose bytes are online only unread here, and writes nothing over it (#1399)". Trash
  A, `writeTrashFile` true, `makeDataless(trashFile)`, trash B:
  - `writeTrashFile` is false;
  - `downloadReads(trashFile)` is 0;
  - `materialize(trashFile)`, then `writeTrashFile` is true.

**`unread-files.test.ts`**, a describe "a file whose bytes a sync service keeps online only (#1399)":
- **L1** (timeout 40 s): "keeps its page while its bytes are online only, has it downloaded, and reads it once it
  is down".
  - `started()`; spy on `console.error` and `console.warn`; keep the month's record.
  - `edited` is the month's text with the page renamed `'A page, edited on another Mac'`, read before
    `makeDataless(month, edited)`.
  - Wait (8 s) for `unreadLines(error, MONTH)` to hold a line with `ONLINE_ONLY`.
  - `downloadByReading` was called with `month`.
  - Sleep 6 s. The page reads `'A page of October'`, the month's record is unchanged, `heard` is empty, and
    `downloadReads(month)` is 0.
  - `materialize(month)`. Within 15 s the page shows the edit, and `readsAgain(warn, MONTH)` has one line.
  - `serializeWorkspace` equals `readFolderText(folder)`.
- **L2** (timeout 40 s): "a save holds back the month while its bytes are online only, and writes it once it is
  down".
  - `started()`; `makeDataless(month)` (same text, time moved); wait for the `ONLINE_ONLY` line.
  - `updateBlock` PAGE to `'A page typed in Aleph'` and NOTE to `'A note typed in Aleph'`.
  - Wait (8 s) for `home.org` to hold the note. `ahead(s)` is `[MONTH]`, `isMadeDataless(month)` is true, and
    `downloadReads(month)` is 0.
  - `materialize(month)`. Within 15 s the month holds `'* A page typed in Aleph\n'`; within 4 s `ahead(s)` is
    empty.
  - `serializeWorkspace` equals the folder's text.
- **L3** (timeout 40 s): "an open that finds the month changed while its bytes are online only keeps its page, has
  it downloaded, and tells no window yet".
  - `startedHearing(() => true)`, close it, `session = null`; `makeDataless(month, edited)`.
  - `hear = vi.fn(() => true)`, `startedHearing(hear)`.
  - The page reads `'A page of October'`, `downloadByReading` was called with `month`, `hear` was not called, and
    `downloadReads(month)` is 0.
  - `materialize(month)`; within 15 s the page shows the edit.
- **L4** (timeout 150 s): "tells the window only once the month has stayed online only a minute, and once". As
  #1363's I3, with `makeDataless(month, edited)`: `hear` is called once, with
  `[[{ path: MONTH, code: 'ONLINE_ONLY' }]]`, at least 60 s after the change. After `materialize(month)` it is
  still called once.

**`open-workspace.test.ts`:**
- **O9:** "a kept open that falls through to a rebuild reads a file whose bytes are online only, and names it
  unread no more (#1399)".
  - First open with `options({ zone: 'UTC' })`, closed; `makeDataless(org)`.
  - `openWorkspaceIndex(dir, dirname(org), options({ zone: 'Europe/Lisbon' }))` is ok, with path `'rebuilt'`,
    `opened.unread` equal to `new Map()`, and the note `'A note worth keeping'`.
  - `downloadReads(org)` is 1: the rebuild's read, which follow-up 1 moves.
  - This case passes before the change. It holds B7's clearing line.
  - Keep the file under 1,000 lines: 940 now, about 970 after.

**Check:**
```
pnpm test:guarded electron/main/platform.test.ts electron/main/workspace-folder.test.ts electron/main/workspace-files.test.ts electron/main/workspace-trash.test.ts electron/main/unread-files.test.ts electron/main/open-workspace.test.ts
```
About 8 minutes. K3, K4, K5, D1 to D6, C4, T4 and L1 to L4 fail. O9 and every older case pass. A missing export
gives a `TypeError` at this point, which is the expected failure.

**B3. Shared.** In `packages/shared/src/types/workspace.ts`, after `CLOUD_ONLY_CODE`:
```ts
/** The code of a file whose bytes a sync service keeps online only (#1399): macOS 14's dataless file, under its own name, which a read would download (TN3150). */
export const ONLINE_ONLY_CODE = 'ONLINE_ONLY'
```
**Check:** `pnpm --filter @aleph/shared typecheck`.

**B4. `platform.ts`.** Import `spawn` beside `execFile` and `execFileSync`. After `askCloudForFile`:
```ts
/** The flag macOS sets on a file whose bytes a sync service keeps online only (`SF_DATALESS`, sys/stat.h). */
const SF_DATALESS = 0x40000000

/**
 * Whether a sync service keeps `file`'s bytes online only (#1399): macOS
 * 14's dataless file, which a read downloads, holding the reader meanwhile
 * (TN3150). Its flags are read by `/usr/bin/stat`, which downloads nothing.
 * False elsewhere, and when the call fails.
 */
export function isOnlineOnly(file: string): boolean {
  if (!IS_MAC) return false
  try {
    const flags = Number.parseInt(execFileSync('/usr/bin/stat', ['-f', '%Xf', file], { encoding: 'utf8', timeout: 2000 }).trim(), 16)
    return (flags & SF_DATALESS) !== 0
  } catch {
    // why: a file whose flags won't read is read as any file is, as before #1399.
    return false
  }
}

/** How long a read that downloads files runs before it is stopped: the two minutes a rebuild waits for iCloud. */
const DOWNLOAD_MAX_MS = 120_000
/** The files a read is downloading now, each read by one process at a time. */
const downloading = new Set<string>()

/**
 * Has each of `files`, whose bytes a sync service keeps online only,
 * downloaded (#1399): one `/bin/cat` reads them to nowhere in a process of
 * its own, which the system holds while each downloads (TN3150), and the
 * window's process goes on. It returns at once; the next listing finds each
 * file whole. A file already being read is left out, and a read stops after
 * `DOWNLOAD_MAX_MS`. Nothing elsewhere.
 */
export function downloadByReading(...files: string[]): void {
  if (!IS_MAC) return
  const fresh = files.filter((file) => !downloading.has(file))
  if (fresh.length === 0) return
  for (const file of fresh) downloading.add(file)
  const done = (): void => {
    for (const file of fresh) downloading.delete(file)
  }
  const child = spawn('/bin/cat', fresh, { stdio: 'ignore', timeout: DOWNLOAD_MAX_MS })
  child.once('error', (error) => {
    console.warn(`[org] ${fresh.join(', ')} could not be downloaded:`, error.message)
    done()
  })
  child.once('close', done)
  child.unref()
}
```
**Check:** `pnpm test:guarded electron/main/platform.test.ts` passes K3 to K6 and every older case.

**B5. `workspace-folder.ts`.**
- Import `ONLINE_ONLY_CODE` (`@aleph/shared`), and `isOnlineOnly` and `downloadByReading` (`./platform.js`).
- `OrgFileStamp` gains:
  ```ts
  /** Its size takes no blocks on disk (#1399): its bytes may be kept online only by a sync service, or it is sparse or compressed; `onlineOnlyAt` tells. */
  noBlocks?: true
  ```
- Add the stamp helper, used by `stampInto` (`out.files.set(path, stampOf(stat))`) and `stampsOf`
  (`out.set(path, stampOf(stat))`):
  ```ts
  /** A file's stamp from its stat: its size and time, and whether its size takes no blocks on disk. */
  const stampOf = (stat: { size: number; mtimeMs: number; blocks: number }): OrgFileStamp =>
    stat.size > 0 && stat.blocks === 0 ? { size: stat.size, mtimeMs: stat.mtimeMs, noBlocks: true } : { size: stat.size, mtimeMs: stat.mtimeMs }
  ```
- Add:
  ```ts
  /** Each file `onlineOnlyAt` judged, by its path, with the stamp it judged at: a stamp is asked of the system once. */
  const judged = new Map<string, { at: string; online: boolean }>()

  /** Whether a sync service keeps the bytes of `file`, at `stamp`, online only (#1399): only a size that takes no blocks is asked of the system (`isOnlineOnly`), once a stamp. */
  export function onlineOnlyAt(file: string, stamp: OrgFileStamp): boolean {
    if (stamp.noBlocks !== true) return false
    const at = `${String(stamp.size)}:${String(stamp.mtimeMs)}`
    const was = judged.get(file)
    if (was?.at === at) return was.online
    const online = isOnlineOnly(file)
    judged.set(file, { at, online })
    return online
  }

  /** Whether a read of `file` now would download its bytes from a sync service (#1399): a reader of one file asks this before it reads. */
  export function onlineOnlyFile(file: string): boolean {
    let stat
    try {
      stat = statSync(file, { throwIfNoEntry: false })
    } catch {
      // why: a file whose size won't read is read as any file is, and its read reports what fails.
      return false
    }
    return stat?.isFile() === true && onlineOnlyAt(file, stampOf(stat))
  }

  /**
   * `listing` as a reader of what changed takes it (#1399): a file `only`
   * passes whose bytes a sync service keeps online only, and whose size or
   * time is not its record's or that has none, is unread with `ONLINE_ONLY`,
   * out of the files, since a read here would download it and hold this
   * process meanwhile (TN3150). A file as recorded stays: nothing reads it.
   * A copy of the listing; the listing itself when no stamp takes no
   * blocks, so `records` is read only then.
   */
  export function withOnlineOnly(
    dir: string,
    listing: FolderListing,
    records: () => ReadonlyMap<string, OrgFileStamp>,
    only: (path: string) => boolean,
  ): FolderListing {
    if (![...listing.files.values()].some((stamp) => stamp.noBlocks === true)) return listing
    const recorded = records()
    const out: FolderListing = { files: new Map(listing.files), unread: new Map(listing.unread) }
    for (const [path, stamp] of listing.files) {
      if (stamp.noBlocks !== true || !only(path)) continue
      const r = recorded.get(path)
      if (r !== undefined && r.size === stamp.size && r.mtimeMs === stamp.mtimeMs) continue
      if (!onlineOnlyAt(join(dir, path), stamp)) continue
      out.files.delete(path)
      out.unread.set(path, ONLINE_ONLY_CODE)
    }
    return out
  }

  /** Whether `code` names a file kept online only (#1363, #1399): judged at every listing, fetched at each retry, told after a minute. */
  export const keptOnline = (code: string): boolean => code === CLOUD_ONLY_CODE || code === ONLINE_ONLY_CODE
  ```
- `fetchKeptOnline` gains, after the iCloud line:
  ```ts
  const online = [...files].filter(([, code]) => code === ONLINE_ONLY_CODE).map(([file]) => file)
  if (online.length > 0) downloadByReading(...online)
  ```
  Its doc comment adds "and each file whose bytes are online only read in a process of its own (#1399)".
- The header comment gains one sentence: "A file whose bytes a sync service keeps online only is found before a
  read (#1399, `withOnlineOnly`)."

**Check:** `pnpm test:guarded electron/main/workspace-folder.test.ts` passes D1 to D6 and every older case.

**B6. The `.aleph/` reads.**
- **`workspace-files.ts`, `readText`:** after `const file = …`:
  ```ts
  // Bytes a sync service keeps online only are downloaded by a read of their own, never here (#1399).
  if (onlineOnlyFile(file)) return away(file, ONLINE_ONLY_CODE)
  ```
  Import `ONLINE_ONLY_CODE` and `onlineOnlyFile`. In the header, the sentence "The open reads them as it reads the
  org file, synchronously, so a file iCloud evicted downloads as it is read." becomes "The open reads them as it
  reads the org file, synchronously; a file whose bytes are online only is away, and downloaded by a read of its
  own (#1399)."
- **`workspace-settings.ts`, `readSettingsFile`:** first in the function:
  ```ts
  if (onlineOnlyFile(path)) {
    askAway(path, ONLINE_ONLY_CODE)
    return { kind: 'unreadable', err: Object.assign(new Error('its bytes are kept online only'), { code: ONLINE_ONLY_CODE }) }
  }
  ```
**Check:** `pnpm test:guarded electron/main/workspace-files.test.ts electron/main/workspace-trash.test.ts electron/main/workspace-settings.test.ts`
passes C4, T4 and every older case.

**B7. `open-workspace.ts`.** Import `ONLINE_ONLY_CODE` and `withOnlineOnly`.
- Lines 376-377 become:
  ```ts
  // The files whose text differs from what the index recorded, read; those that won't read are unread (#1345), and so is one whose bytes a sync service keeps online only, which a read here would download (#1399).
  const changed = changedFiles(folder, records, namedByLayout, withOnlineOnly(folder, listing, () => records, namedByLayout), undefined, undefined, undefined, unread)
  ```
- Before `// Every file is read: a rebuild loads them all.` (line 513), at the function's top level:
  ```ts
  // A rebuild reads every file, one whose bytes are online only too, which downloads as it is read (#1399): the kept open's note of one goes.
  for (const [key, code] of [...unread]) if (code === ONLINE_ONLY_CODE) unread.delete(key)
  ```
**Check:** `pnpm test:guarded electron/main/open-workspace.test.ts` passes O9 and every older case.

**B8. The session.**
- **`session/outside.ts`.**
  - Imports: drop `CLOUD_ONLY_CODE` and `askCloudForFile`; add `fetchKeptOnline`, `keptOnline` and
    `withOnlineOnly` to the `../workspace-folder.js` import.
  - `s.listFolder`'s first line becomes
    `const listing = withOnlineOnly(s.folder, listOrgFiles(s.folder), () => readOrgFileRecords(s.db), namedByLayout)`.
  - Its loop's test becomes `if (keptOnline(entry.code) || now >= entry.next || !listing.files.has(key)) continue`.
  - Its doc gains: "So is a file whose bytes a sync service keeps online only (#1399), which the listing names
    unread before any pass reads it."
  - `askIfCloud` becomes `fetchIfKeptOnline`:
    ```ts
    /** A file kept online only fetched (#1363, #1399): at its first note, and at each retry that comes due. */
    const fetchIfKeptOnline = (key: string, code: string): void => {
      if (keptOnline(code)) fetchKeptOnline(new Map([[join(s.folder, key), code]]))
    }
    ```
    and its two calls in `s.noteUnread` use the new name.
  - `tellable` tests `!keptOnline(code) || …`, with "(#1363, #1399)" in its doc.
  - In `s.outsideAmong`, the listing becomes
    `const listing = withOnlineOnly(s.folder, { files: stampsOf(s.folder, readable), unread: new Map() }, () => records, namedByLayout)`.
  - `s.cloudNews`'s loops become:
    ```ts
    for (const [key, code] of listing.unread) {
      if (!keptOnline(code) || !namedByLayout(key)) continue
      const was = s.unread.get(key)
      if (was?.code !== code || now >= was.next) return true
    }
    for (const [key, entry] of s.unread) if (keptOnline(entry.code) && !listing.unread.has(key)) return true
    ```
    and its doc says "iCloud's placeholders and files whose bytes are online only (#1363, #1399)".
- **`session/state.ts`.** Drop the `CLOUD_ONLY_CODE` and `askCloudForFile` imports, and import `fetchKeptOnline`
  and `keptOnline` from `../workspace-folder.js`. Lines 239-241 become:
  ```ts
  // A file kept online only is fetched at once, and the window hears of it only if it stays so (#1363, #1399).
  fetchKeptOnline(new Map([...s.opened.unread].filter(([, code]) => keptOnline(code)).map(([key, code]) => [join(s.folder, key), code])))
  s.noticeUnread(new Map([...s.opened.unread].filter(([, code]) => !keptOnline(code))))
  ```
- **`session/context.ts`.** The docs of `CLOUD_NOTICE_MS` and `UnreadEntry.since` say "a file kept online only
  (#1363, #1399)".
- **`session/watch.ts`.** The poll's comment ends "or a file kept online only came, came due or went (#1363,
  #1399)".

**Check:** `pnpm typecheck` is clean, and
`pnpm test:guarded electron/main/unread-files.test.ts electron/main/unread-notice.test.ts` passes L1 to L4, I1 to
I4 and the older cases. About 7 minutes.

**B9. The words.**
- Load the `ux-writing` skill (`~/.claude/skills/ux-writing/SKILL.md`, its error patterns) and read
  `docs/voice-and-words.md` whole. Where they disagree, the guide wins.
- Write the reason sentence for a run of `ONLINE_ONLY` files, one file and several. Start from "It’s kept online
  only." and "They’re kept online only."
- It may hold these facts:
  - (a) a service keeps the file online only, so this Mac has its name and lacks its contents;
  - (b) Aleph has it downloaded, and tries again by itself (the sentence after says so).
- Rules: name no service; British spelling; sentence case; ’ for apostrophes. Scan the draft with
  `grep -nE "rather than|instead of|, not |not .* but |really|actually|honestly|truly|genuinely|just|simply"`.
- In `src/hooks/useWorkspaceReloadToast.ts`, replace the `refused`/`cloud` lines with:
  ```ts
  /** The reason a toast gives when every file failed for one cause it knows (#1362, #1363, #1399); none for a mix. */
  function unreadReason(files: readonly UnreadFile[]): string {
    const one = files.length === 1
    const all = (code: string): boolean => files.every(file => file.code === code)
    if (all('EACCES')) return ` It has no permission to open ${one ? 'it' : 'them'}.`
    if (all(CLOUD_ONLY_CODE)) return ` iCloud keeps ${one ? 'it' : 'them'} online only.`
    if (all(ONLINE_ONLY_CODE)) return one ? ' It’s kept online only.' : ' They’re kept online only.'
    return ''
  }
  ```
  Use your final words in the third `if`, and have `unreadToastText` take `unreadReason(files)`. Extend its doc
  comment with #1399.
- In `src/hooks/useWorkspaceReloadToast.test.ts`, add a case after #1363's: "names no service when every file is
  one whose bytes a sync service keeps online only (#1399)". It holds one file, two files, and a mix of
  `ONLINE_ONLY` with `CLOUD_ONLY` that gives no reason, each spelled out in full.
- In `docs/copy-audit.md`, row 455: add the new string or strings after the iCloud one, and append to its notes
  "the online reason only when every code is ONLINE_ONLY (#1399); told after a minute".

**Check:** `pnpm test:guarded src/hooks/useWorkspaceReloadToast.test.ts` passes.

**B10. The e2e on real iCloud.**
- **`e2e/workspace.ts`, `launchWith`.**
  - It gains the option `parent?: string`. Its doc: "the folder the workspace is made in: iCloud Drive's, for a
    spec that needs a sync service; the app data then lies in a temporary folder of its own, outside it, since a
    live index never sits in a synced folder (CLAUDE.md)."
  - `const dir = mkdtempSync(join(parent ?? tmpdir(), 'aleph-e2e-'))`.
  - `const userData = parent === undefined ? join(dir, 'userdata') : mkdtempSync(join(tmpdir(), 'aleph-e2e-data-'))`.
  - `close` also removes `userData` when `parent` is given.
  - A `lines: string[]` array is cleared at each `start()`, which attaches
    `next.on('console', (msg) => { lines.push(msg.text()) })` the moment `electron.launch` returns.
  - `Workspace` gains `lines`, documented as "every line the main process printed since the last launch, kept from
    the moment the launch returns".
  - `relaunch` takes `between?: () => Promise<void>`, run after the quit and before the start. Its doc: "a change
    made outside Aleph while it is closed".
- **New `e2e/online-only.spec.ts`:**
  ```ts
  // A file whose bytes iCloud keeps online only is downloaded by a read of its own and read once it is down
  // (macedotavares/aleph-backlog#1399, docs/plans/icloud-placeholders-reads.md). Since macOS 14 a file iCloud keeps
  // online only keeps its name, size and time, and a read downloads it, holding the reader meanwhile (Apple's TN3150).
  // Aleph finds such a file before it reads it, has `/bin/cat` read it in a process of its own, and reads it once it is
  // down: the session logs it `reads again`. A read on Aleph's main process would show the page too, and log nothing.
  //
  // It needs iCloud Drive: the workspace is made there for the run and removed after. It runs only with
  // ALEPH_E2E_ICLOUD=1 on a Mac signed in to iCloud Drive (docs/testing.md); the ratchet counts a skipped test, so none
  // is written elsewhere.

  import { execFileSync } from 'node:child_process'
  import { existsSync, readFileSync, writeFileSync } from 'node:fs'
  import { homedir } from 'node:os'
  import { join } from 'node:path'
  import { expect, test } from '@playwright/test'
  import { fileHolding, gotoSection, launchWith } from './workspace.js'

  const ICLOUD_DRIVE = join(homedir(), 'Library', 'Mobile Documents', 'com~apple~CloudDocs')
  const STAMP = '[2026-10-05 Mon 09:00]'
  const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:END:\n`
  const OCTOBER = 'oo000000-0000-4000-a000-000000000001'
  const SEPTEMBER = 'oo000000-0000-4000-a000-000000000002'
  const ORG =
    `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}` +
    `** Library\n${drawer('00000000-0000-0000-0000-000000000002')}*** A page of October\n${drawer(OCTOBER)}`

  /** iCloud's call that sends a file's bytes back to the cloud and leaves its name: the Finder's Remove Download. */
  const EVICT =
    'function run(argv) { ObjC.import("Foundation"); return $.NSFileManager.defaultManager.evictUbiquitousItemAtURLError($.NSURL.fileURLWithPath(argv[0]), null) ? "evicted" : "kept" }'

  /** Whether `file`'s bytes are online only: its flags hold SF_DATALESS. */
  const dataless = (file: string): boolean =>
    (Number.parseInt(execFileSync('/usr/bin/stat', ['-f', '%Xf', file], { encoding: 'utf8' }).trim(), 16) & 0x40000000) !== 0

  /** `file` evicted once iCloud has uploaded it: asked every 2 s, for 3 minutes at most. */
  async function evictOnceUploaded(file: string): Promise<void> {
    const until = Date.now() + 180_000
    while (!dataless(file)) {
      if (Date.now() > until) throw new Error(`iCloud did not take ${file} online only within 3 minutes`)
      execFileSync('/usr/bin/osascript', ['-l', 'JavaScript', '-e', EVICT, file])
      await new Promise((done) => setTimeout(done, 2_000))
    }
  }

  if (process.env['ALEPH_E2E_ICLOUD'] === '1' && existsSync(ICLOUD_DRIVE)) {
    test('a month iCloud keeps online only is downloaded by a read of its own and read once it is down', async () => {
      test.setTimeout(420_000)
      const ws = await launchWith(ORG, { parent: ICLOUD_DRIVE })
      try {
        await gotoSection(ws.page, 'Library')
        await expect(ws.page.locator('.app-main').getByText('A page of October')).toBeVisible()
        const september = join(ws.dir, 'library', '2026-09.org')
        // A month made on another computer while this one was closed, which iCloud keeps online only here.
        const page = await ws.relaunch(async () => {
          const october = readFileSync(fileHolding(ws.dir, OCTOBER), 'utf8')
          writeFileSync(
            september,
            october.replace(OCTOBER, SEPTEMBER).replace('A page of October', 'A page of September').replaceAll('2026-10-05 Mon', '2026-09-07 Mon'),
          )
          await evictOnceUploaded(september)
        })
        await expect.poll(() => ws.lines.some((line) => line.includes('library/2026-09.org reads again')), { timeout: 120_000 }).toBe(true)
        expect(dataless(september)).toBe(false)
        await gotoSection(page, 'Library')
        await expect(page.locator('.app-main').getByText('A page of September')).toBeVisible()
        expect(ws.lastOpen()).toBe('kept')
      } finally {
        await ws.close()
      }
    })
  }
  ```

**Check:** `pnpm typecheck` is clean (the e2e project included).

**B11. Docs** (scan each new sentence for the banned words and shapes).
- **`docs/engine.md`, "The folder and its files".** Replace "On macOS 14 and later a file kept online only keeps
  its name, and a read downloads it." with:

  > On macOS 14 and later a file kept online only keeps its name, size and time, and a read downloads it, holding
  > the reader meanwhile (TN3150). A file whose size takes no blocks on disk and whose flags say so (`SF_DATALESS`,
  > `isOnlineOnly` in `platform.ts`, asked once a stamp) is online only (#1399, `withOnlineOnly`). A reader of what
  > changed, in the session or at a kept open, names one whose size or time moved unread with `ONLINE_ONLY`, and
  > reads it once it is down. No one reads one as recorded, as before. A `/bin/cat` of its own downloads it
  > (`downloadByReading`), at its first note and at each retry; the rest follows the placeholder's path above, the
  > minute before the window hears of it included. A file in `.aleph/` online only is away likewise (Copies in
  > `.aleph/`). A rebuild reads every file, one online only too: in the jobs process it waits for the download
  > there, and the reload's rebuild and an open's fall-through to one still hold the main process while one
  > downloads.

- **The rules bullet "A file the reload can't read".** Add `unread-files.test.ts`'s and `workspace-folder.test.ts`'s
  #1399 cases, `platform.test.ts`'s and `e2e/online-only.spec.ts` (on a Mac signed in to iCloud Drive, with
  `ALEPH_E2E_ICLOUD=1`). Add the sentence: "A new reader of the folder's files in the session or at an open takes
  its listing through `withOnlineOnly` (`s.listFolder` does), and a new reader of one file asks `onlineOnlyFile`
  first, so no read on the main process downloads a file."
- **`docs/spec.md`, §4.3.** After #1400's sentence:

  > A file whose bytes a sync service keeps online only (macOS 14 and later) keeps its nodes too: Aleph has it
  > downloaded by a read of its own, outside the window's process, reads it once it is down, and says so after a
  > minute (#1399).
- **`docs/testing.md`, "E2E specs: what costs a failed run".** Add a bullet:

  > `e2e/online-only.spec.ts` runs only with `ALEPH_E2E_ICLOUD=1` on a Mac signed in to iCloud Drive: it makes its
  > workspace in iCloud Drive for 3 to 7 minutes, waits for the upload, evicts a month, and removes the workspace
  > after. Elsewhere it declares no test.

**B12. Verification, gates and the commit.** See Verification, Part B. Then commit by path:
- Files: the code and test files of B1 to B10, `e2e/workspace.ts`, `e2e/online-only.spec.ts`,
  `docs/engine.md`, `docs/spec.md`, `docs/testing.md` and `docs/copy-audit.md`.
- Message:
  `fix(workspace): a file whose bytes a sync service keeps online only is downloaded by a read of its own and read once it is down, never on the main process (backlog #1399)`.
  The body ends with `Closes macedotavares/aleph-backlog#1399` and the attribution lines.
- Report the toast's words verbatim, and where they live.

## Verification

**Tests written with the change**, each failing before it except where named:
- **#1400:** K6, C1, C2, C3, T1, T2, T3, G1, G2, S1.
- **#1399:** K3, K4, K5, D1 to D6, C4, T4, L1 to L4, and the words case. O9 passes before, and guards B7's
  clearing line.
- **Behaviour the user sees:** `e2e/online-only.spec.ts` (#1399, real iCloud). #1400 changes nothing on screen.
- **How the placeholder cases are tested:** macOS 13 can't run here. A placeholder on disk (`icloud-placeholders.ts`)
  is what Aleph meets, since it reads names alone.
- **How the dataless cases are tested:** a sparse file whose read downloads it first (`dataless-files.ts`), with
  the flag mocked, plus the real spec on this Mac's iCloud.

**Part A**, in `packages/desktop`, in order:
1. `pnpm --filter @aleph/shared typecheck` and `pnpm typecheck`: clean.
2. `pnpm test:guarded electron/main/platform.test.ts electron/main/workspace-folder.test.ts electron/main/workspace-files.test.ts electron/main/workspace-trash.test.ts electron/main/graph-places.test.ts electron/main/workspace-settings.test.ts electron/main/open-workspace.test.ts electron/main/workspace.test.ts`:
   all pass, about 2 minutes.
3. The devices, role, take and open set (A10): 12 files pass and 1 skips, about 2.5 minutes.
4. ESLint on the touched files from the root, `pnpm check:ratchet --only <files>`, `pnpm exec jscpd --baseline .jscpd-baseline.json --fail-on-new-clones`,
   `pnpm knip` and `pnpm depcruise` (from the root): all pass.
5. The scratch build and the four regression specs (A10): every test passes, about 5 minutes with the build.

**Part B**, in order:
1. Both typechecks: clean.
2. `pnpm test:guarded electron/main/platform.test.ts electron/main/workspace-folder.test.ts electron/main/workspace-files.test.ts electron/main/workspace-trash.test.ts electron/main/workspace-settings.test.ts electron/main/graph-places.test.ts electron/main/open-workspace.test.ts electron/main/unread-files.test.ts electron/main/unread-notice.test.ts electron/main/workspace.test.ts src/hooks/useWorkspaceReloadToast.test.ts`:
   all pass, about 9 minutes.
3. `pnpm test:guarded electron/main/found-job.test.ts electron/main/found-reload.test.ts electron/main/live-reload.test.ts electron/main/long-reload.test.ts electron/main/save-job.test.ts`:
   all pass. These are the reload and save paths that now go through `withOnlineOnly`.
4. The devices, role, take and open set (A10): 12 files pass and 1 skips.
5. The SCENARIOS walkers, written out in full (a shell expansion was refused on 2026-12-06). Before the run, leave
   out any file `git status --short` shows modified by another session (on 2026-12-07: `change-sets.test.ts`,
   `services/list-rows.test.ts`, `services/list-window.test.ts`, `services/row-facts.test.ts`), and name them in
   your report. The full list:
   ```
   electron/main/change-sets.test.ts electron/main/save-job.test.ts electron/main/document/document.test.ts electron/main/document/devices-cases.test.ts electron/main/document/devices-after-a-take.test.ts electron/main/org-sync/org-writer.test.ts electron/main/org-sync/kept-index.test.ts electron/main/org-sync/saved-files-load.test.ts electron/main/semantic/indexer.test.ts electron/main/services/search-kept.test.ts electron/main/services/file-nodes.test.ts electron/main/services/list-rows.test.ts electron/main/services/list-filter.test.ts electron/main/services/holders-kept.test.ts electron/main/services/unlinked-kept.test.ts electron/main/services/list-kept.test.ts electron/main/services/list-window.test.ts electron/main/services/days-kept.test.ts electron/main/services/row-facts.test.ts electron/main/services/graph-kept.test.ts electron/main/services/semantic-documents.test.ts electron/main/services/kept-counts.test.ts
   ```
   All that run pass, about 5 minutes.
6. Gates as in Part A, step 4.
7. A new scratch build. Then:
   ```
   env -u ELECTRON_RUN_AS_NODE E2E_APP=… node_modules/.bin/playwright test e2e/icloud-placeholder.spec.ts e2e/unread-toast.spec.ts e2e/workspace-settings.spec.ts e2e/trash-view.spec.ts --workers=1
   ```
   All pass, about 4 minutes. Then
   `env -u ELECTRON_RUN_AS_NODE ALEPH_E2E_ICLOUD=1 E2E_APP=… node_modules/.bin/playwright test e2e/online-only.spec.ts --workers=1`
   passes, 3 to 7 minutes depending on iCloud's upload.

No full unit suite, no full e2e, no `pnpm efficiency`, no budgets (decision 23). Stop each test app by its pid.

## Risks and stop conditions

**Risks, each held by a case:**
- **A false "online only" would leave a file unread for good.** Held by the flag check (decision 11) and D4.
- **The poll could reload in a loop.** `cloudNews` is true only for a new, due or gone file, and the reload notes
  it. L1's 6 s with `heard` empty holds it.
- **A save could write the month while its bytes are online only.** `holdUnread` holds it. Held by L2.
- **`/bin/cat` might not download when Aleph's read policy is off.** Then today's main-process read fails too
  (`EDEADLK`, #1345's unread). The real spec tells on this Mac.
- **A `cat` stuck offline.** Stopped after 2 minutes; the next due retry starts another.
- **The places' 64 files asked one by one.** They go in one request a turn (decision 6). Held by C1's single call.
- **A trash file that lags once it is back.** The idle check writes it. Held by T1 and T3.
- **The rebuilds on the main process still download** (non-goal). O9 records it.

**Stop and report if:**
- An older case in any Verification command fails, or an older open case changes path.
- L1 to L3 lose the page, write the month while it is dataless, read it on the main process
  (`downloadReads` above 0), or change its record.
- L4 hears more than once, or before 60 s.
- The typecheck names a reader of `FoundText` or `Found`, or a caller of `listOrgFiles`, `stampsOf` or
  `askCloudForFile`, that this plan doesn't name.
- A gate needs a number raised, or `open-workspace.test.ts` would pass 1,000 lines. Never edit a gate file, never
  commit with `ratchet:`, never `--no-verify`.
- A commit hook fails on files you did not touch (another session's half-done split). Report it; fix nothing of
  theirs.
- The real spec shows the September page but never logs `reads again`: Aleph's path didn't run. Report the lines
  in `ws.lines`, and change no fetcher or test.
- The real spec ends with the month still dataless after its 2-minute wait: `/bin/cat` didn't download. Report it;
  switch to no other fetcher.
- iCloud doesn't evict the month within 3 minutes. Report it as the environment's; it is no code failure.
- The words can't say fact (a) in a short sentence. Report the draft.

## Follow-ups for the session to file

1. **The rebuilds on the main process read files kept online only, holding the window while each downloads.** These
   are the reload's rebuild (`session/reload.ts:382`) and an open whose kept index falls through to one
   (`open-workspace.ts` after the kept path). The kept open's `LastWritten.copyFrom` (`open-workspace.ts:409`), for
   a file whose copy is missing, does the same. From scratch a rebuild runs in the jobs process. Area:
   org-file-and-data-integrity; save path.
2. **Other `.aleph/` files under a placeholder or kept online only:** the rename's catch-up note
   (`labels-behind.json`), the phone's snapshot (`snapshot.json`), and History's month bundles (`.aleph/history/`).
   `.aleph/devices/` is #1392's. Area: org-file-and-data-integrity.
3. **Windows' cloud files** (OneDrive's files on demand) download on read too, holding the reader. A port reads the
   file's attributes (`FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS`). Area: ports.
4. **Every open reads each `.aleph/` file whole and has an evicted one downloaded again.** Its record holds a hash
   with no stamp. A stamp beside the hash would let an unchanged copy go unread, as an org file does. Area:
   efficiency.

## Open questions

1. **The real-iCloud spec.** It makes a test workspace of invented text, one folder named `aleph-e2e-…` at the top
   of the user's iCloud Drive, for 3 to 7 minutes, and removes it. His other devices see the folder appear and go.
   **Default: run it.** If he says no, the executor leaves out B10's run, and the commit says the spec is written
   and not yet run.

