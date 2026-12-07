// A search result or a mention suggestion shows a node where it lives,
// never at its pin (TASKS.md, 2026-09-30): @-mentioning a search node pinned
// to Favorites suggested it at the pin. Placements loaded together share
// one time, so the tie went to whichever was inserted first; here the
// Favorites section comes first in the file.

import { describe, expect, it } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { FAVORITES_BLOCK_ID, HOME_BLOCK_ID } from '@aleph/shared'
import { openDatabase } from '../db/index.js'
import { loadWorkspace } from '../org-sync/load.js'
import { searchBlocks } from './block-search.js'

const STAMP = '[2026-09-30 Wed 10:00]'
const drawer = (id: string, extra = '') => `:PROPERTIES:\n:ID: ${id}\n:CREATED: ${STAMP}\n${extra}:END:\n`
const PESSOAS = 'dd000000-0000-4000-a000-000000000001'

const SOURCE =
  `* Root\n${drawer('00000000-0000-0000-0000-000000000001')}` +
  `** Favorites\n${drawer(FAVORITES_BLOCK_ID)}` +
  `*** [[id:${PESSOAS}][Pessoas]]\n` +
  `** Home\n${drawer(HOME_BLOCK_ID)}` +
  `*** Pessoas\n${drawer(PESSOAS, ':KIND: search\n')}`

describe('search and mention suggestions', () => {
  it('show a pinned node where it lives, and not at its pin', () => {
    const dir = mkdtempSync(join(tmpdir(), 'aleph-searchplace-'))
    try {
      const db = openDatabase(dir)
      try {
        loadWorkspace(db, SOURCE)
        const hit = searchBlocks({ db, requestOrgSync: () => {} }, 'Pessoas').find(h => h.block.id === PESSOAS)
        expect(hit?.placement.parentId).toBe(HOME_BLOCK_ID)
      } finally {
        db.close()
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
