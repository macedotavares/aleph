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
import { generateKeyBetween } from '@aleph/shared'
import {
  addPropertyValue,
  addTag,
  createBlock,
  getBlockProperties,
  removePropertyValue,
  removeTag,
  setTaskState,
  updateBlock,
} from './blocks.js'
import type { Ctx } from './context.js'
import { getTagTask, listTaskTags, restoreTaskFields, setTagTask, undoTagTask } from './tag-tasks.js'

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

const rowOf = (ctx: Ctx, blockId: string, defId: string) => getBlockProperties(ctx, blockId).find(p => p.propertyId === defId)!

describe('the file', () => {
  it('keeps a tag\'s task setting, and writes it back unchanged', () => {
    withCtx((ctx) => {
      expect(getTagTask(ctx, TASK).own).toEqual({ mode: 'on', fieldId: STATUS, doneId: DONE, todoId: TODO })
      const once = serializeWorkspace(ctx.db)
      expect(once).toContain(`:TASK: on\n:TASK_FIELD: [[id:${STATUS}][status]]\n:TASK_DONE: [[id:${DONE}][Done]]\n:TASK_TODO: [[id:${TODO}][Todo]]\n`)
      withCtx((again) => expect(serializeWorkspace(again.db)).toBe(once), once)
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

describe('the tags that make tasks', () => {
  // What a Duplicate at the key reads to leave a row its tags make a task,
  // with its box taken off, to the main process (copyEdit).
  it('lists each live tag whose own or inherited setting is on, and follows a change', () => {
    withCtx((ctx) => {
      expect(listTaskTags(ctx)).toEqual(['task', 'bug', 'chore'])
      setTagTask(ctx, BUG, { mode: 'off', fieldId: null, doneId: null, todoId: null })
      expect(listTaskTags(ctx)).toEqual(['task', 'chore'])
      setTagTask(ctx, TASK, null)
      setTagTask(ctx, CHORE, null)
      expect(listTaskTags(ctx)).toEqual([])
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
      withCtx((again) => expect(stateOf(again, DOCS)).toBeNull(), saved)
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
      withCtx((again) => expect(stateOf(again, PLAIN)).toBe('done'), saved)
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
      const valueBlock = rowOf(ctx, DOCS, FINISHED).values[0]!.refBlockId!
      updateBlock(ctx, valueBlock, 'false', null)
      expect(stateOf(ctx, DOCS)).toBe('todo')
    })
  })
})
