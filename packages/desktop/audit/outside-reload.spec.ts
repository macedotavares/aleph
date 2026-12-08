// The probe of a live reload of a large file (EA15b part 4,
// docs/plans/ea15-the-budgets.md): the largest Library month changed outside
// Aleph six ways, and once more while Aleph holds an unsaved edit in another
// file. For each: the main process's holds one by one with their times, the
// peak of its memory, what it read and wrote, the scopes' and statements'
// times, a CPU profile, and what the reload, the write line and the saves
// said of it in the log (the headings read in part, the files read and the
// tries, the read in the jobs process, the slices, their commit and the
// checkpoint after it), and each line the window showed at its foot, with
// its time (the reading line, its count, the reload's toast).
//
// It runs with search by meaning off, the scratch build's model set aside
// (`Contents/Resources/models` moved out of the bundle) and
// `AUDIT_INDEX_MINUTES=0`. About 10 to 11.5 minutes at 28k, 56k and 100k.
//
//   AUDIT_INDEX_MINUTES=0 AUDIT_SPEC=outside-reload.spec.ts AUDIT_APP=<build> AUDIT_WORKSPACE=<folder> AUDIT_LABEL=or-28k pnpm efficiency
//
// `PROBE_PAGE=1` adds a page made outside at the file's end (E53, E54).
// The older file and the newer one run twice: found by the watch, and found
// by the debounced save of a word typed 800 ms before, whose reload lands in
// slices as the watch's does (EA15b part 4b); `PROBE_PENDING=0` leaves the
// second pair out. `PROBE_ONLY=word,page` runs those steps alone,
// `PROBE_PROFILE=0` leaves the profiler off, `PROBE_OLDER` sets the share of
// the pages an older version lacks (0.1).

import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test } from '@playwright/test'
import type { Page } from 'playwright'
import { openSession, type Measured, type Session } from './harness.js'
import { findTargets } from './targets.js'
import { present } from '@aleph/shared'

const label = process.env['AUDIT_LABEL'] ?? 'or'
const outDir = resolve(import.meta.dirname, 'results')
/** The slice of node:inspector's Session the profile reads. */
interface InspectorSession {
  connect(): void
  post(method: string, ...rest: unknown[]): unknown
}

const profiled = process.env['PROBE_PROFILE'] !== '0'
const ONLY = (process.env['PROBE_ONLY'] ?? '').split(',').filter(x => x !== '')
/** The share of the file's pages an older version lacks. */
const OLDER = Number(process.env['PROBE_OLDER'] ?? 0.1)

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
  // Every toast the window draws, at each change: when, and its text ('' for none).
  await s.page.evaluate(() => {
    const w = window as unknown as { __probeToasts: Array<{ at: number; text: string }> }
    w.__probeToasts = []
    let last = ''
    const note = () => {
      const now = [...document.querySelectorAll('.toast')].map(el => el.querySelector('.toast-text')?.textContent ?? el.textContent ?? '').join(' + ')
      if (now === last) return
      last = now
      w.__probeToasts.push({ at: Date.now(), text: now })
    }
    new MutationObserver(note).observe(document.body, { childList: true, subtree: true, characterData: true })
  })
}
/** The window's toasts since the last take. */
const takeToasts = (s: Session) =>
  s.page.evaluate(() => (window as unknown as { __probeToasts: Array<{ at: number; text: string }> }).__probeToasts.splice(0))
/** A reload, as the session logged it at its landing. */
interface Reloaded {
  files: number
  took: number
  read: number
  of: number
  whole: number
  tries: number
  headings: number
  lists: number
  outside: number
  merged: boolean
  away: number | null
  sliced: boolean
}
/** A large write, as the write line logged it at its end. */
interface Written {
  kind: string
  total: number
  slices: number
  over: number
  longest: number
  commit: number
  /** The WAL's checkpoint, the task after the commit's; null when SQLite refused it. */
  checkpoint: number | null
}

const IN_PART = /\[org\] read (\d+) changed files? in part in (\d+) ms: (\d+) of (\d+) headings/u
const RELOADED =
  /\[org\] reloaded (\d+) files? by heading in (\d+) ms \((\d+) of (\d+) files read, (\d+) whole, in (\d+) (?:try|tries), (\d+) headings and (\d+) lists written, (\d+) headings changed outside(.*)\)$/u
const WRITTEN = /\[org\] a large write \((\w+), (\d+)\) ran in (\d+) slices? over (\d+) ms, the longest (\d+) ms(?: \(slice \d+, its change set \d+ ms\))?, its commit (\d+) ms(?:, its checkpoint (\d+) ms)?/u
const SAVED = /\[org\] (?:saved \d+ files?|nothing to write|\d+ files? held back for the computer that writes them) in \d+ ms/u

/** What the reload, the write line and the saves said in `lines`. */
function said(lines: readonly string[]) {
  const parts: Array<{ files: number; ms: number; kept: number; headings: number }> = []
  const reloads: Reloaded[] = []
  const writes: Written[] = []
  const saves: string[] = []
  const other: string[] = []
  for (const line of lines) {
    const p = IN_PART.exec(line)
    if (p !== null) parts.push({ files: Number(p[1]), ms: Number(p[2]), kept: Number(p[3]), headings: Number(p[4]) })
    const r = RELOADED.exec(line)
    if (r !== null) {
      const away = /read in the jobs process in (\d+) ms/u.exec(present(r[10]))
      reloads.push({
        files: Number(r[1]),
        took: Number(r[2]),
        read: Number(r[3]),
        of: Number(r[4]),
        whole: Number(r[5]),
        tries: Number(r[6]),
        headings: Number(r[7]),
        lists: Number(r[8]),
        outside: Number(r[9]),
        merged: present(r[10]).includes('merged with an unsaved edit'),
        away: away === null ? null : Number(away[1]),
        sliced: present(r[10]).includes('in slices'),
      })
    }
    const w = WRITTEN.exec(line)
    if (w !== null) writes.push({ kind: present(w[1]), total: Number(w[2]), slices: Number(w[3]), over: Number(w[4]), longest: Number(w[5]), commit: Number(w[6]), checkpoint: w[7] === undefined ? null : Number(w[7]) })
    if (SAVED.test(line)) saves.push(line.replace(/^.*\[org\] /u, '').slice(0, 300))
    if (/reloaded from the files|its answer is dropped|in the jobs process failed|refused/u.test(line)) other.push(line.slice(0, 300))
  }
  return { parts, reloads, writes, saves, other }
}

const median = (xs: readonly number[]): number => {
  if (xs.length === 0) return 0
  const sorted = [...xs].sort((a, b) => a - b)
  return present(sorted[Math.floor(sorted.length / 2)])
}

const take = (s: Session) => s.app.evaluate(() => (globalThis as unknown as { __probe: { take(): unknown } }).__probe.take()) as Promise<Taken>

/** Each heading line of `text`: where it starts, its level, and whether a drawer follows. */
function headingsOf(text: string): Array<{ at: number; level: number; line: string; drawer: boolean }> {
  const out: Array<{ at: number; level: number; line: string; drawer: boolean }> = []
  const re = /^(\*+) .*$/gmu
  for (let m = re.exec(text); m !== null; m = re.exec(text)) {
    const end = m.index + m[0].length
    out.push({ at: m.index, level: present(m[1]).length, line: m[0], drawer: text.startsWith('\n:PROPERTIES:\n', end) })
  }
  return out
}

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

test('a large file changed outside Aleph', async () => {
  const s = await openSession(label)
  const t = findTargets(s.text())
  const lib = join(s.dir, 'library')
  const name = present(readdirSync(lib).filter(f => f.endsWith('.org')).sort((a, b) => statSync(join(lib, b)).size - statSync(join(lib, a)).size)[0])
  const file = join(lib, name)
  const read = () => readFileSync(file, 'utf8')
  console.log(`[probe] ${s.run.blocks} blocks; library/${name}, ${(statSync(file).size / 1_048_576).toFixed(1)} MB, ${headingsOf(read()).length} headings`)
  mkdirSync(outDir, { recursive: true })
  await install(s)
  const lines: string[] = []
  const keep = (chunk: Buffer) => void lines.push(...chunk.toString().split('\n').map(l => `${new Date().toISOString().slice(11, 23)} ${l}`))
  s.app.process().stdout?.on('data', keep)
  s.app.process().stderr?.on('data', keep)
  const out: Array<Record<string, unknown>> = []
  const openUrl = (url: string) => s.app.evaluate(({ app }, u) => app.emit('open-url', { preventDefault() { /* a stand-in event: there is no default to prevent */ } }, u), url)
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
  const profStop = async (slug: string) => {
    if (!profiled) return
    await s.app.evaluate(
      (_e, path) =>
        new Promise<void>((res, rej) => {
          const g = globalThis as unknown as { __prof: InspectorSession }
          const fs = (process as unknown as { getBuiltinModule: (n: string) => unknown }).getBuiltinModule('node:fs') as { writeFileSync(path: string, data: string): void }
          g.__prof.post('Profiler.stop', (err: Error | null, got: { profile: unknown }) => {
            if (err) { rej(err); return }
            fs.writeFileSync(path, JSON.stringify(got.profile))
            res()
          })
        }),
      join(outDir, `${label}-${slug}.cpuprofile`),
    )
  }

  const step = async (gesture: string, slug: string, act: () => Promise<void>, prepare?: () => Promise<void>) => {
    if (ONLY.length > 0 && !ONLY.includes(slug)) return
    try {
      if (prepare !== undefined) {
        await prepare()
        await pause(s.page, 800)
      }
      await take(s)
      await takeToasts(s)
      const logFrom = s.run.log.length
      const resultsFrom = s.run.results.length
      await profStart()
      const started = Date.now()
      const m: Measured = await s.measure(gesture, act, { quiet: 4000, max: 900_000, settle: true })
      await profStop(slug)
      const taken = await take(s)
      const toasts = (await takeToasts(s)).map(x => ({ after: x.at - started, text: x.text.slice(0, 80) }))
      const measures = s.run.results.slice(resultsFrom)
      const scopes = (x: Measured) => Object.fromEntries(Object.entries(x.main.scopes).map(([k, v]) => [k, { count: v.count, ms: Math.round(v.ms) }]))
      const sql = (x: Measured) =>
        [...x.main.sql].sort((a, b) => b.ms - a.ms).slice(0, 14).map(q => ({ ms: Math.round(q.ms), count: q.count, scope: (q as unknown as { scopes?: unknown }).scopes, sql: q.sql.slice(0, 200) }))
      const files = (x: Measured) => {
        const by: Record<string, { count: number; mb: number }> = {}
        for (const f of x.main.files as unknown as Array<{ op: string; bytes: number; count?: number }>) {
          const e = (by[f.op] ??= { count: 0, mb: 0 })
          e.count += f.count ?? 1
          e.mb += f.bytes / 1_048_576
        }
        for (const e of Object.values(by)) e.mb = Math.round(e.mb * 10) / 10
        return by
      }
      const holds = taken.holds.map(h => ({ after: h.at - h.ms - started, ms: h.ms }))
      const big = holds.filter(h => h.ms >= 40)
      const heard = said(s.run.log.slice(logFrom))
      const rec = {
        gesture,
        slug,
        started,
        held: measures.map(x => x.main.held ?? null),
        felt: Math.round(m.window.felt),
        longTasks: Math.round(m.window.longTasks.ms),
        commits: m.window.commits.count,
        bumps: m.window.bumps,
        busy: measures.map(x => Math.round(x.busy)),
        holds,
        longestHold: holds.reduce((n, h) => Math.max(n, h.ms), 0),
        medianHold: median(holds.map(h => h.ms)),
        holdsOver100: holds.filter(h => h.ms > 100).length,
        ...heard,
        toasts,
        peakMB: Object.fromEntries(Object.entries(taken.peak).map(([k, v]) => [k, Math.round(v / 1_048_576)])),
        memoryAfter: measures.map(x => x.memory ?? null),
        statements: measures.map(x => ({ count: x.main.sql.reduce((n, q) => n + q.count, 0), ms: Math.round(x.main.sql.reduce((n, q) => n + q.ms, 0)) })),
        files: measures.map(files),
        git: measures.map(x => x.main.git),
        scopes: measures.map(scopes),
        sql: measures.map(sql),
        log: s.run.log.slice(logFrom),
        failures: lines.splice(0).filter(l => /\[ipc\]|failed|refused|Error/.test(l)).map(l => l.slice(0, 400)),
      }
      out.push(rec)
      console.log(`[probe] ${gesture}: held ${rec.held.join(' / ')} ms; ${big.length} holds of 40 ms or more: ${big.map(h => `${h.ms}@${h.after}`).join(', ')}`)
      console.log(`[probe] ${gesture}: peak MB ${JSON.stringify(rec.peakMB)}; statements ${JSON.stringify(rec.statements)}; files ${JSON.stringify(rec.files[0])}`)
      console.log(`[probe] ${gesture}: longest hold ${rec.longestHold} ms, median ${rec.medianHold} ms of ${holds.length}, ${rec.holdsOver100} over 100 ms`)
      for (const p of heard.parts) console.log(`[probe] ${gesture}: ${p.files} files read in part in ${p.ms} ms: ${p.kept} of ${p.headings} headings`)
      for (const r of heard.reloads) {
        const how = `${r.away === null ? 'read here' : `read in the jobs process in ${r.away} ms`}${r.sliced ? ', in slices' : ''}${r.merged ? ', merged' : ''}`
        console.log(`[probe] ${gesture}: reloaded ${r.files} files in ${r.took} ms: ${r.read} of ${r.of} files read, ${r.whole} whole, ${r.tries} tries, ${r.headings} headings and ${r.lists} lists written, ${r.outside} changed outside (${how})`)
      }
      for (const w of heard.writes) console.log(`[probe] ${gesture}: a large write (${w.kind}, ${w.total}) in ${w.slices} slices over ${w.over} ms, the longest ${w.longest} ms, its commit ${w.commit} ms, its checkpoint ${w.checkpoint ?? 'not run'}${w.checkpoint === null ? '' : ' ms'}`)
      // The reading line and its count, as runs: each text's first time, a count's digits left out.
      const shown = toasts.map(x => ({ after: x.after, text: x.text.replace(/\d[\d,.]*/gu, 'N') })).filter((x, i, all) => i === 0 || present(all[i - 1]).text !== x.text)
      if (shown.length > 0) console.log(`[probe] ${gesture}: the window showed ${shown.map(x => `${x.text === '' ? '(nothing)' : `"${x.text}"`}@${x.after}`).join(', ')}`)
      for (const v of heard.saves.slice(0, 4)) console.log(`[probe] ${gesture}: ${v}`)
      for (const o of heard.other.slice(0, 4)) console.log(`[probe] ${gesture}: app: ${o}`)
      for (const f of rec.failures.slice(0, 4)) console.log(`[probe] ${gesture}: app said: ${f}`)
    } catch (err) {
      console.log(`[probe] ${gesture}: FAILED ${String(err instanceof Error ? err.message.split('\n')[0] : String(err))}`)
    }
  }

  const launch = read()
  try {
    // One word more in a plain row's text, about the file's middle.
    await step('a word changed in a row', 'word', async () => {
      const text = read()
      const hs = headingsOf(text)
      const h = present(hs.slice(Math.floor(hs.length / 2)).find(x => x.level >= 2 && x.drawer && !x.line.includes('[[') && !/:\S+:\s*$/u.test(x.line)))
      const end = h.at + h.line.length
      writeFileSync(file, `${text.slice(0, end)} edited${text.slice(end)}`)
    })
    // A row typed outside, with no drawer, before a row at two fifths.
    await step('a heading added', 'added', async () => {
      const text = read()
      const hs = headingsOf(text)
      const h = present(hs.slice(Math.floor(hs.length * 0.4)).find(x => x.level === 2 && x.drawer))
      writeFileSync(file, `${text.slice(0, h.at)}** A row typed outside Aleph\n${text.slice(h.at)}`)
    })
    // Twenty rows of one page, each with what hangs under it, moved under another page.
    await step('a block of headings moved', 'moved', async () => {
      const text = read()
      const hs = headingsOf(text)
      const tops = hs.map((h, i) => ({ h, i })).filter(x => x.h.level === 1)
      let from = -1
      let to = -1
      for (const { i } of tops.filter(x => x.i > hs.length / 4)) {
        const kids: number[] = []
        for (let k = i + 1; k < hs.length && present(hs[k]).level > 1; k++) if (present(hs[k]).level === 2) kids.push(k)
        if (kids.length >= 21) {
          from = present(hs[present(kids[0])]).at
          to = present(hs[present(kids[20])]).at
          break
        }
      }
      if (from === -1) throw new Error('no page with 21 rows')
      const dest = present(tops.find(x => x.i > (hs.length * 3) / 4 && x.h.at > to)).h.at
      const block = text.slice(from, to)
      console.log(`[probe] moving ${headingsOf(block).length} headings, ${block.length} characters`)
      writeFileSync(file, text.slice(0, from) + text.slice(to, dest) + block + text.slice(dest))
    })
    // The file as it was at launch: the three edits and what Aleph wrote after them, gone.
    await step('the file replaced by the one at launch', 'older', async () => {
      writeFileSync(file, launch)
    })
    // A much older version: the last tenth of its pages not made yet.
    let cutAt = 0
    await step('the file replaced by an older one, a tenth of its pages gone', 'much-older', async () => {
      const text = read()
      const tops = headingsOf(text).filter(h => h.level === 1)
      cutAt = present(tops[Math.floor(tops.length * (1 - OLDER))]).at
      console.log(`[probe] the older version lacks ${headingsOf(text.slice(cutAt)).length} headings, ${((text.length - cutAt) / 1_048_576).toFixed(1)} M characters`)
      writeFileSync(file, text.slice(0, cutAt))
    })
    // And the newer one back.
    await step('the newer version back', 'newer', async () => {
      const text = read()
      writeFileSync(file, text + launch.slice(cutAt))
    })
    // A page made outside, as a script that writes the folder makes one: a heading with its drawer, last in the file.
    if (process.env['PROBE_PAGE'] === '1') {
      await step('a page added, with its id', 'page', async () => {
        const text = read()
        const id = `0199aaaa-bbbb-7ccc-8ddd-${String(Date.now()).padStart(12, '0').slice(-12)}`
        const stamp = '[2026-10-31 Sat 23:59]'
        writeFileSync(file, `${text}* A page made outside Aleph\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${stamp}\n:END:\n** Its first row\n:PROPERTIES:\n:ID: ${id.slice(0, 35)}9\n:CREATED: ${stamp}\n:END:\n`)
      })
    }
    // The older file and the newer one again, each found by the debounced save of a word typed in a day's
    // row 800 ms before (the save's timer is 1 s, the watch's 300 ms): the save's own reload, in slices.
    if (process.env['PROBE_PENDING'] !== '0') {
      const typeFirst = async () => {
        await openUrl(`aleph://id/${t.day.id}`)
        await pause(s.page, 1500)
        await clickRow(s.page, -1)
      }
      let tail = ''
      await step('an older file found by the save of an unsaved edit', 'pending', async () => {
        const text = read()
        const tops = headingsOf(text).filter(h => h.level === 1)
        const at = present(tops[Math.floor(tops.length * (1 - OLDER))]).at
        tail = text.slice(at)
        console.log(`[probe] the older version lacks ${headingsOf(tail).length} headings`)
        await s.page.keyboard.type(' typed')
        await pause(s.page, 800)
        writeFileSync(file, text.slice(0, text.length - tail.length))
      }, typeFirst)
      await step('the newer version found by the save of an unsaved edit', 'pending-back', async () => {
        const text = read()
        await s.page.keyboard.type(' again')
        await pause(s.page, 800)
        writeFileSync(file, text + tail)
      }, typeFirst)
    }
    // A word typed in Aleph, and the file changed before its save: the merge.
    await step('a word changed while Aleph holds an unsaved edit', 'merge', async () => {
      const text = read()
      const hs = headingsOf(text)
      const h = present(hs.slice(Math.floor(hs.length / 3)).find(x => x.level >= 2 && x.drawer && !x.line.includes('[[') && !/:\S+:\s*$/u.test(x.line)))
      const end = h.at + h.line.length
      await s.page.keyboard.type(' typed')
      writeFileSync(file, `${text.slice(0, end)} merged${text.slice(end)}`)
    }, async () => {
      await openUrl(`aleph://id/${t.day.id}`)
      await pause(s.page, 1500)
      await clickRow(s.page, -1)
    })
    // The idle check after the last save.
    await pause(s.page, 35_000)
  } finally {
    const apart = s.run.log.filter(line => line.includes('differs from a full render') || line.includes('lagged the index') || line.includes('found the index and the files apart') || line.includes('differs from a load'))
    const path = join(outDir, `${label}-outside-reload.json`)
    writeFileSync(path, JSON.stringify({ label, blocks: s.run.blocks, file: name, apart, gestures: out, log: s.run.log }, null, 1))
    console.log(`[probe] saved ${path}; apart: ${apart.length}`)
    await s.close()
  }
})
