# A computer that seeded apart joins the workspace's document (backlog #1378, with #1365)

Planned 2026-12-06 by an Opus planner, on `main` at a82285de, from the code, the
issues #1378, #1365, #1368 and the board note #1379 with all their comments, and
three throwaway probes run in the scratchpad (the repo untouched). The user decided
the design on #1378 (2026-12-06): the Mac fixes it; a computer waits on the opening
card when it knows or suspects a shared starting point is coming; the wait runs up to
120 s and can be skipped; a computer that seeded apart joins the base once it finds
one, re-makes its own edits since its seed, and says so on the quiet take line. This
plan turns that into code. #1365 (the wait alone) is folded in and closes with it.

Run: subagent, Executor opus/high (the item's routing line). The session that briefs
the executor marks #1378 and #1365 `in-progress` and posts the `working` note first;
the executor has no board access.

## 1. Goal and non-goals

**Goal.** Two computers that share a workspace always end up holding one document.

- A computer new to the workspace waits on the opening card while the shared
  starting point (the base in `.aleph/document/`) is on its way, then joins it. The
  person can skip the wait, and it ends on its own at 120 s.
- A computer that started its own document anyway (the wait skipped or run out, or
  sync brought the `.org` files before any of `.aleph/`) joins the workspace's
  document as soon as a whole base of it arrives. It keeps every edit made on it
  since it started, re-made as new edits, and takes in every edit the others made.
  The window says so on the quiet line a take already uses.
- The writer's role never passes to a computer whose document is apart, so no
  computer writes the files from an index that lacks the others' edits.
- The probe `devices-seeded-apart.test.ts` turns from `it.fails` to a plain passing
  test.

**Non-goals.**

- The scale measurement of #1368 (a seed and a rejoin at 100k and a million blocks).
  It is unblocked by this item and stays its own item, on the Mac.
- Removing, on the computer that kept its document, the operations it holds pending
  from the document the other computer left. They never apply and they are bounded
  by that computer's log before it re-joined. Filed as a follow-up (section 7).
- iCloud placeholders for packs (`.pack-NN.loro.icloud` under Optimise Mac Storage),
  which leave a base arriving for good. Filed as a follow-up.
- Words for a computer that waits for a base that never comes (section 8, Q1).

## 2. The causes, exactly

1. **A seed reaches no log.** `WorkspaceDocument.open` seeds when the store isn't
   seeded and `folder.latestBase()` is null (`document/document.ts` 254-266). The
   seed writes each bucket through `store.replace` (`translator.ts` `seedBuckets`,
   `store.ts` 221), which writes no outbox row, so no log carries it. Only a base does.
2. **A seed's peer comes from the files.** `seedPeer(filesSignature(db))`
   (`document.ts` 170-180). Two computers that seed the same files make the same
   operations under the same peer, so their merge is clean. A workspace in use changes
   its files between seeds, so a later seed has another peer and other operations.
3. **Every later edit builds on the seed.** Loro holds an update whose dependencies it
   lacks as pending (`importBatch` status `pending`), and `keepTaken` keeps it so for
   good. Each side's edits depend on its own seed, which the other never gets.
4. **A seeded computer never reads a base.** `readPack` runs only from `join`, and
   `join` only from an open of a store that isn't seeded. `take()` reads logs alone.
5. **Since #1346 step 1, a base still arriving reads as none** (`folder.ts`
   `latestBase`, `baseState`), so a computer that opens while sync brings
   `.aleph/document/` seeds apart and takes this path. Probe 2c of
   `save-path-risks.md` likely recorded no files for its computers: both seeds then had
   the same empty signature and the same peer, and the merge only looked clean.
6. **The hand-over writes the files from the wrong index.** The role's `ready` hook
   (`session/role.ts`) ends in `s.document.holds(tenure.heard)` (`document.ts`
   1363-1370), which compares the log bytes heard. `take()` records a log as heard
   (`setHeard`) whatever `importBatch` left pending. So the computer that seeded apart
   reads as ready, takes the role, and `took()` writes the files it held back
   (`takeAhead`) from an index that lacks the other's edits since its seed. Past
   `ROLE_WAIT_MS` it takes the role anyway (`role.ts` 406). Every later hand-over swaps
   which side's edits the files hold. History and the logs keep both.
7. **A newer document's base deletes the older one's.** `finishBase` removes every
   other version in `.aleph/document/` (`folder.ts` 346-354). A computer that seeded
   apart and holds the role writes a base at once (`seedStep` calls `startBase`), and
   its `finishBase` deletes the base the others would need.

## 3. The design, from scratch

**A document's lineage.** Every document descends from one seed. Its lineage is that
seed's peer and the time it was made: `{ seed: string; at: number }`. A seed records
it; a join copies the base's; the base's manifest and each computer's `device.json`
carry it. Two seeds of the same files share a peer, so they share a lineage whatever
their times.

**The older lineage is the workspace's.** Of two lineages, the one seeded first is the
workspace's (equal times: the smaller peer string). A computer whose lineage is newer
than another's in the folder is *apart*. Only an apart computer ever changes lineage.
Its own seed is then exactly the state both documents share (the files it loaded,
which the older computer wrote), so its edits since that seed are its own edits.

**Joining again.** An apart computer that finds a whole base of an older lineage joins
it, as a take:

1. In the jobs process, it builds the joined document (the base, then the others'
   logs) beside its own.
2. For every record, child list and settings row its own document changed since its
   seed, it merges three ways: the seed's value, its own, and the joined one. A key it
   changed takes its value; any other keeps the joined one. A list keeps the joined
   order, less the entries it removed, plus the entries it added, each after the
   entry it followed. A text both changed keeps the joined text in the document and
   hands both texts to the landing, which keeps the later and puts the other beside it
   as a copy, as a take already does (`keepLost`). The merged values are written as new
   operations of this computer, so its log carries them to the others.
3. It compares the result with its old document bucket by bucket and records the names
   that differ, with the index's value of each, in a take's record.
4. The session lands that record in steps, as it lands a large take, with the quiet
   line (`TakeLine`, kind `device`, `from` the base writer's name). A write of yours
   during the landing to a name still to land is merged three ways against the
   index's value at the start, so it keeps your edit and the other computer's.
5. Its own earlier log retires: past days removed, today's rewritten empty and folded,
   so the others read it whole again and find only what comes after.

**Seeing it apart before a base comes.** Another desktop's `device.json` naming an
older lineage marks this computer apart at once. That is the exact form of "a log it
can't apply": every operation in that computer's log builds on a seed this one lacks.
Until a whole base of that lineage arrives it keeps working, its edits held in its
index and its log, and the role never passes to it.

**The role.** `decideRole` reads lineages: an apart computer never takes the role,
with no time limit; a holder that finds itself apart drops it; the writer never yields
to an apart computer, so it keeps the files current with its own edits.

**The base.** A base names its lineage. A computer about to join takes the newest whole
base of the oldest lineage. `finishBase` keeps any whole base of an older lineage, and
removes the rest. The writer's upkeep counts only its own lineage's bases.

**The wait.** Before a computer that has no document seeds one, it waits on the
opening card when a base is arriving (it counts the pack files) or when another
desktop's folder is in `.aleph/devices/` with no base yet. The wait polls once a second,
ends when the base is whole (then the join runs in the jobs process), when the person
skips it, or at 120 s, when the computer seeds its own document and the rejoin above
covers what comes later.

## 4. Decisions already made

1. **Lineage is `{ seed, at }`**, the seed's peer as a decimal string and its time in
   ms. The peer already names what a document's operations build on.
2. **The older lineage wins; the newer re-joins.** Its own seed is the exact common
   state, so "its edits since its seed" are its own and nothing the older one made is
   undone.
3. **Lineage age compares wall clocks.** It is the one time both computers can read.
   A clock behind by more than the time between two seeds would pick the wrong side
   (section 5).
4. **The rejoin acts on a whole base of an older lineage; a `device.json` of an older
   lineage marks the computer apart.** Pending operations can't tell a lineage apart
   from a third computer's log still on its way; the lineage is exact and costs one
   read.
5. **The re-make is a three-way merge per key, list entry and settings row**
   (`document/three-way.ts`). Loro can't replay operations across two histories, and
   the per-key rule is the merge Loro makes for concurrent edits.
6. **A text both computers changed goes through `keepLost`.** It is the rule a take
   already keeps: the later edit stays, the other goes beside it as a copy.
7. **The rejoin is a take.** Its import runs in the jobs process as the `take` job with
   a `rejoin` field, and it lands through `beginTakeApply`, `takeStep` and `TakeLine`.
   The user chose the quiet line; the landing already parks, resumes after a crash and
   reports.
8. **During the landing, a write of yours is merged against the index's value at the
   start (`was`).** No version of the new buckets reads as the index, so the fork a
   take uses (`Beside.before`) can't serve.
9. **The landing names only what differs** between the old and the new document,
   found bucket by bucket in the jobs process. Naming every block, as `intoIndex` does,
   would land a million ids ten at a time.
10. **The old log retires by a folded rewrite.** Readers read a log whose folded flag
    changed again from its start; a log at the same path cut shorter with the flag
    unchanged would be read from a stale offset.
11. **The role rule lives in `decideRole`**, fed the lineages from the device files
    and the base. One pure function every computer runs alike, held by `role.test.ts`.
12. **No timeout lets an apart computer take the role.** Writing the files from its
    index would take the others' edits out of them. The files keep the last writer's
    version meanwhile, and the apart computer's edits wait in its index and log.
13. **`finishBase` keeps whole bases of older lineages; `baseState` picks the oldest
    lineage's newest whole base; `keepBase` counts its own lineage's bases.** A newer
    computer's writer must never delete the base others join.
14. **A manifest without `seed` and `seededAt` reads as not whole.** It is what step 1
    did for `sizes`: one base write, once, and no product code for dev-stage files.
15. **A store with `seed` and no `seededAt` reads its time as 0.** A document made
    before lineages had times predates every seed this build makes. The user's one Mac
    holds such a store.
16. **A store with no `seed` (joined before this build) has no lineage:** it publishes
    none, is never apart and writes no base. None exists on the user's machines: the
    live workspace's `.aleph/devices/` holds one device, checked 2026-12-06.
17. **The wait runs in the session, after the load job and before the seed**
    (`electron/main/base-wait.ts`). The load overlaps the sync, and the skip needs the
    main process.
18. **`joinWaiting` answers true for a whole base only.** A base still arriving can't be
    joined since step 1; the wait owns that case.
19. **The 'devices' case counts desktop folders:** a folder whose `device.json` says
    `phone` is no sign of a base; a folder with no readable `device.json` counts (a log
    can arrive before its device file).
20. **The wait polls every 1 s, up to 120 s,** `ALEPH_BASE_WAIT_MS` overriding the cap
    for tests and e2e. At the cap the card opens on its own, as the skip does.
21. **The card reports phase `base`,** with `done`, `total` and `unit: 'files'` while a
    base is arriving with a manifest, and no count otherwise.
22. **The skip button and its explainer arrive at 5 s** (`OPENING_BAR_MS`), with the
    bar. That was the cloud's timing call to overturn, and the user let it stand.
23. **The skip block arrives as space on the row spring while it fades in over `base`.**
    The card is centred and grows, and motion rule 5 says size springs.
24. **The long sentence (`OPENING_LONG`) is left out in phase `base`.** The explainer
    stands where it would, and the wait ends by 120 s.
25. **The skip is a `<Button>` (D138), `variant="default"`, `size="regular"`.** It is a
    command, and the card's other command (`Try again`) is one.
26. **The words are written in step 6 with the `ux-writing` skill.** The user's word;
    none of the drafts on #1378, #1365 or in `save-path-risks.md` is a starting point.
27. **A computer still seeding finishes its seed before it re-joins.** The seed runs in
    ticks; stopping it halfway to join in the main process would hold the window.
28. **Without a jobs host (tests, a dev run) the rejoin's import runs in the session's
    process,** then lands the same way.
29. **New code goes into new files.** `document/document.ts` (1,651),
    `src/lib/ipc.ts` (1,828) and `document/devices.test.ts` (1,603) stand at their
    size ceilings in `docs/quality/file-size-ceilings.json`, and no gate number may
    rise. Lines added to `document.ts` are paid for by moving `join`'s import of packs
    and logs into `document/join-buckets.ts`.
30. **No step joins the efficiency catalogue.** The skip runs before a workspace is
    open; the catalogue's harness drives an open workspace. The rejoin's cost at scale
    is #1368's to measure; the efficiency ledger gains an entry naming it (step 9).

## 5. Steps

All commands run in `packages/desktop` unless they say otherwise. Before writing any
helper, run `pnpm find-similar <words>` from the repo root (`merge list`, `lineage`,
`retire logs`, `skip wait` found nothing on 2026-12-06). One commit a step, each with
its tests, each ending with the attribution lines. Never `--no-verify`, never a
`ratchet:` commit.

### Step 0. Before any code

1. Read `docs/engine.md` (Devices in step; Launch, reload and the kept index),
   `docs/test-audit.md` (before turning a test), `docs/quality/gates.md`,
   `docs/design-system.md` (Motion, D145), `docs/voice-and-words.md`.
2. Check the live workspace still holds one desktop device:
   `ls ~/Library/Mobile\ Documents/com~apple~CloudDocs/evalspace/.aleph/devices` lists one
   folder (`8c389ab6-…` on 2026-12-06). Two or more: stop (section 7).
3. Baseline, measured 2026-12-06 on a82285de:
   - `pnpm test:guarded electron/main/document/devices-seeded-apart.test.ts electron/main/document/devices-joining.test.ts electron/main/document/folder.test.ts`:
     3 files, 11 tests pass (the probe passes as `it.fails`), 2.5 s.
   - `pnpm test:guarded electron/main/document/role.test.ts electron/main/writer-role.test.ts electron/main/document/devices.test.ts electron/main/document/take-line.test.ts electron/main/document/take-progress.test.ts electron/main/open-offload.test.ts src/lib/opening-words.test.ts`:
     126 of 127 pass in 118 s. **One known red on main:** `devices.test.ts`, "a computer
     new to the workspace (EA13c, §8) > joins a document whose rows still hold a value
     and a hidden mark of a field deleted for good, as a load of the files reads them"
     (`expected [] to deeply equal [ { property_id: null, … } ]`), deterministic, from
     before this item (likely #1366). Leave it; report it.
   - `pnpm typecheck`: clean, 12.6 s. `pnpm check:ratchet --skip-rises` (repo root):
     pass, 2.5 s.

### Step 1. Lineage in the document, the base and the device file

Files:

- New `electron/main/document/lineage.ts`:
  - `export interface Lineage { seed: string; at: number }`.
  - `export function olderLineage(a: Lineage, b: Lineage): boolean`: false when
    `a.seed === b.seed`; else `a.at < b.at || (a.at === b.at && a.seed < b.seed)`.
  - `export function oldestLineage(all: Iterable<Lineage | null>): Lineage | null`.
  - `export function lineageOf(x: { seed?: unknown; seededAt?: unknown } | null): Lineage | null`,
    for a manifest and a device file alike: null unless `seed` is a string; `seededAt`
    a number, or 0 when absent. The module imports nothing from `folder.ts`, which
    imports it, so dependency-cruiser finds no cycle.
- `document/folder.ts`:
  - `BaseManifest` gains `seed: string` and `seededAt: number`.
  - `baseFound`: a version is whole only when, besides the sizes,
    `typeof manifest.seed === 'string' && typeof manifest.seededAt === 'number'`.
  - `baseState()`: read every version; of the whole ones return the newest of the
    oldest lineage (`olderLineage`); else the newest arriving one as today; else none.
  - `latestBase(lineage?: Lineage)`: with a lineage, the newest whole base whose
    `seed` equals it; without, `baseState()`'s whole one, as today.
  - `finishBase(manifest)`: of the other versions, keep each whose manifest reads
    whole and whose lineage is older than `manifest`'s; remove the rest, partials
    included.
  - `DeviceFile` gains `seed?: string` and `seededAt?: number`; `readDevice` reads them
    with type checks, as it reads `seen`.
  - `retireLogs(at: number, zone: string)`: this device's logs from days before the
    day `at` falls on in `zone` are removed (`removeLog`); today's, when there is one,
    is rewritten by `writeFolded(path, [])`. Used in step 4.
- `document/document.ts` (net lines may not rise: first move `join`'s two loops, the
  packs and the logs, into new `document/join-buckets.ts` as
  `importBase(store, folder, base, devices, hear): { based, buckets, records }`, which
  `join` calls):
  - `lineage(): Lineage | null`: `meta('seed')` and `Number(meta('seededAt') ?? 0)`;
    null with no `seed`.
  - `publishLineage()`: `folder.writeDevice({ ...readDevice(id), name, kind,
    seed, seededAt })` when `lineage()` isn't null, errors logged as `open`'s are.
  - `open`'s `writeDevice` call includes the lineage when there is one.
  - `seedStep`, at its end: `setMeta('seededAt', String(this.now()))`, then
    `publishLineage()`.
  - `join`: `setMeta('seed', base.seed)`, `setMeta('seededAt', String(base.seededAt))`,
    then `publishLineage()`.
  - `startBase`: with `lineage()` null, log once
    (`[document] this document has no lineage; it writes no base`) and return.
    `baseStep`'s `finishBase` call passes `seed` and `seededAt`.
  - `keepBase`: `const base = this.folder.latestBase(this.lineage() ?? undefined)`.
- Fixtures that write whole manifests by hand (`folder.test.ts`, any other test that
  calls `finishBase` or writes `manifest.json`) gain `seed` and `seededAt`.

Tests, written first, failing before the change:

- `document/folder.test.ts`: a manifest without `seed` reads as arriving; of two whole
  bases of two lineages, `baseState` returns the older lineage's even when the newer
  lineage's version is newer; `latestBase(lineage)` returns that lineage's newest;
  `finishBase` of a newer lineage keeps an older lineage's whole base and removes its
  own older version and a partial; `readDevice` returns `seed` and `seededAt`;
  `retireLogs` removes a past day's log and leaves today's folded with no records.
- `document/devices-joining.test.ts`: a computer that joins a whole base records the
  base's `seed` and `seededAt` in its store and its `device.json`; a computer that
  seeds records its own seed peer and a `seededAt` from its clock.

Check: `pnpm test:guarded electron/main/document/folder.test.ts electron/main/document/devices-joining.test.ts electron/main/document/document.test.ts electron/main/document/devices-seeded-apart.test.ts`
all pass (the probe still as `it.fails`); `pnpm typecheck` clean; `pnpm check:ratchet
--skip-rises` passes. Commit: `fix(devices): a document names its lineage, in its store,
its base and its device file (backlog #1378)`.

### Step 2. The role never passes to a computer apart

Files:

- `document/role.ts`:
  - `RoleState` gains `lineage?: Lineage | null`.
  - `decideRole(me, mine, others, now, oldest: Lineage | null = null)`. With
    `apart(s) = s.lineage != null && oldest !== null && s.lineage.seed !== oldest.seed`:
    - holding and `apart(mine)`: `{ do: 'drop' }`;
    - holding: yield only to an `o` with `fresh(o) && dueBefore(o, …) && !apart(o)`;
    - not holding and `apart(mine)`: `{ do: 'none' }`;
    - not holding: the `none` rule counts only others with `!apart(o)`.
  - `RoleHooks` gains `lineage(): Lineage | null` and `baseLineage(): Lineage | null`.
  - `WriterRole.read()` sets each other's `lineage` from its file
    (`lineageOf`) and `this.oldest = oldestLineage([hooks.lineage(), …others'
    desktop lineages, hooks.baseLineage()])`; `mine.lineage = hooks.lineage()` at each
    `tick`. `tick` passes `this.oldest`. The `drop` case logs
    `[role] ${name}'s document is apart from the workspace's; it writes no shared file until it has joined it`
    when `apart(mine)` caused it.
  - `flushFile` writes `seed` and `seededAt` from `hooks.lineage()` beside the rest.
- `session/role.ts`: `lineage: () => s.document?.lineage() ?? null`,
  `baseLineage: () => { const b = s.document?.folder.baseState(); return b?.kind === 'whole' ? lineageOf(b.manifest) : null }`.
- `open-job.ts` `NO_ROLE`: `lineage: () => null, baseLineage: () => null`.
- Test hook objects in `document/role.test.ts` gain the two hooks.

Tests, failing first:

- `document/role.test.ts`, `describe('decideRole')`: "a computer whose document is newer
  than another's in the folder never takes the role, past ROLE_WAIT_MS too"; "a writer
  that finds its own document apart drops the role"; "the writer keeps the role from a
  computer used later whose document is apart"; "two computers on one lineage pass the
  role as before" (the old cases stand unchanged).
- `writer-role.test.ts`, new `it('never gives the files to a computer that seeded apart
  (#1378)')`, with `vi.stubEnv('ALEPH_BASE_WAIT_MS', '0')` in the test (the second
  computer must seed at once; the variable is read from step 5 on):
  1. `a = await computer('a')`; `typeOn(a, NOTE, 'Typed on the first')`; wait for the
     file to hold it and for `.aleph/document/<v>/manifest.json`.
  2. `renameSync` `.aleph/document` to `join(root, 'held-base')`.
  3. `b = await computer('b')` (seeds apart: other files, other peer).
  4. `updateBlock(ctxOf(a), OTHER, 'Written on the first after the second came', null)`;
     wait for the file to hold it.
  5. `typeOn(b, NOTE, 'Typed on the second')`. Wait 12 s (two watch polls and two
     role ticks). Expect `b.writesFiles()` false and the file still to hold
     `Written on the first after the second came`.
  Before the fix the second computer takes the role and the file loses that line.

Check: `pnpm test:guarded electron/main/document/role.test.ts electron/main/writer-role.test.ts`
all pass. Commit: `fix(devices): the files never pass to a computer whose document is apart
(backlog #1378)`.

### Step 3. The three-way merges

New `document/doc-read.ts`: `recordIn(doc, id): BlockRecord | null`,
`listIn(doc, parent): DocumentEntry[]`, `rowsIn(doc, table, owner): SettingsRow[]`,
moved out of `DocumentSide.record`, `.list` and `.settings` in `applier.ts`, which now
call them on `this.doc(…)`.

New `document/three-way.ts`, pure, no store, no database:

- `mergeRecord(base, mine, theirs): { value: BlockRecord | null; text?: { mine: string; theirs: string } }`
  - `same(mine, base)` → theirs; `same(theirs, base)` → mine.
  - mine null and base not null → null (a delete of mine).
  - base null → mine (a block of mine).
  - theirs null, mine not null → mine (an edit of mine brings it back).
  - otherwise: `own` key by key over the union of keys: mine's where it differs from
    base's, else theirs' (absent counts as a value); `tags` as sets:
    `(theirs − (base − mine)) ∪ (mine − base)`, sorted; `fields` key by key as `own`.
    A `text` changed on both sides to different values keeps theirs' `text` and
    `updated`, and returns `text: { mine, theirs }`.
- `mergeList(base, mine, theirs): DocumentEntry[]`, entries compared by `b` and `r`:
  - mine same as base → theirs; theirs same as base → mine.
  - otherwise: theirs, less every `b` base holds and mine doesn't; then each entry of
    mine whose `b` base lacks and the result lacks, in mine's order, put after the
    nearest entry before it in mine that the result holds, at the start when there is
    none (mine's entry kept whole, its move stamps with it); then `r` set to mine's for
    each `b` in all three whose `r` mine changed from base.
- `mergeRows(base, mine, theirs): SettingsRow[]`, by `key`: mine's where it differs from
  base's, else theirs', a row absent counting as a value; sorted by key as
  `DocumentSide.settings` sorts.

Tests, new `document/three-way.test.ts`, each rule above by itself, and: both sides
changing other keys of one record keep both; both changing one non-text key keep mine;
both changing the text return both texts; a list where each side added a child keeps
both children, mine after the entry it followed; a list where mine removed a child
theirs reordered drops it; settings rows added on each side keep both.

Check: `pnpm test:guarded electron/main/document/three-way.test.ts electron/main/document/devices.test.ts electron/main/document/document.test.ts`
(three-way all pass; devices 61 of 62, the known red one as in step 0). Commit:
`refactor(devices): three-way merges of a record, a list and a row, and the document read
apart from the store (backlog #1378)`.

### Step 4. The rejoin

Files:

- `document/translator.ts`: export `writeRecord`, `setList`, `writeSettings` (`listOf`
  is exported already). `Beside` gains:
  ```ts
  /** A rejoin landing: the index's value, when the rejoin began, of a name the take has still to write. */
  was?: {
    record(id: string): BlockRecord | null | undefined
    list(parent: string): DocumentEntry[] | undefined
    rows(table: string, owner: string): SettingsRow[] | undefined
  }
  /** A text both sides changed, for the landing's `keepLost`. */
  lost?(id: string, mine: string, theirs: string): void
  ```
  In `translate`, for a name `beside.pending(…)` holds while `beside.was` is set: the
  record written is `mergeRecord(was, indexRecord, bucketRecord).value` (its `text`, when
  set, goes to `beside.lost`), the list target `mergeList(was, indexList, bucketList)`,
  the rows `mergeRows(was, indexRows, bucketRows)`, each into the bucket itself
  (`before` answers null for a rejoin).
- `document/store.ts`: `forget()` (every cached bucket freed with no fold),
  `replaceOutbox(records)`, `allHeard(): Array<[device, day, Heard]>`,
  `replaceHeard(rows)`.
- `document/take-import.ts`: `TakeImportJob` gains `rejoin?: string` (the base's
  version); `runTakeImport` hands a job with `rejoin` to `runRejoinImport`.
  `TakingRecord` gains:
  ```ts
  rejoin?: {
    version: string
    /** The device that wrote the base: the quiet line names it, while reading and while counting. */
    by: string
    was: {
      records: Array<[id: string, record: { own: Record<string, unknown>; tags: string[]; fields: Record<string, unknown> } | null]>
      lists: Array<[parent: string, entries: DocumentEntry[]]>
      settings: Array<[table: string, owner: string, rows: SettingsRow[]]>
    }
    lost: Array<{ id: string; mine: string; mineAt: number; by: string; theirsAt: number }>
  }
  ```
- New `document/rejoin.ts`, `runRejoinImport(job, progress): TakeImported`:
  1. `folder.latestBase()` must be whole with `version === job.rejoin`; the store must
     hold a `seed` and no `TAKING_META`. Otherwise log why and return
     `{ imported: false, records: 0, bytes: 0 }`.
  2. Open the old store (`document.db`) and a fresh `document.rejoin.db` beside it
     (removed first, with its `-wal` and `-shm`). Progress `read`.
     `importBase(next, folder, manifest, folder.others(), hear)`: the base, then every
     other device's logs; this device's own logs are skipped (they hold the old
     lineage); heard rows and the peers map recorded in `next`.
  3. Progress `import`. For each bucket of `old.stored() ∪ next.stored()`, in order:
     `O = old.load(b)`; `T = next.doc(b)`; the seed's frontiers in `O`
     (`[{ peer: seed, counter: O.oplogVersion().get(seed) - 1 }]`, `[]` when the seed
     holds nothing there); `S = O.forkAt(those)`; `nameChanges(O, seedFrontiers,
     O.frontiers(), mine)`. For each name in `mine`: merge (step 3) and write into `T`
     with `writeRecord`, `setList` (moved `() => null`), `writeSettings`; a text both
     changed joins `lost` with `mineAt` and `theirsAt` from each record's `updated` and
     `by` the device behind `T`'s last editor of `text` (`getLastEditor`, the peers map,
     `deviceNameOf`). Commit `T`; when its frontiers moved, `next.keep(b,
     T.export({ mode: 'update', from: before }))`. Then compare `T` with `O`, root by
     root, key by key (`same`): each record, list and settings owner that differs joins
     the record's names, with `O`'s value in `was`; a block in `T`'s list absent from
     `O`'s joins `inserted`. Free `O` and `S`; `next.trim()`.
  4. Progress `write`. One transaction of the old store: `clear(b)` for each bucket
     `next` lacks; `replace(b, snapshot)` (and `keepTaken(b, [pending])` when there is a
     pending part) for each `next` holds; `replaceOutbox(next.takeOutbox())`;
     `replaceHeard(next.allHeard())`; `forgetOwnTextsBefore(Number.MAX_SAFE_INTEGER)`;
     meta `seed`, `seededAt`, `base` (the version), `held` null, `apartLogs` `'1'`, and
     `TAKING_META` the record (`imported: []`, `based: []`, `peers`, `rejoin` with
     `by: manifest.by`).
     `projected` stays: a record the rejoin left equal keeps its hash, and the landing
     projects every one it writes.
  5. Close both, remove `document.rejoin.db` and its side files. Return
     `{ imported: true, records: <names>, bytes: 0 }`.
- `document/document.ts` (net lines still not rising):
  - `rejoinDue(): BaseManifest | null`: null while closed, the index closed, seeding,
    parked, a landing running, a take waiting (`pendingTake()`), or with no lineage;
    else `folder.baseState()`'s whole manifest when its lineage is older than this one's.
  - `beginTakeApply`: for a record with `rejoin`, `store.forget()` in place of `drop()`,
    `waiting` and `textsTaken` emptied, the landing's `was` maps built from the record,
    `t.lost` started from `record.rejoin.lost`.
  - `beside()`: for a rejoin, `{ pending, before: () => null, wrote: () => {}, was, lost }`.
  - `takeProgress()`: for a rejoin, `from` is `deviceNameOf(folder, [record.rejoin.by])`,
    so the line names one computer from its first word to its last.
  - `landing()`, after `TAKING_META` goes: for a rejoin, `retireOwnLogs()`,
    `publishLineage()`, `joined = 'rejoined'` (the field's type gains it), and the log
    line `[document] joined the workspace's document again from base <version>: <n> names written`.
  - `writeLog()`: before it appends, `if (meta('apartLogs') === '1') retireOwnLogs()`.
  - `retireOwnLogs()`: `folder.retireLogs(now, zone)`, then `setMeta('apartLogs', null)`.
- `session/devices.ts`, in `takeFromDevices`, right after the `handingOver` check:
  `const rejoin = s.document.rejoinDue(); if (rejoin !== null) return startRejoin(rejoin)`.
  `startRejoin` does what `startTakeJob` does, with
  `s.takeLine.reading(deviceNameOf(folder, [rejoin.by]))` and the job
  `{ kind: 'take', dir, folder, deviceId, waiting: [], rejoin: rejoin.version }`. With no
  jobs host it parks, runs `runTakeImport` with the same job in this process, and calls
  `applyTake()`. A failed import ends the line `failed`, as a take's does.

Tests, failing first:

- `document/devices-seeded-apart.test.ts`:
  - `seededApart` gives the new computer `clock = { now: a.clock.now + 60_000 }` (its
    seed is later) and `dir` on its `Device`; it copies `.aleph/document` aside
    (`cpSync`) before removing it.
  - New helper `rejoinThroughRecord(c)`: `runTakeImport({ kind: 'take', dir: c.dir,
    folder, deviceId: c.doc.identity.id, waiting: [], rejoin: version })`, expect
    `imported`, then `beginTakeApply()` and `takeStep(1, 0)` until done, then
    `settled(c)`.
  - The `it.fails` case becomes `it("takes the others' writes, and they take its own,
    once the base is back (#1378)")`: after the first `exchange`, put the base back,
    expect `c.doc.rejoinDue()` to name it, `rejoinThroughRecord(c)`, `exchange([a, c])`,
    then the four existing expectations. The file's header comment says it holds the
    fix. Before step 4 this case fails.
  - "is apart while the base is away": the computer's role inputs read apart
    (`decideRole` with both lineages gives it `none` against the first computer), and
    `rejoinDue()` is null.
  - "keeps its own edits since its seed and the first computer's": the first changes
    PERSON's text and adds a child under PROJECT; the new one changes STEP's text and
    adds a child under PROJECT; after the rejoin and an exchange both indexes match,
    both children stand under PROJECT, and `listRowsApart` is empty on both.
  - "keeps both texts when both changed one row": both change PERSON's text, the new one
    a minute later; after the rejoin both hold the new one's text, and one copy of the
    first's text stands beside it (`keepTextCopy`'s note).
  - "keeps a row typed while the rejoin lands": after `beginTakeApply()` and before the
    first `takeStep`, the new computer changes PERSON's text, which the first computer
    changed earlier; after the landing the new computer's text stands and the first's
    is beside it as a copy.
  - "retires its old log": after the landing, the new computer's own logs hold no record
    from before the rejoin, and the first computer's next take reads the re-made edit.
- `writer-role.test.ts`, the step-2 test goes on: rename `held-base` back into place;
  wait up to 30 s for `contentOf(b, OTHER)` to be the first computer's line, for
  `contentOf(a, NOTE)` to be `Typed on the second`, and for `b.writesFiles()`; then the
  file holds both lines.
- `open-offload.test.ts`: "a computer that seeded apart joins again through the take
  job, and the window hears it as a device take": two sessions on the host
  (`hostHere`), the base held away while the second opens with `ALEPH_BASE_WAIT_MS` 0;
  put the base back; expect a `take` job with `rejoin` among `ran`, and the second's
  rows to hold the first's write.

Check: `pnpm test:guarded electron/main/document/devices-seeded-apart.test.ts electron/main/document/three-way.test.ts electron/main/document/store.test.ts electron/main/document/take-line.test.ts electron/main/document/take-progress.test.ts electron/main/document/devices-joining.test.ts electron/main/document/document.test.ts`
all pass; `pnpm test:guarded electron/main/writer-role.test.ts electron/main/open-offload.test.ts`
all pass; `pnpm test:guarded electron/main/document/devices.test.ts` 61 of 62 (the known
red one). Commit: `fix(devices): a computer that seeded apart joins the workspace's
document once its base is whole, its own edits made again (backlog #1378)`.

### Step 5. The wait on the opening card

Files:

- `document/document.ts`: `joinWaiting(dir, folder)` returns
  `baseState().kind === 'whole'` (same line count).
- New `electron/main/base-wait.ts`, holding both the wait's reader and the wait:
  - `baseComing(dir, folder): { kind: 'whole' } | { kind: 'arriving'; here: number; total: number | null } | { kind: 'devices' } | { kind: 'none' }`:
    `none` when `documentSeeded(dir)`; else `whole` or `arriving` from `baseState()`;
    else `devices` when `folder.others()` holds a folder whose `device.json` is no
    phone's (a missing one counts); else `none`. Anything unreadable answers `none`.
  - `startBaseWait({ dir, folder, limitMs, pollMs,
  heard }): { run: RunningJob; skip(): void }`. Every `pollMs` it reads `baseComing`:
  `whole` ends it; `arriving` reports `{ phase: 'base', done: here, total, unit:
  'files' }` (no count while `total` is null); `devices` reports `{ phase: 'base' }`. It
  ends at `limitMs` and on `skip()`, resolving `done` with `{ ok: true }`; `stop()`
  resolves `{ ok: false, error: 'stopped' }`. It logs its start
  (`[startup] <folder>: waiting up to <s> s for the workspace's base (<kind>)`) and how it
  ended (`arrived`, `skipped`, `ran out`, with the ms).
- `workspace-session.ts` `open()`:
  - `OpenRequest` gains `waitedForBase?: boolean`.
  - The job gate reads `jobs !== undefined && (handed === null || request.waitedForBase === true) && (rebuildNeeded(…) || joinWaiting(dir, folder))`,
    and its continuation calls `open(next, { waitedForBase: request.waitedForBase })`.
  - After the job gate, before `settleOwedFirst`, when `request.waitedForBase !== true`:
    `const coming = baseComing(dir, folder)`. `whole`: hand the lock on
    (`heldLock = { folder, release: lock.release }`), call `open(next, { waitedForBase:
    true })`, return (the join then runs in the jobs process). `arriving` or `devices`:
    start the wait as `settleOwedFirst` starts its turns (`opening = { token, run, lock,
    folder }`, status `opening`, progress through `onStatus(statusNow())`); when it ends
    with `ok`, hand the lock on and call `open(next, { waitedForBase: true })`; when it
    ends `stopped` (a switch or a quit, through `close()`), do nothing more: `close()`
    has let the lock go.
  - The limit is `Number(process.env.ALEPH_BASE_WAIT_MS ?? '')` when finite and ≥ 0,
    else 120,000 ms; the poll 1,000 ms.
  - The session gains `skipBaseWait(): void`, which calls the running wait's `skip()`.
- `ipc/index.ts`: `IpcDeps` gains `skipBaseWait: () => void`;
  `handleFromApp('aleph:skip_base_wait', () => deps.skipBaseWait())`; register the
  channel wherever `aleph:get_workspace_status` is registered (`ipc/registry.ts`, its
  arguments test). `main/index.ts`: `skipBaseWait: () => current.skipBaseWait()`.
- `preload/index.ts`: `skipBaseWait: (): Promise<void> => ipcRenderer.invoke('aleph:skip_base_wait')`.
  `src/lib/bridge.d.ts` gains it. New `src/lib/base-wait.ts`: `export function
  skipBaseWait(): Promise<void>` (one line; `src/lib/ipc.ts` stands at its ceiling).
- `packages/shared/src/types/workspace.ts`: `OpeningProgress`'s comment names the
  `base` phase (#1378).

Tests, failing first, in `open-offload.test.ts`, `describe('a computer new to the folder
waits for the base (#1365, #1378)')`, each first opening a computer A that writes its
base and closes, then opening B with its own app data on the host:

- "waits on the opening state while a base arrives, and joins it in the job once whole":
  one pack held away; `ALEPH_BASE_WAIT_MS` 10,000; B's status is `opening` with
  `{ phase: 'base', done: 63, total: 64, unit: 'files' }`; the pack put back; B is
  ready with a `join` phase heard before, and its `device.json` names A's `seed`.
- "skipped, it starts its own document at once": the base held away whole; status
  `opening` with `{ phase: 'base' }`; `skipBaseWait()`; ready within 5 s, B's
  `device.json` names a `seed` other than A's.
- "runs out at its limit": `ALEPH_BASE_WAIT_MS` 1,500; ready after it with no skip.
- "a computer whose document is seeded never waits": B opened again; ready with no
  `base` phase heard.
- "a phone's folder alone is no sign of a base": a folder with a phone's `device.json`
  and no base; no wait.

Check: `pnpm test:guarded electron/main/open-offload.test.ts electron/main/writer-role.test.ts electron/main/document/devices-joining.test.ts electron/main/ipc/registry-arguments.test.ts`
all pass; `pnpm typecheck` clean. If an older test of these files now waits on the base
(its log shows `waiting up to`), set `vi.stubEnv('ALEPH_BASE_WAIT_MS', '0')` in that test
with the comment `// Two computers open at once: the second must not wait on the first's
base.` Commit: `feat(open): a computer new to a workspace waits for its base on the
opening card, up to two minutes (backlog #1365, #1378)`.

### Step 6. The card's words, written with the UX copy skill

Who writes them: the executor, with the `ux-writing` skill
(`~/.claude/skills/ux-writing/SKILL.md` and its `references/`), checked line by line
against `docs/voice-and-words.md`. None of the drafts on #1378, #1365 or in
`save-path-risks.md` is a starting point. Do not show drafts to anyone; write the three
strings, check them, ship them, and list them in the commit body so the session can show
the user.

The three strings and what each must carry:

1. **The waiting line** (a status, phase `base`, under `Opening {name}…`). It says the
   computer is waiting for changes from the person's other devices, and it lets the
   person see that the sync may be slow, stalled or incomplete. The user's own direction
   (2026-12-06): it should sound less like AI, "something more like 'waiting for changes
   from other devices'". It must read well with the count appended by
   `openingLine` (`: 12 of 64 files…`) and alone, and with the seconds appended at 15 s.
2. **The skip button's label.** A command naming what happens when pressed: the
   workspace opens now.
3. **The explainer**, one short sentence beside the button. True facts it can draw on:
   the workspace opens now from this computer's own files; the other devices' changes
   are taken in when they arrive; what was typed here meanwhile stays.

Rules the words keep: the voice guide's words for devices and computers, its mechanics
(British spelling, the status ellipsis, curly apostrophes), and the user's global rules:
no intensifiers and none of the antithesis shapes that file lists.

Files:

- `src/lib/opening-words.ts`: `DOING` gains `['base', <line>]`; export
  `BASE_WAIT_SKIP` (the label) and `BASE_WAIT_HELP` (the explainer).
- `docs/copy-audit.md`, Workspace section: rows 7c (the line), 7d (the button), 7e (the
  explainer), each naming `opening-words` and #1378.
- `src/lib/opening-words.test.ts`: the line for `{ phase: 'base' }` with and without its
  count and with the seconds, and the two constants.

Check: `pnpm test:guarded src/lib/opening-words.test.ts src/lib/status-words.test.ts`
pass. Commit: `copy(open): the opening card's words for a wait on the workspace's base
(backlog #1378)`.

### Step 7. The card's skip button and its explainer

Files:

- `src/components/WorkspaceOpening.tsx`: while `progress?.phase === 'base'`, a block
  under the line and the bar, `<div className={`workspace-opening-skip${shown ? ' is-shown' : ''}`}>`,
  mounted from the phase's first status, `shown` once `clock.ran >= OPENING_BAR_MS`.
  Inside a wrapper, the explainer as `<p className="workspace-setup-sub
  workspace-opening-skip-help">{BASE_WAIT_HELP}</p>` and under it `<Button
  variant="default" size="regular" onClick={…}>{BASE_WAIT_SKIP}</Button>`; the press
  calls `skipBaseWait()` and sets the button `disabled`. `OPENING_LONG` is left out in
  phase `base`. The component's header comment gains the states below.
- `src/styles/outliner.css`, beside `.workspace-opening`:
  `.workspace-opening-skip { display: grid; grid-template-rows: 0fr; transition:
  grid-template-rows var(--motion-travel) var(--ease-spring); }`,
  `.workspace-opening-skip.is-shown { grid-template-rows: 1fr; }`, its child
  `overflow: hidden; opacity: 0; transition: opacity var(--motion-base) var(--ease-out)`,
  and `.is-shown > *` `opacity: 1`. Spacing from tokens (`--space-6` above, as the bar).
  Reduced motion follows from the tokens (`--motion-travel` 0, `--motion-base` quick).
- `src/components/WorkspaceOpening.test.tsx` (fake time): no skip block before 5 s in
  phase `base`; `is-shown` from 5 s; no skip block in other phases; the press calls
  `skipBaseWait` once and disables the button; no `OPENING_LONG` in phase `base` at
  60 s.

**States and motion.**

| State | When | What shows | Motion |
|---|---|---|---|
| Hidden | 0 to 0.3 s | the window's ground | none (as today) |
| Line | from 0.3 s, or when the `base` phase follows the load | `Opening {name}…` and the waiting line | the card fades in over `base` with no rise (rule 4); a later phase change replaces the line in place (rule 2) |
| Count | from 1 s, a base arriving with a manifest | the line with `N of M files` | text in place, tabular digits (rule 2) |
| Bar | from 5 s, with a count | the bar under the line | fades in over `base`, steps at once (as D145) |
| Skip | from 5 s | the explainer and the button | the block's space opens on the row spring, `var(--motion-travel) var(--ease-spring)` (rule 5), the card's title moving with it; its content fades in over `base` (rule 4) |
| Slow | the line still 15 s | the seconds end the line | text in place (rule 2) |
| Pressed | on the press | the button pressed, then disabled | at once (rule 6) |
| Ended | base whole, skip answered, or 120 s | the next phase's line (`join`), or the workspace | the line changes in place; the skip block goes with no exit (rule 4: the next view is the answer); the workspace replaces the card with no exit |
| Reduced motion | the system's setting | as above | the space is whole in its first frame; the fades run at `quick` (rule 7) |

Check: `pnpm test:guarded src/components/WorkspaceOpening.test.tsx src/lib/opening-words.test.ts`
pass. Commit: `feat(open): the opening card offers to open now while it waits for the
workspace's base (backlog #1365, #1378)`.

### Step 8. The end-to-end specs

Build once into the scratchpad (`docs/testing.md`, The user's Aleph; never into
`release/`), then run each spec with `env -u ELECTRON_RUN_AS_NODE
E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph
node_modules/.bin/playwright test e2e/<spec>.ts --workers=1`. Stop test apps by pid.

- New `e2e/opening-base.spec.ts` (header comment in the style of `opening-card.spec.ts`).
  A helper launches app A on a fresh folder with an invented workspace (`* Root`, `**
  Home`, a row), waits for a whole base (`manifest.json` and 64 packs at their sizes),
  and quits it. Each test then launches B with its own user data:
  1. "waits while the base arrives, offers to open now at 5 s, and joins it once whole":
     one pack held away, `ALEPH_BASE_WAIT_MS=20000`. The line reads the step-6 string
     with `63 of 64 files`. Before 5 s no `.workspace-opening-skip.is-shown`; after, the
     block's height sampled each frame grows to its full height without going back over
     about 0.4 s, and its content's opacity goes 0 to 1 over about 0.18 s. The pack put
     back: the card goes, the workspace opens, and B's `device.json` names A's `seed`.
  2. "skipped, it opens at once": A's folder in place, the base held away whole,
     `ALEPH_BASE_WAIT_MS=60000`. At 5 s the button is pressed; the workspace opens within
     5 s; B's `device.json` names its own `seed`.
  3. "opens on its own at its limit": `ALEPH_BASE_WAIT_MS=3000`, the base away; the
     workspace opens after about 3 s with no press.
  4. "reduced motion": `page.emulateMedia({ reducedMotion: 'reduce' })`; the block's
     height is whole in its first frame; the fade ends within about 0.12 s.
  5. Both themes: a screenshot of the Skip state in light and in dark
     (`data-theme`), kept in the test's output.
- New `e2e/seeded-apart-rejoin.spec.ts`: app A by `launchWith` on an invented workspace;
  wait for its base; hold `.aleph/document` away; B by `launchPeer` with
  `ALEPH_BASE_WAIT_MS=0`. A adds a row `Written on the first after the second came`; B
  adds `Written on the second`. After 8 s B shows no row of A's. Put the base back.
  Within 30 s B's take line shows `Took in … from` (the pattern `device-take-line.spec.ts`
  reads), B shows A's row, A shows B's row. A key typed into a row on B while the line
  shows lands. Then a gesture on B: B writes the files, and the day's file holds both
  rows.
- Run `e2e/opening-card.spec.ts` and `e2e/device-take-line.spec.ts` too: two sessions on
  one folder now join the base where they seeded the same files before.

Check: all four spec files pass, `--workers=1` (about 3 min with the build). Commit:
`test(open, devices): the wait for the base and a computer joining again, end to end
(backlog #1365, #1378)`.

### Step 9. The docs, then the closing commit

- `docs/engine.md`, Devices in step: replace the sentences from "A base still arriving
  reads as none" to "(known: #1378, `devices-seeded-apart.test.ts`)" with the design of
  section 3 (lineage; the wait; apart; the rejoin as a take; the old log retired; the
  role's rule; which base `baseState` picks and which `finishBase` keeps). The rules
  list gains: "A document names its lineage (`document/lineage.ts`) in its store, its
  base and its `device.json`; a computer whose lineage is newer than another's in the
  folder is apart: it takes no role and writes no base, and joins the older lineage's
  base once whole (`rejoinDue`, `rejoin.ts`), its edits since its seed made again three
  ways (`three-way.ts`). `devices-seeded-apart.test.ts`, `three-way.test.ts`,
  `role.test.ts`, `writer-role.test.ts` hold it." Launch section: one paragraph on the
  wait (`base-wait.ts`, `baseComing`, `ALEPH_BASE_WAIT_MS`).
- `docs/spec.md`, the devices passage (around line 836): two sentences, the wait on the
  opening card with its skip, and a computer that started its own document joining the
  shared one when its base arrives, keeping what was typed on it.
- `docs/design-system.md`, D145: a "Revised <the day it ships> (#1378)" paragraph with the
  Skip state, the table of step 7 in prose, and the specs that hold it. No new token or
  primitive.
- `docs/efficiency-audit.md`: entry E121 (check it is still free) naming the rejoin's
  cost: one pass over every bucket in the jobs process, its landing in proportion to what
  the other computer changed since the seed; the poll's added reads (the device files and
  `baseState`, 0.41 ms measured on the live folder, once a role tick); unmeasured at
  scale, #1368 measures it.
- This plan: a closing section, "Built", with what shipped and the commits.
- The last commit's message ends, before the attribution lines, with
  `Closes macedotavares/aleph-backlog#1378` and `Closes macedotavares/aleph-backlog#1365`.

## 6. Verification

Tests written with the change, as the project writes them (each named in its step):

- the probe's crossing turned to a plain passing test (`devices-seeded-apart.test.ts`),
  with five new cases there;
- `three-way.test.ts`, new;
- `folder.test.ts`, `devices-joining.test.ts`, `role.test.ts` cases;
- `writer-role.test.ts`: the hand-over hazard, failing before step 2, its convergence
  failing before step 4;
- `open-offload.test.ts`: the wait (five cases) and the rejoin through the take job;
- `opening-words.test.ts`, `WorkspaceOpening.test.tsx`;
- `e2e/opening-base.spec.ts` and `e2e/seeded-apart-rejoin.spec.ts`.

Commands for the whole item, the project's way (`docs/testing.md`), in
`packages/desktop`, with the result to expect:

| Command | Expect |
|---|---|
| `pnpm test:guarded electron/main/document/devices-seeded-apart.test.ts electron/main/document/three-way.test.ts electron/main/document/folder.test.ts electron/main/document/devices-joining.test.ts electron/main/document/document.test.ts electron/main/document/store.test.ts electron/main/document/role.test.ts electron/main/document/take-line.test.ts electron/main/document/take-progress.test.ts` | all pass, seconds |
| `pnpm test:guarded electron/main/writer-role.test.ts electron/main/open-offload.test.ts electron/main/ipc/registry-arguments.test.ts` | all pass, about 2 min |
| `pnpm test:guarded electron/main/document/devices.test.ts` | all pass but the one known red case of step 0, about 1.5 min |
| `pnpm test:guarded src/lib/opening-words.test.ts src/lib/status-words.test.ts src/components/WorkspaceOpening.test.tsx` | all pass |
| `pnpm typecheck` | clean, about 13 s |
| `pnpm check:ratchet --skip-rises` (repo root) | pass |
| the four e2e spec files of step 8, against the scratch build | all pass |

The full unit suite runs once a stage, after asking the user: this item is no stage, so
it does not run here. The user's Aleph is rebuilt and relaunched by the session that
briefed the executor, never by the executor.

## 7. Risks and stop conditions

**Risks to the save path.**

- The rejoin replaces every bucket of `document.db`. One transaction holds it; a stop
  before it leaves the old document, a stop after it leaves the record, which the next
  open lands (the take's own crash seam). The old log's retirement waits for the
  transaction and runs again from `writeLog` if a stop cut it off.
- The role now waits without limit for an apart computer. While no base of the older
  lineage arrives, the files keep the older computer's last version. Today's live base
  reads as arriving (its manifest predates `sizes`, measured 0 of 64), so a new computer
  on it today would wait 120 s; once the Mac runs this build its next upkeep writes a
  whole base with its lineage.
- Two sessions on one folder in tests and in the audit harness (`audit/take.spec.ts`,
  `joinPeer`) now join the base where they seeded the same files. A harness that opens
  its peer before the first computer's base is whole waits up to 120 s.
- Clock skew: a computer whose clock runs behind by more than the time between two seeds
  reads as the older lineage, and the other re-joins it with the wrong common state,
  which can undo that computer's edits on keys both changed.
- The computer that kept its document holds the other's old operations pending for good
  (bounded by that log). Follow-up.
- `finishBase` reads every other version's manifest before removing it: a folder with
  many stray versions costs one read each, once a base write.

**Stop and report if:**

- the live `.aleph/devices/` holds more than one folder at step 0 (a document joined
  before lineages may exist, and decision 16 no longer holds);
- the probe's crossing passes before step 4, or the hand-over test passes before step 2
  (the causes above would be wrong);
- any test that passed at step 0 fails after a step, in `devices*.test.ts`,
  `document.test.ts`, `role.test.ts`, `writer-role.test.ts`, `open-offload.test.ts`,
  `take-*.test.ts`, `folder.test.ts` or `store.test.ts`;
- `listRowsApart` is non-empty on either computer after a rejoin in any test;
- a gate's number would rise (a file past its ceiling, a lint suppression, a jscpd
  clone, a dependency-cruiser cycle), or `document.ts` can't stay within 1,651 lines
  after moving `join`'s import out;
- a Loro call the plan relies on behaves otherwise than measured on loro-crdt 1.17.1
  (`forkAt` at the seed's frontiers and at `[]`, `diff` from `[]`, the seed peer's
  counter in `oplogVersion`: all checked in the scratchpad 2026-12-06);
- the copy guide forbids what the user asked the line to carry (a hint that the sync may
  be slow, stalled or incomplete): report the conflict with the rule's text;
- two failed attempts at one fix (the debugging rule): stop and report what was seen.

**Follow-ups to file** (the session files them, labelled as `docs/backlog.md` says):

1. A computer keeps for good the operations it holds pending from a document another
   computer left when it joined again. Built as #1391
   ([seeding-rejoin-follow-ups.md](seeding-rejoin-follow-ups.md), step 2): a log
   names its lineage, and a document takes only its own lineage's logs.
2. A base whose packs iCloud keeps as placeholders reads as arriving for good. Built as
   #1392 ([seeding-rejoin-follow-ups.md](seeding-rejoin-follow-ups.md), steps 3 and 4),
   with the device files and logs kept online only.
3. #1368 (open): its measurement is unblocked; it now also measures the rejoin at 100k
   and a million blocks.

## 8. Open questions

**Q1. What the window says while a computer waits, with no base in sight, to join the
others' document.**

1. *What's being decided.* Whether the window says anything during the rare stretch when
   this computer started its own copy, the base it needs hasn't come, and so it writes no
   files.
2. *What you see today and with each choice.* Today the two computers split for good and
   nothing says so. After this plan the split heals once the base arrives, and the quiet
   line reports it then. Until it arrives, everything you type on that computer is kept
   and shows there; it reaches the files and your other computers later.
3. *A scenario.* You set up a second Mac and skip the wait. iCloud has not downloaded
   the base yet. For ten minutes your notes on the new Mac stay out of the `.org` files.
   The old Mac's files keep its own edits. Then the base lands, the line says
   `Took in … from <your old Mac>`, and both Macs hold everything.
4. *The choices.*
   | | Say nothing until the base arrives | A quiet line while it waits |
   |---|---|---|
   | You | Nothing to read; a gap you may never notice | You know why the new Mac's edits haven't reached the files |
   | Building it | Nothing more | New words (the copy guide and the UX copy skill), a state of the quiet line with no end time, an e2e case |
   | Risk | You may close the new Mac for days, its edits held only there | A line that stays up if the base never comes |
5. *Recommendation.* Say nothing for now. The stretch lasts as long as the sync takes,
   and a base reaches every computer once the first writes one. If the follow-up about
   iCloud placeholders shows bases that never arrive, the line becomes worth its words.
6. *From scratch.* The from-scratch design is the same plan: the line would be a state of
   the existing take line, built on it, with no change to the plan's code.

## Built (2026-12-06)

Shipped on main in nine commits, each with its tests:

| Step | Commit | What |
|---|---|---|
| 1 | `46a5dd30` | A document names its lineage in its store, its base and its device file; `baseState` joins the newest base of the oldest lineage, `finishBase` keeps older lineages' whole bases, the old logs can retire (`retireLogs`) |
| 2 | `2d80ff78` | The role never passes to a computer apart, a holder that finds itself apart drops it, and the writer never yields to one |
| 3 | `8b01e3b4` | The three-way merges of a record, a child list and a settings row (`three-way.ts`), the document read apart from the store (`doc-read.ts`) |
| 4 | `64885adc` | The rejoin: built in the jobs process (`rejoin.ts`), landed as a take, a write during the landing merged against the old value (`Beside.was`), the store on a new peer, the old log retired |
| 5 | `19763243` | The wait for the base on the opening card (`base-wait.ts`), its skip channel, and a whole base joined in the jobs process at once |
| 6 | `d6ea7e79` | The card's words and the quiet line's held state (Q1, answered yes on 2026-12-06), written with the ux-writing skill |
| 7 | `cfd87f58` | The card's skip block, its motion and its tests |
| 8 | `fc2479da` | `e2e/opening-base.spec.ts` and `e2e/seeded-apart-rejoin.spec.ts`, beside `opening-card.spec.ts` and `device-take-line.spec.ts` |
| 9 | this commit | The docs |

Where the build left the plan:

- The rejoin's job is dispatched in `jobs-worker.ts` and the tests' host
  (`job.rejoin` picks `runRejoinImport`): an import of `rejoin.ts` from
  `take-import.ts` would close a cycle.
- `same` moved to `doc-read.ts`; the document's fold of a log moved to
  `fold-log.ts`, to keep `document.ts` within its ceiling.
- After a rejoin the store takes a new peer (`BucketStore.forget`), which the
  plan left out: the others may still hold the old peer's operations, and the
  same peer and counter would collide with them.
- `Beside.lost` takes the row's id, its own text and the other's time.
- The wait leaves out this computer's own device folder, and a limit of 0
  waits not at all; the first job's result rides to the open after the wait
  (`openedBoth`), so a first open keeps its `fresh` and its semantic rebuild.
- The held line (Q1) is a state of `TakeLine` (`holding`, `release`, `held`
  on the device line), told at each poll so a window opened since hears it.
- Two computers that seed the same files make the same seed: a second
  computer is apart only when the files changed after the first one's seed.
  The specs tell a joined document from one seeded apart by `seededAt`.

Seen and left for follow-ups: while a computer seeds, its lineage is null,
so it can take the role for a moment and write a base of its own
(`seeded-apart-rejoin.spec.ts` logs one); the computer that kept its
document holds the other's old operations pending for good; a base whose
packs iCloud keeps as placeholders reads as arriving for good; #1368
measures the rejoin at 100k and a million blocks.
