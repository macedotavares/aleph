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
/** The seed's end (#1390: a lineage's time is its seed's start): the first computer's, and a peer's. */
const FIRST_SEEDED = /^\d\d:\d\d:\d\d\.\d{3} \[document\] seeded its document: \d+ buckets$/
const PEER_SEEDED = /^\d\d:\d\d:\d\d\.\d{3} \[peer\] \[document\] seeded its document: \d+ buckets$/

/** `get` every half second until it answers; `what` names the wait when it gives up at `ms`. */
async function waitFor<T>(what: string, get: () => T | null | Promise<T | null>, ms: number): Promise<T> {
  const deadline = Date.now() + ms
  for (;;) {
    const got = await get()
    if (got !== null) return got
    if (Date.now() > deadline) throw new Error(`gave up waiting for ${what} after ${String(Math.round(ms / 1000))} s`)
    await new Promise((r) => setTimeout(r, 500))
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
  return readdirSync(dir).map((version) => {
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
  const inside = holds.filter((h) => h.at - h.ms >= from && h.at - h.ms < to)
  return {
    longest: inside.reduce((n, h) => Math.max(n, h.ms), 0),
    over100: inside.filter((h) => h.ms > 100).length,
    over250: inside.filter((h) => h.ms > 250).length,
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
  const ids = (made?.receipt?.created ?? []).map((c) => c.blockId)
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
    const aSeeded = linesAt(s.run.log, 0, FIRST_SEEDED)[0]
    if (aSeeded === undefined) throw new Error("no line of the first computer's seed")
    const aHolds = await takeHolds(s.app)
    say('first', {
      openToIndexMs: aIndex.at - startedA,
      recorderFromMs: recordedA - aIndex.at,
      seedMs: aSeeded.at - aIndex.at,
      baseMs: base.made - aSeeded.at,
      seedHolds: holdsIn(aHolds, aIndex.at, aSeeded.at),
      baseHolds: holdsIn(aHolds, aSeeded.at, base.made + 1000),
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
    const cId = await waitFor("the new computer's device file", () => folder.others().find((d) => !beforeC.has(d)) ?? null, 60_000)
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
    const bId = await waitFor("the second computer's device file", () => folder.others().find((d) => !beforeB.has(d)) ?? null, 60_000)
    const bSeed = await waitFor(
      "the second computer's seed",
      () => {
        const d = folder.readDevice(bId)
        return d?.seed !== undefined && d.seededAt !== undefined ? { seed: d.seed, seededAt: d.seededAt } : null
      },
      WAIT_MS,
    )
    const seedRecord = await b.took('the seed apart')
    const bSeeded = await waitFor("the second computer's seed, ended", () => linesAt(s.run.log, bFrom, PEER_SEEDED)[0] ?? null, WAIT_MS)
    if (bSeed.seed === base.seed) throw new Error("the second computer took the first computer's lineage: it is not apart, and there is no rejoin to measure")
    const bIndex = linesAt(s.run.log, bFrom, PEER_INDEX)[0]
    if (bIndex === undefined) throw new Error("no line of the second computer's index")
    say('seedApart', {
      openToIndexMs: bIndex.at - startedB,
      recorderFromMs: recordedB - bIndex.at,
      seedMs: bSeeded.at - bIndex.at,
      seedHolds: holdsIn(await takeHolds(b.app), bIndex.at, bSeeded.at + 1000),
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
      .filter((l) => l.index < landed.index)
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
