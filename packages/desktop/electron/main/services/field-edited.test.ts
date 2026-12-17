// A field's change is an edit of the node holding it (backlog #1664): the
// "Date edited" sort and a bullet's tooltip read the node's own time.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { present } from '@aleph/shared'
import { DIRECTOR, PROJECT, SOURCE, STEP } from '../../../test-support/writer-workspace.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { addPropertyValue, removePropertyValue, reorderPropertyValues } from './block-properties.js'
import { updateBlock, createBlock } from './block-edits.js'

let dir: string
let db: Database
let ctx: Ctx

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-field-edited-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
  ctx = { db, requestOrgSync: () => {} }
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const editedAt = (id: string) => db.prepare('SELECT updated_at FROM blocks WHERE id = ?').pluck().get(id) as number
/** The node's time put long ago, so any edit shows. */
const age = (id: string) => db.prepare('UPDATE blocks SET updated_at = 1000 WHERE id = ?').run(id)

describe('a field change is an edit of its node', () => {
  it('adding a value, and one that names another node', () => {
    age(STEP)
    addPropertyValue(ctx, { id: 'n1', blockId: STEP, propertyId: DIRECTOR }, 'Wong', null)
    expect(editedAt(STEP)).toBeGreaterThan(1000)
    age(STEP)
    const made = createBlock(ctx, 'Lara', null, null, 'a0').block.id
    addPropertyValue(ctx, { id: 'n2', blockId: STEP, propertyId: DIRECTOR }, 'Lara', made)
    expect(editedAt(STEP)).toBeGreaterThan(1000)
  })

  it('removing a value, and putting the values in another order', () => {
    const first = addPropertyValue(ctx, { id: 'n1', blockId: STEP, propertyId: DIRECTOR }, 'Wong', null)
    const second = addPropertyValue(ctx, { id: 'n1', blockId: STEP, propertyId: DIRECTOR }, 'Lara', null)
    age(STEP)
    reorderPropertyValues(ctx, 'n1', [second.id, first.id])
    expect(editedAt(STEP)).toBeGreaterThan(1000)
    age(STEP)
    removePropertyValue(ctx, first.id)
    expect(editedAt(STEP)).toBeGreaterThan(1000)
  })

  it('typing in a value of the field’s own, and leaves a shared node’s holder alone', () => {
    const value = addPropertyValue(ctx, { id: 'n1', blockId: STEP, propertyId: DIRECTOR }, 'Wong', null)
    age(STEP)
    updateBlock(ctx, present(value.refBlockId), 'Chen Ka-wing', null)
    expect(editedAt(STEP)).toBeGreaterThan(1000)

    const shared = createBlock(ctx, 'Lara', null, PROJECT, 'a1').block.id
    addPropertyValue(ctx, { id: 'n1', blockId: STEP, propertyId: DIRECTOR }, 'Lara', shared)
    age(STEP)
    updateBlock(ctx, shared, 'Lena Fabra', null)
    expect(editedAt(STEP)).toBe(1000)
  })
})
