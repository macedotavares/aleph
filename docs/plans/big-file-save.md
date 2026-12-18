# A save into one large file renders in the jobs process (backlog #1415)

Plan for macedotavares/aleph-backlog#1415, written 2026-12-07 against main at 910743b9. The briefing session commits it as `docs/plans/big-file-save.md`. Routing: subagent, planner opus/high, executor opus/high (the save path).

## Why

E122 (`docs/efficiency-audit.md`, line 3604) measured the computer that seeds apart. Its note and 100-row paste held the window 1,070 ms at 100k and 17,522 ms at a million. The log line in `/private/tmp/claude-501/s1368/devices/dv-1m.log` says: "1 file held back for the computer that writes them in 17,948 ms, 17,477 ms of it on the main process (101 blocks and 1 child lists named, 1 file rendered, 385,674 rows read)". The file is the page's Library month: 164 M characters.

The routing lives in `s.save` in `packages/desktop/electron/main/session/save.ts`, lines 403–420:

- A debounced save goes to the jobs process when it names more than 500 blocks and lists (`s.writer.waiting() > s.saveJobBlocks`).
- Otherwise `s.writer.render({ files: 8, bytes: 64 MiB })` runs. `pastBounds` in `org-sync/org-writer.ts` (lines 1171–1179) sends a save there only when it reaches more than 8 files, or 2 or more files whose recorded sizes together pass 64 MiB.
- A single file never goes there, whatever its size.

That computer holds no writer role, so its copies are unmarked. The writer then renders the whole month on the main process.

Measured for this plan in plain Node (tsx), on folders grown from `~/.aleph-budgets/small`. Each row is a one-row save into the largest Library month:

| | 100k (16.8 MB file) | a million (164.5 MB file) |
|---|---|---|
| The writer holds the file | 19–20 ms | 195–236 ms |
| Cold, from Aleph's marked copy (read, cut, render) | 58 ms | 555 ms |
| Cold, no copy: the file rendered whole | 1,584 ms (39,284 rows) | 21,154 ms (385,574 rows) |
| The jobs process's whole render (`renderFiles`) | 1,603 ms | 19,159 ms |

At 164.5 MB, reading the copy takes 22–62 ms, hashing it 52 ms and cutting it by heading 195–212 ms. In the EA15 finish-line run, small saves at a million held the main process 149–166 ms. In E122, the jobs-process saves at a million held it at most 142 ms.

## 1. Goal and non-goals

**Goal.** At a million blocks, a debounced save into any one file holds the main process 250 ms or less. This covers the computer that writes the files and the one that holds them back. The longest hold the devices probe records for the computer apart's writes (`apartWrites`) is 250 ms or less at 100k and at a million. The same holds for the new step's one-row save on the first computer (`firstNote`).

**Non-goals.**
- Saves that must land before they return: `settle`, a quit, History opening, the phone's filing, a swap, a rename catch-up's landing, and a failed job's fallback. These still render on the main process, as they do today (decision D7).
- The first save after an index rebuild. The writer's whole-folder render (`coldReason`) makes `away()` answer null, so that save renders on the main process, as today.
- Removing the non-writer's own render. That is E75's item. Here its render moves to the jobs process.
- The computer apart's 283 ms reload of the 164 M-character file (E122's last bullet, `watch-reload`).
- A writer that lives off the main process (decision D10).
- No UI, copy, spec, roadmap or version change. Nothing the user sees changes, so there are no states or motion to list.

## 2. Decisions already made

- **D1. One cost estimate routes the save.** For each file a save reaches, the writer estimates the main process's render time:
- It uses the file's recorded size and what the writer has of the file.
- The estimate reuses `fileCost` from `org-sync/step-costs.ts`, and one new constant prices a whole render.
- Reason: sizes alone cannot tell a held 80 MB file (about 100 ms) from a 1 MB file with no copy (about 135 ms). What the writer has of the file decides the cost.
- **D2. The per-file cost (`saveFileCost`):**
- held: `5 + 1.2 ms/MB`;
- Aleph's copy marked as the writer's render: `5 + 4.2 ms/MB` (read 1.2, cut 1.8, render 1.2);
- neither: `5 + 130 ms/MB`, the new `STEP_COSTS.wholeMsPerMb`.
- A held Library month is charged per MB here: `byPages` is not passed. Reason: a save joins the month's pages, which measured 195–236 ms at 164.5 MB (model: 202).
- Reason for 130: it is the higher of the measured 94.5 ms/MB at 100k and 128.6 ms/MB at a million. An estimate that runs low lets holds through.
- **D3. The bound is 100 ms, as `SAVE_HERE_MS` in `session/state.ts`** (env `ALEPH_SAVE_HERE_MS`, session field `s.saveHereMs`).
- Reason: a landing at a million holds 149–166 ms on its own. Adding at most 100 ms of render keeps the total under 250.
- This gives these limits for staying on the main process: a held file up to 79 MB, a file with a marked copy up to 22.6 MB, a file with neither up to 0.73 MB.
- **D4. The 500-block rule and the 8-file rule stay. The 64 MiB rule goes.**
- The block count is checked before any drain, so it is the cheap first test.
- 8 files matches `CATCH_UP_LAND_FILES`.
- The estimate covers what the bytes rule did, because two large files with copies already pass 100 ms.
- **D5. The job renders by heading from Aleph's copy when it safely can.** A reached file qualifies when its copy is marked as the writer's render (`LastWritten.isRendered`) and the copy's bytes hash to the blob the index records (`blobOfBytes`).
- Such a file renders through `new HeldFile(db, path, copy)`, `heard(reached.changes)` and `renderHeld([file])`. That is the same path the main writer takes for a file it starts from that copy (`OrgWriter.start`).
- Every other file renders whole, as today.
- The job reads the marks itself from `lastWrittenDir(job.dir)`. Reason: `LastWritten` writes the marks file through on every change, so the job's ask needs no new field.
- Reason for the whole design: after `away()` the writer holds nothing, so the main process would render exactly this. The job does the same work off the window. At a million, a writer's one-row save then costs the job about 1 s, against 19 s for a whole render.
- **D6. The job's answer gains `byHeading`, and the away log line names it.** The text `, N by heading from Aleph's copies` goes after `heap N MB`. Reason: the regex `IN_JOB` in `audit/large-write.spec.ts` matches the start of the line and must keep matching.
- **D7. Forced landings keep rendering on the main process.** Reason: their callers need the save landed on return. No case is slower than today.
- **D8. A large save's History version waits for the next commit point**, as a main-process save's text does. At that point History takes every file from Aleph's copies (`catchUp`).
- New: `WorkspaceHistory.savedAway(blobs, copyOf)`. `dropPending` lets it go uncommitted.
- A month written from its parts (E107, `TextParts`) keeps today's path: `historyOwed`, then `caughtUp` at once.
- Reason: today every away save commits a version at once. At a million, every one-row save into the giant month would then go away and store a version holding a 172 MB file.
- **D9. A computer that does not write the files uses the same routing.** Its copies are unmarked, so its job renders whole, off the window. Reason: E122's case is this computer. Removing that render is E75.
- **D10. The from-scratch end state is a long-lived writer off the main process**, holding its files there. Every save would render there, and the window would hold only landings.
- It costs a rewrite of the save path and its walks: weeks of work, with every save test written again.
- This plan leads toward it. Saves rendered in the jobs process, by heading from Aleph's copies, are that writer's core.
- The briefing session files it as a backlog idea, since findings go to the backlog.
- **D11. The probe gains one step: the first computer writes a note on one of its pasted rows.** This one-row save lands in the page's month file. Reason: the probe measures the issue's case (the computer apart), and this step also measures the writer's case of "any one file".
- **D12. Commits.**
- A: `fix(save): …` holds the code, the unit tests and `docs/engine.md`.
- B: `test(audit): …` holds the probe step.
- C: `docs(efficiency): …` holds the measured numbers and `Closes macedotavares/aleph-backlog#1415`, made only after the probe passes.
- The executor does not push. The briefing session pushes and posts the `Status:` comment.

## 3. Ordered steps

Work in `/Users/migueltavares/Documents/claude/aleph` on `main`. The briefing session has set `in-progress` on #1415 and posted the board's `working` note naming these files:

- `org-sync/step-costs.ts`, `org-sync/org-writer.ts`, `org-sync/org-writer.test.ts`, new `org-sync/save-bounds.test.ts`
- `session/save.ts`, `session/state.ts`, `session/context.ts`
- `save-job.ts`, `save-job.test.ts`, `save-away.test.ts`, `workspace-jobs.test.ts`
- `history/workspace-history.ts`, `history/workspace-history.test.ts`
- `audit/seed-and-rejoin.spec.ts`
- `docs/engine.md`, `docs/efficiency-audit.md`, `docs/plans/big-file-save.md`

All code paths below are under `packages/desktop/electron/main/` unless named otherwise. Unit tests always run from `packages/desktop` as `pnpm test:guarded <files>`.

### Step 0. Check the ground

1. Run `git status --short`. Stop if any file listed above shows edits you did not make.
2. Run `wc -l` on these files and compare against the ceilings in `docs/quality/file-size-ceilings.json`:
 - `history/workspace-history.ts`: 1245 (ceiling 1256)
 - `org-sync/org-writer.ts`: 1467 (ceiling 1467)
 - `org-sync/org-writer.test.ts`: 1475 (ceiling 1475)
 - `session/save.ts`: 818
 - `save-job.ts`: 181
 - Stop if a number differs and the room this plan counts on is gone.
3. Run `pnpm find-similar copy text blob record` and `pnpm find-similar render heading copy group`. Expect nothing that reads Aleph's copy and checks it against the record. Stop if a function does that.

### Step 1. The cost model (`org-sync/step-costs.ts`)

1. Line 1's comment becomes: `// What a step of a rename's catch-up costs the main process, when what the steps rendered lands, and what a save may render there (EA15b part 2d and 2e; E107; #1415).`
2. In `interface StepCosts`, after `cutMsPerMb`, add:
 ```ts
 /** Rendering a file whole from the index, a MB: one the writer neither holds nor starts from Aleph's copy (#1415). */
 wholeMsPerMb: number
 ```
3. In `STEP_COSTS`, after `cutMsPerMb: 1.8,`, add:
 ```ts
 // A Library month of 16.8 MB rendered whole in 1,584 ms at 100k, and one of 164.5 MB in 21,154 ms at a million (#1415).
 wholeMsPerMb: 130,
 ```
4. At the end of the file, add:
 ```ts
 /** What one save may render on the main process (#1415): a render past it hands its record back and renders nothing (`OrgWriter.render`). */
 export interface SaveBounds {
   /** The files a save renders here at most. */
   files: number
   /** The time the files' renders may come to together, as `saveFileCost` estimates it, in ms. */
   ms: number
   /** Whether Aleph's copy of a file is the writer's render (`LastWritten.isRendered`): a render may start from it. */
   copy: (path: string) => boolean
 }

 /** One file a save reaches: its recorded size in MB, whether the writer holds its text, and whether Aleph's copy of it is the writer's render. */
 export interface SaveFile {
   mb: number
   held: boolean
   copy: boolean
 }

 /**
  * What rendering one file costs the main process (#1415): a file the writer holds renders by heading; one it starts
  * from Aleph's copy is read and cut first; one with neither renders whole from the index. A held Library month counts
  * its render per MB here: a save joins its pages (195 to 236 ms at 164.5 MB).
  */
 export function saveFileCost(f: SaveFile, costs: StepCosts = STEP_COSTS): number {
   return f.held || f.copy ? fileCost({ mb: f.mb, held: f.held }, costs) : costs.fileMs + costs.wholeMsPerMb * f.mb
 }

 /** Whether a render of `files` passes what a save renders on the main process: more files than `bounds.files`, or an estimate past `bounds.ms`. */
 export function pastSaveBounds(files: readonly SaveFile[], bounds: Pick<SaveBounds, 'files' | 'ms'>, costs: StepCosts = STEP_COSTS): boolean {
   if (files.length > bounds.files) return true
   let ms = 0
   for (const f of files) {
     ms += saveFileCost(f, costs)
     if (ms > bounds.ms) return true
   }
   return false
 }
 ```
5. Write `org-sync/save-bounds.test.ts`, the pure part. Use Prettier's format: it is a new file, so run `node_modules/.bin/prettier --write` on it alone. Use the constants `MILLION = 172_524_168`, `HUNDRED_K = 17_571_906` and `const mb = (bytes: number) => bytes / 1_048_576`. The cases:
 - `saveFileCost` at `mb(MILLION)`: held `toBeCloseTo(202.44, 1)`, copy `696.03`, neither `21394.14`, and held with a copy `202.44`.
 - `saveFileCost` at `mb(HUNDRED_K)`: held `25.11`, copy `75.38`, neither `2183.52`.
 - At `mb(524_288)` with neither: `70`.
 - `pastSaveBounds`:
   - `[]` with `{files: 8, ms: 100}` gives false;
   - nine files of `{mb: 0, held: true, copy: false}` give true;
   - one file of 0.5 MB with neither gives false (70 ms);
   - two such files give true (140 ms);
   - one held file at `mb(MILLION)` gives true.
 - The `costs` argument is used: with `{ ...STEP_COSTS, wholeMsPerMb: 1 }`, a file at `mb(HUNDRED_K)` with neither gives false.

Check: `pnpm test:guarded electron/main/org-sync/save-bounds.test.ts` passes. `pnpm typecheck` (in `packages/desktop`) fails only on `pastBounds`/`SaveBounds` in `org-writer.ts` and on `save.ts`, which Step 2 and Step 3 fix. Any other error means a `StepCosts` literal lacks `wholeMsPerMb`: add `wholeMsPerMb: 130` there and note the file.

### Step 2. The writer estimates (`org-sync/org-writer.ts`)

1. Line 45's import becomes: `import { STEP_COSTS, fileCost, landNow, pastSaveBounds, primesFirst, tooLargeForAStep, type SaveBounds, type SaveFile, type StepCosts } from './step-costs.js'`
2. Delete the `SaveBounds` interface and its doc comment (lines 278–287) and the blank line after it.
3. In the `render()` doc comment (lines 843–847), the sentence about `bounds` becomes: "With `bounds` (EA15b part 3, #1415), a render that would reach more files than they allow, or whose files' render the writer estimates past their time (`pastSaveBounds`), renders nothing: the writer takes back what it drained (`giveBack`) and answers null, for the save to render in the jobs process." Keep the comment's line count.
4. Line 900 becomes: `      if (bounds !== undefined && pastSaveBounds(this.saveFiles(paths, unsaved, bounds.copy), bounds, this.steps.costs)) {`
5. In `stepLabels`, replace lines 527–528 (`let records …` and `const sizeOf = …`) with `const sizeOf = this.sizes()`. Keep the comment line above them.
6. After the private method `start()` (it ends near line 1001), add:
 ```ts
   /** A reader of a file's size in bytes: its record's, the records read once, 0 with none; `steps.sizeOf` in the tests. */
   private sizes(): (path: string) => number {
     let records: ReturnType<typeof readOrgFileRecords> | null = null
     return this.steps.sizeOf ?? ((path: string) => (records ??= readOrgFileRecords(this.db)).get(path)?.size ?? 0)
   }

   /** What a save's render of `paths` would start from, file by file (#1415): the files a step rendered (`unsaved`), those the writer holds, and Aleph's copies. */
   private saveFiles(paths: ReadonlySet<string>, unsaved: ReadonlyMap<string, HeldFile>, copy: (path: string) => boolean): SaveFile[] {
     const sizeOf = this.sizes()
     return [...paths].map(path => ({ mb: sizeOf(path) / 1_048_576, held: (unsaved.get(path) ?? this.held.get(path))?.empty === false, copy: copy(path) }))
   }
 ```
7. Delete `pastBounds` with its doc comment (lines 1171–1179) and the blank line after it.
8. In `org-sync/org-writer.test.ts`, replace the case 'a render past its bounds renders nothing and keeps what it drained; the render after it gives the same files' (lines 1426–1447) with the same number of lines:
 ```ts
   it('a render past its bounds renders nothing and keeps what it drained; the render after it gives the same files', () => {
     withWriter((ctx, writer) => {
       // Home's file and a month of the Calendar's.
       updateBlock(ctx, STEP, 'A first step', null)
       updateBlock(ctx, DAY_ROW, 'Something else happened', null)
       const waiting = writer.waiting()
       // More files than the bound allows.
       expect(writer.render({ files: 1, ms: Infinity, copy: () => true })).toBeNull()
       expect(writer.waiting()).toBe(waiting)
       // Files whose estimated render passes the time (#1415): one file alone may.
       expect(writer.render({ files: 100, ms: 0, copy: () => true })).toBeNull()
       expect(writer.waiting()).toBe(waiting)
       const out = writer.render({ files: 100, ms: Infinity, copy: () => false })!
       expect(out.files.size).toBeGreaterThan(1)
       sameAsFull(ctx.db, out)
       updateBlock(ctx, STEP, 'A step, typed again', null)
       expect(writer.render({ files: 1, ms: 0, copy: () => true })).toBeNull()
       const one = writer.render({ files: 1, ms: Infinity, copy: () => true })!
       expect([...one.files.keys()]).toEqual(['home.org'])
       sameAsFull(ctx.db, one)
     })
   })
 ```
9. Add the writer part to `save-bounds.test.ts`.
 - Helper `withWriter(fn)`:
   - `mkdtempSync(join(tmpdir(), 'aleph-save-bounds-'))`, `openDatabase(dir)`, `loadWorkspace(db, SOURCE)` (`SOURCE` and `STEP` from `test-support/writer-workspace.js`);
   - `const size = { bytes: 0 }`;
   - `new OrgWriter(db, null, undefined, undefined, { sizeOf: () => size.bytes })`;
   - `install()`, then one `render()`;
   - `fn(ctx, writer, size)`, then `uninstall()`;
   - `db.close()` and `rmSync(dir, { recursive: true, force: true })` in `finally`.
 - Constants: `BOUNDS = { files: 8, ms: 100 }` and `FIFTY = 52_428_800`.
 - One case, 'a save renders here while its estimate stays under the bound, held, from a copy or whole (#1415)':
   1. `updateBlock(ctx, STEP, 'A first step', null)`; `writer.render()` (unbounded). The writer now holds home.org.
   2. `updateBlock(ctx, STEP, 'A second step', null)`; `size.bytes = FIFTY`. `render({ ...BOUNDS, copy: () => false })` is not null (held: 65 ms).
   3. `updateBlock(ctx, STEP, 'A third step', null)`. Then `const ask = writer.away()!` and `writer.giveBack(ask)`, which leaves nothing held. Record `const waiting = writer.waiting()`. `render({ ...BOUNDS, copy: () => true })` is null (copy at 50 MB: 215 ms), and `writer.waiting()` is still `waiting`.
   4. `size.bytes = HUNDRED_K`. `render({ ...BOUNDS, copy: () => true })` is not null (75 ms).
   5. `updateBlock(ctx, STEP, 'A fourth step', null)`, then `writer.giveBack(writer.away()!)`. `render({ ...BOUNDS, copy: () => false })` is null (2,183 ms).
   6. `size.bytes = 524_288`. `render({ ...BOUNDS, copy: () => false })` is not null (70 ms).

Check: `pnpm test:guarded electron/main/org-sync/save-bounds.test.ts electron/main/org-sync/org-writer.test.ts electron/main/org-sync/step-pages.test.ts` passes (about 4 min). `wc -l org-sync/org-writer.ts` gives about 1456, and must be 1467 or less. `wc -l org-sync/org-writer.test.ts` gives 1475.

If item 2 of the case (held at 50 MB) answers null, the first render did not leave home.org held. Stop and report. Do not change the bound to make it pass.

### Step 3. The session routes by it

1. In `session/state.ts`, after `const SAVE_JOB_BLOCKS = 500`, add:
 ```ts

 /**
  * Or from the time the render would hold the main process, as the writer
  * estimates it from the files' sizes and what it has of them
  * (`saveFileCost`, #1415): past it a debounced save renders in the jobs
  * process, one file alone too. Small saves at a million blocks held the
  * process 149 to 166 ms in the finish-line run, so 100 ms of render
  * keeps a save under 250. `ALEPH_SAVE_HERE_MS` sets another: 0 sends
  * every debounced save that reaches a file there.
  */
 const SAVE_HERE_MS = 100
 ```
 After the line that sets `s.saveJobBlocks`, add: `  s.saveHereMs = Number(process.env['ALEPH_SAVE_HERE_MS'] ?? SAVE_HERE_MS)`
2. In `session/context.ts`, after `saveJobBlocks: number` (line 293), add `  saveHereMs: number`.
3. In `session/save.ts`:
 - Delete the `SAVE_JOB_BYTES` doc comment and constant (lines 37–42) and the blank line after them.
 - Add `import { type SaveBounds } from '../org-sync/step-costs.js'` after the `text-parts.js` import.
 - Right before the doc comment of `s.save` (the one starting "Render what changed and write it"), add:
   ```ts
     /** What a debounced save renders here at most (#1415): `SAVE_JOB_FILES` files, and `saveHereMs` by the writer's estimate, Aleph's copies counted. */
     const hereBounds = (): SaveBounds => ({ files: SAVE_JOB_FILES, ms: s.saveHereMs, copy: (path) => s.last.isRendered(path) })

   ```
 - Lines 413–415 become:
   ```ts
         // One that reaches more files, or costs the main process more, than a save
         // renders here gives its record back and goes there too (#1415).
         const bounded = away ? s.writer.render(hereBounds(), keep) : s.writer.render(undefined, keep)
   ```
 - `s.save` must stay 100 lines or fewer. It is 99 today, and these edits keep its count.

Check: `pnpm typecheck` passes, or fails only on `byHeading`, which Step 4 adds. Run `pnpm test:guarded electron/main/save-away.test.ts electron/main/save-pool.test.ts`: every existing case passes. Their files are small and copies are marked, so their routing does not move. If a case now goes away that went here before, stop and report its name.

### Step 4. The job renders by heading from Aleph's copies (`save-job.ts`)

1. Imports:
 - add `import { readFileSync } from 'node:fs'`;
 - add `blobOfBytes` to the `./org-file-state.js` import;
 - the `./org-sync/file-scope.js` import becomes `HeldFile, renderFiles, renderHeld, type WalkChanges`;
 - the `./workspace-folder.js` import becomes `LastWritten, lastWrittenDir, stageTextsSync, unstage`.
2. In the header comment, after the paragraph about groups, add: "A file whose copy beside the index (`LastWritten`) is the writer's render, and holds the text the index records, renders by heading from that copy, as the main process renders a file it starts from it (`OrgWriter.start`, #1415). The others render whole."
3. In `SavedAway`, after `chars: number`, add:
 ```ts
   /** The files rendered by heading from Aleph's copies, for the log (#1415). */
   byHeading: number
 ```
4. Before `function renderAway`, add:
 ```ts
 /** Aleph's copy of `path` when it is the writer's render and holds the text the index records (#1415); null otherwise, and the file renders whole. */
 function copyText(copies: LastWritten, path: string, record: OrgFileRecord | undefined): string | null {
   const at = record === undefined || !copies.isRendered(path) ? null : copies.fileOf(path)
   if (at === null) return null
   try {
     const bytes = readFileSync(at)
     return blobOfBytes(bytes) === record!.blob ? bytes.toString('utf8') : null
   } catch (err) {
     // why: a copy that won't read costs this file its render by heading alone: it renders whole, as one with no copy.
     console.error(`[org] Aleph's copy of ${path} could not be read for a save:`, err)
     return null
   }
 }

 /** `group`'s texts (#1415): by heading from Aleph's copy where it holds the recorded text, the others whole; null for a shape a render alone can't scope. */
 function renderGroup(db: Database, group: readonly string[], from: { copies: LastWritten; records: ReadonlyMap<string, OrgFileRecord>; changes: WalkChanges }, count: { byHeading: number }): Map<string, string | null> | null {
   const out = new Map<string, string | null>()
   const whole: string[] = []
   for (const path of group) {
     const base = copyText(from.copies, path, from.records.get(path))
     const file = base === null ? null : new HeldFile(db, path, base)
     file?.heard(from.changes)
     const texts = file === null ? null : renderHeld([file])
     if (texts === null) whole.push(path)
     else {
       out.set(path, texts.get(path) ?? null)
       count.byHeading++
     }
   }
   if (whole.length === 0) return out
   const rest = renderFiles(db, whole)
   if (rest === null) return null
   for (const [path, text] of rest) out.set(path, text)
   return out
 }
 ```
 The `record!` adds one `no-non-null-assertion`, which would raise a gate. Write the check without it: `if (at === null || record === undefined) return null` on the line after `const at`. Keep the rest as given.
5. In `renderAway`:
 - after `const records = readOrgFileRecords(db)`, add `  const copies = new LastWritten(lastWrittenDir(job.dir))` and `  const count = { byHeading: 0 }`;
 - in the `render` closure, `const texts = renderFiles(db, group)` becomes `const texts = renderGroup(db, group, { copies, records, changes: reached.changes }, count)`;
 - `unscoped()` returns `byHeading: 0` after `chars: 0`;
 - the final return adds `byHeading: count.byHeading,` after `chars,`.
6. In `session/save.ts`, line 373 ends `… heap ${saved.heapMB} MB` + `, ${String(saved.byHeading)} by heading from Aleph's copies`. Use `String()`, since a number in a template raises `restrict-template-expressions`.
7. In `workspace-jobs.test.ts` line 129, add `byHeading: 0` to the `saved` fixture after `chars: 0`.
8. In `save-job.test.ts`:
 - Imports: add `writeFileSync` to the `node:fs` import, and `LastWritten, lastWrittenDir` from `./workspace-folder.js`.
 - `withWorkspace(fn, opts: { copies?: boolean } = {})`. After the line `for (const [path, text] of start.files) record(path, text)`, add:
   ```ts
       // Aleph's copies beside the index, each marked the writer's render, as the session keeps them (#1415).
       const copies = opts.copies === true ? new LastWritten(lastWrittenDir(dir)) : null
       const keepCopies = () => {
         copies?.replaceAll(folder)
         copies?.markRendered(folder.keys())
       }
       keepCopies()
   ```
   and call `keepCopies()` as the last line of `land`.
 - Add a hoisted tally `const fromCopies = { byHeading: 0 }`. In `check`, after `tally.away++`, add `fromCopies.byHeading += saved.byHeading`.
 - In `check`, the per-file comparisons with the full render change:
   - the two `expect(file.blob …)` and `expect(file.changed …)` lines, and the staged-text check, run when `copies === null || !behind`;
   - with labels behind, a render by heading keeps the holders' old names until the catch-up, as the writer's own does;
   - after `const own = writer.render()`, add:
   ```ts
         // From Aleph's copies the job renders what the save's own path renders from them (#1415).
         if (copies !== null && own.full === null)
           for (const file of saved.files!) expect(file.blob, `${label}: ${file.path}, against the save's own`).toBe(own.files.get(file.path) == null ? null : blobId(String(own.files.get(file.path))))
   ```
   Tests are free of the non-null gate only when the file's frozen count allows it. If ESLint's suppressions for `save-job.test.ts` rise, use the `saved.files ?? []` form.
 - A second describe, `"from Aleph's copies the job renders by heading what the save's own path renders (#1415)"`: runs every `SCENARIOS` entry through `withWorkspace(ws => run(ws.ctx, ws.check), { copies: true })`. Its `afterAll` expects `fromCopies.byHeading` greater than 0 when every case ran (the same guard as the first describe's `afterAll`).
 - Three cases in 'what the job answers', each with `{ copies: true }`:
   1. "a file whose copy is the writer's render, holding the recorded text, renders by heading": `createBlock(ws.ctx, 'A new row', null, HOME, 'zz')`, `groups.calls.length = 0`, `const saved = ws.away()`. Expect `saved.byHeading` greater than 0, `groups.calls.flat()` not to contain `'home.org'`, and home.org's blob to equal `blobId` of the full render's text.
   2. "a copy that holds another text than the record renders whole": first `writeFileSync(join(lastWrittenDir(ws.dir), 'home.org'), '* Something else\n')`, then the same edit and away. Expect `groups.calls.flat()` to contain `'home.org'` and home.org's blob to equal the full render's.
   3. "a copy not marked as the writer's render renders whole": first `new LastWritten(lastWrittenDir(ws.dir)).unmark(['home.org'])`, then the same as case 2.

Check: `pnpm typecheck` passes. `pnpm test:guarded electron/main/save-job.test.ts electron/main/workspace-jobs.test.ts electron/main/org-sync/org-writer.test.ts` passes.

If a SCENARIOS step fails in the copies describe against `own`, the job's render by heading differs from the writer's own render from the same copy. Stop and report the step's label and the file. Do not loosen the comparison.

### Step 5. History takes a large save's version at the next commit point

1. In `history/workspace-history.ts` (11 lines of room under the ceiling; this uses 10):
 - after `private pendingSince: number | null = null` (line 299), add `  private pendingCatchUp: (() => void) | null = null`;
 - after `saved()` (it ends at line 365), add:
   ```ts

     /** A save the jobs process rendered (#1415): at the next commit point its version takes every file the index records from Aleph's copies (`catchUp`), the texts saved before it among them. */
     savedAway(blobs: () => ReadonlyMap<string, string>, copyOf: (path: string) => string | null): void {
       this.pendingCatchUp = () => this.catchUp(blobs(), copyOf)
       this.pendingSince ??= this.now()
     }
   ```
 - `dropPending()`'s body becomes `this.takePending(false)`;
 - `flushSync()` takes the pending version before it drains, so a catch-up it asks is committed in the same drain:
   ```ts
     flushSync(): void {
       if (this.closed) return
       const taken = this.takePending()
       this.drainSync()
       if (taken !== null) this.commitSync(taken, 'aleph', this.now())
     }
   ```
 - `takePending` becomes `private takePending(commit = true): …`. After `this.pendingSince = null`, add:
   ```ts
       const owed = this.pendingCatchUp
       this.pendingCatchUp = null
       if (commit) owed?.()
   ```
 - The text pending beside a version from the copies is still committed after it. The catch-up's version holds the same blobs, so that commit adds nothing ("A text the last version holds commits nothing").
2. In `session/save.ts` `commit()` (lines 118–150):
 - add `recordedBlobs` to the `./context.js` import;
 - replace the block from the comment "A large save hands History no text…" to the end of `if (s.history !== null && !fromCopies) {…}` with:
   ```ts
       // A month written from its parts hands History no text (E107): its version takes every file the index records,
       // from Aleph's copies, once nothing holds it back, as the one after a rename's catch-up does (EA15b part 3, decision 28).
       const fromParts = [...changes.values()].some((text) => text instanceof TextParts)
       if (fromParts && s.history !== null) {
         s.history.dropPending()
         s.historyOwed = true
       }
       // While a rename's holders are behind, the version waits for them (EA15b part 2c).
       const waits = s.versionWaits()
       if (s.history !== null && !fromParts) {
         const texts = away ? null : new Map([...changes].map(([path, text]) => [path, text instanceof EncodedText ? text.text : null]))
         // A filing of the phone's captures is a version of its own (M2),
         // or joins the one after the catch-up.
         if (texts !== null && by === 'phone' && !waits) {
           s.history.record(texts, 'phone', blobs)
         } else {
           // A large save's text never reached this process (#1415): its version takes the files from Aleph's copies, at the same commit point.
           if (texts === null) s.history.savedAway(() => (s.db.open ? recordedBlobs(s.db) : new Map()), (path) => s.last.fileOf(path))
           else s.history.saved(texts, blobs)
           if (!waits && ((s.cutAtSave && clean) || s.history.pendingFor() >= HISTORY_MAX_WAIT_MS)) s.history.commitPending()
         }
       }
   ```
 - The closing block `if (fromCopies) { … setImmediate … }` becomes `if (fromParts) { … }`.
 - The `s.db.open` guard makes the closure answer nothing once the index has closed. Reason: History's version then waits for the next open, whose catch-up commits Aleph's last write (`catchUp` at an open).
3. In `history/workspace-history.test.ts`, add two cases to 'a workspace’s history'. Each writes V2's files as copies under `join(root, 'copies')` (`mkdirSync(dirname(at), { recursive: true })`, `writeFileSync(at, text)`), with `blobs = new Map([...files(V2)].map(([path, text]) => [path, blobId(text)]))`:
 - "a large save's version waits for the next commit point and takes the files from Aleph's copies (#1415)":
   1. `h.record(files(V1), 'aleph')`, `await h.settled()`;
   2. `clock += 60_000`; `h.savedAway(() => blobs, path => join(root, 'copies', path))`;
   3. `await h.settled()`; expect `commits(root)` to have length 1;
   4. `clock += 1_000`; expect `h.pendingFor()` to be `1_000`;
   5. `h.commitPending()`, `await h.settled()`; expect length 2, and `git show main:home.org` to equal `homeOf(V2)`;
   6. then `h.savedAway(() => new Map([['home.org', blobId(homeOf(V1)!)]]), path => join(root, 'copies', path))`, `h.dropPending()`, `h.commitPending()`, `await h.settled()`; expect length 2.
 - "flushSync commits a large save's version while the process waits (#1415)":
   1. `record(V1)`, `await h.settled()`;
   2. `h.savedAway(...)` with V2's copies;
   3. `h.flushSync()`; expect `commits(root)` length 2 right after the call, with no await.
4. In `save-away.test.ts`, the case 'History has one version more, holding the files as they are' (line 557):
 - Rename it 'History has one version more at the next quiet stretch, holding the files as they are'.
 - After the tag's delete lands (`await landed()`, `await settled()`), add `// The version waits for the next commit point, as a save's here does (#1415).` and `expect(versions()).toEqual(before)`.
 - Then `await vi.advanceTimersByTimeAsync(40_000)`, `await landed()`, `await settled()`.
 - Then the existing `const after = versions()` with its checks, and the existing last quiet stretch, unchanged.

Check: `pnpm test:guarded electron/main/history/workspace-history.test.ts electron/main/save-away.test.ts electron/main/history/session-history.test.ts electron/main/labels-catch-up.test.ts` passes. `wc -l history/workspace-history.ts` gives 1255 or less. Before this step, the second History case fails (`savedAway` is not a function). The edited save-away case fails on `toEqual(before)`.

### Step 6. Session cases that fail before the fix (`save-away.test.ts`)

Add both cases to 'a large save renders in the jobs process'. Each sets the env around the session's open and puts back what it found in `finally`:
```ts
const was = process.env['ALEPH_SAVE_HERE_MS']
process.env['ALEPH_SAVE_HERE_MS'] = '0'
// … the open …
if (was === undefined) delete process.env['ALEPH_SAVE_HERE_MS']
else process.env['ALEPH_SAVE_HERE_MS'] = was
```

1. "a one-row save past the bound renders in the jobs process, by heading from Aleph's copy (#1415)", `{ timeout: 30_000 }`:
 1. `const log = vi.spyOn(console, 'log')`, `const error = vi.spyOn(console, 'error')`, `const jobs = hostHere()`.
 2. With the env at 0: `const s = startOn(jobs.host)`, `await landed()`, `await settle(s)`.
 3. `const before = jobs.saves().length`.
 4. `updateBlock(ctx(s), NOTE, 'A note, typed again', null)`, `await vi.advanceTimersByTimeAsync(1_500)`, `await landed()`.
 5. Expect:
    - `jobs.saves()` to have length `before + 1`;
    - the last log line matching `AWAY` to contain `1 by heading from Aleph's copies`;
    - `home()` to contain `'A note, typed again'`.
 6. Then `await vi.advanceTimersByTimeAsync(40_000)`, `await landed()`. Expect `divergence()` false and no `APART` line in `error`.
2. "a computer that does not write the files sends a one-row save past the bound to the jobs process, which renders it whole (#1415)", `{ timeout: 60_000 }`:
 1. Copy the setup of 'a computer that does not write the files holds them back, and its job stages nothing' (line 733) up to the line `await until(() => ctx(b)…'Typed on the first')`. Set the env to 0 only around `startOn(jobs.host, null, 'app-b')` and `await until(() => b.getCtx() !== null)`.
 2. Then `const before = jobs.saves().length` and `updateBlock(ctx(b), NOTE, 'Typed on the other', null)`.
 3. `await until(() => jobs.saves().length > before && ahead().length > 0)`.
 4. Expect:
    - the last save job's `writes` to be false;
    - `stagedLeft('app-b')` to equal `[]`;
    - at least 1 log line matching `/^\[org\] \d+ files? held back for the computer that writes them .*\(in the jobs process: .*0 by heading from Aleph's copies/u`.
 5. `await until(() => home().includes('Typed on the other'))`. Expect `divergence('app-a')` and `divergence('app-b')` false.

Check: run the file once before Step 3 (with `git stash` unavailable to you, verify with the plan's reasoning): today the env is ignored, both saves render here, and both new cases fail on the job count. Run `pnpm test:guarded electron/main/save-away.test.ts`: every case passes.

### Step 7. The engine's description (`docs/engine.md`)

1. Line 404:
 - The sentence beginning "A save that names more than 500 blocks and lists, or reaches more than 8 files, or several whose sizes pass 64 MiB, renders in the jobs process" becomes: "A debounced save that names more than 500 blocks and lists, reaches more than 8 files, or whose render the writer estimates past 100 ms of the main process renders in the jobs process (`save-job.ts`, EA15b part 3; #1415)."
 - Follow it with a new sentence: "The estimate is each reached file's recorded size and what the writer has of it: 1.2 ms a MB for a file it holds, 4.2 for one it starts from Aleph's copy marked as its render, 130 for one it renders whole, and 5 ms a file (`saveFileCost`, `org-sync/step-costs.ts`), so one large file goes there alone."
 - In the clause on the job's render, "renders each whole with `renderFiles`, 8 at a time" becomes: "renders a file whose copy is marked and holds the recorded blob by heading from that copy, as the writer starts a file from it, and every other file whole with `renderFiles`, 8 at a time".
 - "Its version is History's to take from Aleph's copies (`historyOwed`)." becomes: "Its version waits for the next commit point, as a save's here does, and History takes it from Aleph's copies then (`savedAway`)."
2. The rule at lines 432–435: after "holds it to a full render.", add: "From Aleph's copies, `save-job.test.ts` runs the cases again and holds the job to the save's own render from the same copies; `org-sync/save-bounds.test.ts` holds where a save goes."
3. Line 383: "(`catchUp`: at an open whose HEAD lacks Aleph's last write, and after a rename's catch-up or a large save)" becomes "(`catchUp`: at an open whose HEAD lacks Aleph's last write, after a rename's catch-up or a month written from its parts, and at the commit point after a large save, `savedAway`)".

Check: `grep -n "64 MiB" docs/engine.md` finds no line about saves.

### Step 8. Gates and commit A

From the repo root, run each in a command of its own:

1. `cd packages/desktop && pnpm typecheck`: passes.
2. ESLint on the touched files: `node --max-old-space-size=8192 node_modules/eslint/bin/eslint.js` followed by the touched `.ts` files. It must pass with no new suppression. Two fixes if it complains:
 - `renderAway` passes 100 lines or a rule's count rises: lift `renderGroup`'s call site, never the closure, into a top-level function.
 - A `restrict-template-expressions` hit: wrap the number in `String()`.
3. `pnpm knip`, `pnpm jscpd`, `pnpm depcruise`, `pnpm check:ratchet`: each passes.
4. Prettier: `node_modules/.bin/prettier --check` on `session/save.ts`, `session/state.ts`, `session/context.ts` and the new test. These files matched Prettier at HEAD and must still match. Do not run Prettier on `org-writer.ts`, `save-job.ts`, `step-costs.ts` or `workspace-history.ts` unless `--check` passed on them at HEAD.

Commit by path: the files of Steps 1–7. Message: `fix(save): a save into one large file renders in the jobs process, by heading from Aleph's copy (backlog #1415)`. Body:
- the estimate and its bound;
- the job's render from Aleph's copies;
- History's version at the next commit point;
- the attribution lines the session gives.

The commit hook runs ESLint, Prettier, typecheck, knip, depcruise, jscpd and the ratchet, and each must pass. Never use `--no-verify`.

### Step 9. The probe's new step and commit B (`audit/seed-and-rejoin.spec.ts`)

After the `say('firstPaste', …)` line (line 252), add:
```ts

  // 5b. The first computer, which writes the files, notes one of its rows: a one-row save into the page's month (#1415).
  const [noteOn] = firstIds
  if (noteOn === undefined) throw new Error("the first computer's paste made no rows")
  await takeHolds(s.app)
  const noted = Date.now()
  await invokeIn(s.page, 'set_block_note', { id: noteOn, note: 'Noted on the first computer' })
  await waitFor("the first computer's note in its file", () => fileHolds(pageFile, 'Noted on the first computer'), WAIT_MS)
  say('firstNote', { ms: Date.now() - noted, holds: holdsIn(await takeHolds(s.app), noted, Date.now()) })
```
Also add, at the top comment's list of steps, a line for 5b.

Check: `pnpm typecheck` (it covers `-p audit`) passes. Commit B, by path: `test(audit): the devices probe notes a row on the first computer, a one-row save into the page's month (backlog #1415)`.

### Step 10. E2E against a scratch build

The user's Aleph may run, so never package into `release/`. From `packages/desktop`:
```
node_modules/.bin/electron-vite build && \
node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=$SCRATCH/release
env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph node_modules/.bin/playwright test e2e/large-write.spec.ts e2e/history.spec.ts e2e/seeded-apart-rejoin.spec.ts --workers=1
```
Expect every test to pass. Stop a test's app only by its pid.

### Step 11. The measured run (quiet window, about 29 minutes, then the budgets, about 55)

1. Write `$SCRATCH/bigfile/run.sh`, a copy of the runner in `docs/plans/save-path-timings.md`, Step 5 (lines 581–651), with these changes:
 - `OUT=$SCRATCH/bigfile`;
 - `WS=/private/tmp/claude-501/aleph-bigfile`;
 - the lock's tag `bigfile-1415` in its two lines;
 - the probe labels `bf-10k`, `bf-100k` and `bf-1m`.
 - It builds local `main`, which holds commits A and B.
 - Check: `bash -n $SCRATCH/bigfile/run.sh` prints nothing.
2. Ask the briefing session to confirm the quiet window. It confirms the gates session has stopped its runs. Then, each in a command of its own:
 - `ls /private/tmp/claude-501/aleph-ea15-measuring.lock` gives "No such file";
 - `pgrep -fl vitest; pgrep -fl playwright; pgrep -fl electron-builder; pgrep -fl eslint` give nothing.
3. Start `caffeinate -i bash $SCRATCH/bigfile/run.sh` in the background, and wait for its exit notice. Look in at most every 15 minutes.
4. What to expect:
 - `run.log` ends in `done`, and each `bf-*.log` ends in `1 passed` with `[probe] converged: true`.
 - In `bf-100k.log` and `bf-1m.log`:
   - `[probe] apartWrites:` has `"longest"` 250 or less (was 1,070 and 17,522);
   - `[probe] firstNote:` has `"longest"` 250 or less;
   - the second computer's save lines read "held back for the computer that writes them … (in the jobs process: … 0 by heading from Aleph's copies)".
 - At a million, the first computer's paste and note lines read "in the jobs process" with "1 by heading from Aleph's copies".
5. Then the budgets, with the same build and under the lock:
 ```
 cd $SCRATCH/bigfile/wt/packages/desktop
 ( set -o noclobber; echo "budgets-1415 $$" > /private/tmp/claude-501/aleph-ea15-measuring.lock ) && caffeinate -i env -u ELECTRON_RUN_AS_NODE AUDIT_APP=$SCRATCH/bigfile/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph pnpm test:budgets > $SCRATCH/bigfile/budgets.log 2>&1; echo "exit $?" >> $SCRATCH/bigfile/budgets.log; rm -f /private/tmp/claude-501/aleph-ea15-measuring.lock
 ```
 Expect `exit 0`. The catalogue's workspaces (about 28,000 blocks) have no file past the limits, so no gesture's route should move.

### Step 12. The ledger, the plan's measured section, commit C

1. `docs/efficiency-audit.md`:
 - E122's heading suffix becomes "(measured 2026-12-07; fixed <date> by #1415: the writes on the computer apart hold <n> ms at 100k and <n> ms at a million)".
 - After its bullets, add a paragraph "**Fixed <date>** (#1415, `docs/plans/big-file-save.md`)". It gives the run's labels and commit, the `apartWrites` and `firstNote` longest holds at both sizes, the "by heading" counts, and the first computer's paste wall time.
 - Under E75, E77 and E100, add one line each: "Since #1415 (<date>) this render goes to the jobs process once the writer estimates it past 100 ms of the main process; the main process holds the landing alone."
2. `docs/plans/big-file-save.md`: append `## Measured (<date>)` with the numbers above and the budgets' exit code.
3. Commit C, by path: `docs(efficiency): a save into one large file measured at 100k and a million (backlog #1415)`, with `Closes macedotavares/aleph-backlog#1415` in the body.
4. Clean up:
 - `git worktree remove --force $SCRATCH/bigfile/wt`;
 - remove `/private/tmp/claude-501/aleph-bigfile` (it holds copies of the user's notes) and `$SCRATCH/release`.

Hand back to the briefing session. It pushes, posts the `Status:` comment, rebuilds the user's Aleph and closes the board note.

## 4. Verification

**Tests written with the change.**

| File | What it holds | Before the fix |
|---|---|---|
| `org-sync/save-bounds.test.ts` (new) | The cost model's numbers, and the writer's routing for held, copy and whole files at 0.5, 16.8 and 50 MB | Fails: no `saveFileCost`, no `ms` bound |
| `org-sync/org-writer.test.ts` (edited case) | One file alone may now pass the bound | Fails: `bytes` bound semantics |
| `save-job.test.ts` (copies describe, three cases) | The job's render by heading equals the save's own render from the same copies, and a wrong or unmarked copy renders whole | Fails: no `byHeading`, no copy read |
| `history/workspace-history.test.ts` (two cases) | A large save's version waits for a commit point; `flushSync` commits it; `dropPending` lets it go | Fails: no `savedAway` |
| `save-away.test.ts` (two new cases, one edited) | A one-row save past the bound goes to the job, by heading on a writer and whole on a non-writer; History's version comes at the quiet stretch | Fails: the saves render here; the version comes at once |
| `audit/seed-and-rejoin.spec.ts` (step 5b) | The writer's one-row save into the big month, measured | Measures it |

**Commands, run the project's way** (`docs/testing.md`; `pnpm test:guarded` in `packages/desktop`, never plain `pnpm test`):

1. ```
 pnpm test:guarded electron/main/org-sync/save-bounds.test.ts electron/main/org-sync/org-writer.test.ts electron/main/org-sync/step-pages.test.ts electron/main/save-job.test.ts electron/main/workspace-jobs.test.ts electron/main/save-away.test.ts electron/main/save-pool.test.ts electron/main/found-reload.test.ts electron/main/unread-files.test.ts electron/main/idle-check.test.ts electron/main/history/workspace-history.test.ts electron/main/history/session-history.test.ts electron/main/labels-catch-up.test.ts electron/main/writer-role.test.ts electron/main/long-write.test.ts
 ```
 Expect all to pass, in about 6 minutes. At HEAD, the first ten of these passed: 243 tests.
2. ```
 pnpm test:guarded electron/main/document/devices.test.ts electron/main/document/devices-cases.test.ts electron/main/document/devices-in-step.test.ts electron/main/document/devices-joining.test.ts electron/main/document/devices-after-a-take.test.ts electron/main/document/devices-seeded-apart.test.ts
 ```
 Expect all to pass. They run no jobs host for saves, so their saves render here as before.
3. `pnpm typecheck` in `packages/desktop`, then ESLint on the touched files, then `pnpm knip`, `pnpm jscpd`, `pnpm depcruise` and `pnpm check:ratchet` at the root. Each passes.
4. Run `wc -l` on each file with a ceiling. Expect:
 - `org-writer.ts` about 1456 (ceiling 1467);
 - `org-writer.test.ts` 1475 (1475);
 - `workspace-history.ts` 1255 (1256).
5. E2E (Step 10): large-write, history and seeded-apart-rejoin pass.
6. The devices probe (Step 11) in a quiet window: about 29 minutes with its build and grows. `apartWrites` and `firstNote` longest 250 ms or less at 100k and at a million.
7. `pnpm test:budgets` with the probe's build: about 55 minutes, exit 0.

The full unit suite is not run. It is once a stage, after asking the user, and this item is no stage.

**The efficiency catalogue and the budgets.** No gesture is added, so `audit/gestures.spec.ts` and `audit/budgets.json` do not change. The budgets run confirms no ceiling moved.

## 5. Risks and stop conditions

Stop and report to the briefing session when any of these happen:

- `git status` shows edits you did not make in a file this plan touches. The board's other sessions hold the services and the Graph files today.
- A file passes its size ceiling, or any ESLint count, jscpd's baseline or the ratchet rises. Raising one needs a `ratchet:` commit and the user's word.
- The writer case of Step 2 (held at 50 MB) answers null. Its assumption, that the first render leaves home.org held, is wrong.
- A `SCENARIOS` step in the copies describe differs from the save's own render. That is a correctness bug in the job's render by heading.
- Any existing test fails on when a History version is made, other than the case Step 5 edits.
- The probe misses: a hold between 200 and 300 ms means run that size alone again once. A second miss, or a hold past 300 ms, means stop with the logs. Commit C waits.
- The budgets exit 1. Report the gestures it lists.

Known costs that remain. These are no stop conditions, and the briefing session reports them to the user:

- At a million, every save into the 164 MB month runs a job of about 1 to 2 s. The file reaches the disk, and the other computers, that much later. The window stays free.
- On a computer that does not write the files, such a job renders the month whole: about 19 s at a million, with saves after it waiting their turn. E75 removes that render.
- A `settle` during such a job (History opening, a quit, a swap) stops it and renders on the main process. That costs 555 ms with a marked copy at a million, and about 21 s with none, as today.
- The jobs process holds about 1 to 3 GB at a million during a whole render of the month. The E122 run did the same and finished.

## 6. Open questions

None. The from-scratch writer off the main process (D10) is filed as a backlog idea by the briefing session. Its timing is an ordinary backlog choice.

---

Files relevant to the plan (absolute paths):
- /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/session/save.ts
- /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/session/state.ts
- /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/session/context.ts
- /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/org-sync/org-writer.ts
- /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/org-sync/step-costs.ts
- /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/org-sync/file-scope.ts
- /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/save-job.ts
- /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/workspace-folder.ts
- /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/history/workspace-history.ts
- /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/save-away.test.ts
- /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/save-job.test.ts
- /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/org-sync/org-writer.test.ts
- /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/history/workspace-history.test.ts
- /Users/migueltavares/Documents/claude/aleph/packages/desktop/electron/main/workspace-jobs.test.ts
- /Users/migueltavares/Documents/claude/aleph/packages/desktop/audit/seed-and-rejoin.spec.ts
- /Users/migueltavares/Documents/claude/aleph/docs/engine.md
- /Users/migueltavares/Documents/claude/aleph/docs/efficiency-audit.md
- /Users/migueltavares/Documents/claude/aleph/docs/plans/save-path-timings.md (the runner, Step 5)
- Evidence log: /private/tmp/claude-501/s1368/devices/dv-1m.log
- My scratch benches: /private/tmp/claude-501/plan1415/probe (the grown folders are already removed)

Two notes for the briefing session:
- During planning, the other session's History edits were committed as 910743b9. `workspace-history.ts` is now clean at 1245 lines, so this plan's 10 lines fit under its ceiling of 1256.
- The plan has one weak spot: Step 6's note asks the executor to confirm the new cases fail before the fix "by reasoning". Without `git stash` it cannot run them against the old code. If you want a run as proof, have it run the two new save-away cases after Step 6 is written and before Step 3, where they must fail.
