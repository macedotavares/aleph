// A kept trail (TQ3, docs/plans/trail-queries.md, Tests): Keep makes one
// node on today's day holding the question and the path, written as the
// plan's file shape and read back from it, its rows the ones the answer
// showed (TQ5); its ends follow a rename as a
// mention's label does, and come back with the rename's undo; Answer
// again's Keep replaces its rows as Delete takes them; a copy asks what its
// source asks; Kind finds it.

import { afterEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { present, type TrailPathIds } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import { createPlacement } from './placement-edits.js'
import { duplicateRows, redoPasteRows, undoPasteRows } from './paste-rows.js'
import { getOrCreateToday } from './calendar-dates.js'
import { createBlock, updateBlock } from './block-edits.js'
import type { Ctx } from './context.js'
import { restoreLabels, settleLabels } from './labels.js'
import { executeSearchQuery } from './search.js'
import { getTrailAnswer } from './trail-answer.js'
import { readTrailGraph } from './trail-graph.js'
import { getKeptTrails, getTrail, keepTrail, replaceTrailPath } from './trail-keep.js'
import { trashBlock } from './trash.js'

const STAMP = '[2026-10-20 Tue 09:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const id = (n: number) => `tk000000-0000-4000-a000-0000000000${String(n).padStart(2, '0')}`
const ln = (target: string, label: string) => `[[id:${target}][${label}]]`

const HOME = '00000000-0000-0000-0000-000000000008'
const AURORA = id(1)
const MEET = id(2)
const CAROL = id(3)
const DUARTE = id(4)
const ELSEWHERE = id(5)
const PROJECTO = id(6)
const PARTICIPANTES = id(7)
const HAND = id(8)

// Kickoff Aurora's projecto is App Aurora, its participantes Carolina and
// Duarte; a row elsewhere; a trail a hand wrote in Emacs, its `:FROM:` text.
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer(HOME)}*** App Aurora
${drawer(AURORA)}*** Kickoff Aurora
${drawer(MEET, `:projecto: ${ln(AURORA, 'App Aurora')}\n:participantes: ${ln(CAROL, 'Carolina Pires')}\n:participantes+: ${ln(DUARTE, 'Duarte Vaz')}\n`)}*** Carolina Pires
${drawer(CAROL)}*** Duarte Vaz
${drawer(DUARTE)}*** somewhere else
${drawer(ELSEWHERE)}*** a trail written by hand
${drawer(HAND, `:KIND: trail\n:FROM: the kickoff\n:TO: ${ln(DUARTE, 'Duarte Vaz')}\n`)}** Library
${drawer('00000000-0000-0000-0000-000000000002')}** Calendar
${drawer('00000000-0000-0000-0000-000000000003')}** Tags
${drawer('00000000-0000-0000-0000-000000000004')}** Properties
${drawer('00000000-0000-0000-0000-000000000005')}*** participantes
${drawer(PARTICIPANTES, ':TYPE: free\n:INVERSE: Reuniões\n')}*** projecto
${drawer(PROJECTO, ':TYPE: free\n:MULTI: false\n')}** Favorites
${drawer('00000000-0000-0000-0000-000000000006')}`

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function open(source = ORG): Ctx {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-trail-keep-'))
  dirs.push(dir)
  const db = openDatabase(dir)
  loadWorkspace(db, source)
  return { db, requestOrgSync: () => {} }
}

async function withCtx<T>(fn: (ctx: Ctx) => T | Promise<T>): Promise<T> {
  const ctx = open()
  try {
    return await fn(ctx)
  } finally {
    ctx.db.close()
  }
}

/** Carolina, the meeting she is in, App Aurora: a field read back, then forward. */
const PATH: TrailPathIds = {
  stops: [CAROL, MEET, AURORA],
  hops: [
    { kind: 'field', reason: 'Reuniões' },
    { kind: 'field', reason: 'projecto' },
  ],
}

const rowsUnder = (db: Database, parent: string) =>
  db
    .prepare(
      'SELECT b.content FROM placements p JOIN blocks b ON b.id = p.block_id ' +
        'WHERE p.parent_id = ? AND b.id NOT IN (SELECT block_id FROM trash) ORDER BY p.position',
    )
    .pluck()
    .all(parent) as string[]

describe('Keep', () => {
  it('makes one trail last on today\'s day, its question in the drawer and a row per stop', () =>
    withCtx((ctx) => {
      const today = getOrCreateToday(ctx)
      createBlock(ctx, 'already on the day', null, today.dayId, 'a0')
      const kept = keepTrail(ctx, { from: CAROL, to: AURORA, path: PATH })
      expect(kept.dayId).toBe(today.dayId)
      expect(rowsUnder(ctx.db, today.dayId)).toEqual(['already on the day', 'Carolina Pires → App Aurora'])
      expect(rowsUnder(ctx.db, kept.trailId)).toEqual([
        `from → ${ln(CAROL, 'Carolina Pires')}`,
        `Reuniões → ${ln(MEET, 'Kickoff Aurora')}`,
        `projecto → ${ln(AURORA, 'App Aurora')}`,
      ])
      expect(getTrail(ctx, kept.trailId)).toEqual({
        id: kept.trailId,
        from: CAROL,
        fromLabel: 'Carolina Pires',
        to: AURORA,
        toLabel: 'App Aurora',
        stops: [CAROL, MEET, AURORA],
      })

      const file = serializeWorkspace(ctx.db)
      const heading = file.slice(file.indexOf('Carolina Pires → App Aurora'))
      expect(heading).toMatch(
        new RegExp(
          `^Carolina Pires → App Aurora\\n:PROPERTIES:\\n:ID: ${kept.trailId}\\n(?::CREATED: .*\\n)?(?::UPDATED: .*\\n)?` +
            `:KIND: trail\\n:FROM: \\[\\[id:${CAROL}\\]\\[Carolina Pires\\]\\]\\n:TO: \\[\\[id:${AURORA}\\]\\[App Aurora\\]\\]\\n:END:\\n` +
            `\\*+ from → \\[\\[id:${CAROL}\\]\\[Carolina Pires\\]\\]\\n`,
        ),
      )

      // The file reads back as the same trail.
      const again = open(file)
      try {
        expect(getTrail(again, kept.trailId)).toEqual(getTrail(ctx, kept.trailId))
        expect(serializeWorkspace(again.db)).toBe(file)
      } finally {
        again.db.close()
      }
    }))

  it('writes the rows the answer showed, character for character', () =>
    withCtx(async (ctx) => {
      const answer = await getTrailAnswer(ctx, CAROL, AURORA, null)
      const path = present(answer.paths[0])
      const kept = keepTrail(ctx, { from: CAROL, to: AURORA, path: { stops: path.stops, hops: path.hops } })
      expect(rowsUnder(ctx.db, kept.trailId)).toEqual(path.rows)
    }))

  it('reads a meaning hop with its score', () =>
    withCtx((ctx) => {
      const kept = keepTrail(ctx, {
        from: CAROL,
        to: ELSEWHERE,
        path: { stops: [CAROL, ELSEWHERE], hops: [{ kind: 'meaning', reason: 'close in meaning', score: 0.912 }] },
      })
      expect(rowsUnder(ctx.db, kept.trailId)[1]).toBe(`close in meaning 0.91 → ${ln(ELSEWHERE, 'somewhere else')}`)
    }))

  it('refuses a path that is not X to Y, and one whose stop has gone', () =>
    withCtx((ctx) => {
      expect(() => keepTrail(ctx, { from: DUARTE, to: AURORA, path: PATH })).toThrow(/not a path from X to Y/)
      expect(() => keepTrail(ctx, { from: CAROL, to: AURORA, path: { stops: PATH.stops, hops: [] } })).toThrow(/not a path from X to Y/)
      trashBlock(ctx, MEET)
      expect(() => keepTrail(ctx, { from: CAROL, to: AURORA, path: PATH })).toThrow(/a stop of this path is gone/)
    }))

  it('is listed as kept until its undo, and again after the redo', () =>
    withCtx((ctx) => {
      const kept = keepTrail(ctx, { from: CAROL, to: AURORA, path: PATH })
      expect(getKeptTrails(ctx, CAROL, AURORA).map((t) => [t.id, t.stops])).toEqual([[kept.trailId, PATH.stops]])
      undoPasteRows(ctx, kept.pasted.receipt)
      expect(getKeptTrails(ctx, CAROL, AURORA)).toEqual([])
      redoPasteRows(ctx, kept.pasted.receipt)
      expect(getKeptTrails(ctx, CAROL, AURORA).map((t) => t.id)).toEqual([kept.trailId])
    }))
})

describe('a kept trail', () => {
  it('follows a rename of its ends as a mention does, leaves a label of your own, and an undo puts it back', () =>
    withCtx((ctx) => {
      const kept = keepTrail(ctx, { from: CAROL, to: AURORA, path: PATH })
      ctx.db.prepare("UPDATE block_trails SET to_label = 'the app' WHERE block_id = ?").run(kept.trailId)
      updateBlock(ctx, CAROL, 'Carolina P. Pires', null, { labels: 'later' })
      updateBlock(ctx, AURORA, 'Aurora', null, { labels: 'later' })
      const receipt = present(settleLabels(ctx, CAROL))
      settleLabels(ctx, AURORA)
      expect(getTrail(ctx, kept.trailId)).toMatchObject({ fromLabel: 'Carolina P. Pires', toLabel: 'the app' })
      expect(receipt.trails).toEqual([{ id: kept.trailId, end: 'from', before: 'Carolina Pires', after: 'Carolina P. Pires' }])
      expect(serializeWorkspace(ctx.db)).toContain(`:FROM: ${ln(CAROL, 'Carolina P. Pires')}\n`)
      restoreLabels(ctx, receipt)
      expect(getTrail(ctx, kept.trailId)).toMatchObject({ fromLabel: 'Carolina Pires' })
    }))

  it('takes another path in place of its rows: a row goes to the Trash, a clone\'s place is lifted', () =>
    withCtx((ctx) => {
      const kept = keepTrail(ctx, { from: CAROL, to: AURORA, path: PATH })
      createPlacement(ctx, ELSEWHERE, kept.trailId, 'zz')
      const before = ctx.db.prepare('SELECT block_id FROM placements WHERE parent_id = ? ORDER BY position').pluck().all(kept.trailId) as string[]
      const replaced = replaceTrailPath(ctx, {
        trailId: kept.trailId,
        path: { stops: [CAROL, AURORA], hops: [{ kind: 'meaning', reason: 'close in meaning', score: 0.9 }] },
      })
      expect(replaced.removed.map((r) => [r.blockId, r.done.kind])).toEqual([
        [before[0], 'trashed'],
        [before[1], 'trashed'],
        [before[2], 'trashed'],
        [ELSEWHERE, 'detached'],
      ])
      expect(rowsUnder(ctx.db, kept.trailId)).toEqual([
        `from → ${ln(CAROL, 'Carolina Pires')}`,
        `close in meaning 0.90 → ${ln(AURORA, 'App Aurora')}`,
      ])
      // The clone's node stays where it lives.
      expect(rowsUnder(ctx.db, HOME)).toContain('somewhere else')
      expect(getTrail(ctx, kept.trailId)?.stops).toEqual([CAROL, AURORA])
      // Its question stays, so the path must still be X to Y.
      expect(() =>
        replaceTrailPath(ctx, { trailId: kept.trailId, path: { stops: [DUARTE, AURORA], hops: [{ kind: 'link', reason: 'mentions' }] } }),
      ).toThrow(/not a path from X to Y/)
    }))

  it('is copied with its question', () =>
    withCtx((ctx) => {
      const kept = keepTrail(ctx, { from: CAROL, to: AURORA, path: PATH })
      const placement = ctx.db.prepare('SELECT id FROM placements WHERE block_id = ?').pluck().get(kept.trailId) as string
      const copy = duplicateRows(ctx, { rows: [{ placementId: placement, blockId: kept.trailId }] })
      const copyId = present(copy.rows[0]).blockId
      expect(copyId).not.toBe(kept.trailId)
      expect(getTrail(ctx, copyId)).toEqual({ ...present(getTrail(ctx, kept.trailId)), id: copyId })
    }))

  it('is found by Kind: a trail', () =>
    withCtx(async (ctx) => {
      const kept = keepTrail(ctx, { from: CAROL, to: AURORA, path: PATH })
      const search = createBlock(ctx, 'trails', null, HOME, 'zz')
      const found = await executeSearchQuery(ctx, search.block.id, { filter: { kind: 'block-kind', is: 'trail' } })
      expect(found.map((r) => r.block.id).sort()).toEqual([HAND, kept.trailId].sort())
    }))
})

describe('a question a hand wrote', () => {
  it('keeps an end that is text and no link, and writes it back as it was', () =>
    withCtx((ctx) => {
      expect(getTrail(ctx, HAND)).toEqual({ id: HAND, from: null, fromLabel: 'the kickoff', to: DUARTE, toLabel: 'Duarte Vaz', stops: [] })
      expect(serializeWorkspace(ctx.db)).toContain(`:KIND: trail\n:FROM: the kickoff\n:TO: ${ln(DUARTE, 'Duarte Vaz')}\n`)
    }))
})

describe('the graph an answer walks', () => {
  it('leaves out the rows of a trail in the Trash, which the Trash takes with it', () =>
    withCtx(async (ctx) => {
      const kept = keepTrail(ctx, { from: CAROL, to: AURORA, path: PATH })
      const rows = ctx.db.prepare('SELECT block_id FROM placements WHERE parent_id = ?').pluck().all(kept.trailId) as string[]
      expect(rows).toHaveLength(3)
      trashBlock(ctx, kept.trailId)
      const graph = readTrailGraph(ctx)
      expect(rows.filter((id) => graph.edges.has(id) || graph.degree.has(id))).toEqual([])
    }))

  it('leaves a kept trail and its rows out, so asking again finds no path through it', () =>
    withCtx(async (ctx) => {
      const ids = async () => (await getTrailAnswer(ctx, CAROL, AURORA, null)).paths.map((p) => p.stops)
      const before = await ids()
      const kept = keepTrail(ctx, { from: CAROL, to: AURORA, path: PATH })
      expect(await ids()).toEqual(before)
      // A node placed under the trail as a clone keeps its place in the graph.
      createPlacement(ctx, ELSEWHERE, kept.trailId, 'zz')
      expect((await getTrailAnswer(ctx, ELSEWHERE, CAROL, null)).none).toBe('no-path')
    }))
})
