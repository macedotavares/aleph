// A node that stops being shared with this person (backlog #2395): every place
// the window remembers of it, or of a row under it, goes to the copy they keep,
// or to nothing where they keep none. Each test names its own nodes, since what
// became of a node is remembered for the window's session.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, render } from '@testing-library/react'
import { DAYS_BLOCK_ID, HOME_BLOCK_ID, present, type SharingState } from '@aleph/shared'
import { SHARED_BLOCK_ID } from '@aleph/org'
import { BEA_PERSON, node as sharedNode } from '../../test-support/sharing-window.js'
import { leavingByChoice } from '../hooks/useViewOnlyNotice.js'
import { localDataService } from '../services/local-data-service.js'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { nodeBecame } from '../services/ended-nodes.js'
import { setHistoryScope } from '../lib/history-scope.js'
import { keepSide, readKeptSide } from '../lib/kept-tabs.js'
import { NavigationProvider, useNavigationContext } from './NavigationContext.js'
import { SidePaneProvider, useSidePane } from './SidePaneContext.js'

vi.mock('../hooks/usePrefetchPage.js', () => ({ usePrefetchPage: () => () => Promise.resolve(null) }))
vi.mock('../services/activity.js', () => ({ reportActivity: () => {} }))

type Nav = ReturnType<typeof useNavigationContext>
type Pane = ReturnType<typeof useSidePane>

/** Lets the reads a settling makes land: each answers at once, a few turns apart. */
const flush = () =>
  act(async () => {
    for (let i = 0; i < 12; i++) await Promise.resolve()
  })

/**
 * The index after an ending: `held` are the blocks it still has, `gone` aren't
 * among them, and each copy lives at the path `places` gives it.
 */
function index(gone: string[], places: Record<string, string[]> = {}) {
  vi.spyOn(localDataService, 'existingBlocks').mockImplementation((ids) => Promise.resolve(ids.filter((id) => !gone.includes(id))))
  vi.spyOn(localDataService, 'getBlockBreadcrumbs').mockImplementation((id) => {
    const path = places[id]
    return path === undefined
      ? Promise.reject(new Error('gone'))
      : Promise.resolve({ ancestors: path, solePlace: path, solePathFrom: 0 } as Awaited<ReturnType<typeof localDataService.getBlockBreadcrumbs>>)
  })
}

/** What the main process says is shared with this person now: each node is Ana's, shared with them. */
function shared(...nodes: string[]): void {
  take(nodes.map((id) => sharedNode({ node: id, you: BEA_PERSON })))
}

function take(nodes: SharingState['nodes']): void {
  const state: SharingState = {
    nodes,
    joins: [],
    requests: [],
    people: [],
    ended: [],
  }
  windowSharedNodes().take(state)
}

function mount(): { nav: () => Nav; second: () => Nav } {
  let current: Nav | null = null
  let other: Nav | null = null
  function Probe({ take }: { take: (nav: Nav) => void }) {
    take(useNavigationContext())
    return null
  }
  render(
    <>
      <NavigationProvider>
        <Probe
          take={(nav) => {
            current = nav
          }}
        />
      </NavigationProvider>
      <NavigationProvider>
        <Probe
          take={(nav) => {
            other = nav
          }}
        />
      </NavigationProvider>
    </>,
  )
  return { nav: () => present(current), second: () => present(other) }
}

const page = (blockId: string, hoistStack: string[], pathFrom = 0) =>
  ({ type: 'block', rootId: present(hoistStack[0]), blockId, hoistStack, pathFrom }) as const

/** The node's page, walked to from the Notebook. */
const walkTo = (nav: Nav, blockId: string, stack: string[] = [HOME_BLOCK_ID]) => {
  act(() => {
    nav.navigateToBlock(blockId, stack, 0, 'hoist')
  })
}

const became = async (node: string, copy: string | null) => {
  act(() => {
    nodeBecame(node, copy)
  })
  await flush()
}

afterEach(() => {
  act(() => {
    shared()
  })
  setHistoryScope(null)
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('the page on screen of a node that ended (#2395)', () => {
  it('goes to the copy where it lives, in every navigation of the window', async () => {
    const { nav, second } = mount()
    index(['n1'], { c1: [HOME_BLOCK_ID] })
    walkTo(nav(), 'n1')
    walkTo(second(), 'n1')
    await became('n1', 'c1')
    expect(nav().view).toEqual(page('c1', [HOME_BLOCK_ID]))
    expect(second().view).toEqual(page('c1', [HOME_BLOCK_ID]))
  })

  it('goes to Network where nothing was kept', async () => {
    const { nav } = mount()
    index(['n2'])
    walkTo(nav(), 'n2')
    await became('n2', null)
    expect(nav().view).toEqual({ type: 'section', section: 'network' })
  })

  it('goes from a row under the node to the copy of the node', async () => {
    const { nav } = mount()
    index(['n3', 'row3'], { c3: [HOME_BLOCK_ID] })
    walkTo(nav(), 'row3', [HOME_BLOCK_ID, 'n3'])
    await became('n3', 'c3')
    expect(nav().view).toEqual(page('c3', [HOME_BLOCK_ID]))
  })

  it("takes the copy's own place for a page reached through Network", async () => {
    const { nav } = mount()
    index(['n4'], { c4: [DAYS_BLOCK_ID, 'y', 'm', 'd'] })
    walkTo(nav(), 'n4', [SHARED_BLOCK_ID])
    await became('n4', 'c4')
    expect(nav().view).toEqual(page('c4', [DAYS_BLOCK_ID, 'y', 'm', 'd']))
  })
})

describe('the places a window remembers of a node that ended (#2395)', () => {
  it('keeps a page opened while the index is being asked of the others', async () => {
    const { nav } = mount()
    index(['n0'])
    walkTo(nav(), 'n0')
    act(() => {
      nodeBecame('n0', null)
      nav().navigateToBlock('later0', [HOME_BLOCK_ID], 0, 'hoist')
    })
    await flush()
    expect(nav().view).toEqual(page('later0', [HOME_BLOCK_ID]))
  })

  it("opens a section's remembered page on the copy", async () => {
    const { nav } = mount()
    index(['n5'], { c5: [HOME_BLOCK_ID] })
    walkTo(nav(), 'n5')
    act(() => {
      nav().navigateToSection('network')
    })
    await became('n5', 'c5')
    expect(nav().view).toEqual({ type: 'section', section: 'network' })
    act(() => {
      nav().navigateToSection('home')
    })
    expect(nav().view).toEqual(page('c5', [HOME_BLOCK_ID]))
  })

  it("opens a section's own page where nothing was kept", async () => {
    const { nav } = mount()
    index(['n6', 'row6'])
    walkTo(nav(), 'row6', [HOME_BLOCK_ID, 'n6'])
    act(() => {
      nav().navigateToSection('network')
    })
    await became('n6', null)
    act(() => {
      nav().navigateToSection('home')
    })
    expect(nav().view).toEqual({ type: 'section', section: 'home' })
  })

  it('moves a tab left on a row under the node to the copy, or to Network', async () => {
    const { nav } = mount()
    index(['n7', 'row7'], { c7: [HOME_BLOCK_ID] })
    walkTo(nav(), 'row7', [HOME_BLOCK_ID, 'n7'])
    await act(async () => {
      await nav().openInNewTab('n8', [HOME_BLOCK_ID])
    })
    await act(async () => {
      await nav().openInNewTab('other7', [HOME_BLOCK_ID])
    })
    await became('n7', 'c7')
    index(['n7', 'row7', 'n8'], { c7: [HOME_BLOCK_ID] })
    await became('n8', null)
    expect(nav().tabs.map((tab) => tab.view)).toEqual([page('c7', [HOME_BLOCK_ID]), { type: 'section', section: 'network' }, page('other7', [HOME_BLOCK_ID])])
  })

  it('names the copy in Back and Forward, with no step that goes nowhere', async () => {
    const { nav } = mount()
    index(['n9', 'row9'], { c9: [HOME_BLOCK_ID] })
    walkTo(nav(), 'before9')
    walkTo(nav(), 'n9')
    walkTo(nav(), 'row9', [HOME_BLOCK_ID, 'n9'])
    walkTo(nav(), 'between9')
    walkTo(nav(), 'n9')
    walkTo(nav(), 'after9')
    act(() => {
      nav().navigateBack()
    })
    act(() => {
      nav().navigateBack()
    })
    act(() => {
      nav().navigateBack()
    })
    expect(nav().view).toMatchObject({ blockId: 'row9' })
    await became('n9', 'c9')
    expect(nav().view).toEqual(page('c9', [HOME_BLOCK_ID]))
    act(() => {
      nav().navigateBack()
    })
    expect(nav().view).toMatchObject({ blockId: 'before9' })
    for (const expected of ['c9', 'between9', 'c9', 'after9']) {
      act(() => {
        nav().navigateForward()
      })
      expect(nav().view).toMatchObject({ blockId: expected })
    }
  })

  it('drops the entries of Back and Forward that named the node where nothing was kept', async () => {
    const { nav } = mount()
    index(['n10'])
    walkTo(nav(), 'before10')
    walkTo(nav(), 'n10')
    walkTo(nav(), 'between10')
    walkTo(nav(), 'n10')
    walkTo(nav(), 'after10')
    act(() => {
      nav().navigateBack()
    })
    act(() => {
      nav().navigateBack()
    })
    await became('n10', null)
    expect(nav().view).toMatchObject({ blockId: 'between10' })
    act(() => {
      nav().navigateForward()
    })
    expect(nav().view).toMatchObject({ blockId: 'after10' })
    act(() => {
      nav().navigateBack()
    })
    act(() => {
      nav().navigateBack()
    })
    expect(nav().view).toMatchObject({ blockId: 'before10' })
    act(() => {
      nav().navigateBack()
    })
    expect(nav().view).toMatchObject({ type: 'section', section: 'calendar' })
  })

  it('focuses the Graph on the copy, or on nothing', async () => {
    const { nav } = mount()
    index(['n11', 'n12'], { c11: [HOME_BLOCK_ID] })
    act(() => {
      nav().navigateToGraphFocused('n11')
    })
    await became('n11', 'c11')
    expect(nav().view).toEqual({ type: 'section', section: 'graph', focusBlockId: 'c11' })
    act(() => {
      nav().navigateToGraphFocused('n12')
    })
    await became('n12', null)
    expect(nav().view).toEqual({ type: 'section', section: 'graph' })
  })

  it('brings a closed tab back on the copy', async () => {
    const { nav } = mount()
    index(['n13'], { c13: [HOME_BLOCK_ID] })
    walkTo(nav(), 'first13')
    await act(async () => {
      await nav().openInNewTab('n13', [HOME_BLOCK_ID])
    })
    act(() => {
      nav().closeTab()
    })
    await became('n13', 'c13')
    await act(async () => {
      nav().reopenTab()
    })
    await flush()
    expect(nav().view).toEqual(page('c13', [HOME_BLOCK_ID]))
  })

  it('leaves the places alone until the window hears what became of a node it still lists as shared', async () => {
    act(() => {
      shared('n14')
    })
    index(['n14', 'row14'], { c14: [HOME_BLOCK_ID] })
    const trash: Array<(named: ReadonlySet<string> | null) => void> = []
    vi.spyOn(localDataService, 'onTrashChange').mockImplementation((heard) => {
      trash.push(heard)
      return () => {}
    })
    const { nav } = mount()
    walkTo(nav(), 'row14', [HOME_BLOCK_ID, 'n14'])
    // The change set that took the rows lands before the word of the ending.
    act(() => {
      for (const heard of trash) heard(null)
    })
    await flush()
    expect(nav().view).toMatchObject({ blockId: 'n14' })
    act(() => {
      shared()
      nodeBecame('n14', 'c14')
    })
    await flush()
    expect(nav().view).toEqual(page('c14', [HOME_BLOCK_ID]))
  })

  it('keeps the way walked to the node, with the copy in its place, which the copy took', async () => {
    const { nav } = mount()
    index(['n24', 'row24'], { c24: [DAYS_BLOCK_ID, 'year', 'month', 'day'] })
    act(() => {
      nav().navigateToBlock('row24', [HOME_BLOCK_ID, 'garden24', 'n24'], 1, 'hoist')
    })
    await became('n24', 'c24')
    expect(nav().view).toEqual(page('c24', [HOME_BLOCK_ID, 'garden24'], 1))
  })

  it('opens the copy as a jump to it does, for a page that was reached by a jump and showed no path', async () => {
    const { nav } = mount()
    const day = [DAYS_BLOCK_ID, 'year', 'month', 'day']
    index(['n26'], { c26: day })
    act(() => {
      nav().navigateToBlock('n26', day, day.length, 'link')
    })
    await became('n26', 'c26')
    expect(nav().view).toEqual(page('c26', day, 0))
  })

  it('takes the copy where it lives when the way to the node went through Network', async () => {
    const { nav } = mount()
    index(['n25'], { c25: [HOME_BLOCK_ID, 'garden25'] })
    walkTo(nav(), 'n25', [SHARED_BLOCK_ID])
    await became('n25', 'c25')
    expect(nav().view).toEqual(page('c25', [HOME_BLOCK_ID, 'garden25'], 0))
  })

  it('goes to the copy on a leave, whose answer lands after the state that no longer lists the node', async () => {
    const { nav } = mount()
    act(() => {
      shared('n21')
    })
    index(['n21'], { c21: [HOME_BLOCK_ID] })
    walkTo(nav(), 'n21', [HOME_BLOCK_ID, 'garden21'])
    leavingByChoice('n21')
    await act(async () => {
      shared()
    })
    await flush()
    await became('n21', 'c21')
    expect(nav().view).toEqual(page('c21', [HOME_BLOCK_ID, 'garden21']))
  })

  it('fades to the copy once, though the state and the answer to a leave each set the places moving', async () => {
    // A transition draws the view it goes to a moment after it is asked, as the browser's does.
    const fade = vi.fn((update: () => Promise<void>) => ({
      finished: new Promise<void>((resolve) => setTimeout(resolve)).then(update),
      skipTransition: () => {},
    }))
    Object.assign(document, { startViewTransition: fade })
    const { nav } = mount()
    act(() => {
      shared('n27')
    })
    index(['n27'], { c27: [HOME_BLOCK_ID] })
    walkTo(nav(), 'n27')
    leavingByChoice('n27')
    act(() => {
      shared()
      nodeBecame('n27', 'c27')
    })
    await flush()
    await act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)))
    Reflect.deleteProperty(document, 'startViewTransition')
    expect(fade).toHaveBeenCalledTimes(1)
    expect(nav().view).toEqual(page('c27', [HOME_BLOCK_ID]))
  })

  it('moves up its path when the leave is refused and the node then goes another way', async () => {
    const { nav } = mount()
    index(['n22'])
    walkTo(nav(), 'n22', [HOME_BLOCK_ID, 'garden22'])
    leavingByChoice('n22')
    leavingByChoice('n22', false)
    await act(async () => {
      shared('n22')
    })
    await act(async () => {
      shared()
    })
    await flush()
    expect(nav().view).toEqual(page('garden22', [HOME_BLOCK_ID]))
  })

  it('moves the places off a node of their own that is gone while the window still lists it as shared', async () => {
    act(() => {
      take([sharedNode({ node: 'n23' })])
    })
    index(['n23'])
    const trash: Array<(named: ReadonlySet<string> | null) => void> = []
    vi.spyOn(localDataService, 'onTrashChange').mockImplementation((heard) => {
      trash.push(heard)
      return () => {}
    })
    const { nav } = mount()
    walkTo(nav(), 'n23', [HOME_BLOCK_ID, 'garden23'])
    act(() => {
      for (const heard of trash) heard(null)
    })
    await flush()
    expect(nav().view).toEqual(page('garden23', [HOME_BLOCK_ID]))
  })

  it('keeps the places of a node that is shared again, whose ending it once heard', async () => {
    const { nav } = mount()
    index([], { c15: [HOME_BLOCK_ID] })
    await became('n15', 'c15')
    walkTo(nav(), 'n15')
    await became('n15', 'c15')
    expect(nav().view).toEqual(page('n15', [HOME_BLOCK_ID]))
  })

  it('moves the places up their paths for a node that left the shared nodes with no word', async () => {
    const { nav } = mount()
    act(() => {
      shared('n16')
    })
    index(['n16'])
    walkTo(nav(), 'n16', [HOME_BLOCK_ID, 'garden16'])
    await act(async () => {
      shared()
    })
    await flush()
    expect(nav().view).toEqual(page('garden16', [HOME_BLOCK_ID]))
  })

  it('moves the places behind a version in History, and leaves the page in view to it', async () => {
    const { nav } = mount()
    index(['n17'], { c17: [HOME_BLOCK_ID] })
    walkTo(nav(), 'n17')
    await act(async () => {
      await nav().openInNewTab('n17', [HOME_BLOCK_ID])
    })
    setHistoryScope('a-version')
    await became('n17', 'c17')
    expect(nav().view).toMatchObject({ blockId: 'n17' })
    expect(nav().tabs[0]?.view).toMatchObject({ blockId: 'c17' })
  })
})

describe('the side pane of a node that ended (#2395)', () => {
  const WS = '/workspaces/ended'

  function mountPane(): () => Pane {
    let current: Pane | null = null
    function Probe() {
      current = useSidePane()
      return null
    }
    render(
      <NavigationProvider>
        <SidePaneProvider keepAs={WS}>
          <Probe />
        </SidePaneProvider>
      </NavigationProvider>,
    )
    return () => present(current)
  }

  const toolsFrom = (pane: Pane) => pane.tabs.flatMap((tab) => (tab.kind === 'tool' ? [tab.tool.from] : []))

  it("asks a tool's question of the copy, or closes it", async () => {
    const pane = mountPane()
    index(['n18'], { c18: [HOME_BLOCK_ID] })
    act(() => {
      pane().showTool({ kind: 'connect', from: 'n18' })
    })
    await became('n18', 'c18')
    expect(toolsFrom(pane())).toEqual(['c18'])
    index(['n18', 'c18'])
    await became('c18', null)
    expect(pane().tabs).toEqual([])
  })

  it('opens the pane the last launch left on the copy, or on Network', async () => {
    index(['n19', 'n20'], { c19: [HOME_BLOCK_ID] })
    nodeBecame('n19', 'c19')
    nodeBecame('n20', null)
    keepSide(WS, {
      tabs: [
        { kind: 'view', id: 'page', view: page('n19', [HOME_BLOCK_ID]) },
        { kind: 'view', id: 'map', view: page('n20', [HOME_BLOCK_ID]) },
        { kind: 'tool', id: 'connect', tool: { kind: 'connect', from: 'n19' } },
      ],
      activeId: 'page',
      recent: ['page'],
    })
    const pane = mountPane()
    await flush()
    expect(pane().tabs.map((tab) => (tab.kind === 'view' ? tab.view : tab.tool))).toEqual([
      page('c19', [HOME_BLOCK_ID]),
      { type: 'section', section: 'network' },
      { kind: 'connect', from: 'c19' },
    ])
    expect(readKeptSide(WS)?.tabs).toHaveLength(3)
  })
})
