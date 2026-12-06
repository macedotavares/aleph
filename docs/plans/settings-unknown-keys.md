# A settings file holding only keys Aleph doesn't know (backlog #1367)

Planned 2026-12-06 by an Opus planner, on `main` at cba1115b, from the code,
three throwaway probes in the scratchpad (the repo untouched) and one run of
every test set named below. A follow-up of `docs/plans/save-path-risks.md`
(#1346). The issue has no comments; nothing in it waits on the user.

## Goal and non-goals

Goal: a `.aleph/settings.json` whose JSON is no object, or an object with keys
none of which names a setting, reads as another file's. At an open, at
Rebuild Index, at the session's next settings write and at a window's check,
the index's settings stand and the copy writes them back over the file. A
write with no session open leaves such a file as it was.

Non-goals:
- A file holding at least one setting's key reads section by section, as
  today; keys Aleph doesn't know beside it are left out.
- `{}` reads as every setting at its default, as today.
- No words on screen, no wait, no notice.
- The widths file, the trash file and the Graph's places' files keep their
  rules.
- The open's order (#1346) and `CopyRules` stay as they are.
- The window's check reading no hand edit while the index is unchanged
  (found here, Follow-ups) is a separate item.

## The cause

Aleph reads `settings.json` in two places, and neither tells another file's
JSON from settings.

1. **The copy's reader**, `SETTINGS_COPY.parse` in
   `packages/desktop/electron/main/workspace-files.ts` (line 193):
   `isObject(raw) ? settingsRows(readSettingsJson(raw), now) : null`. Every
   object reads. `readSettingsJson` reads the 11 known sections and drops
   other keys, so `{"colour": "teal"}` gives every setting at its default,
   which is zero rows. The read is `{ kind: 'read', rows: [] }`; its hash
   differs from the record, so `reconciled` (line 296) takes the file's rows
   and `replaceRows` deletes every row of `workspace_settings`. This runs at
   the kept open (`reconcileKept`, `open-workspace.ts` line 501), at a rebuild
   (`seedCopies`, line 549) and at the session's settings writes (`writeCopy`
   through `parsed`, `workspace-files.ts` line 438). `settleCopies` then writes
   `{}` over the file, and `homeTimeZone(folder, zone)` (`workspace-session.ts`
   line 583) records the zone. The settings rows are in the document between
   devices (`document/triggers.ts` line 137), so the deletes reach every
   device, and History holds no settings: they are lost for good. The widths
   file has `unlessForeign` (line 136), V2's rule ("a file whose entries all
   fail to read is another file's, and unreadable",
   `docs/plans/v2-self-contained-workspace.md`); the settings copy never got it.
2. **The reader with no session**, `readSettingsFile` in
   `packages/desktop/electron/main/workspace-settings.ts` (line 83):
   `readSettingsJson(JSON.parse(...))` reads any JSON value. A list, a string,
   a number or an object of unknown keys reads as `kind: 'read'` with the
   defaults, and `updateWorkspaceSettings` with no session writes over it
   (#1346's guard covers only text that fails to parse). Its callers with no
   session: `scripts/backlog.ts` line 124 (`homeTimeZone(folder)`, every `pnpm
   backlog`), `workspace.ts` line 205, and the IPC handlers with no workspace
   open.

Probe 1, today's code, a folder holding only the file:

| The file's text | The copy's read | The read with no session | A write with no session |
|---|---|---|---|
| `{"colour": "teal", "zoom": 2}` | read, 0 rows | the defaults | written over |
| the widths file's text | read, 0 rows | the defaults | written over |
| `["a list"]` | unreadable | the defaults | written over |
| `{}` | read, 0 rows | the defaults | written (right) |
| `{"name": 3}` | read, 0 rows | the defaults | written (right) |
| `{"spellcheck": true, "colour": "teal"}` | read, 1 row | spellcheck on | written, spellcheck kept (right) |

Probe 2, a session's copies: the index holds a name and an emoji, written to
the file; the file is replaced with `{"colour": "teal"}`; spellcheck is turned
on in the index; the next flush leaves the index with no name and spellcheck
off, and the file `{}`. The change just made is lost with the rest.

## Decisions

1. **One shape rule for the settings file, in `workspace-settings.ts`, which
   both readers call.** A file is the settings file when its JSON is an
   object with no keys, or with at least one key naming a setting. Reason:
   V2's rule for every copy, applied to the one it missed; one function keeps
   the two readers from drifting again (today they already differ on
   `["a list"]`).
2. **A key names a setting by its name alone, whatever its value.** The keys
   are `Object.keys(DEFAULT_WORKSPACE_SETTINGS)`. Reason: the file's own rule
   reads a section it doesn't understand as its default, so `{"name": 3}` or a
   hand-typed `{"spellcheck": false}` is the user's edit and still reaches the
   index; a section added later joins the list with no second list to keep.
3. **Another file's settings file is `unreadable`, with the error `it holds
   another file’s shape`**, the words `parsed` already uses. Reason: every
   caller handles `unreadable` already (the index stands, the record is
   forgotten, the next write replaces the file), so the save path gains no
   branch.
4. **`{}` stays the defaults.** Reason: Aleph writes it for settings at their
   defaults, and a file emptied by hand is a reset the user made.
5. **`readSettingsJson` keeps its leniency and its export.** Reason: it also
   reads a change merged over the settings and the index's rows, where its
   leniency is right, and `long-write.test.ts` imports it.
6. **No conversion script.** Reason: no file Aleph wrote holds only unknown
   keys: `settingsFileText` writes only the 11 keys, and the git history of
   `DEFAULT_WORKSPACE_SETTINGS` adds keys and removes none.
7. **No string a person reads.** The two logs are console lines.
8. **Tests:** five new unit cases and one edited, each failing before the fix,
   and one e2e case (`docs/testing.md`, rule 1: behaviour the user sees).
   `open-workspace.test.ts` holds 917 lines; its one case keeps it under the
   1,000 of `max-lines`. No walk test joins: no write path or gesture is
   added.
9. **One commit for the whole item.** Reason: the tests, the fix and the
   docs describe one rule.

## Steps

All commands in `packages/desktop` unless named otherwise. Before editing,
`git status --short` and note every file already changed: another session's
files stay out of every commit (stage by path). Read the session board first,
as the session that briefed you says.

### Step 1. The tests, failing first

**1a. `electron/main/workspace-files.test.ts`.**
- Imports: add `readCopies` to the `./workspace-files.js` import; add
  `settingsFromIndex, writeSettingsToIndex` to the `./workspace-settings.js`
  import; add `import { DEFAULT_WORKSPACE_SETTINGS } from '@aleph/shared'`.
- In `describe('the copies’ files')`, after the case "reads a missing file
  as missing, and a half-written or foreign one as unreadable", add:

```ts
  it('reads a settings file whose keys name no setting as another file’s (backlog #1367)', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const settingsOf = (text: string) => {
      put('settings.json', text)
      return readCopies(root, 5).settings
    }
    expect(settingsOf('{"colour": "teal", "zoom": 2}\n').kind).toBe('unreadable')
    // The widths file's text, where the settings go.
    expect(settingsOf(`{"${A}": {"assets/a.png": 300}}\n`).kind).toBe('unreadable')
    expect(settingsOf('{}\n')).toMatchObject({ kind: 'read', rows: [] })
    // A setting's key whose value doesn't read is an edit by hand: that setting at its default.
    expect(settingsOf('{"name": 3}\n')).toMatchObject({ kind: 'read', rows: [] })
    // A key Aleph doesn't know beside a setting's is left out, and the setting read.
    expect(settingsOf('{"colour": "teal", "spellcheck": true}\n')).toMatchObject({ kind: 'read', rows: [{ key: '["spellcheck"]', value: 'true' }] })
    expect(errors.mock.calls.filter(([line]) => String(line).includes('.aleph/settings.json could not be read'))).toHaveLength(2)
  })
```

- In `describe('the session’s copies')`, after "replaces an unreadable file
  at its next write", add:

```ts
  it('a settings change after the file was filled with keys that name no setting keeps every setting, and writes them back (backlog #1367)', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const db = index()
    const copies = new WorkspaceCopies(db, root)
    copies.install()
    writeSettingsToIndex(db, { ...DEFAULT_WORKSPACE_SETTINGS, name: 'A made-up garden', emoji: '🌵' }, 0)
    copies.flushLayout(100)
    put('settings.json', '{"colour": "teal"}\n')
    writeSettingsToIndex(db, { ...settingsFromIndex(db), spellcheck: true }, 200)
    copies.flushLayout(300)
    expect(settingsFromIndex(db)).toMatchObject({ name: 'A made-up garden', emoji: '🌵', spellcheck: true })
    expect(json('settings.json')).toEqual({ name: 'A made-up garden', emoji: '🌵', spellcheck: true })
    expect(errors).toHaveBeenCalledWith(expect.stringContaining('settings.json could not be read; the index’s copy replaces it'), expect.any(Error))
    copies.close()
  })
```

- In `describe('in a session')`, the relaunch loop gains a third case.
  Replace `for (const how of ['broken', 'deleted'] as const) {` with
  `for (const how of ['broken', 'deleted', 'holding only keys Aleph doesn’t know'] as const) {`,
  and replace the two lines

```ts
      if (how === 'broken') writeFileSync(file, '{"name": "A made-up gar')
      else rmSync(file)
```

  with

```ts
      if (how === 'broken') writeFileSync(file, '{"name": "A made-up gar')
      else if (how === 'deleted') rmSync(file)
      // Backlog #1367: another app's file, or a sync's, in its place.
      else writeFileSync(file, '{"colour": "teal"}\n')
```

  Extend the comment above the loop with one line: `// A file whose keys name
  no setting read as every setting at its default, which the reconcile took
  too (backlog #1367).`

**1b. `electron/main/workspace-settings.test.ts`.**
- Imports: add `fileZone` and `homeTimeZone` to the `./workspace-settings.js`
  import (keep it sorted as it is).
- Replace the whole case "reads a broken or foreign file as the defaults, and
  says so for a broken one" (lines 81 to 96) with:

```ts
  it('reads a broken or foreign file as the defaults, and says so', () =>
    withFolder((dir) => {
      mkdirSync(join(dir, SETTINGS_DIR))
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
      try {
        writeFileSync(settingsPath(dir), '{"name": "Not', 'utf8')
        expect(readWorkspaceSettings(dir)).toEqual(DEFAULT_WORKSPACE_SETTINGS)
        expect(errors).toHaveBeenLastCalledWith(expect.stringContaining('could not be read; the defaults serve'), expect.any(SyntaxError))
        writeFileSync(settingsPath(dir), '["a list"]', 'utf8')
        expect(readWorkspaceSettings(dir)).toEqual(DEFAULT_WORKSPACE_SETTINGS)
        expect(errors).toHaveBeenLastCalledWith(
          expect.stringContaining('could not be read; the defaults serve'),
          expect.objectContaining({ message: 'it holds another file’s shape' }),
        )
      } finally {
        errors.mockRestore()
      }
      writeFileSync(settingsPath(dir), '{"name": 3, "emoji": "📚"}', 'utf8')
      expect(readWorkspaceSettings(dir)).toEqual({ ...DEFAULT_WORKSPACE_SETTINGS, emoji: '📚' })
    }))
```

- After the case "a write with no session open leaves a file that doesn’t
  read as it was", add:

```ts
  it('a write with no session open leaves another file’s settings file as it was (backlog #1367)', () => {
    withFolder((dir) => {
      mkdirSync(join(dir, SETTINGS_DIR))
      const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
      try {
        for (const other of ['{"colour": "teal", "zoom": 2}\n', '["a list"]\n', '"a line of text"\n']) {
          writeFileSync(settingsPath(dir), other, 'utf8')
          expect(fileZone(dir)).toBeNull()
          expect(readWorkspaceSettings(dir)).toEqual(DEFAULT_WORKSPACE_SETTINGS)
          expect(writeWorkspaceSettings(dir, { spellcheck: true })).toEqual({ ...DEFAULT_WORKSPACE_SETTINGS, spellcheck: true })
          expect(homeTimeZone(dir, 'Asia/Tokyo')).toBe('Asia/Tokyo')
          expect(readFileSync(settingsPath(dir), 'utf8')).toBe(other)
        }
        expect(errors).toHaveBeenCalledWith(expect.stringContaining('could not be read; nothing is written over it'))
      } finally {
        errors.mockRestore()
      }
      expect(readdirSync(join(dir, SETTINGS_DIR))).toEqual(['settings.json'])
    })
  })
```

**1c. `electron/main/open-workspace.test.ts`.**
- Imports: add `DEFAULT_WORKSPACE_SETTINGS` to the `import { hostTimeZone }
  from '@aleph/shared'` line (`import { DEFAULT_WORKSPACE_SETTINGS,
  hostTimeZone } from '@aleph/shared'`); add a line `import {
  settingsFromIndex, writeSettingsToIndex } from './workspace-settings.js'`
  after the `./workspace-files.js` import.
- In `describe('the folder’s copies at an open (V2), and the trash file
  (EA4)')`, before "writes nothing into the folder for copies with nothing in
  them", add:

```ts
  it('a settings file whose keys name no setting: Rebuild Index keeps the index’s settings, and the next write puts them back (backlog #1367)', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      withDirs((dir, org) => {
        const first = open(dir, org, options()).db
        writeSettingsToIndex(first, { ...DEFAULT_WORKSPACE_SETTINGS, name: 'A made-up garden', emoji: '🌵' }, 0)
        save(first, org)
        first.close()
        putCopy(org, 'settings.json', { colour: 'teal' })
        const rebuilt = open(dir, org, options({ rebuild: true })).db
        expect(settingsFromIndex(rebuilt)).toMatchObject({ name: 'A made-up garden', emoji: '🌵' })
        expect(errors.mock.calls.some(call => String(call[0]).includes('.aleph/settings.json could not be read'))).toBe(true)
        save(rebuilt, org)
        expect(copyOf(org, 'settings.json')).toEqual({ name: 'A made-up garden', emoji: '🌵' })
        rebuilt.close()
      })
    } finally {
      errors.mockRestore()
    }
  })
```

**1d. `e2e/workspace-settings.spec.ts`.** After the first test (the one
ending at line 89), add:

```ts
test('a settings file another app filled with keys Aleph doesn’t know leaves the name and emoji at a relaunch, and gets them back', async () => {
  const ws = await launchWith(ONE_PROPERTY_ONE_TAG)
  let { page } = ws
  const file = join(ws.dir, '.aleph', 'settings.json')
  try {
    await openWorkspacePage(page)
    await page.getByLabel('Workspace name').fill('Notas de casa')
    await page.getByLabel('Workspace name').press('Enter')
    await pickEmoji(page, 'raposa', '🦊')
    await expect.poll(() => JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ name: 'Notas de casa', emoji: '🦊' })
    // Backlog #1367: a file holding none of the settings' keys, as another app or a sync's conflict leaves one.
    writeFileSync(file, '{"colour": "teal"}\n', 'utf8')
    page = await ws.relaunch()
    await expect(trigger(page).locator('.sidebar-workspace-trigger-name')).toHaveText('Notas de casa')
    await expect(trigger(page).locator('.sidebar-workspace-trigger-emoji')).toHaveText('🦊')
    // The window's first read of the settings writes the index's copy back.
    await expect.poll(() => JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ name: 'Notas de casa', emoji: '🦊' })
  } finally {
    await ws.close()
  }
})
```

**Check for step 1** (source unchanged):
- `pnpm test:guarded electron/main/workspace-files.test.ts
  electron/main/workspace-settings.test.ts electron/main/open-workspace.test.ts`:
  6 fail and 62 pass (63 passed before step 1, in 5.4 s). The 6: the copies'
  read case, the session's change case, the relaunch "holding only keys Aleph
  doesn’t know", the edited "reads a broken or foreign file as the defaults,
  and says so", the no-session case, and the Rebuild Index case. If any of
  the six passes, stop (Risks).
- The scratch build and the spec (commands in Verification, step 4): the new
  e2e test fails at its name after the relaunch; the other 4 pass.

### Step 2. The fix

**2a. `electron/main/workspace-settings.ts`.**
- After `readSettingsJson` (ends line 78), add:

```ts
/** The keys a settings file holds its settings under. */
const SETTING_KEYS: ReadonlySet<string> = new Set(Object.keys(DEFAULT_WORKSPACE_SETTINGS))

/**
 * The settings a settings file's JSON holds, or null where the file is another
 * file's (V2's rule for the copies, backlog #1367): JSON that is no object, or
 * an object with keys none of which names a setting. `{}` holds the defaults,
 * and a setting's key whose value doesn't read is that setting at its default.
 */
export function readSettingsFileJson(raw: unknown): WorkspaceSettings | null {
  if (!isRecord(raw)) return null
  const keys = Object.keys(raw)
  return keys.length > 0 && !keys.some(key => SETTING_KEYS.has(key)) ? null : readSettingsJson(raw)
}
```

- Replace `readSettingsFile` (lines 83 to 90) with:

```ts
function readSettingsFile(dir: string): SettingsFile {
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(settingsPath(dir), 'utf8'))
  } catch (err) {
    // why: only a missing file is gone; any other failure is told apart, so no write replaces what it couldn't read.
    return (err as NodeJS.ErrnoException).code === 'ENOENT' ? { kind: 'missing' } : { kind: 'unreadable', err }
  }
  const settings = readSettingsFileJson(raw)
  // Another file's, which no write replaces either.
  return settings === null ? { kind: 'unreadable', err: new Error('it holds another file’s shape') } : { kind: 'read', settings }
}
```

- Update the comment on `SettingsFile` (line 80) to: `/** What the folder's
  file holds now: its settings, no file, or a file that doesn't read (half a
  sync, a disk's fault) or is another file's. */`
- In the header, replace lines 9 to 13

```
// Each section is read on its own: one that isn't understood reads as its
// default and leaves the others, and a missing, half-written or foreign file
// reads as the defaults. A write with no session open never replaces a file
// it could not read: only a missing file counts as gone (backlog #1346). A
// section at its default isn't written. The file is
```

  with

```
// Each section is read on its own: one that isn't understood reads as its
// default and leaves the others, and a missing, half-written or foreign file
// reads as the defaults. A foreign file is JSON that is no object, or an
// object with keys none of which names a setting (`readSettingsFileJson`,
// backlog #1367); `{}` is the defaults. A write with no session open never
// replaces a file it could not read or found foreign: only a missing file
// counts as gone (backlog #1346). A section at its default isn't written.
// The file is
```

  and join the next line (`// stable sorted text, written to a temporary
  file renamed over the old one,`) onto `// The file is` as Prettier's width
  allows, or leave the two lines as they stand; both read the same.

**2b. `electron/main/workspace-files.ts`.**
- In the import from `./workspace-settings.js` (lines 49 to 56), replace
  `readSettingsJson,` with `readSettingsFileJson,`.
- Replace `SETTINGS_COPY`'s `parse` (line 193) with:

```ts
  parse(raw, now) {
    const settings = readSettingsFileJson(raw)
    return settings === null ? null : settingsRows(settings, now)
  },
```

- In the header, after line 32 (`// them readable is another file's, and
  unreadable.`), add:

```
// The settings file's entries are its keys: one with keys and none of them
// naming a setting is another file's (`readSettingsFileJson`, backlog #1367).
```

**Check for step 2:** `pnpm typecheck`: clean (13 s today). The three files
of step 1: 68 pass.

### Step 3. The engine's description

`docs/engine.md`, section "Copies in `.aleph/`". First run `git diff --stat
docs/engine.md`. Today it holds another session's uncommitted edit of the
Graph's section (lines 839 on); if it still does, follow the staging recipe
in step 5.

- After the paragraph ending "only a missing file counts as gone, as for the
  org files (#1345)." (line 116), add a blank line and this paragraph:

```
A settings file whose JSON is no object, or an object with keys none of which
names a setting, is another file's (backlog #1367, `readSettingsFileJson` in
`workspace-settings.ts`), as a widths file whose entries all fail to read is
(V2): it reads as unreadable. Before, it read as every setting at its default,
and the open, Rebuild Index and the session's next settings write each
replaced the index's rows with it, and the document carried the loss to every
device.
`{}` is still the defaults, and a setting's key whose value doesn't read is
that setting at its default.
```

- Replace the rule bullet "**The settings at an open**" (lines 131 to 135)
  with:

```
- **The settings at an open** (`workspace-files.test.ts`'s relaunch cases and
  its settings file of keys Aleph doesn't know, `workspace-settings.test.ts`,
  `open-workspace.test.ts`'s `keptIndexZone` and its Rebuild Index case,
  `e2e/workspace-settings.spec.ts`'s relaunch with such a file): the open
  reads its zone without a write. A settings file that is unreadable, missing
  or another file's leaves the index's settings, at an open, at Rebuild Index
  and at the session's next write, and the copy writes them back. A write
  with no session open leaves a file it could not read, or another file's, as
  it was.
```

Check: `grep -n "1367" docs/engine.md` (from the repo root) prints the new
paragraph's line.

### Step 4. Verification

Run every command in Verification, in order, with the results it names.

### Step 5. The commit

- Stage by path: `packages/desktop/electron/main/workspace-settings.ts`,
  `packages/desktop/electron/main/workspace-files.ts`, the three unit test
  files, `packages/desktop/e2e/workspace-settings.spec.ts`,
  `docs/plans/settings-unknown-keys.md`, and `docs/engine.md`.
- `docs/engine.md` when another session's edit is still in it: stage only
  your two edits. From the repo root, with `$SCRATCH` your scratchpad:
  `git show HEAD:docs/engine.md > $SCRATCH/engine-head.md`, copy it to
  `$SCRATCH/engine-mine.md`, make the two edits of step 3 in
  `engine-mine.md`, then
  `diff -u --label a/docs/engine.md --label b/docs/engine.md $SCRATCH/engine-head.md $SCRATCH/engine-mine.md > $SCRATCH/engine.patch`,
  `git apply --cached --check $SCRATCH/engine.patch`, and
  `git apply --cached $SCRATCH/engine.patch`. `git diff --cached --stat`
  then shows `docs/engine.md` with about 19 lines added and 5 removed, and
  `git diff --stat docs/engine.md` still shows the other session's lines.
- Message, first line: `fix(settings): a settings file whose keys name no
  setting reads as another file's, and the index's settings stand (backlog
  #1367)`. Body: the cause in two sentences (the copy's reader took any object
  as settings, so a file of unknown keys read as every setting at its default
  and the open, Rebuild Index or the next write deleted the index's settings
  on every device; the reader with no session wrote over such a file), the
  rule (`readSettingsFileJson`, V2's rule for the copies), the tests. Last
  line before the attribution: `Closes macedotavares/aleph-backlog#1367`.
- The commit hook runs; never `--no-verify`, never `ratchet:`. The session
  that briefed you pushes and posts the issue's `Status:` comment.

## Verification

Tests written with the change (step 1), each failing before the fix: five new
unit cases, one edited, one e2e case. In `packages/desktop`, in order; times
measured on this Mac on 2026-12-06 before the change.

1. `pnpm typecheck`: clean (13 s).
2. The settings tests:
   `pnpm test:guarded electron/main/workspace-files.test.ts electron/main/workspace-settings.test.ts electron/main/open-workspace.test.ts`:
   3 files, 68 tests pass (63 before, 5.4 s).
3. Every other test that imports the settings or the copies, and the unread
   files:
   `pnpm test:guarded electron/main/home-zone.test.ts electron/main/long-write.test.ts electron/main/services/library-view.test.ts electron/main/services/sidebar.test.ts electron/main/workspace-index.test.ts electron/main/graph-places.test.ts electron/main/services/asset-widths.test.ts electron/main/statement-scans.test.ts electron/main/workspace-trash.test.ts electron/main/labels-catch-up.test.ts electron/main/org-sync/snapshot.test.ts electron/main/services/graph-data.test.ts electron/main/unread-files.test.ts`:
   13 files and 186 tests pass, as before the change (222 s).
4. The e2e case, against a scratch build (`docs/testing.md`, The user's
   Aleph; never into `release/`):

   ```
   node_modules/.bin/electron-vite build && \
   node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) \
     --config.directories.output=$SCRATCH/release
   env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph \
     node_modules/.bin/playwright test e2e/workspace-settings.spec.ts --workers=1
   ```

   5 tests pass (4 before; the spec took about 16 s, the build about a
   minute). Stop a test's app by its pid if one is left, never by bundle id.
5. The five devices files, the role, take and open sets:
   `pnpm test:guarded electron/main/document/devices.test.ts electron/main/document/devices-cases.test.ts electron/main/document/devices-joining.test.ts electron/main/document/devices-after-a-take.test.ts electron/main/document/devices-seeded-apart.test.ts electron/main/document/role.test.ts electron/main/writer-role.test.ts electron/main/document/take-line.test.ts electron/main/document/take-progress.test.ts electron/main/services/take-away.test.ts electron/main/open-settle.test.ts electron/main/open-heap.test.ts electron/main/open-offload.test.ts`:
   12 files pass and `open-heap.test.ts` skips (it runs only with
   `ALEPH_PERF`); 284 tests pass and 1 skips, as before the change (134 s).
6. Every SCENARIOS walker (the 22 test files that import it):
   `pnpm test:guarded electron/main/change-sets.test.ts electron/main/save-job.test.ts electron/main/document/document.test.ts electron/main/document/devices-cases.test.ts electron/main/document/devices-after-a-take.test.ts electron/main/org-sync/org-writer.test.ts electron/main/org-sync/kept-index.test.ts electron/main/org-sync/saved-files-load.test.ts electron/main/semantic/indexer.test.ts electron/main/services/search-kept.test.ts electron/main/services/file-nodes.test.ts electron/main/services/list-rows.test.ts electron/main/services/list-filter.test.ts electron/main/services/holders-kept.test.ts electron/main/services/unlinked-kept.test.ts electron/main/services/list-kept.test.ts electron/main/services/list-window.test.ts electron/main/services/days-kept.test.ts electron/main/services/row-facts.test.ts electron/main/services/graph-kept.test.ts electron/main/services/semantic-documents.test.ts electron/main/services/kept-counts.test.ts`:
   22 files and 1,390 tests pass, as before the change (244 s). Write the
   file list out; a shell expansion of it was refused by the safety check on
   2026-12-06.
7. From the repo root:
   `node --max-old-space-size=8192 node_modules/eslint/bin/eslint.js packages/desktop/electron/main/workspace-settings.ts packages/desktop/electron/main/workspace-files.ts packages/desktop/electron/main/workspace-settings.test.ts packages/desktop/electron/main/workspace-files.test.ts packages/desktop/electron/main/open-workspace.test.ts packages/desktop/e2e/workspace-settings.spec.ts`:
   no output (clean before the change, 4 s). `pnpm exec prettier --check` on
   the same six files: clean. `pnpm knip`: no rise against the baseline.
   `pnpm check:ratchet --staged --skip-rises` after staging: passes.

No full unit suite, no full e2e, no `pnpm efficiency`, no budgets: no gesture
is added, and the new check is one pass over a file's top-level keys, at most
11 known, at the reads that run today.

## Risks and stop conditions

Risks to the save path, each traced in the code:
- **More files read as `unreadable`.** Every caller handles it already:
  `reconcileKept` and `seedCopies` keep the index's rows; `settleCopies`
  forgets the record and writes nothing; `writeCopy` (the session's writes
  and the window's check) writes the index's copy over the file and logs it;
  `readWorkspaceSettings` with no session serves the defaults and logs;
  `updateWorkspaceSettings` with no session writes nothing; `fileZone` gives
  null, and the open's zone falls to `keptIndexZone`, as it does for these
  files today. The open's order is untouched.
- **A file holding only a section a newer build adds** reads as another
  file's: the index stands, and this build's next write drops that section,
  as any write by this build drops a section it doesn't know today. No build
  writes such a file now.
- **Two computers.** `CopyRules` is unchanged: with another computer writing
  the files, a changed file is held whatever it holds. On the writer, the fix
  keeps the rows, so no delete reaches the document.
- **A file emptied to `{}` by hand** still resets every setting. That is the
  rule, and the user's own edit.
- **Logs.** Such a file logs once at the open and once when the session
  writes it back, which happens at the window's first read of the settings.

Stop and report if:
- Any of the six cases of step 1 passes before step 2, or the e2e case
  passes on the build of step 1: the trace above is wrong somewhere.
- An older test in any Verification command fails after step 2.
- The typecheck names a caller of `readSettingsJson`, `readSettingsFile` or
  `SETTINGS_COPY` this plan doesn't name.
- The commit hook's knip check reports a rise. If the one finding is
  `readSettingsJson` as an unused export, remove its `export`, change
  `long-write.test.ts` (its import on line 42 and its call on line 336) to
  `readSettingsFileJson(JSON.parse(...))!.previews.on`, and commit again; any
  other finding, stop.
- jscpd reports a new clone. If both ends sit in one test file this plan
  touched, move the repeated lines into a helper at the top of that file's
  `describe`, named for what it does, and commit again; a clone in the source
  files, stop.
- Any number a gate holds rises, or `open-workspace.test.ts` would pass
  1,000 lines.
- `git apply --cached --check` refuses the engine's patch.
- The scratch build fails in a file this plan doesn't touch (another
  session's uncommitted work is in the tree): report it, and make no fix
  there.

## Open questions

None. The rule is V2's, already decided for every copy; nothing in it
changes what the user sees beyond keeping his settings.

## Follow-ups for the session to file

1. **The window's check of the settings file reads no edit made by hand
   while the index is unchanged since its last write.** `writeCopy` returns
   before reading the file when the index's text hashes to the record
   (`workspace-files.ts` line 429), so `checkSettings` (line 571), which a
   window's boot and focus call, passes over a hand edit until the index next
   changes or the next open. Probe 2: a hand edit of the name, then a check,
   left the index's name as it was. `docs/engine.md` and the comment on
   `checkSettings` say the focus reads it. With this plan in, such a read is
   safe for a file of unknown keys.
