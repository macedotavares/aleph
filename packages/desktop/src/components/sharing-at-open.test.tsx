import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { NONE_VIEW } from '../../test-support/identity-bridge.js'

// What a window asks of sharing and of identity as it opens
// (docs/plans/shared-node.md, "a window that shows no shared node makes no
// call for it"; the budget's "open, index built"). The window's sharing
// surfaces that mount at its open (the sharing windows' host, the rows' set
// of shared nodes, a row's marks and its editor's question to the window's
// copies) over a bridge that records each call, in a workspace that shares
// nothing, where the main process sends nothing. Each case is a new window:
// its modules are loaded afresh, so nothing one case read carries to the
// next. Every id is invented.

const jump = vi.fn(() => Promise.resolve())
vi.mock('../contexts/NavigationContext.js', () => ({ useNavigationContext: () => ({ jumpToBlock: jump }) }))
vi.mock('../services/local-data-service.js', () => {
  const service = {
    getBlock: (id: string) => Promise.resolve({ id, content: 'Trip plan', kind: null }),
    getNodesInside: () => Promise.resolve([]),
    getBlockAncestors: () => Promise.resolve(['root']),
  }
  return { localDataService: service, rawLocalDataService: service }
})

const ROW = '019b5a10-0000-7000-8000-00000000c001'

/** A bridge that answers every call as sharing does where nothing is shared, and records the name of each call made. */
function recordingBridge(identity: boolean): string[] {
  const calls: string[] = []
  const answers: Record<string, unknown> = {
    identityState: identity ? NONE_VIEW : { available: false },
    sharingNodes: [],
    sharingJoins: [],
    sharingAwaited: [],
    sharingProfile: { ready: false, name: null, relay: null },
  }
  const listen = () => () => {}
  // The run's fixed facts, read as values: identity is on only where the main process says so.
  const flags: Record<string, unknown> = { audit: false, verifyChanges: false, clockOffset: 0, ...(identity ? { identity: true } : {}) }
  const bridge = new Proxy(flags, {
    get(target, name) {
      if (typeof name !== 'string') return undefined
      if (name in target) return target[name]
      // A listener is no call: the window hears what the main process sends.
      if (name.startsWith('on')) return listen
      return (..._args: unknown[]) => {
        calls.push(name)
        return Promise.resolve(answers[name] ?? null)
      }
    },
    has: (target, name) => typeof name === 'string' && (name in target || name.startsWith('on') || name in answers),
  })
  vi.stubGlobal('aleph', bridge)
  return calls
}

/** What the window mounts of sharing as it opens, from modules loaded afresh, then a few turns of the event loop for whatever it asks. */
async function openWindow(): Promise<void> {
  vi.resetModules()
  const { SharedNodesProvider, useSharedNode, useSharedRoles } = await import('../hooks/useSharedNode.js')
  const { windowReplica } = await import('../services/shared-replica.js')
  const { SharingDialogs } = await import('./SharingDialogs.js')
  /** A row as it mounts: its marks read its node's sharing, and its editor asks the window's copies whether it is shared. */
  function Row() {
    useSharedRoles()
    useSharedNode(ROW)
    windowReplica().row(ROW)
    return <div className="outline-item-row" />
  }
  render(
    <SharedNodesProvider>
      <SharingDialogs />
      <Row />
    </SharedNodesProvider>,
  )
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20))
  })
}

const sharingOrIdentity = (calls: readonly string[]) => calls.filter((name) => name.startsWith('sharing') || name.startsWith('identity'))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('a window opening in a workspace that shares nothing', () => {
  it.each([
    ['identity off (the release channel)', false],
    ['identity on (Aleph Server)', true],
  ])('%s: it asks nothing of sharing and nothing of identity', async (_what, identity) => {
    const calls = recordingBridge(identity)
    await openWindow()
    expect(sharingOrIdentity(calls)).toEqual([])
  })
})
