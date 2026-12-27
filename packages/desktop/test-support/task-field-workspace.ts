// A workspace whose tags' checkboxes set a field (T9), and what such a field
// can hold when its box changes: a value of yours, which the box could not
// have written, or only what it writes (backlog #1858 and #2089). Read by the
// tests of the load, the reload, the tick and its undo, which each go through
// every row of `HELD`.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { createBlock } from '../electron/main/services/block-edits.js'
import { addPropertyValue } from '../electron/main/services/block-properties.js'
import type { Ctx } from '../electron/main/services/context.js'
import { fieldRowId } from '../electron/main/services/tag-fields.js'
import type { WorkspaceTexts } from '../electron/main/org-sync/reload-types.js'
import { trashShown } from '../electron/main/org-sync/trash-render.js'
import { load } from './reload-harness.js'
import { heading } from './org-headings.js'

export const HOME = '00000000-0000-0000-0000-000000000008'
/** #task's box sets `status`: Todo, Doing or Done. #chore's sets `finished`, a Boolean. */
export const TASK = 'ca000000-0000-4000-a000-000000000001'
export const CHORE = 'ca000000-0000-4000-a000-000000000002'
export const STATUS = 'cb000000-0000-4000-a000-000000000001'
export const FINISHED = 'cb000000-0000-4000-a000-000000000002'
export const TODO = 'cc000000-0000-4000-a000-000000000001'
export const DOING = 'cc000000-0000-4000-a000-000000000002'
export const DONE = 'cc000000-0000-4000-a000-000000000003'
/** "Send the invoices", a #task. */
export const INVOICES = 'cd000000-0000-4000-a000-000000000001'
/** "Water the plants", a #chore. */
export const PLANTS = 'cd000000-0000-4000-a000-000000000002'
/** "The bank", a row with a place of its own on Home. */
export const BANK = 'cd000000-0000-4000-a000-000000000003'
/** "Notes", a plain row on Home. */
export const NOTES = 'cd000000-0000-4000-a000-000000000004'

export const TICKS_SOURCE =
  heading(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  heading(2, 'Home', HOME) +
  heading(3, 'TODO Send the invoices  :task:', INVOICES) +
  heading(3, 'TODO Water the plants  :chore:', PLANTS) +
  heading(3, 'The bank', BANK) +
  heading(3, 'Notes', NOTES) +
  heading(2, 'Library', '00000000-0000-0000-0000-000000000002') +
  heading(2, 'Calendar', '00000000-0000-0000-0000-000000000003') +
  heading(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  heading(
    3,
    'task',
    TASK,
    `:COLOR: teal\n:TASK: on\n:TASK_FIELD: [[id:${STATUS}][status]]\n:TASK_DONE: [[id:${DONE}][Done]]\n:TASK_TODO: [[id:${TODO}][Todo]]\n`,
  ) +
  heading(4, 'Fields', 'ce000000-0000-4000-a000-000000000001', ':KIND: fields\n') +
  `***** [[ref:${STATUS}][status]]\n***** [[ref:${FINISHED}][finished]]\n` +
  heading(3, 'chore', CHORE, `:COLOR: amber\n:TASK: on\n:TASK_FIELD: [[id:${FINISHED}][finished]]\n`) +
  heading(4, 'Fields', 'ce000000-0000-4000-a000-000000000002', ':KIND: fields\n') +
  `***** [[ref:${FINISHED}][finished]]\n` +
  heading(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  heading(3, 'status', STATUS, ':TYPE: free\n:MULTI: true\n:VALUES: fixed\n') +
  heading(4, 'Options', 'ce000000-0000-4000-a000-000000000003', ':KIND: options\n') +
  heading(5, 'Todo', TODO) +
  heading(5, 'Doing', DOING) +
  heading(5, 'Done', DONE) +
  heading(3, 'finished', FINISHED, ':TYPE: boolean\n:MULTI: true\n')

/** `fn` with an index of `texts`, the workspace above without them, and everything gone after it. */
export function withTicks<T>(fn: (ctx: Ctx) => T, texts: WorkspaceTexts = { text: TICKS_SOURCE, trash: '' }): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-ticks-'))
  try {
    const db = load(texts, dir)
    try {
      return fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** A value on `field` of `task`: a node made in the field, holding `text`, as a value's cell makes it. Its node. */
export function typeValue(ctx: Ctx, task: string, field: string, text: string): string {
  const node = createBlock(ctx, text, null, null, '').block.id
  nameValue(ctx, task, field, node)
  return node
}

/** A value on `field` of `task` naming `node`: an option picked, or a link. */
export function nameValue(ctx: Ctx, task: string, field: string, node: string): void {
  addPropertyValue(ctx, { id: fieldRowId(task, field), blockId: task, propertyId: field }, '', node)
}

/** One thing a task's field can hold: how a session puts it there, and the nodes that are yours, in the field's order. */
export interface Held {
  name: string
  task: string
  field: string
  /** Puts the values in the field, and returns the nodes that hold them. */
  hold: (ctx: Ctx) => string[]
  /** The nodes stand or are linked elsewhere, so a tick leaves them out of the Trash. */
  stays?: boolean
}

const finished = { task: PLANTS, field: FINISHED }
const status = { task: INVOICES, field: STATUS }

/** Every field that holds a value of yours. */
export const HELD: readonly Held[] = [
  { name: 'a Boolean holding one text', ...finished, hold: (ctx) => [typeValue(ctx, PLANTS, FINISHED, 'maybe')] },
  {
    name: 'a Boolean holding two texts',
    ...finished,
    hold: (ctx) => [typeValue(ctx, PLANTS, FINISHED, 'maybe'), typeValue(ctx, PLANTS, FINISHED, 'later')],
  },
  {
    name: 'a Boolean holding false and a text',
    ...finished,
    hold: (ctx) => {
      typeValue(ctx, PLANTS, FINISHED, 'false')
      return [typeValue(ctx, PLANTS, FINISHED, 'maybe')]
    },
  },
  { name: 'a field of options holding a text', ...status, hold: (ctx) => [typeValue(ctx, INVOICES, STATUS, 'Waiting on the bank')] },
  {
    name: 'a field of options holding an option and a text',
    ...status,
    hold: (ctx) => {
      nameValue(ctx, INVOICES, STATUS, DOING)
      return [typeValue(ctx, INVOICES, STATUS, 'Waiting on the bank')]
    },
  },
  {
    name: 'a Boolean holding a text with a row under it',
    ...finished,
    hold: (ctx) => {
      const node = typeValue(ctx, PLANTS, FINISHED, 'maybe')
      createBlock(ctx, 'after the rain', null, node, 'a0')
      return [node]
    },
  },
  {
    name: 'a field of options holding a text with a row under it',
    ...status,
    hold: (ctx) => {
      const node = typeValue(ctx, INVOICES, STATUS, 'Waiting on the bank')
      createBlock(ctx, 'they open at nine', null, node, 'a0')
      return [node]
    },
  },
  {
    name: "a field of options holding an option's name with a row under it",
    ...status,
    hold: (ctx) => {
      const node = typeValue(ctx, INVOICES, STATUS, 'Doing')
      createBlock(ctx, 'half of them went out', null, node, 'a0')
      return [node]
    },
  },
  {
    name: 'a field of options holding a text another row links to',
    ...status,
    stays: true,
    hold: (ctx) => {
      const node = typeValue(ctx, INVOICES, STATUS, 'Waiting on the bank')
      createBlock(ctx, `See [[id:${node}][Waiting on the bank]] first`, null, NOTES, 'a0')
      return [node]
    },
  },
  {
    name: 'a field of options holding a link to a row elsewhere',
    ...status,
    stays: true,
    hold: (ctx) => {
      nameValue(ctx, INVOICES, STATUS, BANK)
      return [BANK]
    },
  },
]

/** The nodes `field` of `task` names, in order. */
export const heldNodes = (ctx: Ctx, task: string, field: string): string[] =>
  ctx.db
    .prepare(
      `SELECT v.ref_block_id FROM block_property_values v JOIN block_properties bp ON bp.id = v.property_id
        WHERE bp.block_id = ? AND bp.property_id = ? ORDER BY v.position`,
    )
    .pluck()
    .all(task, field) as string[]

/** What the field reads, each value by its node's text. */
export const heldTexts = (ctx: Ctx, task: string, field: string): string[] =>
  heldNodes(ctx, task, field).map((id) => ctx.db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(id) as string)

export const taskState = (ctx: Ctx, id: string) => ctx.db.prepare('SELECT task_state FROM blocks WHERE id = ?').pluck().get(id)

export const nodeCount = (db: Database) => db.prepare('SELECT COUNT(*) FROM blocks').pluck().get()

/** Every node with a row in the trash table, and the ones the Trash lists: the same when none went there with no place. */
export const trashed = (db: Database) => ({
  rows: db.prepare('SELECT block_id FROM trash WHERE root_id IS NULL ORDER BY block_id').pluck().all() as string[],
  listed: trashShown(db)
    .map((t) => t.id)
    .sort(),
})

/** `texts` with the task's keyword changed from `from` to `to`, as an edit in Emacs changes it. */
export function withKeyword(texts: WorkspaceTexts, task: string, from: 'TODO' | 'DONE', to: 'TODO' | 'DONE'): WorkspaceTexts {
  const title = task === INVOICES ? 'Send the invoices' : 'Water the plants'
  if (!texts.text.includes(`* ${from} ${title}`)) throw new Error(`${title} is not ${from} in the file`)
  return { ...texts, text: texts.text.replace(`* ${from} ${title}`, `* ${to} ${title}`) }
}
