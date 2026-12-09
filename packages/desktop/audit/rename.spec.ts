// The probe of a rename and its catch-up (EA15b part 2d,
// docs/plans/ea15-the-budgets.md, decision 21): a word typed at the end of
// the title of a node many values name, the edit ended, and the files'
// catch-up after it, step by step. The catalogue's own path (`harness.ts`,
// `gestures.spec.ts`' "type a word in a node many values name"), with the
// edit's end and the catch-up's steps added. Kept apart from the catalogue:
//
//   AUDIT_SPEC=rename.spec.ts AUDIT_APP=<a build kept apart> \
//   AUDIT_WORKSPACE=<a grown folder> AUDIT_LABEL=rename-28k pnpm efficiency
//
// PROBE_NODE names the node; by default the catalogue's target, the node the
// most values name. PROBE_PROFILE=1 takes a CPU profile of the main process
// over each phase, which slows what it measures a little. The results go to
// `audit/results/<label>-rename.json`.
//
// The budgets it reads against: the main process held 250 ms or less while
// typing, and from the edit's end to the catch-up's last landing; every step
// of the catch-up, and every landing of what its steps rendered (EA15b part
// 2e), 50 ms or less on the main process. It fails when the main process was
// held past the 250 ms (while typing, or from the edit's end), when a rendered
// step's log line lacks its characters (the months' allowance would pass any
// count), when, by the idle check after the catch-up, a save differed from a
// full render or the trash file lagged, and when a large month was written
// past its allowance. The 50 ms of a step and a landing are printed, and held
// by the ceilings of `budgets.json` once #175 lets its next run set them (test
// audit EC3, answered 2026-12-09).

import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { expect, test } from '@playwright/test'
import type { Page } from 'playwright'
import { openSession, type Measured, type Session } from './harness.js'
import { findTargets } from './targets.js'
import { STEP_COSTS, tooLargeForAStep } from '../electron/main/org-sync/step-costs.js'
import { mostWritesOfALargeMonth } from './landings.js'
import { present } from '@aleph/shared'

const label = process.env['AUDIT_LABEL'] ?? 'rename'
const outDir = resolve(import.meta.dirname, 'results')
/** The slice of node:inspector's Session the profile reads. */
interface InspectorSession {
  connect(): void
  post(method: string, ...rest: unknown[]): unknown
}

const profiled = process.env['PROBE_PROFILE'] === '1'
/** A step's budget, ms. */
const STEP_MS = 50
/** What the main process may be held while typing, and from the edit's end to the catch-up's last landing, ms. */
const HELD_MS = 250

/** `HH:MM:SS.mmm` (UTC, as the harness stamps its lines) to ms of the day. */
const msOfDay = (hms: string): number => {
  const [h, m, s] = hms.split(':')
  return (Number(h) * 3600 + Number(m) * 60) * 1000 + Math.round(Number(s) * 1000)
}
const stampNow = () => new Date().toISOString().slice(11, 23)

/** A save, or a step of the catch-up, as the session's log says it. */
interface Step {
  at: string
  /**
   * `rendered`: a step that rendered holders into the writer's files, and
   * wrote nothing. `landed`: the save that lands what the steps rendered
   * (EA15b part 2e). `gathered`: a step that read the holders' list. `read`,
   * `cut`: one that read a large file's copy, or cut it. `save`: any other
   * save.
   */
  kind: 'rendered' | 'landed' | 'gathered' | 'read' | 'cut' | 'save'
  /** The files it wrote. */
  files: number
  /** From its start to its landing, ms. */
  took: number
  /** Of it on the main process, ms. */
  main: number
  /** The files it rendered and the rows it read for them; null where the line doesn't say. */
  rendered: number | null
  rows: number | null
  /** A gather's holders read, or a step's rendered; a read's or a cut's file and its size. */
  holders?: number
  /** After a step that rendered: the files the steps hold ahead of the folder. */
  ahead?: number
  /** A step that rendered: the characters it rendered, M (E107). */
  drawn?: number
  path?: string
  mb?: number
  how: string
}

/**
 * The session's lines from `from` on, in their four shapes:
 *   [org] saved N files in X ms, Y ms of it on the main process (how)       (and "nothing to write")
 *   [org] a step of a rename's catch-up rendered N of its holders in X ms (F files ahead, C M characters; D M characters rendered)
 *   [org] a step of a rename's catch-up read N of its holders in X ms
 *   [org] a step of a rename's catch-up read <path>[ (cut)] (S MB) in X ms
 */
function stepsIn(s: Session, from: number): Step[] {
  const out: Step[] = []
  for (const line of s.run.log.slice(from)) {
    const saved = /^(\S+) \[org\] (?:saved (\d+) files?|nothing to write) in (\d+) ms, (\d+) ms of it on the main process \((.*)\)$/.exec(line)
    if (saved !== null) {
      const how = present(saved[5])
      const read = /(\d+) files? rendered, (\d+) rows read/.exec(how)
      out.push({
        at: present(saved[1]),
        kind: how.startsWith("a rename's catch-up landing") ? 'landed' : 'save',
        files: Number(saved[2] ?? 0),
        took: Number(saved[3]),
        main: Number(saved[4]),
        rendered: read === null ? null : Number(read[1]),
        rows: read === null ? null : Number(read[2]),
        how,
      })
      continue
    }
    const rendered = /^(\S+) \[org\] a step of a rename's catch-up rendered (\d+) of its holders in (\d+) ms \((\d+) files? ahead, [\d.]+ M characters(?:; ([\d.]+) M characters rendered)?\)$/.exec(line)
    if (rendered !== null) {
      const ms = Number(rendered[3])
      out.push({
        at: present(rendered[1]),
        kind: 'rendered',
        files: 0,
        took: ms,
        main: ms,
        rendered: null,
        rows: null,
        holders: Number(rendered[2]),
        ahead: Number(rendered[4]),
        ...(rendered[5] === undefined ? {} : { drawn: Number(rendered[5]) }),
        how: 'holders rendered',
      })
      continue
    }
    const gathered = /^(\S+) \[org\] a step of a rename's catch-up read (\d+) of its holders in (\d+) ms$/.exec(line)
    if (gathered !== null) {
      const ms = Number(gathered[3])
      out.push({ at: present(gathered[1]), kind: 'gathered', files: 0, took: ms, main: ms, rendered: null, rows: null, holders: Number(gathered[2]), how: 'the holders read' })
      continue
    }
    const file = /^(\S+) \[org\] a step of a rename's catch-up read (.+?)( \(cut\))? \(([\d.]+) MB\) in (\d+) ms$/.exec(line)
    if (file !== null) {
      const ms = Number(file[5])
      out.push({
        at: present(file[1]),
        kind: file[3] === undefined ? 'read' : 'cut',
        files: 0,
        took: ms,
        main: ms,
        rendered: null,
        rows: null,
        path: present(file[2]),
        mb: Number(file[4]),
        how: file[3] === undefined ? 'a file read ahead' : 'a file cut',
      })
    }
  }
  return out
}

/** Every org file under `dir`, by its full path. */
function orgFiles(dir: string): string[] {
  const out: string[] = []
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue
    if (e.isDirectory()) out.push(...orgFiles(join(dir, e.name)))
    else if (e.name.endsWith('.org')) out.push(join(dir, e.name))
  }
  return out
}

/**
 * The writes of the folder's org files, watched from here: a save lands a
 * file by a rename, which gives the path another inode, so a look every few
 * milliseconds counts each landing and the size it left. The app's own
 * counters miss them, since a save's bytes go through the thread pool.
 * Aleph's copy of each file, in app data, is as many bytes again.
 */
function watchWrites(dir: string): { stop(): { bytes: number; writes: number; byFile: Array<{ path: string; bytes: number; writes: number; size: number }> } } {
  const files = orgFiles(dir)
  const look = (file: string): { key: string; size: number } | null => {
    try {
      const st = statSync(file)
      return { key: `${st.ino}:${st.mtimeMs}:${st.size}`, size: st.size }
    } catch {
      return null
    }
  }
  const seen = new Map(files.map(file => [file, look(file)?.key ?? '']))
  const wrote = new Map<string, { bytes: number; writes: number; size: number }>()
  const pass = () => {
    for (const file of files) {
      const now = look(file)
      if (now === null || now.key === seen.get(file)) continue
      seen.set(file, now.key)
      const of = wrote.get(file) ?? { bytes: 0, writes: 0, size: 0 }
      of.bytes += now.size
      of.writes++
      of.size = now.size
      wrote.set(file, of)
    }
  }
  const timer = setInterval(pass, 8)
  return {
    stop: () => {
      clearInterval(timer)
      pass()
      const byFile = [...wrote].map(([file, v]) => ({ path: relative(dir, file), ...v })).sort((a, b) => b.bytes - a.bytes)
      return { bytes: byFile.reduce((n, f) => n + f.bytes, 0), writes: byFile.reduce((n, f) => n + f.writes, 0), byFile: byFile.slice(0, 12) }
    },
  }
}

const pause = (page: Page, ms: number) => page.waitForTimeout(ms)
const median = (xs: readonly number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? null
const most = (xs: readonly number[]) => (xs.length === 0 ? null : Math.max(...xs))

test('a word typed in a node many values name, and the catch-up', async () => {
  const s = await openSession(label)
  // Every line the app prints from here on, the ones the harness leaves out too (the trash file's).
  const lines: string[] = []
  const keep = (chunk: Buffer) => void lines.push(...chunk.toString().split('\n'))
  s.app.process().stdout?.on('data', keep)
  s.app.process().stderr?.on('data', keep)
  const t = findTargets(s.text())
  const id = process.env['PROBE_NODE'] ?? t.named.id
  // The values naming it, as the catalogue's targets count them in the
  // Properties outlines (docs/plans/fields-as-rows.md); another node by its
  // drawer lines, as files before that wrote them.
  const holders = id === t.named.id ? t.named.values : (s.text().match(new RegExp(`^:[^:\\s]+: .*\\[\\[id:${id}\\]`, 'gm')) ?? []).length
  console.log(`[probe] ${s.run.blocks} blocks; node ${id}${id === t.named.id ? ` "${t.named.title}"` : ''}, named by ${holders} values`)
  const out: Record<string, unknown> = { label, blocks: s.run.blocks, node: id, holders }
  let apart: string[]
  /** What went past the 250 ms the main process may be held, and the rendered steps whose log line lacks its characters. */
  const overBudget: string[] = []
  /** Each large month the catch-up wrote, its writes, and the most its end and the writer's bound allow (E107, `landings.ts`). */
  const largeMonths: Array<{ path: string; mb: number; writes: number; most: number }> = []
  try {
    if (holders === 0) throw new Error('no value names that node')
    // As the catalogue (EA15b part 9): the node's page, End (on the Mac a
    // scroll to the page's end, through every row of its References), and
    // the caret at the title's end, each measured but the last.
    const opened: Measured = await s.measure('a node many values name', () =>
      s.app.evaluate(({ app }, u) => void app.emit('open-url', { preventDefault() { /* a stand-in event: there is no default to prevent */ } }, u), `aleph://id/${id}`),
    )
    await s.page.locator('.hoist-title').first().click()
    await pause(s.page, 500)
    const endPressed: Measured = await s.measure('the end of a node many values name', () => s.page.keyboard.press('End'))
    await s.page.locator('.hoist-title').first().click()
    await s.page.keyboard.press('Meta+ArrowRight')
    await pause(s.page, 500)

    // A CPU profile of the main process, per phase, when asked for.
    const profStart = async (name: string) => {
      if (!profiled) return
      // Where the profile's own clock starts, on the log's.
      out[`profiled-${name}`] = stampNow()
      await s.app.evaluate(
        () =>
          new Promise<void>((res, rej) => {
            const insp = (process as unknown as { getBuiltinModule: (n: string) => unknown }).getBuiltinModule('node:inspector') as { Session: new () => InspectorSession }
            const g = globalThis as unknown as { __prof?: InspectorSession }
            const session = g.__prof ?? (g.__prof = new insp.Session())
            try {
              session.connect()
            } catch {
              // Connected already.
            }
            session.post('Profiler.enable', () =>
              session.post('Profiler.setSamplingInterval', { interval: 200 }, () => session.post('Profiler.start', (err: Error | null) => { if (err) rej(err); else res() })),
            )
          }),
      )
    }
    const profStop = async (name: string) => {
      if (!profiled) return
      await s.app.evaluate(
        (_e, file) =>
          new Promise<void>((res, rej) => {
            const g = globalThis as unknown as { __prof: InspectorSession }
            const fs = (process as unknown as { getBuiltinModule: (n: string) => unknown }).getBuiltinModule('node:fs') as { writeFileSync(path: string, data: string): void }
            g.__prof.post('Profiler.stop', (err: Error | null, got: { profile: unknown }) => {
              if (err) { rej(err); return }
              fs.writeFileSync(file, JSON.stringify(got.profile))
              res()
            })
          }),
        join(outDir, `${label}-rename-${name}.cpuprofile`),
      )
    }
    mkdirSync(outDir, { recursive: true })

    await profStart('typing')
    // The typing: each key's save, the window's answer, the main process's longest hold.
    const typed: Measured = await s.measure('type a word in a node many values name', () => s.page.keyboard.type(' audit', { delay: 60 }))
    await profStop('typing')

    await profStart('edit-end-and-catch-up')
    // The edit's end: Escape, and the title left if it still has focus (its
    // blur settles the labels). Measured until the saves it sets off have
    // been quiet, so its hold covers the edit's end and the whole catch-up.
    const logFrom = s.run.log.length
    const resultsFrom = s.run.results.length
    const endedAt = stampNow()
    const writes = watchWrites(s.dir)
    // The main process's heap through the catch-up, sampled from here every
    // 200 ms (E107): the inspector runs each read inside a long task too, so
    // a sample can land in the middle of a step.
    // Each sample's time of day and MB used, and when the peak came (E107's landing).
    const heap = { start: 0, peakUsed: 0, peakTotal: 0, samples: 0, series: [] as Array<[number, number]>, peakAt: 0 }
    // Kept with the results as it goes, so a run the app quits still says its peak.
    out['heapSampled'] = heap
    let sampling = true as boolean
    const sampler = (async () => {
      while (sampling) {
        const [used, total] = await s.app.evaluate(() => {
          const m = process.memoryUsage()
          return [m.heapUsed, m.heapTotal] as const
        })
        if (heap.samples === 0) heap.start = used
        heap.series.push([msOfDay(stampNow()), Math.round(used / 1_048_576)])
        if (used > heap.peakUsed) heap.peakAt = msOfDay(stampNow())
        heap.peakUsed = Math.max(heap.peakUsed, used)
        heap.peakTotal = Math.max(heap.peakTotal, total)
        heap.samples++
        await new Promise(r => setTimeout(r, 200))
      }
    })().catch(() => {
      // The app is gone: the samples so far stand.
    })
    let how = 'Escape'
    const ended: Measured = await s.measure(
      'the edit ended',
      async () => {
        await s.page.keyboard.press('Escape')
        await pause(s.page, 100)
        const still = await s.page.evaluate(() => {
          const title = document.activeElement?.closest('.hoist-title')
          return title !== null && title !== undefined
        })
        if (still) {
          how = 'Escape, then the title blurred'
          await s.page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
        }
      },
      { max: 600_000, settle: true },
    )
    const written = writes.stop()
    sampling = false
    await sampler
    await profStop('edit-end-and-catch-up')

    // `measure` waited out the saves the end set off (`, after`); the steps are in the log.
    const measures = s.run.results.slice(resultsFrom)
    const after = present(measures.at(-1))
    const all = stepsIn(s, logFrom)
    const steps = all.filter(x => x.kind !== 'save')
    const landings = steps.filter(x => x.kind === 'landed')
    const first = steps[0]
    const last = steps.at(-1)
    const held = most(measures.map(m => m.main.held ?? 0))
    const drawn = steps.filter(x => x.kind === 'rendered' && x.drawn !== undefined).map(x => present(x.drawn))
    const mb = (bytes: number) => Math.round(bytes / 1_048_576)
    // The longest wait from the first step that rendered since a landing to the landing that wrote it (E107).
    let lagMs = 0
    let since: number | null = null
    for (const x of steps) {
      if (x.kind === 'rendered') since ??= msOfDay(x.at)
      if (x.kind !== 'landed' || since === null) continue
      lagMs = Math.max(lagMs, msOfDay(x.at) - since)
      since = null
    }
    // Each large month written, against its end and each landing the writer's
    // bound on the pages kept ahead may have owed, counted as the writer
    // counts it: a page rendered again after a landing counts again (#176).
    const allowed = mostWritesOfALargeMonth(steps, STEP_COSTS.landChars)
    largeMonths.push(
      ...written.byFile
        .filter(f => /^library\/-?\d+-\d{2}\.org$/u.test(f.path) && tooLargeForAStep(f.size))
        .map(f => ({ path: f.path, mb: f.size / 1_048_576, writes: f.writes, most: allowed })),
    )
    // How long after the landing before it the heap's peak came.
    const landedBefore = landings.filter(x => msOfDay(x.at) <= heap.peakAt).at(-1)
    const peakAfterLanding = landedBefore === undefined ? null : heap.peakAt - msOfDay(landedBefore.at)
    const catchUp = {
      ended: how,
      saves: all.length,
      steps: steps.length,
      kinds: Object.fromEntries((['gathered', 'read', 'cut', 'rendered', 'landed'] as const).map(kind => [kind, steps.filter(x => x.kind === kind).length])),
      /** Each step's and each landing's time on the main process, ms. */
      main: { median: median(steps.map(x => x.main)), slowest: most(steps.map(x => x.main)), over: steps.filter(x => x.main > STEP_MS).length, sum: steps.reduce((n, x) => n + x.main, 0) },
      /** Each step from its start to its landing, ms: a save's bytes and writes off the main process included. */
      landed: { median: median(steps.map(x => x.took)), slowest: most(steps.map(x => x.took)), over: steps.filter(x => x.took > STEP_MS).length },
      /** The saves that landed what the steps rendered, each one's time on the main process, ms. */
      landings: { count: landings.length, main: landings.map(x => x.main), slowest: most(landings.map(x => x.main)), over: landings.filter(x => x.main > STEP_MS).length },
      nothingToWrite: landings.filter(x => x.files === 0).length,
      filesWritten: landings.reduce((n, x) => n + x.files, 0),
      filesRendered: { most: most(landings.map(x => x.rendered ?? 0)), sum: landings.reduce((n, x) => n + (x.rendered ?? 0), 0) },
      rowsRead: { most: most(landings.map(x => x.rows ?? 0)), sum: landings.reduce((n, x) => n + (x.rows ?? 0), 0) },
      /** The org files' landings in the folder, from the edit's end to the quiet after the catch-up. */
      written,
      totalMs: first === undefined || last === undefined ? null : msOfDay(last.at) - (msOfDay(first.at) - first.took),
      fromEditEndMs: last === undefined ? null : msOfDay(last.at) - msOfDay(endedAt),
      /** The main process's JS heap from the edit's end through the catch-up, MB (E107). */
      heap: { startMB: mb(heap.start), peakUsedMB: mb(heap.peakUsed), peakTotalMB: mb(heap.peakTotal), samples: heap.samples, series: heap.series },
      lagMs,
      largeMonths,
      peakAfterLanding,
      /** The characters each rendered step rendered, M (E107). */
      drawn: { median: median(drawn), most: most(drawn) },
      list: steps,
    }
    const summary = {
      opened: { held: opened.main.held ?? null, felt: Math.round(opened.window.felt) },
      ended: { held: endPressed.main.held ?? null, felt: Math.round(endPressed.window.felt) },
      typing: {
        held: typed.main.held ?? null,
        firstCommitAfterKey: typed.window.firstCommit === null || typed.window.input === null ? null : Math.round(typed.window.firstCommit - typed.window.input),
        felt: Math.round(typed.window.felt),
      },
      editEnd: { held, itsOwn: ended.main.held ?? null, after: after === ended ? null : (after.main.held ?? null) },
      catchUp,
      heapAfter: after.memory?.heap ?? null,
    }
    Object.assign(out, summary)
    for (const [what, ms] of [['typing', summary.typing.held ?? 0], ['the edit’s end and the catch-up', held ?? 0]] as const) {
      if (ms > HELD_MS) overBudget.push(`${what}: main held ${String(ms)} ms, past ${HELD_MS} ms`)
    }
    const unlogged = steps.filter(x => x.kind === 'rendered' && x.drawn === undefined).length
    if (unlogged > 0) overBudget.push(`${unlogged} rendered steps whose log line lacks its characters`)
    console.log(`[probe] the node's page: main held ${String(summary.opened.held)} ms, felt ${summary.opened.felt} ms`)
    console.log(`[probe] End on its page: main held ${String(summary.ended.held)} ms, felt ${summary.ended.felt} ms`)
    console.log(`[probe] typing: main held ${String(summary.typing.held)} ms, first commit ${String(summary.typing.firstCommitAfterKey)} ms after its key`)
    console.log(`[probe] edit ended (${how}) and the catch-up: main held ${String(held)} ms at most (${String(summary.editEnd.itsOwn)} ms until first quiet, ${String(summary.editEnd.after)} ms after)`)
    console.log(
      `[probe] catch-up: ${catchUp.steps} steps (${Object.entries(catchUp.kinds).map(([k, n]) => `${n} ${k}`).join(', ')}) among ${catchUp.saves} saves; ` +
        `main per step median ${String(catchUp.main.median)} ms, slowest ${String(catchUp.main.slowest)} ms, ${catchUp.main.over} over ${STEP_MS} ms; ` +
        `to its landing median ${String(catchUp.landed.median)} ms, slowest ${String(catchUp.landed.slowest)} ms, ${catchUp.landed.over} over ${STEP_MS} ms; ` +
        `${catchUp.nothingToWrite} with nothing to write`,
    )
    console.log(
      `[probe] catch-up: ${catchUp.landings.count} landings of what its steps rendered, on the main process ${catchUp.landings.main.join(', ')} ms` +
        ` (${catchUp.landings.over} over ${STEP_MS} ms)`,
    )
    console.log(
      `[probe] catch-up: ${catchUp.filesWritten} files written by its landings; ${(written.bytes / 1_048_576).toFixed(1)} MB landed in the folder in ${written.writes} writes` +
        (written.byFile[0] === undefined ? '; ' : `, ${written.byFile[0].path} (${(written.byFile[0].size / 1_048_576).toFixed(1)} MB) ${written.byFile[0].writes} times; `) +
        `at most ${String(catchUp.filesRendered.most)} files rendered and ${String(catchUp.rowsRead.most)} rows read a landing; ` +
        `${String(catchUp.totalMs)} ms from the first step to the last landing, ${String(catchUp.fromEditEndMs)} ms from the edit's end`,
    )
    console.log(
      `[probe] the catch-up's heap: from ${catchUp.heap.startMB} MB to a peak of ${catchUp.heap.peakUsedMB} MB used, ${catchUp.heap.peakTotalMB} MB allocated (${catchUp.heap.samples} samples)`,
    )
    console.log(`[probe] a step rendered ${String(catchUp.drawn.median)} M characters, ${String(catchUp.drawn.most)} at most`)
    console.log(
      '[probe] catch-up: each large month written: ' +
        largeMonths.map(m => [m.path, String(m.writes), 'times (at most', String(m.most) + ')'].join(' ')).join(', '),
    )
    console.log('[probe] the longest wait from a rendered step to its landing: ' + String(lagMs) + ' ms')
    console.log("[probe] the heap's peak came " + String(peakAfterLanding) + ' ms after the landing before it')
    console.log(`[probe] heap after: main ${String(summary.heapAfter?.main)} MB, window ${String(summary.heapAfter?.window)} MB`)
    for (const x of steps) {
      const what =
        x.kind === 'rendered'
          ? `${String(x.holders)} holders rendered, ${String(x.ahead)} files ahead${x.drawn === undefined ? '' : `, ${x.drawn} M characters rendered`}`
          : x.kind === 'landed'
            ? `${x.files} files written, ${String(x.rendered)} rendered, ${String(x.rows)} rows read`
            : x.kind === 'gathered'
              ? `${String(x.holders)} holders read`
              : `${String(x.path)} (${String(x.mb)} MB)`
      console.log(`[probe]   ${x.at} ${x.kind}: ${what}; ${x.main} ms main, ${x.took} ms to its landing`)
    }

    // The idle check, 30 s after the last save: what it finds apart, it says.
    await pause(s.page, 35_000)
    apart = lines.filter(line => line.includes('differs from a full render') || line.includes('lagged the index') || line.includes('found the index and the files apart'))
    out['apart'] = apart
    for (const line of apart) console.log(`[probe] ${line}`)
  } finally {
    mkdirSync(outDir, { recursive: true })
    const file = join(outDir, `${label}-rename.json`)
    writeFileSync(file, JSON.stringify({ ...out, run: s.run }, null, 1))
    console.log(`[probe] saved ${file}`)
    await s.close()
  }
  expect(overBudget, 'the main process held past its budget, or a step log without its characters').toEqual([])
  expect(apart, 'a save that differs from a full render, or a trash file that lagged the index').toEqual([])
  for (const m of largeMonths) expect(m.writes, m.path + ' written past the count its end and the bound on the pages ahead allow').toBeLessThanOrEqual(m.most)
})
