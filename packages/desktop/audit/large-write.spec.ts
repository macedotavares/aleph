// The probe of a large write of your own (EA15b part 3,
// docs/plans/ea15-the-budgets.md): a paste of 1,000 rows, its undo and redo,
// a new property set on the day's rows and its undo (#2143), Select All's
// Delete and its undo, a tag deleted from the rows that carry
// it, its undo and its redo. For each: the main process's holds one by one
// with their times, the peak of its memory, the scopes' and statements'
// times, a CPU profile, and what the write line and the save's job said of
// it in the log (its slices, its commit, the save's time on the main process
// and in the jobs process).
//
// It runs with search by meaning off, the scratch build's model set aside
// (`Contents/Resources/models` moved out of the bundle) and
// `AUDIT_INDEX_MINUTES=0`: the model's first build takes 22 to 30 minutes
// and shares the CPU. About 10 minutes at 28k, 56k and 100k.
//
//   AUDIT_INDEX_MINUTES=0 AUDIT_SPEC=large-write.spec.ts AUDIT_APP=<build> AUDIT_WORKSPACE=<folder> AUDIT_LABEL=lw-28k pnpm efficiency
//
// `PROBE_ROWS` sets the paste's lines (1,000), `PROBE_PROFILE=0` leaves the
// profiler off, `PROBE_ONLY=paste,tag-delete` runs those steps alone.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection } from '../e2e/workspace.js'
import { openSession, type Measured, type Session } from './harness.js'
import { findTargets } from './targets.js'
import { present } from '@aleph/shared'

const label = process.env['AUDIT_LABEL'] ?? 'lw'
const outDir = resolve(import.meta.dirname, 'results')
/** The slice of node:inspector's Session the profile reads. */
interface InspectorSession {
  connect(): void
  post(method: string, ...rest: unknown[]): unknown
}

const profiled = process.env['PROBE_PROFILE'] !== '0'
const ROWS = Number(process.env['PROBE_ROWS'] ?? 1000)
const ONLY = (process.env['PROBE_ONLY'] ?? '').split(',').filter(x => x !== '')

const pause = (page: Page, ms: number) => page.waitForTimeout(ms)

interface Taken {
  holds: Array<{ at: number; ms: number }>
  peak: Record<string, number>
}

async function install(s: Session): Promise<void> {
  await s.app.evaluate(() => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const g = globalThis as unknown as { __probe?: unknown }
    const zero = () => ({ heapUsed: 0, rss: 0, external: 0, arrayBuffers: 0 })
    let holds: Array<{ at: number; ms: number }> = []
    let peak: Record<string, number> = zero()
    let last = performance.now()
    let n = 0
    const sample = () => {
      const m = process.memoryUsage() as unknown as Record<string, number>
      for (const k of Object.keys(peak)) peak[k] = Math.max(inPage(peak[k]), inPage(m[k]))
    }
    setInterval(() => {
      const now = performance.now()
      const gap = now - last - 5
      last = now
      if (gap > 20) holds.push({ at: Date.now(), ms: Math.round(gap) })
      if (++n % 10 === 0 || gap > 50) sample()
    }, 5)
    g.__probe = {
      take() {
        sample()
        const out = { holds, peak }
        holds = []
        peak = zero()
        return out
      },
    }
  })
}
/** A large write, as the write line logged it at its end. */
interface Written {
  kind: string
  total: number
  slices: number
  over: number
  longest: number
  commit: number
}

/** A save, as the session logged it at its landing; `job` when it rendered in the jobs process. */
interface Saved {
  files: number
  took: number
  main: number
  job: { named: number; rendered: number; reach: number; render: number; stage: number; trash: number; heapMB: number } | null
}

const WRITTEN = /\[org\] a large write \((\w+), (\d+)\) ran in (\d+) slices? over (\d+) ms, the longest (\d+) ms(?: \(slice \d+, its change set \d+ ms\))?, its commit (\d+) ms/u
const SAVED = /\[org\] (?:saved (\d+) files?|nothing to write|\d+ files? held back for the computer that writes them) in (\d+) ms, (\d+) ms of it on the main process \((.*)\)$/u
const IN_JOB = /^in the jobs process: (\d+) blocks and lists named, (\d+) files? rendered, [\d.]+ M characters; the job reached (\d+) ms, rendered (\d+) ms, staged (\d+) ms, trash (\d+) ms, heap (\d+) MB/u

/** What the write line and the saves said in `lines`. */
function said(lines: readonly string[]): { writes: Written[]; saves: Saved[] } {
  const writes: Written[] = []
  const saves: Saved[] = []
  for (const line of lines) {
    const w = WRITTEN.exec(line)
    if (w !== null) writes.push({ kind: present(w[1]), total: Number(w[2]), slices: Number(w[3]), over: Number(w[4]), longest: Number(w[5]), commit: Number(w[6]) })
    const v = SAVED.exec(line)
    if (v === null) continue
    const j = IN_JOB.exec(present(v[4]))
    saves.push({
      files: Number(v[1] ?? 0),
      took: Number(v[2]),
      main: Number(v[3]),
      job: j === null ? null : { named: Number(j[1]), rendered: Number(j[2]), reach: Number(j[3]), render: Number(j[4]), stage: Number(j[5]), trash: Number(j[6]), heapMB: Number(j[7]) },
    })
  }
  return { writes, saves }
}

const median = (ns: readonly number[]): number => (ns.length === 0 ? 0 : present([...ns].sort((a, b) => a - b)[Math.floor(ns.length / 2)]))

const take = (s: Session) => s.app.evaluate(() => (globalThis as unknown as { __probe: { take(): unknown } }).__probe.take()) as Promise<Taken>

async function clickRow(page: Page, index: number): Promise<void> {
  const deadline = Date.now() + 30_000
  const find = () =>
    page.evaluate((i) => {
      const editors = [...document.querySelectorAll<HTMLElement>('.outline-item-row[data-placement-id] .block-editor-input[contenteditable="true"]')].filter(e => {
        const r = e.getBoundingClientRect()
        const onScreen = r.width > 0 && r.height > 0 && r.left > 260 && r.top > 60 && r.bottom < window.innerHeight - 20
        const own = e.closest('.references-section, .property-table') === null
        return onScreen && own && e.children.length === 0 && e.textContent.trim().length > 3
      })
      const e = i < 0 ? editors.at(i) : editors[i]
      if (e === undefined) return null
      const r = e.getBoundingClientRect()
      return { x: r.left + 3, y: r.top + r.height / 2 }
    }, index)
  let box = await find()
  while (box === null && Date.now() < deadline) {
    await page.waitForTimeout(250)
    box = await find()
  }
  if (box === null) throw new Error('no plain row on screen')
  await page.mouse.click(box.x, box.y)
  await page.evaluate(() => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const el = document.activeElement as HTMLElement
    const range = document.createRange()
    range.selectNodeContents(el)
    range.collapse(false)
    const sel = inPage(window.getSelection())
    sel.removeAllRanges()
    sel.addRange(range)
  })
}

test('large writes of your own', async () => {
  const s = await openSession(label)
  const t = findTargets(s.text())
  console.log(`[probe] ${s.run.blocks} blocks; day ${t.day.title} (${t.day.rows}), tag #${t.tag.name} (${t.tag.rows})`)
  mkdirSync(outDir, { recursive: true })
  await install(s)
  const lines: string[] = []
  const keep = (chunk: Buffer) => void lines.push(...chunk.toString().split('\n').map(l => `${new Date().toISOString().slice(11, 23)} ${l}`))
  s.app.process().stdout?.on('data', keep)
  s.app.process().stderr?.on('data', keep)
  const out: Array<Record<string, unknown>> = []
  const openUrl = (url: string) => s.app.evaluate(({ app }, u) => app.emit('open-url', { preventDefault() { /* a stand-in event: there is no default to prevent */ } }, u), url)
  const selectAll = () =>
    s.app.evaluate(({ Menu }) => {
      const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
      const find = (items: Electron.MenuItem[]): Electron.MenuItem | undefined => {
        for (const item of items) {
          if (item.label === 'Select All') return item
          const inner = item.submenu ? find(item.submenu.items) : undefined
          if (inner) return inner
        }
        return undefined
      }
      const select = inPage(find(Menu.getApplicationMenu()?.items ?? []))
      Reflect.apply(select.click, select, [])
    })
  const profStart = async () => {
    if (!profiled) return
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
            session.post('Profiler.setSamplingInterval', { interval: 500 }, () => session.post('Profiler.start', (err: Error | null) => { if (err) rej(err); else res() })),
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
      join(outDir, `${label}-${name}.cpuprofile`),
    )
  }

  const step = async (name: string, slug: string, act: () => Promise<void>, prepare?: () => Promise<void>) => {
    if (ONLY.length > 0 && !ONLY.includes(slug)) return
    try {
      if (prepare !== undefined) {
        await prepare()
        await pause(s.page, 800)
      }
      await take(s)
      const logFrom = s.run.log.length
      const resultsFrom = s.run.results.length
      await profStart()
      const profiledAt = Date.now()
      const started = Date.now()
      const m: Measured = await s.measure(name, act, { max: 900_000 })
      await profStop(slug)
      const taken = await take(s)
      const measures = s.run.results.slice(resultsFrom)
      const scopes = (x: Measured) => Object.fromEntries(Object.entries(x.main.scopes).map(([k, v]) => [k, { count: v.count, ms: Math.round(v.ms) }]))
      const sql = (x: Measured) =>
        [...x.main.sql].sort((a, b) => b.ms - a.ms).slice(0, 14).map(q => ({ ms: Math.round(q.ms), count: q.count, scope: (q as unknown as { scopes?: unknown }).scopes, sql: q.sql.slice(0, 200) }))
      const holds = taken.holds.map(h => ({ after: h.at - h.ms - started, ms: h.ms }))
      const big = holds.filter(h => h.ms >= 40)
      const { writes, saves } = said(s.run.log.slice(logFrom))
      const rec = {
        gesture: name,
        slug,
        started,
        profiledAt,
        acted: m.acted,
        held: measures.map(x => x.main.held ?? null),
        felt: Math.round(m.window.felt),
        firstCommit: m.window.firstCommit,
        input: m.window.input,
        longTasks: Math.round(m.window.longTasks.ms),
        busy: measures.map(x => Math.round(x.busy)),
        holds,
        longestHold: holds.reduce((n, h) => Math.max(n, h.ms), 0),
        medianHold: median(holds.map(h => h.ms)),
        holdsOver100: holds.filter(h => h.ms > 100).length,
        writes,
        saves,
        peakMB: Object.fromEntries(Object.entries(taken.peak).map(([k, v]) => [k, Math.round(v / 1_048_576)])),
        heapAfter: measures.map(x => x.memory?.heap ?? null),
        statements: measures.map(x => ({ count: x.main.sql.reduce((n, q) => n + q.count, 0), ms: Math.round(x.main.sql.reduce((n, q) => n + q.ms, 0)) })),
        scopes: measures.map(scopes),
        sql: measures.map(sql),
        calls: measures.map(x => Object.fromEntries(Object.entries(x.main.calls).map(([k, v]) => [k, { count: v.count, ms: Math.round(v.ms) }]))),
        log: s.run.log.slice(logFrom),
        failures: lines.splice(0).filter(l => /\[ipc\]|failed|refused|Error/.test(l)).map(l => l.slice(0, 400)),
      }
      out.push(rec)
      console.log(`[probe] ${name}: held ${rec.held.join(' / ')} ms; ${big.length} holds of 40 ms or more: ${big.map(h => `${h.ms}@${h.after}`).join(', ')}`)
      for (const w of writes) console.log(`[probe] ${name}: a large write (${w.kind}, ${w.total}) in ${w.slices} slices over ${w.over} ms, the longest ${w.longest} ms, its commit ${w.commit} ms`)
      for (const v of saves) {
        const job = v.job === null ? 'here' : `in the job: reached ${v.job.reach} ms, rendered ${v.job.render} ms, staged ${v.job.stage} ms, trash ${v.job.trash} ms, heap ${v.job.heapMB} MB`
        console.log(`[probe] ${name}: a save of ${v.files} files in ${v.took} ms, ${v.main} ms on the main process (${job})`)
      }
      console.log(`[probe] ${name}: longest hold ${rec.longestHold} ms, median ${rec.medianHold} ms of ${holds.length}, ${rec.holdsOver100} over 100 ms`)
      console.log(`[probe] ${name}: peak MB ${JSON.stringify(rec.peakMB)}; statements ${JSON.stringify(rec.statements)}`)
      for (const f of rec.failures.slice(0, 4)) console.log(`[probe] ${name}: app said: ${f}`)
    } catch (err) {
      console.log(`[probe] ${name}: FAILED ${String(err instanceof Error ? err.message.split('\n')[0] : String(err))}`)
      await s.page.keyboard.press('Escape').catch(() => {})
    }
  }

  const onDay = async () => {
    await openUrl(`aleph://id/${t.day.id}`)
    await pause(s.page, 1500)
    await clickRow(s.page, -1)
  }
  try {
    await step(`paste ${ROWS} rows`, 'paste', async () => {
      const rows = Array.from({ length: ROWS }, (_, i) => `pasted row ${i + 1}`).join('\n')
      await s.app.evaluate(({ clipboard }, text) => clipboard.writeText(text), rows)
      await s.page.keyboard.press('Enter')
      await s.page.keyboard.press('Meta+v')
    }, onDay)
    await step('set a new property on every row', 'set-property', async () => {
      await selectAll()
      await pause(s.page, 150)
      await selectAll()
      await pause(s.page, 600)
      await s.page.locator('[data-action="selection.set-property"]').click()
      const first = s.page.locator('.picker-item').first()
      await s.page.locator('.picker-search:focus').waitFor()
      await s.page.keyboard.type('Probe season')
      await first.getByText('Create property', { exact: false }).waitFor()
      await s.page.keyboard.press('Enter')
      await s.page.locator('.picker-search[placeholder^="Set Probe"]:focus').waitFor()
      await s.page.keyboard.type('autumn')
      await first.getByText('autumn', { exact: false }).waitFor()
      await s.page.keyboard.press('Enter')
    }, onDay)
    await step('undo the property set', 'set-property-undo', () => s.page.keyboard.press('Meta+z'))
    await step("Select All's Delete", 'select-delete', async () => {
      await selectAll()
      await pause(s.page, 150)
      await selectAll()
      await pause(s.page, 600)
      const n = await s.page.locator('.outline-item-row.is-selected').count()
      console.log(`[probe] ${n} rows on screen selected`)
      await s.page.keyboard.press('Backspace')
      await pause(s.page, 300)
      // A confirmation, where the selection asks for one.
      const confirm = s.page.locator('.confirm-dialog button').last()
      if (await confirm.isVisible().catch(() => false)) await confirm.click()
    }, onDay)
    await step('undo the Delete', 'select-delete-undo', () => s.page.keyboard.press('Meta+z'))
    await step('undo the paste', 'paste-undo', () => s.page.keyboard.press('Meta+z'))
    await step('redo the paste', 'paste-redo', () => s.page.keyboard.press('Meta+Shift+z'))
    const tagRow = s.page
      .locator('.outline-item-row', { has: s.page.locator('.block-editor-input', { hasText: new RegExp(`^${t.tag.name}$`) }) })
      .first()
    await step(`delete #${t.tag.name}, on ${t.tag.rows} rows`, 'tag-delete', async () => {
      await s.page.locator('.confirm-dialog').getByRole('button', { name: 'Delete tag' }).click()
    }, async () => {
      await gotoSection(s.page, 'Tags')
      await pause(s.page, 1000)
      await tagRow.click({ button: 'right' })
      await pause(s.page, 400)
      await s.page.locator('.block-context-menu').getByText('Delete', { exact: false }).first().click()
      await s.page.locator('.confirm-dialog').waitFor({ timeout: 60_000 })
    })
    await step('undo the tag deleted', 'tag-delete-undo', () => s.page.keyboard.press('Meta+z'))
    await step('redo the tag deleted', 'tag-delete-redo', () => s.page.keyboard.press('Meta+Shift+z'))
    // The idle check after the last save.
    await pause(s.page, 35_000)
  } finally {
    const apart = s.run.log.filter(line => line.includes('differs from a full render') || line.includes('lagged the index') || line.includes('found the index and the files apart'))
    const file = join(outDir, `${label}-large-write.json`)
    writeFileSync(file, JSON.stringify({ label, blocks: s.run.blocks, day: t.day, tag: t.tag, apart, gestures: out, log: s.run.log }, null, 1))
    console.log(`[probe] saved ${file}; apart: ${apart.length}`)
    await s.close()
  }
})
