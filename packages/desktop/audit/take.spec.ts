// The probe of another computer's change taken (EA15b part 7, E21,
// docs/plans/ea15-the-budgets.md): a second session joins the folder, the
// first writes, and the second takes each write. Per take, on the second
// session: the main process's holds one by one with their times, the scopes'
// times, what the document said of the take in the log, and a CPU profile of
// its main process. The writes: a note on a day, a tag taken off 100 and 400
// rows, a paste of 1,000 rows, those rows trashed, and the largest tag
// deleted from the rows left carrying it.
//
// It runs with search by meaning off, as the large-write probe does.
//
//   AUDIT_INDEX_MINUTES=0 AUDIT_SPEC=take.spec.ts AUDIT_APP=<build> AUDIT_WORKSPACE=<folder> AUDIT_LABEL=tk-28k pnpm efficiency
//
// `PROBE_ONLY=note,tag-100` runs those takes alone, and `PROBE_PROFILE=0`
// leaves the profiler off. The second session takes as a computer that
// reads the files: a write in the first session's window passes that one
// the role before its log lands. A take by the computer that writes the
// files, whose landing runs the merge's upkeep, is held by
// `document/devices.test.ts`.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test } from '@playwright/test'
import type { ElectronApplication, Page } from 'playwright'
import { openSession, type Measured, type Peer, type Session } from './harness.js'
import { findTargets } from './targets.js'

const label = process.env['AUDIT_LABEL'] ?? 'tk'
const outDir = resolve(import.meta.dirname, 'results')
const profiled = process.env['PROBE_PROFILE'] !== '0'
const ONLY = (process.env['PROBE_ONLY'] ?? '').split(',').filter(x => x !== '')
const ROWS = Number(process.env['PROBE_ROWS'] ?? 1000)

const invokeOn = <T,>(page: Page, channel: string, args: Record<string, unknown>): Promise<T> =>
  page.evaluate(([c, a]) => (window as unknown as { aleph: { invoke<R>(channel: string, args: unknown): Promise<R> } }).aleph.invoke<unknown>(c as string, a), [channel, args] as const) as Promise<T>

/** The main process's holds from now on: each gap past 20 ms in a 5 ms timer, with its time. */
async function install(app: ElectronApplication): Promise<void> {
  await app.evaluate(() => {
    const g = globalThis as unknown as { __probe?: unknown }
    let holds: Array<{ at: number; ms: number }> = []
    let last = performance.now()
    setInterval(() => {
      const now = performance.now()
      const gap = now - last - 5
      last = now
      if (gap > 20) holds.push({ at: Date.now(), ms: Math.round(gap) })
    }, 5)
    g.__probe = {
      take() {
        const out = holds
        holds = []
        return out
      },
    }
  })
}
const holdsOf = (app: ElectronApplication) => app.evaluate(() => (globalThis as unknown as { __probe: { take(): Array<{ at: number; ms: number }> } }).__probe.take())

async function profStart(app: ElectronApplication): Promise<void> {
  if (!profiled) return
  await app.evaluate(
    () =>
      new Promise<void>((res, rej) => {
        const insp = (process as unknown as { getBuiltinModule: (n: string) => any }).getBuiltinModule('node:inspector')
        const g = globalThis as unknown as { __prof?: any }
        const session = g.__prof ?? (g.__prof = new insp.Session())
        try {
          session.connect()
        } catch {
          // Connected already.
        }
        session.post('Profiler.enable', () =>
          session.post('Profiler.setSamplingInterval', { interval: 500 }, () => session.post('Profiler.start', (err: unknown) => (err ? rej(err) : res()))),
        )
      }),
  )
}
async function profStop(app: ElectronApplication, file: string): Promise<void> {
  if (!profiled) return
  await app.evaluate(
    (_e, path) =>
      new Promise<void>((res, rej) => {
        const g = globalThis as unknown as { __prof: any }
        const fs = (process as unknown as { getBuiltinModule: (n: string) => any }).getBuiltinModule('node:fs')
        g.__prof.post('Profiler.stop', (err: unknown, got: { profile: unknown }) => {
          if (err) return rej(err)
          fs.writeFileSync(path, JSON.stringify(got.profile))
          res()
        })
      }),
    file,
  )
}

/** The ids of the headings carrying `tag`, in the order the files hold them. */
function carriers(text: string, tag: string): string[] {
  const out: string[] = []
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i++) {
    if (!/^\*+ /.test(lines[i]!) || !lines[i]!.includes(`:${tag}:`)) continue
    for (let j = i + 1; j < Math.min(i + 6, lines.length); j++) {
      const id = /^:ID: (\S+)/.exec(lines[j]!)
      if (id !== null) {
        out.push(id[1]!)
        break
      }
    }
  }
  return out
}

test("another computer's changes taken", async () => {
  mkdirSync(outDir, { recursive: true })
  const s: Session = await openSession(label)
  const out: Array<Record<string, unknown>> = []
  try {
    const t = findTargets(s.text())
    const tagged = carriers(s.text(), t.tag.name)
    console.log(`[probe] ${s.run.blocks} blocks; day ${t.day.id}, page ${t.page.id}, tag #${t.tag.name} (${t.tag.rows} rows, ${tagged.length} found)`)
    const peer: Peer = await s.joinPeer()
    await install(peer.app)
    let pasted: string[] = []

    const taken = async (name: string, slug: string, act: () => Promise<void>) => {
      if (ONLY.length > 0 && !ONLY.includes(slug)) return
      try {
        await peer.watch()
        await holdsOf(peer.app)
        const logFrom = s.run.log.length
        await profStart(peer.app)
        const started = Date.now()
        await s.measure(name, act, { max: 900_000 })
        const m: Measured = await peer.took(`taken: ${name}`)
        await profStop(peer.app, join(outDir, `${label}-${slug}.cpuprofile`))
        const holds = (await holdsOf(peer.app)).map(h => ({ after: h.at - h.ms - started, ms: h.ms }))
        const log = s.run.log.slice(logFrom).filter(l => l.includes('[peer]'))
        const scopes = Object.fromEntries(Object.entries(m.main.scopes).map(([k, v]) => [k, { count: v.count, ms: Math.round(v.ms) }]))
        const sql = [...m.main.sql].sort((a, b) => b.ms - a.ms).slice(0, 12).map(q => ({ ms: Math.round(q.ms), count: q.count, whole: q.whole ?? [], scopes: q.scopes, sql: q.sql.slice(0, 200) }))
        const rec = {
          take: name,
          slug,
          started,
          held: m.main.held ?? null,
          holds,
          longestHold: holds.reduce((n, h) => Math.max(n, h.ms), 0),
          holdsOver100: holds.filter(h => h.ms > 100).length,
          holdsOver250: holds.filter(h => h.ms > 250).length,
          busy: Math.round(m.busy),
          statements: { count: m.main.sql.reduce((n, q) => n + q.count, 0), ms: Math.round(m.main.sql.reduce((n, q) => n + q.ms, 0)), whole: m.main.sql.filter(q => (q.whole?.length ?? 0) > 0).reduce((n, q) => n + q.count, 0) },
          scopes,
          sql,
          calls: Object.fromEntries(Object.entries(m.main.calls).map(([k, v]) => [k, { count: v.count, ms: Math.round(v.ms) }])),
          window: { commits: m.window.commits.count, longTasks: Math.round(m.window.longTasks.ms), longest: m.window.longTasks.longest, bumps: m.window.bumps['*'] ?? 0 },
          log,
        }
        out.push(rec)
        const big = holds.filter(h => h.ms >= 40)
        console.log(`[probe] taken: ${name}: held ${rec.held} ms; longest hold ${rec.longestHold} ms; ${big.length} holds of 40 ms or more: ${big.map(h => `${h.ms}@${h.after}`).join(', ')}`)
        console.log(`[probe] taken: ${name}: scopes ${JSON.stringify(scopes)}`)
        console.log(`[probe] taken: ${name}: statements ${JSON.stringify(rec.statements)}; window ${JSON.stringify(rec.window)}`)
        for (const l of log.filter(x => /\[document\]|\[role\]/.test(x)).slice(0, 8)) console.log(`[probe] taken: ${name}: it said: ${l.slice(0, 260)}`)
      } catch (err) {
        console.log(`[probe] taken: ${name}: FAILED ${err instanceof Error ? err.message.split('\n')[0] : String(err)}`)
      }
    }

    await taken('a note on a day', 'note', () => invokeOn(s.page, 'set_block_note', { id: t.day.id, note: 'a note from the probe' }).then(() => {}))
    await taken('a tag taken off 100 rows', 'tag-100', () => invokeOn(s.page, 'remove_tag_from_blocks', { tag: t.tag.name, blockIds: tagged.slice(0, 100) }).then(() => {}))
    await taken('a tag taken off 400 rows', 'tag-400', () => invokeOn(s.page, 'remove_tag_from_blocks', { tag: t.tag.name, blockIds: tagged.slice(100, 500) }).then(() => {}))
    await taken(`a paste of ${ROWS} rows`, 'paste', async () => {
      const text = Array.from({ length: ROWS }, (_, i) => `pasted row ${i + 1}`).join('\n')
      const made = await invokeOn<{ receipt?: { created?: Array<{ blockId: string }> } }>(s.page, 'paste_rows', { request: { target: { kind: 'end', parentId: t.page.id }, payload: null, text } })
      pasted = (made?.receipt?.created ?? []).map(c => c.blockId)
      console.log(`[probe] the paste made ${pasted.length} rows`)
    })
    await taken(`${ROWS} rows trashed`, 'trash', async () => {
      if (pasted.length === 0) throw new Error('the paste named no rows to trash')
      await invokeOn(s.page, 'trash_blocks', { blockIds: pasted })
    })
    await taken(`#${t.tag.name} deleted`, 'tag-delete', () => invokeOn(s.page, 'delete_tag', { tag: t.tag.name }).then(() => {}))
  } finally {
    const file = join(outDir, `${label}-takes.json`)
    writeFileSync(file, JSON.stringify({ label, blocks: s.run.blocks, takes: out, log: s.run.log }, null, 1))
    console.log(`[probe] saved ${file}`)
    await s.close()
  }
})
