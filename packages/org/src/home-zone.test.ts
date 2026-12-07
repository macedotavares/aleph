// The files' times in the workspace's home zone (docs/plans/home-time-zone.md):
// a process on another zone's clock writes and reads them as the home zone's.

import { newBlockId, present } from '@aleph/shared'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { libraryFile, splitText } from './folder.js'
import { parse } from './parse.js'
import { serialize } from './serialize.js'
import { emptySerializeData } from './serialize-types.js'
import { formatOrgTimestamp, parseCreatedValue } from './timestamp.js'
import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID, ROOT_BLOCK_ID } from './types.js'

const HOME = 'Europe/Lisbon'
const was = process.env['TZ']

/** A September meeting at 10:00 in Lisbon, 08:00 in Cape Verde. */
const MEETING = Date.UTC(2026, 8, 15, 9, 0)

beforeEach(() => {
  // The trip of 2026-11-04: the Mac on Cape Verde time, UTC−1.
  process.env['TZ'] = 'Atlantic/Cape_Verde'
  // The clock moved before a case holds anything away from home: a run that leaves it on the computer's zone (a
  // worker thread, which reads TZ once) fails here, where a case could pass on a Mac set to Lisbon (O2,
  // docs/test-audit.md).
  expect(new Date(MEETING).getTimezoneOffset()).toBe(60)
})
afterEach(() => {
  if (was === undefined) delete process.env['TZ']
  else process.env['TZ'] = was
})

describe('the home zone, away from home', () => {
  it('writes and reads a time as Lisbon\'s clock reads it', () => {
    expect(new Date(MEETING).getHours()).toBe(8)
    expect(formatOrgTimestamp(MEETING, HOME)).toBe('[2026-09-15 Tue 10:00]')
    expect(parseCreatedValue('[2026-09-15 Tue 10:00]', HOME)).toBe(MEETING)
  })

  it('loads and writes a heading\'s times unchanged', () => {
    const text = [
      '* Root',
      ':PROPERTIES:',
      `:ID: ${ROOT_BLOCK_ID}`,
      ':CREATED: [2026-09-01 Tue 09:00]',
      ':END:',
      '** Home',
      ':PROPERTIES:',
      `:ID: ${HOME_BLOCK_ID}`,
      ':CREATED: [2026-09-01 Tue 09:00]',
      ':END:',
      '*** DONE Meeting with Ana',
      'CLOSED: [2026-09-15 Tue 11:30]',
      ':PROPERTIES:',
      ':ID: 3c6f1a52-5f43-4e0a-9d4b-2b1f0c8f2a10',
      ':CREATED: [2026-09-15 Tue 10:00]',
      ':UPDATED: [2026-09-15 Tue 11:30]',
      ':END:',
      '',
    ].join('\n')
    const blocks = parse(text, HOME)
    const row = present(blocks.find(b => b.content === 'Meeting with Ana'))
    expect(row.createdAt).toBe(MEETING)
    expect(row.updatedAt).toBe(MEETING + 90 * 60_000)
    expect(row.closedAt).toBe(MEETING + 90 * 60_000)

    const data = emptySerializeData(HOME)
    for (const b of blocks) data.blocks.set(present(b.id), [b.content, present(b.createdAt), b.updatedAt ?? present(b.createdAt)])
    data.children.set(ROOT_BLOCK_ID, [HOME_BLOCK_ID])
    data.children.set(HOME_BLOCK_ID, [present(row.id)])
    data.taskStates.set(present(row.id), 'done')
    data.closedAt.set(present(row.id), present(row.closedAt))
    expect(serialize(data)).toBe(text)
  })

  it('files a Library page by its month in Lisbon', () => {
    // 00:30 on 1 November in Lisbon is 23:30 on 31 October in Cape Verde.
    const made = Date.UTC(2026, 10, 1, 0, 30)
    expect(new Date(made).getMonth()).toBe(9)
    expect(libraryFile(made, HOME)).toBe('library/2026-11.org')
    const page = newBlockId(made)
    const files = splitText(
      [
        '* Root',
        `:PROPERTIES:\n:ID: ${ROOT_BLOCK_ID}\n:END:`,
        '** Home',
        `:PROPERTIES:\n:ID: ${HOME_BLOCK_ID}\n:END:`,
        '** Library',
        `:PROPERTIES:\n:ID: ${LIBRARY_BLOCK_ID}\n:END:`,
        '*** A page',
        `:PROPERTIES:\n:ID: ${page}\n:END:`,
        '',
      ].join('\n'),
      HOME,
    )
    expect(files.get('library/2026-11.org')).toBe(`* A page\n:PROPERTIES:\n:ID: ${page}\n:END:\n`)
    expect(files.has('library/2026-10.org')).toBe(false)
  })
})
