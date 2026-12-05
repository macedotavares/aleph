# Six risks the save-path pass noticed (backlog #1346)

Checked 2026-12-05 by an Opus planner, from the code and from throwaway
probes (in the scratchpad, the repo untouched), on `main` at e3c55a3a. Five of
the six are confirmed. Risk 2 splits: its writer half is cleared and its join
half found a worse fault (2b).

## Findings, ranked by blast radius times likelihood

| Rank | Risk | Verdict | Likelihood | Worst outcome in the user's data | Save path |
|---|---|---|---|---|---|
| 1 | 2b: a base whose packs have not all arrived | Confirmed by probe | Low to moderate: once per new computer, while sync brings `.aleph/document/` | Rows and anchors (Home) leave the new computer's index, and its first open writes the files without them | Yes (top tier) |
| 2 | 5: settings.json unreadable or missing at a launch | Confirmed by probe | Low | Every workspace setting reset to its default for good (settings are in no History version) | No, but it reorders the open (top tier) |
| 3 | 6: paste resolves against trashed definitions | Confirmed; the load's side is right (EA4) | Low | A pasted value becomes a loose field; the index differs from a load's until a rebuild | No |
| 4 | 3: unreadable device.json makes a new id | Confirmed by reading | Very low | A ghost device in Settings > Devices; its old logs never pruned | No |
| 5 | 4: lock read between create and pid write | Confirmed by probe | Near zero | Two copies of Aleph open one folder | No |
| 6 | 1: `long()` inside an open transaction | Confirmed by probe; no caller reaches it today | None today | A refused write half kept | No |
| - | 2 writer half: `keepBase` deletes the other bases | Cleared | - | - | - |
| - | 2 join half: a new computer seeds its own document | Path confirmed, no harm shown (probe 2c: indexes match after merging) | Low | - | - |

Details that decide the fixes:

- **2b.** `DocumentFolder.readPack` returns `[]` for a missing pack file
  (`folder.ts` ~314), so a manifest that arrived before its 64 packs is joined
  as whole, and `intoIndex` (`document.ts` ~425) removes every block the
  document has no record of. Probe: one pack of 64 missing left 28 of 30
  blocks; two missing lost Home and Properties. `open-job.ts` ~150 writes the
  files from that index at once when no other computer holds the role.
- **5.** `homeTimeZone(folder)` runs at `workspace-session.ts` ~274, before
  `keepSettingsIn` (~475). With no store registered, `readFile` serves the
  defaults and `updateWorkspaceSettings` writes the defaults plus the Mac's
  zone over the file; the open's reconcile then takes the file's rows over the
  index's. Probe: with the file broken or deleted, name and emoji were null
  after a relaunch.
- **6.** `paste-rows.ts` `readLookups` includes trashed definitions;
  `load.ts` `readFieldLookups` leaves them out (EA4).

## Decisions

1. A base counts as whole only when its manifest lists every pack's byte size
   and each pack is present at that size (sync tools land files whole through
   a rename).
2. Old manifests without sizes read as not whole; the writer writes a new base
   at its next upkeep (at most 10 min after a save). One base write, once (the
   rule against product code for dev-stage files).
3. The newest whole base is joined, even when a newer one is still arriving.
4. `readPack` throws for a missing pack, so a join in progress fails the open
   (retryable) and nothing half-joined is kept.
5. The open's zone is read without writing: the file's zone, then the kept
   index's recorded zone, then the Mac's. A folder with no zone gets one
   recorded after the session registers its store.
6. A settings write with no session open never replaces a file it could not
   read (#1345's rule: only a missing file counts as gone). Deleting
   settings.json by hand no longer resets the settings while an index holds
   them.
7. Paste reads field lookups through one shared reader with trashed
   definitions left out, moved into `services/drawer-fields.ts`. A pasted
   `prop@<id>` key whose definition is in the trash becomes a field of its own
   named after that definition (engine.md).
8. The device files are written through a staged file renamed into place.
9. The lock is created already holding the pid: write a staged file, then
   `linkSync` it to the lock path (atomic, fails with EEXIST).
10. `long()` inside an open transaction lets a step's throw propagate
    synchronously, so the transaction rolls back.

Not in this plan, to wait for the user's approval (new words on screen and a
new wait): a new computer that finds a base still arriving waits in the open's
job (up to 120 s, `ALEPH_BASE_WAIT_MS`) and shows a line "Waiting for your
other devices' changes to arrive" on the opening card (`opening-words.ts`,
`copy-audit.md`), with an e2e spec `opening-base.spec.ts`. Until then, a base
that is not whole reads as no base: the computer seeds its own document at
once, as it does today with none (probe 2c shows that merges cleanly).

## Steps, one commit each, each with a test that fails before its fix

All commands in `packages/desktop`. Before any helper, `pnpm find-similar <words>`.

**Step 1, risk 2b (save path), without the wait.** `document/folder.ts`:
`BaseManifest` gains `sizes: number[]`; `writePack` returns the bytes it wrote;
new `baseState()` (list version folders newest first, skipping names ending in
`.partial`; a version is whole when its manifest parses, `sizes` has `packs`
numbers and every `pack-NN.loro` has `statSync().size === sizes[NN]`; return
the newest whole version as `{ kind: 'whole', manifest }`, else `{ kind:
'arriving', here, total }` when any version folder exists, else `{ kind:
'none' }`; keep the existing log for failures other than ENOENT). `latestBase()`
returns the manifest only when whole, else null. `readPack` throws `pack N of
base V is missing` when its file is absent. `document.ts`: `basing` carries
`sizes`, `baseStep` pushes `writePack`'s return, `finishBase` writes them;
`joinWaiting` uses `baseState().kind !== 'none'`. `engine.md`, Devices in
step: one paragraph and a rule ("a base is joined only whole (`baseState`); a
pack the manifest names that is missing is an error"). Tests: new
`document/folder.test.ts` (`baseState`: whole; manifest missing; a pack missing
63 of 64; a pack short; no `sizes`; an older whole base beside a newer arriving
one; no folder gives `none`; `latestBase` null while a pack is missing;
`readPack` throws for a missing pack). `devices.test.ts`, in "a computer new to
the workspace": a base with a pack still to come is not joined, and every row
of the files stays in the new computer's index (hide the pack holding Home's
bucket, `Math.floor(bucketOf(HOME_BLOCK_ID, base.buckets) / PACK_BUCKETS)`,
open `c` as `joining()` does, expect `doc.joined` null and every block id of
`a` present in `c`). Check: `pnpm test:guarded electron/main/document/folder.test.ts
electron/main/document/devices.test.ts electron/main/document/document.test.ts
electron/main/open-offload.test.ts`. Commit: `fix(devices): a computer joins a
base only once every pack has arrived (backlog #1346)`.

**Step 2, risk 5 (changes the open's order).** `workspace-settings.ts`: replace
`readFile` with a private `readSettingsFile(dir)` answering `{ kind: 'read';
settings } | { kind: 'missing' } | { kind: 'unreadable' }`; `readWorkspaceSettings`
with no store serves the defaults for the last two (keep the log);
`updateWorkspaceSettings` with no store, on `unreadable`, logs `[settings] <path>
could not be read; nothing is written over it`, writes nothing, and returns the
change applied over the defaults; add `fileZone(dir): string | null` (the file's
`timeZone` when it reads, never writes); `homeTimeZone(dir, fallback =
hostTimeZone())` records `fallback`; update the header comment.
`open-workspace.ts`: `keptIndexZone(dir): string | null`, opening the index
read-only as `rebuildNeeded` does and running `SELECT zone FROM index_zone WHERE
id = 1`, null when there is no file, the open or read fails, or there is no row;
close in `finally`. `workspace-session.ts` ~274: `const zone = fileZone(folder)
?? keptIndexZone(dir) ?? hostTimeZone()`; right after the `keepSettingsIn(folder,
{...})` block call `homeTimeZone(folder, zone)`. `engine.md`, Copies in
`.aleph/`: one paragraph and a rule line (the open reads its zone without a
write; a settings file that is unreadable or missing leaves the index's
settings, and the copy writes them back). Tests: `workspace-files.test.ts`, in
"in a session": "a relaunch with the settings file broken keeps the settings and
writes them back", and the same with the file deleted (invented name such as "A
made-up garden" and an emoji; both still set after the relaunch and present in
the file after close). `workspace-settings.test.ts`: "a write with no session
open leaves a file that doesn't read as it was". `open-workspace.test.ts`:
`keptIndexZone` returns a recorded zone (`recordIndexZone` with `Asia/Tokyo`) and
null with no index. Check: `pnpm test:guarded electron/main/workspace-files.test.ts
electron/main/workspace-settings.test.ts electron/main/open-workspace.test.ts
electron/main/open-offload.test.ts electron/main/open-settle.test.ts`. Commit: `fix(settings):
a settings file that doesn't read at a launch keeps the workspace's settings
(backlog #1346)`.

**Step 3, risk 6.** Move `readFieldLookups` from `org-sync/load.ts` into
`services/drawer-fields.ts` (same queries and doc comment); `load.ts` and
`org-sync/reload.ts` import it from `../services/drawer-fields.js`.
`paste-rows.ts`: delete `readLookups` (call sites ~355 and ~400 call
`readFieldLookups(db)`); in `writeFields`, before `drawerFieldRow`, `const named =
trashedFieldName(db, key) ?? key` (local helper with `statement()`, returning the
name of the definition for a `prop@<id>` key whose id is in the trash: `SELECT
b.content FROM blocks b JOIN property_definitions d ON d.id = b.id WHERE b.id = ?
AND b.id IN (SELECT block_id FROM trash)`); use `named` in `drawerFieldRow` and
`findProp`; fix the `Run.lookups` comment. Test (fails first), `paste-rows.test.ts`:
"a pasted field reads as a load of the saved files reads it": create "Due" and trash
it, create "Due" again, create "Mood" and trash it; paste `:due: soon` and
`:prop@<mood id>: calm`; the pasted row's `(key, property_id)` pairs equal those a
load of `renderWorkspace(db)` builds in a second index; "Mood" has property id null
and "due" is bound to the live definition. Check: `pnpm test:guarded
electron/main/services/paste-rows.test.ts electron/main/org-sync/kept-index.test.ts
electron/main/org-sync/reload.test.ts`; if depcruise reports a cycle, stop. Commit:
`fix(paste): a paste reads a drawer's keys as a load does; a field in the trash names
none (backlog #1346)`.

**Step 4, risk 3.** `document/device.ts`: write to `${path}.writing`, then
`renameSync` to `path`; if jscpd reports a new clone, export one `writeStaged(path,
text)` from `folder.ts` for `writeDevice` and `deviceIdentity`. Test (fails first),
new `document/device.test.ts`: `vi.mock('../platform.js')` so `computerName` returns a
variable; `vi.mock('node:fs')` so `writeFileSync`, while a `crash` flag is set,
writes half the text to the path and throws; call once with "Desk A" and keep the
id; set "Desk B" and the flag, expect a throw; clear the flag, call again, expect the
same id. Check: `pnpm test:guarded electron/main/document/device.test.ts
electron/main/document/document.test.ts`. Commit: `fix(devices): this computer's device
file is written whole (backlog #1346)`.

**Step 5, risk 4.** `workspace-lock.ts`: `acquireWorkspaceLock(folder, lockDir =
DEFAULT_LOCK_DIR, pid = process.pid)`; each attempt `writeFileSync(staged, `${pid}\n`)`
with `staged = `${file}.${pid}.tmp``, then `linkSync(staged, file)`; success holds the
lock; on EEXIST the existing owner logic runs, compared against `pid`; always
`rmSync(staged, { force: true })` in `finally`; `release` compares against `pid`;
update the header comment. Test (fails first), `workspace-lock.test.ts`: wrap
`writeSync` and `writeFileSync` with `vi.mock('node:fs')` and a hook that does
nothing unless set; on the first write whose data is `${process.pid}\n` the hook calls
`acquireWorkspaceLock(folder, lockDir, process.ppid)` once and keeps the result;
exactly one of the two acquires holds the lock (before the fix both hold it). Check:
`pnpm test:guarded electron/main/workspace-lock.test.ts`. Commit: `fix(lock): a
workspace's lock is made holding its owner (backlog #1346)`.

**Step 6, risk 1.** `services/write-line.ts` ~261: `if (this.running === null &&
db.inTransaction) return Promise.resolve(runSteps(steps.steps))` with a comment that a
step's throw goes to the transaction around it, which rolls back; update the doc
comment at ~255. Test (fails first), `write-line.test.ts`, next to "runs in one go
inside a transaction already open": "a step that throws inside a transaction already
open rolls the transaction back" (the `db.transaction(...)()` call throws and
`underHome(db)` is unchanged). Check: `pnpm test:guarded
electron/main/services/write-line.test.ts electron/main/long-write.test.ts`. Commit:
`fix(writes): a large write inside an open transaction lets its failure roll the
transaction back (backlog #1346)`, whose last line before the attribution is
`Closes macedotavares/aleph-backlog#1346`.

## Verification

Each step's own `pnpm test:guarded` line. `pnpm typecheck` clean (12 s). The commit
hook on each commit, no `ratchet:`, never `--no-verify`. Baselines measured on main
today: the light set (write-line, workspace-lock, workspace-settings,
workspace-files, paste-rows, opening-words, open-workspace) 118 tests, the heavy set
(document, devices, open-offload, kept-index) 218 tests, all passing. No full suite,
no e2e in this plan.

## Stop and report if

An existing test in devices, document, open-offload, kept-index, open-settle or
reload fails after a step; the probe-style relaunch test logs "index rebuilt" on the
second open where the kept index should serve; depcruise reports a cycle after moving
`readFieldLookups`; a gate's number rises; a load test's expected rows change.

## Costs

Step 1 makes every existing base read as not whole until the writer rewrites it, at
most 10 min after a save; a computer joining inside that window seeds its own
document. `baseState` makes 64 `stat` calls per check, at an open of a computer that
has not seeded and at upkeep (at most every 10 min).

## Follow-ups to file

The wait and the opening line for a base still arriving (user's approval for the
words). A load names a `prop@<id>` field whose definition is in the trash by its key
(a property heading's label could serve; touches `@aleph/org`'s `keyOf`). A
settings.json holding only unknown keys reads as all defaults and replaces the index's
settings (`WIDTHS` has an `unlessForeign` check, `SETTINGS_COPY` has none). A new
computer that finds no `.aleph/document/` while other devices' folders are present
seeds its own document (clean at small sizes; untested at a million blocks).
