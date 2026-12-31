// Rows the window holds where they were made (macedotavares/aleph-backlog#2153),
// as the lists' reads take them: in a list read whole and in one whose order
// is kept, at every window of it, in a grouped list, and under a filter. And
// the gestures that make a row at the key in a list a view orders, walked as
// `outline-edit.test.ts` walks them in lists in your order: the window's
// landing equals the read after it, whole and by windows of three rows.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import {
  applyOutlineOps,
  generateKeyBetween,
  holdRows,
  NO_VIEW,
  present,
  rowsEdit,
  splitEdit,
  viewPlaces,
  type BlockView,
  type BlockWithPlacement,
  type FilterNode,
  type HeldRows,
  type HeldRun,
  type ListAt,
  type MadeBeside,
} from '@aleph/shared'
import { gapAt, inFile, plainRow } from '../../../src/lib/file-order.js'
import { shiftTabAtKey, tabAtKey } from '../../../src/lib/moved-rows.js'
import { landViewed } from '../../../src/lib/viewed-landing.js'
import { DONE, HOME, SOURCE, STATUS, TODO, seeded } from '../../../test-support/writer-workspace.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { createBlock } from './block-edits.js'
import { addPropertyValue } from './block-properties.js'
import type { Ctx } from './context.js'
import { ListFilters } from './list-filter.js'
import { applyOutlineEdit } from './outline-edit.js'
import { ListKeeper } from './list-kept.js'
import { readChildrenWindow, readListWindows } from './list-window.js'
import { positionAfterLast } from './positions.js'
import { fieldRowId } from './tag-fields.js'
import { setTaskState } from './task-state.js'
import { setBlockView } from './views.js'

let dir: string
let db: Database
let ctx: Ctx
let list: string

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-list-held-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
  ctx = { db, requestOrgSync: () => {}, lists: new ListKeeper({ from: 0, orders: null }), filters: new ListFilters() }
  list = add('Fruit', HOME)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** A row, the kept filters built again with it, as a change set does. */
function add(text: string, parent = list): string {
  ctx.filters = new ListFilters()
  return createBlock(ctx, text, null, parent, positionAfterLast(db, parent)).block.id
}
const setStatus = (row: string, status: string) => addPropertyValue(ctx, { id: fieldRowId(row, STATUS), blockId: row, propertyId: STATUS }, 'x', status)
const byText: BlockView = { ...NO_VIEW, sort: { by: 'text', propertyId: null, desc: false } }

/** The list's rows shown, as text, with `held`. */
async function shown(held: HeldRows[] = [], at: ListAt = { index: 0 }, count = 50): Promise<string[]> {
  const [window] = await readListWindows(ctx, [{ parentId: list, at, count, within: [[list]] }], held)
  return present(window).rows.map((row) => row.block.content)
}

/** `ids` held beside a row of the list as it reads now. */
function hold(ids: string[], beside: MadeBeside): HeldRows {
  const window = readChildrenWindow(ctx, { parentId: list, at: { index: 0 }, count: 50, within: [[list]] })
  return { parentId: list, placing: window.placing ?? null, runs: holdRows([], ids, beside, window.rows) }
}

describe('rows held in a list a view orders', () => {
  it.each([
    ['read whole', false],
    ['kept', true],
  ])('stand where they were made, at every window of a list %s', async (_, kept) => {
    if (!kept) delete ctx.lists
    for (const text of ['pear', 'fig', 'apple', 'quince']) add(text)
    setBlockView(ctx, list, byText)
    const made = [add('zucchini'), add('banana')]
    const held = [hold(made, { after: present(readChildrenWindow(ctx, { parentId: list, at: { index: 1 }, count: 1 }).rows[0]).block.id })]
    expect(await shown()).toEqual(['apple', 'banana', 'fig', 'pear', 'quince', 'zucchini'])
    const order = ['apple', 'zucchini', 'banana', 'fig', 'pear', 'quince']
    held[0] = hold(made, { after: present(readChildrenWindow(ctx, { parentId: list, at: { index: 0 }, count: 1 }).rows[0]).block.id })
    expect(await shown(held)).toEqual(order)
    for (let start = 0; start < order.length; start++) {
      for (let count = 1; count <= order.length; count++) expect(await shown(held, { index: start }, count)).toEqual(order.slice(start, start + count))
    }
    const [whole] = await readListWindows(ctx, [{ parentId: list, at: { index: 0 }, count: 50, within: [[list]] }], held)
    expect(present(whole).rows.map((row) => row.view?.rank)).toEqual([0, 1, 2, 3, 4, 5])
    for (const [i, row] of present(whole).rows.entries()) {
      expect(await shown(held, { after: row.placement.id, index: 0 }, 2)).toEqual(order.slice(i + 1, i + 3))
      expect(await shown(held, { from: row.placement.id, index: 0 }, 2)).toEqual(order.slice(i, i + 2))
      expect(await shown(held, { around: row.block.id, index: 0, block: true }, 1)).toEqual([order[i]])
    }
  })

  it.each([
    ['read whole', false],
    ['kept', true],
  ])('stand in the group they were made in, in a numbered list %s', async (_, kept) => {
    if (!kept) delete ctx.lists
    for (const [text, status] of [
      ['pear', TODO],
      ['fig', DONE],
      ['apple', TODO],
    ] as const)
      setStatus(add(text), status)
    setBlockView(ctx, list, { ...NO_VIEW, groupPropertyId: STATUS, numbered: true })
    const before = readChildrenWindow(ctx, { parentId: list, at: { index: 0 }, count: 50, within: [[list]] }).rows
    expect(before.map((row) => row.block.content)).toEqual(['pear', 'apple', 'fig'])
    const held = [hold([add('new')], { after: present(before[0]).block.id })]
    const [window] = await readListWindows(ctx, [{ parentId: list, at: { index: 0 }, count: 50, within: [[list]] }], held)
    expect(present(window).rows.map((row) => [row.block.content, row.view?.group?.nodeId, row.view?.headed, row.view?.groupAt])).toEqual([
      ['pear', TODO, true, 0],
      ['new', TODO, undefined, 1],
      ['apple', TODO, undefined, 2],
      ['fig', DONE, true, 0],
    ])
    const [last] = await readListWindows(ctx, [{ parentId: list, at: { index: 2 }, count: 1, within: [[list]] }], held)
    expect(present(last).rows.map((row) => [row.block.content, row.view?.headed, row.view?.groupAt])).toEqual([['apple', undefined, 2]])
  })

  it('go to the view once it is another one, and leave with a view that hides them', async () => {
    for (const text of ['pear', 'apple']) add(text)
    setBlockView(ctx, list, byText)
    const made = add('zucchini')
    const held = [hold([made], { after: present(readChildrenWindow(ctx, { parentId: list, at: { index: 0 }, count: 1 }).rows[0]).block.id })]
    expect(await shown(held)).toEqual(['apple', 'zucchini', 'pear'])
    setBlockView(ctx, list, { ...NO_VIEW, sort: { by: 'text', propertyId: null, desc: true } })
    expect(await shown(held)).toEqual(['zucchini', 'pear', 'apple'])
    setBlockView(ctx, list, { ...byText, hideDone: true })
    const again = [hold([made], { after: present(readChildrenWindow(ctx, { parentId: list, at: { index: 0 }, count: 1 }).rows[0]).block.id })]
    expect(await shown(again)).toEqual(['apple', 'zucchini', 'pear'])
    setTaskState(ctx, made, 'done')
    delete ctx.lists
    expect(await shown(again)).toEqual(['apple', 'pear'])
  })

  it('come with the positions beside each row in the file, and the first and last', () => {
    for (const text of ['pear', 'fig', 'apple', 'quince', 'date']) add(text)
    setBlockView(ctx, list, byText)
    const position = (text: string) =>
      db
        .prepare('SELECT p.position FROM placements p JOIN blocks b ON b.id = p.block_id WHERE p.parent_id = ? AND b.content = ?')
        .pluck()
        .get(list, text) as string
    const window = readChildrenWindow(ctx, { parentId: list, at: { index: 0 }, count: 1, within: [[list]] })
    expect(window.hidden).toEqual(['pear', 'fig', 'quince', 'date'].map(position))
    expect(readChildrenWindow(ctx, { parentId: list, at: { index: 0 }, count: 5, within: [[list]] }).hidden).toEqual([])
  })
})

describe('rows held in a filtered list', () => {
  const filter: FilterNode = { kind: 'text', text: 'pear' }

  it('show whatever the filter says of them, each once and counted', async () => {
    const [pear] = [add('pear'), add('apple')]
    setBlockView(ctx, list, { ...NO_VIEW, where: { filter } })
    expect(await shown()).toEqual(['pear'])
    await shown()
    const window = readChildrenWindow(ctx, { parentId: list, at: { index: 0 }, count: 50, within: [[list]] })
    const made = add('zucchini')
    const held: HeldRows[] = [{ parentId: list, placing: window.placing ?? null, runs: holdRows([], [made], { after: pear }, window.rows) }]
    expect(held[0]?.placing?.filter).toContain(list)
    expect(await shown(held)).toEqual(['pear', 'zucchini'])
    // One made under a row the filter shows, and its parents up to the list.
    const inside = add('seed', pear)
    const under: HeldRows = { parentId: pear, placing: null, runs: holdRows([], [inside], { end: 'first' }, []) }
    const [rows, seeds] = await readListWindows(
      ctx,
      [
        { parentId: list, at: { index: 0 }, count: 50, within: [[list]] },
        { parentId: pear, at: { index: 0 }, count: 50, within: [[list, pear]] },
      ],
      [...held, under],
    )
    expect(present(rows).rows[0]?.facts?.children).toBe(1)
    expect(present(seeds).rows.map((row) => row.block.content)).toEqual(['seed'])
    // Under another filter they go by what it says.
    setBlockView(ctx, list, { ...NO_VIEW, where: { filter: { kind: 'text', text: 'apple' } } })
    ctx.filters = new ListFilters()
    expect(await shown(held)).toEqual(['apple'])
  })
})

describe('a row Tab or Shift+Tab brings into a list a view orders', () => {
  it.each([
    ['sorted', byText],
    ['sorted and grouped', { ...byText, groupPropertyId: STATUS, numbered: true }],
  ] as const)('%s: stands where the key put it, landed as the next read shows it, one after another', async (_, view) => {
    ctx = { db, requestOrgSync: () => {} }
    const random = seeded(2153)
    for (const text of ['pear', 'fig', 'apple', 'quince', 'date']) setStatus(add(text), random() < 0.5 ? TODO : DONE)
    setBlockView(ctx, list, view)
    let runs: HeldRun[] = []
    const read = async (parentId: string) => {
      const held: HeldRows[] = runs.length === 0 ? [] : [{ parentId: list, placing: null, runs }]
      return present((await readListWindows(ctx, [{ parentId, at: { index: 0 }, count: 50, within: [[parentId]] }], held))[0]).rows
    }
    const asDrawn = (rows: readonly BlockWithPlacement[]) =>
      rows.map((r) => [r.block.content, r.view?.rank, r.view?.group?.key, r.view?.headed, r.view?.groupAt])
    for (let step = 0; step < 30; step++) {
      const shown = await read(list)
      const out = random() < 0.6
      const beside = present(shown[Math.floor(random() * shown.length)])
      const from = out ? beside.block.id : HOME
      const id = add(`${out ? 'out' : 'in'} ${step}`, from)
      const source = await read(from)
      const row = present(source.find((r) => r.block.id === id))
      const hidden = () => []
      const target = present((await read(HOME)).find((r) => r.block.id === list))
      const made = present(
        out
          ? shiftTabAtKey(row, beside, { outer: shown, empties: false, unwrap: undefined, ahead: undefined, hidden })
          : tabAtKey(row, target, { own: shown, wrapper: undefined, ahead: undefined, hidden }),
      )
      const before = new Map([
        [list, shown],
        [from, source],
      ])
      const [held] = made.hold
      runs = holdRows(runs, present(held?.ids), present(held).beside, shown)
      const landed = viewPlaces(
        present(landViewed(applyOutlineOps(before, made.edit.ops), before, made.edit.ops, (key) => (key === list ? runs : [])).get(list)),
      )
      applyOutlineEdit(ctx, made.edit)
      expect(asDrawn(landed)).toEqual(asDrawn(await read(list)))
      const at = landed.findIndex((r) => r.block.id === id)
      expect(at).toBe(out ? landed.findIndex((r) => r.block.id === beside.block.id) + 1 : landed.length - 1)
    }
  })
})

describe('a row made at the key in a list a view orders', () => {
  const WALKED: BlockView[] = [
    byText,
    { ...NO_VIEW, sort: { by: 'edited', propertyId: null, desc: true } },
    { ...NO_VIEW, sort: { by: 'text', propertyId: null, desc: true }, groupPropertyId: STATUS, numbered: true },
  ]

  it.each([
    [0, 50],
    [1, 50],
    [2, 50],
    [0, 3],
    [1, 3],
    [2, 3],
  ])('view %i, read %i rows at a time: right after its row in the file, and on screen where the next read shows it', async (which, count) => {
    // Sorted at each read: a kept order takes the change sets a session drains.
    ctx = { db, requestOrgSync: () => {} }
    const random = seeded(2153 + which)
    let at = 1_800_000_000_000
    let last: string | null = null
    for (const text of ['pear', 'fig', 'apple', 'quince', 'date', 'medlar', 'lime', 'plum']) {
      last = generateKeyBetween(last, null)
      const id = createBlock(ctx, text, null, list, last).block.id
      if (random() < 0.7) setStatus(id, random() < 0.5 ? TODO : DONE)
    }
    setBlockView(ctx, list, present(WALKED[which]))
    let runs: HeldRun[] = []
    const read = async (start: number, take: number) => {
      const held: HeldRows[] = runs.length === 0 ? [] : [{ parentId: list, placing: null, runs }]
      return present((await readListWindows(ctx, [{ parentId: list, at: { index: start }, count: take, within: [[list]] }], held))[0])
    }
    const inTheFile = () => db.prepare('SELECT block_id FROM placements WHERE parent_id = ? ORDER BY position').pluck().all(list) as string[]
    for (let step = 0; step < 60; step++) {
      const length = (await read(0, 1)).length
      const start = Math.min(Math.floor(random() * length), Math.max(0, length - count))
      const window = await read(count === 50 ? 0 : start, count)
      const shown = window.rows
      const row = present(shown[Math.floor(random() * shown.length)])
      const siblings = inFile(shown, window.hidden, list)
      at += 1000
      const ids = { blockId: randomUUID(), placementId: randomUUID() }
      const kind = random() < 0.35 ? 'above' : random() < 0.6 ? 'after' : 'duplicate'
      const cut = kind === 'after' && random() < 0.4 ? 2 : row.block.content.length
      const made =
        kind === 'duplicate'
          ? rowsEdit(
              { parentId: list, ...gapAt(siblings, row, 'after'), replace: null, ...(window.hidden === undefined ? {} : { hidden: window.hidden }) },
              [{ content: 'copy', note: '', task: null, closedAt: null, links: {}, children: [] }],
              () => ids,
              at,
            )
          : splitEdit({
              row: plainRow(row),
              list: siblings,
              children: null,
              head: kind === 'above' ? '' : row.block.content.slice(0, cut),
              tail: kind === 'above' ? row.block.content : row.block.content.slice(cut),
              before: row.block.content,
              where: kind,
              made: { ...ids, at },
              task: null,
            })
      const edit = present(made, `an edit: step ${step}, ${kind} beside ${row.block.content}`)
      const beside = kind === 'above' ? { before: row.block.id } : { after: row.block.id }
      const before = new Map([[list, shown]])
      runs = holdRows(runs, [ids.blockId], beside, shown)
      const lists = landViewed(applyOutlineOps(before, edit.edit.ops, edit.rows), before, edit.edit.ops, () => runs)
      const landedRows = viewPlaces(present(lists.get(list)), window.start)
      const file = inTheFile()
      applyOutlineEdit(ctx, edit.edit)
      file.splice(file.indexOf(row.block.id) + (kind === 'above' ? 0 : 1), 0, ids.blockId)
      expect(inTheFile()).toEqual(file)
      const now = await read(window.start, landedRows.length)
      // A row cut to its head goes where its new text or time puts it, at the read.
      const settled = cut === row.block.content.length
      const asDrawn = (rows: readonly BlockWithPlacement[]) => rows.map((r) => [r.block.id, r.view?.rank, r.view?.group?.key, r.view?.headed, r.view?.groupAt])
      expect(settled ? asDrawn(now.rows) : null).toEqual(settled ? asDrawn(landedRows) : null)
      expect(landedRows.findIndex((r) => r.block.id === ids.blockId) - landedRows.findIndex((r) => r.block.id === row.block.id)).toBe(kind === 'above' ? -1 : 1)
      // The index is held to its reads: every row shown once.
      const whole = (await read(0, 100)).rows.map((r) => r.block.id)
      expect(new Set(whole).size).toBe(whole.length)
      expect([...whole].sort()).toEqual([...file].sort())
    }
  })
})
