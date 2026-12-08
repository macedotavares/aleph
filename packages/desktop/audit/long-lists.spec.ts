// The probe of a long list's open (EA15b part 5b, docs/plans/ea15-the-budgets.md):
// the Library's first open after a load and after a relaunch, its open
// again, a window at its end, its orphans' count; a long list in your order
// (`A long list`, added to the grown folder by the plan's script) opened,
// read at its end by index and by anchor, and a row made at its end; the
// largest tag's page and a search node. For each: the main process's holds,
// its statements by time, and a CPU profile.
//
//   AUDIT_INDEX_MINUTES=0 AUDIT_SPEC=long-lists.spec.ts AUDIT_APP=<build> AUDIT_WORKSPACE=<folder> AUDIT_LABEL=ll-28k pnpm efficiency

import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection } from '../e2e/workspace.js'
import { openSession, type Measured, type Session } from './harness.js'
import { findTargets } from './targets.js'

const label = process.env['AUDIT_LABEL'] ?? 'll'
const outDir = resolve(import.meta.dirname, 'results')
/** The slice of node:inspector's Session the profile reads. */
interface InspectorSession {
  connect(): void
  post(method: string, ...rest: unknown[]): unknown
}

const profiled = process.env['PROBE_PROFILE'] !== '0'
const LIBRARY = '00000000-0000-0000-0000-000000000002'
const LONG = '5b5b5b5b-0000-4000-8000-000000000001'

const pause = (page: Page, ms: number) => page.waitForTimeout(ms)

interface Taken {
  holds: Array<{ at: number; ms: number }>
}

async function install(s: Session): Promise<void> {
  await s.app.evaluate(() => {
    const g = globalThis as unknown as { __probe?: unknown }
    let holds: Array<{ at: number; ms: number }> = []
    let last = performance.now()
    setInterval(() => {
      const now = performance.now()
      const gap = now - last - 5
      last = now
      if (gap > 10) holds.push({ at: Date.now(), ms: Math.round(gap) })
    }, 5)
    g.__probe = {
      take() {
        const out = { holds }
        holds = []
        return out
      },
    }
  })
}

const take = (s: Session) => s.app.evaluate(() => (globalThis as unknown as { __probe: { take(): unknown } }).__probe.take()) as Promise<Taken>

interface Win {
  length: number
  start: number
  rows: Array<{ placement: { id: string }; block: { id: string } }>
}

/** A window read, answered with its length, start and the ids of its first and last rows alone. */
const readWindow = (s: Session, read: Record<string, unknown>): Promise<{ length: number; start: number; rows: number; first: string | null; last: string | null; ms: number }> =>
  s.page.evaluate(async (r) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const t = performance.now()
    const [w] = await (window as unknown as { aleph: { invoke<R>(channel: string, args: unknown): Promise<R> } }).aleph.invoke<Win[]>('read_children_windows', { reads: [r] })
    return { length: inPage(w).length, start: inPage(w).start, rows: inPage(w).rows.length, first: inPage(w).rows[0]?.placement.id ?? null, last: inPage(w).rows.at(-1)?.placement.id ?? null, ms: Math.round(performance.now() - t) }
  }, read)

const readEntries = (s: Session, read: Record<string, unknown>): Promise<{ length: number; rows: number; ms: number }> =>
  s.page.evaluate(async (r) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const t = performance.now()
    const [w] = await (window as unknown as { aleph: { invoke<R>(channel: string, args: unknown): Promise<R> } }).aleph.invoke<Win[]>('read_entries_windows', { reads: [r] })
    return { length: inPage(w).length, rows: inPage(w).rows.length, ms: Math.round(performance.now() - t) }
  }, read)

async function clickLastRow(page: Page): Promise<void> {
  const find = () =>
    page.evaluate(() => {
      const editors = [...document.querySelectorAll<HTMLElement>('.outline-item-row[data-placement-id] .block-editor-input[contenteditable="true"]')].filter(e => {
        const r = e.getBoundingClientRect()
        return r.width > 0 && r.height > 0 && r.left > 260 && r.top > 60 && r.bottom < window.innerHeight - 20 && e.closest('.references-section, .property-table') === null && e.textContent.startsWith('long row')
      })
      const e = editors.at(-1)
      if (e === undefined) return null
      const r = e.getBoundingClientRect()
      return { x: r.left + 3, y: r.top + r.height / 2, text: e.textContent }
    })
  let box = await find()
  const deadline = Date.now() + 20_000
  while (box === null && Date.now() < deadline) {
    await page.waitForTimeout(250)
    box = await find()
  }
  if (box === null) throw new Error('no long row on screen')
  console.log(`[probe] the last row on screen: ${box.text}`)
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

/** Scrolls the page's own scroller to its end, a few times, as its heights settle. */
async function scrollToEnd(page: Page): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await page.evaluate(() => {
      const row = document.querySelector<HTMLElement>('.app-main:not(.app-main--side) .outline-item-row')
      let el: HTMLElement | null = row
      while (el !== null) {
        const s = getComputedStyle(el)
        if ((s.overflowY === 'auto' || s.overflowY === 'scroll') && el.scrollHeight > el.clientHeight + 10) break
        el = el.parentElement
      }
      if (el !== null) el.scrollTop = el.scrollHeight
    })
    await page.waitForTimeout(700)
  }
}

test('long lists', async () => {
  const s = await openSession(label)
  const text = s.text()
  const t = findTargets(text)
  const searchNode = /^\*+ .*\n:PROPERTIES:\n:ID: (\S+)\n(?:(?!:END:).*\n)*?:KIND: search\n:QUERY: .*"kind":"tag"/m.exec(text)?.[1] ?? null
  console.log(`[probe] ${s.run.blocks} blocks; tag #${t.tag.name} (${t.tag.rows}); search node ${String(searchNode)}`)
  mkdirSync(outDir, { recursive: true })
  await install(s)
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

  const step = async (name: string, slug: string, act: () => Promise<unknown>, prepare?: () => Promise<void>) => {
    try {
      if (prepare !== undefined) {
        await prepare()
        await pause(s.page, 800)
      }
      await take(s)
      const resultsFrom = s.run.results.length
      await profStart()
      const started = Date.now()
      let answer: unknown
      const m: Measured = await s.measure(name, async () => {
        answer = await act()
      }, { max: 300_000 })
      await profStop(slug)
      const taken = await take(s)
      const measures = s.run.results.slice(resultsFrom)
      const sql = (x: Measured) =>
        [...x.main.sql].sort((a, b) => b.ms - a.ms).slice(0, 10).map(q => ({ ms: Math.round(q.ms * 10) / 10, count: q.count, whole: q.whole, sql: q.sql.replace(/\s+/g, ' ').slice(0, 260) }))
      const holds = taken.holds.map(h => ({ after: h.at - h.ms - started, ms: h.ms }))
      const rec = {
        gesture: name,
        slug,
        answer,
        acted: m.acted,
        held: measures.map(x => x.main.held ?? null),
        felt: Math.round(m.window.felt),
        longTasks: Math.round(m.window.longTasks.ms),
        busy: measures.map(x => Math.round(x.busy)),
        longestHold: holds.reduce((n, h) => Math.max(n, h.ms), 0),
        holds: holds.filter(h => h.ms >= 20),
        statements: measures.map(x => ({ count: x.main.sql.reduce((n, q) => n + q.count, 0), ms: Math.round(x.main.sql.reduce((n, q) => n + q.ms, 0)) })),
        calls: measures.map(x => Object.fromEntries(Object.entries(x.main.calls).map(([k, v]) => [k, { count: v.count, ms: Math.round(v.ms) }]))),
        sql: measures.map(sql),
        heap: measures.map(x => x.memory?.heap ?? null),
      }
      out.push(rec)
      console.log(`[probe] ${name}: held ${rec.held.join(' / ')} ms, longest hold ${rec.longestHold} ms; statements ${JSON.stringify(rec.statements)}; answer ${JSON.stringify(answer ?? null)}`)
      const top = rec.sql[0]?.[0]
      if (top !== undefined) console.log(`[probe]    top statement ${top.ms} ms x${top.count}: ${top.sql.slice(0, 150)}`)
    } catch (err) {
      console.log(`[probe] ${name}: FAILED ${String(err instanceof Error ? err.message.split('\n')[0] : String(err))}`)
      await s.page.keyboard.press('Escape').catch(() => {})
    }
  }

  try {
    // The Library: sorted by its view (Created, newest first).
    await step('the Library, first after the load', 'library-first', () => gotoSection(s.page, 'Library'))
    await step('the Library again', 'library-again', () => gotoSection(s.page, 'Library'), () => gotoSection(s.page, 'Notebook'))
    const lib = await readWindow(s, { parentId: LIBRARY, at: { index: 0 }, count: 1 })
    console.log(`[probe] the Library holds ${lib.length} rows`)
    await step('the Library, a window at its end', 'library-end', () => readWindow(s, { parentId: LIBRARY, at: { index: lib.length - 100 }, count: 100 }))
    await step("the Library's orphans counted, first", 'library-orphans', () => readWindow(s, { parentId: LIBRARY, at: { index: 0 }, count: 0, orphansOnly: true }))
    await step("the Library's orphans counted again", 'library-orphans-again', () => readWindow(s, { parentId: LIBRARY, at: { index: 0 }, count: 0, orphansOnly: true }))

    // A long list in your order.
    await step('a long list, opened', 'long-open', () => openUrl(`aleph://id/${LONG}`), () => gotoSection(s.page, 'Notebook'))
    const long = await readWindow(s, { parentId: LONG, at: { index: 0 }, count: 1 })
    console.log(`[probe] the long list holds ${long.length} rows`)
    await step('a long list, its first window read', 'long-first', () => readWindow(s, { parentId: LONG, at: { index: 0 }, count: 500 }))
    let tail: Awaited<ReturnType<typeof readWindow>> | null = null
    await step('a long list, a window at its end by index', 'long-end-index', async () => (tail = await readWindow(s, { parentId: LONG, at: { index: long.length - 100 }, count: 100 })))
    const anchor = (tail as { first: string | null } | null)?.first ?? null
    if (anchor !== null) {
      await step('a long list, the window at its end read again from its first row', 'long-end-from', () => readWindow(s, { parentId: LONG, at: { from: anchor, index: long.length - 100 }, count: 100 }))
      await step('a long list, the rows after a row at its end', 'long-end-after', () => readWindow(s, { parentId: LONG, at: { after: anchor, index: long.length - 100 }, count: 100 }))
    }
    await step('a long list, a row made at its end', 'long-enter', async () => {
      await s.page.keyboard.press('Enter')
      await s.page.keyboard.type('made at the end')
    }, async () => {
      await openUrl(`aleph://id/${LONG}`)
      await pause(s.page, 1500)
      await scrollToEnd(s.page)
      await clickLastRow(s.page)
    })

    // A tag's page and a search node.
    await step(`#${t.tag.name}'s page`, 'tag', () => openUrl(`aleph://id/${t.tag.id}`), () => gotoSection(s.page, 'Notebook'))
    const tagged = await readEntries(s, { list: { kind: 'tagged', tag: t.tag.name }, start: 0, count: 1 })
    console.log(`[probe] #${t.tag.name} lists ${tagged.length} rows`)
    await step(`#${t.tag.name}'s rows, a window at their end`, 'tag-end', () => readEntries(s, { list: { kind: 'tagged', tag: t.tag.name }, start: Math.max(0, tagged.length - 100), count: 100 }))
    await step("the most named node's page", 'named', () => openUrl(`aleph://id/${t.named.id}`), () => gotoSection(s.page, 'Notebook'))
    if (searchNode !== null) await step('a search node', 'search', () => openUrl(`aleph://id/${searchNode}`), () => gotoSection(s.page, 'Notebook'))

    // After a relaunch on the kept index: nothing kept in memory.
    await s.relaunch()
    await install(s)
    await step('the Library, first after a relaunch', 'library-relaunched', () => gotoSection(s.page, 'Library'))
    await step('a long list, opened after a relaunch', 'long-relaunched', () => openUrl(`aleph://id/${LONG}`), () => gotoSection(s.page, 'Notebook'))
  } finally {
    const file = join(outDir, `${label}-long-lists.json`)
    writeFileSync(file, JSON.stringify({ label, blocks: s.run.blocks, tag: t.tag, named: t.named, gestures: out, log: s.run.log }, null, 1))
    console.log(`[probe] saved ${file}`)
    await s.close()
  }
})
