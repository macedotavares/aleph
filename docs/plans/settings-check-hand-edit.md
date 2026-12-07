# A window's check of the settings file reads an edit made by hand (backlog #1403)

Planned 2026-12-07 by an Opus planner, read-only, on `main` at 1924002c, from the code, one timing on this Mac and one run of every test set named below. A follow-up of #1367 (`docs/plans/settings-unknown-keys.md`, Follow-ups, item 1), whose probe found it. Routing: Opus plans and builds (the issue's line). Nothing here waits on the user.

## Goal and non-goals

Goal: an edit made by hand in `.aleph/settings.json` reaches the index at the window's next check (its boot, its focus), on the computer that writes the files, whatever the index holds. The window shows it. The check takes the file by the same rules an open takes it. A check that finds the file as it last saw it reads nothing and runs no statement.

Non-goals:

- When the check runs stays as it is today: a window's boot, its focus, the open's landing, the recents' list, another device's settings landing. The folder's watch keeps ignoring `.aleph/` except `devices/` (Open questions).
- The session's write (`writeCopy`), the open's reconcile and settle (`reconcileKept`, `seedCopies`, `settleCopies`), the widths file, the trash file and the Graph's places keep their code and rules.
- A computer that doesn't write the files checks nothing, as today.
- No words on screen, no notice, no wait.
- A window that shows the Library while a hand edit changes the Library's view: the index is right, and the page shows it at its next read. A redraw on the spot is not claimed here.

## What the code does today

All paths are under `packages/desktop/`.

1. **Who calls the check.** `readWorkspaceSettings` (`electron/main/workspace-settings.ts:171-178`) calls the store's `check` before it reads. The session's store (`electron/main/workspace-session.ts:575-584`) runs `s.copies.checkSettings()` unless a large write of your own is running (`s.writing`), and ignores its answer. `readWorkspaceSettings` runs at:
   - a window's boot (`electron/main/ipc/index.ts:406-414`, synchronous);
   - its focus (`ipc/index.ts:416-422`, from the renderer's focus listener in `src/lib/workspace-settings.ts:91-95`), which tells every window when the settings differ;
   - the open's landing (`electron/main/index.ts:441-452`);
   - the recents' list (`electron/main/recents.ts:53`);
   - another device's settings landing (`ipc/index.ts:153-155`).
2. **The check.** `WorkspaceCopies.checkSettings` (`electron/main/workspace-files.ts:606-616`) reads the index's settings, calls `writeCopy` for the settings copy, reads them again and compares.
3. **Why it misses a hand edit.** `writeCopy` (`workspace-files.ts:459-501`) is the session's write. Its first test, line 470, `if (hashText(text) === (last?.sha256 ?? EMPTY_HASH)) return true`, returns before reading the file whenever the index's text hashes to the record: the index hasn't moved since this computer last wrote or read the file. That is right for a write: nothing to write. It is wrong for a check: a check asks whether the file moved off the record, and that needs the file. So a hand edit of the name, then a focus, leaves the index's name as it was until the index next changes or the next open. #1367's Probe 2 showed it. The comment at `workspace-session.ts:572-574`, the comment on `checkSettings` and EA13's design (`docs/plans/ea13-devices-in-sync.md`, "An edit made in the file by hand reaches the index when a window takes focus") all say the focus reads it.
4. **What the check also does today, by the same path.** When the index has moved past the record (a write waiting for its second), the check reads the file, takes a changed file's rows (`reconciled`, line 323) and writes the index's text at once, so the check doubles as an early write. #1367's end-to-end case depends on this: after a relaunch over a file holding another file's keys, the open forgets the record (`settleCopies`, lines 417-419), and the window's first read writes the index's copy back (`e2e/workspace-settings.spec.ts:106-107`).
5. **What a hand edit taken today leaves undone.** When the check takes a file's rows, nothing calls `requestOrgSync` (the document's log takes settings rows only once a write asks, `electron/main/session/save.ts:651-674`), and the Library's view row doesn't follow its setting. The open does that (`electron/main/session/services.ts:30`), and so does another device's take (`electron/main/document/applier.ts:333-336`).
6. **The open's rules for the file** (header of `workspace-files.ts`, lines 20-35, and `settleCopies`, 404-436):
   - as recorded: the index stands;
   - changed since this computer last wrote or read it, or never recorded: the file wins;
   - missing: the index stands, and the file is written unless the copy is empty;
   - unreadable or another file's: the index stands, the record is forgotten, and the next write replaces it;
   - kept online only (#1400, #1399): the index stands, the record stays, Aleph asks for the file, and nothing writes over it;
   - named by another computer (EA13c, `heldBy`, lines 114-119): recorded as read, its rows arriving by that computer's log.
7. **The places' check**, the sibling design (`electron/main/graph-places.ts:412-443`): each of the 64 files is stamped by its size and time, and only a file whose stamp moved since the last check is read.

## The from-scratch design, and why

Built today, a check and a write are two operations on one rule set:

- The write asks whether the index moved past the file's record. It needs no read of the file when it didn't, and `writeCopy` keeps that.
- The check asks whether the file moved past what this computer last saw. It needs the file's stamp, and a read when the stamp moved. Once read, it takes the file by the open's rules.

So the check stops going through `writeCopy` and becomes the open's rules for this one file, in a running session:

| The check finds                     | The index                         | The record      | The file                                                                                              |
| ----------------------------------- | --------------------------------- | --------------- | ----------------------------------------------------------------------------------------------------- |
| the stamp as the last check left it | stands                            | stays           | not read: one `stat`                                                                                  |
| read, as recorded                   | stands                            | stays           | left                                                                                                  |
| read, named by another computer     | stands (its rows come by the log) | the file's hash | left                                                                                                  |
| read, changed or never recorded     | takes the file's rows             | the file's hash | left when its text is the index's (named as written); else the index's text is written a second later |
| missing                             | stands                            | forgotten       | written a second later, unless the copy is empty                                                      |
| unreadable, or another file's       | stands                            | forgotten       | replaced a second later, as today (#1367's case)                                                      |
| kept online only                    | stands                            | stays           | left; read at the next check whatever its stamp, since its download keeps its size and time           |

Then, when the check changed the settings, the session sends the change on to the document's log (`requestOrgSync`). The Library's view follows its setting when that section changed, as an open and another device's take both do.

Why this design:

- One rule set for the file wherever it is found: at an open, at a rebuild, at a write and at a check.
- The stamp is the places' check's own pattern, so `.aleph/` has one way to check a copy for an edit by hand.
- Writing a second later goes through the session's existing write (`heardLayout`, then `flushLayout`, then `writeCopy`), which waits behind a large write of your own (`paused`) and names the version for the other computers. The check adds no second writer.

**The cost.** Nothing here grows with the workspace. The target is a million blocks with every gesture at most a quarter second, which is 250 ms. A screen frame is 16 ms.

- Today every check runs 4 statements: the settings table read 3 times, plus the copies' record table, which holds 66 rows (64 for the Graph's places files, 1 each for the widths and the settings). It also renders and hashes the settings text.
- After the change, a check that finds the file unchanged costs one `stat`: 0.9 µs on this Mac. It runs no statement and reads no file.
- When the stamp moved, the check reads the file once: 41 µs to read and hash a 3.9 KB file on this Mac. The live settings file is 1,358 bytes.
- It then reads the record table and the settings table and writes the rows that differ.
- The file grows only with the sites answered in Previews, a key per site, so it stays a few KB.
- After each write of its own, the next check reads the file once and finds it as recorded.

The efficiency catalogue (`audit/gestures.spec.ts`) is not touched. A window's focus is no gesture in it, and no budget is expected to move. A focus landing inside a measured step would count fewer statements, which the next `--set` records as a fall.

## Decisions already made

1. **The check gets its own path, and `writeCopy` keeps its shortcut.** The shortcut is right for a write. Only the check needs the file.
2. **The check uses the open's rules (`heldBy`, the same table), with `leave: false`.** The check runs only on the computer that writes the files, so nothing is left to another computer.
3. **Stamp = `${String(size)}:${String(mtimeMs)}`, or `missing`, from `stampsOf` in `workspace-folder.ts:297-304`, kept in memory on `WorkspaceCopies`.** This reuses the existing stat helper and the places' format, so no new helper is written. It starts empty, so the first check of a session reads the file once.
4. **A read that finds the file kept online only leaves the stamp empty.** A download keeps the file's size and time (#1399), so a kept stamp would never read the file once it is back.
5. **Missing and unreadable both forget the record and arm the session's write a second later.** That is the open's rule ("the next write replaces it"). It also keeps #1367's end-to-end case passing, since today the check's write replaces such a file at once.
6. **The check logs nothing for an unreadable file.** The write a second later logs "could not be read; the index's copy replaces it", and the stamp keeps that to once per change of the file.
7. **A file whose text differs from the index's render, after its rows are taken, is recorded as read and the write is armed.** The write then finds the file at its record and writes the index's text. That is what the open's settle does at once.
8. **`checkSettings` returns the index's settings before the check when it changed them, else `null`.** The session needs the old Library section to decide whether the view follows. Today's boolean is read by nobody.
9. **The Library view and `requestOrgSync` are handled in the session's store closure in `workspace-session.ts`, beside `keepSettingsIn`.** `services/views.ts` is the gates session's, and `workspace-files.ts` should not depend on the services. The closure is where the window's own settings write already calls `requestOrgSync`.
10. **The folder's watch is not touched.** EA13 §9 chose the focus. Taking the file at the watch is a new behaviour (Open questions).
11. **No version raise, no roadmap or spec change.** This is a bug item, and `docs/spec.md` (§ The workspace's own settings, around line 589) says nothing about the focus read. `docs/engine.md` gets the rule (below).
12. **No user-facing string.** No ux-writing pass is needed.

## Steps

Before starting, the executor reads the board's open notes (the session posted #1424 for this item) and runs `git status --short`. If `git status` shows an edit it did not make in any file named below, it stops (Stop conditions). It works on `main` in the main checkout and stages by path.

### Step 1: the tests that fail first (`electron/main/workspace-files.test.ts`)

Add to the imports:

- `getBlockView` from `./services/views.js`;
- `LIBRARY_BLOCK_ID` from `@aleph/shared` (beside `DEFAULT_WORKSPACE_SETTINGS`);
- `settingsFileText` from `./workspace-settings.js`;
- `materialize` and `makeDataless` from `../../test-support/dataless-files.js` (`makeDataless` is already imported);
- `statSync` and `utimesSync` from `node:fs`.

The names in the tests are invented. None comes from the user's notes.

In `describe('the session’s copies')`, after the #1367 case, add a shared set-up function and seven cases. The set-up:

```ts
/** Copies whose settings file holds 'A made-up garden', written and recorded. */
function written(role?: ConstructorParameters<typeof WorkspaceCopies>[2]): { db: Database; copies: WorkspaceCopies } {
  const db = index()
  const copies = new WorkspaceCopies(db, root, role)
  copies.install()
  writeSettingsToIndex(db, { ...DEFAULT_WORKSPACE_SETTINGS, name: 'A made-up garden' }, 0)
  copies.flushLayout(100)
  return { db, copies }
}
const byHand = (name: string) => put('settings.json', settingsFileText({ ...DEFAULT_WORKSPACE_SETTINGS, name }))
```

The cases, each ending with `copies.close()`:

1. **'a check takes a name typed into the settings file by hand while the index is as the file was written (backlog #1403)'.**
   - `byHand('A garden renamed by hand')`, then `const was = copies.checkSettings(200)`.
   - Expect, in this order:
     - `settingsFromIndex(db).name` is `'A garden renamed by hand'`;
     - `was` matches `{ name: 'A made-up garden' }`;
     - the record (`readRecords(db).get('settings.json')?.sha256`) is `hashText(readFileSync(fileOf('settings.json'), 'utf8'))`;
     - a second `copies.checkSettings(300)` is `null`.
   - This case fails on today's code.
2. **'a check whose file kept its size and time reads nothing'.**
   - Set a whole-second time first: `const T = new Date('2026-01-01T00:00:00Z'); utimesSync(fileOf('settings.json'), T, T)`.
   - `copies.checkSettings(150)` is `null`.
   - `byHand('A made-up gardem')` (same length), then `utimesSync(fileOf('settings.json'), T, T)`.
   - Expect `copies.checkSettings(200)` to be `null` and the name still `'A made-up garden'`.
   - This holds the cost rule: no read when the stamp didn't move. It passes on today's code too.
3. **'a check takes a file with keys Aleph doesn’t know beside a setting, and the write a second later leaves the setting alone'.**
   - `put('settings.json', '{"colour": "teal", "name": "A garden renamed by hand"}\n')`, then `copies.checkSettings(200)`.
   - Expect the index's name to be the hand's.
   - Then `copies.flushLayout(300)` and expect `json('settings.json')` to equal `{ name: 'A garden renamed by hand' }`.
4. **'a check leaves the index’s settings when the file is gone or unreadable, and the write a second later puts them back'.**
   - Loop over `['gone', 'unreadable'] as const`, each iteration with fresh copies from `written()`. Spy on `console.error` with an empty implementation.
   - For `gone`: `rmSync(fileOf('settings.json'))`. For `unreadable`: `put('settings.json', '{"name": "A gar')`.
   - `copies.checkSettings(200)` is `null`, and the index's name is `'A made-up garden'`.
   - `copies.flushLayout(300)`, then `json('settings.json')` equals `{ name: 'A made-up garden' }`.
   - The existing `afterEach` closes the databases. Close each iteration's copies before the next.
5. **'a check on a computer that names the file takes nothing, and records it as read (EA13c)'.**
   - `written({ writes: () => true, named: () => true, wrote: vi.fn() })`.
   - `byHand('A garden renamed by hand')`, then `copies.checkSettings(200)` is `null`.
   - The index's name is unchanged, and the record is the new text's hash.
   - Then the same set-up with `writes: () => false`: the check is `null` and the record is unchanged.
6. **'a check reads a settings file again once its bytes are back, whatever its size and time (#1399)'.**
   - Spy on `console.warn`.
   - `copies.checkSettings(150)`.
   - `makeDataless(fileOf('settings.json'), settingsFileText({ ...DEFAULT_WORKSPACE_SETTINGS, name: 'A garden renamed by hand' }))`.
   - `copies.checkSettings(200)` is `null`, the index's name is unchanged, and `downloadReads(fileOf('settings.json'))` is `0`.
   - `materialize(fileOf('settings.json'))`, then `copies.checkSettings(300)` matches `{ name: 'A made-up garden' }`, and the index's name is the hand's.
7. **In `describe('in a session')`: 'a window’s check takes a name and a Library view typed into the settings file by hand (backlog #1403)'.**
   - First `mkdirSync(ws(), { recursive: true }); writeFolderText(ws(), ORG + h(2, 'Library', LIBRARY_BLOCK_ID))`, then `const s = start()`.
   - `writeWorkspaceSettings(ws(), { name: 'A made-up garden' })`, then `await until(() => existsSync(file) && readFileSync(file, 'utf8').includes('A made-up garden'))`, with `file = join(ws(), '.aleph', 'settings.json')`.
   - Expect `getBlockView(dbOf(s), LIBRARY_BLOCK_ID)?.sort` to match `{ by: 'created', desc: true }`.
   - Write `${JSON.stringify({ ...JSON.parse(readFileSync(file, 'utf8')) as object, name: 'A garden renamed by hand', library: { view: { sort: 'text asc' } } }, null, 2)}\n` to `file`.
   - Expect `readWorkspaceSettings(ws()).name` to be `'A garden renamed by hand'`.
   - Expect `getBlockView(dbOf(s), LIBRARY_BLOCK_ID)?.sort` to match `{ by: 'text', desc: false }`.
   - Both checks fail on today's code.

**Check:**

- `pnpm test:guarded electron/main/workspace-files.test.ts` in `packages/desktop`. Cases 1, 3, 6 and 7 fail. Write down each failure's message.
- Case 1's must be the index's name left as `'A made-up garden'`. If any of 1, 3, 6 and 7 passes, stop.
- Cases 2, 4 and 5 may pass or fail on today's code; note which. Case 4's `gone` iteration can fail today, since today's check doesn't arm the write when the record matches.
- Every other case passes. Commit nothing yet.

### Step 2: the check (`electron/main/workspace-files.ts`)

1. Imports:
   - line 51 becomes `import { CLOUD_ONLY_CODE, ONLINE_ONLY_CODE, settingsEqual, type WorkspaceSettings } from '@aleph/shared'`;
   - add `stampsOf` to the import from `./workspace-folder.js` (line 55).
2. In `class WorkspaceCopies`, after `private readonly places: PlacesFiles | null` (line 537), add:
   ```ts
   /** The settings' file's size and time as the last check left it; null until a check, and after one found it kept online only. */
   private settingsSeen: string | null = null
   ```
3. Replace `checkSettings` (lines 606-616) with the two methods below.

   ```ts
   /**
    * The settings' file checked now, as a window boots or takes focus (EA13c,
    * backlog #1403): an edit made in it by hand reaches the index as an open
    * takes it, on the computer that writes the files. The file is read only
    * when its size or time moved since the last check. The index's settings
    * before the check when it changed them; else null.
    */
   checkSettings(now: number = Date.now()): WorkspaceSettings | null {
     if (this.closed || !this.db.open || (this.role !== undefined && !this.role.writes())) return null
     try {
       const path = join(SETTINGS_DIR, SETTINGS_COPY.name)
       const at = stampsOf(this.folder, [path]).get(path)
       const stamp = at === undefined ? 'missing' : `${String(at.size)}:${String(at.mtimeMs)}`
       if (stamp === this.settingsSeen) return null
       const found = readCopy(this.folder, SETTINGS_COPY, now)
       // A file kept online only keeps its size and time once it is back: the next check reads it again (#1399, #1400).
       this.settingsSeen = found.kind === 'away' ? null : stamp
       return this.takeSettings(found, now)
     } catch (err) {
       console.error(`[workspace] .aleph/${SETTINGS_COPY.name} could not be checked:`, err)
       return null
     }
   }

   /** `found` taken by the open's rules, in the session (`checkSettings`): the index's settings before, when they changed. */
   private takeSettings(found: Found<SettingRow>, now: number): WorkspaceSettings | null {
     const name = SETTINGS_COPY.name
     const last = readRecords(this.db).get(name) ?? null
     const role = this.role
     const f = heldBy(name, found, last, role === undefined ? undefined : { named: (n, sha) => role.named(n, sha), leave: false })
     if (f.kind === 'held') {
       // Another computer's write (EA13c): recorded as read, its rows in the index by its log.
       recordFile(this.db, name, f.sha256, now)
       return null
     }
     if (f.kind === 'missing' || f.kind === 'unreadable') {
       // The index stands, and the write a second later puts its copy back, as after an open; an empty copy with no file makes none.
       forgetFile(this.db, name)
       this.heardLayout()
       return null
     }
     if (f.kind !== 'read' || f.sha256 === last?.sha256) return null
     const was = settingsOfRows(SETTINGS_COPY.rows(this.db))
     replaceRows(this.db, SETTINGS_COPY, f.rows)
     recordFile(this.db, name, f.sha256, now)
     const rows = SETTINGS_COPY.rows(this.db)
     // The file's text is the index's: named as written. Else (keys Aleph doesn't know, another layout) the index's text is written a second later.
     if (SETTINGS_COPY.render(rows) === f.text) role?.wrote(name, f.sha256)
     else this.heardLayout()
     return settingsEqual(settingsOfRows(rows), was) ? null : was
   }
   ```

4. In the header comment, after line 35 ("…another file's, and unreadable."), add:
   ```
   // A window's check of the settings file, at its boot and its focus, takes it
   // by these rules while the session runs (`checkSettings`, backlog #1403),
   // reading it only when its size or time moved since the last check.
   ```

**Check:**

- `pnpm test:guarded electron/main/workspace-files.test.ts`: cases 1 to 6 pass, and case 7 still fails on the Library view only. Its name check may pass now.
- `node scripts/quality/hooks/lint-files.mjs packages/desktop/electron/main/workspace-files.ts` from the repo root exits 0.

### Step 3: the session's store (`electron/main/workspace-session.ts`)

1. Imports:
   - add `settingsEqual` to the `@aleph/shared` import (line 29);
   - add `import { applyLibraryView } from './services/views.js'` beside the other `./services/` imports, or after line 38 if there are none.
2. Replace the `check` member of the `keepSettingsIn` store (lines 580-583) with:
   ```ts
   // Checking writes the index: a large write of your own in slices goes first, and the next ask checks (EA15b part 3).
   check: () => {
     if (s.writing) return
     const was = s.copies.checkSettings()
     if (was === null) return
     // An edit made in the file by hand, taken (backlog #1403): the Library's view follows its setting, as at an open (EA12c), and the document's log takes the rows.
     const { library } = settingsFromIndex(s.db)
     if (!settingsEqual(was.library, library)) applyLibraryView(s.db, library, Date.now())
     s.requestOrgSync()
   },
   ```

**Check:**

- `pnpm test:guarded electron/main/workspace-files.test.ts`: every case passes.
- Lint `workspace-session.ts` as in step 2: exit 0, with no new suppressed count. The file has frozen counts for `no-confusing-void-expression` (5) and others. A new violation is fixed in the code. The suppressions file is never edited.

### Step 4: the comment in `electron/main/workspace-settings.ts`

Lines 18-20 end "…a write, a window's boot and its focus read the file again." Make it "…a write reads the file again, and a window's boot and its focus check it (`checkSettings` in `workspace-files.ts`), reading it when it moved." No code changes in this file.

**Check:** lint the file: exit 0.

### Step 5: the end-to-end case (`e2e/workspace-settings.spec.ts`)

After the #1367 case (line 111), add:

```ts
test('a name typed into the settings file by hand shows once the window takes focus (backlog #1403)', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  const { page } = ws
  const file = join(ws.dir, '.aleph', 'settings.json')
  try {
    // The open records the home time zone, and nothing else (docs/plans/home-time-zone.md).
    await expect.poll(() => (existsSync(file) ? Object.keys(JSON.parse(readFileSync(file, 'utf8')) as object) : [])).toEqual(['timeZone'])
    // An edit made in the file by hand, as a text editor saves it.
    const held = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
    writeFileSync(file, `${JSON.stringify({ name: 'A garden renamed by hand', ...held }, null, 2)}\n`, 'utf8')
    await page.evaluate(() => window.dispatchEvent(new FocusEvent('focus')))
    await expect(trigger(page).locator('.sidebar-workspace-trigger-name')).toHaveText('A garden renamed by hand')
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ name: 'A garden renamed by hand' })
  } finally {
    await ws.close()
  }
})
```

The focus is an event dispatched in the page. No real mouse event and no window takes the Mac's focus.

**Check:** step 7 builds and runs it. The fail-first proof is the unit cases. Optionally, the executor runs this case once against a scratch build of `HEAD` from before step 2, using a worktree (`docs/testing.md`, "To tell whether a failure is older than a change"). It should time out waiting for the name.

### Step 6: `docs/engine.md`, § Copies in `.aleph/`

After the paragraph that ends "…reads it as unreadable, and writes nothing." (line 143), add:

> A window's check of the settings file (backlog #1403, `checkSettings` in `workspace-files.ts`), at its boot and at each focus, on the computer that writes the files, takes an edit made in the file by hand by the open's rules. It stamps the file by its size and time, and reads it only when the stamp moved since the last check: a check that finds the file as it left it is one `stat`, and runs no statement. A file changed since this computer last wrote or read it wins, and is recorded as read; where the index's text differs from it, the session's write follows a second later. A file another computer named is recorded as read. A missing or unreadable file leaves the index's settings, loses its record, and the write a second later puts the index's copy back (an empty copy with no file makes none). A file kept online only is read again at every check until it is back, since its download keeps its size and time. A hand edit taken reaches the document's log, and the Library's view follows its setting. Before, the check went through the session's write, which reads the file only once the index has moved past its record, so a hand edit waited for the next change made in Aleph or the next open.

In the rules list, after the bullet "A file in `.aleph/` kept online only", add:

> - **The window's check of the settings file** (`workspace-files.test.ts`'s #1403 cases, `e2e/workspace-settings.spec.ts`'s hand edit at focus): an edit made by hand reaches the index at the next check whatever the index holds, by the open's rules; a check whose file kept its size and time reads nothing. A new copy in `.aleph/` that a window checks follows the same pattern: a stamp, then the open's rules.

**Check:** read the two additions for the tone rules: no "genuinely/honestly/truly/frankly/really/actually", no "rather than/instead of/, not/not … but".

### Step 7: the whole item, then the commit

Run what Verification lists, in that order. Then stage by path:

- `packages/desktop/electron/main/workspace-files.ts`
- `packages/desktop/electron/main/workspace-files.test.ts`
- `packages/desktop/electron/main/workspace-session.ts`
- `packages/desktop/electron/main/workspace-settings.ts`
- `packages/desktop/e2e/workspace-settings.spec.ts`
- `docs/engine.md`
- `docs/plans/settings-check-hand-edit.md` (the session writes this plan file before the executor starts)

Run `pnpm exec prettier --write` on nothing new: no new file is added except this plan. Commit on `main` with:

```
fix(workspace): a window's check of the settings file takes an edit made by hand whatever the index holds, and reads the file only when its size or time moved (backlog #1403)

The check went through the session's write, which returns before reading the file when the index's text hashes to the record, so a hand edit waited for the next change or the next open. It now takes the file by the open's rules: a stamp of its size and time, a read when it moved, the file winning when it changed, the write a second later where the index's text differs, and a file kept online only read again once it is back. A hand edit taken reaches the document's log, and the Library's view follows its setting.

Closes macedotavares/aleph-backlog#1403

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

The executor does not push, post on the board, change labels or relaunch the user's Aleph. The session does those.

## Verification

All commands run in `packages/desktop` unless the line says the repo root. Times are from this planner's runs on main at 1924002c.

1. **The tests written with the change**: step 1's seven cases and step 5's end-to-end case. Before step 2, cases 1, 3, 6 and 7 fail (the bug). After step 3, all pass.
2. **The touched unit files**: `pnpm test:guarded electron/main/workspace-files.test.ts electron/main/workspace-settings.test.ts`. Expect every case to pass. Before the change, these two files and `graph-places.test.ts` held 56 cases, run in 5.7 s; expect about 63 after.
3. **The neighbours the check reaches**: `pnpm test:guarded electron/main/long-write.test.ts electron/main/services/library-view.test.ts electron/main/open-workspace.test.ts electron/main/home-zone.test.ts electron/main/document/devices.test.ts`. Expect 124 passing, about 61 s. `devices.test.ts` failed once under load in #1367's run: a single failure there gets one run again before it counts.
4. **Types**: `pnpm typecheck`. Expect no output and exit 0, about 30 s.
5. **The end-to-end case and its file**: build into your own scratchpad, never into `release/` (`docs/testing.md`, The user's Aleph):
   ```
   node_modules/.bin/electron-vite build && \
   node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) \
     --config.directories.output=$SCRATCH/release
   env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph \
     node_modules/.bin/playwright test e2e/workspace-settings.spec.ts --workers=1
   ```
   The build takes about 1 min, and the spec, now 6 cases, about 1.5 min. Expect 6 passing, the #1367 case among them. Stop any app left running by its pid, never by bundle id.
6. **The commit hook's checks**, from the repo root, after staging by path: `pnpm exec lefthook run pre-commit`. Expect eslint, prettier, typecheck, knip, depcruise, jscpd and ratchet to pass. The commit runs the same checks again, and `--no-verify` is never used.
7. **The full unit suite is not run.** It runs once a stage, after asking the user, and this is an item.
8. **Efficiency**: no catalogue step and no budget is touched. `pnpm efficiency` is not run for this item.

## Risks and stop conditions

The executor stops and reports, changing nothing more, when:

- one of cases 1, 3, 6 or 7 passes before step 2, or fails for a reason other than the missing behaviour (a set-up error, an import);
- the Library fixture in case 7 shows no `created desc` view before the hand edit;
- `git status` shows edits it didn't make in any file it is about to touch, or the board names one of them as held by another session;
- a gate fails in a way only a gate file could fix: a frozen ESLint count, `file-size-ceilings.json`, `.dependency-cruiser-known-violations.json`, `.jscpd-baseline.json`, `docs/quality/*` or `lefthook.yml`. Those files are never edited, and no `ratchet:` commit is made. A new lint violation in code it wrote gets fixed in that code;
- dependency-cruiser flags `workspace-session.ts` importing `./services/views.js` (step 3);
- a test outside the touched set fails twice in a row;
- the e2e build would go into `release/`, or the user's Aleph would have to be quit for it.

Known risks the plan already covers:

- A file edited with the same size and the same time to the nanosecond is read at its next change or at the next open (case 2). Editors move the time on every save.
- #1367's end-to-end case depended on the check writing at once. It now writes a second later, inside the case's `expect.poll` window, so it should pass in step 5.
- Today's check also wrote the index's text whenever the index was ahead of its record. That write now happens on the session's own timer a second after the change, as for every other settings write.

## Open questions

1. **Should a hand edit of the settings file show as soon as it is saved, while Aleph's window sits beside the editor?** Today, and after this item, it shows when you click into Aleph's window, because EA13 chose the window's focus. Edits to the org files show as soon as they are saved, through the folder's watch. Taking the settings file at the watch would show the new name at once. It would also send the settings to every window after each of Aleph's own settings writes, which costs an extra message a write and needs a budget check. **Default:** not in this item. The session files it as an idea only if the user asks for it.

## Follow-ups for the session

- When a hand edit changes the Library's view while a window shows the Library, the page shows the change at its next read. If the user wants it redrawn at once, that is a small item for the change sets: tell the windows when `applyLibraryView` changes the row from the check.
