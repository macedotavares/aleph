# Plan: one reader for the workspace folder's files (backlog #1420, #1421, #1422, #1423)

I changed no project file. Save this plan as `/Users/migueltavares/Documents/claude/aleph/docs/plans/folder-reads.md` in commit A.

## What I read, measured and reproduced

**Read.** Issues #1420 to #1423 (none has comments), the shipped items #1399, #1400, #1403, #1393 and #1390 to #1392 with their Status comments, and #1431. I also read both earlier plans (`docs/plans/icloud-placeholders.md` and `icloud-placeholders-reads.md`, whose follow-ups 1 to 4 became these four issues), the engine.md sections the brief names, E57 in `docs/efficiency-audit.md`, and the code below.

**Not run.** Board note #1437, posted by the briefing session itself, says: "No tests, builds or e2e from this session until the gates session says 'window over'". So I ran no vitest, no build and no e2e. Every test command below is for the executor, after that note is lifted. The baseline numbers I quote come from the earlier plans' runs on 2026-12-06 and 2026-12-07.

**Reproduced in a scratch folder** (`/tmp/aleph-probe-SJft`, deleted afterwards; a check found no `aleph-probe-*` left):
- **Block counts on this Mac.** An 11-byte file reports 8 blocks. A sparse 5,000-byte file reports 0 blocks with flags `0`. So "size above 0 and no blocks" finds a candidate, and only the Mac's flag tells a dataless file from a sparse one.
- **The Windows fetcher's script, run under Node with `ELECTRON_RUN_AS_NODE=1` and file paths on its input.** Given a file, a missing path, a sparse file and a folder, it printed only the two files and exited 0.
- **git on a fake dataless bundle.** `git bundle list-heads` reads a real bundle's heads. On a zero-filled file of the same size it fails with "does not look like a v2 or v3 bundle file". That failure is what today's code does with the test fake, and on real iCloud the same read would download the bundle while the main process waits.

**Measured on the live workspace, by stat only (nothing downloaded):** `.aleph/` holds 64 places files, `image-widths.json`, `settings.json`, `trash.org`, `snapshot.json` and one History bundle (`2026-12.bundle`, 290 KB). No file is dataless today.

## The shared root, and whether one design fixes all four

**The root.** Nothing stands between Aleph and the bytes of the synced folder. Each reader calls `readFileSync`, `copyFileSync` or git itself. The "kept online only" check was added reader by reader:
- `withOnlineOnly` on the folder listings;
- `onlineOnlyFile` in `readText` and `readSettingsFile`;
- three hand-written copies of the check in `document/folder.ts`.

So every reader outside those three places misses the check:
- the rebuilds' `readOrgTexts`;
- `LastWritten.copyFrom`;
- `leftOutBut` in `session/role.ts`;
- the snapshot's reads;
- History's bundle reads (git, run synchronously at every open);
- the captures;
- every reader on Windows, since `isOnlineOnly` works only on the Mac.

On top of that, the record of an `.aleph/` file holds a hash and no size or time. So every open reads each `.aleph/` file whole (67 files), and since #1399 an evicted one is "away" and gets downloaded again.

**One design fixes all four, with two additions.**
1. **The reader alone does not fix #1420.** The rebuilds must also stop reading the folder on the main process: the open's fall-through to a rebuild goes to the jobs process, and the reload's rebuild builds from texts it already holds. The reader then covers what they still touch.
2. **#1423 needs the record to hold a size and a time** (a migration). The reader compares against them before reading.

Windows fits the same reader: the platform answers "can't tell", and a read in a process of its own is the proof that the file is local.

**The from-scratch design.**
- **One reader.** `whereFileIs` (one stat) and `readFolderFile`, both in `workspace-folder.ts`, serve every file under the workspace folder. A file is here (with its size and time), away (with a code and its size and time where known), missing, or unreadable. No main-process code reads a folder file any other way.
- **The platform tells.** The Mac answers exactly (its `SF_DATALESS` flag). Linux answers "never". Windows answers "can't tell": a candidate counts as away until a read in a process of its own has read it at that size and time.
- **Away files are fetched elsewhere.** A file kept online only is fetched by a read in its own process, and the session hears when that read ends.
- **Writers.** A file several computers or a hand may write is never written over while away. A file only the writing computer derives from its index (the catch-up note, the snapshot) is replaced by a rename when it is dataless, and never written beside a macOS 13 placeholder.
- **Records.** Every record of a folder file holds hash, size and time. A file as recorded is never read or fetched.
- **Rebuilds.** Every rebuild runs in the jobs process. This plan moves the open's fall-through there. The reload's rebuild now reads nothing; moving its load is E57 (Open questions).

## 1. Goal and non-goals

**Goal.**
- No read on Aleph's main process downloads a file a sync service keeps online only, on macOS 13, macOS 14 and later, and Windows.
- No open reads or re-downloads an `.aleph/` file that is as this computer last wrote or read it.
- Every reader of a file in the workspace folder goes through one reader.

**Non-goals.**
- **The reload's rebuild still loads on the main process.** Its reads go; its load stays. That is E57, below.
- **Assets.** `aleph-asset://` is served by `net.fetch` in the network process; it never runs on the main process.
- **Two reads left as they are, with their reasons:**
  - the session's lazy `text()` in `session/outside.ts:258-275` reads a file the listing judged present moments before;
  - `verifyReload` in `session/reload.ts:583` runs only in the e2e harness (`ALEPH_VERIFY_RELOAD`).
- **Placeholders in the captures folder are covered** (decision 14). Placeholders elsewhere outside the layout and `.aleph/` are not.
- **No new user-facing words, toast or window state**, except the existing opening card, which a fall-through rebuild now shows.
- **No change to #1392's behaviour for bases, packs and logs.** Their checks only move onto the shared reader.

## 2. Decisions already made

1. **One reader lives in `electron/main/workspace-folder.ts`** (760 lines, under the 1,000 limit). Reason: the listing and the online-only helpers live there already; a new module would split them and risk an import cycle with `OrgFileStamp`.
2. **No process-wide "reads may download" switch.** Reason: in the jobs process it would make #1392's packs count as whole, and the job would join bases that #1392 makes it wait for. The job waits for an away file through `waitForFile`.
3. **`onlineOnlyFile` is deleted.** `whereFileIs` replaces it everywhere, including `document/folder.ts`'s three copies of the check (`writeDevice`, `monthLogs`, `packFound`). Reason: one classification. CLAUDE.md's No Orphaned Code rule applies.
4. **Fetch landings are heard through `onDownloaded` in `platform.ts`.** `downloadByReading` keeps its `(...files)` signature; its end calls `downloadsLanded`. Reason: 8 test files assert calls to `downloadByReading`, and a new signature would churn them all.
5. **The session runs its watch at once when a fetch lands** (`s.watchSoon(0)`). Reason: today a downloaded file waits up to the 5 s poll, and on Windows every small changed file passes through a fetch.
6. **Writers and away files.** Files several computers or a hand may write (trash, image widths, settings, places, device files, History bundles) are never written over while away; that is #1400's rule, kept. The catch-up note and the snapshot (and its stopped marker) are written over when dataless and never beside a placeholder. Removing one of them removes its placeholder too. Reason: only the writing computer writes the note and the snapshot, so a rename over a dataless copy loses nothing. A file written beside a macOS 13 placeholder makes iCloud hold two files under one name. `removeLog` (#1392) set the removal rule.
7. **The catch-up note reads as away, never as "no note".** A rebuild that finds it away waits in the jobs process (`CLOUD_WAIT_MS`, two minutes) and then refuses. On the main process it refuses at once. Reason: read as empty, the note makes a rebuild read an old name as a label of your own. A refusal matches #1363's rule for an org file left as a placeholder.
8. **The open's fall-through to a rebuild is handed to the jobs process** (`RebuildInJobs`, `opts.rebuildHere`). Reason: the rebuild reads every file and holds the window for the whole load. The jobs process and the opening card exist already (EA15b part 8).
9. **The hand-off carries `recorded`.** History's `close()` commits the files as found, and the job records no second version. Reason: without it the job's `recordAll` would record outside edits as Aleph's.
10. **A continuation never hands the rebuild back.** `rebuildHere` is true whenever the job routing is not allowed (`handed !== null` and no base wait). Reason: a fall-through on an index the job just built must not loop.
11. **The reload's rebuild builds from texts it already holds**: Aleph's copies, plus the files the reload read (`opts.texts`). It refuses, leaving the index as it is, when the session holds any unread file or a recorded file has no copy. Reason: those texts are the folder. Today's rebuild refuses unread files too (`wholeListing`), so behaviour holds, and the jobs process will take exactly these texts when E57 moves it.
12. **`copyFrom` of a file kept online only is skipped and the file fetched**; the next open copies it. Reason: the copy is a repair that needs the file's bytes, and only another process may download them.
13. **History bundles.**
    - An away bundle is asked for, never read in or written over, and read in at the first pass once back.
    - Placeholders of bundles are listed.
    - `historyBundles` and the stamp code move to a new `history/bundle-record.ts`.
    - Reason: `workspace-history.ts` sits at its size ceiling of 1,245 lines and may not grow.
14. **Captures.** A capture kept online only is fetched and read at a later pass; a capture's placeholder is asked for. Reason: the async read would hold one of the 4 thread-pool threads for the whole download, and with several such captures offline it would stall every save's async writes.
15. **Migration v51 adds `size INTEGER` and `mtime_ms REAL` to `aleph_file_state`.** Old rows stay null, and a null stamp means "read it". Reason: rule 6 (forward-only), and the org files' record already works this way.
16. **The stamp is taken before the read, and after a write's rename.** Reason: taken before, a change during the read leaves a stamp that differs, so the next open reads again. Taken after, it could hide a change.
17. **A new kind, `recorded` (`{ kind: 'recorded'; sha256 }`).** Only callers that pass a record get it. Reason: it says "as recorded, unread" in the type, and each consumer is listed in step C5.
18. **A file read whose hash is its record's has its record re-stamped** (`keepStamp`). Reason: as `same` does for org files, a touched file is read once, never at every open.
19. **A rebuild reads the trash file whole.** Reason: for a `recorded` trash file, `trashToLoad` would take the old index's render, and `ownTrash` gives `''` on a broken index; the next save would then write an empty trash over the file.
20. **The zone at launch comes from the kept index when `settings.json` is as recorded** (`recordedSettingsZone`). Reason: `fileZone` reads the file at every launch, before any record is open.
21. **History's bundle record persists** in `<index dir>/history.git/aleph-bundles-read.json`, holding only bundles read in. Reason: the in-memory map is empty at each open, so every open runs `bundle list-heads` and `rev-list` per bundle as `spawnSync` on the main process. Failures stay unrecorded, so a new session retries them as today.
22. **Windows' fetcher is Aleph's own binary run as Node** (`ELECTRON_RUN_AS_NODE=1`, `-e`), with the files on its input, naming each file it read whole. Reason: the `runAsNode` fuse is on (`electron-builder.yml`, held by `electron-fuses.test.ts`), there is no shell quoting, no command-line length limit, and an answer per file.
23. **On Windows a candidate is any file of size above 0 whose blocks are not above 0** (`!(stat.blocks > 0)`). Reason: libuv reports `st_blocks` from `AllocationSize`. If a Windows build reports none, every changed file becomes a candidate, which is slower and safe.
24. **The Windows verdict "here" is recorded only for the stamp seen when the fetch was asked.** Reason: a file changed during the fetch may be online only again.
25. **`cloudPlaceholder` uses `dirname`/`basename` from `node:path`.** Reason: Windows paths use backslashes.
26. **No new real-iCloud e2e.** Reason: the only new contact with a dataless file is a stat, which the 2026-12-07 measurement showed leaves it dataless. The unit fakes hold the rest.
27. **One new e2e spec, for #1420.** Reason: the window now shows the opening card during a fall-through rebuild where it used to freeze.
28. **No catalogue gesture and no budget.** Reason: an open is no gesture (#1393's decision, efficiency-audit after E122). The ledger gets E123 and a note under E57.
29. **Commit order: A (#1421), B (#1420), C (#1423), D (#1422), one item each, committed by path.** Reason: B uses A's reader, C builds on both, and D is the least verifiable. Other sessions hold `docs/plans/big-file-save.md` (staged) and `build/icon.icon/icon.json`.
30. **Never suppress a lint violation.** A function that passes complexity 20, cognitive complexity 15, depth 4 or 5 parameters is split into a module-level helper. Reason: the gates freeze the counts. `openWorkspaceIndex` carries frozen `max-depth` and complexity counts, so new code in it goes at its top level or into helpers.

## 3. Ordered steps

Work in `/Users/migueltavares/Documents/claude/aleph` on `main`. Every `pnpm` command runs in `packages/desktop` unless named. Never plain `pnpm test`; say how long a run takes before starting it.

Lint rules to keep:
- `console.warn`/`console.error` only;
- `String()` around numbers in template strings;
- no new `!`;
- block bodies for void arrows;
- every `catch` carries a `// why:` comment.

Run `pnpm format:fix <files>` on your own files before staging.

### Step 0: before any code

1. Read the board. Start only after the gates session has said "window over" on #1437 or on the board.
2. Run `pnpm find-similar where file stands online only stat` and `pnpm find-similar read file bytes stamp` from the repo root. Report any hit that already does what `whereFileIs` or `readFolderFile` does; that hit is a stop.
3. Run the baseline:
   ```
   pnpm test:guarded electron/main/platform.test.ts electron/main/workspace-folder.test.ts electron/main/workspace-files.test.ts electron/main/workspace-trash.test.ts electron/main/graph-places.test.ts electron/main/workspace-settings.test.ts electron/main/labels-note.test.ts electron/main/phone-captures.test.ts electron/main/history/workspace-history.test.ts electron/main/history/session-history.test.ts electron/main/document/folder.test.ts electron/main/document/devices-away.test.ts
   ```
   About 1 to 2 minutes. Record the pass counts.
4. Then run `pnpm test:guarded electron/main/unread-files.test.ts electron/main/open-workspace.test.ts electron/main/reload-rebuild.test.ts electron/main/open-offload.test.ts electron/main/labels-catch-up.test.ts electron/main/org-sync/snapshot.test.ts`. About 5 minutes. All must pass; a failure before any change is a stop.

### Commit A: #1421, the one reader and the other files through it

**A1. Test helpers.** In `/Users/migueltavares/Documents/claude/aleph/packages/desktop/test-support/dataless-files.ts`:
- Widen `Fs.statSync` to `{ mtimeMs: number }` (unchanged) and add `utimesSync` (already present).
- Add a `allReads` map.
- In `withDataless`, count every `readFileSync`/`copyFileSync` of a string path in `allReads` before `downloadOnRead`.
- Add:
  - `fileReads(file): number`: reads of the path by any means through the mock;
  - `wholeTime(file)`: sets the file's atime and mtime to `new Date(Math.floor(statSync(file).mtimeMs))`;
  - `evictKept(file)`: throws unless `Number.isInteger(statSync(file).mtimeMs)`, keeps the bytes in `away`, writes `''`, `truncateSync` to the length, restores the same time with `new Date(mtimeMs)`.
- `forgetDataless` clears `allReads`. The header gains one sentence on each.

Check: `pnpm typecheck` clean.

**A2. Failing tests first.** Each title names #1421. Files mock `node:fs` with `withDataless` and `./platform.js` (or the right relative path) over the original, with `askCloudForFile`, `isOnlineOnly` (implementation `isMadeDataless`) and `downloadByReading` as `vi.fn()`, as the #1399 tests do.

- `electron/main/workspace-folder.test.ts`, describe "the folder's one reader (#1421)":
  - **R1.** `whereFileIs` gives:
    - `{kind:'here', stamp}` for a written file;
    - `{kind:'away', code:'CLOUD_ONLY', stamp:null}` after `evict`;
    - `{kind:'away', code:'ONLINE_ONLY', stamp}` after `makeDataless`;
    - `{kind:'missing'}` for none;
    - `unreadable` for a folder.
  - **R2.** `readFolderFile` returns the bytes of a present file. For a dataless file it returns away, `downloadReads` is 0, and `await vi.waitFor` sees `downloadByReading` called with the path.
  - **R3.** `waitForFile(file, 1000)` with `downloadByReading` mocked to `materialize` its files returns `here`. With no materialize it returns `away` after about 1 s.
- `electron/main/platform.test.ts`:
  - **K7.** On `darwin`, `downloadByReading('/w/a')`. Firing the fake child's `close` calls an `onDownloaded` listener with `['/w/a']`.
- `electron/main/labels-note.test.ts`:
  - **N1.** `readLabelsNote` of an evicted note is `{kind:'away', code:'CLOUD_ONLY'}`.
  - **N2.** Of a dataless note it is `{kind:'away', code:'ONLINE_ONLY'}` with `downloadReads` 0.
- New `electron/main/rebuild-note.test.ts` (open-workspace.test.ts is at 973 of 1,000 lines). Set-up from `open-workspace.test.ts`'s `options()`. Wrap `load` to capture its `behind` argument.
  - **N3.** A rebuild (`rebuild: true`) with a dataless note returns `{ ok: false }` with error code `ONLINE_ONLY`.
  - **N4.** With `cloudWaitMs: 2000` and `downloadByReading` mocked to `materialize`, it is ok and the captured `behind` holds the note's entry.
- `electron/main/labels-catch-up.test.ts`, following its rename case:
  - **N5.** With the note under `evict`, the next save writes no `labels-behind.json` beside the placeholder and asks iCloud; after `download`, the next save writes it.
  - **N6.** A dataless note is replaced by the next note write, with `downloadReads` 0.
- New `electron/main/org-sync/snapshot-away.test.ts` (snapshot.test.ts is at 935 lines):
  - **S1.** `SnapshotWriter`'s kept results with a dataless `snapshot.json` read none of it (`downloadReads` 0).
  - **S2.** `writeSnapshot` beside an evicted snapshot writes no `snapshot.json` and asks iCloud; after `download` it writes.
  - **S3.** `writeSnapshot` over a dataless snapshot replaces it with no download.
- `electron/main/history/workspace-history.test.ts`:
  - **H1.** A second repo opened on a folder whose bundle is `makeDataless` lacks the version, logs no "could not be read in", and `downloadByReading` was called with the bundle. After `materialize`, `takeBundles()` reads the version in.
  - **H2.** On a writer whose month bundle is under `evict`, `bundle()` writes nothing beside the placeholder.
- `electron/main/phone-captures.test.ts`:
  - **P1.** A dataless capture is not filed on a pass, and `downloadByReading` was called with it. After `materialize` the next pass files it.
  - **P2.** A capture's placeholder `.<id>.json.icloud` is asked for (`askCloudForFile`).
- `electron/main/unread-files.test.ts`:
  - **L5.** A root file the layout leaves out, made dataless, is read none of by `leftOutBut` (`downloadReads` 0), and `downloadByReading` was called with it.

Check: the test command of A9 fails R1 to R3, K7, N1 to N5, S1, S2, H1, H2, P1, P2 and L5. N6 and S3 pass before (they hold the rename). Every older case passes.

**A3. `electron/main/platform.ts`.**
- Add the `landings` set, `onDownloaded(listener): () => void` and `downloadsLanded(files)`. The last returns for an empty list.
- In `downloadByReading`, `child.once('close', ...)` calls `done()` and then `downloadsLanded(fresh)`.

Check: `pnpm test:guarded electron/main/platform.test.ts` passes K7.

**A4. `electron/main/workspace-folder.ts`.**
- Export the type `Where` and the functions `whereFileIs(file)`, `awayCode(file, stat)`, `readFolderFile(file, where = whereFileIs(file))` and `waitForFile(file, ms)`, as specified:
  - `whereFileIs` stats once (a stat error gives `unreadable`). It reports `missing`, or `away CLOUD_ONLY` when `cloudPlaceholder(file)` exists; a non-file is `unreadable` with code `EISDIR`. A file whose `onlineOnlyAt(file, stampOf(stat))` holds is `away ONLINE_ONLY` with its stamp; otherwise `here` with its stamp.
  - `awayCode` returns `ONLINE_ONLY_CODE` when `onlineOnlyAt(file, stampOf(stat))`, else null.
  - `readFolderFile` calls `askAway` for an away file, returns non-here kinds as they are, and reads with `readFileSync`. `ENOENT` becomes `missing`; any other error becomes `unreadable`.
  - `waitForFile` fetches once with `fetchKeptOnline`, then polls with `Atomics.wait` every `CLOUD_POLL_MS` until the file is not away or `ms` is out.
- Delete `onlineOnlyFile`.
- Header: one sentence saying every reader of one file in the folder reads through `whereFileIs`/`readFolderFile`.

**A5. Move every reader onto it.**
- **`workspace-files.ts`.** `readText` reads through `readFolderFile` and maps `bytes` to `{kind:'text', text, sha256}` and `away` to `{kind:'away', code}`. Delete the local `away()`. Export the `Away` interface.
- **`workspace-settings.ts`, `readSettingsFile`.** `const where = whereFileIs(path)`. When away: `askAway(path, where.code)`, then return `unreadable` with `Object.assign(new Error('it is kept online only'), { code: where.code })`. Then read as today, with `ENOENT` meaning missing. Drop the `cloudPlaceholder` and `onlineOnlyFile` imports.
- **`document/folder.ts`.** `writeDevice` uses `whereFileIs` (away: `askAway`, return). `monthLogs` and `packFound` use `awayCode(path, st)`. Behaviour is unchanged.
- **`labels-note.ts`.**
  - `readLabelsNoteText(folder): string | Away` returns `''` for missing or unreadable (logged as today) and the away result for away.
  - `readLabelsNote(folder): Map<string, BehindEntry> | Away`.
  - `writeLabelsNote(folder, text)`: when `whereFileIs` says away `CLOUD_ONLY`, a non-empty text returns `false` after `askAway`, and an empty text removes the placeholder with `rmSync(..., { force: true })`. Otherwise it writes or removes as today and returns `true`.
  - The header gains the rule of decision 6.
- **`session/catch-up.ts`, `syncLabelsNote`.**
  - When `s.noteText === null`, read the note.
  - A `CLOUD_ONLY` away result returns at once; `s.noteText` stays null and the next save retries.
  - An `ONLINE_ONLY` away result leaves `s.noteText` null and goes on to write.
  - After the compare, `if (writeLabelsNote(...)) s.noteText = text`.
- **`open-workspace.ts`, rebuild section** (top level of the function):
  - `let behind = readLabelsNote(folder)`.
  - If it is away and `(opts.cloudWaitMs ?? 0) > 0`, call `waitForFile(join(folder, SETTINGS_DIR, LABELS_NOTE_FILE), opts.cloudWaitMs)` and read again.
  - Still away: `return { ok: false, error: unreadError(folder, '.aleph/labels-behind.json', behind.code) }`.
  - Keep `behind` typed as the Map afterwards.
- **`org-sync/snapshot.ts`.**
  - `keptResults` reads through `readFolderFile`; anything but bytes returns.
  - `readSnapshotShas` returns null when `whereFileIs` says away (calling `askAway`), before its `readFile`.
  - `writeSnapshot` and `writeSnapshotStopped`: when `whereFileIs` says away `CLOUD_ONLY`, `askAway` and return without writing.
  - The marker read in `writeSnapshotStopped` goes through `readFolderFile`.
  - The marker removal in `writeSnapshot` also removes its placeholder.
- **New `electron/main/history/bundle-record.ts`.**
  - Move in `BUNDLE_NAME` and `historyBundles` (which now also lists `.<NAME>.icloud` as `NAME` when `NAME` matches and is not listed).
  - Add `bundleStamp(path): string | 'away' | null`, built on `whereFileIs`, calling `askAway` for away.
  - Delete `stampOf` from `workspace-history.ts`.
- **`history/workspace-history.ts`.**
  - Import `historyBundles` and `bundleStamp`.
  - In `readBundles`: `const stamp = bundleStamp(path)`; when `'away'`, `bundled.set(name, { refs: was?.refs ?? '', stamp, read: false })` and `continue`, with a one-line comment.
  - In `writeBundle`, the stamp after the move uses `bundleStamp`, and skips `null` and `'away'`.
  - Update `history/session-history.test.ts`'s import of `historyBundles`.
  - `wc -l` must stay at or under 1,245.
- **`phone-captures.ts`, `readOne`.** After the `stat`: `const code = awayCode(path, s)`. When it is not null, call `askAway(path, code)` and return null. In the pass's listing, a name matching `/^\.(.+\.json)\.icloud$/u` whose file is not listed gets `askAway(join(this.dir, name1), CLOUD_ONLY_CODE)`.
- **`session/role.ts`, `leftOutBut`.** Read through `readFolderFile`. On away, `continue` (nothing cached, nothing told). The blob comes from the bytes, or null otherwise.

**A6. Fetch landings.** `session/context.ts` gains `downloads: (() => void) | null`.
- In `session/watch.ts` `s.startWatching`, after the poll starts: `s.downloads = onDownloaded(() => { if (!s.stopped) s.watchSoon(0) })`.
- In `session/state.ts`, beside `s.watchPoll = null`: `s.downloads?.(); s.downloads = null`.
- Initialise `s.downloads = null` where `watchPoll` is initialised.

**A7. The jobs process.** No switch (decision 2). `open-job.ts` already passes `cloudWaitMs`.

**A8. Docs** (scan every new sentence for the banned words and shapes):
- engine.md paragraphs (A), (B), (C) and (D) under "engine.md text" below;
- `docs/spec.md` §4.3: after "#1399)." add: "The rename's catch-up note, the phone's snapshot, History's month bundles and the phone's captures follow the same rule (#1421)."

**A9. Checks.**
1. `pnpm typecheck` is clean.
2. Run:
   ```
   pnpm test:guarded electron/main/platform.test.ts electron/main/workspace-folder.test.ts electron/main/workspace-files.test.ts electron/main/workspace-trash.test.ts electron/main/workspace-settings.test.ts electron/main/graph-places.test.ts electron/main/labels-note.test.ts electron/main/rebuild-note.test.ts electron/main/labels-catch-up.test.ts electron/main/org-sync/snapshot-away.test.ts electron/main/org-sync/snapshot.test.ts electron/main/history/workspace-history.test.ts electron/main/history/session-history.test.ts electron/main/phone-captures.test.ts electron/main/unread-files.test.ts electron/main/document/folder.test.ts electron/main/document/devices-away.test.ts
   ```
   All pass, about 6 minutes.
3. Run the devices, role, take and open set from `icloud-placeholders-reads.md` A10: 12 files pass and `open-heap` skips, about 2.5 minutes.
4. From the root: ESLint on the touched files, `pnpm check:ratchet --only <files>`, `pnpm exec jscpd --baseline .jscpd-baseline.json --fail-on-new-clones`, `pnpm knip` and `pnpm depcruise` all pass.
5. Commit by path: `fix(workspace): every file in the workspace folder is read through one reader that knows a file kept online only; the catch-up note, the snapshot, History's bundles and the captures follow it (backlog #1421)`, ending `Closes macedotavares/aleph-backlog#1421` and the attribution lines.

### Commit B: #1420, no rebuild reads the folder on the main process

**B1. Failing tests first.**
- New `electron/main/open-rebuild-elsewhere.test.ts`, with mocks as in A2. Trigger the fall-through by appending `'\n'` to `.aleph/trash.org` after a session has trashed a row (or by writing a trash file the record does not hold).
  - **O1.** With `rebuildHere: false`, the open returns `{ok:false}` and its error is a `RebuildInJobs`, with `recorded` true when a file had changed. `fileReads` of every org file is 0 when no file changed. Fails before: the option does not exist, and the open rebuilds on the main process with path `'rebuilt'`.
  - **O2.** Without `rebuildHere` it rebuilds where it runs (path `'rebuilt'`). Passes before; it is a guard.
  - **O3.** `openWorkspaceIndex(..., { rebuild: true, foundRecorded: true, history: fake })` never calls `recordAll`. Fails before.
  - **O4.** A kept open whose copy of `library/2026-10.org` was removed (`rmSync` in `lastWrittenDir(dir)`) and whose month was `wholeTime`-d, opened once, then `evictKept`-ed:
    - opens `'kept'` with `downloadReads` 0;
    - `downloadByReading` was called with the month;
    - the copy is still missing;
    - after `materialize`, the next open makes the copy.

    Fails before: `copyFileSync` downloads it.
- `electron/main/open-offload.test.ts`:
  - **O5.** With the fake jobs, an open whose kept index can't serve (the trash edited as in O1) ends in status `'opening'`, and the job was asked with `rebuild: true`. Fails before.
- `electron/main/reload-rebuild.test.ts`, with mocks as in A2:
  - **RR1.** With `refuse.reload = true`, after one month changed outside and another `evictKept`-ed (with `wholeTime` and a reopen first), the rebuild's index holds both months' rows and `downloadReads(evicted)` is 0. Fails before.
  - **RR2.** With a changed month made dataless (so unread `ONLINE_ONLY`), the reload's rebuild returns `'failed'`, the index serves as it was, and `downloadReads` is 0. After `materialize`, within 15 s, the change is in the index. Fails before (it downloads on the main process).
- New `e2e/fall-through-rebuild.spec.ts`:
  1. Launch with a small org.
  2. Trash a row as `e2e/trash-view.spec.ts` does.
  3. `relaunch(async () => appendFileSync(<folder>/.aleph/trash.org, '\n'))`.
  4. Expect a main-process line holding `the jobs process builds it`, the row still in the Trash, and `last-open.json`'s `job.path` equal to `'rebuilt'`.

  Written now, run in B5.

**B2. `electron/main/open-workspace.ts`.**
- Export `class RebuildInJobs extends Error` with a `readonly recorded: boolean` field, set in its constructor. Its message: "the kept index can’t serve; the jobs process rebuilds it".
- `OpenOptions` gains:
  - `rebuildHere?: boolean` ("false on the main process with a jobs process: an index that can't serve is handed to it (#1420)");
  - `texts?: FolderTexts` ("the folder's texts as the caller holds them: the reload's rebuild; no org file is read");
  - `foundRecorded?: boolean` ("History holds the files as found: the open that handed this rebuild over recorded them").
- At top level, right after the kept block's closing brace:
  ```ts
  if (opts.rebuildHere === false && opts.rebuild !== true && opts.content === undefined && opts.texts === undefined) {
    closeQuietly(kept)
    return { ok: false, error: new RebuildInJobs(foundRecorded) }
  }
  ```
  `closeQuietly` is a new module-level helper wrapping `db?.close()` in a try with a `// why:` comment.
- The rebuild's read becomes `if (opts.texts !== undefined) found = new Map(opts.texts) else { listing = waitForCloud(...); found = readOrgTexts(...) }`, inside the existing `try`.
- `recordAll` runs only when `opts.foundRecorded !== true`.
- Replace line 410's loop with a call to a new module-level helper `keepCopies(copies, folder, records, changed, unread)`. It skips paths that are changed, already copied or unread. An away file gets `askAway` and no copy (decision 12, one comment). Any other file gets `copyFrom`.

**B3. `electron/main/workspace-session.ts`, `open()`.**
- Move the job route (lines 384 to 428) into a local `inJobs(rebuild: boolean, recorded: boolean): void`. The job request carries `rebuild` and `...(recorded ? { recorded } : {})`. The routing `if` calls `inJobs(request.rebuild === true, false)` and returns.
- Pass `rebuildHere: !(jobs !== undefined && (handed === null || request.waitedForBase === true))`.
- After the open:
  ```ts
  if (!opened.ok && opened.error instanceof RebuildInJobs && jobs !== undefined)
  ```
  then `s.history?.close()`, log `[startup] ${folder}: the kept index can’t serve; the jobs process builds it`, `inJobs(true, opened.error.recorded)`, and return.
- `open-job.ts`: `OpenJob` gains `recorded?: boolean`, passed as `foundRecorded`.

**B4. `electron/main/session/reload.ts`, `rebuild`.**
- Before `s.releaseIndex()`: compute `base`, `whole`, `theirs` as today. If `s.unread.size > 0`, or any recorded path is in neither `whole` nor `base`, log `[org] the files changed outside Aleph can't be built again while <names> can't be read; the index stays as it was` and return `'failed'`.
- Always pass `content` (the merge, or `joinFolder(theirs).text`) and `texts: theirs` to `openWorkspaceIndex`.
- One comment cites #1420 and decision 11.

**B5. Docs and checks.**
- engine.md paragraphs (E) and (F) below. The E57 note in `docs/efficiency-audit.md` is in Verification.
- `docs/spec.md` §4.3, after the #1421 sentence: "An index that can't serve as kept is built again in a process of its own, the window showing the opening card (#1420)."
- Run `pnpm test:guarded electron/main/open-rebuild-elsewhere.test.ts electron/main/open-offload.test.ts electron/main/reload-rebuild.test.ts electron/main/open-workspace.test.ts electron/main/unread-files.test.ts electron/main/found-reload.test.ts electron/main/live-reload.test.ts electron/main/workspace.test.ts`. All pass, about 7 minutes.
- Run the devices set (A9 step 3) and the 22 SCENARIOS walkers (the list in `icloud-placeholders-reads.md`, Verification Part B step 5, written out). Leave out any file `git status --short` shows modified by another session, and name the ones left out. All that run pass, about 5.5 minutes.
- Build to the scratchpad and run the e2e as `docs/testing.md` says:
  ```
  env -u ELECTRON_RUN_AS_NODE E2E_APP=... node_modules/.bin/playwright test e2e/fall-through-rebuild.spec.ts e2e/trash-view.spec.ts e2e/opening-card.spec.ts e2e/icloud-placeholder.spec.ts --workers=1
  ```
  All pass, about 5 minutes with the build.
- Gates as in A9 step 4.
- Commit: `fix(workspace): no rebuild reads the folder on the main process: an open whose kept index can't serve rebuilds in the jobs process, and the reload's rebuild builds from the texts it read (backlog #1420)`.

### Commit C: #1423, the record holds a size and a time

**C1. Failing tests first.**
- New `electron/main/aleph-file-stamps.test.ts`:
  - **M1.** An index at v50 (made as `db/kept-fills.test.ts` makes an older index) opened at v51 has `aleph_file_state.size` and `mtime_ms`, both null on the old rows.
  - **A1.** A second open reads none of the 67 `.aleph/` files: `fileReads` of `image-widths.json`, `settings.json`, `trash.org` and each `graph-places/NN.json` is 0.
  - **A2.** After `wholeTime` on settings and one places group, a reopen, a close and `evictKept`, the next open calls neither `downloadByReading` nor `askCloudForFile` with them.
  - **A3.** A settings file changed by hand is read and taken. Guard; passes before.
  - **A4.** A file touched with the same text is read at the next open and at none after.
  - **A5.** A rebuild reads `trash.org` whole although its record stands. Guard.
  - **A6.** `recordedSettingsZone(dir, folder)` gives the index's `timeZone` with `fileReads(settings)` 0, and `undefined` once the file's time moves.
- `electron/main/workspace-files.test.ts`:
  - **A7.** A window's first `checkSettings()` of a file as recorded reads none of it.
- `electron/main/history/workspace-history.test.ts`:
  - **H3.** A second session's open runs no `list-heads` on a bundle it read before. Make the bundle `evictKept` (with `wholeTime`) and assert `downloadByReading` is never called with it and no error is logged. Fails after commit A alone, since A fetches it.
- Every case except A3 and A5 fails before C2 to C9.

**C2. Migration.** New `electron/main/db/migrations/v51.ts`, with a header comment naming #1423:
```sql
ALTER TABLE aleph_file_state ADD COLUMN size INTEGER;
ALTER TABLE aleph_file_state ADD COLUMN mtime_ms REAL;
```
Append `v51` to `MIGRATIONS` in `db/migrations/index.ts`.

**C3. `workspace-files.ts`, the record.**
- `FileRecord` gains `size?: number; mtimeMs?: number`. `readRecords` selects both columns (null becomes absent).
- `recordFile(db, name, sha256, now, stamp?: { size: number; mtimeMs: number })` writes and updates all five columns; no stamp writes nulls.
- `writeCopyText` returns `{ size, mtimeMs }` from a `statSync` after the rename.
- Add `keepStamp(db, name, found, record)` (decision 18).

**C4. The kinds.**
- `FoundText`'s `text` gains `stamp`. Add `| { kind: 'recorded'; sha256: string }`.
- `Found<R>`'s `read` gains `stamp`. Add the same `recorded` kind. `Held` gains `stamp`.
- `readText(folder, name, record?: FileRecord | null)`:
  1. `whereFileIs`;
  2. when `record?.size === where.stamp?.size && record.mtimeMs === where.stamp.mtimeMs` (here or away with a stamp), return `recorded`;
  3. otherwise `readFolderFile(file, where)` as in A.
- `readCopy`, `readCopies` and `readPlaceFiles` take an optional records map and pass each record.
- Fix `workspace-trash.test.ts:112`'s literal with a `stamp`.

**C5. Each consumer** (record passed and `keepStamp` after a read, at each):
- **`settleCopies`.** `recorded`: when `hashText(render) !== f.sha256`, write and `recordFile` with the returned stamp; return either way. Every `recordFile` passes a stamp.
- **`writeCopy`.** `readText(folder, copy.name, last)`. `recorded` writes. `keepStamp` on equal text.
- **`takeSettings`** (from `checkSettings`). `recorded` returns null. `keepStamp`.
- **`checkSettings`.** When the stat equals the record's stamp, set `settingsSeen` and return null before reading.
- **`workspace-trash.ts`.**
  - `readTrashFile(folder, record?)`.
  - `writeTrashFile` reads with `record`. `recorded` falls to the write. Record the stamp after `writeCopyText`.
  - `trashFileStands` treats `recorded` as standing.
  - `trashToLoad` throws if given `recorded` (the rebuild reads whole, decision 19).
- **`graph-places.ts`.**
  - `takePlaces`: `recorded` does as the `f.sha256 === last?.sha256` branch, recording into a db that lacks it, with the record's stamp.
  - `check()` drops `recorded` from `found`.
  - `writeOne` reads with `last`; `recorded` writes. Record stamps after writes.
- **`open-workspace.ts`.**
  - Move `let trashFile = readTrashFile(folder)` below the kept index's open, as `readTrashFile(folder, kept?.open === true ? trashRecord(kept) : null)`.
  - The memos pass `kept?.open === true ? readRecords(kept) : undefined`.
  - Lines 445 and 465 re-read with the record.
  - Line 497's condition gains `&& trashFile.kind !== 'recorded'`.
  - At top level before the rebuild: `if (trashFile.kind === 'recorded') trashFile = readTrashFile(folder)`.
  - `carryLocalState` passes each record's stamp.
- **`session/reload.ts`.** `trashForReload` and `heldTrash` read with `trashRecord(s.db)` and `keepStamp`. `recorded` means the index's trash stands.
- **`session/outside.ts:190`.** Pass `trash.stamp`.
- **`session/role.ts:126`.** Pass the record.
- **`open-workspace.ts:404`.** Pass `trashFile.stamp`.

**C6. The zone at launch.**
- `open-workspace.ts` gains `recordedSettingsZone(dir, folder): string | null | undefined`, beside `keptIndexZone`. It opens the kept index read-only, reads the `settings.json` row with its stamp, and compares with a `statSync` of the folder's file. When they are equal it returns `settingsFromIndex(db).timeZone`; on any miss or failure it returns `undefined`.
- `workspace-session.ts:372` becomes:
  ```ts
  const recorded = recordedSettingsZone(dir, folder)
  const zone = (recorded === undefined ? fileZone(folder) : recorded) ?? keptIndexZone(dir) ?? hostTimeZone()
  ```

**C7. History's record.**
- `bundle-record.ts` gains `loadBundleRecord(repo)` and `saveBundleRecord(repo, map)` (write a temporary file, then rename). The map is `name → { refs, stamp }`, saved only for `read: true` entries.
- `bundleStamp` returns the stamp for away files that carry one, plus a flag. Simpler: export `bundleWhere(path)` returning `{ stamp: string | null, away: string | null }`.
- In `readBundles`:
  1. `bundled ??= loadBundleRecord(join(this.opts.dir, HISTORY_REPO))`;
  2. an entry `read` at the same stamp is skipped before any away handling, so an evicted unchanged bundle is never asked for;
  3. save after the loop when anything changed.
- `writeBundle` saves after its `set`.
- `workspace-history.ts` stays at or under 1,245 lines; over that is a stop.

**C8. Docs.** engine.md (G). In engine.md "Launch, reload and the kept index", "the folder's copies recorded only when their text changed" becomes "the folder's copies recorded only when their text or their size and time changed".

**C9. Checks.**
- Run `pnpm test:guarded electron/main/aleph-file-stamps.test.ts electron/main/workspace-files.test.ts electron/main/workspace-trash.test.ts electron/main/graph-places.test.ts electron/main/workspace-settings.test.ts electron/main/open-workspace.test.ts electron/main/open-rebuild-elsewhere.test.ts electron/main/statement-scans.test.ts electron/main/db/index.test.ts electron/main/db/kept-fills.test.ts electron/main/history/workspace-history.test.ts electron/main/history/session-history.test.ts electron/main/unread-files.test.ts electron/main/reload-rebuild.test.ts`. All pass, about 7 minutes.
- Run the devices set and the SCENARIOS walkers again.
- The e2e regression: `e2e/workspace-settings.spec.ts e2e/trash-view.spec.ts e2e/trashed-field-relaunch.spec.ts e2e/fall-through-rebuild.spec.ts` on a scratch build.
- Gates as in A9 step 4.
- Commit: `perf(workspace): an open reads no .aleph/ file whose size and time are as recorded, and has none downloaded again; History reads in no bundle it read before (backlog #1423)`.

### Commit D: #1422, Windows' files on demand

**D1. Failing tests first.**
- `electron/main/platform.test.ts`, describe "Windows' files on demand (#1422)":
  - **W1.** `loadOn('win32')`:
    - `isOnlineOnly('C:\\w\\a.org')` is true and `execFileSync` was not called;
    - `onlineOnlyTold()` is false;
    - `downloadByReading('a', 'b')` spawns `process.execPath` with `['-e', READ_TO_END_SCRIPT]`, `env` holding `ELECTRON_RUN_AS_NODE: '1'`, `windowsHide: true` and `timeout: 120_000`, and ends stdin with `'a\nb'`;
    - stdout `'a\n'` then `close` calls an `onDownloaded` listener with `['a']`.
    - On `darwin` and `linux`, `onlineOnlyTold()` is true; on `linux` `isOnlineOnly` is false.
  - **W2.** `spawnSync(process.execPath, ['-e', READ_TO_END_SCRIPT], { input: [f1, missing, f2].join('\n'), env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } })` prints `f1` and `f2`, one a line. This runs a real Node child on the Mac.
- `electron/main/workspace-folder.test.ts`:
  - **W3.** Platform mocked with `onlineOnlyTold: vi.fn(() => false)`, `isOnlineOnly: vi.fn(() => true)`, and `downloadByReading` calling `downloadsLanded(files)`. For a sparse candidate (`makeDataless`, then `materialize` inside the mock), `whereFileIs` is away first; after the landing it is `here`; after `utimesSync` moves its time it is away again.
  - **W4.** With `onlineOnlyTold` true, a landing records no verdict.
  - **W5.** `cloudPlaceholder('library/2026-10.org')` is `library/.2026-10.org.icloud` with `node:path`'s separator.

**D2. `platform.ts`.**
- `isOnlineOnly`: return `true` on Windows. Its doc says why (decision 23).
- `export function onlineOnlyTold(): boolean { return !IS_WINDOWS }`.
- Export `READ_TO_END_SCRIPT`: the probe-tested script, 1 MiB reads, each path on stdin, each read path printed.
- `downloadByReading`: on Windows, spawn as W1 says, collect stdout lines, and on `close` call `done()` and `downloadsLanded(lines)`. Return for any platform other than Mac and Windows.

**D3. `workspace-folder.ts`.**
- `stampOf`'s test becomes `stat.size > 0 && !(stat.blocks > 0)`.
- `fetchKeptOnline` records `fetchedAt.set(file, stampKey)` for each `ONLINE_ONLY` file, from a `statSync`.
- At module level: `onDownloaded((files) => { if (onlineOnlyTold()) return; ... })`. For each landed file whose current stamp key equals `fetchedAt`'s, set `judged` to `online: false`.
- `cloudPlaceholder` is `join(dirname(path), \`.${basename(path)}.icloud\`)`.

**D4. Docs.** engine.md (H). In `docs/spec.md` §4.3, "(macOS 14 and later)" becomes "(macOS 14 and later, and Windows' files on demand)".

**D5. Checks.**
- Run `pnpm test:guarded electron/main/platform.test.ts electron/main/workspace-folder.test.ts electron/main/workspace-files.test.ts electron/main/unread-files.test.ts electron/main/workspace.test.ts electron/main/document/folder.test.ts electron/main/document/devices-away.test.ts`. All pass, about 4 minutes.
- Gates as in A9 step 4.
- Commit: `fix(workspace): on Windows a file whose size takes no blocks is read first in a process of its own, Aleph run as Node, so no file on demand downloads on the main process (backlog #1422)`.

## engine.md text

**(A) "Copies in `.aleph/`"**, replacing the paragraph "A file in `.aleph/` that iCloud keeps online only is away…":
> Every file in the workspace folder is read through one reader (#1421, `whereFileIs` and `readFolderFile` in `workspace-folder.ts`). One stat says where a file stands: here with its size and time, away with a code, missing, or unreadable. A file is away when iCloud's placeholder stands in its place (macOS 13, `CLOUD_ONLY`) or when its bytes are kept online only (`ONLINE_ONLY`, `onlineOnlyAt`). A reader of an away file reads none of it, and Aleph asks for it or reads it in a process of its own (`askAway`, at most once a minute, the files met in one turn in one request). The session's watch runs once that read ends (`onDownloaded`). A file several computers or a hand may write is never written over while it is away: the trash file, the image widths, the settings, the places' files, a device's file and History's bundles. The index's copy stands, its record stays, and its next write after it is back writes it. A file only the computer that writes the files derives from its index (the rename's catch-up note, the phone's snapshot and its marker) is replaced by a rename when its bytes are kept online only, and never written beside a placeholder; a removal removes the placeholder with it. The settings file read with no session open reads an away file as unreadable, and writes nothing.

**(B) "A rename's catch-up"**, at its end:
> A note kept online only reads as away, never as no note (#1421, `readLabelsNote`). A rebuild in the jobs process waits for it up to two minutes (`waitForFile`) and then refuses, as it refuses an org file left as a placeholder. A rebuild on the main process refuses at once. The writer writes the note over a dataless copy and never beside a placeholder, and tries again at the next save.

**(C) "The phone's snapshot and captures"**, at its end:
> A snapshot kept online only gives no kept results, and the next run asks every search again. A capture kept online only is read in a process of its own and filed at the next pass. A capture's placeholder is asked for (#1421).

**(D) "History"**, after "a git bundle a month…":
> A bundle kept online only is asked for, never read in or written over, and read in at the first pass once it is back (#1421, `history/bundle-record.ts`). A placeholder of a bundle is listed as its bundle.

**(E) "The folder and its files"**, replacing "A rebuild reads every file, one online only too: in the jobs process it waits for the download there, and the reload's rebuild and an open's fall-through to one still hold the main process while one downloads.":
> A rebuild reads every file only in the jobs process, where a download may hold it (#1420). An open on the main process whose kept index can't serve hands its rebuild to the jobs process (`RebuildInJobs`): the window shows the opening card, and History's close commits the files as found, so the job records no second version. The reload's rebuild reads no file of the folder: it builds from Aleph's copies and the files the reload read (`texts`), and refuses while any file is unread or a recorded file has no copy. The kept open copies no file kept online only into Aleph's copies; it has the file read elsewhere, and the next open copies it.

**(F) The rules bullet "A file the reload can't read"**, appended:
> A new reader of one file in the folder reads it through `whereFileIs` or `readFolderFile`. A new rebuild runs in the jobs process, or takes texts its caller holds (`open-rebuild-elsewhere.test.ts`, `reload-rebuild.test.ts`, `e2e/fall-through-rebuild.spec.ts`).

**(G) "Copies in `.aleph/`"**, in the header list:
> The record of each `.aleph/` file holds its hash, its size and its time (#1423, migration v51). A reader given the record reads none of a file whose size and time are the record's, here or kept online only (`recorded`), so an open reads no `.aleph/` file that is as this computer left it, and has none downloaded again. A file read whose text is its record's takes the new size and time (`keepStamp`), so a touched file is read once. A rebuild reads the trash file whole. The launch takes the zone from the kept index when the settings file is as recorded (`recordedSettingsZone`). History keeps the stamps of the bundles it read in beside its repository and reads none of them again until one moves.

Its rules bullet, appended to "A file in `.aleph/` kept online only":
> A new reader passes the file's record, and a new writer records the size and time `writeCopyText` returns (`aleph-file-stamps.test.ts`).

**(H) "The folder and its files"**, after the macOS 14 sentence:
> On Windows a file whose size takes no blocks may be a file on demand, and Node can't read the attribute that says so (#1422). Such a file whose size or time moved is away until a read in a process of its own has read it whole: Aleph's own binary run as Node (`READ_TO_END_SCRIPT`), which names each file it read. The file is then here at the size and time it had when it was asked for (`onlineOnlyTold`, `fetchedAt`). Linux has no such files.

## 4. Verification

**Tests written with each change.** Each fails before its fix except the guards (O2, A3, A5, N6, S3):
- A: R1 to R3, K7, N1 to N6, S1 to S3, H1, H2, P1, P2, L5.
- B: O1 to O5, RR1, RR2, and `e2e/fall-through-rebuild.spec.ts` (behaviour the user sees).
- C: M1, A1 to A7, H3.
- D: W1 to W5.

**Commands.** Each commit's check is in its step, run the project's way: `pnpm test:guarded` in `packages/desktop`, e2e against a scratch build with `env -u ELECTRON_RUN_AS_NODE` and `E2E_APP`, never `release/`, each test app stopped by its pid. Expected results:
- every listed test passes;
- the devices set gives 12 files passing and 1 skipping;
- every SCENARIOS walker that runs passes;
- the e2e specs listed pass;
- every gate passes.

No full unit suite (that is once a stage, after asking). No timing runs.

**Efficiency ledger** (`docs/efficiency-audit.md`):
- Add **E123**: "Every open reads each `.aleph/` file whole (67 files with the Graph's places) and runs two git commands a History bundle as `spawnSync` on the main process, and has an evicted one downloaded again". Found by #1423's planning from the code, not measured. Fix: the record's size and time (#1423) and History's bundle record. Test: `aleph-file-stamps.test.ts`'s A1, A2 and A4, and H3. The relaunch probe's next quiet-window run owes the time.
- Under **E57** add one line: the reload's rebuild reads no file since #1420 and its load stays on the main process; an open's fall-through to a rebuild runs in the jobs process since #1420.
- No catalogue gesture and no budget (decision 28).

## 5. Risks and stop conditions

**Risks, and what holds each:**
- **A record stamp that hides a change** (same size and time, other text, as for org files). Held by decision 16 and A3.
- **Each open re-writing copies** if a `recorded` branch is missed in a consumer. Held by A1 and `statement-scans.test.ts` (an open that writes rows fails it).
- **An empty trash written over the file at a rebuild.** Held by decision 19, A5 and `trashToLoad` throwing on `recorded`.
- **A fall-through loop between the main process and the jobs process.** Held by decision 10 and O5.
- **History versions recorded twice or under the wrong author.** Held by decision 9 and O3.
- **Windows: unverifiable assumptions** (libuv `st_blocks`, hydration by a child, the run-as-Node spawn). Held by W1 to W3 here, and by the cross-platform review below.
- **On Windows, a small file changed outside is read about 0.1 to 0.5 s later**, after a run-as-Node child. Decided.
- **A file judged here on Windows, evicted later at the same size and time.** Nothing reads an as-recorded file after C.

**Stop and report if:**
- any baseline case fails before a change;
- an older case fails after one;
- `find-similar` finds an existing reader that does what `whereFileIs` or `readFolderFile` does;
- the typecheck names a consumer of `FoundText`, `Found`, `readText`, `readRecords` or `openWorkspaceIndex` this plan doesn't list;
- `workspace-history.ts` would pass 1,245 lines, or any file without a ceiling would pass 1,000;
- a gate needs a number raised (never edit a gate file, never `ratchet:`, never `--no-verify`);
- depcruise refuses `history/bundle-record.ts` importing `workspace-folder.ts`;
- `kept-index.test.ts` or `statement-scans.test.ts` fails in a way that needs a design change;
- RR1 needs a file read to pass;
- the e2e spec's main-process log never shows the hand-off line;
- a commit hook fails on files another session holds.

**What is left to the cross-platform review** (a Windows PC with OneDrive Files On-Demand):
1. `fs.statSync` of an online-only file gives `blocks === 0` and does not hydrate it: Explorer's cloud icon stays.
2. A hydrated file of 1 KB also gives 0 blocks, so the verdict path runs.
3. `Aleph.exe` with `ELECTRON_RUN_AS_NODE=1 -e READ_TO_END_SCRIPT` hydrates the files fed on its input and names them, with no console window.
4. Relaunch after another PC edited a month: the page updates within about a second, and Process Monitor shows the read by the child.
5. A provider that recalls on open (`RECALL_ON_OPEN`) would hydrate at the stat; name any provider that does.

What the unit tests check here with fakes: the decision logic (W1, W3, W4), the child script itself under Node (W2), the spawn arguments (W1), and the path separators (W5).

## 6. Open questions

**One question for Miguel: does the reload's rebuild move into the jobs process now, or with E57 later?**
- **What it is.** When Aleph can't take an outside edit row by row (rare: the reload "refuses the files"), it builds the whole index again. Today that holds the window for the whole build: several seconds at 100,000 blocks, where a pause feels slow from about 100 ms and the project's target is 250 ms.
- **What changes with this plan.** That build no longer downloads any file, so it can't freeze on a file kept in iCloud. It still freezes the window for the build itself, as today.
- **Scenario.** On the laptop, a large edit to the month file of an invented "Reading list" arrives from the desktop, and the row-by-row reload refuses it. Today and after this plan, the window stops for about 3 s at 100k blocks. After the move, the window stays usable and shows its write line meanwhile.
- **Option "With E57 later" (recommended).** No added work here. E57 is already filed in the efficiency ledger with its own test ("a refused reload at 100k holds the main process 250 ms or less"). The move needs saves held during the build and edits made meanwhile carried into the new index, which is about a stage of work on the save path with its own tests. This plan's change leads straight to it: the build now takes the texts a background job takes.
- **Option "Now".** Adds that stage of work and its save-path risk to these four items.
- **From scratch,** the build runs in the jobs process, and both options end there. The recommendation keeps each change to the save path small enough to test whole.
- **The plan proceeds on the recommendation;** the executor needs no answer to start.

## Files

**Changed:**
- `/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/`: `platform.ts`, `workspace-folder.ts`, `workspace-files.ts`, `workspace-settings.ts`, `workspace-trash.ts`, `graph-places.ts`, `labels-note.ts`, `open-workspace.ts`, `open-job.ts`, `workspace-session.ts`, `phone-captures.ts`;
- the same folder's `session/catch-up.ts`, `session/context.ts`, `session/watch.ts`, `session/state.ts`, `session/reload.ts`, `session/role.ts`, `session/outside.ts`, `document/folder.ts`, `org-sync/snapshot.ts`, `history/workspace-history.ts`, `db/migrations/index.ts`;
- `/Users/migueltavares/Documents/claude/aleph/packages/desktop/test-support/dataless-files.ts`;
- `docs/engine.md`, `docs/spec.md` and `docs/efficiency-audit.md`, under `/Users/migueltavares/Documents/claude/aleph/docs/`.

**New:**
- `history/bundle-record.ts` and `db/migrations/v51.ts`;
- tests `rebuild-note.test.ts`, `open-rebuild-elsewhere.test.ts`, `aleph-file-stamps.test.ts`, `org-sync/snapshot-away.test.ts`;
- `/Users/migueltavares/Documents/claude/aleph/packages/desktop/e2e/fall-through-rebuild.spec.ts`;
- `/Users/migueltavares/Documents/claude/aleph/docs/plans/folder-reads.md` (this plan).

**Test files extended:** `platform.test.ts`, `workspace-folder.test.ts`, `workspace-files.test.ts`, `workspace-trash.test.ts`, `labels-note.test.ts`, `labels-catch-up.test.ts`, `history/workspace-history.test.ts`, `history/session-history.test.ts` (its import), `phone-captures.test.ts`, `unread-files.test.ts`, `open-offload.test.ts`, `reload-rebuild.test.ts`.
