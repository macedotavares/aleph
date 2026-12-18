# E107, the landing: a large month lands at the end of its steps, or once 64 Mi characters of its pages are waiting

Planned 2026-12-02 against main at 438f2d55. This builds on `docs/plans/e107-catch-up-memory.md`, including its Built section and its measured table, and repeats none of it. It carries out the user's answer of 2026-12-02 (B). The backlog item is 01a23437-3ef2 (Performance). The from-scratch design, where a month is written from its parts and no whole copy is held in memory, is item 01a23437-3ef3. That item comes after this one, and nothing here assumes it.

Some words used below:
- **A step** is one turn of the rename's catch-up. It renders some of the holders into the texts the writer keeps, and it writes nothing.
- **A landing** is the save that writes what the steps rendered.
- **Pages ahead** are the Library pages that steps have rendered and no save has written yet.
- **A large month** is the code's existing term: a Library month too large to read, cut and render in one step. On today's step costs that means a file bigger than 7.44 MiB. Below that size a month is a small file.
- **A cut** is a month's text indexed by heading.

The probe prints "MB", and those are MiB (1,048,576 bytes). For scale, the budgets used below:
- a frame is 16 ms;
- a step's budget is 50 ms;
- a gesture's budget is 250 ms;
- the main process's heap gate is 1,500 MiB at a million blocks and 1,180 MiB at 500k (restated);
- the heap cage, which the main thread and its worker threads share, is 4,192 MB.

## Read and measured

**What lands a large month today (from the code).** In `workspace-session.ts`, `landDue` lands what the steps rendered in three cases:
- a second after the first step that rendered something (`CATCH_UP_LAND_MS = 1000`);
- once eight files are ahead (`CATCH_UP_LAND_FILES = 8`);
- when `OrgWriter.landOwed()` says so: the month's holders are all rendered, or its pages ahead pass `STEP_COSTS.landChars`, which is 32 Mi characters today.

The writer's `render()` also takes every file in `unsaved`, whoever calls it. So any other save lands a large month too: a typed word's debounced save, a reload's save, a quit.

**Today's landings come from the second.** I split the probe logs of 2026-12-01 at each landing (`e107-after2-*`, the last runs on the code main still holds; the writer, `file-scope.ts` and the probe have not changed since 11ecd983). Large months were written this many times:

| Blocks | Large months, written (times) | Bytes landed in the folder | Longest wait from a rendered step to its landing | Edit's end to last landing | Heap peak |
|---|---|---|---|---|---|
| 100k | October 2, November 1 | 54.5 MiB | 1.07 s | 3.96 s | 318 MiB (rise 296) |
| 500k | September 2, October 6, November 4 | 801.3 MiB | 1.36 s | 18.5 s | 1,561 MiB |
| 1M | March 1, September 4, October 23, November 9 | 5,056.5 MiB | 1.88 s | 57.6 s | 2,685 MiB |

Most of October's segments at a million lasted 1.2 to 1.8 s, which is the second plus the landing's flight. At 500k, segments that rendered 68 to 84 M characters in 1.4 s still landed on the second. Those steps render the same pages many times, so the distinct pages ahead stayed under 32 Mi characters. So the second is what wrote October 23 times. The 32 Mi bound rarely fired.

**Sizes, from the grown folders' files and the steps' log lines:**
- At a million: October is 163.4 MiB (the steps count 163.7 M characters), November 121.6 MiB, September 34.4 MiB, March 10.0 MiB.
- At 500k: October 82.5 MiB, November 61.3 MiB, September 17.4 MiB.
- At 100k: October 16.8 MiB, November 12.5 MiB.

In these files a character takes about one byte as written, so "M characters" and the file's MiB are the same number. In memory the month is a two-byte string, because one dash anywhere makes the whole string two-byte. So it takes 2 bytes a character there.

**What a page brings.** In the 28k grown October, 1,392 of 1,443 holders are in two pages: their own page, and one large page (305,155 characters) that places 461 of them. That is why a step's rendered characters (3 M a step at a million) run far above its share of the month. Pages ahead only grow with distinct pages, so the end and the size bound decide how many landings a large month gets.

**The files at their ceilings** (`docs/quality/file-size-ceilings.json`, every line counted, comments and blanks included):
- `org-sync/org-writer.ts` is 1,546 lines against a ceiling of 1,546.
- `workspace-session.ts` is 3,997 against 3,997.
- `org-sync/file-scope.ts` is 1,209 against 1,209.
- `org-sync/org-writer.test.ts` is 1,492 against 1,492.

None of these may gain a line. So step 1 moves a block of `org-writer.ts` that has no lint violation into a file of its own. ESLint run without suppressions finds none in lines 150–238 (the `StepCosts` interface and `STEP_COSTS`) or in 296–304 (`fileCost`, `primesFirst`). `planStep` (line 259) does carry violations, a cognitive complexity of 18 and a non-null assertion, so it stays where it is.

**A scratch model of the landings** (Node 26.13, in the planner's scratchpad, about a minute under the measuring lock, and discarded):
- A month of two-byte text is held with the pages rendered since it was cut kept beside it.
- Each step adds pages and about 40 MB of short-lived objects. That step garbage is invented, so the model shows direction only.
- A landing joins the month into a new string.

| The month | Landed every 10 steps (today's cadence) | Past 32 Mi characters, and at the end | Past 64 Mi characters, and at the end |
|---|---|---|---|
| 17 Mi characters, 31 steps | 4 landings, 270 MiB peak | | 1 landing, 201 MiB |
| 80 Mi, 124 steps | 13, 901 MiB | 3, 775 MiB | 2, 733 MiB |
| 160 Mi, 246 steps | 25, 1,630 MiB | 5, 1,492 MiB | 3, 1,372 MiB |

In this model, fewer landings lower the peak by a sixth to a quarter, and 64 Mi peaks lower than 32 Mi. The app at a million peaked about 1,050 MiB above the model at today's cadence. The model can't tell how much of that extra memory the landings make. Only the probe at a million can.

**Checks run once on main (438f2d55):**
- `pnpm test:guarded electron/main/org-sync/step-pages.test.ts electron/main/labels-steps.test.ts electron/main/labels-catch-up.test.ts`: 26 passed, 8.6 s.
- `pnpm --filter @aleph/desktop typecheck`: clean, 7 s.
- `pnpm check:ratchet --scoreboard`: every counter at its ceiling, 35 files over the limit, 2.3 s.
- ESLint without suppressions on `org-writer.ts`: 2.6 s.

The planner did not run `org-writer.test.ts` (123 s on 2026-11-30) or the role and save group, to keep the measuring lock short. They are in section 4.

## 1. Goal and non-goals

**Goal.**
- A large month is written once at the end of its holders' steps. It is also written each time its pages ahead pass 64 Mi characters. Nothing else writes it during the catch-up, except a save that has to land now (listed under decision 6).
- At a million blocks, October is written 3 times. Today it is written 23 times.
- The bytes landed in the folder fall from 5,056 MiB to about 820 MiB.
- The main process's heap peak falls toward the gates.
- Small files keep the one-second landing. The small files the steps rendered land before a large month's first step.
- Every file still equals a full render once the catch-up ends. No History version holds a file half caught up. A quit, a crash, the relaunch and a rebuild after a quit mid-catch-up hold as today.

**Non-goals.**
- What a landing costs: joining the month, its copy to the save thread, the new cut. That cost is item 3ef3.
- How a step renders (E107's first round), and `stepChars`.
- The one-time read and cut of a large month (the `read` and `primed` steps).
- A holder in a large page rendering that page each step (item 01a2342b-a6d2).
- Two renames at once whose holders share a large month (see the risks).
- The jobs process's large saves (`save-job.ts`), `HELD_TEXT`, and the budgets file.
- Anything in Aleph's window.

## 2. Decisions already made

1. **"Large" is the code's existing large month: a Library month (`library/<year>-<month>.org`) whose recorded size passes what one step can read, cut and render.** Today that is 7.44 MiB: 40 ms > 1 + 5 + 4.2 × MB + 25 × 0.11. Reason: these are the months the catch-up already handles one at a time (`nextUnit`, `landOwed`). The user's figure of "about 3 s at 100k" means 100k's October (16.8 MiB) and November (12.5 MiB) are among them.
2. **The bound counts characters: 64 × 1,048,576 = 67,108,864 characters of pages ahead.** In memory that is 128 MiB of two-byte text plus about 64 MiB of their cuts at most. Reasons:
   - in these files a character takes a byte, so 64 Mi characters is 64 MiB of the file, the unit his "164 MB month" is measured in;
   - the writer has the count for free (`HeldFile.pagesAhead`), while a byte count would encode every page;
   - it gives October 3 landings at a million (two by size, one at the end), as he was told; at 32 Mi it would be 5 to 6;
   - in the model above, 64 Mi peaked lower than 32 Mi.
3. **While a large month is ahead, the second and the eight files do not land it.** Only its end or the bound does (`landOwed`). Reason: this is the answer. Today the second is what writes it 23 times.
4. **The small files the steps rendered land before a large month's first step.** `nextUnit` answers `'land'` when files are ahead and the next unit is a large month. Reason: without this they would wait for the month's end, up to a minute at a million, against "small months keep the one-second landing".
5. **A save that nothing waits for leaves the large month ahead, unless its writes reach the month's file.** These are the debounced save after a typed word and the reload's save when its caller doesn't wait (`!wait && !step` in `save`). The month stays in `unsaved` with its holders and its pages, it hears the save's writes as every kept file does, and the nodes the steps finished wait for its landing. Reason: otherwise every pause in typing during a minute-long catch-up writes October whole, which breaks the answer. A write that reaches the month has to be written now, so it takes the month and its pages with it.
6. **A save that must land takes everything, as today.** That covers:
   - a quit or a close (`finalSave`, `flush`);
   - History opening (`settleVersion` → `catchUpNow`);
   - the hand-over's flush and Rebuild Index (`catchUpNow(…, true)`);
   - a catch-up's own landing (`step`);
   - a capture filed from the phone (`save()` with `wait`).

   Reason: each of these has to see everything written. A quit mid-month writes the pages so far once, and the next launch writes the rest, as today.
7. **The landing rule moves into the writer**, as `OrgWriter.landDue(waitedMs)` over a pure `landNow` in a new `org-sync/step-costs.ts`. The two constants move there too. Reason: writer tests can then drive it, and `workspace-session.ts` has no room to grow.
8. **`StepCosts`, `STEP_COSTS`, `fileCost` and `primesFirst` move verbatim to `org-sync/step-costs.ts`, in a commit of their own.** `org-writer.ts` re-exports `STEP_COSTS` and `StepCosts` for the six test files that import them from there. Reason: room under the ceilings with no import line added to `org-writer.test.ts`, which also has no room. The moved lines carry no lint violation.
9. **A helper `tooLargeForAStep(bytes, costs)` in `step-costs.ts`** replaces `stepLabels`' inline `primesFirst({ mb: …, held: false }, costs)`. The probe uses it too. Reason: one definition of "large" for the app and the probe. `step-costs.ts` imports nothing, so the probe's Node process loads no native module through it.
10. **No migration, no `LOAD_VERSION`, no file-format change, no version bump.** Reason: the files' bytes after the catch-up are unchanged, and this is a ledger fix with no stage.
11. **No "before" probe run.** The 2026-12-01 runs in the table above are the "before". Reason: the catch-up's code is unchanged since then (`git log 11ecd983..HEAD` on the writer, `file-scope.ts` and the probe shows nothing). The session's changes since are in the role and the open.
12. **Measured at 100k, 500k and a million, once each, one size at a time.** Reason: the brief. 28k holds no large month, and 56k holds one (October, 9.2 MiB) that 100k covers.
13. **The work happens in a worktree of its own, `.claude/worktrees/e107-landing`, on branch `e107-landing` from main.** Reason: the probes build the app, and another session may be working in the main checkout (`docs/testing.md`, Working in a worktree).
14. **The executor runs on Opus 5.5 at high effort.** Reasons:
    - it changes when the save path writes, where a slip loses holders' labels;
    - three of its files sit at their line ceilings and under frozen lint counts;
    - the million's heap needs reading against a memory model.

## 3. Ordered steps

Paths are under `packages/desktop/` unless they say otherwise. `$SCRATCH` is the executor's own scratchpad, with a subfolder of its own: `$SCRATCH/e107-landing/`.

Hold the measuring lock for every test run, typecheck, build and probe, each in a command of its own:
```
LOCK=/private/tmp/claude-501/aleph-ea15-measuring.lock
( set -o noclobber; echo "e107-landing $$" > $LOCK ) || exit 1
trap 'rm -f $LOCK' EXIT
```
If another holder has the lock, wait for it. Never remove another holder's lock.

**Gate rules for every edit:**
- The PostToolUse hook lints each edited file. Fix what it reports in the code. Never edit `eslint-suppressions.json`, `docs/quality/*.json`, `knip.json` or any other protected file, and never run `--tighten`, `lint:prune` or `quality:baseline`.
- In new code write no `!` non-null assertion, no `as any` or `as unknown as`, no `eslint-disable`, and no TODO.
- Write no number inside a template literal: use `String(n)` or `n.toFixed(…)`, since `restrict-template-expressions` is at its frozen count in `rename.spec.ts`.
- Commit normally. Never `--no-verify`. If the commit hook fails, fix the code.

### Step 0: the worktree

```
cd /Users/migueltavares/Documents/claude/aleph
git worktree add .claude/worktrees/e107-landing -b e107-landing main
cd .claude/worktrees/e107-landing
bash packages/desktop/scripts/worktree-deps.sh
```
Check: `pnpm --filter @aleph/desktop typecheck` is clean in the worktree.

### Step 1: the step costs in a file of their own (no change in behaviour)

1. Create `electron/main/org-sync/step-costs.ts`.
   - Header comment: "What a step of a rename's catch-up costs the main process, and when what the steps rendered lands (EA15b part 2d and 2e; E107, docs/plans/e107-large-month-landing.md)."
   - Move into it verbatim from `org-writer.ts`: lines 150–238 (the `StepCosts` doc and interface, the `STEP_COSTS` doc and constant) and lines 296–304 (`fileCost` and `primesFirst` with their doc lines). Add `export` to `fileCost` and `primesFirst`.
   - Add:
     ```ts
     /** Whether a file of `bytes` is too large to read, cut and render in one step: a Library month that size is a large month, caught up on its own (E107). */
     export function tooLargeForAStep(bytes: number, costs: StepCosts = STEP_COSTS): boolean {
       return primesFirst({ mb: bytes / 1_048_576, held: false }, costs)
     }
     ```
2. In `org-writer.ts`:
   - Delete the moved lines.
   - Add `import { STEP_COSTS, fileCost, primesFirst, tooLargeForAStep, type StepCosts } from './step-costs.js'` after the `./file-scope.js` import.
   - Add one line after the imports: `export { STEP_COSTS, type StepCosts }`.
   - In `stepLabels`, the line `const large = (path: string) => rendersByPages(path) && primesFirst({ mb: sizeOf(path) / 1_048_576, held: false }, costs)` becomes `const large = (path: string) => rendersByPages(path) && tooLargeForAStep(sizeOf(path), costs)`.

Check:
- `pnpm --filter @aleph/desktop typecheck` is clean.
- `wc -l electron/main/org-sync/org-writer.ts` gives about 1,450.
- `pnpm test:guarded electron/main/org-sync/step-pages.test.ts electron/main/labels-steps.test.ts electron/main/labels-catch-up.test.ts`: 26 pass.
- From the repo root, `pnpm -s knip`: no finding names `step-costs.ts` or `org-writer.ts` beyond what main shows (run it on main first and keep the output).

Commit: `refactor(writer): the catch-up's step costs in a file of their own, room under the writer's ceiling`.

### Step 2: the tests that hold the landing, written first

Write them now and run them on step 1's code. The ones marked "fails before" must fail. Then step 3 makes them pass.

**In `electron/main/org-sync/step-pages.test.ts`**, a new `describe("a large month lands at the end of its steps, or past its bound (E107, the user's answer of 2026-12-02)")`. In every case, `sizeOf: path => (path === MARCH ? 30 * 1_048_576 : 0)` makes March large and every other file small.

- **W1. "a large month lands once, at the end of its steps, though a second passed at every step"** (fails before: `landDue` is missing).
  - Data: `pagesSource` with 300 pages of month 3, two rows each, row 1 holding. `heldAt = n => new Date(2026, 4, 1, 8, 0).getTime() + n * 60_000`.
  - Costs: `{ ...STEP_COSTS, firstHolders: 250, maxHolders: 20, stepChars: 4_000 }`.
  - Loop: on `'landing'`, land `writer.render()`. On `'rendered'`, land when `writer.landDue(10_000)`. Count the landings whose `files` hold `MARCH`. After the loop, land if `writer.ahead()`.
  - Expect one landing of March, `behind(db) === 0`, and `sameAsFull`.
- **W2. "past its bound, a large month lands each time its pages ahead pass it, and only then"** (fails before).
  - The same data, with `landChars: 10_000` added to the costs.
  - At each `'rendered'` step with `writer.aheadOf.files > 0`, expect `writer.landDue(10_000)` and `writer.landDue(0)` both to equal `writer.landOwed()`. Land when it is true.
  - Count the landings while holders remain, as the existing "pages kept ahead" case does: expect more than 2. Then `sameAsFull`.
- **W3. "the small files the steps rendered land before a large month's first step"** (fails before).
  - Data: `pagesSource` with 30 pages of month 4 (APRIL, small) and 300 of month 3, every page's row 1 holding.
  - Costs: `{ ...STEP_COSTS, firstHolders: 250 }`.
  - Record `{ kind, path: writer.stepRead.path, ahead: writer.aheadOf.files }` at each step. Land on `'landing'`, and on `'rendered'` when `writer.landDue(0)`. That is the second not yet passed, so the small files are never landed by time.
  - Expect the step before March's `'read'` to be `'landing'`, the `'read'` to have `ahead === 0`, then `sameAsFull` and `behind 0`.
- **W4. "a save nothing waits for leaves the large month ahead, and its steps land it at their end"** (fails before).
  - Data: `source()`, default costs.
  - After three `'rendered'` steps, call `updateBlock(ctx, HOME_ROW, 'A row on Home, typed', null)`, then `const out = writer.render(undefined, true)`, then `land(out)`.
  - Expect:
    - `out.files.has('home.org')` is true and `out.files.has(MARCH)` is false;
    - `writer.aheadOf.files === 1`;
    - `labels(folder.get(MARCH)!)` equals `{ Draft: 80 }`;
    - `out.labels` has length 0.
  - Then run the steps to the end, landing on `'landing'` and on `'rendered'` when `landDue(10_000)`. Expect one landing that writes March, then `behind 0` and `sameAsFull`.
- **W5. "a write in the large month between its steps: the save that would keep it writes it, with its pages"** (a guard: passes before and after).
  - Data: `source()`. After three `'rendered'` steps, call `updateBlock(ctx, row(1234, 2), 'Row 1234.2, typed between steps', null)`, then `land(writer.render(undefined, true))`.
  - Expect March to contain the typed text, `labels(...)['Draft, reviewed']` to be greater than 0, and `writer.aheadOf.files === 0`.
  - Then run to the end. Expect `sameAsFull`.
- **W6. "a seeded walk of steps, writes in and out of the month, and saves that keep it or take it, ends as a full render"** (5 seeds, 60 actions each, with `seeded()`).
  - Data: `source()`, default costs, March large.
  - Each action, by `r = rng()`:
    - `r < 0.6`: a step. On `'landing'` land `render()`. On `'rendered'` land `render()` when `landDue(10_000)`. On null, stop taking steps.
    - `r < 0.7`: write row `k`.2 of March (`k = floor(rng() × 2000)`), then `land(render(undefined, true))`. Expect March to contain the text.
    - `r < 0.85`: write HOME_ROW, then `land(render(undefined, true))`. Expect every file other than March to equal `renderFolder(db).files`.
    - otherwise: `land(render())`.
  - After the actions, take steps to the end the same way and land if ahead. Expect `behind 0` and `sameAsFull`.

**In `electron/main/labels-steps.test.ts`** (the session itself, with fake timers):

- Make the mock tunable:
  - add `const tune = vi.hoisted(() => ({ big: null as string | null }))`;
  - in the mocked `OrgWriter`'s constructor, pass `sizeOf` only when `tune.big !== null`: `path => (path === tune.big ? 30 * 1_048_576 : (readOrgFileRecords(db).get(path)?.size ?? 0))`. Import `readOrgFileRecords` inside the mock factory with `await import('./org-file-state.js')`;
  - reset `tune.big = null` in `afterEach`.

  The five existing cases are unchanged.
- Add a helper that advances in 20 ms ticks, up to a limit or until `behind(s) === 0` with nothing ahead. At each tick it records, for January and February:
  - the count of new-name labels (`labelsIn(read(path)).filter(l => l === 'Phase 1 — Local').length`);
  - whether the file was written, from a change in `statSync`'s `${ino}:${size}:${mtimeMs}`.
- **S1. "a large month waits past the second and lands once at the end of its steps; the small month before it lands first"** (fails before).
  - `tune.big = 'library/2026-02.org'`, `writeFolderText(folder(), source(2, 80))`. Start, `settle`, rename `NODE` to 'Phase 1 — Local', advance 1,000 ms, then tick up to 10 s.
  - Expect:
    - February written once during the catch-up, its new labels going from 0 to 80 in that one tick;
    - January's last write at least 1,000 ms before February's write;
    - `behind 0`;
    - after `settled`, one version more than before the rename, and `halfVersions()` empty;
    - after 40 s more, no `divergence()`.
- **S2. "a word typed on Home during a large month's steps is saved, and the month waits for its end"** (fails before).
  - As S1. 300 ms after January's last write, call `updateBlock(ctx, OTHER, 'Another row, typed', null)` and go on ticking.
  - Expect:
    - `home.org` to contain "Another row, typed" from some tick on, before February's write;
    - February written once, 0 to 80 in one tick;
    - `behind 0`;
    - no divergence.
- **S3. "a quit during a large month's steps lands what they rendered, and the next launch writes the rest"** (a guard: passes before and after).
  - As S1. 300 ms after January's last write, `await s.quit(0)` and set `session = null`.
  - Expect January at 80 and February between 1 and 79.
  - Then `s = start()`, expect `behind(s) === 1`, tick until done, and expect February at 80, `behind 0` and no divergence.

Check:
- On step 1's code, `pnpm test:guarded electron/main/org-sync/step-pages.test.ts electron/main/labels-steps.test.ts` fails exactly W1, W2, W3, W4, W6, S1 and S2.
- W5, S3 and the 17 existing cases pass.
- W6 may pass before only if no seed draws a Home write while March is ahead. If it passes before, report it, and go on.

No commit yet: the tests land with step 3.

### Step 3: the landing rule

**`electron/main/org-sync/step-costs.ts`:**
1. In `StepCosts`, make `landChars`'s doc read: "The characters of a large month's pages kept ahead past which they land, whatever the cadence (E107)."
2. In `STEP_COSTS`, replace `landChars`' comment and value with:
   ```ts
   // A large month's pages kept ahead land past 64 Mi characters (E107, the
   // user's answer of 2026-12-02): 64 MiB of the file, as its size is read,
   // and 128 MiB as the two-byte text the writer holds, with their cuts beside.
   landChars: 64 * 1_048_576,
   ```
3. Add, moved from `workspace-session.ts` with their doc lines, and not exported: `CATCH_UP_LAND_MS = 1000` and `CATCH_UP_LAND_FILES = 8`. Then add:
   ```ts
   /**
    * Whether what a rename's catch-up rendered lands now (EA15b part 2e,
    * decision 9; E107, the user's answer of 2026-12-02): a large month the
    * steps work on lands at their end or past `landChars` alone (`owed`),
    * whatever the second; small files a second after the first step that
    * rendered since the last landing, at eight files ahead, or when owed.
    */
   export function landNow(ahead: { files: number; month: boolean; owed: boolean }, waitedMs: number): boolean {
     if (ahead.month) return ahead.owed
     return ahead.owed || waitedMs >= CATCH_UP_LAND_MS || ahead.files >= CATCH_UP_LAND_FILES
   }
   ```

**`electron/main/org-sync/org-writer.ts`:**
1. Add `landNow` to the `./step-costs.js` import.
2. After `landOwed()`, add:
   ```ts
   /**
    * Whether what the steps rendered lands now (`landNow`): a large month the
    * steps work on at their end or past `landChars` alone (E107); anything
    * else `waitedMs` after the first step that rendered since the last
    * landing, at eight files ahead, or when `landOwed` says so.
    */
   landDue(waitedMs: number): boolean {
     const month = this.month !== null && this.unsaved.has(this.month)
     return landNow({ files: this.unsaved.size, month, owed: this.landOwed() }, waitedMs)
   }
   ```
3. In `nextUnit`, replace the last loop (`for (const [path, queue] of entry.queues) if (queue.length > 0) return { paths: [path], month: path }`) with:
   ```ts
   // The small files ahead land before a large month starts (E107): they keep the second's cadence, and the month lands alone.
   if (this.unsaved.size > 0 && [...entry.queues.values()].some(queue => queue.length > 0)) return 'land'
   for (const [path, queue] of entry.queues) if (queue.length > 0) return { paths: [path], month: path }
   ```
   Add to its doc comment: "'land' too while files are ahead and a large month is next."
4. In `render`:
   - The overloads become:
     ```ts
     render(bounds: SaveBounds, keepMonth?: boolean): RenderedOrg | null
     render(bounds?: undefined, keepMonth?: boolean): RenderedOrg
     render(bounds?: SaveBounds, keepMonth = false): RenderedOrg | null {
     ```
     Add to its doc comment: "`keepMonth`, for a save nothing waits for: a large month the steps work on stays ahead, unless its landing is owed or the writes reach its file (E107)."
   - Just before `const unsaved = this.unsaved`:
     ```ts
     // A save nothing waits for leaves the large month the steps work on ahead, its landing not owed (E107).
     let kept = keepMonth && this.coldReason === null && this.month !== null && !this.landOwed() ? (this.unsaved.get(this.month) ?? null) : null
     ```
   - Replace `for (const path of relabel.keys()) paths.add(path)` with:
     ```ts
     // Unless the writes reach the month: their save writes it, with its pages.
     if (kept !== null && paths.has(kept.path)) kept = null
     for (const path of relabel.keys()) if (path !== kept?.path) paths.add(path)
     ```
   - In `if (files !== null) {`, before `this.keep(rendering)`, add `if (kept !== null) this.holdBack(kept, relabel.get(kept.path) ?? [], stepped)`.
   - In that branch's return, `labels: stepped,` becomes `labels: kept === null ? stepped : [],`.
   - Change nothing else in `render`. The `pastBounds` branch gives everything back as today, and the whole render clears `unsaved` as today.
5. After `keep`, add:
   ```ts
   /**
    * A large month a save left ahead (`render`'s `keepMonth`, E107): still the
    * steps', with the holders they rendered into it, and the nodes they
    * finished waiting for its landing.
    */
   private holdBack(month: HeldFile, holders: string[], stepped: LabelsWritten): void {
     this.unsaved.set(month.path, month)
     this.relabel.set(month.path, holders)
     this.stepped = stepped
   }
   ```
   It must run before `this.keep(rendering)`. `keep` spares a file only while it is in `unsaved`, and a month let go would be read and cut again at the next step.

**`electron/main/workspace-session.ts`:**
1. Delete `CATCH_UP_LAND_MS` and `CATCH_UP_LAND_FILES` with their doc comments (lines 209–221). In `SAVE_JOB_FILES`' comment, `` (`CATCH_UP_LAND_FILES`) `` becomes `` (`CATCH_UP_LAND_FILES`, `org-sync/step-costs.ts`) ``.
2. `landDue` (2033–2043) becomes:
   ```ts
   /**
    * Whether what the catch-up's steps rendered lands now (EA15b part 2e,
    * decision 9; E107): `OrgWriter.landDue`, counted from the first step
    * that rendered since the last save's render, `at` being the start of
    * the one that just did.
    */
   const landDue = (at: number): boolean => {
     aheadSince ??= at
     return writer.landDue(performance.now() - aheadSince)
   }
   ```
3. In `save`:
   - add `const keep = !wait && !step` after `const away = …`, with the comment `// A save nothing waits for leaves a large month the catch-up works on ahead (E107).`;
   - `writer.render({ files: SAVE_JOB_FILES, bytes: SAVE_JOB_BYTES })` becomes `writer.render({ files: SAVE_JOB_FILES, bytes: SAVE_JOB_BYTES }, keep)`;
   - both `writer.render()` calls in `save` become `writer.render(undefined, keep)`.
4. In `armCatchUp`'s doc comment, "what the steps rendered lands in one save about once a second, at eight files ahead, or at their end (`landDue`, `landSteps`)" becomes "what the steps rendered lands in one save about once a second, at eight files ahead, or at their end, and a large month at its end or past 64 Mi characters of pages (`landDue`, `landSteps`)". Keep the comment's line count.

Check:
- `pnpm --filter @aleph/desktop typecheck` is clean.
- `wc -l` gives about 1,475 for `org-writer.ts` and 3,985 or fewer for `workspace-session.ts`.
- `pnpm -s check:ratchet` passes.
- Step 2's tests all pass (section 4's first two commands).
- Section 4's other unit commands pass.

Commit (tests with code): `fix(writer): a large month in a rename's catch-up lands at the end of its steps or past 64 Mi characters, and a save nothing waits for leaves it ahead (E107)`. The message gives the 2026-12-01 counts (October written 23 times, 5,056 MiB at a million) and the rule.

### Step 4: the probe reads the landings per large month, the wait, and the heap over time

In `audit/rename.spec.ts`:
1. Import `{ STEP_COSTS, tooLargeForAStep } from '../electron/main/org-sync/step-costs.js'`.
2. In the sampler:
   - give `heap` the fields `series: [] as Array<[number, number]>` and `peakAt: 0`;
   - at each sample, push `[msOfDay(stampNow()), Math.round(used / 1_048_576)]`;
   - set `peakAt` whenever `peakUsed` rises.
3. After `landings` is computed:
   - **`lagMs`**: walk `steps` in order. At the first `'rendered'` step since the last `'landed'`, keep `msOfDay(x.at)`. At each `'landed'`, take the difference and keep the largest. Return 0 when none.
   - **`largeMonths`**: `written.byFile` filtered to paths matching `/^library\/-?\d+-\d{2}\.org$/u` with `tooLargeForAStep(f.size)`, each mapped to `{ path, mb: f.size / 1_048_576, writes: f.writes, most: Math.floor(f.size / STEP_COSTS.landChars) + 1 }`. Declare `let largeMonths: Array<{ path: string; mb: number; writes: number; most: number }> = []` beside `apart`, before the `try`, and assign it.
   - **`peakAfterLanding`**: `heap.peakAt` minus the time of the last `'landed'` step at or before it, or null.
4. Add `lagMs`, `largeMonths`, `peakAfterLanding` and `heap.series` to `catchUp`, so they land in the results JSON.
5. Print three lines, with numbers through `String()` or `toFixed`:
   - `[probe] catch-up: each large month written: <path> <writes> times (at most <most>), …`;
   - `[probe] the longest wait from a rendered step to its landing: <lagMs> ms`;
   - `[probe] the heap's peak came <peakAfterLanding> ms after the landing before it`.
6. After `expect(apart, …)`, add:
   `for (const m of largeMonths) expect(m.writes, `${m.path} written more often than its end and its pages ahead allow`).toBeLessThanOrEqual(m.most)`.

   The renamed node's own heading is outside every Library month in the grown folders: at a million October had 23 writes for 23 landings.

Check: `pnpm --filter @aleph/desktop typecheck` is clean, and the hook's lint on the file is clean.

Commit: `test(audit): the rename probe reads each large month's writes, the longest wait for a landing, and the heap over time (E107)`.

### Step 5: measure after

1. Build into `$SCRATCH/e107-landing/release`, in a command of its own, from `packages/desktop`:
   ```
   npm_config_user_agent="pnpm/9.0.0 npm/? node/$(node -v) darwin arm64" node_modules/.bin/electron-vite build && npm_config_user_agent="pnpm/9.0.0 npm/? node/$(node -v) darwin arm64" node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=$SCRATCH/e107-landing/release
   ```
   Check that `app.asar` is about 116 to 120 MB. Then move the model out: `mv $SCRATCH/e107-landing/release/mac-arm64/Aleph.app/Contents/Resources/models $SCRATCH/e107-landing/models-out`.
2. For each size in turn (100k, then 500k, then a million), each in commands of its own, under the lock:
   - Grow the folder (evalspace is only read):
     ```
     pnpm grow-workspace --from ~/Documents/evalspace --blocks <100000|500000|1000000> --out $SCRATCH/e107-landing/grown-<size>
     ```
   - Before the million, check memory with `vm_stat` (free, inactive and speculative pages × 16,384 bytes). It must be 5 GB or more.
   - Run the probe:
     ```
     env -u ELECTRON_RUN_AS_NODE AUDIT_INDEX_MINUTES=0 AUDIT_OPEN_MINUTES=30 AUDIT_SPEC=rename.spec.ts AUDIT_APP=$SCRATCH/e107-landing/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph AUDIT_WORKSPACE=$SCRATCH/e107-landing/grown-<size> AUDIT_LABEL=e107-landing-<size> pnpm efficiency > $SCRATCH/e107-landing/probe-<size>.log 2>&1
     ```
     It takes about 4, 7.5 and 12 to 20 minutes.
   - Delete `$SCRATCH/e107-landing/grown-<size>` after its run: it holds the user's notes.
3. Read each run against section 4's targets, from its `[probe]` lines and `audit/results/e107-landing-<size>-rename.json`.

### Step 6: the documents

1. **`docs/engine.md`, A rename's catch-up.**
   - In the first paragraph, "(`landSteps`), after asking the folder as any save does; a write in between going first, its save taking them too)" becomes "(`landSteps`, `landNow` in `org-sync/step-costs.ts`), after asking the folder as any save does; a write in between going first, its save taking them too, a large month's aside, below)".
   - "so a crash loses no more than a second of rendering" becomes "so a crash loses no more than a second of rendering, or a large month's pages ahead (below)".
   - In the E107 paragraph, replace "its pages kept ahead land early past `landChars`. So the writer holds one large month ahead at a time." with:

     > A large month lands at the end of its holders' steps, or once its pages ahead pass `landChars`, 64 Mi characters (the user's answer of 2026-12-02, `docs/plans/e107-large-month-landing.md`): the second and the eight files leave it. A save nothing waits for (a typed word's, a reload's whose caller goes on) leaves it ahead unless its writes reach the month's file (`render`'s `keepMonth`); a save something waits for (a quit or a close, History opening, the hand-over's flush, Rebuild Index, a catch-up's own landing, a capture filed from the phone) takes it with everything else. The small files the steps rendered land before a large month's first step. So the writer holds one large month ahead at a time, and at a million blocks a month of 164 M characters is written about three times in a catch-up.

   - In the rules' bullet, nothing changes: the tests named there hold it.
2. **`docs/efficiency-audit.md`, E107.**
   - Add a paragraph `**The landing, <date>** (docs/plans/e107-large-month-landing.md)` with a table by size. Its columns, before and after: heap peak (MiB), each large month's writes, bytes landed, first step to last landing, the longest wait. Add one sentence on where the million's peak came (`peakAfterLanding`, the series).
   - Header, when the million is at or under 1,500 MiB and 500k at or under 1,180: `*(fixed <date>: a step renders the pages its holders are in, and a large month lands at the end of its steps or past 64 Mi characters)*`.
   - Header otherwise: `*(improved 2026-12-01 and <date>: no quit at a million; a large month lands about three times; heap peak still <N> MiB)*`.
3. **`docs/plans/e107-catch-up-memory.md`:** after the "Your answer, 2026-12-02: B." paragraph, add one line: `Planned and built in docs/plans/e107-large-month-landing.md.`
4. **This plan:** add "## Built (<date>)" with the commits, the three runs' numbers, and anything a stop condition reported.
5. **CLAUDE.md:** nothing.

Commit: `docs(e107): a large month lands at the end of its steps or past 64 Mi characters, measured at 100k, 500k and a million`.

Leave these to the main session:
- the cherry-pick to main and the worktree's removal;
- ticking 01a23437-3ef2;
- `--tighten` of the ceilings;
- relaunching the user's Aleph.

## 4. Verification

**Tests written with the change** are W1 to W6 in `step-pages.test.ts` and S1 to S3 in `labels-steps.test.ts` (step 2). These fail before step 3:
- W1, W2 and W3 because `landDue` is missing, and W3 also by its order of steps;
- W4 by its month written;
- S1 and S2 by February's partial writes;
- W6 by its Home writes landing March.

W5 and S3 are guards. `org-writer.test.ts` is unchanged: it is at its ceiling, and it calls `render()` with no `keepMonth`, so its walk holds today's path. W6 walks the new one.

**Commands, run the project's way** (`docs/testing.md`), in the worktree's `packages/desktop`, each under the lock:

| Command | What to expect |
|---|---|
| `pnpm test:guarded electron/main/org-sync/step-pages.test.ts electron/main/labels-steps.test.ts` | 18 and 8 pass, under a minute |
| `pnpm test:guarded electron/main/labels-catch-up.test.ts electron/main/save-job.test.ts electron/main/save-pool.test.ts electron/main/save-away.test.ts` | all pass, about a minute |
| `pnpm test:guarded electron/main/org-sync/org-writer.test.ts` | 59 or more pass, about 2 min |
| `pnpm test:guarded electron/main/writer-role.test.ts electron/main/found-reload.test.ts electron/main/org-sync/reload.test.ts electron/main/idle-check.test.ts` | all pass, about 2 min |
| `pnpm --filter @aleph/desktop typecheck` | clean, about 10 s |
| From the repo root: `pnpm -s check:ratchet` | passes, about 2 s |
| The commit hook at each commit (lint on changed files, knip, depcruise, jscpd, type check, format, secrets, the ratchet) | passes, 4 to 17 s |
| The rename probe at 100k, 500k and a million (step 5) | the targets below, `apart` empty, the probe's expectation met |

The full unit suite and the full e2e suite are not run: nothing in the window changes. The full unit suite waits for EA15's end, after asking the user.

**Targets the probe checks**, read from each run's `[probe]` lines and `audit/results/e107-landing-<size>-rename.json`:

| Blocks | Heap peak, `catchUp.heap.peakUsedMB` (MiB) | Each large month's writes, `largeMonths` | Bytes landed, `written.bytes` | First step to last landing, `totalMs` | Longest wait, `lagMs` |
|---|---|---|---|---|---|
| 100k | rise of 269 or less (restated); expected 230–300 peak; 318 today | October 1, November 1 (2 and 1 today) | 45 MiB or less, expected ~38 (54.5 today) | 3.5 s or less (2.8 today) | reported, expected ~1.5 s (1.07 today) |
| 500k | 1,180 or less (gate); expected 1,150–1,400; 1,561 today | September 1, October 1 or 2, November 1 (2, 6, 4 today) | 350 MiB or less, expected 185–265 (801 today) | 18 s or less (17.4 today) | reported, expected 5–9 s |
| 1M | 1,500 or less (gate); expected 1,300–2,300; 2,685 today | October 3, November 2, September 1, March 1 (23, 9, 4, 1 today) | 1,000 MiB or less, expected ~820 (5,056 today) | 60 s or less, expected ~40 (56.5 today) | reported, expected 10–20 s; from the edit's end to the last landing 60 s or less (the "about a minute") |

Also:
- **Steps:** at 100k the rendered steps' median stays 25 ms or less and the slowest 50 ms or less (21 and 28 today), as E107 held.
- **Landings on the main process:** reported. At a million each holds it 100 to 370 ms today (E107's non-goal). There should now be about 9 of them, where there were 39.

**The memory model behind the expected peaks.** At a landing the main process's heap holds:

| What | Bytes |
|---|---|
| the month's text, two-byte | 2 a character |
| its cut (E107's estimate) | about 1 a character |
| the pages ahead with their cuts | about 3 a character, up to 64 Mi characters |
| the join, a new two-byte text | 2 a character |
| the new cut's arrays (its block index reused) | about 60 MiB at a million |

At a million (October, 163.7 Mi characters) that is about 1,100 MiB before any garbage. At 500k it is about 550 MiB, plus the pages ahead. At 100k it is about 140 MiB.

The save thread's copy (2 bytes a character and the encoded bytes) sits in its own heap inside the shared cage, so the probe's main-process number leaves it out.

The garbage V8 lets build up beyond that is what the landing count changes. The model above cut it by a sixth to a quarter. The app at a million carried about 1.6 GiB of it, and the model about 0.6 GiB. So:
- a small bench and the writer tests verify the landing counts and triggers exactly, and the direction of the heap;
- only the probe at a million shows the app's peak, the collector's behaviour around a landing of 164 M characters, and the lag. The probe's heap series, and the peak's distance from the landing before it, will show which.

**Bytes into the folder.** A landing writes the whole month. Aleph's copy in app data takes as many bytes again.

| Blocks | Today | Expected after |
|---|---|---|
| 1M | 23 × 163.4 + 9 × 121.6 + 4 × 34.4 + small ≈ 5,056 MiB | 3 × 163.4 + 2 × 121.6 + 34.4 + 10 + small ≈ 820 MiB |
| 500k | 801 MiB | 185 to 265 MiB |
| 100k | 54.5 MiB | about 38 MiB |

**What the user sees.** Nothing in Aleph's window changes: the rename shows at once everywhere in the app, as today. The search results, the outline and the phone's snapshot all read the index.
- No status line shows the catch-up. Settings › Workspace › Devices lists each device's line, read-only, with no catch-up state. No renderer code reads `labels_behind`.
- So there are no states and no motion to list (`docs/design-system.md`, Motion).
- The change shows only outside Aleph. In the files (Emacs, another computer reading the synced folder), a large month's holders keep the old name until the month lands. That is up to about a minute after the edit at a million, and about 3 s at 100k, as the user accepted.
- A second computer reloads a 164 MB month about 3 times, where it reloaded it 23 times.

## 5. Risks and stop conditions

Stop and report, with the failing output, in each of these cases:

- **A file differs from a full render** in any test, or `apart` is non-empty in any probe. Report the case and the file. After one informed retry, stop: do not try a third fix.
- **A test marked "fails before" passes on step 1's code** (W6 excepted). Then the reading of the code in this plan is wrong somewhere: name the test, and stop.
- **A gate fails in a way only a protected file could fix.** That includes:
  - a lint finding in `step-costs.ts`' moved lines;
  - a ceiling passed;
  - a knip finding that raises its kind's count;
  - a counter above its ceiling.

  Never edit those files, and never skip the hook.
- **At a million the app quits, or the heap peak passes 1,800 MiB.** Stop after that run. Report the heap series around the peak, the step and landing lines around it, and `peakAfterLanding`. Do not design a third variant: the next piece is item 3ef3, a month written from its parts. Leave the commits on the branch. Write no "fixed" in the ledger. Write this plan's Built section with the numbers.
- **The probe's expectation fails at any size** (a large month written more times than `floor(MiB / 64) + 1`). Finish the remaining sizes, then stop before step 6. Report the step lines between that month's writes. A page rendered again after a landing, or a save other than the catch-up's, would show there.
- **Memory under 5 GB before the million's run.** Wait up to 30 minutes for it. If it is still under, stop and report.
- **At 100k, the rendered steps' median passes 25 ms or the slowest passes 50 ms.** Report it and leave `STEP_COSTS` alone.

Not a stop: a million or 500k between its gate and 1,800 MiB. Report it as the gate missed, and write the ledger's header as "improved" (step 6).

Risks that need no stop, written here so the executor can name them:
- **Two renames at once whose holders share a large month**, or a node a typing defers while another's month is under way. The month lands when the node in the step has no holder left in it, so it can land more often than the rule says, and the second node reads it again (about 0.5 s at a million). This is as today.
- **A typed save large enough for the jobs process** (more than 500 blocks named) drops what the steps rendered, and the catch-up starts the node over. This is as today. A save that keeps the month now leaves the month out of `pastBounds`, so fewer typed saves cross that bound.
- **Typing pauses the catch-up**, so while the person types the files hold the old name past the minute. This is as today.
- **The hand-over's debounced saves keep the month.** The hand-over waits for the catch-up to finish and land, as today. Its flush lands everything.
- **A crash loses up to a large month's pages ahead**, about 10 to 20 s of steps at a million. The next launch starts the node over, as today: its progress is kept in memory only.
- **A rename made again while the month is kept.** The kept pages hold the name before it. The steps start the node over in the same month and render the new name over them. A landing in between writes the name before, which `labels_behind_names` lists. This is as today, where the typed save would have written it.

Hard rules from `docs/testing.md`:
- Never package into `release/`. Every build goes to `$SCRATCH/e107-landing`.
- Prefix every app run with `env -u ELECTRON_RUN_AS_NODE`.
- Stop a test's app by its pid, never by bundle id.
- Leave the user's running Aleph, his iPhone and the workspace in iCloud alone. Evalspace is only read.
- Delete the grown folders after each run.
- No text from the user's notes goes into tests, docs or commit messages. The renamed node is "the node many values name".

## 6. Open questions

None. The cadence, the bound and the trade in the files' lag are the user's answer of 2026-12-02. The unit of the bound and what counts as large are decided in section 2 from the code and the measurements. The from-scratch design, a month written from its parts, is filed as 01a23437-3ef3. This change leads toward it: it decides when a large month lands, and 3ef3 changes what a landing costs.

## Built (2026-12-02)

On branch `e107-landing`: e5d3fdc0 (step 1, the step costs in a file of their own), 750b5b3d (steps 2 and 3, the tests with the landing rule), 76a124e6 (step 4, the probe), and the documents' commit. Two cases of `org-writer.test.ts` ("a large file read and cut ... is rendered by the next step", two and four files kept) asserted the order decision 4 replaces; on the coordinator's word they now land the small months first, with the file's line count unchanged. The bug they were written for is still reachable by a large file outside the Library, read among the small files with files ahead: a new case in `step-pages.test.ts` holds that shape, and fails with the old bound on kept files. In `labels-steps.test.ts` the source's page dates stay inside a month past the 28th, the large-month cases start from an empty folder, and S2 types a word the folder doesn't hold yet.

Tests: `step-pages.test.ts` and `labels-steps.test.ts` 19 and 8 pass; the save group 60; `org-writer.test.ts` 60; the role and reload group 141. Before step 3, exactly W1, W2, W3, W4, W6, S1 and S2 failed.

Measured with the rename probe (`audit/results/e107-landing-<size>-rename.json`), against section 4's targets:

| Blocks | Heap peak, MiB | Large months written | Bytes landed | First step to last landing | Longest wait | Steps |
|---|---|---|---|---|---|---|
| 100k | 275, rise 253 (target rise 269) | October 1, November 1 | 38.8 MiB (45) | 2.9 s (3.5) | 1.0 s | median 21 ms, slowest 34 |
| 500k | 1,297 (gate 1,180, missed) | September 1, October 2, November 1 | 264.9 MiB (350) | 16.0 s (18) | 5.8 s | 6 landings |
| 1M | 2,688 (gate 1,500, missed; past the 1,800 stop line) | March 1, September 1, October 4 (at most 3), November 2, December 1 | 983.9 MiB (1,000) | 38.6 s (60), 39.7 s from the edit's end | 9.5 s | 11 landings, 155 to 253 ms each for October's and November's |

`apart` was empty at every size. Two stop conditions were met at a million:
- **The heap passed 1,800 MiB** (no quit). The peak came 19.9 s after the first step, in October's second landing by size, 4.7 s after the landing before it: the heap climbed from about 1,100 to 2,338 MiB over the steps between the two landings, gained 350 MiB in the landing, and fell to 1,127 MiB. At 500k the peak came in the last landing (1,142 to 1,297 MiB). Fewer landings left the peak where it was: the steps' garbage between landings sets it. The next piece is 01a23437-3ef3.
- **October was written four times**, past `floor(MiB / 64) + 1 = 3`, so the probe's expectation failed. October's 245 steps rendered 739 M characters for a month of 163: a page that places many holders is rendered again in each step whose holders it places (01a2342b-a6d2), and after a landing those pages count again towards `landChars`. The landings by size came 5.0, 10.2 and 14.1 s after the month's cut, and its end 16.0 s after it.

