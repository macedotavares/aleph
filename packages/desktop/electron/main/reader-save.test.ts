// A computer that reads the files saves after a take by heading, from Aleph's
// copy of each file it holds nothing back of (#167,
// docs/plans/reader-save-by-heading.md, E75): two sessions over one folder,
// each with its own app data, as `writer-role.test.ts` runs them. The save
// renders only the headings the take reached, and a file held back still
// renders whole, so the reader's own edit stands once the role passes to it.

import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'
import { LIBRARY_BLOCK_ID } from '@aleph/shared'
import { HOME_BLOCK_ID, ROOT_BLOCK_ID } from '@aleph/org'
import { writeFolderText } from './org-sync/test-support.js'
import { renderFolder } from './org-sync/sync.js'
import { updateBlock } from './services/block-edits.js'
import { readOrgTexts } from './workspace-folder.js'
import type { WorkspaceSession } from './workspace-session.js'
import { sleep } from '../../test-support/session-waits.js'
import { NOTE, computer, contentOf, ctxOf, drawer, folder, setUpSessions, tearDownSessions, typeOn, until } from '../../test-support/writer-sessions.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const PAGE = 'aa000000-0000-4000-a000-000000000006'
const MONTH = 'library/2026-10.org'
const HOME = 'home.org'
/** The id of row `n` of section `k`; section `k` itself is `row(k, 0)`. */
const row = (k: number, n: number) => `ab000000-0000-4000-a${String(k).padStart(3, '0')}-${String(n).padStart(12, '0')}`

/** A page of October under the Library: 40 sections of 50 rows, 2,041 headings in its month's file. */
const TEXT =
  `* Root\n${drawer(ROOT_BLOCK_ID)}** Home\n${drawer(HOME_BLOCK_ID)}*** A note worth keeping\n${drawer(NOTE)}` +
  `** Library\n${drawer(LIBRARY_BLOCK_ID)}*** A long page of October\n${drawer(PAGE)}` +
  Array.from({ length: 40 }, (_, i) => {
    const k = i + 1
    return `**** Section ${k}\n${drawer(row(k, 0))}` + Array.from({ length: 50 }, (_, j) => `***** Row ${k}.${j + 1}\n${drawer(row(k, j + 1))}`).join('')
  }).join('')

beforeEach(() => {
  setUpSessions()
  writeFolderText(folder, TEXT)
})
afterEach(tearDownSessions)

const texts = () => readOrgTexts(folder, [MONTH, HOME])

/** Two computers, the first writing the files, the second having taken a change that reached `home.org` alone. */
async function two(): Promise<[writer: WorkspaceSession, reader: WorkspaceSession]> {
  const warn = vi.spyOn(console, 'warn')
  const a = await computer('a')
  const b = await computer('b')
  // Both documents seeded first: a page this long seeds over several ticks, and
  // an edit typed meanwhile joins the first's seed, which no log carries.
  try {
    await until(() => warn.mock.calls.filter((call) => String(call[0]).includes('seeded its document')).length >= 2, 30_000)
  } finally {
    warn.mockRestore()
  }
  typeOn(a, NOTE, 'Typed on the first')
  await until(() => a.writesFiles() && !b.writesFiles())
  await until(() => texts().get(HOME)?.includes('Typed on the first') === true)
  await until(() => contentOf(b, NOTE) === 'Typed on the first')
  // The reader's save after that take lands before any test reads the log.
  await sleep(1500)
  return [a, b]
}

/** Each save's line on a computer that holds back its files: the files it rendered and the rows it read, a whole render's rows unbounded. */
function heldBack(log: MockInstance): Array<{ files: number; rows: number }> {
  const lines = log.mock.calls.map((call) => String(call[0])).filter((line) => line.includes('held back for the computer that writes them'))
  return lines.flatMap((line) => {
    if (line.includes('everything rendered')) return [{ files: Number.POSITIVE_INFINITY, rows: Number.POSITIVE_INFINITY }]
    const m = /\((?:.*: )?(\d+) blocks and (\d+) child lists named, (\d+) files? rendered, (\d+) rows read\)$/u.exec(line)
    return m === null ? [] : [{ files: Number(m[3]), rows: Number(m[4]) }]
  })
}

describe('a computer that reads the files, saving after a take', () => {
  it('reads the rows a take reached by the hundred, in a file of 2,040 rows', async () => {
    const [a, b] = await two()
    const log = vi.spyOn(console, 'log')
    try {
      typeOn(a, row(7, 20), 'Row 7.20, edited on the first')
      await until(() => contentOf(b, row(7, 20)) === 'Row 7.20, edited on the first')
      await until(() => heldBack(log).some((save) => save.files > 0))
      expect(Math.max(...heldBack(log).map((save) => save.rows))).toBeLessThan(200)
    } finally {
      log.mockRestore()
    }
  }, 60_000)

  it('holds its own edit through the role passing, its files a whole render of its index', async () => {
    const [a, b] = await two()
    // No gesture: the role stays with the first, and the second holds the month back.
    updateBlock(ctxOf(b), row(3, 5), 'Row 3.5, edited on the second', null)
    typeOn(a, row(7, 20), 'Row 7.20, edited on the first')
    await until(() => contentOf(b, row(7, 20)) === 'Row 7.20, edited on the first')
    typeOn(b, NOTE, 'Typed on the second')
    await until(() => b.writesFiles() && !a.writesFiles())
    await until(() => {
      const now = texts()
      const month = now.get(MONTH) ?? ''
      return (
        month.includes('Row 3.5, edited on the second') &&
        month.includes('Row 7.20, edited on the first') &&
        now.get(HOME)?.includes('Typed on the second') === true
      )
    })
    await sleep(1500)
    const rendered = renderFolder(ctxOf(b).db).files
    for (const [path, text] of texts()) expect(text).toBe(rendered.get(path))
  }, 60_000)
})
