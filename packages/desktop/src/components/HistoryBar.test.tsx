import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { NodeVersion } from '@aleph/shared'
import type { HistoryState } from '../contexts/HistoryContext.js'
import { HistoryBar } from './HistoryBar.js'

// History's bar on a shared node's page (docs/plans/shared-node.md, SN5): a
// version says who made it, and Restore, which reaches everyone in the node,
// says so and waits for someone who may write. Every id here is invented.

const HOME = 'ab000000-0000-4000-a000-000000000001'
const TRIP = 'ab000000-0000-4000-a000-000000000002'
const FERRY = 'ab000000-0000-4000-a000-000000000003'
const NOTES = 'ab000000-0000-4000-a000-000000000004'

const held = vi.hoisted((): { shared: Set<string>; state: unknown; readsOnly: boolean } => ({ shared: new Set(), state: null, readsOnly: false }))

vi.mock('../hooks/useSharedNode.js', () => ({
  useSharedNodeIds: () => held.shared,
  useReadsOnly: (node: string | undefined) => node !== undefined && held.readsOnly,
}))
vi.mock('../contexts/HistoryContext.js', () => ({
  useHistory: () => ({ state: held.state, show: () => Promise.resolve(), restore: () => Promise.resolve(), close: () => Promise.resolve() }),
}))

const VERSION: NodeVersion = { commit: 'c1', at: Date.parse('2026-12-20T09:00:00Z'), writer: 'aleph', self: true, changed: 0, first: true }

/** A history in view on `node`, with one version, which holds the node unless told otherwise. */
function viewing(node: string, exists = true, version: Partial<NodeVersion> = {}): void {
  const state: HistoryState = { node, versions: [{ ...VERSION, ...version }], index: 0, opened: { exists } as HistoryState['opened'], shown: null }
  held.state = state
}

afterEach(() => {
  cleanup()
  held.shared = new Set()
  held.state = null
  held.readsOnly = false
})

describe('History’s bar and shared nodes (SN5)', () => {
  const restore = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Restore' })

  it('says who made a version, and that Restore is for everyone, on the shared node’s page and inside it', () => {
    held.shared = new Set([TRIP])
    viewing(TRIP, true, { first: false, changed: 2, by: ['Ana Lima', null] })
    render(<HistoryBar pageId={TRIP} ancestorIds={[HOME]} />)
    expect(screen.getByText('Ana Lima and you: this node and 2 under it')).toBeTruthy()
    expect(restore().title).toContain('for everyone in the node')
    cleanup()
    viewing(FERRY, true, { first: true, by: ['Ana Lima'] })
    render(<HistoryBar pageId={FERRY} ancestorIds={[HOME, TRIP]} />)
    expect(screen.getByText('Shared')).toBeTruthy()
    expect(restore().title).toContain('for everyone in the node')
  })

  it('keeps Restore from someone who can only view', () => {
    held.shared = new Set([TRIP])
    held.readsOnly = true
    viewing(TRIP)
    render(<HistoryBar pageId={TRIP} ancestorIds={[HOME]} />)
    expect([restore().disabled, restore().title]).toEqual([true, 'You can only view this node.'])
  })

  it('says nothing of sharing on any other page', () => {
    held.shared = new Set([TRIP])
    held.readsOnly = true
    viewing(NOTES)
    render(<HistoryBar pageId={NOTES} ancestorIds={[HOME]} />)
    expect(screen.getByText('History starts')).toBeTruthy()
    expect([restore().disabled, restore().title.includes('everyone')]).toEqual([false, false])
  })

  it('draws no bar, and no line, while no history is in view', () => {
    held.shared = new Set([TRIP])
    const { container } = render(<HistoryBar pageId={TRIP} ancestorIds={[HOME]} />)
    expect(container.innerHTML).toBe('')
  })
})
