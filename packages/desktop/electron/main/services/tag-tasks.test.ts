// Tag-driven tasks (T9, docs/plans/t9-tag-driven-tasks.md): a tag makes its
// blocks tasks and maps the checkbox onto a field, both ways; the nearest
// tag decides; the box comes and goes with the tag and is the block's in
// between; the keyword wins over the field after an edit outside Aleph.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { serializeWorkspace } from '../org-sync/sync.js'
import { generateKeyBetween, present } from '@aleph/shared'
import {
  addTag,
  removeTag,
} from './tag-edits.js'
import { createBlock, updateBlock } from './block-edits.js'
import { addPropertyValue, getBlockProperties, removePropertyValue } from './block-properties.js'
import type { Ctx } from './context.js'
import { trashBlock } from './trash.js'
import { getTagTask, setTagTask, undoTagTask } from './tag-tasks.js'
import { loadsAsSaved } from '../../../test-support/devices.js'
import { NOW, saved } from '../../../test-support/reload-harness.js'
import { reloadByHeading } from '../org-sync/reload-plan.js'
import * as ticks from '../../../test-support/task-field-workspace.js'
import { restoreTaskFields, setTaskState } from './task-state.js'

const STAMP = '[2026-09-30 Wed 12:00]'
const TAGS = '00000000-0000-0000-0000-000000000004'
const TASK = 'fa000000-0000-4000-a000-000000000001'
const BUG = 'fa000000-0000-4000-a000-000000000002'
const CHORE = 'fa000000-0000-4000-a000-000000000003'
const STATUS = 'fb000000-0000-4000-a000-000000000001'
const FINISHED = 'fb000000-0000-4000-a000-000000000002'
const TODO = 'fc000000-0000-4000-a000-000000000001'
const DOING = 'fc000000-0000-4000-a000-000000000002'
const DONE = 'fc000000-0000-4000-a000-000000000003'
const FIX = 'fd000000-0000-4000-a000-000000000001'
const DOCS = 'fd000000-0000-4000-a000-000000000002'
const PLAIN = 'fd000000-0000-4000-a000-000000000003'
const RENT = 'fd000000-0000-4000-a000-000000000004'
const OPTIONS = 'fe000000-0000-4000-a000-000000000002'

const h = (lvl: number, title: string, id: string, extra = '') =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n${extra}:END:\n`

// #task makes tasks and maps its box onto status (Todo, Doing, Done).
// #bug extends #task and has no setting of its own. #chore makes tasks
// with no field. Fix login is a #bug at Doing; Write docs a #task; Pay rent
// a #chore and a #task.
function source(fixLine = `*** TODO Fix login  :bug:`, fixValue = `:status: [[id:${DOING}][Doing]]\n`): string {
  return (
    h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
    h(2, 'Home', '00000000-0000-0000-0000-000000000008') +
    h(3, fixLine.slice(4), FIX, fixValue) +
    h(3, 'TODO Write docs  :task:', DOCS) +
    h(3, 'Plain', PLAIN) +
    h(3, 'TODO Pay rent  :chore:task:', RENT) +
    h(2, 'Tags', TAGS) +
    h(3, 'task', TASK, `:COLOR: teal\n:TASK: on\n:TASK_FIELD: [[id:${STATUS}][status]]\n:TASK_DONE: [[id:${DONE}][Done]]\n:TASK_TODO: [[id:${TODO}][Todo]]\n`) +
    h(4, 'Fields', 'fe000000-0000-4000-a000-000000000001', ':KIND: fields\n') +
    `***** [[ref:${STATUS}][status]]\n` +
    `***** [[ref:${FINISHED}][finished]]\n` +
    h(3, 'bug', BUG, ':COLOR: red\n:EXTENDS: task\n') +
    h(3, 'chore', CHORE, ':COLOR: amber\n:TASK: on\n') +
    h(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
    h(3, 'status', STATUS, ':TYPE: free\n:MULTI: false\n:VALUES: fixed\n') +
    h(4, 'Options', OPTIONS, ':KIND: options\n') +
    h(5, 'Todo', TODO) +
    h(5, 'Doing', DOING) +
    h(5, 'Done', DONE) +
    h(3, 'finished', FINISHED, ':TYPE: boolean\n:MULTI: false\n')
  )
}

function withCtx<T>(fn: (ctx: Ctx) => T, src = source()): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-tasks-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, src)
      return fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

const stateOf = (ctx: Ctx, id: string) => ctx.db.prepare('SELECT task_state FROM blocks WHERE id = ?').pluck().get(id)

/**
 * A field's values on a block, as labels (a Boolean's as its text). A label
 * that follows its option is stored empty and shows the option's name
 * (EA15b part 2).
 */
function field(ctx: Ctx, blockId: string, defId: string): string[] {
  const p = getBlockProperties(ctx, blockId).find(x => x.propertyId === defId)
  if (p === undefined) return []
  const content = ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck()
  return p.values.map(v =>
    v.refBlockId !== null && (defId === FINISHED || v.value === '') ? (content.get(v.refBlockId) as string) : v.value,
  )
}

const rowOf = (ctx: Ctx, blockId: string, defId: string) => present(getBlockProperties(ctx, blockId).find(p => p.propertyId === defId))

describe('the file', () => {
  it('keeps a tag\'s task setting, and writes it back unchanged', () => {
    withCtx((ctx) => {
      expect(getTagTask(ctx, TASK).own).toEqual({ mode: 'on', fieldId: STATUS, doneId: DONE, todoId: TODO })
      const once = serializeWorkspace(ctx.db)
      expect(once).toContain(`:TASK: on\n:TASK_FIELD: [[id:${STATUS}][status]]\n:TASK_DONE: [[id:${DONE}][Done]]\n:TASK_TODO: [[id:${TODO}][Todo]]\n`)
      withCtx((again) => { expect(serializeWorkspace(again.db)).toBe(once) }, once)
    })
  })

  it('a child without a setting takes its parent\'s, and says from where', () => {
    withCtx((ctx) => {
      const info = getTagTask(ctx, BUG)
      expect(info.own).toBeNull()
      expect(info.effective?.fieldId).toBe(STATUS)
      expect(info.fromTag).toBe('task')
      expect(info.fields.map(f => f.id)).toEqual([STATUS, FINISHED])
    })
  })
})

describe('the box and the field, both ways', () => {
  it('a task-making tag gives an unticked box', () => {
    withCtx((ctx) => {
      addTag(ctx, PLAIN, 'task')
      expect(stateOf(ctx, PLAIN)).toBe('todo')
      expect(field(ctx, PLAIN, STATUS)).toEqual([])
    })
  })

  it('a tick sets Done, an untick Not done, and undo puts the value back', () => {
    withCtx((ctx) => {
      const tick = setTaskState(ctx, FIX, 'done')
      expect(field(ctx, FIX, STATUS)).toEqual(['Done'])
      setTaskState(ctx, FIX, 'todo')
      expect(field(ctx, FIX, STATUS)).toEqual(['Todo'])
      // The tick's receipt holds Doing, what the field had before it.
      restoreTaskFields(ctx, tick.fields)
      expect(field(ctx, FIX, STATUS)).toEqual(['Doing'])
    })
  })

  it('picking Done ticks the box, and clearing the field unticks it', () => {
    withCtx((ctx) => {
      const value = addPropertyValue(ctx, rowOf(ctx, DOCS, STATUS), 'Done', DONE)
      expect(stateOf(ctx, DOCS)).toBe('done')
      removePropertyValue(ctx, value.id)
      expect(stateOf(ctx, DOCS)).toBe('todo')
    })
  })

  it('a box taken off one block keeps the tag, across a reload', () => {
    withCtx((ctx) => {
      setTaskState(ctx, DOCS, null)
      const saved = serializeWorkspace(ctx.db)
      expect(saved).toContain('*** Write docs  :task:')
      withCtx((again) => { expect(stateOf(again, DOCS)).toBeNull() }, saved)
    })
  })
})

describe('the nearest tag decides', () => {
  it('a child\'s off takes its blocks\' boxes, and the undo gives them back', () => {
    withCtx((ctx) => {
      const r = setTagTask(ctx, BUG, { mode: 'off', fieldId: null, doneId: null, todoId: null })
      expect(stateOf(ctx, FIX)).toBeNull()
      expect(r.boxes).toEqual([{ blockId: FIX, before: 'todo' }])
      undoTagTask(ctx, BUG, r)
      expect(stateOf(ctx, FIX)).toBe('todo')
      expect(getTagTask(ctx, BUG).own).toBeNull()
    })
  })

  it('a child\'s mapping overrules its parent\'s', () => {
    withCtx((ctx) => {
      setTagTask(ctx, BUG, { mode: 'on', fieldId: FINISHED, doneId: null, todoId: null })
      setTaskState(ctx, FIX, 'done')
      expect(field(ctx, FIX, FINISHED)).toEqual(['true'])
      expect(field(ctx, FIX, STATUS)).toEqual(['Doing'])
    })
  })

  it('turning a tag\'s tasks on gives every block it reaches a box', () => {
    withCtx((ctx) => {
      addTag(ctx, PLAIN, 'bug')
      setTaskState(ctx, PLAIN, null)
      setTagTask(ctx, TASK, null)
      // No tag makes #bug's blocks tasks now.
      expect(stateOf(ctx, FIX)).toBeNull()
      setTagTask(ctx, TASK, { mode: 'on', fieldId: STATUS, doneId: DONE, todoId: TODO })
      expect(stateOf(ctx, FIX)).toBe('todo')
      expect(stateOf(ctx, PLAIN)).toBe('todo')
    })
  })
})

describe('Done and Not done stay where they were set', () => {
  // A Done left to the default moved when an option was added at the end,
  // and the next load set every done task to it (TASKS.md, 2026-10-09).
  it('setting a task keeps the values it resolves to, and an option added later moves nothing', () => {
    withCtx((ctx) => {
      const r = setTagTask(ctx, CHORE, { mode: 'on', fieldId: STATUS, doneId: null, todoId: null })
      expect(r.after).toEqual({ mode: 'on', fieldId: STATUS, doneId: DONE, todoId: TODO })
      expect(getTagTask(ctx, CHORE).own).toEqual({ mode: 'on', fieldId: STATUS, doneId: DONE, todoId: TODO })
      const last = ctx.db.prepare('SELECT MAX(position) FROM placements WHERE parent_id = ?').pluck().get(OPTIONS) as string
      createBlock(ctx, 'Archived', null, OPTIONS, generateKeyBetween(last, null))
      const saved = serializeWorkspace(ctx.db)
      const drawer = saved.slice(saved.indexOf(`:ID: ${CHORE}`), saved.indexOf(':END:', saved.indexOf(`:ID: ${CHORE}`)))
      expect(drawer).toContain(`:TASK: on\n:TASK_FIELD: [[id:${STATUS}][status]]\n:TASK_DONE: [[id:${DONE}][Done]]\n:TASK_TODO: [[id:${TODO}][Todo]]\n`)
      withCtx((again) => {
        expect(getTagTask(again, CHORE).own?.doneId).toBe(DONE)
        setTaskState(again, RENT, 'done')
        expect(field(again, RENT, STATUS)).toEqual(['Done'])
      }, saved)
    })
  })

  it('a Boolean keeps none: true and false are its values', () => {
    withCtx((ctx) => {
      const r = setTagTask(ctx, CHORE, { mode: 'on', fieldId: FINISHED, doneId: null, todoId: null })
      expect(r.after).toEqual({ mode: 'on', fieldId: FINISHED, doneId: null, todoId: null })
    })
  })
})

describe('the box goes with the tag', () => {
  it('unless another tag of the block makes it a task', () => {
    withCtx((ctx) => {
      expect(removeTag(ctx, DOCS, 'task')).toEqual([{ blockId: DOCS, before: 'todo' }])
      expect(stateOf(ctx, DOCS)).toBeNull()
      removeTag(ctx, RENT, 'task')
      expect(stateOf(ctx, RENT)).toBe('todo')
    })
  })
})

describe('the keyword wins over the field after an edit outside Aleph', () => {
  it('a DONE with its field at Todo reads Done', () => {
    withCtx((ctx) => {
      expect(field(ctx, FIX, STATUS)).toEqual(['Done'])
    }, source('*** DONE Fix login  :bug:', `:status: [[id:${TODO}][Todo]]\n`))
  })

  it('a TODO with its field at Done reads Not done', () => {
    withCtx((ctx) => {
      expect(field(ctx, FIX, STATUS)).toEqual(['Todo'])
    }, source('*** TODO Fix login  :bug:', `:status: [[id:${DONE}][Done]]\n`))
  })

  it('a field that agrees is left alone', () => {
    withCtx((ctx) => {
      expect(field(ctx, FIX, STATUS)).toEqual(['Doing'])
    })
  })
})

describe('a keyword on a block no tag makes a task', () => {
  // Your answer, 2026-10-13: a DONE on a block tagged #colega alone, which
  // every load dropped, is kept: the block loads as a done task, as an
  // untagged row with DONE does, and nothing typed in Emacs is lost.
  const withColega = (keyword: string, extra = '') =>
    source().replace('*** Plain\n', `*** ${keyword} Plain  :colega:\n${extra}`)

  it('keeps a DONE and its done time, across a load and a save', () => {
    withCtx((ctx) => {
      expect(stateOf(ctx, PLAIN)).toBe('done')
      const saved = serializeWorkspace(ctx.db)
      expect(saved).toContain('*** DONE Plain  :colega:\nCLOSED: [2026-09-29 Tue 21:40]\n')
      withCtx((again) => { expect(stateOf(again, PLAIN)).toBe('done') }, saved)
    }, withColega('DONE', 'CLOSED: [2026-09-29 Tue 21:40]\n'))
  })

  it('keeps a TODO under a tag whose tasks are off', () => {
    withCtx((ctx) => {
      expect(stateOf(ctx, FIX)).toBe('todo')
    }, source().replace(':COLOR: red\n:EXTENDS: task\n', ':COLOR: red\n:EXTENDS: task\n:TASK: off\n'))
  })
})

describe('a Boolean field', () => {
  it('a tick sets it true, and its text set to false unticks the box', () => {
    withCtx((ctx) => {
      setTagTask(ctx, TASK, { mode: 'on', fieldId: FINISHED, doneId: null, todoId: null })
      setTaskState(ctx, DOCS, 'done')
      expect(field(ctx, DOCS, FINISHED)).toEqual(['true'])
      const valueBlock = present(present(rowOf(ctx, DOCS, FINISHED).values[0]).refBlockId)
      updateBlock(ctx, valueBlock, 'false', null)
      expect(stateOf(ctx, DOCS)).toBe('todo')
    })
  })
})

// Your answers of 2026-12-26 (backlog #1858, #2089): a value the box could not have written stays in the field when the
// task becomes done any way but a tick in Aleph, and the task stays done whatever its field says.
describe('a value of yours in a field the box sets, the keyword changed outside Aleph (#1858, #2089)', () => {
  const NOTHING = { rows: [], listed: [] }

  for (const { name, task, field: of, hold } of ticks.HELD) {
    it(`${name} stays on a done task, after a load, a save and a reopen`, () => {
      const was = ticks.withTicks((ctx) => {
        hold(ctx)
        return { nodes: ticks.heldNodes(ctx, task, of), texts: ticks.heldTexts(ctx, task, of), count: ticks.nodeCount(ctx.db), files: saved(ctx.db) }
      })
      const read = (texts: typeof was.files) =>
        ticks.withTicks((ctx) => {
          expect(ticks.taskState(ctx, task)).toBe('done')
          expect(ticks.heldNodes(ctx, task, of)).toEqual(was.nodes)
          expect(ticks.heldTexts(ctx, task, of)).toEqual(was.texts)
          expect(ticks.trashed(ctx.db)).toEqual(NOTHING)
          expect(ticks.nodeCount(ctx.db)).toBe(was.count)
          expect(loadsAsSaved(ctx.db)).toEqual([])
          return saved(ctx.db)
        }, texts)
      const first = read(ticks.withKeyword(was.files, task, 'TODO', 'DONE'))
      expect(read(first)).toEqual(first)
    })
  }

  // #2089's own case: the task is DONE, and its status is changed from Done in the file, its keyword left as it was.
  for (const [what, line] of [
    ['a text that is none of its options', 'Waiting on the bank'],
    ['a link', `[[id:${ticks.BANK}][The bank]]`],
  ] as const) {
    it(`a done task whose status is changed in the file to ${what} keeps it and stays done`, () => {
      const files = ticks.withTicks((ctx) => {
        setTaskState(ctx, ticks.INVOICES, 'done')
        return saved(ctx.db)
      })
      const picked = `****** [[id:${ticks.DONE}][Done]]`
      expect(files.text).toContain(picked)
      const typed = { ...files, text: files.text.replace(picked, `****** ${line}`) }
      const check = (ctx: Ctx) => {
        expect(ticks.taskState(ctx, ticks.INVOICES)).toBe('done')
        expect(ticks.heldTexts(ctx, ticks.INVOICES, ticks.STATUS)).toEqual([line.startsWith('[[') ? 'The bank' : line])
        expect(ticks.trashed(ctx.db)).toEqual(NOTHING)
        expect(loadsAsSaved(ctx.db)).toEqual([])
        return saved(ctx.db)
      }
      const first = ticks.withTicks(check, typed)
      expect(first.trash).toBe('')
      expect(ticks.withTicks(check, first)).toEqual(first)
      // The same edit taken while Aleph runs, then a save and a reopen.
      const reloaded = ticks.withTicks((ctx) => {
        expect(reloadByHeading(ctx.db, files, typed, { now: NOW }).ok).toBe(true)
        return check(ctx)
      }, files)
      expect(ticks.withTicks(check, reloaded)).toEqual(reloaded)
    })
  }

  it('an untick outside Aleph leaves it too: true and a text on a task made TODO', () => {
    const files = ticks.withTicks((ctx) => {
      ticks.typeValue(ctx, ticks.PLANTS, ticks.FINISHED, 'true')
      ticks.typeValue(ctx, ticks.PLANTS, ticks.FINISHED, 'maybe')
      expect(ticks.taskState(ctx, ticks.PLANTS)).toBe('done')
      return saved(ctx.db)
    })
    ticks.withTicks(
      (ctx) => {
        expect(ticks.taskState(ctx, ticks.PLANTS)).toBe('todo')
        expect(ticks.heldTexts(ctx, ticks.PLANTS, ticks.FINISHED)).toEqual(['true', 'maybe'])
        expect(ticks.trashed(ctx.db)).toEqual(NOTHING)
        expect(loadsAsSaved(ctx.db)).toEqual([])
      },
      ticks.withKeyword(files, ticks.PLANTS, 'DONE', 'TODO'),
    )
  })

  it('an option in the Trash is none of the field’s options, and stays', () => {
    const files = ticks.withTicks((ctx) => {
      ticks.nameValue(ctx, ticks.INVOICES, ticks.STATUS, ticks.DOING)
      trashBlock(ctx, ticks.DOING)
      return saved(ctx.db)
    })
    ticks.withTicks(
      (ctx) => {
        expect(ticks.heldNodes(ctx, ticks.INVOICES, ticks.STATUS)).toEqual([ticks.DOING])
        expect(ticks.trashed(ctx.db).rows).toEqual([ticks.DOING])
      },
      ticks.withKeyword(files, ticks.INVOICES, 'TODO', 'DONE'),
    )
  })

  for (const [what, task, of, texts, after] of [
    ['an option’s name typed as plain text', ticks.INVOICES, ticks.STATUS, ['Doing'], 'Done'],
    ['an option’s name typed twice', ticks.INVOICES, ticks.STATUS, ['Doing', 'Todo'], 'Done'],
    ['false, twice', ticks.PLANTS, ticks.FINISHED, ['false', 'false'], 'true'],
    ['nothing in its one value', ticks.PLANTS, ticks.FINISHED, [''], 'true'],
  ] as const) {
    it(`${what} is what the box writes: the field follows the keyword, and nothing is left behind`, () => {
      const files = ticks.withTicks((ctx) => {
        for (const text of texts) ticks.typeValue(ctx, task, of, text)
        return saved(ctx.db)
      })
      ticks.withTicks(
        (ctx) => {
          expect(ticks.heldTexts(ctx, task, of)).toEqual([after])
          expect(ticks.trashed(ctx.db)).toEqual(NOTHING)
          expect(loadsAsSaved(ctx.db)).toEqual([])
        },
        ticks.withKeyword(files, task, 'TODO', 'DONE'),
      )
    })
  }

  it('an option’s name typed as plain text that another row links to goes to the Library, as a load of the files files it', () => {
    const { node, files } = ticks.withTicks((ctx) => {
      const typed = ticks.typeValue(ctx, ticks.INVOICES, ticks.STATUS, 'Doing')
      createBlock(ctx, `See [[id:${typed}][Doing]]`, null, ticks.NOTES, 'a0')
      return { node: typed, files: saved(ctx.db) }
    })
    ticks.withTicks(
      (ctx) => {
        expect(ticks.heldTexts(ctx, ticks.INVOICES, ticks.STATUS)).toEqual(['Done'])
        expect(ticks.trashed(ctx.db)).toEqual(NOTHING)
        expect(ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(node)).toBe('Doing')
        expect(loadsAsSaved(ctx.db)).toEqual([])
      },
      ticks.withKeyword(files, ticks.INVOICES, 'TODO', 'DONE'),
    )
  })
})

describe('a value of yours in a field a tag’s change would set (#1858)', () => {
  const finishedTexts = (ctx: Ctx, id: string) => ticks.heldTexts(ctx, id, ticks.FINISHED)

  it('a pick in one field ticks the box, and the other field the box sets keeps it', () => {
    ticks.withTicks((ctx) => {
      addTag(ctx, ticks.INVOICES, 'chore')
      ticks.typeValue(ctx, ticks.INVOICES, ticks.FINISHED, 'maybe')
      ticks.nameValue(ctx, ticks.INVOICES, ticks.STATUS, ticks.DONE)
      expect(ticks.taskState(ctx, ticks.INVOICES)).toBe('done')
      expect(finishedTexts(ctx, ticks.INVOICES)).toEqual(['maybe'])
      expect(ticks.trashed(ctx.db)).toEqual({ rows: [], listed: [] })
      expect(loadsAsSaved(ctx.db)).toEqual([])
    })
  })

  it('a tag put on a done task leaves it', () => {
    ticks.withTicks((ctx) => {
      ticks.typeValue(ctx, ticks.INVOICES, ticks.FINISHED, 'maybe')
      setTaskState(ctx, ticks.INVOICES, 'done')
      addTag(ctx, ticks.INVOICES, 'chore')
      expect(finishedTexts(ctx, ticks.INVOICES)).toEqual(['maybe'])
      expect(ticks.trashed(ctx.db)).toEqual({ rows: [], listed: [] })
      expect(loadsAsSaved(ctx.db)).toEqual([])
    })
  })

  it('a tag’s setting leaves it, and its receipt names no field it did not set', () => {
    ticks.withTicks((ctx) => {
      ticks.typeValue(ctx, ticks.INVOICES, ticks.FINISHED, 'maybe')
      setTaskState(ctx, ticks.INVOICES, 'done')
      const receipt = setTagTask(ctx, ticks.TASK, { mode: 'on', fieldId: ticks.FINISHED, doneId: null, todoId: null })
      expect(receipt.fields).toEqual([])
      expect(finishedTexts(ctx, ticks.INVOICES)).toEqual(['maybe'])
      undoTagTask(ctx, ticks.TASK, receipt)
      expect(finishedTexts(ctx, ticks.INVOICES)).toEqual(['maybe'])
      expect(ticks.taskState(ctx, ticks.INVOICES)).toBe('done')
      expect(loadsAsSaved(ctx.db)).toEqual([])
    })
  })

  it('what the box writes goes for good with a tag’s setting, and its undo makes it again under its id, as it was made', () => {
    ticks.withTicks((ctx) => {
      const held = [ticks.typeValue(ctx, ticks.INVOICES, ticks.FINISHED, 'false'), ticks.typeValue(ctx, ticks.INVOICES, ticks.FINISHED, 'false')]
      const made = () => ctx.db.prepare('SELECT id, content, created_at FROM blocks WHERE id IN (?, ?) ORDER BY id').all(...held)
      const before = made()
      setTaskState(ctx, ticks.INVOICES, 'done')
      const receipt = setTagTask(ctx, ticks.TASK, { mode: 'on', fieldId: ticks.FINISHED, doneId: null, todoId: null })
      expect(finishedTexts(ctx, ticks.INVOICES)).toEqual(['true'])
      expect(ticks.trashed(ctx.db)).toEqual({ rows: [], listed: [] })
      expect(loadsAsSaved(ctx.db)).toEqual([])
      undoTagTask(ctx, ticks.TASK, receipt)
      expect(ticks.heldNodes(ctx, ticks.INVOICES, ticks.FINISHED)).toEqual(held)
      expect(made()).toEqual(before)
      expect(loadsAsSaved(ctx.db)).toEqual([])
    })
  })

  it('the undo of a tag’s setting leaves a value typed in the field since', () => {
    ticks.withTicks((ctx) => {
      setTaskState(ctx, ticks.INVOICES, 'done')
      const receipt = setTagTask(ctx, ticks.TASK, { mode: 'on', fieldId: ticks.FINISHED, doneId: null, todoId: null })
      const typed = ticks.typeValue(ctx, ticks.INVOICES, ticks.FINISHED, 'maybe')
      undoTagTask(ctx, ticks.TASK, receipt)
      expect(ticks.heldNodes(ctx, ticks.INVOICES, ticks.FINISHED)).toContain(typed)
      expect(finishedTexts(ctx, ticks.INVOICES)).toEqual(['true', 'maybe'])
      expect(loadsAsSaved(ctx.db)).toEqual([])
    })
  })
})
