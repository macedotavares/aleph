// The one rule for what a path names (docs/plans/library-out-of-paths.md),
// and the Trash's exception: a path that is the Library alone names it
// (the user's answer of 2026-11-15).

import { describe, expect, it } from 'vitest'
import { FAVORITES_BLOCK_ID, LIBRARY_BLOCK_ID, ROOT_BLOCK_ID, type AncestorEntry } from '@aleph/shared'
import { pathCrumbs } from './paths.js'

const at = (blockId: string, content: string): AncestorEntry => ({ blockId, content }) as AncestorEntry
const ROOT = at(ROOT_BLOCK_ID, 'Root')
const LIBRARY = at(LIBRARY_BLOCK_ID, 'Library')
const PAGE = at('ae000000-0000-4000-a000-000000000001', 'Meeting notes')

describe('a path', () => {
  it('leaves the Library, Pinned and Root out', () => {
    expect(pathCrumbs([ROOT, LIBRARY, PAGE]).map((c) => c.label)).toEqual(['Meeting notes'])
    expect(pathCrumbs([ROOT, at(FAVORITES_BLOCK_ID, 'Favorites')])).toEqual([])
  })

  it('that is the Library alone draws nothing, except in the Trash', () => {
    expect(pathCrumbs([ROOT, LIBRARY])).toEqual([])
    expect(pathCrumbs([ROOT, LIBRARY], { libraryAlone: true })).toEqual([{ index: 1, blockId: LIBRARY_BLOCK_ID, label: 'Library' }])
  })

  it('in the Trash still leaves the Library out when the path names a page', () => {
    expect(pathCrumbs([ROOT, LIBRARY, PAGE], { libraryAlone: true }).map((c) => c.label)).toEqual(['Meeting notes'])
  })
})
