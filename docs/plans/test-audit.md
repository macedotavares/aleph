# The test audit

Backlog item `macedotavares/aleph-backlog#77`, with CH4's mutation testing folded in (`docs/plans/code-health.md`). Planned 2026-12-02 by a read-only planner and settled with the user's four answers the same day. Every number below was read from files and git on 2026-12-02 (main at 6b085887, another session's EA15d work unfinished in the tree). A number marked rough is a name match that a run confirms by reading.

Words used here:

- **Session**: one sub-agent run with a fresh memory, 20 to 60 minutes at Claude Code's pace. One runs at a time.
- **Walk test**: a test that makes hundreds of random edits and, after each one, compares what Aleph kept with what a fresh build would give.
- **Write path**: any way a change reaches the notes (a gesture, a paste, a reload, a change from another device).
- **Channel**: one named call the window makes to the main process. There are 199: 97 read, 93 write, 9 Aleph's own upkeep.
- **Coverage**: which lines of the code the tests run at all.
- **Mutation testing**: small bugs planted on purpose, each of which a test must catch.

## 1. Goal and non-goals

**Goal.** A new ledger, `docs/test-audit.md`, that says for every test area whether its tests protect behaviour that exists today. It holds three lists (to delete, to fix, gaps to fill), a confidence rating for each of CLAUDE.md's ten critical paths, the tests to add before the cleanup (#78) starts, and the questions for the user. After approval a second half applies the lists and closes #77.

**Non-goals.**

- No test is deleted, loosened or rewritten before the user approves its list.
- The phone app, the website and the server (`packages/api`) stay out, as scoped.
- The efficiency probes (`packages/desktop/audit/`, 8 files) stay out: they are measuring instruments EA15 owns, and 7 of the 8 hold no assertion by design.
- No coverage gate is added. The audit records coverage per package; floors are CH1's leftover and get an item of their own.
- No second full run of either suite.

## 2. Decisions

Made by the planner, from the item and the plans:

1. **The walk check goes first and needs no run.** It reads code only, so it starts beside EA15d.
2. **The ledger is written by hand**, as the architecture, design and efficiency ledgers are, with ids per area (W walks, O org, S shared, M main, R renderer, E e2e, H the full runs).
3. **One small script gives every run the same numbers**: `pnpm test:inventory` writes `docs/quality/test-inventory.json` (each test file with its titles, imports, mocks and git dates; each channel with its tests; each source file with the tests that import it). About 690 test files across 16 sessions with no shared memory need it, and the cleanup needs the same map.
4. **Coverage comes from vitest's own provider**, `@vitest/coverage-v8` pinned at 3.2.7 (the installed vitest), a dev dependency with its line in `docs/dependencies.md`.
5. **Mutation testing (Stryker 10.1.1) runs from a scratch copy and adds nothing to the repo.** CH0 kept its measuring tools outside the repo the same way.
6. **Every run that executes tests does so in a scratch worktree at a named commit of main**, under the measuring lock, because the working tree holds another session's half-built code.
7. **The e2e run uses `--retries=1`**: a test that fails and then passes is marked flaky, at the cost of re-running only the failures.
8. **`connections.spec.ts` is left out of the full e2e run when port 7316 is taken** (the user's Aleph with the API on) and runs alone the next time that Aleph is quit for a rebuild.
9. **A test goes on the delete list only when the ledger names what holds its behaviour now, or that the behaviour is gone.** Otherwise it goes on the fix list.
10. **On the desktop, power is proved by switching a rule off and seeing the test fail**, about 21 times: once for each of the 6 built critical paths and once for each of the 15 engine areas `docs/engine.md` names.
11. **The four critical paths with nothing built** (publishing, signing, handle resolution, the server's write procedures: `packages/api` is 95 lines) are rated "not built" and keep their place on CLAUDE.md's list for phase 3.
12. **Desktop area runs do not wait for the full runs.** A run that starts before its full run exists leaves its coverage column empty, and the join fills it.

The user's answers, 2026-12-02:

13. **The one full unit run goes on the Mac**, with coverage, under the guard and the measuring lock (about 25 to 50 minutes). If coverage pushes memory past the guard, that run is not tried a second time on the Mac: it goes to the cloud and the ledger says so.
14. **The full e2e run starts at once** (the user's word, "right now"), on the Mac, before the audit's reading sessions. Its results go to the scratchpad and into the ledger's section 8 when the ledger exists (step 1).
15. **The walk check's 2 sessions run on the top tier (Fable)**, and so do any later changes to a walk test. The user's go-ahead covers those sessions only.
16. **The three lists are approved by class, with three examples each, and every deletion singly.**

## 3. Ordered steps

Before each step the briefing session posts the `working` note on the board (#77 carries `in-progress`). Each step commits only its own files, staged by path. Steps 1 to 10 are the audit, step 11 is approval, step 12 applies it. The full runs (steps 5 and 8) can happen at any point, since they read nothing and write to the scratchpad. Step 8 started first.

| # | Run | Reads | Writes into the ledger | Sessions | Model |
|---|---|---|---|---|---|
| 1 | The walk check | `docs/engine.md`'s 15 area rules, the shared walk (`test-support/writer-workspace.ts`, 734 lines), the 28 walk tests (18,200 lines, read at their walk parts), the channel list and registry, and the write paths outside channels (reload, another device's changes, captures, History's restore, the connection) | The ledger's skeleton; section 1, a table of every write path against every walk, and the gaps W1…; the list of engine files for the cleanup | 2 | fable/medium |
| 2 | The instruments | CH1's scripts as models | "How it was measured" | 1 | sonnet/high |
| 3 | org | 30 test files, 4,800 lines, whole; mutation testing on all of org | Section 3, findings O… | 1 | opus/medium |
| 4 | shared | 32 test files, 3,300 lines, whole; mutation testing on `outline-edits.ts` and `search-words.ts` | Section 4, findings S… | 1 | opus/medium |
| 5 | The full unit run | Nothing by reading | Section 8: commit, counts, failures, the 20 slowest files, coverage by folder | 1 (about 25 to 50 min of it the run) | sonnet/high |
| 6 | Main process | 225 test files, 60,600 lines: every title through the inventory, whole reads for flagged and critical-path files; the switch-off checks | Section 5, findings M…; section 2, the critical paths | 4 | opus/medium |
| 7 | Renderer | 132 test files, 16,200 lines | Section 6, findings R… | 2 | opus/medium |
| 8 | The full e2e run | Nothing by reading | Section 8: failures, flaky tests, the slowest 20 | 1 (about 1 h of it the run) | sonnet |
| 9 | End to end | 251 spec files, 47,900 lines, in three parts by file name: a–h, i–r, s–z | Section 7, findings E… | 3 | opus/medium |
| 10 | The join | The ledger itself | At a glance, the three lists in order, the tests to add, "For the cleanup", "Questions for you" | 1 | opus/medium |

Sixteen sessions for the audit half. Step 12 is estimated at 4 to 8; the lists decide.

### Step 1. The walk check

- **Files.** New: `docs/test-audit.md`. Read: `electron/main/services/activity-channels.ts` (all 199 channels, each marked read, upkeep or write), `electron/main/ipc/registry.ts`, `test-support/writer-workspace.ts`, and the walk tests `docs/engine.md` names.
- **Change.** Create the ledger with these headings in order: At a glance · 1. The walks · 2. Critical paths · 3. org · 4. shared · 5. Main process · 6. Renderer · 7. End to end · 8. The full runs · 9. To delete · 10. To fix · 11. Gaps to fill · 12. For the cleanup · 13. Questions for you · How it was measured. A finding is one table row: id, file and line, question (relevance, power, redundancy, history, coverage, health), what is wrong, the evidence (a command or a commit), what holds the behaviour now, confidence (high, medium, low), state. A finding fixed later is marked `(fixed <date> <commit>)` and never deleted. Section 1 is a table with one row per write path (the 102 write and upkeep channels, then the paths outside channels) and one column per walk area: saves, change sets, long lists, filters, kept searches, the Graph, the semantic index, search words, row gestures, a large write, the document, devices, reload, the kept index. A cell says yes with the walk step's name, no, or "does not apply" with its reason. A walk option that leaves steps out (`trash: false` in `devices.test.ts`) counts as no for that walk. The planner's rough count of the 102: 50 call a service the shared walk names, 10 more are named in a file that holds a walk, 34 only in ordinary unit tests, 4 in no main-process unit test (`clear_template_marks`, `restore_template_marks`, `set_own_tag_role`, `remove_schema_property`), and 4 its script could not read (`move_placement`, `set_record_activity`, `history_close`, `history_cut`). Section 12 lists by path the engine files the cleanup leaves until EA15 ends (the writer, loads and reloads, the trash file, migrations, the document between devices).
- **Check.** 102 channel rows, equal to the count in `activity-channels.ts`; every yes names a step; the gap list is ordered with "in no walk at all" first; `pnpm check:ratchet` passes; the commit holds one file.

### Step 2. The instruments

- **Files.** New: `scripts/quality/test-inventory-lib.ts`, `scripts/quality/test-inventory.ts`, `scripts/quality/test-inventory.test.ts`, `docs/quality/test-inventory.json`. Changed: `packages/desktop/package.json` (script `test:inventory`, and the dev dependency), `packages/org/package.json` and `packages/shared/package.json` (the dev dependency), the three `vitest.config.ts` files, `docs/dependencies.md`, `CLAUDE.md`.
- **Change.** The script reads the tree with the TypeScript API, as `scripts/quality/ratchet.ts` does, with its rules as pure functions in the lib. It writes, per test file: area, lines, titles, imported source files, mocks, whether it holds a walk, fixed waits, first and last commit, frozen lint counts from `eslint-suppressions.json`; per source file: the tests that import it and whether only tests do; per channel: kind, service, the tests and specs that name it, and whether `src/lib/ipc.ts` calls it; and the class selectors the specs use that the renderer no longer holds. Coverage: `@vitest/coverage-v8` at `3.2.7` in the three packages, `coverage` in each vitest config (`provider: 'v8'`, reporters `json-summary`, `json`, `text-summary`), off unless a run passes `--coverage`. One line in `docs/dependencies.md`. `CLAUDE.md` gains a paragraph beside the code-health ledger's naming `docs/test-audit.md` and saying to read it before deleting or loosening a test.
- **Check.** `pnpm test:guarded ../../scripts/quality/test-inventory.test.ts` passes. Two runs of `pnpm test:inventory` on one tree write the same file. File counts match: org 30, shared 32, main 225, renderer 132, e2e 251. `pnpm knip`, `pnpm depcruise`, `pnpm check:dependencies` and `pnpm check:ratchet` pass with no number raised. A smoke run with `--coverage` writes `coverage-summary.json` to the scratchpad.

### Steps 3 and 4. org, then shared

- **Change.** Read every test file whole and ask the six questions (section 4 gives each one's command). Run the package's tests with coverage (seconds; 327 tests in org, 269 in shared). Mutation testing in a scratch copy: `git worktree add $SCRATCH/mut <commit>`; install with `--ignore-scripts`; run the package's tests once and see them pass; add `@stryker-mutator/core@10.1.1` and `@stryker-mutator/vitest-runner@10.1.1` there; a `stryker.config.json` with `testRunner: "vitest"`, `mutate` set to `src/**/*.ts` minus tests for org and to `src/outline-edits.ts` and `src/search-words.ts` for shared, `coverageAnalysis: "perTest"`, `concurrency: 4`; run it; remove the worktree. A survivor (a planted bug no test caught) is read by hand. For org's `serialize.ts` (927 lines, no test file of its own in org) and shared's two rule files, check each survivor against the desktop's walks (`org-writer.test.ts`, `outline-edit.test.ts`, `db/search-words.test.ts`) before calling it a gap.
- **Check.** The ledger's section holds the mutation score, the survivors read, coverage by file and the findings. The repo's `package.json` files and lockfile are unchanged by this step.

### Step 5. The full unit run (the Mac, by the user's answer)

- **Change.** From a scratch worktree at main (`bash packages/desktop/scripts/worktree-deps.sh`), under the measuring lock, in its `packages/desktop`: `pnpm test:guarded --full --coverage --coverage.reportsDirectory=$SCRATCH/cov-desktop --reporter=default --reporter=json --outputFile.json=$SCRATCH/unit.json`. Section 8 is written from the two JSON files. No failure is fixed here: each becomes a finding. If the guard stops the run for memory, there is no second try on the Mac.
- **Check.** Section 8 names the commit, the machine, the test count (about 3,400), each failure, the 20 slowest files and coverage per folder.

### Steps 6 and 7. Main process, then renderer

- **Change.** For every file: its titles from the inventory against the six questions, a whole read when a tool flags it, it sits on a critical path or it mocks one of Aleph's own modules. The switch-off checks run in a scratch worktree: one edit that disables the rule the test's header names (the function `docs/engine.md` names for that area returns early), run `pnpm test:guarded <file>` there, record the edit and the test that failed, `git checkout -- .`. A test that still passes is a power finding of high confidence, recorded and left as it is.
- **Check.** Section 2 rates each of CLAUDE.md's ten critical paths as holds (a test was seen to fail with its rule off), partly held, unheld, or not built, with the evidence. Every one of the 21 switch-offs has a row. The main tree shows the ledger alone as changed.

### Step 8. The full e2e run (started 2026-12-02)

- **Change.** A scratch build from a scratch worktree at main, with the command in `docs/testing.md` (The user's Aleph); check `app.asar` is about 116 MB. Then, in a command of its own, under `caffeinate -i`: `env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph PLAYWRIGHT_JSON_OUTPUT_NAME=$SCRATCH/e2e.json node_modules/.bin/playwright test --workers=1 --retries=1 --reporter=list,json`. If port 7316 is taken, `connections` is left out and noted as owed.
- **Check.** Section 8 holds the count (about 1,050 tests), each failure, each flaky test beside items 36, 41 and 47, and the 20 slowest specs. Every test app is gone, stopped by pid.

### Step 9. End to end, in three parts

- **Change.** As step 6, by titles and flagged files, with the e2e run's report beside it. For each spec name the unit tests that hold the same rule (the inventory joins them by channel and by imported service) and say whether the overlap costs upkeep.
- **Check.** Each of the 251 files is in the section's table with a verdict: keep, fix, delete, or merge with a named spec.

### Step 10. The join

- **Change.** Fill At a glance; order the three lists (to delete with what holds each behaviour now; to fix; gaps to fill, with "before the cleanup" marked); write "For the cleanup" and "Questions for you"; file the item for coverage floors.
- **Check.** Every finding in sections 1 to 8 appears in exactly one list. The counts in At a glance equal the lists' lengths.

### Step 11. Approval

The lists reach the user by class with three examples each, and every deletion singly. Nothing in step 12 starts before it. Where a test was changed to pass and its commit cites no decision of the user's, the ledger asks which behaviour is wanted, case by case, with the two behaviours described as the user would see them.

### Step 12. Apply

- Each removal's commit names what holds the behaviour now. Each fixed or new test is proved by switching its rule off and seeing it fail, then on. Unit tests through `pnpm test:guarded <files>`, specs against a scratch build.
- The last commit marks CH4 shipped in `docs/roadmap.md`, moves its write-up to the archive, raises Aleph's version by one stage with its tag, and ends with `Closes macedotavares/aleph-backlog#77`.

## 4. Verification

### How each of the six questions is measured

| Question | Tool or command | First number |
| --- | --- | --- |
| **Relevance**: does the thing tested still exist? | The inventory's selector check; `tsc --noEmit` over `packages/desktop/e2e` and `audit`; the inventory's "only tests import this" list beside `pnpm knip` | 7 of the 423 class names the specs look for exist nowhere in the renderer, across 11 spec files (`.attachment-figure` in 4). The specs have 110 type errors and the probes 33. knip: 188 exports and 2 files nothing uses. Code only tests use: not measured yet |
| **Power**: can the test fail? | The lint rules for weak tests, frozen in `eslint-suppressions.json`; the inventory's count for specs; mocks by file; Stryker on org and shared; the 21 switch-offs | 12 tests with no assertion in 7 files; 111 assertions with no matcher or left unawaited in 49 files; 74 assertions inside an `if` in 31 files; 34 "throws" checks with no message in 20. Rough: 79 of 1,126 spec blocks hold no `expect`, in 35 files. 57 mocks in 50 files, 30 of Electron itself and 27 of Aleph's own modules. Mutation score: not measured |
| **Redundancy** | `jscpd` over test files alone, from a scratch config; the inventory's join of specs and unit tests by channel | 749 repeated passages in tests and harnesses: 2.75% of lines repeated with tests in, against 0.72% in source |
| **History**: loosened to pass? | `git log` of commits that change tests alone, then `git show` on each that removed an assertion, read against the decision its message cites | 80 of 2,533 commits change tests alone; 25 removed or rewrote an assertion. The five of 2026-11-21 are, the planner believes, 57cac3fa, edb39ad2, 1916957a, c9f735a4 and f1dce022 |
| **Coverage against importance** | The walk table; vitest coverage; CLAUDE.md's ten critical paths | Rough: 50 of 102 write channels in the shared walk, 34 in unit tests only, 4 in none. 6 of the 10 critical paths are built. `packages/embeddings` has 0 tests for 236 lines. Line coverage: not measured |
| **Health**: flaky, slow, order-dependent, drifted mocks | The record first (items 36, 41, 47, 169, 61, and `docs/cloud-runs.md`); the two full runs' reports; the inventory for fixed waits and shared state; each of the 27 own-module mocks read against what it replaces | 3 specs with one recorded failure each; 1 walk test that fails on some seeds (169); walks that pick rows in random order (61); 910 fixed waits and 17 raised time limits in the specs; 24 files with fake clocks; 11 files with set-up shared between tests; 1 main-process test file that makes more temp folders than it removes |

### The tests to add before the cleanup starts

Known now; the join completes the list.

1. Every write path the walk check finds in no walk joins the shared walk, as a step of `walkOps` or a case of `SCENARIOS`. Rough size: up to 42 channels (34 + 4 + 4), less those the reading shows are walked under another name.
2. A test that holds the rule itself, `electron/main/walk-paths.test.ts`: every write or upkeep channel in `activity-channels.ts` routes to a service the shared walk calls, or sits on a list in the test with its reason. It fails the day a channel is added with no walk step, as `activity-channels.test.ts` does for the activity log.
3. Each built critical path rated partly or not held gets a test, proved by switching its rule off.
4. Items 61 (every seeded walk makes the same moves each run) and 169 are fixed first, so a walk that fails during the cleanup can be replayed.
5. Item 99, the e2e test of Delete for good on a node a live property names.
6. The three flaky specs (36, 41, 47) are fixed, so a red run during the cleanup means a break.
7. A function the cleanup will merge or move that no test runs (0 hits in the coverage report) gets a test first.
8. `packages/embeddings`: a test for each exported function that runs without the model file.

### What the cleanup's passes outside the engine need from the audit

1. A rating of "holds" for each folder outside the engine, or its gap tests landed.
2. The map from each source file to the unit tests and specs that hold it (the inventory), so each pass runs the tests its change touches.
3. The list of code only tests use, so the dead-code pass removes such code with its tests.
4. The known-red list: every test failing or flaky at the audit's end, with its item, so the cleanup can tell an old failure from one it caused.
5. The approved delete and fix lists applied in the renderer, in shared's helpers and in the main-process services outside the engine.
6. The channel table with "does the window call it" filled in, which #78's IPC check asks for.
7. The engine file list from step 1, so a pass knows what it leaves until EA15 ends.

The org, shared, renderer and walk parts are enough for the cleanup's dead-code pass in the renderer to begin; the engine passes wait for EA15 whatever the audit says.

### The full runs: time, and what they disturb on the Mac

| Run | Time | What it does to the Mac |
| --- | --- | --- |
| Full unit suite, with coverage | About 15 min without coverage today (932 s on 2026-11-26); 20 to 50 min with it, never run with coverage here | One worker, up to 3.5 GB of 16 GB, no window, no focus taken. Holds the measuring lock, so EA15d's builds and probes wait. The user's Aleph is untouched |
| Mutation testing | Unsure: 10 to 40 min for org, less for shared's two files | Four cores busy, under the lock; the cloud is the alternative |
| Scratch build for e2e | About 1 min | A burst of CPU, under the lock |
| Full e2e suite | `docs/testing.md` says about 40 min for about 700 tests; the suite now holds about 1,050, so about an hour | About 1,000 launches of a hidden test app, one at a time. No window, no focus, no keys taken. Fans and battery for an hour. The Mac must stay awake. A busy Mac makes time-bound specs fail |

For every step that changes only docs: `pnpm check:ratchet` passes (2 s) and the commit hook passes (4 to 17 s).

## 5. Risks and stop conditions

Stop and report when:

1. The measuring lock is held (`/private/tmp/claude-501/aleph-ea15-measuring.lock`). Wait for it; never run a test, a build or an app beside it.
2. A full run has no go-ahead in the user's own words, or one of its kind has already run.
3. The guard stops the coverage run for memory. No second try on the Mac; the run goes to the cloud.
4. `pnpm knip` lists the coverage package or the new script, or any gate number would rise. A session does not edit a gate's configuration.
5. Stryker cannot run on vitest 3.2.7 as set up, or the scratch copy's tests fail before it starts.
6. A full run fails more than 20 tests. That points at the environment more than at the tests.
7. A switch-off still passes. Record it; do not fix it in the audit half.
8. A test looks stale and nothing else holds its behaviour. It goes on the fix list.
9. The scratch build's `app.asar` is near 38 MB (a build with no dependencies packed).
10. Any file beyond the step's own would change, or the tree's other changes would be staged. Never `git add -A`, never the stash.

Unsure: the channel counts (name matches); the e2e run's hour; coverage's memory under the guard; knip's reading of the coverage package; Stryker's time and its fit with a desktop-free scratch install; which five commits "the five of 2026-11-21" are; the size of step 12.
