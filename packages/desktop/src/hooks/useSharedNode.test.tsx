import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import type { SharedNodeDetails } from '@aleph/shared'
import { SharedNodesProvider, useSharedNode, useSharedNodeIds } from './useSharedNode.js'

// The window's shared nodes as the main process sends them
// (docs/plans/shared-node.md, step 8): every change carries the whole state,
// and the window takes it as it comes, with no call. Every name and id here is
// invented.

vi.mock('../services/local-data-service.js', () => {
  const service = { getBlockAncestors: () => Promise.resolve([]), getBlock: () => Promise.reject(new Error('none')) }
  return { localDataService: service, rawLocalDataService: service }
})

const NODE = '019b5a10-0000-7000-8000-00000000d001'
const ANA = 'a1'.repeat(32)
const BEA = 'be'.repeat(32)

const details = (over: Partial<SharedNodeDetails> = {}): SharedNodeDetails => ({
  node: NODE,
  relay: 'wss://relay.example',
  online: true,
  opened: true,
  owner: ANA,
  role: 'edit',
  members: [
    { person: ANA, role: 'edit', name: 'Ana Lima' },
    { person: BEA, role: 'edit', name: 'Bea Sousa' },
  ],
  you: ANA,
  keyed: true,
  invitations: [],
  unsent: 0,
  title: 'Trip plan',
  placed: true,
  ended: false,
  audience: 'people',
  ...over,
})

/** The main process's side of the bridge: what it sends, and the calls the window made. */
function mainProcess() {
  const heard = new Set<(state: unknown) => void>()
  const calls: string[] = []
  vi.stubGlobal('aleph', {
    onSharingChanged: (callback: (state: unknown) => void) => {
      heard.add(callback)
      return () => heard.delete(callback)
    },
    // The ask a window made before the state came with the change: answered as an index that hasn't caught up.
    sharingNodes: () => {
      calls.push('sharingNodes')
      return Promise.resolve([])
    },
    onSharingUpdate: () => () => {},
    onSharingPresence: () => () => {},
  })
  return {
    calls,
    send: (nodes: SharedNodeDetails[]) =>
      act(async () => {
        for (const callback of heard) callback({ nodes, joins: [] })
        await new Promise((resolve) => setTimeout(resolve, 10))
      }),
  }
}

/** What a row of the node shows of it: whether it is shared, and how many changes wait. */
function Marks() {
  const ids = useSharedNodeIds()
  const view = useSharedNode(NODE)
  return <output>{`${ids.has(NODE) ? 'shared' : 'private'} · ${view === null ? 'none' : `${view.members.length} people, ${view.send.state}`}`}</output>
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('the shared nodes a window holds', () => {
  it('takes each state the main process sends, and asks for none', async () => {
    const main = mainProcess()
    const { container } = render(
      <SharedNodesProvider>
        <Marks />
      </SharedNodesProvider>,
    )
    const shown = () => container.querySelector('output')?.textContent
    expect(shown()).toBe('private · none')
    await main.send([details()])
    expect(shown()).toBe('shared · 2 people, sent')
    await main.send([details({ unsent: 3, online: false })])
    expect(shown()).toBe('shared · 2 people, waiting')
    await main.send([])
    expect(shown()).toBe('private · none')
    expect(main.calls).toEqual([])
  })
})
