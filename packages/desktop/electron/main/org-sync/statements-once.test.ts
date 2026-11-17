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
import type { Database } from 'better-sqlite3'
import { TEMPLATE_KIND } from '@aleph/org'
import { openDatabase } from '../db/index.js'
import {
  addTag,
  addTagProperty,
  createBlock,
  createPropertyDefinition,
  deleteTag,
  ensureTagContainer,
  renameTag,
} from '../services/blocks.js'
import type { Ctx } from '../services/context.js'
import { reconcileSubtree } from '../services/library-filing.js'
import { setTagExtends } from '../services/tag-extends.js'
import { restoreBlock, trashBlock } from '../services/trash.js'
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
function prepares(n: number, op?: (ctx: Ctx) => void): number {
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
      op({ db: db as Database, requestOrgSync: () => {} })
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
  ['renaming the tag', ctx => renameTag(ctx, 'work', 'job')],
  ['deleting the tag', ctx => deleteTag(ctx, 'work')],
  ['adding a Template row', ctx => createBlock(ctx, 'Checklist', null, ensureTagContainer(ctx, WORK, TEMPLATE_KIND, Date.now()), 'a0')],
  ['trashing a subtree', ctx => trashBlock(ctx, PROJECT)],
  [
    'restoring a subtree',
    ctx => {
      trashBlock(ctx, PROJECT)
      restoreBlock(ctx, PROJECT)
    },
  ],
  ['reconciling a subtree’s filing', ctx => reconcileSubtree(ctx, PROJECT)],
  ['tagging one more block', ctx => addTag(ctx, PROJECT, 'work')],
  ['a full render', ctx => void serializeWorkspace(ctx.db)],
]

describe('statements are prepared once, whatever the size', () => {
  it('a load', () => {
    expect(prepares(200)).toBe(prepares(100))
  })

  it.each(OPERATIONS)('%s', (_label, op) => {
    expect(prepares(200, op)).toBe(prepares(100, op))
  })
})
