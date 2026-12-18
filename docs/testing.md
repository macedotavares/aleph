# Running tests and builds

How every session and every subagent tests Aleph, builds it, and treats the
user's running copy. CLAUDE.md points here; read it before running a test,
building the app, or touching the app the user has open. The routine is the
one sessions have kept since 2026-11-04. Written down on 2026-11-19, when
backlog items started going to subagents, so the routine holds for every one
of them. A rule here comes from a crash or a lost hour, named beside it.

## The routine

1. **A change lands with the tests that hold it.** A bug with a test that
   fails before the fix. A write path or a gesture joins the walk tests
   `docs/engine.md` names for it (the writer, the change sets, the kept lists and
   searches, the document, the reload). Behaviour the user sees gets an e2e
   spec in `packages/desktop/e2e/`; the phone's logic a test in
   `packages/mobile/AlephTests/`.
2. **Unit tests: the files a change touches,** through the guard, in
   `packages/desktop`:

   ```
   pnpm test:guarded <test files…>
   ```

   Never plain `pnpm test` or `vitest run`: that runs the whole suite with
   no guard (below, Memory).
   Coverage is `pnpm test:guarded <files> --coverage`, off otherwise.
3. **The full unit suite: once a stage, at its end, after asking the user.**
   `pnpm test:guarded --full` runs it on one worker. Never two full runs in
   a row. Beside it, before the stage's tag, the packaged-app spec
   (`e2e/packaged-app.spec.ts`: the windows' settings, the CSP, the fuses)
   runs against the stage's scratch build, as item 4 runs a spec (the user's
   answer of 2026-12-08, macedotavares/aleph-backlog#1434, in place of a run
   in GitHub Actions). It takes under a minute, and a failure holds the tag.
4. **E2E specs: against a build kept in the scratchpad** (below, The
   user's Aleph), the specs that cover the change, `--workers=1`. The full
   e2e suite runs only when the user asks for it.
5. **Say how long a run takes before starting it**, from the table below,
   and give the time left from its log when asked.
6. **The work done, the user's Aleph runs it.** For anything the user can
   see on the desktop, the session that did the work quits the user's
   Aleph, packages, opens it again, and checks its start time (below). A
   subagent never does this: the session that briefed it does.

| Run | Takes |
|---|---|
| Desktop unit suite, whole (~3,400 tests, one worker) | ~15 min (932 s on 2026-11-26) |
| A few touched unit files | seconds |
| A scratch build for e2e | ~1 min |
| One e2e spec file | 5–30 s |
| ~10 specs (~55 tests) | ~3 min |
| Full e2e suite (~700 tests) | ~40 min |
| `pnpm package` | ~25 s |
| The rename probe (`AUDIT_SPEC=rename.spec.ts pnpm efficiency`) at 28k, 56k, 100k | ~8, 12 and 35 min; up to 25 and 34 min at the first two while the semantic index's first build is slow (the probe waits 30 min for it at most). With the build's model set aside and `AUDIT_INDEX_MINUTES=0`, on a folder grown with `pnpm grow-workspace` alone (no History, seconds to grow): ~4, 7.5 and 12 min at 100k, 500k and a million (2026-11-28). A million needs the phone's snapshot off until E86's limit is built: it runs the main process out of memory as the first open settles |
| The large-write probe (`AUDIT_INDEX_MINUTES=0 AUDIT_SPEC=large-write.spec.ts pnpm efficiency`) at 28k, 56k, 100k | ~10 min each (9.5, 9.6 and 10.3 on 2026-11-22). It runs with the scratch build's model set aside (`Contents/Resources/models` moved out of the bundle), so search by meaning is off. With `AUDIT_INDEX_MINUTES=0` the harness refuses a build that still holds it (E108): a second build into the same folder can keep it, when the move finds a model already where it goes |
| The outside-reload probe (`AUDIT_INDEX_MINUTES=0 AUDIT_SPEC=outside-reload.spec.ts pnpm efficiency`) at 28k, 56k, 100k | ~10 to 11.5 min each (10.1, 10.6 and 11.4 on 2026-11-25), the two cases found by a save's timer among them since EA15b part 4b; `PROBE_PENDING=0` leaves them out. It runs with the scratch build's model set aside, as the large-write probe does. `PROBE_PAGE=1` adds a page made outside; alone (`PROBE_ONLY=page`) it takes ~3 min |
| The long-lists probe (`AUDIT_INDEX_MINUTES=0 AUDIT_SPEC=long-lists.spec.ts pnpm efficiency`) at 28k, 56k, 100k | ~3 min each (2.9 and 3.0 at the first two on 2026-11-22; 100k not run yet). It runs with the scratch build's model set aside, as the large-write probe does, on a folder grown with `pnpm grow-workspace … --long-list <rows>`, which adds the page of rows in your order the probe opens |
| The Library filter's probe (`AUDIT_INDEX_MINUTES=0 AUDIT_SPEC=library-filter.spec.ts pnpm efficiency`) at 28k, 56k | ~8 min each (8.2 and 8.4 on 2026-11-25, most of it the harness's waits for quiet; 100k not run yet). It runs with the scratch build's model set aside, as the large-write probe does, on a folder grown with `pnpm grow-workspace` alone |
| A day's Template search (`AUDIT_INDEX_MINUTES=0 AUDIT_SPEC=day-template-search.spec.ts pnpm efficiency`) at 100k | ~7 min (6.7 on 2026-12-16, with #1587's steps 7 and 8 and their set-up of 2,000 rows), the folder grown with `pnpm grow-workspace` alone, the scratch build's model set aside |
| The relaunch probe (`AUDIT_INDEX_MINUTES=0 ALEPH_AUDIT_PROFILE=1 AUDIT_SPEC=relaunch.spec.ts pnpm efficiency`) at 28k, 56k, 100k, 500k and a million | ~5.5 min each at the first three (5.1, 5.3 and 5.6 on 2026-11-27, and again on 2026-12-02), 10.3 min at 500k and 17.4 at a million (2026-12-02, the grow a few seconds and about a minute, each size alone on the Mac, `AUDIT_OPEN_MINUTES=30` at a million): a first open, then five launches on the kept index, the main process profiled from its start. It runs with the scratch build's model set aside, as the large-write probe does, on a folder grown with `pnpm grow-workspace` alone. `PROBE_ONLY=quiet` stops after the two quiet launches |
| The budgets (`AUDIT_APP=… pnpm test:budgets`), on the two workspaces | ~55 min (about 26 a workspace on 2026-11-27, once the local graph goes quiet; 31 while it waits five minutes), with a scratch build whose model is set aside; `--read` checks the last two runs again in seconds, with no app |
| One step of the catalogue alone (`AUDIT_ONLY="<step name>" AUDIT_PEER=0 AUDIT_SPEC=gestures.spec.ts`, with the scratch build and its model set aside) | ~2 min for Cancel's step on a budget workspace (1.9 min at 9,847 and 28,397 blocks, 2026-12-04), most of it the open, the two restarts and the close. The other steps are skipped; set-up that is no step of its own still runs |
| The take probe (`AUDIT_INDEX_MINUTES=0 AUDIT_SPEC=take.spec.ts pnpm efficiency`) at 28k, 56k, 100k | ~16, 16 and 14 min (16.0, 16.2 and 13.7 on 2026-11-27), 10 of them the harness's waits for quiet, which two sessions on one folder never give it (E80): a second session joins the folder and takes six changes the first writes. It runs with the scratch build's model set aside, as the large-write probe does, on a folder grown with `pnpm grow-workspace` alone. `PROBE_ONLY=note,tag-100,tag-400,paste,trash,tag-delete` picks takes (one alone at 100k takes ~3 min), and `PROBE_PROFILE=0` leaves the profiler off. The role passing each way (E103), `PROBE_ONLY=note,role-there,role-back`, runs on a folder grown with `--history 100`: 8.5, 5.4, 18.5 and 17.2 min at 28k, 56k, 100k and 500k (2026-12-01), most of it the harness's waits for quiet; the grow itself 38 s, 58 s, 95 s and 7.4 min. At a million the grow with `--history 100` takes 18.5 min (2026-12-03; before #168's fix it ran node's 4 GB heap out after 50 versions). The whole probe with the two cases at 100k: 36.2 min |
| The devices probe (`AUDIT_INDEX_MINUTES=0 AUDIT_SPEC=seed-and-rejoin.spec.ts pnpm efficiency`) at 10k, 100k and a million | 0.9, 2.4 and 25.3 min (2026-12-07); the whole run with its build and grows 29 min: a first computer seeds and writes the base, a new one joins it, a third seeds apart and joins again (#1368). It runs with the scratch build's model set aside, on folders grown with `pnpm grow-workspace` alone; `PROBE_WAIT_MINUTES` bounds each wait; its runner is in `docs/plans/save-path-timings.md` |
| Phone app's unit tests (simulator) | ~1–2 min with the build |
| In the cloud: readying a container (`cloud-build.sh`) | ~1.5 min |
| In the cloud: the desktop unit suite, whole (3,213 tests on 2026-11-24), one worker | ~37 min |
| In the cloud: the full e2e suite (999 tests on 2026-11-24), one runner | ~2 h at ~7 s a test; two runners side by side, ~1.5 h |

## In the cloud

Since 2026-11-24 (the user's word), a run that checks what Aleph does can go
to a Claude Code session in the cloud, and a run that times it stays on the
Mac. The cloud's machine is a Linux container: 4 x86 cores of a server shared
with other tenants, and 16 GB. Pass or fail and every count (statements, rows
read, files written, tries, `apart: 0`) mean there what they mean on the Mac.
Its times don't: Aleph's parser and SQLite moved 10 to 20% between runs a
minute apart, single runs up to 1.8×, and the host took CPU away in every
run (measured 2026-11-24). A quarter second is judged on the Mac.

So a unit test that holds the work's speed to a bound in milliseconds
writes the bound as `onTheMac(ms)` (`test-support/on-the-mac.ts`): the
bound on the Mac, none anywhere else, where the test's counts still hold
(since 2026-12-03, macedotavares/aleph-backlog#1268). A bound that tells two
behaviours apart by far more than a machine's speed, such as git taking a
second against the 250 ms the process may be held, stays as it is, and so
do `flatBetween`'s ratios.

| In the cloud | On the Mac |
|---|---|
| Unit tests: touched files, and the full suite | Every timing: the probes (`pnpm efficiency`), `pnpm test:perf`, anything judged in milliseconds |
| `pnpm typecheck`, and the other packages' tests | The e2e specs Linux can't check (below) |
| The deeper walks | The user's Aleph, packaged and relaunched |
| E2E specs, on a Linux build | The phone and the simulator |
| The formula oracle, `pnpm oracle` in `packages/shared`: LibreOffice is installed there | The Inbox: `pnpm backlog` reads the workspace in iCloud |

The backlog itself, the issues of `macedotavares/aleph-backlog`, is reached from
both with `gh api` (`docs/backlog.md`).

The rules above hold there too, the guard and the routine's steps among them,
but the Memory section and the measuring lock are the Mac's: a cloud run
never waits for either. A run moved to the cloud frees the Mac's one lane for
the probes.

**Readying a container**, once a session, about a minute and a half:

```
bash packages/desktop/scripts/cloud-build.sh $SCRATCH
```

It installs (`ONNXRUNTIME_NODE_INSTALL=skip`: the proxy cuts off
onnxruntime's CUDA add-on), builds, and packages a Linux build into the
scratchpad with no native rebuild (better-sqlite3's N-API prebuild loads in
Electron as it is). Unit tests then run as on the Mac, with Node 24 first on
the `PATH` (`export PATH=/opt/node24/bin:$PATH`): the container's default is
22, which has no `Float16Array`. The script also installs gitleaks and osv-scanner (pinned versions,
checked against their release's SHA-256) so the commit hook's secrets scan runs
in the cloud; when `/usr/local/bin` is not writable it prints a
`QUALITY_TOOLS=` line to export before committing, and a download the proxy
refuses is a warning. E2E specs run under a virtual display; on
Linux the harness shows the window (a hidden one paints no frame) and turns
on Chromium's software WebGL (the container has no GPU):

```
cd packages/desktop
env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/linux-unpacked/aleph \
  xvfb-run -a -s "-screen 0 1440x900x24" \
  node_modules/.bin/playwright test e2e/<spec>.ts --workers=1 --trace off
```

The specs press `ControlOrMeta` where the Mac's Cmd is meant: Cmd on the
Mac, Ctrl on Linux, as the app reads them. A new spec does the same.

**What Linux can't check.** The specs of these run on the Mac. The first
run's 68 failures of this kind are listed by test in
`docs/archive/cloud-runs/2026-11.md` (the first run), so a later run reports
only what's new.

- The key names the app shows: Linux shows its own, not ⌘ ⌥ ⇧.
- Keys the two systems read otherwise: Cmd+arrows go to a line's ends on the
  Mac and by word on Linux, and Option+arrows, Alt+Backspace, a character
  typed with Option and Ctrl's Emacs keys are the Mac's.
- Drawing measured in pixels: the virtual display draws at 1× where the Mac
  draws at 2×, with Linux's fonts and software WebGL. Ink, the caret,
  corners, a row's layout.
- Timings: a spec bound in milliseconds runs over on the slower machine.
- The system's appearance (`theme-switch.spec.ts`), the window's material,
  the traffic lights, `chflags`, Location Services, the global key.
- The file watch: FSEvents on the Mac, inotify on Linux. A reload's spec
  passing on Linux says the reload is right, not that the Mac's watch
  delivers what it expects.
- File names that differ only in case: the Mac's disk ignores case, Linux's
  doesn't.
- Search by meaning, the Map's built-in world and the spell checker's
  dictionaries: the container can't fetch the model, the tiles or the
  dictionaries (huggingface.co, OpenFreeMap and redirector.gvt1.com are
  refused), so the build has none of them.

**The results reach the Mac through git.** A cloud session commits on its
branch and pushes it. Each run is a row in `docs/cloud-runs.md`, which keeps
the current month (earlier months are in `docs/archive/cloud-runs/`): the date,
the commit, what ran, how long it took, what passed, and each failure with
whether it is Linux's alone. A result holds for its commit: after a merge or
a change, run it again. The Mac's session merges the branch
(`git fetch origin <branch> && git merge FETCH_HEAD`), reads the rows, and a
stage's write-up names the cloud's runs beside the Mac's.

**A failure only the cloud shows** is checked on the Mac before anything is
changed for it: the same spec, on the Mac's build. A failure the Mac shows
too is a failure.

## On every push

Since 2026-12-03 (the user's word, macedotavares/aleph-backlog#1248), GitHub
Actions runs the unit tests of desktop, org, shared and api on every push to
main: `.github/workflows/unit.yml`, on GitHub's Linux machine, as a user other
than root. It reports and blocks nothing: no check is required, and a red run
stops no merge. It changes nothing above: a change still lands with the tests
that hold it, run before the commit.

- **What runs.** A fresh install with no build, then each package's suite,
  desktop's with two workers and a minute a test before it times out,
  since every timing is the Mac's.
- **When.** A push to main that changes anything outside `docs/`, or
  `docs/quality/` and `docs/dependencies.md`, which the tests read. One run
  at a time: a push during a run waits, and only the newest waits. Actions ›
  Unit tests › Run workflow runs it by hand.
- **Reading a run.** Its summary lists each failed test and each file that
  did not load, the failures are annotations on the commit too, and
  desktop's JSON report is kept 14 days as the artifact `unit-desktop`:

  ```
  gh api "repos/macedotavares/aleph/actions/workflows/unit.yml/runs?per_page=1" \
    --jq '.workflow_runs[0] | {status, conclusion, head_sha, html_url}'
  ```

- **What it costs.** The repository is private, so each run spends the
  account's Actions minutes for as long as it runs. The first run (e69ee46,
  2026-12-03) took 20 minutes in all: the install 23 s, desktop 19 minutes
  on two workers, the other three packages 23 s. Its summary names the
  cores the machine had. The rehearsal in the cloud's container, as a user
  other than root, took 25 minutes for desktop on four cores, at 2.7 GB at
  most.
- **What it got wrong.** The first run was red with nothing broken: one
  timing asserted off the Mac (72 ms against 50, now `onTheMac`, In the
  cloud above), and vitest's `Timeout calling "onTaskUpdate"`, which names
  no test (Memory, below). Both were fixed on 2026-12-03
  (macedotavares/aleph-backlog#1268).
- **A machine's speed.** GitHub's machine is not the same from run to run:
  run 4 (2026-12-03) ran the heavy files about twice as slow as run 1, and
  two of outline-edit's walks passed the bounds they set themselves, which
  the job's minute a test doesn't reach. A test that sets its own bound in
  time gives at least twice what it took on the slowest run seen
  (macedotavares/aleph-backlog#1296); a run's JSON report has each test's
  time.

### A red run

Since 2026-12-08 (the user's word), a Claude session, on the Mac or in the
cloud, sees each red run and acts on it before other work. Before this rule,
51 red runs went unread from 2026-12-04 to 2026-12-07.

- **Who sees it.** A scheduled cloud session, "Unit tests on GitHub: the
  morning check", reads the latest finished run on main each day at 03:41
  UTC (the scheduled task's prompt points here). Once
  macedotavares/aleph-backlog#1453 is built, the board's hook shows a red
  run at every session's start too, on the Mac and in the cloud.
- **While GitHub starts no job** (a billing or spending-limit stop), nothing
  else runs the whole suite between a stage's ends: the Mac runs a change's
  own test files. So the morning check runs it itself, `pnpm test:guarded
  --full` on main's head, about 40 minutes. It skips the run when main hasn't
  moved since its last one. It writes the result, with the commit, as a
  comment on the open note that names the stop, and a failure is a red run
  like GitHub's.
- **Who takes it.** The first session that meets a red run no note names,
  before other work. It posts the note first:
  - a `report`, `for:any`, titled `Red run: unit tests on GitHub, run <id>
    on <short sha>`;
  - the run's link;
  - one line for each failing test, each with its checkbox.

  The failing tests are the run's annotations:

  ```
  j=$(gh api repos/macedotavares/aleph/actions/runs/<id>/jobs --jq '.jobs[0].id')
  gh api "repos/macedotavares/aleph/check-runs/$j/annotations?per_page=100" \
    --jq '.[] | select(.annotation_level=="failure") | "\(.path):\(.start_line) \(.message)"'
  ```

  A failing test an open note already lists gets a comment on that note,
  not a line of its own.
- **Each failure.** The session runs the test here with `pnpm test:guarded
  <file>`, then:
  - **It fails here too.** The session fixes it, with the test that holds
    it. If an open `working` note holds the file, it asks on that note
    instead.
  - **It passes here.** The test hangs on the machine's speed, which "A
    machine's speed", above, says to fix. Seen in one run, it stays a line on the note.
    Seen in a second run, it is filed as a `bug` item, or added to the item
    already open for it.
  - **It is a gate's own test failing on the gate's data** (a protected
    file). It is handed to the gates session, on its working note.
  - **The job never started** (a billing or spending-limit stop). The
    session posts one `for:any` note naming it for the user, unless one is
    open already.
- **When the note closes.** A line is ticked when it is fixed (with the
  commit), filed (with the item) or handed on (with the note). The note
  closes when every line is ticked, or at the next green run, which ticks
  whatever is left.

## Memory

The Mac has 16 GB and often only ~3.5 GB free. On 2026-10-05 a random-walk
test hit a loop (2.8 GB in six seconds) and the whole Mac crashed; on
2026-11-04 two full runs back to back peaked at 3.2 and 3.6 GB and failed
nine tests on timeouts alone. So:

- `pnpm test:guarded` (`packages/desktop/scripts/vitest-guarded.sh`) gives
  each process a 2 GB heap, runs two workers (one with `--full`), and
  stops the run once its own processes pass 2.5 GB (3.5 GB with `--full`).
  It counts only the processes it started, and a second guarded run waits
  for the first, so two sessions never stack runs. Its lock is
  `/tmp/aleph-vitest-<uid>.lock`, the same under any `TMPDIR`.
- A killed vitest leaves its workers alive (`node (vitest N)`, 0.5–0.9 GB
  each); the guard kills them with it. Never `pkill` every vitest on the
  Mac: another session's run is among them.
- better-sqlite3 frees a statement's memory only when the process yields:
  a synchronous test loop shows memory climbing that the app never sees.
  Yield (`await new Promise(r => setImmediate(r))`) every ~100 iterations
  before calling it a leak. A yield alone may not be enough: the statements'
  handles are small, so V8 can put off the collection that frees their
  native memory while the process grows by gigabytes. A long walk calls
  `letGo()` (`test-support/let-go.ts`, a yield and a forced collection)
  every 10 steps: it took `outline-edit.test.ts` from past the guard's
  2.6 GB to under 1 GB (2026-11-21).
- vitest goes from one test to the next without a turn of the event loop,
  and its calls to the main process time out a minute after they are sent:
  tests that each work for seconds without yielding, run one after another,
  fail the run with `Timeout calling "onTaskUpdate"`, naming no test
  (2026-12-03: 144 s across `reload.test.ts`'s tests in the cloud, before its split into `reload-plan.test.ts`, `reload-files.test.ts` and `reload-parts.test.ts`).
  `test-support/turn-between-tests.ts` turns the loop after every test, in
  both projects, so only a test alone can hold its worker: one that works
  for more than half a minute yields as the walks do.
- A 100,000-block load doesn't fit under the guard: measure at 25,000 and
  50,000 and extrapolate. Large measures go through `pnpm efficiency`
  (`docs/efficiency-audit.md`).

## The user's Aleph

The user runs the packaged dev build, `packages/desktop/release/mac-arm64/Aleph.app`
(shown as "Aleph Dev", bundle id `com.aleph.desktop.dev`, data in
`~/Library/Application Support/Aleph Dev`). The release channel, the signed
"Aleph" he installs from `Aleph.dmg` (`com.aleph.desktop`, data in
`Application Support/Aleph`), can run beside it
(`docs/plans/test-releases.md`, Two channels).

- **Never package into `release/` while the user's Aleph runs.** Packaging
  rewrites the bundle the running app reads from: on 2026-11-17 a test
  build swapped its `app.asar` and the next search crashed Aleph; on
  2026-11-19 a package under it crashed it again. Every test build goes to
  the scratchpad:

  ```
  cd packages/desktop
  node_modules/.bin/electron-vite build && \
  node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) \
    --config.directories.output=$SCRATCH/release
  env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph \
    node_modules/.bin/playwright test e2e/<spec>.ts --workers=1
  ```

  `$SCRATCH` is your own scratchpad. `launchWith(org, { env })` passes a
  test's own variables to the app.
- **A script you write in a scratchpad takes a name of its own**: its
  purpose's or its session's (`probe-e107-take.mjs`, `bisect-1489.sh`),
  never a bare `probe.mjs` or `run.sh`. Two sessions can share one
  scratchpad, and on 2026-12-02 a second session's script replaced the
  first's in the middle of E107's measuring run (macedotavares/aleph-backlog#160).
- **A spec builds from the harness** (test audit EA13, EB11, EC12): a
  fixture's drawers and headings from `test-support/org-headings.ts`
  (`drawer`, `heading`, and `madeAt` for a fixture whose times are read),
  its rows found with `e2e/rows.ts`, a block trashed and the Trash emptied
  with `e2e/trash.ts`, a search node opened and its results read with
  `e2e/search-panel.ts`, and the value fixtures' pane with
  `e2e/value-cells.ts`. A spec writes its own only for what none of them
  does.
- **`env -u ELECTRON_RUN_AS_NODE`** before every e2e run and every `open` of
  the app: the VS Code host exports it, and the app then starts as plain
  Node ("bad option: --user-data-dir", or no window at all).
- **Stop a test's app by its pid**, the process whose path is in your
  scratchpad. Never by bundle id (`tell application id "com.aleph.desktop.dev"
  to quit`): every dev build shares it, the user's included.
- **Rebuild and relaunch the user's Aleph** at the end of desktop work, in
  this order: check its pid is alive, quit it
  (`osascript -e 'tell application id "com.aleph.desktop.dev" to quit'`), wait
  for the pid to go, `pnpm package`, then
  `env -u ELECTRON_RUN_AS_NODE open release/mac-arm64/Aleph.app`, and
  confirm the new process started after the build
  (`ps -p <pid> -o lstart=`). A build kept apart for e2e never reaches the
  user's window.
- **Check the app icon before every package for the user** (his
  instruction, 2026-11-20: he changes it often). The icon is his Icon
  Composer file, `packages/desktop/build/icon.icon`, which he saves in
  place. `git status packages/desktop/build/icon.icon` shows a change of
  his: commit it alone, by path (`chore(icon): … as Icon Composer saved
  it`), since `pnpm package` compiles whatever the folder holds. After the
  package, check the bundle carries it
  (`xcrun assetutil --info release/mac-arm64/Aleph.app/Contents/Resources/Assets.car`).
  The Dock shows a new icon only after `killall Dock`, which restarts his
  Dock: say so, and leave it to him. The phone's build compiles the same
  file.
- **To tell whether a failure is older than a change**, run the same tests
  on the last commit: `git worktree add $SCRATCH/wt HEAD`, each package's
  `node_modules` symlinked in; remove the worktree after.

## The budgets

`pnpm test:budgets` (EA15c, `docs/plans/ea15-the-budgets.md`) runs the efficiency catalogue (`audit/gestures.spec.ts`) on two workspaces and holds every gesture to its ceilings in `audit/budgets.json`: its IPC calls and round trips, its statements, the files and bytes it writes into the folder, its renders; no statement reading a large table whole; no count growing with the workspace without a reason the file names; its answer and the main process's longest hold under 250 ms; each process's heap, carried to a million blocks, under the ceiling the file names. Run it by hand before a release, on the Mac, under the measuring lock while EA15 runs. Nothing in the build or a deploy runs it.

- **The workspaces**, once on a Mac: `pnpm test:budgets --workspaces` copies showoff (`--from <folder>` names another) without its History, devices, document, snapshot, assets and captures into `~/.aleph-budgets/small`, and grows it to about 28,000 blocks in `~/.aleph-budgets/grown`. They stay as made. They hold your notes: never in the repository, never in iCloud. Made again (`--again`), every ceiling is set again with them.
- **The build**: as for e2e, in your scratchpad, with `Contents/Resources/models` moved out of the bundle so search by meaning is off. The runner refuses a build in `release/`, and one holding the model.
- **A run**: `env -u ELECTRON_RUN_AS_NODE AUDIT_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph pnpm test:budgets`. Exit 0: every gesture inside its budget. Exit 1: the list of what passed a ceiling, each with its rule. Exit 2: a run could not be made. `--read` checks the last two runs again (`audit/results/budget-small.json` and `budget-grown.json`).
- **A gesture added to Aleph** joins the catalogue and gets its budget in the same commit: run the budgets with `--set`, write the reason of any count that differs between the sizes, and say in the commit why each ceiling that moved did. The suite fails a gesture with no budget.
- **A ceiling that moved** after a change: `--set` writes every ceiling from the two runs and keeps every reason; the commit's message names each ceiling that rose and why. A count under its ceiling is printed as a note; lowering the ceiling is the next `--set`'s.
- **Some gestures alone**: `--set --only "<gesture>" [--only "<gesture>"]…` (a flag for each, since a name can hold a comma) writes those gestures' ceilings from the two runs and leaves every other entry as it is; with `--read` it reuses the last two runs. It refuses a name neither run measured. FX2's formula gestures were set this way (2026-12-09), with the rest of the file past its ceilings and left for investigation.
- **Cancel's step has its own launch.** It restarts the app with `ALEPH_SLICE_MS=0` and `ALEPH_SLICE_PAUSE_MS=1000` (a row a slice, a second between two), deletes the tag on the most rows, presses Esc at the first progress line, and starts the app again as it was (`restart` in `audit/harness.ts`), then shows the Notebook once, unmeasured: a started window has to ask again about rows the run's first steps had shown it, which put 15 calls into "leaving the Graph" (backlog #1629). The first save after the restart still renders the whole trash file, as every first save after a launch does: "a note beside the Map" carries it. Its cancel lands after about three slices at every size, so its counts are the same at both and the step needs no tag on a minimum of rows. One alone: `AUDIT_ONLY="cancel the tag deleted"`, once on each workspace, then its entry is merged into `budgets.json` by hand (a whole `--set` rewrites every ceiling).
- **A time or a heap past its line** on a Mac doing something else: run that workspace again before calling it a regression. Counts don't depend on the load.

## Working in a worktree

When two agents work at once, the one that builds the app works in a git
worktree of its own, so its build never takes the other's unfinished code
(2026-11-20).

- **Start from main.** An agent's worktree begins at the commit the
  session started on, which may be behind: `git merge --ff-only main`
  before changing anything.
- **Dependencies, with no install:**
  `bash packages/desktop/scripts/worktree-deps.sh` from inside the worktree.
  It links each package's `node_modules` to the main checkout's and
  `@aleph/*` to the worktree's own packages. A plain link to the main
  checkout's `node_modules` reads the main checkout's `@aleph` code.
- Tests and builds as above, from the worktree; the scratch build goes to
  your scratchpad. Before `electron-builder` there, set
  `npm_config_user_agent="pnpm/9.0.0 npm/? node/$(node -v) darwin arm64"`:
  without it the builder doesn't see pnpm through the linked
  `node_modules`, packs no dependencies (an `app.asar` of about 38 MB with
  no `app.asar.unpacked/node_modules/better-sqlite3`, where a whole build
  is about 116 MB), and the e2e app hangs at its first test (2026-11-21).
  Check the `app.asar`'s size before trusting a run.
- Run the worktree's own guard (`pnpm test:guarded` there): the script
  runs the package it sits in, so calling the main checkout's by its path
  from a worktree tests the main checkout (2026-11-20, a bisect read wrong).
- **Carrying it over** (the main session): commit on the worktree's branch,
  `git cherry-pick` it onto main, then `git worktree remove --force <path>`
  (it deletes the links alone) and `git branch -D` its branch.
- Set work aside with a commit. The stash is shared by every worktree and
  session.

## E2E specs: what costs a failed run

- `ws.reopen()` deletes `<userData>/workspaces` (the index and what sits
  beside it): a test of anything kept across a launch uses `ws.relaunch()`.
- A tagged node files in the Library: it is written in full under the
  Library, with a link line where it was made. Match both.
- Playwright types an accented letter as text with no keydown, as
  dictation and the emoji panel do.
- Home opens on the page last walked to in it: press `Meta+Shift+.` until
  `.hoist-title` is gone to reach its root.
- Two `.hoist-title`s exist for a moment while a page changes: assert
  `toHaveText([name])`.
- A picker's search takes focus a frame late: expect it focused before
  typing.
- A new Settings page joins the rail's list in `e2e/settings-appearance.spec.ts`.
- `.pill-widget` is wider than its pill: click `.clone-pill` to select it.
- Tabs and rows still moving on a layout spring give a mid-slide
  `boundingBox()`: wait for `transform: none`.
- `.outline-item-row[data-row-block-id=…]` matches Pinned and Recent too:
  scope it to `.app-main`.
- `connections.spec.ts` gives its app a port nothing holds (`freePort`,
  `ALEPH_API_PORT`, since 2026-11-20), so it runs beside the user's Aleph
  with the API on.
- A node in one place outside the Library is no clone: a fixture needing a
  pill or a diamond places it twice outside the Library.
- `locator.click()` scrolls its element into view before the press. On a
  sticky element (the trail's crumbs) that moves the page first, and the
  press can land on what slid under it. Click such an element by
  `page.mouse.click` at its `boundingBox()` centre, as a person does.
- A spec that seeds an unreadable file with `chmodSync(file, 0)` is not
  defined as root, as the cloud runs, since root reads through the mode; it
  leaves out the test with an `if` where the ratchet counts every `test.skip`
  (`e2e/unread-toast.spec.ts`).
- `e2e/online-only.spec.ts` runs only with `ALEPH_E2E_ICLOUD=1` on a Mac
  signed in to iCloud Drive: it makes its workspace in iCloud Drive for 3 to
  7 minutes, waits for the upload, evicts a month, and removes the workspace
  after. Elsewhere it declares no test.
- Marks beside text are held within 0.75 px from pixels
  (`packages/desktop/e2e/ink.ts`), in both themes.
- A spec or a probe quits the app with `quitApp(app)`
  (`packages/desktop/test-support/quit-app.ts`), never `app.close()`.
  Playwright's close sends the quit through the inspector, which Node runs
  inside whatever the main process is running: inside a statement reading
  rows, the final save found the connection busy (2026-11-25).

## The site

The website, `packages/site` (`docs/plans/website.md`), has a small suite
of its own: no database, seconds to run. It runs outside the guard, which
exists for the desktop's memory-heavy suite and runs only there.

```
pnpm --filter @aleph/site test        # units, vitest, seconds
pnpm --filter @aleph/site typecheck   # astro check, 0 errors
pnpm --filter @aleph/site build       # static HTML in packages/site/dist
pnpm --filter @aleph/site test:e2e    # Playwright, Chromium and WebKit, one worker
```

- The e2e builds the site and serves it with `astro preview` on port 4329.
  `SITE_URL=<address>` runs the same specs against a site served
  elsewhere, the live one included.
- Its screenshots, the specimen's light and dark among them, land in
  `packages/site/test-results/`, which the next run clears. So do the
  drawings' (`e2e/drawings.spec.ts`): each drawing in both schemes, the
  frames sampled while each demo plays, and each demo's frames as
  Chromium's screencast drew them, with a `frames.json` of their times to
  join them into a video with ffmpeg.
- WebKit's e2e needs the build Playwright names:
  `pnpm --filter @aleph/site exec playwright install webkit` once.
- `public/og.png`, the picture a shared link shows, is made by hand when
  the mark or the home page's description changes:
  `MAKE_OG=1 pnpm --filter @aleph/site test:e2e og.spec.ts --project=chromium`.
  An ordinary run skips that spec.
- Nothing here touches the user's Aleph.

## The phone

- Build and test in the simulator (`xcrun simctl list devices booted`
  names it; a booted simulator shows no window and takes no focus):

  ```
  xcodebuild -project packages/mobile/Aleph.xcodeproj -scheme Aleph \
    -destination 'platform=iOS Simulator,id=<udid>' -derivedDataPath $SCRATCH/dd \
    -parallel-testing-enabled NO test
  ```

  The tests use Swift Testing: read the `✔ Test run with N tests` line;
  XCTest's "Executed 0 tests" above it is not the count. A crashed test
  host can hang xcodebuild: kill it.
- Pages are checked on a copy of the user's snapshot
  (`.aleph/snapshot.json` copied into `$SCRATCH/ws/.aleph/`, never written
  in the workspace), launched with `-AlephFolder $SCRATCH/ws` and a route
  argument, and screenshot with `xcrun simctl io <udid> screenshot`.
- The user's own iPhone is the main session's to install on, never a
  subagent's.
