// A tick and the values of yours in the fields its box sets (backlog #1858, #2089): each goes to the Trash, listed,
// with the row and the field it was in, and the undo brings it back. After the tick, its undo, its redo and the undo of
// that, the index is what a load of the files it saves builds.

import { describe, expect, it } from 'vitest'
import { LIBRARY_BLOCK_ID, present, type TaskFieldSnapshot, type TaskState } from '@aleph/shared'
import { loadsAsSaved } from '../../../test-support/devices.js'
import { saved } from '../../../test-support/reload-harness.js'
import * as ticks from '../../../test-support/task-field-workspace.js'
import { createBlock, updateBlock } from './block-edits.js'
import type { Ctx } from './context.js'
import { applyOutlineEdit } from './outline-edit.js'
import { restoreTaskFields, setTaskState } from './task-state.js'
import { trashBlock } from './trash.js'
import { restoreFromTrash } from './trash-relink.js'

const NOTHING = { rows: [], listed: [] }
const DONE_TEXT: Record<string, string> = { [ticks.STATUS]: 'Done', [ticks.FINISHED]: 'true' }
const TODO_TEXT: Record<string, string> = { [ticks.STATUS]: 'Todo', [ticks.FINISHED]: 'false' }

/** The window's undo of a tick: the box back, then the fields as they were. */
function undoTick(ctx: Ctx, task: string, before: TaskState | null, fields: TaskFieldSnapshot[]): void {
  setTaskState(ctx, task, before)
  restoreTaskFields(ctx, fields)
}

/** What the field and the Trash hold, the nodes' texts, times and rows with them. */
const standing = (ctx: Ctx, task: string, field: string) => ({
  state: ticks.taskState(ctx, task),
  nodes: ticks.heldNodes(ctx, task, field),
  rows: ticks
    .heldNodes(ctx, task, field)
    .map((id) => [
      ctx.db.prepare('SELECT content, note, created_at FROM blocks WHERE id = ?').get(id),
      ctx.db.prepare('SELECT block_id FROM placements WHERE parent_id = ?').pluck().all(id),
    ]),
  trash: ticks.trashed(ctx.db),
})

const valueFrom = (ctx: Ctx, node: string) =>
  JSON.parse(ctx.db.prepare('SELECT value_from FROM trash WHERE block_id = ?').pluck().get(node) as string) as unknown

describe('a tick takes a value of yours out of the field its box sets', () => {
  for (const { name, task, field, hold, stays } of ticks.HELD) {
    it(`${name}: ticked, undone, redone and undone again, each what a load of the files builds`, () => {
      ticks.withTicks((ctx) => {
        const yours = hold(ctx)
        const before = standing(ctx, task, field)
        const inTrash = stays === true ? [] : [...yours].sort()
        expect(loadsAsSaved(ctx.db), 'before the tick').toEqual([])
        for (const step of ['tick', 'redo']) {
          const tick = setTaskState(ctx, task, 'done')
          expect(ticks.heldTexts(ctx, task, field), step).toEqual([DONE_TEXT[field]])
          expect(ticks.trashed(ctx.db), step).toEqual({ rows: inTrash, listed: inTrash })
          for (const node of inTrash) expect(valueFrom(ctx, node)).toEqual({ holderId: task, fieldId: field })
          expect(loadsAsSaved(ctx.db), step).toEqual([])
          undoTick(ctx, task, 'todo', tick.fields)
          expect(standing(ctx, task, field), `the undo of the ${step}`).toEqual(before)
          expect(loadsAsSaved(ctx.db), `the undo of the ${step}`).toEqual([])
        }
      })
    })

    it(`${name}: left on a task done outside Aleph, an untick takes it, and its undo brings it back`, () => {
      const { yours, files } = ticks.withTicks((ctx) => ({ yours: hold(ctx), files: saved(ctx.db) }))
      ticks.withTicks(
        (ctx) => {
          const before = standing(ctx, task, field)
          expect(before.state).toBe('done')
          const inTrash = stays === true ? [] : [...yours].sort()
          const untick = setTaskState(ctx, task, 'todo')
          expect(ticks.heldTexts(ctx, task, field)).toEqual([TODO_TEXT[field]])
          expect(ticks.trashed(ctx.db)).toEqual({ rows: inTrash, listed: inTrash })
          expect(loadsAsSaved(ctx.db)).toEqual([])
          undoTick(ctx, task, 'done', untick.fields)
          expect(standing(ctx, task, field)).toEqual(before)
          expect(loadsAsSaved(ctx.db)).toEqual([])
        },
        ticks.withKeyword(files, task, 'TODO', 'DONE'),
      )
    })
  }

  it('the value reaches the trash file with the row and the field it left, and a load of the saved files lists it (#2089)', () => {
    const { node, files } = ticks.withTicks((ctx) => {
      const typed = ticks.typeValue(ctx, ticks.INVOICES, ticks.STATUS, 'Waiting on the bank')
      createBlock(ctx, 'they open at nine', null, typed, 'a0')
      setTaskState(ctx, ticks.INVOICES, 'done')
      return { node: typed, files: saved(ctx.db) }
    })
    expect(files.text).not.toContain('Waiting on the bank')
    expect(files.trash).toContain('Waiting on the bank')
    expect(files.trash).toContain('they open at nine')
    expect(files.trash).toContain(`:TRASHED_FIELD: [[id:${ticks.INVOICES}]] [[id:${ticks.STATUS}]]`)
    ticks.withTicks((ctx) => {
      expect(ticks.trashed(ctx.db)).toEqual({ rows: [node], listed: [node] })
      expect(valueFrom(ctx, node)).toEqual({ holderId: ticks.INVOICES, fieldId: ticks.STATUS })
      expect(ticks.heldTexts(ctx, ticks.INVOICES, ticks.STATUS)).toEqual(['Done'])
      restoreFromTrash(ctx, node)
      expect(ctx.db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().all(node)).toEqual([LIBRARY_BLOCK_ID])
    }, files)
  })
})

describe('what the box writes itself leaves nothing in the Trash with a tick', () => {
  for (const [what, task, field, texts] of [
    ['an option’s name typed as plain text', ticks.INVOICES, ticks.STATUS, ['Doing']],
    ['false, twice', ticks.PLANTS, ticks.FINISHED, ['false', 'false']],
    ['one false', ticks.PLANTS, ticks.FINISHED, ['false']],
  ] as const) {
    it(`${what}: ticked and undone, the nodes under their ids and as they were made`, () => {
      ticks.withTicks((ctx) => {
        for (const text of texts) ticks.typeValue(ctx, task, field, text)
        const before = standing(ctx, task, field)
        const tick = setTaskState(ctx, task, 'done')
        expect(ticks.heldTexts(ctx, task, field)).toEqual([DONE_TEXT[field]])
        expect(ticks.trashed(ctx.db)).toEqual(NOTHING)
        expect(loadsAsSaved(ctx.db)).toEqual([])
        undoTick(ctx, task, 'todo', tick.fields)
        expect(standing(ctx, task, field)).toEqual(before)
        expect(loadsAsSaved(ctx.db)).toEqual([])
      })
    })
  }
})

describe('the undo of a tick, after something else changed what it took', () => {
  it('a value Restored from the Trash keeps its place in the Library, and the field names it again', () => {
    ticks.withTicks((ctx) => {
      const node = ticks.typeValue(ctx, ticks.INVOICES, ticks.STATUS, 'Waiting on the bank')
      const tick = setTaskState(ctx, ticks.INVOICES, 'done')
      restoreFromTrash(ctx, node)
      undoTick(ctx, ticks.INVOICES, 'todo', tick.fields)
      expect(ticks.heldNodes(ctx, ticks.INVOICES, ticks.STATUS)).toEqual([node])
      expect(ctx.db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().all(node)).toEqual([LIBRARY_BLOCK_ID])
      expect(ticks.trashed(ctx.db)).toEqual(NOTHING)
      expect(loadsAsSaved(ctx.db)).toEqual([])
    })
  })

  // A box the tick gave (`before` null) is taken off by its undo, which sets no field.
  for (const before of ['todo', null] as const) {
    it(`a value typed in the field since goes to the Trash, listed (the box before the tick: ${String(before)})`, () => {
      ticks.withTicks((ctx) => {
        setTaskState(ctx, ticks.INVOICES, before)
        const own = ticks.typeValue(ctx, ticks.INVOICES, ticks.STATUS, 'Waiting on the bank')
        const tick = setTaskState(ctx, ticks.INVOICES, 'done')
        const typed = ticks.typeValue(ctx, ticks.INVOICES, ticks.STATUS, 'Paid by hand')
        expect(ticks.taskState(ctx, ticks.INVOICES)).toBe('done')
        undoTick(ctx, ticks.INVOICES, before, tick.fields)
        expect(ticks.heldNodes(ctx, ticks.INVOICES, ticks.STATUS)).toEqual([own])
        expect(ticks.trashed(ctx.db)).toEqual({ rows: [typed], listed: [typed] })
        expect(valueFrom(ctx, typed)).toEqual({ holderId: ticks.INVOICES, fieldId: ticks.STATUS })
        expect(loadsAsSaved(ctx.db)).toEqual([])
      })
    })
  }

  it('an option the field held that is in the Trash stays there', () => {
    ticks.withTicks((ctx) => {
      ticks.nameValue(ctx, ticks.INVOICES, ticks.STATUS, ticks.DOING)
      trashBlock(ctx, ticks.DOING)
      const before = standing(ctx, ticks.INVOICES, ticks.STATUS)
      expect(before.trash.rows).toEqual([ticks.DOING])
      const tick = setTaskState(ctx, ticks.INVOICES, 'done')
      expect(ticks.trashed(ctx.db)).toEqual(before.trash)
      undoTick(ctx, ticks.INVOICES, 'todo', tick.fields)
      expect(standing(ctx, ticks.INVOICES, ticks.STATUS)).toEqual(before)
      expect(loadsAsSaved(ctx.db)).toEqual([])
    })
  })

  it('a linked node renamed since keeps its new name', () => {
    ticks.withTicks((ctx) => {
      ticks.nameValue(ctx, ticks.INVOICES, ticks.STATUS, ticks.BANK)
      const tick = setTaskState(ctx, ticks.INVOICES, 'done')
      updateBlock(ctx, ticks.BANK, 'The bank on the corner', null)
      undoTick(ctx, ticks.INVOICES, 'todo', tick.fields)
      expect(ticks.heldTexts(ctx, ticks.INVOICES, ticks.STATUS)).toEqual(['The bank on the corner'])
      expect(loadsAsSaved(ctx.db)).toEqual([])
    })
  })

  it('a snapshot recorded before a tick kept what it trashed still puts the field back', () => {
    ticks.withTicks((ctx) => {
      const node = ticks.typeValue(ctx, ticks.PLANTS, ticks.FINISHED, 'maybe')
      setTaskState(ctx, ticks.PLANTS, 'done')
      // What such a tick left: the node in the trash table with no place, and a snapshot with neither its time nor the Trash's entry.
      ctx.db.prepare('DELETE FROM placements WHERE block_id = ?').run(node)
      ctx.db.prepare('UPDATE trash SET value_from = NULL WHERE block_id = ?').run(node)
      const old = { blockId: ticks.PLANTS, propertyId: ticks.FINISHED, values: [{ value: 'maybe', refBlockId: node, refContent: 'maybe' }] }
      undoTick(ctx, ticks.PLANTS, 'todo', [old])
      expect(ticks.heldNodes(ctx, ticks.PLANTS, ticks.FINISHED)).toEqual([node])
      expect(ticks.trashed(ctx.db)).toEqual(NOTHING)
    })
  })
})

describe('a tick at the key, and its undo with the fields it answered', () => {
  it('takes the value to the Trash and brings it back', () => {
    ticks.withTicks((ctx) => {
      const node = ticks.typeValue(ctx, ticks.INVOICES, ticks.STATUS, 'Waiting on the bank')
      const at = Date.UTC(2026, 11, 26, 9)
      const answer = applyOutlineEdit(ctx, { ops: [{ kind: 'task', blockId: ticks.INVOICES, before: 'todo', after: 'done', at }] })
      const receipt = present(answer.receipts[0])
      if (!('fields' in receipt)) throw new Error('the tick answered with no fields')
      expect(ticks.trashed(ctx.db)).toEqual({ rows: [node], listed: [node] })
      applyOutlineEdit(ctx, { ops: [{ kind: 'task', blockId: ticks.INVOICES, before: 'done', after: 'todo', at, fields: receipt.fields }] })
      expect(ticks.heldNodes(ctx, ticks.INVOICES, ticks.STATUS)).toEqual([node])
      expect(ticks.trashed(ctx.db)).toEqual(NOTHING)
      expect(loadsAsSaved(ctx.db)).toEqual([])
    })
  })
})
