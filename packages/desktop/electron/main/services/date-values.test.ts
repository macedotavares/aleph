// A day's page finds the Date values that cover it by two indexes (migration
// v38, `DATE_VALUES_COVERING_DAY_SQL`): held to the rule it replaced, which
// tested every date value, over random values of every form, and read
// without a scan of the values.

import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { HOME, SOURCE } from '../../../test-support/writer-workspace.js'
import { openDatabase } from '../db/index.js'
import { partialIndexes, planOf, wholeScans } from '../db/whole-scans.js'
import { loadWorkspace } from '../org-sync/load.js'
import { createBlock } from './block-edits.js'
import { addPropertyValue } from './block-properties.js'
import { createPropertyDefinition } from './property-definitions.js'
import type { Ctx } from './context.js'
import { DATE_FIELD_SQL, DATE_FIRST_DAY_SQL, DATE_LAST_DAY_SQL, DATE_VALUES_COVERING_DAY_SQL } from './date-values.js'
import { positionAfterLast } from './positions.js'
import { fieldRowId } from './tag-fields.js'
import { present } from '@aleph/shared'

let dir: string
let db: Database

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'aleph-date-values-'))
  db = openDatabase(dir)
  loadWorkspace(db, SOURCE)
})

afterEach(() => {
  db.close()
  rmSync(dir, { recursive: true, force: true })
})

const ctx = (): Ctx => ({ db, requestOrgSync: () => {} })

/** The rule before v38: every Date value's first and last day compared. */
const EVERY_VALUE = `SELECT bpv.id FROM block_properties bp JOIN block_property_values bpv ON bpv.property_id = bp.id
  WHERE ${DATE_FIELD_SQL} AND ${DATE_FIRST_DAY_SQL} <= ? AND ${DATE_LAST_DAY_SQL} >= ?`

function random(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

const day = (n: number) => new Date(Date.UTC(2026, 0, 1) + n * 86_400_000).toISOString().slice(0, 10)

describe("a day's Date values", () => {
  it('are the ones the old rule found, for every form a value takes', () => {
    const when = createPropertyDefinition(ctx(), 'when', 'date', false).id
    const note = createPropertyDefinition(ctx(), 'note', 'free', false).id
    const r = random(7)
    for (let i = 0; i < 400; i++) {
      const holder = createBlock(ctx(), `row ${i}`, null, HOME, positionAfterLast(db, HOME)).block.id
      const a = Math.floor(r() * 60)
      const b = a + Math.floor(r() * 5)
      const forms = [
        day(a),
        `${day(a)}T${String(Math.floor(r() * 24)).padStart(2, '0')}:30`,
        `${day(a)}/${day(b)}`,
        `${day(a)}T09:00/${day(b)}T17:00`,
      ]
      addPropertyValue(ctx(), { id: fieldRowId(holder, when), blockId: holder, propertyId: when }, present(forms[i % 4]), null)
      // Text that looks like a date, and a web link, in a field that holds no dates.
      addPropertyValue(ctx(), { id: fieldRowId(holder, note), blockId: holder, propertyId: note }, i % 2 === 0 ? `${day(a)} notes` : `https://x.test/${day(a)}/a`, null)
    }
    for (let n = -2; n < 70; n++) {
      const d = day(n)
      const old = (db.prepare(EVERY_VALUE).pluck().all(d, d) as string[]).sort()
      const now = (db.prepare(DATE_VALUES_COVERING_DAY_SQL).pluck().all(d, d, d) as string[]).sort()
      expect(now, d).toEqual(old)
    }
  })

  it("leave out a Date field's text that is no date, which the old rule could take", () => {
    const when = createPropertyDefinition(ctx(), 'when', 'date', false).id
    for (const [i, text] of ['20/30', 'soon', '2026/2027'].entries()) {
      const holder = createBlock(ctx(), `odd ${i}`, null, HOME, positionAfterLast(db, HOME)).block.id
      addPropertyValue(ctx(), { id: fieldRowId(holder, when), blockId: holder, propertyId: when }, text, null)
    }
    expect(db.prepare(DATE_VALUES_COVERING_DAY_SQL).pluck().all('2026-01-05', '2026-01-05', '2026-01-05')).toEqual([])
  })

  it('are read through the two indexes, never a scan of every value', () => {
    const plan = planOf(db, DATE_VALUES_COVERING_DAY_SQL, ['2026-01-05', '2026-01-05', '2026-01-05'])
    expect(plan.join('\n')).toContain('idx_bpv_date_day')
    expect(plan.join('\n')).toContain('idx_bpv_date_range')
    expect(wholeScans(DATE_VALUES_COVERING_DAY_SQL, plan, partialIndexes(db))).toEqual([])
  })
})
