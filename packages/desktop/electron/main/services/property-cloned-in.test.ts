// A property's "Cloned in" leaves out the places it holds inside a tag's
// Fields container, which "Used by tags" lists (`tag_properties`). A place
// anywhere else still shows. A row's count still counts those places,
// which References lists under Used by tags.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { batchUnlistedPlacements, getBlockReferences } from './placements.js'

const STAMP = '[2026-09-30 Wed 12:00]'
const TASK = 'ee000000-0000-4000-a000-000000000001'
const AREA = 'ee000000-0000-4000-a000-000000000003'
const TASK_FIELDS = 'ee000000-0000-4000-a000-000000000011'
const AREA_FIELDS = 'ee000000-0000-4000-a000-000000000031'
const DUE = 'ef000000-0000-4000-a000-000000000002'
const SHELF = 'ea000000-0000-4000-a000-000000000001'

function heading(level: number, title: string, id: string, extra = ''): string {
  return `${'*'.repeat(level)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n${extra}:END:\n`
}

const SOURCE =
  heading(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  heading(2, 'Library', '00000000-0000-0000-0000-000000000002') +
  heading(3, 'Shelf', SHELF) +
  `**** [[ref:${DUE}][due]]\n` +
  heading(2, 'Tags', '00000000-0000-0000-0000-000000000004') +
  heading(3, 'task', TASK) +
  heading(4, 'Fields', TASK_FIELDS, ':KIND: fields\n') +
  `***** [[ref:${DUE}][due]]\n` +
  heading(3, 'area', AREA) +
  heading(4, 'Fields', AREA_FIELDS, ':KIND: fields\n') +
  `***** [[ref:${DUE}][due]]\n` +
  heading(2, 'Properties', '00000000-0000-0000-0000-000000000005') +
  heading(3, 'due', DUE, ':TYPE: free\n:MULTI: false\n')

function withCtx<T>(fn: (ctx: Ctx) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-cloned-in-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, SOURCE)
      return fn({ db, requestOrgSync: () => {} })
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

describe('a property in tags\' Fields, in Cloned in', () => {
  it('leaves out the Fields containers and keeps a place elsewhere', () => {
    withCtx((ctx) => {
      const parents = ctx.db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().all(DUE)
      expect(parents).toEqual(expect.arrayContaining([TASK_FIELDS, AREA_FIELDS, SHELF]))
      const refs = getBlockReferences(ctx, DUE, 50, 0, 50, 0, 50, 0, null)
      const listed = refs.clonedIn.map((c) => c.parent.block.id)
      expect(listed).toContain(SHELF)
      expect(listed).not.toContain(TASK_FIELDS)
      expect(listed).not.toContain(AREA_FIELDS)
      expect(refs.clonedInTotal).toBe(listed.length)
    })
  })

  it('keeps the Fields places in a row\'s reference count, since References lists them under Used by tags', () => {
    // Your decision of 2026-09-30, kept on 2026-11-25: a field's row under
    // Properties counts its places in tags' Fields (e2e/field-reference-count.spec.ts).
    withCtx((ctx) => {
      expect(batchUnlistedPlacements(ctx, [DUE]).get(DUE) ?? 0).toBe(0)
    })
  })
})
