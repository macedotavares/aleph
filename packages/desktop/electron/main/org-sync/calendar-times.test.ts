// A year's, a month's and a day's times are their date's
// (docs/plans/leaner-files.md, decisions 9 and 10): a load gives them their
// date's midnight in the home zone, leaving aside any time an older file
// wrote, and the index holds them there between loads, whatever a write on
// a day or a month sets.

import { describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { dayBlockId, monthBlockId, present } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { setBlockNote } from '../services/block-edits.js'
import { getOrCreateDate } from '../services/calendar-dates.js'
import { setBlockView } from '../services/views.js'
import { loadFiles } from './load-files.js'
import { readFolderText } from './test-support.js'

const ZONE = 'UTC'
const HOME = '00000000-0000-0000-0000-000000000008'
const MONTH = '01a00000-0000-7000-8000-0000000000a1'
const DAY = '01a00000-0000-7000-8000-0000000000a2'
const ROW = '019a4881-5c58-7000-8000-000000000001'

const HOME_FILE = (rows = '') =>
  `:PROPERTIES:\n:ID: ${HOME}\n:CREATED: [2026-09-30 Wed 12:00]\n:END:\n#+title: Home\n` + rows

const drawer = (id: string, times: string) => `:PROPERTIES:\n:ID: ${id}\n${times}:END:\n`

/** A month file with random ids, and times of day, as files before docs/plans/leaner-files.md wrote them. */
const OLD_MONTH = (times: boolean) =>
  drawer(MONTH, times ? ':CREATED: [2026-11-01 Sun 10:24]\n' : '') +
  '#+title: 2026-11 November\n' +
  '* 2026-11-03 Tuesday\n' +
  drawer(DAY, times ? ':CREATED: [2026-11-03 Tue 10:24]\n:UPDATED: [2026-11-04 Wed 08:00]\n' : '')

const BARE_MONTH =
  '#+title: 2026-11 November\n* 2026-11-03 Tuesday\n** A row on a day written bare\n' + drawer(ROW, ':CREATED: [2026-11-03 Tue 09:15]\n')

const midnight = (m: number, d: number) => Date.UTC(2026, m - 1, d)

/** A folder of `files`, loaded into a fresh index, handed to `fn`. */
function withLoad<T>(files: Record<string, string>, fn: (db: Database) => T): T {
  const root = mkdtempSync(join(tmpdir(), 'aleph-calendar-times-'))
  try {
    const folder = join(root, 'w')
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(join(folder, path, '..'), { recursive: true })
      writeFileSync(join(folder, path), text, 'utf8')
    }
    const db = openDatabase(join(root, 'index'))
    try {
      loadFiles(db, readFolderText(folder), { zone: ZONE })
      return fn(db)
    } finally {
      db.close()
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

const times = (db: Database, id: string) =>
  db.prepare('SELECT created_at, updated_at FROM blocks WHERE id = ?').get(id) as { created_at: number; updated_at: number } | undefined

const parentOf = (db: Database, id: string) => db.prepare('SELECT parent_id FROM placements WHERE block_id = ?').pluck().get(id)

describe("a calendar heading's times", () => {
  it("are its date's midnight at a load, whatever times its drawer holds", () => {
    const read = (withTimes: boolean) =>
      withLoad({ 'home.org': HOME_FILE(), 'calendar/2026-11.org': OLD_MONTH(withTimes) }, db => [times(db, MONTH), times(db, DAY)])
    const expected = [
      { created_at: midnight(11, 1), updated_at: midnight(11, 1) },
      { created_at: midnight(11, 3), updated_at: midnight(11, 3) },
    ]
    expect(read(true)).toEqual(expected)
    expect(read(false)).toEqual(expected)
  })

  it('reads a month file and a day written bare with their date ids, at midnight, the row under the day', () => {
    withLoad({ 'home.org': HOME_FILE(), 'calendar/2026-11.org': BARE_MONTH }, db => {
      const month = monthBlockId(2026, 11)
      const day = dayBlockId(2026, 11, 3)
      expect(times(db, month)).toEqual({ created_at: midnight(11, 1), updated_at: midnight(11, 1) })
      expect(times(db, day)).toEqual({ created_at: midnight(11, 3), updated_at: midnight(11, 3) })
      expect(parentOf(db, day)).toBe(month)
      expect(parentOf(db, ROW)).toBe(day)
      expect(present(times(db, ROW)).created_at).toBe(Date.UTC(2026, 10, 3, 9, 15))
    })
  })

  it('stay at midnight in the index after a note on the day and a view on the month', () => {
    withLoad({ 'home.org': HOME_FILE() }, db => {
      const ctx = { db, requestOrgSync: () => {} }
      const { dayId, monthId, yearId } = getOrCreateDate(ctx, 2026, 11, 3)
      setBlockNote(ctx, dayId, 'A line')
      setBlockView(ctx, monthId, { sort: { by: 'created', propertyId: null, desc: true }, groupPropertyId: null, hideDone: false, showFields: null, showPath: false })
      expect(times(db, dayId)).toEqual({ created_at: midnight(11, 3), updated_at: midnight(11, 3) })
      expect(times(db, monthId)).toEqual({ created_at: midnight(11, 1), updated_at: midnight(11, 1) })
      expect(times(db, yearId)).toEqual({ created_at: midnight(1, 1), updated_at: midnight(1, 1) })
    })
  })

  it("dates a day it makes at its midnight when another block holds the date's id", () => {
    const held = `* A heading holding the 4th's id\n${drawer(dayBlockId(2026, 11, 4), ':CREATED: [2026-11-20 Fri 15:00]\n')}`
    withLoad({ 'home.org': HOME_FILE(held) }, db => {
      const ctx = { db, requestOrgSync: () => {} }
      const { dayId } = getOrCreateDate(ctx, 2026, 11, 4)
      expect(dayId).not.toBe(dayBlockId(2026, 11, 4))
      expect(present(times(db, dayId)).created_at).toBe(midnight(11, 4))
    })
  })
})
