// The probe of the Library's filter (docs/plans/library-filter.md, step 10):
// for three filters, structural so the grown copy's notes are never named
// (rows under a node, the letter "e", made in the last 30 days), the build
// at the first filtered window, the same window again, a window at the
// Library's end, the counts with Orphans and without, a window of the
// orphans under the filter, a node filed by a tag and the window read after
// it, and a Library node's text changed. For each: the main process's
// longest hold, and each call's time.
//
//   AUDIT_INDEX_MINUTES=0 AUDIT_SPEC=library-filter.spec.ts AUDIT_APP=<build> AUDIT_WORKSPACE=<folder> AUDIT_LABEL=lf-28k pnpm efficiency

import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test } from '@playwright/test'
import type { Page } from 'playwright'
import { gotoSection } from '../e2e/workspace.js'
import { openSession, type Measured, type Session } from './harness.js'
import { present } from '@aleph/shared'

const label = process.env['AUDIT_LABEL'] ?? 'lf'
const outDir = resolve(import.meta.dirname, 'results')
const LIBRARY = '00000000-0000-0000-0000-000000000002'
const HOME = '00000000-0000-0000-0000-000000000008'
const RESTING = { sort: { by: 'created', propertyId: null, desc: true }, groupPropertyId: null, hideDone: false, showFields: null, showPath: false, where: null }

const FILTERS: Array<[slug: string, filter: Record<string, unknown>]> = [
  ['rows-under', { kind: 'shape', shape: 'children' }],
  ['text-e', { kind: 'text', text: 'e' }],
  ['made-30-days', { kind: 'time', field: 'created', op: 'within', days: 30 }],
]

const pause = (page: Page, ms: number) => page.waitForTimeout(ms)

interface Taken {
  holds: Array<{ at: number; ms: number }>
}

/** A timer on the main process: every gap past its 5 ms tick is a hold. */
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

/** A call from the window, answered with its time and what `pick` keeps of its answer. */
const invoke = (s: Session, channel: string, args: Record<string, unknown>): Promise<{ ms: number; answer: unknown }> =>
  s.page.evaluate(async ([c, a]) => {
    const t = performance.now()
    const answer = await (window as unknown as { aleph: { invoke<R>(channel: string, args: unknown): Promise<R> } }).aleph.invoke<unknown>(c, a)
    return { ms: Math.round(performance.now() - t), answer: answer === undefined ? null : (JSON.parse(JSON.stringify(answer)) as unknown) }
  }, [channel, args] as const)

interface Win {
  length: number
  start: number
  rows: Array<{ placement: { id: string }; block: { id: string; content: string } }>
}

/** A window read, answered with its length, start, rows and first row alone. */
const readWindow = (s: Session, read: Record<string, unknown>): Promise<{ length: number; start: number; rows: number; first: string | null; ms: number }> =>
  s.page.evaluate(async (r) => {
    const inPage = <T,>(v: T | null | undefined): T => { if (v === null || v === undefined) throw new Error('expected a value'); return v }
    const t = performance.now()
    const [w] = await (window as unknown as { aleph: { invoke<R>(channel: string, args: unknown): Promise<R> } }).aleph.invoke<Win[]>('read_children_windows', { reads: [r] })
    return { length: inPage(w).length, start: inPage(w).start, rows: inPage(w).rows.length, first: inPage(w).rows[0]?.block.id ?? null, ms: Math.round(performance.now() - t) }
  }, read)

test('the Library filter', async () => {
  const s = await openSession(label)
  console.log(`[probe] ${s.run.blocks} blocks`)
  mkdirSync(outDir, { recursive: true })
  await install(s)
  const out: Array<Record<string, unknown>> = []

  const step = async (filter: string, name: string, act: () => Promise<unknown>) => {
    try {
      await take(s)
      const resultsFrom = s.run.results.length
      const started = Date.now()
      let answer: unknown
      const m: Measured = await s.measure(`${filter}: ${name}`, async () => {
        answer = await act()
      }, { max: 120_000 })
      const taken = await take(s)
      const measures = s.run.results.slice(resultsFrom)
      const holds = taken.holds.map((h) => ({ after: h.at - h.ms - started, ms: h.ms }))
      const rec = {
        filter,
        gesture: name,
        answer,
        acted: Math.round(m.acted),
        held: measures.map((x) => x.main.held ?? null),
        longestHold: holds.reduce((n, h) => Math.max(n, h.ms), 0),
        holds: holds.filter((h) => h.ms >= 20),
        statements: measures.map((x) => ({ count: x.main.sql.reduce((n, q) => n + q.count, 0), ms: Math.round(x.main.sql.reduce((n, q) => n + q.ms, 0)) })),
        sql: measures.map((x) =>
          [...x.main.sql].sort((a, b) => b.ms - a.ms).slice(0, 5).map((q) => ({ ms: Math.round(q.ms * 10) / 10, count: q.count, sql: q.sql.replace(/\s+/g, ' ').slice(0, 200) })),
        ),
      }
      out.push(rec)
      console.log(`[probe] ${filter}: ${name}: acted ${rec.acted} ms, longest hold ${rec.longestHold} ms; answer ${JSON.stringify(answer ?? null)}`)
    } catch (err) {
      console.log(`[probe] ${filter}: ${name}: FAILED ${String(err instanceof Error ? err.message.split('\n')[0] : String(err))}`)
    }
  }

  try {
    // The Library opened first, unfiltered: its order kept, as it is while you look at it.
    await gotoSection(s.page, 'Library')
    await pause(s.page, 2000)
    const library = await readWindow(s, { parentId: LIBRARY, at: { index: 0 }, count: 1 })
    console.log(`[probe] the Library holds ${library.length} nodes`)
    const homeRows = (await invoke(s, 'read_children_windows', { reads: [{ parentId: HOME, at: { index: 0 }, count: FILTERS.length }] })).answer as Win[]
    const filtered = { parentId: LIBRARY, within: [[LIBRARY]] }

    for (const [i, [slug, filter]] of FILTERS.entries()) {
      // 1. The filter set, and its first window: the build.
      await step(slug, 'set, then the first window (the build)', async () => {
        const set = await invoke(s, 'set_block_view', { blockId: LIBRARY, view: { ...RESTING, where: { filter } } })
        const read = await readWindow(s, { ...filtered, at: { index: 0 }, count: 50 })
        return { setMs: set.ms, readMs: read.ms, length: read.length, rows: read.rows }
      })
      // 2. The same window again.
      let length = 0
      await step(slug, 'the first window again', async () => {
        const read = await readWindow(s, { ...filtered, at: { index: 0 }, count: 50 })
        length = read.length
        return read
      })
      // 3. A window at its end.
      await step(slug, 'a window at its end', () => readWindow(s, { ...filtered, at: { index: Math.max(0, length - 50) }, count: 50 }))
      // 4. The counts, without Orphans and with.
      await step(slug, 'the counts', async () => {
        const all = await invoke(s, 'get_list_filter_counts', { list: LIBRARY })
        const orphans = await invoke(s, 'get_list_filter_counts', { list: LIBRARY, orphansOnly: true })
        return { ms: all.ms, counts: all.answer, orphansMs: orphans.ms, orphans: orphans.answer }
      })
      // 5. The orphans under the filter.
      await step(slug, 'a window of the orphans under it', () => readWindow(s, { ...filtered, orphansOnly: true, at: { index: 0 }, count: 50 }))
      // 6. A node filed by a tag, and the window read after it.
      const row = present(homeRows[0]).rows[i]?.block.id
      if (row !== undefined) {
        await step(slug, 'a node filed by a tag, then the window', async () => {
          const tagged = await invoke(s, 'add_tag', { blockId: row, tag: 'probe-filter' })
          const read = await readWindow(s, { ...filtered, at: { index: 0 }, count: 50 })
          return { tagMs: tagged.ms, readMs: read.ms, length: read.length }
        })
      }
      // 7. A Library node's text changed.
      const node = (await invoke(s, 'read_children_windows', { reads: [{ parentId: LIBRARY, at: { index: 0 }, count: 1 }] })).answer as Win[]
      const first = present(node[0]).rows[0]
      if (first !== undefined) {
        await step(slug, "a Library node's text changed", async () => {
          const changed = await invoke(s, 'update_block', { id: first.block.id, content: `${first.block.content} probe ${i}`, blockType: null })
          const read = await readWindow(s, { ...filtered, at: { index: 0 }, count: 50 })
          return { updateMs: changed.ms, readMs: read.ms, length: read.length }
        })
      }
      await invoke(s, 'set_block_view', { blockId: LIBRARY, view: RESTING })
      await pause(s.page, 1000)
    }
  } finally {
    const file = join(outDir, `${label}.json`)
    writeFileSync(file, JSON.stringify({ label, blocks: s.run.blocks, gestures: out, log: s.run.log }, null, 1))
    console.log(`[probe] saved ${file}`)
    await s.close()
  }
})
