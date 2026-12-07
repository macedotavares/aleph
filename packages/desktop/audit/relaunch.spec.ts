// The probe of a relaunch on the kept index (EA15b part 6, E32,
// docs/plans/ea15-the-budgets.md): the workspace opened once, which builds
// its index, then quit and launched again, five times: twice with nothing
// written between, once after a note typed on a row, once after the largest
// tag is deleted from the rows that carry it, whose fields the next open
// settles, and once more after that. For each launch: the main process's
// longest hold, the statements the open ran outside any call from the
// window, the rows they wrote, the large tables they read whole, and a CPU
// profile of the main process from its start (`ALEPH_AUDIT_PROFILE=1`). Since
// E104 (docs/plans/e104-relaunch-fields-owed.md) also the turns that settled
// the fields the last session owed (`owed`), the time the Map's pins took in
// the open's record (`pins`), and the main process's heap held alive.
//
//   AUDIT_INDEX_MINUTES=0 ALEPH_AUDIT_PROFILE=1 AUDIT_SPEC=relaunch.spec.ts AUDIT_APP=<build> AUDIT_WORKSPACE=<folder> AUDIT_LABEL=rl-28k pnpm efficiency
//
// The same at 500k and a million, on folders grown with `pnpm grow-workspace
// --blocks 500000` and `1000000`, each alone on the Mac (AUDIT_LABEL=rl-500k,
// rl-1m).
//
// `PROBE_ONLY=quiet` stops after the two quiet launches.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test } from '@playwright/test'
import { openSession, saveRun, type Measured, type Session } from './harness.js'
import { findTargets } from './targets.js'
import { present } from '@aleph/shared'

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
  /**
   * The turns that settled the fields the last session owed (E104), from the
   * launch's log line; null when the launch settled none. The line comes
   * during the open, before the probe hears the app's output, so it is read
   * from the open's statements when the log lacks it (`from`): the nodes and
   * turns of the log's chunk delete, the ms of the chunk's statements, and no
   * longest turn, which the launch's `held` bounds.
   */
  owed: { nodes: number; turns: number; ms: number; longest: number | null; from: 'log' | 'statements' } | null
  /** The ms of every statement in the open's record on the Map's pins (`pin_changes`, `place_notes`), in any scope. */
  pins: number
  /** The main process's heap held alive after a collection, MB. */
  heap: number | undefined
}

const OWED_LINE = /\[startup\] the fields the last session owed: (\d+) nodes settled in (\d+) turns over (\d+) ms, the longest (\d+) ms/

/** The last line of the turns in `lines`, read. */
function owedOf(lines: readonly string[], sql: Measured['main']['sql']): Launch['owed'] {
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = OWED_LINE.exec(lines[i] ?? '')
    if (m !== null) return { nodes: Number(m[1]), turns: Number(m[2]), ms: Number(m[3]), longest: Number(m[4]), from: 'log' }
  }
  const chunk = sql.filter(q => q.db === 'index.db' && q.sql.includes('json_each(@chunk)'))
  const taken = chunk.find(q => q.sql.startsWith('DELETE FROM fields_owed'))
  if (taken === undefined) return null
  return { nodes: taken.changes, turns: taken.count, ms: Math.round(chunk.reduce((n, q) => n + q.ms, 0)), longest: null, from: 'statements' }
}

function read(name: string, m: Measured, log: readonly string[]): Launch {
  const own = m.main.sql.filter(q => q.db === 'index.db' && OPEN_SCOPE in q.scopes)
  const pins = m.main.sql.filter(q => q.db === 'index.db' && /pin_changes|place_notes/.test(q.sql))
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
    owed: owedOf(log, m.main.sql),
    pins: Math.round(pins.reduce((n, q) => n + q.ms, 0) * 10) / 10,
    heap: m.memory?.live?.main,
  }
}

test('a relaunch on the kept index', async () => {
  mkdirSync(outDir, { recursive: true })
  const s = await openSession(label)
  const launches: Launch[] = []
  const relaunch = async (name: string) => {
    const logFrom = s.run.log.length
    await s.relaunch()
    // The open's own record: `relaunch` records it, then what it set off.
    const m = present(s.run.results.filter((r) => r.gesture === 'open, index kept').at(-1))
    m.gesture = `open, index kept: ${name}`
    const profile = join(outDir, `${label}-${name.replace(/[^a-z0-9]+/gi, '-')}.cpuprofile`)
    await s.app.evaluate((_e, path) => (globalThis as unknown as { __alephAudit: { launchProfile(path: string): Promise<boolean> } }).__alephAudit.launchProfile(path), profile)
    const l = read(name, m, s.run.log.slice(logFrom))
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
