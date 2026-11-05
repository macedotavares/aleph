// Two devices over one folder (EA13b, docs/plans/ea13-devices-in-sync.md,
// Tests): each with its own index, document and app data, seeded from the
// same files. One writes and the other takes its log: the second's index
// reads as the first's, and its document writes nothing back. Both write
// apart and take each other's: their documents and indexes read the same.
// The crossings, made on purpose and inside the walk, end as the repairs a
// merge leaves say (`repairs.ts`): one place for a row moved two ways, and
// no row under itself.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID, hostTimeZone } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { renderWorkspace } from '../org-sync/sync.js'
import { throughFolder } from '../org-sync/test-support.js'
import { createBlock, getOrCreateDate, updateBlock } from '../services/blocks.js'
import type { Ctx } from '../services/context.js'
import { createPlacement, movePlacement } from '../services/placements.js'
import { keepOtherDeviceText } from '../services/text-copy.js'
import { positionAfterLast } from '../services/positions.js'
import { FILM, MENTION, PERSON, PROJECT, SOURCE, STEP, WRITE, placementOf, seeded, walkOps } from '../../../test-support/writer-workspace.js'
import { WorkspaceDocument } from './document.js'
import { differences, documentState, indexState } from './test-support.js'

interface Device {
  ctx: Ctx
  doc: WorkspaceDocument
  clock: { now: number }
}

/**
 * Two devices over one folder, each seeded from the walk's workspace as
 * Aleph saves it: a load gives a heading the file names no id for a new
 * one each time (a tag's `Fields`), and a seed is a function of the files
 * Aleph saved. Everything goes after `fn`.
 */
async function withDevices(fn: (a: Device, b: Device) => void | Promise<void>): Promise<void> {
  const root = mkdtempSync(join(tmpdir(), 'aleph-devices-'))
  const zone = hostTimeZone()
  const folder = join(root, 'folder')
  const made: Device[] = []
  try {
    const first = openDatabase(join(root, 'source'))
    loadWorkspace(first, throughFolder(SOURCE, zone), { zone })
    const text = renderWorkspace(first).text
    first.close()
    for (const name of ['a', 'b']) {
      const dir = join(root, name)
      const db = openDatabase(dir)
      loadWorkspace(db, text, { zone })
      const clock = { now: Date.UTC(2026, 10, 5, 12) }
      const doc = new WorkspaceDocument(db, { dir, folder, zone, later: () => {}, now: () => clock.now })
      doc.open()
      doc.settle()
      doc.store.takeOutbox()
      made.push({ ctx: { db, requestOrgSync: () => {} }, doc, clock })
    }
    await fn(made[0]!, made[1]!)
  } finally {
    for (const d of made) {
      d.doc.close()
      d.ctx.db.close()
    }
    rmSync(root, { recursive: true, force: true })
  }
}

/** What `d` wrote reaches its document and its log. */
function settled(d: Device): void {
  d.doc.changed()
  d.doc.settle()
  d.doc.saved()
}

/** `id` moved from under `from` to the end of `to` on `d`, a minute after its last write. */
function move(d: Device, id: string, from: string, to: string): void {
  d.clock.now += 60_000
  movePlacement(d.ctx, placementOf(d.ctx.db, id, from), to, positionAfterLast(d.ctx.db, to))
  settled(d)
}

/** Each takes the other's, and what that writes back, until neither writes. */
function exchange(both: readonly Device[]): void {
  for (let pass = 0; pass < 6; pass++) {
    let wrote = false
    for (const d of both) if (d.doc.take() !== null) wrote = true
    for (const d of both) settled(d)
    if (!wrote) return
  }
  throw new Error('the devices still write after six passes')
}

/** The parents `id` stands under outside the Library, in id order. */
const parentsOf = (d: Device, id: string): string[] =>
  d.ctx.db.prepare('SELECT parent_id FROM placements WHERE block_id = ? AND parent_id != ? ORDER BY parent_id').pluck().all(id, LIBRARY_BLOCK_ID) as string[]

/** The blocks that stand under themselves: none reaches a root, and the files would never end. */
function cycles(db: Ctx['db']): string[] {
  return db
    .prepare(
      `WITH RECURSIVE up(start, id) AS (
         SELECT block_id, parent_id FROM placements WHERE parent_id IS NOT NULL
         UNION SELECT up.start, p.parent_id FROM up JOIN placements p ON p.block_id = up.id WHERE p.parent_id IS NOT NULL)
       SELECT DISTINCT start FROM up WHERE start = id ORDER BY start`,
    )
    .pluck()
    .all() as string[]
}

/**
 * A crossing made on purpose from a state both devices share: one row moved
 * two ways, the same row moved under one parent on both, one row's text
 * edited on both, or two rows each put under the other. A move the app would
 * refuse (a row under its own) is refused here too.
 */
function crossing(a: Device, b: Device, live: () => string[], random: () => number): void {
  const pick = <T>(xs: readonly T[]): T | undefined => xs[Math.floor(random() * xs.length)]
  const tryMove = (d: Device, id: string, from: string, to: string) => {
    d.clock.now += Math.floor(random() * 3) * 60_000
    try {
      movePlacement(d.ctx, placementOf(d.ctx.db, id, from), to, positionAfterLast(d.ctx.db, to))
    } catch {
      // Refused.
    }
    settled(d)
  }
  const rows = live()
  const x = pick(rows)
  const from = x === undefined ? undefined : pick(parentsOf(a, x))
  if (x === undefined || from === undefined) return
  const kind = random()
  if (kind < 0.3) {
    tryMove(a, x, from, pick([HOME_BLOCK_ID, ...rows])!)
    tryMove(b, x, from, pick([HOME_BLOCK_ID, ...rows])!)
  } else if (kind < 0.45) {
    const to = pick([HOME_BLOCK_ID, ...rows])!
    tryMove(a, x, from, to)
    tryMove(b, x, from, to)
  } else if (kind < 0.7) {
    for (const d of [a, b]) {
      updateBlock(d.ctx, x, `Crossed on ${d === a ? 'a' : 'b'} ${Math.floor(random() * 1000)}`, null)
      settled(d)
    }
  } else {
    const y = pick(rows)!
    const yFrom = pick(parentsOf(a, y))
    if (y === x || yFrom === undefined) return
    tryMove(a, x, from, y)
    tryMove(b, y, yFrom, x)
  }
}

/** Both devices read alike: their documents and their indexes. */
function same(a: Device, b: Device, label: string): void {
  expect(differences(documentState(b.doc.store), documentState(a.doc.store)), label).toEqual([])
  expect(differences(indexState(b.ctx.db), indexState(a.ctx.db)), label).toEqual([])
}

describe('the crossings (EA13b, §5)', () => {
  it('a row moved two ways keeps the later move', async () => {
    await withDevices((a, b) => {
      move(a, MENTION, HOME_BLOCK_ID, PERSON)
      b.clock.now = a.clock.now
      move(b, MENTION, HOME_BLOCK_ID, FILM)
      exchange([a, b])
      for (const d of [a, b]) expect(parentsOf(d, MENTION)).toEqual([FILM])
      same(a, b, 'after')
    })
  })

  it('a row moved twice on one device and once on the other keeps the later move', async () => {
    await withDevices((a, b) => {
      move(a, MENTION, HOME_BLOCK_ID, PERSON)
      move(a, MENTION, PERSON, WRITE)
      b.clock.now = a.clock.now - 120_000
      move(b, MENTION, HOME_BLOCK_ID, FILM)
      exchange([a, b])
      for (const d of [a, b]) expect(parentsOf(d, MENTION)).toEqual([WRITE])
      same(a, b, 'after')
    })
  })

  it('a row moved under the same parent on both stands there once', async () => {
    await withDevices((a, b) => {
      move(a, STEP, PROJECT, HOME_BLOCK_ID)
      move(b, STEP, PROJECT, HOME_BLOCK_ID)
      exchange([a, b])
      for (const d of [a, b]) expect(parentsOf(d, STEP)).toEqual([HOME_BLOCK_ID])
      const entries = documentState(a.doc.store).lists[HOME_BLOCK_ID]!.filter(e => e.b === STEP)
      expect(entries).toHaveLength(1)
      same(a, b, 'after')
    })
  })

  it('two rows each put under the other: the later move goes back where it came from', async () => {
    await withDevices((a, b) => {
      move(a, PERSON, HOME_BLOCK_ID, FILM)
      b.clock.now = a.clock.now
      move(b, FILM, HOME_BLOCK_ID, PERSON)
      exchange([a, b])
      for (const d of [a, b]) {
        expect(cycles(d.ctx.db)).toEqual([])
        expect(parentsOf(d, PERSON)).toEqual([FILM])
        expect(parentsOf(d, FILM)).toEqual([HOME_BLOCK_ID])
      }
      same(a, b, 'after')
    })
  })

  describe("a row's text edited on both", () => {
    afterEach(() => {
      vi.useRealTimers()
    })

    /** `id`'s text set on `d` at `minute` past noon. */
    const edit = (d: Device, id: string, text: string, minute: number) => {
      vi.useFakeTimers({ toFake: ['Date'] })
      vi.setSystemTime(Date.UTC(2026, 10, 5, 12, minute))
      d.clock.now = Date.now()
      updateBlock(d.ctx, id, text, null)
      settled(d)
      vi.useRealTimers()
    }
    const contentOf = (d: Device, id: string) => d.ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string
    /** The row placed right after `id` under `parent`, and its first child's text. */
    const after = (d: Device, id: string, parent: string) => {
      const rows = d.ctx.db.prepare('SELECT block_id FROM placements WHERE parent_id = ? ORDER BY position').pluck().all(parent) as string[]
      const next = rows[rows.indexOf(id) + 1]!
      const note = d.ctx.db.prepare('SELECT b.content FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? ORDER BY p.position').pluck().get(next)
      return { text: contentOf(d, next), note }
    }

    for (const [later, earlier] of [['b', 'a'], ['a', 'b']] as const) {
      it(`keeps the later, on ${later}, and the other beside it as a copy`, async () => {
        await withDevices((a, b) => {
          const by = { a, b }
          edit(by[earlier], PERSON, `Ana, edited on ${earlier}`, 5)
          edit(by[later], PERSON, `Ana, edited on ${later}`, 9)
          exchange([a, b])
          for (const d of [a, b]) {
            expect(contentOf(d, PERSON)).toBe(`Ana, edited on ${later}`)
            const copy = after(d, PERSON, HOME_BLOCK_ID)
            expect(copy.text).toBe(`Ana, edited on ${earlier}`)
            expect(copy.note).toMatch(/^Changed on .+ at \d\d:\d\d; .+’s edit kept above$/u)
          }
          same(a, b, 'after')
        })
      })
    }

    it('typing not yet saved stands, and the other device’s text goes beside it, named', async () => {
      await withDevices((a, b) => {
        // Both devices share a name here: a's is told apart for the note.
        a.doc.folder.writeDevice({ name: 'The other laptop', kind: 'desktop' })
        edit(a, PERSON, 'Ana, from the other laptop', 7)
        b.doc.take()
        expect(b.doc.textFrom(PERSON)).toEqual({ by: 'The other laptop', at: Date.UTC(2026, 10, 5, 12, 7) })
        // b's window held typing in the row: it asks for the copy, then its save lands.
        const ctx: Ctx = { ...b.ctx, devices: { name: 'This laptop', textFrom: id => b.doc.textFrom(id) } }
        keepOtherDeviceText(ctx, PERSON, contentOf(b, PERSON))
        updateBlock(b.ctx, PERSON, 'Ana, typed here', null)
        settled(b)
        exchange([a, b])
        for (const d of [a, b]) {
          expect(contentOf(d, PERSON)).toBe('Ana, typed here')
          const copy = after(d, PERSON, HOME_BLOCK_ID)
          expect(copy.text).toBe('Ana, from the other laptop')
          expect(copy.note).toMatch(/^Changed on The other laptop at \d\d:\d\d; This laptop’s edit kept above$/u)
        }
        same(a, b, 'after')
      })
    })

        it('an edit made after taking the other device’s keeps no copy', async () => {
      await withDevices((a, b) => {
        edit(a, PERSON, 'Ana, first', 5)
        exchange([a, b])
        edit(b, PERSON, 'Ana, then', 6)
        exchange([a, b])
        for (const d of [a, b]) {
          expect(contentOf(d, PERSON)).toBe('Ana, then')
          expect(after(d, PERSON, HOME_BLOCK_ID).text).not.toMatch(/^Ana/u)
        }
        same(a, b, 'after')
      })
    })
  })

  it('a day another device places beside an empty day takes a key of its own, in date order', async () => {
    await withDevices((a, b) => {
      const dated = (d: Device, day: number, row: boolean) => {
        const { dayId } = getOrCreateDate(d.ctx, 2026, 10, day)
        if (row) createBlock(d.ctx, `On the ${day}th`, null, dayId, positionAfterLast(d.ctx.db, dayId))
        settled(d)
        return dayId
      }
      dated(a, 1, true)
      exchange([a, b])
      // An empty day, which the files and the document leave out, on b alone.
      const empty = dated(b, 3, false)
      dated(a, 5, true)
      exchange([a, b])
      const month = b.ctx.db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().get(empty) as string
      const days = () =>
        b.ctx.db.prepare('SELECT b.content, p.position FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? ORDER BY p.position').all(month) as Array<{
          content: string
          position: string
        }>
      expect(new Set(days().map(d => d.position)).size).toBe(days().length)
      expect(days().map(d => d.content.slice(0, 10))).toEqual(['2026-10-01', '2026-10-03', '2026-10-05'])
      // A day made between them finds its place.
      dated(b, 4, true)
      expect(days().map(d => d.content.slice(0, 10))).toEqual(['2026-10-01', '2026-10-03', '2026-10-04', '2026-10-05'])
      exchange([a, b])
      same(a, b, 'after')
    })
  })

  it('a clone placed where its row came from, then moved, keeps both places', async () => {
    await withDevices((a, b) => {
      move(a, MENTION, HOME_BLOCK_ID, PERSON)
      createPlacement(a.ctx, MENTION, HOME_BLOCK_ID, positionAfterLast(a.ctx.db, HOME_BLOCK_ID))
      settled(a)
      move(a, MENTION, HOME_BLOCK_ID, FILM)
      exchange([a, b])
      for (const d of [a, b]) expect(parentsOf(d, MENTION)).toEqual([FILM, PERSON].sort())
      same(a, b, 'after')
    })
  })
})

// More walks, longer: `DEVICES_SEEDS=5 DEVICES_STEPS=2000`.
const SEEDS = Number(process.env['DEVICES_SEEDS'] ?? 1)
const STEPS = Number(process.env['DEVICES_STEPS'] ?? 300)
/** Steps between the second device's takes. */
const EVERY = 3
/** Steps each device writes apart before they take each other's. */
const APART = 5

describe('another device (EA13b)', () => {
  it.each(Array.from({ length: SEEDS }, (_, i) => i))("takes another device's writes from its log (seed %i)", async seed => {
    await withDevices(async (a, b) => {
      const { ops, at, pick } = walkOps(a.ctx, seeded(0xde5 + seed), { calendar: false })
      for (at.n = 0; at.n < STEPS; at.n++) {
        if (at.n % 50 === 0) await new Promise(resolve => setImmediate(resolve))
        try {
          pick(ops)()
        } catch {
          // A refused operation changes nothing.
        }
        a.doc.changed()
        a.doc.settle()
        a.doc.saved()
        if (at.n % EVERY !== EVERY - 1) continue
        b.doc.take()
        b.doc.settle()
        expect(differences(indexState(b.ctx.db), indexState(a.ctx.db)), `step ${at.n}`).toEqual([])
        expect(differences(documentState(b.doc.store), documentState(a.doc.store)), `step ${at.n}`).toEqual([])
        expect(b.doc.store.takeOutbox().map(([bucket]) => bucket), `step ${at.n}: written back`).toEqual([])
      }
    })
  }, 300_000)

  it.each(Array.from({ length: SEEDS }, (_, i) => i))("write apart and take each other's, and read the same (seed %i)", async seed => {
    await withDevices(async (a, b) => {
      const walks = [walkOps(a.ctx, seeded(0xa5a + seed), { calendar: false }), walkOps(b.ctx, seeded(0xb5b + seed), { calendar: false })]
      const crossings = seeded(0xc55 + seed)
      const both = [a, b]
      for (let round = 0; round * APART < STEPS; round++) {
        await new Promise(resolve => setImmediate(resolve))
        // Every other round, a crossing from the state they share.
        if (round % 2 === 0) crossing(a, b, walks[0]!.live, crossings)
        // Each writes apart.
        for (const [i, d] of both.entries()) {
          const { ops, at, pick } = walks[i]!
          for (let k = 0; k < APART; k++, at.n++) {
            try {
              pick(ops)()
            } catch {
              // Refused.
            }
            d.doc.changed()
            d.doc.settle()
          }
          d.doc.saved()
        }
        // Then each takes the other's, and what that writes back, until neither writes.
        for (let pass = 0; pass < 4; pass++) {
          let wrote = false
          for (const d of both) {
            d.doc.take()
            d.doc.settle()
            d.doc.saved()
          }
          for (const d of both) if (d.doc.take() !== null) wrote = true
          for (const d of both) d.doc.settle()
          if (!wrote) break
        }
        const label = `round ${round}`
        expect(differences(documentState(b.doc.store), documentState(a.doc.store)), label).toEqual([])
        expect(differences(indexState(b.ctx.db), indexState(a.ctx.db)), label).toEqual([])
        expect(cycles(a.ctx.db), label).toEqual([])
      }
    })
  }, 300_000)
})
