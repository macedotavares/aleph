// What an open leaves in the index of the blocks its files leave out, when another computer's log brought them
// without their place (backlog #2100, docs/plans/waiting-for-a-place.md): the store names them (`document/unplaced.ts`),
// and the open drops none of them, nor what stands under them. A block this computer's own gesture left behind still
// goes (#2016). Two computers and a restart between the two halves: `open-waiting-place-session.test.ts`.

import { describe, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import type { Database } from 'better-sqlite3'
import { hostTimeZone } from '@aleph/shared'
import { loadWorkspace } from './org-sync/load.js'
import { markIndexDirty } from './org-file-state.js'
import { openWorkspaceIndex, type OpenOptions } from './open-workspace.js'
import type { Ctx } from './services/context.js'
import { createBlock } from './services/block-edits.js'
import { BucketStore, DOCUMENT_DB } from './document/store.js'
import { writeFolderText } from './org-sync/test-support.js'

// No test can reach a sync service.
vi.mock('./platform.js', async (original) => ({ ...(await original<typeof import('./platform.js')>()), askCloudForFile: vi.fn() }))

const drawer = (id: string) => `:PROPERTIES:\n:ID: ${id}\n:CREATED: [2026-09-29 Tue 09:00]\n:END:\n`
const ORG = `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}** Home\n${drawer('00000000-0000-0000-0000-000000000008')}*** Errands\n${drawer('aa000000-0000-4000-a000-000000000001')}`

const OPTIONS: OpenOptions = {
  load: (db, content, trash) => {
    loadWorkspace(db, content, { trash })
  },
  loadVersion: 'load:1',
  zone: hostTimeZone(),
}

/** A service context whose writes mark the index, as the session's does. */
const marking = (db: Database): Ctx => ({
  db,
  requestOrgSync: () => {
    markIndexDirty(db)
  },
})
const holds = (db: Database, id: string) => db.prepare('SELECT 1 FROM blocks WHERE id = ?').get(id) !== undefined
const listed = (db: Database, id: string) => db.prepare('SELECT 1 FROM org_unwritten WHERE block_id = ?').get(id) !== undefined

/**
 * An index that holds a row with no place and a row under it, and beside them a second row with no place; `meta` is
 * what this computer's document store says of them before the next open, whose result `check` reads.
 */
function reopened(
  meta: (ids: { row: string; under: string; other: string }) => Record<string, string>,
  check: (opened: { db: Database; heldBack?: boolean }, ids: { row: string; under: string; other: string }) => void,
  opts: Partial<OpenOptions> = {},
): void {
  const root = mkdtempSync(join(tmpdir(), 'aleph-open-waiting-place-'))
  try {
    const org = join(root, 'workspace', 'home.org')
    const dir = join(root, 'index')
    writeFolderText(dirname(org), ORG)
    const first = openWorkspaceIndex(dir, dirname(org), OPTIONS)
    if (!first.ok) throw first.error
    const ctx = marking(first.db)
    const row = createBlock(ctx, 'Buy oat milk', null, null, 'a0').block.id
    const under = createBlock(ctx, 'The carton with the blue cap', null, row, 'a0').block.id
    const other = createBlock(ctx, 'Call the plumber', null, null, 'a1').block.id
    first.db.close()
    const store = new BucketStore(join(dir, DOCUMENT_DB), 5n)
    for (const [key, value] of Object.entries(meta({ row, under, other }))) store.setMeta(key, value)
    store.close()
    const second = openWorkspaceIndex(dir, dirname(org), { ...OPTIONS, ...opts })
    if (!second.ok) throw second.error
    try {
      check(second, { row, under, other })
    } finally {
      second.db.close()
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

describe('a block another computer’s log brought without its place, at the next open', () => {
  it('stays in the index with what stands under it, and stays listed; a block of this computer’s own goes', () => {
    reopened(
      ({ row }) => ({ unplaced: JSON.stringify([row]) }),
      ({ db }, { row, under, other }) => {
        expect([holds(db, row), holds(db, under)]).toEqual([true, true])
        expect([listed(db, row), listed(db, under)]).toEqual([true, true])
        // What this computer's own gesture left with no place goes, as before (#2016).
        expect(holds(db, other)).toBe(false)
        expect(listed(db, other)).toBe(false)
      },
    )
  })

  it('goes when no take is behind it: nothing the store names', () => {
    reopened(
      () => ({}),
      ({ db }, { row, under, other }) => {
        expect([holds(db, row), holds(db, under), holds(db, other)]).toEqual([false, false, false])
      },
    )
  })

  it('waits with every other block while a take is half landed', () => {
    reopened(
      () => ({ taking: '{}' }),
      ({ db }, { row, under, other }) => {
        expect([holds(db, row), holds(db, under), holds(db, other)]).toEqual([true, true, true])
      },
    )
  })

  it('has a rebuild read the document into the index, as for an edit held back', () => {
    reopened(
      ({ row }) => ({ unplaced: JSON.stringify([row]) }),
      (opened) => {
        expect(opened.heldBack).toBe(true)
      },
      { rebuild: true },
    )
  })
})
