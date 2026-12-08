// The load, and every operation that reaches many blocks in one call,
// prepares the same statements at any size (`db/statements.ts`).
//
// A statement prepared inside a per-block loop holds its native memory until
// the call returns: the load's Library filing pass prepared eight a block,
// 3.3 GB at 100,000 blocks, and an Extends change sixteen (2026-10-05).
// Counted, not timed, so it runs every time.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { Database } from 'better-sqlite3'
import { TEMPLATE_KIND } from '@aleph/org'
import { generateNKeysBetween, newBlockId, type OutlineOp } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import {
  addTag,
  deleteTag,
  renameTag,
} from '../services/tag-edits.js'
import { createBlock } from '../services/block-edits.js'
import { addTagProperty } from '../services/tag-schema.js'
import { ensureTagContainer } from '../services/tag-blocks.js'
import { createPropertyDefinition } from '../services/property-definitions.js'
import type { Ctx } from '../services/context.js'
import { deleteRenderings } from '../services/delete-rendering.js'
import { reconcileSubtree } from '../services/library-filing.js'
import { applyOutlineEdit } from '../services/outline-edit.js'
import { setTagTask } from '../services/tag-tasks.js'
import { setTagExtends } from '../services/tag-extends.js'
import { restoreBlock, restoreBlocks, trashBlock } from '../services/trash.js'
import { loadWorkspace } from './load.js'
import { serializeWorkspace } from './sync.js'

const STAMP = '[2026-10-05 Mon 09:00]'
const uuid = (n: number) => `aa000000-0000-4000-a000-${n.toString(16).padStart(12, '0')}`
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const PROJECT = 'bb000000-0000-4000-a000-000000000001'
const WORK = 'cc000000-0000-4000-a000-000000000001'

/** `n` tagged blocks under one project, a value on some; the tag, and one to extend. */
function org(n: number): string {
  const out = [`* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}`]
  out.push(`*** Project\n${drawer(PROJECT)}`)
  for (let i = 0; i < n; i++) out.push(`**** Block ${i}  :work:\n${drawer(uuid(i), i % 3 === 0 ? `:note: v${i % 7}\n` : '')}`)
  out.push(`** Tags\n${drawer('00000000-0000-0000-0000-000000000004')}`)
  out.push(`*** work\n${drawer(WORK)}*** base\n${drawer('cc000000-0000-4000-a000-000000000002')}`)
  return out.join('')
}

/** Statements prepared by `op`, after the load when `op` is given; by the load otherwise. */
function prepares(n: number, op?: (ctx: Ctx, n: number) => void): number {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-statements-once-'))
  const db = openDatabase(dir)
  try {
    let count = 0
    const prepare = db.prepare.bind(db)
    const counting = () => {
      ;(db as { prepare: unknown }).prepare = (sql: string) => {
        count += 1
        return prepare(sql)
      }
    }
    if (op === undefined) counting()
    loadWorkspace(db, org(n))
    if (op !== undefined) {
      counting()
      op({ db: db as Database, requestOrgSync: () => {} }, n)
    }
    return count
  } finally {
    db.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

const OPERATIONS: Array<[string, (ctx: Ctx) => void]> = [
  ['binding a field to the tag', ctx => addTagProperty(ctx, 'work', createPropertyDefinition(ctx, 'status', 'free', false).id)],
  ['changing Extends', ctx => setTagExtends(ctx, WORK, ['base'])],
  ['renaming the tag', ctx => { renameTag(ctx, 'work', 'job') }],
  ['deleting the tag', ctx => deleteTag(ctx, 'work')],
  ['adding a Template row', ctx => createBlock(ctx, 'Checklist', null, ensureTagContainer(ctx, WORK, TEMPLATE_KIND, Date.now()), 'a0')],
  ['trashing a subtree', ctx => { trashBlock(ctx, PROJECT) }],
  [
    'restoring a subtree',
    ctx => {
      trashBlock(ctx, PROJECT)
      restoreBlock(ctx, PROJECT)
    },
  ],
  ['reconciling a subtree’s filing', ctx => { reconcileSubtree(ctx, PROJECT) }],
  ['tagging one more block', ctx => addTag(ctx, PROJECT, 'work')],
  ['a full render', ctx => void serializeWorkspace(ctx.db)],
]

// A large write of your own (EA15b part 3, docs/plans/ea15-the-budgets.md):
// a row's making prepared three statements a row (640 ms a thousand rows at
// 100,000 blocks), its taking away one a table a row (1,731 ms), a box one a
// row.
const HOME = '00000000-0000-0000-0000-000000000008'

/** `n` rows made under Home in one outline edit, as a paste at the key makes them. */
function make(ctx: Ctx, n: number, content = (i: number) => `row ${i}`): Array<{ blockId: string; placementId: string; position: string }> {
  const at = Date.now()
  const rows = generateNKeysBetween('a5', null, n).map((position, i) => ({ blockId: newBlockId(at + i), placementId: randomUUID(), position }))
  const ops: OutlineOp[] = rows.map((r, i) => ({ kind: 'create', ...r, parentId: HOME, content: content(i), at, task: null }))
  applyOutlineEdit(ctx, { ops })
  return rows
}

/** The undo of their making, last row first, as the window sends it. */
function unmake(ctx: Ctx, rows: ReturnType<typeof make>): void {
  applyOutlineEdit(ctx, { ops: [...rows].reverse().map((r) => ({ kind: 'trash', blockId: r.blockId, placementId: r.placementId, parentId: HOME, made: true })) })
}

const LARGE_WRITES: Array<[string, (ctx: Ctx, n: number) => void]> = [
  ['an outline edit making n rows', (ctx, n) => void make(ctx, n)],
  ['its undo', (ctx, n) => { unmake(ctx, make(ctx, n)) }],
  [
    'its redo',
    (ctx, n) => {
      const rows = make(ctx, n)
      unmake(ctx, rows)
      applyOutlineEdit(ctx, { ops: rows.map((r) => ({ kind: 'restore', blockId: r.blockId, placementId: r.placementId, parentId: HOME, position: r.position })) })
    },
  ],
  [
    'a selection of n rows deleted, then restored',
    (ctx, n) => {
      const rows = make(ctx, n)
      const answers = deleteRenderings(ctx, rows.map((r) => r.placementId))
      expect(answers.every((a) => a?.kind === 'trashed')).toBe(true)
      restoreBlocks(ctx, rows.map((r) => r.blockId))
      expect(ctx.db.prepare('SELECT COUNT(*) FROM trash').pluck().get()).toBe(0)
    },
  ],
  [
    'a selection of n empty rows deleted, then brought back',
    (ctx, n) => {
      const rows = make(ctx, n, () => '')
      const under = () => ctx.db.prepare('SELECT COUNT(*) FROM placements WHERE parent_id = ?').pluck().get(HOME) as number
      const live = under()
      const answers = deleteRenderings(ctx, rows.map((r) => r.placementId))
      expect(answers.every((a) => a?.kind === 'trashed')).toBe(true)
      expect(ctx.db.prepare('SELECT COUNT(*) FROM trash').pluck().get()).toBe(0)
      expect(under()).toBe(live - n)
      restoreBlocks(ctx, rows.map((r) => r.blockId))
      expect(under()).toBe(live)
    },
  ],
  [
    'deleting a tag whose task setting gives each of n rows a box',
    (ctx, n) => {
      setTagTask(ctx, WORK, { mode: 'on', fieldId: null, doneId: null, todoId: null })
      expect(ctx.db.prepare('SELECT COUNT(*) FROM blocks WHERE task_state IS NOT NULL').pluck().get()).toBe(n)
      deleteTag(ctx, 'work')
      expect(ctx.db.prepare('SELECT COUNT(*) FROM blocks WHERE task_state IS NOT NULL').pluck().get()).toBe(0)
    },
  ],
]

describe('statements are prepared once, whatever the size', () => {
  it('a load', () => {
    expect(prepares(200)).toBe(prepares(100))
  })

  it.each(OPERATIONS)('%s', (_label, op) => {
    expect(prepares(200, op)).toBe(prepares(100, op))
  })

  it.each(LARGE_WRITES)('%s', (_label, op) => {
    expect(prepares(60, op)).toBe(prepares(20, op))
  })
})
