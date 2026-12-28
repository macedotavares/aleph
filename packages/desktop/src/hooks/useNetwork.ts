// What Network shows (docs/plans/network.md, rules 21 to 23): the nodes others
// shared with this person, the ones they share, the requests that wait and
// the people they follow, all from the window's store, and the calls its
// buttons make.

import { useEffect, useState, useSyncExternalStore } from 'react'
import type { NetworkAction, NetworkAnswer, NetworkPerson, NetworkRequest, PublishPlan, SharedNodeDetails } from '@aleph/shared'
import { failureWords } from '../lib/network-words.js'
import { shareIpc } from '../lib/shared-ipc.js'
import { showToast } from '../lib/toast.js'
import { windowSharedNodes } from '../services/shared-nodes.js'
import { publishedCalls } from './usePublished.js'

export interface NetworkPage {
  withMe: SharedNodeDetails[]
  byMe: SharedNodeDetails[]
  /** This person's nodes that were shared and are now with no one. */
  stopped: SharedNodeDetails[]
  requests: readonly NetworkRequest[]
  people: readonly NetworkPerson[]
  busy: boolean
  act: (action: NetworkAction) => Promise<NetworkAnswer>
}

const byTitle = (a: SharedNodeDetails, b: SharedNodeDetails): number => a.title.localeCompare(b.title)

/** Whether someone else has a node of this person's, or can get it. */
const isShared = (node: SharedNodeDetails): boolean => node.members.length > 1 || node.audience !== 'people'

export function useNetwork(): NetworkPage {
  const store = windowSharedNodes()
  useSyncExternalStore(store.subscribe, store.changes)
  const [busy, setBusy] = useState(false)
  const nodes = store.nodes()
  return {
    withMe: nodes.filter((node) => node.owner !== node.you).sort(byTitle),
    byMe: nodes.filter((node) => node.owner === node.you && isShared(node)).sort(byTitle),
    stopped: nodes.filter((node) => node.owner === node.you && !isShared(node)),
    requests: store.requests(),
    people: store.people(),
    busy,
    act: async (action) => {
      setBusy(true)
      try {
        const answer = await shareIpc.network(action)
        if (!answer.ok) showToast(failureWords(answer.reason), [], { failed: true })
        return answer
      } finally {
        setBusy(false)
      }
    },
  }
}

/** How many nodes wait for this person's word, for the sidebar. */
export function useRequestCount(): number {
  const store = windowSharedNodes()
  return useSyncExternalStore(store.subscribe, () => store.requests().length)
}

/** What a release of the public node `id` would send now; null while it is read. */
export function useReleasePlan(id: string): PublishPlan | null {
  const [plan, setPlan] = useState<PublishPlan | null>(null)
  useEffect(() => {
    let live = true
    void publishedCalls.plan(id).then((read) => {
      if (live && read.ok) setPlan(read.value)
    })
    return () => {
      live = false
    }
  }, [id])
  return plan
}
