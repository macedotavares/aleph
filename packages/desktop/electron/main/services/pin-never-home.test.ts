// A pin is a bookmark, never a node's home: a node pinned in Favorites takes
// its path, its label and its canonical placement from where it lives. A
// load stamps every placement with one time, so the file's order decided,
// and a pinned day read "25" in the sidebar (filed 2026-09-28).

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FAVORITES_BLOCK_ID } from '@aleph/org'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import type { Ctx } from './context.js'
import { getBlockBreadcrumbs } from './breadcrumbs.js'
import { pickCanonicalPlacement } from './ancestor-paths.js'

const STAMP = '[2026-10-05 Mon 09:00]'
const h = (lvl: number, title: string, id: string) =>
  `${'*'.repeat(lvl)} ${title}\n:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n:UPDATED: ${STAMP}\n:END:\n`
const YEAR = 'fe100000-0000-4000-a000-000000000001'
const MONTH = 'fe100000-0000-4000-a000-000000000002'
const DAY = 'fe100000-0000-4000-a000-000000000003'

// Favorites before Calendar in the file: its placement of the day is the
// first one a load makes.
const SOURCE =
  h(1, 'Root', '00000000-0000-0000-0000-000000000001') +
  h(2, 'Favorites', FAVORITES_BLOCK_ID) +
  `*** [[id:${DAY}][25]]\n` +
  h(2, 'Calendar', '00000000-0000-0000-0000-000000000003') +
  h(3, '2026', YEAR) +
  h(4, '2026-09 September', MONTH) +
  h(5, '2026-09-25 Friday', DAY) +
  h(6, 'Something happened', 'fe100000-0000-4000-a000-000000000004')

describe('a pin is never a node’s home', () => {
  it('a pinned day takes its path and its canonical placement from the Calendar', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-pin-home-'))
    const db = openDatabase(dir)
    try {
      loadWorkspace(db, SOURCE)
      const ctx: Ctx = { db, requestOrgSync: () => {} }
      const pinned = db
        .prepare('SELECT COUNT(*) FROM placements WHERE block_id = ? AND parent_id = ?')
        .pluck()
        .get(DAY, FAVORITES_BLOCK_ID)
      expect(pinned).toBe(1)
      const crumbs = getBlockBreadcrumbs(ctx, DAY)
      expect(crumbs.ancestors).toContain(MONTH)
      expect(crumbs.ancestors).not.toContain(FAVORITES_BLOCK_ID)
      expect(pickCanonicalPlacement(ctx, DAY)?.parentId).toBe(MONTH)
    } finally {
      db.close()
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
