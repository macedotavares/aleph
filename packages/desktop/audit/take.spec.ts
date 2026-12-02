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
//
// The role passing (E103, docs/plans/e103-role-handover.md): both main
// processes record their holds. The second computer's open moves no role,
// since only your own writes do: 20 s after the join the probe logs whether
// a `[role]` line came (`roleAtJoin`, `moved` or `stayed`). Then, right
// after the note, a note typed in the second computer's window passes it
// the role (`role-there`), and one typed in the first's brings it back
// (`role-back`). Each is timed on both computers, the one giving the role
// up and the one taking it, from the write to the taker's "writes the
// files" line, with the holds after that line (the taker's first save,
// E77) kept apart. Run them on a folder grown with `--history 100`, so
// History's hand-over has its months to write and read.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { test } from '@playwright/test'
import type { AuditMain } from '@aleph/shared'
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

/** The main process's audit since its last record, taken now (`take` starts it again). */
const auditRest = (app: ElectronApplication) => app.evaluate(() => (globalThis as unknown as { __alephAudit: { take(): unknown } }).__alephAudit.take()) as Promise<AuditMain>

/** When the probe read a line of the app's, from the time of day it is stamped with (UTC, `launch` in the harness). */
function stampOf(line: string): number | null {
  const m = /^(\d\d:\d\d:\d\d\.\d\d\d)/.exec(line)
  if (m === null) return null
  const now = Date.now()
  let at = Date.parse(`${new Date(now).toISOString().slice(0, 10)}T${m[1]}Z`)
  if (at > now + 1000) at -= 86_400_000
  return at
}

/**
 * One computer's part in a hand-over: its holds before the taker's line and
 * after it (the taker's first save, E77), its audits summed over the span,
 * and its main heap.
 */
function sideOf(holds: Array<{ at: number; ms: number }>, audits: AuditMain[], heap: number | null, started: number, tookAt: number | null) {
  const timed = holds.map(h => ({ after: h.at - h.ms - started, ms: h.ms, start: h.at - h.ms }))
  const part = (hs: typeof timed) => ({
    longest: hs.reduce((n, h) => Math.max(n, h.ms), 0),
    over100: hs.filter(h => h.ms > 100).length,
    over250: hs.filter(h => h.ms > 250).length,
    holds: hs.filter(h => h.ms >= 40).map(h => ({ after: h.after, ms: h.ms })),
  })
  const git: Record<string, { count: number; ms: number; scopes: Record<string, number> }> = {}
  const scopes: Record<string, { count: number; ms: number }> = {}
  for (const a of audits) {
    for (const [cmd, g] of Object.entries(a.git)) {
      const t = (git[cmd] ??= { count: 0, ms: 0, scopes: {} })
      t.count += g.count
      t.ms += Math.round(g.ms)
      for (const [scope, n] of Object.entries(g.scopes)) t.scopes[scope] = (t.scopes[scope] ?? 0) + n
    }
    for (const [scope, v] of Object.entries(a.scopes)) {
      const t = (scopes[scope] ??= { count: 0, ms: 0 })
      t.count += v.count
      t.ms += Math.round(v.ms)
    }
  }
  return {
    before: part(tookAt === null ? timed : timed.filter(h => h.start < tookAt)),
    after: part(tookAt === null ? [] : timed.filter(h => h.start >= tookAt)),
    held: audits.reduce((n, a) => Math.max(n, a.held ?? 0), 0),
    git,
    scopes,
    heap,
  }
}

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
  let roleAtJoin: 'moved' | 'stayed' | null = null
  try {
    const t = findTargets(s.text())
    const tagged = carriers(s.text(), t.tag.name)
    console.log(`[probe] ${s.run.blocks} blocks; day ${t.day.id}, page ${t.page.id}, tag #${t.tag.name} (${t.tag.rows} rows, ${tagged.length} found)`)
    const joinFrom = s.run.log.length
    const peer: Peer = await s.joinPeer()
    await install(peer.app)
    await install(s.app)
    // Opening Aleph on a second computer, with no edit there, leaves the role where it is.
    await new Promise(r => setTimeout(r, 20_000))
    roleAtJoin = s.run.log.slice(joinFrom).some(l => l.includes('[role]')) ? 'moved' : 'stayed'
    console.log(`[probe] the role at the join: ${roleAtJoin}`)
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

    /**
     * The role passing to the computer `on`, whose window takes a note: the
     * act measured on the first session, then a wait for the taker's "writes
     * the files" line. Each computer's holds, split at that line, and its
     * audit over the whole span.
     */
    const passes = async (name: string, slug: string, on: 'peer' | 'first') => {
      if (ONLY.length > 0 && !ONLY.includes(slug)) return
      try {
        await peer.watch()
        await holdsOf(peer.app)
        await holdsOf(s.app)
        const logFrom = s.run.log.length
        const resultsFrom = s.run.results.length
        const started = Date.now()
        const page = on === 'peer' ? peer.page : s.page
        const first = await s.measure(name, () => invokeOn(page, 'set_block_note', { id: t.day.id, note: `the role passes: ${slug}` }).then(() => {}), { max: 900_000 })
        const taker = on === 'peer' ? /\[peer\] \[role\] .* writes the files$/ : /^\S+ \[role\] .* writes the files$/
        let tookAt: number | null = null
        for (const deadline = Date.now() + 15 * 60_000; tookAt === null && Date.now() < deadline; ) {
          const line = s.run.log.slice(logFrom).find(l => taker.test(l))
          if (line !== undefined) tookAt = stampOf(line) ?? Date.now()
          else await new Promise(r => setTimeout(r, 200))
        }
        if (tookAt === null) console.log(`[probe] ${name}: no "writes the files" line in 15 min`)
        const second = await peer.took(`taken: ${name}`)
        // The first session's records since the act (`measure`, and its `, after`), and what it did after them.
        const firsts = [first, ...s.run.results.slice(resultsFrom).filter(r => r !== first && r.gesture === `${name}, after`)].map(r => r.main)
        firsts.push(await auditRest(s.app))
        const sides = {
          first: sideOf(await holdsOf(s.app), firsts, first.memory?.heap.main ?? null, started, tookAt),
          second: sideOf(await holdsOf(peer.app), [second.main], second.memory?.heap.main ?? null, started, tookAt),
        }
        const yielder = on === 'peer' ? 'first' : 'second'
        const rec = {
          take: name,
          slug,
          started,
          handOverMs: tookAt === null ? null : tookAt - started,
          yielder: sides[yielder],
          taker: sides[on === 'peer' ? 'second' : 'first'],
          yielderIs: yielder,
          log: s.run.log.slice(logFrom).filter(l => /\[role\]|\[history\]/.test(l)),
        }
        out.push(rec)
        for (const [part, side] of [['yielder', rec.yielder], ['taker', rec.taker]] as const) {
          console.log(
            `[probe] the role passed (${name}), the ${part}: hand-over ${rec.handOverMs ?? '?'} ms; longest hold ${side.before.longest} ms before the take ` +
              `(${side.before.over100} over 100, ${side.before.over250} over 250), ${side.after.longest} ms after (${side.after.over250} over 250); ` +
              `held ${side.held} ms; git ${JSON.stringify(side.git)}; heap ${side.heap} MB`,
          )
        }
        for (const l of rec.log.slice(0, 12)) console.log(`[probe] the role passed (${name}): it said: ${l.slice(0, 260)}`)
      } catch (err) {
        console.log(`[probe] the role passed (${name}): FAILED ${err instanceof Error ? err.message.split('\n')[0] : String(err)}`)
      }
    }

    await taken('a note on a day', 'note', () => invokeOn(s.page, 'set_block_note', { id: t.day.id, note: 'a note from the probe' }).then(() => {}))
    await passes('the role to the second computer', 'role-there', 'peer')
    await passes('the role back to the first computer', 'role-back', 'first')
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
    writeFileSync(file, JSON.stringify({ label, blocks: s.run.blocks, roleAtJoin, takes: out, log: s.run.log }, null, 1))
    console.log(`[probe] saved ${file}`)
    await s.close()
  }
})
