// The Template rows a calendar node draws from no block (backlog #1586,
// docs/plans/calendar-tags.md, part 3): a day draws the rows of its level's
// tag's Template and writes none; a gesture on one makes its copy, which
// writes the day; its undo takes the copy and the day's heading back; a copy
// deleted is kept out of the day in `:TEMPLATE_DELETED:`. After each, the
// index is the one a load of the files builds.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { applyOutlineOps, dayBlockId, drawnRowMade, generateKeyBetween, newBlockId, present, type DrawnOp, type DrawnTemplate } from '@aleph/shared'
import { graphDiff, graphOf, writeFolderText } from './org-sync/test-support.js'
import { getOrCreateDate } from './services/calendar-dates.js'
import { createBlock } from './services/block-edits.js'
import { getChildren } from './services/child-rows.js'
import { deleteRendering } from './services/delete-rendering.js'
import { drawnSearchResults, drawnTemplateOf } from './services/drawn-template.js'
import { applyOutlineEdit } from './services/outline-edit.js'
import { executeSearchQuery } from './services/search.js'
import { getSearchQuery } from './services/search-queries.js'
import { addTag } from './services/tag-edits.js'
import { setTagExtends } from './services/tag-extends.js'
import type { Ctx } from './services/context.js'
import { seeded } from '../../test-support/writer-workspace.js'
import { createWorkspaceSession } from './workspace-session.js'
import { writeWorkspaceSettings } from './workspace-settings.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const STAMP = '[2026-09-20 Sun 09:00]'
const h = (lvl: number, title: string, id: string, extra = '') => `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const ENTRY_TAG = 'fa000000-0000-4000-a000-000000000001'
const BASE_TAG = 'fa000000-0000-4000-a000-000000000002'
const FIRST = 'fe000000-0000-4000-a000-000000000004'
const UNDER_FIRST = 'fe000000-0000-4000-a000-000000000005'
const SECOND = 'fe000000-0000-4000-a000-000000000006'
const BASE_ROW = 'fe000000-0000-4000-a000-000000000008'

// #entry's Template: "What happened" with "Who was there" under it, then "Tomorrow". #base's: "Weather".
const ORG =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
  h(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  h(3, 'entry', ENTRY_TAG) +
  h(4, 'Template', 'fe000000-0000-4000-a000-000000000003', ':KIND: template\n') +
  h(5, 'What happened', FIRST) +
  h(6, 'Who was there', UNDER_FIRST) +
  h(5, 'Tomorrow', SECOND) +
  h(3, 'base', BASE_TAG) +
  h(4, 'Template', 'fe000000-0000-4000-a000-000000000007', ':KIND: template\n') +
  h(5, 'Weather', BASE_ROW) +
  h(2, 'Properties', '00000000-0000-0000-0000-000000000005')

let root: string
let folder: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-drawn-template-'))
  folder = join(root, 'workspace')
  mkdirSync(folder, { recursive: true })
  writeFolderText(folder, ORG)
  writeWorkspaceSettings(folder, { calendarTags: { year: null, month: null, day: ENTRY_TAG } })
})

afterEach(() => {
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

/** A session on the folder, `act` run in it, then closed: its save lands as the session's own does. */
function inSession<T>(act: (ctx: Ctx) => T, opts?: { rebuild: true }): T {
  const s = createWorkspaceSession(join(root, 'app'), 'build-1')
  s.open({ path: join(folder, 'home.org'), dir: folder, status: 'ready' as const }, opts)
  try {
    return act(present(s.getCtx()))
  } finally {
    s.close()
  }
}

const DAY = dayBlockId(2026, 9, 25)
const theDay = (ctx: Ctx) => getOrCreateDate(ctx, 2026, 9, 25).dayId

function calendarText(): string {
  const dir = join(folder, 'calendar')
  if (!existsSync(dir)) return ''
  return readdirSync(dir)
    .map((f) => readFileSync(join(dir, f), 'utf8'))
    .join('\n')
}

function expectIndexIsALoad(): void {
  const kept = inSession((ctx) => graphOf(ctx.db))
  const built = inSession((ctx) => graphOf(ctx.db), { rebuild: true })
  expect(graphDiff(kept, built)).toBe('')
}

/** What a day draws: each row's source and text, under the node or under another drawn row's source. */
function drawnOf(ctx: Ctx, nodeId: string): string[] {
  const drawn = present(drawnTemplateOf(ctx, nodeId))
  const sourceOf = new Map(drawn.rows.map((r) => [r.row.block.id, r.sourceId]))
  return drawn.rows.map((r) => {
    const parent = present(r.row.placement.parentId)
    return `${r.row.block.content} < ${parent === nodeId ? 'node' : (sourceOf.get(parent) ?? parent)}`
  })
}

/** The op that makes `sourceId`'s drawn row its copy, as a window sends it. */
function drawnOp(drawn: DrawnTemplate, sourceId: string, parentId: string, at = Date.now()): DrawnOp {
  const row = present(drawn.rows.find((r) => r.sourceId === sourceId)).row
  return {
    kind: 'drawn',
    nodeId: drawn.nodeId,
    sourceId,
    blockId: newBlockId(at),
    placementId: crypto.randomUUID(),
    parentId,
    position: row.placement.position,
    at,
  }
}

describe('the Template rows a day draws (#1586, part 3)', () => {
  it('draws every row where its copy would stand, and writes nothing', () => {
    inSession((ctx) => {
      const id = theDay(ctx)
      expect(id).toBe(DAY)
      expect(drawnOf(ctx, id)).toEqual(['What happened < node', `Who was there < ${FIRST}`, 'Tomorrow < node'])
      const rows = present(drawnTemplateOf(ctx, id)).rows
      // In the Template's order, as the copying places them.
      expect(present(rows[0]).row.placement.position < present(rows[2]).row.placement.position).toBe(true)
      // The read is rolled back: the day holds no row, and no block was made.
      expect(getChildren(ctx, id)).toEqual([])
      expect(ctx.db.prepare('SELECT COUNT(*) FROM blocks WHERE template_source_id IS NOT NULL').pluck().get()).toBe(0)
    })
    expect(calendarText()).toBe('')
    expectIndexIsALoad()
  })

  it('draws nothing on a node no level tags, on a month or a year, or on a day that carries the tag as its own', () => {
    writeWorkspaceSettings(folder, { calendarTags: { year: ENTRY_TAG, month: ENTRY_TAG, day: ENTRY_TAG } })
    inSession((ctx) => {
      expect(drawnTemplateOf(ctx, ENTRY_TAG)).toBeNull()
      const { dayId: id, monthId, yearId } = getOrCreateDate(ctx, 2026, 9, 25)
      // A row straight under a year or a month would read as a month or a day.
      expect(ctx.db.prepare('SELECT COUNT(*) FROM block_tags WHERE implied = 1 AND block_id IN (?, ?)').pluck().get(monthId, yearId)).toBe(2)
      expect(drawnTemplateOf(ctx, monthId)).toBeNull()
      expect(drawnTemplateOf(ctx, yearId)).toBeNull()
      addTag(ctx, id, 'entry')
      expect(drawnTemplateOf(ctx, id)).toBeNull()
      // Its own tag copies the Template for good.
      expect(getChildren(ctx, id).map((r) => r.block.content)).toEqual(['What happened', 'Tomorrow'])
    })
  })

  it('makes the copy a gesture names, writes the day with it, and draws the rest around it', () => {
    let made = ''
    inSession((ctx) => {
      const id = theDay(ctx)
      const drawn = present(drawnTemplateOf(ctx, id))
      const op = drawnOp(drawn, SECOND, id)
      made = op.blockId
      applyOutlineEdit(ctx, { ops: [op, { kind: 'text', blockId: op.blockId, content: 'Tomorrow: call the plumber', before: 'Tomorrow', at: op.at }] })
      expect(getChildren(ctx, id).map((r) => `${r.block.id === made ? 'copy' : 'other'}: ${r.block.content}`)).toEqual(['copy: Tomorrow: call the plumber'])
      // The row before it in the Template is still drawn, ahead of the copy.
      const after = present(drawnTemplateOf(ctx, id))
      expect(drawnOf(ctx, id)).toEqual(['What happened < node', `Who was there < ${FIRST}`])
      expect(present(after.rows[0]).row.placement.position < present(getChildren(ctx, id)[0]).placement.position).toBe(true)
    })
    const text = calendarText()
    expect(text).toContain('Tomorrow: call the plumber')
    expect(text).toContain(`:TEMPLATE_SOURCE: ${SECOND}`)
    expect(text).not.toContain('What happened')
    // The day's heading carries no tag.
    expect(text).not.toMatch(/:entry:/)
    expectIndexIsALoad()
    // A load draws the same rows, and copies none.
    inSession(
      (ctx) => {
        expect(drawnOf(ctx, DAY)).toEqual(['What happened < node', `Who was there < ${FIRST}`])
      },
      { rebuild: true },
    )
  })

  it('reads the copy back as the window landed it (P4): the drawn row, made at the edit’s time', () => {
    inSession((ctx) => {
      const id = theDay(ctx)
      const drawn = present(drawnTemplateOf(ctx, id))
      const above = drawnOp(drawn, FIRST, id, 1_797_000_000_000)
      const under = drawnOp(drawn, UNDER_FIRST, above.blockId, 1_797_000_000_000)
      // The rows as the window holds them: under its own ids, the row under the first under the first's.
      const mine = new Map([
        [FIRST, above],
        [UNDER_FIRST, under],
      ])
      const rows = new Map(
        drawn.rows.flatMap(({ sourceId, row }) => {
          const op = mine.get(sourceId)
          if (op === undefined) return []
          const held = {
            ...row,
            block: { ...row.block, id: op.blockId },
            placement: { ...row.placement, id: op.placementId, blockId: op.blockId, parentId: op.parentId },
          }
          return [[op.placementId, drawnRowMade(held, op.at)] as const]
        }),
      )
      const landed = applyOutlineOps(
        new Map([
          [id, getChildren(ctx, id)],
          [above.blockId, []],
        ]),
        [above, under],
        rows,
      )
      applyOutlineEdit(ctx, { ops: [above, under] })
      expect(getChildren(ctx, id)).toEqual(landed.get(id))
      expect(getChildren(ctx, above.blockId)).toEqual(landed.get(above.blockId))
    })
  })

  it('makes a row under a drawn row once the row above it is made, in one edit', () => {
    inSession((ctx) => {
      const id = theDay(ctx)
      const drawn = present(drawnTemplateOf(ctx, id))
      const above = drawnOp(drawn, FIRST, id)
      const under = drawnOp(drawn, UNDER_FIRST, above.blockId)
      // Alone, the row under has nothing to stand on.
      expect(() => applyOutlineEdit(ctx, { ops: [under] })).toThrow(/somewhere else/)
      applyOutlineEdit(ctx, { ops: [above, under] })
      expect(getChildren(ctx, id).map((r) => r.block.content)).toEqual(['What happened'])
      expect(getChildren(ctx, above.blockId).map((r) => r.block.content)).toEqual(['Who was there'])
      expect(drawnOf(ctx, id)).toEqual(['Tomorrow < node'])
      // A second copy of the same row is refused.
      expect(() => applyOutlineEdit(ctx, { ops: [drawnOp(drawn, FIRST, id)] })).toThrow(/already/)
    })
    expectIndexIsALoad()
  })

  it('takes the copy and the day’s heading back on the undo of its making', () => {
    inSession((ctx) => {
      const id = theDay(ctx)
      const op = drawnOp(present(drawnTemplateOf(ctx, id)), FIRST, id)
      applyOutlineEdit(ctx, { ops: [op] })
      // The undo of a row's making, as the window sends it.
      applyOutlineEdit(ctx, { ops: [{ kind: 'trash', blockId: op.blockId, placementId: op.placementId, parentId: id, made: true }] })
      expect(getChildren(ctx, id)).toEqual([])
      expect(drawnOf(ctx, id)).toEqual(['What happened < node', `Who was there < ${FIRST}`, 'Tomorrow < node'])
      expect(ctx.db.prepare('SELECT COUNT(*) FROM block_template_declines').pluck().get()).toBe(0)
    })
    expect(calendarText()).toBe('')
    expectIndexIsALoad()
  })

  it('keeps a deleted copy out of the day in :TEMPLATE_DELETED:, and draws it no more', () => {
    inSession((ctx) => {
      const id = theDay(ctx)
      const op = drawnOp(present(drawnTemplateOf(ctx, id)), FIRST, id)
      applyOutlineEdit(ctx, { ops: [op] })
      deleteRendering(ctx, op.placementId)
      expect(drawnOf(ctx, id)).toEqual(['Tomorrow < node'])
    })
    const text = calendarText()
    expect(text).toContain(':TEMPLATE_DELETED:')
    expect(text).toContain(`[[id:${FIRST}][What happened]]`)
    expectIndexIsALoad()
    inSession(
      (ctx) => {
        expect(drawnOf(ctx, DAY)).toEqual(['Tomorrow < node'])
      },
      { rebuild: true },
    )
  })

  it('draws the rows of the tags its level’s tag extends, each marked with its own tag', () => {
    inSession((ctx) => {
      setTagExtends(ctx, ENTRY_TAG, ['base'])
      const id = theDay(ctx)
      const drawn = present(drawnTemplateOf(ctx, id))
      expect(drawn.rows.map((r) => `${r.row.block.content} #${r.row.block.templateTag ?? ''}`).sort()).toEqual([
        'Tomorrow #entry',
        'Weather #base',
        'What happened #entry',
        'Who was there #entry',
      ])
      // No two rows of the day share a position.
      const top = drawn.rows.filter((r) => r.row.placement.parentId === id).map((r) => r.row.placement.position)
      expect(new Set(top).size).toBe(top.length)
      const op = drawnOp(drawn, BASE_ROW, id)
      applyOutlineEdit(ctx, { ops: [op] })
      expect(ctx.db.prepare('SELECT template_tag FROM blocks WHERE id = ?').pluck().get(op.blockId)).toBe('base')
    })
    expectIndexIsALoad()
  })
  // The walk (docs/engine.md, Row gestures at the key): over four days, a
  // drawn row made with the rows the window's rule sends ahead of it, a copy
  // deleted, a making undone and a row of the day's own added, in a seeded
  // order. After each step the copy reads back as the window landed it, and
  // every Template row of a day is in one state: drawn, made, or kept out.
  it('holds over a walk of makings, deletes, undos and rows of the day’s own', () => {
    const random = seeded(0xd4a3)
    const pick = <T>(of: readonly T[]): T => present(of[Math.floor(random() * of.length)])
    const TOP = [FIRST, SECOND]
    inSession((ctx) => {
      const days = [21, 22, 23, 24].map((d) => getOrCreateDate(ctx, 2026, 9, d).dayId)
      // Each day's copies, by Template row: the op that made it.
      const made = new Map<string, Map<string, DrawnOp>>(days.map((d) => [d, new Map()]))
      const declined = new Map<string, Set<string>>(days.map((d) => [d, new Set()]))
      const counts = { made: 0, deleted: 0, undone: 0, own: 0, nothing: 0 }
      // Where a copy read back differently from what the window landed.
      const drift: string[] = []
      for (let step = 0; step < 160; step++) {
        const day = pick(days)
        const mine = present(made.get(day))
        const out = present(declined.get(day))
        const drawn = drawnTemplateOf(ctx, day)
        const at = 1_797_000_000_000 + step
        const roll = random()
        if (roll < 0.45) {
          if (drawn === null || drawn.rows.length === 0) {
            counts.nothing++
            continue
          }
          // The window's rule: the row, the drawn row it stands under, and the drawn rows above it in its list.
          const target = pick(drawn.rows)
          const sourceOf = new Map(drawn.rows.map((r) => [r.row.block.id, r.sourceId]))
          const order: string[] = []
          const add = (sourceId: string, above: boolean): void => {
            if (order.includes(sourceId)) return
            const row = present(drawn.rows.find((r) => r.sourceId === sourceId)).row
            const parentSource = sourceOf.get(present(row.placement.parentId))
            if (parentSource !== undefined) add(parentSource, above)
            if (above) {
              for (const r of drawn.rows) {
                if (r.row.placement.parentId === row.placement.parentId && r.row.placement.position < row.placement.position) add(r.sourceId, false)
              }
            }
            if (!order.includes(sourceId)) order.push(sourceId)
          }
          add(target.sourceId, true)
          const ops: DrawnOp[] = []
          const rows = new Map<string, ReturnType<typeof drawnRowMade>>()
          for (const sourceId of order) {
            const row = present(drawn.rows.find((r) => r.sourceId === sourceId)).row
            const parentSource = sourceOf.get(present(row.placement.parentId))
            const parentId = parentSource === undefined ? present(row.placement.parentId) : present(ops.find((o) => o.sourceId === parentSource)).blockId
            const op = drawnOp(drawn, sourceId, parentId, at)
            ops.push(op)
            const held = { ...row, block: { ...row.block, id: op.blockId }, placement: { ...row.placement, id: op.placementId, blockId: op.blockId, parentId } }
            rows.set(op.placementId, drawnRowMade(held, at))
          }
          const parents = [...new Set(ops.map((o) => o.parentId))]
          const landed = applyOutlineOps(new Map(parents.map((id) => [id, ops.some((o) => o.blockId === id) ? [] : getChildren(ctx, id)])), ops, rows)
          applyOutlineEdit(ctx, { ops })
          for (const id of parents)
            if (!isDeepStrictEqual(getChildren(ctx, id), landed.get(id))) drift.push(`step ${step}: the rows under ${id} differ from the window's landing`)
          for (const op of ops) mine.set(op.sourceId, op)
          counts.made++
        } else if (roll < 0.65) {
          // A copy deleted, with what stands under it: the day keeps it out.
          const tops = TOP.filter((id) => mine.has(id))
          if (tops.length === 0) {
            counts.nothing++
            continue
          }
          const sourceId = pick(tops)
          deleteRendering(ctx, present(mine.get(sourceId)).placementId)
          mine.delete(sourceId)
          out.add(sourceId)
          if (sourceId === FIRST) mine.delete(UNDER_FIRST)
          counts.deleted++
        } else if (roll < 0.8) {
          // The undo of a making: the row is drawn again. A row holding a copy under it goes after that one.
          const leaves = [...mine.keys()].filter((id) => id !== FIRST || !mine.has(UNDER_FIRST))
          if (leaves.length === 0) {
            counts.nothing++
            continue
          }
          const sourceId = pick(leaves)
          const op = present(mine.get(sourceId))
          applyOutlineEdit(ctx, { ops: [{ kind: 'trash', blockId: op.blockId, placementId: op.placementId, parentId: op.parentId, made: true }] })
          mine.delete(sourceId)
          counts.undone++
        } else {
          // A row of the day's own, somewhere among what it holds and draws.
          const held = [
            ...getChildren(ctx, day).map((r) => r.placement.position),
            ...(drawn?.rows ?? []).filter((r) => r.row.placement.parentId === day).map((r) => r.row.placement.position),
          ].sort()
          const i = Math.floor(random() * (held.length + 1))
          createBlock(ctx, `own ${step}`, null, day, generateKeyBetween(held[i - 1] ?? null, held[i] ?? null))
          counts.own++
        }
        // Every Template row of the day: drawn, made, or kept out; a row under a deleted row is none of them.
        const now = drawnTemplateOf(ctx, day)
        const drawnNow = new Set((now?.rows ?? []).map((r) => r.sourceId))
        for (const sourceId of [FIRST, UNDER_FIRST, SECOND]) {
          const states = [drawnNow.has(sourceId), mine.has(sourceId), out.has(sourceId) || (sourceId === UNDER_FIRST && out.has(FIRST))].filter(Boolean)
          expect(states, `step ${step}: ${sourceId} on ${day}`).toHaveLength(1)
        }
        // No drawn row shares a position with a row of its list.
        for (const r of now?.rows ?? []) {
          const beside = getChildren(ctx, present(r.row.placement.parentId)).map((x) => x.placement.position)
          expect(beside, `step ${step}: a drawn row's position`).not.toContain(r.row.placement.position)
        }
      }
      expect(drift).toEqual([])
      // The walk met each kind.
      for (const [kind, n] of Object.entries(counts)) expect(n, kind).toBeGreaterThan(5)
    })
    expectIndexIsALoad()
  })
})

// A search in the day's Template (part 4): drawn like any row, its query the
// Template search's, its results run whole while it is looked at and kept
// nowhere; the copy a change makes is a search node of the day's own, kept
// like any other.
describe('a search row a day draws (#1586, part 4)', () => {
  const SEARCH = 'fe000000-0000-4000-a000-000000000009'
  const QUERY = { filter: { kind: 'text', text: 'plumber' } } as const
  const WITH_SEARCH = ORG.replace(
    h(2, 'Home', '00000000-0000-0000-0000-000000000008'),
    h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
      h(3, 'Call the plumber', 'fb000000-0000-4000-a000-000000000001') +
      h(3, 'The plumber’s invoice', 'fb000000-0000-4000-a000-000000000002') +
      h(3, 'Water the plants', 'fb000000-0000-4000-a000-000000000003'),
  ).replace(h(5, 'Tomorrow', SECOND), h(5, 'Tomorrow', SECOND) + h(5, 'Plumbing', SEARCH, `:KIND: search\n:QUERY: ${JSON.stringify(QUERY)}\n`))

  it('draws the search with the Template’s query, runs it whole for the day, and keeps nothing', async () => {
    writeFolderText(folder, WITH_SEARCH)
    const s = createWorkspaceSession(join(root, 'app'), 'build-1')
    s.open({ path: join(folder, 'home.org'), dir: folder, status: 'ready' as const })
    try {
      const ctx = present(s.getCtx())
      const id = theDay(ctx)
      const drawn = present(drawnTemplateOf(ctx, id))
      const search = present(drawn.rows.find((r) => r.sourceId === SEARCH))
      expect(search.row.block.kind).toBe('search')
      expect(search.query).toEqual(QUERY)
      expect(drawn.rows.filter((r) => r.query !== undefined)).toHaveLength(1)
      const keeper = vi.spyOn(present(ctx.searches), 'ids')
      const results = await drawnSearchResults(ctx, SEARCH, id, id, present(search.query))
      expect(results.map((r) => r.block.content).sort()).toEqual(['Call the plumber', 'The plumber’s invoice'])
      // Run whole, with no result kept for it, and nothing written.
      expect(keeper).not.toHaveBeenCalled()
      expect(present(ctx.searches).heldCount(SEARCH)).toBeNull()
      expect(getChildren(ctx, id)).toEqual([])

      // Its copy is a search node of the day's own, with the query, kept like any other.
      const op = drawnOp(drawn, SEARCH, id)
      applyOutlineEdit(ctx, { ops: [op] })
      expect(getSearchQuery(ctx, op.blockId)).toEqual(QUERY)
      const own = await executeSearchQuery(ctx, op.blockId, QUERY)
      expect(own.map((r) => r.block.content).sort()).toEqual(['Call the plumber', 'The plumber’s invoice'])
      expect(keeper).toHaveBeenCalledOnce()
      expect(present(drawnTemplateOf(ctx, id)).rows.map((r) => r.sourceId)).not.toContain(SEARCH)
    } finally {
      s.close()
    }
    const text = calendarText()
    expect(text).toContain(':KIND: search')
    expect(text).toContain(`:TEMPLATE_SOURCE: ${SEARCH}`)
    expectIndexIsALoad()
  })
})
