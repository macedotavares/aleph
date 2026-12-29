// The one rule for what a path names (docs/plans/library-out-of-paths.md):
// Pinned and Root never, the Library before a page it holds alone (your
// word of 2026-11-16), and the Trash's exception: a path that is the
// Library alone names it (the user's answer of 2026-11-15).

import { describe, expect, it } from 'vitest'
import { FAVORITES_BLOCK_ID, HOME_BLOCK_ID, LIBRARY_BLOCK_ID, ROOT_BLOCK_ID, remoteRowId, type AncestorEntry, type SharedNodeDetails } from '@aleph/shared'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { keepsOwnPath, pathCrumbs, resultSolePlace } from './paths.js'

const at = (blockId: string, content: string): AncestorEntry => ({ blockId, content })
const ROOT = at(ROOT_BLOCK_ID, 'Root')
const LIBRARY = at(LIBRARY_BLOCK_ID, 'Library')
const HOME = at(HOME_BLOCK_ID, 'Home')
const PAGE = at('ae000000-0000-4000-a000-000000000001', 'Meeting notes')

describe('a path', () => {
  it('leaves Pinned and Root out', () => {
    expect(pathCrumbs([ROOT, HOME, PAGE]).map((c) => c.label)).toEqual(['Notebook', 'Meeting notes'])
    expect(pathCrumbs([ROOT, at(FAVORITES_BLOCK_ID, 'Favorites')])).toEqual([])
  })

  it('starts with the Library before a page the Library holds alone', () => {
    expect(pathCrumbs([ROOT, LIBRARY, PAGE])).toEqual([
      { index: 1, blockId: LIBRARY_BLOCK_ID, label: 'Library' },
      { index: 2, blockId: PAGE.blockId, label: 'Meeting notes' },
    ])
    expect(pathCrumbs([ROOT, LIBRARY, PAGE], { libraryAlone: true }).map((c) => c.label)).toEqual(['Library', 'Meeting notes'])
  })

  it('that is the Library alone draws nothing, except in the Trash', () => {
    expect(pathCrumbs([ROOT, LIBRARY])).toEqual([])
    expect(pathCrumbs([LIBRARY])).toEqual([])
    expect(pathCrumbs([ROOT, LIBRARY], { libraryAlone: true })).toEqual([{ index: 1, blockId: LIBRARY_BLOCK_ID, label: 'Library' }])
  })

  it('starts with Network and the name of whoever shared the node, and with nothing for a node of your own', () => {
    const [ANA, YOU] = ['a'.repeat(64), 'b'.repeat(64)]
    const node = (id: string, owner: string): SharedNodeDetails => ({
      node: id,
      title: '',
      placed: true,
      ended: false,
      audience: 'people',
      relay: 'wss://relay.example.com',
      online: true,
      opened: true,
      owner,
      role: 'edit',
      members: [{ person: owner, role: 'edit', name: 'Ana Lima' }],
      you: YOU,
      keyed: false,
      invitations: [],
      unsent: 0,
    })
    const OWN = 'ae000000-0000-4000-a000-000000000002'
    windowSharedNodes().take({ nodes: [node(PAGE.blockId, ANA), node(OWN, YOU)], joins: [], requests: [], people: [] })
    const SHARED = at(SHARED_BLOCK_ID, 'Shared')
    expect(pathCrumbs([ROOT, SHARED, PAGE]).map((c) => c.label)).toEqual(['Network', 'Ana Lima', 'Meeting notes'])
    expect(pathCrumbs([ROOT, SHARED], { node: PAGE.blockId }).map((c) => c.label)).toEqual(['Network', 'Ana Lima'])
    expect(pathCrumbs([ROOT, SHARED], { node: OWN })).toEqual([])
    windowSharedNodes().take({ nodes: [], joins: [], requests: [], people: [] })
  })

  it('is its own for someone’s public node, opened from a row of yours, and goes on below that node', () => {
    const theirs = remoteRowId({ domain: 'instance.test', author: 'a'.repeat(64), id: '019b0000-0000-7000-8000-000000000001' })
    expect(keepsOwnPath(theirs, [ROOT_BLOCK_ID, HOME.blockId])).toBe(true)
    expect(keepsOwnPath(theirs, [SHARED_BLOCK_ID, theirs])).toBe(false)
    expect(keepsOwnPath(PAGE.blockId, [ROOT_BLOCK_ID, HOME.blockId])).toBe(false)
  })
})

describe('a search result hoisted', () => {
  it("opens through its one other place, with that place's path start", () => {
    expect(resultSolePlace({ solePlace: [HOME.blockId, PAGE.blockId], solePathFrom: 1 })).toEqual({ stack: [HOME.blockId, PAGE.blockId], pathFrom: 1 })
    expect(resultSolePlace({ solePlace: [HOME.blockId] })).toEqual({ stack: [HOME.blockId], pathFrom: 0 })
  })

  it('keeps the trail through the search when it has several other places or none', () => {
    expect(resultSolePlace({})).toBeNull()
    expect(resultSolePlace({ solePlace: [] })).toBeNull()
  })
})
