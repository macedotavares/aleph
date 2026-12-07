# Seeding and rejoin follow-ups (#1390, #1391, #1392)

Backlog items macedotavares/aleph-backlog#1390, #1391 and #1392. Planned 2026-12-07, at main 6943e396. Routing for each item: subagent, Plan required, Planner opus/high, Executor opus/high. Why: the save path (devices in step).

These are the follow-ups of #1378 (`docs/plans/seeded-apart-rejoin.md`). #1391 is its follow-up 1 and #1392 its follow-up 2. #1390 was found while #1378 was built. #1392 extends what #1363, #1399 and #1400 did for the org files and `.aleph/` (`docs/plans/icloud-placeholders.md`, `docs/plans/icloud-placeholders-reads.md`) to `.aleph/document/` and `.aleph/devices/`.

## Goal

1. **#1390.** A computer that is still seeding never takes the writer role, and never writes a base or the org files of its own lineage. It is apart from its first tick whenever an older lineage is in the folder.
2. **#1391.** No document holds another lineage's operations pending. A computer that kept its document, and one that rejoins, both end with no pending operation from the other lineage, and no base carries any.
3. **#1392.** Aleph asks for a base, a device file or a log that iCloud keeps online only, on macOS 13 (a `.<name>.icloud` placeholder) and on macOS 14 and later (a dataless file). A computer new to the folder joins the base once it downloads, without waiting its full 120 s and seeding apart. An apart computer rejoins once the older base downloads. The writer never rewrites or deletes a base because iCloud evicted its packs.

## Non-goals

- Cleaning up pending operations a document already holds. The live workspace has one device, so it holds none, and the rule "no product code for dev-stage files" applies.
- The phone. It neither reads nor writes `.loro` logs (`packages/mobile` has no `ALG1`).
- Any new string, view or gesture. The opening card's line and the held line already exist.
- Changing the efficiency catalogue (`audit/gestures.spec.ts`). The decision of #1393 on 2026-12-07 is that the rejoin and Open now are not catalogue gestures. Nothing here adds a gesture.
- A spec against real iCloud. macOS 13 can't run on this Mac (macOS 27), and #1399's real spec (`e2e/online-only.spec.ts`) already covers detecting a dataless file.
- Clearing attachments while another computer is apart. This is filed as a follow-up (below).

## What the code does today (main at 6943e396)

Paths are under `packages/desktop/electron/main/` unless named.

### #1390: the lineage is written only when the seed ends

- `document/document.ts:261-273`, `open()`. A document not yet seeded clears its buckets. It then either joins a whole base (`join`, 291-309) or starts `this.seeding` with the seed's peer, `seedPeer(filesSignature(db))` (272). **No lineage is stored** at this point.
- `document/document.ts:610-616`, the end of `seedStep()`. Only here does it set `seed` and `seededAt` (612-613), call `publishLineage()` (615), and run `if (this.writes()) this.startBase()` (616).
- `lineage()` (619-623) returns null while seeding, so the device file (`open()` at 256-257) names no lineage.
- In `document/role.ts`, `decideRole` (114-139) counts a computer as apart only when it has a lineage. The session ticks the role right after `document.open()` (`workspace-session.ts:653`). A computer still seeding is therefore not apart. At its first tick it can take the writer role and write the files. At the seed's end it writes a base of its new lineage. The next role tick (every 5 s) finds it apart and lets go.
- This is harmless because the older lineage wins: `finishBase` keeps an older whole base (`document/folder.ts:392-404`), and `rejoinBase` picks it (`document/rejoin.ts:308-314`). It is still wrong. `writer-role.test.ts:755` says so in a comment ("The second may have written a base of its own while it seeded"), and `e2e/seeded-apart-rejoin.spec.ts:103-111` prints such a base.
- `startBase` (1485-1490) refuses a document with no lineage, and `keepBase` (1459) skips while seeding. The only base written by a seeding computer is the one at the seed's end (616).

### #1391: another lineage's operations stay pending for good

- `document/take-import.ts:94-111`, `unheardLogs`, reads every other device's log whatever its lineage. It is the reader for both takes: `document.ts:776` and `runTakeImport` (`take-import.ts:125`).
- `document/join-buckets.ts:52-84`, `importLog`, does the same for a join and for the rejoin's import (`rejoin.ts:65`).
- An operation that builds on a seed this document lacks stays pending in Loro:
  - `keepTaken` stores it (`document/store.ts:127`);
  - the fold exports it again (`store.ts:164-170`);
  - `snapshot()` returns it (`store.ts:217-229`);
  - `baseStep` writes it into every pack (`document.ts:1515`).
- After a rejoin, the apart computer retires its old logs (`folder.ts:281-285`). Nothing removes what the computer that kept its document already took. It stays pending for good, in every base after it, and in every computer that joins.
- A log's header names no lineage: `ALG1` and 4 flag bytes (`folder.ts:25-27`, `append` 205-211, `readLogFrom` 254-259, `writeFolded` 262-268).
- `take-line.ts:44-55`, `unheardDevices`, counts such a log as waiting, which keeps `inStep()` (`document.ts:1013-1015`) false until a take hears it.

### #1392: `.aleph/document/` and `.aleph/devices/` ignore files kept online only

- **The base.** `folder.ts:342-362`, `baseFound`:
  - It reads the manifest with `readFileSync` (345) and counts a pack only when `statSync` finds it at the manifest's size (354).
  - On macOS 13 an evicted pack is a placeholder, so `statSync` throws ENOENT. The base reads as `arriving` for good.
  - Nothing asks iCloud for it. `askAway` (`workspace-folder.ts:205-212`) is never called for `.aleph/document/`.
  - The wait (`base-wait.ts:21-34`, a poll every second, `baseWaitLimit` 120 s) runs out, and the computer seeds apart.
  - An apart computer's `rejoinDue` (`document.ts:1018-1021`) needs a whole base, so it holds for good too.
  - On macOS 14 a dataless pack stats at its size and counts as here. The join's `readPack` (419-423) then downloads it inside the reading process.
- **The upkeep.** `latestBase(lineage)` (294-304) and `finishBase` (392-404) count only whole bases. After iCloud evicts the writer's own packs, the writer finds no base of its own and writes a new one (`keepBase`, 1458-1470). A newer base's `finishBase` deletes an older lineage's evicted base.
- **The device files.** `readDevice` (147-165) uses `readFileSync`:
  - a placeholder reads as null with no ask;
  - a dataless file downloads inside the main process.
  - `writeDevice` (179-191) compares by reading the file first, which also downloads a dataless one.
- **The logs.**
  - `logs()` (214-233) lists only `DD.loro`, so a placeholder log is invisible: never taken and never asked for.
  - A dataless log is read by `readFileSync` in a take, which downloads it in the main process during an in-ticks take.
  - `foldPastDays` (`document.ts:1439-1450`) reads its own past logs the same way.
- **Helpers to reuse:**
  - `readText(folder, name)` (`workspace-files.ts:236-248`) reads a file under `.aleph/`. It returns `away` and asks for the file when it is online only.
  - `askAway(file, code)` asks at most once a minute per file and batches the files met in one turn.
  - `cloudPlaceholder(path)` (`workspace-folder.ts:62`).
  - `onlineOnlyFile(file)` (253-262), which asks the system only for a size that takes no blocks, cached by stamp.
  - The codes `CLOUD_ONLY_CODE` and `ONLINE_ONLY_CODE` (`@aleph/shared`).
  - `open-job.ts` already imports these modules in the jobs process.

## The from-scratch design, item by item

**#1390. A lineage is fixed the moment its seed begins.** The seed's peer comes from the files' signature, so the lineage is known before the first bucket is written. `open()` stores it and names it in the device file as the seed starts. From then on, every reader works unchanged with no special case:

- the role finds the computer apart from its first tick;
- the device file names its lineage;
- the base manifest takes it.

`seededAt` then means "when the seed began". That is the fairer order between two seeds anyway: the one started first is older.

The brief's candidate was "a seeding document reads as the newest lineage". It is a special case in `decideRole` that every other reader would have to repeat, so I dropped it.

**#1391. A log names its lineage, and a document takes only its own lineage's logs.**

- A log written since #1391 starts with the marker `ALG2`, its 4 flag bytes, then the seed's peer as 64 bits little-endian: 16 bytes.
- An `ALG1` log, written before #1391, reads as before and belongs to any lineage.
- The three readers check a log's head before its records: `unheardLogs`, `unheardDevices`, `importLog`.
- A log of another lineage is recorded as heard with nothing taken (offset 0). Once it changes, the next take reads it from its start. That happens when its owner rejoins and retires it.

Nothing pending enters a document, so nothing reaches a base.

**#1392. The rule of #1399 and #1400 for every file in the folder.** A file kept online only is asked for, read as away, and nothing is written over it.

- **A base:**
  - It is _whole_ when every pack is on disk and downloaded.
  - It is _kept_ when every pack is either on disk or kept online only.
  - Joining and rejoining need whole.
  - The writer's upkeep, and `finishBase`'s keeping of an older lineage, accept kept.
- **A computer waiting on a base asks for it.** Two callers: the first open's wait (every second), and an apart computer's role tick. The wait and the rejoin also wait for the other devices' logs past the base when one is kept online only. A join without them would show older text until the next take.
- **Device files:** kept online only, they read as none and are asked for. Nothing is written over one.
- **Logs:** kept online only, they are listed as away, asked for, and taken once back. A placeholder log already heard is left alone.

None is dropped. #1390 and #1391 both touch the lineage but change different things: when it is written, and what a log carries. Each holds on its own. #1392 builds on neither, so its work is split in two commits (the base, then the devices) to keep each one reviewable.

## Decisions already made

1. The lineage is stored when the seed begins (`open()`), and the seed's end stops writing it. _Reason:_ it is known then, and no reader needs a special case.
2. `seededAt` means the seed's start, and the seed's end gets a log line, `[document] seeded its document: <n> buckets`. _Reason:_ one time per lineage; the devices probe reads the seed's end from the line, so E121's numbers stay comparable.
3. The new line uses `console.warn`. _Reason:_ ESLint allows only `warn` and `error` (`eslint.config.mjs:95`); a `console.log` would add a frozen suppression, which is a gate rise.
4. One `BucketStore.setLineage(l)` writes `seed` and `seededAt`, used by the seed, the join and the rejoin's landing. _Reason:_ three writers of the same two keys become one.
5. A named log starts with `ALG2` and has a 16-byte header. _Reason:_ an older build stops at a marker it doesn't know. A flag inside `ALG1` would let it parse the seed's bytes as a record.
6. The seed is a required parameter of `append`, `writeFolded` and `retireLogs`. _Reason:_ typecheck then finds every caller.
7. A log of another lineage is heard at offset 0 with its size, time and folded flag. _Reason:_ it is skipped until it changes, then read again from its start.
8. `sameSeed(log, mine)` is true when either is null. _Reason:_ logs and documents from before lineages stay readable as today.
9. There is no clean-up of pending operations already stored. _Reason:_ the dev-stage rule, and the live workspace holds none.
10. #1392 reuses `readText`, `askAway`, `cloudPlaceholder` and `onlineOnlyFile`, and adds no new helper of that kind. _Reason:_ one rule and one rate limit for every file in the folder.
11. `baseState()` stays as it is (`none`, `whole`, `arriving`), and never asks. A kept base reports as `arriving`, counting only the packs downloaded, and is preferred over another arriving one when its lineage is oldest. _Reason:_ probes and the role read `baseState` often; the opening card's count rises as iCloud downloads.
12. A new `askForBases(mine)` asks. It is called by `baseComing` and by `rejoinOrHold` when apart. _Reason:_ asking stays with the two callers that wait on a base; `askAway`'s once-a-minute limit holds the rate.
13. The join, the rejoin (`rejoinBase`), `joinWaiting` and the role's `baseLineage` (`session/role.ts:176-179`) stay whole-only. _Reason:_ reading a dataless pack downloads it inside the reader, and the role decision was made whole-only in #1378.
14. The wait and the rejoin also wait for the others' logs past the base that are kept online only (`logsAwayPast`), from the day the base names for each device, inclusive. _Reason:_ a join without them can show older text until a take.
15. A placeholder log with a heard row is left alone. A dataless log whose size or time moved is asked for. _Reason:_ a placeholder lists no size, and iCloud only evicts files that stopped changing.
16. A device file kept online only reads as none, and its owner writes nothing over its own. _Reason:_ the #1400 rule; the ask brings it back within seconds.
17. Four commits, each of which ships alone, in the order below. _Reason:_ each holds its fix with its own failing-first tests.
18. No new string, so no ux-writing pass. _Reason:_ the two lines the user sees already exist.
19. #1392 is held by the fakes: `test-support/icloud-placeholders.ts` (`evict`, `download`) and `test-support/dataless-files.ts` (`makeDataless`, `materialize`, `downloadReads`, with `isOnlineOnly` mocked to `isMadeDataless`). _Reason:_ neither iCloud state can be made on this Mac.
20. The devices probe is re-run at 10k and 100k in one quiet window after commit 4. The million is skipped. _Reason:_ E121's rule re-runs it on a rejoin change; the work added per poll is constant, and two sizes show it.

## Before starting

- **The gates session.** Its repoint commits are on main: `3848eca2` (`blocks.ts` goes) and `2b67dc11` (`placements.ts` goes). Its comment of 17:35 on board note #1383 says `document/` and `session/` are free of its repoint. It now runs a lint burn-down (`no-non-null-assertion`), one folder per commit from a worktree, and skips files that hold someone else's uncommitted edits.
  - The session that briefs the executor reads the board (#1383 and every `working` note) before the spawn and between steps.
  - The executor runs `git log --oneline -20` and `git status --short` before each step.
  - If a gates commit since 6943e396 touches a file a step edits, the executor reads that commit before editing.
  - No `!` (non-null assertion) is added anywhere.
- **Other uncommitted state.** Never touch or stage `docs/plans/big-file-save.md` (staged by another session) or `packages/desktop/build/icon.icon/icon.json` (the user's). Commit by path: `git commit -m "…" -- <paths>`.
- **The board.** The briefing session sets `in-progress` on the three issues and posts a `working` note naming the files below before the spawn.
- **Files clean under prettier at HEAD:** `join-buckets.ts`, `take-line.ts`, `rejoin.ts`, `lineage.ts`, `base-wait.ts`, `session/devices.ts`, `role.ts`. They must stay clean.
- **Files not clean at HEAD:** `document.ts`, `folder.ts`, `take-import.ts`, `store.ts`. Never run `prettier --write` on them; format by hand, matching the lines around.
- **`document.ts` is at its size ceiling (1651 lines).** Every step leaves it at 1651 or below.
- **Before writing each new helper** (`setLineage`, `sameSeed`, `logHead`, `askForBases`, `logsAwayPast`), run `pnpm find-similar <words>` from the repo root. If one already does the same, stop and report. The run of 2026-12-07 found no log-header helper.

## Steps

All commands run in `packages/desktop` unless they say the root.

### Step 1: #1390, a lineage fixed as its seed begins

Files and changes:

1. **`electron/main/document/store.ts`.** Add after `setMeta` (339-342):

   ```ts
   /** The document's lineage (`lineage.ts`): its seed's peer and when the seed began. */
   setLineage(l: Lineage): void {
     this.setMeta('seed', l.seed)
     this.setMeta('seededAt', String(l.at))
   }
   ```

   Also add `import type { Lineage } from './lineage.js'`.

2. **`electron/main/document/document.ts`.**
   - **`open()`, 271-273.** After the line that sets `this.seeding`, add:

     ```ts
     // The lineage is fixed as the seed begins (#1390): beside an older document this computer is apart from its first tick.
     this.store.setLineage({ seed: this.seeding.peer.toString(), at: this.now() })
     this.publishLineage()
     ```

     Then keep `this.schedule()`.

   - **`seedStep()`, 610-616.** Delete the `seed` and `seededAt` `setMeta` lines and the `this.publishLineage()` line. After the `files` line, add:

     ```ts
     console.warn(`[document] seeded its document: ${String(s.plan.buckets.length)} buckets`)
     ```

   - **`join()`, 297-298.** Replace the two lines with `this.store.setLineage({ seed: base.seed, at: base.seededAt })`.
   - **Size.** The file nets 0 lines. Check with `wc -l electron/main/document/document.ts`: it must print 1651 or less. If it prints more, delete the new comment line.

3. **`electron/main/document/rejoin.ts`, 250-251.** Replace the two `setMeta` lines with `old.setLineage({ seed: manifest.seed, at: manifest.seededAt })`.
4. **`electron/main/document/lineage.ts`.**
   - In the header, "A seed records it" becomes "A seed records it as it begins (#1390)".
   - The doc of `at` becomes "When the seed began, ms; …".
5. **`audit/seed-and-rejoin.spec.ts`.** The manifest's and device file's `seededAt` now mark the seed's start, so the probe reads the seed's end from the new line.
   - After `REJOINED` (55), add:

     ```ts
     /** The seed's end (#1390: a lineage's time is its seed's start): the first computer's, and a peer's. */
     const FIRST_SEEDED = /^\d\d:\d\d:\d\d\.\d{3} \[document\] seeded its document: \d+ buckets$/
     const PEER_SEEDED = /^\d\d:\d\d:\d\d\.\d{3} \[peer\] \[document\] seeded its document: \d+ buckets$/
     ```

   - **First computer (163-176).**
     - Take `const aSeeded = linesAt(s.run.log, 0, FIRST_SEEDED)[0]`, and throw `"no line of the first computer's seed"` when it is undefined.
     - `seedMs: aSeeded.at - aIndex.at`, `baseMs: base.made - aSeeded.at`.
     - `seedHolds: holdsIn(aHolds, aIndex.at, aSeeded.at)`, `baseHolds: holdsIn(aHolds, aSeeded.at, base.made + 1000)`.
   - **The computer that seeds apart (216-233).**
     - Keep `bSeed`, used only for the seed comparison.
     - After `b.took('the seed apart')`, add `const bSeeded = await waitFor("the second computer's seed, ended", () => linesAt(s.run.log, bFrom, PEER_SEEDED)[0] ?? null, WAIT_MS)`.
     - `seedMs: bSeeded.at - bIndex.at`, `seedHolds: holdsIn(…, bIndex.at, bSeeded.at + 1000)`.
   - `audit/harness.ts`'s `LOGGED` (157) already keeps `[document]` lines.

6. **`electron/main/writer-role.test.ts`.**
   - Delete the comment line at 755 (it describes the bug).
   - Move lines 737-743 (A types, waits for a base, moves it aside) into a helper `baseHeldAway(): Promise<{ a: WorkspaceSession; documentDir: string }>` in the same `describe`, used by the case at 733 and by the new case. This keeps jscpd from finding a copy.
   - **New case, "a computer still seeding takes no role, and writes no base of its own (#1390)":**
     - stub `ALEPH_BASE_WAIT_MS` to `'0'`, call `baseHeldAway()`, and note the device folders in `.aleph/devices`;
     - `const b = await computer('b')`;
     - for 7 s, sample `b.writesFiles()` every 50 ms, then expect it was never true;
     - expect `a.writesFiles()` true;
     - find B's id (the device folder that appeared), read every `manifest.json` under `documentDir` if it exists, and expect none to have `by` equal to B's id.
     - Timeout 60 s, with `vi.unstubAllEnvs()` in a `finally`.
7. **`electron/main/document/devices-seeded-apart.test.ts`.**
   - Split `seededApart` (53-106): lines 57-78 (A's write after its seed, the base moved aside, C's database, load, recorded files, and C's `WorkspaceDocument`) become `apartComputer(a: Device): { c: Apart['c']; putBack: () => string; close: () => void }`. `seededApart` calls it, then `open()`, `settle()` and the rest as today.
   - Move the `decideRole` call of the case at 128 into `roleBeside(c, a): ReturnType<typeof decideRole>`.
   - **New case, "names its lineage as its seed begins: apart, with no role, before its seed ends (#1390)":** inside `withDevices` with `[true, false]`:
     - `const { c, close } = apartComputer(a)`;
     - `c.doc.open()` with no settle, so the seed is still to run;
     - expect `c.doc.lineage()` to equal `{ seed: expect.any(String), at: c.clock.now }`, with a seed other than A's;
     - expect `c.doc.folder.readDevice(c.doc.identity.id)` to match `{ seed, seededAt: c.clock.now }`;
     - expect `roleBeside(c, a)` to equal `{ do: 'none' }`;
     - `c.doc.settle()`, then expect the lineage unchanged;
     - `close()` in a `finally`.
8. **`e2e/seeded-apart-rejoin.spec.ts`, 103-111.** Keep the loop. Turn the `console.log` into `expect(by, 'a base written while the base was away is the first computer’s (#1390)').toBe(firstDevice)`. The comment above stays: "A base written meanwhile stays beside it: the first computer writes one when its upkeep finds none."
9. **Docs.**
   - `docs/engine.md`, Devices in step. Where the lineage is described, write that a lineage is stored and named in the device file as the seed begins. Add to the rules list "Lineage and the rejoin": "A computer still seeding is apart from its first tick beside an older lineage: it takes no role and writes no base (#1390; `devices-seeded-apart.test.ts`, `writer-role.test.ts`)."
   - `docs/efficiency-audit.md`, E121: one line saying `seededAt` marks the seed's start since #1390 and the probe reads the seed's end from `[document] seeded its document`.

Tests that fail first: run the two new cases against the code before the fix by writing the tests first.

- In `devices-seeded-apart.test.ts`, the new case fails at `lineage()` (null).
- In `writer-role.test.ts`, the new case fails because B takes the files at its first tick, or a manifest by B exists. If it passes before the fix, stop.

Check:

```
pnpm test:guarded electron/main/document/devices-seeded-apart.test.ts electron/main/writer-role.test.ts electron/main/document/store.test.ts electron/main/document/role.test.ts electron/main/open-offload.test.ts
```

Expect every test to pass: 8 in devices-seeded-apart (was 7), 18 in writer-role (was 17). `pnpm typecheck` is clean; it covers `audit/` and `e2e/`.

Commit: `fix(document): a computer's lineage is fixed as its seed begins, so beside an older one it is apart from its first tick (backlog #1390)`, with `Closes macedotavares/aleph-backlog#1390`.

### Step 2: #1391, a log names its lineage

Files and changes:

1. **`electron/main/document/lineage.ts`.** Add:

   ```ts
   /** Whether a log of lineage `log` belongs to a document of lineage `mine` (#1391): a log or a document from before lineages belongs to any. */
   export function sameSeed(log: string | null, mine: string | null): boolean {
     return log === null || mine === null || log === mine
   }
   ```

2. **`electron/main/document/folder.ts`.**
   - **Header comment (lines 1-15).** Add: a log starts with `ALG1` and its flags, or since #1391 with `ALG2`, its flags and its lineage's seed (64 bits, little-endian).
   - **Constants.** Beside `LOG_MAGIC`, add `const NAMED_MAGIC = Buffer.from('ALG2', 'ascii')`, documented as "A log that names its lineage (#1391): then its flags, then its seed's peer in 64 bits".
   - **Module functions:**
     - `logHeader(flags: number, seed: string | null): Buffer`. It returns `ALG1` with flags when `seed` is null, else `ALG2`, the flags and `writeBigUInt64LE(BigInt(seed), 8)`.
     - `readHeader(buf: Buffer): { folded: boolean; seed: string | null; start: number } | null`. It returns null under 8 bytes, or for an unknown marker, or for `ALG2` under 16 bytes. For `ALG1` it returns start 8 and seed null. For `ALG2` it returns start 16 and seed `buf.readBigUInt64LE(8).toString()`.
   - **`append`** becomes `append(records, at, zone, seed: string | null)`, and a new file starts with `logHeader(0, seed)`.
   - **New `logHead(path): { folded: boolean; seed: string | null }`.** It reads the first 16 bytes with `openSync`/`readSync`, as `isFolded` does today, through `readHeader`. An unreadable header gives `{ folded: false, seed: null }`; a failed open throws as `isFolded` does today.
   - **`isFolded(path)`** returns `this.logHead(path).folded`.
   - **`readLogFrom`** returns `{ folded, seed, records, end }`, decoding from `Math.max(h.start, offset)`. An unreadable header gives `{ folded: false, seed: null, records: [], end: 0 }`.
   - **`readLog`** returns `{ folded, seed, records }`.
   - **`writeFolded(path, records, seed: string | null)`** uses `logHeader(FOLDED, seed)`.
   - **`retireLogs(at, zone, seed: string | null)`** passes `seed` to `writeFolded`.
3. **`electron/main/document/take-import.ts`, `unheardLogs` (94-111).**
   - Read `const mine = store.meta('seed')` once.
   - Inside the existing `try`, before `readLogFrom`:
     - read `const head = folder.logHead(log.path)`;
     - when `!sameSeed(head.seed, mine)`, yield `{ device, log, records: [], heard: { size: log.size, mtime: log.mtime, offset: 0, folded: head.folded ? 1 : 0 } }` and `continue`;
     - put a comment above it: "Another lineage's log (#1391): heard with nothing taken, and read from its start once it changes."
4. **`electron/main/document/take-line.ts`, `unheardDevices` (44-55).**
   - Read `mine` once.
   - After the heard check, skip a log whose head names another seed.
   - Read the head in a `try`. Its `catch` carries a `// why:` comment and counts the log as today: a log gone since the listing counts as unheard, as before #1391.
5. **`electron/main/document/join-buckets.ts`, `importLog` (52-84).**
   - Add `seed: string` to `at`, and pass `seed: base.seed` from `importBase`.
   - After `readLogFrom`, when `!sameSeed(got.seed, at.seed)`:
     - if `other`, call `store.setHeard(device, log.day, { size: log.size, mtime: log.mtime, offset: 0, folded: got.folded ? 1 : 0 })`;
     - return 0.
6. **`electron/main/document/document.ts`**, same line count:
   - 755: `this.folder.append(records, this.now(), this.opts.zone, this.lineage()?.seed ?? null)`.
   - 1008: `this.folder.retireLogs(this.now(), this.opts.zone, this.lineage()?.seed ?? null)`.
   - 1444-1445: `const { records, seed } = this.folder.readLog(log.path)` and `writeFolded(log.path, foldRecords(this.store, records), seed)`. A fold keeps the log's own lineage.
   - Check `wc -l` again: still 1651 or less.
7. **Tests:**
   - **`electron/main/document/folder.test.ts`:**
     - Update the calls at 145-148 to pass a seed (`'7'`), and the expectation at 151 to `{ folded: true, seed: '7', records: [] }`.
     - New case: "a log names its lineage in its first 16 bytes, and an old one names none (#1391)". Append under `'123'`, then expect `readLog` and `logHead` to give `seed: '123'` and the records back. Write a log whose first bytes are `ALG1` and 4 zero bytes followed by one record, then expect `seed: null` and the record. Write one under `null`, then expect an `ALG1` header.
     - New case: "a fold and a retire keep the seed they are given".
   - **`electron/main/document/devices-seeded-apart.test.ts`.** New case: "holds no operation of the other lineage pending, on either computer, before the rejoin or after (#1391)". Inside `seededApart`:
     - `pendingIn(d) = d.doc.store.stored().filter((b) => d.doc.store.snapshot(b)?.pending !== undefined)`;
     - expect `[]` for A and C;
     - expect A's heard row for C's log (`a.doc.store.heard(c.doc.identity.id, c.doc.folder.logs()[0].day)`) to have offset 0;
     - `rejoinThroughRecord(c, putBack())`, then `exchange([a, c])`;
     - expect `[]` for both again, and `content(a, STEP)` to be `SECOND`.
   - **`electron/main/document/devices-joining.test.ts`.** New case: "takes no log of another lineage as it joins (#1391)".
     - Before the second computer joins, write a fake device's log: `new DocumentFolder(folder, 'other-lineage').append(<a record copied from the first device's log>, now, zone, '999')`.
     - After the join, expect the joined store's heard row for `'other-lineage'` to have offset 0.
     - Expect no bucket pending.

Tests that fail first:

- In `folder.test.ts`, the new cases fail (no `seed` in the results).
- In `devices-seeded-apart.test.ts`, the #1391 case fails: buckets are pending on A, and the heard offset is above 0.
- In `devices-joining.test.ts`, the case fails: heard offset above 0.
- At runtime before the fix, the extra argument is ignored and an `ALG1` log is written, so these fail for the right reason.

Check:

```
pnpm test:guarded electron/main/document/folder.test.ts electron/main/document/devices-seeded-apart.test.ts electron/main/document/devices-joining.test.ts electron/main/document/document.test.ts electron/main/document/take-progress.test.ts electron/main/document/devices.test.ts electron/main/document/devices-cases.test.ts electron/main/document/devices-after-a-take.test.ts
```

Expect every test to pass. The devices walks stay at 247 of 247 (about 110 s).

Docs: in `docs/engine.md`, Devices in step, add the log's header and the rule to the rules list: "A document takes only its own lineage's logs; another's is heard at offset 0 and read from its start once it changes; a log from before #1391 belongs to any (#1391; `folder.test.ts`, `devices-seeded-apart.test.ts`, `devices-joining.test.ts`)." In `docs/plans/seeded-apart-rejoin.md`, point follow-up 1 to this plan.

Commit: `fix(document): a log names its lineage, and a document takes only its own lineage's logs, so none holds another's operations pending (backlog #1391)`, with `Closes macedotavares/aleph-backlog#1391`.

### Step 3: #1392, a base kept online only

Files and changes:

1. **`electron/main/document/folder.ts`.**
   - **Imports:**
     - `CLOUD_ONLY_CODE` and `ONLINE_ONLY_CODE` from `@aleph/shared`, added to the existing `wallTime` import;
     - `askAway`, `cloudPlaceholder` and `onlineOnlyFile` from `'../workspace-folder.js'`;
     - `readText` from `'../workspace-files.js'`.
   - **Internal types:**
     - `type AwayFiles = Array<[file: string, code: string]>`;
     - `type Found = ({ kind: 'whole'; manifest: BaseManifest } | { kind: 'kept'; manifest: BaseManifest; here: number; total: number } | { kind: 'arriving'; here: number; total: number | null }) & { away: AwayFiles }`.
   - **`baseFound` (342-362)** returns `Found`:
     - **The manifest**, through `readText(this.folder, join('document', version, 'manifest.json'))`:
       - `text`: parse it, printing a parse failure as today;
       - `unreadable`: print it;
       - `away`: push `[the manifest's path, code]`; `readText` has asked already;
       - `missing`: nothing.
     - **Each pack**, with `statSync(path, { throwIfNoEntry: false })`:
       - no file: when `existsSync(cloudPlaceholder(path))`, push `[path, CLOUD_ONLY_CODE]`;
       - a size other than the manifest's: not here;
       - its size, with `st.size > 0 && st.blocks === 0 && onlineOnlyFile(path)`: push `[path, ONLINE_ONLY_CODE]`;
       - otherwise: here.
     - **The result:**
       - `whole` when every pack is here;
       - `kept` when the manifest names its lineage and sizes, and `here + away.length === packs`;
       - otherwise `arriving`.
   - **`baseState` (316-328):**
     - the oldest-lineage whole base first, as today;
     - else the oldest-lineage kept base, returned as `{ kind: 'arriving', here, total }`;
     - else the newest arriving one.
     - The exported `BaseState` type does not change.
   - **`latestBase(lineage)` (299-302)** accepts `whole` or `kept`. Update its doc: the writer counts its own base when iCloud keeps its packs online only.
   - **`finishBase` (400)** keeps a `whole` or `kept` base of an older lineage.
   - **New `askForBases(mine: Lineage | null): void`.** For each version not whole, whose lineage is older than `mine`, or unknown, or for any version when `mine` is null, call `askAway(file, code)` on each of its away files. Write its doc in one sentence. It uses no `!`: take the lineage with `lineageOf(found.manifest)` for `kept` and treat null as unknown.
2. **`electron/main/base-wait.ts`, `baseComing` (27-29).** In the `arriving` branch, call `probe.askForBases(null)` before returning. Import nothing new; the call is a method.
3. **`electron/main/session/devices.ts`, `rejoinOrHold` (118-119).** When `s.role.apart`, call `document.folder.askForBases(document.lineage())` before `s.takeLine.holding()`, with the one-line comment "The older lineage's base, asked for where a sync service keeps it online only (#1392)."
4. **Tests.**
   - **`electron/main/document/folder.test.ts`.** Add the mocks as `workspace-files.test.ts:22-63` has them:
     - `vi.mock('node:fs', …withDataless…)`;
     - `vi.mock` of `'../platform.js'` with `askCloudForFile`, `isOnlineOnly` and `downloadByReading` as `vi.fn()`;
     - in `beforeEach`, `vi.mocked(isOnlineOnly).mockImplementation(isMadeDataless)`;
     - in `afterEach`, reset the mocks and call `forgetDataless()`;
     - mock `'electron'` too, as line 26 there does, only if the import fails without it.
     - Await a turn (`await Promise.resolve()`) before checking an ask, since `askAway` batches by microtask.

     New cases, each with its own temp folder:
     - (a) **"a base whose packs iCloud keeps as placeholders reads as arriving, counting the packs downloaded, and is asked for".** Evict 2 packs, then expect `baseState()` to be `{ kind: 'arriving', here: packs - 2, total: packs }`. Call `askForBases(null)`, then expect `askCloudForFile` once with both paths. Download both, then expect `whole`.
     - (b) **"a dataless pack reads as arriving, is asked for by a read of its own, and nothing here reads it".** `makeDataless(pack)`, then expect `arriving`. Call `askForBases(null)`, then expect `downloadByReading` called with the pack and `downloadReads(pack)` to be 0. `materialize`, then expect `whole`.
     - (c) **"the writer counts its base kept online only as its own, and a newer base keeps an older lineage's kept one".** Evict the packs, then expect `latestBase(its lineage)` to return the manifest. Finish a newer-lineage base, then expect the evicted one's folder still there.
     - (d) **"a manifest iCloud keeps online only is asked for, and the base reads as arriving with no total".**

   - **`electron/main/open-offload.test.ts`.**
     - Add a file-level partial mock of `'./platform.js'`: `async (original) => ({ ...(await original()), askCloudForFile: vi.fn() })`, reset in `afterEach`.
     - **New case in "a computer new to the folder waits for the base", "asks for a base iCloud keeps online only, and joins it before its limit (#1392)":**
       - stub the limit to `'10000'`;
       - call `firstWithBase()` and evict every pack (`globSync` over `pack-*.loro`);
       - mock `askCloudForFile` so its implementation calls `download` on each file;
       - call `second()` and wait for `ready(b)`;
       - expect `askCloudForFile` to have been called, and `seedOfB(a.device)` to equal `a.seed`.
       - If jscpd finds it copies the case at 520, fold the two into one `it.each`.
     - **The #1378 case (419-461).** Move its body into a helper `seededApartThenBack(bringBack: (documentDir: string) => void)`, and run it twice:
       - as today, with `renameSync` back;
       - "an apart computer asks for an older base iCloud keeps online only, and joins it once downloaded (#1392)": rename back, then evict every pack, with `askCloudForFile` downloading as above.

Tests that fail first:

- In `folder.test.ts`: (a) and (d) fail on the ask; (b) fails because the base reads as whole; (c) fails because `latestBase` is null.
- In `open-offload.test.ts`, the wait case fails: B seeds apart at the limit.
- In the apart case, `seededApartThenBack` with eviction times out on the rejoin.

Check:

```
pnpm test:guarded electron/main/document/folder.test.ts electron/main/open-offload.test.ts electron/main/document/devices-seeded-apart.test.ts electron/main/document/devices-in-step.test.ts electron/main/session/asset-hold.test.ts electron/main/workspace-files.test.ts
```

Expect every test to pass. Also run, from the root, `pnpm depcruise` (no new cycle; `workspace-files.ts` does not import `document/`) and `pnpm knip`.

Commit: `fix(document): a base iCloud keeps online only is asked for, joined once downloaded, and kept by the writer (backlog #1392, part 1)`. It has no `Closes` line.

### Step 4: #1392, device files and logs kept online only

Files and changes:

1. **`electron/main/document/folder.ts`.**
   - **`LogFile` (102-108)** gains `away?: string`, documented as: set when a sync service keeps the log online only (#1392). `CLOUD_ONLY_CODE` is for macOS 13's placeholder, listed at size 0 and time 0. `ONLINE_ONLY_CODE` is for a dataless log, listed at its own size and time.
   - **`readDevice` (147-165)** reads through `readText(this.folder, join('devices', device, 'device.json'))`:
     - `missing` and `away` return null; `readText` has asked for an away file;
     - `unreadable` prints as today, then returns null;
     - `text` is parsed in a `try` that prints a parse failure.
   - **`writeDevice` (179-191).** Before the compare read:
     - when the file is missing and its placeholder exists, call `askAway(path, CLOUD_ONLY_CODE)` and return;
     - when `onlineOnlyFile(path)`, call `askAway(path, ONLINE_ONLY_CODE)` and return;
     - comment: "Bytes a sync service keeps online only are asked for, and nothing is written over them (#1392)."
   - **`logs()` (214-233).** Per month, list the folder once.
     - Each `DD.loro`: `statSync`; when `st.size > 0 && st.blocks === 0 && onlineOnlyFile(path)`, mark it away `ONLINE_ONLY_CODE`.
     - Each `.DD.loro.icloud` whose `DD.loro` is not listed: an entry with `path` set to the real name, size 0, mtime 0 and away `CLOUD_ONLY_CODE`.
     - Sort the month's entries by day before adding them.
   - **`removeLog` (271-273)** also removes `cloudPlaceholder(path)`, with `force: true`.
   - **New `logsAwayPast(manifest: BaseManifest): AwayFiles`.** Each other device's logs with `day >= (manifest.logs[device] ?? '')` and `away` set. Doc: "The other devices' logs a base does not hold whole that a sync service keeps online only (#1392)."
2. **`electron/main/document/take-import.ts`, `unheardLogs`.** After the heard check and before the head read:
   - when `log.away !== undefined`, and `was === undefined || log.size > 0`, call `askAway(log.path, log.away)`;
   - then `continue`;
   - comment: "Kept online only (#1392): asked for, and taken once back; a placeholder heard before is left alone."
3. **`electron/main/document/take-line.ts`, `unheardDevices`.** After the heard check:
   - when `log.away !== undefined`, and `was === undefined || log.size > 0`, call `waiting.set(device, waiting.get(device) ?? 0)` so `inStep()` stays false;
   - then `continue`.
4. **`electron/main/document/join-buckets.ts`, `importLog`.** First line after the destructuring:
   - when `log.away !== undefined`, call `askAway(log.path, log.away)` and return 0 with no heard row;
   - the next take reads it once back.
5. **`electron/main/document/document.ts`, 1442.** The condition becomes `if (log.day >= today || this.folded.has(log.day) || log.away !== undefined) continue`. Same line count.
6. **`electron/main/base-wait.ts`, `baseComing`, the `whole` branch:**
   - `const away = probe.logsAwayPast(state.manifest)`;
   - when it is empty, return whole;
   - else call `askAway` on each and return `{ kind: 'arriving', here: state.manifest.packs, total: state.manifest.packs + away.length }`;
   - comment: "The logs past the base come with it (#1392)."
7. **`electron/main/document/rejoin.ts`, `rejoinBase` (308-314).** After the lineage check:
   - call `const away = folder.logsAwayPast(state.manifest)` and `askAway` on each;
   - return `away.length === 0 ? state.manifest : null`;
   - import `askAway` from `'../workspace-folder.js'`.
8. **Tests.**
   - **`electron/main/document/folder.test.ts`:**
     - (e) **"a device file kept online only reads as none, is asked for, and is never written over".** Evict another device's file, then expect `readDevice` to be null and the ask made. Evict its own, call `writeDevice`, then expect no `device.json` and the placeholder still there.
     - (f) **"a log iCloud keeps as a placeholder is listed away at size 0, and removing it removes the placeholder".**
     - (g) **"a dataless log is listed away at its size and time, and nothing reads it".** Expect `downloadReads` to be 0.
   - **New `electron/main/document/devices-away.test.ts`,** with the same `node:fs` and `platform.js` mocks as `folder.test.ts`, on `withDevices`:
     - (1) "another device's log iCloud keeps online only is asked for, and taken once back". A writes and settles; evict A's today log; `exchange`; expect B without the write, `askCloudForFile` with the log, and `b.doc.inStep()` false. `download`, `exchange`, then expect the write.
     - (2) "a log heard and then evicted is left alone". A writes, `exchange`, evict the log, `exchange`; expect no ask and `inStep()` true.
     - (3) "a past day's own log kept online only is not folded, and the upkeep goes on". Model on `document.test.ts:455-485`, which folds yesterday's log. Evict yesterday's log before the day turns; after the fold, expect the placeholder still there and no error printed.
     - (4) The dataless variant of (1): `makeDataless`; expect `downloadByReading` with the log and `downloadReads` 0; `materialize`, then the write is taken.
   - **`electron/main/document/devices-seeded-apart.test.ts`.** Add the `platform.js` mock and a new case, "waits to join again while a log past the base is kept online only, and asks for it (#1392)":
     - `putBack()`, then evict A's newest log;
     - expect `c.doc.rejoinDue()` to be null and `askCloudForFile` called with the log;
     - `download`, then expect `rejoinDue()?.version` to be the version.
   - **`electron/main/open-offload.test.ts`.** New case, "waits while another device's log past the base is kept online only, and asks for it (#1392)":
     - `firstWithBase()`, then A writes once more and flushes;
     - evict A's newest log, with `askCloudForFile` downloading;
     - `second()`, then `ready(b)`;
     - expect `baseHeard(statuses)` true and `askCloudForFile` called with the log path.
   - **`e2e/opening-base.spec.ts`.** New test, "asks for a pack iCloud keeps online only, and joins once it downloads (#1392)", modelled on the test at 176:
     - after `firstWithBase()`, collect the app's lines with `b.app.process().stderr?.on('data', …)` and `stdout`, as `e2e/large-write.spec.ts:44-45` does;
     - evict `pack-05.loro` inline: write `.pack-05.loro.icloud` beside it, then `renameSync` the pack aside;
     - launch B with `ALEPH_BASE_WAIT_MS: '20000'`;
     - expect the line `${WAITING}: 63 of 64 files…`;
     - wait until a collected line contains `pack-05.loro is kept online only (`;
     - rename the pack back and remove the placeholder;
     - `opened(page)`, then expect `seededOfB(dir, base)` to be `base.seededAt`.
     - On a folder outside iCloud, the app's request fails and prints a warning, which says nothing.

Tests that fail first:

- In `folder.test.ts`: (e) fails, since the device reads as null with no ask and a write lands beside the placeholder; (f) fails, since no entry is listed; (g) fails, since there is no `away`.
- In `devices-away.test.ts`: (1) and (4) fail on the ask; (3) prints an error or rewrites the log.
- The #1392 cases in `devices-seeded-apart.test.ts` and `open-offload.test.ts` fail: the rejoin and the join run at once.
- The e2e test fails: no line asks for the pack.

Check:

```
pnpm test:guarded electron/main/document/folder.test.ts electron/main/document/devices-away.test.ts electron/main/document/devices-seeded-apart.test.ts electron/main/open-offload.test.ts electron/main/document/devices.test.ts electron/main/document/devices-cases.test.ts electron/main/document/devices-after-a-take.test.ts electron/main/document/document.test.ts electron/main/document/take-progress.test.ts electron/main/document/devices-joining.test.ts electron/main/writer-role.test.ts
```

Expect every test to pass. The e2e runs as in Verification.

Docs:

- **`docs/engine.md`, the `.aleph/` copies and Devices in step.** Extend the rule "A file in `.aleph/` kept online only" to `.aleph/document/` and `.aleph/devices/`:
  - a base is whole only with every pack downloaded, and kept when each pack is here or online only;
  - the writer keeps a kept base as its own, and `finishBase` keeps an older lineage's;
  - the wait and an apart computer ask for it;
  - the wait and the rejoin wait for the others' logs past the base kept online only;
  - a device file kept online only reads as none, and nothing is written over it;
  - a log kept online only is asked for and taken once back, and one already heard is left alone;
  - an own past log kept online only is not folded.
  - Name the tests that hold it: `folder.test.ts`, `devices-away.test.ts`, `devices-seeded-apart.test.ts`, `open-offload.test.ts`, `e2e/opening-base.spec.ts`.
- **`docs/spec.md`, near 845.** Add one sentence: Aleph asks iCloud for the base and the other devices' changes it keeps online only, and waits for them.
- **`docs/efficiency-audit.md`, E121.** Note the wait's poll now lists the others' logs past a whole base when one is away, and asks at most once a minute per file.
- **`docs/plans/seeded-apart-rejoin.md`.** Point follow-up 2 to this plan.
- **This plan.** Add a Built section with the commits and the measured outcome.

Commit: `fix(document): device files and logs iCloud keeps online only are asked for and taken once back, and a join waits for the logs past its base (backlog #1392)`, with `Closes macedotavares/aleph-backlog#1392`.

## Which ship alone, and the commit order

Each of the four commits ships alone and leaves main green. The order is 1, 2, 3, 4:

- Step 1 is the smallest. It changes what `seededAt` means, which the probe in the same commit follows.
- Step 2 is independent of step 1.
- Steps 3 and 4 both serve #1392; only step 4 closes it.

If the work stops after any commit, the items already closed hold on their own.

After each push, the session posts the item's `Status:` comment and closes the issue by hand. Board note #1425 found that a `Closes` line has never closed an item.

## What the user sees: states and motion

No new string, view or motion. The states use lines that already exist, so no pass with the UX copy skill is needed. If a step finds it needs a new string, stop.

| Moment                                                                 | Today                                                                                                                                          | After                                                                                                                                                     |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A computer seeds beside an older document (#1390)                      | For up to 5 s it may write the files, and it writes a base of its own; then the held line shows                                                | The held line ("Keeping what you write on this computer until your other devices’ changes arrive…") shows from the seed's start, with its existing motion |
| Another lineage's log is in the folder (#1391)                         | Nothing visible; the operations stay pending and grow every base                                                                               | Nothing visible                                                                                                                                           |
| A new computer opens while iCloud keeps base packs online only (#1392) | "Waiting for your other devices’ changes to sync: N of 64 files…" stays at N for 120 s, then the workspace opens apart and the held line shows | The same line counts up as iCloud downloads each pack, then the workspace opens on the base. "Open now" still appears at 5 s, as today                    |
| A log past the base is kept online only on a new computer (#1392)      | Not seen; the join goes on without it                                                                                                          | The same line shows "64 of 65 files…" until it downloads                                                                                                  |
| An apart computer whose older base is online only (#1392)              | The held line stays for good                                                                                                                   | The held line stays until the base downloads, then the rejoin's existing line ("Took in … from …")                                                        |

## The efficiency catalogue

`audit/gestures.spec.ts` and `audit/budgets.json` are not touched. #1393 decided on 2026-12-07 that the rejoin and Open now are not catalogue gestures. Nothing here adds a gesture or changes what a gesture reads. `audit/seed-and-rejoin.spec.ts`, the devices probe, changes in step 1.

## Verification

**Tests that come with the change** are listed in each step, written before the fix, with what fails first. #1392 is held by the fakes in `test-support/icloud-placeholders.ts` (macOS 13's placeholder) and `test-support/dataless-files.ts` (macOS 14's dataless file, with `platform.js` mocked as `workspace-files.test.ts` does). No case needs iCloud.

**Unit runs.** Run each step's check. Expect every test green. Expected durations: the devices walks about 110 s, `writer-role.test.ts` about 130 s. `pnpm test:guarded` waits for another session's guarded run; that wait is normal. Never run plain `pnpm test`. These items are not a roadmap stage, so the full suite is not run.

**Whole-item checks**, from the root after step 4:

- `pnpm typecheck`: clean.
- `pnpm check:ratchet --skip-rises`: passes (about 4 s). `document.ts` is at 1651 or less, and no other file passes 1000 lines.
- `pnpm knip`: passes.
- `pnpm depcruise`: passes.
- `pnpm jscpd`: passes.
- `node scripts/quality/hooks/lint-files.mjs <every .ts file changed>`: passes with no new suppression.
- `node scripts/quality/hooks/format-check.mjs <every .ts file changed>`: passes.

The commit hook runs these again on each commit. Never skip it.

**E2E**, on the Mac, from a scratch build, never into `release/` (`docs/testing.md`, The user's Aleph):

```
cd packages/desktop
node_modules/.bin/electron-vite build && \
node_modules/.bin/electron-builder --mac --dir $(node scripts/aleph-version.mjs --builder) --config.directories.output=$SCRATCH/release
env -u ELECTRON_RUN_AS_NODE E2E_APP=$SCRATCH/release/mac-arm64/Aleph.app/Contents/MacOS/Aleph \
  node_modules/.bin/playwright test e2e/seeded-apart-rejoin.spec.ts e2e/opening-base.spec.ts --workers=1
```

Expect 1 and 5 tests to pass. Stop each test's app by its pid if one is left. Build once, after step 4. Run `seeded-apart-rejoin.spec.ts` after step 1 too, if a build is made then.

**The devices probe, in a quiet window, on the Mac.** One run after step 4, at 10k then 100k, with the runner of `docs/plans/save-path-timings.md`, steps 5 and 6. The run takes the measuring lock, messages the gates session at its start and end, and runs nothing else on the Mac meanwhile:

```
AUDIT_INDEX_MINUTES=0 AUDIT_SPEC=seed-and-rejoin.spec.ts AUDIT_APP=<scratch build> AUDIT_WORKSPACE=<folder> AUDIT_LABEL=dv-10k|dv-100k pnpm efficiency
```

Expect at each size:

- every phase E121 measured within 10% of its row;
- the first computer's and the apart computer's `seedMs` now read from the line;
- `joinedInstead` false.

Write the numbers under E121. Only the timings need the quiet window. Every behaviour is held by the unit cases above without it:

- #1390: `devices-seeded-apart.test.ts`, `writer-role.test.ts`;
- #1391: `devices-seeded-apart.test.ts`, `devices-joining.test.ts`, the devices walks;
- #1392: `folder.test.ts`, `devices-away.test.ts`, `open-offload.test.ts`.

**The user's Aleph** is rebuilt and relaunched at the end by the session, never by the executor.

## Risks and stop conditions

Stop and report when:

- `.aleph/devices/` of the live workspace holds more than one device folder. The plan assumes one; with two, existing pending operations need a decision.
- A test written to fail first passes before its fix.
- `document.ts` goes over 1651 lines, or `pnpm check:ratchet` reports any rise. Never write a `ratchet:` commit.
- A baseline test that passed at 6943e396 fails.
- The format check fails on `document.ts`, `folder.ts`, `take-import.ts` or `store.ts`. These were not clean at HEAD; never prettier them.
- `pnpm depcruise` finds a new cycle through `workspace-files.ts`, or `knip` finds an export unused.
- A fix fails twice.
- A commit from the gates session or another session lands on a file a step edits while the step is open.
- A step needs a new string, a new setting or a change to `audit/gestures.spec.ts`.
- A gate file would need an edit (`eslint-suppressions.json`, `docs/quality/*`, `.dependency-cruiser-known-violations.json`, `.jscpd-baseline.json`, `lefthook.yml`), or a `services/*` split file would.

Risks, each with its holder:

- **A Mac on an older build takes none of a newer build's logs** (its marker check stops at `ALG2`) until it is updated. It reads nothing wrong. This matters only with two Macs on different builds; the live workspace has one device.
- **The macOS 13 placeholder lists a log at size 0**, so a log heard, evicted, then grown on another device is taken only once iCloud downloads it for another reason. iCloud evicts files that stopped changing, which makes this rare. Held by `devices-away.test.ts` (2).
- **At the 120 s limit, a log still online only joins without it** and is taken once it downloads, as a base still arriving at the limit seeds apart today.
- **`isOnlineOnly` is a synchronous `stat` call of up to 2 s,** asked only for a file whose size takes no blocks, once per stamp. A pack or log rewritten often is cached per stamp. The probe's `baseState` timing (E121) shows any cost.

## Open questions

None. Every choice above is the from-scratch design or follows from a rule already set: the dev-stage rule, the gates, #1393, and #1399 and #1400's rule. No product choice is left for the user.

## Follow-ups to file

- Attachments are not cleared while another computer is apart (#1353's hold already blocks it). Decide whether the writer may clear them once the apart computer's lineage is known to be newer.

## Built (2026-12-07)

Shipped on main in four commits, each with its failing-first tests:

| Step | Commit | What |
|---|---|---|
| 1 | `f53e221e` | #1390: the lineage fixed as the seed begins; `setLineage`; the seed's end logged; the probe reads it |
| 2 | `e49e8c3f` | #1391: a log names its lineage (`ALG2`); the three readers take only their own lineage's logs |
| 3 | `fe47687b` | #1392, part 1: a base kept online only is asked for, joined once downloaded, and kept by the writer |
| 4 | this commit | #1392: device files and logs kept online only; the wait and the rejoin wait for the logs past the base |

Where the build left the plan:

- Step 2: the head checks in `importLog` and `unheardDevices` are small helpers (`otherLineage`), which keeps each under ESLint's cognitive-complexity limit.
- Step 4: the open's job (`open-job.ts`) joins no base while a log past it is kept online only, and the wait holds it. Without this the first open of a computer new to the folder joined in the job before the wait read the folder, and `open-offload.test.ts`'s case failed.
- Step 4: `devices-away.test.ts` (3) uses a dataless log. With a placeholder the old code never listed the log, so the case could not fail first.
- Step 4: the `open-offload.test.ts` case needs no extra write on the first computer: its log of the day the base names already counts, since `logsAwayPast` is inclusive.
- Step 4: `e2e/opening-base.spec.ts` collects the app's lines from its launch (`second()`), and its new test accepts either Aleph's ask line or the system's refusal for a folder outside iCloud.
- Step 1: `e2e/seeded-apart-rejoin.spec.ts` skips a base whose manifest is still to be written.

Measured outcome: the unit checks of each step pass (step 4's: 366 of 366, the devices walks and `writer-role.test.ts` among them), and `e2e/seeded-apart-rejoin.spec.ts` and `e2e/opening-base.spec.ts` pass on a scratch build, 6 of 6. The devices probe at 10k and 100k (decision 20) is owed: it needs a quiet window.

## Measured on 2026-12-07 (main at 6943e396)

- `pnpm test:guarded` on `devices-seeded-apart`, `folder`, `devices-joining`, `role`, `take-line` and `store` tests: 61 of 61 pass, 3.0 s.
- `pnpm test:guarded` on `open-offload`, `devices-in-step` and `asset-hold`: 21 of 21 pass, 7.4 s.
- `pnpm test:guarded electron/main/writer-role.test.ts`: 17 of 17 pass, 130 s.
- The devices walks (`devices`, `devices-cases`, `devices-after-a-take`, `document`, `take-progress`): 247 of 247 pass, 110 s.
- `pnpm typecheck`: clean. `pnpm check:ratchet --skip-rises`: passes, 4 s.
- Ceilings: `document.ts` 1651 of 1651. Every other file the plan grows is under 1000 lines (`folder.ts` 452, `devices-seeded-apart.test.ts` 237, `open-offload.test.ts` 589, `writer-role.test.ts` 766).
- The live workspace: one device folder under `.aleph/devices/`, and one base whose packs are downloaded.

---

**Notes for the session:**

- **Board.** Note #1428 (cloud, `change-sets.ts` for #1327) does not overlap these files. The session posts the `working` note and the `in-progress` labels before spawning the executor.
- **Files the plan edits:**
  - `packages/desktop/electron/main/document/`: `document.ts`, `folder.ts`, `store.ts`, `lineage.ts`, `rejoin.ts`, `take-import.ts`, `take-line.ts`, `join-buckets.ts`;
  - `packages/desktop/electron/main/`: `base-wait.ts`, `session/devices.ts`;
  - `packages/desktop/audit/seed-and-rejoin.spec.ts`.
- **Tests:**
  - `packages/desktop/electron/main/document/`: `devices-seeded-apart.test.ts`, `folder.test.ts`, `devices-joining.test.ts`, the new `devices-away.test.ts`;
  - `packages/desktop/electron/main/`: `writer-role.test.ts`, `open-offload.test.ts`;
  - `packages/desktop/e2e/`: `seeded-apart-rejoin.spec.ts`, `opening-base.spec.ts`.
- **Docs:** `docs/engine.md`, `docs/spec.md`, `docs/efficiency-audit.md`, `docs/plans/seeded-apart-rejoin.md`.
- **Plan file to write:** `/Users/migueltavares/Documents/claude/aleph/docs/plans/seeding-rejoin-follow-ups.md`.
