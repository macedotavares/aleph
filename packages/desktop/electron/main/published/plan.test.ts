// Reading a node for publishing (docs/plans/n4-publish.md, 4.4 and step 6),
// on Ana's reading list: no private node's id leaves in any body, what goes
// public with a node and in what order, the read in units that starts again
// when a write touched it, and a day's node.

import { describe, expect, it } from 'vitest'
import { canonicalJson } from '@aleph/identity'
import { generateKeyBetween, present, publishedBlockProblems, type PublishedBlock } from '@aleph/shared'
import type { Database } from 'better-sqlite3'
import {
  BEA,
  BIG,
  BOOKS,
  DAY,
  DAY_ROW,
  EARLIER,
  HOME,
  ILSE,
  LIST,
  NOTES,
  READING_LIST,
  bigRow,
  bigWorkspace,
  withWorkspace,
} from '../../../test-support/reading-list.js'
import type { Ctx } from '../services/context.js'
import { setPublished } from '../services/published-mark.js'
import { moveHomeToShared } from '../services/shared-home.js'
import { trashBlock } from '../services/trash.js'
import { readNode, type NodeKnown, type NodeRead } from './plan.js'

const ANA = 'a1'.repeat(32)
const known: NodeKnown = { author: ANA, isPublished: (id) => id === EARLIER, publishedAt: Date.UTC(2026, 11, 25, 9), touched: () => false }

/** The read of `root`, which must succeed. */
async function read(ctx: Ctx, root: string, given: Partial<NodeKnown> = {}): Promise<NodeRead> {
  const answer = await readNode(() => ctx, root, { ...known, ...given })
  if (!answer.ok) throw new Error(`the read answered ${answer.reason}`)
  return answer.value
}

const bodyOf = (r: NodeRead, id: string): PublishedBlock => {
  const body = r.bodies.find((b) => b.id === id)
  if (body === undefined) throw new Error(`no body for ${id}`)
  return body
}

/** Places `block` under `parent` once more, after its last row. */
function placeAgain(db: Database, block: string, parent: string): void {
  const last = db.prepare('SELECT MAX(position) FROM placements WHERE parent_id = ?').pluck().get(parent) as string | null
  db.prepare('INSERT INTO placements (id, block_id, parent_id, position, created_at) VALUES (lower(hex(randomblob(16))), ?, ?, ?, 0)').run(
    block,
    parent,
    generateKeyBetween(last, null),
  )
}

describe('what goes public with a node', () => {
  it('**a mention of a node outside the list travels as its label, and the private node’s id appears nowhere in the canonical JSON of any body**', async () => {
    await withWorkspace(READING_LIST, async (ctx) => {
      const r = await read(ctx, LIST)
      for (const body of r.bodies) expect(canonicalJson(body), body.id).not.toContain(BEA)
      expect(bodyOf(r, NOTES[0] ?? '').content).toBe('Lent by Bea in the spring')
      expect(r.members).not.toContain(BEA)
      expect(r.mentions).toContain('Bea')
    })
  })

  it('**a field’s value that is a private node travels as its text with no `refBlockId`**', async () => {
    await withWorkspace(READING_LIST, async (ctx) => {
      const r = await read(ctx, LIST)
      for (const body of r.bodies) expect(canonicalJson(body), body.id).not.toContain(ILSE)
      const author = bodyOf(r, BOOKS[0] ?? '').properties?.find((p) => p.name === 'Author')
      expect(author?.values).toEqual([{ type: 'free', raw: 'Ilse Marrow' }])
      expect(r.mentions).toContain('Ilse Marrow')
    })
  })

  it('keeps a mention of a node inside the list and of a node the instance holds, and a value naming a node inside the list', async () => {
    await withWorkspace(READING_LIST, async (ctx, db) => {
      const r = await read(ctx, LIST)
      const written = db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(NOTES[1]) as string
      expect(written).toContain(`[[id:${EARLIER}]`)
      expect(bodyOf(r, NOTES[1] ?? '').content).toBe(written)
      const sequel = bodyOf(r, BOOKS[0] ?? '').properties?.find((p) => p.name === 'Sequel')
      expect(sequel?.values).toEqual([{ type: 'free', raw: 'A Map of Small Rivers', refBlockId: BOOKS[1] }])
    })
  })
})

describe('the walk', () => {
  it('reads the node, its 12 books and their 27 notes, the node first and in the outline’s order', async () => {
    await withWorkspace(READING_LIST, async (ctx) => {
      const r = await read(ctx, LIST)
      expect(r.members).toHaveLength(40)
      expect(r.members.slice(0, 5)).toEqual([LIST, BOOKS[0], NOTES[0], NOTES[1], NOTES[2]])
      expect(r.bodies.map((b) => b.id)).toEqual(r.members)
      expect(bodyOf(r, LIST).children).toEqual(BOOKS)
    })
  })

  it('lists a block placed twice under one parent once', async () => {
    // The file places the seventh note under the third book a second time, after the ninth.
    const seventh = present(NOTES[6])
    const end = READING_LIST.indexOf(':END:\n', READING_LIST.indexOf(`:ID: ${present(NOTES[8])}\n`)) + ':END:\n'.length
    const twice = `${READING_LIST.slice(0, end)}***** [[id:${seventh}][Note 7]]\n${READING_LIST.slice(end)}`
    await withWorkspace(twice, async (ctx) => {
      const r = await read(ctx, LIST)
      const rows = bodyOf(r, BOOKS[2] ?? '').children ?? []
      expect(rows.filter((id) => id === seventh)).toHaveLength(1)
      expect([...rows].sort()).toEqual([seventh, NOTES[7], NOTES[8]])
      expect(r.members.filter((id) => id === seventh)).toHaveLength(1)
    })
  })

  it('ends the walk at a node placed under its own descendant', async () => {
    await withWorkspace(READING_LIST, async (ctx, db) => {
      placeAgain(db, LIST, NOTES[9] ?? '')
      const r = await read(ctx, LIST)
      expect(r.members).toHaveLength(40)
      expect(r.members.filter((id) => id === LIST)).toHaveLength(1)
      expect(bodyOf(r, NOTES[9] ?? '').children).toEqual([LIST])
    })
  })

  it('leaves out a container row and a row in the Trash, and everything under each', async () => {
    await withWorkspace(READING_LIST, async (ctx, db) => {
      // The fifth note holds the sixth; the last book holds the last two notes.
      db.prepare("UPDATE blocks SET kind = 'template' WHERE id = ?").run(NOTES[4])
      trashBlock(ctx, BOOKS[11] ?? '')
      const r = await read(ctx, LIST)
      for (const gone of [NOTES[4], NOTES[5], BOOKS[11], NOTES[25], NOTES[26]]) expect(r.members).not.toContain(gone)
      expect(r.members).toHaveLength(35)
      expect(bodyOf(r, BOOKS[1] ?? '').children).toEqual([NOTES[3]])
      expect(bodyOf(r, LIST).children).toEqual(BOOKS.slice(0, 11))
    })
  })

  it('gives the children in the list’s order', async () => {
    await withWorkspace(READING_LIST, async (ctx, db) => {
      const first = db.prepare('SELECT MIN(position) FROM placements WHERE parent_id = ?').pluck().get(LIST) as string
      db.prepare('UPDATE placements SET position = ? WHERE block_id = ? AND parent_id = ?').run(generateKeyBetween(null, first), BOOKS[11], LIST)
      const r = await read(ctx, LIST)
      expect(bodyOf(r, LIST).children).toEqual([BOOKS[11], ...BOOKS.slice(0, 11)])
    })
  })
})

describe('a shared node under the node', () => {
  // The second book, with three notes under it: the second note mentions it, and the first book's Sequel names it.
  const SECOND = present(BOOKS[1])
  const UNDER_SECOND = [NOTES[3], NOTES[4], NOTES[5]].map((id) => present(id))
  const room = (theirs: boolean) => ({
    room: 'b2'.repeat(32),
    relay: 'wss://relay.test',
    openedAt: '2026-12-30T10:00:00Z',
    stay: 1,
    owner: theirs ? 'c3'.repeat(32) : ANA,
    theirs,
  })
  const everything = { isPublished: () => true }

  it('**isn’t sent, nor is any row of it, and its name stays as plain words with no id, even where the instance holds it from before**', async () => {
    await withWorkspace(READING_LIST, async (ctx) => {
      moveHomeToShared(ctx, SECOND, room(false))
      const r = await read(ctx, LIST, everything)
      expect(r.members).toHaveLength(36)
      for (const id of [SECOND, ...UNDER_SECOND]) {
        expect(r.members).not.toContain(id)
        for (const body of r.bodies) expect(canonicalJson(body), body.id).not.toContain(id)
      }
      expect(bodyOf(r, LIST).children).toEqual(BOOKS.filter((id) => id !== SECOND))
      expect(bodyOf(r, NOTES[1] ?? '').content).toMatch(/^Read alongside A Map of Small Rivers and /)
      expect(bodyOf(r, BOOKS[0] ?? '').properties?.find((p) => p.name === 'Sequel')?.values).toEqual([{ type: 'free', raw: 'A Map of Small Rivers' }])
      expect(r.mentions.filter((label) => label === 'A Map of Small Rivers')).toHaveLength(2)
      expect(r.apart).toEqual(['A Map of Small Rivers'])
      expect([...r.heldBack].sort()).toEqual([SECOND, ...UNDER_SECOND].sort())
    })
  })

  it('**keeps the name of a node someone else shared to itself**', async () => {
    await withWorkspace(READING_LIST, async (ctx) => {
      moveHomeToShared(ctx, SECOND, room(true))
      const r = await read(ctx, LIST, everything)
      for (const body of r.bodies) {
        expect(canonicalJson(body), body.id).not.toContain('A Map of Small Rivers')
        expect(canonicalJson(body), body.id).not.toContain(SECOND)
      }
      expect(bodyOf(r, NOTES[1] ?? '').content).toMatch(/^Read alongside private node and /)
      expect(bodyOf(r, BOOKS[0] ?? '').properties?.find((p) => p.name === 'Sequel')?.values).toEqual([{ type: 'free', raw: 'private node' }])
      expect(r.mentions).not.toContain('A Map of Small Rivers')
      expect(r.apart).toEqual(['A Map of Small Rivers'])
      for (const id of [SECOND, UNDER_SECOND[0] ?? '']) expect(await readNode(() => ctx, id, known)).toEqual({ ok: false, reason: 'not-publishable' })
    })
  })

  it('keeps that name out of a value naming a node of one’s own whose text mentions it', async () => {
    await withWorkspace(READING_LIST, async (ctx, db) => {
      moveHomeToShared(ctx, SECOND, room(true))
      db.prepare('UPDATE blocks SET content = ? WHERE id = ?').run(`Ilse, on [[id:${SECOND}][A Map of Small Rivers]]`, ILSE)
      const r = await read(ctx, LIST)
      const author = bodyOf(r, BOOKS[0] ?? '').properties?.find((p) => p.name === 'Author')
      expect(canonicalJson(bodyOf(r, BOOKS[0] ?? ''))).not.toContain('A Map of Small Rivers')
      expect(author?.values[0]?.raw).toMatch(/^Ilse/)
    })
  })

  it('goes with the node when it is open to everyone itself', async () => {
    await withWorkspace(READING_LIST, async (ctx) => {
      moveHomeToShared(ctx, SECOND, room(false))
      setPublished(ctx, SECOND, 'pub.alephweb.org')
      const r = await read(ctx, LIST)
      expect(r.members).toHaveLength(40)
      expect(r.apart).toEqual([])
      expect(r.heldBack).toEqual([])
    })
  })

  it('can be published by itself, with its rows', async () => {
    await withWorkspace(READING_LIST, async (ctx) => {
      moveHomeToShared(ctx, SECOND, room(false))
      const r = await read(ctx, SECOND)
      expect(r.members).toEqual([SECOND, ...UNDER_SECOND])
      expect(r.apart).toEqual([])
    })
  })
})

describe('the read in units', () => {
  it('reads a node of 2,000 rows in more than one unit, and starts again when a write touched it', async () => {
    await withWorkspace(bigWorkspace(), async (ctx, db) => {
      // Asked at the start of every unit after the first.
      let asked = 0
      const whole = await read(ctx, BIG, { touched: () => ++asked < 0 })
      expect(whole.bodies).toHaveLength(2001)
      expect(asked).toBeGreaterThan(0)

      // The node's rows are read in the first unit, so a row added after it shows only in a read started again.
      const late = bigRow(2000)
      let touched = 0
      const again = await read(ctx, BIG, {
        touched: () => {
          if (++touched > 1) return false
          db.prepare("INSERT INTO blocks (id, content, created_at, updated_at) VALUES (?, 'A late row', 0, 0)").run(late)
          placeAgain(db, late, BIG)
          return true
        },
      })
      expect(again.bodies).toHaveLength(2002)
      expect(bodyOf(again, BIG).children?.at(-1)).toBe(late)
    })
  })

  it('answers changed-while-reading once the read changed under it four times, having read it again three times', async () => {
    await withWorkspace(bigWorkspace(), async (ctx) => {
      let asked = 0
      const answer = await readNode(() => ctx, BIG, { ...known, touched: () => ++asked > 0 })
      expect(answer).toEqual({ ok: false, reason: 'changed-while-reading' })
      expect(asked).toBe(4)
    })
  })

  it('refuses a node that can’t be published, and answers no-workspace with none open', async () => {
    await withWorkspace(READING_LIST, async (ctx) => {
      expect(await readNode(() => ctx, HOME, known)).toEqual({ ok: false, reason: 'not-publishable' })
      expect(await readNode(() => null, LIST, known)).toEqual({ ok: false, reason: 'no-workspace' })
    })
  })
})

describe('a day', () => {
  it('gives bodies the shape check accepts, the day’s and its row’s', async () => {
    await withWorkspace(READING_LIST, async (ctx) => {
      const r = await read(ctx, DAY)
      expect(r.members).toEqual([DAY, DAY_ROW])
      for (const body of r.bodies) expect(publishedBlockProblems(body), body.id).toEqual([])
      expect(bodyOf(r, DAY)).toMatchObject({ calendar: 'day', content: '2026-12-24 Thursday' })
      // The book it mentions isn't under the day, so it travels as its label.
      expect(bodyOf(r, DAY_ROW).content).toBe('Finished The Salt Road')
    })
  })
})
