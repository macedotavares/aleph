// A file that goes away and comes back, with two computers and a stand-in sync between them (backlog #2019,
// docs/plans/returning-files.md): the sync carries a delete across, and puts the file back on both copies. Neither
// computer reads the absence as a delete, so every row stays in both indexes and both files, whichever computer the
// file went away on. The one-computer cases are in gone-files.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { asWindow } from './ipc/graph-changed.js'
import { writeFolderText } from './org-sync/test-support.js'
import { updateBlock } from './services/block-edits.js'
import { LIBRARY_BLOCK_ID, present } from '@aleph/shared'
import { createWorkspaceSession, type WorkspaceSession } from './workspace-session.js'
import { FolderSync } from '../../test-support/folder-sync.js'
import { sleep, waitUntil, watchArmed } from '../../test-support/session-waits.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const NOTE = 'aa000000-0000-4000-a000-000000000001'
const OTHER = 'aa000000-0000-4000-a000-000000000002'
const PAGE = 'aa000000-0000-4000-a000-000000000006'
const ROWS = {
  'aa000000-0000-4000-a000-000000000007': 'Buy oat milk',
  'aa000000-0000-4000-a000-000000000008': 'Call the plumber',
  'aa000000-0000-4000-a000-000000000009': 'Return the library books',
} as const
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-05 Mon 09:00]\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer('00000000-0000-0000-0000-000000000008')}*** A note worth keeping
${drawer(NOTE)}*** Another note
${drawer(OTHER)}** Library
${drawer(LIBRARY_BLOCK_ID)}*** A page of October
${drawer(PAGE)}${Object.entries(ROWS)
  .map(([id, text]) => `**** ${text}\n${drawer(id)}`)
  .join('')}`
const MONTH = join('library', '2026-10.org')

let root: string
const open: WorkspaceSession[] = []

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-gone-sync-'))
})

afterEach(() => {
  for (const s of open.splice(0)) s.close()
  rmSync(root, { recursive: true, force: true })
})

const ctxOf = (s: WorkspaceSession) => present(s.getCtx())
/** Whether the index holds the block `id` out of the Trash. */
const live = (s: WorkspaceSession, id: string) =>
  ctxOf(s).db.prepare('SELECT 1 FROM blocks WHERE id = ? AND id NOT IN (SELECT block_id FROM trash)').get(id) !== undefined
const pageLive = (s: WorkspaceSession) => live(s, PAGE) && Object.keys(ROWS).every((id) => live(s, id))
/** A write from a window: your gesture on that computer. */
const typeOn = (s: WorkspaceSession, id: string, text: string) => asWindow(1, () => updateBlock(ctxOf(s), id, text, null))
const until = (check: () => boolean, ms = 15000) => waitUntil(check, ms, 50)

describe('a month’s file that goes away and comes back, on two computers', () => {
  let sync: FolderSync | null = null
  afterEach(() => sync?.stop())

  for (const [side, name] of [
    [0, 'the computer that writes the files'],
    [1, 'the computer that doesn’t write the files'],
  ] as const) {
    it(`a month’s file removed on ${name} and put back 5 s later keeps every row on both computers`, async () => {
      const dirs = [join(root, 'copy-a'), join(root, 'copy-b')] as const
      for (const d of dirs) mkdirSync(d, { recursive: true })
      writeFolderText(dirs[0], ORG)
      sync = new FolderSync(dirs, 0, root)
      sync.step()
      const at = async (app: string, dir: string) => {
        const s = createWorkspaceSession(join(root, `app-${app}`), 'build-1')
        s.open({ path: join(dir, 'home.org'), dir, status: 'ready' })
        open.push(s)
        await watchArmed(dir)
        return s
      }
      const monthIn = (i: 0 | 1) => (existsSync(join(dirs[i], MONTH)) ? readFileSync(join(dirs[i], MONTH), 'utf8') : '')
      const a = await at('a', dirs[0])
      sync.start()
      const b = await at('b', dirs[1])
      // The page edited on the first, which writes the files: the month carries Aleph's mark on both copies.
      typeOn(a, PAGE, 'A page of October, kept')
      await until(() => a.writesFiles() && !b.writesFiles())
      await until(() => monthIn(0).includes('A page of October, kept') && monthIn(1).includes('A page of October, kept'))
      await until(() => ctxOf(b).db.prepare('SELECT content FROM blocks WHERE id = ?').pluck().get(PAGE) === 'A page of October, kept')
      const before = monthIn(0)

      // Taken out of one copy, and the sync carries the delete to the other.
      const aside = join(root, '2026-10.org')
      renameSync(join(dirs[side], MONTH), aside)
      await sleep(5000)
      expect(existsSync(join(dirs[side === 0 ? 1 : 0], MONTH))).toBe(false)
      expect(pageLive(a) && pageLive(b)).toBe(true)

      // Put back, and the sync brings it to the other.
      renameSync(aside, join(dirs[side], MONTH))
      await until(() => monthIn(0) !== '' && monthIn(1) !== '')
      await sleep(3000)
      expect(pageLive(a)).toBe(true)
      expect(pageLive(b)).toBe(true)
      for (const i of [0, 1] as const) for (const row of Object.values(ROWS)) expect(monthIn(i), `copy ${String(i)}'s month`).toContain(row)
      expect(monthIn(0)).toBe(before)
    }, 90_000)
  }
})
