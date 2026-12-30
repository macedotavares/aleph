// What makes a gesture place a shared node, and what it calls a place (docs/plans/network-1-people.md, 1b.2). The
// placing itself is held by `useMoveTo.test.ts`.

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { HOME_BLOCK_ID, LIBRARY_BLOCK_ID } from '@aleph/shared'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { atSharedHome, homeRowsAlone, moveToCount, pageInSight, pasteScheme, placeName, placesOnPaste, placingDrag } from './place-shared.js'

const mocks = vi.hoisted(() => ({
  detailsOf: vi.fn(),
  getBlock: vi.fn(),
}))
vi.mock('../services/shared-nodes.js', () => ({ windowSharedNodes: () => ({ detailsOf: mocks.detailsOf }) }))
vi.mock('../services/local-data-service.js', () => ({ localDataService: { getBlock: mocks.getBlock } }))
vi.mock('../services/history/index.js', () => ({}))

/** The person using this Aleph, and Ana, who shares a node with them. */
const YOU = 'your-key'
const ANA = 'anas-key'
const HERS = 'anas-trip-plan'
const YOURS = 'your-recipes'
const PLAIN = 'a-plain-node'

beforeEach(() => {
  vi.clearAllMocks()
  const owners: Record<string, string> = { [HERS]: ANA, [YOURS]: YOU }
  mocks.detailsOf.mockImplementation((node: string) => (owners[node] === undefined ? undefined : { node, owner: owners[node], you: YOU }))
})

describe('a row at a shared node’s home', () => {
  it('is a row under the Shared node, and no other', () => {
    expect(atSharedHome(SHARED_BLOCK_ID)).toBe(true)
    for (const parent of [HOME_BLOCK_ID, LIBRARY_BLOCK_ID, HERS, null, undefined]) expect(atSharedHome(parent)).toBe(false)
  })

  it('makes a drag place when every row it carries stood there', () => {
    expect(placingDrag([SHARED_BLOCK_ID])).toBe(true)
    expect(placingDrag([SHARED_BLOCK_ID, SHARED_BLOCK_ID])).toBe(true)
    expect(placingDrag([SHARED_BLOCK_ID, HOME_BLOCK_ID])).toBe(false)
    expect(placingDrag([])).toBe(false)
  })
})

describe('a selection that a drag or Move to… takes', () => {
  const rows = (...parents: Array<string | null>) => parents.map((parentBlockId, at) => ({ at, parentBlockId }))

  it('is the home rows alone when it holds one, since each node’s rows go with it', () => {
    expect(homeRowsAlone(rows(HERS, SHARED_BLOCK_ID, HOME_BLOCK_ID, SHARED_BLOCK_ID)).map((row) => row.at)).toEqual([1, 3])
  })

  it('is every row when it holds no home row', () => {
    const own = rows(HOME_BLOCK_ID, HERS, null)
    expect(homeRowsAlone(own)).toEqual(own)
  })

  it('names in Move to…’s count the nodes it takes, which are its home rows alone when it holds one', () => {
    expect(moveToCount([{ parentId: SHARED_BLOCK_ID }, { parentId: HOME_BLOCK_ID }, { parentId: HERS }])).toBe(1)
    expect(moveToCount([{ parentId: SHARED_BLOCK_ID }, { parentId: SHARED_BLOCK_ID }, { parentId: HOME_BLOCK_ID }])).toBe(2)
    expect(moveToCount([{ parentId: HOME_BLOCK_ID }, { parentId: HERS }])).toBe(2)
  })
})

describe('a paste of a node’s address', () => {
  it('places a node someone else shared when it stands alone on an empty row', () => {
    expect(placesOnPaste(HERS, 'replace', false)).toBe(true)
  })

  it('is a link for a node of the person’s own, and for a node nobody shared', () => {
    expect(placesOnPaste(YOURS, 'replace', false)).toBe(false)
    expect(placesOnPaste(PLAIN, 'replace', false)).toBe(false)
  })

  it('is a link before or after the text of a row', () => {
    expect(placesOnPaste(HERS, 'before', false)).toBe(false)
    expect(placesOnPaste(HERS, 'after', false)).toBe(false)
  })

  it('places any node pasted as clones', () => {
    for (const at of ['replace', 'before', 'after'] as const) {
      for (const node of [HERS, YOURS, PLAIN]) expect(placesOnPaste(node, at, true)).toBe(true)
    }
  })

  it('writes an id link for a node someone else shared, and a ref link for a clone of any other', () => {
    expect(pasteScheme(HERS, false)).toBe('id')
    expect(pasteScheme(HERS, true)).toBe('id')
    expect(pasteScheme(YOURS, true)).toBe('ref')
    expect(pasteScheme(PLAIN, true)).toBe('ref')
  })
})

describe('what a toast calls a place', () => {
  it('is an anchor’s label, read from no block', async () => {
    expect(await placeName(HOME_BLOCK_ID)).toBe('Notebook')
    expect(mocks.getBlock).not.toHaveBeenCalled()
  })

  it('is a node’s name, cut past sixty characters', async () => {
    mocks.getBlock.mockResolvedValue({ content: 'Recipes to try' })
    expect(await placeName(YOURS)).toBe('Recipes to try')
    mocks.getBlock.mockResolvedValue({ content: 'a'.repeat(61) })
    expect(await placeName(YOURS)).toBe(`${'a'.repeat(60)}…`)
  })

  it('is Untitled for a node with no name', async () => {
    mocks.getBlock.mockResolvedValue({ content: '' })
    expect(await placeName(PLAIN)).toBe('Untitled')
  })
})

describe('a destination’s page', () => {
  it('is out of sight while no element of the window shows it', () => {
    expect(pageInSight(YOURS)).toBe(false)
  })
})
