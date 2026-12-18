# EA15: the run at a million blocks, the recipe (2026-12-03)

The commands for the run that closes EA15's measuring, in order, for the
session that runs it. What the run must pass, and what each open miss does
meanwhile, is [the finish line](./ea15-the-budgets.md#the-finish-line-2026-12-03)
in [`ea15-the-budgets.md`](./ea15-the-budgets.md). The user named the night:
2026-12-03. The run takes the Mac alone for 5 to 7 hours.

Prepared 2026-12-03 by a Mac session: the grow's fix
(macedotavares/aleph-backlog#168), the rename probe's allowance (#176), and
the million grown once and left in place.

## What the Mac does meanwhile

- **The Mac runs this alone.** No session or sub-agent on the Mac runs a unit
  test, a typecheck, a lint, an e2e spec, a build, `pnpm package`, a probe or
  the budgets while the measuring lock is held: each of them takes the CPU the
  gestures are timed on, and the type-aware lint alone peaks near 5 GB of the
  Mac's 16. Cloud sessions run elsewhere and go on. The test audit's runs
  wait.
- **The user's Aleph stays as it is.** It runs from
  `packages/desktop/release/` and is left open and untouched: no quit, no
  relaunch, no `pnpm package`. The run's build goes to the scratchpad and is
  stopped by its pid, never by the bundle id, which every build shares.
- **The Mac stays awake and on power**, its lid open: `caffeinate -i` holds
  off idle sleep, and a closed lid sleeps a laptop whatever it holds.

## The workspace

Grown on 2026-12-03 with [`scripts/grow-workspace.ts`](../../packages/desktop/scripts/grow-workspace.ts):

| | |
|---|---|
| Folder | `/private/tmp/claude-501/aleph-million/1m` (local, outside iCloud and the repository) |
| Blocks | 1,002,276 in 1,418 files: 107 copies of the Library and the year, 1919 to 2025 |
| History | its last 100 versions, in `.aleph/history/2026-12.bundle` |
| Size | 2.5 GB: about 390 MB of Org, and History's bundle 2.1 GB |
| Grown by | `pnpm grow-workspace --from /private/tmp/claude-501/aleph-million/source --blocks 1000000 --history 100 --out …/1m`, in 18.5 minutes (11:01 to 11:20), under the measuring lock |
| Checked | a scratch build of main at 39b0da20 opened a copy of it with no index and ran the rename probe on it, 11:21 to 11:41: passed, no quit, nothing apart; the folder itself is as grown |

**Its source.** Evalspace started a new History on 2026-12-02 and holds 1,850
blocks since, so the million is grown from the budgets' small copy
(`~/.aleph-budgets/small`, evalspace as of 2026-11-27, 9,851 blocks), the copy
the budgets' two sizes are made from, with evalspace's History of 2026-10-08 to
2026-12-01 beside it (4,015 versions, kept in a scratch copy of the folder
made 2026-12-01). The million is then the third size of the budgets' line,
and its History's last 100 versions run from 2026-11-27 to 2026-12-01. The
source sits beside it, in `/private/tmp/claude-501/aleph-million/source`, and
a copy of it stays in `~/.aleph-budgets/million-source` (53 MB, beside the
budgets' two workspaces, outside the repository and iCloud: it holds the
user's notes), the source of any later million with History.

`/private/tmp` is cleared at a restart. If the Mac restarted before the run,
grow it again from that copy, under the measuring lock, about 20 minutes:

```
cd /Users/migueltavares/Documents/claude/aleph/packages/desktop
caffeinate -i pnpm grow-workspace --from ~/.aleph-budgets/million-source --blocks 1000000 --history 100 \
  --out /private/tmp/claude-501/aleph-million/1m
```

## Times

From the plan's "Time and room" and the runs at a million since:

| Part | Expected | Measured before |
|---|---|---|
| The build, model set aside | 1 to 3 min | |
| Pass 1: the first open, no index | about 10 min | on this folder, 2026-12-03: 613 s, the index rebuilt in the jobs process in 439 s, History's 100 versions read in, the main process held 3.7 s at its longest, with other work on the Mac (load average about 4). 289 s on 2026-11-27, on a folder with less History |
| Pass 1: the catalogue, with the second computer | about 1 hour | 58 min on 2026-11-28 |
| Pass 1: the relaunch on the kept index | about 1 min | |
| Pass 2: the first open, then the semantic index's first build | about 2 hours | 64 min at 500k on 2026-11-27; the plan's estimate, about 2 hours on half the cores |
| Each quit of the app at a million | up to 1.5 min | 79 s for the rename probe's quit on this folder, 2026-12-03 |
| Pass 2: two quiet relaunches | about 10 min | 17.4 min for the relaunch probe at a million, 2026-12-02 |
| The write-up and the clean-up | about 30 min | |

About 4 to 5 hours in all; the plan's 5 to 7 is the room around it.

**Two passes.** The catalogue runs on a build with the search model set aside
(`AUDIT_INDEX_MINUTES=0`), as the budgets and every run at a million since
2026-11-28 do, so its numbers set beside theirs, and no gesture shares the
CPU with the semantic index (E108: a build that kept the model spent 23,681 s
of CPU on the index through a run's gestures). The semantic index's first
build is then measured alone, on a fresh copy, with the model back in the same
build. The plan's single pass would have the second computer build its own
index through the second computer's gestures.

## 0. Before the run, in the session

1. Read the session board's open notes, then post a `working` note: the run
   at a million on the Mac, its start and expected end, and that no session
   runs a test, a build, a typecheck, a lint or a probe on the Mac until the
   report.
2. Check the Mac is free. Each must hold:

   ```
   ls /private/tmp/claude-501/aleph-ea15-measuring.lock   # no such file
   pgrep -fl vitest; pgrep -fl playwright; pgrep -fl electron-builder   # nothing
   pgrep -fl "Aleph.app/Contents/MacOS/Aleph"   # only the user's, under packages/desktop/release/
   df -h /private/tmp                            # 25 GB free or more
   vm_stat                                       # free plus inactive: 4 GB or more
   du -sh /private/tmp/claude-501/aleph-million/1m; ls /private/tmp/claude-501/aleph-million/1m/.aleph/history
   ps -Ao pcpu,comm -r | head -8                 # what else takes the CPU
   ```

3. **What else takes the CPU.** On 2026-12-03 at 11:38, with the probe
   running, macOS's suggestions daemon (`suggestd`) held a whole core, 13
   hours of CPU in its 21 hours up, and Microsoft Teams half of one, on a Mac
   of 10 cores (4 of them performance cores). Anything past 20% that is not the run shares the CPU
   with the gestures it times: ask the user to quit the apps among them
   before he leaves (a session quits none of his apps), and name what was
   left running, with its share, in the result.
4. Note main's commit, `git -C /Users/migueltavares/Documents/claude/aleph rev-parse --short main`:
   the run measures it, and its write-up names it.

## 1. The runner

Save this as `$SCRATCH/million/run.sh`, with `$SCRATCH` the session's own
scratchpad written in. It holds the measuring lock for the whole night, builds
main's commit in a clean worktree in the scratchpad (never `release/`, and
never the main checkout, which other sessions may hold uncommitted work in),
sets the model aside, runs pass 1, puts the model back, runs pass 2, and
stamps every line of every log with the time.

```bash
#!/bin/bash
# EA15's run at a million blocks (docs/plans/ea15-million-run.md).
set -u
SCRATCH=/private/tmp/claude-501/<the session's scratchpad>
REPO=/Users/migueltavares/Documents/claude/aleph
WS=/private/tmp/claude-501/aleph-million/1m
OUT=$SCRATCH/million
WT=$OUT/wt
APP=$OUT/release/mac-arm64/Aleph.app
LOCK=/private/tmp/claude-501/aleph-ea15-measuring.lock
mkdir -p $OUT
stamp() { while IFS= read -r line; do printf '%s %s\n' "$(date +%H:%M:%S)" "$line"; done; }
say() { echo "$(date +%H:%M:%S) $*" >> $OUT/run.log; }

while ! ( set -o noclobber; echo "ea15-million $$" > $LOCK ) 2>/dev/null; do sleep 30; done
trap 'rm -f $LOCK' EXIT
say "lock taken"

# The build: main's commit, in a worktree of the scratchpad, out to the scratchpad.
git -C $REPO worktree add --detach $WT main >> $OUT/run.log 2>&1 || { say "no worktree"; exit 2; }
say "main at $(git -C $WT rev-parse --short HEAD)"
cd $WT && bash packages/desktop/scripts/worktree-deps.sh >> $OUT/run.log 2>&1
cd $WT/packages/desktop
{ node_modules/.bin/electron-vite build &&
  npm_config_user_agent="pnpm/9.0.0 npm/? node/$(node -v) darwin arm64" \
  node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) \
    --config.directories.output=$OUT/release; } 2>&1 | stamp > $OUT/build.log
test -x $APP/Contents/MacOS/Aleph || { say "no build"; exit 2; }
test -d $APP/Contents/Resources/app.asar.unpacked/node_modules/better-sqlite3 || { say "a build with no dependencies"; exit 2; }
say "app.asar $(du -m $APP/Contents/Resources/app.asar | cut -f1) MB"

# Pass 1: the catalogue, the model set aside.
test ! -e $OUT/models-aside || { say "models-aside is there already"; exit 2; }
mv $APP/Contents/Resources/models $OUT/models-aside
test ! -e $APP/Contents/Resources/models || { say "the model is still in the build"; exit 2; }
say "pass 1 starts"
env -u ELECTRON_RUN_AS_NODE AUDIT_APP=$APP/Contents/MacOS/Aleph AUDIT_WORKSPACE=$WS \
  AUDIT_LABEL=1m-finish AUDIT_INDEX_MINUTES=0 AUDIT_OPEN_MINUTES=30 AUDIT_HOURS=4 \
  node_modules/.bin/playwright test --config audit/playwright.config.ts 2>&1 | stamp > $OUT/pass1.log
say "pass 1 ended, exit ${PIPESTATUS[0]}"
cp audit/results/1m-finish.json $OUT/ 2>> $OUT/run.log

# Pass 2: the semantic index's first build, the model back in.
mv $OUT/models-aside $APP/Contents/Resources/models
test -d $APP/Contents/Resources/models || { say "the model did not go back"; exit 2; }
say "pass 2 starts"
env -u ELECTRON_RUN_AS_NODE AUDIT_APP=$APP/Contents/MacOS/Aleph AUDIT_WORKSPACE=$WS \
  AUDIT_LABEL=1m-semantic AUDIT_SPEC=relaunch.spec.ts PROBE_ONLY=quiet \
  AUDIT_INDEX_MINUTES=200 AUDIT_OPEN_MINUTES=30 AUDIT_HOURS=5 \
  node_modules/.bin/playwright test --config audit/playwright.config.ts 2>&1 | stamp > $OUT/pass2.log
say "pass 2 ended, exit ${PIPESTATUS[0]}"
cp audit/results/1m-semantic.json audit/results/1m-semantic-launches.json $OUT/ 2>> $OUT/run.log
say "done"
```

What each variable does:
- `AUDIT_APP`: the build the probe launches; the harness adds `ALEPH_BACKGROUND=1` (no window on screen, no focus taken) and `ALEPH_AUDIT=1` (the counters) to its environment itself.
- `AUDIT_WORKSPACE`: the folder the probe copies (an APFS clone, seconds) and opens with no index; the copy is removed when the probe closes.
- `AUDIT_INDEX_MINUTES=0`: no wait for the semantic index, and the harness refuses a build that still holds the model (E108).
- `AUDIT_OPEN_MINUTES=30`: the longest a first open may take before the probe gives up.
- `AUDIT_HOURS`: the probe's own limit.
- `AUDIT_PEER` is left unset: the second computer joins and takes the first one's writes.
- `PROBE_ONLY=quiet`: pass 2 stops after two quiet relaunches.

## 2. Start it

From the session, in the background:

```
caffeinate -i bash $SCRATCH/million/run.sh
```

The catalogue's steps, in order, are in
[`audit/gestures.spec.ts`](../../packages/desktop/audit/gestures.spec.ts): the
first open with no index (`open, index built`), the views, moving through a
page, writing on the day, the node many values name and its catch-up, a paste
of 1,000 rows, finding, a live reload, a phone capture, the idle minute, the
second computer joining (`a second computer joins`) and taking a word, the tag
on the most rows deleted and its undo, the Map, the Graph, and the relaunch on
the kept index (`open, index kept`). Each gesture's end records each process's
resident memory, the main process's and the window's heaps, and both heaps
again after a full collection (`memory.live`).

## 3. Watching it, and when to stop

Read the logs' last lines every 15 minutes or so: `$OUT/run.log`,
`$OUT/pass1.log`, `$OUT/pass2.log`, with `df -h /private/tmp` and `vm_stat`
beside them. Stop the run for any of these:

| What | How it shows | What to do |
|---|---|---|
| Out of memory | `[probe] the app exited (SIGABRT)` or another signal, `[probe] the window crashed`; a crash report in `~/Library/Logs/DiagnosticReports/` naming `OOMErrorHandler` | Let the pass end on its own: each later step fails at once and the run is saved. Record where it quit and the crash report's faulting thread. Run nothing again tonight. |
| The disk | `df -h /private/tmp` under 10 GB free | Stop the run (below). |
| A hang in pass 1 | no new line in `pass1.log` for 30 minutes (a gesture waits 10 minutes at most for the tag's delete and its undo, and 5 for its later work) | Stop the run. |
| A first open past 30 minutes | `AUDIT_OPEN_MINUTES` runs out, and the probe fails | Let the pass end; record it. |
| A quiet relaunch in pass 2 still waiting on the semantic index 30 minutes after it started | no `open, index kept: quiet` line 30 minutes after `open, index built, after` | That is E93 at a million: the first build's numbers are in `pass2.log` already. Stop the run. |

**To stop the run**: the runner's own processes and the app from the run's
build, by pid, never by the bundle id.

```
pkill -TERM -f "$SCRATCH/million/run.sh"
pgrep -f "audit/playwright.config.ts" | xargs kill -TERM
sleep 60; pgrep -f "$SCRATCH/million/release" | xargs kill -KILL
```

The lock goes with the runner's exit (its trap); if it stays,
`rm /private/tmp/claude-501/aleph-ea15-measuring.lock` once nothing of the run
is left (`pgrep -fl "$SCRATCH/million"` empty).

## 4. The results

| What | Where |
|---|---|
| Pass 1, every gesture | `$WT/packages/desktop/audit/results/1m-finish.json`, copied to `$SCRATCH/million/1m-finish.json` |
| Pass 2, the first build and the two launches | `1m-semantic.json` and `1m-semantic-launches.json`, the same way |
| Every line, with the time | `$SCRATCH/million/build.log`, `pass1.log`, `pass2.log`, `run.log` |

Read them with the report, from the worktree's `packages/desktop` (it reads
`audit/results/`):

```
pnpm efficiency:report 1m-finish                       # every gesture, one row
pnpm efficiency:report 1m-finish --gesture "<name>"    # one gesture, its statements and scopes
pnpm efficiency:report 1m-finish --log                 # the app's own lines: the opens, saves, reloads
jq '.results[] | {gesture, held: .main.held, answer: .window.firstChange, felt: .window.felt, resident: .memory.resident, live: .memory.live}' $SCRATCH/million/1m-finish.json
```

The semantic index's first build: its wall time is the time between the
`open, index built` line and the `open, index built, after` line of
`pass2.log`, less the 25 s that line waits for quiet; its CPU, by process, is
on the after-line (`cpu ms:`), and each process's memory at its end beside it.

What to write, and where, is the finish line's "The run's result". Copy
`1m-finish.json` and `1m-semantic*.json` to `packages/desktop/audit/results/` of the main
checkout, which is gitignored, so `pnpm efficiency:report` reads them there
later.

## 5. Clean-up

In this order, once the results are copied:

```
pgrep -fl "$SCRATCH/million"                      # nothing left running; stop it by pid if so
ls -d $TMPDIR/aleph-audit-*                       # the probe's copies: remove only this run's
git -C /Users/migueltavares/Documents/claude/aleph worktree remove --force $SCRATCH/million/wt
git -C /Users/migueltavares/Documents/claude/aleph worktree prune
rm -rf $SCRATCH/million/release $SCRATCH/million/models-aside
rm -rf /private/tmp/claude-501/aleph-million       # the million and its source: they hold the user's notes
                                                   # (~/.aleph-budgets/million-source stays, for the next million)
ls /private/tmp/claude-501/aleph-ea15-measuring.lock   # gone
```

Then close the board's `working` note with the report: main's commit, the
result's table, and each miss with its item.
