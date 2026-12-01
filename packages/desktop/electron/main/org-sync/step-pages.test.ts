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
import { HOME_BLOCK_ID, ROOT_BLOCK_ID, formatOrgTimestamp } from '@aleph/org'
import { hostTimeZone } from '@aleph/shared'
import { holderLabels } from '../../../test-support/org-text.js'
import { openDatabase } from '../db/index.js'
import { updateBlock } from '../services/blocks.js'
import { movePlacement } from '../services/placements.js'
import type { Ctx } from '../services/context.js'
import { HeldFile, renderFiles, renderHeld, renderSteps } from './file-scope.js'
import { loadWorkspace } from './load.js'
import { OrgWriter, STEP_COSTS, type RenderedOrg, type StepCosts } from './org-writer.js'
import { renderFolder } from './sync.js'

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
 * sizes it reads and a file it has no copy of otherwise.
 */
function workspace<T>(
  fn: (run: Run) => T,
  text = source(),
  options: { costs?: StepCosts; sizeOf?: (path: string) => number; noCopy?: string } = {},
): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-step-pages-'))
  const db = openDatabase(dir)
  try {
    loadWorkspace(db, text)
    const ctx: Ctx = { db, requestOrgSync: () => {} }
    const folder = new Map<string, string>(renderFolder(db).files)
    const writer = new OrgWriter(db, null, path => (path === options.noCopy ? null : (folder.get(path) ?? null)), undefined, {
      costs: options.costs ?? { ...STEP_COSTS, maxHolders: 10, firstHolders: 10 },
      sizeOf: options.sizeOf ?? (path => folder.get(path)?.length ?? 0),
    })
    writer.install()
    const land = (out: RenderedOrg) => {
      for (const [path, text] of out.files) {
        if (text === null) folder.delete(path)
        else folder.set(path, text)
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
    const saved = folder.get(path)!
    if (saved === text) continue
    const a = saved.split('\n')
    const b = text.split('\n')
    const i = a.findIndex((line, k) => line !== b[k])
    expect.fail(`${label}: ${path} differs from a full render at line ${i + 1}\n  saved: ${a[i]}\n  full:  ${b[i]}`)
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
    if (n > 200) expect.fail("the catch-up doesn't end")
    between(n)
    const kind = writer.stepLabels()
    if (kind === null) break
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
      const month = run.folder.get(MARCH)!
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
      expect(labels(folder.get(MARCH)!)).toEqual({ Draft: 80 })
      let done = 0
      let rendered = 0
      for (let n = 0; ; n++) {
        if (n > 200) expect.fail("the catch-up doesn't end")
        const kind = writer.stepLabels()
        if (kind === null) break
        if (kind !== 'rendered') continue
        done += writer.stepRead.rows
        if (++rendered % 3 !== 0) continue
        land(writer.render())
        // The holders the steps rendered carry the new name, the rest the old.
        expect(labels(folder.get(MARCH)!), `after step ${rendered}`).toEqual(done === 80 ? { 'Draft, reviewed': 80 } : { 'Draft, reviewed': done, Draft: 80 - done })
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
        expect(labels(folder.get(MARCH)!)).toEqual({ 'Draft, reviewed': 81 })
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
        const base = folder.get(MARCH)!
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
            if (pick < 0.5) ids.add(holders[Math.floor(random() * holders.length)]!)
            else if (pick < 0.85) {
              // A row changed since the last batch.
              const id = row(Math.floor(random() * PAGES), Math.floor(random() * 3))
              updateBlock(ctx, id, `A row edited, ${++edits}`, null)
              ids.add(id)
            } else ids.add(others[Math.floor(random() * others.length)]!)
          }
          // Now and then Draft, a page of December's month: named, March renders whole.
          if (batch % 8 === 0) ids.add(NODE)
          const changes = () => ({ blocks: new Set(ids), unreached: new Set<string>(), library: false, definitions: false })
          pagesFile.heard(changes())
          wholeFile.heard(changes())
          const step = renderSteps([pagesFile])
          expect(step, `seed ${seed}, batch ${batch}`).not.toBeNull()
          byPages += step!.byPages
          expect(renderHeld([wholeFile]), `seed ${seed}, batch ${batch}`).not.toBeNull()
          expect(pagesFile.length, `seed ${seed}, batch ${batch}: the length`).toBe(wholeFile.text!.length)
          if (batch % 3 === 0) expect(pagesFile.text === wholeFile.text, `seed ${seed}, batch ${batch}: the text`).toBe(true)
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
      const pagesFile = new HeldFile(db, MARCH, folder.get(MARCH)!)
      const wholeFile = new HeldFile(db, MARCH, folder.get(MARCH)!)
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
      const want = renderFiles(db, [MARCH])!.get(MARCH)!
      expect(wholeFile.text === want, 'the whole render').toBe(true)
      expect(pagesFile.length).toBe(want.length)
      const got = pagesFile.text!
      if (got !== want) {
        const a = got.split('\n')
        const b = want.split('\n')
        const i = a.findIndex((line, k) => line !== b[k])
        expect.fail(`the pages' text differs from the whole render at line ${i + 1}\n  pages: ${a.slice(i - 2, i + 3).join(' / ')}\n  whole: ${b.slice(i - 2, i + 3).join(' / ')}`)
      }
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

  it('a month that heard its list of pages change renders whole', () => {
    workspace(run => {
      const { db, ctx, folder } = run
      const file = new HeldFile(db, MARCH, folder.get(MARCH)!)
      updateBlock(ctx, row(75, 1), 'Row 75.1, edited', null)
      file.heard({ blocks: new Set([row(75, 1)]), unreached: new Set(), library: true, definitions: false })
      expect(renderSteps([file])).toMatchObject({ whole: 1, byPages: 0 })
      expect(file.text).toBe(renderFiles(db, [MARCH])!.get(MARCH))
    })
  }, 60_000)
})
