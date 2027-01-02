import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, renderHook } from '@testing-library/react'
import { ANCHOR_BLOCK_IDS, CONTAINER_KINDS, type IdentityView } from '@aleph/shared'
import { READY_VIEW } from '../../test-support/identity-bridge.js'
import { onPublishOpen, type PublishOpen } from '../lib/publish-open.js'
import { closeSharingDialog } from '../lib/sharing-dialogs.js'
import { followSharing } from '../services/shared-nodes.js'
import { identityCalls } from './useIdentity.js'
import { publishedCalls } from './usePublished.js'
import { useBlockMenuActions, type BlockMenuOptions } from './useBlockMenuActions.js'
import { refreshShareState, takesDelete } from './useShareState.js'

// Where a row's menu and the palette offer "Share…"
// (docs/plans/shared-node.md, step 9): everywhere identity is on, and nowhere
// inside a shared node or on an anchor. Ids are invented.

// What the row's hooks answer; `calendar` is undefined while it isn't read.
const facts = vi.hoisted((): { calendar: boolean | undefined; tag: boolean; definitions: Set<string> } => ({
  calendar: false,
  tag: false,
  definitions: new Set(),
}))
vi.mock('../contexts/DataVersion.js', () => ({ useDataVersion: () => ({ bump: () => {} }) }))
vi.mock('../contexts/NavigationContext.js', () => ({ useNavigationContext: () => ({ navigateToGraphFocused: () => {} }) }))
vi.mock('../contexts/HistoryContext.js', () => ({ useHistory: () => ({ state: null, openHistory: () => {} }) }))
vi.mock('../contexts/PropertyDefinitionsContext.js', () => ({ usePropertyDefinitionTypes: () => facts.definitions }))
vi.mock('../contexts/TagColorsContext.js', () => ({ useTagColorsContext: () => ({ byId: new Map() }) }))
vi.mock('./usePinnedBlocks.js', () => ({ useIsPinned: () => false }))
vi.mock('./useTagColors.js', () => ({ useIsTagBlock: () => facts.tag }))
vi.mock('./useIsCalendarBlock.js', () => ({ useIsCalendarBlock: () => facts.calendar }))

const SHARED = 'ab000000-0000-4000-a000-000000000001'
const INSIDE = 'ab000000-0000-4000-a000-000000000002'
const OUTSIDE = 'ab000000-0000-4000-a000-000000000003'

vi.mock('../services/local-data-service.js', () => ({
  localDataService: {
    getBlockAncestors: (id: string) => Promise.resolve(id === INSIDE ? [SHARED] : []),
  },
}))

afterEach(() => {
  cleanup()
  closeSharingDialog()
  vi.unstubAllGlobals()
  facts.calendar = false
  facts.tag = false
  facts.definitions = new Set()
})

/** A window where identity is on (or off, with `{ available: false }`), told at its load that one node is shared, which its reader edits or can only view. */
async function identity(view: IdentityView = READY_VIEW, role: 'edit' | 'view' = 'edit', ended: object[] = []) {
  vi.stubGlobal('aleph', {
    publishedState: () =>
      Promise.resolve({
        on: view.available,
        defaultInstance: 'instance.test',
        accounts: [],
        name: null,
        changed: [],
        takenDown: [],
        left: 0,
        progress: null,
        operates: [],
      }),
    onPublishedChanged: () => () => {},
    ...(view.available ? { identity: true } : {}),
    identityState: () => Promise.resolve(view),
    onIdentityChanged: () => () => {},
    onSharingChanged: (callback: (state: unknown) => void) => {
      callback({ nodes: [{ node: SHARED, role }], joins: [], requests: [], people: [], ended })
      return () => {}
    },
  })
  followSharing()
  await identityCalls.refresh()
  await publishedCalls.state()
}

const share = (id: string, kind: string | null = null, opts: BlockMenuOptions = {}) =>
  renderHook(() => useBlockMenuActions(id, kind, opts)).result.current.share()

describe('where Share… is offered', () => {
  it('is offered for a node, and opens the set-up that ends in its window', async () => {
    await identity()
    const run = share(OUTSIDE)
    expect(run).toBeDefined()
    const heard: PublishOpen[] = []
    const stop = onPublishOpen((open) => heard.push(open))
    run?.()
    stop()
    // What is left of the set-up, and the window after it, are `PublishHost`'s (`PublishHost.share.test.tsx`).
    expect(heard).toEqual([{ blockId: OUTSIDE, at: 'share' }])
  })

  // docs/plans/kept-copy.md: the copy of a node no longer shared with this person is a node of their own.
  it('is offered on a copy kept of a node no longer shared', async () => {
    await identity(READY_VIEW, 'edit', [{ node: INSIDE, title: 'Trip plan', owner: null, copy: OUTSIDE }])
    expect(share(OUTSIDE)).toBeDefined()
    expect(share(INSIDE)).toBeDefined()
  })

  it('is off inside a shared node, and stays on the shared node itself', async () => {
    await identity()
    await refreshShareState([SHARED, INSIDE, OUTSIDE])
    expect(share(INSIDE)).toBeUndefined()
    expect(share(SHARED)).toBeDefined()
    expect(share(OUTSIDE)).toBeDefined()
  })

  // Backlog #2229: the menu's Delete was off on every row inside a shared node, from when a shared node took text alone.
  it.each([
    ['edit', true],
    ['view', false],
  ] as const)('Delete is offered on a row inside a shared node to someone who can %s it: %s', async (role, offered) => {
    await identity(READY_VIEW, role)
    await refreshShareState([SHARED, INSIDE, OUTSIDE])
    expect([takesDelete(INSIDE), takesDelete(SHARED), takesDelete(OUTSIDE)]).toEqual([offered, true, true])
  })

  // A day is shared with everyone alone, and its window says so (docs/plans/network-2-links.md, 2a step 4).
  it.each(['year', 'month', 'day'])('is offered for a %s', async () => {
    await identity()
    facts.calendar = true
    expect(share(OUTSIDE, null, { kindFixed: true })).toBeDefined()
  })

  it('is off for an anchor and a protected block', async () => {
    await identity()
    expect(ANCHOR_BLOCK_IDS.size).toBeGreaterThan(0)
    for (const id of ANCHOR_BLOCK_IDS) expect(share(id), id).toBeUndefined()
    expect(share(OUTSIDE, null, { protectedBlock: true })).toBeUndefined()
  })

  it('is off for a tag, a property and their containers', async () => {
    await identity()
    facts.tag = true
    expect(share(OUTSIDE)).toBeUndefined()
    facts.tag = false
    facts.definitions = new Set([OUTSIDE])
    expect(share(OUTSIDE)).toBeUndefined()
    facts.definitions = new Set()
    for (const kind of CONTAINER_KINDS) expect(share(OUTSIDE, kind), kind).toBeUndefined()
  })

  it('is off where identity is', async () => {
    await identity({ available: false })
    expect(share(OUTSIDE)).toBeUndefined()
  })
})
