// A rename's catch-up in a Library month renders only the pages its holders
// are in (E107, docs/plans/e107-catch-up-memory.md): the writer keeps the
// month as its text cut by heading, with each page rendered again since
// beside it, and the save that takes the month joins them once. These hold
// that path to what a render of the whole month gives: the steps' files at
// each landing and at the end, the pages a step renders, and the path's
// texts batch after batch against the whole render's.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { describe, expect, it, vi } from 'vitest'
import { HOME_BLOCK_ID, HeadingCut, ROOT_BLOCK_ID, formatOrgTimestamp } from '@aleph/org'
import { hostTimeZone, present } from '@aleph/shared'
import { holderLabels } from '../../../test-support/org-text.js'
import { openDatabase } from '../db/index.js'
import { updateBlock } from '../services/block-edits.js'
import { movePlacement } from '../services/placement-edits.js'
import type { Ctx } from '../services/context.js'
import { HeldFile, renderFiles, renderHeld, renderSteps } from './file-scope.js'
import { loadWorkspace } from './load.js'
import { OrgWriter, STEP_COSTS, type RenderedOrg, type StepCosts } from './org-writer.js'
import { renderFolder } from './sync.js'
import { TextParts, idsIn } from './text-parts.js'

/** The characters every render returned since the count was last read (`drawn`). */
const counted = { chars: 0 }
vi.mock('@aleph/org', async original => {
  const mod = await original<typeof import('@aleph/org')>()
  return {
    ...mod,
    serializeFiles: vi.fn((...args: Parameters<typeof mod.serializeFiles>) => {
      const out = mod.serializeFiles(...args)
      for (const text of out.values()) counted.chars += text?.length ?? 0
      return out
    }),
  }
})

const MARCH = 'library/2026-03.org'
const NODE = 'dd000000-0000-4000-a000-000000000001'
const FIELD = 'dd000000-0000-4000-a000-000000000002'
const HOME_ROW = 'dd000000-0000-4000-a000-000000000003'
const PAGES = 2000
const page = (n: number) => `dd000000-0000-4000-b000-${String(n).padStart(12, '0')}`
const row = (n: number, r: number) => `dd000000-0000-4000-c00${r}-${String(n).padStart(12, '0')}`
const zone = hostTimeZone()
const stamp = (ms: number) => formatOrgTimestamp(ms, zone)
const drawer = (id: string, created: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${created}\n${extra}:END:\n`
const at = stamp(new Date(2026, 0, 5, 9, 0).getTime())
const holds = `:stage: [[id:${NODE}][Draft]]\n`

/**
 * Root, Home with the node Draft and a row; March's Library month of 2,000
 * pages, each with three rows. Pages whose number is a multiple of 50 hold
 * Draft in their field, and so does row 1 of each page 25 past one: 40 page
 * holders and 40 row holders. The pages are made through March, a minute
 * apart; the rows on the 28th, so every page holder comes before every row
 * holder in the order the steps take them. With `twice`, row 1 of page 0
 * holds it too: page 0 is rendered by two steps.
 */
function source(twice = false): string {
  let text = `* Root\n${drawer(ROOT_BLOCK_ID, at)}** Home\n${drawer(HOME_BLOCK_ID, at)}`
  text += `*** Draft\n${drawer(NODE, stamp(new Date(2025, 11, 1, 9, 0).getTime()))}*** A row on Home\n${drawer(HOME_ROW, at)}`
  text += `** Library\n${drawer('00000000-0000-0000-0000-000000000002', at)}`
  for (let n = 0; n < PAGES; n++) {
    const made = stamp(new Date(2026, 2, 1 + Math.floor(n / 100), 8, 0).getTime() + (n % 100) * 60_000)
    const rowsMade = stamp(new Date(2026, 2, 28, 8, 0).getTime() + n * 60_000)
    text += `*** Page ${n}\n${drawer(page(n), made, n % 50 === 0 ? holds : '')}`
    for (let r = 0; r < 3; r++) {
      const held = r === 1 && (n % 50 === 25 || (twice && n === 0))
      text += `**** Row ${n}.${r}\n${drawer(row(n, r), rowsMade, held ? holds : '')}`
    }
  }
  return text + `** Properties\n${drawer('00000000-0000-0000-0000-000000000005', at)}*** stage\n${drawer(FIELD, at, ':TYPE: free\n')}`
}

const APRIL = 'library/2026-04.org'
const pageId = (n: number) => `ee000000-0000-4000-a000-${String(n).padStart(12, '0')}`
const rowId = (n: number, r: number) => `ee000000-0000-4000-c000-${String(n * 1000 + r).padStart(12, '0')}`

/**
 * A source of Library pages, each a heading with rows under it, some rows
 * holding Draft. `pages` gives each page's month, its row count and which
 * of its rows hold Draft; a holder row's making time is `heldAt(page, row)`,
 * which orders the steps' holders.
 */
function pagesSource(
  pages: ReadonlyArray<{ month: number; rows: number; holders: readonly number[] }>,
  heldAt: (page: number, row: number) => number,
): string {
  let text = `* Root\n${drawer(ROOT_BLOCK_ID, at)}** Home\n${drawer(HOME_BLOCK_ID, at)}`
  text += `*** Draft\n${drawer(NODE, stamp(new Date(2025, 11, 1, 9, 0).getTime()))}`
  text += `** Library\n${drawer('00000000-0000-0000-0000-000000000002', at)}`
  pages.forEach((p, n) => {
    text += `*** Page ${n}\n${drawer(pageId(n), stamp(new Date(2026, p.month - 1, 1, 8, 0).getTime() + n * 60_000))}`
    for (let r = 0; r < p.rows; r++) {
      const held = p.holders.includes(r)
      const made = held ? heldAt(n, r) : new Date(2026, p.month - 1, 2, 8, 0).getTime()
      text += `**** Row ${n}.${r}, a few words long\n${drawer(rowId(n, r), stamp(made), held ? holds : '')}`
    }
  })
  return text + `** Properties\n${drawer('00000000-0000-0000-0000-000000000005', at)}*** stage\n${drawer(FIELD, at, ':TYPE: free\n')}`
}

interface Run {
  db: Database
  ctx: Ctx
  folder: Map<string, string>
  writer: OrgWriter
  land: (out: RenderedOrg) => void
}

/**
 * `fn` on the source's workspace, its writer taking ten holders a step, as
 * `org-writer.test.ts`'s `sized` sets one up; `options` sets its costs, the
 * sizes it reads, a file it has no copy of otherwise, and the files it keeps.
 */
function workspace<T>(
  fn: (run: Run) => T,
  text = source(),
  options: { costs?: StepCosts; sizeOf?: (path: string) => number; noCopy?: string; held?: number } = {},
): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-step-pages-'))
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, text)
    const ctx: Ctx = { db, requestOrgSync: () => {} }
    const folder = new Map<string, string>(renderFolder(db).files)
    const writer = new OrgWriter(db, null, path => (path === options.noCopy ? null : (folder.get(path) ?? null)), options.held, {
      costs: options.costs ?? { ...STEP_COSTS, maxHolders: 10, firstHolders: 10 },
      sizeOf: options.sizeOf ?? (path => folder.get(path)?.length ?? 0),
    })
    writer.install()
    const land = (out: RenderedOrg) => {
      for (const [path, text] of out.files) {
        if (text === null) folder.delete(path)
        else folder.set(path, String(text))
      }
      writer.landed(out.labels)
    }
    try {
      return fn({ db, ctx, folder, writer, land })
    } finally {
      writer.uninstall()
    }
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

/** Every file of the folder against a full render. */
function sameAsFull(label: string, db: Database, folder: ReadonlyMap<string, string>): void {
  const full = renderFolder(db).files
  expect([...folder.keys()].sort(), `${label}: the files`).toEqual([...full.keys()].sort())
  for (const [path, text] of full) {
    const saved = present(folder.get(path))
    if (saved === text) continue
    const a = saved.split('\n')
    const b = text.split('\n')
    const i = a.findIndex((line, k) => line !== b[k])
    expect.fail(`${label}: ${path} differs from a full render at line ${i + 1}\n  saved: ${String(a[i])}\n  full:  ${String(b[i])}`)
  }
}

const behind = (db: Database) => db.prepare('SELECT COUNT(*) FROM labels_behind').pluck().get() as number

/** Draft renamed and its own save landed: its holders' catch-up is due. */
function rename(run: Run, name = 'Draft, reviewed'): void {
  updateBlock(run.ctx, NODE, name, null)
  run.land(run.writer.render())
  expect(behind(run.db)).toBe(1)
}

/** The labels March's holders write for Draft, counted by label. */
function labels(text: string): Record<string, number> {
  const out: Record<string, number> = {}
  for (const label of holderLabels(text, 'stage', NODE)) out[label] = (out[label] ?? 0) + 1
  return out
}

/** The steps to the end, a landing after every third that rendered; `between` runs before each step. */
function catchUp(run: Run, between: (n: number) => void = () => {}): { rendered: number; holders: number[] } {
  const { writer, land } = run
  let rendered = 0
  const holders: number[] = []
  for (let n = 0; ; n++) {
    expect(n, "the catch-up doesn't end").toBeLessThanOrEqual(200)
    between(n)
    const kind = writer.stepLabels()
    if (kind === null) break
    // A large month's steps done: it lands before another starts, as the session lands it.
    if (kind === 'landing') land(writer.render())
    if (kind !== 'rendered') continue
    holders.push(writer.stepRead.rows)
    if (++rendered % 3 === 0) land(writer.render())
  }
  if (writer.ahead()) land(writer.render())
  return { rendered, holders }
}

/** A seeded random number in [0, 1). */
function seeded(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe("a rename's catch-up in a Library month renders its holders' pages (E107)", () => {
  it('a step in a Library month renders only the pages its holders are in', () => {
    workspace(run => {
      rename(run)
      const month = present(run.folder.get(MARCH))
      counted.chars = 0
      expect(run.writer.stepLabels()).toBe('rendered')
      expect(counted.chars).toBeGreaterThan(0)
      expect(counted.chars).toBeLessThan(month.length / 20)
      expect(run.writer.stepRead.chars).toBe(counted.chars)
    })
  }, 60_000)

  it('steps to the end, landed every third step, give what a full render gives', () => {
    workspace(run => {
      const { db, folder, writer, land } = run
      rename(run)
      expect(labels(present(folder.get(MARCH)))).toEqual({ Draft: 80 })
      let done = 0
      let rendered = 0
      for (let n = 0; ; n++) {
        expect(n, "the catch-up doesn't end").toBeLessThanOrEqual(200)
        const kind = writer.stepLabels()
        if (kind === null) break
        if (kind === 'landing') land(writer.render())
        if (kind !== 'rendered') continue
        done += writer.stepRead.rows
        if (++rendered % 3 !== 0) continue
        land(writer.render())
        // The holders the steps rendered carry the new name, the rest the old.
        expect(labels(present(folder.get(MARCH))), `after step ${rendered}`).toEqual(done === 80 ? { 'Draft, reviewed': 80 } : { 'Draft, reviewed': done, Draft: 80 - done })
      }
      if (writer.ahead()) land(writer.render())
      expect(done).toBe(80)
      expect(behind(db)).toBe(0)
      sameAsFull('caught up', db, folder)
      expect(writer.stepsBy.whole).toBe(0)
      expect(writer.stepsBy.pages).toBeGreaterThan(0)
    })
  }, 60_000)

  it('a row typed in another page of March between steps: its save takes the pages ahead', () => {
    workspace(run => {
      const { db, ctx, folder, writer, land } = run
      rename(run)
      catchUp(run, n => {
        if (n !== 2 && n !== 5) return
        updateBlock(ctx, row(1234 + n, 2), `Row ${1234 + n}.2, typed between steps`, null)
        land(writer.render())
        expect(folder.get(MARCH)).toContain(`Row ${1234 + n}.2, typed between steps`)
      })
      expect(behind(db)).toBe(0)
      sameAsFull('caught up', db, folder)
      expect(writer.stepsBy.pages).toBeGreaterThan(0)
    })
  }, 60_000)

  it('a page rendered by two steps', () => {
    workspace(
      run => {
        const { db, folder, writer } = run
        rename(run)
        const { holders } = catchUp(run)
        expect(holders.reduce((n, h) => n + h, 0)).toBe(81)
        expect(labels(present(folder.get(MARCH)))).toEqual({ 'Draft, reviewed': 81 })
        expect(behind(db)).toBe(0)
        sameAsFull('caught up', db, folder)
        expect(writer.stepsBy.whole).toBe(0)
      },
      source(true),
    )
  }, 60_000)

  it('after the landing, a row moved in a page of March is saved by heading', () => {
    workspace(run => {
      const { db, ctx, folder, writer, land } = run
      rename(run)
      // The landing every third step, and the steps' last: the month folded, its cut spliced.
      catchUp(run)
      expect(behind(db)).toBe(0)
      // Row 777.2 under row 777.1, as a Tab moves it.
      const placement = db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(row(777, 2), page(777)) as string
      movePlacement(ctx, placement, row(777, 1), 'a0')
      const saved = writer.render()
      land(saved)
      expect([...saved.files.keys()]).toEqual([MARCH])
      expect(saved.rows).toBeLessThan(20)
      sameAsFull('the row moved', db, folder)
    })
  }, 60_000)

  it("the pages a step renders give the text the whole render gives, batch after batch", () => {
    for (let seed = 1; seed <= 5; seed++) {
      workspace(run => {
        const { db, ctx, folder } = run
        const random = seeded(seed)
        const base = present(folder.get(MARCH))
        const pagesFile = new HeldFile(db, MARCH, base)
        const wholeFile = new HeldFile(db, MARCH, base)
        expect(pagesFile.byPages).toBe(true)
        updateBlock(ctx, NODE, 'Draft, reviewed', null)
        const holders = [
          ...Array.from({ length: 40 }, (_, k) => page(k * 50)),
          ...Array.from({ length: 40 }, (_, k) => row(k * 50 + 25, 1)),
        ]
        const others = [HOME_ROW, HOME_BLOCK_ID]
        let edits = 0
        let byPages = 0
        for (let batch = 1; batch <= 40; batch++) {
          const ids = new Set<string>()
          const size = 1 + Math.floor(random() * 30)
          while (ids.size < size) {
            const pick = random()
            if (pick < 0.5) ids.add(present(holders[Math.floor(random() * holders.length)]))
            else if (pick < 0.85) {
              // A row changed since the last batch.
              const id = row(Math.floor(random() * PAGES), Math.floor(random() * 3))
              updateBlock(ctx, id, `A row edited, ${++edits}`, null)
              ids.add(id)
            } else ids.add(present(others[Math.floor(random() * others.length)]))
          }
          // Now and then Draft, a page of December's month: named, March renders whole.
          if (batch % 8 === 0) ids.add(NODE)
          const changes = () => ({ blocks: new Set(ids), unreached: new Set<string>(), library: false, definitions: false })
          pagesFile.heard(changes())
          wholeFile.heard(changes())
          const step = renderSteps([pagesFile])
          expect(step, `seed ${seed}, batch ${batch}`).not.toBeNull()
          byPages += present(step).byPages
          expect(renderHeld([wholeFile]), `seed ${seed}, batch ${batch}`).not.toBeNull()
          expect(pagesFile.length, `seed ${seed}, batch ${batch}: the length`).toBe(present(wholeFile.text).length)
          expect(batch % 3 !== 0 || pagesFile.text === wholeFile.text, `seed ${seed}, batch ${batch}: the text`).toBe(true)
        }
        expect(byPages, `seed ${seed}: the batches rendered by pages`).toBeGreaterThan(20)
      })
    }
  }, 120_000)

  // A page's render takes a subtree from the cut the walk found it in: the
  // month's text, or another page rendered since. A row moved to another
  // page of the month, the rows under it unchanged, stands in the page it
  // left. Through the writer this can't reach a step: the move's save
  // renders the month, and it names the moved rows as unreached, which
  // renders a month whole. The rule holds all the same.
  it("a row moved to another page of the month, heard without a render, takes its rows from the page it left", () => {
    workspace(run => {
      const { db, ctx, folder } = run
      const pagesFile = new HeldFile(db, MARCH, present(folder.get(MARCH)))
      const wholeFile = new HeldFile(db, MARCH, present(folder.get(MARCH)))
      const placement = db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck()
      const hear = (...ids: string[]) => {
        for (const file of [pagesFile, wholeFile]) file.heard({ blocks: new Set(ids), unreached: new Set(), library: false, definitions: false })
      }
      // Row 10.2 under row 10.1: page 10 rendered again, and kept beside the month's text.
      movePlacement(ctx, placement.get(row(10, 2), page(10)) as string, row(10, 1), 'a0')
      hear(row(10, 2), row(10, 1), page(10))
      expect(renderSteps([pagesFile])).toMatchObject({ byPages: 1, whole: 0 })
      expect(renderHeld([wholeFile])).not.toBeNull()
      // Row 10.1, with row 10.2 under it, onto page 20, which the month's text holds.
      movePlacement(ctx, placement.get(row(10, 1), page(10)) as string, page(20), 'a0')
      hear(row(10, 1), page(10), page(20))
      expect(renderSteps([pagesFile])).toMatchObject({ byPages: 1, whole: 0 })
      expect(renderHeld([wholeFile])).not.toBeNull()
      const want = present(present(renderFiles(db, [MARCH])).get(MARCH))
      expect(wholeFile.text === want, 'the whole render').toBe(true)
      expect(pagesFile.length).toBe(want.length)
      const got = present(pagesFile.text)
      const differs = (): string => {
        const a = got.split('\n')
        const b = want.split('\n')
        const i = a.findIndex((line, k) => line !== b[k])
        return `the pages' text differs from the whole render at line ${i + 1}\n  pages: ${a.slice(i - 2, i + 3).join(' / ')}\n  whole: ${b.slice(i - 2, i + 3).join(' / ')}`
      }
      expect(got === want ? '' : differs()).toBe('')
    })
  }, 60_000)

  // A Library month with no copy to start from renders whole: its step costs
  // its render per MB, as any file's (STEP_COSTS). At 25 MB, with no other
  // bound, a step takes 36 holders: 1 ms fixed, 5 for the file, 30 for its
  // render, and 0.11 a holder up to 40.
  it('a Library month with no copy to start from costs its render per MB', () => {
    workspace(
      run => {
        const { writer } = run
        rename(run)
        expect(writer.stepLabels()).toBe('rendered')
        expect(writer.stepRead.rows).toBe(36)
        expect(writer.stepsBy).toEqual({ pages: 0, whole: 1 })
      },
      source(),
      { costs: { ...STEP_COSTS, firstHolders: 250 }, sizeOf: path => (path === MARCH ? 25 * 1_048_576 : 0), noCopy: MARCH },
    )
  }, 60_000)

  // E107's second round: a catch-up holds one large month at a time. Two
  // months of 300 pages, every tenth page's row 1 holding Draft, the rows
  // made in turn, a March one then an April one: in order of making the
  // steps would go back and forth.
  it('steps go month by month: the first month lands, and is let go, before a step reads the second', () => {
    const pages = [
      ...Array.from({ length: 300 }, (_, n) => ({ month: 3, rows: 2, holders: n % 10 === 0 ? [1] : [] })),
      ...Array.from({ length: 300 }, (_, n) => ({ month: 4, rows: 2, holders: n % 10 === 0 ? [1] : [] })),
    ]
    const heldAt = (n: number) => new Date(2026, 4, 1, 8, 0).getTime() + ((n % 300) * 2 + (n >= 300 ? 1 : 0)) * 60_000
    workspace(
      run => {
        const { db, folder, writer, land } = run
        rename(run)
        const kinds: Array<{ kind: string; path: string | null; holding: string[]; ahead: number }> = []
        for (let n = 0; ; n++) {
          expect(n, "the catch-up doesn't end").toBeLessThanOrEqual(200)
          const kind = writer.stepLabels()
          if (kind === null) break
          if (kind === 'landing') {
            land(writer.render())
            continue
          }
          kinds.push({ kind, path: writer.stepRead.path, holding: writer.holding.filter(p => p === MARCH || p === APRIL), ahead: writer.aheadOf.files })
          if (kind === 'rendered' && writer.landOwed()) land(writer.render())
        }
        if (writer.ahead()) land(writer.render())
        // Never both months held at once.
        for (const k of kinds) expect(k.holding.length, JSON.stringify(k)).toBeLessThan(2)
        // April is read with nothing ahead: March landed and was let go.
        const aprilRead = kinds.findIndex(k => k.kind === 'read' && k.path === APRIL)
        expect(aprilRead).toBeGreaterThan(0)
        expect(kinds[aprilRead]).toMatchObject({ ahead: 0, holding: [] })
        expect(kinds.filter(k => k.kind === 'read').map(k => k.path)).toEqual([MARCH, APRIL])
        expect(behind(db)).toBe(0)
        sameAsFull('caught up', db, folder)
      },
      pagesSource(pages, heldAt),
      { costs: { ...STEP_COSTS, firstHolders: 250 }, sizeOf: path => (path === MARCH || path === APRIL ? 30 * 1_048_576 : 0) },
    )
  }, 60_000)

  // One page of 400 rows, 40 of them holding Draft, and 200 small pages
  // with one holder each, the rows made in turn: the 312,248-character page
  // of the grown folders in miniature.
  it("one page's holders share a step, and a step renders no more than its bound but one page", () => {
    const pages = [{ month: 3, rows: 400, holders: Array.from({ length: 40 }, (_, k) => k * 10) }, ...Array.from({ length: 200 }, () => ({ month: 3, rows: 2, holders: [1] }))]
    const heldAt = (n: number, r: number) => new Date(2026, 4, 1, 8, 0).getTime() + (n === 0 ? (r / 10) * 5 : n) * 60_000
    const bound = 20_000
    workspace(
      run => {
        const { db, folder, writer, land } = run
        rename(run)
        const big = (() => {
          const text = present(folder.get(MARCH))
          const start = text.indexOf('* Page 0\n')
          return text.indexOf('\n* Page 1\n') + 1 - start
        })()
        expect(big).toBeGreaterThan(bound)
        const drawn: number[] = []
        for (let n = 0; ; n++) {
          expect(n, "the catch-up doesn't end").toBeLessThanOrEqual(400)
          const kind = writer.stepLabels()
          if (kind === null) break
          if (kind === 'rendered') drawn.push(writer.stepRead.chars)
          if (writer.landOwed()) land(writer.render())
        }
        if (writer.ahead()) land(writer.render())
        // The large page in one step, alone; every other step under the
        // bound, counted from the pages before the render: the new name adds
        // ten characters a holder, 50 holders a step at most.
        expect(drawn.filter(chars => chars >= big)).toHaveLength(1)
        for (const chars of drawn.filter(chars => chars < big)) expect(chars).toBeLessThanOrEqual(bound + 50 * ', reviewed'.length)
        expect(behind(db)).toBe(0)
        sameAsFull('caught up', db, folder)
      },
      pagesSource(pages, heldAt),
      { costs: { ...STEP_COSTS, firstHolders: 250, maxHolders: 50, stepChars: bound }, sizeOf: path => (path === MARCH ? 30 * 1_048_576 : 0) },
    )
  }, 60_000)

  it("the pages kept ahead land once they pass their bound, before the month's end", () => {
    const pages = Array.from({ length: 300 }, () => ({ month: 3, rows: 2, holders: [1] }))
    const heldAt = (n: number) => new Date(2026, 4, 1, 8, 0).getTime() + n * 60_000
    workspace(
      run => {
        const { db, folder, writer, land } = run
        rename(run)
        // The landings owed while the month still had holders to render: by size.
        let bySize = 0
        for (let n = 0; ; n++) {
          expect(n, "the catch-up doesn't end").toBeLessThanOrEqual(400)
          const kind = writer.stepLabels()
          if (kind === null) break
          if (kind === 'rendered' && writer.landOwed()) {
            if (writer.labelsBehind() && behind(db) > 0 && run.writer.stepRead.rows > 0) bySize++
            land(writer.render())
          }
        }
        if (writer.ahead()) land(writer.render())
        // Landed by size several times before the month's end landed it.
        expect(bySize).toBeGreaterThan(2)
        expect(behind(db)).toBe(0)
        sameAsFull('caught up', db, folder)
      },
      pagesSource(pages, heldAt),
      { costs: { ...STEP_COSTS, firstHolders: 250, maxHolders: 20, stepChars: 4_000, landChars: 10_000 }, sizeOf: path => (path === MARCH ? 30 * 1_048_576 : 0) },
    )
  }, 60_000)

  it('a month that heard its list of pages change renders whole', () => {
    workspace(run => {
      const { db, ctx, folder } = run
      const file = new HeldFile(db, MARCH, present(folder.get(MARCH)))
      updateBlock(ctx, row(75, 1), 'Row 75.1, edited', null)
      file.heard({ blocks: new Set([row(75, 1)]), unreached: new Set(), library: true, definitions: false })
      expect(renderSteps([file])).toMatchObject({ whole: 1, byPages: 0 })
      expect(file.text).toBe(present(renderFiles(db, [MARCH])).get(MARCH))
    })
  }, 60_000)
})

/** March a large month, every other file small. */
const marchLarge = (path: string) => (path === MARCH ? 30 * 1_048_576 : 0)
/** 300 pages of March, two rows each, row 1 holding Draft, the holders made in turn. */
const marchPages = Array.from({ length: 300 }, () => ({ month: 3, rows: 2, holders: [1] }))
const heldInTurn = (n: number) => new Date(2026, 4, 1, 8, 0).getTime() + n * 60_000

/**
 * The steps to the end as the session takes them, `waited` ms after the
 * first that rendered: a `'landing'` step lands, and a rendered one when
 * `landDue` says so. The landings that wrote March.
 */
function landEachDue(run: Run, waited: number): number {
  const { writer } = run
  let writes = 0
  const land = (out: RenderedOrg) => {
    if (out.files.has(MARCH)) writes++
    run.land(out)
  }
  for (let n = 0; n <= 2000; n++) {
    const kind = writer.stepLabels()
    if (kind === null) {
      if (writer.ahead()) land(writer.render())
      return writes
    }
    if (kind === 'landing' || (kind === 'rendered' && writer.landDue(waited))) land(writer.render())
  }
  throw new Error("the catch-up doesn't end")
}

/** Steps until `count` of them rendered, landing nothing. */
function stepUntilRendered(run: Run, count = 3): void {
  let rendered = 0
  for (let n = 0; rendered < count; n++) {
    if (n > 100) throw new Error('too few steps rendered')
    const kind = run.writer.stepLabels()
    if (kind === null) throw new Error('the catch-up ended')
    if (kind === 'rendered') rendered++
  }
}

describe("a large month lands at the end of its steps, or past its bound (E107, the user's answer of 2026-12-02)", () => {
  it('a large month lands once, at the end of its steps, though a second passed at every step', () => {
    workspace(
      run => {
        rename(run)
        expect(landEachDue(run, 10_000)).toBe(1)
        expect(behind(run.db)).toBe(0)
        sameAsFull('caught up', run.db, run.folder)
      },
      pagesSource(marchPages, heldInTurn),
      { costs: { ...STEP_COSTS, firstHolders: 250, maxHolders: 20, stepChars: 4_000 }, sizeOf: marchLarge },
    )
  }, 60_000)

  it('past its bound, a large month lands each time its pages ahead pass it, and only then', () => {
    workspace(
      run => {
        const { db, folder, writer, land } = run
        rename(run)
        // At each step that rendered: what the second and none give, and what is owed.
        const asked: Array<{ late: boolean; now: boolean; owed: boolean }> = []
        let bySize = 0
        for (let n = 0; ; n++) {
          if (n > 2000) throw new Error("the catch-up doesn't end")
          const kind = writer.stepLabels()
          if (kind === null) break
          if (kind === 'landing') land(writer.render())
          if (kind !== 'rendered' || writer.aheadOf.files === 0) continue
          const owed = writer.landOwed()
          asked.push({ late: writer.landDue(10_000), now: writer.landDue(0), owed })
          if (!owed) continue
          // The landings owed while the month still had holders to render: by size.
          if (behind(db) > 0 && writer.stepRead.rows > 0) bySize++
          land(writer.render())
        }
        if (writer.ahead()) land(writer.render())
        expect(asked.length).toBeGreaterThan(10)
        expect(asked.map(a => [a.late, a.now])).toEqual(asked.map(a => [a.owed, a.owed]))
        expect(bySize).toBeGreaterThan(2)
        expect(behind(db)).toBe(0)
        sameAsFull('caught up', db, folder)
      },
      pagesSource(marchPages, heldInTurn),
      { costs: { ...STEP_COSTS, firstHolders: 250, maxHolders: 20, stepChars: 4_000, landChars: 10_000 }, sizeOf: marchLarge },
    )
  }, 60_000)

  it("the small files the steps rendered land before a large month's first step", () => {
    const pages = [...Array.from({ length: 30 }, () => ({ month: 4, rows: 2, holders: [1] })), ...marchPages]
    workspace(
      run => {
        const { db, folder, writer, land } = run
        rename(run)
        const kinds: Array<{ kind: string; path: string | null; ahead: number }> = []
        for (let n = 0; ; n++) {
          if (n > 2000) throw new Error("the catch-up doesn't end")
          const kind = writer.stepLabels()
          if (kind === null) break
          kinds.push({ kind, path: writer.stepRead.path, ahead: writer.aheadOf.files })
          // The second not yet passed: the small files are never landed by time.
          if (kind === 'landing' || (kind === 'rendered' && writer.landDue(0))) land(writer.render())
        }
        if (writer.ahead()) land(writer.render())
        const read = kinds.findIndex(k => k.kind === 'read' && k.path === MARCH)
        expect(read).toBeGreaterThan(0)
        expect(kinds[read - 1]?.kind).toBe('landing')
        expect(kinds[read]?.ahead).toBe(0)
        sameAsFull('caught up', db, folder)
        expect(behind(db)).toBe(0)
      },
      pagesSource(pages, heldInTurn),
      { costs: { ...STEP_COSTS, firstHolders: 250 }, sizeOf: marchLarge },
    )
  }, 60_000)

  it('a save nothing waits for leaves the large month ahead, and its steps land it at their end', () => {
    workspace(
      run => {
        const { db, ctx, folder, writer, land } = run
        rename(run)
        stepUntilRendered(run)
        updateBlock(ctx, HOME_ROW, 'A row on Home, typed', null)
        const out = writer.render(undefined, true)
        land(out)
        expect(out.files.has('home.org')).toBe(true)
        expect(out.files.has(MARCH)).toBe(false)
        expect(writer.aheadOf.files).toBe(1)
        expect(labels(folder.get(MARCH) ?? '')).toEqual({ Draft: 80 })
        expect(out.labels).toHaveLength(0)
        expect(landEachDue(run, 10_000)).toBe(1)
        expect(behind(db)).toBe(0)
        sameAsFull('caught up', db, folder)
      },
      source(),
      { sizeOf: marchLarge },
    )
  }, 60_000)

  it('a write in the large month between its steps: the save that would keep it writes it, with its pages', () => {
    workspace(
      run => {
        const { db, ctx, folder, writer, land } = run
        rename(run)
        stepUntilRendered(run)
        updateBlock(ctx, row(1234, 2), 'Row 1234.2, typed between steps', null)
        land(writer.render(undefined, true))
        expect(folder.get(MARCH)).toContain('Row 1234.2, typed between steps')
        expect(labels(folder.get(MARCH) ?? '')['Draft, reviewed']).toBeGreaterThan(0)
        expect(writer.aheadOf.files).toBe(0)
        catchUp(run)
        expect(behind(db)).toBe(0)
        sameAsFull('caught up', db, folder)
      },
      source(),
      { sizeOf: marchLarge },
    )
  }, 60_000)

  it('a seeded walk of steps, writes in and out of the month, and saves that keep it or take it, ends as a full render', () => {
    for (let seed = 1; seed <= 5; seed++) {
      workspace(
        run => {
          const { db, ctx, folder, writer, land } = run
          const rng = seeded(seed)
          rename(run)
          /** What a save left out that it should have written. */
          const missed: string[] = []
          let ended = false
          for (let action = 0; action < 60; action++) {
            const r = rng()
            const at = `seed ${String(seed)}, action ${String(action)}`
            if (r < 0.6) {
              if (ended) continue
              const kind = writer.stepLabels()
              if (kind === null) ended = true
              else if (kind === 'landing' || (kind === 'rendered' && writer.landDue(10_000))) land(writer.render())
            } else if (r < 0.7) {
              const k = Math.floor(rng() * 2000)
              const text = `Row ${String(k)}.2, typed at ${at}`
              updateBlock(ctx, row(k, 2), text, null)
              land(writer.render(undefined, true))
              if (!(folder.get(MARCH) ?? '').includes(text)) missed.push(`${at}: March lacks the row typed in it`)
            } else if (r < 0.85) {
              updateBlock(ctx, HOME_ROW, `A row on Home, typed at ${at}`, null)
              land(writer.render(undefined, true))
              for (const [path, text] of renderFolder(db).files) if (path !== MARCH && folder.get(path) !== text) missed.push(`${at}: ${path} differs from a full render`)
            } else land(writer.render())
          }
          landEachDue(run, 10_000)
          expect(missed).toEqual([])
          expect(behind(db)).toBe(0)
          sameAsFull(`seed ${String(seed)}`, db, folder)
        },
        source(),
        { sizeOf: marchLarge },
      )
    }
  }, 240_000)

  // The bug of part 2e (2026-11-21), in the shape E107 left it: a large file
  // outside the Library is no large month, so it is read and cut among the
  // small files, with the files the steps rendered still ahead. The writer
  // keeps one file besides them: the cut file stays for the step that
  // renders it, and is read once.
  it('a large file outside the Library, read and cut while files are ahead, is rendered by the next step', () => {
    const homeRow = (k: number) => `dd000000-0000-4000-d000-${String(k).padStart(12, '0')}`
    const made = (month: number, day: number, minute: number) => stamp(new Date(2026, month - 1, day, 8, minute).getTime())
    // Draft a page of December's month, so the rename's save renders no Home.
    let text = `* Root\n${drawer(ROOT_BLOCK_ID, at)}** Home\n${drawer(HOME_BLOCK_ID, at)}`
    for (let k = 0; k < 6; k++) text += `*** A row on Home, ${String(k)}\n${drawer(homeRow(k), made(6, 1, k), holds)}`
    text += `** Library\n${drawer('00000000-0000-0000-0000-000000000002', at)}*** Draft\n${drawer(NODE, stamp(new Date(2025, 11, 1, 9, 0).getTime()))}`
    for (let m = 1; m <= 4; m++) {
      text += `*** Page of month ${String(m)}\n${drawer(pageId(m), made(m, 1, 0))}`
      for (let r = 0; r < 3; r++) text += `**** Row ${String(m)}.${String(r)}\n${drawer(rowId(m, r), made(m, 2, r), holds)}`
    }
    text += `** Properties\n${drawer('00000000-0000-0000-0000-000000000005', at)}*** stage\n${drawer(FIELD, at, ':TYPE: free\n')}`
    workspace(
      run => {
        const { db, folder, writer, land } = run
        rename(run)
        const kinds: Array<{ kind: string | null; path: string | null; ahead: number }> = []
        for (let n = 0; n < 30 && kinds[kinds.length - 1]?.kind !== null; n++) {
          const kind = writer.stepLabels()
          kinds.push({ kind, path: writer.stepRead.path, ahead: writer.aheadOf.files })
        }
        // The four months rendered and kept ahead; Home read and cut with them ahead, once, then rendered.
        expect(kinds.map(k => k.kind)).toEqual(['rendered', 'rendered', 'rendered', 'rendered', 'read', 'primed', 'rendered', 'rendered', null])
        expect(kinds[4]).toEqual({ kind: 'read', path: 'home.org', ahead: 4 })
        expect(writer.aheadOf.files).toBe(5)
        land(writer.render())
        expect(labels(folder.get('home.org') ?? '')).toEqual({ 'Draft, reviewed': 6 })
        expect(behind(db)).toBe(0)
        sameAsFull('caught up', db, folder)
      },
      text,
      { costs: { ...STEP_COSTS, maxHolders: 3, firstHolders: 3, maxFiles: 1 }, sizeOf: path => (path === 'home.org' ? 30 * 1_048_576 : 0), held: 1 },
    )
  }, 60_000)
})

// macedotavares/aleph-backlog#1304: at a million blocks a landing joined the
// month's text and its pages into one new string of 164 M characters, and
// sent it whole to the save thread, whose copy ran the heap cage out. A
// landing now takes the month as its parts (`HeldFile.taken`): no step and
// no landing joins it (`HeadingCut.spliced` is the join's cut), and the file
// written from the parts is the full render's.
describe('a large month lands from its parts, never joined (E107, #1304)', () => {
  it('each landing gives the month as its parts, carrying what the joined text carries, and the folder ends as a full render', () => {
    const spliced = vi.spyOn(HeadingCut, 'spliced')
    try {
      workspace(
        run => {
          const { db, folder, writer, land } = run
          rename(run)
          spliced.mockClear()
          // Each landing of March: whether it came as parts, and the ids its text holds that the files don't carry.
          const taken: Array<{ parts: boolean; uncarried: string[]; stray: boolean }> = []
          const take = (out: RenderedOrg) => {
            const march = out.files.get(MARCH)
            const joined = march === undefined || march === null ? null : String(march)
            if (joined !== null) {
              const uncarried = [...idsIn(joined)].filter(id => !out.carries.has(id))
              taken.push({ parts: march instanceof TextParts, uncarried, stray: out.carries.has(row(0, 0)) })
            }
            land(out)
          }
          for (let n = 0; ; n++) {
            if (n > 2000) throw new Error("the catch-up doesn't end")
            const kind = writer.stepLabels()
            if (kind === null) break
            if (kind === 'landing' || (kind === 'rendered' && writer.landDue(0))) take(writer.render())
          }
          if (writer.ahead()) take(writer.render())
          // Landed past its bound at least twice, then at its end; each time as its parts, carrying what its text holds and nothing else.
          expect(taken.length).toBeGreaterThan(2)
          expect(taken).toEqual(taken.map(() => ({ parts: true, uncarried: [], stray: false })))
          expect(spliced, 'a step or a landing joined the month').not.toHaveBeenCalled()
          expect(behind(db)).toBe(0)
          sameAsFull('caught up', db, folder)
        },
        pagesSource(marchPages, heldInTurn),
        { costs: { ...STEP_COSTS, firstHolders: 250, maxHolders: 20, stepChars: 4_000, landChars: 10_000 }, sizeOf: marchLarge },
      )
    } finally {
      spliced.mockRestore()
    }
  }, 60_000)

  it("after a landing from parts, a row typed in the month is saved whole from the month's text and pages", () => {
    workspace(
      run => {
        const { db, ctx, folder, writer, land } = run
        rename(run)
        stepUntilRendered(run, 3)
        const out = writer.render()
        expect(out.files.get(MARCH)).toBeInstanceOf(TextParts)
        land(out)
        // The month held with its pages, none ahead: a write in it renders it whole, joined once.
        updateBlock(ctx, rowId(7, 0), 'Row 7.0, typed after the landing', null)
        const typed = writer.render()
        expect(typeof typed.files.get(MARCH)).toBe('string')
        land(typed)
        expect(folder.get(MARCH)).toContain('Row 7.0, typed after the landing')
        landEachDue(run, 10_000)
        expect(behind(db)).toBe(0)
        sameAsFull('caught up', db, folder)
      },
      pagesSource(marchPages, heldInTurn),
      { costs: { ...STEP_COSTS, firstHolders: 250, maxHolders: 20, stepChars: 4_000 }, sizeOf: marchLarge },
    )
  }, 60_000)
})
