import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { NodeVersion } from '@aleph/shared'
import type { HistoryState } from '../contexts/HistoryContext.js'
import { HistoryBar, SHARED_HISTORY_NOTE } from './HistoryBar.js'

// History's bar on a shared node's page (docs/plans/shared-node.md, D12): it
// says that History keeps no versions of shared nodes yet, on the shared node's
// own page and on the page of a node inside one, and on no other page. Every
// id here is invented.

const HOME = 'ab000000-0000-4000-a000-000000000001'
const TRIP = 'ab000000-0000-4000-a000-000000000002'
const FERRY = 'ab000000-0000-4000-a000-000000000003'
const NOTES = 'ab000000-0000-4000-a000-000000000004'

const held = vi.hoisted((): { shared: Map<string, string>; state: unknown } => ({ shared: new Map(), state: null }))

vi.mock('../hooks/useSharedNode.js', () => ({ useSharedRoles: () => held.shared }))
vi.mock('../contexts/HistoryContext.js', () => ({
  useHistory: () => ({ state: held.state, show: () => Promise.resolve(), restore: () => Promise.resolve(), close: () => Promise.resolve() }),
}))

const VERSION: NodeVersion = { commit: 'c1', at: Date.parse('2026-12-20T09:00:00Z'), writer: 'aleph', self: true, changed: 0, first: true }

/** A history in view on `node`, with one version, which holds the node unless told otherwise. */
function viewing(node: string, exists = true): void {
  const state: HistoryState = { node, versions: [VERSION], index: 0, opened: { exists } as HistoryState['opened'], shown: null }
  held.state = state
}

afterEach(() => {
  cleanup()
  held.shared = new Map()
  held.state = null
})

describe('History’s bar and shared nodes (D12)', () => {
  it('says on a shared node’s page that History keeps no versions of shared nodes yet', () => {
    held.shared = new Map([[TRIP, 'edit']])
    viewing(TRIP)
    render(<HistoryBar pageId={TRIP} ancestorIds={[HOME]} />)
    expect(SHARED_HISTORY_NOTE).toBe('History doesn’t keep versions of shared nodes yet.')
    expect(screen.getByText(SHARED_HISTORY_NOTE).className).toBe('history-bar-note')
  })

  it('says it on the page of a node inside a shared node', () => {
    held.shared = new Map([[TRIP, 'edit']])
    viewing(FERRY)
    render(<HistoryBar pageId={FERRY} ancestorIds={[HOME, TRIP]} />)
    expect(screen.getByText(SHARED_HISTORY_NOTE)).toBeTruthy()
  })

  it('stands beside the note of a version that doesn’t hold the node', () => {
    held.shared = new Map([[TRIP, 'edit']])
    viewing(TRIP, false)
    render(<HistoryBar pageId={TRIP} ancestorIds={[HOME]} />)
    expect(screen.getByText(SHARED_HISTORY_NOTE)).toBeTruthy()
    expect(screen.getByText('Not in this version')).toBeTruthy()
  })

  it('says nothing of it on a page outside every shared node, beside one or with nothing shared', () => {
    held.shared = new Map([[TRIP, 'edit']])
    viewing(NOTES)
    render(<HistoryBar pageId={NOTES} ancestorIds={[HOME]} />)
    expect(screen.getByRole('navigation', { name: 'History' })).toBeTruthy()
    expect(screen.queryByText(SHARED_HISTORY_NOTE)).toBeNull()
    cleanup()
    // The page above a shared node is no part of it.
    render(<HistoryBar pageId={HOME} ancestorIds={[]} />)
    expect(screen.queryByText(SHARED_HISTORY_NOTE)).toBeNull()
    cleanup()
    held.shared = new Map()
    viewing(TRIP)
    render(<HistoryBar pageId={TRIP} ancestorIds={[HOME]} />)
    expect(screen.queryByText(SHARED_HISTORY_NOTE)).toBeNull()
  })

  it('draws no bar, and no line, while no history is in view', () => {
    held.shared = new Map([[TRIP, 'edit']])
    const { container } = render(<HistoryBar pageId={TRIP} ancestorIds={[HOME]} />)
    expect(container.innerHTML).toBe('')
  })
})
