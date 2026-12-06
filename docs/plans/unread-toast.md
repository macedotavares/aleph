# The window says when a file can't be read (backlog #1362)

Planned 2026-12-06 by a Sonnet planner, read-only, from the checks it ran on `main` at
4ed732e3. The user's answer of 2026-12-06 is yes: a toast once per file per session. The
builder writes the words with the `ux-writing` skill, checked against
`docs/voice-and-words.md`, and the user approves them before anything is committed.

## Goal and non-goals

**Goal.** A file or folder the session can't read (an entry of `s.unread`, #1345) shows a
toast in every open window the first time it fails, whether the failure came at the open or
in a later pass. A file that reads again clears its flag, so a later failure says so again.
The toast is built on the pattern of "Left out of the workspace: …" (`leftOutToastText`,
`onWorkspaceLeftOut`).

**Non-goals.**
- An iCloud placeholder beside a recorded name (`.name.org.icloud`) counted as unread
  (#1363). It is a separate item. Do not touch `listOrgFiles` or `workspace-folder.ts`.
- A toast when the file reads again (the log line `[org] … reads again` stays the only
  sign). The user asked for one toast per failure.
- Any change to what #1345 does with the file (rows kept, no save writes it, retry waits).
- A button on the toast (a "Show in Finder" or "Try again"). No such action exists in the
  brief.
- The words. The executor drafts them in step 2 and the user approves them.

## Decisions already made

1. **Mirror the left-out path.** A new listener on the session, a new channel, a pending
   queue for windows that start later, the same hook. Reason: it is the pattern the user
   named, and a window that opens after the open's failure must still hear it
   (`takeLeftOut` does this today).
2. **One small module holds the once-logic**: `electron/main/unread-notice.ts`
   (`createUnreadNotices`). Reason: `workspace-session.ts` is 767 lines and the logic
   (a told set, a pending queue, a reset) tests without a session.
3. **The once-flag is the file's path in a told set.** `note` adds it, `cleared` removes
   it. `noteUnread` (`session/outside.ts`) calls `cleared` in the branch where an entry
   reads again and leaves `s.unread`. Reason: that branch is the one place a retry that
   reads the file again is known, and it already logs "reads again".
4. **A change of error code on a file already told (EACCES to EIO) does not toast again.**
   Reason: the person has heard about the file.
5. **The toast comes at the first failure**, with no wait for a retry to fail. Reason: the
   user's answer says once per file; a delay adds a state to test and hides a file whose
   retries are a minute apart.
6. **The payload is `UnreadFile { path: string; code: string }[]`**, in `@aleph/shared`
   (rule 3: types first). `path` is the entry's key as `s.unread` holds it: `''` for the
   workspace folder, `calendar` or `library` for those folders, otherwise a file's path
   in the folder (`library/2026-10.org`). The code is the system's error code. Reason: the
   words may give a reason when it is known (the guide's pattern for a failure), and the
   renderer owns the words; the main process sends facts.
7. **The toast is a failure toast**: `showToast(text, [], { failed: true })`, holding
   `TOAST_FAILURE_HOLD_MS` (8 s) and wrapping to two balanced lines at 720 px
   (`.toast--failed`). Reason: the sentence carries a consequence and a name, as D145's
   failed write does. The pill's `failed` field exists already; only `showToast` gains a
   third parameter. No new CSS, no new token, no new primitive.
8. **Names in the toast follow the left-out toast's rule**: up to three named, then two
   and "and {n} more". Reason: one toast at a time; a pass can find several at once.
9. **One toast per notice, no merging across passes.** A second notice while one shows
   replaces its text in place (D103). Reason: that is the toast's existing rule; passes
   are seconds apart and a file that failed stays in the log.
10. **The session resets the told set and the queue when a workspace opens or switches**,
    beside `toldLeftOut` and `pendingLeftOut` (`workspace-session.ts`, `open`). Reason: a
    session is one open workspace.
11. **The open's unread files** (`s.opened.unread`, seeded in `session/state.ts`) go
    through `s.noticeUnread` in `installState`, so a file the open could not read toasts
    once a window is there. Reason: the main process holds them until `takeUnread`.
12. **The e2e spec seeds the failure with `chmodSync(file, 0)` and `utimesSync`**, on a
    Library month, and skips as root. Reason: a packaged app can't take the unit tests'
    `fs` mock; `utimesSync` moves the time after the chmod, so no read slips in between,
    and the watch and the poll both see a recorded file whose time moved and whose read
    fails. The spec asserts on the file's name and the pill's class, never on the words,
    so a change of words touches no spec.
13. **The unit tests hold the words exactly.** They are the one place the approved text is
    spelled; the hook file, its test and the copy-audit row change with an edit of words.
14. **No commit by the executor.** It stops with everything built and green, and hands
    back the words verbatim. The session that briefed it shows them to the user, applies
    his edits to the three places in decision 13, then commits with
    `Closes macedotavares/aleph-backlog#1362`.

## States and motion

The pill is the existing failure toast. Its states: hidden, nothing on screen; shown, it
rises 8 px and fades in over `base` (motion rule 4); holding, 8 s; leaving, it fades out
over `slow`; replaced, a later toast takes its text in place and holds again. Reduced
motion: it fades with no rise. It takes no key, no press and no focus. Nothing new is
drawn, so no alignment check applies.

## Steps

Work in `/Users/migueltavares/Documents/claude/aleph`, on `main`, `packages/desktop` for
every `pnpm` command. Say how long a run takes before starting it (`docs/testing.md`). Run
no test with plain `pnpm test`.

**1. The shared type.** In `packages/shared/src/types/workspace.ts`, after
`WorkspaceReload`, add

```ts
/** A file or folder the session couldn't read (#1362): `path` as `s.unread` holds it ('' is the workspace folder), and the system's error code. */
export interface UnreadFile {
  path: string
  code: string
}
```

Check: `pnpm --filter @aleph/shared typecheck` passes, and `UnreadFile` imports from
`@aleph/shared` (the package's `index.ts` already re-exports `types/workspace.ts`; if it
does not, add the export and say so in the report).

**2. The words.** Load the `ux-writing` skill (`~/.claude/skills/ux-writing/SKILL.md`, its
`references/patterns-detailed.md` error section) and read `docs/voice-and-words.md` whole.
Where they disagree, the guide wins. Write one function's worth of text for these cases
and nothing else:
- one file named, two or three named, more than three (two named and "and {n} more");
- the workspace folder (`path === ''`), and `calendar` or `library` named as folders;
- a reason, only for a code the guide's words can state plainly. `EACCES` means Aleph has
  no permission to read it. Every other code gets no reason: do not guess one for `EIO` or
  for a file iCloud has not downloaded.

Facts the text must hold, each true in the code today:
(a) which file or folder (its path as the person sees it in Finder);
(b) Aleph couldn't read it;
(c) the nodes it holds stay in the workspace as they were;
(d) what is typed in Aleph that belongs in that file waits and is written once the file can
be read (`holdUnread`, `releaseHeld`: true for the computer that writes the files; do not
state it for a computer that doesn't);
(e) Aleph tries again by itself (5 s, doubling to a minute).
Pick the facts that fit two balanced lines at 720 px (about 140 characters): the guide's
failure pattern is what didn't happen, then why when known, and the toast may leave out
(e) or (d) if the line would run over. Mechanics from the guide: British spelling,
sentence case, ’ for apostrophes, a full stop ends each sentence of a multi-sentence
toast, "node" and "folder" and "file" as the Words table allows (the disk matters here),
none of block, index, row, render, channel, unread, held. Antithesis and intensifiers are
out (global rules): scan the draft with
`grep -nE "rather than|instead of|, not |not .* but |really|actually|honestly|truly|genuinely|just|simply"`.

Keep the words in one function in step 7. Keep the list of every string the function can
produce, with an example for each case, in a scratch note for the report (step 11). Do not
edit any file in this step.

**3. Failing tests first** (written now, run against today's code; each must fail for the
reason named). Use the approved-in-draft words from step 2 where a text is asserted.

(a) New `electron/main/unread-notice.test.ts`, on `createUnreadNotices` (module absent, so
it fails to import). Cases:
- N1 `note(new Map([['library/b.org','EACCES'],['a.org','EIO']]))` calls `hear` once with
  `[{path:'a.org',code:'EIO'},{path:'library/b.org',code:'EACCES'}]` (sorted by path); a
  second `note` with the same keys calls it no more.
- N2 `hear` returning false queues the entries; `take()` returns them once and then `[]`.
- N3 `cleared('a.org')` then `note` of `a.org` calls `hear` again (the retry that read the
  file clears its flag).
- N4 `cleared` of a queued path takes it out of `take()`.
- N5 a told path noted again with another code calls `hear` no more.
- N6 `reset()` forgets the told set and the queue.
- N7 an empty map calls nothing.

(b) In `electron/main/unread-files.test.ts`, a helper `startedHearing(hear)` beside
`started()`: the same body, but the session is made with
`createWorkspaceSession(join(root, 'app'), 'build-1', undefined, (r) => void heard.push(r),
undefined, null, undefined, undefined, undefined, undefined, undefined, undefined,
undefined, undefined, undefined, hear)` (null is the git path, the nine `undefined`s after
it are parameters 7 to 15, `hear` is the new 16th). Two cases in a new describe "the
window hears of a file it can't read (#1362)":
- U1 (timeout 60 s): `hear` is `vi.fn(() => true)`. Refuse the month (`refuseReads(month)`),
  write it with "A page of October" edited. Wait until `hear` has been called. It was called
  once with `[{ path: MONTH, code: 'EACCES' }]`. Wait 12 s: still once
  (`readAttempts(month)` is at least 2, so a retry failed in between). `readEverything()`;
  wait for the line `reads again` on `console.warn` (spy it as the file's other cases
  do); then refuse the month again and write it once more (a different edit): within 15 s
  `hear` has been called a second time with the same entry.
- U2 (timeout 40 s): a month the open can't read. Start a session with `startedHearing`
  and close it (`session.close()`), write the month with an edit, `refuseReads(month)`,
  start a second session whose `hear` is `vi.fn(() => false)` and wait for its ctx. `hear`
  was called once with the month and returned false, so `takeUnread()` returns
  `[{ path: MONTH, code: 'EACCES' }]`, and a second `takeUnread()` returns `[]`.

(c) In `src/lib/toast.test.ts`, one case: `showToast('x', [], { failed: true })` gives
`currentToast()` matching `{ text: 'x', actions: [], failed: true }`, and a plain
`showToast('x')` has no `failed`.

(d) In `src/hooks/useWorkspaceReloadToast.test.ts`: `unreadToastText` cases holding the
step 2 words exactly (one, three, four, five files; `''`; `calendar`; `library`; `EACCES`
against another code), and a hook case. For the hook case, mock
`../services/local-data-service.js` with `onWorkspaceReloaded`, `onWorkspaceLeftOut` and
`onWorkspaceUnread` (each a `vi.fn` that keeps its callback and returns `() => {}`), mock
`../contexts/HistoryContext.js` with `useHistory: () => ({ openHistory: vi.fn() })`,
render the hook with `renderHook` from `@testing-library/react`, fire the unread
callback with one file, and expect `currentToast()` to hold `unreadToastText` of it with
`failed: true`.

Check: `pnpm test:guarded electron/main/unread-notice.test.ts
electron/main/unread-files.test.ts src/lib/toast.test.ts
src/hooks/useWorkspaceReloadToast.test.ts`. Expect failures in N1 to N7 (import), U1, U2,
the toast case and the new hook-file cases; every older case (the four of #1345, the
existing toast cases) passes. About 1.5 minutes: `unread-files.test.ts` alone takes 75 s
with its four cases.

**4. The module.** New `electron/main/unread-notice.ts`:

```ts
import type { UnreadFile } from '@aleph/shared'

/** Hears the files and folders the session couldn't read; the app tells the windows. True when a window heard them. */
export type UnreadListener = (files: UnreadFile[]) => boolean

export function createUnreadNotices(hear: UnreadListener): {
  note: (found: ReadonlyMap<string, string>) => void
  cleared: (path: string) => void
  take: () => UnreadFile[]
  reset: () => void
}
```

`note`: the entries of `found` whose path is not in the told set, sorted by path; add each
to the told set; with none, return; call `hear(fresh)`, and when it returns false push them
on the pending list. `cleared(path)`: delete it from the told set and from the pending
list. `take`: return the pending list and empty it. `reset`: empty both. A header comment
names #1362 and this plan. Check: `pnpm test:guarded electron/main/unread-notice.test.ts`
passes N1 to N7.

**5. The session.**
- `electron/main/workspace-session.ts`: import `createUnreadNotices`, `UnreadListener`;
  re-export `UnreadListener` as `LeftOutListener` is; add the constructor parameter
  `onUnread: UnreadListener = () => false` as the **last** one, after `startSaveBytes`
  (doc comment: "Hears the files the session couldn't read; the app tells the windows");
  `const unreadNotices = createUnreadNotices(onUnread)` next to `toldLeftOut`; call
  `unreadNotices.reset()` on the line after `pendingLeftOut = []` in `open`; in the
  `s = { … }` literal, beside `noticeLeftOut`, add `noticeUnread: unreadNotices.note` and
  `clearUnreadNotice: unreadNotices.cleared`; in the returned session object add
  `takeUnread: unreadNotices.take`; in the `WorkspaceSession` interface add
  `takeUnread(): UnreadFile[]` with a comment as `takeLeftOut` has.
- `session/context.ts`: next to `readonly noticeLeftOut`, add
  `readonly noticeUnread: (found: ReadonlyMap<string, string>) => void` and
  `readonly clearUnreadNotice: (path: string) => void`.
- `session/outside.ts`, in `s.noteUnread`: after the loop over `found`, call
  `s.noticeUnread(found)`; in the loop that deletes an entry which reads again, call
  `s.clearUnreadNotice(key)` after `s.unread.delete(key)`. Update the function's doc
  comment by one sentence.
- `session/state.ts`, on the line after `s.unread = new Map(…)`: `s.noticeUnread(s.opened.unread)`.

Check: `pnpm typecheck` clean (it names every caller that needed the new members);
`pnpm test:guarded electron/main/unread-files.test.ts` passes U1, U2 and the four older
cases. Callers of `createWorkspaceSession` in other tests need no change: the new
parameter has a default.

**6. The channel and the bridge.**
- `electron/main/ipc/graph-changed.ts`: `export const WORKSPACE_UNREAD_CHANNEL =
  'aleph:workspace-unread'` after the left-out one, same comment form.
- `electron/main/ipc/index.ts`: dependency `takeUnread?: () => UnreadFile[]` (comment: the
  files the session couldn't read that no window has heard of yet, #1362); next to the
  `aleph:take_left_out_files` handler,
  `handleFromApp('aleph:take_unread_files', () => deps.takeUnread?.() ?? [])`. Use
  `handleFromApp`, which keeps the channel to Aleph's own page (S1 of the security audit).
- `electron/main/index.ts`: `tellWindowsUnread: UnreadListener` as `tellWindowsLeftOut` is,
  sending `WORKSPACE_UNREAD_CHANNEL` and returning whether a loaded window was told; pass it
  as the new last argument of `createWorkspaceSession` (after the `startSaveBytes` arrow);
  in `registerIpc`, `takeUnread: () => current.takeUnread()`.
- `electron/preload/index.ts`, after `takeLeftOutFiles`: `onWorkspaceUnread(callback:
  (files: UnreadFile[]) => void): () => void` on `'aleph:workspace-unread'` and
  `takeUnreadFiles: (): Promise<UnreadFile[]> => ipcRenderer.invoke('aleph:take_unread_files')`.
- `src/lib/bridge.d.ts`: the two optional members, as the left-out pair.
- `src/lib/ipc.ts`: `onWorkspaceUnread`, written as `onWorkspaceLeftOut` is (subscribe, then
  ask for what is pending and call back when non-empty; a no-op with no bridge).

Check: `pnpm typecheck` clean.

**7. The renderer.**
- `src/services/local-data-service.ts`: the interface member `onWorkspaceUnread(callback:
  (files: UnreadFile[]) => void): () => void` after `onWorkspaceLeftOut`, with a comment
  as its neighbour's, and the implementation `{ return ipc.onWorkspaceUnread(callback) }`.
- `src/services/history/recorded-data-service.ts`: the pass-through line.
- `src/lib/toast.ts`: `showToast(text, actions = [], options?: { failed?: true })`;
  `current = { id, text, actions, ...(options?.failed === true ? { failed: true } : {}) }`.
  Update the file's header comment by one sentence: a plain toast may be a failure.
- `src/hooks/useWorkspaceReloadToast.ts`: export `unreadToastText(files: readonly
  UnreadFile[]): string` with the step 2 words, and an effect beside the left-out one:
  `useEffect(() => localDataService.onWorkspaceUnread(files => showToast(unreadToastText(files), [], { failed: true })), [])`.
  Extend the hook's doc comment by one sentence. Types import from `@aleph/shared`.

Check: `pnpm test:guarded src/lib/toast.test.ts src/hooks/useWorkspaceReloadToast.test.ts
src/components/ToastLayer.test.tsx` all pass (the step 3 (c) and (d) cases now pass).
`pnpm typecheck` clean.

**8. The spec, the e2e.** New `packages/desktop/e2e/unread-toast.spec.ts`, built from
`live-reload.spec.ts`'s header: imports `launchWith`, `gotoSection`, `fileHolding` from
`./workspace.js`, `chmodSync`, `utimesSync` from `node:fs`, `relative` from `node:path`.
Its workspace is `live-reload.spec.ts`'s `ORG` with a Library heading
(`LIBRARY_BLOCK_ID`) and one page under it (id `PAGE`, created `[2026-10-05 Mon 09:00]`),
as `found-reload.test.ts`'s `ORG` has; `fileHolding(ws.dir, PAGE)` gives the month's file
and `relative(ws.dir, file)` its name as the toast names it.
`test.skip(process.getuid?.() === 0, 'chmod does not stop root')` and
`test.skip(process.platform === 'win32', …)` at the top.

One test, timeout 180 s, "a file Aleph can’t read says so once, and again after it was
read in between":
1. `launchWith(ORG)`; collect main-process lines with `ws.app.on('console', msg => lines.push(msg.text()))`;
   `gotoSection(page, 'Notebook')`.
2. Seed: `chmodSync(file, 0)`, then `utimesSync(file, now, new Date(Date.now() + 5000))`.
3. `await expect(page.locator('.toast.toast--failed')).toContainText(name)`, within 10 s.
4. The toast leaves: `toHaveCount(0, { timeout: 15_000 })`. Then `page.waitForTimeout(15_000)`
   and `toHaveCount(0)`: a retry failed meanwhile and said nothing.
5. `chmodSync(file, 0o644)`. Wait for a console line containing `reads again` (poll
   `lines`, timeout 60 s).
6. Seed again as in step 2; the failure toast shows again, containing `name`.
7. `finally`: `chmodSync(file, 0o644)` when it exists, then `ws.close()`.

If no console line arrives in step 5 (the packaged app gives Playwright no main-process
console), stop and report: do not replace it with a longer fixed wait.

Run it against a scratch build (`docs/testing.md`, The user's Aleph): build into your
scratchpad, `env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph
node_modules/.bin/playwright test e2e/unread-toast.spec.ts --workers=1`. About 1 minute
to build and 1.5 minutes to run. Never package into `release/`; stop a test's app by its
pid. The spec has no pre-fix run: with no channel there is no toast, so it fails by
construction, and the unit cases of step 3 held that.

`ws.close()` throws when the harness's checks find a divergence (`org-write-divergence.log`
and the others). A divergence caused by the unread file is a #1345 bug: stop and report it
with the log's text.

**9. The copy-audit row.** In `docs/copy-audit.md`, section "App frame", after row 67, add
row 455 in the table's columns: `Toast | useWorkspaceReloadToast · a file or folder Aleph
couldn't read, once a session each | toast | {the words, every case of step 2, each
separated as the table does for several strings} | [useWorkspaceReloadToast:{line}](../packages/desktop/src/hooks/useWorkspaceReloadToast.ts#L{line}) |
added 2026-12-06 (#1362); up to three named, then "and {n} more"; holds 8 s like a failed
write`. Take the line from the file as built. Leave the counts line of the audit as it is.

**10. The docs.**
- `docs/engine.md`, "The folder and its files", the unread paragraph (it ends "…the
  reload that merges by heading what changed in it outside Aleph (`releaseHeld`)."): add
  "The window says so once a session for each file (#1362): the first failure goes through
  `createUnreadNotices` (`unread-notice.ts`) to every window as a failure toast, a window
  that starts later asks for what it missed (`takeUnread`), and a file that reads again
  clears its flag, so a later failure says so again." In the rules bullet "A file the
  reload can't read", add `unread-notice.test.ts` to its list of tests and the sentence
  "A new place that notes a failure as unread goes through `noteUnread`, which tells the
  window."
- `docs/design-system.md`, D103's row: append "**Revised 2026-12-06 (#1362), a failure
  toast**: `showToast(text, actions, { failed: true })`, the pill D145 gives a failed write
  (8 s, wrapping to two balanced lines at 720px), for a file or folder Aleph can't read,
  said once a session for each. No new token. **States and motion**: as a failed write's;
  reduced motion: it fades with no rise. Held by `useWorkspaceReloadToast.test.ts` and
  `e2e/unread-toast.spec.ts`." Keep the row's one-line form.
- `docs/testing.md`, the e2e gotchas list: "A spec that seeds an unreadable file with
  `chmodSync(file, 0)` skips as root, as the cloud runs (`e2e/unread-toast.spec.ts`)."
Scan every added sentence for the banned words and shapes (global CLAUDE.md, Tone of
voice).

**11. Gates and the hand-back.**
- ESLint from the repo root on every touched `.ts` and `.tsx` file (the command `pnpm lint`
  takes, with the files named after `packages`' place): it passes under the frozen
  suppressions. Do not run `pnpm lint:prune`, do not edit `eslint-suppressions.json`, the
  baseline or any gate file, and do not commit with `ratchet:`.
- `pnpm find-similar` has nothing to add: the module is the left-out path's twin and the
  step 2 function is new; run `pnpm find-similar unread notice` once and report a hit that
  does the same.
- Make no commit. Report: the files changed; the results of every command below; the words
  verbatim (every string the function can produce, one per case, with the case named, and
  the reason given for `EACCES` if any); and each place the words live (the hook file's
  function, its test, the copy-audit row) so the briefing session can apply the user's
  edits in one pass.

## Verification

Tests written with the change: N1 to N7 (`unread-notice.test.ts`), U1 and U2
(`unread-files.test.ts`), the `showToast` case (`toast.test.ts`), the words and hook cases
(`useWorkspaceReloadToast.test.ts`), and `e2e/unread-toast.spec.ts`. N1 to N7, U1, U2 and
the toast and hook cases fail before the change (step 3); the e2e fails by construction.

In `packages/desktop`, in order:
1. `pnpm typecheck` clean (about 1 minute).
2. `pnpm test:guarded electron/main/unread-notice.test.ts electron/main/unread-files.test.ts
   src/lib/toast.test.ts src/hooks/useWorkspaceReloadToast.test.ts
   src/components/ToastLayer.test.tsx`: all pass; about 2 minutes, most of it
   `unread-files.test.ts`.
3. `pnpm test:guarded electron/main/live-reload.test.ts electron/main/found-reload.test.ts
   electron/main/open-workspace.test.ts`: the older cases still pass (the three files hold the
   session's reload and open paths the new calls sit in). A few minutes; `found-reload` and
   `live-reload` run the real clock.
4. The e2e spec of step 8 against the scratch build: 1 test passes.
5. `e2e/live-reload.spec.ts`'s left-out case alone, against the same build
   (`-g "layout doesn"`, which matches "a file the layout doesn’t name is left out"):
   passes, since the left-out path shares the toast layer.
6. ESLint on the touched files from the repo root: no new violation.
No full unit suite, no full e2e, no `pnpm efficiency`, no budgets: nothing runs per row or
per write (the notice runs when a failure is found, which is once per file per session),
and no gesture is added.

## Risks and stop conditions

Stop and report if:
- `pnpm typecheck` names a caller of `createWorkspaceSession` or a `WorkspaceSession`
  implementor this plan does not list (a test double that builds the interface by hand).
- An older case in step 5's or Verification 3's files fails.
- U1 shows `hear` called a second time while the file keeps failing (the told set and the
  retry's doubling disagree): do not add a timer; report with the log.
- The e2e harness's divergence checks fail at `ws.close()`, or Playwright gets no
  main-process console line (steps 8).
- A gate would need a number raised.
- The words cannot hold facts (a) to (c) in the room of two lines: report the draft and its
  length, and leave every fact in it.

Risks accepted, known to the user:
- A file that flips between failing and reading (a sync service busy with it) toasts at
  each failure after a read. The 5 s to 60 s retry wait bounds the rate; the hold is 8 s.
- A pass that finds several files in turn replaces the earlier toast in place within its
  8 s, so a name can go unseen. The log keeps every name.
- A window opened after a failure learns of it once, from `takeUnread`; a second window
  opened later hears nothing, as a second window hears nothing of the left-out files.
- The first-failure toast can name a file that a retry reads 5 s later. The user's answer
  asked for a toast at the failure.

## Open questions

1. **The words.** The executor drafts them (step 2) and the user approves or edits them
   before the commit. Nothing else waits on him.
2. **Once per file per session, read as once per failure.** The brief asks for the
   once-flag to clear when a retry reads the file again, so a file that fails, reads, and
   fails again toasts twice in one session. The user's answer says "once per file per
   session". If he means a strict once, the change is one line (`cleared` does nothing)
   and step 3's N3 and U1's second half go. Built as the brief says, since a toast about a
   failure that has since healed would otherwise hide a new one.

## Decision added 2026-12-06 (the briefing session)

The toast is strictly once per file per session, as the user's answer says. A file that reads again and later fails again does not toast a second time. `cleared` does nothing to the told set; drop N3 and the second half of U1, and keep one assertion that a second failure after a read stays silent.
