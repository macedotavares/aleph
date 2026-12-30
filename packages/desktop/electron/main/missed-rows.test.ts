// The rows the files missed, back after a crash on the computer that writes
// them (backlog #2050, docs/plans/rebuild-brings-back-missed-rows.md). A row
// in the index and the shared record that no save wrote, then an edit made
// outside Aleph before it opens again: the open rebuilds from files that lack
// the row, brings it back from the record, and the next save writes it.
// `document/devices-missed-rows.test.ts` follows it across two computers.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { hostTimeZone, present } from '@aleph/shared'
import { openDatabase } from './db/index.js'
import { WorkspaceDocument } from './document/document.js'
import { DOCUMENT_DB, BucketStore } from './document/store.js'
import { documentState } from './document/test-support.js'
import { markIndexDirty } from './org-file-state.js'
import { writeFolderText } from './org-sync/test-support.js'
import { createBlock } from './services/block-edits.js'
import type { Ctx } from './services/context.js'
import { movePlacement } from './services/placement-edits.js'
import { positionAfterLast } from './services/positions.js'
import { workspaceIndexDir } from './workspace-index.js'
import { createWorkspaceSession } from './workspace-session.js'
import { removed } from '../../test-support/reload-harness.js'
import { waitUntil } from '../../test-support/session-waits.js'

vi.mock('electron', () => ({ BrowserWindow: { getAllWindows: () => [] } }))

const HOME = '00000000-0000-0000-0000-000000000008'
const NOTE = 'aa000000-0000-4000-a000-000000000001'
const ANOTHER = 'aa000000-0000-4000-a000-000000000002'
const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-10-05 Mon 09:00]\n:END:\n`
const ORG = `* Root
${drawer('00000000-0000-0000-0000-000000000001')}** Home
${drawer(HOME)}*** A note worth keeping
${drawer(NOTE)}*** Another note
${drawer(ANOTHER)}`

let root: string
let folder: string

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'aleph-missed-rows-'))
  folder = join(root, 'workspace')
  mkdirSync(folder, { recursive: true })
  writeFolderText(folder, ORG)
})

afterEach(() => {
  vi.restoreAllMocks()
  rmSync(root, { recursive: true, force: true })
})

const turn = () => new Promise<void>((resolve) => setImmediate(resolve))
/** The id of `db`'s placement of `id` under `parent`. */
const placementOf = (db: Database, id: string, parent: string) =>
  db.prepare('SELECT id FROM placements WHERE block_id = ? AND parent_id = ?').pluck().get(id, parent) as string | undefined
const status = () => ({ path: join(folder, 'home.org'), dir: folder, status: 'ready' as const })

/** The record as the document's store holds it, read with no session open. */
function record(): ReturnType<typeof documentState> {
  const store = new BucketStore(join(workspaceIndexDir(join(root, 'app'), folder), DOCUMENT_DB), 5n)
  try {
    return documentState(store)
  } finally {
    store.close()
  }
}

/** A first session seeds the record from the files, and closes. */
async function seeded(): Promise<void> {
  const opened = vi.spyOn(WorkspaceDocument.prototype, 'open')
  const first = createWorkspaceSession(join(root, 'app'), 'build-1')
  first.open(status())
  const seeding = opened.mock.contexts[0] as WorkspaceDocument
  for (let i = 0; i < 20_000 && seeding.store.meta('seeded') !== '1'; i++) await turn()
  first.close()
}

/** The crash: `edit` reaches the index and the record, the index dirty, the files without it. Gives what `edit` gives. */
function crashedAfter<T>(edit: (ctx: Ctx) => T): T {
  const dir = workspaceIndexDir(join(root, 'app'), folder)
  const db = openDatabase(dir)
  const doc = new WorkspaceDocument(db, { dir, folder, zone: hostTimeZone(), later: () => {}, writes: () => true })
  doc.open()
  const made = edit({
    db,
    requestOrgSync: () => {
      markIndexDirty(db)
    },
  })
  doc.changed()
  doc.settle()
  doc.close()
  db.close()
  return made
}

/** `change` made to home.org's text in another editor before Aleph opens again. */
function editedOutside(change: (text: string) => string): void {
  const home = join(folder, 'home.org')
  writeFileSync(home, change(readFileSync(home, 'utf8')))
}

describe('the rows the files missed, after a crash (#2050)', () => {
  it('a row in the index and the record that the files never got comes back after a crash and an edit outside, and the next save writes it', async () => {
    await seeded()
    const row = crashedAfter((ctx) => createBlock(ctx, 'Buy oat milk', null, HOME, positionAfterLast(ctx.db, HOME)).block.id)
    // Deleted in another editor before Aleph opens again.
    editedOutside((text) => removed(ANOTHER)({ text, trash: '' }).text)
    const home = join(folder, 'home.org')
    const second = createWorkspaceSession(join(root, 'app'), 'build-1')
    second.open(status())
    expect(
      present(second.getCtx()).db.prepare('SELECT 1 FROM placements WHERE block_id = ? AND parent_id = ?').get(row, HOME),
      'the row under Home after the rebuild',
    ).toBeDefined()
    await waitUntil(() => readFileSync(home, 'utf8').includes('Buy oat milk'), 10_000)
    second.close()

    expect(record().blocks[ANOTHER]).toBeUndefined()
    expect(record().blocks[row]).toBeDefined()
    expect((record().lists[HOME] ?? []).map((e) => e.b)).toContain(row)
  }, 60_000)
})

describe('a list the rebuild after a crash empties (#2126)', () => {
  it('a row moved under another in the second before a crash, as its only row, goes back under Home in the index and the record', async () => {
    await seeded()
    crashedAfter((ctx) => {
      movePlacement(ctx, present(placementOf(ctx.db, ANOTHER, HOME)), NOTE, positionAfterLast(ctx.db, NOTE))
    })
    editedOutside((text) => text.replace('A note worth keeping', 'A note still worth keeping'))
    const second = createWorkspaceSession(join(root, 'app'), 'build-1')
    second.open(status())
    expect(placementOf(present(second.getCtx()).db, ANOTHER, HOME), 'under Home after the rebuild').toBeDefined()
    second.close()

    expect(
      (record().lists[NOTE] ?? []).map((e) => e.b),
      "the record's list under the note",
    ).toEqual([])
    expect(
      (record().lists[HOME] ?? []).map((e) => e.b),
      "the record's Home",
    ).toContain(ANOTHER)
  }, 60_000)
})
