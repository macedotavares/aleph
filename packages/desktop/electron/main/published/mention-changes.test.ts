// The check of why a public node is behind (backlog #2223), where the index is
// replaced while it reads: a reload builds another one and closes the first
// between two rows. What it finds in a node that stands still is
// `service.test.ts`'s, against a real instance.

import { describe, expect, it } from 'vitest'
import type { PublishedBlock } from '@aleph/shared'
import { READING_LIST, LIST, NOTES, withWorkspace } from '../../../test-support/reading-list.js'
import { mentionChanges } from './mention-changes.js'
import type { Receipt } from './store.js'

const AUTHOR = 'a1'.repeat(32)
const BODIES = NOTES.map(
  (id): PublishedBlock => ({
    v: 1,
    id,
    author: AUTHOR,
    content: '',
    created_at: '2026-12-20T10:00:00Z',
    updated_at: '2026-12-20T10:00:00Z',
    published_at: '2026-12-20T10:00:00Z',
  }),
)
const RECEIPTS = new Map(
  NOTES.map((id): [string, Receipt] => [
    id,
    { id, fingerprint: 'none', publishedAt: '2026-12-20T10:00:00Z', updatedAt: '2026-12-20T10:00:00Z', device: AUTHOR, withheld: false, takenDown: null },
  ]),
)

describe('the mentions behind a change, while the index is replaced', () => {
  it('stops at the row it reached and tells of none, and never asks the closed index', async () => {
    await withWorkspace(READING_LIST, async (ctx) => {
      let asked = 0
      const getCtx = () => {
        asked += 1
        if (asked === 4) ctx.db.close()
        return asked < 4 ? ctx : null
      }
      const call = { getCtx, root: LIST, author: AUTHOR, members: new Set([LIST, ...NOTES]), isPublished: () => false }
      expect(await mentionChanges(call, BODIES, RECEIPTS)).toEqual({ rows: 0, opened: [], closed: [] })
    })
  })
})
