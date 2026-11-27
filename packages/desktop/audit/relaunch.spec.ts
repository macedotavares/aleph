// The probe of a relaunch on the kept index (EA15b part 6, E32,
// docs/plans/ea15-the-budgets.md): the workspace opened once, which builds
// its index, then quit and launched again, five times: twice with nothing
// written between, once after a note typed on a row, once after the largest
// tag is deleted from the rows that carry it, whose fields the next open
// settles, and once more after that. For each launch: the main process's
// longest hold, the statements the open ran outside any call from the
// window, the rows they wrote, the large tables they read whole, and a CPU
// profile of the main process from its start (`ALEPH_AUDIT_PROFILE=1`).
//
//   AUDIT_INDEX_MINUTES=0 ALEPH_AUDIT_PROFILE=1 AUDIT_SPEC=relaunch.spec.ts AUDIT_APP=<build> AUDIT_WORKSPACE=<folder> AUDIT_LABEL=rl-28k pnpm efficiency
//
// `PROBE_ONLY=quiet` stops after the two quiet launches.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test } from '@playwright/test'
import { openSession, saveRun, type Measured, type Session } from './harness.js'
import { findTargets } from './targets.js'

const label = process.env['AUDIT_LABEL'] ?? 'rl'
const outDir = resolve(import.meta.dirname, 'results')
const ONLY = process.env['PROBE_ONLY'] ?? ''

/** A statement the open ran itself: outside every call from the window. */
const OPEN_SCOPE = '(none)'

const invoke = <T,>(s: Session, channel: string, args: Record<string, unknown>): Promise<T> =>
  s.page.evaluate(([c, a]) => (window as unknown as { aleph: { invoke<R>(channel: string, args: unknown): Promise<R> } }).aleph.invoke<unknown>(c as string, a), [channel, args] as const) as Promise<T>

/** One launch on the kept index, as the probe reads it. */
interface Launch {
  name: string
  path: string | undefined
  held: number | undefined
  /** The open's own statements on the index: how many, their time, the rows they wrote, and those reading a large table whole. */
  statements: number
  ms: number
  written: number
  whole: number
  byTime: Array<{ ms: number; count: number; changes: number; whole: string[]; sql: string }>
}

function read(name: string, m: Measured): Launch {
  const own = m.main.sql.filter(q => q.db === 'index.db' && OPEN_SCOPE in q.scopes)
  return {
    name,
    path: m.path,
    held: m.main.held,
    statements: own.reduce((n, q) => n + q.count, 0),
    ms: Math.round(own.reduce((n, q) => n + q.ms, 0)),
    written: own.reduce((n, q) => n + q.changes, 0),
    whole: own.filter(q => (q.whole?.length ?? 0) > 0).reduce((n, q) => n + q.count, 0),
    byTime: [...own]
      .sort((a, b) => b.ms - a.ms)
      .slice(0, 12)
      .map(q => ({ ms: Math.round(q.ms * 10) / 10, count: q.count, changes: q.changes, whole: q.whole ?? [], sql: q.sql.slice(0, 200) })),
  }
}

test('a relaunch on the kept index', async () => {
  mkdirSync(outDir, { recursive: true })
  const s = await openSession(label)
  const launches: Launch[] = []
  const relaunch = async (name: string) => {
    await s.relaunch()
    // The open's own record: `relaunch` records it, then what it set off.
    const m = s.run.results.findLast(r => r.gesture === 'open, index kept')!
    m.gesture = `open, index kept: ${name}`
    const profile = join(outDir, `${label}-${name.replace(/[^a-z0-9]+/gi, '-')}.cpuprofile`)
    await s.app.evaluate((_e, path) => (globalThis as unknown as { __alephAudit: { launchProfile(path: string): Promise<boolean> } }).__alephAudit.launchProfile(path), profile)
    const l = read(name, m)
    launches.push(l)
    console.log(`[probe] ${JSON.stringify(l)}`)
  }
  try {
    const t = findTargets(s.text())
    console.log(`[probe] ${s.run.blocks} blocks; day ${t.day.id}, tag #${t.tag.name} (${t.tag.rows} rows)`)
    await relaunch('quiet')
    await relaunch('quiet again')
    if (ONLY !== 'quiet') {
      await s.measure('a note on a row', () => invoke(s, 'set_block_note', { id: t.day.id, note: 'a note from the probe' }).then(() => {}), { settle: true })
      await relaunch('after a note')
      await s.measure(`delete #${t.tag.name}, on ${t.tag.rows} rows`, () => invoke(s, 'delete_tag', { tag: t.tag.name }).then(() => {}), { settle: true, max: 600_000 })
      await relaunch('after a tag deleted')
      await relaunch('quiet after it')
    }
  } finally {
    writeFileSync(join(outDir, `${label}-launches.json`), JSON.stringify(launches, null, 1))
    console.log(`saved ${saveRun(s.run)}`)
    await s.close()
  }
})
