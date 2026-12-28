// A node is placed where a row's whole text is the link to it, and not where a
// sentence links to it (rule 16 of docs/plans/network.md).

import { formatOrgWebLink, referenceAddress, type RemoteReference } from '@aleph/shared'
import { describe, expect, it } from 'vitest'
import { HOME, READING_LIST, withWorkspace } from '../../../test-support/reading-list.js'
import { createBlock } from '../services/block-edits.js'
import { placedIn } from './placed.js'

const reference = (id: string): RemoteReference => ({ domain: 'pub.example.org', author: 'c'.repeat(64), id })

describe('placedIn', () => {
  it('answers yes for a row that is the node alone', async () => {
    await withWorkspace(READING_LIST, (ctx) => {
      const [alone, inside, nowhere] = [reference('book-one'), reference('book-two'), reference('book')]
      const row = (text: string): unknown => createBlock(ctx, text, null, HOME, 'zz')
      row(formatOrgWebLink(referenceAddress(alone), 'Tides'))
      row(`Ask about ${formatOrgWebLink(referenceAddress(inside), 'Winds')} on Sunday`)
      const placed = placedIn(() => ctx.db)
      expect(placed(alone)).toBe(true)
      expect(placed(inside)).toBe(false)
      expect(placed(nowhere)).toBe(false)
      expect(placedIn(() => null)(alone)).toBe(false)
    })
  })
})
