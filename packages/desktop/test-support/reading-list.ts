// Ana's reading list, the workspace N4's reading tests publish from
// (docs/plans/n4-publish.md, step 6): 12 books and 27 notes under them, a
// friend, an author and a library card that stay private, an earlier node the
// instance already holds, a calendar day with a row in it, and a node of
// 2,000 rows. Every name and title is invented.

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { DAYS_BLOCK_ID, LIBRARY_BLOCK_ID, PROPERTIES_BLOCK_ID, TAGS_BLOCK_ID, dayBlockId, monthBlockId, present, yearBlockId } from '@aleph/shared'
import { openDatabase } from '../electron/main/db/index.js'
import { loadWorkspace } from '../electron/main/org-sync/load.js'
import type { Ctx } from '../electron/main/services/context.js'

const STAMP = '[2026-12-20 Sun 10:00]'
const ROOT = '00000000-0000-0000-0000-000000000001'
export const HOME = '00000000-0000-0000-0000-000000000008'

const id = (group: number, n: number) => `ad${String(group).padStart(6, '0')}-0000-4000-a000-${String(n).padStart(12, '0')}`

/** The node Ana publishes. */
export const LIST = id(0, 1)
/** The twelve books, in the list's order. */
export const BOOKS = Array.from({ length: 12 }, (_, i) => id(1, i + 1))
/** The 27 notes under the books, in the outline's order. */
export const NOTES = Array.from({ length: 27 }, (_, i) => id(2, i + 1))
/** A friend a note mentions, outside the list. */
export const BEA = id(3, 1)
/** An author, outside the list, whom a book's Author field names. */
export const ILSE = id(3, 2)
/** A node the instance already holds for Ana, published before. */
export const EARLIER = id(3, 3)
/** A node only a code block names. */
export const CARD = id(3, 4)
const AUTHOR = id(4, 1)
const SEQUEL = id(4, 2)
const RATING = id(4, 3)
export const DAY = dayBlockId(2026, 12, 24)
export const DAY_ROW = id(5, 1)
/** The node of 2,000 rows: 50 sections of 39 rows each. */
export const BIG = id(6, 1)

export const TITLES = [
  'The Salt Road',
  'A Map of Small Rivers',
  'Winter Orchard',
  'The Lantern Clerk',
  'Paper Harbours',
  'North of the Quiet',
  'The Glass Almanac',
  'Seven Bridges Down',
  'A Field of Clocks',
  'The Last Ferry',
  'Borrowed Weather',
  'The Keeper of Tides',
]
/** The second book, which a note and the first book's Sequel field name, and its title. */
const SECOND = present(BOOKS[1])
const SECOND_TITLE = present(TITLES[1])

/** A heading at `level` with its drawer, `keys` and `body` after it. */
function heading(level: number, title: string, of: string, keys = '', body = ''): string {
  return `${'*'.repeat(level)} ${title}\n:PROPERTIES:\n:ID: ${of}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n${keys}:END:\n${body}`
}

/** A year, a month or a day, whose id holds its date. */
const dated = (level: number, title: string, of: string) => `${'*'.repeat(level)} ${title}\n:PROPERTIES:\n:ID: ${of}\n:END:\n`

/** The notes of book `b`: three under each of the first three books, two under the others, the sixth under the fifth. */
function notesOf(b: number): string {
  const first = b < 3 ? b * 3 : 9 + (b - 3) * 2
  const count = b < 3 ? 3 : 2
  let out = ''
  for (let n = first; n < first + count; n++) out += noteHeading(n)
  return out
}

/** Note `n`, five stars down, or six for the one under another note. */
function noteHeading(n: number): string {
  const note = present(NOTES[n])
  if (n === 0) return heading(5, `Lent by [[id:${BEA}][Bea]] in the spring`, note)
  if (n === 1) return heading(5, `Read alongside [[id:${SECOND}][${SECOND_TITLE}]] and [[id:${EARLIER}][my notes from last year]]`, note)
  if (n === 2) return heading(5, '', note, ':KIND: code\n', `#+begin_src python :results output\nprint("[[id:${CARD}][Library card]]")\n#+end_src\n`)
  if (n === 5) return heading(6, 'A line worth keeping', note)
  return heading(5, `Note ${n + 1}`, note)
}

/** Book `b`, its fields and parts, and its notes. */
function book(b: number): string {
  const title = present(TITLES[b])
  const of = present(BOOKS[b])
  if (b === 0) {
    const keys = `:ICON: 🌒\n:author: [[id:${ILSE}][Ilse Marrow]]\n:sequel: [[id:${SECOND}][${SECOND_TITLE}]]\n:rating: 5\n`
    return heading(4, `DONE ${title}  :book:science_fiction:`, of, keys, 'Bea lent me this\n') + notesOf(b)
  }
  return heading(4, `${b === 1 ? 'TODO ' : ''}${title}  :book:`, of) + notesOf(b)
}

/** The reading list's workspace as one text, in the writer's shape. */
export const READING_LIST =
  heading(1, 'Root', ROOT) +
  heading(2, 'Home', HOME) +
  heading(3, 'Reading list', LIST, ':ICON: 📚\n') +
  TITLES.map((_, b) => book(b)).join('') +
  heading(3, 'Bea', BEA) +
  heading(3, 'My notes from last year', EARLIER) +
  heading(3, 'Library card', CARD) +
  heading(2, 'Library', LIBRARY_BLOCK_ID) +
  heading(3, 'Ilse Marrow', ILSE) +
  heading(2, 'Calendar', DAYS_BLOCK_ID) +
  dated(3, '2026', yearBlockId(2026)) +
  dated(4, '2026-12 December', monthBlockId(2026, 12)) +
  dated(5, '2026-12-24 Thursday', DAY) +
  heading(6, `Finished [[id:${present(BOOKS[0])}][${present(TITLES[0])}]]`, DAY_ROW) +
  heading(2, 'Tags', TAGS_BLOCK_ID) +
  heading(3, 'book', id(7, 1)) +
  heading(3, 'science_fiction', id(7, 2)) +
  heading(2, 'Properties', PROPERTIES_BLOCK_ID) +
  heading(3, 'Author', AUTHOR, ':TYPE: free\n:MULTI: false\n') +
  heading(3, 'Sequel', SEQUEL, ':TYPE: free\n:MULTI: false\n') +
  heading(3, 'Rating', RATING, ':TYPE: number\n:MULTI: false\n')

/** The id of row `n` of the node of 2,000 rows. */
export const bigRow = (n: number) => id(8, n + 1)

/** A workspace holding the node of 2,000 rows under Home. */
export function bigWorkspace(): string {
  let out = heading(1, 'Root', ROOT) + heading(2, 'Home', HOME) + heading(3, 'Everything I read in 2026', BIG)
  for (let s = 0; s < 50; s++) {
    out += heading(4, `Section ${s + 1}`, bigRow(s * 40))
    for (let r = 1; r < 40; r++) out += heading(5, `Row ${s + 1}.${r}`, bigRow(s * 40 + r))
  }
  return out + heading(2, 'Library', LIBRARY_BLOCK_ID)
}

/** `fn` on an index loaded from `source`, in a folder of its own that is removed after. */
export async function withWorkspace<T>(source: string, fn: (ctx: Ctx, db: Database) => T | Promise<T>): Promise<T> {
  const dir = mkdtempSync(join(tmpdir(), 'aleph-reading-list-'))
  try {
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, source)
      return await fn({ db, requestOrgSync: () => {} }, db)
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
