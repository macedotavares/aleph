# E107: a rename's catch-up renders a Library month by the pages its holders are in

Planned 2026-11-30 against main at 35b28db8. This fixes E107 in `docs/efficiency-audit.md`: at a million blocks, the catch-up after a rename ran the main process up to 2,976 MB of the 4,192 MB heap cage. The cage is the one block of memory that the main thread and its worker threads share. The run reached that peak with one Library month of 118 to 163 M characters ahead.

Nothing changes in Aleph's window, and the files keep the same bytes. The changes are in what the writer keeps in memory and what a catch-up step renders. Desktop only.

## Read and measured

**What a step does today (from the code).** `OrgWriter.stepLabels` (`electron/main/org-sync/org-writer.ts`) groups a step's holders by the file their heading is in. It then calls `renderHeld`, which calls `HeldFile.render()` in `org-sync/file-scope.ts`. That render already reads from the index only the headings the holders open: their pages and the rows above them (EA15b part 1b). It still costs the month's size in three places:

- the walk and the serializer visit every page of the month, taking each standing page as a slice of the old text;
- `serializeFiles` joins every part into a new string of the whole month;
- `HeadingCut.after` builds a new cut of the whole month. The cut is the file's text indexed by heading: where each heading starts, its level, its block, and a map from each block to its headings.

So the lead in E107 holds, with one correction. A step reads only its holders from the index. It rebuilds the month's text and the month's cut whole, once per step.

**The bench** (`tsx` on the writer alone, outside the app, under the measuring lock): a month of pages, 1,000 holders fixed, the month growing. For scale, a frame is 16 ms and a step's budget is 50 ms.

| The month | A rendered step (median) | Heap a step leaves behind (median) | Large-object space a step adds |
|---|---|---|---|
| 2.9 MB | 11.6 ms | 23 MB | 0 MB |
| 11.3 MB | 19.2 ms | 27 MB | 33 MB |
| 28.2 MB | 43.4 ms | 79 MB | 76 MB |

Every rendered step made a new whole-month text. At 139 M characters (1.28 M headings, a two-byte string as the grown month's dash makes it):

| Part | Time |
|---|---|
| A scan of the text into a cut | 115 ms |
| A cut built from given headings: its block index alone | 194 ms |
| A join of the month from 1,001 slices and 500 pages | 32 ms |
| Shifting an array of 1.28 M starts | 5 ms |

So today a step at a million costs about 230 ms and some 400 to 600 MB of new memory, which matches E107's 529 steps in 128 s.

**Found on the way, and corrected in the build: a cut keeps no copy of the text it was cut from.** `scanHeadings` takes each `:ID:` as a slice of the text, and V8 stores a slice of 13 characters or more as a pointer into its source string. The ids that `scanHeadings` returns alone do keep the text alive. Measured on a 71.6 M character text with 100,000 ids, after dropping the text and forcing a collection:

- 150 MB stays held when the ids are slices;
- 13 MB stays held once each id is copied with `(' ' + id).slice(1)`.

A cut is another matter. Every id goes into its block index, a `Map`, and V8 copies a `Map`'s string keys into strings of their own, so the slice no longer points into the text. Measured by the executor (2026-12-01) on 40,000 pages, 30.8 MB of two-byte text, the ids kept, the text dropped and collected, the cut made in a function of its own:

| What keeps the ids | Ids as slices | Each id copied |
|---|---|---|
| A cut, Node 26 | 4.7 MB held | 4.0 MB held |
| A cut, Electron 44 | 2.5 MB held | 2.3 MB held |
| `scanHeadings` alone, Node 26 | 32.6 MB held | 5.6 MB held |
| `scanHeadings` alone, Electron 44 | 31.9 MB held | 4.7 MB held |

So the copy was unnecessary, and decision 7 was dropped. A test that kept the cut in a local of its own function held the text through that function's frame, before and after the copy alike: a memory test builds the object in a function of its own.

**Sizes of the grown folder** (the 28k copy in `~/.aleph-budgets/grown`):

- The Library months hold 10.3 of its 11 MB. The largest is `library/2026-10.org` at 4.8 MB.
- `home.org` is 60 KB, every calendar month 37 KB or less, and `tags.org` and `properties.org` under 20 KB.
- `grow-workspace` copies the Library and the calendar's year, shares Home, and pushes each calendar copy a year back. So only the Library months grow with the folder's size.

**Checks run once on main (35b28db8):**

- `labels-catch-up`, `labels-steps` and `save-job` tests: 41 passed in 6 s.
- `org-writer.test.ts`: 59 passed in 123 s.
- `idle-check`, `writer-role`, `found-reload`, `org-sync/reload` and `save-pool` tests: 148 passed in 119 s.
- `@aleph/org`'s `cut.test.ts`: 12 passed.
- `pnpm --filter @aleph/desktop typecheck`: clean.

The planner's bench scripts were in its session scratchpad and are not kept. Nothing below depends on them.

## 1. Goal and non-goals

**Goal.**

- At a million blocks, the rename probe's catch-up ends with no quit, and the main process's JS heap peaks at 1,500 MB or less. Today it reaches 2,976 MB and quits one run in three.
- At every size, what a rendered step costs follows its holders' pages, whatever the month's size: its time, its memory, and the characters it renders.
- Every file still equals a full render after each save. No History version holds a file half caught up.
- The quit, the relaunch and the rebuild after a quit mid-catch-up hold as today.

**Non-goals.**

- The one-time read and cut of a month's copy before its first step (the `read` and `primed` steps). At a million each holds the main process about 100 to 150 ms, once per month per catch-up. They are reported, and left as they are.
- What a landing writes: the whole month, its copy, History. The user chose on 2026-11-20 that a large file is written about once a second. That stands, so one join of the month per landing stays.
- The save thread's copy of the text, which sits in the shared cage while it makes the bytes.
- Every file other than a Library month. Its step renders it whole, as today (decision 3).
- A holder deep inside a large page. Its step renders its page, so the cost follows that page.
- The jobs process's large saves (`save-job.ts`), E39, and the cost model's other constants.

## 2. Decisions already made

1. **A step in a Library month renders only the pages that hold its holders.** Every other page stays the text the writer holds.
   Reason: the bench. Today a step's time and memory follow the month's size, with the holders fixed.
2. **The unit is the page: a level-1 heading of the month.** A page re-rendered once and later reached again renders from its own text.
   Reason: a month writes its pages one after another under the Library, each with one `writeBlock(page, 1, …, LIBRARY_BLOCK_ID, null, …)`, with nothing between them. So a page's text is the same alone or inside its month. A deeper unit would need text replacements nested inside each other.
3. **Only Library month files (`library/<year>-<month>.org`) take the page path.** Every other file's step renders the file whole, as today.
   Reason: the other files stay small at every grown size (60 KB and less at 28k, the same at a million). Each also has its own top-list rules: calendar dates and empty days, Tags, the definitions, Home's preamble and Root's other rows. A page path for them would copy those rules into a second walk.
4. **A held month keeps its text and cut as the last render left them, plus the pages rendered since** (`HeldFile.pages`, keyed by the page's heading in that cut). The save that takes the month joins them once (`fold`), and so does anything that reads its text or cut.
   Reason: one join per landing, 32 ms at 139 M characters. Today the join runs once per step.
5. **When every re-rendered page keeps the same headings in the same order, the fold reuses the old cut's block index and builds only the new starts.** A label change adds no heading and removes none. Otherwise the fold builds the cut in full, once.
   Reason: building the block index takes 194 ms at 1.28 M headings, and shifting the starts 5 ms.
6. **A step renders the month whole, through `render()`, when what the month heard since its last render does any of these:**
   - changes its list of pages (`library`);
   - changes the definitions (`definitions`);
   - changes what reaches a block (`unreached`);
   - names a block the month doesn't hold whose parent is the Library (a new page);
   - names a page whose id heads two level-1 headings.

   Reason: each of these changes what lies between pages. During a catch-up none of them happens unless a write lands between steps.
7. ~~**A cut's ids are strings of their own.**~~ Dropped in the build (2026-12-01): a cut's block index already copies each id, so no copy of the text stays alive (measured above). Step 2 was not built.
8. **`planStep` counts no render cost per MB for a Library month the writer holds.** That file costs `fileMs` (5 ms) and its holders. A month it doesn't hold is read and cut first, as today.
   Reason: a step's render no longer follows the file's size. Left as it is, the model would charge 190 ms per step at a million and take the most holders for the wrong reason.
9. **The step's log line says how many characters the step rendered**, and the probe reads it.
   Reason: it is the probe's proof, at every size, that steps render pages and no step fell back to the whole month.
10. **The rename probe samples the main process's heap every 200 ms through the catch-up, from the test's side** (`app.evaluate(() => process.memoryUsage())`). No heap logging goes into the app.
    Reason: E107's measurement needed a scratch build. Playwright's evaluate goes through the inspector, which runs it inside long tasks too, so the sampler can catch a peak in the middle of a step.
11. **No migration, no change to `LOAD_VERSION`, no file-format change, no version bump.**
    Reason: the files' bytes are unchanged, and this is a ledger fix with no roadmap stage of its own.
12. **The work happens in a worktree of its own:** `.claude/worktrees/e107`, from main.
    Reason: the probes build the app, and another session may be working in the main checkout (`docs/testing.md`, Working in a worktree).
13. **The executor runs on Opus 5.5 at high effort.**
    Reason: the writer's equality with a full render now spans a new state (a text plus pages rendered since). It touches V8's memory behaviour, and the five probe runs need reading against a model of memory. A lighter model would likely miss a subtle wrong text.

## 3. Ordered steps

Paths are under `packages/desktop/` unless they say `packages/org/`. `$SCRATCH` is the executor's own scratchpad.

Hold the measuring lock for every test run, typecheck, build and probe, each in a command of its own:

```
LOCK=/private/tmp/claude-501/aleph-ea15-measuring.lock
( set -o noclobber; echo "e107 $$" > $LOCK ) || exit 1
trap 'rm -f $LOCK' EXIT
```

If another holder has the lock, wait for it. Never remove another holder's lock.

### Step 0: the worktree

```
git worktree add .claude/worktrees/e107 main
cd .claude/worktrees/e107
bash packages/desktop/scripts/worktree-deps.sh
```

Check: `pnpm --filter @aleph/desktop typecheck` passes in the worktree.

### Step 1: the probe samples the heap and reads what a step rendered

In `audit/rename.spec.ts`:

1. **The log line.** Make the `rendered` regex (line ~97) accept an optional suffix:
   ```
   \((\d+) files? ahead, [\d.]+ M characters(?:; ([\d.]+) M characters rendered)?\)$
   ```
   Add `drawn?: number` (M characters) to `Step`, filled from group 5 when present. Update the comment at line ~74 to show the new line.
2. **The sampler.** Just before `s.measure('the edit ended', …)`, start a loop:
   ```ts
   const heap = { start: 0, peakUsed: 0, peakTotal: 0, samples: 0 }
   let sampling = true
   const sampler = (async () => {
     while (sampling) {
       const [used, total] = await s.app.evaluate(() => {
         const m = process.memoryUsage()
         return [m.heapUsed, m.heapTotal]
       })
       if (heap.samples === 0) heap.start = used
       heap.peakUsed = Math.max(heap.peakUsed, used)
       heap.peakTotal = Math.max(heap.peakTotal, total)
       heap.samples++
       await new Promise(r => setTimeout(r, 200))
     }
   })()
   ```
   After `writes.stop()`, set `sampling = false; await sampler`.
3. **The summary.**
   - Add to `catchUp`: `heap: { startMB, peakUsedMB, peakTotalMB, samples }` (MB rounded) and `drawn: { median, most }` over the rendered steps that carry `drawn`.
   - Log `[probe] the catch-up's heap: from <start> MB to a peak of <peakUsed> MB used, <peakTotal> MB allocated (<samples> samples)` and `[probe] a step rendered <median> M characters, <most> at most`.
   - The probe's `expect` stays as it is.

Check: `pnpm --filter @aleph/desktop typecheck` passes.

Commit: `test(audit): the rename probe samples the main process's heap through the catch-up and reads what each step rendered`.

**Then measure "before", on main's code with this probe:**

- Build in a command of its own (`docs/testing.md`, The user's Aleph), with `npm_config_user_agent` set as the worktree section says:
  ```
  node_modules/.bin/electron-vite build && node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=$SCRATCH/release-before
  ```
- Check `app.asar` is about 116 to 120 MB.
- Move the model out into a new folder: `mv $SCRATCH/release-before/mac-arm64/Aleph.app/Contents/Resources/models $SCRATCH/models-out-before`.
- Grow the folders, each once, from evalspace (only read):
  ```
  pnpm grow-workspace --from ~/Documents/evalspace --blocks <25000|50000|100000|500000|1000000> --out $SCRATCH/grown-<28k|56k|100k|500k|1m>
  ```
- Run the probe at 100k and at a million, each in a command of its own:
  ```
  env -u ELECTRON_RUN_AS_NODE AUDIT_INDEX_MINUTES=0 AUDIT_OPEN_MINUTES=30 AUDIT_SPEC=rename.spec.ts AUDIT_APP=$SCRATCH/release-before/mac-arm64/Aleph.app/Contents/MacOS/Aleph AUDIT_WORKSPACE=$SCRATCH/grown-100k AUDIT_LABEL=e107-before-100k pnpm efficiency
  ```
  The 100k run takes about 4 min. The million takes about 12 min plus its open.
- Keep `audit/results/e107-before-*-rename.json`.
- A quit at a million is E107 itself: write it down and go on.

### Step 2: a cut's ids are strings of their own

In `packages/org/src/cut.ts`:

- Add `function own(id: string): string { return (' ' + id).slice(1) }`, with a comment giving the reason and the measurement (decision 7).
- Use it in `scanHeadings` for the `:ID:` id and for the placement line's id.
- Use it in `fileTopNode` for the `:ID:` match.
- `datedIdOfHeading` builds its ids, so it needs nothing.

In `packages/org/src/cut.test.ts`, add the test **"a cut's ids hold no part of its text"**:

- Collect garbage the way `test-support/let-go.ts` does: `setFlagsFromString('--expose-gc')`, then `runInNewContext('gc')`.
- Make a text of 40,000 pages, about 400 characters each, with a two-byte dash in each title. Read `heapUsed` after a collection.
- Cut it with `new HeadingCut(text, null)`, drop the text, collect, and read again.
- Expect the growth to stay under a quarter of the text's bytes (`text.length * 2 / 4`).

Check:

- `cd packages/org && node_modules/.bin/vitest run src/cut.test.ts` (seconds) fails before the change and passes after.
- `pnpm --filter @aleph/org typecheck` passes.

Commit: `fix(org): a cut's ids are strings of their own, so it holds no copy of the text it was cut from`.

### Step 3: a cut is spliced from pages rendered again

In `packages/org/src/cut.ts`, `HeadingCut` gains these public methods:

- `idAt(i): string | null`.
- `range(i): readonly [start: number, end: number]`, from `starts[i]` and `ends[i]`.
- `subtreeSize(i): number`: the headings of `i`'s subtree, itself included.
- `topsOf(id): number[]`: for each heading of `id` in `byBlock`, climb `ups` to the level-1 heading (`ups === -1`). Return each such heading once, in index order. Return an empty list when the text holds no heading of `id`.
- `topIndex(id): number`: the one level-1 heading of `id`. Return -1 with none, or with two or more.
- `dropSubtree(i)`: sets `dropped` for `i` and every heading of its subtree.
- `blocks(): IterableIterator<string>`: `byBlock.keys()`.

The constructor takes a fourth parameter, optional: `byBlock?: Map<string, number | number[]>`. When it is given, the constructor uses it and builds no block index. `ends` and `ups` are computed as today. Make `byBlock` a field assigned in the constructor.

Add `static spliced(base, text, pages: ReadonlyArray<{ at: number; cut: HeadingCut }>): HeadingCut`, where `pages` is ordered by `at` and each `at` is a level-1 heading of `base`:

- Walk `base`'s headings in order, keeping `delta`, the characters the text has gained so far.
  - A heading before the next page is pushed with `start + delta`.
  - At a page `at`, push each heading `k` of its cut with `range(at)[0] + delta + cut.starts[k]`, its level, its id and its `full`. Then skip `subtreeSize(at)` headings of `base`, and add `cut.text.length - (end - start)` to `delta`.
- `same` stays true while every page's cut has as many headings as `subtreeSize(at)`, and each `k` has the same id, level and `full` as `base`'s heading `at + k`.
- Return `new HeadingCut(text, base.node, headings, same ? base.byBlock : undefined)`.

In `packages/org/src/cut.test.ts`, add the test **"a text spliced from pages rendered again is cut as a scan cuts it"**:

- A seeded random month: 200 pages, each with 0 to 4 rows nested up to three deep, and some pages with a Properties outline and a value written in full.
- Take a random subset of pages. Give each a new text:
  - half the time the same headings with a changed label, which keeps the shape;
  - half the time a row added or removed, which changes it.
- Cut each new page with `new HeadingCut(pageText, LIB)` and join the month.
- Compare `HeadingCut.spliced(…)` with `new HeadingCut(joined, LIB)` through the public answers: `headings`, `topLevel()`, and `has`, `carries` and `topsOf` for every id. Compare also `holds(id, parent)` and `get(id, parent, level)` for every heading's id with its parent, and `range(i)` for every level-1 `i`.
- Run 50 seeds. One case keeps every page's shape: assert that its block index is the base's (compare with `Object.is` on a test-only read through `(cut as any).byBlock`).

Check: the cut tests pass; `pnpm --filter @aleph/org typecheck` passes.

Commit: `feat(org): a cut finds a heading's page, retires a page's range, and is spliced from pages rendered again`.

### Step 4: a held Library month renders its holders' pages

In `electron/main/org-sync/file-scope.ts`:

1. **The walk.** `export function rendersByPages(path: string): boolean { return LIBRARY_FILE.test(path) }`.
   - `FileScopeWalk.walk(paths, held, pages?: readonly string[])` passes `pages` to `request(path, pages)`.
   - In `request`'s Library branch: `let pages = only ?? this.pages.get(path)`. Call `libraryMonth` and `this.pages.set` only when `only` is undefined. Everything else is as today.
2. **`HeldFile`'s new state:**
   - `private readonly pages = new Map<number, { text: string; cut: HeadingCut }>()`: the month's pages rendered since its text, by their heading in `this.cut`.
   - `private readonly pageOf = new Map<string, number[]>()`: each block a page's text holds, to that page.
   - `readonly byPages = rendersByPages(path)`.

   The invariant goes in a comment: a file with pages is a file a step rendered and no save has taken (`unsaved`). Any save folds it.
3. **Accessors:**
   - `get length(): number`: `cut.text.length` plus, for each page, `text.length - (end - start)`. It never folds.
   - `get empty(): boolean`: `this.cut === null`.
   - `text` and `headings` call `this.fold()` first.
   - `render()` calls `this.fold()` first, then runs as today.
4. **`fold()`:** with no pages, return. Otherwise:
   - order the pages by `at` and build `parts`: base slice, page text, base slice, and so on;
   - `const text = parts.join('')`;
   - `this.cut = HeadingCut.spliced(this.cut!, text, …)`;
   - clear `pages` and `pageOf`.
5. **`renderStep(): { chars: number; byPages: boolean }`.**
   - When `this.byPages && this.cut !== null`, return `this.renderPages()`.
   - Otherwise return `{ chars: this.render()?.length ?? 0, byPages: false }`.
6. **`renderPages()`.** First a phase that reads and changes nothing:
   - If `pending.library`, `pending.definitions` or `pending.unreached.size > 0`, return the whole step: `{ chars: this.render()?.length ?? 0, byPages: false }`.
   - `globals = readGlobals(db)`. `named` = `pending.blocks`, plus `globalsChanged(this.globals, globals)` when `this.globals !== null`.
   - For each id in `named`, `tops = this.topsOf(id)`, where `topsOf` is:
     - the cut's `topsOf(id)`, keeping a top that has a page only if that page's cut `has(id)`;
     - plus `pageOf.get(id)`.
   - An id with no top goes to `absent`. Every other id is listed under its tops: `open: Map<number, string[]>`.
   - For `absent`, read the parents with the statement `render()` uses. A parent equal to `LIBRARY_BLOCK_ID` means the whole step. Every other parent is listed under its tops. A parent with no top is in another file and is passed over.
   - For each top `at` in `open`, `id = this.cut.idAt(at)`. When `id === null` or `this.cut.topIndex(id) !== at`, return the whole step.

   Then render:
   - Set `this.pending = noChanges()`, call `this.walker.forget(changes)`, and set `this.globals = globals`. With `open` empty, set `this.read` to zeros and return `{ chars: 0, byPages: true }`.
   - `cutOf(at)` is `this.pages.get(at)?.cut ?? this.cut`. For each `at` and each listed id, call `cutOf(at).drop(id)`.
   - `held(id, parent)` is false when `parent === LIBRARY_BLOCK_ID`. Otherwise it is `this.cut.holds(id, parent)`, or `holds(id, parent)` from any page in `pageOf.get(parent)`.
   - `const { scope } = this.walker.walk([this.path], held, pageIds)`, with the pages in `at` order. Set `this.read` from `scope` as `render()` does.
   - `model = SerializeModel.loadFiles(db, scope, globals)`.
   - One request per page: `{ path: `${this.path}#${pageId}`, kind: 'library', pages: [pageId] }`. Each has its own subtree cache, `cutOf(at)`, and its own `CutTrace`, in two maps keyed by that path. Call `serializeFiles(model.data, requests, caches, traces)`.
   - For each page, read its text. With none, `throw new Unscoped()`.
   - `cut = HeadingCut.after(text, LIBRARY_BLOCK_ID, cutOf(at), trace)`, then `setPage(at, text, cut)`.
   - Add up the characters and return `{ chars, byPages: true }`.
7. **`setPage(at, text, cut)`.**
   - With an old page at `at`, take `at` out of `pageOf` for each of its blocks.
   - Otherwise call `this.cut.dropSubtree(at)`.
   - Set the page, and add `at` to `pageOf` for each block of `cut.blocks()`.
8. **`renderSteps`.** `export function renderSteps(files: readonly HeldFile[]): { chars: number; byPages: number; whole: number } | null` calls `renderStep()` on each file. It catches `Unscoped` and returns null, as `renderHeld` does. `renderHeld` stays for `render()`.

Check: `pnpm --filter @aleph/desktop typecheck` passes.

### Step 5: the writer and the session use it

In `electron/main/org-sync/org-writer.ts`:

- **`stepLabels`:**
  - `fileOf` returns `{ mb, held, byPages: rendersByPages(path) }`.
  - Replace `renderHeld(rendering) === null` with `const r = renderSteps(rendering)`. When `r === null`, reset as today. Otherwise add `r.byPages` and `r.whole` to a new public `readonly stepsBy = { pages: 0, whole: 0 }`.
  - Set `this.lastRead = { rows: holdersRendered, path: null, bytes: 0, chars: r.chars }`.
  - `lastRead` and `stepRead` gain `chars: number`, which is 0 for `gathered`, `read` and `primed`.
- **`planStep`:** its `fileOf` type gains `byPages?: boolean`. The cost becomes:
  ```
  costs.fileMs + (f.held && f.byPages === true ? 0 : costs.renderMsPerMb * f.mb) + (f.held ? 0 : (costs.readMsPerMb + costs.cutMsPerMb) * f.mb)
  ```
  Update `STEP_COSTS`' comment.
- **`aheadOf`:** add `file.length`.
- **`keep`:** use `file.length` where it read `file.text?.length ?? 0`, and `file.empty` where it read `file.text === null`.

In `electron/main/workspace-session.ts`, `logStep`'s rendered line becomes:
```
… (${files} files ahead, ${(chars / 1_048_576).toFixed(1)} M characters; ${(drawn / 1_048_576).toFixed(1)} M characters rendered)
```
`drawn` is `writer.stepRead.chars`.

Check: `pnpm --filter @aleph/desktop typecheck` passes.

### Step 6: the tests that hold it

Write these with the change (section 4). Then run the unit tests in section 4.

Commit steps 4 to 6 together: `fix(writer): a catch-up step in a Library month renders its holders' pages alone, joined once at the landing (E107)`. The message gives the bench's numbers.

### Step 7: measure "after"

- Build the worktree's head into `$SCRATCH/release-after` and move the model to `$SCRATCH/models-out-after`, as in step 1.
- Run the probe at 28k, 56k, 100k, 500k and a million, each in a command of its own, with labels `e107-after-<size>`. That is about 4 to 12 min each, about 45 min in all.
- Compare each run with the table in section 4.

### Step 8: the documents

- **`docs/engine.md`, A rename's catch-up:** after "a step renders its holders into the writer's kept files and writes nothing", add:

  > A step in a Library month renders only the pages its holders are in (E107, `docs/plans/e107-catch-up-memory.md`): the writer keeps the month as the text it holds, cut by heading, with each page rendered again since beside it (`HeldFile.pages`), and the save that takes the month joins them once (`fold`). A page's text is the same alone or in its month, since a month writes its pages one after another under the Library with nothing between them. A step whose writes changed the month's list of pages, or what reaches it, renders the month whole, as every other file's step does.

  In the rules' bullet, add `org-sync/step-pages.test.ts` beside `labels-steps.test.ts`.
- **`docs/efficiency-audit.md`, E107:**
  - The header becomes `*(fixed <date>: a step renders the pages its holders are in)*`.
  - Add a **Fixed** paragraph: the bench's table, the cut's copy found and fixed, and the probe's numbers before and after at each size.
- **This plan:** add a "Built" section with the commits and the runs.
- **CLAUDE.md:** nothing. No new rule.

Commit: `docs: E107 fixed and measured; a Library month's catch-up by pages in docs/engine.md`.

Leave the merge to main, ticking the backlog, and relaunching the user's Aleph to the main session.

## 4. Verification

**Tests written with the change.**

In `packages/org/src/cut.test.ts`: the two tests of steps 2 and 3. The first fails before the fix.

A new file, `electron/main/org-sync/step-pages.test.ts`. Its data is invented:

- Root, and Home with a node "Draft" and a row.
- Library March 2026: 2,000 pages "Page n", each with three rows "Row n.r".
- A field "stage". Pages where n % 50 = 0 hold `:stage: [[id:<node>][Draft]]`, and so does row 1 of pages where n % 50 = 25. That is 40 page holders and 40 row holders.
- `vi.mock('@aleph/org', …)` wraps `serializeFiles` in `vi.fn` to add up the characters of each call's answers.
- The writer is set up as in `org-writer.test.ts`'s `sized`, with `costs: { ...STEP_COSTS, maxHolders: 10, firstHolders: 10 }`.

Its cases:

1. **A step in a Library month renders only the pages its holders are in.**
   - Rename to "Draft, reviewed", then land the node's save.
   - One step returns `'rendered'`.
   - The characters `serializeFiles` returned during the step stay under a twentieth of March's length, and equal `writer.stepRead.chars`.
   - This fails before the fix, when the step renders the whole month.
2. **Steps to the end, landed every third step, give what a full render gives.**
   - Every file equals `renderFolder(db)`.
   - `labels_behind` is empty.
   - `writer.stepsBy.whole === 0` and `writer.stepsBy.pages > 0`.
   - After each landing, the holders the steps rendered carry the new label in March and the rest the old one (`holderLabels` from `test-support/org-text.ts`).
3. **A row typed in another page of March between steps.** Its save takes the pages ahead, and the files equal a full render once the catch-up ends.
4. **A page rendered twice.** A page holder whose row 1 also holds the value, and both are in different steps. The files equal a full render at the end.
5. **After the landing, a row moved in a page of March** (`movePlacement`). The save reads fewer than 20 rows and equals a full render. This shows the folded cut works for the next save by heading.
6. **The pages a step renders give the text the whole render gives, batch after batch.** This compares two `HeldFile`s, made directly with no writer, on the same index and the same base text of March.
   - Rename the node, then give both the same seeded batches of 1 to 30 ids each. The ids come from three groups:
     - holders;
     - rows that changed (`updateBlock` between batches);
     - ids from another file.
   - After each batch, call `renderSteps([pagesFile])` and `renderHeld([wholeFile])`.
   - Every third batch, `pagesFile.text === wholeFile.text`. After each batch, `pagesFile.length === wholeFile.text!.length`.
   - 40 batches, 5 seeds.
7. **A month that heard its list of pages change renders whole.**
   - On a `HeldFile` of March, call `heard({ blocks: {holder}, unreached: ∅, library: true, definitions: false })`.
   - `renderSteps` returns `{ whole: 1, byPages: 0 }`, and the text equals `renderFiles(db, [MARCH])`.

In `electron/main/org-sync/org-writer.test.ts`:

- Add to `left` a `pages` counter, which `withWorkspace` adds `writer.stepsBy.pages` to before `writer.uninstall()`.
- Beside `if (seed === 0) expect(left.checks).toBeGreaterThan(0)`, add `expect(left.pages).toBeGreaterThan(0)`.
- In "a step's plan", add the case "a held Library month of 160 MB takes 250 holders": `fileOf` gives `{ mb: 160, held: true, byPages: true }`.

**How the guarantees hold.**

- **`org-writer.test.ts` (every file after each save equals a full render).** A page lives only between steps. Any save folds the file before it renders or takes its text, so a save always sees one flat text and one cut. The walk tests then compare it with a full render as they do today. The new walk counter proves the walk meets the page path. Case 6 holds the page path to the whole path at every batch, with no save in between.
- **`labels-catch-up.test.ts` and `labels-steps.test.ts`.** The session's steps, landings, waits, quit and relaunch are unchanged. These tests' months are Library months, so they run the page path. They need no edits and must pass.
- **`save-job.test.ts`.** `away()` drops every held and unsaved file, pages with them, and the job renders whole from the index as today. It needs no edits and must pass.

**Commands, run the project's way** (`docs/testing.md`), each under the measuring lock:

| Command | What to expect |
|---|---|
| `cd packages/org && node_modules/.bin/vitest run src/cut.test.ts` | All pass: 14 tests, seconds |
| `pnpm --filter @aleph/org typecheck` and `pnpm --filter @aleph/desktop typecheck` | Clean |
| In `packages/desktop`: `pnpm test:guarded electron/main/org-sync/step-pages.test.ts electron/main/org-sync/org-writer.test.ts electron/main/labels-steps.test.ts electron/main/labels-catch-up.test.ts electron/main/save-job.test.ts` | All pass, about 2.5 min. `org-writer.test.ts` alone took 123 s on main |
| `pnpm test:guarded electron/main/idle-check.test.ts electron/main/writer-role.test.ts electron/main/found-reload.test.ts electron/main/org-sync/reload.test.ts electron/main/save-pool.test.ts` | 148 pass, about 2 min |
| The rename probe at each size (step 7) | The table below, and no `apart` (the probe fails on one) |

The full unit suite is not run. It waits for EA15's end, after asking the user.

**Targets the probe checks**, from its `[probe]` lines and `audit/results/e107-after-<size>-rename.json`:

- **Heap:** the main process's `heapUsed`, from the first sample to the peak, at most 8 bytes per character of the largest month, plus 50 MB. The 8 bytes cover:
  - the month's text twice for a moment at a landing, 2 bytes per character each as a two-byte string;
  - its cut, about 1 byte per character;
  - garbage not yet collected.
- **Rendered steps:** median 25 ms or less, slowest 50 ms or less, at every size.
- **Characters a step renders:** median under 1 M at every size. At a million, no step past 5 M, which rules out a fall back to the whole month.

| Blocks | Largest Library month | Heap rise, ceiling | Landing on the main process | First step to last landing |
|---|---|---|---|---|
| 28k | ~5 M characters (4.8 MB measured) | 90 MB | 50 ms or less | reported |
| 56k | ~11 M | 140 MB | 50 ms or less | reported |
| 100k | ~20 M | 210 MB | 50 ms or less | 6.3 s or less (EA15b 2e's run) |
| 500k | ~80 M (estimated at half the million's) | 690 MB | 100 ms or less | reported |
| 1M | 118 to 163 M | 1,330 MB, and a peak of 1,500 MB or less (2,976 today) | 100 ms or less | 60 s or less (128 s today) |

The landing's own work at a million is one join, 32 ms at 139 M characters, and the starts shifted, 5 ms. The `read` and `primed` steps are reported with their times. They are not held to these targets.

## 5. Risks and stop conditions

Stop and report, with the failing output, in each of these cases:

- **A file differs from a full render** in any test, or `apart` is non-empty in any probe. Report the shape that differed. After one informed retry, stop: do not try a third fix.
- **Case 6 shows the two paths differing on a page.** That means the serializer reads something across pages that this plan did not find. Name the fact, and stop.
- **`left.pages` stays 0 at seed 0.** Report it: the walk then never meets the page path, and case 6 stands alone.
- **The ids test of step 2 still holds the text** after `own()`. That is V8 behaving otherwise than measured.
- **At a million the app quits**, or the heap peak passes 1,800 MB. Report the samples and the step lines around the peak.
- **At 100k, the rendered steps' median passes 25 ms or the slowest passes 50 ms.** Report it, and leave `STEP_COSTS` alone.
- **At a million, a landing passes 150 ms,** or no fold reuses the block index. Each landing's time is in the log; check the reuse with a temporary log line in the scratch build, never committed.
- **A probe at any size finds a step that rendered the whole month** (a `drawn` near the month's size). Report what the month heard.

Risks that need no stop, written here so the executor can name them:

- **A holder deep in a large page.** Each step re-renders that page, so the step's cost follows the page.
- **The sampler adds a read through the inspector every 200 ms.** Its cost is under a millisecond each, and it can land inside a step.
- **The 1M probe needs about 2 to 3 GB of the Mac's memory** beside the user's Aleph. Run it with nothing else measuring.

Hard rules from `docs/testing.md`:

- Never package into `release/`. Every build goes to `$SCRATCH`.
- Prefix every app run with `env -u ELECTRON_RUN_AS_NODE`.
- Stop a test's app by its pid, never by bundle id.
- Leave the user's running Aleph, his iPhone and the workspace in iCloud alone. Evalspace is only read by `grow-workspace`.
- The grown folders stay in `$SCRATCH` and are deleted after the runs. They hold the user's notes.
- No text from the user's notes goes into tests, docs or commit messages.

## 6. Open questions

None. Nothing the user sees changes, so there is no state or motion to list (`docs/design-system.md`, Motion). The landing cadence the user chose on 2026-11-20 stays as it is.

## Built (2026-12-01)

Merged as 11ecd983 (commits 4a5f2f73, 0572b05c, 327f372f, 0c207dc0, 181bce73, d4ddab7e, 3698a1d3). Step 2 (the ids copy) was dropped: measured on Node 26 and Electron 44, a cut's block index copies its ids already, so `own()` freed nothing (held after dropping the text: 4.7 MB against 4.0 MB with it). Two gaps the executor found were closed (a `CutSet` answering from the cut that holds a subtree, and `byPages` only for a month held with a cut). A second round added month-at-a-time ordering, holders sorted by page, a step bounded by 4 M characters (`stepChars`) and a size landing at 32 M characters (`landChars`).

Result at a million: no quit, 56.5 s from first step to last landing (target 60 s), heap peak 2,685 MiB against the 1,500 MiB gate, so the gate is not met. At 500k the peak is 1,561 MiB against 1,180; at 100k 318 MiB, median step 21 ms (target 25), slowest 28 ms. The peak comes from the landings of a 164 M-character month (23 in a run), each joining the month, copying it to the save thread and building a new cut. Fixing that touches the landing cadence the user chose on 2026-11-20 and waits for his word.

Findings: (1) a landing's join and copy dominate memory at a million; (2) heap ceilings should count every large month held, the save thread's copy and each join; (3) a holder deep in a large page is bounded now (4 M characters a step); (4) two sessions sharing one scratchpad overwrote a script, so each run keeps its own subfolder.

**Your answer, 2026-12-02: B.** A rename's catch-up saves a very large month once its steps finish, or when 64 MB of its pages are waiting, instead of about once a second (small months keep the one-second landing). The files may hold the old name up to about a minute at a million. The from-scratch design, a large month written from its parts with no whole copy in memory, is filed as an item of its own, after this change. Both are in the backlog.

Planned and built in docs/plans/e107-large-month-landing.md.
