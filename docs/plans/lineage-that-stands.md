# Plan: the lineage that stands (backlog #1435)
Written 2026-12-07 by an opus planner; executor works from this file.

# Plan for backlog #1435: a first open that quits before its base leaves a later fresh-index open apart for good

No file in the repository was changed. The scratch reproduction ran from `/tmp/aleph-1435-repro.etrp` and has been deleted. `git status` shows the same two entries as at the start (`docs/plans/big-file-save.md` staged, `build/icon.icon/icon.json` modified, neither mine).

Repo root: [aleph](/Users/migueltavares/Documents/claude/aleph). Paths below are relative to it. The files the executor touches:
- [document/lineage.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/document/lineage.ts), [document/role.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/document/role.ts), [document/folder.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/document/folder.ts), [document/document.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/document/document.ts), [document/rejoin.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/document/rejoin.ts)
- [base-wait.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/base-wait.ts), [session/role.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/session/role.ts), [open-job.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/open-job.ts)
- Tests: [role.test.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/document/role.test.ts), [devices-seeded-apart.test.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/document/devices-seeded-apart.test.ts), [trash-view.test.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/services/trash-view.test.ts), [open-offload.test.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/open-offload.test.ts), [writer-role.test.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/writer-role.test.ts), a new `electron/main/base-wait.test.ts`, [e2e/opening-base.spec.ts](/Users/migueltavares/Documents/claude/aleph/packages/desktop/e2e/opening-base.spec.ts)
- Docs: [docs/engine.md](/Users/migueltavares/Documents/claude/aleph/docs/engine.md), and a new `docs/plans/lineage-that-stands.md` (this plan)

**For the calling session:** board note #1436 lists role.ts, lineage.ts and base-wait.ts as held. The executor also touches document.ts, rejoin.ts, folder.ts, session/role.ts, open-job.ts, the five test files, the e2e spec and engine.md. Update the note to name them all before the spawn.

---

## Root cause, with the reproduction I ran

**Reproduction.** A scratch vitest file outside the repo, run under the repo's guard. It used `pnpm test:guarded --config <scratch config>`, with `node_modules` symlinked in and absolute imports. It copies `trash-view.test.ts`'s fresh-index case without the `waitFor` that 8c02a702 added. Session 1 opens, trashes two rows, flushes and closes at once. Then `pruneWorkspaceIndexes`, then session 2 opens. A second case leaves out the edit. Output (the computer's name is left out here):

| | With an edit before the quit | No edit (control) |
|---|---|---|
| Folder after session 1 | one device folder, `seed 10816817503624487077`, `seededAt T1`, no `seen`, no base | the same seed, no base |
| `baseComing` for the fresh open, wait on | `{"kind":"devices"}`, so it waits 120 s | `{"kind":"devices"}`, so it waits 120 s |
| Session 2's seed | another peer, `8978894683687075557`, at T1 + 134 ms | the same peer as session 1 |
| `writesFiles()` after 1.5 s | **false**. Its device file has no tenure. No base is written | true. It wrote base `…-fb0bd133` |
| Restore + flush | the folder file lacks the row; **trash.org still holds it** | n/a |
| `decideRole` for the newer lineage, ten days later | **`{"do":"none"}`** | `{"do":"write"}` |

**The chain of cause:**
1. `pruneWorkspaceIndexes` deletes everything in the workspace's app-data folder except `history.git` and `workspace.json`. That includes `device.json`, so `deviceIdentity` makes a new device id. The old id's folder `.aleph/devices/<old>/` stays in the workspace. Its file names lineage L1 (published when the seed begins, #1390), and no base exists anywhere.
2. A seed's peer comes from the files' signature (`seedPeer(filesSignature)`). Any save after the first seed changes the signature, so the fresh index seeds another peer: lineage L2, later than L1. With unchanged files the two seeds share a peer and nothing breaks. The 120-s wait still happens (the control).
3. `WriterRole.read()` takes `oldestLineage` over every device file's lineage. It does not ask whether that device runs or whether any base holds that lineage. So L1 wins, the new computer is apart, and `decideRole` returns `none` forever. `rejoinBase` waits for a whole base of an older lineage that no running computer will write.
4. `baseComing` counts any desktop folder as a sign of a base, so the open first waits two minutes.
5. Beneath both: a computer alone in the folder never writes `seen` (`flushFile` writes only when `shared()`). So today the folder cannot tell a computer still seeding from one that quit or lost its app data.

---

## 1. Goal and non-goals

**Goal.** A lineage that no base holds, belonging to a computer that no longer runs, stops counting.
- A fresh-index open after a quick quit or crash opens at once, takes the writer role, and writes the folder files, trash.org and its base.
- A computer that comes back with such a lineage joins the base written while it was away. Its edits and the other computer's both stand.
- Two live computers, one slow to write its base, behave as today: the newer seed waits apart and joins again (#1378, #1379, #1390).

**Non-goals.**
- Cleaning up a dead device's folder, or its entry in Settings › Devices. That already happens with wiped app data today.
- A first open that is still loading (before its document opens) leaves no device folder, so it is invisible to others. That is unchanged and out of scope.
- New words in the window.
- A base deleted by hand from `.aleph/document/` (Risks, 7).

## 2. Decisions already made

1. **The workspace's lineage is the lineage of the whole base the folder holds (the one `baseState` picks). With no whole base, it is the oldest lineage that stands.** Only a base carries a seed to other computers, so a lineage no base holds can be joined by nobody.
2. **A lineage stands when it is this computer's own, or another desktop's that runs (seen within `ROLE_STALE_MS`, 2 min), or another desktop's whose device file names a base.** A running computer may still write its base. A named base may be on its way through sync. A phone never stands.
3. **No computer tries to recognise its own earlier device.** The device id is its only identity, and app data takes it away. Matching by computer name would join two different Macs with one name. Rule 2 covers the case anyway.
4. **A whole base wins over an older lineage that no base holds, even one whose computer runs again.** The computer that comes back is the only one that rejoins, and the computers in use change nothing. Letting the older lineage win back would make every computer that joined meanwhile rejoin.
5. **The device file gains `base`: the version of the base its document holds (wrote, joined or joined again), written from the moment it holds one. An absent key means it never held one.** This is positive evidence of a base. Old files are read as they are, with no product code for dev-stage files (the user's hard rule). Risks, 6, gives the one-time cost of that.
6. **A computer whose document has a lineage and holds no base writes its device file at every beat (30 s), even when alone in the folder, and writes `seen: 0` at its close.** The folder then tells a running seeder from a dead one. Once the role has written its file alone, it keeps the file current at each beat and at its close until it closes (`told`), so a computer that holds a base by its close still leaves `seen: 0` and its tenure's `yielded` (refined 2026-12-07, after the executor found that step 1.3 as first written skipped the close's write once a base was held, and the fresh-index trash-view case then waited on a tenure the folder still read as open). It costs one small write every 30 s, only in a session that seeded alone.
7. **When a computer takes the role from a tenure, it ignores how far that tenure heard logs of another lineage than its own.** It still checks the files and trash the tenure named. No document takes another lineage's logs (#1391), so the check could never pass and would cost a 2-minute `ROLE_WAIT_MS` stall.
8. **The rejoin merges three ways against the later of the two seeds.** The later seed was read from files the other lineage's writer wrote. That is the computer's own seed when the base is older (today's case). It is the base's seed when the computer comes back to a base written while it was away. Merging against its own older seed would revert the other computer's later edits and leave false copies beside rows.
9. **`rejoinBase` acts on the whole base `baseState` picks whenever its lineage differs from this document's.** It is the same rule `decideRole` uses, so the two never disagree.
10. **The base wait counts only devices whose lineage stands (`lineageStands`).** A dead device with no base will never write one.
11. **No new words or window states.** The held line and the rejoin's take line already exist, with their words (#1378 Q1).
12. **No `LOAD_VERSION` change, no migration, no efficiency budget, no catalogue gesture.** A load builds the same index. `document.db`'s meta keys are unchanged (`base` exists already). No gesture or per-row work is added.
13. **Two commits.** Part 1 (the device file names its base, and a baseless computer beats alone) is safe alone. Part 2 needs it.
14. **The trash-view test drops the base wait 8c02a702 added.** That wait worked around this hole. The test then holds the real case.
15. **Names:** `lineageStands`, `workspaceLineage`, `WorkspaceDocument.heldBase()`, `RoleHooks.base()`, `WorkspaceDocument.writeFacts()` (private, replacing `publishLineage`), `WriterRole.ofMyLineage()`. The field `workspace` replaces `oldest` in `WriterRole`, and the parameter `workspace` replaces `oldest` in `decideRole`.
16. **`docs/plans/seeded-apart-rejoin.md` stays as written.** It is the record of #1378. engine.md is the current text, and the new plan doc records the change.

## 3. Ordered steps

Before step 1, run `git status` and read the board note the calling session posted. If a file below shows edits this run did not make, stop (Risks).

Write every new string in the code's register: comments and log lines only, no window copy. Run `pnpm find-similar lineage stands` and `pnpm find-similar base held` at the root before writing the helpers. On 2026-12-07 the first found nothing alike: `decideRole`'s inline `fresh` is the same predicate, so the new helper is reused there.

### Commit 1: the device file names its base, and a computer with none says it runs, alone too

**Step 1.1, `document/folder.ts`.**
- `DeviceFile` gains `base?: string` with the doc line: "The version of the base its document holds, wrote, joined or joined again (#1435); absent while it holds none."
- `readDevice` adds `...(typeof read.base === 'string' ? { base: read.base } : {})` after `seededAt`.
- Check: typecheck (step 1.6).

**Step 1.2, `document/document.ts`.** document.ts is at 1,630 lines against its ceiling of 1,651. The net growth must stay under 21 lines; check with `wc -l` and `pnpm check:ratchet`.
- Replace `publishLineage()` (lines ~625–634) with a private `writeFacts()`. Delete the `try` block at the top of `open()` (lines ~254–260) and call `this.writeFacts()` there:
  ```ts
  /** This computer's facts in its device file (#1378, #1435): its name, its document's lineage and the base it holds; what the role keeps there stays. */
  private writeFacts(): void {
    const l = this.lineage()
    const base = this.store.meta('base')
    try {
      const facts: DeviceFile = { ...this.folder.readDevice(this.identity.id), name: this.identity.name, kind: 'desktop' }
      delete facts.seed
      delete facts.seededAt
      delete facts.base
      this.folder.writeDevice({ ...facts, ...(l === null ? {} : { seed: l.seed, seededAt: l.at }), ...(base === null ? {} : { base }) })
    } catch (err) {
      console.error('[document] the device file could not be written:', err)
    }
  }
  ```
  (`import type { DeviceFile }` from `./folder.js` if it is not imported.)
- `holdBase(version)` ends with `this.writeFacts()`.
- In `join`, delete the `this.publishLineage()` call; `holdBase` now writes the facts.
- In `open()`'s seed branch and in `rejoined()`, change `this.publishLineage()` to `this.writeFacts()`.
- Add this public method next to `held()`:
  ```ts
  /** The version of the base this document holds, wrote, joined or joined again; null while it holds none (#1435). */
  heldBase(): string | null {
    return this.closed ? null : this.store.meta('base')
  }
  ```
- Check: `grep -n publishLineage packages/desktop electron` finds nothing.

**Step 1.3, `document/role.ts`.**
- `RoleHooks` gains `base(): string | null` with the doc line: "The version of the base this computer's document holds; null while it holds none (#1435)."
- In `WriterRole`, add:
  ```ts
  /** Whether this computer's document has a lineage and holds no base of it yet (#1435). */
  private unbased(): boolean {
    return this.hooks.lineage() !== null && this.hooks.base() === null
  }
  ```
- Add `private told = false`, set to true by every write in `flushFile`.
- In `flushFile`, change the gate to `if (!this.shared() && !this.unbased() && !this.told) { this.owed = true; return }`, with the comment: "Alone, a computer writes its file only while its document holds no base, and keeps it current once written, to its close (#1435): one opening beside it reads it running, and its lineage stands until its base is written or it closes; at its close the file says so, its tenure ended."
- In the `writeDevice` call in `flushFile`, add `...(base === null ? {} : { base })`, where `const base = this.hooks.base()`.

**Step 1.4.** Add the `base` hook in two places:
- `session/role.ts`: `base: () => s.document?.heldBase() ?? null,`
- `open-job.ts`'s `NO_ROLE`: `base: () => null,`

**Step 1.5, tests for commit 1.** Each fails before the change.

`role.test.ts`, "two computers over one folder":
- Extend `computer(id, opts: { lineage?: Lineage | null; base?: string | null; baseLineage?: Lineage | null; heard?: Tenure['heard'] } = {})`. Its hooks return these. The device file it writes carries `seed`/`seededAt` from `opts.lineage` and `base` from `opts.base`, as a document's open writes it. `here` gains `asked: Tenure[]`, and `ready: (t) => { here.asked.push(t); return here.ready }`.
- New `it('a computer whose document holds no base says it runs at each beat while alone, and that it closed (#1435)')`:
  - `a = computer('a', { lineage: OLD, base: null })`, then `a.role.tick()`. Its file's `seen` equals `clock.now`.
  - `pass(30_000, a)`: `seen` moved to the new `clock.now`.
  - `a.role.close()`: `seen` is 0.
  - Before the change the file stays `{ name, kind, seed, seededAt }`.
- New `it('a computer that wrote its file alone keeps it current once its document holds a base: at its close it says so, its tenure ended (#1435)')`: `a` alone with `{ lineage: OLD, base: null }` ticks and takes the role; its base becomes `'v1'` (the helper's `here.base`); after `pass(30_000, a)` its file names `base: 'v1'` and `seen` now; after `close()`, `seen` is 0 and the tenure's `yielded` is set. Fails with the gate as first written.
- The existing "writes nothing into its file while alone…" test stays as it is. It still passes: lineage null.

`devices-seeded-apart.test.ts`, in "names its lineage as its seed begins (#1390)":
- Add `expect(c.doc.folder.readDevice(c.doc.identity.id)?.base, 'no base held yet').toBeUndefined()`.
- Add `expect(a.doc.folder.readDevice(a.doc.identity.id)?.base, 'the base it wrote').toBe(a.doc.store.meta('base'))`. Here `a` wrote a base in `withDevices`; take `meta('base')` before `apartComputer` moves it aside.

**Step 1.6, checks.**
- `pnpm test:guarded electron/main/document/role.test.ts electron/main/document/devices-seeded-apart.test.ts electron/main/document/devices-joining.test.ts electron/main/document/folder.test.ts electron/main/services/trash-view.test.ts electron/main/open-offload.test.ts`, in `packages/desktop`. Expect all to pass. Measured: about 18 s for the six files before the change, 116 tests.
- `pnpm typecheck` in `packages/desktop`.
- `pnpm check:ratchet` at the root.
- Commit: `fix(devices): a device's file names the base its document holds, and a computer whose document holds none says it runs, alone in the folder too (backlog #1435, part 1)`. Add the plan doc `docs/plans/lineage-that-stands.md` (this report) to the same commit.

### Commit 2: the workspace's lineage is the base's, else the oldest that stands

**Step 2.1, `document/lineage.ts`.**
- Rewrite the header's second paragraph: "The workspace's lineage is the lineage of the whole base a computer joins, when the folder holds one; else the oldest lineage that stands: this computer's own, and each other computer's that runs or whose document holds a base (#1435). A computer whose lineage is another is apart: it takes no role, writes no base, and joins the workspace's base once whole (`rejoin.ts`)."
- Add:
  ```ts
  /** The workspace's lineage (#1435): the whole base's, else the oldest of the lineages that stand; null with none. */
  export function workspaceLineage(base: Lineage | null, standing: Iterable<Lineage | null>): Lineage | null {
    return base ?? oldestLineage(standing)
  }
  ```

**Step 2.2, `document/role.ts`.**
- Add next to `ROLE_STALE_MS`:
  ```ts
  /** Whether a desktop runs: it said so within ROLE_STALE_MS. */
  export const deviceRuns = (s: { kind: DeviceFile['kind']; seen?: number }, now: number): boolean =>
    s.kind === 'desktop' && (s.seen ?? 0) > 0 && now - (s.seen ?? 0) < ROLE_STALE_MS

  /**
   * Whether a device's lineage counts toward the workspace's (#1435): a computer's whose file names a base, or one that
   * runs. A lineage no base holds, of a computer that closed, crashed or lost its app data before its first base, can be
   * joined by nobody, and counts for nothing.
   */
  export function lineageStands(f: DeviceFile, now: number): boolean {
    return f.kind === 'desktop' && (f.base !== undefined || deviceRuns(f, now))
  }
  ```
- In `decideRole`, rename the parameter `oldest` to `workspace`, use it in `apart`, and set `const fresh = (s: RoleState) => deviceRuns(s, now)`. Doc line: "`workspace` is the workspace's lineage (`workspaceLineage`): a computer whose document is of another is apart…"
- Rewrite the header paragraph at lines 23–28: "A computer whose document is apart (backlog #1378, #1435, `lineage.ts`: its lineage is not the workspace's) never takes the role…", with the rest kept.
- `WriterRole`: rename the field `oldest` to `workspace`. `read()` becomes:
  ```ts
  private read(): void {
    const now = this.now()
    const next = new Map<string, RoleState>()
    const standing: Array<Lineage | null> = []
    for (const id of this.folder.others()) {
      const f = this.folder.readDevice(id)
      if (f === null) continue
      const lineage = f.kind === 'desktop' ? lineageOf(f) : null
      next.set(id, { kind: f.kind, seen: f.seen ?? 0, used: f.used ?? 0, writes: f.writes ?? null, lineage })
      if (lineageStands(f, now)) standing.push(lineage)
    }
    this.others = next
    this.mine.lineage = this.hooks.lineage()
    this.workspace = workspaceLineage(this.hooks.baseLineage(), [this.mine.lineage, ...standing])
  }
  ```
  `apart` reads `this.workspace`, and `tick` passes `this.workspace`.
- In the `take` case, call `this.hooks.ready(this.ofMyLineage(from))`. `took(from)` keeps the original `from`. Add:
  ```ts
  /** A tenure as this computer checks it before taking the role (#1435): how far it heard logs of another lineage left out, since this document never takes them (#1391); the files carry what they hold. */
  private ofMyLineage(t: Tenure): Tenure {
    const mine = this.mine.lineage
    if (mine == null) return t
    const heard = Object.fromEntries(Object.entries(t.heard).filter(([id]) => {
      const l = this.others.get(id)?.lineage
      return l == null || l.seed === mine.seed
    }))
    return { ...t, heard }
  }
  ```
  Here `t.heard` keyed by the tenure's own device id is that device's own log. Its lineage is in `this.others`.

**Step 2.3, `base-wait.ts`.**
- Signature: `baseComing(dir, folder, device, now = Date.now())`.
- Last line: `return probe.others().some((d) => { const f = probe.readDevice(d); return f !== null && lineageStands(f, now) }) ? { kind: 'devices' } : { kind: 'none' }`.
- Doc comment: "…else `devices` when another computer's lineage stands (`lineageStands`: it runs, or its file names a base; a phone never does)…"
- In `startBaseWait`'s poll: `end(coming.kind === 'whole' ? 'arrived' : 'ended: no base is coming', { ok: true })`. No spec reads that word (checked).
- Header line 3: "while the base is arriving, or while another computer that runs or holds a base says one will".

**Step 2.4, `document/rejoin.ts`.**
- `rejoinBase`: replace the `olderLineage` line with `if (state.manifest.seed === mine.seed) return null`. Doc: "The base this computer joins again (#1378, #1435): the whole base a computer joins, when its lineage is another than this document's; null with none, or with no lineage."
- Add:
  ```ts
  /** The end of `peer`'s operations in `doc`: the seed's last one; none where the seed wrote nothing there. */
  function seedFrontier(doc: Loro.LoroDoc, peer: Loro.PeerID): Loro.OpId[] {
    const version = doc.oplogVersion()
    const counter = version.get(peer)
    version.free()
    return counter === undefined || counter === 0 ? [] : [{ peer, counter: counter - 1 }]
  }
  ```
- `remake`'s `at` gains `common: Loro.PeerID | null`. In the loop:
  ```ts
  const ownSeed = seedFrontier(O, at.seed)
  // The state both documents share (#1435): the later of the two seeds, read from files the other lineage's writer wrote.
  const S = at.common === null ? O.forkAt(ownSeed) : T.forkAt(seedFrontier(T, at.common))
  const mine = noNames()
  nameChanges(O, ownSeed, O.frontiers(), mine)
  ```
  This replaces the inline `version`/`counter`/`seedFrontiers` lines. `S.free()` stays where it is.
- `runRejoinImport`, after reading `seed`:
  ```ts
  const seededAt = Number(old.meta('seededAt') ?? 0)
  // This computer's seed is the common state when the base is of an older lineage; the base's seed when its own is older (#1435).
  const common = olderLineage({ seed, at: seededAt }, { seed: manifest.seed, at: manifest.seededAt }) ? (manifest.seed as Loro.PeerID) : null
  ```
  Then pass `common` to `remake`.
- Header lines 10–11: "The later of the two seeds is the state both documents share: it was read from files the other lineage's writer wrote. That is this computer's own seed when the base it joins is of an older lineage, and the base's seed when it comes back to a base written while it was away (#1435)."

**Step 2.5, tests.** Each fails before commit 2.

- **`trash-view.test.ts`**, case 'lists, restores and empties … in a fresh index': delete the `await vi.waitFor(...)` block, its comment and the `DocumentFolder` import. The test goes back to sync (`() =>`). Add the comment: "The first session closes at once, before its document writes a base: its device file names a lineage no base holds, and the fresh index on this computer seeds, writes the files and the base (#1433, #1435)." Fails before: the repro above, and #1433.

- **New `electron/main/base-wait.test.ts`**, `describe('what the folder says of a base coming (#1435)')`. Use a temp folder. Plant device files with `new DocumentFolder(folder, id).writeDevice(...)`. Pass an app-data dir with no `document.db`, and a fixed `now = Date.UTC(2026, 10, 5, 12)`. Cases:
  - a desktop seen 10 s before `now`, with a lineage and no base: `devices`;
  - a desktop closed (`seen: 0`) with a lineage and no base: `none` (fails before);
  - a desktop silent past `ROLE_STALE_MS` with no base: `none` (fails before);
  - a desktop closed whose file names `base: 'v1'`, with no base in the folder: `devices`;
  - a phone seen now: `none`.
  Remove the temp folder in `afterEach`.

- **`role.test.ts`**, in `describe("a document apart from the workspace's (#1378)")`, add `describe('the workspace's lineage (#1435)')`:
  - `workspaceLineage(NEW, [OLD])` is `NEW`; `workspaceLineage(null, [NEW, OLD])` is `OLD`; `workspaceLineage(null, [null])` is `null`.
  - `lineageStands`:
    - true for a desktop seen within `ROLE_STALE_MS`;
    - false for one with `seen: 0` and no base;
    - false for one silent for `ROLE_STALE_MS`;
    - true for one with `seen: 0` and `base: 'v1'`;
    - false for a phone with a base.

  In "two computers over one folder":
  - `it('takes the role at once beside the file of a computer that closed before its first base, its logs of another lineage left out (#1435)')`:
    - `d1 = computer('d1', { lineage: OLD, base: null, heard: { d1: ['2026-11/05', 10] } })`. Then `d1.role.tick()`, `d1.role.wrote(new Map([['home.org', 'blob-1']]))`, `d1.role.close()`.
    - `d2 = computer('d2', { lineage: NEW, base: null })`, then `d2.role.tick()`.
    - Expect `d2.role.apart` false, `d2.role.writing` true, and `d2.here.asked.at(-1)?.heard` equal to `{}`.
    - Before the change `d2` is apart and never asks.
  - `it('a computer back with a lineage no base holds, beside a whole base of another, is apart (#1435)')`: `d1 = computer('d1', { lineage: OLD, base: null, baseLineage: NEW })`, then `tick`. `apart` is true and `writing` false.
  - `it('beside a running computer still seeding an older lineage, still apart (#1390)')`: `d1` ticks with `{ lineage: OLD, base: null }`; `d2` has `{ lineage: NEW, base: null }`. After both tick, `d2.role.apart` is true. This guards today's behaviour and passes before and after.
  - `it('beside a closed computer whose file names a base still away, still apart')`: `d1` has `{ lineage: OLD, base: 'v1' }` and is closed; `d2` is `NEW` with `baseLineage: null`. `d2` is apart. This guards the sync-download case and passes before and after.

- **`devices-seeded-apart.test.ts`**: give `apartComputer(a, writes = false)` a parameter feeding the new computer's `writes` hook (today it is hard-coded to `() => false`). New test:
  ```
  it("a computer back with an older lineage no base holds joins the base written while it was away: each one's edits stand, and what it had saved makes no copy (#1435)")
  ```
  It runs inside `withDevices(..., [true, false])`:
  - `const { c, close } = apartComputer(a, true)`, then `c.doc.open()` and `c.doc.settle()`.
  - `written = c.doc.folder.latestBase()`. Expect `written?.seed` to equal `c.doc.lineage()?.seed`.
  - `updateBlock(a.ctx, PERSON, FIRST, …)` and settle; `updateBlock(c.ctx, STEP, SECOND, …)` and `updateBlock(c.ctx, PROJECT, 'Changed on the new one', …)` and settle; then `exchange([a, c])`.
  - Expect `a.doc.rejoinDue()?.version` to be `written.version` (fails before: null) and `c.doc.rejoinDue()` to be null.
  - `rejoinThroughRecord({ ...a, dir: present(a.dir) }, written.version)`, then `exchange([a, c])`.
  - `a.doc.lineage()` equals `c.doc.lineage()`. For both devices:
    - `PERSON` is `FIRST`;
    - `STEP` is `SECOND`;
    - `PROJECT` is 'Changed on the new one';
    - `withContent(d, 'Written after the first seed')` is 0. This fails if the common state stays the computer's own seed;
    - `listRowsApart(d.ctx.db, 'after')` is `''`.
  - `differences(indexState(c.ctx.db), indexState(a.ctx.db))` is `[]`.

- **`open-offload.test.ts`**, in "a computer new to the folder waits for the base": `it('a computer that closed before its first base is no sign of one: the open goes on at once, and writes the files (#1435)')`:
  - `vi.stubEnv('ALEPH_BASE_WAIT_MS', '60000')`.
  - A (`sessionOn(…, join(root, 'app-a'))`) opens, waits `ready`, `createBlock` under HOME, `flush`, `close`.
  - Then `rmSync(join(folder, '.aleph', 'document'), { recursive: true, force: true })`. For each device folder, read `device.json`, delete `base`, and write it back. This leaves the folder as a first open that quit before its base leaves it.
  - `const { b, statuses } = second()`, then `await ready(b)`.
  - `baseHeard(statuses)` is false, and `await vi.waitFor(() => expect(b.writesFiles()).toBe(true), { timeout: 10_000 })`.
  - Before the change it waits 60 s and the test's 30 s limit fails it.

- **`writer-role.test.ts`**, in "a computer that seeded its own document apart (#1378)": `it('a computer that closed before its first base leaves the files to the next, which writes them; back, it joins the base written meanwhile (#1435)')`, limit 150 s:
  - `a = await computer('a')`, `typeOn(a, NOTE, 'Typed on the first')`, then `until(() => file().includes(...))`.
  - `a.close()` and `open.splice(open.indexOf(a), 1)`. Remove `.aleph/document` and delete `base` from every device file.
  - `b = await computer('b')`, then `until(() => b.writesFiles(), 10_000)`. Fails before.
  - `typeOn(b, OTHER, 'Typed on the second')`, then `until` the file holds it and a whole base whose `by` is b's new device id exists.
  - `back = await computer('a')`, then `typeOn(back, NOTE, 'Typed on the first, back')`.
  - `until(() => contentOf(b, NOTE) === 'Typed on the first, back', 60_000)`. This reaches b only through back's log after its rejoin.
  - `expect(back.writesFiles()).toBe(false)`.
  - `until` the file holds 'Typed on the first, back' and 'Typed on the second'.

- **`e2e/opening-base.spec.ts`**: `test('a first computer that quit before its base holds up no later open, which writes the files (#1435)')`:
  - `const { dir } = await firstWithBase()`.
  - `rmSync(join(dir, '.aleph', 'document'), …)`, and delete `base` from every `device.json` under `.aleph/devices`.
  - `const before = new Set(readdirSync(join(dir, '.aleph', 'devices')))`, then `b = await second(dir, { ALEPH_BASE_WAIT_MS: '20000' })` and `await opened(b.page)`.
  - Expect `Date.now() - b.started` under 15 s, and `b.lines.some((l) => l.includes("for the workspace's base ("))` false.
  - `await expect.poll(() => { const by = wholeBase(dir)?.by; return by !== undefined && !before.has(by) }, { timeout: 20_000 }).toBe(true)`.
  - Close and remove in `finally`.
  - Before the change the card waits 20 s with "Waiting for your other devices' changes to sync", so the timing assertion fails.

**Step 2.6, `docs/engine.md`** (text in section 4 below). Read `docs/test-audit.md`'s rows for trash-view first: dropping the wait restores the test's original case, which loosens nothing.

**Step 2.7, checks and commit.** Run section 4's commands. Commit: `fix(devices): a lineage no base holds counts only while its computer runs, so a first open that quit before its base no longer leaves the next one apart; a computer back to a base written while it was away joins it (backlog #1435)`. The body names the decisions in brief, and the footer reads `Closes macedotavares/aleph-backlog#1435` and `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Never `--no-verify`.

The executor commits only. The calling session pushes, posts the `Status:` comment, removes `in-progress`, closes the board note, and rebuilds and relaunches the user's Aleph (testing.md: never a subagent).

## 4. Verification

**Unit tests**, in `packages/desktop`, through the guard. Timings were measured on 2026-12-07 before the change.
- `pnpm test:guarded electron/main/base-wait.test.ts electron/main/document/role.test.ts electron/main/document/devices-seeded-apart.test.ts electron/main/document/devices-joining.test.ts electron/main/document/folder.test.ts electron/main/document/three-way.test.ts electron/main/services/trash-view.test.ts electron/main/open-offload.test.ts`. Expect all to pass. The same set without base-wait.test.ts took about 18 s (116 tests); allow about 30 s with the new cases.
- `pnpm test:guarded electron/main/writer-role.test.ts`. Expect 19 passed. It took 140 s for 18 tests; allow about 3 min.
- `pnpm typecheck` in `packages/desktop`: no errors.
- At the root: `node --max-old-space-size=8192 node_modules/eslint/bin/eslint.js` on every touched file: no errors, and no new suppressions. Then `pnpm check:ratchet`: passes, document.ts at or under 1,651.

**Each new or changed test fails before its commit's change:**
- trash-view: the repro showed `writesFiles()` false and trash.org unchanged.
- base-wait: today's `baseComing` answers `devices` for the closed and silent cases.
- role: today the `d2` cases are apart.
- devices-seeded-apart: `rejoinDue` is null today. With only `rejoinBase` changed, the copy count is 1.
- open-offload: today the open waits 60 s.
- writer-role: today `b` never writes.
- e2e: today the card waits 20 s.

To confirm, the executor may run each new test once on the parent commit in a worktree (testing.md, "To tell whether a failure is older"). Optional.

**E2E**, against a scratch build, never `release/`:
```
cd packages/desktop
node_modules/.bin/electron-vite build && node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=$SCRATCH/release
env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph node_modules/.bin/playwright test e2e/opening-base.spec.ts e2e/seeded-apart-rejoin.spec.ts --workers=1
```
Expect every test to pass. Estimates (not measured): about 1 min for the build and 3–4 min for the two files. Stop test apps by pid only.

**No full suite.** This is no stage end. No efficiency probe and no budget run, since no gesture or per-row path changes.

**engine.md text.** Edit by content and reflow lines to the file's width.

1. Section "Devices in step", the sentence "A computer with no document of its own that finds a base still arriving, or another computer's folder with no base yet, waits for it on the opening card…" becomes: "A computer with no document of its own that finds a base still arriving, or no whole base while another computer's lineage stands (below), waits for it on the opening card…"
2. "A computer whose document is apart joins the workspace's again once a whole base of the older lineage is in the folder (backlog #1378, …)" becomes "…once a whole base of the workspace's lineage is in the folder (backlog #1378, #1435, …)".
   "…its own document changed since its seed (the seed peer's operations are the common state, `forkAt` its frontiers), it merges three ways" becomes: "…its own document changed since its seed, it merges three ways against the state both documents share: the later of the two seeds, read from files the other lineage's writer wrote (`forkAt` that seed peer's frontiers). That is its own seed when the base is of an older lineage, and the base's seed when it comes back to a base written while it was away (#1435)."
3. After "A document names its lineage (… `seed` and `seededAt` in its store's meta, its base's manifest and its `device.json`.", add: "The device file also names `base`, the version of the base its document holds, from the moment it holds one (#1435)."
4. Replace "A computer whose lineage is newer than another's in the folder (its `device.json`, or the base) is apart: `decideRole` never gives it the role, … (`role.test.ts`, `writer-role.test.ts`)." with:
   "The workspace's lineage (`workspaceLineage`, #1435) is the lineage of the whole base a computer joins, when the folder holds one; else the oldest lineage that stands. A lineage stands for this computer's own document, and for another computer's whose `device.json` names a base or that runs (seen within `ROLE_STALE_MS`, `lineageStands`). A lineage no base holds, of a computer that closed, crashed or lost its app data before its first base, can be joined by nobody, and counts for nothing. A computer whose document has a lineage and holds no base writes its file at each beat, alone in the folder too, and `seen` 0 at its close, so a computer opening beside it reads whether it runs. A computer whose lineage is not the workspace's is apart: `decideRole` never gives it the role, past `ROLE_WAIT_MS` too, a writer that finds itself apart drops it, and the writer never yields to an apart computer, so no computer writes the files from an index that lacks the others' edits (`role.test.ts`, `writer-role.test.ts`). A whole base wins over an older lineage no base holds: a computer that comes back to a base written while it was away joins it, and the computers in use change nothing. A computer taking the role from a tenure of another lineage checks the files and the trash it named, and leaves out how far it heard logs: no document takes another lineage's logs (#1391, `ofMyLineage`)."
5. In the rules list, "Lineage and the rejoin": replace "a computer whose lineage is newer than another's in the folder is apart: it takes no role and writes no base, and joins the older lineage's base once whole (`rejoinDue`, `rejoin.ts`), its edits since its seed made again three ways (`three-way.ts`)." with:
   "a computer whose lineage is not the workspace's (`workspaceLineage`: the whole base's, else the oldest that stands) is apart: it takes no role and writes no base, and joins the workspace's base once whole (`rejoinDue`, `rejoin.ts`), its edits since its seed made again three ways against the later of the two seeds (`three-way.ts`). A lineage stands for a computer that runs or whose file names a base, and a computer whose document holds no base says it runs, alone too (#1435; `role.test.ts`, `base-wait.test.ts`, `devices-seeded-apart.test.ts`, `trash-view.test.ts`, `open-offload.test.ts`, `writer-role.test.ts`, `e2e/opening-base.spec.ts`)."
6. Section "Launch, reload and the kept index": "(a whole base is joined in the jobs process at once; a base arriving, or another computer's folder with none yet, any but a phone's and this computer's own, holds the open)" becomes "(a whole base is joined in the jobs process at once; a base arriving, or no whole base while another computer's lineage stands, that is it runs or its file names a base, holds the open; a computer that closed or crashed before its first base holds nothing, #1435)".

**No other doc changes.** No LOAD_VERSION, no migration, no `efficiency-audit.md` entry: the comeback rejoin costs what today's rejoin costs (E121/E122's figures). No version bump, since this is no stage.

## 5. Risks and stop conditions

Stop and report, without working around it, when:
1. `git status` shows edits this run did not make in any file listed above. Another session may hold it (the gates session keeps file splits).
2. document.ts would pass its ceiling of 1,651 lines, or any gate asks for a `ratchet:` commit or a change to a gate's configuration. Those are the gates session's.
3. A test outside the new and changed ones fails after a step. In particular watch `writer-role.test.ts`'s two #1378/#1390 cases, `open-offload.test.ts`'s "skipped" and "runs out at its limit", and `devices-seeded-apart.test.ts`'s existing cases. They must pass unchanged.
4. The comeback test in `devices-seeded-apart.test.ts` shows a copy beside a row, or a revert of 'Changed on the new one', with step 2.4 in place. That would mean the common-state reasoning is wrong.
5. `T.forkAt(seedFrontier(T, common))` throws, or a bucket's fork lacks the seed's operations.
6. A second attempt at any failing step fails too.

Known risks, for the report:
- **Device files from earlier builds have no `base`.** Suppose a new computer joins while sync is still bringing the base, and every other computer is closed and has not run this build. It does not wait. It writes the files and a base, then joins the older base once it lands (today's rejoin). The data is kept, at the cost of one extra rejoin. Every computer that runs this build once writes `base`.
- **A computer's beats arriving through sync more than 2 minutes late read as stopped.** If two lineages both write a base, the older whole one wins and the other computer joins it again. This converges, and it is the clock assumption the role already makes (`ROLE_STALE_MS`).
- **A crashed computer with no base now leaves a tenure in its file,** because it writes its file alone. A later writer treats a file version that tenure named as its late write. That is today's rule for any crashed writer that shared a folder.
- **A device file that names a base, where every base was deleted by hand from `.aleph/document/`, still stands.** A new computer then waits apart, as today.
- **The role closes before the document** (`workspace-session.ts` line ~745 before ~756), so the close's file write still reads `heldBase()`. Keep that order.

## 6. Open questions

None. Nothing new is shown, worded or chosen in the window: the fix removes a two-minute wait and a computer that silently never wrote the files. The one design choice is that a whole base wins over an older lineage that no base holds. That is the from-scratch design: only a base carries a document to other computers. The other choice costs more: when the computer that was away comes back, every computer that joined meanwhile would have to join again.

Whether to `/clear`: hold. The executor's report comes back to this session.
