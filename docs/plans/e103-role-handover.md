# E103: the role passes between computers without holding either one

Planned 2026-12-01 against main at 736fa8a5. This plan fixes E103 in `docs/efficiency-audit.md`. At a million blocks, the second computer held its main process for 8.4 s while it took a typed word. For scale: a frame is 16 ms, a wait feels slow from about 100 ms, and the project's target is 250 ms or less.

Desktop only. Nothing changes in Aleph's window, and the files keep the same bytes. What changes is where History's git work runs when the role passes from one computer to the other, what the computer taking the role reads, and which window calls count as your gesture.

A word used below: **the role** is the right to write the org files and do the workspace's chores. One computer holds it at a time: the one you used last (`document/role.ts`, EA13b). **A hand-over** is the role passing from one computer to the other. **The yielder** is the computer giving the role up. **The taker** is the computer receiving it.

## Read and measured

**The ledger's numbers, from the raw runs** (`audit/results/1m-ea15b.json` and `500k-ea15b-found.json`, read with Python; the second computer is the peer):

| | A million (`taken: a word`) | 500k (`taken: a word`) |
|---|---|---|
| Main-process hold the audit reported (`held`) | 8,397 ms | 2,173 ms |
| Time in the role's `devices` scope (synchronous code only) | 8,408 ms over 8 calls | 42,936 ms over 8 calls |
| git inside that scope | `bundle` ×2, 8,071 ms | `fetch` ×1, 39,626 ms; `bundle` ×1, 2,085 ms; `rev-list`, `update-ref`, `for-each-ref` 157 ms |
| Bundle landed in `.aleph/history/2026-11.bundle` | 1.90 GB, its rename 285 ms | 967 MB |
| Library months read whole, then copied into `written/` | (not in this window) | 18, 61, 5 and 86 MB: 193 ms of reads and 315 ms of writes |
| Statements | 241 ms | under 250 ms |

**Where the hold comes from in the code.**

1. **The yielder writes History's bundle while the process waits.** `WriterRole.tick` decides `yield` and calls `roleHooks.flush` (`workspace-session.ts` ~617). That hook ends with `history?.handOver()` (`history/workspace-history.ts` ~517), and `handOver` runs `flushSync()`, then `driveSync(writeBundle(...))`. `driveSync` runs each git call through `Git.runSync`, which uses `spawnSync` (`history/git.ts` ~86). So `git bundle create` of the month's whole bundle holds the main process: 8,071 ms for 1.9 GB at a million, and 2,085 ms for 967 MB at 500k. `moveInto` then renames the 1.9 GB build over the old bundle with `renameSync`, which took 285 ms on the main process.
2. **The taker reads the yielder's bundle in while the process waits.** `roleHooks.ready` calls `history.holdsVersion(tenure.history)` (~545). When the repo lacks that version, `holdsVersion` runs `driveSync(readBundles(...))`, which calls `git fetch` from the bundle: 39.6 s at 500k, on the main process.
   - **Correction to the ledger.** E103 says this fetch ran "off the main process". It ran on it. The `devices` scope times only synchronous code (`devicesSoon`'s callback returns nothing), and it reads 42.9 s.
   - **Why the audit reported 2,173 ms.** A small bench confirms that `monitorEventLoopDelay` records a blocking `spawnSync` of 41 s as 41 s. The likely reason it reported less is the probe's own `peer.watch()` reset. Playwright's evaluate runs through the inspector, which can run the reset between two synchronous steps of the same block, so the histogram lost most of the block. The take probe's own 5 ms timer (`install` in `take.spec.ts`) does not have this gap.
3. **The taker reads every file the yielder named, whole.** `roleHooks.took` reads each path in `from.files` with `readFolderFile`, hashes it, and passes it to `takeNamed`, whose `keepFound` writes the copy into `written/`. It does this even when the index already records that blob. That is the 86 and 61 MB Library months at 500k. `ready` also hashes a whole file (`blobInFolder`) whenever the index's record differs from the named blob.
4. **Inferred and unmeasured: the first computer's own yield at a million held it for about two minutes.** The second computer can take the role from a holder only once that holder has gone silent for `ROLE_STALE_MS` (120 s) (`decideRole`: a fresh holder makes it `wait`).
   - The peer logged "writes the files" at 23:07:09. The first computer logged its yield at 23:07:23. The peer's window had first written at 23:05:20.
   - So the first computer stopped beating soon after 23:05:20 and stayed blocked inside `flush` until 23:07:23.
   - The likely parts are `flushSync`'s synchronous commits (a large version scanned on the main process when the commit runs synchronously) and the bundle. No gesture measured that stretch. The new probe cases measure both sides.

**Why the role moved during the gesture at all.**
- At the join, the peer's window opened on the Calendar. `CalendarSection` calls `get_or_create_today` (88 ms at the join), which made today's page.
- Every write inside a window's call counts as your gesture (`inWindow()` in `ipc/graph-changed.ts` → `role.gesture()` in `requestOrgSync`, `workspace-session.ts` ~3516). So the untouched peer pulled the role. The first computer's typed word then pulled it back, and the peer's yield wrote the bundle inside `taken: a word`.
- The run of 2026-11-27 (145 ms) made no such call.
- `services/activity-channels.ts` already files `get_or_create_today` as Aleph's upkeep ("a day or a tag made to open it"). The EA13 plan says "a take, a reload, a filed capture or a repair is no gesture".

**The from-scratch design.** A hand-over is work in steps, like every other large job since EA15b:
- The yielder finishes its own writes through the save and catch-up paths it uses every day.
- It seals its files and hands History over in child processes.
- It gives the role up once the version is named.
- The taker reads the copy in, also in a child process, while the role waits.
- The taker reads no file it already holds.
- Only your own writes move the role.

Each part removes a hold that grows with the workspace. The bundle's size (1.9 GB rewritten and read whole at each hand-over) is a separate cost, filed as E109 (step 7).

## What you see

Nothing new in the window, and no new state or motion. Today, at 500k and a million, a hand-over freezes both windows for seconds to minutes. After the fix, nothing freezes.

The files on disk follow the taker after the same delay as today: seconds at a million while History's copy is written and read. Settings › Workspace › Devices marks the yielder as the writer until its hand-over ends. Both computers' lists say the same thing throughout (decision 9).

## 1. Goal and non-goals

**Goal.**

- While the role passes either way, neither computer's main process holds longer than 250 ms at 28k, 56k, 100k, 500k and a million blocks. "Holds" means every hold the take probe's timer records from the gesture that moves the role to the taker's "writes the files" line.
- No git command runs synchronously in the role's step. In the probe's audit, the `devices` scope holds no `git` entry. History's hand-over runs under `history-handover`, and its reading in runs under `history-read`.
- History stays one line. The taker holds the yielder's last version before it commits, and no version holds a file half caught up after a rename.
- Opening Aleph on a second computer, with no edit there, leaves the role where it is.
- The quit, the close and the role's existing rules hold as today: `writer-role.test.ts`, `role.test.ts`, `devices.test.ts` and `document.test.ts` pass.

**Non-goals.**

- The taker's first save renders whole files (E77), and its merges owed are settled in one pass (E78). The probe reports both apart from E103's holds, and any hold past 250 ms is filed under its own entry.
- The size of the month's bundle and the wall time of git's work (E109, filed in step 7).
- The computer that reads the files reading each file the writer saved whole on its main process. Seen in the code and unmeasured. Filed only if the probe shows it past 250 ms.
- The close and quit path: `role.close()` keeps today's synchronous `flush`, since the process waits at quit anyway.
- `save_graph_places` when the Graph's layout runs over the whole graph stays upkeep. E84's plan changes the drag's saves; this plan only reads its `whole` flag.

## 2. Decisions already made

1. **The yield becomes a hand-over in phases: `writing`, then `versions`, then `done`.** Reason: each phase's work already has an asynchronous path. Only the order needs to be held.
2. **In `writing`, the yielder still writes the files and finishes its own writes through `armSave(0)` and `armCatchUp(0)`. It takes no other device's log meanwhile.** Reason:
   - A large save already goes to the jobs process.
   - The catch-up already runs in steps.
   - Pausing new takes lets the phase end while you type on the other computer.
3. **This phase keeps EA15b part 2c's rule that the versions handed over hold no file half caught up.** The catch-up finishes in its steps first, with no cap on its time. Reason: the rule stands, and the steps hold nothing past their slice.
4. **In `versions`, the files are sealed: `role.writing` is false while the tenure stays open, so the other computer waits. History commits what is pending and writes the month's bundle in a child process.** Reason: a version written after the bundle would be stranded off the shared line.
5. **The `versions` phase has a cap of `ROLE_WAIT_MS` (120 s). Past it, the role passes with the version named so far, and the late bundle is never moved into the folder.** Reason:
   - A hung git would otherwise keep the files unwritten forever.
   - A late bundle landing in the folder would overwrite the next writer's bundle.
6. **The taker's version check answers at once: `true`, `false`, or `'reading'` while the folder's copy is read in a child process.** Rules:
   - The first check of a version answers `'reading'` until it ends, and the role's wait does not run out on it.
   - Later checks answer from the last result while a new read runs.

   Reason: today's synchronous read always finished before the role decided. This keeps that guarantee without the hold.
7. **`follow` runs on History's chain as a waiting item, so a quit's `drainSync` runs it before its commit.** Reason: commits asked after the take must follow the last writer's version.
8. **A History step that moves a file (`moveInto`) becomes a plan step. `drive` runs it with `fs.promises.rename` (and `copyFile` across volumes). `driveSync` keeps `renameSync`.** Reason: replacing a 1.9 GB bundle took 285 ms on the main process.
9. **Settings' Devices list marks this computer as the writer while its tenure is open (`role.holding`).** Reason: during `versions`, both computers' lists then agree.
10. **`ready` hashes no file, and `took` reads none.**
    - A named file the index records otherwise sends `ready` to the watch (`watchSoon(0)`), which takes it as named, and `ready` answers `false`.
    - `took` keeps only the trash part of `takeNamed`.

    Reason: once `ready` is true, every named file is already recorded with its blob and its copy.
11. **A window call moves the role only when it is your gesture:**
    - every write the activity table logs (a `WriteChannel` entry);
    - `clear_graph_positions` (Reset layout);
    - `save_graph_places` without `whole`, which is a drag.

    Reads, `settle_labels`, `get_or_create_tag_block`, `get_or_create_today`, `get_or_create_date`, `history_close`, `history_cut` and `set_record_activity` do not move it. Reason: the EA13 rule is "the Mac in use", and the activity table already names Aleph's own upkeep.
12. **History's background work uses `upkeepGit`, and the hand-over builds under a name of its own (`history-handover-background.bundle`).** Reason: a quit's `stopAll()` then stops it, and the quit's synchronous hand-over never shares a git lock with it.
13. **No migration, no `LOAD_VERSION` change, no file-format change, no version bump.** Reason: this is a ledger fix with no stage. The files and the device file's fields are unchanged.
14. **The work happens in its own worktree, `.claude/worktrees/e103`, from main.** Reason: E107 runs in `.claude/worktrees/e107` and holds the measuring lock now.
15. **The executor runs on Opus 5.5 at high effort.** Reason: the change orders two computers, History's git chain and the save paths. A wrong order shows up as a forked History or a file written twice, and the tests hold it only if they are read with care.

## 3. Ordered steps

Paths are under `packages/desktop/` unless they say otherwise. `$SCRATCH` is the executor's own scratchpad.

Hold the measuring lock for every test run, typecheck, build and probe, each in a command of its own:

```
LOCK=/private/tmp/claude-501/aleph-ea15-measuring.lock
( set -o noclobber; echo "e103 $$" > $LOCK ) || exit 1
trap 'rm -f $LOCK' EXIT
```

If another holder has the lock (E107 held it at planning time), wait for it. Never remove another holder's lock.

### Step 0: the worktree

```
git worktree add .claude/worktrees/e103 -b e103 main
cd .claude/worktrees/e103
bash packages/desktop/scripts/worktree-deps.sh
```

Check: `pnpm --filter @aleph/desktop typecheck` passes.

### Step 1: the take probe measures a hand-over both ways

In `audit/take.spec.ts`:

1. Call `install(s.app)` beside `install(peer.app)`, so both main processes record their holds.
2. Right after `joinPeer`:
   - Wait 20 s.
   - Log `[probe] the role at the join: moved` or `stayed`, from any `[role]` line in `s.run.log` since the join. Keep it as `roleAtJoin` in the results.
3. Add a helper `passes(name, slug, on: 'peer' | 'first')`:
   - **Before the act:** `peer.watch()`; drain both apps' holds with `holdsOf`; note `logFrom` and `started`.
   - **The act, measured on the first session:** `s.measure(name, act, { max: 900_000 })`, where `act` is `invokeOn(<the page of 'on'>, 'set_block_note', { id: t.day.id, note: … })`.
   - **Wait for the taker:** poll `s.run.log` every 200 ms, for up to 15 min, for the taker's line. For `on: 'peer'` that is `[peer] [role] … writes the files`; for `'first'` it is a `[role] … writes the files` line with no `[peer]`. Note `tookAt = Date.now()`.
   - **Then:** `peer.took(\`taken: ${name}\`)`.
   - **Record, for each side (yielder and taker):**
     - `longestHold`, and the holds over 100 and over 250 ms, split into before `tookAt` and after it (after is the taker's first save, E77);
     - the audit's `held`;
     - `git` by subcommand with its scopes;
     - `scopes`;
     - `memory.heap.main`;
     - `handOverMs = tookAt - started`.
   - **Log** one `[probe] the role passed …` line per side.
4. Run `passes('the role to the second computer', 'role-there', 'peer')`, then `passes('the role back to the first computer', 'role-back', 'first')`, right after the `note` case. `PROBE_ONLY` picks them like the others.
5. Update the file's header comment. The join no longer moves the role (after step 5). The two new cases and their slugs are named.

Check: typecheck passes.

Commit: `test(audit): the take probe measures the role passing each way, on both computers`.

**Then measure "before"**, on this commit (main's code with the new probe):

- **Build** in a command of its own, with `npm_config_user_agent="pnpm/9.0.0 npm/? node/$(node -v) darwin arm64"`:
  `node_modules/.bin/electron-vite build && node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=$SCRATCH/release-before`.
  Check that `app.asar` is about 116 to 120 MB. Move the model out into a new folder: `mv $SCRATCH/release-before/mac-arm64/Aleph.app/Contents/Resources/models $SCRATCH/models-out-before`.
- **Grow the folders**, each once, from evalspace (read only), with History:
  `pnpm grow-workspace --from ~/Documents/evalspace --blocks <25000|50000|100000|500000|1000000> --history 100 --out $SCRATCH/grown-h-<28k|56k|100k|500k|1m>`.
  Write down the time each grow takes. These folders hold his notes: they stay in the scratchpad and are deleted at the end.
- **Run the probe** at 100k and at a million, each in a command of its own:
  `env -u ELECTRON_RUN_AS_NODE AUDIT_INDEX_MINUTES=0 AUDIT_OPEN_MINUTES=30 AUDIT_SPEC=take.spec.ts PROBE_ONLY=note,role-there,role-back AUDIT_APP=$SCRATCH/release-before/mac-arm64/Aleph.app/Contents/MacOS/Aleph AUDIT_WORKSPACE=$SCRATCH/grown-h-<size> AUDIT_LABEL=e103-before-<size> pnpm efficiency`.
  Keep `audit/results/e103-before-*-takes.json` and the profiles.

### Step 2: History hands over and reads in, in child processes

In `electron/main/history/workspace-history.ts`:

1. **A move step.**
   - Add `interface MoveCall { move: { from: string; to: string } }` to `PlanStep`.
   - In `writeBundle`, replace `if (!this.closed) moveInto(build, path)` with `if (land()) yield { move: { from: build, to: path } }`.
   - Give `writeBundle` a new last parameter, `land: () => boolean = () => true`, and call `nameBundled` and `bundled.set` only after a move.
   - `driveSync` performs the move with today's `moveInto`.
   - `drive` checks `this.closed` first, then awaits a new `moveIntoAsync` (`fs.promises.rename`; on `EXDEV`, `copyFile` to `${to}.tmp`, then rename).
2. **`handOver(land: () => boolean): Promise<void>`** (the new background hand-over):
   - If the history is closed or has no bundles, return a resolved promise.
   - Otherwise append to `this.chain`: `auditScope('history-handover', () => this.drive(this.writeBundle(dir, join(this.opts.dir, BUILD.handOverBackground), land), this.upkeepGit))`.
   - Add `handOverBackground: 'history-handover-background.bundle'` to `BUILD`.
   - Keep a `superseded` flag that `handOverNow` sets, so a failure after a quit's `stopAll()` is not logged.
   - Return the step's promise; the chain keeps its `.catch`.
3. **Rename today's `handOver()` to `handOverNow()`.** It is used only by the close's `flush`. It calls `this.upkeepGit.stopAll()` and sets `superseded` before its synchronous work.
4. **One read-in at a time.**
   - Replace the `taking` boolean with `private reading: Promise<void> | null`, used by both `takeBundles` and the version check.
   - Add the option `readIn?: () => void` to `HistoryOptions`, called when a read-in ends.
   - `settled()` returns `Promise.all([this.chain, this.reading ?? undefined]).then(() => {})`.
5. **`checkVersion(commit: string): boolean | 'reading'`:**
   - If `this.held` (a `Set<string>`) has the commit, return `true`.
   - If no read is running, start `drive(this.versionPlan(commit), this.upkeepGit)` under `auditScope('history-read', …)`. `versionPlan` does `reaches`, then `readBundles`, then `reaches`.
   - On its end: store the answer in `this.lastAnswer` (a `Map<string, boolean>`); add the commit to `held` when true; set `reading = null`; call `readIn`.
   - Return `this.lastAnswer.has(commit) ? false : 'reading'`.
6. **`follow(commit)` joins `waiting`** as an item whose `plan` runs `followPlan` and returns `null`, chained under `auditScope('history-read', …)`. `drainSync` already runs such items in order.
7. **Remove `holdsVersion` in step 3**, once the session no longer calls it. In this step, rename the session's call `history?.handOver()` to `history?.handOverNow()`.

Tests, in `history/workspace-history.test.ts` under "the folder's copy of the history". Each fails on main:
- `'hands its versions over in the background: the bundle lands after the call returns, and the version it holds is named'`. Assert that the bundle file is absent right after `handOver(() => true)` returns, and present with `bundled` called with the branch's head after `await`.
- `'a hand-over its tenure no longer holds leaves the folder's copy as it was'`. `handOver(() => false)`: the month's bundle keeps its stamp, and the build file is gone.
- `'answers whether it holds a version at once, reading the folder's copy in the background'`. A second repo reads a bundle written by the first: `'reading'`, then after `settled()`, `true`. A commit no bundle holds: `'reading'`, then `false`.
- `'follows the last writer's version after the commits asked before it, and a quit runs a follow still waiting'`.

Check: `pnpm test:guarded electron/main/history/workspace-history.test.ts electron/main/history/session-history.test.ts electron/main/writer-role.test.ts` passes, and typecheck passes.

Commit: `feat(history): the role's hand-over and a version's check run in child processes`.

### Step 3: the role passes in phases

In `electron/main/document/role.ts`:

- **`RoleHooks` changes:**
  - Add `handOver(): 'writing' | 'versions' | 'done'`, documented as decisions 1 to 4 describe.
  - Add `kept(): void`, called when a gesture here calls the hand-over off.
  - `ready` returns `boolean | 'reading'`.
  - `flush` stays, documented as the close's.
- **`WriterRole` fields:** `private handing: { since: number; versionsSince: number | null } | null` and `private sealed = false`.
- **`writing`** returns `!this.closed && holds(this.mine) && !this.sealed`. Add `get holding(): boolean` (the tenure is open) and `get handingOver(): boolean`.
- **In `tick`:**
  - **`'write'` / `'none'`:** if `handing !== null`, set `handing = null`, `sealed = false`, and call `hooks.kept()`.
  - **`'yield'`:**
    ```ts
    this.handing ??= { since: now, versionsSince: null }
    const at = this.hooks.handOver()
    if (at !== 'writing') { this.sealed = true; this.handing.versionsSince ??= now }
    if (at !== 'done' && (at === 'writing' || now - this.handing.versionsSince! < ROLE_WAIT_MS)) break
    ```
    Then today's yield, without `hooks.flush()`: `yielded`, `left()`, the log line. If the cap passed, log `[role] <name> gives the files over with History's versions named so far: its hand-over passed two minutes`. Reset `handing` and `sealed`.
  - **`'drop'`:** also reset `handing` and `sealed`.
  - **`'take'`:**
    ```ts
    const r = from === null ? true : this.hooks.ready(from)
    if (r === 'reading') break
    if (!r && now - this.waitingSince < ROLE_WAIT_MS) break
    ```
- **`listDevices`:** `writes: role.holding`.

In `electron/main/open-job.ts`, add `handOver: () => 'done'` and `kept: () => {}` to `NO_ROLE`.

In `electron/main/workspace-session.ts`:

- **`roleHooks.handOver`.** Keep `let handing: { versions: Promise<void> | null; done: boolean } | null = null`.
  - If stopped, return `'done'`.
  - **While `handing.versions` is null:**
    - If `flight`, `timer`, `catchTimer`, `slicing` or `reading` is set, or `dirty`, `writer.changed()`, `writer.ahead()`, `writer.labelsDue()` or `saveOwed` is true:
      - arm what is missing: `armSave(0)` when there is something to save and no timer or flight; `armCatchUp(0)` when the catch-up is due and no catch timer;
      - return `'writing'`.
    - Otherwise:
      - `versionWaits()` ? `history?.dropPending(); historyOwed = true` : `history?.commitPending()`;
      - `handing.versions = history?.handOver(() => role.holding) ?? Promise.resolve()`;
      - `.then`/`.catch`: log on failure, set `handing.done = true`, call `devicesSoon()`;
      - return `'versions'`.
  - **Then** return `handing.done ? 'done' : 'versions'`.
- **`roleHooks.kept`:** `handing = null`.
- **`roleHooks.left`:** `handing = null; predecessor = null; if (dirty) armSave(ORG_FLUSH_DEBOUNCE_MS)`.
- **`roleHooks.flush`** (close only): today's body with `history?.handOverNow()`.
- **`roleHooks.ready`:** `const v = history.checkVersion(tenure.history)`. If `v !== true`, return `v === 'reading' ? 'reading' : false`.
- **History's options:** `readIn: () => devicesSoon()`.
- **`takeFromDevices`:** after the `pendingTake()` line, add `if (role.handingOver) return`.
- **The watch poll:** `if (!role.writing && !role.handingOver) history?.takeBundles()`.
- **`WorkspaceHistory`:** remove `holdsVersion`.

Tests:
- **`document/role.test.ts`:**
  - Give the fake hooks a scripted `handOver` (a queue of answers, `'done'` by default) and `kept`.
  - Change one existing expectation: `'flush'` becomes `'hand over'` in "passes the role at a gesture…". Reason: the yield no longer flushes.
  - New cases:
    - `'hands over in phases: writes while its last writes land, writes nothing while History's versions go, and yields once they are named'`;
    - `'a gesture during the hand-over keeps the role, and it writes again'`;
    - `'a History hand-over past the wait passes the role with what it named'`;
    - `'the taker waits while History reads the copy in, past the wait, and takes once it holds the version'`.
- **`writer-role.test.ts`**, "one History":
  - Add `await ctxOf(b).history!.settled()` before the first `onLine('b', handedOver)` check, and the same for `a` in the way back. Reason: `follow` is now on the chain. The claim of the test is unchanged.
  - New: `'the role passes both ways while git takes a second a call, and neither computer holds the process 250 ms'`.
    - Write a wrapper script into `root`: `#!/bin/sh`, `case "$1" in bundle|fetch) sleep 1 ;; esac`, then `GIT_EXEC_PATH="<dirname of GIT>" exec "<GIT>" "$@"`. `chmod 755` it, and open both sessions with it as their git.
    - Measure with `monitorEventLoopDelay({ resolution: 10 })` from `typeOn(b, …)` until `b.writesFiles() && !a.writesFiles()`, then from `typeOn(a, …)` back. Expect `max / 1e6 < 250` each way.
    - Expect both repos on one line after `settled()`.
    - On main it holds 1,000 ms or more each way.

Check: `pnpm test:guarded electron/main/document/role.test.ts electron/main/writer-role.test.ts electron/main/document/devices.test.ts electron/main/document/document.test.ts electron/main/history/workspace-history.test.ts electron/main/history/session-history.test.ts electron/main/labels-catch-up.test.ts electron/main/labels-note.test.ts electron/main/save-away.test.ts electron/main/long-write.test.ts electron/main/found-reload.test.ts electron/main/open-offload.test.ts electron/main/workspace-jobs.test.ts` passes, with no other assertion changed. Typecheck passes.

Commit: `fix(role): the role passes in phases, History's hand-over and the taker's read in child processes (E103)`.

### Step 4: the taker reads no file it already holds

In `workspace-session.ts`:

- **`ready`:** in the loop over `tenure.files`, a path whose record differs from the named blob calls `watchSoon(0)`, and `ready` returns `false`. Remove `blobInFolder` if nothing else uses it.
- **`took`:** remove the loop that reads `from.files`. Call `takeNamed(new Map(), …)` so the trash part still runs.

Test, in `writer-role.test.ts`: `'the computer taking the role reads no file it took as written already'`.
- The folder holds `home.org` and one Library month.
- `a` edits a page in the month, and `b` takes it as named.
- With `vi.spyOn(LastWritten.prototype, 'write')`, `typeOn(b, NOTE, …)` until `b` writes the files.
- No call names `library/…`. On main, `took` writes it again.

Check: the step 3 command passes.

Commit: `fix(role): the computer taking the role reads and copies no file its index holds as named (E103)`.

### Step 5: only your writes move the role

1. **`services/activity-channels.ts`:** add `export function isGesture(channel: string, args: Record<string, unknown>): boolean`, as decision 11 lists, with a comment on the reason.
2. **`ipc/graph-changed.ts`:**
   - `asWindow(webContentsId, fn, gesture = true)` keeps the flag in a module variable `gesturing`, saved and restored like `current`.
   - `inWindow()` returns `current !== null && current >= 0 && !taking && gesturing`.
   - Update the doc comment.
3. **`ipc/index.ts`:** both `asWindow(event.sender.id, …)` calls pass `isGesture(channel, given ?? {})`. The large write's slices keep the default.

Tests (each fails on main):
- **`services/activity-channels.test.ts`:**
  - `isGesture('update_block', …)` is true; `get_or_create_today` is false; `save_graph_places` is false with `whole: true` and true without it; `clear_graph_positions` is true.
  - Every channel in `ipc/registry.ts` gets an answer.
- **`writer-role.test.ts`:** `'a computer whose window opens today's page leaves the role where it is'`.
  - `asWindow(1, () => getOrCreateToday(ctxOf(b)), false)`.
  - Wait 1,500 ms: `a` still writes.

Check: `pnpm test:guarded electron/main/services/activity-channels.test.ts electron/main/writer-role.test.ts electron/main/ipc/failure.test.ts` passes, and typecheck passes.

Commit: `fix(role): a page Aleph makes as a view opens moves no role; only your writes do (E103)`.

### Step 6: measure "after"

Build into `$SCRATCH/release-after` as in step 1, with the model moved out into `$SCRATCH/models-out-after`.

Run the probe with `PROBE_ONLY=note,role-there,role-back` on all five `grown-h-*` folders, label `e103-after-<size>`.

Then run the whole take probe once at 100k (label `e103-after-100k-all`), to check the existing takes.

### Step 7: the documents

- **`docs/engine.md`, Devices in step:**
  - Describe the role's hand-over in phases: writing, sealed versions, done.
  - Describe the taker's version check in the background, and that only your writes move the role (`isGesture`).
  - Amend "Anything that writes the folder's shared files asks `role.writing` first" with the one exception: the hand-over's bundle, written while the tenure is open and its files sealed, moved into the folder only while the tenure still holds.
  - Add `role.test.ts` to the tests the area names.
- **`docs/engine.md`, History:** a computer takes the role once it holds that version, read in a child process while the role waits.
- **`docs/efficiency-audit.md`, E103:**
  - Mark it fixed, with its commits.
  - Add the cause as found above, with the correction that the fetch ran on the main process.
  - Add the before and after table at five sizes.
  - Add the inferred two-minute yield, and whether "before" confirmed it.
- **`docs/efficiency-audit.md`, new E109:** "Each hand-over writes the month's History bundle whole and the taker reads it whole". The numbers: 1.9 GB, 8 s of git to write it at a million; 967 MB and 39.6 s to read it at 500k; and iCloud's upload of it. Fix direction: a bundle a write, holding only what no bundle in the folder holds.
- **"The probe's own gaps":** `held` can miss a block that the inspector's reset lands in. The take probe's own timer is the measure for two computers.
- **`docs/testing.md`:** in the take probe's row, add the two slugs, `--history 100` for them, and their times from step 6.

Commit: `docs: E103 fixed, the role's hand-over in phases; E109 filed`.

The main session merges the branch onto main, removes the worktree and deletes the branch (`docs/testing.md`, Working in a worktree), and deletes the `grown-h-*` folders.

## 4. Verification

**Tests that fail before the fix** (written with the change, each run once on main's code to see it fail):

| Test | File | Before |
|---|---|---|
| The hand-over's bundle lands after the call returns, and is named | `history/workspace-history.test.ts` | the bundle exists when the call returns |
| A hand-over its tenure no longer holds leaves the copy | same | no such parameter |
| A version's check answers at once | same | `holdsVersion` fetches while the process waits |
| `follow` after the commits asked before it, and at quit | same | moves at once |
| The four phase cases | `document/role.test.ts` | the hooks have no `handOver` |
| The role passes with slow git, under 250 ms each way | `writer-role.test.ts` | 1,000 ms or more each way |
| The taker reads no file it holds | `writer-role.test.ts` | `took` writes the month's copy again |
| Today's page moves no role | `writer-role.test.ts` | the role moves to `b` |
| `isGesture` | `services/activity-channels.test.ts` | no such function |

**Commands, run the project's way** (`docs/testing.md`), in `packages/desktop` of the worktree, under the lock:

- `pnpm test:guarded` with every file named in steps 2 to 5: all pass (a few minutes).
- `pnpm --filter @aleph/desktop typecheck`: passes.
- The full unit suite is not run: it waits for EA15's end, after asking.
- No e2e spec: nothing in the window changes. The probes are the end-to-end check.
- The probe runs of steps 1 and 6.
  - Estimates: about 6 to 8 min each at 28k to 100k with `PROBE_ONLY`, about 15 to 20 at 500k, and about 30 to 40 at a million (two opens of a million and the peer's join); about 15 for the whole probe at 100k. Write down the real times.
  - Expected after: every line of the table below.

**Targets, as the take probe checks them** (`audit/results/e103-after-<size>-takes.json`, cases `role-there` and `role-back`):

| Size | Today | Longest hold, each computer, gesture to "writes the files" | `devices` scope's git | Main heap | Hand-over's time |
|---|---|---|---|---|---|
| 28k | not measured (step 1 measures 100k) | 250 ms or less | none | before's +50 MB at most | before's +5 s at most |
| 56k | not measured | 250 ms or less | none | same | same |
| 100k | measured in step 1 | 250 ms or less | none | same | same |
| 500k | taker about 42 s (fetch 39.6 s), yielder 2.1 s | 250 ms or less | none | same | same |
| A million | yielder 8.4 s, first computer's yield about 2 min (inferred) | 250 ms or less | none | same | same |

The probe also checks:
- `roleAtJoin` is `stayed` at every size;
- `git` runs under `history-handover` and `history-read` alone;
- the whole probe at 100k shows each existing take within 10% of 2026-11-27's numbers (E21's table).

Holds after `tookAt` are E77's and E78's and are reported under those entries. Times are read on a quiet Mac: run a size again before calling a time past its line a regression.

## 5. Risks and stop conditions

Stop and report, with the run's file and the log lines, when any of these happens:

- A test of step 2 to 5 passes on main's code: it proves nothing. Find another observable before going on.
- The `writing` phase never ends in a test or a probe: a save, a catch-up or a reload is still owed after a minute with nothing typed. Report which flag stays set. Do not add a cap to it without the main session's word.
- Either computer's History is on two lines after a hand-over (`merge-base --is-ancestor` fails both ways, or a new `refs/kept/` appears) where main kept one.
- A bundle moved into the folder after its tenure ended, seen as the month's bundle stamp changing after "gives the files".
- A record and its `written/` copy are found written apart in any path that step 4 relies on. Then `ready`'s trust in the record does not hold.
- After the fix, a hold past 250 ms before `tookAt` that is none of E77, E78 or the reader's whole read. Profile it with the probe's `.cpuprofile` and report it before changing anything more.
- "Before" at a million does not show the first computer's yield holding (the inference above). Report what it showed. The fix stands either way.
- E107's or E84's work landed on main meanwhile and conflicts in `workspace-session.ts`, `take.spec.ts` or `GraphView`'s `whole` flag: merge, and stop if the merge changes either plan's behaviour.
- The two sessions of a million run the Mac out of memory: report the size and the free memory, and measure 500k alone.
- A grow with `--history 100` at a million fails or takes over an hour: report it, and measure with the history it made.

## 6. Open questions

None. Every choice above follows the rules already set for the role (EA13: the Mac in use, a gesture is your write) and for EA15b's large work (in steps, off the main process).
