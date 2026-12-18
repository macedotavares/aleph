# A file iCloud keeps online only keeps its rows (backlog #1363)

Planned 2026-12-06 by an Opus planner, read-only, from the checks it ran on `main` at
a10eb178. The user's answer of 2026-12-06: Aleph supports macOS 13 and later, Electron
44's own floor, so this item is built. Routing: Opus plans and builds (the issue's
comment of 2026-12-06).

## The cause, exactly

On macOS 13, iCloud Drive with Optimize Mac Storage turned on moves a file it keeps
online only out of the way: `library/2026-10.org` is removed and a small hidden file,
`library/.2026-10.org.icloud`, stands in its place. iCloud does this "when space is
needed", to files not opened lately: an old month or an old Library month is the likely
one.

1. `listOrgFiles` (`electron/main/workspace-folder.ts`) lists a name only when
   `orgName` passes: `!name.startsWith('.') && name.toLowerCase().endsWith('.org')`.
   `.2026-10.org.icloud` fails both tests. The listing holds neither the month nor its
   placeholder, and nothing in `listing.unread`.
2. `changedFiles`' last loop gives `null` to every recorded path the listing lacks and
   that is not unread: `for (const path of records.keys()) if (!listing.files.has(path)
   && !isUnread(listing.unread, path)) changed.set(path, null)`. The month reads as
   deleted.
3. In the session, `movedIn` counts the same path, the 5 s poll calls `watchSoon`, and
   the reload takes the `null` as a delete: History records the month deleted, the
   reload by heading deletes its blocks from the index, `landReload` drops its record
   and Aleph's copy, and the other devices hear of it. At an open, the kept index's
   reload drops its rows the same way, and a rebuild builds an index without them.
4. When iCloud brings the month back, it reads as a new file and its rows come back.
   In between, a row typed into that month makes the writer render
   `library/2026-10.org` from the index and write it beside the placeholder, and iCloud
   then holds two versions of one file.

#1345 (`docs/plans/unread-files.md`, shipped 13b14c97) built the model this item reuses:
a file Aleph can't read keeps its rows, its record and Aleph's copy, is tried again with
a growing wait, and no save writes it. It reaches a file only when a listing or a read
reports it. A placeholder reports nothing, so it never joins.

## macOS 14 and later: no change in this item

What Apple documents (TN3150 "Getting ready for data-less files", 2023-05-09; the
`read(2)`, `open(2)` and `setiopolicy_np(3)` man pages on this Mac, macOS 27.2):

- Since macOS 14, iCloud Drive runs on File Provider. A file kept online only is a
  "dataless" file under its own name: no `.icloud` file. `stat` gives its size and
  times without downloading it (it does download a dataless folder above it).
- A read of a dataless file downloads it ("materialization"), holding the reading
  thread until it lands. TN3150 warns that this can hang an app's main thread. A
  download that times out fails the read with `ETIMEDOUT`.
- A process that turned materialization off (`setiopolicy_np`,
  `IOPOL_MATERIALIZE_DATALESS_FILES_OFF`) gets `EDEADLK` from the read and no download.
  The man page names off as the system default; public reports show Terminal's
  processes on and a launchd job without `MaterializeDatalessFiles` off. An app
  opened from Finder downloads on read, as TN3150 describes.
- A read never gives `ENOENT` for a dataless file.

What Aleph does there today:

- Aleph never calls `setiopolicy_np`, and Electron 44.3.0's framework imports no such
  symbol (`nm -u` on `Electron Framework`, checked). Its reads download.
- An evicted file whose size and time are as recorded is never read: the listing sees
  it under its name, `changedFiles` skips it. Nothing happens, which is right.
- A file changed on another computer while evicted here has new size and time and is
  read: the read downloads it, holding the main process meanwhile (the jobs process
  for changed files past `FOUND_JOB_BYTES`). A failure (`ETIMEDOUT`, or `EDEADLK`,
  which Node 26.13 names `Unknown system error -11`, checked with
  `util.getSystemErrorName(-11)`) is not `ENOENT`, so #1345 already takes it as unread:
  rows kept, never written, read again after 5 s doubling to a minute, and each read
  again asks for the download again.

So the same treatment holds there already, and this item adds nothing for macOS 14. The
cost left is the main process held while a changed, evicted file downloads: a window
that stops for the download's length, up to a timeout when offline. That is a follow-up
for the session to file (below), named in #1345's open risks.

## Does a placeholder reach the toast of #1362, and with what words

Yes, through the same path, with two differences this plan builds:

1. **A wait before the toast.** A placeholder joins the session's unread files at once
   (rows kept, never written), and Aleph asks iCloud to download it. A download that
   lands in seconds is normal syncing, so the window says nothing of it. The toast comes
   only for a placeholder that has stood for a minute (`CLOUD_NOTICE_MS = 60_000`):
   told at the first retry after that, about 75 s after the first sight (retries at 5,
   15, 35 and 75 s). The toast stays once a file per session, as #1362 built it.
2. **A reason in the words.** The cause is known, so the toast says it, as it does for
   a refused permission. The words are not this plan's: the executor drafts them with
   the `ux-writing` skill, checked against `docs/voice-and-words.md`, and the user
   approves them before the commit (step 9). The briefing session shows them to him.

## Goal and non-goals

**Goal.** A recorded file with an iCloud placeholder beside its name (macOS 13) is
unread under the #1345 model: its rows, its record and Aleph's copy stay; no save
writes it; the session tries again with a growing wait. Aleph asks iCloud for the file
when it first sees the placeholder and at each retry. Once the file is back, the
session reads it if it changed, and writes what it held back for it, merged by heading.
A rebuild that meets a placeholder in the jobs process asks for the file and waits up
to two minutes for it. The window hears of a placeholder that stays a minute.

**Non-goals.**
- macOS 14 and later (above). No change to the read path, no `setiopolicy_np`.
- The trash file (`.aleph/trash.org`), the folder's JSON copies in `.aleph/` and the
  document's packs under a placeholder. #1392 holds the packs; the rest is a follow-up
  (below). This item touches the org files the layout names, and `home.org`'s
  workspace check.
- A delay before a recorded file counts as gone, for the moment between a sync
  service's delete and the placeholder it writes. A follow-up if a log shows it.
- Any change to #1345's behaviour for any other code (`EACCES`, `EIO`, a place that
  won't list), and to #1362's once-a-session rule.
- The words (the executor drafts, the user approves).

## Decisions already made

1. **A placeholder is a listing fact.** `listPlace` reads `.<name>.icloud` beside the
   other names and, where `<name>` passes `orgName` and the file itself is not listed,
   puts `<place>/<name>` in `listing.unread` with code `CLOUD_ONLY`. Reason: every
   reader of the folder (open, reload, poll, save, rebuild) goes through the listing and
   `isUnread`, so they all keep the rows with no change of their own.
2. **The real file wins.** With both the file and its placeholder present (iCloud
   between the two), the file is listed and the placeholder ignored. Reason: a listed
   file is readable; the placeholder goes a moment later.
3. **Every placeholder of a layout name counts, recorded or not.** Reason: an
   unrecorded one is a file another device made that this Mac hasn't downloaded; a save
   that wrote its name would write beside it, and `holdUnread` holds that save.
4. **The code is `CLOUD_ONLY_CODE = 'CLOUD_ONLY'`, in `@aleph/shared`** beside
   `UnreadFile`. Reason: the main process sets it and the renderer's words read it
   (rule 3, types first).
5. **Aleph asks iCloud for the file**, through the documented
   `NSFileManager.startDownloadingUbiquitousItemAtURL:error:`, called by `osascript`'s
   JavaScript bridge, in `platform.ts` beside `revealFiles` (which calls Finder the same
   way). Reason: macOS 13 downloads a placeholder only when asked; without it the file
   stays unread for good and every edit to it waits. `platform.ts` is where every check
   for the Mac lives. The call was run on this Mac against a file outside iCloud: it
   answers in 67 ms and refuses, as it should. `brctl download` was ruled out: it is
   undocumented, and its help on this Mac no longer lists it.
6. **When it asks:** at a placeholder's first note, at each retry that comes due (5 s
   doubling to 60 s, the #1345 waits), and at the open for each placeholder the open
   found. Reason: the retry's pace is the backoff the brief asks for, and a lost request
   is sent again.
7. **The listing judges a placeholder at every pass.** `s.listFolder` never holds back a
   `CLOUD_ONLY` entry until its retry is due. Reason: the placeholder's presence is read
   by the listing itself, as a place's is, and a file that came back is taken at once.
8. **The poll notices placeholder news.** `s.cloudNews(listing)` is true when the
   listing shows a placeholder the session hasn't noted, one whose retry is due, or the
   session holds one the listing no longer shows; the poll then calls `watchSoon(0)`.
   Reason: the watch hears the month's removal, the poll covers a missed event, and the
   reload that follows notes it (`noteUnread`). A reload where nothing readable changed
   returns `'unchanged'`: no loop.
9. **The toast waits `CLOUD_NOTICE_MS` (60 s) for a placeholder.** `UnreadEntry` gains
   `since`; `noteUnread` passes a `CLOUD_ONLY` entry to `noticeUnread` only once it has
   stood that long; the open's placeholders are left out of its first notice. Reason: a
   download in progress is no failure; one still missing after a minute is.
10. **A rebuild waits for iCloud in the jobs process only.** `OpenOptions` gains
    `cloudWaitMs`; the open job passes `CLOUD_WAIT_MS = 120_000`; every other caller
    passes nothing. `waitForCloud` asks for each placeholder, then lists the folder every
    500 ms until none is left or the time is out; `wholeListing` then refuses what
    remains, as #1345 does. Reason: on macOS 14 a rebuild's read waits for the download
    on its own, and this gives macOS 13 the same; two minutes is the wait the open
    already gives a base arriving from iCloud (`base-wait.ts`); the jobs process holds no
    window, and the opening card stays on its `load` phase, whose words still hold. A
    rebuild on the main process (the reload's) asks and refuses, and the index stays.
11. **A placeholder of `home.org` is a workspace's `home.org`.** `holdsHome`
    (`workspace.ts`) and the open's `home.org` check accept it. Reason: otherwise a
    workspace whose `home.org` iCloud evicted reads as missing at launch.
12. **The fake placeholder in tests is a real one on disk**: the file removed and
    `.<name>.icloud` written beside it, in a new `test-support/icloud-placeholders.ts`;
    `askCloudForFile` is mocked, and a test brings the file back itself (`download`).
    Reason: no test can use iCloud, and the listing reads names only, so a file on disk
    is exactly what Aleph meets. The helper is its own module: `unreadable-files.ts` is
    loaded inside the `node:fs` mock's factory and can't import `node:fs`.
13. **An e2e spec** (`e2e/icloud-placeholder.spec.ts`): a page that stays on screen, the
    toast after the wait, nothing more after the file comes back. Reason: the user sees
    both; the packaged app takes the same fake placeholder, and its real request to iCloud
    is refused for a folder outside iCloud.
14. **No commit by the executor.** It stops with everything built and green and hands
    back the words. The briefing session shows them to the user, applies his edits in
    the three places they live (step 9), and commits with
    `Closes macedotavares/aleph-backlog#1363`. Reason: as #1362, words wait on the user.

## The from-scratch design

Built today with macOS 13 in scope, the engine would treat a file iCloud keeps online
only as macOS 14 does: its name stays known, its rows stay, Aleph fetches it when it
needs it and never writes over it until it arrives. This plan is that design for the
org files, on the #1345 machinery. Two pieces of it stay outside, each a follow-up of
its own size: the same rule for the folder's other files (the trash file, `.aleph/`'s
copies, the packs of #1392), and reads of a changed file that never hold the main
process (macOS 14's cost). Neither is made harder by this plan: both reuse
`CLOUD_ONLY_CODE`, the placeholder rule in `listPlace` and `askCloudForFile`.

## States and motion

The toast is #1362's failure toast: hidden; shown, rising 8 px and fading in over
`base`; holding 8 s; leaving, fading over `slow`; replaced in place by a later toast.
Reduced motion: it fades with no rise. Nothing new is drawn. The opening card's wait
during a rebuild is its `load` phase, unchanged.

## Steps

Work in `/Users/migueltavares/Documents/claude/aleph`, on `main`, `packages/desktop` for
every `pnpm` command unless named. The working tree holds another session's
uncommitted files (`docs/quality/file-size-ceilings.json`, `eslint-suppressions.json`,
`src/components/GraphView.tsx`, `src/components/graph-view/hover.ts`): leave them alone.
Say how long a run takes before starting it. Never run plain `pnpm test`.

Lint rules to keep while writing (from `eslint-suppressions.json` and
`eslint.config.mjs`): `console.log` is an error in source (use `console.warn` or
`console.error`); a number in a template string is an error (wrap it in `String()`);
no new `!` assertion; an arrow that returns a void call reads as a confusing void
expression (use a block body); keep each new or changed function under complexity 20
and cognitive complexity 15 (`noteUnread` stays under by calling the two helpers of
step 7); no new nesting in `openWorkspaceIndex` (its `max-depth` count is frozen at 14).

**1. The shared code.** In `packages/shared/src/types/workspace.ts`, after
`UnreadFile`:

```ts
/** The code of a file iCloud keeps online only (#1363): macOS 13's hidden `.<name>.icloud` stands where the file was. */
export const CLOUD_ONLY_CODE = 'CLOUD_ONLY'
```

Check: `pnpm --filter @aleph/shared typecheck` passes.

**2. The test helper.** New `packages/desktop/test-support/icloud-placeholders.ts`,
importing `readFileSync`, `rmSync`, `statSync`, `utimesSync`, `writeFileSync` from
`node:fs` and `basename`, `dirname`, `join`, `resolve` from `node:path`. A header comment
names #1363 and this plan, and says why it is its own module (decision 12).

```ts
/** Where iCloud's placeholder of `file` lies: `.<name>.icloud` beside it. */
export function placeholderOf(file: string): string
/** `file` as macOS 13's iCloud leaves a file it keeps online only: the placeholder written first, then the file removed. Its bytes and times are kept for `download`. */
export function evict(file: string): void
/** iCloud's download of an evicted file: its own bytes and times back, or `text` (a version another device wrote) with the time now; then the placeholder removed. */
export function download(file: string, text?: string): void
```

`evict` keeps `{ bytes, atime, mtime }` in a module `Map` by `resolve(file)`, writes
`'bplist00 iCloud placeholder (test)'` to the placeholder, then `rmSync(file)`.
`download` writes `text ?? bytes`, calls `utimesSync(file, atime, mtime)` only when no
`text` is given, removes the placeholder, deletes the entry; it throws when the file
was never evicted.

**3. Failing tests first** (written now, run against today's code).

(a) `electron/main/workspace-folder.test.ts`, a describe "a file iCloud keeps online
only (#1363)", each case in its own temp folder (follow the file's existing set-up):
- P1: `home.org` and `library/.2026-10.org.icloud`, no `library/2026-10.org`:
  `listOrgFiles(dir).unread` equals `new Map([['library/2026-10.org', 'CLOUD_ONLY']])`;
  `files` has `home.org` and lacks the month.
- P2: the month and its placeholder both: the month is in `files`, `unread` is empty.
- P3: `library/.notes.txt.icloud`, `.home.org.icloud.tmp` at the root and
  `other/.2026-10.org.icloud`: `unread` is empty.
- P4: `changedFiles(dir, records, namedByLayout, listOrgFiles(dir), undefined,
  undefined, undefined, out)` with records naming the month (any record): the result
  has no entry for the month, and `out` has it with `CLOUD_ONLY`.
- P5: `listWholeFolder(dir)` throws an error with `code: 'CLOUD_ONLY'`.

(b) `electron/main/platform.test.ts`, a describe "asking iCloud for a file (#1363)",
with the file's `loadOn` and the `afterEach` its neighbours use:
- K1: on `darwin`, `askCloudForFile('/w/library/2026-10.org')` calls `execFile` with
  `'/usr/bin/osascript'`, `['-l', 'JavaScript', '-e', expect.stringContaining(
  'startDownloadingUbiquitousItemAtURLError'), '/w/library/2026-10.org']` and a
  function.
- K2: on `linux` and `win32`, `execFile` is not called.

(c) `electron/main/workspace.test.ts`, in "statusForDir": W1 "is ready with iCloud's
placeholder of its home.org (#1363)": `makeWorkspace`, `evict(join(dir, 'home.org'))`,
`statusForDir(dir)` equals `{ path: join(dir, 'home.org'), dir, status: 'ready' }`.

(d) `electron/main/open-workspace.test.ts`. Add
`vi.mock('./platform.js', async (original) => ({ ...(await original<typeof
import('./platform.js')>()), askCloudForFile: vi.fn() }))`, import `askCloudForFile`
from `./platform.js` and `evict`, `download`, `placeholderOf` from
`../../test-support/icloud-placeholders.js`, and add
`vi.mocked(askCloudForFile).mockReset()` to the file's `afterEach`. Four cases at the
end of "opening a workspace", under a comment naming #1363 and this plan:
- O5 "keeps the index's rows of a home.org iCloud keeps online only, and names it
  unread": `open(dir, org, options()).db.close()`; `evict(org)`;
  `openWorkspaceIndex(dir, dirname(org), options())` is ok, `path` `'kept'`,
  `contentOf(opened.db, NOTE)` is `'A note worth keeping'`, `opened.unread` equals
  `new Map([['home.org', 'CLOUD_ONLY']])`; `existsSync(org)` is false.
- O6 "a rebuild asks iCloud for the file and waits for it": first open and close;
  `evict(org)`; `vi.mocked(askCloudForFile).mockImplementation((file) => {
  download(file) })`; `openWorkspaceIndex(dir, dirname(org), options({ rebuild: true,
  cloudWaitMs: 5_000 }))` is ok with path `'rebuilt'` and the note; `askCloudForFile`
  was called once, with `org`.
- O7 "a rebuild refuses once its wait for iCloud is out": first open and close;
  `evict(org)`; with the mock doing nothing, `options({ rebuild: true, cloudWaitMs:
  1_000 })` gives `{ ok: false, error: { code: 'CLOUD_ONLY' } }`; called once with
  `org`; then `download(org)` (the case cleans up).
- O8 "holds back an edit the index holds for a file iCloud keeps online only, and
  writes nothing beside its placeholder": as the #1345 case "holds back an edit the
  file lacks when the file won't read" (first open, `updateBlock(marking(first), NOTE,
  'Typed a second before the crash', null)`, close), then `evict(org)`: the open is ok
  with path `'recovered'`, `org_files_ahead` holds `['home.org']`, `existsSync(org)` is
  false and `existsSync(placeholderOf(org))` is true; then `download(org)`: the file
  lacks the typed text.

(e) `electron/main/unread-files.test.ts`. Add the same `vi.mock('./platform.js', …)`
and import, `vi.mocked(askCloudForFile).mockReset()` in `afterEach` (before
`session?.close()` is fine), and import the three helpers. A new describe "a file iCloud
keeps online only (#1363)":
- I1 (timeout 40 s) "keeps its page while iCloud keeps the month, asks for it, and
  reads it once it is back": `started()`, spy `console.error` and `console.warn`, keep
  the month's record; `evict(month)`; wait (8 s) for `unreadLines(error, MONTH)` to
  hold a line containing `CLOUD_ONLY`; `askCloudForFile` was called with `month`; sleep
  6 s; the page reads `'A page of October'`, the month's record is unchanged, `heard`
  is empty. `download(month, edited)` where `edited` is the month's text with the page
  renamed `'A page, edited on another Mac'` (read before the evict); within 15 s the
  page shows it; `readsAgain(warn, MONTH)` has one line; `serializeWorkspace` equals
  `readFolderText(folder)`.
- I2 (timeout 40 s) "a save holds back the month while iCloud keeps it, and writes it
  once it is back": `started()`, spy `console.error`; `evict(month)`; wait for the
  `CLOUD_ONLY` line; `updateBlock` PAGE to `'A page typed in Aleph'` and NOTE to `'A
  note typed in Aleph'`; wait (8 s) for `home.org` to hold the note; `ahead(s)` is
  `[MONTH]`; `existsSync(month)` is false; `existsSync(placeholderOf(month))` is true.
  `download(month)`; within 15 s the month holds `'* A page typed in Aleph\n'`; within
  4 s `ahead(s)` is empty; `serializeWorkspace` equals the folder's text.
- I3 (timeout 150 s) "tells the window only once the month has stayed with iCloud a
  minute, and once": `hear = vi.fn<(files: UnreadFile[]) => boolean>(() => true)`,
  `startedHearing(hear)`; note `Date.now()`; `evict(month)`; sleep 15 s; `hear` was not
  called; wait (90 s) until `hear` was called; it was called once with `[[{ path:
  MONTH, code: 'CLOUD_ONLY' }]]`, at least 60 s after the evict. `download(month)`;
  wait (15 s) for `readsAgain`; `hear` still once.
- I4 (timeout 40 s) "an open that finds the month with iCloud keeps its page, asks for
  it, and tells no window yet": `startedHearing(() => true)`, close it, `session =
  null`; `evict(month)`; `hear = vi.fn(() => true)`, `startedHearing(hear)`: the page
  reads `'A page of October'`; `askCloudForFile` was called with `month`; `hear` was not
  called; `takeUnread()` is `[]`. `download(month)`; wait (15 s) for `readsAgain`.

Check: `pnpm test:guarded electron/main/workspace-folder.test.ts
electron/main/platform.test.ts electron/main/workspace.test.ts
electron/main/open-workspace.test.ts electron/main/unread-files.test.ts`. About 4
minutes (the older cases of these files take about 2; I3 alone runs up to 2).
Expected failures: P1, P4 and P5 (P2 and P3 pass already, and stay); K1 and K2 (the
function is missing); W1; O5 to O8; I1 to I4. `askCloudForFile` imported from a module that
lacks it is a type error at this point, and the mock's factory supplies it: fine. Every
older case passes.

**4. `platform.ts`.** After `revealFiles`:

```ts
/** iCloud's call that downloads a file it keeps online only (#1363), reached through osascript's bridge as Finder's is. */
const DOWNLOAD_FROM_ICLOUD =
  'function run(argv) { ObjC.import("Foundation"); return $.NSFileManager.defaultManager.startDownloadingUbiquitousItemAtURLError($.NSURL.fileURLWithPath(argv[0]), null) ? "asked" : "refused" }'

/**
 * Asks iCloud to download `file`, which it keeps online only: on macOS 13 a
 * hidden `.<name>.icloud` stands in its place until something asks (#1363,
 * docs/plans/icloud-placeholders.md). It returns at once; the file lands
 * later, and the next listing finds it. A folder outside iCloud refuses,
 * which says nothing. Nothing elsewhere.
 */
export function askCloudForFile(file: string): void {
  if (!IS_MAC) return
  execFile('/usr/bin/osascript', ['-l', 'JavaScript', '-e', DOWNLOAD_FROM_ICLOUD, file], (error) => {
    if (error !== null) console.warn(`[org] iCloud could not be asked for ${file}:`, error.message)
  })
}
```

Check: `pnpm test:guarded electron/main/platform.test.ts` passes K1 and K2.

**5. `workspace-folder.ts`.** Import `CLOUD_ONLY_CODE` from `@aleph/shared` and
`askCloudForFile` from `./platform.js`.

- Add, beside `orgName`:

```ts
/** The `.org` name a hidden `.<name>.icloud` stands for (#1363): macOS 13's iCloud placeholder of a file it keeps online only. Null for any other name. */
function cloudPlaceholderOf(name: string): string | null {
  const held = /^\.(.+)\.icloud$/u.exec(name)?.[1]
  return held !== undefined && orgName(held) ? held : null
}

/** Where iCloud's placeholder of the folder's `path` lies, inside the folder. */
export function cloudPlaceholder(path: string): string {
  const at = path.lastIndexOf('/')
  return `${path.slice(0, at + 1)}.${path.slice(at + 1)}.icloud`
}
```

- `listPlace`'s loop becomes: skip an entry that is no file; a name whose
  `cloudPlaceholderOf` is not null pushes its place-joined path on a local
  `placeholders` list; otherwise an `orgName` goes to `stampInto` as today. After the
  loop: `for (const path of placeholders) if (!out.files.has(path) &&
  !out.unread.has(path)) out.unread.set(path, CLOUD_ONLY_CODE)`, with the comment "A
  placeholder stands for its file only while the file itself isn't listed: iCloud
  removes it once the file is down." Update `listPlace`'s doc comment, the
  `FolderListing` comment (a file iCloud keeps online only is unread with
  `CLOUD_ONLY`) and the header comment by one sentence each.
- Add `waitForCloud`:

```ts
/** How often a rebuild that waits for iCloud lists the folder again (#1363). */
const CLOUD_POLL_MS = 500

/**
 * `listing`, once iCloud has downloaded the files it keeps online only
 * (#1363): each one `only` passes is asked for (`askCloudForFile`), then the
 * folder is listed again every `CLOUD_POLL_MS` until none is left or `ms`
 * is out, holding the process. With `ms` 0 it asks, and returns the listing
 * as it was. The open job's rebuild waits; a rebuild elsewhere asks and
 * refuses (`wholeListing`).
 */
export function waitForCloud(dir: string, listing: FolderListing, ms: number, only: (path: string) => boolean): FolderListing {
  const cloudOnly = (l: FolderListing): string[] => [...l.unread].filter(([key, code]) => code === CLOUD_ONLY_CODE && only(key)).map(([key]) => key)
  const asked = cloudOnly(listing)
  if (asked.length === 0) return listing
  for (const path of asked) askCloudForFile(join(dir, path))
  console.warn(`[org] iCloud keeps ${asked.join(', ')} online only; Aleph asked for ${asked.length === 1 ? 'it' : 'them'}${ms > 0 ? ` and waits up to ${String(Math.round(ms / 1000))} s` : ''}`)
  const until = Date.now() + ms
  let now = listing
  while (Date.now() < until) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, CLOUD_POLL_MS)
    now = listOrgFiles(dir)
    if (cloudOnly(now).length === 0) break
  }
  return now
}
```

Check: `pnpm test:guarded electron/main/workspace-folder.test.ts` passes P1 to P5 and
every older case; `pnpm typecheck` clean.

**6. The workspace check and the open.**
- `electron/main/workspace.ts`: `holdsHome(dir)` is true when `join(dir, HOME_FILE)`
  is a file, or when `join(dir, cloudPlaceholder(HOME_FILE))` is (import
  `cloudPlaceholder` from `./workspace-folder.js`). One sentence in its doc comment.
- `electron/main/open-workspace.ts`: import `CLOUD_ONLY_CODE` from `@aleph/shared`
  and `waitForCloud` from `./workspace-folder.js`. In `OpenOptions`, after `rebuild`:

```ts
  /**
   * How long a rebuild waits for iCloud to download the files it keeps online
   * only (#1363, `waitForCloud`): the open job's, which holds no window. None
   * elsewhere: a rebuild asks for them and refuses while they are away.
   */
  cloudWaitMs?: number
```

  The `home.org` check becomes `if (!listing.files.has(HOME_FILE) &&
  listing.unread.get(HOME_FILE) !== CLOUD_ONLY_CODE) return …` with the comment "A
  workspace folder holds its home.org, or iCloud's placeholder of it (#1363): without it
  nothing is loaded, or written." In the rebuild's `try`, before the `readOrgTexts`
  line: `listing = waitForCloud(folder, listing, opts.cloudWaitMs ?? 0,
  namedByLayout)`, and the comment above becomes "A file iCloud keeps online only is
  asked for, and the open job waits for it (#1363); a place or a file that still won't
  read refuses the rebuild (#1345): an index built without it would drop its rows."
- `electron/main/open-job.ts`: `const CLOUD_WAIT_MS = 120_000` with the doc "How long
  the job's rebuild waits for iCloud to download the files it keeps online only
  (#1363): the two minutes the open gives a base arriving (`base-wait.ts`).", and
  `cloudWaitMs: CLOUD_WAIT_MS` in the `openWorkspaceIndex` options.

Check: `pnpm test:guarded electron/main/open-workspace.test.ts
electron/main/workspace.test.ts electron/main/open-offload.test.ts` passes O5 to O8,
W1 and every older case; no older case changes its path.

**7. The session.**
- `session/context.ts`: after `UNREAD_MAX_MS`:

```ts
/** How long a file iCloud keeps online only stays unread before the window hears of it (#1363): a download in progress is no failure. */
export const CLOUD_NOTICE_MS = 60_000
```

  `UnreadEntry` gains `since: number` with the doc "When it started failing with this
  code: the window hears of a file iCloud keeps online only once it has stood
  `CLOUD_NOTICE_MS` (#1363)." Beside `movedIn`, add `cloudNews: (listing:
  FolderListing) => boolean`.
- `session/outside.ts`: import `CLOUD_ONLY_CODE` from `@aleph/shared`,
  `askCloudForFile` from `../platform.js`, `CLOUD_NOTICE_MS` from `./context.js`.
  - `s.listFolder`'s loop skips a `CLOUD_ONLY` entry: `if (entry.code ===
    CLOUD_ONLY_CODE || now >= entry.next || !listing.files.has(key)) continue`, with a
    sentence in its doc: a placeholder is judged at every listing, as a place is.
  - Two helpers inside `installOutside`, above `s.noteUnread`:

```ts
  /** iCloud asked for a file it keeps online only (#1363): at its first note, and at each retry that comes due. */
  const askIfCloud = (key: string, code: string): void => {
    if (code === CLOUD_ONLY_CODE) askCloudForFile(join(s.folder, key))
  }

  /** What the window hears of `found`: a file iCloud keeps online only once it has stood `CLOUD_NOTICE_MS`, anything else at once (#1363). */
  const tellable = (found: ReadonlyMap<string, string>, now: number): Map<string, string> =>
    new Map([...found].filter(([key, code]) => code !== CLOUD_ONLY_CODE || now - (s.unread.get(key)?.since ?? now) >= CLOUD_NOTICE_MS))
```

  - In `s.noteUnread`: the new entry is set with `since: now` and is followed by
    `askIfCloud(key, code)`; the due branch keeps `since: was.since` and is followed by
    `askIfCloud(key, code)`; `s.noticeUnread(found)` becomes
    `s.noticeUnread(tellable(found, now))`. One sentence in its doc comment.
  - After `s.movedIn`:

```ts
  /**
   * Whether `listing` says something of iCloud's placeholders the session
   * hasn't noted (#1363): one new, one whose retry is due, or one the session
   * holds that is gone. The poll then reloads, and the reload notes it.
   */
  s.cloudNews = (listing: FolderListing): boolean => {
    const now = Date.now()
    for (const [key, code] of listing.unread) {
      if (code !== CLOUD_ONLY_CODE || !namedByLayout(key)) continue
      const was = s.unread.get(key)
      if (was?.code !== CLOUD_ONLY_CODE || now >= was.next) return true
    }
    for (const [key, entry] of s.unread) if (entry.code === CLOUD_ONLY_CODE && !listing.unread.has(key)) return true
    return false
  }
```

- `session/state.ts`: import `CLOUD_ONLY_CODE` from `@aleph/shared` and
  `askCloudForFile` from `../platform.js`. The seed gives each entry `since: now`. Then:

```ts
  // A file iCloud keeps online only is asked for at once, and the window hears of it only if it stays so (#1363).
  for (const [key, code] of s.opened.unread) if (code === CLOUD_ONLY_CODE) askCloudForFile(join(s.folder, key))
  s.noticeUnread(new Map([...s.opened.unread].filter(([, code]) => code !== CLOUD_ONLY_CODE)))
```

  replacing the line `s.noticeUnread(s.opened.unread)`.
- `session/watch.ts`, the poll: `if (s.movedIn(found).paths.length > 0 ||
  s.cloudNews(found)) s.watchSoon(0)`, and its comment gains "or iCloud's placeholders
  changed (#1363)".

Check: `pnpm typecheck` clean; `pnpm test:guarded electron/main/unread-files.test.ts`
passes I1 to I4 and the six older cases (about 5 minutes).

**8. Find-similar and the folder's other readers.** `pnpm find-similar placeholder
icloud` from the root (it found nothing on 2026-12-06): report any hit. `grep -rn
"listOrgFiles\|listWholeFolder\|holdsHome" packages/desktop/electron packages/desktop/scripts`
lists no caller this plan doesn't name, beyond those #1345 listed.

**9. The words.** Load the `ux-writing` skill (`~/.claude/skills/ux-writing/SKILL.md`,
its error patterns) and read `docs/voice-and-words.md` whole; where they disagree, the
guide wins. Draft one reason sentence for `unreadToastText`
(`src/hooks/useWorkspaceReloadToast.ts`) when every file's code is `CLOUD_ONLY_CODE`,
for one file and for several, built as the `EACCES` reason is. Facts it may hold, each
true once this plan is built:
(a) iCloud keeps the file online only: this Mac hasn't downloaded it;
(b) Aleph asked iCloud for it, and tries again by itself;
(c) its nodes stay as they were (the existing sentence says so);
(d) what is typed for it waits until it arrives (only true on the computer that writes
the files: leave it out unless the guide's pattern allows the toast to say it);
(e) the person can download it in Finder (the file's menu, Download Now), the way out
when Aleph's request doesn't land.
The existing sentences stay. Fit two balanced lines at 720 px (about 140 characters
with one name). A mix of codes gets no reason, as today. Mechanics from the guide:
British spelling, sentence case, ’ for apostrophes, "iCloud" as Apple writes it. Scan
the draft with `grep -nE "rather than|instead of|, not |not .* but
|really|actually|honestly|truly|genuinely|just|simply"`. Then:
- add the branch to `unreadToastText` (`const cloud = files.every(file => file.code ===
  CLOUD_ONLY_CODE)`; the reason is the `EACCES` one, else the iCloud one, else none);
- in `src/hooks/useWorkspaceReloadToast.test.ts`, a case "gives iCloud as the reason
  when every file is one iCloud keeps online only (#1363)": one file, two files, and a
  mix with `EIO` that gives no reason, each spelled out in full;
- in `docs/copy-audit.md`, row 455: add the new string(s) after the `EACCES` one, and
  "the iCloud reason only when every code is CLOUD_ONLY (#1363); told after a minute"
  in its notes.
Check: `pnpm test:guarded src/hooks/useWorkspaceReloadToast.test.ts` passes.

**10. The e2e spec.** New `packages/desktop/e2e/icloud-placeholder.spec.ts`, built from
`e2e/unread-toast.spec.ts`: the same `ORG` with its own page id
(`ic000000-0000-4000-a000-000000000001`), `launchWith`, `gotoSection`, `fileHolding`,
`relative`. No skip: a placeholder needs no permission. One test, timeout 240 s, "a
month iCloud keeps online only keeps its page, says so after a minute, and reads again
once it is back":
1. Launch; collect main-process lines (`ws.app.on('console', …)`); `gotoSection(page,
   'Library')`; the row `A page of October` is visible.
2. Keep the month's bytes and its `statSync` times. Evict as iCloud does: write
   `.<name>.icloud` beside it (`'bplist00 iCloud placeholder (test)'`), then
   `rmSync(file)`.
3. Wait for a line holding `could not be read (CLOUD_ONLY)` (poll `lines`, 15 s). Wait
   10 s more: the row is still visible, and `.toast.toast--failed` has count 0.
4. The failure toast shows and contains the month's name, within 100 s.
5. Bring it back: write the kept bytes, `utimesSync` the kept times, remove the
   placeholder. A line holding `reads again` comes within 60 s. The row is still
   visible.
6. `finally`: when the placeholder exists, bring the file back as in 5; `ws.close()`.

Build into the scratchpad and run as `docs/testing.md`, The user's Aleph, says (about a
minute to build, about 3 minutes to run):

```
node_modules/.bin/electron-vite build && \
node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) \
  --config.directories.output=$SCRATCH/release
env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph \
  node_modules/.bin/playwright test e2e/icloud-placeholder.spec.ts e2e/unread-toast.spec.ts --workers=1
```

Never package into `release/`; stop a test's app by its pid. Before the fix this spec
fails at step 3 (the row goes as the reload deletes the month); it is written after the
fix, and the unit cases of step 3 hold the failure first.

**11. The docs.** Scan every added sentence for the banned words and shapes.
- `docs/engine.md`, "The folder and its files", the unread paragraph: after "…(`EACCES`,
  `EIO`, an iCloud file that couldn't download)." add: "A file iCloud keeps online only
  is unread too (#1363, `listPlace`): on macOS 13 a hidden `.<name>.icloud` stands where
  the file was, and the listing names the file unread with `CLOUD_ONLY` while the file
  itself is not there. Aleph asks iCloud for it (`askCloudForFile` in `platform.ts`) at
  its first note and at each retry, the listing judges it at every pass, and the 5 s
  poll reloads when one appears, comes due or goes (`cloudNews`). The window hears of it
  once it has stood a minute (`CLOUD_NOTICE_MS`). A rebuild asks for it too, and the open
  job's rebuild waits up to two minutes for it (`waitForCloud`) before it refuses. A
  placeholder of `home.org` holds a workspace's `home.org`. On macOS 14 and later a file
  kept online only keeps its name, and a read downloads it." In the rules bullet "A file
  the reload can't read", add `platform.test.ts`'s iCloud cases, `workspace.test.ts`'s
  placeholder case and `e2e/icloud-placeholder.spec.ts` to its tests, and the sentence
  "A new reader of the folder's names takes an iCloud placeholder as its file, unread."
- `docs/spec.md`, §4.3, after "iCloud's conflict copies are left out of the load and
  named (§3.2).": "A file iCloud keeps online only (macOS 13's placeholder) keeps its
  nodes: Aleph asks iCloud for it, writes nothing for it until it arrives, and says so
  after a minute (#1363)."
- This plan: nothing to change; it goes in the commit.

**12. Gates and the hand-back.**
- From the repo root, ESLint on every touched `.ts` file (as `pnpm lint` runs it, with
  the files named): no violation beyond the frozen counts. Do not run `pnpm
  lint:prune`; do not edit `eslint-suppressions.json`, the baseline, the ceilings or any
  gate file; never commit with `ratchet:`; never `--no-verify`.
- `pnpm check:ratchet` from the root passes (`open-workspace.test.ts` stays under 1,000
  lines: it holds 851 before the four cases).
- Make no commit. Report: the files changed; each command's result; the words verbatim,
  each case named; and the three places they live (the function, its test, the
  copy-audit row).

## Verification

Tests written with the change, each failing before it: P1, P4 and P5
(`workspace-folder.test.ts`; P2 and P3 pass before, and stay), K1 and K2
(`platform.test.ts`), W1 (`workspace.test.ts`), O5 to O8 (`open-workspace.test.ts`), I1
to I4 (`unread-files.test.ts`), the words case (`useWorkspaceReloadToast.test.ts`), and
`e2e/icloud-placeholder.spec.ts`.

In `packages/desktop`, in order. Times are this Mac's on 2026-12-06 before the change.
1. `pnpm typecheck`: clean.
2. `pnpm test:guarded electron/main/workspace-folder.test.ts
   electron/main/platform.test.ts electron/main/workspace.test.ts
   electron/main/open-workspace.test.ts electron/main/unread-files.test.ts
   electron/main/unread-notice.test.ts src/hooks/useWorkspaceReloadToast.test.ts`: all
   pass. Before the change, `workspace-folder`, `open-workspace`, `unread-files`,
   `unread-notice` and the toast hook's tests took 117 s together (71 tests); with I1 to
   I4 expect about 5 minutes.
3. `pnpm test:guarded electron/main/found-job.test.ts electron/main/found-reload.test.ts
   electron/main/live-reload.test.ts`: all pass (#1345's other cases; the reload path the
   poll now calls more often).
4. The five devices files, the role, take and open sets: `pnpm test:guarded
   electron/main/document/devices.test.ts electron/main/document/devices-cases.test.ts
   electron/main/document/devices-joining.test.ts
   electron/main/document/devices-after-a-take.test.ts
   electron/main/document/devices-seeded-apart.test.ts electron/main/document/role.test.ts
   electron/main/writer-role.test.ts electron/main/document/take-line.test.ts
   electron/main/document/take-progress.test.ts electron/main/services/take-away.test.ts
   electron/main/open-settle.test.ts electron/main/open-heap.test.ts
   electron/main/open-offload.test.ts`: 12 files pass and `open-heap.test.ts` skips (it
   runs only with `ALEPH_PERF`); 284 tests passed and 1 skipped before the change, in
   155 s.
5. Every SCENARIOS walker (the 22 test files that import it): `pnpm test:guarded
   electron/main/change-sets.test.ts electron/main/save-job.test.ts
   electron/main/document/document.test.ts electron/main/document/devices-cases.test.ts
   electron/main/document/devices-after-a-take.test.ts
   electron/main/org-sync/org-writer.test.ts electron/main/org-sync/kept-index.test.ts
   electron/main/org-sync/saved-files-load.test.ts electron/main/semantic/indexer.test.ts
   electron/main/services/search-kept.test.ts electron/main/services/file-nodes.test.ts
   electron/main/services/list-rows.test.ts electron/main/services/list-filter.test.ts
   electron/main/services/holders-kept.test.ts electron/main/services/unlinked-kept.test.ts
   electron/main/services/list-kept.test.ts electron/main/services/list-window.test.ts
   electron/main/services/days-kept.test.ts electron/main/services/row-facts.test.ts
   electron/main/services/graph-kept.test.ts electron/main/services/semantic-documents.test.ts
   electron/main/services/kept-counts.test.ts`: 22 files and 1,390 tests pass, as before
   the change (326 s). Write the file list out: a shell expansion of it was refused by
   the safety check on 2026-12-06.
6. The e2e of step 10, both specs against the scratch build: 2 tests pass.
7. ESLint on the touched files and `pnpm check:ratchet` from the root: pass.

No full unit suite, no full e2e, no `pnpm efficiency`, no budgets: no gesture is added,
and the new work runs per placeholder at most once per retry wait, and per poll as a
pass over the listing's unread map (empty on every Mac without a placeholder).

## Risks and stop conditions

Risks to the save path, each held by a case:
- A save that writes a file whose placeholder stands: `holdUnread` holds it because
  every save's landing runs after a reload that lists the folder (`saveOrMerge`), and
  the open's writes skip it (`writeWorkspaceFiles`' `unread`). I2 and O8 hold it.
- A held month released before its file is back: `releaseHeld` frees a path only once
  `isUnread` is false, which takes the placeholder gone (I2's `existsSync(month)` before
  the download).
- The poll reloading in a loop: `cloudNews` is true only for a new, due or gone
  placeholder, and the reload notes it, which moves `next` on. I1's 6 s with `heard`
  empty, and I3's single toast, hold it.
- iCloud between its two steps (the file removed before the placeholder is written):
  the month reads as gone for that moment, as today. Untested against real iCloud.

Stop and report if:
- An older case in any Verification command fails, or an older open case changes path.
- I1 or I2 lose the page, write the month beside its placeholder, or the month's record
  changes while the placeholder stands. Do not add another write path or merge.
- I3 hears more than once, or before 60 s.
- The typecheck names a caller of `listOrgFiles`, `holdsHome` or `openWorkspaceIndex`
  this plan doesn't name.
- A gate needs a number raised, or `open-workspace.test.ts` would pass 1,000 lines.
- The e2e's `ws.close()` reports a divergence, or Playwright gets no main-process
  console line (as #1362's spec relies on).
- The words can't hold fact (a) in two lines: report the draft and its length.

Known and left open: the request to iCloud can't be checked on any Mac at hand (this
one runs macOS 27, where iCloud writes no placeholders). The documented call answered on
macOS 27 for a file outside iCloud; on macOS 13 a refused or lost request leaves the
file unread, as without it, and the toast after a minute tells the person.

## Follow-ups for the session to file

1. On macOS 14 and later, a read of a changed file iCloud keeps online only holds the
   main process until it downloads (TN3150): read such files off the main process, or
   turn materialization off for those reads and ask iCloud as this plan does on macOS
   13. Area: org-file-and-data-integrity; save path.
2. The trash file and the folder's JSON copies in `.aleph/` under a macOS 13
   placeholder: the trash file reads as missing and is written again beside it, and a
   copy reads as missing. Beside #1392 (the packs).

## Open questions

1. **The words.** The executor drafts the reason sentence (step 9) and the user approves
   or edits it before the commit. Nothing else waits on him.
