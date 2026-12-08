// What the pickers (the @ menu, the node picker, a value's suggestions) leave
// out of their matches: the calendar's years, months and days, whose headings
// carry weekday and month names (docs/plans/datetree-names.md), and the Date
// and Number fields' values, a `<2026-09-21 Mon>` or a `12` with no place of
// its own (the answer of 2026-10-15). A date comes in through the @
// menu's date row; a Text field's value stays findable, with the node and the
// field that hold it as its path, so three people aged "13" can be told
// apart (the answer of 2026-10-15).
import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { setBlockNote } from './block-edits.js'
import { searchBlocks } from './block-search.js'

const STAMP = '[2026-10-14 Wed 09:00]'
const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const STANDUP = 'pm000000-0000-4000-a000-000000000001'
const MEETING = 'pm000000-0000-4000-a000-000000000002'
const DAY = 'pm000000-0000-4000-a000-000000000003'
const XIMENA = 'pm000000-0000-4000-a000-000000000004'
const SERGIO = 'pm000000-0000-4000-a000-000000000005'
const PEOPLE = 'pm000000-0000-4000-a000-000000000006'

const ORG =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  h(3, 'Monday standup', STANDUP) +
  h(3, 'Planning', MEETING, ':when: <2026-09-21 Mon>\n:hours: 12\n:summary: Monday plans\n') +
  h(3, 'People', PEOPLE) +
  h(4, 'Ximena', XIMENA, ':idade: 13\n') +
  h(4, 'Murilo', SERGIO, ':idade: 13\n') +
  h(2, 'Calendar', '00000000-0000-0000-0000-000000000003') +
  h(3, '2026', 'pm000000-0000-4000-a000-000000000010') +
  h(4, '2026-09 September', 'pm000000-0000-4000-a000-000000000011') +
  h(5, '2026-09-21 Monday', DAY) +
  '****** Written on a Monday\n' +
  h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  h(3, 'when', 'pm000000-0000-4000-a000-000000000020', ':TYPE: date\n:MULTI: false\n') +
  h(3, 'hours', 'pm000000-0000-4000-a000-000000000021', ':TYPE: number\n:MULTI: false\n') +
  h(3, 'summary', 'pm000000-0000-4000-a000-000000000022', ':TYPE: free\n:MULTI: false\n') +
  h(3, 'idade', 'pm000000-0000-4000-a000-000000000023', ':TYPE: free\n:MULTI: false\n')

// A row naming a node through a link, and a node whose two words 41 newer
// rows hold apart (the Move to… answer of 2026-10-27).
const MARTA = 'pm000000-0000-4000-a000-000000000030'
const PEDIDO = 'pm000000-0000-4000-a000-000000000031'
const ANA = 'pm000000-0000-4000-a000-000000000032'
const updated = (stamp: string) => `:UPDATED: ${stamp}\n`
const WORDS_ORG =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  h(3, 'Marta Miranda', MARTA) +
  h(3, `pedido da [[id:${MARTA}][Marta Miranda]]`, PEDIDO) +
  h(3, 'Ana Lima', ANA, updated(STAMP)) +
  Array.from({ length: 41 }, (_, i) =>
    h(3, 'Lima chegou com a Ana', `pm000000-0000-4000-a000-0000000001${String(i).padStart(2, '0')}`, updated('[2026-10-20 Tue 09:00]')),
  ).join('')

function withCtx<T>(fn: (ctx: Ctx) => T, org = ORG): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-picker-matches-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, org)
      return fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const texts = (ctx: Ctx, query: string) => searchBlocks(ctx, query).map((r) => r.block.content)

describe('the pickers\' matches', () => {
  it('leave out the calendar and the Date values, and keep the rows and Text values', () =>
    { withCtx((ctx) => {
      const found = texts(ctx, 'mon')
      expect(found).toEqual(expect.arrayContaining(['Monday standup', 'Monday plans', 'Written on a Monday']))
      expect(found).not.toContain('2026-09-21 Monday')
      expect(found.some((t) => t.startsWith('<2026-'))).toBe(false)
    }) })

  it('leave out the Number values and the dates a digit matches', () =>
    { withCtx((ctx) => {
      // The value blocks exist: only the pickers leave them out.
      const values = ctx.db
        .prepare("SELECT b.content FROM blocks b JOIN block_property_values v ON v.ref_block_id = b.id ORDER BY b.content")
        .pluck()
        .all()
      expect(values).toEqual(['12', '13', '13', '<2026-09-21 Mon>', 'Monday plans'])
      expect(texts(ctx, '12')).toEqual([])
      expect(texts(ctx, '21')).toEqual([])
    }) })

  it('name a Text value by the node and the field that hold it', () =>
    { withCtx((ctx) => {
      const held = searchBlocks(ctx, '13').map((r) => ({
        text: r.block.content,
        path: r.heldIn?.path.map((a) => a.content).slice(-2),
        field: r.heldIn?.field,
      }))
      expect(held).toEqual(
        expect.arrayContaining([
          { text: '13', path: ['People', 'Ximena'], field: 'idade' },
          { text: '13', path: ['People', 'Murilo'], field: 'idade' },
        ]),
      )
      expect(held).toHaveLength(2)
      // A row with a place of its own keeps its own path.
      const standup = searchBlocks(ctx, 'Monday standup').find((r) => r.block.id === STANDUP)
      expect(standup?.heldIn).toBeUndefined()
    }) })

  const ids = (ctx: Ctx, query: string) => searchBlocks(ctx, query).map((r) => r.block.id)

  it('find a row by every word it shows, a link\'s label among them, in any order', () =>
    { withCtx((ctx) => {
      expect(ids(ctx, 'pedido da')).toContain(PEDIDO)
      expect(ids(ctx, 'pedido da marta')).toContain(PEDIDO)
      expect(ids(ctx, 'pedido da marta mir')).toContain(PEDIDO)
      expect(ids(ctx, 'marta pedido')).toContain(PEDIDO)
      expect(ids(ctx, 'pedido da marta')).not.toContain(MARTA)
    }, WORDS_ORG) })

  it('keep the block named what was typed first, however many newer rows hold its words apart', () =>
    { withCtx((ctx) => {
      const found = ids(ctx, 'ana lima')
      expect(found[0]).toBe(ANA)
      expect(found).toHaveLength(20)
    }, WORDS_ORG) })
})

describe("the pickers and the search rule (S5)", () => {
  const found = (ctx: Ctx, query: string) => searchBlocks(ctx, query).map((r) => ({ id: r.block.id, near: r.near }))

  it('match no link by its address', () =>
    { withCtx((ctx) => {
      expect(searchBlocks(ctx, 'pm000000')).toEqual([])
      expect(searchBlocks(ctx, 'id')).toEqual([])
    }, WORDS_ORG) })

  it('read no note (your answer of 2026-10-27)', () =>
    { withCtx((ctx) => {
      setBlockNote(ctx, ANA, 'a Marta diz que sim')
      expect(found(ctx, 'marta diz')).toEqual([])
      expect(found(ctx, 'marta').map((r) => r.id)).not.toContain(ANA)
    }, WORDS_ORG) })

  it('list what a typo may have meant after the rest, marked near', () =>
    { withCtx((ctx) => {
      // No word starts with "sofie", and "marta" is one edit away: the node
      // is listed, marked so the picker keeps Enter from picking it.
      const sofie = found(ctx, 'sofie')
      expect(sofie.map((r) => r.id)).toEqual(expect.arrayContaining([MARTA, PEDIDO]))
      expect(sofie.every((r) => r.near !== undefined && r.near.includes('marta'))).toBe(true)
      // Words every row holds bring no row a typo found.
      expect(found(ctx, 'marta').every((r) => r.near === undefined)).toBe(true)
    }, WORDS_ORG) })
})
