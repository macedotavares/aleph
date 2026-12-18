# A computer's document at scale: the seed, the base, a join and a rejoin (backlog #1368)

**Done 2026-12-07.** Steps 0 to 9 ran; the numbers are in [Measured](#measured-2026-12-07), at the end, and in `docs/efficiency-audit.md`, E121 and E122.

Planned 2026-12-07 by an Opus planner, on `main` at 0916c18d, from issue #1368 and its comments, `docs/plans/seeded-apart-rejoin.md`, `docs/plans/save-path-risks.md`, `docs/efficiency-audit.md` (E80, E116, E121), `docs/engine.md` (Devices in step; Launch), `docs/testing.md`, `docs/plans/ea15-million-run.md`, and the code. The planner changed no file.

What it ran, and what each run gave:

- `tsc --noEmit -p audit`: clean, 1.9 s.
- ESLint on `audit/harness.ts` and `audit/take.spec.ts`: exit 0, 2.7 s.
- Each file's frozen lint violations, listed with an empty suppressions file.
- One test of an unused suppression. The full run then exits 2 with "There are suppressions left that do not occur anymore".
- `pnpm find-similar`.
- `vm_stat`, `df` and `ps`.

Run: subagent, Executor opus/high (the item's routing line). Before the spawn, the briefing session does four things:

- Marks #1368 `in-progress`.
- Posts the `working` note.
- Messages the gates session at the start of the quiet window and again at its end.
- Commits this plan.

The executor has no board access.

## 1. Goal and non-goals

**Goal.** Measure on this Mac, at 100,000 and at 1,000,000 blocks:

- **(a) The seed and the join.**
- The first computer seeds its document and writes the base.
- A new computer joins that base.
- A new computer that finds other devices but no base seeds its own document. This is the issue's own case, a computer that skipped the wait or ran it out.
- **(b) The rejoin of #1378.**
- The computer that seeded apart joins the workspace's document again, as a `rejoin` take.
- The first computer then takes the rows the rejoin wrote again.

Record the numbers in `docs/efficiency-audit.md`:

- E121 for the rejoin and the open's poll.
- A new E122 for the seed, the base and the join.

Judge each number against its bound (decision 6). Each result past its bound becomes a finding: written in E121 or E122, and reported for the session to file.

**Non-goals.**

- **No fix of any cost found.** Each one becomes a finding.
- **No change to the app's code.** The probe drives the packaged app as it is.
- **The two-minute wait on the opening card is not measured.** It is a timer, decided on #1378.
- **No entry in `audit/budgets.json`.** See decision 8.
- **The catalogue (`gestures.spec.ts`) is not run.**

## 2. Decisions already made

1. **The probe is a new spec, `audit/seed-and-rejoin.spec.ts`, on the existing harness.** Its order needs three computers and a base taken out of the folder, which `take.spec.ts`'s sequence can't hold. The harness already opens a copy, launches peers, records and saves.
2. **Each phase is timed from the folder and the app's own lines.**
 - The seed ends at `seededAt`, in the base's manifest and in each computer's `device.json`.
 - The base ends at `manifest.made`.
 - The seed starts at the open's line `[startup] …: index … in N ms`, printed just before the document starts.
 - The import and the landing are timed from the lines `the jobs process imported…` and `joined the workspace's document again…`.
 - Reason: the app logs no line for the seed's end or the base's end, and these fields are written by the app's own clock at those moments.
3. **Holds come from a 5 ms timer in each main process, with times, split by phase.** This is `take.spec.ts`'s recorder, moved to `test-support/in-app.ts`. The audit's `held` gives one maximum for a whole record, which would mix the open with the seed. Holds of the first open at a million reach 2,993 ms (the finish line), which would hide the seed's.
4. **The new helpers read the app's globals with `Reflect.get`, the form `e2e/seeded-apart-rejoin.spec.ts` uses.** An `as unknown as` cast in a new file raises the ratchet's `asUnknownAs` counter, and `Reflect.get(…) as T` is not counted.
5. **`take.spec.ts` moves its `install` and `holdsOf` onto the new helpers, and keeps its `invokeOn` and `stampOf`.**
 - The moved lines hold no frozen lint violation, measured.
 - Lines 48 and 81, which hold `invokeOn` and `stampOf`, do.
 - Moving those two would leave unused suppressions. The full lint then exits 2 until `pnpm lint:prune` rewrites `eslint-suppressions.json`, a gate file the gates session holds now.
 - The two copies are a follow-up for the gates session.
6. **The bounds.** These are the finish line's (`docs/plans/ea15-the-budgets.md`, "The finish line") and EA15c decision 20.

 | What | Kind | Bound |
 |---|---|---|
 | The first open with no index, to its index (first computer, seeding computer) | wait | ends; its time written down; 30 minutes at most at a million |
 | A new computer's join (the open's wait) | wait | the same; its main-process hold written down, with no bound |
 | The seed's ticks and the base's ticks | work behind a window in use | each hold 250 ms or less; wall time written down, 30 minutes at most at a million |
 | The writes on the computer that is apart | gestures | hold 250 ms or less |
 | The first computer's paste of 1,000 rows | gesture | written down only: it is E113's |
 | The rejoin's import and its landing; the first computer's take of the rows written again | a take | hold 250 ms or less on either main process; from the base whole to the landing, 30 minutes at most at a million |
 | Memory at each record's end | | main and window heaps held alive, 1,024 MB or less (`memory.million`); the jobs process's peak resident written down; no process quits |

 Reason: a quarter second is the gesture target. The waits already have the 30-minute line, and work running behind the window is held like a gesture, since a key waits behind it.
7. **A result past its bound is written as a miss in E121 or E122, with where its time went.** The session files it as a new item, and no fix happens in this item. #1368 closes once both sizes are measured. That is the issue's brief.
8. **No `budgets.json` change.** `pnpm test:budgets` runs the catalogue on the two small workspaces, and has no place for a probe needing three launches and a base taken out of the folder. This keeps to `seeded-apart-rejoin.md`'s decision 30.
9. **The workspaces are grown with `pnpm grow-workspace --from ~/.aleph-budgets/small`, without `--history`.**
 - The source is the budgets' line: evalspace as of 2026-11-27, 9,851 blocks, with no devices and no document.
 - History is left out because it adds 4.5 minutes to a join at a million (E116), plus 18.5 minutes of grow, and measures History, which this item doesn't.
 - The grow takes a few seconds at 100k and about a minute at a million (`docs/testing.md`, the relaunch probe's row, 2026-12-02), at about 2 GB of heap.
10. **The writes.**
  - The first computer writes a note on the busiest day before the next computer opens, so its files differ from its seed. Without that change the second seed matches the first and is not apart.
  - The computer that is apart writes a note on the busiest page and pastes 100 rows at the page's end.
  - The first computer then pastes 1,000 rows at the same page's end.
  - Reason: the landing then names about 1,000 rows, both sides add to one list, and the list takes a three-way merge.
11. **The base comes back by a rename, unless the first computer's upkeep wrote a new one first.**
  - The upkeep runs at a save at most every 10 minutes (`UPKEEP_EVERY_MS`), so at a million it may write a new base at the 1,000-row paste.
  - Either way a whole base of the older lineage starts the rejoin, which is the code path #1378 built. The run records which one it was.
12. **The open's poll (`baseState()`) is timed in the probe's process, 100 calls on the grown copy.** Its reads are 64 file sizes, the manifests and the device files, a count that doesn't grow with blocks. E121's 0.41 ms was taken on the live folder.
13. **One sub-agent runs it end to end in one quiet window.** The order is a trial at about 10k, then 100k, then a million. A failure stops the run before the next size.
14. **No unit test is added.** No app code changes. The probe's own checks (the scenario reached, each computer holding the other's rows) are its assertions, and the trial at 10k is its first run.
15. **No title, tag name or row text from the grown workspaces goes into the docs or the commits.** They hold the user's notes (CLAUDE.md, "Your notes stay out of the repo").

## 3. Ordered steps

All paths are from the repo root `/Users/migueltavares/Documents/claude/aleph`. `$SCRATCH` is your own scratchpad, written in full. Never `--no-verify`, and never a `ratchet:` commit. Stage files by path only: another session works on main in this checkout.

### Step 0. Before any code

1. Read `docs/testing.md` and `docs/quality/gates.md`. In `docs/engine.md`, read Devices in step.
2. Check the baseline, each in a command of its own:
 - `cd packages/desktop && node_modules/.bin/tsc --noEmit -p audit`. Expect no output, about 2 s.
 - `node node_modules/eslint/bin/eslint.js packages/desktop/audit/harness.ts packages/desktop/audit/take.spec.ts` (repo root). Expect exit 0 and no output, about 3 s.
 - `pnpm check:ratchet --skip-rises` (repo root). Expect a pass.
3. Run `pnpm find-similar` with the words of each helper this item writes: `wait for poll`, `holds`, `stamp of line`, `invoke page channel`. On 2026-12-07 these found nothing under `packages/` to reuse (find-similar does not read the `audit/` specs). The copies in `audit/take.spec.ts` are handled by decision 5.

### Step 1. The helpers in the app (`packages/desktop/test-support/in-app.ts`, new)

Write exactly this, then `pnpm exec prettier --write packages/desktop/test-support/in-app.ts`:

```ts
// What the efficiency probes do inside the app (audit/take.spec.ts,
// audit/seed-and-rejoin.spec.ts): record the main process's holds, and call
// a channel through the window's bridge as the window does. The globals they
// reach are read with `Reflect`, as the e2e specs read theirs.

import type { ElectronApplication, Page } from 'playwright'

/** A hold of the main process: when it ended (ms since the epoch), and how long it held. */
export interface Hold {
at: number
ms: number
}

/** From now on, each gap past 20 ms in a 5 ms timer of the main process, kept with the time it ended (`takeHolds`). */
export async function recordHolds(app: ElectronApplication): Promise<void> {
await app.evaluate(() => {
  let holds: Hold[] = []
  let last = performance.now()
  setInterval(() => {
    const now = performance.now()
    const gap = now - last - 5
    last = now
    if (gap > 20) holds.push({ at: Date.now(), ms: Math.round(gap) })
  }, 5)
  Reflect.set(globalThis, '__probeHolds', {
    take(): Hold[] {
      const out = holds
      holds = []
      return out
    },
  })
})
}

/** The holds recorded since the last take; the record starts again empty. */
export function takeHolds(app: ElectronApplication): Promise<Hold[]> {
return app.evaluate(() => (Reflect.get(globalThis, '__probeHolds') as { take(): Hold[] }).take())
}

/** A call through the window's bridge, `aleph.invoke`, as the window makes it. */
export function invokeIn<T>(page: Page, channel: string, args?: Record<string, unknown>): Promise<T> {
return page.evaluate(
  ([c, a]) => (Reflect.get(globalThis, 'aleph') as { invoke(channel: string, args?: Record<string, unknown>): Promise<unknown> }).invoke(c, a),
  [channel, args] as const,
) as Promise<T>
}
```

Check: `node node_modules/eslint/bin/eslint.js packages/desktop/test-support/in-app.ts` exits 0.

### Step 2. The harness (`packages/desktop/audit/harness.ts`)

Do not touch these lines, which hold frozen lint violations: 188, 190, 191, 238 to 240, 261, 267, 283, 305, 311, 326 to 340, 416, 539, 545. Leave the file's formatting as it is: it did not match Prettier at HEAD, and the hook leaves it so.

1. In `interface Session`, replace `joinPeer(): Promise<Peer>` and extend its comment:

 ```ts
   /**
    * A second computer opening the same folder for the first time, with its
    * own app data: its open, the join of the document included, measured as
    * `a second computer joins` (EA15). `env` adds to its environment;
    * `gesture` names its open; `measure` records the open and its later work
    * (the default), the open alone, or nothing, for a probe that meters what
    * follows the open itself (#1368).
    */
   joinPeer(opts?: { env?: Record<string, string>; gesture?: string; measure?: 'open and after' | 'open' | 'none' }): Promise<Peer>
 ```

2. `async function metricsNow` becomes `export async function metricsNow`. The body is unchanged.
3. After the function `launch`, add:

 ```ts
 /**
  * When the harness heard a line of the app's, from the time of day `launch`
  * stamps it with (UTC), in ms since the epoch; null for a line with no stamp.
  * A stamp later than now is yesterday's.
  */
 export function stampOf(line: string): number | null {
   const hms = /^(\d\d:\d\d:\d\d\.\d{3}) /.exec(line)?.[1]
   if (hms === undefined) return null
   const now = Date.now()
   const at = Date.parse(`${new Date(now).toISOString().slice(0, 10)}T${hms}Z`)
   return at > now + 1000 ? at - 86_400_000 : at
 }
 ```

4. In `meters`, `measureOpen` gains a third parameter:
 - `const measureOpen = async (gesture: string, since: number, after = true): Promise<void> => {`.
 - Right after its `await record(…)` line, add `if (!after) return`.
 - Document `after` in its comment: "`after` false records the open alone."
5. `openSession` gains options:
 - The signature becomes `export async function openSession(label: string, source = sourceFolder(), opts: { measure?: boolean } = {}): Promise<Session>`.
 - Its comment gains: "`measure: false` leaves the open unrecorded: the session comes back once its window shows the workspace, for a probe that meters what follows the open itself (#1368)."
 - In the `try` at its end, the call becomes `if (opts.measure !== false) await meter.measureOpen('open, index built', started)`.
6. `joinPeer` takes its options:
 - It becomes `async joinPeer(opts: NonNullable<Parameters<Session['joinPeer']>[0]> = {}) {`.
 - Its `launch` call becomes `await launch(peerData, run.log, '[peer]', { TMPDIR: peerTmp, ...opts.env })`.
 - Its `await peerMeter.measureOpen('a second computer joins', joined)` becomes:

   ```ts
         const measure = opts.measure ?? 'open and after'
         if (measure !== 'none') await peerMeter.measureOpen(opts.gesture ?? 'a second computer joins', joined, measure === 'open and after')
   ```

7. Leave `indexed()` and every other line as they are.

Check: `cd packages/desktop && node_modules/.bin/tsc --noEmit -p audit` prints nothing. `gestures.spec.ts`'s `s.joinPeer()` still compiles.

### Step 3. `packages/desktop/audit/take.spec.ts` onto the helpers

1. Add `import { recordHolds, takeHolds } from '../test-support/in-app.js'`.
2. Delete `async function install(…)` with its comment (from `/** The main process's holds from now on…` to its closing brace), and the `const holdsOf = …` line.
3. Replace every `install(` with `recordHolds(`, and every `holdsOf(` with `takeHolds(`. These are on lines 188, 189, 200, 207, 249, 250, 269 and 270 of HEAD. None of them holds a frozen violation.
4. Leave `invokeOn`, `stampOf` and everything else as they are.

Check:

- `node node_modules/eslint/bin/eslint.js packages/desktop/audit/take.spec.ts` (repo root) exits 0, with no "suppressions left" line.
- If it exits 2 with that line, run `git checkout -- packages/desktop/audit/take.spec.ts`, leave `take.spec.ts` as HEAD has it, and name it in the report.

### Step 4. The probe (`packages/desktop/audit/seed-and-rejoin.spec.ts`, new)

Write exactly this, then run `pnpm exec prettier --write` on it:

```ts
// The probe of a computer's document at 100k and a million blocks (backlog
// #1368, docs/plans/save-path-timings.md; E121 and E122 in
// docs/efficiency-audit.md). Three sessions on one folder stand for three
// computers, at most two open at once:
//
// 1. The first computer (A) opens with no index, seeds its document and
//    writes the base.
// 2. A new computer (C) opens, joins that base, and quits.
// 3. A writes a note, so its files differ from its seed; the base leaves the
//    folder; a computer (B) opens with no wait for a base
//    (`ALEPH_BASE_WAIT_MS=0`), seeds its own document apart, and writes a note
//    and 100 rows.
// 4. A pastes 1,000 rows. The base comes back, as sync would bring it, unless
//    A's upkeep wrote a new one meanwhile, which is then the one joined; and B
//    joins the workspace's document again (#1378).
// 5. Each computer holds the other's rows.
//
// Each phase's times come from the folder (the base's manifest, each
// computer's device file) and the app's own lines; each main process's holds
// from a 5 ms timer (`test-support/in-app.ts`), split by phase. The writes go
// through the bridge, as the take probe's do. It runs with search by meaning
// off.
//
//   AUDIT_INDEX_MINUTES=0 AUDIT_SPEC=seed-and-rejoin.spec.ts AUDIT_APP=<build> AUDIT_WORKSPACE=<folder> AUDIT_LABEL=dv-100k pnpm efficiency
//
// `PROBE_WAIT_MINUTES` (45) bounds each wait. The results:
// `audit/results/<label>.json` (the records, for `pnpm efficiency:report`)
// and `<label>-devices.json` (the phases and the log).

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test } from '@playwright/test'
import type { Page } from 'playwright'
import { DocumentFolder, type BaseManifest } from '../electron/main/document/folder.js'
import { invokeIn, recordHolds, takeHolds, type Hold } from '../test-support/in-app.js'
import { metricsNow, openSession, saveRun, stampOf, type Measured } from './harness.js'
import { findTargets } from './targets.js'

const label = process.env['AUDIT_LABEL'] ?? 'dv'
const outDir = resolve(import.meta.dirname, 'results')
const WAIT_MS = Number(process.env['PROBE_WAIT_MINUTES'] ?? 45) * 60_000
/** The rows the first computer pastes while the second is apart: what the rejoin lands. */
const FIRST_ROWS = 1000
/** The rows the second computer pastes while apart: what the rejoin makes again. */
const SECOND_ROWS = 100
const NOTE = 'Written on the first computer before the next one opened'

/** The open's line once the index is open, right before the document starts (`workspace-session.ts`): the first computer's, and a peer's. */
const FIRST_INDEX = /^\d\d:\d\d:\d\d\.\d{3} \[startup\] .*: index \S+ in \d+ ms$/
const PEER_INDEX = /^\d\d:\d\d:\d\d\.\d{3} \[peer\] \[startup\] .*: index \S+ in \d+ ms$/
const JOB_INDEX = /\[peer\] \[startup\] the jobs process built the index in \d+ ms/
const JOINED = /\[peer\] \[document\] joined the workspace's document: /
const IMPORTED = /\[peer\] \[document\] the jobs process imported another device's change/
const IN_TICKS = /\[peer\] \[document\] took another device's large change in ticks in \d+ ms/
const REJOINED = /\[peer\] \[document\] joined the workspace's document again from base /

/** `get` every half second until it answers; `what` names the wait when it gives up at `ms`. */
async function waitFor<T>(what: string, get: () => T | null | Promise<T | null>, ms: number): Promise<T> {
const deadline = Date.now() + ms
for (;;) {
  const got = await get()
  if (got !== null) return got
  if (Date.now() > deadline) throw new Error(`gave up waiting for ${what} after ${String(Math.round(ms / 1000))} s`)
  await new Promise(r => setTimeout(r, 500))
}
}

/** The folder's whole base, the one a computer joins (`baseState`); null while there is none. */
function wholeBase(folder: DocumentFolder): BaseManifest | null {
const state = folder.baseState()
return state.kind === 'whole' ? state.manifest : null
}

/** The bases in a document folder, each with the lineage its manifest names. */
function basesIn(dir: string): Array<{ version: string; seed: string | null }> {
if (!existsSync(dir)) return []
return readdirSync(dir).map(version => {
  const file = join(dir, version, 'manifest.json')
  const seed = existsSync(file) ? ((JSON.parse(readFileSync(file, 'utf8')) as { seed?: string }).seed ?? null) : null
  return { version, seed }
})
}

/** The lines of `log` from `from` on that `re` matches, each with its index and its time. */
function linesAt(log: readonly string[], from: number, re: RegExp): Array<{ index: number; line: string; at: number }> {
const out: Array<{ index: number; line: string; at: number }> = []
for (let i = from; i < log.length; i++) {
  const line = log[i]
  if (line === undefined || !re.test(line)) continue
  const at = stampOf(line)
  if (at !== null) out.push({ index: i, line, at })
}
return out
}

/** The holds that began between two times: the longest, and how many passed 100 and 250 ms. */
function holdsIn(holds: readonly Hold[], from: number, to: number): { longest: number; over100: number; over250: number } {
const inside = holds.filter(h => h.at - h.ms >= from && h.at - h.ms < to)
return {
  longest: inside.reduce((n, h) => Math.max(n, h.ms), 0),
  over100: inside.filter(h => h.ms > 100).length,
  over250: inside.filter(h => h.ms > 250).length,
}
}

/** A record's numbers, for the phases' file. */
function brief(m: Measured | undefined): Record<string, unknown> | null {
if (m === undefined) return null
return {
  gesture: m.gesture,
  busy: Math.round(m.busy),
  felt: Math.round(m.window.felt),
  held: m.main.held ?? null,
  cpu: m.cpu,
  resident: m.memory?.resident ?? null,
  live: m.memory?.live ?? null,
}
}

/** `rows` rows pasted at the end of `parentId`, `words` and a number each; their ids. */
async function paste(page: Page, parentId: string, rows: number, words: string): Promise<string[]> {
const text = Array.from({ length: rows }, (_, i) => `${words} ${String(i + 1)}`).join('\n')
const made = await invokeIn<{ receipt?: { created?: Array<{ blockId: string }> } } | null>(page, 'paste_rows', {
  request: { target: { kind: 'end', parentId }, payload: null, text },
})
const ids = (made?.receipt?.created ?? []).map(c => c.blockId)
if (ids.length !== rows) throw new Error(`the paste made ${String(ids.length)} rows of ${String(rows)}`)
return ids
}

/** A block's text on the computer `page` belongs to; null while its index holds no such block. */
async function textOf(page: Page, id: string): Promise<string | null> {
try {
  return (await invokeIn<{ content: string }>(page, 'get_block', { id })).content
} catch {
  // why: get_block throws for an id the index lacks, which is what the probe waits through.
  return null
}
}

/** The first and the last of `ids`. */
const ends = (ids: readonly string[]): string[] => [ids[0], ids[ids.length - 1]].filter((id): id is string => id !== undefined)

/** True once a file holds `text`, null before (`waitFor`). */
const fileHolds = (path: string, text: string): true | null => (readFileSync(path, 'utf8').includes(text) ? true : null)

test("a computer's document at scale: the seed, the base, a join, and a rejoin", async () => {
mkdirSync(outDir, { recursive: true })
const startedA = Date.now()
const s = await openSession(label, undefined, { measure: false })
const out: Record<string, unknown> = { label, blocks: s.run.blocks }
const say = (part: string, value: unknown): void => {
  out[part] = value
  console.log(`[probe] ${part}: ${JSON.stringify(value)}`)
}
try {
  await recordHolds(s.app)
  const recordedA = Date.now()
  const folder = new DocumentFolder(s.dir, 'the probe')
  const documentDir = join(s.dir, '.aleph', 'document')

  // 1. The first computer seeds its document and writes the base.
  const base = await waitFor("the first computer's base, whole", () => wholeBase(folder), WAIT_MS)
  const aIndex = linesAt(s.run.log, 0, FIRST_INDEX)[0]
  if (aIndex === undefined) throw new Error("no line of the first computer's index")
  const aHolds = await takeHolds(s.app)
  say('first', {
    openToIndexMs: aIndex.at - startedA,
    recorderFromMs: recordedA - aIndex.at,
    seedMs: base.seededAt - aIndex.at,
    baseMs: base.made - base.seededAt,
    seedHolds: holdsIn(aHolds, aIndex.at, base.seededAt),
    baseHolds: holdsIn(aHolds, base.seededAt, base.made + 1000),
    packs: base.packs,
    baseMB: Math.round(base.sizes.reduce((n, b) => n + b, 0) / 1_048_576),
  })
  const reads: number[] = []
  for (let i = 0; i < 100; i++) {
    const t0 = performance.now()
    folder.baseState()
    reads.push(performance.now() - t0)
  }
  reads.sort((x, y) => x - y)
  say('baseState', { medianMs: reads[50] ?? null, maxMs: reads[99] ?? null })
  const t = findTargets(s.text())
  const dayFile = s.fileOf(t.day.id)
  const pageFile = s.fileOf(t.page.id)

  // 2. A new computer joins the base.
  const beforeC = new Set(folder.others())
  const cFrom = s.run.log.length
  const c = await s.joinPeer({ gesture: 'a new computer joins the base', measure: 'open' })
  const joinRecord = s.run.results.at(-1)
  const cId = await waitFor("the new computer's device file", () => folder.others().find(d => !beforeC.has(d)) ?? null, 60_000)
  const cSeed = await waitFor("the new computer's lineage", () => folder.readDevice(cId)?.seed ?? null, 120_000)
  if (cSeed !== base.seed) throw new Error("the new computer did not join the first computer's base")
  say('join', {
    jobIndex: linesAt(s.run.log, cFrom, JOB_INDEX)[0]?.line ?? null,
    joined: linesAt(s.run.log, cFrom, JOINED)[0]?.line ?? null,
    record: brief(joinRecord),
  })
  await c.close()

  // 3. The first computer's files change after its seed; the base leaves the folder; a computer seeds apart.
  await invokeIn(s.page, 'set_block_note', { id: t.day.id, note: NOTE })
  await waitFor('the note in its file', () => fileHolds(dayFile, NOTE), WAIT_MS)
  const held = join(s.dir, '..', 'held-base')
  renameSync(documentDir, held)
  const beforeB = new Set(folder.others())
  const bFrom = s.run.log.length
  const startedB = Date.now()
  const b = await s.joinPeer({ gesture: 'a computer seeds apart', env: { ALEPH_BASE_WAIT_MS: '0' }, measure: 'none' })
  await recordHolds(b.app)
  const recordedB = Date.now()
  await b.watch()
  const bId = await waitFor("the second computer's device file", () => folder.others().find(d => !beforeB.has(d)) ?? null, 60_000)
  const bSeed = await waitFor(
    "the second computer's seed",
    () => {
      const d = folder.readDevice(bId)
      return d?.seed !== undefined && d.seededAt !== undefined ? { seed: d.seed, seededAt: d.seededAt } : null
    },
    WAIT_MS,
  )
  const seedRecord = await b.took('the seed apart')
  if (bSeed.seed === base.seed) throw new Error("the second computer took the first computer's lineage: it is not apart, and there is no rejoin to measure")
  const bIndex = linesAt(s.run.log, bFrom, PEER_INDEX)[0]
  if (bIndex === undefined) throw new Error("no line of the second computer's index")
  say('seedApart', {
    openToIndexMs: bIndex.at - startedB,
    recorderFromMs: recordedB - bIndex.at,
    seedMs: bSeed.seededAt - bIndex.at,
    seedHolds: holdsIn(await takeHolds(b.app), bIndex.at, bSeed.seededAt + 1000),
    joinedInstead: linesAt(s.run.log, bFrom, JOINED).length > 0,
    record: brief(seedRecord),
  })

  // 4. The second computer writes while apart.
  await b.watch()
  await invokeIn(b.page, 'set_block_note', { id: t.page.id, note: 'Written on the second computer while apart' })
  const secondIds = await paste(b.page, t.page.id, SECOND_ROWS, 'Pasted on the second computer')
  const writesRecord = await b.took('the second computer writes, apart')
  say('apartWrites', { holds: holdsIn(await takeHolds(b.app), 0, Number.MAX_SAFE_INTEGER), record: brief(writesRecord) })

  // 5. The first computer writes after the second one's seed: what the rejoin lands.
  await takeHolds(s.app)
  await b.watch()
  const pFrom = s.run.log.length
  const pasted = Date.now()
  const firstIds = await paste(s.page, t.page.id, FIRST_ROWS, 'Pasted on the first computer')
  await waitFor("the first computer's paste in its file", () => fileHolds(pageFile, `Pasted on the first computer ${String(FIRST_ROWS)}`), WAIT_MS)
  say('firstPaste', { ms: Date.now() - pasted, holds: holdsIn(await takeHolds(s.app), pasted, Date.now()) })

  // 6. The base comes back, as sync brings it; or the first computer's upkeep wrote a new one of its lineage meanwhile.
  say('basesBeforeTheRejoin', basesIn(documentDir))
  const rebased = wholeBase(folder)?.seed === base.seed
  let wholeAt: number
  let rFrom: number
  if (rebased) {
    wholeAt = (await waitFor("the first computer's new base, whole", () => wholeBase(folder), WAIT_MS)).made
    rFrom = pFrom
  } else {
    const seen = await b.took("the first computer's paste, seen apart")
    say('pasteSeenApart', { holds: holdsIn(await takeHolds(b.app), pasted, Date.now()), record: brief(seen) })
    await b.watch()
    rFrom = s.run.log.length
    mkdirSync(documentDir, { recursive: true })
    for (const version of readdirSync(held)) renameSync(join(held, version), join(documentDir, version))
    wholeAt = Date.now()
  }

  // 7. The rejoin: imported in the jobs process, then landed; the second computer's processes sampled each half second.
  const peak: Record<string, number> = {}
  const cpuSeen: Record<string, number> = {}
  const landed = await waitFor(
    "the rejoin's landing",
    async () => {
      const now = await metricsNow(b.app)
      for (const [kind, mb] of Object.entries(now.resident)) peak[kind] = Math.max(peak[kind] ?? 0, mb)
      for (const [kind, ms] of Object.entries(now.cpu)) cpuSeen[kind] = Math.max(cpuSeen[kind] ?? 0, ms)
      return linesAt(s.run.log, rFrom, REJOINED)[0] ?? null
    },
    WAIT_MS,
  )
  const rejoinRecord = await b.took(rebased ? "the first computer's paste and the rejoin" : 'the rejoin')
  const imported = linesAt(s.run.log, rFrom, IMPORTED)
    .filter(l => l.index < landed.index)
    .at(-1)
  const rHolds = await takeHolds(b.app)
  say('rejoin', {
    rebased,
    importMs: imported === undefined ? null : imported.at - wholeAt,
    landingMs: imported === undefined ? null : landed.at - imported.at,
    wholeToLandedMs: landed.at - wholeAt,
    lines: [imported?.line ?? null, linesAt(s.run.log, rFrom, IN_TICKS)[0]?.line ?? null, landed.line],
    importHolds: imported === undefined ? null : holdsIn(rHolds, wholeAt, imported.at),
    landingHolds: holdsIn(rHolds, imported?.at ?? wholeAt, landed.at + 1000),
    peakResidentMB: peak,
    cpuSeenMs: cpuSeen,
    record: brief(rejoinRecord),
  })

  // 8. Each computer holds the other's rows.
  for (const id of ends(firstIds)) {
    if ((await textOf(b.page, id)) === null) throw new Error(`the second computer lacks the first computer's row ${id} after the rejoin`)
  }
  for (const id of ends(secondIds)) {
    if ((await textOf(b.page, id)) === null) throw new Error(`the second computer lost its own row ${id} in the rejoin`)
  }
  await takeHolds(s.app)
  const takenFrom = Date.now()
  for (const id of ends(secondIds)) await waitFor(`the first computer's take of the row ${id}`, () => textOf(s.page, id), WAIT_MS)
  say('firstTakes', { ms: Date.now() - takenFrom, holds: holdsIn(await takeHolds(s.app), takenFrom, Date.now()) })
  say('converged', true)
} finally {
  writeFileSync(join(outDir, `${label}-devices.json`), JSON.stringify({ ...out, log: s.run.log }, null, 1))
  saveRun(s.run)
  await s.close()
}
})
```

Checks (repo root, then `packages/desktop`):

- `node node_modules/eslint/bin/eslint.js packages/desktop/audit/seed-and-rejoin.spec.ts packages/desktop/audit/harness.ts packages/desktop/audit/take.spec.ts packages/desktop/test-support/in-app.ts`: exit 0, no output. A violation in the new code is fixed in the code. Never add a suppression or an `eslint-disable`.
- `pnpm exec prettier --check packages/desktop/test-support/in-app.ts packages/desktop/audit/seed-and-rejoin.spec.ts`: passes.
- `cd packages/desktop && pnpm typecheck`: clean, about 13 s.
- `pnpm check:ratchet --skip-rises` (root): passes. `asUnknownAs` for `desktop/test` falls by 2 (198 to 196), and a fall is allowed. Any rise: stop (section 5).
- `pnpm knip` (root): passes.

Commit, by path: `git add packages/desktop/test-support/in-app.ts packages/desktop/audit/seed-and-rejoin.spec.ts packages/desktop/audit/harness.ts packages/desktop/audit/take.spec.ts`.

Message: `test(audit): a probe of a computer's seed, its base, a new computer's join and a rejoin at scale (backlog #1368)`, with a body of two sentences (the probe; the helpers moved from `take.spec.ts`) and the attribution lines your session gives. The commit hook runs ESLint, Prettier, typecheck, knip, depcruise, jscpd and the ratchet. Each must pass. Do not push: the briefing session pushes.

### Step 5. The runner (in your scratchpad, never in the repo)

Write `$SCRATCH/devices/run.sh` with `SCRATCH` written in full:

```bash
#!/bin/bash
# The measure of a computer's document (backlog #1368, docs/plans/save-path-timings.md).
set -u
SCRATCH=<your scratchpad, absolute>
REPO=/Users/migueltavares/Documents/claude/aleph
OUT=$SCRATCH/devices
WT=$OUT/wt
APP=$OUT/release/mac-arm64/Aleph.app
WS=/private/tmp/claude-501/aleph-devices
LOCK=/private/tmp/claude-501/aleph-ea15-measuring.lock
SAMPLER=
mkdir -p $OUT
touch $OUT/started
START=$(date +%s)
stamp() { while IFS= read -r line; do printf '%s %s\n' "$(date +%H:%M:%S)" "$line"; done; }
say() { echo "$(date +%H:%M:%S) $*" >> $OUT/run.log; }

for i in $(seq 1 20); do ( set -o noclobber; echo "devices-1368 $$" > $LOCK ) 2>/dev/null && break; sleep 30; done
grep -q "devices-1368 $$" $LOCK 2>/dev/null || { say "the measuring lock is held: $(cat $LOCK 2>/dev/null)"; exit 2; }
trap 'rm -f $LOCK; [ -n "$SAMPLER" ] && kill $SAMPLER 2>/dev/null' EXIT
say "lock taken"

FREE_GB=$(vm_stat | awk '/Pages free|Pages inactive/ {gsub("\\.","",$3); s+=$3} END {printf "%d", s*16384/1073741824}')
DISK_GB=$(df -g /private/tmp | awk 'NR==2 {print $4}')
say "free and inactive memory ${FREE_GB} GB, disk ${DISK_GB} GB"
[ "$FREE_GB" -ge 5 ] || { say "under 5 GB of memory free: stop"; exit 2; }
[ "$DISK_GB" -ge 25 ] || { say "under 25 GB of disk: stop"; exit 2; }

# What runs beside the probe, every 10 s: the run's own processes, the Mac's five busiest, the free memory.
( while :; do echo "== $(date +%H:%M:%S)"; ps -Ao pid,rss,pcpu,command | grep -F "$OUT/release" | grep -v grep | cut -c1-200;
ps -Ao pcpu,rss,comm -r | sed -n 2,6p; vm_stat | grep -E "Pages (free|inactive)"; sleep 10; done ) > $OUT/machine.log 2>&1 &
SAMPLER=$!

# The build: main's commit, in a worktree of the scratchpad, out to the scratchpad, the model set aside.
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
if [ -d $APP/Contents/Resources/models ]; then mv $APP/Contents/Resources/models $OUT/models-aside; fi
test ! -e $APP/Contents/Resources/models || { say "the model is still in the build"; exit 2; }

# The workspaces, grown from the budgets' source, with no History.
rm -rf $WS; mkdir -p $WS
say "grow 100k"; pnpm grow-workspace --from ~/.aleph-budgets/small --blocks 100000 --out $WS/100k 2>&1 | stamp >> $OUT/grow.log
say "grow a million"; pnpm grow-workspace --from ~/.aleph-budgets/small --blocks 1000000 --out $WS/1m 2>&1 | stamp >> $OUT/grow.log
test -f $WS/100k/home.org && test -f $WS/1m/home.org || { say "a grow failed"; exit 2; }
say "grown: $(du -sh $WS/100k | cut -f1), $(du -sh $WS/1m | cut -f1)"

probe() { # label folder open-minutes hours wait-minutes
say "$1 starts"
env -u ELECTRON_RUN_AS_NODE AUDIT_APP=$APP/Contents/MacOS/Aleph AUDIT_WORKSPACE=$2 AUDIT_LABEL=$1 \
  AUDIT_SPEC=seed-and-rejoin.spec.ts AUDIT_INDEX_MINUTES=0 AUDIT_OPEN_MINUTES=$3 AUDIT_HOURS=$4 PROBE_WAIT_MINUTES=$5 \
  node_modules/.bin/playwright test --config audit/playwright.config.ts 2>&1 | stamp > $OUT/$1.log
local code=${PIPESTATUS[0]}
cp audit/results/$1.json audit/results/$1-devices.json $OUT/ 2>> $OUT/run.log
say "$1 ended, exit $code, $(( ($(date +%s) - START) / 60 )) min since the start"
return $code
}
probe dv-10k ~/.aleph-budgets/small 10 0.25 5 || exit 1
probe dv-100k $WS/100k 10 0.75 15 || exit 1
[ $(( $(date +%s) - START )) -lt $(( 40 * 60 )) ] || { say "past 40 minutes before the million: stop"; exit 1; }
probe dv-1m $WS/1m 30 1.25 45 || exit 1
say "done"
```

Check: `bash -n $SCRATCH/devices/run.sh` prints nothing.

### Step 6. The run (the quiet window)

1. The briefing session confirms the window has started and the gates session has stopped its runs. Then check, each in a command of its own:
 - `ls /private/tmp/claude-501/aleph-ea15-measuring.lock` gives "No such file".
 - `pgrep -fl vitest; pgrep -fl playwright; pgrep -fl electron-builder; pgrep -fl eslint` give nothing.
 - `pgrep -fl "Aleph.app/Contents/MacOS/Aleph"` gives only the user's Aleph, under `packages/desktop/release/`.
 - `ps -Ao pcpu,comm -r | head -8`: write down anything past 20% that is not the run.
2. Start it in the background: `caffeinate -i bash $SCRATCH/devices/run.sh`. Wait for its exit notice. If you look in on it, read the tails of `run.log`, the current probe's log and `machine.log` at most every 15 minutes.
3. Expect `run.log` to end in `done`, and each `dv-*.log` to end in `1 passed`, with a line `[probe] converged: true` in each.
4. If the run stops, stop what is left, by pid and never by bundle id: `pkill -TERM -f "$SCRATCH/devices/run.sh"`, then `pgrep -f "$SCRATCH/devices/release" | xargs kill -TERM`, then 60 s later `pgrep -f "$SCRATCH/devices/release" | xargs kill -KILL`. Then `rm -f /private/tmp/claude-501/aleph-ea15-measuring.lock` once `pgrep -fl "$SCRATCH/devices"` is empty.

### Step 7. Read the results

In `packages/desktop` of the main checkout:

1. `cp $SCRATCH/devices/dv-*.json audit/results/`. That folder is gitignored.
2. Read the phases and the records:
 - `jq 'del(.log)' audit/results/dv-100k-devices.json` and `jq 'del(.log)' audit/results/dv-1m-devices.json`.
 - `pnpm efficiency:report dv-100k` and `pnpm efficiency:report dv-1m`: every record.
3. For each phase past a bound, run `pnpm efficiency:report dv-1m --gesture "<record name>"` to see its scopes and statements. The record names are:
 - `a new computer joins the base`
 - `the seed apart`
 - `the second computer writes, apart`
 - `the first computer's paste, seen apart`
 - `the rejoin` (or `the first computer's paste and the rejoin`)
4. From `machine.log`: the run's own processes at their largest, and any other process past 20% of a core, with its share.

### Step 8. Clean up

Run these in order, each in a command of its own:

```
pgrep -fl "$SCRATCH/devices"                                   # nothing left running
git -C /Users/migueltavares/Documents/claude/aleph worktree remove --force $SCRATCH/devices/wt
git -C /Users/migueltavares/Documents/claude/aleph worktree prune
rm -rf $SCRATCH/devices/release $SCRATCH/devices/models-aside /private/tmp/claude-501/aleph-devices
find "${TMPDIR:-/tmp}" -maxdepth 1 -name 'aleph-audit-*' -newer $SCRATCH/devices/started -exec rm -rf {} +
ls /private/tmp/claude-501/aleph-ea15-measuring.lock           # gone
```

The grown workspaces hold the user's notes and are removed. `~/.aleph-budgets/small` stays.

### Step 9. The docs, then the closing commit

Write numbers only. Never a title, a tag's name or a row's text from the grown workspaces.

1. **`docs/efficiency-audit.md`, E121** (the section at about line 3579):
 - Its title's status becomes `*(measured <date> at 100k and a million: <within the bounds | misses: …>; #1368)*`.
 - Add a paragraph "Measured <date> (main at <short sha>, `audit/seed-and-rejoin.spec.ts`, labels `dv-100k` and `dv-1m`, …)" naming what else ran from `machine.log`, then this table:

 | | 100k | a million |
 |---|---|---|
 | Blocks, as the probe counts them | | |
 | The base came back by | the probe / the first computer's upkeep | |
 | From the base whole to the import's end, ms (jobs process) | | |
 | The landing, ms; names written | | |
 | The second computer's longest hold during the import; during the landing; holds past 250 ms | | |
 | The jobs process's peak resident memory, MB | | |
 | The second computer's main and window heaps held alive after, MB | | |
 | The first computer's take of the rows written again: ms; longest hold | | |
 | `baseState()` once: median and longest, ms | | |

 Then one sentence per bound of decision 6: pass, or miss with its number, its bound and where its time went.
2. **`docs/efficiency-audit.md`, new E122**, right after E121's section:
 - Its title: `### E122 — A computer's first document at scale: its seed, the base it writes, and a new computer's join *(measured <date>; <within the bounds | misses: …>; #1368)*`.
 - A paragraph on what it measures (the probe's steps 1 to 4), then this table:

 | | 100k | a million |
 |---|---|---|
 | The first open, launch to index, ms (the copy's clone included) | | |
 | The first computer's seed: wall ms; longest hold; holds past 250 ms; the recorder's start, ms after the index | | |
 | Its base: wall ms; longest hold; packs, MB | | |
 | A new computer's join: the open's busy ms; the join's own ms (its line); the index built in the jobs process, ms; longest main hold; heaps after | | |
 | A computer that seeds apart: launch to index, ms; the seed's wall ms; longest hold; holds past 250 ms | | |
 | Its writes while apart (a note, 100 rows): longest hold | | |
 | The first computer's paste of 1,000 rows (E113's): longest hold | | |

 Then the verdict sentences, as for E121.
3. **`docs/testing.md`**, in the table after the take probe's row: `| The devices probe (`AUDIT_INDEX_MINUTES=0 AUDIT_SPEC=seed-and-rejoin.spec.ts pnpm efficiency`) at 10k, 100k and a million | <measured> min each (<date>): a first computer seeds and writes the base, a new one joins it, a third seeds apart and joins again (#1368). It runs with the scratch build's model set aside, on folders grown with `pnpm grow-workspace` alone; `PROBE_WAIT_MINUTES` bounds each wait; its runner is in `docs/plans/save-path-timings.md` |`.
4. **`docs/plans/save-path-timings.md`**: add a section `## Measured (<date>)` holding:
 - main's commit;
 - the run's start and end and each part's minutes from `run.log`;
 - each size's phases (the two tables, or a link to them in the ledger);
 - what else took the CPU;
 - each miss, with what the session should file.
5. Commit by path: `git add docs/efficiency-audit.md docs/testing.md docs/plans/save-path-timings.md`. Message: `docs(efficiency): a computer's seed, its base, a join and a rejoin measured at 100k and a million (backlog #1368)`. The body gives the numbers that decide the verdict and each miss in a sentence, then `Closes macedotavares/aleph-backlog#1368`, then the attribution lines. If the million did not complete, leave out the `Closes` line and say in the body what is left.

## 4. Verification

**Tests with the change.** No app code changes, so no unit test is added (decision 14). The probe's checks are its assertions:

- the base whole;
- the new computer on the first computer's lineage;
- the computer apart on another lineage;
- the rejoin landed;
- each computer holding the other's first and last rows.

The trial at about 10k (`dv-10k`) is its first run. The rejoin's correctness at a small size stays with `e2e/seeded-apart-rejoin.spec.ts` and `devices-seeded-apart.test.ts`. The probe repeats neither: it measures (`docs/test-audit.md`, The probes).

**Commands for the whole item**, the project's way (`docs/testing.md`; unit tests only through `pnpm test:guarded`, and none are needed here):

| Command | Expect |
|---|---|
| `node_modules/.bin/tsc --noEmit -p audit` (packages/desktop) | no output, about 2 s |
| `node node_modules/eslint/bin/eslint.js packages/desktop/audit/seed-and-rejoin.spec.ts packages/desktop/audit/harness.ts packages/desktop/audit/take.spec.ts packages/desktop/test-support/in-app.ts` (root) | exit 0, no output, about 4 s |
| `pnpm exec prettier --check packages/desktop/test-support/in-app.ts packages/desktop/audit/seed-and-rejoin.spec.ts` (root) | passes |
| `pnpm typecheck` (packages/desktop) | clean, about 13 s |
| `pnpm check:ratchet --skip-rises` (root) | passes; `asUnknownAs desktop/test` 196 (falls by 2) |
| `pnpm knip` (root) | passes |
| `git commit` of step 4 | every hook passes |
| `bash -n $SCRATCH/devices/run.sh` | nothing |
| `caffeinate -i bash $SCRATCH/devices/run.sh` | `run.log` ends `done`; three `dv-*.log` end `1 passed`, each with `[probe] converged: true` |

**Time, from earlier runs on this Mac** (the run's own times replace these in step 9):

| Part | Expected | From |
|---|---|---|
| The build, the model set aside | 1 to 3 min | `ea15-million-run.md` |
| The two grows, no History | about 1 min | `testing.md`, relaunch row, 2026-12-02 |
| The trial at about 10k | 3 to 5 min | opens of 5 to 10 s; the take probe's peer steps |
| 100k | 10 to 15 min | the take probe at 100k: 14 min, 10 of it the waits for quiet that the new probe skips (E80) |
| A million: first open to the index | 5 to 7 min | 289 s on 2026-11-27 with no History; the index 235.5 s in the jobs process (E116) |
| A million: the seed, then the base | 3 to 6 min | about 3.5 ms a bucket at 100k (EA15b part 8), so about 35 ms at a million, times 4,096 buckets |
| A million: the new computer's join, then its quit | 6 to 8 min | E116: the index 235.5 s, the join 37 s; a quit up to 1.5 min |
| A million: the computer that seeds apart | 8 to 11 min | the same open, and the same seed |
| A million: the writes, the rejoin, the checks, the quits | 8 to 20 min | the rejoin is unmeasured: one pass over 4,096 buckets in the jobs process |
| **All** | **about 55 to 75 min**; at most 115 by the runner's limits | |

**Memory.**

- At most two copies of Aleph run at once, plus one jobs process. That is the same as the second computer's steps of the finish line at a million, which completed.
- The first open's jobs process and the rejoin's each have a heap of their own (`workspace-jobs.ts`).
- The main heap held alive peaked at 821 MB at a million (E113).
- The grow peaks near 2 GB of heap.
- Disk: about 400 MB of Org at a million, and each computer's app data a few GB, in the temp folder.
- The runner refuses to start under 5 GB of free and inactive memory, or 25 GB of disk. On 2026-12-07 at 01:50 the Mac had 7.8 GB and 98 GB, with the user's Aleph open.

**What must be stopped during the run.**

- Every other session's and sub-agent's unit tests, e2e specs, builds, `pnpm package`, typechecks, lints and probes on this Mac. The type-aware lint alone peaks near 5 GB. The briefing session messages the gates session at the start and the end, and the runner holds the measuring lock.
- The user's Aleph stays open and untouched: no quit, no relaunch, no package. The briefing session rebuilds it afterwards (note #1408).
- The Mac stays awake (`caffeinate -i`), on power, with its lid open.
- No session quits the user's apps. Name what took the CPU (on 2026-12-07: Dropbox, Microsoft Defender, `suggestd`) with its share.

## 5. Risks and stop conditions

**Risks.**

- **The rejoin was never run at scale.** Its jobs process loads, forks and reads as JSON every bucket of two documents, then rewrites all of `document.db` in one transaction. Its time and memory at a million are what this item finds out. A crash is a finding.
- **A computer still seeding can take the role for a moment** and write a base of its own lineage (known on #1378). The probe records the bases in the folder before the rejoin (`basesBeforeTheRejoin`). It moves the first computer's version back into the folder beside any other: the oldest lineage's base is the one joined.
- **The first computer's upkeep may write a new base at the 1,000-row paste.** The probe takes that base as the one joined and records `rebased: true`. The second computer's record then holds the paste's attempted take and the rejoin together. The split by time comes from the holds.
- **The seed's holds before the recorder starts are missed.** `recorderFromMs` says how much of the seed that is.
- **A peer that never finds 3 s of quiet waits in `took()` up to `AUDIT_OPEN_MINUTES`.** The runner's limits (`AUDIT_HOURS`) end it.
- **A lint violation surfacing only in the full run**, outside the commit hook's file list, is left for the gates session. The plan adds no suppression.

**Stop and report if:**

- The lock is held, or the machine checks fail, at the start.
- A gate's number would rise: a counter, a file's size past its ceiling, a lint violation, a jscpd clone, a dependency cycle. Never edit a gate file: `eslint-suppressions.json`, `ratchet.json`, `file-size-ceilings.json`, the jscpd baseline, the depcruise list, `budgets.json`.
- Step 3's lint check shows "suppressions left" and the revert of `take.spec.ts` does not clear it.
- The trial at 10k fails. That is a bug in the probe: fix it, commit the fix with its own message, and run again from the trial. If the fix needs a second try, stop and report what was seen.
- The base never comes whole; the new computer joins another lineage; the computer meant to seed apart shares the first computer's lineage, or joins. The scenario is not reached: report the lines and the bases recorded.
- The rejoin never lands within its wait; or a line `could not be joined again`, `could not be imported` or `could not be applied` appears.
- Either computer lacks the other's rows after the rejoin. That is a correctness fault at scale: report it as a bug, with the run's lines.
- An app quits or a window crashes. The probe's log says `the app exited` or `the window crashed`, or a crash report naming `OOMErrorHandler` appears in `~/Library/Logs/DiagnosticReports/`.
- Disk under 10 GB free, or free and inactive memory under 1 GB for a minute, in `machine.log`.
- The 100k part ends more than 40 minutes after the start, so the million is not started. The runner stops on its own.

**Follow-ups for the session to file or hand on** (the executor only names them in its report):

1. `audit/take.spec.ts` keeps its own `invokeOn` and `stampOf`, and `large-write`, `outside-reload`, `long-lists` and `library-filter` keep their own hold recorders. They move to `test-support/in-app.ts` and the harness's `stampOf` once `pnpm lint:prune` can lower their frozen counts. This is for the gates session, which runs the prune.
2. Each miss of step 9, one item per cause, labelled as `docs/backlog.md` says.

## 6. Open questions

None.

## Measured (2026-12-07)

**Main's commit:** 734c39f0, built in a scratch worktree, the model set aside (`app.asar` 115 MB).

**The run, from `run.log`:** 10:05:57 to 10:35:09, 29 minutes, the user's Aleph open beside it. The runner found 5 GB of free and inactive memory, its floor, and 97 GB of disk.

| Part | Minutes |
|---|---|
| The build | 0.5 |
| The two grows (39 MB and 380 MB of Org) | 0.1 |
| The trial at about 10k (`dv-10k`) | 0.9 |
| 100k (`dv-100k`) | 2.4 |
| A million (`dv-1m`) | 25.3 |

Each probe passed with `[probe] converged: true`. The base came back by the probe's rename at both sizes (`rebased: false`), and no other base stood in the folder before the rejoin. No app quit, and no crash report was written.

**Each size's phases:** the two tables in `docs/efficiency-audit.md`, [E121](../efficiency-audit.md) for the rejoin and the poll, and [E122](../efficiency-audit.md) for the seed, the base and the join.

**What else took the CPU** (10 s samples, past a fifth of a core): WindowServer, at most 47%; a Dia browser and its renderer, at most 115%; Dropbox, at most 82%; Microsoft Defender, at most 28%; Spotlight's import, at most 61%. Free and inactive memory fell to 2.5 GB at its lowest (10:12:50, the million's first open), above the 1 GB stop. The run's own processes peaked at 3.0 GB (a utility process), 2.3 GB (a main process) and 1.5 GB (History's `git pack-objects`).

**The misses, one item per cause, for the session to file:**

1. **A small save into one very large file renders on the main process** (E122). The computer apart wrote a note and 100 rows on a page whose Library month file holds about 385,000 rows (164 M characters): one save held its main process 17,477 ms at a million and about 1,070 ms at 100k. A save goes to the jobs process past 500 named blocks, past 8 files, or with several files past 64 MiB, so a single large file stays on the main process. The same file's 1,001-row save went to the jobs process.
2. **The rejoin's landing holds the main process 1,113 ms in one tick at a million** (E121). The 1,000 rows' placements took 906 ms of inserts, the blocks 308 ms; at 100k the longest landing hold was 221 ms.
3. **The first computer's take of the rows the rejoin wrote again holds its main process 349 ms at a million** (E121). The take in ticks reports 605 ms for 101 blocks, and the reload of the 164 M-character file the other computer had just written ran in the same span; no record splits them.
4. **Reading again a very large file another computer wrote holds the main process 283 ms at a million** (E122, no bound of its own). The computer apart read the file the first computer's paste had written (`watch-reload`, 280 ms in 6 scopes). Causes 3 and 4 may be one: a record split by scope would tell.

**Seen beside the records, no bound applying:**

- At the first computer's quit, after the probe's checks, a save of 101 blocks held its main process 1,021 ms with 111 rows read and 1 file rendered.
- At that quit, History logged "a line in the folder's copy diverged from this history" and kept the line under `refs/kept/`. Whether the probe's moves of the base caused it is not shown.
- The million's join spent 4 of its 6.9 minutes building the index in the jobs process (E116 measured 235.5 s; this run 239.4 s).
