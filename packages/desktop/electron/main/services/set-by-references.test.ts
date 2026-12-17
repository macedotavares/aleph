// A field a variable sets reads its value from the node, never from a value
// it was once given: turning a Date field to Block created leaves the values
// it held in the file, unread (docs/engine.md, Set by). A day's References
// listed such a stale value under "Appears as" (backlog #1670).

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { HOME, SOURCE } from '../../../test-support/writer-workspace.js'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { createBlock } from './block-edits.js'
import { addPropertyValue } from './block-properties.js'
import { getOrCreateDate } from './calendar-dates.js'
import type { Ctx } from './context.js'
import { positionAfterLast } from './positions.js'
import { createPropertyDefinition, updatePropertyDefinition } from './property-definitions.js'
import { getBlockReferences } from './references.js'
import { fieldRowId } from './tag-fields.js'
import { present } from '@aleph/shared'

let dir: string
let db: Database
const ctx = (): Ctx => ({ db, requestOrgSync: () => {} })

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-set-by-references-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

/** The groups of "Appears as" on a day's page, by field name. */
function appearsAs(dayId: string): string[] {
  return getBlockReferences(ctx(), dayId, 50, 0, 50, 0, 50, 0, dayId).appearsAsProperty.map((g) => g.propertyName)
}

describe('a day listing the fields whose value is that day', () => {
  it('lists a Date field holding the day', () => {
    const day = getOrCreateDate(ctx(), 2026, 1, 5).dayId
    const when = createPropertyDefinition(ctx(), 'when', 'date', false).id
    const row = createBlock(ctx(), 'a row', null, HOME, positionAfterLast(db, HOME)).block.id
    addPropertyValue(ctx(), { id: fieldRowId(row, when), blockId: row, propertyId: when }, present('2026-01-05T09:30'), null)
    expect(appearsAs(day)).toEqual(['when'])
  })

  it('leaves out a value a field kept from before a variable began to set it', () => {
    const day = getOrCreateDate(ctx(), 2026, 1, 5).dayId
    const when = createPropertyDefinition(ctx(), 'when', 'date', false).id
    const row = createBlock(ctx(), 'a row', null, HOME, positionAfterLast(db, HOME)).block.id
    addPropertyValue(ctx(), { id: fieldRowId(row, when), blockId: row, propertyId: when }, present('2026-01-05T09:30'), null)
    updatePropertyDefinition(ctx(), when, { setBy: 'created' })
    expect(appearsAs(day)).toEqual([])
    updatePropertyDefinition(ctx(), when, { setBy: null })
    expect(appearsAs(day)).toEqual(['when'])
  })
})
